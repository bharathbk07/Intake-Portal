# 15 — Installation and Deployment

**Last Reviewed:** 2026-12-22

> **Deployment Status:** All builds, lint, and automated verification suites pass (`src/data/seedData.ts` is present). Do **not** deploy to production until external PostgreSQL/Redis/RabbitMQ, corporate OIDC/SSO, and remaining FastAPI write-route parity are complete — see [Production Readiness](24-production-readiness.md).

---

## 1. Local Development Preview (Node.js + Vite, Port 3000)
```bash
npm install
npm run dev
# Verify:
curl http://localhost:3000/health/live
curl http://localhost:3000/health/ready
```

## 2. Standalone Python 3.11+ Server (Zero External Dependencies)
```bash
PORT=8000 python3 python_runtime/server.py
# Verify:
curl http://localhost:8000/health/ready
curl http://localhost:8000/metrics
```

## 3. Production Python Microservices Stack (Docker Compose)
Requires Docker / Podman (no Node.js runtime in backend containers):
```bash
docker compose -f infrastructure/docker/docker-compose.python.yml up --build
```
Services started:
- `public-bff` (`:8010`) — FastAPI Public Intake BFF
- `internal-bff` (`:8011`) — FastAPI Internal Ops BFF
- `core-business` (`:8001`), `integration-ingestion` (`:8002`), `application-intelligence` (`:8003`), `ai-processing` (`:8004`)
- `celery-worker` — dedicated RabbitMQ/Redis queues (`jira.sync`, `confluence.sync`, `ai.extract`, `knowledge.publish`, `demo.cleanup`)
- `postgres` (`pgvector/pgvector:pg16`), `redis` (`redis:7.4-alpine`), `rabbitmq` (`rabbitmq:3.13-management-alpine`)

## 4. Kubernetes / OpenShift Deployment Reference
- Python 4.0 manifests: `infrastructure/kubernetes/veritas-python-platform.yaml` (non-root SCC compatible, read-only root fs, default-deny NetworkPolicies, explicit probes, KEDA queue-depth scaling note).
- Frontend static bundle: build via `npm run build` and serve `dist/` from edge Ingress/CDN.

## 5. Database Migration Dry-Run (Non-Destructive)
```bash
python3 migrations/postgres/migrate_sqlite_to_pg.py
```
Inspects all **43 tables / 142 rows** in read-only mode with SHA-256 sample checksums before executing approved Alembic `0001_domain_schemas.py` migrations on PostgreSQL.
