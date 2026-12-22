# 24 — Production Readiness Assessment

**Last Reviewed:** 2026-12-22  
**Overall Verdict:** **VERIFIED DEV/PREVIEW — PRE-PRODUCTION** (all builds, lint, and automated test suites pass; external infrastructure, corporate SSO, and remaining FastAPI write-route parity are required before production go-live).

---

## Readiness Scorecard

| Domain | Status | Evidence |
| :--- | :--- | :--- |
| Build & Compilation | **GREEN** | `npm run lint` (`tsc --noEmit`), `npm run build`, and `python3 -m compileall` pass with 0 errors (`src/data/seedData.ts` restored). |
| Functional Core (6 Tracks / 103 Questions / Modular Admin / Intelligence) | **GREEN** | All 6 tracks, conditional branching, modular admin pages, and 15-tab Application Intelligence UI operational. |
| Veritas Experience Lab (`/demo`) | **GREEN** | Login-free isolated sandboxes, token rotation, 10 scenarios, 4 guided tours, Presentation Mode verified (**12/12 Node + Python checks**). |
| Automated Testing | **AMBER** | 3 real suites passing (**10/10 Python**, **12/12 Experience Lab**, **13/13 Arch 3.0**). Playwright E2E, k6/JMeter load tests, and live DB integration tests still pending. |
| Authentication & Authorization | **AMBER** | Salted `scrypt`, SHA-256 Bearer tokens, spoofed-header stripping, `vlab_` token rejection, fail-closed MCP — **no corporate OIDC/SSO/MFA yet**. |
| Application Security | **AMBER** | Security headers, rate limiters, `Idempotency-Key`, RFC 9457 errors, SSRF validation in MCP and Python LiteLLM adapter. Legacy Node `litellmService.mjs` still used on preview host. |
| Data Persistence & Durability | **AMBER / RED** | SQLite WAL (43 tables, 142 rows) works cleanly in-process via Python 4.0 (**46.2ms p95**). Production PostgreSQL 16 + pgvector, backups/PITR, and encryption-at-rest are not yet provisioned. |
| External Integrations (LiteLLM / MCP) | **AMBER / RED** | Deterministic fallback verified; live LiteLLM & Jira/Confluence MCP unverified (MCP intentionally fail-closed `403`). |
| Observability & Operations | **GREEN (code) / AMBER (infra)** | `/health/{live,startup,ready}`, `/metrics`, W3C `traceparent`, `X-Correlation-Id`, structured logs, Dockerfiles, Compose, K8s/OpenShift YAML, and CI workflow created; not yet deployed to cluster. |

---

## Remaining Go-Live Blockers (P0)
- [ ] Port remaining legacy admin/CRUD/MCP/intelligence write endpoints to FastAPI routers (`services/core-business/app/`).
- [ ] Provision managed **PostgreSQL 16 + pgvector**, **Redis**, and **RabbitMQ**; run Alembic `0001_domain_schemas.py` and approved `migrations/postgres/migrate_sqlite_to_pg.py --execute`.
- [ ] Wire **corporate OIDC/OAuth 2.0 + MFA** and disable first-run `claim-admin` bootstrap in production.
- [ ] Enable **automated CI/CD** (`.github/workflows/python-ci.yml`) plus container/SBOM/SAST scanning and deploy to staging cluster.
- [ ] Add encrypted database backups, PITR drill, and `auth_sessions` cleanup CronJob.
- [ ] Retire `server.mjs` from production runtime once FastAPI BFFs serve all routes (keep Node.js only for `vite build`).

## Live External Integration Gate
- **LiteLLM:** Verify against approved proxy URL, confirm SSRF allowlist, and set token/cost quotas.
- **Jira & Confluence MCP:** Keep `isSourceAuthorizationConfigured()` returning `false` until per-user OAuth 3LO / ACL source authorization passes security review.
