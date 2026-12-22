# Veritas NFT — Enterprise Non-Functional & End-to-End Testing Intake Portal

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Complete source-grounded technical, functional, operational, and security documentation for the current repository snapshot (`package.json` version `0.0.0`).  
**Repository Status:** **Dev/QA Transition Snapshot — Not Production-Ready** (see [Critical Build Blocker](#critical-build-blocker) and [Production Readiness](docs/06-operations-and-quality/24-production-readiness.md)).

Veritas NFT is a full-stack web application that centralizes intake, triage, assignment, coordination, and readiness tracking for enterprise **End-to-End (E2E)**, **Performance**, **Resilience**, and **Security** testing engagements. External/anonymous submitters complete a dynamic, conditionally branched intake form without creating an account, while authenticated internal staff (**Reviewers**, **Team Members**, and **Administrators**) manage triage, assignments, dynamic questionnaires, AI-assisted follow-up questions (LiteLLM), and read-only Jira/Confluence knowledge-base synthesis (MCP).

> **Important Status Notice:** No external live integrations (LiteLLM, Jira MCP, Confluence MCP) are provisioned or verified in this snapshot. Real MCP external execution is intentionally **fail-closed** (`isSourceAuthorizationConfigured()` returns `false` in `backend/authService.mjs`).

---

## Critical Build Blocker

In the current repository snapshot, `src/data/` is empty and **`src/data/seedData.ts` is missing**. Running `npx tsc --noEmit` (`npm run lint`) fails with **12 `TS2307` errors** across `src/App.tsx`, `src/utils/storage.ts`, and 10 components referencing:

- `CATEGORY_META`
- `INITIAL_PORTAL_STATE`
- `ROLE_META`
- `SECTION_LABELS`
- `STATUS_META`

This documentation does **not** recreate or modify application source code. Restoring or recreating `src/data/seedData.ts` is required before `npm run build` or `npm run lint` can succeed. See [Known Limitations & Technical Debt](docs/06-operations-and-quality/23-known-limitations-and-technical-debt.md) and [Developer Handover](docs/06-operations-and-quality/26-developer-handover.md).

---

## Table of Contents

- [Core Capabilities](#core-capabilities)
- [Architecture at a Glance](#architecture-at-a-glance)
- [Repository Environments](#repository-environments)
- [Technology Stack](#technology-stack)
- [Quick Start (Development)](#quick-start-development)
- [Key Implementation Status Matrix](#key-implementation-status-matrix)
- [Documentation Index](#documentation-index)
- [Security & Access Summary](#security--access-summary)
- [Known Limitations Snapshot](#known-limitations-snapshot)
- [Contributing & Security Reporting](#contributing--security-reporting)

---

## Core Capabilities

| Capability | Status | Details |
| :--- | :--- | :--- |
| Public Unauthenticated Intake | Implemented | Open form at root view with honeypot (`website`), sliding-window rate limits, server-side active-branch validation, and no browsing/reading of existing requests. |
| Dynamic Conditional Questionnaire | Implemented | 77 seeded questions across 4 sections and 5 scopes with 5 branching operators (`equals`, `not_equals`, `includes`, `is_true`, `is_false`). |
| Four Testing Tracks | Implemented | **End-to-End**, **Performance**, and **Resilience** presented as primary focus tracks; **Security** supported alongside them. |
| Internal Auth & RBAC | Implemented | Server-verified Bearer tokens (`auth_sessions`, SHA-256 hashed, 12h TTL), salted `scrypt` password hashes, first-run Admin Claim bootstrap, roles: `admin`, `reviewer`, `team_member`. |
| Reviewer Triage & Assignment | Implemented | Claim request (`under_review`), request changes (`changes_requested`), assign to team member (`assigned`), reviewer notes, due dates, auto-KB trigger on assignment. |
| Team Member Coordination & Execution | Implemented | Scoped strictly to assigned requests; status (`in_progress`, `completed`), coordination status, next step, structured `executionReport` payload. |
| Admin Portal & Form Builder | Implemented | Create/edit/delete/reorder questions with branching rules, toggle tracks/submissions, manage SLA guidance, create/update users, set internal passwords. |
| LiteLLM Follow-Up Questions | Partially Implemented | Runtime-configurable non-secret settings in SQLite (`litellm_settings`) + server-side env credentials (`LITELLM_BASE_URL`, `LITELLM_API_KEY`). Deterministic mock fallback implemented; live endpoint unverified. |
| Jira & Confluence MCP Knowledge Base | Partially Implemented | Admin CRUD for MCP connections (`mcp_connections`), safe URL validation, read-only tool allowlist, and synthetic demo previews. Live MCP execution intentionally **fail-closed** (`403`). |
| Persistent Light / Dark Theme | Implemented | Toggle control persisted client-side with readable styling across intake, dashboards, and admin settings. |
| Demo Fixture Isolation | Implemented | Reversible migration `2026_12_isolate_demo_fixtures_v1` flags the 6 seeded requests (`NFT-2026-0104`–`0109`) with `is_demo_fixture = 1`; hidden unless `VERITAS_DEMO_MODE=true`. |
| Legacy Submitter Dashboard | Legacy / Unreachable | `src/components/SubmitterDashboard.tsx` remains in repo and is unreachable because `submitter` login is rejected (`401`). |
| Anonymous Request Tracking | Not Implemented | Public submitters receive a request ID confirmation (`NFT-2026-XXXX`) but have no login-free lookup endpoint. |

---

## Architecture at a Glance

```text
Browser SPA (React 19 + Vite 8 + Tailwind CSS v4)
   │  HTTP/JSON (in-memory Bearer token for internal staff only)
   ▼
Express 4 API Server (server.mjs, port 3000)
   ├── Public Intake Gate (unauthenticated, rate-limited, validated)
   ├── Auth & RBAC Middleware (backend/authService.mjs)
   ├── LiteLLM Service (backend/litellmService.mjs)  ──► External LiteLLM Proxy (optional)
   ├── MCP Knowledge Service (backend/mcpKnowledgeService.mjs) ──► Jira/Confluence MCP (fail-closed)
   └── Python DB Bridge (spawns python3 backend/db_service.py per call)
            │  SQLite WAL, foreign_keys=ON
            ▼
       SQLite Database (data/veritas_nft.db — 11 tables)
```

For full diagrams (13 Mermaid diagrams covering context, container, component, deployment, sequences, ER diagram, state machine, and trust boundaries), see [System Architecture](docs/02-architecture/03-system-architecture.md).

---

## Repository Environments

| Environment | URL |
| :--- | :--- |
| Development Preview | `https://ais-dev-y4qc74y5wcrnbfz7gfkf6u-773977375829.asia-northeast1.run.app` |
| Shared Preview | `https://ais-pre-y4qc74y5wcrnbfz7gfkf6u-773977375829.asia-northeast1.run.app` |

---

## Technology Stack

Verified from `package.json` and runtime inspection on `2026-12-22`:

| Layer | Technology | Version | Notes |
| :--- | :--- | :--- | :--- |
| Runtime (Node.js) | Node.js | `v22.24.0` | Runs `server.mjs` (ESM) |
| Runtime (Python) | Python 3 | `3.11.2` | Runs `backend/db_service.py` (stdlib only) |
| Database | SQLite | `3.40.1` | Single-file DB at `data/veritas_nft.db` (override via `VERITAS_DB_PATH`) |
| Backend Framework | Express | `^4.21.2` | 32 API routes + production SPA fallback |
| Env Loading | `dotenv` | `^17.2.3` | Loaded at `server.mjs` startup |
| Frontend Framework | React / React DOM | `^19.0.1` | Functional components + hooks |
| Build Tool | Vite | `^8.3.0` | Middleware mode in dev; static `dist/` in prod |
| Styling | Tailwind CSS / `@tailwindcss/vite` | `^4.3.3` | Utility-first CSS (`src/index.css`) |
| Icons | `lucide-react` | `^0.546.0` | UI iconography |
| Type Checking | TypeScript | `^7.0.2` | `tsc --noEmit` (currently blocked by missing `src/data/seedData.ts`) |
| Unused Template Deps | `@google/genai` (`^2.4.0`), `tsx` (`^4.21.0`), `autoprefixer` (`^10.4.21`), `esbuild` (`^0.25.0`) | Listed in `package.json` | Zero references in active application code |

> No `LICENSE` file exists in the repository; no license is declared in `package.json`.

---

## Quick Start (Development)

> **Prerequisite Warning:** Fix the missing `src/data/seedData.ts` module before expecting the frontend or `npm run lint` to compile.

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env` and set values as needed (never commit `.env`).
   - Keep `VERITAS_DEMO_MODE=false` for normal dev/QA mode, or set `true` only to preview the 6 isolated demo fixtures and synthetic MCP scenarios.
   - Optional: set `VERITAS_ADMIN_PASSCODE` to disable first-run Admin Claim bootstrap and authenticate `admin` via passcode.
   - Optional: set `LITELLM_BASE_URL` and `LITELLM_API_KEY` for live AI follow-up generation.
3. **Start the server (port 3000):**
   ```bash
   npm run dev
   ```
   In development, `server.mjs` mounts Vite middlewares on Express and initializes/migrates `data/veritas_nft.db` on the first DB action.
4. **Verify health endpoint:**
   ```bash
   curl http://localhost:3000/api/health
   ```
5. **Production build & start (once `src/data/seedData.ts` is restored):**
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```

See [Installation & Deployment](docs/06-operations-and-quality/15-installation-and-deployment.md) and [Configuration & Environments](docs/06-operations-and-quality/14-configuration-and-environments.md) for full instructions.

---

## Key Implementation Status Matrix

- **Implemented & Present in Code:** Public intake flow, server-side validation, rate limiters, honeypot, dynamic 77-question engine, internal RBAC (`admin`, `reviewer`, `team_member`), scrypt/session auth, demo fixture isolation, runtime LiteLLM settings persistence, MCP connection CRUD & URL validation, theme toggle.
- **Partially Implemented:** LiteLLM live integration (code exists; mock fallback default; unverified against live server), MCP JSON-RPC transport (code exists; live mode fail-closed via `isSourceAuthorizationConfigured()`).
- **Legacy / Dead / Unused:** `src/components/SubmitterDashboard.tsx`, `src/utils/storage.ts` `localStorage` helpers (note: its date formatters *are* actively used), `GEMINI_API_KEY`, `APP_URL`, `@google/genai`, `viewer_role == 'submitter'` branch in `backend/db_service.py`, `submitter` branch in `PATCH /api/requests/:id`.
- **Missing / Blocked:** `src/data/seedData.ts` (breaks `tsc` & Vite build), automated test suite, external IdP/OIDC SSO, per-user Jira/Confluence OAuth/ACL source authorization, CSRF/CSP/Helmet headers, `trust proxy` configuration, database backups, anonymous request status lookup.

---

## Documentation Index

### Root Repository Documents
- [README.md](README.md) — Executive overview, quick start, status, and index
- [CHANGELOG.md](CHANGELOG.md) — Documented architectural and feature evolution
- [CONTRIBUTING.md](CONTRIBUTING.md) — Development workflow, coding standards, PR checklist
- [SECURITY.md](SECURITY.md) — Security policy, vulnerability reporting, fail-closed posture

### Architecture, Product & Codebase
- [01 — Product Overview](docs/01-overview/01-product-overview.md)
- [02 — Functional Requirements](docs/01-overview/02-functional-requirements.md)
- [03 — System Architecture (13 Mermaid Diagrams)](docs/02-architecture/03-system-architecture.md)
- [04 — Codebase Guide](docs/02-architecture/04-codebase-guide.md)
- [05 — Frontend Architecture](docs/02-architecture/05-frontend-architecture.md)
- [06 — Backend Architecture](docs/02-architecture/06-backend-architecture.md)
- [07 — Database Design](docs/02-architecture/07-database-design.md)

### APIs, Security & Core Engines
- [08 — API Reference](docs/03-api-and-integrations/08-api-reference.md)
- [OpenAPI 3.1 Specification (`openapi.yaml`)](docs/03-api-and-integrations/openapi.yaml)
- [09 — Authentication & Authorization](docs/04-security-and-governance/09-authentication-and-authorization.md)
- [10 — Intake & Branching Engine (All 77 Questions)](docs/05-workflows-and-guides/10-intake-and-branching-engine.md)
- [11 — Workflow & Request Lifecycle](docs/05-workflows-and-guides/11-workflow-and-request-lifecycle.md)

### Integrations, Configuration & Operations
- [12 — AI & LiteLLM Integration](docs/03-api-and-integrations/12-ai-and-litellm-integration.md)
- [13 — MCP Integrations (Jira & Confluence)](docs/03-api-and-integrations/13-mcp-integrations.md)
- [14 — Configuration & Environments](docs/06-operations-and-quality/14-configuration-and-environments.md)
- [15 — Installation & Deployment](docs/06-operations-and-quality/15-installation-and-deployment.md)
- [16 — Testing Strategy](docs/06-operations-and-quality/16-testing-strategy.md)
- [17 — Security Architecture](docs/04-security-and-governance/17-security-architecture.md)
- [18 — Performance & Scalability](docs/06-operations-and-quality/18-performance-and-scalability.md)
- [19 — Observability & Monitoring](docs/06-operations-and-quality/19-observability-and-monitoring.md)

### Guides, Governance & Handover
- [20 — User Guide](docs/05-workflows-and-guides/20-user-guide.md)
- [21 — Administrator Guide](docs/05-workflows-and-guides/21-administrator-guide.md)
- [22 — Troubleshooting & Runbook](docs/06-operations-and-quality/22-troubleshooting-and-runbook.md)
- [23 — Known Limitations & Technical Debt](docs/06-operations-and-quality/23-known-limitations-and-technical-debt.md)
- [24 — Production Readiness](docs/06-operations-and-quality/24-production-readiness.md)
- [25 — Requirements Traceability](docs/01-overview/25-requirements-traceability.md)
- [26 — Developer Handover](docs/06-operations-and-quality/26-developer-handover.md)
- [27 — Data Governance](docs/04-security-and-governance/27-data-governance.md)
- [28 — Architecture Decisions (ADRs)](docs/02-architecture/28-architecture-decisions.md)
- [29 — Glossary](docs/01-overview/29-glossary.md)

---

## Security & Access Summary

- **Unauthenticated surface:** Restricted strictly to `GET /api/public/intake/config`, `POST /api/public/intake/follow-ups`, `POST /api/public/intake/requests`, `GET /api/health`, `GET /api/auth/status`, `POST /api/auth/claim-admin` (locked once claimed or when `VERITAS_ADMIN_PASSCODE` is set), `POST /api/auth/login`, and `POST /api/auth/logout`.
- **Internal tokens:** Stored solely in JavaScript memory (`inMemoryToken` in `src/utils/api.ts`), sent via `Authorization: Bearer <token>`, SHA-256 hashed in `auth_sessions` with a 12-hour TTL. Refreshing the browser signs internal users out.
- **Passwords:** Salted `scrypt` (64-byte derived key), verified via `crypto.timingSafeEqual`. No plaintext passwords stored.
- **Fail-closed MCP:** `live_mcp` mode returns `403` until `isSourceAuthorizationConfigured()` is backed by a real identity provider and per-user source ACL check.

See [Security Architecture](docs/04-security-and-governance/17-security-architecture.md) and [SECURITY.md](SECURITY.md).

---

## Known Limitations Snapshot

1. Missing `src/data/seedData.ts` blocks TypeScript compilation and Vite builds.
2. Process-per-request Python spawning (`server.mjs` → `python3 backend/db_service.py`) limits concurrency and lacks spawn timeouts/buffer limits.
3. In-memory sliding-window rate limiters rely on `req.ip` without `trust proxy`, reset on restart, and are not shared across replicas.
4. No SSRF validator on `LITELLM_BASE_URL` in `backend/litellmService.mjs` (unlike MCP URLs, which use `validateSafeOutboundUrl`).
5. No automated unit, integration, or E2E test suite exists in the repository.

---

## Contributing & Security Reporting

- Development conventions and review guidelines: [CONTRIBUTING.md](CONTRIBUTING.md)
- Security disclosure and hardening priorities: [SECURITY.md](SECURITY.md)
