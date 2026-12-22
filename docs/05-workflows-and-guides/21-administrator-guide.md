# 21 — Administrator Guide

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Operational procedures for Portal Administrators covering first-run bootstrap, portal settings, dynamic questionnaire & branching builder, internal user/password management, LiteLLM runtime settings, MCP connection management, and demo fixture controls.

---

## Table of Contents

- [First-Run Admin Access](#first-run-admin-access)
- [Portal Settings & Track Controls](#portal-settings--track-controls)
- [Dynamic Form Builder & Branching Map](#dynamic-form-builder--branching-map)
- [User Directory & Password Management](#user-directory--password-management)
- [LiteLLM Runtime Settings](#litellm-runtime-settings)
- [MCP Settings & Connections](#mcp-settings--connections)
- [Demo Fixture Isolation & Reset](#demo-fixture-isolation--reset)
- [Routine Admin Hygiene Checklist](#routine-admin-hygiene-checklist)

---

## First-Run Admin Access

In the current database snapshot (`data/veritas_nft.db`), `user_credentials` has **0 rows**:

- **If `VERITAS_ADMIN_PASSCODE` is set on the server:** Sign in directly as the primary admin email using the configured passcode. Local Admin Claim is disabled (`403`).
- **If `VERITAS_ADMIN_PASSCODE` is unset:** Immediately open Staff Sign-In and complete **Admin Claim** to set a strong local password (stored as salted `scrypt`). Once claimed, Admin Claim locks permanently (`409`).

---

## Portal Settings & Track Controls

Under **Admin → Portal & Users**, update settings persisted in SQLite `portal_settings` (`PUT /api/settings`):
- **Portal Name & Tagline**
- **Submissions Open / Paused** + **Paused Message** (immediately blocks `POST /api/public/intake/requests` with `403` when paused)
- **Announcement Banner** (displayed on the public intake screen)
- **Enabled Tracks:** Independently toggle `e2e`, `performance`, `resilience`, and `security` (disabled tracks cannot be submitted via API or UI)
- **SLA Guidance:** `triageSlaHours` (default `24`), `standardLeadTimeDays` (default `10`), `showSlaGuidance`
- **Architecture Link Requirement:** `requireArchitectureLink`

Changes apply immediately with **no server restart**.

---

## Dynamic Form Builder & Branching Map

Under **Admin → Form Builder** (`src/components/AdminFormBuilder.tsx`):

1. **Create / Edit Questions:** Configure label, helper text, placeholder, section (`system_context`, `nfr_targets`, `environment_readiness`, `custom`), scope (`all`, `e2e`, `performance`, `resilience`, `security`), field type (`text`, `textarea`, `select`, `multiselect`, `number`, `boolean`), options, `required`, and `isVisible`.
2. **Reorder Questions:** Drag/move questions to update `sort_order` (`POST /api/questions/reorder`).
3. **Configure Conditional Branching:** Attach a single rule referencing a parent question ID + operator (`equals`, `not_equals`, `includes`, `is_true`, `is_false`) + target value.
4. **Inspect Dependencies:** Open the **Branching Map** (`src/components/BranchingMap.tsx`) to verify parent→child logic and avoid dead-end chains.
5. **Delete Safely:** Deleting a question automatically clears orphaned `condition_json` pointers on downstream questions.

> **Best Practice:** Test both public UI rendering and validation after altering required flags or parent options, because `backend/intakeValidation.mjs` enforces the exact active branch server-side.

---

## User Directory & Password Management

Under **Admin → Portal & Users**:
- **Create / Edit Users (`POST /api/users`, `PUT /api/users/:id`):** Maintain name, email, role (`admin`, `reviewer`, `team_member`), title, specialties, and `active` toggle.
- **Set Internal Passwords (`POST /api/auth/set-password`):**
  - Provisioning a password for another **internal** user revokes all of their existing sessions in `auth_sessions`.
  - Do **not** provision passwords for `submitter` users — the server rejects them (`400`).
- **Deactivate Departing Staff:** Set `active = false`. `requireAuth` rejects inactive users immediately even if they still hold a non-expired Bearer token.

---

## LiteLLM Runtime Settings

Under **Admin → Portal & Users → LiteLLM Follow-Up Settings** (`PUT /api/ai/settings`):

| Field | Valid Type | Default | Guidance |
| :--- | :--- | :--- | :--- |
| `enabled` | strict boolean | `true` | Turn off to disable AI follow-ups globally |
| `model` | string | `""` | Optional LiteLLM model alias (e.g., team-approved model route) |
| `timeoutMs` | integer | `12000` | Request timeout before abort/fallback |
| `mockFallbackEnabled` | strict boolean | `true` | Show deterministic mock follow-ups when unconfigured/failing (set `false` in strict prod if mocks shouldn't appear) |
| `maxQuestions` | integer | `4` | Cap returned follow-up questions |

- Endpoint URL (`LITELLM_BASE_URL`) and API key (`LITELLM_API_KEY`) are **server-side env vars only** — never enter secrets in the UI.
- Status badges show effective mode and configuration source without exposing secret values.

---

## MCP Settings & Connections

Under **Admin → Portal & Users → MCP Knowledge Base Settings** (`src/components/AdminMcpSettingsCard.tsx`):

1. **Global Policy (`PUT /api/mcp/settings`):**
   - Toggle MCP `enabled`, `autoRunOnAssign`, `jiraEnabled`, `confluenceEnabled`, `timeoutMs`.
   - Restrict `allowedJiraProjects` and `allowedConfluenceSpaces`.
   - Enable only needed tools from the 5 **read-only** operations (write tools are rejected).
   - **Mode Guard:** Selecting `live_mcp` is **intentionally blocked (`403`)** until enterprise per-user source authorization is deployed.
2. **Manage Connections (`/api/mcp/connections`):**
   - Add Jira or Confluence entries specifying `name`, `connector` (`jira`/`confluence`), `endpointUrl`, `secretEnvVar` (**env var name only**, e.g., `JIRA_MCP_API_TOKEN`), allowed scopes, enabled tools, timeout, and enabled flag.
   - URLs pointing to loopback, private RFC1918 ranges, or metadata IPs are rejected (`400`) by `validateSafeOutboundUrl()`.

---

## Demo Fixture Isolation & Reset

- `VERITAS_DEMO_MODE=false` (default): Hides the 6 seeded demo requests (`NFT-2026-0104`–`0109`), disables `scenarioOverride`, and rejects `POST /api/reset-demo` (`403`).
- `VERITAS_DEMO_MODE=true`: Exposes demo fixtures and enables **Reset Demo Data** (`POST /api/reset-demo`). **Never enable demo mode in production.**

---

## Routine Admin Hygiene Checklist

- Confirm `VERITAS_DEMO_MODE=false` in shared Dev/QA environments.
- Periodically deactivate departed internal accounts (`active = false`).
- Review enabled tracks and announcement banners ahead of freeze windows.
- Review LiteLLM fallback settings so submitters are not misled by mock questions if live AI is expected.
- Export/back up SQLite (`conn.backup(...)`) before bulk questionnaire or user changes.
