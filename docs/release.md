# Production release

The CI workflow runs Python, Java, Angular, Trivy and Playwright. A successful run on `main`
publishes three multi-platform images to GHCR, tagged with the commit SHA. When
`DEPLOY_ENABLED` is set, the same run deploys those images to the Linux host and verifies the
HTTPS site, one data endpoint, and the preview login gate for both. A failed verification restores the previous running release
when one exists. Volumes stay in place, so take a database backup before a schema change.

## Host configuration

Use Docker Engine with Compose 2.24.4 or newer, `curl`, Python 3 and `flock`. The deployment
user needs Docker access. Set up the shared `portfolio-edge` Docker network and the Caddy site
that forwards this project's HTTPS hostname to its frontend. The accompanying
`portfolio-deploy` directory in the portfolio workspace contains the edge configuration.

On the host, create `~/portfolio/f1-race-control/.env` with permissions `0600`. Set unique
`POSTGRES_PASSWORD` and `JWT_SECRET`, and set `PORTFOLIO_PREVIEW_TOKEN` to the same token
used by the edge. `openssl rand -hex 32` generates suitable distinct values. Authenticated
preview access protects the shared demo workspace while visitor isolation is pending. The
workflow sets the allowed browser origin from the HTTPS URL. Keep application credentials on
the host. To enable provider-backed answers for authorized reviewers, configure
`OPENROUTER_API_KEY` and `OPENROUTER_MODEL=openrouter/free` in the host's `.env`. Keep the key
out of GitHub workflow variables, the browser, and deployment logs. Run the authenticated AI
check from the portfolio deployment guide after the release.

In GitHub, create the `production` environment and restrict it to `main`. Set repository
variables `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_URL` (an HTTPS origin without a trailing
slash) and finally `DEPLOY_ENABLED=true`. Set environment secrets `DEPLOY_SSH_KEY` and
`DEPLOY_KNOWN_HOSTS` using the host key fingerprint you verified. Make the three GHCR packages
public or give the deployment user a read-only registry credential on the host.

Push to `main` or run CI manually on `main`. The host keeps release files under
`~/portfolio/f1-race-control/releases`, with `current` pointing at the last verified release.
