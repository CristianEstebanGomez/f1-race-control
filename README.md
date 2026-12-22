# F1 Race Control · Race replays, 3D circuits and pit strategy

**[Open F1 Race Control ↗](https://f1-race-control.34-175-61-238.sslip.io/)** · [Mobile view](docs/screenshots/phone.jpg) · [Architecture](#architecture) · [Run locally](#quickstart) · [Deployment](docs/release.md)

[![CI on main](https://github.com/CristianEstebanGomez/f1-race-control/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/CristianEstebanGomez/f1-race-control/actions/workflows/ci.yml) [![MIT license](https://img.shields.io/badge/license-MIT-245650)](LICENSE)

Replay three 2024 Grands Prix with OpenF1 data, follow a driver in Three.js, inspect telemetry and simulate pit stops.

[![Sakhir in Three.js with Alonso selected and the timing tower alongside](docs/screenshots/overview.jpg)](https://f1-race-control.34-175-61-238.sslip.io/)

## Where was Alonso on lap 18, and what did his sector times look like?

Select **ALO** in the timing tower. Choose **3D circuit**, rotate the track and press **Play**. Open **Ask Engineer** to take the driver and lap into the analysis. Try “¿Cómo va Alonso en esta vuelta?”.

**Data boundary.** The archive covers Bahrain, Monaco and Great Britain in 2024. Lap times are historical, positions are reconstructed and the strategy simulator produces estimates.

The public walkthrough needs no account. [Reviewer sign-in](https://f1-race-control.34-175-61-238.sslip.io/_preview/login) unlocks restricted features. External AI responses depend on provider availability and quota.

- For paired speed and braking traces, open [Telemetry](https://f1-race-control.34-175-61-238.sslip.io/telemetry). Try Bahrain lap 5 (VER/LEC), Monaco lap 12 (LEC/PIA) or Silverstone lap 18 (HAM/VER).
- [Simulate a strategy](https://f1-race-control.34-175-61-238.sslip.io/strategy). The stint lengths must add up to the race distance. Saving changes requires engineer access.

### What the data means

The bundled OpenF1 archive covers three 2024 races, 3,328 lap records and 6,400 distance-aligned samples across 32 driver/lap pairs. These replays are historical. The timing tower reconstructs order from lap times. Car positions are estimated from gaps and projected onto the recorded track. The raised track is a schematic view, with a reference lap for speed and braking. The strategy model uses assumptions, so its outputs are projections.

For unbundled laps, hybrid mode can request OpenF1 channels. When a pair is unavailable, the UI keeps recorded lap times and omits the traces. The engineer can use recorded splits for a named driver even when that driver is outside the comparison. The app labels local summaries separately from remote model responses.

### Rendering budget

The default map uses Canvas. The optional Three.js module loads on demand. It batches cars as instances, caps the WebGL buffer at 850,000 pixels and draws on changes only. Offscreen and hidden tabs skip rendering. Browsers without WebGL 2 keep the interactive 2D map.

## How it works

**Angular, Canvas and Three.js** draw the circuit and cars. **Spring Boot** delivers replay updates over Server-Sent Events and exposes the REST and GraphQL APIs. **FastAPI, Polars and NumPy** align telemetry by distance and run strategy calculations. **PostgreSQL** stores presets and **Redis** supports caching and rate limits. The Race Engineer supports OpenRouter and Cerebras.

[Run locally](#quickstart) · [Production deployment](docs/release.md)

---

## Architecture

```mermaid
flowchart TD
    OF["OpenF1"] --> ING["Ingestion · NumPy interpolation"]
    ING --> P[("Historical Parquet files")]
    P --> PY["FastAPI · Timing and telemetry"]
    OF -.->|Optional live lookup| PY
    PY <--> R[("Redis · Telemetry cache")]
    PY -->|Session data| API["Spring Boot"]
    API -->|SSE lap updates| UI["Angular · Replay"]
    UI --> C["Canvas 2D"]
    UI -->|On demand| T["Three.js · WebGL 2"]
    UI -->|Driver, lap and question| API
    API -->|HTTP| ENG["FastAPI · Race Engineer"]
    ENG -->|Recorded context| AI["AI provider"]
    API --> DB[("PostgreSQL · Strategies and notes")]
```

**What the replay reconstructs.** The [ingestion script](engine-python/scripts/ingest_openf1.py) aligns telemetry by distance. The [session controller](backend-java/src/main/java/io/f1racecontrol/web/SessionController.java) streams lap updates. The [3D viewer](frontend/src/app/shared/circuit-scene.ts) draws estimated positions and loads only when requested.

See [Functional Spec](docs/SPEC.md), [Architecture & ADRs](docs/architecture.md), [Design System](DESIGN.md), [Security Policy](SECURITY.md), and [Alternative hosting guide](docs/deploy-free.md).

---

## Key Capabilities

- **Pit-Wall Race Replay & Timing Tower (`/race-wall`)**: Interactive HTML5 Canvas track map built from real OpenF1 `(x, y)` coordinates with 3 views (`Cars`, `Speed Heatmap`, `Brake Zones`), animated lap scrubber + hardened SSE replay (`SseEmitter(0L)` + `3600s` Nginx upstream), sector highlights (`Purple` / `Green`), Pirelli tyre compound ages, and historical flags.
- **Distance-Aligned 2-Driver Telemetry (`/telemetry`)**: Synchronizes `3.7 Hz` Speed, Throttle, Brake, Gear, RPM, and computed Time Delta (`Δt s`) along exact circuit distance (`0–5412m`) + automated braking-zone comparison.
- **Box, Box! AI Race Engineer (`POST /api/v1/ai/race-engineer`)**: Context-aware Pit-Wall Radio console integrated into Telemetry, Strategy, and Stewards views with quick prompt chips, real Polars metrics grounding, optional OpenRouter `:free` / BYOK key forwarding (`X-OpenRouter-Key`), Redis daily rate quotas, and safe clipboard export.
- **Pit-Stop & Tire Degradation Strategy Simulator (`/strategy`)**: Historical stint timelines + fuel-corrected illustrative tyre degradation model computing total race time, undercut window gain, and JWT PostgreSQL preset persistence.
- **Stewards, Weather & SSRF-Pinned OpenF1 Sync (`/stewards`)**: Real FIA Race Control logs, circuit temperatures/wind curves, CSV export (`CWE-1236` hardened), and on-demand historical OpenF1 sync pinned strictly to `https://api.openf1.org/v1/`.
- **Verified Load Benchmark**: [`docs/benchmarks/f1-telemetry-vs-graphql.md`](docs/benchmarks/f1-telemetry-vs-graphql.md) (`100.00%` pass across 690 requests, `p(95) = 93.66 ms`).

---

## Feature gallery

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

Production overlay with Caddy HTTPS:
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
