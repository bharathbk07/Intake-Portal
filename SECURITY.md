# Security Policy

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Security posture, fail-closed design guarantees, supported versions, vulnerability reporting guidance, and known security gaps for Veritas NFT.

---

## Supported Versions

Veritas NFT is currently a single-branch **dev/QA transition snapshot** (`package.json` version `0.0.0`). Formal released versions and LTS security backports do not exist yet.

| Version / Snapshot | Supported for Security Fixes | Status |
| :--- | :--- | :--- |
| Current snapshot (`0.0.0`, `2026-12-22`) | Active development only | **Not production-ready** |

---

## Reporting a Vulnerability

Do **not** open public issues or pull requests containing exploit payloads, credentials, database dumps, or personal data.

Because this repository snapshot does not specify an external security contact email, organizations deploying or continuing development of Veritas NFT should route vulnerability disclosures through their **internal AppSec / Platform Security team** or private repository security advisory channel with:

1. Affected endpoint, module, or file path (e.g., `server.mjs`, `backend/litellmService.mjs`).
2. Step-by-step reproduction using **synthetic test data only**.
3. Impact assessment (confidentiality, integrity, availability, role escalation).
4. Optional proposed mitigation.

Before deploying to any shared network, replace this placeholder routing note with your organization's monitored security alias (e.g., `security@<your-org>`) and SLA targets.

---

## Core Security Controls Currently Implemented

1. **Strict Separation of Public Intake vs. Internal Staff:**
   - Anonymous callers may only fetch active intake configuration, generate bounded AI follow-ups, and submit new requests (`POST /api/public/intake/requests`).
   - Anonymous callers **cannot** browse, search, read, update, or delete requests, users, settings, MCP connections, or knowledge bases.
2. **Server-Verified Authentication & RBAC (`backend/authService.mjs`):**
   - Passwords stored as salted `scrypt` hashes (64-byte derived key) verified with `crypto.timingSafeEqual`.
   - Session tokens generated with `crypto.randomBytes(32)`, stored **SHA-256 hashed** in `auth_sessions` with a 12-hour TTL.
   - Internal roles strictly limited to `admin`, `reviewer`, and `team_member`. `submitter` login and password provisioning are rejected.
   - Team members are scoped strictly to requests where `assignee_id` matches their session user ID.
3. **Fail-Closed Real MCP Authorization:**
   - `isSourceAuthorizationConfigured()` in `backend/authService.mjs` returns `false`.
   - Attempts to enable `mode: "live_mcp"` via `PUT /api/mcp/settings` are rejected with HTTP `403`.
   - Live knowledge-base generation returns `auth_required` (`403`) until per-user source authorization is implemented.
4. **Outbound SSRF & Redirect Controls (MCP):**
   - `backend/mcpKnowledgeService.mjs` enforces `validateSafeOutboundUrl()` (blocking loopback, link-local, RFC1918/private IP ranges, metadata IPs, embedded credentials, non-HTTP(S) schemes) and `redirect: 'error'`.
5. **Server-Side Secret Isolation:**
   - API keys and tokens (`LITELLM_API_KEY`, `JIRA_MCP_API_TOKEN`, `CONFLUENCE_MCP_API_TOKEN`, `VERITAS_ADMIN_PASSCODE`) remain exclusively in server-side environment variables. Only env var *names* are stored in `mcp_connections`.
6. **Abuse Controls on Public Endpoints:**
   - `128kb` JSON body cap on public intake routes, honeypot field (`website`), server-side active-branch validation, and bounded sliding-window rate limiters.

---

## Known Security Gaps (Must Address Before Production)

The following gaps were identified directly in source code analysis and are tracked in [Security Architecture](docs/17-security-architecture.md) and [Production Readiness](docs/24-production-readiness.md):

| Severity | Finding | Location |
| :--- | :--- | :--- |
| **High** | No enterprise SSO / OIDC / MFA; local password auth only | `backend/authService.mjs`, `server.mjs` |
| **High** | Real Jira/Confluence per-user source authorization not implemented (currently fail-closed) | `backend/authService.mjs:20` |
| **High** | `LITELLM_BASE_URL` is not checked by `validateSafeOutboundUrl()`, and `generateAiFollowUps` fetch omits `redirect: 'error'` | `backend/litellmService.mjs` |
| **Medium** | In-memory rate limiters rely on `req.ip` without `app.set('trust proxy', ...)` — behind a reverse proxy all clients may share one bucket; state resets on restart | `server.mjs` |
| **Medium** | Missing HTTP security headers (CSP, HSTS, X-Frame-Options/frame-ancestors, X-Content-Type-Options, Referrer-Policy) — only `x-powered-by` is disabled | `server.mjs` |
| **Medium** | Minimal schema validation on admin CRUD routes (`POST/PUT /api/questions`, `PUT /api/settings`, `POST/PUT /api/users`) and `POST /api/requests` | `server.mjs` |
| **Medium** | No timeout or stdout buffer cap when spawning `python3 backend/db_service.py` | `server.mjs:63` |
| **Medium** | Plaintext SQLite database file without encryption-at-rest or automated secret scanning | `data/veritas_nft.db` |
| **Low** | No audit log table separate from mutable request `activity_log_json`; no logging for auth failures/admin setting changes | `backend/db_service.py`, `server.mjs` |
| **Low** | `GET /api/auth/status` reveals `primaryAdminEmail` when `needsAdminClaim === true` (first-run bootstrap only) | `server.mjs:434` |

---

## Handling Secrets & Test Data

- Never commit `.env`, API keys, passcodes, session tokens, password hashes, or production intake data.
- Never copy `user_credentials` hashes or salts into documentation, tickets, or logs.
- Use `VERITAS_DEMO_MODE=true` exclusively in isolated non-production preview environments with synthetic data.
