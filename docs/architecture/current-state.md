# Veritas NFT — Current-State Architecture Assessment

**Last Reviewed:** 2026-12-22

## Summary
Veritas NFT currently operates in a **Strangler Fig dual-runtime transition state** combining:
1. **Frontend:** React 19 + TypeScript + Vite 8 + Tailwind CSS v4 with **Experience 2.0** design system, distinct custom SVG visual assets (`public/assets/`), lazy-loaded domain chunks (`DomainErrorBoundary`), modular Admin sub-pages, 15-tab Application Intelligence UI, and **Veritas Experience Lab** (`/demo`).
2. **Live Preview Host (port 3000):** Node.js/Express (`server.mjs`) mounting Vite dev middleware, Architecture 3.0 BFF boundaries (`/api/public/v1`, `/api/internal/v1`, `/api/demo/v1`), observability probes (`/health/*`, `/metrics`), and `server/db/pythonBridge.mjs`.
3. **Executable Python 4.0 Backend (`python_runtime/server.py` + `packages/python/*` + `demo/` + FastAPI services):** Directly accesses SQLite WAL **in-process** (zero subprocess spawning), passes **10/10** Python tests, matches live Node.js API contracts, and delivers **14.3× throughput / -92.6% p95 latency** on DB-backed reads.

## Verified Inventory (from live codebase & DB)
- **Database (`backend/data/veritas_nft.db`):** **43 tables**, **142 rows** (`6` testing tracks, `103` questions, `6` requests, `8` users, `3` user credentials, `6` schema migrations, `2` audit events).
- **Testing Tracks:** `e2e`, `performance`, `resilience`, `security`, `cadf`, `client_implementation`.
- **BFF Boundaries:** `/api/public/v1/*`, `/api/internal/v1/*`, `/api/demo/v1/*`, plus backward-compatible `/api/*` legacy routes.
- **Python 4.0 Workspace:** Root `pyproject.toml`, 5 shared packages (`contracts`, `security`, `telemetry`, `common`, `database`), 4 FastAPI microservices (`core-business`, `integration-ingestion`, `application-intelligence`, `ai-processing`), 2 FastAPI BFFs (`public-bff`, `internal-bff`), Celery worker spec, and `demo/veritas_demo/`.
- **AI Studio Runtime Constraints:** Python `3.11.2` stdlib only (`pip`, `uv`, `fastapi`, `uvicorn`, `sqlalchemy`, `alembic`, `celery`, PostgreSQL, Redis, and RabbitMQ are **not** installed in this container). `server.mjs` remains solely for the AI Studio port-3000 preview host.

## Measured Baseline vs Python 4.0 In-Process
| Endpoint | Node.js + Subprocess | Python 4.0 In-Process | Gain |
| :--- | :--- | :--- | :--- |
| `GET /health/live` | 424.3 req/s · p95 `13.9ms` | 636.6 req/s · p95 `9.1ms` | 1.5× RPS |
| `GET /api/public/v1/intake/config` | 7.8 req/s · p95 `622.8ms` | 111.8 req/s · p95 `46.2ms` | **14.3× RPS** |
| `GET /api/auth/status` | 17.5 req/s · p95 `268.4ms` | 244.9 req/s · p95 `22.6ms` | **14.0× RPS** |
| `GET /api/demo/v1/catalog` | 531.9 req/s · p95 `10.2ms` | 705.9 req/s · p95 `9.0ms` | 1.3× RPS |
