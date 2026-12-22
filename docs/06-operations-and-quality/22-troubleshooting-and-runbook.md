# 22 — Troubleshooting and Runbook

> **Current Snapshot (`2026-12-22`):** The previously documented `src/data/seedData.ts` build blocker is **resolved**. Use `/health/live`, `/health/ready`, `/metrics`, `python3 -m unittest tests/python/test_arch4.py -v`, and `node tests/architecture/verify-arch3.mjs` for live diagnostics.

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Symptom-to-resolution runbook for common build, startup, database, authentication, rate-limiting, LiteLLM, and MCP issues grounded directly in Veritas NFT.

---

## Table of Contents

- [Build & TypeScript Failures](#build--typescript-failures)
- [Server Startup & Python Bridge Issues](#server-startup--python-bridge-issues)
- [Authentication & Session Issues](#authentication--session-issues)
- [Public Intake & Rate-Limiting Issues](#public-intake--rate-limiting-issues)
- [LiteLLM Follow-Up Issues](#litellm-follow-up-issues)
- [MCP & Knowledge Base Issues](#mcp--knowledge-base-issues)
- [SQLite Maintenance & Recovery Runbook](#sqlite-maintenance--recovery-runbook)

---

## Build & TypeScript Failures

### Symptom: `TS2307: Cannot find module './data/seedData'` (12 errors)
- **Cause:** `src/data/` is empty; `src/data/seedData.ts` is missing in the current repository snapshot.
- **Affected Files:** `src/App.tsx`, `src/utils/storage.ts`, and 10 UI components (`AdminDashboard`, `AdminFormBuilder`, `BranchingMap`, `IntakeFormView`, `RequestDetailDrawer`, `RequestsTable`, `ReviewerDashboard`, `StatusIndicator`, `SubmitterDashboard`, `TeamMemberDashboard`).
- **Resolution:** Restore `src/data/seedData.ts` exporting `CATEGORY_META`, `INITIAL_PORTAL_STATE`, `ROLE_META`, `SECTION_LABELS`, and `STATUS_META`, then re-run `npm run lint && npm run build`.

---

## Server Startup & Python Bridge Issues

### Symptom: API returns HTTP `500` on every DB-backed endpoint; `/api/health` works
- **Cause:** `python3` binary missing from `PATH`, wrong permissions on `data/`, or invalid `VERITAS_DB_PATH`.
- **Checks:**
  ```bash
  which python3 && python3 --version
  ls -la data/veritas_nft.db
  python3 -c "import sqlite3; c=sqlite3.connect('file:data/veritas_nft.db?mode=ro', uri=True); print(c.execute('SELECT count(*) FROM questions').fetchone())"
  ```
- **Resolution:** Install Python 3.11+ on `PATH`, ensure write permissions to the DB directory (SQLite WAL requires creating `-wal` and `-shm` sibling files!).

### Symptom: `sqlite3.OperationalError: database is locked`
- **Cause:** Concurrent write bursts exceeded the `10.0s` `busy_timeout`, or an external GUI tool holds an exclusive lock.
- **Resolution:** Close external DB browsers; reduce concurrent write load; check disk latency; plan migration to PostgreSQL for high concurrency.

### Symptom: Production server shows Vite errors or blank screen
- **Cause:** `NODE_ENV=production` requires `dist/` built via `npm run build`.
- **Resolution:** Run `npm run build` before `NODE_ENV=production npm start`.

---

## Authentication & Session Issues

### Symptom: `POST /api/auth/claim-admin` returns `403`
- **Cause:** `VERITAS_ADMIN_PASSCODE` is set in the server environment (intentionally disables local Admin Claim).
- **Resolution:** Sign in with the primary admin email and the configured passcode — or unset `VERITAS_ADMIN_PASSCODE` only if first-run local claim is desired.

### Symptom: `POST /api/auth/claim-admin` returns `409`
- **Cause:** An admin credential already exists in `user_credentials`.
- **Resolution:** Sign in with the claimed admin password. For local recovery on an isolated dev DB only, inspect/reset the row in `user_credentials`.

### Symptom: Internal staff signed out on browser refresh
- **Cause:** By design — `inMemoryToken` in `src/utils/api.ts` lives solely in JS memory.
- **Resolution:** Expected behavior; click Staff Sign-In again.

### Symptom: `submitter` account receives `401` on login or `400` on password setup
- **Cause:** `INTERNAL_ROLES` allows only `admin`, `reviewer`, and `team_member`.
- **Resolution:** Direct submitters to the unauthenticated public intake form.

---

## Public Intake & Rate-Limiting Issues

### Symptom: Legitimate users receive HTTP `429 Too Many Requests`
- **Cause:** Behind a reverse proxy without `app.set('trust proxy', ...)`, all users may share a single proxy IP bucket (`10` submissions / 15m, `12` follow-ups / 10m, `15` logins / 15m, `120` configs / 1m).
- **Mitigation:** Restarting clears the in-memory `Map` temporarily; proper fix is configuring `trust proxy` accurately in `server.mjs` and adopting a shared rate-limit store.

### Symptom: `POST /api/public/intake/requests` returns `403`
- **Cause:** Either `portal_settings.submissions_open = 0` or the selected track is disabled in `enabled_categories_json`.
- **Resolution:** Admin re-enables submissions or the track in **Admin → Portal & Users**.

### Symptom: `POST /api/public/intake/requests` returns `400` unexpectedly
- **Cause:** Check response `fieldErrors` — common causes are non-empty `website` honeypot (browser autofill), missing required active-branch field, invalid email format, or payload exceeding `128kb`.

---

## LiteLLM Follow-Up Issues

### Symptom: Follow-ups show mock/fallback questions instead of live LiteLLM
- **Cause:** `LITELLM_BASE_URL` or `LITELLM_API_KEY` is unset, `litellm_settings.model` is invalid, upstream timed out (`timeoutMs`), or returned malformed JSON while `mockFallbackEnabled = true`.
- **Checks:** Sign in as Admin and call `GET /api/ai/settings` or view status in **Admin → Portal & Users → LiteLLM Follow-Up Settings** (shows effective mode without exposing secrets).

### Symptom: `PUT /api/ai/settings` returns `400` (`"enabled must be a boolean."`)
- **Cause:** Strict server-side validation rejects strings (`"true"`) or integers (`1`) for boolean fields.
- **Resolution:** Ensure JSON payload sends true booleans (`true`/`false`) and bounded integers for `timeoutMs`/`maxQuestions`.

---

## MCP & Knowledge Base Issues

### Symptom: Saving `mode: "live_mcp"` returns `403`
- **Cause:** Intentional **fail-closed** security control (`isSourceAuthorizationConfigured()` returns `false` in `backend/authService.mjs`).
- **Resolution:** Do not bypass this check. Implement enterprise per-user Jira/Confluence source authorization before enabling live MCP.

### Symptom: Adding an MCP connection returns `400` on `endpointUrl`
- **Cause:** `validateSafeOutboundUrl()` rejected loopback, private RFC1918 IPs, link-local/metadata IPs (`169.254.169.254`), embedded credentials, or non-HTTP(S) scheme.
- **Resolution:** Supply a valid public HTTPS endpoint URL without credentials. (If connecting to an approved internal proxy, security-review an explicit CIDR allowlist rather than disabling SSRF protection.)

### Symptom: Demo requests (`NFT-2026-0104`–`0109`) are missing from Reviewer/Admin queue
- **Cause:** Expected behavior when `VERITAS_DEMO_MODE=false` (default dev/QA isolation).
- **Resolution:** Leave `false` for normal QA; set `VERITAS_DEMO_MODE=true` only in isolated demo previews.

---

## SQLite Maintenance & Recovery Runbook

### Safe Online Backup (WAL-safe)
```bash
python3 -c "
import sqlite3
src = sqlite3.connect('file:data/veritas_nft.db?mode=ro', uri=True)
dst = sqlite3.connect('/tmp/veritas_nft_backup.db')
src.backup(dst)
dst.close()
src.close()
print('Backup complete')
"
```

### Quick Integrity Check (Read-Only)
```bash
python3 -c "
import sqlite3
c = sqlite3.connect('file:data/veritas_nft.db?mode=ro', uri=True)
print('integrity:', c.execute('PRAGMA integrity_check;').fetchone())
print('migrations:', c.execute('SELECT id FROM schema_migrations ORDER BY id;').fetchall())
"
```

### Purge Expired Sessions (Manual Maintenance — Note: Modifies DB)
Run only during maintenance with verified backup:
`DELETE FROM auth_sessions WHERE expires_at < strftime('%Y-%m-%dT%H:%M:%SZ', 'now');`
