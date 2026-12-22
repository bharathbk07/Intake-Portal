# Veritas Architecture 4.0 — Target-State Platform Architecture

**Last Reviewed:** 2026-12-22

## Architectural Vision
Veritas NFT's target production state is a **Python-native, Zero Trust, cloud-native Engineering Intelligence Platform** with React + TypeScript micro-frontends served statically at the edge and **zero Node.js application server at runtime**.

```mermaid
flowchart TB
  subgraph Clients["React + TypeScript (Vite Static Build)"]
    PUB["Public Intake"]
    INT["Internal Workspaces"]
    INTEL["Application Intelligence"]
    ADM["Modular Admin"]
    DEMO["Experience Lab (/demo)"]
  end

  GW["Ingress / API Gateway (TLS, WAF, Header Hygiene)"]

  subgraph BFF["FastAPI BFF Boundaries"]
    PBFF["Public BFF\n/api/public/v1"]
    IBFF["Internal BFF\n/api/internal/v1"]
    DBFF["Demo BFF\n/api/demo/v1"]
  end

  subgraph Services["Python 3.12 FastAPI Microservices"]
    CORE["Core Business\n(:8001)"]
    ING["Integration & Ingestion\n(:8002)"]
    APPINTEL["Application Intelligence\n(:8003)"]
    AI["AI Processing\n(:8004)"]
  end

  subgraph AsyncData["Target Data & Async Plane"]
    PG[("PostgreSQL 16 + pgvector\ncore / integration / intelligence / ai / demo")]
    RD[("Redis\nCache, Rate Limits, Idempotency")]
    MQ[["RabbitMQ\nDomain Events & Outbox Relay"]]
    CW["Celery Workers\n9 Dedicated Queues"]
  end

  Clients --> GW
  GW --> PBFF & IBFF & DBFF
  PBFF --> CORE & AI
  IBFF --> CORE & ING & APPINTEL
  CORE & ING & APPINTEL --> PG
  CORE --> MQ
  MQ --> CW
  CW --> ING & AI & APPINTEL
  PBFF & CORE --> RD
```

## Implementation Status Summary
| Layer | Status |
| :--- | :--- |
| React 19 UI, Experience 2.0 assets, lazy loading, ErrorBoundaries | **Implemented & verified** |
| Shared Python packages (`contracts`, `security`, `telemetry`, `common`, `database`) | **Implemented & verified** |
| Executable Python 3.11 in-process server (`python_runtime/server.py`) | **Implemented & verified** (10/10 tests + live benchmark) |
| Python Experience Lab (`demo/veritas_demo/`) | **Implemented & verified** (12/12 Node + Python isolation tests) |
| FastAPI BFFs & 4 FastAPI microservices + Celery worker spec | **Implemented** (awaiting FastAPI/container runtime verification) |
| Alembic `0001_domain_schemas.py` & `migrate_sqlite_to_pg.py` | **Dry-run verified** (43 tables / 142 rows) |
| `Dockerfile.python`, `docker-compose.python.yml`, K8s/OpenShift YAML, Python CI | **Artifacts created** (not yet executed on cluster) |
| Full legacy admin/CRUD/intelligence write route port to FastAPI routers | **Partially implemented** |
| Live PostgreSQL/pgvector, Redis, RabbitMQ, Celery, OIDC, Jira/Confluence MCP | **Blocked by environment / credentials** |
