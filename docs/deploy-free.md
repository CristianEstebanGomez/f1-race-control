# Zero-Cost Production Deployment (`0 €/mes`)

For a verified GitHub Actions release, use the [production deployment guide](release.md). Oracle may reclaim idle free instances.

Run **F1 Race Control** 24/7 for free on **Oracle Cloud Always Free ARM64** (`2 OCPU`, `12 GB RAM`) behind **Caddy 2 Automatic HTTPS** or **Cloudflare Tunnel**.

```bash
cp .env.example .env
# Set DOMAIN, CORS_ALLOWED_ORIGINS=https://your-domain, JWT_SECRET and POSTGRES_PASSWORD
docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build -d
```

- Uses multi-arch images (`postgres:16-alpine`, `redis:7-alpine`, `caddy:2.9-alpine`, `python:3.12-slim`, `eclipse-temurin:21-jre-alpine`, `nginx:1.27-alpine`).
- `docker-compose.prod.yml` strips direct host exposure from Postgres, Redis, Java, and Python using `!reset []` so only Caddy ports `80/443` face the internet.
