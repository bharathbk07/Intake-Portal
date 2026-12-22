# Changelog

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Evidence-based change history derived from repository schema migrations (`schema_migrations`), source code structure, and documented runtime evolution. Formal Git tags and semantic release versions are not present (`package.json` remains at `0.0.0`).

> **Note:** Entries below are ordered chronologically from earliest documented migration/architecture to the current repository snapshot. No release dates beyond migration IDs (`2026_12`) and the snapshot timestamp (`2026-12-22`) are fabricated.

---

## [Unreleased] — Current Snapshot (`2026-12-22`)

### Added
- **Comprehensive Documentation Suite:** Added `README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, `docs/openapi.yaml`, and 29 architectural, functional, security, operational, and handover documents under `docs/`.

### Known Issues in Current Snapshot
- **Critical Build Blocker:** `src/data/seedData.ts` is absent from `src/data/`, causing `npx tsc --noEmit` to fail with 12 `TS2307` errors across `src/App.tsx`, `src/utils/storage.ts`, and 10 UI components.
- `data/veritas_nft.db` contains `user_credentials: 0` (first-run Admin Claim required if `VERITAS_ADMIN_PASSCODE` is unset) and `6` demo fixture requests isolated via `is_demo_fixture = 1`.

---

## Documented Evolution — December 2026 (`2026_12`)

### Access Control & Public Intake Isolation
- **Added** unauthenticated public intake surface scoped strictly to form configuration, bounded AI follow-up generation, and request submission:
  - `GET /api/public/intake/config` (rate-limited, `Cache-Control: no-store`)
  - `POST /api/public/intake/follow-ups` (rate-limited, sanitizes error/fallback details)
  - `POST /api/public/intake/requests` (rate-limited, honeypot `website`, server-side active-branch validation)
- **Changed** internal authentication to strictly enforce `INTERNAL_ROLES` (`admin`, `reviewer`, `team_member`) via server-verified Bearer sessions (`auth_sessions`, SHA-256 hashed tokens, 12-hour TTL) and salted `scrypt` password hashes (`user_credentials`).
- **Removed** persona-header authentication trust (`submitter` login and password provisioning are rejected).
- **Retained (Legacy)** `src/components/SubmitterDashboard.tsx` (unreachable in normal UI flow) and legacy `submitter` branches inside `PATCH /api/requests/:id` and `fetch_full_state`.

### Dev/QA Readiness, MCP Connection Management & Demo Isolation
- **Migration `2026_12_isolate_demo_fixtures_v1`:** Added reversible isolation column `requests.is_demo_fixture` (`INTEGER NOT NULL DEFAULT 0`), marking strictly the 6 seeded demo requests (`NFT-2026-0104`–`NFT-2026-0109`) when both ID and title match.
- **Added** `mcp_connections` SQLite table with `CHECK (connector IN ('jira', 'confluence'))` and admin CRUD endpoints (`/api/mcp/connections`).
- **Added** `validateSafeOutboundUrl()` SSRF protection on MCP connection URLs and JSON-RPC calls (`redirect: 'error'`).
- **Enforced** fail-closed real MCP access (`isSourceAuthorizationConfigured()` hardcoded `return false`), returning `403` when attempting to enable `live_mcp` mode.
- **Added** `VERITAS_DEMO_MODE` environment flag (default `false`) to hide synthetic demo fixtures and restrict `POST /api/reset-demo` and `scenarioOverride` strictly to explicit demo mode.

### MCP Agent Knowledge Base Workflow
- **Added** `backend/mcpKnowledgeService.mjs`, `mcp_settings` table, `request_knowledge_bases` table, and `src/components/AdminMcpSettingsCard.tsx` / `RequestKnowledgeBasePanel.tsx`.
- **Added** automatic knowledge-base generation trigger on `PATCH /api/requests/:id` when transitioning into `assigned`.
- **Added** read-only tool allowlist (`jira_search_issues`, `jira_get_issue`, `jira_get_acceptance_criteria`, `confluence_search_pages`, `confluence_get_page`).

### Theme Toggle & LiteLLM Settings Serialization Fix
- **Added** persistent light/dark theme toggle across intake, dashboards, and admin controls.
- **Fixed** boolean serialization between SQLite integer columns (`0`/`1`), API responses, and admin LiteLLM settings form (`enabled`, `mockFallbackEnabled`).
- **Changed** primary focus track presentation so **End-to-End**, **Performance**, and **Resilience** are consistently presented as primary focus tracks.

### Runtime-Configurable LiteLLM Integration
- **Added** `backend/litellmService.mjs` and `litellm_settings` SQLite singleton table for admin-managed non-secret runtime settings (`enabled`, `model`, `timeoutMs`, `mockFallbackEnabled`, `maxQuestions`).
- **Separated** credentials (`LITELLM_BASE_URL`, `LITELLM_API_KEY`) strictly into server-side environment variables.
- **Added** deterministic mock fallback when LiteLLM is unconfigured or unavailable.

### Intake Questionnaire Expansion & Conditional Branching
- **Migration `2026_12_e2e_enrichment_v1`:** Enriched End-to-End intake coverage (journeys, dependencies, channels, test data, automation, flags, acceptance criteria, timelines).
- **Migration `2026_12_comprehensive_tracks_v2`:** Expanded questionnaire to **77 total questions** across `system_context`, `nfr_targets`, and `environment_readiness` with conditional branching covering `all`, `e2e`, `performance`, `resilience`, and `security`.
- **Added** `src/utils/branching.ts` and `src/components/BranchingMap.tsx` supporting 5 operators (`equals`, `not_equals`, `includes`, `is_true`, `is_false`).

---

## Versioning Notes
- No automated changelog generator or release tagging pipeline is currently configured.
- Future releases should adopt [Semantic Versioning](https://semver.org/) and maintain entries under `[Unreleased]` before tagging.
