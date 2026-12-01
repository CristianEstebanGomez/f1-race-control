# F1 Race Control — Architecture & Design Decisions

```mermaid
flowchart LR
    UI["Angular 21 Pit-Wall UI\nDaylight Swiss Telemetry · Canvas Track · ECharts"]
    GW["Spring Boot 4.1 Gateway (Java 21)\nREST · GraphQL @BatchMapping · SSE Replay · JWT · RateLimit"]
    PY["FastAPI Engine (Python 3.12)\nPolars · NumPy · OpenF1 Parquet · Strategy Simulator"]
    PG[("PostgreSQL 16\nSaved Strategies · Steward Notes · Sync Audit")]
    RD[("Redis 7\nRate Limiting · Telemetry Cache")]
    OF1["OpenF1 API v1\nHistorical Sessions & 3.7Hz Telemetry"]

    UI <-->|"REST / GraphQL / SSE"| GW
    GW <-->|"HTTP + Resilience4j"| PY
    GW <-->|"JDBC + Flyway"| PG
    GW <--> RD
    PY <--> RD
    PY -.->|"SSRF-Pinned Sync"| OF1
```

## Key ADRs

1. **ADR-01 — Offline-First OpenF1 Parquet Snapshots + Polite Live Sync:** Live OpenF1 enforces tight free-tier concurrency (`~3 req/s`), so canonical Grand Prix datasets (*Bahrain 2024*, *Monaco 2024*, *Silverstone 2024*) are compacted into typed Parquet + JSON track geometries at build time. Demo usability is 100% immune to upstream outages while live historical sync stays one click away.
2. **ADR-02 — Distance-Aligned Telemetry Interpolation (`Polars` + `NumPy`):** Two drivers complete a lap at different elapsed times (`t`). Python maps each telemetry packet to cumulative track distance (`0..1000` normalized track samples) via linear interpolation so Speed, Throttle, Brake, and `Δt` traces align corner-for-corner rather than drifting with clock time.
3. **ADR-03 — Spring Boot SSE Live Replay + `@BatchMapping` GraphQL:** Race replay frames stream smoothly over `text/event-stream` (`SseEmitter`) with virtual/daemon scheduling, while `/graphql` batches multi-driver stint hydration via `@BatchMapping` to avoid N+1 queries.
4. **ADR-04 — Daylight Paddock Telemetry System:** Deliberately light-mode (`#F4F3EF` / `#FFFFFF` / `#DC0000`) to contrast strongly with dark-mode portfolio apps (`CryptoPulse`, `DataAtlas`, `OpsRadar`) and match pit-wall daylight legibility.
