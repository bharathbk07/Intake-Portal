# 14 — Configuration and Environments

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Complete reference for all environment variables (documented, undocumented, and unused template vars), SQLite runtime settings, environment profiles, and secret-handling rules.

---

## Table of Contents

- [Environment Variables Matrix](#environment-variables-matrix)
- [Runtime Settings Stored in SQLite](#runtime-settings-stored-in-sqlite)
- [Environment Profiles](#environment-profiles)
- [Known `.env.example` Discrepancies](#known-envexample-discrepancies)
- [Secret Handling Rules](#secret-handling-rules)

---

## Environment Variables Matrix

### Actively Read by Application Code

| Variable | In `.env.example`? | Default | Where Read | Purpose |
| :--- | :-: | :--- | :--- | :--- |
| `VERITAS_ADMIN_PASSCODE` | Yes | Unset | `server.mjs`, `backend/authService.mjs` | Optional admin login passcode (SHA-256 constant-time check). When set, disables first-run `claim-admin` (`403`). Server-only. |
| `VERITAS_DEMO_MODE` | Yes | `false` | `server.mjs`, `backend/db_service.py` | When `'true'`, exposes the 6 isolated demo fixture requests (`is_demo_fixture = 1`), enables `POST /api/reset-demo`, and permits synthetic MCP `scenarioOverride`. |
| `LITELLM_BASE_URL` | Yes | Unset | `backend/litellmService.mjs` | Optional LiteLLM proxy base URL (server-only). |
| `LITELLM_API_KEY` | Yes | Unset | `backend/litellmService.mjs` | Optional LiteLLM Bearer API key (**secret**, server-only). |
| `JIRA_MCP_BASE_URL` | Yes | Unset | `backend/mcpKnowledgeService.mjs` | Optional Jira MCP base URL read by `computeMcpStatus()` display. |
| `JIRA_MCP_API_TOKEN` | Yes | Unset | `backend/mcpKnowledgeService.mjs` | Optional Jira MCP token (**secret**, referenced by env var name from `mcp_connections`). |
| `CONFLUENCE_MCP_BASE_URL` | Yes | Unset | `backend/mcpKnowledgeService.mjs` | Optional Confluence MCP base URL read by `computeMcpStatus()` display. |
| `CONFLUENCE_MCP_API_TOKEN` | Yes | Unset | `backend/mcpKnowledgeService.mjs` | Optional Confluence MCP token (**secret**, referenced by env var name from `mcp_connections`). |
| `PORT` | **No** | `3000` | `server.mjs:39` | HTTP listening port for Express. |
| `NODE_ENV` | **No** | Unset | `server.mjs:1231` | When `'production'` and `dist/` exists, serves compiled static SPA instead of Vite dev middleware. |
| `VERITAS_DB_PATH` | **No** | `data/veritas_nft.db` | `backend/db_service.py:10` | Override path to SQLite database file (useful for isolated tests). |
| `DISABLE_HMR` | **No** | Unset | `vite.config.ts:45,47` | Disables Vite HMR websocket when running inside iframe/preview environments. |

### Present in `.env.example` but **Unused** in Code

| Variable | Status | Notes |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Unused | Leftover template variable; zero references in codebase. |
| `APP_URL` | Unused | Leftover template variable; zero references in codebase. |

---

## Runtime Settings Stored in SQLite

Non-secret configuration managed by Admins without restarting the server:

| Singleton Table | Editable Fields | Admin Endpoint |
| :--- | :--- | :--- |
| `portal_settings` | `portalName`, `portalTagline`, `submissionsOpen`, `pausedMessage`, `announcementBanner`, `enabledCategories`, `triageSlaHours`, `standardLeadTimeDays`, `showSlaGuidance`, `requireArchitectureLink` | `PUT /api/settings` |
| `litellm_settings` | `enabled`, `model`, `timeoutMs`, `mockFallbackEnabled`, `maxQuestions` | `PUT /api/ai/settings` |
| `mcp_settings` | `enabled`, `mode`, `autoRunOnAssign`, `jiraEnabled`, `confluenceEnabled`, `timeoutMs`, `allowedJiraProjects`, `allowedConfluenceSpaces`, `enabledTools`, `demoScenario` | `PUT /api/mcp/settings` |

Per-connector records live in `mcp_connections` (managed via `/api/mcp/connections`).

---

## Environment Profiles

| Profile | `NODE_ENV` | `VERITAS_DEMO_MODE` | `VERITAS_DB_PATH` | Auth Setup |
| :--- | :--- | :--- | :--- | :--- |
| Local Dev / Demo | unset / `development` | `true` | `/tmp/veritas_dev.db` | Claim admin or passcode |
| Shared Dev / QA | `production` (after build) | `false` | Persistent volume path | Set `VERITAS_ADMIN_PASSCODE` or claim admin immediately |
| Preview Hosts (`ais-dev` / `ais-pre`) | Managed by platform | Env-controlled | Platform disk | Preview runtime |
| Future Production | `production` | **`false`** | Managed RDBMS (required) | Enterprise OIDC/SAML SSO (required) |

---

## Known `.env.example` Discrepancies

1. Four actively read variables (`PORT`, `NODE_ENV`, `VERITAS_DB_PATH`, `DISABLE_HMR`) are missing from `.env.example`.
2. Two template variables (`GEMINI_API_KEY`, `APP_URL`) remain in `.env.example` with zero code references.

---

## Secret Handling Rules

- **Never** prefix any secret or backend URL with `VITE_`.
- **Never** store API tokens, passwords, or passcodes in SQLite (`mcp_connections` stores only `secret_env_var` *names*).
- **Never** commit `.env` or dump `process.env` into logs or API responses.
