# 29 — Glossary

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Canonical definitions of domain terms, technical acronyms, roles, statuses, and Veritas NFT-specific identifiers.

---

| Term / Acronym | Definition in Veritas NFT |
| :--- | :--- |
| **Active Branch** | The subset of intake questions currently visible (`is_visible = 1`), matching the selected track (`all` or track key), and satisfying `condition_json` against current answers. Only active-branch required questions are enforced on submission. |
| **Admin Claim** | One-time first-run bootstrap endpoint (`POST /api/auth/claim-admin`) allowing an operator to set the initial local admin password when `VERITAS_ADMIN_PASSCODE` is unset and no admin credential exists. |
| **Bearer Token** | Opaque 32-byte random token sent via `Authorization: Bearer <token>`, stored strictly in JS memory on the client and SHA-256 hashed in SQLite `auth_sessions` (12h TTL). |
| **Branching Condition (`condition_json`)** | Single-rule visibility trigger referencing `dependsOnQuestionId`, `operator` (`equals`, `not_equals`, `includes`, `is_true`, `is_false`), and optional target `value`. |
| **Coordination Status** | Optional free-form/status label updated by assigned team members (e.g., `On Track`, `Waiting on Team`) to communicate execution progress. |
| **Demo Fixture** | One of the 6 seeded sample requests (`NFT-2026-0104`–`0109`) flagged `is_demo_fixture = 1` via migration `2026_12_isolate_demo_fixtures_v1` and hidden unless `VERITAS_DEMO_MODE=true`. |
| **E2E (End-to-End Testing)** | Primary focus track validating full user/system journeys across browsers, APIs, async events, batch jobs, feature flags, and partner integrations. |
| **Fail-Closed** | Security posture denying access by default when prerequisites are missing — notably `isSourceAuthorizationConfigured()` returning `false` to block `live_mcp` (`403`). |
| **Honeypot (`website`)** | Hidden field on the public intake form; automated bots filling it trigger validation rejection (`400`). |
| **INTERNAL_ROLES** | The three authenticated staff roles permitted to sign in: `admin`, `reviewer`, and `team_member`. Explicitly excludes `submitter`. |
| **Knowledge Base (KB)** | Request-specific summary persisted in `request_knowledge_bases`, combining scope context with Jira stories/ACs, Confluence pages, and explicit source/missing-data/error states. |
| **LiteLLM** | Optional external OpenAI-compatible LLM proxy configured via `LITELLM_BASE_URL` and `LITELLM_API_KEY` (with SQLite non-secret runtime settings and mock fallback). |
| **MCP (Model Context Protocol)** | Tool protocol used in `backend/mcpKnowledgeService.mjs` to query read-only Jira and Confluence tools (`jira_search_issues`, `jira_get_issue`, `jira_get_acceptance_criteria`, `confluence_search_pages`, `confluence_get_page`). |
| **NFT (Non-Functional Testing)** | Umbrella testing discipline covering Performance, Resilience, Security, and End-to-End validation workflows. |
| **Primary Focus Tracks** | The three tracks consistently highlighted as primary in the intake UI: **End-to-End**, **Performance**, and **Resilience**. (**Security** remains a supported track.) |
| **RBAC** | Role-Based Access Control restricting routes and data views to `admin`, `reviewer`, or assigned `team_member`. |
| **RTO / RPO** | Recovery Time Objective / Recovery Point Objective — core Resilience intake parameters (`q-res-rto-rpo`). |
| **scrypt** | Memory-hard password key derivation function used in `backend/authService.mjs` (salted, 64-byte key, compared with `timingSafeEqual`). |
| **SLO (Service Level Objective)** | Quantified latency/throughput/availability targets (e.g., p95/p99 latency in `q-perf-latency`). |
| **SSRF (Server-Side Request Forgery)** | Vulnerability where an attacker coerces the server into making HTTP requests to internal/metadata endpoints. Mitigated on MCP endpoints via `validateSafeOutboundUrl()` and `redirect: 'error'` (gap remains on `LITELLM_BASE_URL`). |
| **Synthetic Demo Mode** | Controlled preview mode (`VERITAS_DEMO_MODE=true`) exposing isolated demo requests and synthetic Jira/Confluence KB previews (`scenarioOverride`). |
| **WAL (Write-Ahead Logging)** | SQLite journal mode (`PRAGMA journal_mode = WAL;`) enabling concurrent reads alongside a single writer via `-wal` and `-shm` companion files. |
