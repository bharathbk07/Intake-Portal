# 17 — Security Architecture

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Defense-in-depth review, threat model (STRIDE), control inventory, verified vulnerabilities/gaps, and prioritized remediation roadmap derived strictly from source code inspection.

---

## Table of Contents

- [Security Posture Summary](#security-posture-summary)
- [Strengths Implemented in Current Code](#strengths-implemented-in-current-code)
- [STRIDE Threat Model](#stride-threat-model)
- [Prioritized Security Findings](#prioritized-security-findings)
- [Target Security Hardening Plan](#target-security-hardening-plan)

---

## Security Posture Summary

Veritas NFT implements thoughtful application-layer defenses for its dev/QA phase (strict separation of public intake vs. internal staff, salted `scrypt` passwords, SHA-256 session tokens stored only in JS memory, SSRF validation on MCP URLs, fail-closed real MCP authorization, and demo fixture isolation). However, **it is not production-ready** due to missing enterprise SSO/MFA, missing HTTP security headers, unguarded `LITELLM_BASE_URL` SSRF checks, lack of `trust proxy`, minimal validation on admin CRUD routes, and unencrypted single-file SQLite storage.

See the trust boundary diagram in [System Architecture §13](../02-architecture/03-system-architecture.md#13-security-trust-boundary-diagram).

---

## Strengths Implemented in Current Code

1. **Public vs. Internal Split:** Unauthenticated callers are isolated strictly to `/api/public/intake/*` with no read/list/edit access to internal resources.
2. **Cryptographic Hygiene (`backend/authService.mjs`):**
   - Salted `scrypt` (64-byte derived key) + `crypto.timingSafeEqual`.
   - Constant-time SHA-256 comparison for `VERITAS_ADMIN_PASSCODE`.
   - 32-byte random Bearer tokens stored as SHA-256 hashes in `auth_sessions` (12h TTL).
3. **XSS Token Mitigation:** Session tokens reside strictly in JS memory (`inMemoryToken`), never `localStorage` or `sessionStorage`.
4. **CSRF Resistance:** Bearer header auth (`Authorization: Bearer`) is immune to classic cookie-based CSRF.
5. **Fail-Closed External Access:** `isSourceAuthorizationConfigured()` hardcoded `return false` prevents unauthorized Jira/Confluence access via shared tokens.
6. **SSRF Controls on MCP:** `validateSafeOutboundUrl()` + `redirect: 'error'` on JSON-RPC requests.
7. **SQL Injection Resistance:** Every SQL statement in `backend/db_service.py` uses parameterized `?` placeholders with `PRAGMA foreign_keys = ON`.
8. **XSS Output Escaping:** React JSX escapes all dynamic content (answers, AI follow-ups, KB excerpts); no raw HTML injection sinks are used.
9. **Abuse Controls:** `128kb` JSON cap, honeypot (`website`), active-branch validation, sliding-window rate limits on public intake and login.
10. **Secret Separation:** Env var *names* only are persisted in `mcp_connections`; values never enter SQLite or API responses.

---

## STRIDE Threat Model

| Threat Category | Example Scenario | Current Mitigation | Residual Gap |
| :--- | :--- | :--- | :--- |
| **Spoofing** | Attacker impersonates reviewer/admin via forged header | Session Bearer token verified in SQLite; persona headers removed | No MFA/SSO; password brute-force mitigated only by IP rate limit (weak without `trust proxy`) |
| **Tampering** | Anonymous submitter forces `status='completed'` or `assigneeId` | Public intake endpoint ignores extra fields & hardcodes `submitted`, `public-intake`, `is_demo_fixture=0` | `POST /api/requests` and admin CRUD routes have lighter schema validation |
| **Repudiation** | Disputed assignment or settings change | Request lifecycle appends `activity_log_json` | No immutable audit log table; auth failures, logins, and admin LiteLLM/MCP edits are not logged durably |
| **Information Disclosure** | Unauthorized read of intake requests or secrets | `requireAuth`, `team_member` assignee scoping, public error sanitization, no secrets in SQLite/UI | Plaintext SQLite file; `GET /api/auth/status` leaks `primaryAdminEmail` before claim; live MCP blocked fail-closed |
| **Denial of Service** | Flood public intake or stall Python bridge | Sliding-window rate limits, `128kb` body cap on public intake | In-memory rate limits collapse behind proxy (`no trust proxy`); `python3` spawn has no timeout/buffer cap |
| **Elevation of Privilege** | Team member reads another engineer's KB or enables `live_mcp` | Inline assignee ownership check; `requireRole('admin')`; fail-closed `403` | No automated RBAC regression test suite yet |

---

## Prioritized Security Findings

| ID | Severity | Finding | Location | Recommended Fix |
| :--- | :--- | :--- | :--- | :--- |
| SEC-01 | **High** | No enterprise SSO / OIDC / SAML or MFA | `backend/authService.mjs` | Integrate corporate IdP; remove local admin claim for prod |
| SEC-02 | **High** | Live Jira/Confluence per-user source ACL missing | `backend/authService.mjs:20` | Keep fail-closed until OAuth/per-user ACL delegation exists |
| SEC-03 | **High** | `LITELLM_BASE_URL` bypasses `validateSafeOutboundUrl()`, and `generateAiFollowUps` omits `redirect: 'error'` | `backend/litellmService.mjs` | Reuse `validateSafeOutboundUrl()` (with explicit approved-host allowlist if private proxy needed) and set `redirect: 'error'` |
| SEC-04 | **Medium** | In-memory rate limiters rely on `req.ip` without `app.set('trust proxy', ...)` | `server.mjs` | Configure exact `trust proxy` hop count + externalize limiter (Redis/gateway) |
| SEC-05 | **Medium** | Missing HTTP security headers (CSP, HSTS, X-Content-Type-Options, Referrer-Policy, frame-ancestors) | `server.mjs` | Add Helmet or explicit header middleware compatible with hosting policy |
| SEC-06 | **Medium** | Light validation on `POST/PUT /api/questions`, `PUT /api/settings`, `POST/PUT /api/users`, and `POST /api/requests` | `server.mjs` | Add strict schema validation (enum, bounds, URL, required fields) |
| SEC-07 | **Medium** | `child_process.spawn('python3', ...)` lacks timeout and stdout buffer cap | `server.mjs:63` | Add execution timeout + max buffer kill guard (long-term: replace bridge) |
| SEC-08 | **Medium** | SQLite DB file unencrypted at rest | `data/veritas_nft.db` | Encrypt disk volume / migrate to encrypted managed PostgreSQL |
| SEC-09 | **Low** | No separate security audit log table or auth event logging | `backend/db_service.py`, `server.mjs` | Log login failures, password resets, admin claim, settings changes |
| SEC-10 | **Low** | `GET /api/auth/status` returns `primaryAdminEmail` when `needsAdminClaim === true` | `server.mjs:434` | Require bootstrap token or pre-seed passcode in shared environments |
| SEC-11 | **Low** | Unused `@google/genai` increases dependency attack surface | `package.json` | Remove unused dependencies (`@google/genai`, `tsx`, `autoprefixer`, `esbuild`) |
| SEC-12 | **Low** | Expired `auth_sessions` rows never purged | `backend/db_service.py` | Periodically delete rows where `expires_at < now` |

---

## Target Security Hardening Plan

1. **Immediate (Before Shared Dev/QA Exposure):** Claim admin or set `VERITAS_ADMIN_PASSCODE`, remediate `SEC-03` (LiteLLM SSRF/redirect), `SEC-04` (`trust proxy`), `SEC-05` (headers), and `SEC-07` (spawn timeout).
2. **Pre-Production:** Implement `SEC-01` (OIDC/SSO + MFA), `SEC-06` (strict admin route validation), `SEC-08` (managed encrypted DB), `SEC-09` (audit log), and automated security tests.
3. **Live Integration Gate:** Complete `SEC-02` (per-user Jira/Confluence source authorization) before removing the fail-closed check.
