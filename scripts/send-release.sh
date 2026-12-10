#!/usr/bin/env bash
set -euo pipefail

project=${GITHUB_REPOSITORY##*/}
revision=$GITHUB_SHA
[[ $project =~ ^[a-z0-9][a-z0-9-]*$ && $revision =~ ^[a-f0-9]{40}$ ]]
[[ $IMAGE_PREFIX =~ ^ghcr\.io/[a-z0-9_-]+/[a-z0-9_-]+$ ]]
[[ $DEPLOY_HOST =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ && $DEPLOY_USER =~ ^[a-z_][a-z0-9_-]*$ ]]
[[ $DEPLOY_URL =~ ^https://[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]]
[[ -n $DEPLOY_SSH_KEY && -n $DEPLOY_KNOWN_HOSTS ]]

umask 077
ssh_files=$(mktemp -d)
trap 'rm -rf -- "$ssh_files"' EXIT
printf '%s\n' "$DEPLOY_SSH_KEY" > "$ssh_files/key"
printf '%s\n' "$DEPLOY_KNOWN_HOSTS" > "$ssh_files/known_hosts"

ssh_proxy=()
if [[ -n ${DEPLOY_GCP_PROJECT:-} ]]; then
  [[ $DEPLOY_GCP_PROJECT =~ ^[a-z][a-z0-9-]+$ && ${DEPLOY_GCP_ZONE:-} =~ ^[a-z]+-[a-z]+[0-9]+-[a-z]$ ]]
  ssh_proxy=(-o "ProxyCommand=gcloud compute start-iap-tunnel %h %p --listen-on-stdin --project=$DEPLOY_GCP_PROJECT --zone=$DEPLOY_GCP_ZONE --quiet")
fi

release="portfolio/$project/releases/$revision"
tar -cf - docker-compose.yml docker-compose.prod.yml docker-compose.release.yml infra/caddy scripts/deploy-release.sh |
  ssh -T -i "$ssh_files/key" -o BatchMode=yes -o IdentitiesOnly=yes \
    -o ConnectTimeout=20 -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$ssh_files/known_hosts" \
    "${ssh_proxy[@]}" \
    "$DEPLOY_USER@$DEPLOY_HOST" \
    "umask 077; mkdir -p '$release' && tar -xf - -C '$release' && bash '$release/scripts/deploy-release.sh' '$project' '$IMAGE_PREFIX' '$revision' '$DEPLOY_URL'"
