# Zero-Cost Production Deployment (`0 €/mes`)

Run **F1 Race Control** 24/7 for free on **Oracle Cloud Always Free ARM64** (`2–4 OCPU`, `12–24 GB RAM`) behind **Caddy 2 Automatic HTTPS** or **Cloudflare Tunnel**.

```bash
cp .env.example .env
# Edit DOMAIN, JWT_SECRET (>= 32 random chars), POSTGRES_PASSWORD
docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build -d
```

- Uses multi-arch images (`postgres:16-alpine`, `redis:7-alpine`, `caddy:2.9-alpine`, `python:3.12-slim`, `eclipse-temurin:21-jre-alpine`, `nginx:1.27-alpine`).
- `docker-compose.prod.yml` strips direct host exposure from Postgres, Redis, Java, and Python using `!reset []` so only Caddy ports `80/443` face the internet.
