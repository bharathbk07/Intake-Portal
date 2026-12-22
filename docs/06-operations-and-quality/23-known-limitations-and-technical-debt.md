# 23 — Known Limitations and Technical Debt

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Consolidated, honest inventory of defects, missing capabilities, legacy leftovers, security debt, and architectural trade-offs verified directly in the repository snapshot.

---

## Table of Contents

- [Critical Build Blocker](#critical-build-blocker)
- [Functional & UX Limitations](#functional--ux-limitations)
- [Security & Compliance Debt](#security--compliance-debt)
- [Architecture, Database & Performance Debt](#architecture-database--performance-debt)
- [Code Quality, Legacy & Dependency Debt](#code-quality-legacy--dependency-debt)

---

## Critical Build Blocker

| ID | Issue | Impact | Location |
| :--- | :--- | :--- | :--- |
| TD-00 | **Missing `src/data/seedData.ts`** (`src/data/` is empty) | `npx tsc --noEmit` fails with 12 `TS2307` errors; Vite build blocked until restored. Missing exports: `CATEGORY_META`, `INITIAL_PORTAL_STATE`, `ROLE_META`, `SECTION_LABELS`, `STATUS_META`. | 12 files across `src/` |

---

## Functional & UX Limitations

| ID | Limitation | Impact |
| :--- | :--- | :--- |
| TD-01 | No login-free request status lookup for anonymous submitters | Submitters receive `NFT-2026-XXXX` confirmation only; `changes_requested` coordination must happen out-of-band. |
| TD-02 | No email, Slack, or webhook notifications | Reviewers, assignees, and submitters are not automatically alerted on submission, assignment, or completion. |
| TD-03 | No URL routing (no React Router) | Users cannot bookmark or deep-link directly to `/admin`, `/login`, or a specific request ID. |
| TD-04 | Full page refresh logs internal staff out | Trade-off of storing `inMemoryToken` strictly in JS memory (`src/utils/api.ts`). |
| TD-05 | No live LiteLLM verification | Code path implemented with mock fallback; never tested against a real production LiteLLM endpoint in this snapshot. |
| TD-06 | Live MCP execution intentionally blocked (`403`) | Per-user Jira/Confluence source authorization not implemented. |
| TD-07 | Silent error swallowing on auto-KB assignment trigger | Failed automatic KB generation (`server.mjs:784`) does not alert the reviewer. |
| TD-08 | Dual MCP config source of truth | `computeMcpStatus()` reads `JIRA_MCP_BASE_URL`/`CONFLUENCE_MCP_BASE_URL` env vars while transport reads SQLite `mcp_connections`. |

---

## Security & Compliance Debt

| ID | Issue | Severity | Location |
| :--- | :--- | :--- | :--- |
| TD-09 | No enterprise SSO / OIDC / SAML or MFA | High | `backend/authService.mjs` |
| TD-10 | `LITELLM_BASE_URL` skips `validateSafeOutboundUrl()` and `generateAiFollowUps` omits `redirect: 'error'` | High | `backend/litellmService.mjs` |
| TD-11 | Missing `app.set('trust proxy', ...)` causes inaccurate client IP rate limiting behind proxies | Medium | `server.mjs` |
| TD-12 | Missing HTTP security headers (CSP, HSTS, X-Content-Type-Options, Referrer-Policy, frame-ancestors) | Medium | `server.mjs` |
| TD-13 | Light input validation on admin CRUD routes (`questions`, `settings`, `users`) and `POST /api/requests` (`answers`) | Medium | `server.mjs` |
| TD-14 | Unencrypted SQLite file at rest; no backup/restore automation | Medium | `data/veritas_nft.db` |
| TD-15 | No dedicated immutable security audit log table or auth failure logging | Low | `backend/db_service.py`, `server.mjs` |
| TD-16 | `GET /api/auth/status` returns `primaryAdminEmail` before first-run claim | Low | `server.mjs:434` |
| TD-17 | Expired rows in `auth_sessions` are never purged | Low | `backend/db_service.py` |

---

## Architecture, Database & Performance Debt

| ID | Issue | Location |
| :--- | :--- | :--- |
| TD-18 | Spawning a new `python3` process on every DB action (no timeout, no stdout buffer cap) | `server.mjs:63` |
| TD-19 | `handle_action()` re-runs `init_schema()`, `seed_initial_data()`, and 4 migration checks on **every** API call | `backend/db_service.py:1367-1372` |
| TD-20 | `next_request_id()` scans all rows without `BEGIN IMMEDIATE` (race potential) and hardcodes year `2026` | `backend/db_service.py:1352` |
| TD-21 | Single-file SQLite + in-memory rate limiters prevent horizontal multi-replica scaling | `server.mjs`, `data/veritas_nft.db` |
| TD-22 | No secondary indexes on `requests` (`status`, `assignee_id`, `is_demo_fixture`) or `auth_sessions(expires_at)` | `backend/db_service.py` |
| TD-23 | `GET /api/portal` returns full unpaginated request payloads | `backend/db_service.py` |
| TD-24 | No `Dockerfile`, CI/CD workflow, readiness probe, structured logger, metrics, or automated tests | Repository root |

---

## Code Quality, Legacy & Dependency Debt

| ID | Issue | Location |
| :--- | :--- | :--- |
| TD-25 | Large monolithic files (`db_service.py` 2,167 lines; `IntakeFormView.tsx` 1,833; `server.mjs` 1,252; `App.tsx` 1,155; `mcpKnowledgeService.mjs` 1,106; `AdminDashboard.tsx` 1,001) | Across repo |
| TD-26 | Legacy unreachable `SubmitterDashboard.tsx` and `submitter` branches in `server.mjs` / `db_service.py` | Frontend & backend |
| TD-27 | Hybrid `src/utils/storage.ts` mixing dead `localStorage` helpers with active date formatters (`formatShortDate`, `formatDateTime`) | `src/utils/storage.ts` |
| TD-28 | Stale comment `"Demo-only persona check"` | `backend/db_service.py:1800` |
| TD-29 | Unused dependencies (`@google/genai`, `tsx`, `autoprefixer`, `esbuild`) and unused `.env.example` vars (`GEMINI_API_KEY`, `APP_URL`); 4 active env vars missing from `.env.example` (`PORT`, `NODE_ENV`, `VERITAS_DB_PATH`, `DISABLE_HMR`) | `package.json`, `.env.example` |
| TD-30 | No `LICENSE` file or declared license in `package.json`; no formal semantic versioning or release tags | Repository root |
