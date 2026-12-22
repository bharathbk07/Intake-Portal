# Changelog

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Evidence-based evolution derived from repository code, database schema migrations, and executed verification suites (`package.json` remains `0.0.0`; `pyproject.toml` version `4.0.0`).

---

## [4.0.0] — Veritas Architecture 4.0 (Python-Native Backend Migration) (`2026-12-22`)

### Added
- **Python Workspace (`pyproject.toml`):** Standardized `uv` workspace targeting Python 3.12+ (compatible with Python 3.11+ stdlib runtime), Ruff, mypy, and pytest configuration.
- **Shared Python Packages (`packages/python/`):**
  - `veritas_contracts` — RFC 9457 Problem Details, CloudEvents-inspired domain event envelopes, shared enums.
  - `veritas_security` — Node-compatible `scrypt` hashing/verification, SHA-256 session tokens, `vlab_` demo-token rejection, spoofed-header stripping, security headers, SSRF URL validator, sliding-window rate limiter, TTL `Idempotency-Key` store.
  - `veritas_telemetry` — W3C `traceparent`, `X-Correlation-Id`, redacted structured JSON logging, low-cardinality Prometheus RED metrics registry.
  - `veritas_common` — Runtime settings, string/email/URL/answer/execution-report sanitization, public intake & branching validation.
  - `veritas_db` — Direct in-process Python SQLite WAL adapter (eliminating Node-to-Python subprocess spawning), plus SQLAlchemy 2.x async PostgreSQL/pgvector engine (`postgres.py`) and Alembic revision `0001_domain_schemas.py`.
- **FastAPI Microservices & BFFs:** `services/{core-business,integration-ingestion,application-intelligence,ai-processing}/app/`, Celery worker configuration (`celery_app.py`), `gateways/{public-bff,internal-bff}/app/`.
- **Python Experience Lab (`demo/veritas_demo/`):** Deterministic fixed-seed generator (12 fictional apps, 20 users, 60+ requests), 4 personas, 10 scenarios, HMAC-SHA256 `vlab_` tokens with rotation on persona switch, restricted-doc filtering, and blocked external MCP endpoint creation.
- **Executable Zero-Dependency Runtime (`python_runtime/server.py`):** Runs all migrated Python packages directly in-process over Python 3.11 stdlib (static `dist/` SPA fallback included).
- **Idempotent DB Inspector (`migrations/postgres/migrate_sqlite_to_pg.py`):** Read-only dry-run verified against 43 tables / 142 rows.
- **Containerization, K8s & CI:** `infrastructure/docker/Dockerfile.python`, `infrastructure/docker/docker-compose.python.yml`, `infrastructure/kubernetes/veritas-python-platform.yaml`, `.github/workflows/python-ci.yml`.
- **Test & Verification Suite:** `tests/python/test_arch4.py` (**10/10 passed**), live Node-vs-Python contract parity, and real side-by-side performance benchmark (14.3× throughput / -92.6% p95 latency on `/api/public/v1/intake/config`).

### Notes
- `server.mjs` remains retained solely for the AI Studio port-3000 preview host (where `npm run dev` mounts Vite middleware and `fastapi`/`uvicorn` are not installed).

---

## [3.1.0] — Veritas Experience Lab (`/demo`) (`2026-12-22`)

### Added
- Login-free, isolated interactive demo environment (`packages/demo-contracts`, `packages/demo-scenarios`, `packages/demo-fixtures`, `adapters/demo`, `services/demo-session`, `gateways/demo-bff`).
- Frontend UI: `ExperienceLabEntry`, `DemoControlBar`, `GuidedTourOverlay` (4 tours), Presentation Mode, **Explore Interactive Demo** landing CTA, and **Fill Sample Answers** inside `IntakeFormView`.
- Raised `extractBearerToken` max length (`256 → 512`) to support signed `vlab_` tokens cleanly.
- Verified with `tests/demo/verify-experience-lab.mjs` (**12/12 passed**).

---

## [3.0.0] — Architecture 3.0 Foundation (`2026-12-22`)

### Added
- Public BFF (`/api/public/v1`) and Internal BFF (`/api/internal/v1`) boundaries alongside backward-compatible legacy `/api/*` routes.
- Observability probes (`/health/{live,startup,ready}`), Prometheus RED `/metrics`, W3C `traceparent`, `X-Correlation-Id`, and RFC 9457 Problem Details.
- Zero Trust untrusted identity header stripping, security headers, and `Idempotency-Key` support on public submission.
- Frontend domain lazy loading + `DomainErrorBoundary`, reducing initial JS bundle from ~1.35 MB to ~678 KB.
- PostgreSQL + pgvector domain schemas (`migrations/postgres/001_domain_schemas.sql`), Docker/Compose/NGINX/K8s manifests, and `tests/architecture/verify-arch3.mjs` (**13/13 passed**).

---

## [2.0.0] — Experience 2.0, Modular Admin & 6 Testing Tracks (`2026-12-22`)

### Added & Changed
- Expanded to **6 testing & engineering tracks** (`e2e`, `performance`, `resilience`, `security`, `cadf`, `client_implementation`) and **103 dynamic intake questions**.
- Split Administration into focused modular sub-pages without duplicating controls.
- Replaced overlapping illustrations with distinct custom SVG visual assets under `public/assets/`.
- Restored `src/data/seedData.ts`; `npm run lint` and `npm run build` pass cleanly.
- Implemented **Application Intelligence Engine** (Phase 1 SQLite: 43 total tables, transactional outbox, durable lease-based sync jobs, citation/unit/conflict validator, 15-tab detail UI).
