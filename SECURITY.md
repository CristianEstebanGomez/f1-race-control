# Security Policy — F1 Race Control

## Threat Model & Controls

1. **SSRF Prevention:** `OpenF1Client` strictly pins outbound HTTP targets to `https://api.openf1.org/v1/` (rejects arbitrary URLs, private IPs, redirects off-host, and non-TLS schemes).
2. **JWT & Authorization:** `JwtService` (`JJWT 0.12.x`) enforces HMAC-SHA256 (`>= 32-byte` secret; warns on dev default). State-mutating strategy and steward-note endpoints require `@PreAuthorize("isAuthenticated()")`.
3. **Rate Limiting (`Redis` + in-memory fallback):**
   - `read` (`3000/min` default, includes anonymous read-only `POST /graphql`)
   - `write` (`45/min`)
   - `compute` (`30/min` for `/api/v1/strategy/simulate`, `/api/v1/telemetry`, `/api/v1/ingest`)
   - Returns HTTP `429` with `Retry-After: 60`.
4. **Input Validation & CSP:** Spring Bean Validation (`@Valid`) on all request bodies; Pydantic strict typing on FastAPI; Nginx strict CSP (`default-src 'self'`, `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`).
5. **Zero Secret Leaks:** `.env` gitignored; demo OpenF1 historical data requires zero API keys.
