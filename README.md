# Veritas NFT — Enterprise Quality, Performance & Engineering Intelligence Platform

**Last Reviewed:** 2026-12-22  
**Architecture Generation:** **Veritas Architecture 4.0** (Python-Native Backend Migration) + **Architecture 3.0** (BFF, Zero Trust & Observability) + **Experience 2.0** (Visual-First UI & Custom Assets) + **Veritas Experience Lab** (`/demo`)  
**Repository Status:** **Verified Dev/Preview Platform — Pre-Production** (builds, type-checks, and passes all automated Python & Node verification suites; live external PostgreSQL/Redis/RabbitMQ/OIDC/Jira/Confluence/LiteLLM remain environment-blocked or fail-closed — see [Production Readiness](docs/06-operations-and-quality/24-production-readiness.md)).

Veritas NFT centralizes intake, triage, assignment, engineering coordination, and AI-assisted **Application Intelligence** for six enterprise testing and engineering disciplines:
1. **End-to-End Quality Engineering** (`e2e`)
2. **Performance Engineering** (`performance`)
3. **Resilience & Chaos Engineering** (`resilience`)
4. **Security & Penetration Audit** (`security`)
5. **CADF Testing & Engineering** (`cadf`)
6. **Client Implementation Testing & Engineering** (`client_implementation`)

External submitters complete a dynamic, conditionally branched public intake form (**103 questions across 6 tracks**) without creating an account. Authenticated internal staff (**Reviewers**, **Team Members**, and **Administrators**) manage triage, assignments, dynamic questionnaires, AI follow-ups (LiteLLM with deterministic fallback), read-only Jira/Confluence knowledge discovery (MCP, fail-closed until source auth is wired), and Application Intelligence profiles. Visitors can also explore the entire platform login-free via **Veritas Experience Lab** at `/demo`.

---

## Quick Start

### 1. Current Preview Server (Node.js + Vite Dev Middleware, Port 3000)
AI Studio hosts the live preview using `npm run dev` (`node server.mjs`), which serves the React 19 + Vite 8 SPA alongside the APIs and BFF boundaries:
```bash
npm install
npm run dev
```

### 2. Executable Python 3.11+ Server (Zero External Dependencies)
Run the migrated Python backend **directly in-process** (zero subprocess spawning, full API parity on public intake, auth, internal BFF, Experience Lab, probes, and Prometheus metrics):
```bash
PORT=8000 python3 python_runtime/server.py
```

### 3. Production Python Microservices Stack (FastAPI + PostgreSQL/pgvector + Redis + RabbitMQ + Celery)
```bash
docker compose -f infrastructure/docker/docker-compose.python.yml up --build
```
*(No Node.js runtime is required in the Python production containers; Node.js is used only for `npm run build` / frontend tooling.)*

### 4. Verify Build, Lint & Automated Suites
```bash
npm run lint && npm run build
python3 -m unittest tests/python/test_arch4.py -v
python3 migrations/postgres/migrate_sqlite_to_pg.py   # read-only dry-run (43 tables / 142 rows)
node tests/architecture/verify-arch3.mjs
node tests/demo/verify-experience-lab.mjs
```

---

## Measured Performance (Node.js Subprocess Bridge vs Python 4.0 In-Process)

Identical local SQLite WAL database (`backend/data/veritas_nft.db`), 30 HTTP requests per endpoint, concurrency 4:

| Endpoint | Node.js + Subprocess Bridge | Python 4.0 In-Process | Improvement |
| :--- | :--- | :--- | :--- |
| `GET /health/live` | 424.3 req/s · p50 `7.7ms` · p95 `13.9ms` | **636.6 req/s · p50 `5.8ms` · p95 `9.1ms`** | **1.5× throughput, -35% p95** |
| `GET /api/public/v1/intake/config` | 7.8 req/s · p50 `501.1ms` · p95 `622.8ms` | **111.8 req/s · p50 `34.2ms` · p95 `46.2ms`** | **14.3× throughput, -92.6% p95** |
| `GET /api/auth/status` | 17.5 req/s · p50 `219.4ms` · p95 `268.4ms` | **244.9 req/s · p50 `15.9ms` · p95 `22.6ms`** | **14.0× throughput, -91.6% p95** |
| `GET /api/demo/v1/catalog` | 531.9 req/s · p50 `7.0ms` · p95 `10.2ms` | **705.9 req/s · p50 `4.7ms` · p95 `9.0ms`** | **1.3× throughput, -12% p95** |

---

## Architecture at a Glance

```text
React 19 + TypeScript + Vite 8 (Lazy-Loaded Domain Chunks + Experience 2.0 Visual System)
   ├── /demo  ──► Veritas Experience Lab (in-memory `vlab_*` token, isolated sandbox)
   └── /      ──► Public Intake, Internal Workspaces, Application Intelligence, Modular Admin
                    │
        ┌───────────┼───────────┐
        ▼           ▼           ▼
   Public BFF  Internal BFF  Demo BFF
   /api/public /api/internal /api/demo/v1
     /v1         /v1
        │           │           │
        └───────────┴───────────┘
                    │  Zero Trust Boundary (strip spoofed headers, reject `vlab_` on enterprise APIs)
   ┌────────────────┼────────────────┬────────────────┐
   ▼                ▼                ▼                ▼
Core Business  Integration/Ingest  App Intelligence  AI Processing
  (FastAPI)        (FastAPI)          (FastAPI)        (FastAPI + Celery)
   └────────────────┴────────────────┴────────────────┘
                    │
    SQLite WAL (preview, 43 tables)  →  Target: PostgreSQL 16 + pgvector, Redis, RabbitMQ
```

---

## Implementation Status Matrix

| Capability | Status | Details |
| :--- | :--- | :--- |
| Public Intake & 6 Tracks | **Implemented & verified** | 103 dynamic questions with conditional branching, rate limits, honeypot, `Idempotency-Key`, and RFC 9457 errors. |
| Modular Admin Portal | **Implemented & verified** | Split into focused admin screens (Tracks, Questionnaire Builder, Users, LiteLLM, MCP, Intelligence Control Center). |
| Custom Visual Assets & Experience 2.0 | **Implemented & verified** | Separate non-overlapping SVG visual assets under `public/assets/`, light/dark themes, lazy-loaded chunks + `DomainErrorBoundary`. |
| Auth, Sessions & Zero Trust | **Implemented & verified** | Salted `scrypt` hashes, SHA-256 hashed 12h Bearer tokens held in JS memory, spoofed-header stripping, `vlab_` demo-token rejection. |
| Veritas Experience Lab (`/demo`) | **Implemented & verified** | Login-free entry, 4 personas (mapped to real roles), token rotation on switch, 10 scenarios, 12-app / 60-request deterministic dataset, 4 guided tours, virtual clock, reset, Presentation Mode, `Fill Sample Answers`. |
| Architecture 3.0 BFF & Observability | **Implemented & verified** | `/api/public/v1`, `/api/internal/v1`, `/health/{live,startup,ready}`, `/metrics` (Prometheus RED), W3C `traceparent`, `X-Correlation-Id`. **13/13 checks passed.** |
| Architecture 4.0 Python Backend | **Partially migrated & verified** | Root `pyproject.toml`, `packages/python/*`, `demo/veritas_demo`, FastAPI entrypoints (4 services + 2 BFFs), Celery spec, `python_runtime/server.py`, Docker/K8s/CI. **10/10 Python tests passed.** Remaining legacy admin/CRUD write routes still to be ported to FastAPI routers. |
| Application Intelligence Engine | **Implemented (SQLite Phase 1)** | 43-table schema, transactional outbox, lease-based job queue, citation/unit/conflict validator, 15-tab detail UI. |
| PostgreSQL, Redis, RabbitMQ, Celery, OIDC, Live Jira/Confluence MCP | **Blocked by env / credentials** | SQL schema, Alembic revision, dry-run migrator, and container/K8s manifests exist; live MCP remains intentionally fail-closed (`403`). |

---

## Automated Verification Results (Latest Run: 2026-12-22)

- `npm run lint` (`tsc --noEmit`) — **PASSED** (0 errors)
- `npm run build` (`vite build`) — **PASSED**
- `python3 -m compileall` — **PASSED**
- `python3 -m unittest tests/python/test_arch4.py -v` — **10/10 PASSED**
- `tests/demo/verify-experience-lab.mjs` — **12/12 PASSED**
- `tests/architecture/verify-arch3.mjs` — **13/13 PASSED**
- Live Node-vs-Python contract parity — **PASSED** (`/api/public/v1/intake/config`, `/api/auth/status`)

---

## Documentation Index

### Architecture 4.0 & Python Migration
- [Python Backend Architecture](docs/architecture/python-backend.md)
- [Node.js to Python Migration Matrix & Benchmarks](docs/migration/node-to-python-matrix.md)
- [Strangler Fig Migration Roadmap](docs/migration/migration-roadmap.md)
- [Current-State Assessment](docs/architecture/current-state.md)
- [Target-State Platform Architecture](docs/architecture/target-state.md)
- [Architecture 3.0 ADRs](docs/decisions/architecture-3.0-adrs.md)

### Veritas Experience Lab (Demo Mode)
- [Experience Lab Overview & Architecture](docs/demo/overview.md)
- [Page Coverage Matrix](docs/demo/page-coverage-matrix.md)

### Experience 2.0 Design & Assets
- [UX Audit](docs/experience/01-ux-audit.md) · [Design System](docs/experience/03-design-system.md) · [Visual Asset Library](docs/experience/07-visual-asset-library.md) · [Accessibility](docs/experience/16-accessibility.md) · [Frontend Performance](docs/experience/19-frontend-performance.md) · [Redesign Report](docs/experience/21-experience-redesign-report.md)

### Detailed Reference Guides
- **Overview:** [01 Product](docs/01-overview/01-product-overview.md) · [02 Functional Reqs](docs/01-overview/02-functional-requirements.md) · [25 Traceability](docs/01-overview/25-requirements-traceability.md) · [29 Glossary](docs/01-overview/29-glossary.md)
- **Architecture:** [03 System](docs/02-architecture/03-system-architecture.md) · [04 Codebase](docs/02-architecture/04-codebase-guide.md) · [05 Frontend](docs/02-architecture/05-frontend-architecture.md) · [06 Backend](docs/02-architecture/06-backend-architecture.md) · [07 Database](docs/02-architecture/07-database-design.md) · [28 ADRs](docs/02-architecture/28-architecture-decisions.md)
- **API & Integrations:** [08 API Ref](docs/03-api-and-integrations/08-api-reference.md) · [OpenAPI v1](packages/api-contracts/openapi-v1.yaml) · [Legacy OpenAPI](docs/03-api-and-integrations/openapi.yaml) · [12 LiteLLM](docs/03-api-and-integrations/12-ai-and-litellm-integration.md) · [13 MCP](docs/03-api-and-integrations/13-mcp-integrations.md)
- **Security & Governance:** [SECURITY.md](SECURITY.md) · [09 Auth & RBAC](docs/04-security-and-governance/09-authentication-and-authorization.md) · [17 Security Arch](docs/04-security-and-governance/17-security-architecture.md) · [27 Data Governance](docs/04-security-and-governance/27-data-governance.md)
- **Workflows & Guides:** [10 Intake & Branching](docs/05-workflows-and-guides/10-intake-and-branching-engine.md) · [11 Request Lifecycle](docs/05-workflows-and-guides/11-workflow-and-request-lifecycle.md) · [20 User Guide](docs/05-workflows-and-guides/20-user-guide.md) · [21 Admin Guide](docs/05-workflows-and-guides/21-administrator-guide.md)
- **Operations & Quality:** [14 Config](docs/06-operations-and-quality/14-configuration-and-environments.md) · [15 Deployment](docs/06-operations-and-quality/15-installation-and-deployment.md) · [16 Testing](docs/06-operations-and-quality/16-testing-strategy.md) · [18 Performance](docs/06-operations-and-quality/18-performance-and-scalability.md) · [19 Observability](docs/06-operations-and-quality/19-observability-and-monitoring.md) · [22 Runbook](docs/06-operations-and-quality/22-troubleshooting-and-runbook.md) · [23 Debt & Limits](docs/06-operations-and-quality/23-known-limitations-and-technical-debt.md) · [24 Production Readiness](docs/06-operations-and-quality/24-production-readiness.md) · [26 Handover](docs/06-operations-and-quality/26-developer-handover.md)
- **Intelligence Engine:** [07 Intelligence Engine README](docs/07-intelligence-engine/README.md)

---

## Contributing & Security
- Development conventions: [CONTRIBUTING.md](CONTRIBUTING.md)
- Security policy and disclosure: [SECURITY.md](SECURITY.md)
