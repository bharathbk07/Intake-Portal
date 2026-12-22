# 16 — Testing Strategy

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Current verification status, absence of automated tests, recommended layered test pyramid tailored to Veritas NFT, and manual/isolated verification procedures for QA engineers.

---

## Table of Contents

- [Current Test Coverage Status](#current-test-coverage-status)
- [Recommended Automated Test Pyramid](#recommended-automated-test-pyramid)
- [Critical Test Scenarios by Area](#critical-test-scenarios-by-area)
- [Isolated Test Environment Pattern](#isolated-test-environment-pattern)
- [Non-Functional Testing Recommendations](#non-functional-testing-recommendations)
- [CI Quality Gate Target](#ci-quality-gate-target)

---

## Current Test Coverage Status

| Check | Status (`2026-12-22`) | Notes |
| :--- | :--- | :--- |
| TypeScript (`npx tsc --noEmit`) | **FAIL (12 `TS2307` errors)** | Missing `src/data/seedData.ts` |
| Unit Tests | **Not Implemented** | No test runner (Vitest/Jest/pytest) in `package.json` |
| API / Integration Tests | **Not Implemented** | No automated route or SQLite migration tests |
| E2E Browser Tests | **Not Implemented** | No Playwright/Cypress suite |
| Security / SAST / Dependency Scan | **Not Implemented** | No automated CI scanning configured |

Do **not** treat manual spot checks or preview screenshots as regression coverage.

---

## Recommended Automated Test Pyramid

1. **Unit Tests (Fast, Pure Logic):**
   - `backend/intakeValidation.mjs`: active-branch evaluation across all 5 operators, required vs. hidden fields, honeypot rejection, length/enum bounds, email validation.
   - `src/utils/branching.ts`: verify 100% parity with `backend/intakeValidation.mjs` using shared test vectors!
   - `backend/authService.mjs`: `scrypt` hash/verify, passcode SHA-256 constant-time check, `INTERNAL_ROLES`, `isSourceAuthorizationConfigured() === false`.
   - `backend/mcpKnowledgeService.mjs`: `validateSafeOutboundUrl()` blocking `127.0.0.1`, `localhost`, `169.254.169.254`, `10.x`, `172.16.x`, `192.168.x`, `::1`, `user:pass@`, `file://`.
   - `backend/litellmService.mjs`: mock fallback behavior, timeout abort, malformed JSON handling.
2. **Backend Integration Tests (Node + Temp SQLite):**
   - Spin up `server.mjs` with `VERITAS_DB_PATH=/tmp/test-<uuid>.db`.
   - Exercise all 32 API routes, auth gating (`401`/`403`), rate limiters (`429`), strict boolean validation on `PUT /api/ai/settings` (`"true"` → `400`), fail-closed `PUT /api/mcp/settings` (`mode: "live_mcp"` → `403`), demo fixture isolation (`VERITAS_DEMO_MODE=false` hides `NFT-2026-0104`–`0109`).
3. **Database Migration Tests (`pytest` / `python3`):**
   - Test fresh DB creation (`11` tables, `77` questions) and idempotent re-runs against copies of populated DBs.
   - Confirm `2026_12_isolate_demo_fixtures_v1` never flips real/unrecognized requests to `is_demo_fixture = 1`.
4. **End-to-End UI Tests (Playwright):**
   - Public submitter completes E2E, Performance, Resilience, and Security branches (no login).
   - Admin Claim bootstrap (and lock `409` on second claim).
   - Reviewer triage → assign → Team Member completes with execution report.
   - Admin toggles light/dark theme (verify contrast & persistence).
   - Admin saves LiteLLM runtime settings and edits a question + branching rule.

---

## Critical Test Scenarios by Area

| Area | Must-Verify Case | Expected Outcome |
| :--- | :--- | :--- |
| Public Intake | Submit with hidden branch required field empty | `201 Created` (ignored because inactive) |
| Public Intake | Submit with active branch required field empty | `400 Bad Request` |
| Public Intake | Submit with non-empty `website` honeypot | Rejected (`400`) |
| Public Intake | Unauthenticated `GET /api/portal`, `GET /api/ai/settings`, `GET /api/mcp/connections` | `401 Unauthorized` |
| Auth | `POST /api/auth/login` with `submitter` user email | `401 Unauthorized` |
| RBAC | `team_member` patches unassigned request | `403 Forbidden` |
| RBAC | `reviewer` calls `PUT /api/settings` or `PUT /api/mcp/settings` | `403 Forbidden` |
| LiteLLM | `PUT /api/ai/settings` with `{ enabled: "true" }` | `400 Bad Request` |
| LiteLLM | Public follow-up fallback when unconfigured | `200` with mock questions and **no** env var names |
| MCP | `PUT /api/mcp/settings` with `{ mode: "live_mcp" }` | `403 Forbidden` (fail-closed) |
| MCP | `POST /api/mcp/connections` with `http://169.254.169.254/...` | `400 Bad Request` (SSRF blocked) |
| MCP | `POST /api/requests/:id/knowledge-base/generate` with `scenarioOverride` when `VERITAS_DEMO_MODE=false` | Override ignored |
| Demo Isolation | `GET /api/portal` when `VERITAS_DEMO_MODE=false` | Zero `is_demo_fixture = 1` requests returned |

---

## Isolated Test Environment Pattern

Always run tests against a disposable copy of the database and delete temporary files afterwards:

```bash
export VERITAS_DB_PATH="/tmp/veritas_test_$(date +%s).db"
export VERITAS_DEMO_MODE=false
# run tests...
rm -f "$VERITAS_DB_PATH" "${VERITAS_DB_PATH}-wal" "${VERITAS_DB_PATH}-shm"
```

Never submit test requests against `data/veritas_nft.db` or live preview URLs.

---

## Non-Functional Testing Recommendations

*(Aligned with Veritas NFT's own tracks!)*
- **Performance:** Load-test `POST /api/public/intake/requests` and `GET /api/portal` to quantify Python subprocess spawn saturation (`server.mjs:63`) and SQLite WAL lock contention.
- **Resilience:** Inject slow/failing LiteLLM proxy responses (`timeoutMs` abort) and simulate missing/read-only SQLite file permissions.
- **Security:** Run `npm audit`, DAST against unauthenticated endpoints, SSRF test payloads against both MCP **and** LiteLLM base URLs, and auth-bypass tests across every protected route.

---

## CI Quality Gate Target

Once tests are added, require on every PR:
1. `npm run lint` (`tsc --noEmit`)
2. `npm run build` (`vite build`)
3. Unit + API integration tests + Python DB migration tests
4. Dependency & secret scan
