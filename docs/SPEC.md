# F1 Race Control — Functional & Technical Specification (`SPEC.md`)

## 1. Product Purpose

**F1 Race Control** is a full-stack motorsport telemetry replay, race timing, and pit-strategy simulation platform powered by real historical Formula 1 data from the **OpenF1 API v1** (`sessions`, `drivers`, `laps`, `stints`, `pit`, `car_data`, `location`, `race_control`, `weather`).

Designed to run offline-safe via pre-compacted Parquet snapshots (`hybrid` mode) with optional live historical OpenF1 sync (`<= 2.5 req/s` polite limiter + strict SSRF URL pinning to `https://api.openf1.org/v1/`).

## 2. Core User Flows

1. **Pit-Wall Race Replay & Timing Tower (`/race-wall`)**
   - Select Grand Prix session (e.g., *Bahrain GP 2024*, *Silverstone GP 2024*, *Monaco GP 2024*).
   - Replay race progression lap-by-lap (`Play / Pause`, speed `1x / 5x / 15x`, manual lap scrubber) or consume real-time **SSE frames** streamed from Spring Boot (`/api/v1/sessions/{key}/stream`).
   - Synchronized **Timing Tower** showing Position, Driver, Interval/Gap, Last Lap, Sector 1/2/3 status (`Purple` session best / `Green` personal best / `Yellow`), Pirelli Compound (`S`/`M`/`H`/`I`/`W`) + Tyre Age, and Pit Count.
   - Interactive **HTML5 Canvas Track Map** rendered from real `(x, y)` circuit geometry with live interpolated car positions and 3 overlay modes (`Cars`, `Speed Heatmap`, `Brake Zones`).
   - Live FIA **Race Control Flag Banner** synchronized with the selected lap (`GREEN`, `YELLOW`, `VSC`, `SAFETY CAR`, `RED`).

2. **Head-to-Head Telemetry Channel Overlay (`/telemetry`)**
   - Pick **Driver A** (Pitwall Vermilion `#DC0000`), **Driver B** (Blueprint Cobalt `#0F4C81`), and Lap `N`.
   - Python FastAPI/Polars aligns high-frequency `3.7 Hz` `/car_data` + `/location` onto normalized circuit track distance (`0m -> track_length_m`) and computes exact cumulative time delta `Δt(s)`.
   - Renders 4 stacked, zoom-linked Apache ECharts traces: **Speed (`km/h`)**, **Throttle (`%`) / Brake (`%`)**, **Engine RPM & Gear (`1–8`)**, and **Time Delta (`Δt s`)**, plus automated corner braking-point breakdown.

3. **Tire Degradation & Pit Strategy Simulator (`/strategy`)**
   - Visualizes real historical Pirelli stint history (`/stints` + `/pit`) in a Gantt stint bar chart.
   - Interactive Python strategy solver computes total race time, lap-by-lap pace decay (accounting for fuel burn `-0.055s/lap`, compound degradation slope, cliff penalty, and pit-lane time loss), and **Undercut / Overcut window gain**.
   - Signed-in **Demo Race Engineer JWT** users can save, reload, and delete strategy presets persisted in **PostgreSQL** (`saved_strategies`).

4. **Stewards, Weather & OpenF1 Sync (`/stewards`)**
   - Official FIA Race Control event feed (`flags`, `investigations`, `penalties`) + track/ambient weather timeline.
   - Optional on-demand historical OpenF1 session ingestion (`POST /api/v1/ingest/session/{sessionKey}`) constrained strictly to `https://api.openf1.org/v1/` and recorded in `sync_audit_log`.
   - GraphQL vs REST vs SSE telemetry latency inspector.

5. **Box, Box! AI Race Engineer (`POST /api/v1/ai/race-engineer`)**
   - Context-aware AI strategist embedded directly inside `/telemetry`, `/strategy`, and `/stewards` views.
   - Supports live deterministic telemetry/stint/steward synthesis (`<= 28ms` p95) plus optional OpenRouter `:free` / user-supplied BYOK (`X-OpenRouter-Key`) backed by Redis daily rate quotas.

## 3. Non-Functional Guarantees & Security

- **Zero SSRF:** Python OpenF1 client validates scheme (`https`), host (`api.openf1.org`), and `/v1/` prefix before issuing outbound requests.
- **Abuse Protection:** Redis-backed `RateLimitFilter` in Spring Boot (`read` / `write` / `compute` / SSE stream limits) returning `429 RATE_LIMIT_EXCEEDED` + `Retry-After`.
- **Stateless Auth:** Demo JWT (`HS256`, ephemeral/env-configured secret) protects PostgreSQL mutation endpoints (`saved_strategies`, `steward_notes`).
- **Spreadsheet Safety:** CSV exports apply CWE-1236 formula-injection sanitization.
- **Zero-Cost Cloud Ready:** Sized cleanly (`<= 2.2 GB` combined RAM) for Oracle Cloud Always Free ARM64 + Caddy HTTPS (`docker-compose.prod.yml`).
