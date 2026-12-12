# F1 Race Control — Telemetry Replay, Live Timing & Pit Strategy Studio

**[Open the live app ↗](https://f1-race-control.34-175-61-238.sslip.io/)**

Open the app and try its AI assistant without an account. [Reviewer sign-in](https://f1-race-control.34-175-61-238.sslip.io/_preview/login) is available for restricted features.

Replay a Formula 1 session, compare two drivers on the same lap and simulate a pit strategy.

## What to try

Start a race replay, select a driver in the timing tower, then open Telemetry to compare braking points. Session data comes from historical OpenF1 recordings.

## How it works

**Angular and Canvas** draw the circuit and cars. **Spring Boot** delivers replay updates over Server-Sent Events and exposes the REST and GraphQL APIs. **FastAPI, Polars and NumPy** align telemetry by distance and run strategy calculations. **PostgreSQL** stores presets and **Redis** supports caching and rate limits. The Race Engineer supports OpenRouter and Cerebras.

[Run locally](#quickstart) · [Production deployment](docs/release.md)

---

## Architecture

```mermaid
flowchart LR
    UI["Angular 21 Pit-Wall UI\nDaylight Swiss Sheet · Canvas Track · ECharts"]
    GW["Spring Boot 4.1 Gateway (Java 21)\nREST · GraphQL @BatchMapping · SSE Stream · Demo JWT · RateLimit"]
    PY["FastAPI Engine (Python 3.12)\nPolars · NumPy Distance Interpolation · OpenF1 Parquet · Strategy Solver"]
    PG[("PostgreSQL 16\nSaved Strategies · Steward Notes · Sync Audit")]
    RD[("Redis 7\nRate Limiting · Telemetry Cache")]

    UI <-->|"REST / GraphQL / SSE"| GW
    GW <-->|"HTTP + Resilience4j"| PY
    GW <-->|"JDBC + Flyway"| PG
    GW <--> RD
    PY <--> RD
```

See [Functional Spec](docs/SPEC.md), [Architecture & ADRs](docs/architecture.md), [Design System](DESIGN.md), [Security Policy](SECURITY.md), and [Zero-Cost Deploy Guide](docs/deploy-free.md).

---

## Key Capabilities

- **Pit-Wall Race Replay & Timing Tower (`/race-wall`)**: Interactive HTML5 Canvas track map built from real OpenF1 `(x, y)` coordinates with 3 views (`Live Cars`, `Speed Heatmap`, `Brake Zones`), animated lap scrubber + hardened SSE replay (`SseEmitter(0L)` + `3600s` Nginx upstream), sector highlights (`Purple` / `Green`), Pirelli tyre compound ages, and live FIA flags.
- **Distance-Aligned 2-Driver Telemetry (`/telemetry`)**: Synchronizes `3.7 Hz` Speed, Throttle, Brake, Gear, RPM, and computed Time Delta (`Δt s`) along exact circuit distance (`0–5412m`) + automated braking-zone comparison.
- **Box, Box! AI Race Engineer (`POST /api/v1/ai/race-engineer`)**: Context-aware Pit-Wall Radio console integrated into Telemetry, Strategy, and Stewards views with quick prompt chips, real Polars metrics grounding, optional OpenRouter `:free` / BYOK key forwarding (`X-OpenRouter-Key`), Redis daily rate quotas, and safe clipboard export.
- **Pit-Stop & Tire Degradation Strategy Simulator (`/strategy`)**: Historical stint timelines + fuel-corrected Pirelli degradation model computing total race time, undercut window gain, and Demo JWT PostgreSQL preset persistence.
- **Stewards, Weather & SSRF-Pinned OpenF1 Sync (`/stewards`)**: Real FIA Race Control logs, circuit temperatures/wind curves, CSV export (`CWE-1236` hardened), and on-demand historical OpenF1 sync pinned strictly to `https://api.openf1.org/v1/`.
- **Verified Load Benchmark**: [`docs/benchmarks/f1-telemetry-vs-graphql.md`](docs/benchmarks/f1-telemetry-vs-graphql.md) (`100.00%` pass across 690 requests, `p(95) = 93.66 ms`).

---

## Verified Screenshots

- Pit-Wall Replay, Timing Tower & Speed Heatmap: [`docs/screenshots/racewall.png`](docs/screenshots/racewall.png)
- 2-Driver Distance Telemetry & AI Race Engineer: [`docs/screenshots/telemetry.png`](docs/screenshots/telemetry.png)
- Pit Strategy Simulator, AI Strategist & Stint Matrix: [`docs/screenshots/strategy.png`](docs/screenshots/strategy.png)
- Stewards, FIA Hazards Narrator & GraphQL Check: [`docs/screenshots/stewards.png`](docs/screenshots/stewards.png)
- Mobile Responsive (`390px`): [`docs/screenshots/mobile.png`](docs/screenshots/mobile.png)

---

## Quickstart

```bash
cp .env.example .env
docker compose up --build -d
```

- **F1 Race Control UI:** `http://localhost:4200`
- **Spring Boot Swagger UI:** `http://localhost:8080/swagger-ui.html`
- **GraphiQL Explorer:** `http://localhost:8080/graphiql`
- **FastAPI Docs:** `http://localhost:8001/docs`

Zero-cost production overlay (`0 €/mes` Oracle Cloud ARM64 + Caddy HTTPS):
```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build -d
```

## Race Engineer providers

Set `AI_PROVIDER=openrouter`, `OPENROUTER_API_KEY` and `OPENROUTER_MODEL=openrouter/free`
in your local or deployment `.env` to enable hosted responses. To use
[Cerebras](https://inference-docs.cerebras.ai/support/rate-limits), set
`AI_PROVIDER=cerebras` and `CEREBRAS_API_KEY`. The server uses `gpt-oss-120b` in this mode.
Apply the environment by recreating `engine-python` with the same Compose files you started it with.

The console shows the source of each response. The API returns `cerebras`, `openrouter_free`
or `openrouter_byok` after a successful provider response, and `deterministic_telemetry_engineer`
when the local engine answers using the session data. The console's personal API key option uses
OpenRouter. Keep server API keys out of Git.

Opening the panel and changing laps refreshes the local analysis. Submit a question or choose a
preset to ask the model about the selected session and drivers. If the key is missing or rejected,
the quota is exhausted, or the provider is unavailable, the console explains the reason and
continues to show the local analysis.
