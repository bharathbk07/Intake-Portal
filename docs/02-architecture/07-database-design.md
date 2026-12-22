# 07 — Database Design

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Complete SQLite schema DDL, table descriptions, current row counts (verified read-only `mode=ro`), foreign keys, PRAGMAs, migrations, ID generation, and data integrity rules.

---

## Table of Contents

- [Engine & Connection Configuration](#engine--connection-configuration)
- [Snapshot Table Counts](#snapshot-table-counts)
- [Table Definitions](#table-definitions)
- [Relationships & Integrity Constraints](#relationships--integrity-constraints)
- [Schema Migrations & Seed Data](#schema-migrations--seed-data)
- [Request ID Generation](#request-id-generation)
- [Boolean & JSON Serialization Conventions](#boolean--json-serialization-conventions)
- [Database Maintenance & Scalability Limitations](#database-maintenance--scalability-limitations)

---

## Engine & Connection Configuration

- **Engine:** SQLite `3.40.1` via Python `3.11.2` standard library (`sqlite3`).
- **Default Path:** `data/veritas_nft.db` (overridable via `VERITAS_DB_PATH`).
- **Current File Size:** `126,976` bytes.
- **Connection PRAGMAs & Options:**
  - `timeout=10.0` seconds (busy timeout).
  - `PRAGMA journal_mode = WAL;` (allows concurrent readers alongside a single writer).
  - `PRAGMA foreign_keys = ON;` (enforces FK cascades on `auth_sessions` and `user_credentials`).

---

## Snapshot Table Counts

Verified read-only (`file:data/veritas_nft.db?mode=ro`) on `2026-12-22`:

| Table | Rows | Purpose |
| :--- | ---: | :--- |
| `portal_settings` | 1 | Singleton portal configuration (`CHECK (id = 1)`) |
| `users` | 8 | 1 admin, 1 reviewer, 4 team_member, 2 legacy submitter (all active) |
| `user_credentials` | 0 | No local admin password claimed yet |
| `auth_sessions` | 0 | No active Bearer sessions |
| `questions` | 77 | Dynamic intake questionnaire with conditional branching |
| `requests` | 6 | All 6 flagged `is_demo_fixture = 1` (`NFT-2026-0104`–`0109`) |
| `litellm_settings` | 1 | Singleton runtime LiteLLM settings (`CHECK (id = 1)`) |
| `mcp_settings` | 1 | Singleton global MCP settings (`CHECK (id = 1)`) |
| `mcp_connections` | 0 | No external Jira/Confluence MCP endpoints configured |
| `request_knowledge_bases` | 0 | No generated knowledge bases persisted |
| `schema_migrations` | 3 | Tracked one-time migrations |

---

## Table Definitions

### 1. `portal_settings` (Singleton)
Stores global portal identity, submission gate, track enablement, and SLA guidance.

```sql
CREATE TABLE portal_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    portal_name TEXT NOT NULL,
    portal_tagline TEXT NOT NULL,
    submissions_open INTEGER NOT NULL DEFAULT 1,
    paused_message TEXT NOT NULL,
    announcement_banner TEXT NOT NULL,
    enabled_categories_json TEXT NOT NULL,
    triage_sla_hours INTEGER NOT NULL DEFAULT 24,
    standard_lead_time_days INTEGER NOT NULL DEFAULT 10,
    show_sla_guidance INTEGER NOT NULL DEFAULT 1,
    require_architecture_link INTEGER NOT NULL DEFAULT 1
);
```

### 2. `users`
Directory of portal staff (plus 2 legacy `submitter` records).

```sql
CREATE TABLE users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    role TEXT NOT NULL,
    title TEXT NOT NULL,
    specialties_json TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1
);
```

### 3. `user_credentials`
Stores salted `scrypt` password hashes for internal users only.

```sql
CREATE TABLE user_credentials (
    user_id TEXT PRIMARY KEY,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    must_change_password INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
```

### 4. `auth_sessions`
Stores **SHA-256 hashed** Bearer tokens with expiration timestamps.

```sql
CREATE TABLE auth_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
```

### 5. `questions`
Stores dynamic intake questions, ordering, track scoping, and branching rules.

```sql
CREATE TABLE questions (
    id TEXT PRIMARY KEY,
    section TEXT NOT NULL,
    category_scope TEXT NOT NULL,
    label TEXT NOT NULL,
    helper_text TEXT,
    placeholder TEXT,
    type TEXT NOT NULL,
    options_json TEXT,
    required INTEGER NOT NULL DEFAULT 1,
    is_visible INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL,
    is_core INTEGER NOT NULL DEFAULT 0,
    condition_json TEXT
);
```

### 6. `requests`
Core intake requests, workflow assignments, answers, AI follow-ups, execution reports, activity history, and demo isolation flag.

```sql
CREATE TABLE requests (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    application_name TEXT NOT NULL,
    business_unit TEXT NOT NULL,
    category TEXT NOT NULL,
    priority TEXT NOT NULL,
    target_release_date TEXT NOT NULL,
    environment TEXT NOT NULL,
    status TEXT NOT NULL,
    submitter_id TEXT NOT NULL,
    submitter_name TEXT NOT NULL,
    submitter_email TEXT NOT NULL,
    reviewer_id TEXT,
    reviewer_name TEXT,
    reviewer_notes TEXT,
    assignee_id TEXT,
    assignee_name TEXT,
    due_date TEXT,
    answers_json TEXT NOT NULL,
    execution_report_json TEXT,
    activity_log_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    coordination_status TEXT,
    next_step TEXT,
    ai_followups_json TEXT,
    is_demo_fixture INTEGER NOT NULL DEFAULT 0
);
```

### 7. `litellm_settings` (Singleton)
Non-secret runtime settings managed by admins without restarting Node.js.

```sql
CREATE TABLE litellm_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    enabled INTEGER NOT NULL DEFAULT 1,
    model TEXT NOT NULL DEFAULT '',
    timeout_ms INTEGER NOT NULL DEFAULT 12000,
    mock_fallback_enabled INTEGER NOT NULL DEFAULT 1,
    max_questions INTEGER NOT NULL DEFAULT 4,
    updated_at TEXT,
    updated_by TEXT
);
```

### 8. `mcp_settings` (Singleton)
Global MCP policy, read-only tool allowlist, allowed Jira projects / Confluence spaces, and demo scenario selector.

```sql
CREATE TABLE mcp_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    enabled INTEGER NOT NULL DEFAULT 1,
    mode TEXT NOT NULL DEFAULT 'synthetic_demo',
    auto_run_on_assign INTEGER NOT NULL DEFAULT 1,
    jira_enabled INTEGER NOT NULL DEFAULT 1,
    confluence_enabled INTEGER NOT NULL DEFAULT 1,
    timeout_ms INTEGER NOT NULL DEFAULT 10000,
    allowed_jira_projects_json TEXT NOT NULL,
    allowed_confluence_spaces_json TEXT NOT NULL,
    enabled_tools_json TEXT NOT NULL,
    demo_scenario TEXT NOT NULL DEFAULT 'normal',
    updated_at TEXT,
    updated_by TEXT
);
```

### 9. `mcp_connections`
Stores Jira and Confluence MCP endpoint metadata referencing server-side env var names only (**never secrets**).

```sql
CREATE TABLE mcp_connections (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    connector TEXT NOT NULL CHECK (connector IN ('jira', 'confluence')),
    endpoint_url TEXT NOT NULL,
    secret_env_var TEXT NOT NULL,
    allowed_scopes_json TEXT NOT NULL,
    enabled_tools_json TEXT NOT NULL,
    timeout_ms INTEGER NOT NULL DEFAULT 10000,
    enabled INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT,
    updated_by TEXT
);
```

### 10. `request_knowledge_bases`
Persists generated/cached knowledge base JSON payloads keyed by `request_id`.

```sql
CREATE TABLE request_knowledge_bases (
    request_id TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
```

### 11. `schema_migrations`
Tracks applied one-time data migrations.

```sql
CREATE TABLE schema_migrations (
    id TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
);
```

---

## Relationships & Integrity Constraints

- **Hard Foreign Keys (enforced by SQLite):**
  - `user_credentials.user_id` → `users.id` (`ON DELETE CASCADE`)
  - `auth_sessions.user_id` → `users.id` (`ON DELETE CASCADE`)
- **Logical References (enforced in app code, no DB FK):**
  - `requests.reviewer_id`, `requests.assignee_id` → `users.id`
  - `request_knowledge_bases.request_id` → `requests.id`
  - `questions.condition_json.dependsOnQuestionId` → `questions.id` (cleaned on `DELETE /api/questions/:id`)
- **Singleton Guards:** `CHECK (id = 1)` on `portal_settings`, `litellm_settings`, and `mcp_settings`.
- **Connector Enum Guard:** `CHECK (connector IN ('jira', 'confluence'))` on `mcp_connections`.

---

## Schema Migrations & Seed Data

Tracked migrations currently recorded in `schema_migrations` (`2026-12-22T18:16:09Z`):

1. **`2026_12_e2e_enrichment_v1`**: Enriched End-to-End track questions (journeys, dependencies, channels, test data, automation, feature flags, acceptance criteria, execution window).
2. **`2026_12_comprehensive_tracks_v2`**: Added comprehensive Performance, Resilience, Security, and Environment Readiness questions and branching rules (total: 77).
3. **`2026_12_isolate_demo_fixtures_v1`**: Reversible migration marking **only** the 6 seeded demo requests (`NFT-2026-0104` through `NFT-2026-0109`) matching both `id` and original seeded `title` as `is_demo_fixture = 1`. Real or unrecognized rows remain untouched (`0`).

Additional idempotent column guards run on startup (`condition_json` on `questions`; `coordination_status`, `next_step`, `ai_followups_json`, `is_demo_fixture` on `requests`).

### Snapshot Default Settings Rows
- **`portal_settings`**: `portal_name='Veritas NFT'`, `submissions_open=1`, all 4 categories enabled (`e2e`, `performance`, `resilience`, `security`), `triage_sla_hours=24`, `standard_lead_time_days=10`.
- **`litellm_settings`**: `enabled=1`, `model=''`, `timeout_ms=12000`, `mock_fallback_enabled=1`, `max_questions=4`.
- **`mcp_settings`**: `enabled=1`, `mode='synthetic_demo'`, `auto_run_on_assign=1`, `timeout_ms=10000`, `allowed_jira_projects=["PAY","PLAT","IDN","RES"]`, `allowed_confluence_spaces=["ARCH","QA","SRE","SEC"]`, all 5 read-only tools enabled, `demo_scenario='normal'`.

---

## Request ID Generation

`next_request_id()` (`backend/db_service.py:1352-1361`) scans all `requests.id` values matching `NFT-2026-<digits>`, takes the maximum (floor `109`), and returns `NFT-2026-{max_num + 1:04d}`.

> **Concurrency / Rollover Note:** Because `next_request_id()` executes a plain `SELECT id FROM requests` outside an explicit `BEGIN IMMEDIATE` transaction, simultaneous submissions could race on the same primary key. Also, the year `2026` is hardcoded in the format string.

---

## Boolean & JSON Serialization Conventions

- SQLite stores booleans as `INTEGER` (`0` or `1`).
- Every row mapper in `backend/db_service.py` explicitly casts boolean columns via `bool(row[...])` before emitting JSON to Node.js.
- Structured fields (`options_json`, `condition_json`, `answers_json`, `ai_followups_json`, `execution_report_json`, `activity_log_json`, `allowed_*_json`, `enabled_tools_json`, `specialties_json`, `enabled_categories_json`, `payload_json`) are stored as serialized JSON text.

---

## Database Maintenance & Scalability Limitations

- No database-level encryption at rest.
- No automated backup/restore cron or WAL checkpoint policy configured.
- No secondary indexes on `requests.status`, `requests.assignee_id`, `requests.is_demo_fixture`, or `auth_sessions.expires_at` (acceptable for small datasets; should be added if volume grows).
- Expired rows in `auth_sessions` are only ignored at lookup; no periodic cleanup job exists.
- Single-writer SQLite file limits horizontal multi-instance deployment.
