# 11 — Workflow and Request Lifecycle

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Request statuses, role permissions per stage, coordination tracking, activity log auditing, auto-KB trigger on assignment, and isolated demo fixture requests.

---

## Table of Contents

- [Lifecycle Statuses](#lifecycle-statuses)
- [Role Ownership & Transition Actions](#role-ownership--transition-actions)
- [Coordination Status & Execution Report](#coordination-status--execution-report)
- [Activity Log Audit Trail](#activity-log-audit-trail)
- [Automatic Knowledge Base Generation on Assign](#automatic-knowledge-base-generation-on-assign)
- [Isolated Demo Fixture Requests](#isolated-demo-fixture-requests)
- [Known Workflow Limitations](#known-workflow-limitations)

---

## Lifecycle Statuses

| Status Key | Meaning | Typical Actor |
| :--- | :--- | :--- |
| `submitted` | Newly created intake waiting for triage | Submitter (public intake) or Admin |
| `under_review` | Reviewer has claimed the request and is reviewing completeness | Reviewer / Admin |
| `changes_requested` | Reviewer flagged missing details or clarifications | Reviewer / Admin |
| `assigned` | Request assigned to a testing team member with optional due date | Reviewer / Admin |
| `in_progress` | Assigned engineer is coordinating/executing testing | Assigned Team Member / Reviewer / Admin |
| `completed` | Testing finished and execution report logged | Assigned Team Member / Reviewer / Admin |

See the state diagram in [System Architecture §12](../02-architecture/03-system-architecture.md#12-request-lifecycle-state-diagram).

---

## Role Ownership & Transition Actions

Implemented in `PATCH /api/requests/:id` (`server.mjs:649-818`):

- **Reviewer (`reviewer`) & Admin (`admin`):**
  - May update status, priority, `reviewerNotes`, `dueDate`, `assigneeId`/`assigneeName`, `coordinationStatus`, `nextStep`, `executionReport`, and core metadata.
  - When triaging/assigning, server stamps `reviewerId` and `reviewerName` from `req.authUser`.
- **Team Member (`team_member`):**
  - **Strict ownership check:** Returns `403` unless `existing.assigneeId === req.authUser.id`.
  - Allowed updates: `status` (`in_progress` or `completed`), `coordinationStatus`, `nextStep`, and `executionReport`.
  - Cannot reassign requests, change reviewer notes, or alter core intake metadata.
- **Public Submitter:**
  - Cannot view or edit requests after submission (no tracking login or public lookup route).

---

## Coordination Status & Execution Report

- **`coordination_status`** (TEXT nullable): Tracks assignee delivery state (e.g., `"On Track"`, `"Waiting on Team"` observed in seeded fixtures).
- **`next_step`** (TEXT nullable): Short free-text action item shown to reviewers and admins.
- **`execution_report_json`** (TEXT nullable JSON): Structured report captured upon/before moving to `completed`.

---

## Activity Log Audit Trail

Every request carries an append-only JSON array in `requests.activity_log_json`:

- On creation: logs `Submitted intake request via public intake form (<categoryLabel>)` with actor role `submitter`.
- On every `PATCH /api/requests/:id`: appends an `activityEvent` containing server-generated `id` (`act-<ms>`), UTC `timestamp`, `actorName`, `actorRole`, and action description.

---

## Automatic Knowledge Base Generation on Assign

When `PATCH /api/requests/:id` transitions a request from any non-`assigned` status **into `assigned`**:

1. Express fetches `mcp_settings` and `mcp_connections`.
2. If `mcp_settings.enabled && mcp_settings.auto_run_on_assign`:
   - Invokes `generateRequestKnowledgeBase()`.
   - Persists output to `request_knowledge_bases`.
3. Errors are caught silently so the assignment mutation still succeeds.

Note: In normal dev/QA mode (`VERITAS_DEMO_MODE=false`) with `mode='synthetic_demo'`, no fake Jira/Confluence stories are generated; if `mode='live_mcp'`, the fail-closed gate blocks live calls (`auth_required`).

---

## Isolated Demo Fixture Requests

Migration `2026_12_isolate_demo_fixtures_v1` marks the 6 seeded demo records with `is_demo_fixture = 1` (hidden unless `VERITAS_DEMO_MODE=true`):

| ID | Category | Status | Coordination Status | `is_demo_fixture` |
| :--- | :--- | :--- | :--- | :-: |
| `NFT-2026-0104` | `performance` | `in_progress` | `On Track` | `1` |
| `NFT-2026-0105` | `security` | `submitted` | — | `1` |
| `NFT-2026-0106` | `resilience` | `completed` | — | `1` |
| `NFT-2026-0107` | `e2e` | `changes_requested` | — | `1` |
| `NFT-2026-0108` | `security` | `assigned` | `Waiting on Team` | `1` |
| `NFT-2026-0109` | `e2e` | `under_review` | — | `1` |

---

## Known Workflow Limitations

1. **No anonymous resubmission loop:** Although reviewers can mark `changes_requested`, an anonymous public submitter has no login-free portal link to view reviewer notes or edit their submission; coordination currently happens out-of-band (email/Slack) and the reviewer updates the record.
2. **No email/Slack notifications:** Status changes and assignments do not send automated notifications.
3. **Permissive state machine:** Backend validates actor role/ownership rather than strictly enforcing an explicit allowed-transition graph.
4. **Silent auto-KB errors:** Failed automatic KB generation on assignment does not alert the reviewer.
5. **Legacy `submitter` branch:** `PATCH /api/requests/:id` still retains an unreachable `submitter` code path.
