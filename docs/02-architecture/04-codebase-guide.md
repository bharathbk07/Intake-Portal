# 04 — Codebase Guide

> **Current Snapshot (`2026-12-22`):** `src/data/seedData.ts` is present and compiling cleanly. New modules added since this baseline include `packages/python/*`, `services/{core-business,integration-ingestion,application-intelligence,ai-processing}/`, `gateways/{public-bff,internal-bff,demo-bff}/`, `demo/veritas_demo/`, `python_runtime/server.py`, `tests/python/test_arch4.py`, `tests/demo/verify-experience-lab.mjs`, and `tests/architecture/verify-arch3.mjs`. See [README.md](../../README.md).

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Complete directory layout, module-by-module responsibilities, exact line counts, active vs. legacy status, and critical build blocker inventory.

---

## Table of Contents

- [Repository Tree](#repository-tree)
- [Core Source File Inventory](#core-source-file-inventory)
- [Critical Missing File (`src/data/seedData.ts`)](#critical-missing-file-srcdataseeddatats)
- [Legacy, Unused & Dead Code Inventory](#legacy-unused--dead-code-inventory)
- [Where to Make Common Changes](#where-to-make-common-changes)

---

## Repository Tree

```text
/
├── .env.example                 # Template env vars (missing 4 undocumented vars; has 2 unused)
├── index.html                   # Vite HTML entry point
├── metadata.json                # App metadata (name, description)
├── package.json                 # Scripts & dependencies (version 0.0.0, ESM)
├── tsconfig.json                # TypeScript configuration
├── vite.config.ts               # Vite 8 + React + Tailwind v4 configuration
├── server.mjs                   # Express 4 server, 32 API routes, rate limiters, SPA/Vite host
├── backend/
│   ├── authService.mjs          # scrypt hashing, session tokens, internal roles, fail-closed gate
│   ├── db_service.py            # SQLite schema, migrations, seeding, JSON stdin/stdout CRUD
│   ├── intakeValidation.mjs     # Public intake validator & active-branch evaluator
│   ├── litellmService.mjs       # LiteLLM follow-ups, mock fallback, KB synthesis
│   └── mcpKnowledgeService.mjs  # MCP connection validation, SSRF protection, JSON-RPC, demo KB
├── data/
│   └── veritas_nft.db           # SQLite database (126,976 bytes, 11 tables, 77 questions)
└── src/
    ├── main.tsx                 # React root mount
    ├── index.css                # Tailwind v4 @import + theme styling
    ├── App.tsx                  # Root app shell, session bootstrap, routing, theme toggle
    ├── data/                    # EMPTY — missing seedData.ts (CRITICAL BUILD BLOCKER)
    ├── types/
    │   └── portal.ts            # Shared TypeScript interfaces & unions
    ├── utils/
    │   ├── api.ts               # HTTP client wrapper & in-memory Bearer token management
    │   ├── branching.ts         # Client-side conditional branching evaluator
    │   └── storage.ts           # HYBRID: unused localStorage helpers + active date formatters
    └── components/              # 13 React UI components (see inventory below)
```

---

## Core Source File Inventory

Exact line counts verified via `wc -l` (`16,349` total lines across 27 core source files):

| File | Lines | Status | Primary Responsibility |
| :--- | ---: | :--- | :--- |
| `server.mjs` | 1,252 | Active | Express entry point, security headers (`x-powered-by` off), rate limiters, 32 API routes, Python spawn bridge, Vite dev middleware / prod static serving. |
| `backend/authService.mjs` | 103 | Active | `INTERNAL_ROLES`, `hashPassword`/`verifyPassword` (`scrypt`), `generateSessionToken`/`hashSessionToken`, passcode check, `isSourceAuthorizationConfigured()` (hardcoded `false`). |
| `backend/intakeValidation.mjs` | 430 | Active | Server-side validation of public intake metadata, honeypot, active-branch evaluation, bounded strings/arrays, answer sanitization. |
| `backend/litellmService.mjs` | 760 | Active | `generateAiFollowUps()`, `synthesizeKnowledgeBaseWithLiteLlm()`, env config check, deterministic mock fallback generator. |
| `backend/mcpKnowledgeService.mjs` | 1,106 | Active | `validateSafeOutboundUrl()`, read-only tool allowlist, Jira/Confluence JSON-RPC transport, synthetic demo KB builders, env status summary. |
| `backend/db_service.py` | 2,167 | Active | SQLite WAL initialization, 11 tables, 3 tracked migrations + idempotent column checks, seeding (77 questions, 8 users, 6 isolated demo requests), stdin/stdout JSON action dispatcher. |
| `src/main.tsx` | 5 | Active | Renders `<App />` into `#root`. |
| `src/index.css` | 37 | Active | Tailwind CSS v4 import and base light/dark rules. |
| `src/App.tsx` | 1,155 | Active (broken import) | Top-level navigation, theme state, auth session state, public intake vs. internal portal routing, global modals & drawers. |
| `src/types/portal.ts` | 408 | Active | All TypeScript domain types (`PortalState`, `IntakeRequest`, `Question`, `LiteLlmSettings`, `McpSettings`, `McpConnection`, `KnowledgeBase`, etc.). |
| `src/utils/api.ts` | 317 | Active | Typed `fetch` wrapper for all endpoints, in-memory Bearer token (`inMemoryToken`). |
| `src/utils/branching.ts` | 274 | Active | Evaluates `equals`, `not_equals`, `includes`, `is_true`, `is_false` for UI visibility & completion progress. |
| `src/utils/storage.ts` | 89 | Hybrid (Legacy + Active) | `localStorage` helpers are legacy/unused; `formatShortDate` and `formatDateTime` are actively imported by 5 components. |
| `src/components/AdminDashboard.tsx` | 1,001 | Active (broken import) | Admin hub: portal settings, tracks, users, passwords, LiteLLM runtime settings, links to Form Builder & MCP card. |
| `src/components/AdminFormBuilder.tsx` | 975 | Active (broken import) | Question CRUD, ordering, requiredness, options editor, branching rule builder. |
| `src/components/AdminMcpSettingsCard.tsx` | 781 | Active | Global MCP settings + Jira/Confluence connection CRUD UI with fail-closed warnings. |
| `src/components/AuthGate.tsx` | 254 | Active | Internal staff sign-in form and first-run Admin Claim bootstrap form. |
| `src/components/BranchingMap.tsx` | 383 | Active (broken import) | Visualizes parent→child conditional question dependencies per track. |
| `src/components/IntakeFormView.tsx` | 1,833 | Active (broken import) | Largest UI module: public intake wizard, track selection (E2E/Perf/Resilience primary, Security supported), dynamic fields, AI follow-ups, honeypot, submission confirmation. |
| `src/components/RequestDetailDrawer.tsx` | 943 | Active (broken import) | Slide-over detail viewer with answers, AI follow-ups, activity log, lifecycle actions, and embedded KB panel. |
| `src/components/RequestKnowledgeBasePanel.tsx` | 448 | Active | Displays citations, Jira stories/ACs, Confluence pages, status states (`synthetic_demo`, `missing_data`, `error`, `auth_required`, `unconfigured`). |
| `src/components/RequestsTable.tsx` | 348 | Active (broken import) | Filterable/sortable request queue table. |
| `src/components/ReviewerDashboard.tsx` | 426 | Active (broken import) | Reviewer queue, triage metrics, assignment actions. |
| `src/components/StatusIndicator.tsx` | 61 | Active (broken import) | Status pill/badge component with light/dark support. |
| `src/components/SubmitterDashboard.tsx` | 456 | Legacy / Unreachable | Retained in `src/App.tsx` conditional branch; unreachable because `submitter` login is disabled. |
| `src/components/TeamMemberDashboard.tsx` | 337 | Active (broken import) | Assignee-scoped queue, coordination status & execution report workflow. |

---

## Critical Missing File (`src/data/seedData.ts`)

`src/data/` is currently empty. Running `npx tsc --noEmit` fails with **12 `TS2307` errors** because the following 12 files import from `src/data/seedData`:

- `src/App.tsx`
- `src/utils/storage.ts`
- `src/components/AdminDashboard.tsx`
- `src/components/AdminFormBuilder.tsx`
- `src/components/BranchingMap.tsx`
- `src/components/IntakeFormView.tsx`
- `src/components/RequestDetailDrawer.tsx`
- `src/components/RequestsTable.tsx`
- `src/components/ReviewerDashboard.tsx`
- `src/components/StatusIndicator.tsx`
- `src/components/SubmitterDashboard.tsx`
- `src/components/TeamMemberDashboard.tsx`

Referenced named exports: `CATEGORY_META`, `INITIAL_PORTAL_STATE`, `ROLE_META`, `SECTION_LABELS`, `STATUS_META`.

---

## Legacy, Unused & Dead Code Inventory

| Item | Location | Reason It Is Legacy / Unused |
| :--- | :--- | :--- |
| `SubmitterDashboard.tsx` | `src/components/SubmitterDashboard.tsx` | `submitter` login rejected (`401`) by `authService.mjs`. Submitters now use public intake without logging in. |
| `localStorage` portal state helpers | `src/utils/storage.ts` (`veritas_nft_portal_state_v1`) | Superseded by SQLite backend; only date formatters remain active. |
| `submitter` role branch | `server.mjs` (`PATCH /api/requests/:id`), `backend/db_service.py` (`fetch_full_state`) | Unreachable with internal-only session tokens. |
| `@google/genai` | `package.json` (`^2.4.0`) | Zero imports anywhere in source code. |
| `GEMINI_API_KEY`, `APP_URL` | `.env.example` | Zero references in active code (leftover template entries). |
| `tsx`, `autoprefixer`, `esbuild` | `package.json` (`devDependencies`) | Not referenced by any npm script. |
| Stale comment | `backend/db_service.py:1800` | Refers to "Demo-only persona check" despite `server.mjs` now enforcing server session `req.authUser.id`. |
| Dual env-var status vs DB connections | `backend/mcpKnowledgeService.mjs` | `computeMcpStatus()` reads `JIRA_MCP_BASE_URL` / `CONFLUENCE_MCP_BASE_URL` env vars while execution reads `mcp_connections` rows. |

---

## Where to Make Common Changes

| Task | Files to Modify |
| :--- | :--- |
| Add/modify API endpoint | `server.mjs`, `src/utils/api.ts`, `docs/03-api-and-integrations/08-api-reference.md`, `docs/03-api-and-integrations/openapi.yaml` |
| Add a branching operator | `src/types/portal.ts`, `src/utils/branching.ts`, `backend/intakeValidation.mjs`, `src/components/AdminFormBuilder.tsx` |
| Add a database column or migration | `backend/db_service.py` (`init_schema` + idempotent migration recorded in `schema_migrations`) |
| Adjust LiteLLM prompt or fallback logic | `backend/litellmService.mjs` |
| Modify MCP read-only tools or SSRF rules | `backend/mcpKnowledgeService.mjs`, `src/components/AdminMcpSettingsCard.tsx` |
| Change public intake rate limits | `server.mjs` (sliding-window limiter configurations) |
| Adjust theme colors / dark mode contrast | `src/index.css` and component Tailwind utility classes |
