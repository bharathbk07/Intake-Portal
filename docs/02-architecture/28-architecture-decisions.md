# 28 — Architecture Decision Records (ADRs)

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Retroactive Architecture Decision Records capturing the key design choices directly evidenced in the Veritas NFT repository, along with context, consequences, and revisit triggers.

---

## ADR Index

- [ADR-001: Single-Server Express + Vite Middleware / Static Serving](#adr-001-single-server-express--vite-middleware--static-serving)
- [ADR-002: Python 3 Subprocess Bridge to SQLite WAL](#adr-002-python-3-subprocess-bridge-to-sqlite-wal)
- [ADR-003: Unauthenticated Public Intake Separated from Internal Auth](#adr-003-unauthenticated-public-intake-separated-from-internal-auth)
- [ADR-004: In-Memory Bearer Tokens with SHA-256 Server Storage](#adr-004-in-memory-bearer-tokens-with-sha-256-server-storage)
- [ADR-005: Dual Client & Server Branching Evaluation](#adr-005-dual-client--server-branching-evaluation)
- [ADR-006: Runtime Non-Secret LiteLLM Config in SQLite, Secrets in Env](#adr-006-runtime-non-secret-litellm-config-in-sqlite-secrets-in-env)
- [ADR-007: Fail-Closed Real MCP Execution Gate](#adr-007-fail-closed-real-mcp-execution-gate)
- [ADR-008: Reversible Demo Fixture Isolation (`is_demo_fixture`)](#adr-008-reversible-demo-fixture-isolation-is_demo_fixture)
- [ADR-009: Consistent Primary Positioning for E2E, Performance & Resilience](#adr-009-consistent-primary-positioning-for-e2e-performance--resilience)

---

## ADR-001: Single-Server Express + Vite Middleware / Static Serving
- **Status:** Accepted (Current)
- **Context:** Portal runs on port `3000` inside preview/container environments without separate reverse-proxy routing between frontend and API.
- **Decision:** `server.mjs` mounts Vite middlewares in dev and serves compiled `dist/` assets with `GET *` fallback when `NODE_ENV=production`.
- **Consequences:** Simple single-port deployment and zero CORS configuration; tightly couples frontend static serving with Node API lifecycle.

## ADR-002: Python 3 Subprocess Bridge to SQLite WAL
- **Status:** Accepted (Dev/QA — Revisit for Production)
- **Context:** Avoids native C++ SQLite Node addon build fragility across container environments.
- **Decision:** `server.mjs` spawns `python3 backend/db_service.py` per DB action using `stdin`/`stdout` JSON against SQLite (`WAL`, `foreign_keys=ON`).
- **Consequences:** Zero extra dependencies and clean process isolation; incurs high spawn overhead per request, lacks spawn timeout/buffer cap, and cannot scale horizontally. **Revisit Trigger:** Move to PostgreSQL (or in-process driver) prior to production rollout.

## ADR-003: Unauthenticated Public Intake Separated from Internal Auth
- **Status:** Accepted (Current)
- **Context:** Requiring submitter accounts creates intake friction across engineering teams.
- **Decision:** Expose narrowly scoped unauthenticated `/api/public/intake/*` endpoints with honeypot, `128kb` body cap, active-branch validation, and rate limits; restrict login strictly to `admin`, `reviewer`, and `team_member`.
- **Consequences:** Zero-friction submission without leaking internal data; removes built-in anonymous status tracking and leaves `SubmitterDashboard.tsx` legacy/unreachable.

## ADR-004: In-Memory Bearer Tokens with SHA-256 Server Storage
- **Status:** Accepted (Dev/QA — Revisit for Production SSO)
- **Context:** Needed secure internal session tokens immune to cookie CSRF and `localStorage` XSS persistence inside iframe previews.
- **Decision:** Issue 32-byte random Bearer tokens stored only as SHA-256 hashes in `auth_sessions` (12h TTL) and held strictly in JS memory (`inMemoryToken`).
- **Consequences:** Strong token hygiene for Dev/QA; page refresh signs internal users out. **Revisit Trigger:** Replace with enterprise OIDC/SAML SSO + `HttpOnly; Secure; SameSite` cookies in production.

## ADR-005: Dual Client & Server Branching Evaluation
- **Status:** Accepted (Current)
- **Context:** Conditional intake forms need instant UI responsiveness without trusting client validation.
- **Decision:** Evaluate the 5 branching operators on both client (`src/utils/branching.ts`) and server (`backend/intakeValidation.mjs`).
- **Consequences:** Accurate UX and authoritative server enforcement; requires keeping both evaluators logically synchronized via shared tests.

## ADR-006: Runtime Non-Secret LiteLLM Config in SQLite, Secrets in Env
- **Status:** Accepted (Current)
- **Context:** Admins needed to tune `enabled`, `model`, `timeoutMs`, `mockFallbackEnabled`, and `maxQuestions` without restarting Node.js, while keeping credentials out of the database and UI.
- **Decision:** Store non-secret settings in singleton `litellm_settings` with strict boolean/int validation; keep `LITELLM_BASE_URL` and `LITELLM_API_KEY` exclusively in server environment variables.
- **Consequences:** Operational agility with safe secret boundaries.

## ADR-007: Fail-Closed Real MCP Execution Gate
- **Status:** Accepted (Current — Security Mandate)
- **Context:** Connecting shared Jira/Confluence service tokens without verifying per-user source ACLs risks leaking restricted issues/pages.
- **Decision:** Hardcode `isSourceAuthorizationConfigured()` to return `false` (`backend/authService.mjs:20`), rejecting `live_mcp` with HTTP `403` and restricting tools strictly to 5 read-only operations.
- **Consequences:** Prevents accidental data exposure while allowing connection CRUD, SSRF checks, and demo KB UX to mature safely.

## ADR-008: Reversible Demo Fixture Isolation (`is_demo_fixture`)
- **Status:** Accepted (Current)
- **Context:** Needed to remove seeded sample requests (`NFT-2026-0104`–`0109`) from normal Dev/QA queues without risking destructive deletion of real or unidentified records.
- **Decision:** Add `requests.is_demo_fixture` via migration `2026_12_isolate_demo_fixtures_v1` matching both ID and seeded title; filter out rows with `is_demo_fixture = 1` unless `VERITAS_DEMO_MODE=true`.
- **Consequences:** Safe, reversible separation between demo previews and QA data.

## ADR-009: Consistent Primary Positioning for E2E, Performance & Resilience
- **Status:** Accepted (Current)
- **Context:** Portal initially emphasized only End-to-End as primary despite non-functional testing encompassing Performance and Resilience equally.
- **Decision:** Present **End-to-End**, **Performance**, and **Resilience** consistently as primary focus tracks in the intake UI, keeping **Security** supported alongside them.
- **Consequences:** Clearer intake positioning aligned with testing team charter.
