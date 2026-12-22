# 18 — Performance and Scalability

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Architectural bottleneck analysis, latency drivers, resource characteristics, and scalability roadmap based strictly on the current source code (no fabricated benchmark numbers).

---

## Table of Contents

- [Current Performance Profile](#current-performance-profile)
- [Primary Bottlenecks Identified in Code](#primary-bottlenecks-identified-in-code)
- [Endpoint Latency Characteristics](#endpoint-latency-characteristics)
- [Database Scaling Considerations](#database-scaling-considerations)
- [Frontend Bundle & Payload Considerations](#frontend-bundle--payload-considerations)
- [Scalability Roadmap](#scalability-roadmap)
- [Recommended Benchmark Plan](#recommended-benchmark-plan)

---

## Current Performance Profile

No formal load-test or benchmark results exist in this repository snapshot. The architectural analysis below identifies structural ceilings directly visible in the code:

Veritas NFT is engineered as a **low-to-moderate traffic single-node internal portal** (tens to low hundreds of requests/day). Under concurrent burst traffic, two design choices dominate latency and throughput:
1. Spawning a new `python3` OS process for every database action (`server.mjs:63`).
2. SQLite single-writer locking + unindexed full-table scans on `requests` and `auth_sessions`.

---

## Primary Bottlenecks Identified in Code

| Bottleneck | Location | Mechanism | Impact Under Load |
| :--- | :--- | :--- | :--- |
| **Process-per-DB-call Python spawn** | `server.mjs:63` | Every API call spawns `python3 backend/db_service.py`, imports stdlib, opens SQLite, runs `init_schema` + 4 migration checks + `seed_initial_data`, executes query, exits. | High CPU overhead (~tens of ms per spawn before SQL even runs); rapid process exhaustion under concurrent bursts. |
| **No spawn timeout / buffer limit** | `server.mjs:63` | Hung DB subprocesses never time out; large JSON payloads accumulate unbounded in memory. | Risk of event-loop memory pressure and hung HTTP responses. |
| **Repeated idempotent DDL/migration checks** | `backend/db_service.py:1367-1372` | Every `handle_action()` call executes `init_schema()`, `seed_initial_data()`, and 4 migration functions. | Adds unnecessary write/read statements on every single API request. |
| **SQLite single-writer contention** | `data/veritas_nft.db` | WAL permits concurrent readers, but only one writer at a time (`busy_timeout=10s`). | Write bursts (submissions, logins creating `auth_sessions`, concurrent edits) serialize and may throw `database is locked` past 10s. |
| **`next_request_id()` full scan + race** | `backend/db_service.py:1352` | Scans all `requests.id` rows without `BEGIN IMMEDIATE` or sequence table. | O(N) scan and potential PK collision under simultaneous submissions. |
| **Full-state payload on `GET /api/portal`** | `backend/db_service.py` | Returns all visible requests (including full `answers_json`, `activity_log_json`, `execution_report_json`) plus all users and 77 questions in one JSON response. | Response size grows linearly with historical request count (no pagination). |
| **In-memory rate limiters** | `server.mjs` | Local `Map` state per Node process. | Prevents horizontal scaling without shared store (Redis/gateway). |
| **External LiteLLM call latency** | `backend/litellmService.mjs` | Synchronous wait up to `timeoutMs` (default `12000ms`). | Slow LLM providers hold open HTTP sockets (mitigated by `AbortSignal`). |

---

## Endpoint Latency Characteristics

- **Fastest (in-memory only):** `GET /api/health`.
- **Moderate (1 Python spawn + read):** `GET /api/public/intake/config`, `GET /api/auth/status`, `GET /api/ai/settings`, `GET /api/mcp/settings`.
- **Heavier (1–3 Python spawns):** `PATCH /api/requests/:id` when transitioning to `assigned` (updates request + loads MCP settings/connections + generates KB + persists KB).
- **Network-bound (external HTTP):** `POST /api/public/intake/follow-ups`, `POST /api/ai/follow-ups` (bounded by `litellm_settings.timeout_ms`, default 12s).

---

## Database Scaling Considerations

- **Missing Secondary Indexes:** No indexes on `requests(status)`, `requests(assignee_id)`, `requests(is_demo_fixture)`, `requests(created_at)`, or `auth_sessions(expires_at)`.
- **Unbounded Growth:** `activity_log_json` grows per update inside the single `requests` row; expired `auth_sessions` rows are never pruned.

---

## Frontend Bundle & Payload Considerations

- Large single-file components (`IntakeFormView.tsx` 1,833 lines) load eagerly without code-splitting (`React.lazy` is not used).
- Static assets are served by Express in production without explicit compression middleware (`compression` package not installed) — rely on reverse proxy/CDN gzip/Brotli.

---

## Scalability Roadmap

1. **Quick Wins (Single-Node):**
   - Run schema/seed/migration checks **once on startup**, not per request.
   - Add indexes on `requests(is_demo_fixture, status, assignee_id)` and `auth_sessions(expires_at)`.
   - Add spawn timeout + stdout buffer cap, or replace Python bridge with an in-process Node SQLite driver.
   - Add periodic cleanup for expired `auth_sessions`.
2. **Medium Term (Pagination & Concurrency):**
   - Paginate `GET /api/portal` requests list; load full `answers_json`/`activity_log_json` on drawer open.
   - Use an atomic sequence table or `BEGIN IMMEDIATE` for `next_request_id()`.
3. **Enterprise Horizontal Scale:**
   - Migrate SQLite → managed PostgreSQL with connection pooling.
   - Move rate limiting & session storage to Redis or API Gateway.
   - Run MCP KB synthesis asynchronously via a background job queue.

---

## Recommended Benchmark Plan

Before establishing SLOs, run isolated k6/Artillery tests against a disposable database (`VERITAS_DB_PATH=/tmp/bench.db`) measuring p50/p95/p99 latency and error rates across:
- `GET /api/public/intake/config` (50 concurrent VUs)
- `POST /api/public/intake/requests` (20 concurrent VUs — verify zero PK collisions)
- `GET /api/portal` seeded with 500 and 5,000 requests
