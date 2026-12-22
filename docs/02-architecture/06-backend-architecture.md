# 06 — Backend Architecture

> **Current Status Banner (`2026-12-22`):** This document describes the original Express + Python subprocess bridge design. For the latest **Veritas Architecture 4.0 Python-native backend**, FastAPI microservices, in-process Python runtime (`python_runtime/server.py`), and measured benchmarks (**14.3× throughput on `/api/public/v1/intake/config`**), see [Python Backend Architecture](../architecture/python-backend.md) and [Node-to-Python Migration Matrix](../migration/node-to-python-matrix.md).

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Architecture of `server.mjs` and all 5 modules under `backend/`, request lifecycle pipeline, middleware, rate limiting, Python subprocess bridge, and error handling.

---

## Table of Contents

- [Module Responsibilities](#module-responsibilities)
- [Express Server Lifecycle (`server.mjs`)](#express-server-lifecycle-servermjs)
- [Rate Limiting Strategy](#rate-limiting-strategy)
- [Node.js ↔ Python Database Bridge](#nodejs--python-database-bridge)
- [Request Middleware & Error Handling](#request-middleware--error-handling)
- [Auto-Trigger on Assignment](#auto-trigger-on-assignment)
- [Known Backend Technical Debt](#known-backend-technical-debt)

---

## Module Responsibilities

| Module | Language | Role |
| :--- | :--- | :--- |
| `server.mjs` | Node.js ESM | HTTP server, middleware, rate limiters, 32 API routes, role/ownership checks, Python bridge, Vite/static serving. |
| `backend/authService.mjs` | Node.js ESM | Password hashing (`scrypt` 64-byte + random salt), `timingSafeEqual` verification, env admin passcode SHA-256 comparison, session token generation & hashing, `INTERNAL_ROLES`, fail-closed `isSourceAuthorizationConfigured()`. |
| `backend/intakeValidation.mjs` | Node.js ESM | Public intake schema validation, honeypot check, email/date/enum/length bounds, active-branch evaluation synchronized with frontend. |
| `backend/litellmService.mjs` | Node.js ESM | LiteLLM `/chat/completions` client, timeout via `AbortSignal`, JSON response parsing, deterministic mock follow-up generator, KB synthesis helper. |
| `backend/mcpKnowledgeService.mjs` | Node.js ESM | `validateSafeOutboundUrl()` SSRF filter, read-only tool allowlist (`5` tools), MCP JSON-RPC client (`redirect: 'error'`), synthetic demo KB generator, env status inspection. |
| `backend/db_service.py` | Python 3.11 | SQLite WAL persistence, schema creation, idempotent migrations, seeding, strict settings validation, JSON action dispatcher over `stdin`/`stdout`. |

---

## Express Server Lifecycle (`server.mjs`)

1. Loads `.env` via `dotenv`.
2. Creates Express app and calls `app.disable('x-powered-by')`.
3. Configures JSON body parsing (`128kb` cap on public intake routes; standard JSON parser for internal routes).
4. Registers **public endpoints** (`/api/public/intake/*`, `/api/health`, `/api/auth/status`, `/api/auth/claim-admin`, `/api/auth/login`, `/api/auth/logout`).
5. Registers **authenticated endpoints** protected by `requireAuth` and, where restricted, `requireRole('admin')`.
6. Registers **SPA host**:
   - When `NODE_ENV === 'production'` and `dist/` exists: serves static `dist/` + `app.get('*')` fallback to `dist/index.html`.
   - Otherwise: creates Vite dev server in middleware mode (`createViteServer`).
7. Listens on `process.env.PORT || 3000`.

---

## Rate Limiting Strategy

`server.mjs` uses an **in-memory `Map`-backed sliding-window rate limiter** across 4 sensitive endpoints:

| Endpoint | Per-IP Limit | Global Limit | Window |
| :--- | ---: | ---: | :--- |
| `GET /api/public/intake/config` | 120 | 600 | 1 minute |
| `POST /api/public/intake/follow-ups` | 12 | 60 | 10 minutes |
| `POST /api/public/intake/requests` | 10 | 60 | 15 minutes |
| `POST /api/auth/login` | 15 | 120 | 15 minutes |

When a limit is exceeded, the server responds with HTTP `429 Too Many Requests`.

> **Important Limitation:** `app.set('trust proxy', ...)` is **not** configured. Behind a reverse proxy or Cloud Run ingress, `req.ip` may resolve to the proxy IP, causing all users to share a single IP bucket. State also resets on process restart and is not shared across multiple instances.

---

## Node.js ↔ Python Database Bridge

`callDbService(action, payload)` in `server.mjs:63`:

1. Spawns a fresh child process: `python3 backend/db_service.py`.
2. Writes a JSON envelope `{ action, payload }` to `stdin` and closes `stdin`.
3. Inside `db_service.py`:
   - Connects to `VERITAS_DB_PATH` (default `data/veritas_nft.db`) with `timeout=10.0`, `PRAGMA journal_mode=WAL;`, `PRAGMA foreign_keys=ON;`.
   - Runs idempotent schema init, seed checks, and migrations.
   - Dispatches `action` inside `handle_action(action, payload)`.
   - Serializes JSON `{ ok: true|false, ... }` to `stdout`.
4. Node.js buffers `stdout`/`stderr`, parses JSON on process exit, and returns or throws.

**Trade-off:** Strong process isolation and zero native Node SQLite addon compilation issues, but significant CPU/latency overhead per request under concurrency and **no spawn timeout or max stdout buffer limit**.

---

## Request Middleware & Error Handling

- **`requireAuth`:** Extracts Bearer token from `Authorization` header, hashes with SHA-256, looks up active non-expired row in `auth_sessions` joined with `users`, attaches `req.authUser` and rejects `submitter` or inactive users with `401`.
- **`requireRole(...roles)`:** Checks `roles.includes(req.authUser.role)`, returning `403` on mismatch.
- **Knowledge Base authorization:** Checks inline that `req.authUser.role` is `admin` or `reviewer`, OR `team_member` where `existing.assigneeId === req.authUser.id`.
- **Consistent JSON errors:** Routes return `{ error: "..." }` with appropriate status codes (`400`, `401`, `403`, `404`, `409`, `429`, `500`).

---

## Auto-Trigger on Assignment

Inside `PATCH /api/requests/:id` (`server.mjs:784`), whenever a request transitions into `status === 'assigned'` (from any other status):

- Loads `mcp_settings` and `mcp_connections`.
- If `enabled && autoRunOnAssign`, calls `generateRequestKnowledgeBase(...)` and persists the result to `request_knowledge_bases`.
- Errors during auto-generation are **caught and suppressed** so assignment itself never fails due to MCP availability (though operators currently get no alert/log beyond stderr).

---

## Known Backend Technical Debt

1. **No spawn timeout / stdout cap** on `python3 backend/db_service.py`.
2. **Incomplete input validation** on admin CRUD routes (`POST/PUT /api/questions`, `PUT /api/settings`, `POST/PUT /api/users`) and `POST /api/requests` (`answers` not passed through `validatePublicIntakeSubmission`).
3. **No `trust proxy` configuration** for accurate client IP rate limiting.
4. **No HTTP security header middleware** (CSP, HSTS, X-Content-Type-Options, Referrer-Policy, frame-ancestors).
5. **No structured logger / request correlation IDs.**
6. **Hardcoded `demo` / `submitter` leftovers:** `PATCH /api/requests/:id` still includes a legacy `submitter` branch, and `backend/db_service.py:1800` contains a stale comment mentioning persona checks.
