# F1 Race Control Load Benchmark: REST Timing Replay vs GraphQL `@BatchMapping` vs 3.7 Hz Telemetry Overlay vs Strategy Simulator

Executed against the live Docker Compose stack (`frontend` Nginx -> `backend-java` Spring Boot 3.5 / Java 21 -> `postgres` 16 / `redis` 7 / `engine-python` FastAPI + Polars + NumPy) using [`tests/k6/f1-telemetry-vs-graphql.js`](../../tests/k6/f1-telemetry-vs-graphql.js).

## Scenario & Workload

- **Tool:** `grafana/k6:latest`
- **Load Profile:** `8` Virtual Users (`vus`), `15s` sustained run (`327` complete iterations, `690` HTTP requests, `45.12 req/s`)
- **Measured Paths:**
  1. `GET /api/v1/sessions/9472/timing?lap=1..55` (Timing Tower, Track Geometry Car Positions & FIA Flag Resolution)
  2. `POST /graphql` (`sessions` + `@BatchMapping` driver rosters)
  3. `GET /api/v1/sessions/9472/telemetry?driverA=1&driverB=16&lap=5` (200-bin distance-aligned 3.7 Hz telemetry overlay + braking zone detection)
  4. `POST /api/v1/strategy/simulate` (Multi-stint compound degradation + fuel-burn correction)
  5. `POST /api/v1/ai/race-engineer` (Context-aware AI Race Engineer telemetry & pit-wall radio synthesis)

## Measured Results

| Endpoint / Operation | Avg | Median (p50) | p90 | p95 | Max | Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **REST Timing Replay (`/api/v1/sessions/9472/timing`)** | `20.58 ms` | `13.58 ms` | `37.50 ms` | `45.66 ms` | `154.25 ms` | `200 OK` |
| **Distance Telemetry Overlay (`/telemetry`)** | `43.38 ms` | `21.86 ms` | `56.88 ms` | `139.29 ms` | `237.32 ms` | `200 OK` |
| **GraphQL `sessions` + `@BatchMapping` (`/graphql`)** | `47.81 ms` | `38.81 ms` | `89.71 ms` | `112.33 ms` | `259.14 ms` | `200 OK` |
| **Pit Strategy Simulator (`/strategy/simulate`)** | `16.74 ms` | `13.65 ms` | `31.34 ms` | `33.80 ms` | `35.81 ms` | `200 OK` |
| **AI Race Engineer (`/ai/race-engineer`)** | `18.53 ms` | `16.10 ms` | `24.88 ms` | `27.34 ms` | `30.31 ms` | `200 OK` |
| **Overall HTTP Duration** | **`33.78 ms`** | **`24.22 ms`** | **`71.76 ms`** | **`93.66 ms`** | **`259.14 ms`** | **PASS (`< 250ms`)** |

- **Checks Succeeded:** `100.00%` (`690 / 690`)
- **Failed Requests:** `0.00%` (`0 / 690`, threshold `< 2%`)
- **Network Throughput:** `6.2 MB` received (`407 kB/s`), `149 kB` sent (`9.8 kB/s`)

## Engineering Fix Verified by This Benchmark

Initial `k6` execution surfaced HTTP `422 Unprocessable Entity` responses exclusively on `POST /api/v1/strategy/simulate` due to `java.net.http.HttpClient` emitting HTTP/2 `h2c` upgrade headers rejected by Uvicorn's `h11` parser (`WARNING: Unsupported upgrade request`). Pinning `HttpClient.Version.HTTP_1_1` on `JdkClientHttpRequestFactory` in [`F1EngineClient.java`](../../backend-java/src/main/java/io/f1racecontrol/client/F1EngineClient.java) immediately resolved all POST JSON framing issues and brought error rate to **`0.00%`**.
