# 25 — Requirements Traceability Matrix

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** End-to-end traceability mapping Functional Requirements (`FR-*` from [02 — Functional Requirements](02-functional-requirements.md)) to exact source modules, API endpoints, database tables, UI components, and verification status.

---

## Traceability Table

| Req ID | Requirement Summary | Backend / Logic | API Route(s) | DB Table(s) | UI Component(s) | Automated Test | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :-: | :--- |
| FR-INT-01 | Unauthenticated intake config | `db_service.py` | `GET /api/public/intake/config` | `portal_settings`, `questions` | `IntakeFormView.tsx` | None | Implemented |
| FR-INT-02 | E2E, Perf, Resilience primary + Security supported | `IntakeFormView.tsx` | `GET /api/public/intake/config` | `portal_settings` | `IntakeFormView.tsx` | None | Implemented |
| FR-INT-03 | Core metadata capture | `intakeValidation.mjs` | `POST /api/public/intake/requests` | `requests` | `IntakeFormView.tsx` | None | Implemented |
| FR-INT-04 | Active-branch-only validation | `intakeValidation.mjs`, `branching.ts` | `POST /api/public/intake/requests` | `questions` | `IntakeFormView.tsx` | None | Implemented |
| FR-INT-05 | Pause / disabled-track blocking | `db_service.py` | `POST /api/public/intake/requests` | `portal_settings` | `IntakeFormView.tsx` | None | Implemented |
| FR-INT-06 | Honeypot, `128kb` cap, rate limits | `server.mjs`, `intakeValidation.mjs` | `/api/public/intake/*` | — | `IntakeFormView.tsx` | None | Implemented |
| FR-INT-07 | No anonymous browsing/reading | `server.mjs` (`requireAuth`) | All non-public routes | — | `App.tsx` | None | Implemented |
| FR-INT-08 | Generated reference ID `NFT-2026-XXXX` | `db_service.py:1352` | `POST /api/public/intake/requests` | `requests` | `IntakeFormView.tsx` | None | Implemented |
| FR-INT-09 | Anonymous status tracking | — | — | — | — | None | Not Implemented |
| FR-BRN-01..05 | 77 questions, 4 sections, 5 scopes, 5 operators | `branching.ts`, `intakeValidation.mjs` | `/api/public/intake/config`, `/api/questions*` | `questions` | `IntakeFormView.tsx`, `AdminFormBuilder.tsx` | None | Implemented |
| FR-BRN-06 | Visual branching map | `branching.ts` | `GET /api/portal` | `questions` | `BranchingMap.tsx` | None | Implemented |
| FR-BRN-07 | Orphan condition cleanup on delete | `db_service.py` | `DELETE /api/questions/:id` | `questions` | `AdminFormBuilder.tsx` | None | Implemented |
| FR-AUT-01 | Internal roles only (`admin`, `reviewer`, `team_member`) | `authService.mjs` | `POST /api/auth/login` | `users` | `AuthGate.tsx` | None | Implemented |
| FR-AUT-02 | First-run Admin Claim bootstrap | `authService.mjs`, `db_service.py` | `GET /api/auth/status`, `POST /api/auth/claim-admin` | `user_credentials`, `auth_sessions` | `AuthGate.tsx` | None | Implemented |
| FR-AUT-03 | Optional env passcode auth | `authService.mjs` | `POST /api/auth/login` | `auth_sessions` | `AuthGate.tsx` | None | Implemented |
| FR-AUT-04 | Salted `scrypt` password hashing | `authService.mjs` | `POST /api/auth/claim-admin`, `login`, `set-password` | `user_credentials` | `AuthGate.tsx`, `AdminDashboard.tsx` | None | Implemented |
| FR-AUT-05 | SHA-256 Bearer sessions (12h TTL) | `authService.mjs` | All protected routes | `auth_sessions` | `api.ts` | None | Implemented |
| FR-AUT-06 | Self/admin password update + revoke | `server.mjs:543` | `POST /api/auth/set-password` | `user_credentials`, `auth_sessions` | `AdminDashboard.tsx` | None | Implemented |
| FR-AUT-07 | Reject `submitter` login/password | `authService.mjs` | `POST /api/auth/login`, `set-password` | `users` | — | None | Implemented |
| FR-AUT-08 | Enterprise SSO / OIDC / MFA | — | — | — | — | None | Not Implemented |
| FR-WFL-01..07 | Lifecycle, triage, assignment, scoping, execution report, activity log | `server.mjs:649`, `db_service.py` | `GET /api/portal`, `PATCH /api/requests/:id` | `requests` | `ReviewerDashboard.tsx`, `TeamMemberDashboard.tsx`, `RequestDetailDrawer.tsx`, `RequestsTable.tsx`, `StatusIndicator.tsx` | None | Implemented |
| FR-WFL-08 | Admin internal request create | `server.mjs:599` | `POST /api/requests` | `requests` | `AdminDashboard.tsx` | None | Implemented |
| FR-WFL-09 | Submitter Dashboard | — | — | — | `SubmitterDashboard.tsx` | None | Legacy |
| FR-ADM-01..04 | Portal settings, questions, users, demo reset | `server.mjs`, `db_service.py` | `/api/settings`, `/api/questions*`, `/api/users*`, `/api/reset-demo` | `portal_settings`, `questions`, `users`, `requests` | `AdminDashboard.tsx`, `AdminFormBuilder.tsx` | None | Implemented |
| FR-AI-01..07 | LiteLLM follow-ups, runtime settings, strict validation, sanitization, mock fallback | `litellmService.mjs`, `db_service.py` | `/api/public/intake/follow-ups`, `/api/ai/*` | `litellm_settings`, `requests` | `IntakeFormView.tsx`, `AdminDashboard.tsx` | None | Implemented (mock) |
| FR-AI-08 | Verified live LiteLLM call | `litellmService.mjs` | — | — | — | None | Not Verified |
| FR-MCP-01..06 | MCP settings, connection CRUD, read-only allowlist, SSRF guard, KB UI states | `mcpKnowledgeService.mjs`, `authService.mjs` | `/api/mcp/*`, `/api/requests/:id/knowledge-base*` | `mcp_settings`, `mcp_connections`, `request_knowledge_bases` | `AdminMcpSettingsCard.tsx`, `RequestKnowledgeBasePanel.tsx` | None | Implemented (fail-closed) |
| FR-MCP-07 | Live Jira/Confluence MCP with per-user ACL | `authService.mjs:20` | — | — | — | None | Not Implemented |
| FR-UX-01..02 | Persistent light/dark theme toggle | `App.tsx`, `index.css` | — | Browser `localStorage` | `App.tsx`, `StatusIndicator.tsx` | None | Implemented |

> **Test Coverage Gap:** Automated test coverage is `0%` across all requirements. Add automated tests per [Testing Strategy](../06-operations-and-quality/16-testing-strategy.md) prior to production release.
