# 09 — Authentication and Authorization

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Complete specification of Veritas NFT's internal authentication model, public anonymous intake boundary, RBAC matrix, session lifecycle, first-run bootstrap, password handling, and fail-closed source authorization.

---

## Table of Contents

- [Access Model Overview](#access-model-overview)
- [First-Run Admin Claim Bootstrap](#first-run-admin-claim-bootstrap)
- [Password Hashing & Passcode Verification](#password-hashing--passcode-verification)
- [Session Token Lifecycle](#session-token-lifecycle)
- [RBAC Permission Matrix](#rbac-permission-matrix)
- [Public Unauthenticated Intake Boundary](#public-unauthenticated-intake-boundary)
- [Fail-Closed Source Authorization (`isSourceAuthorizationConfigured`)](#fail-closed-source-authorization-issourceauthorizationconfigured)
- [Legacy Submitter Role Notes](#legacy-submitter-role-notes)
- [Gaps vs. Enterprise Target Auth](#gaps-vs-enterprise-target-auth)

---

## Access Model Overview

Veritas NFT enforces a strict **two-tier access model**:

1. **Public Unauthenticated Intake:** Request submitters do **not** sign in or hold accounts. They interact exclusively with `/api/public/intake/*` to load active questions, request bounded AI follow-ups, and submit new requests.
2. **Authenticated Internal Staff:** Only users with role in `INTERNAL_ROLES` (`admin`, `reviewer`, `team_member`) may authenticate via `POST /api/auth/login` or `POST /api/auth/claim-admin`. Every internal API route validates the server-side Bearer token in SQLite `auth_sessions` and never trusts client-supplied persona headers or user IDs.

---

## First-Run Admin Claim Bootstrap

Because the current snapshot database (`data/veritas_nft.db`) has **`user_credentials: 0`**, the portal supports two startup modes:

1. **Passcode Mode (`VERITAS_ADMIN_PASSCODE` set in env):**
   - `GET /api/auth/status` returns `passcodeConfigured: true`, `needsAdminClaim: false`.
   - `POST /api/auth/claim-admin` returns **`403`**.
   - The primary `admin` authenticates via `POST /api/auth/login` using the env passcode (compared via constant-time SHA-256).
2. **Local Admin Claim Mode (`VERITAS_ADMIN_PASSCODE` unset):**
   - While no admin credential exists, `GET /api/auth/status` returns `needsAdminClaim: true` (and `primaryAdminEmail` to assist first-time operator setup).
   - An operator claims the admin account via `POST /api/auth/claim-admin` (stores salted `scrypt` hash in `user_credentials`).
   - Subsequent claim attempts return **`409 Conflict`**.

> **Security Note:** On first deployment in any shared environment, immediately claim the admin account or set `VERITAS_ADMIN_PASSCODE` so no unauthorized visitor can claim admin ownership.

---

## Password Hashing & Passcode Verification

Implemented in `backend/authService.mjs`:

- **Local Passwords:**
  - Random per-user salt generated via `crypto.randomBytes`.
  - Derived key generated with `crypto.scryptSync` (64-byte key length).
  - Verified using `crypto.timingSafeEqual` to resist timing attacks.
- **Env Passcode (`VERITAS_ADMIN_PASSCODE`):**
  - Both submitted passcode and configured env passcode are hashed with SHA-256 and compared via `crypto.timingSafeEqual`.
- **Password Updates (`POST /api/auth/set-password`):**
  - Self-service requires `currentPassword`.
  - Admin resetting another internal user's password **revokes all active sessions** for that user in `auth_sessions`.
  - Setting a password for a `submitter` user is rejected (`400`).

---

## Session Token Lifecycle

- **Generation:** `crypto.randomBytes(32)` opaque token returned once to the browser on login/claim.
- **Server Storage:** Only the **SHA-256 hash** (`token_hash`) is stored in `auth_sessions` alongside `user_id`, `created_at`, and `expires_at` (**12-hour TTL**).
- **Client Storage:** Stored solely in JavaScript memory (`inMemoryToken` in `src/utils/api.ts`). Not written to `localStorage`, `sessionStorage`, or cookies.
  - *Trade-off:* Eliminates persistent browser-storage XSS theft, but a full page refresh signs the user out.
- **Verification (`requireAuth`):** Every protected request computes SHA-256 of the Bearer token, joins `auth_sessions` with `users`, verifies expiration and `active = 1` and `role IN INTERNAL_ROLES`, and attaches `req.authUser`.
- **Logout (`POST /api/auth/logout`):** Deletes the matching `token_hash` row from `auth_sessions`.

---

## RBAC Permission Matrix

| Capability / Endpoint | Public | `team_member` | `reviewer` | `admin` |
| :--- | :---: | :---: | :---: | :---: |
| Load intake config (`/api/public/intake/config`) | Yes | Yes | Yes | Yes |
| Submit intake request (`/api/public/intake/requests`) | Yes | Yes | Yes | Yes |
| Public follow-ups (`/api/public/intake/follow-ups`) | Yes | Yes | Yes | Yes |
| View portal state (`/api/portal`) | No | Assigned only | All (demo gated) | All (demo gated) |
| Create request internally (`POST /api/requests`) | No | No | No | Yes |
| Triage / assign request (`PATCH /api/requests/:id`) | No | No | Yes | Yes |
| Execute assigned request (`PATCH /api/requests/:id`) | No | Assigned only | Yes | Yes |
| View / generate KB (`/api/requests/:id/knowledge-base*`) | No | Assigned only | Yes | Yes |
| AI status & internal follow-ups (`/api/ai/status`, `/api/ai/follow-ups`) | No | Yes | Yes | Yes |
| Manage AI runtime settings (`/api/ai/settings`) | No | No | No | Yes |
| Manage questions & ordering (`/api/questions*`) | No | No | No | Yes |
| Manage portal settings (`/api/settings`) | No | No | No | Yes |
| Manage users (`/api/users*`) | No | No | No | Yes |
| Manage MCP settings & connections (`/api/mcp/*`) | No | No | No | Yes |
| Reset demo fixtures (`/api/reset-demo`, requires demo mode) | No | No | No | Yes |

---

## Public Unauthenticated Intake Boundary

The anonymous intake path enforces strict least-privilege:

- Cannot read any existing request (`GET /api/portal` returns `401`).
- Cannot fetch or modify user lists, question definitions, LiteLLM settings, or MCP connections.
- Cannot supply `status`, `reviewerId`, `assigneeId`, `submitterId`, or `isDemoFixture` — server sets `status='submitted'`, `submitter_id='public-intake'`, `is_demo_fixture=0`.
- Protected by `128kb` JSON body limit, honeypot `website` field, active-branch validation, and sliding-window rate limits.

---

## Fail-Closed Source Authorization (`isSourceAuthorizationConfigured`)

In `backend/authService.mjs:20-25`:

```js
export function isSourceAuthorizationConfigured() {
  return false;
}
```

Because Veritas NFT does not yet verify each internal user's identity and object-level ACLs against Jira and Confluence:
- `PUT /api/mcp/settings` rejects `mode: "live_mcp"` with HTTP `403`.
- `POST /api/requests/:id/knowledge-base/generate` returns HTTP `403` (`status: "auth_required"`) if live execution is attempted.

This prevents a lower-privileged Veritas user from reading Jira issues or Confluence pages via a shared service token they would not have permission to view directly.

---

## Legacy Submitter Role Notes

Two seeded placeholder users (`usr-sub-1`, `usr-sub-2`) still carry `role = 'submitter'`:
- Rejected at `POST /api/auth/login` (`401`).
- Rejected at `POST /api/auth/set-password` (`400`).
- Rejected by `requireAuth` even if a session row existed manually.
- Retained solely for backwards compatibility with legacy code paths (`SubmitterDashboard.tsx`, `fetch_full_state`, `PATCH /api/requests/:id`).

---

## Gaps vs. Enterprise Target Auth

- No OIDC / SAML SSO or MFA integration.
- No account lockout (only IP/global login rate limiting).
- No password complexity meter/policy beyond minimum length checks (review before production).
- No periodic cleanup of expired `auth_sessions` rows.
- `GET /api/auth/status` exposes `primaryAdminEmail` prior to first-run claim.
