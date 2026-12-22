# Contributing to Veritas NFT

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Development conventions, contribution workflow, coding standards, and review checklist tailored strictly to the Veritas NFT codebase.

---

## Table of Contents

- [Before You Start](#before-you-start)
- [Development Workflow](#development-workflow)
- [Repository Conventions](#repository-conventions)
- [Coding Standards](#coding-standards)
- [Security Requirements for Changes](#security-requirements-for-changes)
- [Database & Schema Migration Rules](#database--schema-migration-rules)
- [Adding or Modifying API Endpoints](#adding-or-modifying-api-endpoints)
- [Pull Request Checklist](#pull-request-checklist)

---

## Before You Start

1. Read [README.md](README.md), [Developer Handover](docs/26-developer-handover.md), and [Architecture Overview](docs/03-system-architecture.md).
2. Confirm runtime tools match the verified environment:
   - Node.js `v22.24.0` (or compatible Node 22 LTS)
   - Python `3.11.2` (standard library only; no `pip` dependencies required)
   - SQLite `3.40.1` (bundled with Python `sqlite3`)
3. **Current Snapshot Warning:** Restore the missing `src/data/seedData.ts` module before running `npm run build` or `npm run lint` (`tsc --noEmit`). Do **not** silence TypeScript errors with `@ts-ignore` or `any`.

---

## Development Workflow

1. **Create a focused branch** from your team's integration branch (e.g., `feat/e2e-track-fields`, `fix/litellm-ssrf-check`).
2. **Use an isolated SQLite database** for local development/testing:
   ```bash
   VERITAS_DB_PATH=/tmp/veritas_dev.db VERITAS_DEMO_MODE=true npm run dev
   ```
   Never commit `.db`, `.db-wal`, `.db-shm`, or `.env` files.
3. **Make minimal, targeted changes.** Avoid refactoring unrelated files, especially in large modules (`backend/db_service.py`, `src/components/IntakeFormView.tsx`, `server.mjs`).
4. **Update documentation** whenever you change routes, schema tables, environment variables, branching operators, or security controls (including `docs/openapi.yaml` and `docs/08-api-reference.md`).
5. **Run verification checks** before opening a PR:
   ```bash
   npm run lint
   npm run build
   ```
   *(Currently blocked until `src/data/seedData.ts` is restored.)*

---

## Repository Conventions

| Area | Location | Convention |
| :--- | :--- | :--- |
| Express Server & Routes | `server.mjs` | ESM (`.mjs`), single entry point, port `3000` default |
| Backend Services | `backend/*.mjs` | ESM modules with explicit validation and no secret logging |
| Database Layer | `backend/db_service.py` | Python 3 stdlib `sqlite3`, stdin/stdout JSON protocol, parameterized SQL |
| Frontend App | `src/` | React 19 functional components, TypeScript, Tailwind CSS v4 |
| Shared Types | `src/types/portal.ts` | Single source of frontend domain interfaces and union types |
| Branching Logic | `src/utils/branching.ts` & `backend/intakeValidation.mjs` | **Must stay logically synchronized** when modifying operators or rules |
| Documentation | `docs/XX-*.md`, `docs/openapi.yaml` | Numbered markdown docs, Mermaid diagrams, OpenAPI 3.1 |

---

## Coding Standards

### JavaScript / Backend (`server.mjs`, `backend/*.mjs`)
- Use `node:` prefix or explicit relative `.mjs` extensions on imports.
- Validate **all** request bodies server-side; enforce bounded lengths, strict booleans (`typeof val === 'boolean'`), finite integer ranges, and explicit allowlists.
- Never trust client-supplied role IDs, user IDs, submitter IDs, or `isDemoFixture` flags. Always derive internal actor identity from `req.authUser`.
- Never log passwords, salts, Bearer tokens, `LITELLM_API_KEY`, `JIRA_MCP_API_TOKEN`, `CONFLUENCE_MCP_API_TOKEN`, or full untrusted external payloads.

### Python / Database (`backend/db_service.py`)
- Always use parameterized queries (`?` placeholders). Never interpolate user input into SQL strings.
- Keep `PRAGMA foreign_keys = ON;` and `WAL` mode enabled on every connection.
- Serialize SQLite integer booleans explicitly using `bool(...)` before returning JSON to Node.js.
- Guard every one-time data transformation with a unique key recorded in `schema_migrations`.

### TypeScript / Frontend (`src/`)
- Functional React components with hooks; avoid inline CSS where Tailwind utilities apply.
- Preserve both **light and dark theme** contrast when introducing or modifying UI components.
- Keep internal auth tokens strictly in JS memory (`src/utils/api.ts`) unless your team adopts secure `HttpOnly; Secure; SameSite` cookies with CSRF protection.
- Do not prefix secrets with `VITE_`; anything prefixed with `VITE_` is bundled into public client assets.
- Avoid `window.alert`, `window.confirm`, and `window.open` to stay compatible with iframe/embedded previews.

---

## Security Requirements for Changes

Any PR touching authentication, public intake, external HTTP calls, MCP, or SQLite must verify:

1. **Public intake boundary:** Unauthenticated endpoints must never list, search, or modify existing requests or admin settings.
2. **Fail-closed live MCP:** Do not change `isSourceAuthorizationConfigured()` to return `true` until a real identity provider and per-user Jira/Confluence ACL check are implemented and reviewed by Security.
3. **Outbound URLs:** Route all configurable external HTTP base URLs through `validateSafeOutboundUrl()` (and set `redirect: 'error'` on `fetch`).
4. **Rate limiting:** Add rate limiters to any new unauthenticated endpoint.

See [SECURITY.md](SECURITY.md) and [Security Architecture](docs/17-security-architecture.md).

---

## Database & Schema Migration Rules

1. Migrations live in `backend/db_service.py` and run idempotently on startup/action inside `handle_action()`.
2. Never make destructive migrations that purge user/real records. Follow the reversible pattern established by `ensure_demo_fixture_isolation_migration()`.
3. Test migrations against both a fresh empty database (`VERITAS_DB_PATH=/tmp/new.db`) and a copy of an existing populated database (`cp data/veritas_nft.db /tmp/copy.db`).
4. Document any schema change in [Database Design](docs/07-database-design.md).

---

## Adding or Modifying API Endpoints

1. Define the route in `server.mjs` with explicit middleware (`requireAuth`, `requireRole(...)`, and/or rate limiter).
2. Add strict server-side input validation (do not pass raw `req.body` into `db_service.py`).
3. Update `src/utils/api.ts` if the frontend consumes the endpoint.
4. Update [API Reference](docs/08-api-reference.md) and [OpenAPI Specification](docs/openapi.yaml).
5. Ensure appropriate HTTP status codes (`400`, `401`, `403`, `404`, `409`, `429`, `500`).

---

## Pull Request Checklist

- [ ] Change is strictly scoped to the ticket/issue.
- [ ] No secrets, `.env` values, tokens, hashes, or `.db` files committed.
- [ ] No new unauthenticated read/list/admin endpoints introduced.
- [ ] Branching logic stays synchronized between frontend (`src/utils/branching.ts`) and backend (`backend/intakeValidation.mjs`).
- [ ] Both light and dark themes remain legible (for UI changes).
- [ ] `npm run lint` and `npm run build` pass (once `src/data/seedData.ts` is restored).
- [ ] Relevant docs and `docs/openapi.yaml` updated.
- [ ] Demo fixture isolation preserved (`VERITAS_DEMO_MODE=false` verified).
