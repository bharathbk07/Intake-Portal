# 16 — Testing Strategy & Verified Suites

**Last Reviewed:** 2026-12-22

## Currently Implemented & Passing Automated Suites

| Suite | Command | Latest Result | Coverage |
| :--- | :--- | :--- | :--- |
| TypeScript Type Check | `npm run lint` (`tsc --noEmit`) | **PASS (0 errors)** | All React, TypeScript, BFF client, and Experience Lab components |
| Production Frontend Build | `npm run build` (`vite build`) | **PASS** | Lazy-loaded domain chunks, CSS, static visual asset bundling |
| Python Syntax Compilation | `python3 -m compileall -q packages/python gateways services demo python_runtime migrations/postgres tests/python` | **PASS** | All Python 4.0 workspace packages, services, BFFs, and migrations |
| Python 4.0 Unit, Security & HTTP Suite | `python3 -m unittest tests/python/test_arch4.py -v` | **10/10 PASS** | `scrypt` hashing, SSRF blocks, header stripping, RFC 9457, event envelopes, rate limits, idempotency, W3C traceparent, circuit breakers, intake validation, simulated AI, health/metrics, Experience Lab isolation & token rotation |
| Experience Lab Isolation Suite | `node tests/demo/verify-experience-lab.mjs` | **12/12 PASS** | 4 personas, 10 scenarios, `vlab_` rejection on enterprise APIs (`401`), RBAC (`403`), token rotation/revocation, cross-persona flow, restricted-doc hiding, Visitor B isolation, blocked external MCP (`403`), virtual clock & reset |
| Architecture 3.0 Boundary Suite | `node tests/architecture/verify-arch3.mjs` | **13/13 PASS** | `/health/{live,startup,ready}`, W3C `traceparent`, `X-Correlation-Id`, `/api/public/v1`, `/api/internal/v1` zero-trust denials, legacy compatibility, `/metrics`, malformed JSON RFC 9457 |
| SQLite → PostgreSQL Dry-Run | `python3 migrations/postgres/migrate_sqlite_to_pg.py` | **PASS** | Read-only checksum inspection of 43 tables / 142 rows |

## Planned / Pending Suites (Requires Container / Staging Infrastructure)
- `pytest` + `httpx` FastAPI integration suites against live PostgreSQL 16 + pgvector, Redis, and RabbitMQ.
- Playwright cross-browser E2E tests covering all 6 tracks, conditional branching, Admin flows, and `/demo`.
- k6 / JMeter / NeoLoad performance tests for sustained load, spike, endurance, and concurrent AI sync jobs.
- CI security scanning (`bandit`, `pip-audit`, `trivy`) configured in `.github/workflows/python-ci.yml`.
