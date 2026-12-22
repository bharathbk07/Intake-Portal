# Veritas Architecture 4.0 — Python-Native Backend Architecture

## Logical Topology

```text
React + TypeScript Micro-Frontends (Vite build -> Static Ingress)
                      |
        +-------------+-------------+
        |                           |
  Public BFF (FastAPI)      Internal BFF (FastAPI)
   /api/public/v1/*          /api/internal/v1/*
        |                           |
        +-------------+-------------+
                      |  Zero Trust Boundary (strip spoofed headers, reject `vlab_` tokens)
    +-----------------+-----------------+-----------------+
    |                 |                 |                 |
Core Business   Integration/Ingest  App Intelligence   AI Processing
  (FastAPI)         (FastAPI)          (FastAPI)         (FastAPI)
    |                 |                 |                 |
    +-----------------+-----------------+-----------------+
                      |                 |
              RabbitMQ + Celery   PostgreSQL 16 + pgvector
                                  (core/integration/intelligence/ai/demo)
```

## Quick Commands

### Run the zero-dependency Python 3.11+ server locally (in this container)
```bash
PORT=8000 python3 python_runtime/server.py
```

### Run the Python verification suite
```bash
python3 -m unittest tests/python/test_arch4.py -v
```

### Inspect SQLite -> PostgreSQL migration plan (read-only dry run)
```bash
python3 migrations/postgres/migrate_sqlite_to_pg.py
```

### Launch full FastAPI microservices stack (Docker / container host)
```bash
docker compose -f infrastructure/docker/docker-compose.python.yml up --build
```

## Experience Lab Isolation
- `demo/veritas_demo/__init__.py` issues HMAC-SHA256 signed `vlab_` tokens held strictly in JS memory.
- Enterprise APIs (`veritas_security.is_demo_token`) reject all `vlab_` tokens with HTTP `401`.
- Persona switches rotate the active token `jti` immediately, revoking the prior token.
- Restricted documents are stripped for `team_member`, and external MCP endpoint creation returns HTTP `403`.
