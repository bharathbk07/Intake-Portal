# 26 — Developer Handover Guide

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Practical onboarding playbook so a new engineer or team can take over, unblock, secure, test, and evolve Veritas NFT without relying on the original developer.

---

## Table of Contents

- [First 60 Minutes Onboarding](#first-60-minutes-onboarding)
- [Immediate First Task (Unblock the Build)](#immediate-first-task-unblock-the-build)
- [Mental Model of the Codebase](#mental-model-of-the-codebase)
- [Key Non-Obvious Design Facts ("Gotchas")](#key-non-obvious-design-facts-gotchas)
- [Top 5 Priority Engineering Tasks](#top-5-priority-engineering-tasks)
- [Architecture Reading Order](#architecture-reading-order)

---

## First 60 Minutes Onboarding

1. **Read core orientation docs:**
   - [README.md](../../README.md)
   - [03 — System Architecture](../02-architecture/03-system-architecture.md) (13 Mermaid diagrams)
   - [04 — Codebase Guide](../02-architecture/04-codebase-guide.md)
   - [23 — Known Limitations & Technical Debt](23-known-limitations-and-technical-debt.md)
2. **Verify local runtime:**
   - `node -v` (snapshot used `v22.24.0`)
   - `python3 --version` (snapshot used `3.11.2`)
   - Inspect `data/veritas_nft.db` read-only — **do not run write tests against it**; copy to `/tmp/veritas_dev.db` and pass `VERITAS_DB_PATH`.
3. **Run `npm run lint` (`npx tsc --noEmit`)** to confirm the known `src/data/seedData.ts` blocker firsthand.

---

## Immediate First Task (Unblock the Build)

`src/data/seedData.ts` is missing from `src/data/`. Twelve files import these named exports from it:
- `CATEGORY_META` (metadata for `e2e`, `performance`, `resilience`, `security` — keeping `e2e`, `performance`, and `resilience` as primary focus tracks)
- `STATUS_META` (metadata for `submitted`, `under_review`, `changes_requested`, `assigned`, `in_progress`, `completed`)
- `ROLE_META` (metadata for `admin`, `reviewer`, `team_member`, `submitter`)
- `SECTION_LABELS` (labels for `system_context`, `nfr_targets`, `environment_readiness`, `custom`)
- `INITIAL_PORTAL_STATE` (fallback typed default state matching `PortalState` in `src/types/portal.ts`)

Check the exact imported shapes in `src/types/portal.ts` and the 12 importing files, recreate `src/data/seedData.ts`, and verify both `npm run lint` and `npm run build` pass.

---

## Mental Model of the Codebase

- **Single entry server:** `server.mjs` (Express 4, port 3000) hosts **both** the 32 API routes and the Vite dev middleware / prod `dist/` static files.
- **Zero native Node DB drivers:** Every database query spawns `python3 backend/db_service.py` via stdin/stdout JSON.
- **Dual branching enforcement:** Client UI (`src/utils/branching.ts`) and server validator (`backend/intakeValidation.mjs`) MUST stay synchronized whenever modifying operators or rules.
- **Two-tier auth:** Public intake = NO login, strictly write-only + config + sanitized follow-ups. Internal staff = Bearer session in JS memory only (`inMemoryToken`), `INTERNAL_ROLES = { admin, reviewer, team_member }`.
- **Two external integration paths:** LiteLLM (env credentials + SQLite runtime settings + mock fallback) and Jira/Confluence MCP (SQLite `mcp_connections` + read-only tool allowlist + fail-closed `403` gate).

---

## Key Non-Obvious Design Facts ("Gotchas")

1. **`src/utils/storage.ts` is NOT dead!** Its `localStorage` state helpers are legacy, **but** `formatShortDate` and `formatDateTime` are actively imported by 5 components. Don't delete the whole file blindly!
2. **`SubmitterDashboard.tsx` is dead/unreachable** in normal operation because `submitter` login is disabled (`401`).
3. **Refreshing the browser signs staff out** — intentional consequence of in-memory Bearer tokens (`src/utils/api.ts`).
4. **Boolean serialization in SQLite:** SQLite returns `0`/`1`; Python must cast with `bool(...)` because `PUT /api/ai/settings` rejects non-booleans with `400`.
5. **Fail-closed MCP is intentional:** Do **not** flip `isSourceAuthorizationConfigured()` to `true` in `backend/authService.mjs:20` just to "make live mode work" — that would create a cross-user authorization bypass vulnerability.
6. **4 active env vars are undocumented in `.env.example`:** `PORT`, `NODE_ENV`, `VERITAS_DB_PATH`, `DISABLE_HMR`.
7. **2 env vars in `.env.example` are unused:** `GEMINI_API_KEY`, `APP_URL`.
8. **Demo fixtures are still inside `data/veritas_nft.db`** (`NFT-2026-0104`–`0109`), reversibly isolated via `is_demo_fixture = 1` (hidden when `VERITAS_DEMO_MODE=false`).

---

## Top 5 Priority Engineering Tasks

1. Restore `src/data/seedData.ts` so `npm run lint && npm run build` pass.
2. Add an automated test suite (branching parity, public intake validation, RBAC, fail-closed MCP, LiteLLM settings validation, DB migrations).
3. Remediate High/Medium security items: SSRF + `redirect: 'error'` on `backend/litellmService.mjs`, `trust proxy` configuration, HTTP security headers, spawn timeout/buffer cap, admin CRUD schema validation.
4. Plan migration from spawned Python/SQLite bridge to managed PostgreSQL + enterprise OIDC/SAML SSO.
5. Add CI/CD pipeline, `Dockerfile`, readiness probe, structured logging, and automated backups.

---

## Architecture Reading Order

1. `src/types/portal.ts`
2. `backend/authService.mjs`
3. `backend/intakeValidation.mjs` & `src/utils/branching.ts`
4. `server.mjs`
5. `backend/db_service.py`
6. `backend/litellmService.mjs`
7. `backend/mcpKnowledgeService.mjs`
8. `src/utils/api.ts` → `src/App.tsx` → components
