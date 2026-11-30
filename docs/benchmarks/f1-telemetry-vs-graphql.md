# F1 Race Control Load Benchmark: REST Timing Replay vs GraphQL `@BatchMapping` vs 3.7 Hz Telemetry Overlay vs Strategy Simulator

Executed against the live Docker Compose stack (`frontend` Nginx -> `backend-java` Spring Boot 3.5 / Java 21 -> `postgres` 16 / `redis` 7 / `engine-python` FastAPI + Polars + NumPy) using [`tests/k6/f1-telemetry-vs-graphql.js`](../../tests/k6/f1-telemetry-vs-graphql.js).

## Scenario & Workload

- **Tool:** `grafana/k6:latest`
- **Load Profile:** `8` Virtual Users (`vus`), `15s` sustained run (`328` complete iterations, `680` HTTP requests, `44.58 req/s`)
- **Measured Paths:**
  1. `GET /api/v1/sessions/9472/timing?lap=1..55` (Timing Tower, Track Geometry Car Positions & FIA Flag Resolution)
  2. `POST /graphql` (`sessions` + `@BatchMapping` driver rosters)
  3. `GET /api/v1/sessions/9472/telemetry?driverA=1&driverB=16&lap=5` (200-bin distance-aligned 3.7 Hz telemetry overlay + braking zone detection)
  4. `POST /api/v1/strategy/simulate` (Multi-stint compound degradation + fuel-burn correction)

## Measured Results

| Endpoint / Operation | Avg | Median (p50) | p90 | p95 | Max | Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **REST Timing Replay (`/api/v1/sessions/9472/timing`)** | `22.28 ms` | `12.47 ms` | `27.46 ms` | `35.34 ms` | `336.15 ms` | `200 OK` |
| **Distance Telemetry Overlay (`/telemetry`)** | `24.80 ms` | `20.57 ms` | `34.08 ms` | `43.34 ms` | `54.11 ms` | `200 OK` |
| **GraphQL `sessions` + `@BatchMapping` (`/graphql`)** | `44.55 ms` | `33.59 ms` | `59.00 ms` | `81.22 ms` | `360.52 ms` | `200 OK` |
| **Pit Strategy Simulator (`/strategy/simulate`)** | `25.69 ms` | `13.56 ms` | `31.02 ms` | `84.86 ms` | `148.57 ms` | `200 OK` |
| **Overall HTTP Duration** | **`33.12 ms`** | **`21.50 ms`** | **`53.71 ms`** | **`62.10 ms`** | **`360.52 ms`** | **PASS (`< 250ms`)** |

- **Checks Succeeded:** `100.00%` (`680 / 680`)
- **Failed Requests:** `0.00%` (`0 / 680`, threshold `< 2%`)
- **Network Throughput:** `6.2 MB` received (`408 kB/s`), `146 kB` sent (`9.6 kB/s`)

## Engineering Fix Verified by This Benchmark

Initial `k6` execution surfaced HTTP `422 Unprocessable Entity` responses exclusively on `POST /api/v1/strategy/simulate` due to `java.net.http.HttpClient` emitting HTTP/2 `h2c` upgrade headers rejected by Uvicorn's `h11` parser (`WARNING: Unsupported upgrade request`). Pinning `HttpClient.Version.HTTP_1_1` on `JdkClientHttpRequestFactory` in [`F1EngineClient.java`](../../backend-java/src/main/java/io/f1racecontrol/client/F1EngineClient.java) immediately resolved all POST JSON framing issues and brought error rate to **`0.00%`**.
