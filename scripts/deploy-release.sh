#!/usr/bin/env bash
set -euo pipefail

project=$1
export IMAGE_PREFIX=$2 IMAGE_TAG=$3 CORS_ALLOWED_ORIGINS=$4
release_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
root=$(cd -- "$release_dir/../.." && pwd)
env_file="$root/.env"
[[ -s $env_file ]] || { echo "Missing $env_file" >&2; exit 1; }
[[ $(stat -c '%a' "$env_file") =~ ^[46]00$ ]] || { echo "Restrict $env_file to its owner" >&2; exit 1; }
exec 9>"$root/deploy.lock"
flock -w 120 9
docker network inspect portfolio-edge >/dev/null

compose() {
  local directory=$1
  shift
  docker compose -p "$project" --env-file "$env_file" \
    -f "$directory/docker-compose.yml" -f "$directory/docker-compose.prod.yml" \
    -f "$directory/docker-compose.release.yml" "$@"
}

compose "$release_dir" config --environment | awk -F= '
  $1 == "JWT_SECRET" { jwt = substr($0, index($0, "=") + 1) }
  $1 == "POSTGRES_PASSWORD" { db = substr($0, index($0, "=") + 1) }
  END {
    if (length(jwt) < 32 || length(db) < 16 || jwt == db || jwt ~ /dev-only/ || db ~ /dev_password/) {
      print "Set distinct production JWT_SECRET and POSTGRES_PASSWORD in .env" > "/dev/stderr"
      exit 1
    }
  }'

preview_token=$(compose "$release_dir" config --environment | sed -n 's/^PORTFOLIO_PREVIEW_TOKEN=//p')
[[ $preview_token =~ ^[a-f0-9]{64}$ ]] || { echo "Set PORTFOLIO_PREVIEW_TOKEN to the edge token" >&2; exit 1; }

check_url() {
  printf 'header = "Cookie: __Host-portfolio_preview=%s"\n' "$preview_token" |
    curl --config - --fail --silent --show-error --retry 8 --retry-delay 3 --retry-all-errors --max-time 10 "$1"
}

check_preview_gate() {
  local result
  result=$(curl --silent --show-error --max-time 10 --output /dev/null \
    --write-out '%{http_code} %{redirect_url}' "$CORS_ALLOWED_ORIGINS$1") || return 1
  if [[ $result != "303 $CORS_ALLOWED_ORIGINS/_preview/login" ]]; then
    printf 'Preview login redirect missing for %s\n' "$1" >&2
    return 1
  fi
}

check_public_url() {
  local api_path=/api/v1/sessions
  local access_mode
  access_mode=$(sed -n 's/^PORTFOLIO_ACCESS_MODE=//p' "$env_file")
  if [[ $access_mode == guest ]]; then
    curl --fail --silent --show-error --max-time 10 "$CORS_ALLOWED_ORIGINS/" | grep -i '<!doctype html' >/dev/null &&
      curl --fail --silent --show-error --max-time 10 "$CORS_ALLOWED_ORIGINS$api_path" |
        python3 -c 'import json, sys; data = json.load(sys.stdin); sys.exit(0 if isinstance(data, (list, dict)) and data else 1)' &&
      [[ $(curl --silent --show-error --max-time 10 --output /dev/null --write-out '%{http_code}' "$CORS_ALLOWED_ORIGINS/api/v1/auth") == 401 ]]
    return
  fi
  if [[ $access_mode == interface ]]; then
    curl --fail --silent --show-error --max-time 10 "$CORS_ALLOWED_ORIGINS/" | grep -i '<!doctype html' >/dev/null &&
      check_url "$CORS_ALLOWED_ORIGINS$api_path" |
        python3 -c 'import json, sys; data = json.load(sys.stdin); sys.exit(0 if isinstance(data, (list, dict)) and data else 1)' &&
      [[ $(curl --silent --show-error --max-time 10 --output /dev/null --write-out '%{http_code}' "$CORS_ALLOWED_ORIGINS$api_path") == 401 ]]
    return
  fi
  check_url "$CORS_ALLOWED_ORIGINS/" | grep -i '<!doctype html' >/dev/null &&
    check_url "$CORS_ALLOWED_ORIGINS$api_path" |
      python3 -c 'import json, sys; data = json.load(sys.stdin); sys.exit(0 if isinstance(data, (list, dict)) and data else 1)' &&
    check_preview_gate / &&
    check_preview_gate "$api_path"
}

previous=$(readlink -f "$root/current" 2>/dev/null || true)
compose "$release_dir" pull
if compose "$release_dir" up -d --wait --wait-timeout 240 --no-build && check_public_url; then
  ln -sfn "$release_dir" "$root/current.next"
  mv -Tf "$root/current.next" "$root/current"
  echo "Deployed $project at $IMAGE_TAG"
  exit 0
fi

if [[ -n $previous && -f $previous/docker-compose.release.yml && $previous != "$release_dir" ]]; then
  export IMAGE_TAG="${previous##*/}"
  echo "Verification failed; restoring $IMAGE_TAG" >&2
  compose "$previous" up -d --wait --wait-timeout 240 --no-build && check_public_url ||
    echo "Rollback needs attention" >&2
elif [[ -z $previous ]]; then
  compose "$release_dir" down
fi
exit 1
