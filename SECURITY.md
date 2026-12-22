# Security Policy

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Current security posture, verified controls, fail-closed guarantees, and known gaps across the Veritas NFT preview runtime and Python 4.0 backend stack.

---

## Supported Versions

| Track | Status |
| :--- | :--- |
| Current repository (`0.0.0` frontend / `4.0.0` Python workspace) | Active development — **Pre-Production** |

---

## Reporting a Vulnerability

Do **not** open public issues or pull requests containing exploit payloads, credentials, database dumps, or personal data. Route disclosures through your internal AppSec / Platform Security team using synthetic reproduction data only. Replace this note with a monitored security alias before shared production deployment.

---

## Verified Security Controls Implemented

1. **Zero Trust Request Boundary (Node.js & Python 4.0)**
   - Strips spoofed client-supplied identity headers (`X-User-Id`, `X-User-Role`, `X-Forwarded-User`, etc.) before routing.
   - Emits security response headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, optional HSTS and CSP `frame-ancestors`).
   - Standardized RFC 9457 `application/problem+json` error responses without stack traces or internal hostnames.
2. **Strict Separation of Public Intake, Enterprise Staff & Experience Lab**
   - Public intake routes are unauthenticated, rate-limited, body-capped (`128kb`), validated server-side against active branching rules, and support `Idempotency-Key`.
   - Internal endpoints require server-verified Bearer sessions (`auth_sessions`, SHA-256 hashed, 12h TTL) held strictly in JS memory.
   - Passwords use salted `scrypt` (64-byte key) with constant-time verification — identical format across both Node.js and Python 4.0.
   - **Demo Isolation:** Experience Lab issues HMAC-SHA256 signed `vlab_` tokens (2h TTL) that rotate on every persona switch (immediately revoking the prior token). All enterprise endpoints reject `vlab_` tokens with HTTP `401`.
3. **Fail-Closed External Integrations & SSRF Protection**
   - Real Jira/Confluence MCP access stays fail-closed (`isSourceAuthorizationConfigured()` returns `false`) until per-user OAuth/ACL source authorization is wired.
   - Both MCP (`backend/integrations/mcpKnowledgeService.mjs`) and Python 4.0 outbound adapters (`veritas_security.validate_outbound_url`, `services/ai-processing/app/litellm_adapter.py`) restrict schemes to `http`/`https` and block loopback, private, link-local, and metadata IP addresses.
   - Demo administrators are blocked from registering external endpoints or credentials (HTTP `403`).
4. **Prompt & Data Hygiene**
   - LiteLLM credentials (`LITELLM_API_KEY`, `LITELLM_BASE_URL`) remain strictly server-side.
   - Python LiteLLM adapter delimits untrusted intake fields as JSON data; simulated demo AI responses run locally with zero outbound calls and explicit `Demo AI — simulated responses` labeling.
5. **Bounded Runtime Operations**
   - `python_runtime/server.py` eliminates per-request subprocess spawning; `server/db/pythonBridge.mjs` enforces a 30s timeout and 10 MB output cap on the Node.js preview runtime.

---

## Remaining Security Gaps (Before Production Go-Live)

| Severity | Gap | Target Resolution |
| :--- | :--- | :--- |
| **High** | No corporate OIDC/SSO/MFA yet (local `scrypt` / env passcode auth only) | Wire enterprise IdP before production |
| **High** | Per-user Jira/Confluence source ACL authorization not wired (currently fail-closed) | Implement OAuth 3LO / scoped token exchange |
| **Medium** | Single-node SQLite file is unencrypted at rest; no Redis-backed distributed rate limits yet | Migrate to encrypted PostgreSQL 16 + Redis in container/K8s env |
| **Medium** | Legacy Node.js `litellmService.mjs` still active on preview host; Python adapter already validates outbound URLs | Retire Node.js backend after full FastAPI router cutover |
| **Medium** | Automated dependency/container/SAST scanning CI workflow created (`.github/workflows/python-ci.yml`) but not yet executed in CI | Enable GitHub Actions / corporate CI runners |
| **Low** | Expired rows in `auth_sessions` require periodic purge job | Schedule via Celery Beat / Kubernetes CronJob |

---

## Handling Secrets & Test Data
- Never commit `.env`, API keys, passcodes, session tokens, or password hashes.
- Use `/demo` (Experience Lab) or `VERITAS_DEMO_MODE=true` exclusively in isolated non-production environments.
