# 08 — API Reference

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Complete reference for all **32 Express API routes** (plus the production SPA fallback) implemented in `server.mjs`. Machine-readable specification: [openapi.yaml](openapi.yaml).

---

## Table of Contents

- [Conventions & Authentication](#conventions--authentication)
- [Quick Route Matrix (All 32 API Endpoints)](#quick-route-matrix-all-32-api-endpoints)
- [Public Intake Endpoints](#public-intake-endpoints)
- [Health & Authentication Endpoints](#health--authentication-endpoints)
- [Portal & Request Endpoints](#portal--request-endpoints)
- [Form Builder, Settings & User Management (Admin)](#form-builder-settings--user-management-admin)
- [LiteLLM AI Endpoints](#litellm-ai-endpoints)
- [MCP Settings & Connections Endpoints (Admin)](#mcp-settings--connections-endpoints-admin)
- [Knowledge Base Endpoints](#knowledge-base-endpoints)
- [Demo Reset & SPA Fallback](#demo-reset--spa-fallback)
- [Common HTTP Status Codes](#common-http-status-codes)

---

## Conventions & Authentication

- **Base URL:** `http://localhost:3000` (configurable via `PORT`).
- **Content-Type:** `application/json` (public intake routes enforce a `128kb` JSON body limit).
- **Authenticated Endpoints:** Require header `Authorization: Bearer <token>`. Tokens are opaque 32-byte random hex/base64url strings stored SHA-256 hashed in `auth_sessions` (12-hour TTL).
- **Error Envelope:** `{ "error": "<human-readable message>" }` (validation endpoints may include `fieldErrors`).
- **Cache Control:** `GET /api/public/intake/config` returns `Cache-Control: no-store`.

---

## Quick Route Matrix (All 32 API Endpoints)

| # | Method | Path | Auth / Role | Rate Limit | `server.mjs` Line |
| :-: | :--- | :--- | :--- | :--- | ---: |
| 1 | `GET` | `/api/public/intake/config` | Public | 120/min IP, 600 global | 316 |
| 2 | `POST` | `/api/public/intake/follow-ups` | Public | 12/10m IP, 60 global | 346 |
| 3 | `POST` | `/api/public/intake/requests` | Public | 10/15m IP, 60 global | 391 |
| 4 | `GET` | `/api/health` | Public | None | 425 |
| 5 | `GET` | `/api/auth/status` | Public | None | 434 |
| 6 | `POST` | `/api/auth/claim-admin` | Public (locked once claimed or passcode set) | None | 459 |
| 7 | `POST` | `/api/auth/login` | Public (internal roles only) | 15/15m IP, 120 global | 486 |
| 8 | `POST` | `/api/auth/logout` | Public (revokes token if supplied) | None | 531 |
| 9 | `POST` | `/api/auth/set-password` | `requireAuth` (self or admin) | None | 543 |
| 10 | `GET` | `/api/portal` | `requireAuth` (role-scoped) | None | 590 |
| 11 | `POST` | `/api/requests` | `requireAuth` + `admin` | None | 599 |
| 12 | `PATCH` | `/api/requests/:id` | `requireAuth` (role/owner scoped) | None | 649 |
| 13 | `PUT` | `/api/questions/:id` | `requireAuth` + `admin` | None | 819 |
| 14 | `POST` | `/api/questions` | `requireAuth` + `admin` | None | 831 |
| 15 | `DELETE` | `/api/questions/:id` | `requireAuth` + `admin` | None | 847 |
| 16 | `POST` | `/api/questions/reorder` | `requireAuth` + `admin` | None | 859 |
| 17 | `PUT` | `/api/settings` | `requireAuth` + `admin` | None | 871 |
| 18 | `PUT` | `/api/users/:id` | `requireAuth` + `admin` | None | 883 |
| 19 | `POST` | `/api/users` | `requireAuth` + `admin` | None | 907 |
| 20 | `GET` | `/api/ai/status` | `requireAuth` | None | 936 |
| 21 | `GET` | `/api/ai/settings` | `requireAuth` + `admin` | None | 945 |
| 22 | `PUT` | `/api/ai/settings` | `requireAuth` + `admin` | None | 957 |
| 23 | `POST` | `/api/ai/follow-ups` | `requireAuth` | None | 973 |
| 24 | `GET` | `/api/mcp/settings` | `requireAuth` + `admin` | None | 986 |
| 25 | `PUT` | `/api/mcp/settings` | `requireAuth` + `admin` | None | 1003 |
| 26 | `GET` | `/api/mcp/connections` | `requireAuth` + `admin` | None | 1031 |
| 27 | `POST` | `/api/mcp/connections` | `requireAuth` + `admin` | None | 1081 |
| 28 | `PUT` | `/api/mcp/connections/:id` | `requireAuth` + `admin` | None | 1085 |
| 29 | `DELETE` | `/api/mcp/connections/:id` | `requireAuth` + `admin` | None | 1089 |
| 30 | `GET` | `/api/requests/:id/knowledge-base` | `requireAuth` (admin, reviewer, or assignee) | None | 1107 |
| 31 | `POST` | `/api/requests/:id/knowledge-base/generate` | `requireAuth` (admin, reviewer, or assignee) | None | 1140 |
| 32 | `POST` | `/api/reset-demo` | `requireAuth` + `admin` (+ `VERITAS_DEMO_MODE=true`) | None | 1214 |
| — | `GET` | `*` (SPA fallback, prod only) | Public | None | 1235 |

---

## Public Intake Endpoints

### `GET /api/public/intake/config`
Returns non-sensitive portal settings and currently visible questions (`is_visible = 1`) ordered by `sort_order`. Does **not** return users, requests, credentials, LiteLLM settings, or MCP settings.
- **Headers:** `Cache-Control: no-store`.
- **200 Response:** `{ settings: PortalSettings, questions: Question[] }`.
- **429:** Rate limit exceeded.

### `POST /api/public/intake/follow-ups`
Generates contextual follow-up questions for an in-progress public intake submission using runtime `litellm_settings` (with deterministic mock fallback when enabled and unconfigured/unreachable).
- **Body limit:** `128kb`.
- **Sanitization:** Strips internal environment variable names, endpoint host details, and raw upstream error strings before responding.
- **200 Response:** `{ status, source, questions: AiFollowUpQuestion[], message? }`.
- **400 / 429:** Invalid request payload or rate limit exceeded.

### `POST /api/public/intake/requests`
Creates a new intake request (`status: "submitted"`, `submitter_id: "public-intake"`, `is_demo_fixture: 0`).
- **Body limit:** `128kb`.
- **Validation (`backend/intakeValidation.mjs`):**
  - Honeypot field `website` must be empty.
  - Core metadata fields validated for requiredness, email format, allowed enum values (`category`, `priority`, `environment`), and bounded lengths.
  - Only **active-branch visible** questions are validated as required; hidden branch fields are ignored.
  - `submissionsOpen` must be `true` and selected `category` must be enabled (`403` otherwise).
- **201 Response:** `{ id: "NFT-2026-XXXX", status: "submitted", createdAt }`.
- **400 / 403 / 429:** Validation error, submissions paused/track disabled, or rate limit exceeded.

---

## Health & Authentication Endpoints

### `GET /api/health`
Returns server liveness metadata (does not probe external LiteLLM or MCP services).
- **200 Response:** `{ ok: true, service: "veritas-nft", ... }`.

### `GET /api/auth/status`
Reports bootstrap status for the internal staff sign-in screen.
- **200 Response:** `{ needsAdminClaim, passcodeConfigured, demoMode, primaryAdminEmail? }`.
- **Note:** `primaryAdminEmail` is returned **only** when `needsAdminClaim === true` (first-run bootstrap before any admin credential exists).

### `POST /api/auth/claim-admin`
One-time first-run bootstrap endpoint that sets the primary admin account's salted `scrypt` password and opens a 12-hour session.
- **403:** Disabled when `VERITAS_ADMIN_PASSCODE` is set in env.
- **409:** Already claimed (`user_credentials` already contains admin credential).
- **200 Response:** `{ token, user }`.

### `POST /api/auth/login`
Authenticates internal users (`admin`, `reviewer`, `team_member`) via email + password.
- Checks `VERITAS_ADMIN_PASSCODE` (SHA-256 constant-time match) for `admin` if configured, or salted `scrypt` hash in `user_credentials`.
- Rejects `submitter` accounts and inactive users (`401`).
- **200 Response:** `{ token, user }`.
- **401 / 429:** Invalid credentials or rate limit exceeded.

### `POST /api/auth/logout`
Deletes the caller's session token hash from `auth_sessions` (if provided). Always returns `200`.

### `POST /api/auth/set-password`
Sets password for an internal user (`admin`, `reviewer`, `team_member`).
- **Self update:** Requires `currentPassword`.
- **Admin update for another user:** Does not require target's `currentPassword`; **revokes existing sessions** for that target user.
- **400:** Rejects weak/invalid password or attempts to provision password for a `submitter` account.

---

## Portal & Request Endpoints

### `GET /api/portal`
Returns full role-scoped portal state (`settings`, `users`, `questions`, `requests`, `demoMode`, and viewer metadata).
- Hides requests with `is_demo_fixture = 1` unless `VERITAS_DEMO_MODE=true`.
- Scopes `team_member` strictly to requests where `assignee_id === req.authUser.id`.

### `POST /api/requests` (`admin` only)
Creates a request internally, deriving `submitterId`/`submitterName`/`submitterEmail` from `req.authUser`.
- **Note:** Unlike `POST /api/public/intake/requests`, this route does **not** currently invoke `validatePublicIntakeSubmission` on `answers`.

### `PATCH /api/requests/:id`
Updates a request based on the caller's role:
- **`admin` / `reviewer`:** Can update status, priority, `reviewerNotes`, `dueDate`, `assigneeId`/`assigneeName`, `coordinationStatus`, `nextStep`, `executionReport`, and metadata. Sets `reviewerId`/`reviewerName` from session on triage/assignment.
- **`team_member`:** Must be the assigned owner (`existing.assigneeId === req.authUser.id`, else `403`). Can update `status` (`in_progress`/`completed`), `coordinationStatus`, `nextStep`, and `executionReport`.
- **Auto-trigger:** When status transitions into `assigned`, triggers MCP Knowledge Base generation (if `mcp_settings.enabled && auto_run_on_assign`). Errors during auto-generation are caught silently.

---

## Form Builder, Settings & User Management (Admin)

All require `requireAuth` + `requireRole('admin')`:

- **`POST /api/questions`:** Creates a new intake question.
- **`PUT /api/questions/:id`:** Updates question metadata, options, requiredness, visibility, or `condition_json`.
- **`DELETE /api/questions/:id`:** Deletes question and clears any orphaned `condition_json` pointing to it.
- **`POST /api/questions/reorder`:** Persists new `sort_order` values from ordered question ID list.
- **`PUT /api/settings`:** Updates singleton `portal_settings` (`portalName`, `portalTagline`, `submissionsOpen`, `pausedMessage`, `announcementBanner`, `enabledCategories`, `triageSlaHours`, `standardLeadTimeDays`, `showSlaGuidance`, `requireArchitectureLink`).
- **`POST /api/users`:** Creates a new user record.
- **`PUT /api/users/:id`:** Updates user profile, role, specialties, or `active` status.

> **Validation Note:** These admin CRUD routes perform lighter validation than public intake, LiteLLM settings, or MCP settings. See [Known Limitations](../06-operations-and-quality/23-known-limitations-and-technical-debt.md).

---

## LiteLLM AI Endpoints

### `GET /api/ai/status` (`requireAuth`)
Returns effective LiteLLM operational status (`configured`, `source`, `effectiveMode`, runtime non-secret settings summary). Never exposes `LITELLM_API_KEY`.

### `GET /api/ai/settings` (`admin`)
Returns runtime `litellm_settings` row plus env configuration status (boolean flags only, never secrets).

### `PUT /api/ai/settings` (`admin`)
Validates and persists non-secret runtime settings in `litellm_settings`:
- `enabled`: strict boolean
- `model`: string (optional alias)
- `timeoutMs`: bounded integer
- `mockFallbackEnabled`: strict boolean
- `maxQuestions`: bounded integer
Returns `400` on invalid types (e.g., string `"true"` instead of boolean `true`).

### `POST /api/ai/follow-ups` (`requireAuth`)
Internal endpoint for generating follow-up questions with fuller diagnostic metadata than the sanitized public route (still never exposes secret values).

---

## MCP Settings & Connections Endpoints (Admin)

### `GET /api/mcp/settings` (`admin`)
Returns `mcp_settings` singleton, source-authorization readiness flag (`sourceAuthConfigured: false`), env-var presence status, and allowed read-only tool catalog.

### `PUT /api/mcp/settings` (`admin`)
Validates and persists global MCP settings.
- **Fail-Closed Enforcement:** Rejects `mode: "live_mcp"` with HTTP `403` because `isSourceAuthorizationConfigured()` returns `false`.
- Enforces read-only tool allowlist (`jira_search_issues`, `jira_get_issue`, `jira_get_acceptance_criteria`, `confluence_search_pages`, `confluence_get_page`).

### `GET /api/mcp/connections` (`admin`)
Lists configured Jira/Confluence MCP connection metadata from `mcp_connections` (endpoint URL, `secretEnvVar` **name only**, scopes, tools, timeout, enabled flag, env presence boolean).

### `POST /api/mcp/connections` / `PUT /api/mcp/connections/:id` / `DELETE /api/mcp/connections/:id` (`admin`)
Creates, updates, or deletes an MCP connection record.
- Validates `connector` in `['jira', 'confluence']`.
- Validates `endpointUrl` via `validateSafeOutboundUrl()` (rejects loopback, RFC1918 private IPs, metadata IPs, embedded credentials, non-HTTP(S)).
- Ensures `secretEnvVar` contains only an environment variable identifier name, never a literal token.

---

## Knowledge Base Endpoints

Authorized strictly for `admin`, `reviewer`, or the assigned `team_member` (`assignee_id === req.authUser.id`):

### `GET /api/requests/:id/knowledge-base`
Fetches persisted knowledge base record from `request_knowledge_bases` (or empty/not-generated state).

### `POST /api/requests/:id/knowledge-base/generate`
Generates/regenerates the knowledge base for a request.
- Request status must be `assigned`, `in_progress`, or `completed` (otherwise `400`).
- `scenarioOverride` request parameter is honored **only** when `VERITAS_DEMO_MODE=true`.
- Returns **`403`** when `kb.status === 'auth_required'` (fail-closed real MCP mode).

---

## Demo Reset & SPA Fallback

### `POST /api/reset-demo` (`admin`)
Resets seeded demo fixtures. Rejected (`403`) unless `VERITAS_DEMO_MODE === 'true'`.

### `GET *` (Production Only)
Mounted only when `NODE_ENV === 'production'` and `dist/` exists; serves `dist/index.html` for non-API routes.

---

## Common HTTP Status Codes

| Code | Meaning in Veritas NFT |
| :--- | :--- |
| `200` | Success |
| `201` | Public request created (`POST /api/public/intake/requests`) |
| `400` | Validation failure, invalid field type, unsupported status/action, or `submitter` password provisioning attempt |
| `401` | Missing/expired/invalid Bearer token or invalid login credentials |
| `403` | Insufficient role, non-assigned team member, submissions paused, disabled track, demo-only route disabled, or fail-closed `live_mcp` |
| `404` | Request, question, user, or connection not found |
| `409` | Admin claim already completed |
| `429` | In-memory sliding-window rate limit exceeded |
| `500` | Unhandled server or Python DB bridge error |
