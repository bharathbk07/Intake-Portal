# 19 — Observability and Monitoring

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Current logging/health capabilities (honest gap assessment), what is **not** yet implemented, and recommended telemetry, alerting, and SLO design for dev/QA and production.

---

## Table of Contents

- [Current Observability Posture](#current-observability-posture)
- [Existing Signals in Code](#existing-signals-in-code)
- [Key Observability Gaps](#key-observability-gaps)
- [Recommended Structured Logging Schema](#recommended-structured-logging-schema)
- [Recommended Metrics & Dashboards](#recommended-metrics--dashboards)
- [Recommended Alerts & Initial SLO Targets](#recommended-alerts--initial-slo-targets)
- [Privacy & Log Hygiene Rules](#privacy--log-hygiene-rules)

---

## Current Observability Posture

Observability in the current snapshot is **minimal**:
- No structured JSON logger (e.g., `pino` / `winston`).
- No OpenTelemetry tracing or Prometheus `/metrics` endpoint.
- No correlation / request ID propagation between Express and Python `db_service.py`.
- No error-tracking SDK (e.g., Sentry) or external alerting integration.
- UI intentionally avoids displaying raw telemetry or system logs.

---

## Existing Signals in Code

| Signal | Endpoint / Mechanism | What It Reports | Limitations |
| :--- | :--- | :--- | :--- |
| Liveness Check | `GET /api/health` | `{ ok: true, service: "veritas-nft", ... }` | Does **not** verify SQLite readability/writability, `python3` availability, or disk space. |
| Console Logs | `console.log` / `console.error` in `server.mjs` | Server startup port and uncaught route errors | Unstructured plaintext; no severity levels, timestamps, or request IDs. |
| Request Activity Audit | `requests.activity_log_json` | Per-request creation, triage, assignment, execution events | Stored inside mutable JSON column; covers request workflow only (not logins or admin settings). |
| LiteLLM Status View | `GET /api/ai/status`, Admin UI | Effective source (`litellm`, `mock`, `disabled`, `unconfigured`) | On-demand pull only; no latency/error rate history. |
| MCP Status View | `GET /api/mcp/settings`, KB Panel | `synthetic_demo`, `auth_required`, `error`, `missing_data`, `unconfigured` | On-demand only; auto-KB trigger errors on assignment are caught silently. |

---

## Key Observability Gaps

1. **No readiness probe** confirming SQLite write lock & Python bridge responsiveness.
2. **Silent auto-KB failures** during `PATCH /api/requests/:id` (`server.mjs:784`) leave operators unaware when automatic enrichment fails.
3. **No security event logging** for failed logins, rate-limit trips (`429`), Admin Claim completion, password resets, or `live_mcp` blocked attempts (`403`).
4. **No visibility into Python subprocess spawn latency** or SQLite `busy_timeout` contention.

---

## Recommended Structured Logging Schema

Adopt JSON single-line logs emitted to `stdout` (compatible with Cloud Logging / ELK / Datadog):

```json
{
  "ts": "2026-12-22T18:00:00.000Z",
  "level": "info",
  "service": "veritas-nft",
  "requestId": "req-uuid",
  "method": "POST",
  "path": "/api/public/intake/requests",
  "statusCode": 201,
  "durationMs": 42,
  "actorRole": "public",
  "outcome": "created"
}
```

---

## Recommended Metrics & Dashboards

| Category | Key Metrics |
| :--- | :--- |
| **HTTP / Golden Signals** | Request rate, error rate (`4xx`/`5xx`), latency histogram (p50/p95/p99) by route template |
| **Rate Limiting** | `429` count per endpoint and client bucket |
| **Database Bridge** | `python3` spawn duration, spawn error count, SQLite busy/lock timeouts, DB file + WAL size |
| **Auth & Security** | Login success vs. failure rate, `401`/`403` spikes, `claim-admin` events, `auth_sessions` active count |
| **LiteLLM** | Live vs. mock fallback ratio, timeout count, parse failure rate, call latency |
| **MCP Knowledge Base** | Generations by status (`synthetic_demo`, `missing_data`, `error`, `auth_required`), auto-assign failures |
| **Business / Intake** | Submissions by track (`e2e`, `performance`, `resilience`, `security`), time-to-triage vs. `triage_sla_hours` (24h default) |

---

## Recommended Alerts & Initial SLO Targets

*(Proposed targets — validate against real baseline once deployed)*:
- **Availability SLO:** 99.5% monthly for internal/public intake in QA/Prod.
- **High-Severity Alerts:** `GET /api/health` failing > 2 consecutive probes; `5xx` rate > 2% over 5 min; SQLite disk usage > 80%; unexpected `claim-admin` call in production.
- **Warning Alerts:** `429` spike on `/api/auth/login` (possible brute force); LiteLLM fallback rate > 20% when live endpoint is expected; Python bridge p95 > 500ms.

---

## Privacy & Log Hygiene Rules

**Never log:**
- Passwords, passcodes, salts, `password_hash`, Bearer tokens, or `token_hash`
- `LITELLM_API_KEY`, `JIRA_MCP_API_TOKEN`, `CONFLUENCE_MCP_API_TOKEN`
- Full intake `answers_json` or untrusted Jira/Confluence document bodies (may contain regulated/PII data)
- Submitter emails outside strictly access-controlled audit tables
