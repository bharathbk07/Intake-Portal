# Veritas NFT — Strangler Fig Migration Roadmap (Arch 3.0 → 4.0)

**Last Reviewed:** 2026-12-22

## Principles
1. **Zero destructive cuts**: Keep SQLite WAL and legacy routes intact until each target domain passes contract, security, and parity tests.
2. **Reversible increments**: Shift traffic safely via gateway route weights without losing data.
3. **Fail-closed defaults**: Never relax auth, RBAC, `vlab_` demo isolation, or MCP source-auth gates during cutover.

## Phased Status
| Phase | Scope | Status | Rollback |
| :--- | :--- | :--- | :--- |
| **Phase 0 — Baseline & Contracts** | Audit monolith, capture Node.js baseline, define RFC 9457 errors, OpenAPI 3.1, CloudEvents envelopes | **Completed** | Revert contract additions |
| **Phase 1 — BFF, Zero Trust & Observability** | W3C `traceparent`, `X-Correlation-Id`, spoofed-header stripping, `/health/*`, `/metrics`, `/api/public/v1`, `/api/internal/v1` | **Completed** | Route back to `/api/*` |
| **Phase 2 — Frontend Domain Splitting** | Lazy-load domain chunks with `Suspense` + `DomainErrorBoundary` (cut initial bundle ~1.35 MB → ~678 KB) | **Completed** | Single-bundle rollback |
| **Phase 3 — Veritas Experience Lab** | Login-free `/demo`, 4 personas, token rotation, 10 scenarios, guided tours, Presentation Mode | **Completed** | Disable `/demo` route |
| **Phase 4 — Python 4.0 Foundation & Core** | `pyproject.toml`, `packages/python/*`, `demo/veritas_demo`, FastAPI services/BFFs, Celery spec, runnable `python_runtime/server.py`, real Node-vs-Python benchmark (**14.3× RPS on intake config**) | **Completed (core)** | Keep `server.mjs` active |
| **Phase 5 — Remaining FastAPI Route Parity** | Port remaining admin CRUD, MCP connection, knowledge base, and intelligence write endpoints from Express to FastAPI routers | *Next* | Keep legacy proxy routes |
| **Phase 6 — Managed Data & Async Plane** | Provision PostgreSQL 16 + pgvector, Redis, RabbitMQ, Celery workers; run Alembic `0001_domain_schemas.py` and approved `migrate_sqlite_to_pg.py --execute` | *Pending infra* | Keep SQLite WAL active |
| **Phase 7 — Enterprise Identity & Live Sources** | Integrate corporate OIDC/OAuth2 + MFA and per-user delegated Jira/Confluence MCP tokens | *Pending IdP/creds* | Maintain session auth + fail-closed gate |
| **Phase 8 — Legacy Node.js Retirement** | Switch production ingress to Python FastAPI BFFs and remove `server.mjs` / Express dependencies (retain Node.js for Vite builds only) | *Pending Phases 5–6* | Route ingress back to Node.js image |
