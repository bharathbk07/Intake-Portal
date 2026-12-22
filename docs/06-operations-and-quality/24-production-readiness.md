# 24 — Production Readiness Assessment

**Last Reviewed:** 2026-12-22  
**Overall Verdict:** **NOT PRODUCTION-READY** (Dev/QA Transition Snapshot)

> **Executive Summary:** Veritas NFT has strong core domain logic, conditional intake workflows, internal RBAC separation, and a commendable fail-closed MCP posture. However, **it cannot be deployed to production** until the critical build blocker (`src/data/seedData.ts`), automated testing gap, enterprise auth/SSO, LiteLLM SSRF check, infrastructure scalability limits, and operational observability gaps are resolved.

---

## Table of Contents

- [Readiness Scorecard](#readiness-scorecard)
- [Mandatory Go-Live Blockers (P0)](#mandatory-go-live-blockers-p0)
- [Pre-Production Hardening (P1)](#pre-production-hardening-p1)
- [Post-Launch & Scale Improvements (P2)](#post-launch--scale-improvements-p2)
- [Live External Integration Gate](#live-external-integration-gate)

---

## Readiness Scorecard

| Domain | Status | Evidence |
| :--- | :--- | :--- |
| Build & Compilation | **RED — Blocked** | Missing `src/data/seedData.ts` causes 12 `TS2307` errors |
| Functional Core (Intake / Branching / Workflow) | **GREEN** | 77 questions, 5 operators, dual validation, lifecycle & KB UI implemented |
| Automated Testing | **RED — Missing** | Zero unit, integration, migration, or E2E test suites |
| Authentication & Authorization | **AMBER** | Strong local `scrypt`/SHA-256 RBAC & fail-closed MCP, but no SSO/OIDC/MFA |
| Application Security | **AMBER** | Good SQLi/XSS/MCP-SSRF defenses; missing LiteLLM SSRF check, security headers, `trust proxy`, admin route schemas |
| Data Persistence & Durability | **RED — Dev Only** | Single-file SQLite on local disk, no automated backups, unencrypted at rest, Python spawn bridge |
| External Integrations (LiteLLM / MCP) | **AMBER / RED** | LiteLLM unverified live; MCP intentionally fail-closed (`403`) |
| Observability & Operations | **RED — Minimal** | Plain `console` logs, no readiness probe, no metrics/alerts/CI/CD/Dockerfile |
| Documentation | **GREEN** | Comprehensive 34-file suite + OpenAPI 3.1 + 13 Mermaid diagrams |

---

## Mandatory Go-Live Blockers (P0)

Must be resolved **before** any production deployment:

- [ ] **Restore `src/data/seedData.ts`** and pass `npm run lint && npm run build`.
- [ ] **Establish automated tests** covering public intake, branching parity, auth/RBAC, rate limits, LiteLLM validation, MCP fail-closed gate, and DB migrations.
- [ ] **Replace or harden persistence:** Migrate SQLite + per-request Python spawn bridge to managed PostgreSQL (with encrypted storage and automated backups/PITR) — or, for low-volume internal QA only, add spawn timeouts/buffers, run migrations once at startup, mount persistent encrypted disk, and automate WAL-safe backups.
- [ ] **Integrate enterprise SSO / OIDC / SAML + MFA** for internal staff; disable local `claim-admin` bootstrap in production.
- [ ] **Fix `backend/litellmService.mjs` SSRF & redirect gaps** (apply `validateSafeOutboundUrl()` / explicit allowlist + `redirect: 'error'`).
- [ ] **Configure `app.set('trust proxy', ...)`** and add HTTP security headers (CSP, HSTS, X-Content-Type-Options, Referrer-Policy).
- [ ] **Confirm `VERITAS_DEMO_MODE=false`** and no demo fixtures appear in production queues.
- [ ] **Add CI/CD pipeline**, container build (`Dockerfile`), and readiness probe verifying DB connectivity.

---

## Pre-Production Hardening (P1)

- [ ] Add strict schema validation on `POST /api/requests`, `POST/PUT /api/questions`, `PUT /api/settings`, and `POST/PUT /api/users`.
- [ ] Implement structured JSON logging, correlation IDs, security audit log table, and alerting (`5xx`, `429`, LiteLLM fallback spikes, auto-KB failures).
- [ ] Move rate limiters to a shared store (Redis or API Gateway WAF) to support multi-replica deployment.
- [ ] Add pagination to `GET /api/portal` and fix `next_request_id()` concurrency/hardcoded year `2026`.
- [ ] Purge expired `auth_sessions` rows periodically.
- [ ] Align `.env.example` and remove unused template dependencies (`@google/genai`, etc.).
- [ ] Add explicit `LICENSE` declaration and security disclosure contact email in `SECURITY.md`.

---

## Post-Launch & Scale Improvements (P2)

- [ ] Implement login-free status tracking (e.g., signed read-only magic link token) or SSO-optional lookup for external submitters.
- [ ] Add email/Slack notifications for triage, `changes_requested`, assignment, and completion.
- [ ] Decompose large monolithic files (`db_service.py`, `IntakeFormView.tsx`, `server.mjs`, `App.tsx`, `AdminDashboard.tsx`).
- [ ] Add React Router deep-linking and code-splitting (`React.lazy`).
- [ ] Clean up legacy `SubmitterDashboard.tsx` and dead `localStorage` helpers in `src/utils/storage.ts`.

---

## Live External Integration Gate

- **LiteLLM Live Activation:** Verify against an approved corporate proxy URL, set `mockFallbackEnabled=false` if strict real-only mode is required, add token/cost quotas, and validate timeout behavior.
- **Jira & Confluence MCP Live Activation:** Keep `isSourceAuthorizationConfigured()` returning `false` until per-user OAuth/ACL source authorization passes security review against non-production sandboxes.
