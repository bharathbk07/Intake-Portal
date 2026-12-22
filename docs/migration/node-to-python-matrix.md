# Veritas Architecture 4.0 — Node.js to Python Migration Matrix & Verification Report

## 1. Environment Reality (Honest Assessment)
- **Container runtime**: Python `3.11.2` stdlib available (`pip`, `uv`, `fastapi`, `uvicorn`, `sqlalchemy`, `alembic`, `celery`, `pytest`, `ruff`, `mypy`, PostgreSQL, Redis, RabbitMQ are **not** installed in this AI Studio container).
- **Live preview runtime**: AI Studio manages port `3000` via `npm run dev` (`node server.mjs`), which mounts Vite dev middleware for the React/TypeScript frontend. Therefore `server.mjs` is preserved so the live preview remains functional; **zero Node.js runtime is required in the Python production container stack (`infrastructure/docker/Dockerfile.python` + `docker-compose.python.yml`)**.
- **Executable Python verification**: `python_runtime/server.py` runs all migrated Python packages **in-process with zero subprocess spawning** using Python 3.11 stdlib, verified directly against the identical SQLite database (`43` tables, `142` rows).

## 2. Migration Matrix

| Existing Module | Responsibility | Python 4.0 Replacement | Status |
|---|---|---|---|
| `packages/api-contracts/problemDetails.mjs` | RFC 9457 Problem Details | `packages/python/contracts/veritas_contracts/__init__.py` | Implemented & verified |
| `packages/event-contracts/index.mjs` | CloudEvents envelopes | `packages/python/contracts/veritas_contracts/__init__.py` | Implemented & verified |
| `packages/security-utilities/index.mjs` | Header strip, security headers, idempotency | `packages/python/security/veritas_security/__init__.py` | Implemented & verified |
| `packages/telemetry/index.mjs` | W3C traceparent, correlation ID, Prometheus RED | `packages/python/telemetry/veritas_telemetry/__init__.py` | Implemented & verified |
| `backend/auth/authService.mjs` | Scrypt hashing, bearer auth, `vlab_` block | `packages/python/security/veritas_security/__init__.py` | Implemented & verified |
| `backend/validation/intakeValidation.mjs` & `server/utils/sanitize.mjs` | Intake validation, branching, sanitization | `packages/python/common/veritas_common/__init__.py` | Implemented & verified |
| `server/db/pythonBridge.mjs` | Node-to-Python subprocess DB bridge | `packages/python/database/veritas_db/__init__.py` (in-process!) | Implemented & verified |
| `migrations/postgres/migrate-sqlite-to-pg.mjs` | SQLite→PG inspection utility | `migrations/postgres/migrate_sqlite_to_pg.py` + Alembic `0001_domain_schemas.py` | Dry-run verified; live PG blocked by env |
| `backend/integrations/litellmService.mjs` | LiteLLM gateway & fallback | `services/ai-processing/app/litellm_adapter.py` | Implemented & verified (fallback mode) |
| `backend/intelligence/sourceConnector.mjs` | Circuit breakers & SSRF guards | `services/integration-ingestion/app/connector.py` | Implemented & verified |
| `backend/intelligence/hybridSearch.mjs` / `storageAdapters.mjs` | Embedding & adapter readiness | `services/application-intelligence/app/engine.py` | Implemented & verified |
| `packages/demo-*`, `services/demo-session/`, `adapters/demo/` | Experience Lab sandboxes, generator, token rotation | `demo/veritas_demo/__init__.py` | Implemented & verified |
| `gateways/public-bff/index.mjs` | Public Intake BFF (`/api/public/v1/*`) | `gateways/public-bff/app/main.py` (FastAPI) + `python_runtime/server.py` | Stdlib verified; FastAPI needs container |
| `gateways/internal-bff/index.mjs` | Internal Ops BFF (`/api/internal/v1/*`) | `gateways/internal-bff/app/main.py` (FastAPI) + `python_runtime/server.py` | Stdlib verified; FastAPI needs container |
| `server/routes/portal.mjs`, `admin/*`, `intelligence.mjs` | Full legacy/admin CRUD routes | `services/core-business/app/main.py` (partial starter) | Partially implemented — full CRUD port pending |
| `backend/intelligence/pipelineWorker.mjs` | Background intelligence worker | `services/ai-processing/app/workers/celery_app.py` | Implemented; RabbitMQ/Celery blocked by env |
| `server.mjs` + `server/app.mjs` | Express server & Vite preview host | `python_runtime/server.py` (standalone) + FastAPI Docker stack | Retained strictly for AI Studio preview host |

## 3. Measured Node.js vs Python 4.0 Performance (Real Local Benchmark)
Workload: 30 HTTP requests per endpoint, concurrency 4, identical local SQLite WAL database (`backend/data/veritas_nft.db`).

| Endpoint | Node.js + Subprocess Bridge | Python 4.0 In-Process | Result |
|---|---|---|---|
| `GET /health/live` | 424.3 req/s · p50 `7.7ms` · p95 `13.9ms` | **636.6 req/s · p50 `5.8ms` · p95 `9.1ms`** | **1.5× faster throughput, -35% p95** |
| `GET /api/public/v1/intake/config` | 7.8 req/s · p50 `501.1ms` · p95 `622.8ms` | **111.8 req/s · p50 `34.2ms` · p95 `46.2ms`** | **14.3× faster throughput, -92.6% p95** |
| `GET /api/auth/status` | 17.5 req/s · p50 `219.4ms` · p95 `268.4ms` | **244.9 req/s · p50 `15.9ms` · p95 `22.6ms`** | **14.0× faster throughput, -91.6% p95** |
| `GET /api/demo/v1/catalog` | 531.9 req/s · p50 `7.0ms` · p95 `10.2ms` | **705.9 req/s · p50 `4.7ms` · p95 `9.0ms`** | **1.3× faster throughput, -12% p95** |

Primary root cause eliminated: Node.js spawned 1–2 fresh `python3` processes per DB-backed API call. Running Python directly in-process cuts p95 read latency from **622.8 ms → 46.2 ms**.

## 4. Verification Summary
- `python3 -m unittest tests/python/test_arch4.py -v` — **10/10 PASSED** (`0.758s`).
- `python3 migrations/postgres/migrate_sqlite_to_pg.py` — **43 tables, 142 rows**, read-only dry-run verified.
- Live Node-vs-Python contract parity — **exact key/count match** on `/api/public/v1/intake/config` (6 tracks, 103 questions) and `/api/auth/status` (10 keys).

## 5. Legacy Node.js Retirement Checklist (Before Removing `server.mjs`)
- [x] Shared contracts, security, telemetry, validation migrated & tested in Python
- [x] Direct in-process Python DB adapter eliminates subprocess bridge
- [x] Experience Lab sandbox, token rotation & isolation verified in Python
- [x] Python 3.12 Dockerfile, Compose, and GitHub Actions CI created
- [ ] Port remaining legacy admin/CRUD/MCP/intelligence write routes to FastAPI routers
- [ ] Provision & verify live PostgreSQL 16 + pgvector, Redis, RabbitMQ, Celery in container/K8s env
- [ ] Execute Alembic `0001_domain_schemas` + approved data migration (`migrate_sqlite_to_pg.py --execute`)
- [ ] Switch production ingress to Python FastAPI BFFs and retire `server.mjs` (keep Node only for `vite build`)
