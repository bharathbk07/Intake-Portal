# 18 — Performance and Scalability

**Last Reviewed:** 2026-12-22

## 1. Frontend Bundle Optimization (Experience 2.0 / Arch 3.0)
- **Before:** Single monolithic JS bundle ~`1,348,940 bytes` (**1.35 MB**) downloaded by public visitors.
- **After:** Route/domain lazy loading (`React.lazy` + `Suspense` + `DomainErrorBoundary`) cut the initial JS bundle to ~`678 KB` (~50% reduction).

## 2. Backend Benchmark: Node.js Subprocess Bridge vs Python 4.0 In-Process
Measured directly in this environment on `2026-12-22` (30 requests per endpoint, concurrency 4, identical local SQLite WAL database `backend/data/veritas_nft.db`):

| Endpoint | Node.js + Subprocess Bridge | Python 4.0 In-Process (`python_runtime/server.py`) | Gain |
| :--- | :--- | :--- | :--- |
| `GET /health/live` | 424.3 req/s · p50 `7.7ms` · p95 `13.9ms` · p99 `15.1ms` | **636.6 req/s · p50 `5.8ms` · p95 `9.1ms` · p99 `10.6ms`** | **1.5× RPS, -35% p95** |
| `GET /api/public/v1/intake/config` | 7.8 req/s · p50 `501.1ms` · p95 `622.8ms` · p99 `626.0ms` | **111.8 req/s · p50 `34.2ms` · p95 `46.2ms` · p99 `52.0ms`** | **14.3× RPS, -92.6% p95** |
| `GET /api/auth/status` | 17.5 req/s · p50 `219.4ms` · p95 `268.4ms` · p99 `284.5ms` | **244.9 req/s · p50 `15.9ms` · p95 `22.6ms` · p99 `25.5ms`** | **14.0× RPS, -91.6% p95** |
| `GET /api/demo/v1/catalog` | 531.9 req/s · p50 `7.0ms` · p95 `10.2ms` · p99 `11.5ms` | **705.9 req/s · p50 `4.7ms` · p95 `9.0ms` · p99 `9.0ms`** | **1.3× RPS, -12% p95** |

**Key takeaway:** Eliminating per-request `python3` subprocess spawning immediately removes the ~200–500 ms latency floor on DB-backed reads.

## 3. Target Production Scaling Strategy
- **API pods (`public-bff`, `internal-bff`, `core-business`, etc.):** Scale horizontally behind Ingress/OpenShift Route using CPU + p95 latency / active request metrics.
- **Celery workers (`jira.sync`, `confluence.sync`, `ai.extract`, `knowledge.publish`, `demo.cleanup`):** Scale via **KEDA** on RabbitMQ queue depth and oldest message age rather than CPU alone.
- **Persistence:** SQLAlchemy 2.x async connection pooling (`pool_size=10`, `max_overflow=10`, `statement_timeout=15s`) against PostgreSQL 16 + pgvector.
