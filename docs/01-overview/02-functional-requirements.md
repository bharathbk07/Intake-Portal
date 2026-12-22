# 02 — Functional Requirements

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Complete catalog of functional requirements (`FR-*`) derived directly from the current Veritas NFT source code, with exact implementation status.

Status legend: **Implemented**, **Partially Implemented**, **Legacy**, **Not Implemented**.

---

## Table of Contents

- [FR-INT: Public Intake & Submission](#fr-int-public-intake--submission)
- [FR-BRN: Dynamic Questionnaire & Branching](#fr-brn-dynamic-questionnaire--branching)
- [FR-AUT: Authentication & Access Control](#fr-aut-authentication--access-control)
- [FR-WFL: Review, Assignment & Execution Workflow](#fr-wfl-review-assignment--execution-workflow)
- [FR-ADM: Portal & User Administration](#fr-adm-portal--user-administration)
- [FR-AI: LiteLLM Follow-Up Questions](#fr-ai-litellm-follow-up-questions)
- [FR-MCP: Jira & Confluence Knowledge Base](#fr-mcp-jira--confluence-knowledge-base)
- [FR-UX: Theme & Presentation](#fr-ux-theme--presentation)
- [Non-Functional Expectations Observed in Code](#non-functional-expectations-observed-in-code)

---

## FR-INT: Public Intake & Submission

| ID | Requirement | Status | Evidence / Notes |
| :--- | :--- | :--- | :--- |
| FR-INT-01 | Unauthenticated users can load active portal settings and visible intake questions without logging in. | Implemented | `GET /api/public/intake/config` (`server.mjs:316`) |
| FR-INT-02 | Intake form presents End-to-End, Performance, and Resilience as primary focus tracks and supports Security. | Implemented | `src/components/IntakeFormView.tsx`, `portal_settings.enabled_categories_json` |
| FR-INT-03 | Form captures core request metadata: title, application name, business unit, track, priority, target release date, environment, submitter name, submitter email. | Implemented | `backend/intakeValidation.mjs` |
| FR-INT-04 | Anonymous submission validates only **currently visible (active-branch)** required questions, ignoring hidden branch fields. | Implemented | `validatePublicIntakeSubmission()` in `backend/intakeValidation.mjs` |
| FR-INT-05 | Submissions are blocked (`403`) when `submissionsOpen` is `false` or when the chosen testing track is disabled. | Implemented | `create_public_request` in `backend/db_service.py:1395-1408` |
| FR-INT-06 | Public intake enforces abuse protections: honeypot field (`website`), `128kb` JSON body limit, bounded string/array sizes, and per-IP/global sliding-window rate limits. | Implemented | `server.mjs:316-423`, `backend/intakeValidation.mjs` |
| FR-INT-07 | Anonymous callers cannot list, search, read, or modify existing requests or internal portal resources. | Implemented | All non-public routes require `requireAuth` |
| FR-INT-08 | On success, return generated reference ID (`NFT-2026-XXXX`) and creation timestamp without exposing other requests. | Implemented | `next_request_id()` in `backend/db_service.py:1352` |
| FR-INT-09 | Anonymous submitters can check status of a previously submitted request without logging in. | Not Implemented | No public status lookup route exists |

---

## FR-BRN: Dynamic Questionnaire & Branching

| ID | Requirement | Status | Evidence / Notes |
| :--- | :--- | :--- | :--- |
| FR-BRN-01 | Support 7 field types: `text`, `textarea`, `select`, `multiselect`, `number`, `boolean` (plus schema compatibility check). | Implemented | `src/types/portal.ts`, `src/utils/branching.ts`, `backend/intakeValidation.mjs` |
| FR-BRN-02 | Organize questions into sections: `system_context`, `nfr_targets`, `environment_readiness`, `custom`. | Implemented | `questions.section` |
| FR-BRN-03 | Scope questions to `all` or a specific track (`e2e`, `performance`, `resilience`, `security`). | Implemented | `questions.category_scope` |
| FR-BRN-04 | Evaluate single-rule conditional visibility with 5 operators: `equals`, `not_equals`, `includes`, `is_true`, `is_false`. | Implemented | `src/utils/branching.ts`, `backend/intakeValidation.mjs` |
| FR-BRN-05 | Re-evaluating conditions hides downstream answers from active validation and submission visibility. | Implemented | Dual evaluation (client + server) |
| FR-BRN-06 | Provide visual branching map for admins inspecting question dependencies. | Implemented | `src/components/BranchingMap.tsx` |
| FR-BRN-07 | Automatically clear orphaned `condition_json` references when a parent question is deleted. | Implemented | `DELETE /api/questions/:id` → `db_service.py` |

---

## FR-AUT: Authentication & Access Control

| ID | Requirement | Status | Evidence / Notes |
| :--- | :--- | :--- | :--- |
| FR-AUT-01 | Restrict internal login strictly to `admin`, `reviewer`, and `team_member` roles. | Implemented | `INTERNAL_ROLES` in `backend/authService.mjs` |
| FR-AUT-02 | Support first-run Admin Claim bootstrap when no admin credential exists and `VERITAS_ADMIN_PASSCODE` is unset. | Implemented | `POST /api/auth/claim-admin` (`403` if passcode set, `409` if already claimed) |
| FR-AUT-03 | Support optional env-based `VERITAS_ADMIN_PASSCODE` authentication for `admin` using constant-time SHA-256 comparison. | Implemented | `POST /api/auth/login` |
| FR-AUT-04 | Store local user passwords as salted `scrypt` (64-byte) hashes verified with `timingSafeEqual`. | Implemented | `backend/authService.mjs` |
| FR-AUT-05 | Issue opaque Bearer tokens stored SHA-256 hashed in SQLite `auth_sessions` with 12-hour TTL. | Implemented | `auth_sessions` table |
| FR-AUT-06 | Allow authenticated users to change their own password (requiring `currentPassword`) and admins to set any internal user's password (revoking that user's existing sessions). | Implemented | `POST /api/auth/set-password` |
| FR-AUT-07 | Reject password provisioning and login for `submitter` accounts. | Implemented | Returns `400` / `401` |
| FR-AUT-08 | Enterprise SSO / OIDC / SAML / MFA login. | Not Implemented | No IdP library or route exists |

---

## FR-WFL: Review, Assignment & Execution Workflow

| ID | Requirement | Status | Evidence / Notes |
| :--- | :--- | :--- | :--- |
| FR-WFL-01 | Support request lifecycle statuses: `submitted`, `under_review`, `changes_requested`, `assigned`, `in_progress`, `completed`. | Implemented | `PATCH /api/requests/:id` |
| FR-WFL-02 | Reviewers and Admins can view all non-demo requests (and demo fixtures only when `VERITAS_DEMO_MODE=true`). | Implemented | `GET /api/portal` → `fetch_full_state()` |
| FR-WFL-03 | Team Members can view and update **only** requests where `assignee_id == req.authUser.id`. | Implemented | `server.mjs:649`, `db_service.py` |
| FR-WFL-04 | Reviewers can record `reviewerNotes`, adjust priority/due date, request changes, or assign to a team member. | Implemented | `src/components/ReviewerDashboard.tsx`, `PATCH /api/requests/:id` |
| FR-WFL-05 | Transitioning a request to `assigned` appends an activity log event and attempts automatic Knowledge Base generation. | Implemented | `server.mjs:784` |
| FR-WFL-06 | Team Members can update `coordinationStatus`, `nextStep`, status (`in_progress`/`completed`), and structured `executionReport`. | Implemented | `src/components/TeamMemberDashboard.tsx` |
| FR-WFL-07 | Every request mutation appends an entry to `activity_log_json` with timestamp, actor name, role, and action summary. | Implemented | `update_request` in `backend/db_service.py:1536` |
| FR-WFL-08 | Admins can create requests directly via `POST /api/requests` (attributed to the authenticated admin). | Implemented | `server.mjs:599` (note: lacks `validatePublicIntakeSubmission` check on `answers`) |
| FR-WFL-09 | Dedicated Submitter Dashboard for tracking submitted requests. | Legacy | `SubmitterDashboard.tsx` exists but unreachable without `submitter` login |

---

## FR-ADM: Portal & User Administration

| ID | Requirement | Status | Evidence / Notes |
| :--- | :--- | :--- | :--- |
| FR-ADM-01 | Admins can update portal name, tagline, submissions open toggle, paused message, announcement banner, enabled tracks, triage SLA hours, lead time days, SLA guidance toggle, and architecture link requirement. | Implemented | `PUT /api/settings` |
| FR-ADM-02 | Admins can create, edit, delete, toggle visibility, configure options, set requiredness, assign branching rules, and reorder questions. | Implemented | `POST/PUT/DELETE /api/questions`, `POST /api/questions/reorder` |
| FR-ADM-03 | Admins can create and edit internal/directory users (name, email, role, title, specialties, active flag). | Implemented | `POST /api/users`, `PUT /api/users/:id` |
| FR-ADM-04 | Admins can reset demo fixtures **only** when `VERITAS_DEMO_MODE=true`. | Implemented | `POST /api/reset-demo` |

---

## FR-AI: LiteLLM Follow-Up Questions

| ID | Requirement | Status | Evidence / Notes |
| :--- | :--- | :--- | :--- |
| FR-AI-01 | Generate contextual follow-up questions based on track and submitted answers for both public intake and internal users. | Implemented | `POST /api/public/intake/follow-ups`, `POST /api/ai/follow-ups` |
| FR-AI-02 | Admins can configure non-secret runtime settings without restarting: `enabled`, `model`, `timeoutMs`, `mockFallbackEnabled`, `maxQuestions`. | Implemented | `GET/PUT /api/ai/settings` → `litellm_settings` |
| FR-AI-03 | Strict boolean and integer validation prevents invalid LiteLLM settings saves (returning HTTP `400`). | Implemented | `validate_litellm_settings_input()` in `backend/db_service.py` |
| FR-AI-04 | Keep LiteLLM endpoint URL and API key strictly server-side in environment variables (`LITELLM_BASE_URL`, `LITELLM_API_KEY`). | Implemented | `backend/litellmService.mjs` |
| FR-AI-05 | Provide deterministic mock follow-up fallback when unconfigured or unreachable (when `mockFallbackEnabled` is true). | Implemented | `backend/litellmService.mjs` |
| FR-AI-06 | Sanitize public follow-up responses so env var names and internal host details are never exposed to anonymous users. | Implemented | `server.mjs:346` |
| FR-AI-07 | Persist submitted AI follow-up Q&A pairs on the request (`ai_followups_json`) for reviewers and assignees. | Implemented | `requests.ai_followups_json` |
| FR-AI-08 | Verified live call against a production LiteLLM proxy. | Not Implemented | Unverified in this snapshot |

---

## FR-MCP: Jira & Confluence Knowledge Base

| ID | Requirement | Status | Evidence / Notes |
| :--- | :--- | :--- | :--- |
| FR-MCP-01 | Admins can manage global MCP settings (`enabled`, `mode`, `autoRunOnAssign`, `jiraEnabled`, `confluenceEnabled`, `timeoutMs`, allowed projects/spaces, enabled tools, `demoScenario`). | Implemented | `GET/PUT /api/mcp/settings` |
| FR-MCP-02 | Admins can create, update, enable/disable, and delete Jira and Confluence MCP connection records (referencing env var names only, never tokens). | Implemented | `GET/POST/PUT/DELETE /api/mcp/connections` |
| FR-MCP-03 | Restrict MCP tools strictly to the 5 read-only operations (`jira_search_issues`, `jira_get_issue`, `jira_get_acceptance_criteria`, `confluence_search_pages`, `confluence_get_page`). | Implemented | `backend/mcpKnowledgeService.mjs` |
| FR-MCP-04 | Enforce SSRF protection (`validateSafeOutboundUrl`, `redirect: 'error'`) on MCP connection URLs and outbound JSON-RPC calls. | Implemented | `backend/mcpKnowledgeService.mjs` |
| FR-MCP-05 | Restrict Knowledge Base viewing/generation strictly to `admin`, `reviewer`, or the assigned `team_member`. | Implemented | `GET /api/requests/:id/knowledge-base`, `POST .../generate` |
| FR-MCP-06 | Clearly distinguish missing data, connection errors, fail-closed auth errors, and synthetic demo content in KB status and UI. | Implemented | `RequestKnowledgeBasePanel.tsx` |
| FR-MCP-07 | Live Jira/Confluence MCP retrieval with per-user source authorization. | Not Implemented | Intentionally **fail-closed** (`isSourceAuthorizationConfigured()` returns `false`) |

---

## FR-UX: Theme & Presentation

| ID | Requirement | Status | Evidence / Notes |
| :--- | :--- | :--- | :--- |
| FR-UX-01 | Toggle between light and dark themes across intake, dashboards, drawers, and admin panels with client-side persistence. | Implemented | `src/App.tsx`, Tailwind classes |
| FR-UX-02 | Display request status badges, track indicators, and activity timelines cleanly in both themes. | Implemented | `StatusIndicator.tsx`, `RequestDetailDrawer.tsx` |

---

## Non-Functional Expectations Observed in Code

- **Demo/QA Isolation:** `is_demo_fixture = 1` hides seeded demo requests unless `VERITAS_DEMO_MODE=true`.
- **Server-side Authority:** No client-supplied role/user IDs are trusted on authenticated routes.
- **No Secret Leakage:** Env var values are never returned in API responses or saved in SQLite.
- **Auditability:** All request lifecycle updates append structured events to `requests.activity_log_json`.
