import json
import os
import re
import sqlite3
import sys
from datetime import datetime, timezone

_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if _THIS_DIR not in sys.path:
    sys.path.insert(0, _THIS_DIR)

from intelligence_ops import enqueue_outbox_for_request, handle_intel_action
from intelligence_schema import init_intelligence_schema

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
DB_PATH = os.environ.get("VERITAS_DB_PATH") or os.path.join(DATA_DIR, "veritas_nft.db")


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def get_conn() -> sqlite3.Connection:
    parent = os.path.dirname(os.path.abspath(DB_PATH))
    os.makedirs(parent, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS portal_settings (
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

        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT NOT NULL,
            role TEXT NOT NULL,
            title TEXT NOT NULL,
            specialties_json TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS questions (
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

        CREATE TABLE IF NOT EXISTS requests (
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
            ai_followups_json TEXT
        );

        CREATE TABLE IF NOT EXISTS litellm_settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            enabled INTEGER NOT NULL DEFAULT 1,
            model TEXT NOT NULL DEFAULT '',
            timeout_ms INTEGER NOT NULL DEFAULT 12000,
            mock_fallback_enabled INTEGER NOT NULL DEFAULT 1,
            max_questions INTEGER NOT NULL DEFAULT 4,
            updated_at TEXT,
            updated_by TEXT
        );

        CREATE TABLE IF NOT EXISTS mcp_settings (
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

        CREATE TABLE IF NOT EXISTS request_knowledge_bases (
            request_id TEXT PRIMARY KEY,
            payload_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS schema_migrations (
            id TEXT PRIMARY KEY,
            applied_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS user_credentials (
            user_id TEXT PRIMARY KEY,
            password_hash TEXT NOT NULL,
            salt TEXT NOT NULL,
            must_change_password INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS auth_sessions (
            token_hash TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS mcp_connections (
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

        CREATE TABLE IF NOT EXISTS test_tracks (
            id TEXT PRIMARY KEY,
            label TEXT NOT NULL,
            short_label TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            is_primary INTEGER NOT NULL DEFAULT 0,
            enabled INTEGER NOT NULL DEFAULT 1,
            sort_order INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT,
            updated_by TEXT
        );
        """
    )
    # Safe migration for existing SQLite databases created before branching support
    q_cols = [r["name"] for r in conn.execute("PRAGMA table_info(questions);").fetchall()]
    if "condition_json" not in q_cols:
        conn.execute("ALTER TABLE questions ADD COLUMN condition_json TEXT;")

    # Safe migration for coordination tracking and reversible demo fixture isolation on requests
    r_cols = [r["name"] for r in conn.execute("PRAGMA table_info(requests);").fetchall()]
    if "coordination_status" not in r_cols:
        conn.execute("ALTER TABLE requests ADD COLUMN coordination_status TEXT;")
    if "next_step" not in r_cols:
        conn.execute("ALTER TABLE requests ADD COLUMN next_step TEXT;")
    if "ai_followups_json" not in r_cols:
        conn.execute("ALTER TABLE requests ADD COLUMN ai_followups_json TEXT;")
    if "is_demo_fixture" not in r_cols:
        conn.execute("ALTER TABLE requests ADD COLUMN is_demo_fixture INTEGER NOT NULL DEFAULT 0;")


KNOWN_DEMO_FIXTURES = [
    ("NFT-2026-0104", "Instant Settlement Ledger v3 — Peak Load & Soak"),
    ("NFT-2026-0105", "Zero-Trust Partner OAuth Gateway — Security Pentest"),
    ("NFT-2026-0106", "Multi-Region Checkout Orchestrator — AZ Failover Drill"),
    ("NFT-2026-0107", "Cross-Border Payouts — Full E2E Regression Gate"),
    ("NFT-2026-0108", "Customer Vault Service — RBAC & Encryption Audit"),
    ("NFT-2026-0109", "Merchant Onboarding Workflow — E2E & Rate Limit Verification"),
]


def ensure_demo_fixture_isolation_migration(conn: sqlite3.Connection) -> None:
    """Reversibly flags strictly the 6 known seeded demo requests as is_demo_fixture = 1.
    Never deletes any row and never flags custom, real, or unidentified records."""
    mig_id = "2026_12_isolate_demo_fixtures_v1"
    already = conn.execute("SELECT id FROM schema_migrations WHERE id = ?;", (mig_id,)).fetchone()
    if already:
        return

    for req_id, req_title in KNOWN_DEMO_FIXTURES:
        conn.execute(
            "UPDATE requests SET is_demo_fixture = 1 WHERE id = ? AND title = ?;",
            (req_id, req_title),
        )

    conn.execute(
        "INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?);",
        (mig_id, utc_now_iso()),
    )


DEFAULT_TEST_TRACKS = [
    (
        "e2e",
        "End-to-End Quality Engineering",
        "E2E Quality Eng.",
        "End-to-end automation engineering, cross-service quality gates, contract/service virtualization, test data tooling, and release acceptance validation.",
        1,
        1,
        1,
    ),
    (
        "performance",
        "Performance Engineering",
        "Performance Eng.",
        "Capacity modeling, load harness engineering, profiling & bottleneck tuning, SLO latency/throughput validation, autoscaling, and observability gates.",
        1,
        1,
        2,
    ),
    (
        "resilience",
        "Resilience & Chaos Engineering",
        "Resilience",
        "RTO/RPO objectives, fault injection engineering, failover drills, steady-state signals, and blast-radius guardrails.",
        1,
        1,
        3,
    ),
    (
        "security",
        "Security & Penetration Audit",
        "Security",
        "Attack surface reviews, OAuth/RBAC tenant isolation, compliance threat focus, prior scans, remediation verification, and severity gates.",
        0,
        1,
        4,
    ),
    (
        "cadf",
        "CADF Testing & Engineering",
        "CADF",
        "CADF framework & adapter engineering, audit/control event instrumentation, automated compliance verification, pipeline validation, and drift testing.",
        1,
        1,
        5,
    ),
    (
        "client_implementation",
        "Client Implementation Testing & Engineering",
        "Client Impl.",
        "Client onboarding engineering, custom API/config integrations, data migration & reconciliation, SIT/UAT validation, cutover readiness, and handover.",
        1,
        1,
        6,
    ),
]

TRACK_ID_RE = re.compile(r"^[a-z][a-z0-9_-]{1,31}$")
RESERVED_TRACK_IDS = {"all", "all_view", "global", "new", "edit", "delete", "admin"}


def ensure_test_tracks_migration(conn: sqlite3.Connection) -> None:
    """Seeds default test_tracks once and preserves existing enabled_categories_json flags.
    Uses schema_migrations so deleted default tracks do not reappear on subsequent calls."""
    mig_id = "2026_12_test_tracks_table_v1"
    already = conn.execute("SELECT id FROM schema_migrations WHERE id = ?;", (mig_id,)).fetchone()
    if already:
        return

    existing_cnt = conn.execute("SELECT COUNT(*) AS cnt FROM test_tracks;").fetchone()["cnt"]
    if existing_cnt == 0:
        enabled_map: dict = {}
        ps_row = conn.execute("SELECT enabled_categories_json FROM portal_settings WHERE id = 1;").fetchone()
        if ps_row and ps_row["enabled_categories_json"]:
            try:
                parsed = json.loads(ps_row["enabled_categories_json"])
                if isinstance(parsed, dict):
                    enabled_map = parsed
            except Exception:
                enabled_map = {}

        now = utc_now_iso()
        for tid, label, short_label, desc, is_primary, default_enabled, sort_order in DEFAULT_TEST_TRACKS:
            enabled_val = 1 if bool(enabled_map.get(tid, bool(default_enabled))) else 0
            conn.execute(
                """
                INSERT INTO test_tracks (
                    id, label, short_label, description, is_primary, enabled, sort_order, updated_at, updated_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (tid, label, short_label, desc, is_primary, enabled_val, sort_order, now, "System"),
            )

    conn.execute(
        "INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?);",
        (mig_id, utc_now_iso()),
    )


def row_to_track(row: sqlite3.Row, question_counts: dict | None = None, request_counts: dict | None = None) -> dict:
    tid = row["id"]
    item = {
        "id": tid,
        "label": row["label"],
        "shortLabel": row["short_label"],
        "description": row["description"] or "",
        "isPrimary": bool(row["is_primary"]),
        "enabled": bool(row["enabled"]),
        "order": int(row["sort_order"]),
        "updatedAt": row["updated_at"],
        "updatedBy": row["updated_by"],
    }
    if question_counts is not None:
        item["questionCount"] = int(question_counts.get(tid, 0))
    if request_counts is not None:
        item["requestCount"] = int(request_counts.get(tid, 0))
    return item


def fetch_tracks(conn: sqlite3.Connection, include_counts: bool = False) -> list[dict]:
    rows = conn.execute("SELECT * FROM test_tracks ORDER BY sort_order ASC, label ASC;").fetchall()
    if not include_counts:
        return [row_to_track(r) for r in rows]
    q_counts = {
        r["category_scope"]: r["cnt"]
        for r in conn.execute("SELECT category_scope, COUNT(*) AS cnt FROM questions GROUP BY category_scope;").fetchall()
    }
    r_counts = {
        r["category"]: r["cnt"]
        for r in conn.execute("SELECT category, COUNT(*) AS cnt FROM requests GROUP BY category;").fetchall()
    }
    return [row_to_track(r, q_counts, r_counts) for r in rows]


def sync_enabled_categories_from_tracks(conn: sqlite3.Connection) -> None:
    rows = conn.execute("SELECT id, enabled FROM test_tracks ORDER BY sort_order ASC;").fetchall()
    enabled_map = {r["id"]: bool(r["enabled"]) for r in rows}
    conn.execute(
        "UPDATE portal_settings SET enabled_categories_json = ? WHERE id = 1;",
        (json.dumps(enabled_map),),
    )


def validate_track_input(raw: dict, require_id: bool = True, fixed_id: str | None = None) -> tuple[dict | None, str | None]:
    if not isinstance(raw, dict):
        return None, "Track payload must be a JSON object."

    tid = (fixed_id if fixed_id is not None else str(raw.get("id") or "")).strip().lower()
    if require_id or tid:
        if not TRACK_ID_RE.match(tid):
            return None, "Track key must be 2–32 chars, start with a letter, and use only lowercase letters, numbers, hyphens, or underscores."
        if tid in RESERVED_TRACK_IDS:
            return None, f'Track key "{tid}" is reserved and cannot be used.'

    label = str(raw.get("label") or "").strip()
    if len(label) < 2 or len(label) > 80:
        return None, "Track name must be between 2 and 80 characters."

    short_label = str(raw.get("shortLabel") or "").strip()
    if len(short_label) < 2 or len(short_label) > 36:
        return None, "Short label must be between 2 and 36 characters."

    description = str(raw.get("description") or "").strip()
    if len(description) > 280:
        return None, "Description must be 280 characters or fewer."

    is_primary = raw.get("isPrimary", False)
    if not isinstance(is_primary, bool):
        return None, "isPrimary must be a boolean."

    enabled = raw.get("enabled", True)
    if not isinstance(enabled, bool):
        return None, "enabled must be a boolean."

    order_val = raw.get("order")
    order_int = None
    if order_val is not None:
        if isinstance(order_val, bool) or not isinstance(order_val, (int, float)) or int(order_val) != order_val or int(order_val) < 1:
            return None, "order must be a positive integer."
        order_int = int(order_val)

    return {
        "id": tid,
        "label": label,
        "shortLabel": short_label,
        "description": description,
        "isPrimary": is_primary,
        "enabled": enabled,
        "order": order_int,
    }, None


BRANCHING_SEED_QUESTIONS = [
    ("q-pci-scope", "system_context", "all", "Regulated Audit & Evidence Controls", "Select compliance controls that must be evidenced for this restricted system.", None, "multiselect", ["PCI DSS Cardholder Data", "SOC 2 Type II Controls", "Regional Data Residency", "Immutable Audit Logging"], 1, 1, 4, 0, {"dependsOnQuestionId": "q-data-classification", "operator": "equals", "value": "Restricted (PCI / Regulated)"}),
    ("q-perf-soak-notes", "nfr_targets", "performance", "Soak Endurance Stability & Memory Criteria", "Specify max allowed heap growth, GC pause budget, or connection leak thresholds over 8 hours.", "e.g. Heap drift < 3%, GC pause p99 < 40ms, flat DB pool usage", "textarea", None, 1, 1, 8, 0, {"dependsOnQuestionId": "q-perf-profiles", "operator": "includes", "value": "8-Hour Soak Endurance"}),
    ("q-perf-spike-factor", "nfr_targets", "performance", "Spike Multiplier & Ramp Window", "How quickly does traffic surge above baseline during burst events?", "e.g. 5x baseline (15,000 RPS) within 30 seconds", "text", None, 1, 1, 9, 0, {"dependsOnQuestionId": "q-perf-profiles", "operator": "includes", "value": "Spike / Burst"}),
    ("q-sec-waf-url", "nfr_targets", "security", "External Staging Base URL & WAF Allowlist", "Provide the public staging hostname and confirm scanner IP ranges are allowlisted.", "https://stage-api.veritas-corp.io", "text", None, 1, 1, 12, 0, {"dependsOnQuestionId": "q-sec-surface", "operator": "includes", "value": "Public Internet API"}),
    ("q-sec-oauth-scopes", "nfr_targets", "security", "Test Tenant Credentials & OAuth Scopes", "List dedicated non-prod client IDs and role scopes prepared for authZ/BOLA testing.", "e.g. tenant-a-reader, tenant-b-admin (provisioned in vault)", "textarea", None, 1, 1, 13, 0, {"dependsOnQuestionId": "q-sec-surface", "operator": "includes", "value": "OAuth 2.0 / OIDC"}),
    ("q-res-region-pair", "nfr_targets", "resilience", "Primary & Failover Regions / AZs", "Specify the active and standby zones involved in the failover exercise.", "e.g. us-east-1a/b -> us-west-2a", "text", None, 1, 1, 16, 0, {"dependsOnQuestionId": "q-res-chaos-scenarios", "operator": "includes", "value": "AZ / Region Failover"}),
    ("q-res-db-engine", "nfr_targets", "resilience", "Database Engine & Replication Mode", "Helps SRE align the automated failover fault script with your data store.", None, "select", ["PostgreSQL Streaming", "MySQL Group Replication", "Spanner / CockroachDB", "DynamoDB Global Table"], 1, 1, 17, 0, {"dependsOnQuestionId": "q-res-chaos-scenarios", "operator": "includes", "value": "Database Primary Termination"}),
    ("q-e2e-viewport-matrix", "nfr_targets", "e2e", "Required Browser & Viewport Matrix", "Choose which client viewports and checks must pass for the web journey.", None, "multiselect", ["Desktop Chrome", "Desktop Safari / WebKit", "Mobile Viewport (390px)", "Accessibility AA Scan"], 1, 1, 20, 0, {"dependsOnQuestionId": "q-e2e-browsers-channels", "operator": "includes", "value": "Web (Chromium / WebKit)"}),
    ("q-env-gap-plan", "environment_readiness", "all", "Scale Gap & Data Masking Remediation Plan", "Since production parity is not yet confirmed, explain sizing gaps or synthetic data plans.", "Describe how test validity will be protected or when parity will be ready...", "textarea", None, 1, 1, 23, 0, {"dependsOnQuestionId": "q-env-parity", "operator": "is_false"}),
]


def ensure_branching_seed_migration(conn: sqlite3.Connection) -> None:
    """Safely enriches an existing pre-branching DB once without wiping requests."""
    has_any_condition = conn.execute(
        "SELECT COUNT(*) AS cnt FROM questions WHERE condition_json IS NOT NULL AND condition_json != '';"
    ).fetchone()["cnt"]
    q_cnt = conn.execute("SELECT COUNT(*) AS cnt FROM questions;").fetchone()["cnt"]
    if q_cnt == 0 or has_any_condition > 0:
        return

    # Only run automatic branching upgrade if standard seed question IDs exist
    has_core = conn.execute("SELECT COUNT(*) AS cnt FROM questions WHERE id = 'q-env-parity';").fetchone()["cnt"]
    if has_core == 0:
        return

    for q in BRANCHING_SEED_QUESTIONS:
        exists = conn.execute("SELECT id FROM questions WHERE id = ?;", (q[0],)).fetchone()
        if not exists:
            conn.execute(
                """
                INSERT INTO questions (
                    id, section, category_scope, label, helper_text, placeholder,
                    type, options_json, required, is_visible, sort_order, is_core, condition_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    q[0], q[1], q[2], q[3], q[4], q[5], q[6],
                    json.dumps(q[7]) if q[7] is not None else None,
                    q[8], q[9], q[10], q[11], json.dumps(q[12]),
                ),
            )

    # Branch existing APM URL question cleanly to show when parity is confirmed
    conn.execute(
        "UPDATE questions SET condition_json = ? WHERE id = 'q-env-observability' AND (condition_json IS NULL OR condition_json = '');",
        (json.dumps({"dependsOnQuestionId": "q-env-parity", "operator": "is_true"}),),
    )

    # Normalize sort_order cleanly across sections
    section_rank = {"system_context": 1, "nfr_targets": 2, "environment_readiness": 3, "custom": 4}
    rows = conn.execute("SELECT id, section, sort_order FROM questions;").fetchall()
    sorted_rows = sorted(rows, key=lambda r: (section_rank.get(r["section"], 9), r["sort_order"], r["id"]))
    for idx, r in enumerate(sorted_rows, start=1):
        conn.execute("UPDATE questions SET sort_order = ? WHERE id = ?;", (idx, r["id"]))


E2E_ENRICHMENT_QUESTIONS = [
    ("q-e2e-journey-type", "nfr_targets", "e2e", "Primary Journey Pattern", "Classify the dominant flow so the testing team can plan test coverage and partner touchpoints.", None, "select", ["Customer Checkout / Onboarding", "Cross-Service API Orchestration", "Partner / Third-Party Integration", "Platform Migration / Cutover"], 1, 1, 18, 0, None),
    ("q-e2e-dep-availability", "nfr_targets", "e2e", "Dependent Services Ready in Target Environment?", "Flag any mocked services or partner dependencies so the assignee can coordinate early.", None, "select", ["All live & ready", "Partially stubbed / mocked", "Waiting on partner team"], 1, 1, 20, 0, None),
    ("q-e2e-dep-coordination", "nfr_targets", "e2e", "Stubbed Endpoints, Partner Owners & Readiness ETA", "List which dependencies are mocked or pending, who owns them, and when they will be ready.", "e.g. Sanctions mock endpoint /mock/screen; owner: @risk-platform; live by Jan 3", "textarea", None, 1, 1, 21, 0, {"dependsOnQuestionId": "q-e2e-dep-availability", "operator": "not_equals", "value": "All live & ready"}),
    ("q-e2e-api-contract", "nfr_targets", "e2e", "OpenAPI / GraphQL Schema & Auth Notes", "Link to schema docs, Postman/Bruno collection, or service-token instructions.", "https://api-docs.internal/service/openapi.yaml", "text", None, 1, 1, 24, 0, {"dependsOnQuestionId": "q-e2e-browsers-channels", "operator": "includes", "value": "REST / GraphQL API Suite"}),
    ("q-e2e-async-events", "nfr_targets", "e2e", "Topics, Webhooks & Async Settlement Timeout", "List Kafka topics, queues, or webhook callbacks verified and maximum expected delivery delay.", "e.g. payout.settled topic + POST /webhooks/status; expect within 90s", "textarea", None, 1, 1, 25, 0, {"dependsOnQuestionId": "q-e2e-browsers-channels", "operator": "includes", "value": "Event-Driven Async Flows"}),
    ("q-e2e-batch-details", "nfr_targets", "e2e", "Batch Schedule, Input Volume & Reconciliation File", "Describe the trigger cadence, expected row count, and output file location to verify.", "e.g. Daily 02:00 UTC job, ~25k rows, s3://stage-recon/daily/", "text", None, 1, 1, 26, 0, {"dependsOnQuestionId": "q-e2e-browsers-channels", "operator": "includes", "value": "Batch Reconciliation"}),
    ("q-e2e-test-data", "nfr_targets", "e2e", "Test Data Strategy", "How will test accounts, orders, or fixtures be prepared for execution?", None, "select", ["Self-service generator / scripts", "Pre-seeded synthetic fixtures", "Masked production snapshot", "Partner-supplied accounts"], 1, 1, 27, 0, None),
    ("q-e2e-test-data-details", "nfr_targets", "e2e", "Test Accounts, Fixture Needs & Reset Expectations", "Detail required account tiers, vault secret names, seed volume, or cleanup needed between runs.", "e.g. 2 merchant accounts (USD/EUR) in Vault under e2e/fx-payout; reset ledger between runs", "textarea", None, 1, 1, 28, 0, {"dependsOnQuestionId": "q-e2e-test-data", "operator": "not_equals", "value": "Self-service generator / scripts"}),
    ("q-e2e-acceptance-criteria", "nfr_targets", "e2e", "Acceptance Criteria & Release Sign-Off Gate", "Define what passing looks like — journey pass rate, defect bar, and required sign-off evidence.", "e.g. 100% critical journeys pass, 0 open P0/P1 defects, ledger totals match within 0.00%", "textarea", None, 1, 1, 29, 0, None),
    ("q-e2e-execution-window", "nfr_targets", "e2e", "Code-Ready Date & Preferred Testing Window", "Complementary to your Target Release Date — when builds are deployed and any demo/freeze windows.", "e.g. Build ready Dec 29; test window Dec 30–Jan 6; sign-off demo Jan 7", "text", None, 1, 1, 30, 0, None),
    ("q-e2e-partner-contacts", "nfr_targets", "e2e", "Partner Teams & Coordination Contacts", "Tech leads, environment owners, or external team contacts the assignee should coordinate with.", "e.g. Core Payments: @a.patel, Environment Ops: #env-e2e-support", "textarea", None, 0, 1, 31, 0, None),
]


def ensure_e2e_enrichment_migration(conn: sqlite3.Connection) -> None:
    """Safely enriches existing DBs once with focused E2E questions & coordination fields."""
    mig_id = "2026_12_e2e_enrichment_v1"
    already = conn.execute("SELECT id FROM schema_migrations WHERE id = ?;", (mig_id,)).fetchone()
    if already:
        return

    for q in E2E_ENRICHMENT_QUESTIONS:
        exists = conn.execute("SELECT id FROM questions WHERE id = ?;", (q[0],)).fetchone()
        if not exists:
            conn.execute(
                """
                INSERT INTO questions (
                    id, section, category_scope, label, helper_text, placeholder,
                    type, options_json, required, is_visible, sort_order, is_core, condition_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    q[0], q[1], q[2], q[3], q[4], q[5], q[6],
                    json.dumps(q[7]) if q[7] is not None else None,
                    q[8], q[9], q[10], q[11],
                    json.dumps(q[12]) if q[12] is not None else None,
                ),
            )

    # Clarify existing global scope helper text subtly so E2E submitters know it covers journeys
    conn.execute(
        "UPDATE questions SET helper_text = ? WHERE id = 'q-change-scope';",
        ("List the critical user journeys, APIs, workflows, and any explicit out-of-scope boundaries for this request.",),
    )

    # Seed helpful coordination status on existing active requests only if unset
    coord_defaults = [
        ("NFT-2026-0104", "On Track", "Running 8-hour soak endurance script in perf-us-east-1; monitoring heap drift."),
        ("NFT-2026-0108", "Waiting on Team", "Coordinating with Identity Platform for non-prod KMS rotation role binding."),
    ]
    for req_id, c_status, n_step in coord_defaults:
        conn.execute(
            """
            UPDATE requests
            SET coordination_status = ?, next_step = ?
            WHERE id = ? AND (coordination_status IS NULL OR coordination_status = '');
            """,
            (c_status, n_step, req_id),
        )

    # Cleanly order E2E questions right after global context and keep section ordering consistent
    desired_order = [
        "q-arch-diagram", "q-change-scope", "q-data-classification", "q-pci-scope",
        "q-e2e-journey-type", "q-e2e-dependencies", "q-e2e-dep-availability", "q-e2e-dep-coordination",
        "q-e2e-browsers-channels", "q-e2e-viewport-matrix", "q-e2e-api-contract", "q-e2e-async-events",
        "q-e2e-batch-details", "q-e2e-test-data", "q-e2e-test-data-details",
        "q-e2e-acceptance-criteria", "q-e2e-execution-window", "q-e2e-partner-contacts",
        "q-perf-rps", "q-perf-latency", "q-perf-profiles", "q-perf-soak-notes", "q-perf-spike-factor",
        "q-res-rto-rpo", "q-res-chaos-scenarios", "q-res-region-pair", "q-res-db-engine",
        "q-sec-surface", "q-sec-compliance", "q-sec-waf-url", "q-sec-oauth-scopes",
        "q-env-parity", "q-env-observability", "q-env-gap-plan",
    ]
    rank = {qid: i for i, qid in enumerate(desired_order)}
    section_rank = {"system_context": 1, "nfr_targets": 2, "environment_readiness": 3, "custom": 4}
    rows = conn.execute("SELECT id, section, sort_order FROM questions;").fetchall()
    sorted_rows = sorted(
        rows,
        key=lambda r: (
            section_rank.get(r["section"], 9),
            rank.get(r["id"], 500 + (r["sort_order"] or 0)),
            r["sort_order"] or 0,
        ),
    )
    for idx, r in enumerate(sorted_rows, start=1):
        conn.execute("UPDATE questions SET sort_order = ? WHERE id = ?;", (idx, r["id"]))

    conn.execute(
        "INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?);",
        (mig_id, utc_now_iso()),
    )


COMPREHENSIVE_TRACK_QUESTIONS = [
    # --- Global (all tracks): system_context ---
    ("q-change-driver", "system_context", "all", "Request Driver / Release Type", "Helps reviewers size effort, urgency, and test depth for this intake.", None, "select", ["New Feature Launch", "Major Refactor / Upgrade", "Platform Migration / Cutover", "Peak Event / Seasonal Readiness", "Periodic / Compliance Audit"], 1, 1, 3, 0, None),
    ("q-pii-controls", "system_context", "all", "PII Handling & Masking Controls", "Select safeguards applied to protect confidential personal data in non-production environments.", None, "multiselect", ["Synthetic Data Only", "Tokenized / Masked Fields", "Non-Prod Retention Purge", "PII Redaction in Logs"], 1, 1, 5, 0, {"dependsOnQuestionId": "q-data-classification", "operator": "equals", "value": "Confidential (PII)"}),

    # --- Global (all tracks): environment_readiness ---
    ("q-env-access-needed", "environment_readiness", "all", "Special Environment Access or Approvals Required?", "Flag if testers need VPN access, SSO roles, firewall allowlists, or jump-host permissions.", None, "boolean", None, 1, 1, 70, 0, None),
    ("q-env-access-details", "environment_readiness", "all", "Access Groups, Permissions & Approver Contact", "List required IAM/SSO groups, firewall tickets, or service accounts and who approves them.", "e.g. Okta group qa-stage-ro; firewall ticket NET-482; approver: @platform-sec", "textarea", None, 1, 1, 71, 0, {"dependsOnQuestionId": "q-env-access-needed", "operator": "is_true"}),
    ("q-env-known-risks", "environment_readiness", "all", "Release Freeze Dates, Blockers & Pre-Existing Issues", "Optional notes on change freezes, known flaky services, or open defects that may affect testing.", "e.g. Quarter-end freeze Jan 14–16; intermittent latency in staging notification queue", "textarea", None, 0, 1, 72, 0, None),

    # --- End-to-End (e2e) ---
    ("q-e2e-cutover-plan", "nfr_targets", "e2e", "Dual-Run, Parallel Comparison & Rollback Approach", "Explain how legacy vs. new outputs will be compared and what triggers a rollback.", "e.g. Shadow traffic for 48h, ledger totals diff < 0.00%, feature-flag rollback under 5m", "textarea", None, 1, 1, 11, 0, {"dependsOnQuestionId": "q-e2e-journey-type", "operator": "equals", "value": "Platform Migration / Cutover"}),
    ("q-e2e-partner-sandbox", "nfr_targets", "e2e", "External Partner Sandbox, SLA & Rate Limits", "Provide sandbox endpoint details, credential expiry, call quotas, or partner maintenance hours.", "e.g. https://sandbox.partner.example; 60 req/min limit; offline Sundays 01:00–04:00 UTC", "textarea", None, 1, 1, 12, 0, {"dependsOnQuestionId": "q-e2e-journey-type", "operator": "equals", "value": "Partner / Third-Party Integration"}),
    ("q-e2e-automation-status", "nfr_targets", "e2e", "Existing Test Cases & Automation Readiness", "Indicate what test assets exist so the team can scope design vs. execution effort accurately.", None, "select", ["Automated suite exists", "Manual test cases ready", "Needs new test design / cases", "Exploratory / ad-hoc only"], 1, 1, 22, 0, None),
    ("q-e2e-automation-link", "nfr_targets", "e2e", "Test Suite Repository / CI Pipeline Link", "Link to the Playwright/Cypress/API suite and latest CI run status.", "https://git.internal/team/e2e-suite/actions", "text", None, 0, 1, 23, 0, {"dependsOnQuestionId": "q-e2e-automation-status", "operator": "equals", "value": "Automated suite exists"}),
    ("q-e2e-test-case-link", "nfr_targets", "e2e", "Test Plan / TestRail / Zephyr Link", "Share where documented manual test scenarios and expected results live.", "https://testrail.internal/suites/view/4201", "text", None, 0, 1, 24, 0, {"dependsOnQuestionId": "q-e2e-automation-status", "operator": "equals", "value": "Manual test cases ready"}),
    ("q-e2e-design-inputs", "nfr_targets", "e2e", "Acceptance Scenarios, Figma Flows & Spec Links", "Provide product specs, user stories, or UX flows the testing team should use to design test cases.", "e.g. Jira epic PAY-890, Figma flow links, state-transition diagram", "textarea", None, 1, 1, 25, 0, {"dependsOnQuestionId": "q-e2e-automation-status", "operator": "equals", "value": "Needs new test design / cases"}),
    ("q-e2e-negative-scenarios", "nfr_targets", "e2e", "Negative & Error-Handling Scenarios in Scope", "Select failure paths and edge cases that must be verified beyond happy-path journeys.", None, "multiselect", ["Invalid Inputs & Validation", "Payment / Downstream Failure", "Timeout, Retry & Idempotency", "Duplicate Submission / Concurrency", "Session Expiry / Permission Denied"], 0, 1, 26, 0, None),
    ("q-e2e-feature-flags", "nfr_targets", "e2e", "Are Feature Flags or Config Toggles Required?", "Indicate whether the target environment needs specific feature flags or config overrides enabled.", None, "boolean", None, 1, 1, 27, 0, None),
    ("q-e2e-feature-flag-names", "nfr_targets", "e2e", "Feature Flag Keys, Target Values & Toggle Owner", "List each flag key, required state (on/off/variant), and who can toggle it during testing.", "e.g. fx_payout_v2=true, instant_settle_enabled=true; owner: @payments-eng", "textarea", None, 1, 1, 28, 0, {"dependsOnQuestionId": "q-e2e-feature-flags", "operator": "is_true"}),
    ("q-e2e-out-of-scope", "nfr_targets", "e2e", "Deferred Scenarios & Known Environment Limitations", "Note any journeys postponed to a later release or limitations testers should not log as bugs.", "e.g. Refund reversals deferred to Phase 2; SMS delivery routed to mock inbox", "textarea", None, 0, 1, 29, 0, None),
    ("q-e2e-defect-triage", "nfr_targets", "e2e", "Defect Triage Channel & Bug Tracking Project", "Optional Slack channel, Jira project key, or daily triage sync time for faster issue turnaround.", "e.g. #fx-payout-e2e · Jira key: FXE2E · 10:00 AM daily standup", "text", None, 0, 1, 30, 0, None),

    # --- Performance & Load (performance) ---
    ("q-perf-workload-mix", "nfr_targets", "performance", "Critical Endpoint / Transaction Mix & Weights", "Share the representative traffic split across endpoints or user actions during peak load.", "e.g. 60% GET /catalog, 25% POST /cart, 15% POST /checkout", "textarea", None, 1, 1, 34, 0, None),
    ("q-perf-payload-size", "nfr_targets", "performance", "Typical Request / Payload Profile", "Helps size load generators, network egress, and serialization overhead.", None, "select", ["Small JSON (< 10 KB)", "Medium Payload (10–250 KB)", "Large Payload / File (250 KB–10 MB)", "Streaming / WebSocket"], 0, 1, 35, 0, None),
    ("q-perf-data-volume", "nfr_targets", "performance", "Target Database Row Count & Cache Warm-Up State", "Specify dataset size and cache hit-rate assumptions so results reflect production scale.", "e.g. 50M orders, 10M users seeded; Redis warm at ~80% hit rate", "textarea", None, 1, 1, 36, 0, None),
    ("q-perf-baseline-exists", "nfr_targets", "performance", "Do Previous Production or Load-Test Baselines Exist?", "Indicate whether prior benchmarks are available for regression comparison.", None, "boolean", None, 1, 1, 37, 0, None),
    ("q-perf-baseline-ref", "nfr_targets", "performance", "Baseline Report Link & Key Comparison Metrics", "Link to the previous benchmark report or production snapshot metrics.", "e.g. Confluence Q3 report — p95 145ms at 3,200 RPS, 62% avg CPU", "text", None, 1, 1, 38, 0, {"dependsOnQuestionId": "q-perf-baseline-exists", "operator": "is_true"}),
    ("q-perf-autoscaling", "nfr_targets", "performance", "Validate Horizontal Autoscaling Under Load?", "Confirm if HPA / cluster autoscaling behavior should be exercised during the run.", None, "boolean", None, 1, 1, 39, 0, None),
    ("q-perf-autoscale-params", "nfr_targets", "performance", "Min/Max Replicas, Trigger Metric & Scale-Up Time", "Define autoscaling policy thresholds so engineers can verify elasticity and cold-start impact.", "e.g. Min 4 / Max 24 pods; CPU 65% target; scale-up < 90s", "text", None, 1, 1, 40, 0, {"dependsOnQuestionId": "q-perf-autoscaling", "operator": "is_true"}),
    ("q-perf-exit-criteria", "nfr_targets", "performance", "Resource Ceiling & Pass/Fail Gate", "Specify CPU/memory limits, DB saturation thresholds, or error-budget rules for sign-off.", "e.g. CPU < 75%, DB connections < 80% pool, 0 OOMKills, error rate < 0.05%", "textarea", None, 1, 1, 41, 0, None),
    ("q-perf-exec-window", "nfr_targets", "performance", "Preferred Load Window & Shared-Environment Constraints", "Optional scheduling limits to avoid impacting other teams sharing staging infrastructure.", "e.g. Run after 19:00 UTC or weekends; notify #stage-ops 2h prior", "text", None, 0, 1, 42, 0, None),

    # --- Resilience & Chaos Engineering (resilience) ---
    ("q-res-latency-targets", "nfr_targets", "resilience", "Target Dependencies, Injected Delay & Fallback Behavior", "Name the dependencies to slow down, delay values, and expected timeout/circuit-breaker response.", "e.g. Fraud API +3s latency for 5m; expect circuit open in 10s with safe fallback", "text", None, 1, 1, 47, 0, {"dependsOnQuestionId": "q-res-chaos-scenarios", "operator": "includes", "value": "Downstream Latency Injection"}),
    ("q-res-queue-details", "nfr_targets", "resilience", "Affected Topics / Queues, DLQ Handling & Replay Verification", "Describe message brokers impacted, dead-letter queue alerts, and how backlog replay is validated.", "e.g. orders.events topic; pause consumer 5m; verify zero duplicate processing on resume", "textarea", None, 1, 1, 48, 0, {"dependsOnQuestionId": "q-res-chaos-scenarios", "operator": "includes", "value": "Kafka / Queue Partition"}),
    ("q-res-dns-details", "nfr_targets", "resilience", "Domains / Certs in Scope & Automated Rotation Owner", "List hostnames, TLS certificates, or TTL assumptions being tested for expiry/failover.", "e.g. api.stage.veritas-corp.io; cert-manager rotation owned by @net-infra", "text", None, 1, 1, 49, 0, {"dependsOnQuestionId": "q-res-chaos-scenarios", "operator": "includes", "value": "DNS / Certificate Expiry"}),
    ("q-res-steady-state", "nfr_targets", "resilience", "Steady-State Hypothesis & Health Signals", "Define the SLIs that must stay within bounds to prove resilience during fault injection.", "e.g. Availability >= 99.9%, synthetic checkout succeeds within 2s, zero stuck locks", "textarea", None, 1, 1, 50, 0, None),
    ("q-res-blast-radius", "nfr_targets", "resilience", "Blast Radius Guardrails & Abort Triggers", "State strict halt conditions and how to immediately stop the fault if thresholds breach.", "e.g. Abort if error rate > 5% for 60s or synthetic probe fails twice; kill switch in Gremlin", "textarea", None, 1, 1, 51, 0, None),
    ("q-res-gameday-mode", "nfr_targets", "resilience", "Execution Format", "Choose whether this drill runs automatically or as a coordinated live session.", None, "select", ["Automated CI / Chaos Runner", "Guided SRE GameDay", "Dry-Run Tabletop First"], 1, 1, 52, 0, None),
    ("q-res-oncall-owner", "nfr_targets", "resilience", "Service On-Call Lead & Incident Bridge / Channel", "Identify who joins the live GameDay bridge and can authorize rollback or remediation.", "e.g. @l.oconnor + primary service on-call; bridge #gameday-checkout", "text", None, 1, 1, 53, 0, {"dependsOnQuestionId": "q-res-gameday-mode", "operator": "equals", "value": "Guided SRE GameDay"}),
    ("q-res-runbook-link", "nfr_targets", "resilience", "Recovery Runbook & Rollback Procedure Link", "Optional link to the operational runbook validated during this exercise.", "https://wiki.internal/runbooks/service-failover", "text", None, 0, 1, 54, 0, None),
    ("q-res-backup-restore", "nfr_targets", "resilience", "Include Backup Restore / Point-in-Time Recovery Verification?", "Optional toggle if this exercise also verifies snapshot restore and data integrity.", None, "boolean", None, 0, 1, 55, 0, None),

    # --- Security & Penetration Audit (security) ---
    ("q-sec-testing-depth", "nfr_targets", "security", "Assessment Type & Depth", "Classify the review scope so security engineers allocate the right test plan and timeframe.", None, "select", ["Targeted Delta / Feature Review", "Full OWASP / Penetration Test", "Pre-Release Verification Retest", "Threat Model & Design Review"], 1, 1, 56, 0, None),
    ("q-sec-retest-ref", "nfr_targets", "security", "Prior Finding IDs / Ticket Links to Retest", "List previously reported vulnerabilities and remediation PRs being verified.", "e.g. SEC-412 (BOLA on /invoices), SEC-419 (missing rate limit); PR #2841", "text", None, 1, 1, 57, 0, {"dependsOnQuestionId": "q-sec-testing-depth", "operator": "equals", "value": "Pre-Release Verification Retest"}),
    ("q-sec-rbac-matrix", "nfr_targets", "security", "Role Hierarchy & Cross-Tenant Test Accounts", "Outline role levels (viewer, editor, admin) and expected allow/deny isolation boundaries.", "e.g. Org-A admin must receive 403 on Org-B resources; viewer cannot invoke DELETE endpoints", "textarea", None, 1, 1, 61, 0, {"dependsOnQuestionId": "q-sec-surface", "operator": "includes", "value": "RBAC / Multi-Tenant Isolation"}),
    ("q-sec-upload-details", "nfr_targets", "security", "Accepted File Types, Max Size & Webhook Signature Scheme", "Specify upload MIME limits, malware scanning, or HMAC/timestamp webhook validation rules.", "e.g. PDF/PNG max 10MB, AV scan async; webhooks use HMAC-SHA256 + 5m replay window", "textarea", None, 1, 1, 62, 0, {"dependsOnQuestionId": "q-sec-surface", "operator": "includes", "value": "File Upload / Webhook Ingestion"}),
    ("q-sec-mtls-notes", "nfr_targets", "security", "Service Identity, Cert Issuer & Allowed Caller Policies", "Describe SPIFFE/workload identities, mesh policies, and certificate rotation setup.", "e.g. Istio PeerAuthentication STRICT; callers limited to billing-ns/settlement-svc", "text", None, 1, 1, 63, 0, {"dependsOnQuestionId": "q-sec-surface", "operator": "includes", "value": "Internal mTLS Mesh"}),
    ("q-sec-prior-scans", "nfr_targets", "security", "Automated Scans Already Completed", "Check automated security checks run in CI so auditors avoid duplicating baseline findings.", None, "multiselect", ["SAST / CodeQL", "SCA / Dependency Audit", "Container / IaC Scan", "Secret Scanning", "DAST Baseline"], 0, 1, 64, 0, None),
    ("q-sec-repo-access", "nfr_targets", "security", "Source Repo, API Collection & Branch Under Review", "Optional reference for grey-box or white-box code and endpoint inspection.", "e.g. github.internal/veritas/partner-gateway (branch release/2.4)", "text", None, 0, 1, 65, 0, None),
    ("q-sec-out-of-scope", "nfr_targets", "security", "Out-of-Scope Hosts, Rate-Limit Exceptions & Do-Not-Test Rules", "Clearly state third-party endpoints, destructive actions, or load-sensitive routes excluded from testing.", "e.g. Do not scan prod IdP or send active payloads to third-party card processor", "textarea", None, 0, 1, 66, 0, None),
    ("q-sec-severity-gate", "nfr_targets", "security", "Release Blocking Severity Threshold", "Optional clarity on which vulnerability severities block go-live sign-off.", None, "select", ["Block on Critical & High", "Block on Critical only", "Advisory / Report only"], 0, 1, 67, 0, None),
]


QUALITY_ENGINEERING_TRACK_QUESTIONS = [
    # --- Additional Engineering Questions for End-to-End Quality Engineering (e2e) ---
    ("q-e2e-eng-deliverables", "nfr_targets", "e2e", "Quality Engineering Deliverables in Scope", "Select both engineering builds and testing execution workstreams needed.", None, "multiselect", ["Automation Framework / Harness", "CI/CD Quality Gate Integration", "Service Virtualization / Mocks", "Test Data Provisioning Tooling", "Manual & Exploratory Verification", "Defect Root-Cause Analysis"], 1, 1, 31, 0, None),
    ("q-e2e-ci-gate", "nfr_targets", "e2e", "CI/CD Pipeline, Reporting & Quality Gate Expectations", "Describe target pipelines (e.g. GitHub Actions, Jenkins), flake thresholds, or dashboard integrations to engineer.", "e.g. PR smoke suite < 10m; nightly regression to Allure/Grafana; auto-block merge on P0 failure", "textarea", None, 0, 1, 32, 0, None),

    # --- Additional Engineering Questions for Performance Engineering (performance) ---
    ("q-perf-eng-deliverables", "nfr_targets", "performance", "Performance Engineering Deliverables in Scope", "Specify engineering and optimization activities alongside load testing execution.", None, "multiselect", ["Load Generator / Script Engineering", "APM / Profiling Instrumentation", "Query / Cache / JVM Tuning", "Capacity & Cost Modeling", "Autoscaling Policy Optimization", "Benchmark & Sign-Off Execution"], 1, 1, 43, 0, None),
    ("q-perf-profiling-ready", "nfr_targets", "performance", "Current Profiling, Tracing & Bottleneck Visibility", "Note existing profilers, distributed tracing, or known hotspots to investigate during engineering.", "e.g. OpenTelemetry active; suspect p99 spike in PostgreSQL checkout query under lock contention", "textarea", None, 0, 1, 44, 0, None),

    # --- CADF Testing & Engineering (cadf) ---
    ("q-cadf-engagement-type", "nfr_targets", "cadf", "CADF Engineering & Testing Scope", "Select all CADF build, instrumentation, and verification workstreams required.", None, "multiselect", ["Framework / Adapter Engineering", "Control & Compliance Verification", "Schema / Event Instrumentation", "Automated Test Suite Build", "End-to-End Pipeline Validation", "Remediation & Optimization"], 1, 1, 80, 0, None),
    ("q-cadf-spec-link", "nfr_targets", "cadf", "CADF Specification, Control Matrix or Standards Link", "Link to the architecture spec, taxonomy standard, compliance matrix, or Jira epic.", "https://wiki.internal/cadf/spec-v2", "text", None, 1, 1, 81, 0, None),
    ("q-cadf-architecture-mode", "nfr_targets", "cadf", "Target CADF Integration Pattern", "Helps assign engineers experienced with the right ingestion, audit, or validation architecture.", None, "select", ["API / Event Stream Publisher", "Agent / Collector Instrumentation", "Batch Audit / Data Pipeline", "Hybrid Multi-Service Rollout"], 1, 1, 82, 0, None),
    ("q-cadf-event-schema", "nfr_targets", "cadf", "Target Event / Audit Schema & Taxonomy Details", "Describe event versions, required attributes (initiator, target, outcome, observer), and validation rules.", "e.g. CADF v1.1 JSON envelope; mandatory tenantId, correlationId, action, outcome fields", "textarea", None, 1, 1, 83, 0, {"dependsOnQuestionId": "q-cadf-engagement-type", "operator": "includes", "value": "Schema / Event Instrumentation"}),
    ("q-cadf-control-ids", "nfr_targets", "cadf", "Control IDs, Policy Rules & Evidence Requirements", "List compliance/framework controls and the machine-readable or auditable evidence expected.", "e.g. CTRL-IAM-04, CTRL-AUD-12; export signed JSON evidence bundle per release", "textarea", None, 1, 1, 84, 0, {"dependsOnQuestionId": "q-cadf-engagement-type", "operator": "includes", "value": "Control & Compliance Verification"}),
    ("q-cadf-eng-deliverables", "nfr_targets", "cadf", "Custom Components, Adapters or Tooling to Engineer", "Detail serializers, SDK wrappers, validators, connectors, or CI plugins the team must build or harden.", "e.g. Build Kafka schema validator middleware + automated regression harness in Python", "textarea", None, 1, 1, 85, 0, {"dependsOnQuestionId": "q-cadf-engagement-type", "operator": "includes", "value": "Framework / Adapter Engineering"}),
    ("q-cadf-downstream-sinks", "nfr_targets", "cadf", "Target Consumers, SIEM / Data Stores & Retention Rules", "List downstream audit sinks, queues, warehouses, and retention/immutability policies.", "e.g. Kafka audit.cadf -> SIEM + immutable S3 archive (7-year WORM retention)", "textarea", None, 1, 1, 86, 0, None),
    ("q-cadf-automation-ci", "nfr_targets", "cadf", "Automation & CI/CD Integration Readiness", "Indicate whether automated CADF checks and engineering pipelines already exist or need building.", None, "select", ["CI/CD gates required (new build)", "Extend existing automated framework", "Manual verification + automated evidence", "Exploratory / PoC assessment"], 1, 1, 87, 0, None),
    ("q-cadf-ci-repo", "nfr_targets", "cadf", "Repository / Pipeline URL & Target Branch", "Optional link to the CADF framework code, test harness, or pipeline definition.", "https://git.internal/platform/cadf-suite", "text", None, 0, 1, 88, 0, {"dependsOnQuestionId": "q-cadf-automation-ci", "operator": "not_equals", "value": "Exploratory / PoC assessment"}),
    ("q-cadf-negative-resilience", "nfr_targets", "cadf", "Negative, Drift & Resilience Checks in Scope", "Select edge cases and fault conditions to engineer and test against.", None, "multiselect", ["Malformed / Schema-Invalid Payloads", "Backpressure & Retry / DLQ Handling", "Tamper / AuthZ & Immutability Checks", "Schema Version Drift / Backward Compat", "High-Volume Ingestion Surge"], 0, 1, 89, 0, None),
    ("q-cadf-exit-criteria", "nfr_targets", "cadf", "Pass/Fail Criteria, Coverage Target & Sign-Off Gate", "Define measurable engineering deliverables and test pass thresholds required for release approval.", "e.g. 100% schema conformance, 0 dropped events at peak, automated CI gate green", "textarea", None, 1, 1, 90, 0, None),

    # --- Client Implementation Testing & Engineering (client_implementation) ---
    ("q-ci-engagement-type", "nfr_targets", "client_implementation", "Implementation Workstreams in Scope", "Select both engineering build tasks and testing validation activities for this client rollout.", None, "multiselect", ["Client Onboarding & Configuration", "Custom API / Adapter Engineering", "Data Migration & Mapping", "SIT / Partner Integration Testing", "UAT & Business Flow Validation", "Cutover & Hypercare Readiness"], 1, 1, 91, 0, None),
    ("q-ci-client-profile", "nfr_targets", "client_implementation", "Client / Tenant Name, Tier & Contracted Go-Live Date", "Identify the client implementation, SLA tier, and any fixed commercial launch milestones.", "e.g. Acme Financial (Enterprise Tier 1) — Go-live 2027-02-15", "text", None, 1, 1, 92, 0, None),
    ("q-ci-integration-model", "nfr_targets", "client_implementation", "Primary Client Integration Architecture", "Select the main technical channel connecting the client with the platform.", None, "select", ["REST / GraphQL API", "SFTP / Batch File Exchange", "SSO / IdP Federation (SAML / OIDC)", "Webhooks / Event Streaming", "Custom SDK / Embedded UI"], 1, 1, 93, 0, None),
    ("q-ci-custom-engineering", "nfr_targets", "client_implementation", "Custom Adapters, Connectors or Transform Logic Required", "Outline client-specific API mappings, payload transforms, feature extensions, or config scripts to engineer.", "e.g. Build ISO-20022 XML-to-JSON adapter + retryable webhook dispatcher for client ERP", "textarea", None, 1, 1, 94, 0, {"dependsOnQuestionId": "q-ci-engagement-type", "operator": "includes", "value": "Custom API / Adapter Engineering"}),
    ("q-ci-migration-scope", "nfr_targets", "client_implementation", "Source Systems, Record Volumes & Reconciliation Rules", "Specify legacy datasets migrating in, expected record counts, transformation rules, and zero-loss tolerance.", "e.g. 1.2M active accounts + 5yr ledger history from legacy CSV export; 100% balance parity", "textarea", None, 1, 1, 95, 0, {"dependsOnQuestionId": "q-ci-engagement-type", "operator": "includes", "value": "Data Migration & Mapping"}),
    ("q-ci-uat-plan", "nfr_targets", "client_implementation", "Client UAT Participants, Sign-Off Flows & Defect Cadence", "List client stakeholders executing UAT, critical acceptance scenarios, and triage sync schedule.", "e.g. Client Ops Lead + 4 analysts; daily 15m defect triage; formal sign-off doc required", "textarea", None, 1, 1, 96, 0, {"dependsOnQuestionId": "q-ci-engagement-type", "operator": "includes", "value": "UAT & Business Flow Validation"}),
    ("q-ci-env-isolation", "nfr_targets", "client_implementation", "Client Sandbox / Non-Prod Environment Status", "Flag environment provisioning engineering work or external client blockers early.", None, "select", ["Dedicated client sandbox live", "Shared staging tenant ready", "Needs provisioning / configuration engineering", "Waiting on client firewall / credentials"], 1, 1, 97, 0, None),
    ("q-ci-env-blockers", "nfr_targets", "client_implementation", "Provisioning Tasks, Firewall Tickets & Client Owners", "Detail what needs to be engineered or unlocked before integration testing can start.", "e.g. Provision tenant acme-uat, allowlist client egress IP, exchange OIDC metadata with @client-it", "textarea", None, 1, 1, 98, 0, {"dependsOnQuestionId": "q-ci-env-isolation", "operator": "not_equals", "value": "Dedicated client sandbox live"}),
    ("q-ci-cutover-rollback", "nfr_targets", "client_implementation", "Cutover Checklist, Backout Triggers & Hypercare Window", "Describe production launch steps, rollback criteria, monitoring alerts, and post-launch support owners.", "e.g. Freeze writes 2h prior, run smoke suite, backout if error rate > 1%, 14-day hypercare", "textarea", None, 1, 1, 99, 0, {"dependsOnQuestionId": "q-ci-engagement-type", "operator": "includes", "value": "Cutover & Hypercare Readiness"}),
    ("q-ci-security-compliance", "nfr_targets", "client_implementation", "Client-Specific Security & Isolation Checks", "Select tenant security, identity, and regulatory validations required for onboarding sign-off.", None, "multiselect", ["Tenant Data Isolation", "SSO / Role Mapping", "IP Allowlist / mTLS / Secrets", "Audit Trail & Export Controls", "Regulatory / Data Residency"], 0, 1, 100, 0, None),
    ("q-ci-exit-criteria", "nfr_targets", "client_implementation", "Implementation Sign-Off Criteria & Handover Artifacts", "Define measurable go-live acceptance gates and runbooks/configs handed over to Support & Ops.", "e.g. All SIT/UAT scenarios green, migration reconciled, runbook + alert rules handed to SRE", "textarea", None, 1, 1, 101, 0, None),
]


CANONICAL_QUESTION_ORDER = [
    # Step 2: Global system context
    "q-arch-diagram", "q-change-scope", "q-change-driver", "q-data-classification", "q-pci-scope", "q-pii-controls",
    # Step 3: End-to-End Quality Engineering (primary focus)
    "q-e2e-journey-type", "q-e2e-cutover-plan", "q-e2e-partner-sandbox",
    "q-e2e-dependencies", "q-e2e-dep-availability", "q-e2e-dep-coordination",
    "q-e2e-browsers-channels", "q-e2e-viewport-matrix", "q-e2e-api-contract", "q-e2e-async-events", "q-e2e-batch-details",
    "q-e2e-test-data", "q-e2e-test-data-details",
    "q-e2e-automation-status", "q-e2e-automation-link", "q-e2e-test-case-link", "q-e2e-design-inputs",
    "q-e2e-eng-deliverables", "q-e2e-ci-gate",
    "q-e2e-negative-scenarios",
    "q-e2e-feature-flags", "q-e2e-feature-flag-names",
    "q-e2e-acceptance-criteria", "q-e2e-execution-window", "q-e2e-out-of-scope", "q-e2e-partner-contacts", "q-e2e-defect-triage",
    # Step 3: Performance Engineering
    "q-perf-rps", "q-perf-latency", "q-perf-workload-mix", "q-perf-payload-size",
    "q-perf-profiles", "q-perf-soak-notes", "q-perf-spike-factor",
    "q-perf-data-volume",
    "q-perf-baseline-exists", "q-perf-baseline-ref",
    "q-perf-autoscaling", "q-perf-autoscale-params",
    "q-perf-eng-deliverables", "q-perf-profiling-ready",
    "q-perf-exit-criteria", "q-perf-exec-window",
    # Step 3: Resilience & Chaos Engineering
    "q-res-rto-rpo", "q-res-chaos-scenarios", "q-res-region-pair", "q-res-db-engine",
    "q-res-latency-targets", "q-res-queue-details", "q-res-dns-details",
    "q-res-steady-state", "q-res-blast-radius",
    "q-res-gameday-mode", "q-res-oncall-owner", "q-res-runbook-link", "q-res-backup-restore",
    # Step 3: Security & Penetration Audit
    "q-sec-testing-depth", "q-sec-retest-ref",
    "q-sec-surface", "q-sec-waf-url", "q-sec-oauth-scopes", "q-sec-rbac-matrix", "q-sec-upload-details", "q-sec-mtls-notes",
    "q-sec-compliance", "q-sec-prior-scans", "q-sec-repo-access", "q-sec-out-of-scope", "q-sec-severity-gate",
    # Step 3: CADF Testing & Engineering
    "q-cadf-engagement-type", "q-cadf-spec-link", "q-cadf-architecture-mode",
    "q-cadf-event-schema", "q-cadf-control-ids", "q-cadf-eng-deliverables",
    "q-cadf-downstream-sinks", "q-cadf-automation-ci", "q-cadf-ci-repo",
    "q-cadf-negative-resilience", "q-cadf-exit-criteria",
    # Step 3: Client Implementation Testing & Engineering
    "q-ci-engagement-type", "q-ci-client-profile", "q-ci-integration-model",
    "q-ci-custom-engineering", "q-ci-migration-scope", "q-ci-uat-plan",
    "q-ci-env-isolation", "q-ci-env-blockers", "q-ci-cutover-rollback",
    "q-ci-security-compliance", "q-ci-exit-criteria",
    # Step 4: Global environment readiness
    "q-env-parity", "q-env-observability", "q-env-gap-plan",
    "q-env-access-needed", "q-env-access-details", "q-env-known-risks",
]


def ensure_comprehensive_questions_migration(conn: sqlite3.Connection) -> None:
    """Safely adds comprehensive track-specific intake questions once without altering existing requests."""
    mig_id = "2026_12_comprehensive_tracks_v2"
    already = conn.execute("SELECT id FROM schema_migrations WHERE id = ?;", (mig_id,)).fetchone()
    if already:
        return

    for q in COMPREHENSIVE_TRACK_QUESTIONS:
        exists = conn.execute("SELECT id FROM questions WHERE id = ?;", (q[0],)).fetchone()
        if not exists:
            conn.execute(
                """
                INSERT INTO questions (
                    id, section, category_scope, label, helper_text, placeholder,
                    type, options_json, required, is_visible, sort_order, is_core, condition_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    q[0], q[1], q[2], q[3], q[4], q[5], q[6],
                    json.dumps(q[7]) if q[7] is not None else None,
                    q[8], q[9], q[10], q[11],
                    json.dumps(q[12]) if q[12] is not None else None,
                ),
            )

    rank = {qid: i for i, qid in enumerate(CANONICAL_QUESTION_ORDER)}
    section_rank = {"system_context": 1, "nfr_targets": 2, "environment_readiness": 3, "custom": 4}
    rows = conn.execute("SELECT id, section, sort_order FROM questions;").fetchall()
    sorted_rows = sorted(
        rows,
        key=lambda r: (
            section_rank.get(r["section"], 9),
            rank.get(r["id"], 500 + (r["sort_order"] or 0)),
            r["sort_order"] or 0,
        ),
    )
    for idx, r in enumerate(sorted_rows, start=1):
        conn.execute("UPDATE questions SET sort_order = ? WHERE id = ?;", (idx, r["id"]))

    conn.execute(
        "INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?);",
        (mig_id, utc_now_iso()),
    )


def ensure_quality_engineering_tracks_migration(conn: sqlite3.Connection) -> None:
    """Renames e2e -> End-to-End Quality Engineering and performance -> Performance Engineering,
    adds CADF Testing & Engineering and Client Implementation Testing & Engineering tracks,
    and inserts tailored testing + engineering branching questions once."""
    mig_id = "2026_12_quality_engineering_tracks_v1"
    already = conn.execute("SELECT id FROM schema_migrations WHERE id = ?;", (mig_id,)).fetchone()
    if already:
        return

    now = utc_now_iso()
    for tid, label, short_label, desc, is_primary, default_enabled, sort_order in DEFAULT_TEST_TRACKS:
        existing = conn.execute("SELECT id FROM test_tracks WHERE id = ?;", (tid,)).fetchone()
        if existing:
            if tid in ("e2e", "performance", "resilience", "security"):
                conn.execute(
                    """
                    UPDATE test_tracks
                    SET label = ?, short_label = ?, description = ?, updated_at = ?, updated_by = ?
                    WHERE id = ?
                    """,
                    (label, short_label, desc, now, "System", tid),
                )
        else:
            conn.execute(
                """
                INSERT INTO test_tracks (
                    id, label, short_label, description, is_primary, enabled, sort_order, updated_at, updated_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (tid, label, short_label, desc, is_primary, default_enabled, sort_order, now, "System"),
            )

    ps_row = conn.execute(
        "SELECT portal_tagline, enabled_categories_json FROM portal_settings WHERE id = 1;"
    ).fetchone()
    if ps_row:
        enabled_map: dict = {}
        try:
            parsed = json.loads(ps_row["enabled_categories_json"] or "{}")
            if isinstance(parsed, dict):
                enabled_map = parsed
        except Exception:
            enabled_map = {}
        enabled_map.setdefault("cadf", True)
        enabled_map.setdefault("client_implementation", True)
        tagline = ps_row["portal_tagline"]
        if tagline == "End-to-End & Non-Functional Testing Intake":
            tagline = "Quality, Performance, CADF & Client Implementation Engineering"
        conn.execute(
            "UPDATE portal_settings SET portal_tagline = ?, enabled_categories_json = ? WHERE id = 1;",
            (tagline, json.dumps(enabled_map)),
        )

    for q in QUALITY_ENGINEERING_TRACK_QUESTIONS:
        exists = conn.execute("SELECT id FROM questions WHERE id = ?;", (q[0],)).fetchone()
        if not exists:
            conn.execute(
                """
                INSERT INTO questions (
                    id, section, category_scope, label, helper_text, placeholder,
                    type, options_json, required, is_visible, sort_order, is_core, condition_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    q[0], q[1], q[2], q[3], q[4], q[5], q[6],
                    json.dumps(q[7]) if q[7] is not None else None,
                    q[8], q[9], q[10], q[11],
                    json.dumps(q[12]) if q[12] is not None else None,
                ),
            )

    rank = {qid: i for i, qid in enumerate(CANONICAL_QUESTION_ORDER)}
    section_rank = {"system_context": 1, "nfr_targets": 2, "environment_readiness": 3, "custom": 4}
    rows = conn.execute("SELECT id, section, sort_order FROM questions;").fetchall()
    sorted_rows = sorted(
        rows,
        key=lambda r: (
            section_rank.get(r["section"], 9),
            rank.get(r["id"], 500 + (r["sort_order"] or 0)),
            r["sort_order"] or 0,
        ),
    )
    for idx, r in enumerate(sorted_rows, start=1):
        conn.execute("UPDATE questions SET sort_order = ? WHERE id = ?;", (idx, r["id"]))

    conn.execute(
        "INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?);",
        (mig_id, now),
    )



def seed_initial_data(conn: sqlite3.Connection, force: bool = False) -> None:
    if force:
        conn.execute("DELETE FROM requests;")
        conn.execute("DELETE FROM questions;")
        conn.execute("DELETE FROM users;")
        conn.execute("DELETE FROM portal_settings;")
        conn.execute("DELETE FROM litellm_settings;")
        conn.execute("DELETE FROM mcp_settings;")
        conn.execute("DELETE FROM request_knowledge_bases;")
        conn.execute("DELETE FROM test_tracks;")
        conn.execute("DELETE FROM schema_migrations;")

    litellm_row = conn.execute("SELECT COUNT(*) AS cnt FROM litellm_settings;").fetchone()
    if litellm_row["cnt"] == 0:
        conn.execute(
            """
            INSERT INTO litellm_settings (
                id, enabled, model, timeout_ms, mock_fallback_enabled, max_questions, updated_at, updated_by
            ) VALUES (1, 1, '', 12000, 1, 4, NULL, NULL)
            """
        )

    mcp_row = conn.execute("SELECT COUNT(*) AS cnt FROM mcp_settings;").fetchone()
    if mcp_row["cnt"] == 0:
        conn.execute(
            """
            INSERT INTO mcp_settings (
                id, enabled, mode, auto_run_on_assign, jira_enabled, confluence_enabled,
                timeout_ms, allowed_jira_projects_json, allowed_confluence_spaces_json,
                enabled_tools_json, demo_scenario, updated_at, updated_by
            ) VALUES (1, 1, 'synthetic_demo', 1, 1, 1, 10000, ?, ?, ?, 'normal', NULL, NULL)
            """,
            (
                json.dumps(["PAY", "PLAT", "IDN", "RES"]),
                json.dumps(["ARCH", "QA", "SRE", "SEC"]),
                json.dumps([
                    "jira_search_issues",
                    "jira_get_issue",
                    "jira_get_acceptance_criteria",
                    "confluence_search_pages",
                    "confluence_get_page",
                ]),
            ),
        )

    row = conn.execute("SELECT COUNT(*) AS cnt FROM portal_settings;").fetchone()
    if row["cnt"] == 0:
        conn.execute(
            """
            INSERT INTO portal_settings (
                id, portal_name, portal_tagline, submissions_open, paused_message,
                announcement_banner, enabled_categories_json, triage_sla_hours,
                standard_lead_time_days, show_sla_guidance, require_architecture_link
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                1,
                "Veritas NFT",
                "Quality, Performance, CADF & Client Implementation Engineering",
                1,
                "Intake submissions are temporarily paused for end-of-quarter environment freeze. Existing requests remain active.",
                "Engineering & Testing Readiness: End-to-End, Performance, CADF, and Client Implementation requests with partner dependencies should be submitted at least 10 business days before cutover.",
                json.dumps(
                    {
                        "e2e": True,
                        "performance": True,
                        "resilience": True,
                        "security": True,
                        "cadf": True,
                        "client_implementation": True,
                    }
                ),
                24,
                10,
                1,
                1,
            ),
        )

    users_cnt = conn.execute("SELECT COUNT(*) AS cnt FROM users;").fetchone()["cnt"]
    if users_cnt == 0:
        seed_users = [
            ("usr-sub-1", "Elena Rostova", "elena.rostova@veritas-corp.io", "submitter", "Staff Product Engineer · Core Payments", [], 1),
            ("usr-sub-2", "Marcus Vance", "marcus.vance@veritas-corp.io", "submitter", "Engineering Manager · Identity Platform", [], 1),
            ("usr-rev-1", "Priya Nair", "priya.nair@veritas-corp.io", "reviewer", "Principal QA Architect · Intake Review Board", ["performance", "security", "resilience", "e2e"], 1),
            ("usr-tm-1", "Devon Brooks", "devon.brooks@veritas-corp.io", "team_member", "Lead Performance Engineer", ["performance", "e2e"], 1),
            ("usr-tm-2", "Sora Takahashi", "sora.takahashi@veritas-corp.io", "team_member", "Senior Application Security Auditor", ["security"], 1),
            ("usr-tm-3", "Liam O'Connor", "liam.oconnor@veritas-corp.io", "team_member", "Staff Site Reliability & Chaos Engineer", ["resilience", "performance"], 1),
            ("usr-tm-4", "Hannah Lindqvist", "hannah.lindqvist@veritas-corp.io", "team_member", "Principal E2E Systems Lead", ["e2e", "resilience"], 1),
            ("usr-adm-1", "Jordan Mercer", "jordan.mercer@veritas-corp.io", "admin", "Director of Quality & Reliability Governance", ["performance", "security", "resilience", "e2e"], 1),
        ]
        conn.executemany(
            """
            INSERT INTO users (id, name, email, role, title, specialties_json, active)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            [(u[0], u[1], u[2], u[3], u[4], json.dumps(u[5]), u[6]) for u in seed_users],
        )

    q_cnt = conn.execute("SELECT COUNT(*) AS cnt FROM questions;").fetchone()["cnt"]
    if q_cnt == 0:
        base_seed_questions = [
            ("q-arch-diagram", "system_context", "all", "Architecture & Data-Flow Specification Link", "Provide URL to current system topology, sequence diagrams, or RFC document.", "https://wiki.internal/architecture/service-topology", "text", None, 1, 1, 1, 1, None),
            ("q-change-scope", "system_context", "all", "Scope Summary & Critical User Journeys", "List the critical user journeys, APIs, workflows, and any explicit out-of-scope boundaries for this request.", "Describe key APIs, batch pipelines, or UI flows...", "textarea", None, 1, 1, 2, 1, None),
            ("q-data-classification", "system_context", "all", "Data Classification Tier", "Highest sensitivity level processed by the system under test.", None, "select", ["Public", "Internal", "Confidential (PII)", "Restricted (PCI / Regulated)"], 1, 1, 3, 1, None),
            ("q-pci-scope", "system_context", "all", "Regulated Audit & Evidence Controls", "Select compliance controls that must be evidenced for this restricted system.", None, "multiselect", ["PCI DSS Cardholder Data", "SOC 2 Type II Controls", "Regional Data Residency", "Immutable Audit Logging"], 1, 1, 4, 0, {"dependsOnQuestionId": "q-data-classification", "operator": "equals", "value": "Restricted (PCI / Regulated)"}),
            ("q-e2e-journey-type", "nfr_targets", "e2e", "Primary Journey Pattern", "Classify the dominant flow so the testing team can plan test coverage and partner touchpoints.", None, "select", ["Customer Checkout / Onboarding", "Cross-Service API Orchestration", "Partner / Third-Party Integration", "Platform Migration / Cutover"], 1, 1, 5, 0, None),
            ("q-e2e-dependencies", "nfr_targets", "e2e", "Downstream Systems & Contract Dependencies", "List upstream/downstream services participating in the E2E journey.", "e.g. Ledger Service v3, Notification Gateway, Fraud Scoring Engine", "textarea", None, 1, 1, 6, 0, None),
            ("q-e2e-dep-availability", "nfr_targets", "e2e", "Dependent Services Ready in Target Environment?", "Flag any mocked services or partner dependencies so the assignee can coordinate early.", None, "select", ["All live & ready", "Partially stubbed / mocked", "Waiting on partner team"], 1, 1, 7, 0, None),
            ("q-e2e-dep-coordination", "nfr_targets", "e2e", "Stubbed Endpoints, Partner Owners & Readiness ETA", "List which dependencies are mocked or pending, who owns them, and when they will be ready.", "e.g. Sanctions mock endpoint /mock/screen; owner: @risk-platform; live by Jan 3", "textarea", None, 1, 1, 8, 0, {"dependsOnQuestionId": "q-e2e-dep-availability", "operator": "not_equals", "value": "All live & ready"}),
            ("q-e2e-browsers-channels", "nfr_targets", "e2e", "Target Execution Channels", "Each selected channel unlocks tailored verification questions below.", None, "multiselect", ["Web (Chromium / WebKit)", "REST / GraphQL API Suite", "Event-Driven Async Flows", "Batch Reconciliation"], 1, 1, 9, 0, None),
            ("q-e2e-viewport-matrix", "nfr_targets", "e2e", "Required Browser & Viewport Matrix", "Choose which client viewports and checks must pass for the web journey.", None, "multiselect", ["Desktop Chrome", "Desktop Safari / WebKit", "Mobile Viewport (390px)", "Accessibility AA Scan"], 1, 1, 10, 0, {"dependsOnQuestionId": "q-e2e-browsers-channels", "operator": "includes", "value": "Web (Chromium / WebKit)"}),
            ("q-e2e-api-contract", "nfr_targets", "e2e", "OpenAPI / GraphQL Schema & Auth Notes", "Link to schema docs, Postman/Bruno collection, or service-token instructions.", "https://api-docs.internal/service/openapi.yaml", "text", None, 1, 1, 11, 0, {"dependsOnQuestionId": "q-e2e-browsers-channels", "operator": "includes", "value": "REST / GraphQL API Suite"}),
            ("q-e2e-async-events", "nfr_targets", "e2e", "Topics, Webhooks & Async Settlement Timeout", "List Kafka topics, queues, or webhook callbacks verified and maximum expected delivery delay.", "e.g. payout.settled topic + POST /webhooks/status; expect within 90s", "textarea", None, 1, 1, 12, 0, {"dependsOnQuestionId": "q-e2e-browsers-channels", "operator": "includes", "value": "Event-Driven Async Flows"}),
            ("q-e2e-batch-details", "nfr_targets", "e2e", "Batch Schedule, Input Volume & Reconciliation File", "Describe the trigger cadence, expected row count, and output file location to verify.", "e.g. Daily 02:00 UTC job, ~25k rows, s3://stage-recon/daily/", "text", None, 1, 1, 13, 0, {"dependsOnQuestionId": "q-e2e-browsers-channels", "operator": "includes", "value": "Batch Reconciliation"}),
            ("q-e2e-test-data", "nfr_targets", "e2e", "Test Data Strategy", "How will test accounts, orders, or fixtures be prepared for execution?", None, "select", ["Self-service generator / scripts", "Pre-seeded synthetic fixtures", "Masked production snapshot", "Partner-supplied accounts"], 1, 1, 14, 0, None),
            ("q-e2e-test-data-details", "nfr_targets", "e2e", "Test Accounts, Fixture Needs & Reset Expectations", "Detail required account tiers, vault secret names, seed volume, or cleanup needed between runs.", "e.g. 2 merchant accounts (USD/EUR) in Vault under e2e/fx-payout; reset ledger between runs", "textarea", None, 1, 1, 15, 0, {"dependsOnQuestionId": "q-e2e-test-data", "operator": "not_equals", "value": "Self-service generator / scripts"}),
            ("q-e2e-acceptance-criteria", "nfr_targets", "e2e", "Acceptance Criteria & Release Sign-Off Gate", "Define what passing looks like — journey pass rate, defect bar, and required sign-off evidence.", "e.g. 100% critical journeys pass, 0 open P0/P1 defects, ledger totals match within 0.00%", "textarea", None, 1, 1, 16, 0, None),
            ("q-e2e-execution-window", "nfr_targets", "e2e", "Code-Ready Date & Preferred Testing Window", "Complementary to your Target Release Date — when builds are deployed and any demo/freeze windows.", "e.g. Build ready Dec 29; test window Dec 30–Jan 6; sign-off demo Jan 7", "text", None, 1, 1, 17, 0, None),
            ("q-e2e-partner-contacts", "nfr_targets", "e2e", "Partner Teams & Coordination Contacts", "Tech leads, environment owners, or external team contacts the assignee should coordinate with.", "e.g. Core Payments: @a.patel, Environment Ops: #env-e2e-support", "textarea", None, 0, 1, 18, 0, None),
            ("q-perf-rps", "nfr_targets", "performance", "Target Peak Throughput (Requests / Sec)", "Expected peak production RPS including 2x headroom multiplier.", "e.g. 4500", "number", None, 1, 1, 19, 0, None),
            ("q-perf-latency", "nfr_targets", "performance", "Latency SLO Targets (p95 / p99)", "Define maximum acceptable response times at peak concurrency.", "e.g. p95 < 180ms, p99 < 420ms, error rate < 0.05%", "text", None, 1, 1, 20, 0, None),
            ("q-perf-profiles", "nfr_targets", "performance", "Required Load Profiles", "Selecting Soak Endurance or Spike / Burst reveals targeted follow-up questions.", None, "multiselect", ["Baseline Load", "Peak Stress", "Spike / Burst", "8-Hour Soak Endurance"], 1, 1, 21, 0, None),
            ("q-perf-soak-notes", "nfr_targets", "performance", "Soak Endurance Stability & Memory Criteria", "Specify max allowed heap growth, GC pause budget, or connection leak thresholds over 8 hours.", "e.g. Heap drift < 3%, GC pause p99 < 40ms, flat DB pool usage", "textarea", None, 1, 1, 22, 0, {"dependsOnQuestionId": "q-perf-profiles", "operator": "includes", "value": "8-Hour Soak Endurance"}),
            ("q-perf-spike-factor", "nfr_targets", "performance", "Spike Multiplier & Ramp Window", "How quickly does traffic surge above baseline during burst events?", "e.g. 5x baseline (15,000 RPS) within 30 seconds", "text", None, 1, 1, 23, 0, {"dependsOnQuestionId": "q-perf-profiles", "operator": "includes", "value": "Spike / Burst"}),
            ("q-res-rto-rpo", "nfr_targets", "resilience", "RTO & RPO Recovery Objectives", "Maximum tolerable downtime (RTO) and data loss window (RPO).", "e.g. RTO < 5 mins across AZ failure, RPO = 0", "text", None, 1, 1, 24, 0, None),
            ("q-res-chaos-scenarios", "nfr_targets", "resilience", "Fault Injection Scenarios Requested", "Failover and database selections unlock environment-specific follow-ups.", None, "multiselect", ["AZ / Region Failover", "Database Primary Termination", "Downstream Latency Injection", "Kafka / Queue Partition", "DNS / Certificate Expiry"], 1, 1, 25, 0, None),
            ("q-res-region-pair", "nfr_targets", "resilience", "Primary & Failover Regions / AZs", "Specify the active and standby zones involved in the failover exercise.", "e.g. us-east-1a/b -> us-west-2a", "text", None, 1, 1, 26, 0, {"dependsOnQuestionId": "q-res-chaos-scenarios", "operator": "includes", "value": "AZ / Region Failover"}),
            ("q-res-db-engine", "nfr_targets", "resilience", "Database Engine & Replication Mode", "Helps SRE align the automated failover fault script with your data store.", None, "select", ["PostgreSQL Streaming", "MySQL Group Replication", "Spanner / CockroachDB", "DynamoDB Global Table"], 1, 1, 27, 0, {"dependsOnQuestionId": "q-res-chaos-scenarios", "operator": "includes", "value": "Database Primary Termination"}),
            ("q-sec-surface", "nfr_targets", "security", "Attack Surface & Authentication Model", "Select all exposure vectors and identity controls applicable.", None, "multiselect", ["Public Internet API", "Internal mTLS Mesh", "OAuth 2.0 / OIDC", "RBAC / Multi-Tenant Isolation", "File Upload / Webhook Ingestion"], 1, 1, 28, 0, None),
            ("q-sec-compliance", "nfr_targets", "security", "Compliance & Threat Focus Areas", None, "e.g. OWASP API Top 10, BOLA/IDOR checks, JWT signature validation", "textarea", None, 1, 1, 29, 0, None),
            ("q-sec-waf-url", "nfr_targets", "security", "External Staging Base URL & WAF Allowlist", "Provide the public staging hostname and confirm scanner IP ranges are allowlisted.", "https://stage-api.veritas-corp.io", "text", None, 1, 1, 30, 0, {"dependsOnQuestionId": "q-sec-surface", "operator": "includes", "value": "Public Internet API"}),
            ("q-sec-oauth-scopes", "nfr_targets", "security", "Test Tenant Credentials & OAuth Scopes", "List dedicated non-prod client IDs and role scopes prepared for authZ/BOLA testing.", "e.g. tenant-a-reader, tenant-b-admin (provisioned in vault)", "textarea", None, 1, 1, 31, 0, {"dependsOnQuestionId": "q-sec-surface", "operator": "includes", "value": "OAuth 2.0 / OIDC"}),
            ("q-env-parity", "environment_readiness", "all", "Production-Like Scale & Masking Confirmed", "Confirm staging environment mirrors production topology with anonymized test datasets.", None, "boolean", None, 1, 1, 32, 0, None),
            ("q-env-observability", "environment_readiness", "all", "APM / Telemetry Dashboard URL", "Optional Grafana or Datadog dashboard for live tracking during execution.", "https://grafana.internal/d/service-health", "text", None, 0, 1, 33, 0, {"dependsOnQuestionId": "q-env-parity", "operator": "is_true"}),
            ("q-env-gap-plan", "environment_readiness", "all", "Scale Gap & Data Masking Remediation Plan", "Since production parity is not yet confirmed, explain sizing gaps or synthetic data plans.", "Describe how test validity will be protected or when parity will be ready...", "textarea", None, 1, 1, 34, 0, {"dependsOnQuestionId": "q-env-parity", "operator": "is_false"}),
        ]
        all_seed_questions = base_seed_questions + COMPREHENSIVE_TRACK_QUESTIONS + QUALITY_ENGINEERING_TRACK_QUESTIONS
        rank = {qid: i for i, qid in enumerate(CANONICAL_QUESTION_ORDER)}
        section_rank = {"system_context": 1, "nfr_targets": 2, "environment_readiness": 3, "custom": 4}
        ordered_seed = sorted(
            all_seed_questions,
            key=lambda q: (section_rank.get(q[1], 9), rank.get(q[0], 500 + q[10]), q[10]),
        )
        seed_questions = [
            (q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], q[8], q[9], idx, q[11], q[12])
            for idx, q in enumerate(ordered_seed, start=1)
        ]
        conn.executemany(
            """
            INSERT INTO questions (
                id, section, category_scope, label, helper_text, placeholder,
                type, options_json, required, is_visible, sort_order, is_core, condition_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    q[0], q[1], q[2], q[3], q[4], q[5], q[6],
                    json.dumps(q[7]) if q[7] is not None else None,
                    q[8], q[9], q[10], q[11],
                    json.dumps(q[12]) if q[12] is not None else None,
                )
                for q in seed_questions
            ],
        )

    r_cnt = conn.execute("SELECT COUNT(*) AS cnt FROM requests;").fetchone()["cnt"]
    if r_cnt == 0:
        seed_requests = [
            {
                "id": "NFT-2026-0104",
                "title": "Instant Settlement Ledger v3 — Peak Load & Soak",
                "application_name": "Settlement Ledger API",
                "business_unit": "Core Payments",
                "category": "performance",
                "priority": "P0 - Critical",
                "target_release_date": "2026-12-28",
                "environment": "perf-us-east-1",
                "status": "in_progress",
                "submitter_id": "usr-sub-1",
                "submitter_name": "Elena Rostova",
                "submitter_email": "elena.rostova@veritas-corp.io",
                "reviewer_id": "usr-rev-1",
                "reviewer_name": "Priya Nair",
                "reviewer_notes": "Environment parity verified at 1:1 pod ratio. Assigned for peak + 8h soak run.",
                "assignee_id": "usr-tm-1",
                "assignee_name": "Devon Brooks",
                "due_date": "2026-12-23",
                "answers": {
                    "q-arch-diagram": "https://wiki.internal/architecture/settlement-ledger-v3",
                    "q-change-scope": "POST /v3/transfers/settle, POST /v3/batches/reconcile, and async Kafka settlement consumer.",
                    "q-data-classification": "Restricted (PCI / Regulated)",
                    "q-perf-rps": "6200",
                    "q-perf-latency": "p95 < 120ms, p99 < 280ms, 0% 5xx",
                    "q-perf-profiles": ["Baseline Load", "Peak Stress", "8-Hour Soak Endurance"],
                    "q-env-parity": True,
                    "q-env-observability": "https://grafana.internal/d/settlement-v3",
                },
                "execution_report": None,
                "activity_log": [
                    {"id": "act-1", "timestamp": "2026-12-14T09:15:00Z", "actorName": "Elena Rostova", "actorRole": "submitter", "action": "Submitted intake request for Performance & Load audit"},
                    {"id": "act-2", "timestamp": "2026-12-14T14:40:00Z", "actorName": "Priya Nair", "actorRole": "reviewer", "action": "Approved readiness & assigned to Devon Brooks", "comment": "Environment parity verified at 1:1 pod ratio. Assigned for peak + 8h soak run."},
                    {"id": "act-3", "timestamp": "2026-12-15T10:05:00Z", "actorName": "Devon Brooks", "actorRole": "team_member", "action": "Moved status to In Progress — k6 load generators provisioned"},
                ],
                "created_at": "2026-12-14T09:15:00Z",
                "updated_at": "2026-12-15T10:05:00Z",
            },
            {
                "id": "NFT-2026-0105",
                "title": "Zero-Trust Partner OAuth Gateway — Security Pentest",
                "application_name": "Partner Identity Gateway",
                "business_unit": "Identity Platform",
                "category": "security",
                "priority": "P0 - Critical",
                "target_release_date": "2026-12-30",
                "environment": "sec-sandbox-02",
                "status": "submitted",
                "submitter_id": "usr-sub-2",
                "submitter_name": "Marcus Vance",
                "submitter_email": "marcus.vance@veritas-corp.io",
                "reviewer_id": None,
                "reviewer_name": None,
                "reviewer_notes": None,
                "assignee_id": None,
                "assignee_name": None,
                "due_date": None,
                "answers": {
                    "q-arch-diagram": "https://wiki.internal/architecture/partner-oauth-gateway",
                    "q-change-scope": "Token exchange endpoint (/oauth/token), JWKS rotation handler, and tenant scope enforcement middleware.",
                    "q-data-classification": "Confidential (PII)",
                    "q-sec-surface": ["Public Internet API", "OAuth 2.0 / OIDC", "RBAC / Multi-Tenant Isolation"],
                    "q-sec-compliance": "Verify PKCE enforcement, BOLA tenant isolation, token replay protection, and rate limiting bypass resistance.",
                    "q-env-parity": True,
                    "q-env-observability": "https://grafana.internal/d/partner-idp",
                },
                "execution_report": None,
                "activity_log": [
                    {"id": "act-4", "timestamp": "2026-12-16T11:20:00Z", "actorName": "Marcus Vance", "actorRole": "submitter", "action": "Submitted intake request for Security & Penetration Audit"},
                ],
                "created_at": "2026-12-16T11:20:00Z",
                "updated_at": "2026-12-16T11:20:00Z",
            },
            {
                "id": "NFT-2026-0106",
                "title": "Multi-Region Checkout Orchestrator — AZ Failover Drill",
                "application_name": "Checkout Orchestrator",
                "business_unit": "Core Payments",
                "category": "resilience",
                "priority": "P1 - High",
                "target_release_date": "2027-01-05",
                "environment": "chaos-stage-eu",
                "status": "completed",
                "submitter_id": "usr-sub-1",
                "submitter_name": "Elena Rostova",
                "submitter_email": "elena.rostova@veritas-corp.io",
                "reviewer_id": "usr-rev-1",
                "reviewer_name": "Priya Nair",
                "reviewer_notes": "GameDay window confirmed with SRE on-call.",
                "assignee_id": "usr-tm-3",
                "assignee_name": "Liam O'Connor",
                "due_date": "2026-12-16",
                "answers": {
                    "q-arch-diagram": "https://wiki.internal/architecture/checkout-multi-az",
                    "q-change-scope": "Active-active checkout routing, Redis session failover, and payment circuit breaker fallback.",
                    "q-data-classification": "Restricted (PCI / Regulated)",
                    "q-res-rto-rpo": "RTO < 3 minutes, RPO = 0 transactions lost",
                    "q-res-chaos-scenarios": ["AZ / Region Failover", "Database Primary Termination", "Downstream Latency Injection"],
                    "q-env-parity": True,
                    "q-env-observability": "https://grafana.internal/d/checkout-resilience",
                },
                "execution_report": {
                    "verdict": "Conditional Pass",
                    "summary": "AZ blackhole and PostgreSQL primary failover recovered within 94 seconds with zero lost committed orders. Downstream 3s latency injection exposed an un-tuned retry storm on inventory reservation.",
                    "observedMetrics": "Actual RTO: 94s (Target < 180s) · RPO: 0 · Retry amplification: 3.4x during 3s latency fault",
                    "recommendations": "Apply jittered exponential backoff with max 2 retries on inventory-client before production release.",
                    "findings": {"critical": 0, "high": 1, "medium": 2, "low": 1},
                    "updatedAt": "2026-12-16T17:30:00Z",
                    "updatedBy": "Liam O'Connor",
                },
                "activity_log": [
                    {"id": "act-5", "timestamp": "2026-12-11T08:00:00Z", "actorName": "Elena Rostova", "actorRole": "submitter", "action": "Submitted intake request for Resilience & Chaos Engineering"},
                    {"id": "act-6", "timestamp": "2026-12-11T13:15:00Z", "actorName": "Priya Nair", "actorRole": "reviewer", "action": "Assigned to Liam O'Connor", "comment": "GameDay window confirmed with SRE on-call."},
                    {"id": "act-7", "timestamp": "2026-12-16T17:30:00Z", "actorName": "Liam O'Connor", "actorRole": "team_member", "action": "Completed Resilience audit with verdict: Conditional Pass"},
                ],
                "created_at": "2026-12-11T08:00:00Z",
                "updated_at": "2026-12-16T17:30:00Z",
            },
            {
                "id": "NFT-2026-0107",
                "title": "Cross-Border Payouts — Full E2E Regression Gate",
                "application_name": "FX Payout Engine",
                "business_unit": "Core Payments",
                "category": "e2e",
                "priority": "P1 - High",
                "target_release_date": "2027-01-09",
                "environment": "e2e-integration-01",
                "status": "changes_requested",
                "submitter_id": "usr-sub-1",
                "submitter_name": "Elena Rostova",
                "submitter_email": "elena.rostova@veritas-corp.io",
                "reviewer_id": "usr-rev-1",
                "reviewer_name": "Priya Nair",
                "reviewer_notes": "Please specify the mock SWIFT adapter endpoint and confirm test merchant credentials are provisioned in e2e-integration-01.",
                "assignee_id": None,
                "assignee_name": None,
                "due_date": None,
                "answers": {
                    "q-arch-diagram": "https://wiki.internal/architecture/fx-payout-e2e",
                    "q-change-scope": "Quote lock -> Compliance screening -> Settlement webhook -> Ledger posting.",
                    "q-data-classification": "Confidential (PII)",
                    "q-e2e-dependencies": "FX Quote Service, Sanctions Screening API, Ledger Core",
                    "q-e2e-browsers-channels": ["REST / GraphQL API Suite", "Event-Driven Async Flows"],
                    "q-env-parity": False,
                    "q-env-observability": "",
                },
                "execution_report": None,
                "activity_log": [
                    {"id": "act-8", "timestamp": "2026-12-15T15:00:00Z", "actorName": "Elena Rostova", "actorRole": "submitter", "action": "Submitted intake request for End-to-End Systems Testing"},
                    {"id": "act-9", "timestamp": "2026-12-16T09:45:00Z", "actorName": "Priya Nair", "actorRole": "reviewer", "action": "Requested changes from submitter", "comment": "Please specify the mock SWIFT adapter endpoint and confirm test merchant credentials are provisioned in e2e-integration-01."},
                ],
                "created_at": "2026-12-15T15:00:00Z",
                "updated_at": "2026-12-16T09:45:00Z",
            },
            {
                "id": "NFT-2026-0108",
                "title": "Customer Vault Service — RBAC & Encryption Audit",
                "application_name": "Vault KMS Adapter",
                "business_unit": "Identity Platform",
                "category": "security",
                "priority": "P1 - High",
                "target_release_date": "2027-01-12",
                "environment": "sec-sandbox-01",
                "status": "assigned",
                "submitter_id": "usr-sub-2",
                "submitter_name": "Marcus Vance",
                "submitter_email": "marcus.vance@veritas-corp.io",
                "reviewer_id": "usr-rev-1",
                "reviewer_name": "Priya Nair",
                "reviewer_notes": "Scoped to envelope encryption key rotation and service-account least privilege.",
                "assignee_id": "usr-tm-2",
                "assignee_name": "Sora Takahashi",
                "due_date": "2026-12-26",
                "answers": {
                    "q-arch-diagram": "https://wiki.internal/architecture/vault-kms-adapter",
                    "q-change-scope": "Key wrapping APIs, audit log immutability, and IAM policy bindings.",
                    "q-data-classification": "Restricted (PCI / Regulated)",
                    "q-sec-surface": ["Internal mTLS Mesh", "RBAC / Multi-Tenant Isolation"],
                    "q-sec-compliance": "Verify zero plaintext key material in logs/traces and strict cross-tenant KMS deny rules.",
                    "q-env-parity": True,
                    "q-env-observability": "https://grafana.internal/d/vault-kms",
                },
                "execution_report": None,
                "activity_log": [
                    {"id": "act-10", "timestamp": "2026-12-15T12:00:00Z", "actorName": "Marcus Vance", "actorRole": "submitter", "action": "Submitted intake request for Security & Penetration Audit"},
                    {"id": "act-11", "timestamp": "2026-12-16T16:10:00Z", "actorName": "Priya Nair", "actorRole": "reviewer", "action": "Approved & assigned to Sora Takahashi", "comment": "Scoped to envelope encryption key rotation and service-account least privilege."},
                ],
                "created_at": "2026-12-15T12:00:00Z",
                "updated_at": "2026-12-16T16:10:00Z",
            },
            {
                "id": "NFT-2026-0109",
                "title": "Merchant Onboarding Workflow — E2E & Rate Limit Verification",
                "application_name": "Merchant KYC Portal",
                "business_unit": "Merchant Growth",
                "category": "e2e",
                "priority": "P2 - Standard",
                "target_release_date": "2027-01-18",
                "environment": "e2e-stage-03",
                "status": "under_review",
                "submitter_id": "usr-sub-1",
                "submitter_name": "Elena Rostova",
                "submitter_email": "elena.rostova@veritas-corp.io",
                "reviewer_id": "usr-rev-1",
                "reviewer_name": "Priya Nair",
                "reviewer_notes": "Checking synthetic document fixture availability.",
                "assignee_id": None,
                "assignee_name": None,
                "due_date": None,
                "answers": {
                    "q-arch-diagram": "https://wiki.internal/architecture/merchant-kyc-e2e",
                    "q-change-scope": "KYC document upload -> OCR webhook -> Risk score approval -> Merchant activation email.",
                    "q-data-classification": "Confidential (PII)",
                    "q-e2e-dependencies": "Document Vault, Risk Engine v2, Notification Service",
                    "q-e2e-browsers-channels": ["Web (Chromium / WebKit)", "REST / GraphQL API Suite"],
                    "q-env-parity": True,
                    "q-env-observability": "https://grafana.internal/d/merchant-kyc",
                },
                "execution_report": None,
                "activity_log": [
                    {"id": "act-12", "timestamp": "2026-12-16T14:00:00Z", "actorName": "Elena Rostova", "actorRole": "submitter", "action": "Submitted intake request for End-to-End Systems Testing"},
                    {"id": "act-13", "timestamp": "2026-12-17T08:30:00Z", "actorName": "Priya Nair", "actorRole": "reviewer", "action": "Moved to Under Review"},
                ],
                "created_at": "2026-12-16T14:00:00Z",
                "updated_at": "2026-12-17T08:30:00Z",
            },
        ]

        for r in seed_requests:
            conn.execute(
                """
                INSERT INTO requests (
                    id, title, application_name, business_unit, category, priority,
                    target_release_date, environment, status, submitter_id,
                    submitter_name, submitter_email, reviewer_id, reviewer_name,
                    reviewer_notes, assignee_id, assignee_name, due_date,
                    answers_json, execution_report_json, activity_log_json,
                    created_at, updated_at, is_demo_fixture
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
                """,
                (
                    r["id"], r["title"], r["application_name"], r["business_unit"],
                    r["category"], r["priority"], r["target_release_date"], r["environment"],
                    r["status"], r["submitter_id"], r["submitter_name"], r["submitter_email"],
                    r["reviewer_id"], r["reviewer_name"], r["reviewer_notes"],
                    r["assignee_id"], r["assignee_name"], r["due_date"],
                    json.dumps(r["answers"]),
                    json.dumps(r["execution_report"]) if r["execution_report"] else None,
                    json.dumps(r["activity_log"]),
                    r["created_at"], r["updated_at"],
                ),
            )


def row_to_settings(row: sqlite3.Row) -> dict:
    return {
        "portalName": row["portal_name"],
        "portalTagline": row["portal_tagline"],
        "submissionsOpen": bool(row["submissions_open"]),
        "pausedMessage": row["paused_message"],
        "announcementBanner": row["announcement_banner"],
        "enabledCategories": json.loads(row["enabled_categories_json"]),
        "triageSlaHours": row["triage_sla_hours"],
        "standardLeadTimeDays": row["standard_lead_time_days"],
        "showSlaGuidance": bool(row["show_sla_guidance"]),
        "requireArchitectureLink": bool(row["require_architecture_link"]),
    }


MODEL_ALIAS_RE = re.compile(r"^[A-Za-z0-9._:/-]*$")


def row_to_litellm_settings(row: sqlite3.Row) -> dict:
    return {
        "enabled": bool(row["enabled"]),
        "model": row["model"] or "",
        "timeoutMs": int(row["timeout_ms"]),
        "mockFallbackEnabled": bool(row["mock_fallback_enabled"]),
        "maxQuestions": int(row["max_questions"]),
        "updatedAt": row["updated_at"],
        "updatedBy": row["updated_by"],
    }


def fetch_litellm_settings(conn: sqlite3.Connection) -> dict:
    row = conn.execute("SELECT * FROM litellm_settings WHERE id = 1;").fetchone()
    if not row:
        return {
            "enabled": True,
            "model": "",
            "timeoutMs": 12000,
            "mockFallbackEnabled": True,
            "maxQuestions": 4,
            "updatedAt": None,
            "updatedBy": None,
        }
    return row_to_litellm_settings(row)


def validate_litellm_settings_input(raw: dict) -> tuple[dict | None, str | None]:
    if not isinstance(raw, dict):
        return None, "Settings payload must be a JSON object."

    if "enabled" not in raw or not isinstance(raw["enabled"], bool):
        return None, "enabled must be a boolean."
    enabled = raw["enabled"]

    if "mockFallbackEnabled" not in raw or not isinstance(raw["mockFallbackEnabled"], bool):
        return None, "mockFallbackEnabled must be a boolean."
    mock_fallback_enabled = raw["mockFallbackEnabled"]

    raw_model = raw.get("model", "")
    if not isinstance(raw_model, str):
        return None, "model must be a string."
    model = raw_model.strip()
    if len(model) > 120:
        return None, "model must be 120 characters or fewer."
    if not MODEL_ALIAS_RE.match(model):
        return None, "model may only contain letters, numbers, and . _ : / - characters."

    raw_timeout = raw.get("timeoutMs")
    if isinstance(raw_timeout, bool) or not isinstance(raw_timeout, (int, float)) or int(raw_timeout) != raw_timeout:
        return None, "timeoutMs must be an integer between 2000 and 30000."
    timeout_ms = int(raw_timeout)
    if timeout_ms < 2000 or timeout_ms > 30000:
        return None, "timeoutMs must be between 2000 and 30000 milliseconds."

    raw_max_q = raw.get("maxQuestions")
    if isinstance(raw_max_q, bool) or not isinstance(raw_max_q, (int, float)) or int(raw_max_q) != raw_max_q:
        return None, "maxQuestions must be an integer between 2 and 5."
    max_questions = int(raw_max_q)
    if max_questions < 2 or max_questions > 5:
        return None, "maxQuestions must be between 2 and 5."

    return {
        "enabled": enabled,
        "model": model,
        "timeoutMs": timeout_ms,
        "mockFallbackEnabled": mock_fallback_enabled,
        "maxQuestions": max_questions,
    }, None


ALLOWED_MCP_TOOLS = {
    "jira_search_issues",
    "jira_get_issue",
    "jira_get_acceptance_criteria",
    "confluence_search_pages",
    "confluence_get_page",
}
SAFE_KEY_RE = re.compile(r"^[A-Z][A-Z0-9_]{1,19}$")


def row_to_mcp_settings(row: sqlite3.Row) -> dict:
    return {
        "enabled": bool(row["enabled"]),
        "mode": row["mode"] if row["mode"] in ("synthetic_demo", "live_mcp") else "synthetic_demo",
        "autoRunOnAssign": bool(row["auto_run_on_assign"]),
        "jiraEnabled": bool(row["jira_enabled"]),
        "confluenceEnabled": bool(row["confluence_enabled"]),
        "timeoutMs": int(row["timeout_ms"]),
        "allowedJiraProjects": json.loads(row["allowed_jira_projects_json"]),
        "allowedConfluenceSpaces": json.loads(row["allowed_confluence_spaces_json"]),
        "enabledTools": json.loads(row["enabled_tools_json"]),
        "demoScenario": row["demo_scenario"] if row["demo_scenario"] in ("normal", "missing_data", "connection_error") else "normal",
        "updatedAt": row["updated_at"],
        "updatedBy": row["updated_by"],
    }


def fetch_mcp_settings(conn: sqlite3.Connection) -> dict:
    row = conn.execute("SELECT * FROM mcp_settings WHERE id = 1;").fetchone()
    if not row:
        return {
            "enabled": True,
            "mode": "synthetic_demo",
            "autoRunOnAssign": True,
            "jiraEnabled": True,
            "confluenceEnabled": True,
            "timeoutMs": 10000,
            "allowedJiraProjects": ["PAY", "PLAT", "IDN", "RES"],
            "allowedConfluenceSpaces": ["ARCH", "QA", "SRE", "SEC"],
            "enabledTools": sorted(ALLOWED_MCP_TOOLS),
            "demoScenario": "normal",
            "updatedAt": None,
            "updatedBy": None,
        }
    return row_to_mcp_settings(row)


def validate_key_list(raw_list, field_name: str) -> tuple[list[str] | None, str | None]:
    if not isinstance(raw_list, list):
        return None, f"{field_name} must be a list of uppercase keys."
    cleaned = []
    seen = set()
    for item in raw_list[:20]:
        if not isinstance(item, str):
            return None, f"{field_name} entries must be strings."
        key = item.strip().upper()
        if not key:
            continue
        if not SAFE_KEY_RE.match(key):
            return None, f"Invalid key '{key}' in {field_name}. Use 2-20 uppercase letters/numbers/underscores."
        if key not in seen:
            seen.add(key)
            cleaned.append(key)
    return cleaned, None


def validate_mcp_settings_input(raw: dict) -> tuple[dict | None, str | None]:
    if not isinstance(raw, dict):
        return None, "MCP settings payload must be a JSON object."

    for bf in ("enabled", "autoRunOnAssign", "jiraEnabled", "confluenceEnabled"):
        if bf not in raw or not isinstance(raw[bf], bool):
            return None, f"{bf} must be a boolean."

    mode = raw.get("mode", "synthetic_demo")
    if mode not in ("synthetic_demo", "live_mcp"):
        return None, "mode must be 'synthetic_demo' or 'live_mcp'."

    demo_scenario = raw.get("demoScenario", "normal")
    if demo_scenario not in ("normal", "missing_data", "connection_error"):
        return None, "demoScenario must be 'normal', 'missing_data', or 'connection_error'."

    raw_timeout = raw.get("timeoutMs")
    if isinstance(raw_timeout, bool) or not isinstance(raw_timeout, (int, float)) or int(raw_timeout) != raw_timeout:
        return None, "timeoutMs must be an integer between 2000 and 30000."
    timeout_ms = int(raw_timeout)
    if timeout_ms < 2000 or timeout_ms > 30000:
        return None, "timeoutMs must be between 2000 and 30000 milliseconds."

    jira_projects, err = validate_key_list(raw.get("allowedJiraProjects", []), "allowedJiraProjects")
    if err or jira_projects is None:
        return None, err or "Invalid allowedJiraProjects."

    conf_spaces, err = validate_key_list(raw.get("allowedConfluenceSpaces", []), "allowedConfluenceSpaces")
    if err or conf_spaces is None:
        return None, err or "Invalid allowedConfluenceSpaces."

    raw_tools = raw.get("enabledTools", [])
    if not isinstance(raw_tools, list):
        return None, "enabledTools must be a list."
    cleaned_tools = []
    for t in raw_tools:
        if not isinstance(t, str) or t not in ALLOWED_MCP_TOOLS:
            return None, f"Tool '{t}' is not in the server read-only allowlist."
        if t not in cleaned_tools:
            cleaned_tools.append(t)

    return {
        "enabled": raw["enabled"],
        "mode": mode,
        "autoRunOnAssign": raw["autoRunOnAssign"],
        "jiraEnabled": raw["jiraEnabled"],
        "confluenceEnabled": raw["confluenceEnabled"],
        "timeoutMs": timeout_ms,
        "allowedJiraProjects": jira_projects,
        "allowedConfluenceSpaces": conf_spaces,
        "enabledTools": cleaned_tools,
        "demoScenario": demo_scenario,
    }, None


def row_to_user(row: sqlite3.Row, has_password: bool | None = None) -> dict:
    item = {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "role": row["role"],
        "title": row["title"],
        "specialties": json.loads(row["specialties_json"]),
        "active": bool(row["active"]),
    }
    if has_password is not None:
        item["hasPassword"] = bool(has_password)
    return item


ENV_VAR_NAME_RE = re.compile(r"^[A-Z][A-Z0-9_]{2,63}$")
SAFE_CONN_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{3,48}$")


def row_to_mcp_connection(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "name": row["name"],
        "connector": row["connector"],
        "endpointUrl": row["endpoint_url"],
        "secretEnvVar": row["secret_env_var"],
        "allowedScopes": json.loads(row["allowed_scopes_json"]),
        "enabledTools": json.loads(row["enabled_tools_json"]),
        "timeoutMs": int(row["timeout_ms"]),
        "enabled": bool(row["enabled"]),
        "updatedAt": row["updated_at"],
        "updatedBy": row["updated_by"],
    }


def list_mcp_connections(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(
        "SELECT * FROM mcp_connections ORDER BY connector ASC, name ASC;"
    ).fetchall()
    return [row_to_mcp_connection(r) for r in rows]


def validate_mcp_connection_input(raw: dict) -> tuple[dict | None, str | None]:
    if not isinstance(raw, dict):
        return None, "Connection payload must be a JSON object."

    name = str(raw.get("name") or "").strip()
    if len(name) < 2 or len(name) > 80:
        return None, "Connection name must be between 2 and 80 characters."

    connector = str(raw.get("connector") or "").strip().lower()
    if connector not in ("jira", "confluence"):
        return None, "Connector must be 'jira' or 'confluence'."

    endpoint_url = str(raw.get("endpointUrl") or "").strip()
    if not endpoint_url or len(endpoint_url) > 300:
        return None, "Endpoint URL is required and must be 300 characters or fewer."
    if not (endpoint_url.startswith("https://") or endpoint_url.startswith("http://")):
        return None, "Endpoint URL must start with https:// or http://."

    secret_env_var = str(raw.get("secretEnvVar") or "").strip()
    if not ENV_VAR_NAME_RE.match(secret_env_var):
        return None, "secretEnvVar must be an uppercase env var name (e.g. JIRA_MCP_API_TOKEN), never a secret value."

    allowed_scopes, err = validate_key_list(raw.get("allowedScopes", []), "allowedScopes")
    if err or allowed_scopes is None:
        return None, err or "Invalid allowedScopes."

    prefix = f"{connector}_"
    raw_tools = raw.get("enabledTools", [])
    if not isinstance(raw_tools, list):
        return None, "enabledTools must be a list."
    cleaned_tools = []
    for t in raw_tools:
        if not isinstance(t, str) or t not in ALLOWED_MCP_TOOLS or not t.startswith(prefix):
            return None, f"Tool '{t}' is not permitted for connector '{connector}'."
        if t not in cleaned_tools:
            cleaned_tools.append(t)
    if len(cleaned_tools) == 0:
        return None, f"Select at least one read-only {connector} tool."

    raw_timeout = raw.get("timeoutMs", 10000)
    if isinstance(raw_timeout, bool) or not isinstance(raw_timeout, (int, float)) or int(raw_timeout) != raw_timeout:
        return None, "timeoutMs must be an integer between 2000 and 30000."
    timeout_ms = int(raw_timeout)
    if timeout_ms < 2000 or timeout_ms > 30000:
        return None, "timeoutMs must be between 2000 and 30000 milliseconds."

    enabled = raw.get("enabled", True)
    if not isinstance(enabled, bool):
        return None, "enabled must be a boolean."

    raw_id = str(raw.get("id") or "").strip()
    if raw_id and not SAFE_CONN_ID_RE.match(raw_id):
        return None, "Invalid connection id format."

    return {
        "id": raw_id,
        "name": name,
        "connector": connector,
        "endpointUrl": endpoint_url,
        "secretEnvVar": secret_env_var,
        "allowedScopes": allowed_scopes,
        "enabledTools": cleaned_tools,
        "timeoutMs": timeout_ms,
        "enabled": enabled,
    }, None


def row_to_question(row: sqlite3.Row) -> dict:
    item = {
        "id": row["id"],
        "section": row["section"],
        "categoryScope": row["category_scope"],
        "label": row["label"],
        "type": row["type"],
        "required": bool(row["required"]),
        "isVisible": bool(row["is_visible"]),
        "order": row["sort_order"],
        "isCore": bool(row["is_core"]),
    }
    if row["helper_text"]:
        item["helperText"] = row["helper_text"]
    if row["placeholder"]:
        item["placeholder"] = row["placeholder"]
    if row["options_json"]:
        item["options"] = json.loads(row["options_json"])
    if "condition_json" in row.keys() and row["condition_json"]:
        item["condition"] = json.loads(row["condition_json"])
    return item


def row_to_request(row: sqlite3.Row) -> dict:
    item = {
        "id": row["id"],
        "title": row["title"],
        "applicationName": row["application_name"],
        "businessUnit": row["business_unit"],
        "category": row["category"],
        "priority": row["priority"],
        "targetReleaseDate": row["target_release_date"],
        "environment": row["environment"],
        "status": row["status"],
        "submitterId": row["submitter_id"],
        "submitterName": row["submitter_name"],
        "submitterEmail": row["submitter_email"],
        "answers": json.loads(row["answers_json"]),
        "activityLog": json.loads(row["activity_log_json"]),
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }
    if row["reviewer_id"]:
        item["reviewerId"] = row["reviewer_id"]
    if row["reviewer_name"]:
        item["reviewerName"] = row["reviewer_name"]
    if row["reviewer_notes"]:
        item["reviewerNotes"] = row["reviewer_notes"]
    if row["assignee_id"]:
        item["assigneeId"] = row["assignee_id"]
    if row["assignee_name"]:
        item["assigneeName"] = row["assignee_name"]
    if row["due_date"]:
        item["dueDate"] = row["due_date"]
    if "coordination_status" in row.keys() and row["coordination_status"]:
        item["coordinationStatus"] = row["coordination_status"]
    if "next_step" in row.keys() and row["next_step"]:
        item["nextStep"] = row["next_step"]
    if row["execution_report_json"]:
        item["executionReport"] = json.loads(row["execution_report_json"])
    if "ai_followups_json" in row.keys() and row["ai_followups_json"]:
        item["aiFollowUps"] = json.loads(row["ai_followups_json"])
    return item


def fetch_full_state(
    conn: sqlite3.Connection,
    demo_mode: bool = False,
    viewer_id: str | None = None,
    viewer_role: str | None = None,
) -> dict:
    settings_row = conn.execute("SELECT * FROM portal_settings WHERE id = 1;").fetchone()
    user_rows = conn.execute("SELECT * FROM users ORDER BY role, name;").fetchall()
    cred_ids = {
        r["user_id"]
        for r in conn.execute("SELECT user_id FROM user_credentials;").fetchall()
    }
    question_rows = conn.execute("SELECT * FROM questions ORDER BY sort_order ASC;").fetchall()

    where_clauses = []
    params: list = []
    if not demo_mode:
        where_clauses.append("is_demo_fixture = 0")
    if viewer_role == "submitter" and viewer_id:
        where_clauses.append("submitter_id = ?")
        params.append(viewer_id)
    elif viewer_role == "team_member" and viewer_id:
        where_clauses.append("assignee_id = ?")
        params.append(viewer_id)

    sql = "SELECT * FROM requests"
    if where_clauses:
        sql += " WHERE " + " AND ".join(where_clauses)
    sql += " ORDER BY updated_at DESC;"
    request_rows = conn.execute(sql, tuple(params)).fetchall()

    include_pw_meta = viewer_role == "admin"
    tracks = fetch_tracks(conn, include_counts=(viewer_role == "admin"))
    return {
        "settings": row_to_settings(settings_row),
        "tracks": tracks,
        "users": [
            row_to_user(r, has_password=(r["id"] in cred_ids) if include_pw_meta else None)
            for r in user_rows
        ],
        "questions": [row_to_question(r) for r in question_rows],
        "requests": [row_to_request(r) for r in request_rows],
    }


def next_request_id(conn: sqlite3.Connection) -> str:
    rows = conn.execute("SELECT id FROM requests;").fetchall()
    max_num = 109
    for r in rows:
        parts = str(r["id"]).split("-")
        if len(parts) == 3 and parts[2].isdigit():
            val = int(parts[2])
            if val > max_num:
                max_num = val
    return f"NFT-2026-{max_num + 1:04d}"


def handle_action(action: str, payload: dict) -> dict:
    conn = get_conn()
    try:
        init_schema(conn)
        seed_initial_data(conn, force=False)
        ensure_branching_seed_migration(conn)
        ensure_e2e_enrichment_migration(conn)
        ensure_comprehensive_questions_migration(conn)
        ensure_demo_fixture_isolation_migration(conn)
        ensure_test_tracks_migration(conn)
        ensure_quality_engineering_tracks_migration(conn)
        init_intelligence_schema(conn)

        if isinstance(action, str) and action.startswith("intel_"):
            res = handle_intel_action(conn, action, payload)
            if res.get("ok"):
                conn.commit()
            return res

        demo_mode = bool(payload.get("demoMode", False))
        viewer_id = payload.get("viewerId")
        viewer_role = payload.get("viewerRole")

        if action == "get_public_intake_config":
            settings_row = conn.execute("SELECT * FROM portal_settings WHERE id = 1;").fetchone()
            question_rows = conn.execute(
                "SELECT * FROM questions WHERE is_visible = 1 ORDER BY sort_order ASC;"
            ).fetchall()
            tracks = fetch_tracks(conn, include_counts=False)
            conn.commit()
            return {
                "ok": True,
                "data": {
                    "settings": row_to_settings(settings_row),
                    "tracks": tracks,
                    "questions": [row_to_question(r) for r in question_rows],
                },
            }

        elif action == "create_public_request":
            settings_row = conn.execute("SELECT * FROM portal_settings WHERE id = 1;").fetchone()
            settings_obj = row_to_settings(settings_row)
            if not settings_obj.get("submissionsOpen"):
                return {
                    "ok": False,
                    "statusCode": 403,
                    "error": settings_obj.get("pausedMessage")
                    or "New intake submissions are currently paused.",
                }
            category = str(payload.get("category") or "").strip().lower()
            track_row = conn.execute(
                "SELECT id, enabled FROM test_tracks WHERE id = ?;", (category,)
            ).fetchone()
            if not track_row:
                return {
                    "ok": False,
                    "statusCode": 400,
                    "error": "Selected testing track does not exist.",
                }
            if not bool(track_row["enabled"]) or not settings_obj.get("enabledCategories", {}).get(category):
                return {
                    "ok": False,
                    "statusCode": 403,
                    "error": "Selected testing track is currently disabled.",
                }
            now = utc_now_iso()
            req_id = next_request_id(conn)
            act_log = [
                {
                    "id": f"act-{int(datetime.now().timestamp() * 1000)}",
                    "timestamp": now,
                    "actorName": payload["submitterName"],
                    "actorRole": "submitter",
                    "action": f"Submitted intake request via public intake form ({payload['categoryLabel']})",
                }
            ]
            ai_followups_val = (
                json.dumps(payload["aiFollowUps"])
                if payload.get("aiFollowUps") is not None
                else None
            )
            conn.execute(
                """
                INSERT INTO requests (
                    id, title, application_name, business_unit, category, priority,
                    target_release_date, environment, status, submitter_id,
                    submitter_name, submitter_email, answers_json, ai_followups_json,
                    activity_log_json, created_at, updated_at, is_demo_fixture
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'submitted', 'public-intake', ?, ?, ?, ?, ?, ?, ?, 0)
                """,
                (
                    req_id,
                    payload["title"],
                    payload["applicationName"],
                    payload["businessUnit"],
                    category,
                    payload["priority"],
                    payload["targetReleaseDate"],
                    payload["environment"],
                    payload["submitterName"],
                    payload["submitterEmail"],
                    json.dumps(payload.get("answers", {})),
                    ai_followups_val,
                    json.dumps(act_log),
                    now,
                    now,
                ),
            )
            enqueue_outbox_for_request(
                conn,
                request_id=req_id,
                application_name=payload["applicationName"],
                category=category,
                is_anonymous=True,
            )
            conn.commit()
            return {
                "ok": True,
                "createdId": req_id,
                "createdAt": now,
            }

        elif action == "get_state":
            conn.commit()
            return {
                "ok": True,
                "data": fetch_full_state(
                    conn,
                    demo_mode=demo_mode,
                    viewer_id=viewer_id,
                    viewer_role=viewer_role,
                ),
            }

        elif action == "create_request":
            now = utc_now_iso()
            req_id = next_request_id(conn)
            act_log = [
                {
                    "id": f"act-{int(datetime.now().timestamp() * 1000)}",
                    "timestamp": now,
                    "actorName": payload["submitterName"],
                    "actorRole": "submitter",
                    "action": f"Submitted intake request for {payload['categoryLabel']} audit",
                }
            ]
            ai_followups_val = (
                json.dumps(payload["aiFollowUps"])
                if payload.get("aiFollowUps") is not None
                else None
            )
            conn.execute(
                """
                INSERT INTO requests (
                    id, title, application_name, business_unit, category, priority,
                    target_release_date, environment, status, submitter_id,
                    submitter_name, submitter_email, answers_json, ai_followups_json,
                    activity_log_json, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    req_id,
                    payload["title"],
                    payload["applicationName"],
                    payload["businessUnit"],
                    payload["category"],
                    payload["priority"],
                    payload["targetReleaseDate"],
                    payload["environment"],
                    payload["submitterId"],
                    payload["submitterName"],
                    payload["submitterEmail"],
                    json.dumps(payload.get("answers", {})),
                    ai_followups_val,
                    json.dumps(act_log),
                    now,
                    now,
                ),
            )
            enqueue_outbox_for_request(
                conn,
                request_id=req_id,
                application_name=payload["applicationName"],
                category=payload["category"],
                is_anonymous=False,
            )
            conn.commit()
            return {
                "ok": True,
                "createdId": req_id,
                "data": fetch_full_state(
                    conn,
                    demo_mode=demo_mode,
                    viewer_id=viewer_id,
                    viewer_role=viewer_role,
                ),
            }

        elif action == "update_request":
            req_id = payload["id"]
            existing = conn.execute("SELECT * FROM requests WHERE id = ?;", (req_id,)).fetchone()
            if not existing:
                return {"ok": False, "error": f"Request {req_id} not found"}

            now = utc_now_iso()
            log = json.loads(existing["activity_log_json"])
            if payload.get("activityEvent"):
                evt = payload["activityEvent"]
                evt["id"] = f"act-{int(datetime.now().timestamp() * 1000)}"
                evt["timestamp"] = now
                log.append(evt)

            conn.execute(
                """
                UPDATE requests SET
                    title = ?,
                    application_name = ?,
                    business_unit = ?,
                    category = ?,
                    priority = ?,
                    target_release_date = ?,
                    environment = ?,
                    status = ?,
                    reviewer_id = ?,
                    reviewer_name = ?,
                    reviewer_notes = ?,
                    assignee_id = ?,
                    assignee_name = ?,
                    due_date = ?,
                    coordination_status = ?,
                    next_step = ?,
                    answers_json = ?,
                    ai_followups_json = ?,
                    execution_report_json = ?,
                    activity_log_json = ?,
                    updated_at = ?
                WHERE id = ?
                """,
                (
                    payload.get("title", existing["title"]),
                    payload.get("applicationName", existing["application_name"]),
                    payload.get("businessUnit", existing["business_unit"]),
                    payload.get("category", existing["category"]),
                    payload.get("priority", existing["priority"]),
                    payload.get("targetReleaseDate", existing["target_release_date"]),
                    payload.get("environment", existing["environment"]),
                    payload.get("status", existing["status"]),
                    payload.get("reviewerId", existing["reviewer_id"]),
                    payload.get("reviewerName", existing["reviewer_name"]),
                    payload.get("reviewerNotes", existing["reviewer_notes"]),
                    payload.get("assigneeId", existing["assignee_id"]),
                    payload.get("assigneeName", existing["assignee_name"]),
                    payload.get("dueDate", existing["due_date"]),
                    payload.get("coordinationStatus", existing["coordination_status"] if "coordination_status" in existing.keys() else None),
                    payload.get("nextStep", existing["next_step"] if "next_step" in existing.keys() else None),
                    json.dumps(payload["answers"]) if "answers" in payload else existing["answers_json"],
                    json.dumps(payload["aiFollowUps"]) if "aiFollowUps" in payload else (existing["ai_followups_json"] if "ai_followups_json" in existing.keys() else None),
                    json.dumps(payload["executionReport"]) if payload.get("executionReport") is not None else existing["execution_report_json"],
                    json.dumps(log),
                    now,
                    req_id,
                ),
            )
            conn.commit()
            return {
                "ok": True,
                "data": fetch_full_state(
                    conn,
                    demo_mode=demo_mode,
                    viewer_id=viewer_id,
                    viewer_role=viewer_role,
                ),
            }

        elif action == "upsert_question":
            q = payload["question"]
            condition_str = json.dumps(q["condition"]) if q.get("condition") else None
            existing = conn.execute("SELECT id FROM questions WHERE id = ?;", (q["id"],)).fetchone()
            if existing:
                conn.execute(
                    """
                    UPDATE questions SET
                        section = ?, category_scope = ?, label = ?, helper_text = ?,
                        placeholder = ?, type = ?, options_json = ?, required = ?,
                        is_visible = ?, sort_order = ?, is_core = ?, condition_json = ?
                    WHERE id = ?
                    """,
                    (
                        q["section"], q["categoryScope"], q["label"], q.get("helperText"),
                        q.get("placeholder"), q["type"],
                        json.dumps(q["options"]) if q.get("options") is not None else None,
                        1 if q.get("required") else 0,
                        1 if q.get("isVisible", True) else 0,
                        int(q["order"]),
                        1 if q.get("isCore") else 0,
                        condition_str,
                        q["id"],
                    ),
                )
            else:
                max_order_row = conn.execute("SELECT COALESCE(MAX(sort_order), 0) AS mx FROM questions;").fetchone()
                sort_order = int(q.get("order") or (max_order_row["mx"] + 1))
                conn.execute(
                    """
                    INSERT INTO questions (
                        id, section, category_scope, label, helper_text, placeholder,
                        type, options_json, required, is_visible, sort_order, is_core, condition_json
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        q["id"], q["section"], q["categoryScope"], q["label"], q.get("helperText"),
                        q.get("placeholder"), q["type"],
                        json.dumps(q["options"]) if q.get("options") is not None else None,
                        1 if q.get("required") else 0,
                        1 if q.get("isVisible", True) else 0,
                        sort_order,
                        1 if q.get("isCore") else 0,
                        condition_str,
                    ),
                )
            conn.commit()
            return {"ok": True, "data": fetch_full_state(conn)}

        elif action == "delete_question":
            deleted_id = payload["id"]
            conn.execute("DELETE FROM questions WHERE id = ?;", (deleted_id,))
            # Clear orphaned branching conditions pointing to the deleted question
            all_rows = conn.execute("SELECT id, condition_json FROM questions WHERE condition_json IS NOT NULL;").fetchall()
            for r in all_rows:
                try:
                    cond = json.loads(r["condition_json"])
                    if cond and cond.get("dependsOnQuestionId") == deleted_id:
                        conn.execute("UPDATE questions SET condition_json = NULL WHERE id = ?;", (r["id"],))
                except Exception:
                    pass
            rows = conn.execute("SELECT id FROM questions ORDER BY sort_order ASC;").fetchall()
            for idx, r in enumerate(rows, start=1):
                conn.execute("UPDATE questions SET sort_order = ? WHERE id = ?;", (idx, r["id"]))
            conn.commit()
            return {"ok": True, "data": fetch_full_state(conn)}

        elif action == "reorder_questions":
            ordered_ids = payload.get("orderedIds", [])
            for idx, q_id in enumerate(ordered_ids, start=1):
                conn.execute("UPDATE questions SET sort_order = ? WHERE id = ?;", (idx, q_id))
            conn.commit()
            return {"ok": True, "data": fetch_full_state(conn)}

        elif action == "update_settings":
            s = payload["settings"]
            conn.execute(
                """
                UPDATE portal_settings SET
                    portal_name = ?,
                    portal_tagline = ?,
                    submissions_open = ?,
                    paused_message = ?,
                    announcement_banner = ?,
                    enabled_categories_json = ?,
                    triage_sla_hours = ?,
                    standard_lead_time_days = ?,
                    show_sla_guidance = ?,
                    require_architecture_link = ?
                WHERE id = 1
                """,
                (
                    s["portalName"],
                    s["portalTagline"],
                    1 if s["submissionsOpen"] else 0,
                    s["pausedMessage"],
                    s["announcementBanner"],
                    json.dumps(s["enabledCategories"]),
                    int(s["triageSlaHours"]),
                    int(s["standardLeadTimeDays"]),
                    1 if s["showSlaGuidance"] else 0,
                    1 if s["requireArchitectureLink"] else 0,
                ),
            )
            if isinstance(s.get("enabledCategories"), dict):
                for tid, is_on in s["enabledCategories"].items():
                    conn.execute(
                        "UPDATE test_tracks SET enabled = ? WHERE id = ?;",
                        (1 if bool(is_on) else 0, str(tid)),
                    )
                sync_enabled_categories_from_tracks(conn)
            conn.commit()
            return {"ok": True, "data": fetch_full_state(conn, viewer_id=viewer_id, viewer_role=viewer_role)}

        elif action == "list_tracks":
            conn.commit()
            return {"ok": True, "data": fetch_tracks(conn, include_counts=True)}

        elif action == "upsert_track":
            actor_name = str(payload.get("actorName") or "Admin").strip()[:80]
            mode = str(payload.get("mode") or "upsert").strip()
            fixed_id = payload.get("fixedId")
            cleaned, err_msg = validate_track_input(
                payload.get("track"),
                require_id=True,
                fixed_id=str(fixed_id).strip().lower() if fixed_id is not None else None,
            )
            if err_msg or cleaned is None:
                return {"ok": False, "statusCode": 400, "error": err_msg or "Invalid testing track."}

            now = utc_now_iso()
            existing = conn.execute("SELECT id, sort_order FROM test_tracks WHERE id = ?;", (cleaned["id"],)).fetchone()
            if mode == "create" and existing:
                return {
                    "ok": False,
                    "statusCode": 409,
                    "error": f'A testing track with key "{cleaned["id"]}" already exists.',
                }
            if mode == "update" and not existing:
                return {
                    "ok": False,
                    "statusCode": 404,
                    "error": f'Testing track "{cleaned["id"]}" not found.',
                }

            if existing:
                next_order = cleaned["order"] if cleaned["order"] is not None else int(existing["sort_order"])
                conn.execute(
                    """
                    UPDATE test_tracks SET
                        label = ?, short_label = ?, description = ?,
                        is_primary = ?, enabled = ?, sort_order = ?,
                        updated_at = ?, updated_by = ?
                    WHERE id = ?
                    """,
                    (
                        cleaned["label"],
                        cleaned["shortLabel"],
                        cleaned["description"],
                        1 if cleaned["isPrimary"] else 0,
                        1 if cleaned["enabled"] else 0,
                        next_order,
                        now,
                        actor_name,
                        cleaned["id"],
                    ),
                )
            else:
                max_row = conn.execute("SELECT COALESCE(MAX(sort_order), 0) AS mx FROM test_tracks;").fetchone()
                next_order = cleaned["order"] if cleaned["order"] is not None else int(max_row["mx"]) + 1
                conn.execute(
                    """
                    INSERT INTO test_tracks (
                        id, label, short_label, description, is_primary, enabled, sort_order, updated_at, updated_by
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        cleaned["id"],
                        cleaned["label"],
                        cleaned["shortLabel"],
                        cleaned["description"],
                        1 if cleaned["isPrimary"] else 0,
                        1 if cleaned["enabled"] else 0,
                        next_order,
                        now,
                        actor_name,
                    ),
                )
            sync_enabled_categories_from_tracks(conn)
            conn.commit()
            return {
                "ok": True,
                "id": cleaned["id"],
                "data": fetch_full_state(conn, demo_mode=demo_mode, viewer_id=viewer_id, viewer_role=viewer_role),
            }

        elif action == "delete_track":
            tid = str(payload.get("id") or "").strip().lower()
            existing = conn.execute("SELECT id, label FROM test_tracks WHERE id = ?;", (tid,)).fetchone()
            if not existing:
                return {"ok": False, "statusCode": 404, "error": f'Testing track "{tid}" not found.'}

            req_cnt = conn.execute("SELECT COUNT(*) AS cnt FROM requests WHERE category = ?;", (tid,)).fetchone()["cnt"]
            q_cnt = conn.execute("SELECT COUNT(*) AS cnt FROM questions WHERE category_scope = ?;", (tid,)).fetchone()["cnt"]
            if req_cnt > 0 or q_cnt > 0:
                parts = []
                if req_cnt > 0:
                    parts.append(f"{req_cnt} request{'s' if req_cnt != 1 else ''}")
                if q_cnt > 0:
                    parts.append(f"{q_cnt} question{'s' if q_cnt != 1 else ''}")
                return {
                    "ok": False,
                    "statusCode": 409,
                    "error": f'Cannot delete "{existing["label"]}" because {" and ".join(parts)} still reference it. Disable the track instead, or move/delete those items first.',
                }

            conn.execute("DELETE FROM test_tracks WHERE id = ?;", (tid,))
            # Clean deleted track from user specialties
            u_rows = conn.execute("SELECT id, specialties_json FROM users;").fetchall()
            for ur in u_rows:
                try:
                    specs = json.loads(ur["specialties_json"] or "[]")
                    if isinstance(specs, list) and tid in specs:
                        cleaned_specs = [s for s in specs if s != tid]
                        conn.execute(
                            "UPDATE users SET specialties_json = ? WHERE id = ?;",
                            (json.dumps(cleaned_specs), ur["id"]),
                        )
                except Exception:
                    pass
            # Re-normalize sort order
            remaining = conn.execute("SELECT id FROM test_tracks ORDER BY sort_order ASC, label ASC;").fetchall()
            for idx, r in enumerate(remaining, start=1):
                conn.execute("UPDATE test_tracks SET sort_order = ? WHERE id = ?;", (idx, r["id"]))
            sync_enabled_categories_from_tracks(conn)
            conn.commit()
            return {
                "ok": True,
                "data": fetch_full_state(conn, demo_mode=demo_mode, viewer_id=viewer_id, viewer_role=viewer_role),
            }

        elif action == "reorder_tracks":
            ordered_ids = [str(x).strip().lower() for x in (payload.get("orderedIds") or []) if str(x).strip()]
            existing_rows = conn.execute("SELECT id FROM test_tracks ORDER BY sort_order ASC, label ASC;").fetchall()
            existing_ids = [r["id"] for r in existing_rows]
            final_order = []
            seen = set()
            for tid in ordered_ids:
                if tid in existing_ids and tid not in seen:
                    final_order.append(tid)
                    seen.add(tid)
            for tid in existing_ids:
                if tid not in seen:
                    final_order.append(tid)
                    seen.add(tid)
            for idx, tid in enumerate(final_order, start=1):
                conn.execute("UPDATE test_tracks SET sort_order = ? WHERE id = ?;", (idx, tid))
            conn.commit()
            return {
                "ok": True,
                "data": fetch_full_state(conn, demo_mode=demo_mode, viewer_id=viewer_id, viewer_role=viewer_role),
            }

        elif action == "upsert_user":
            u = payload["user"]
            existing = conn.execute("SELECT id FROM users WHERE id = ?;", (u["id"],)).fetchone()
            if existing:
                conn.execute(
                    """
                    UPDATE users SET
                        name = ?, email = ?, role = ?, title = ?, specialties_json = ?, active = ?
                    WHERE id = ?
                    """,
                    (
                        u["name"], u["email"], u["role"], u["title"],
                        json.dumps(u.get("specialties", [])),
                        1 if u.get("active", True) else 0,
                        u["id"],
                    ),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO users (id, name, email, role, title, specialties_json, active)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        u["id"], u["name"], u["email"], u["role"], u["title"],
                        json.dumps(u.get("specialties", [])),
                        1 if u.get("active", True) else 0,
                    ),
                )
            conn.commit()
            return {"ok": True, "data": fetch_full_state(conn)}

        elif action == "get_litellm_settings":
            conn.commit()
            return {"ok": True, "data": fetch_litellm_settings(conn)}

        elif action == "update_litellm_settings":
            actor_user_id = str(payload.get("actorUserId") or "").strip()
            if not actor_user_id:
                return {"ok": False, "statusCode": 401, "error": "Authentication required."}

            actor = conn.execute(
                "SELECT id, name, role, active FROM users WHERE id = ?;",
                (actor_user_id,),
            ).fetchone()
            if not actor:
                return {"ok": False, "statusCode": 401, "error": "Unknown portal user."}
            if not bool(actor["active"]) or actor["role"] != "admin":
                return {
                    "ok": False,
                    "statusCode": 403,
                    "error": "Admin access is required to update LiteLLM runtime settings.",
                }

            cleaned, err_msg = validate_litellm_settings_input(payload.get("settings"))
            if err_msg or cleaned is None:
                return {"ok": False, "statusCode": 400, "error": err_msg or "Invalid settings."}

            now = utc_now_iso()
            conn.execute(
                """
                UPDATE litellm_settings SET
                    enabled = ?,
                    model = ?,
                    timeout_ms = ?,
                    mock_fallback_enabled = ?,
                    max_questions = ?,
                    updated_at = ?,
                    updated_by = ?
                WHERE id = 1
                """,
                (
                    1 if cleaned["enabled"] else 0,
                    cleaned["model"],
                    cleaned["timeoutMs"],
                    1 if cleaned["mockFallbackEnabled"] else 0,
                    cleaned["maxQuestions"],
                    now,
                    actor["name"],
                ),
            )
            conn.commit()
            return {"ok": True, "data": fetch_litellm_settings(conn)}

        elif action == "get_mcp_settings":
            conn.commit()
            return {"ok": True, "data": fetch_mcp_settings(conn)}

        elif action == "update_mcp_settings":
            # Demo-only persona check for synthetic mode; live_mcp is additionally blocked in Node server
            actor_user_id = str(payload.get("actorUserId") or "").strip()
            if not actor_user_id:
                return {"ok": False, "statusCode": 401, "error": "Authentication required."}

            actor = conn.execute(
                "SELECT id, name, role, active FROM users WHERE id = ?;",
                (actor_user_id,),
            ).fetchone()
            if not actor:
                return {"ok": False, "statusCode": 401, "error": "Unknown portal user."}
            if not bool(actor["active"]) or actor["role"] != "admin":
                return {
                    "ok": False,
                    "statusCode": 403,
                    "error": "Admin access is required to update MCP settings.",
                }

            cleaned, err_msg = validate_mcp_settings_input(payload.get("settings"))
            if err_msg or cleaned is None:
                return {"ok": False, "statusCode": 400, "error": err_msg or "Invalid MCP settings."}

            now = utc_now_iso()
            conn.execute(
                """
                UPDATE mcp_settings SET
                    enabled = ?,
                    mode = ?,
                    auto_run_on_assign = ?,
                    jira_enabled = ?,
                    confluence_enabled = ?,
                    timeout_ms = ?,
                    allowed_jira_projects_json = ?,
                    allowed_confluence_spaces_json = ?,
                    enabled_tools_json = ?,
                    demo_scenario = ?,
                    updated_at = ?,
                    updated_by = ?
                WHERE id = 1
                """,
                (
                    1 if cleaned["enabled"] else 0,
                    cleaned["mode"],
                    1 if cleaned["autoRunOnAssign"] else 0,
                    1 if cleaned["jiraEnabled"] else 0,
                    1 if cleaned["confluenceEnabled"] else 0,
                    cleaned["timeoutMs"],
                    json.dumps(cleaned["allowedJiraProjects"]),
                    json.dumps(cleaned["allowedConfluenceSpaces"]),
                    json.dumps(cleaned["enabledTools"]),
                    cleaned["demoScenario"],
                    now,
                    actor["name"],
                ),
            )
            conn.commit()
            return {"ok": True, "data": fetch_mcp_settings(conn)}

        elif action == "get_request_by_id":
            req_id = str(payload.get("id") or "").strip()
            if demo_mode:
                row = conn.execute("SELECT * FROM requests WHERE id = ?;", (req_id,)).fetchone()
            else:
                row = conn.execute(
                    "SELECT * FROM requests WHERE id = ? AND is_demo_fixture = 0;",
                    (req_id,),
                ).fetchone()
            conn.commit()
            if not row:
                return {"ok": False, "statusCode": 404, "error": f"Request {req_id} not found."}
            return {"ok": True, "data": row_to_request(row)}

        elif action == "get_knowledge_base":
            req_id = str(payload.get("requestId") or "").strip()
            row = conn.execute(
                "SELECT payload_json FROM request_knowledge_bases WHERE request_id = ?;",
                (req_id,),
            ).fetchone()
            conn.commit()
            if not row:
                return {"ok": True, "data": None}
            return {"ok": True, "data": json.loads(row["payload_json"])}

        elif action == "save_knowledge_base":
            req_id = str(payload.get("requestId") or "").strip()
            kb_payload = payload.get("knowledgeBase")
            if not req_id or not isinstance(kb_payload, dict):
                return {"ok": False, "statusCode": 400, "error": "Invalid knowledge base payload."}
            now = utc_now_iso()
            conn.execute(
                """
                INSERT INTO request_knowledge_bases (request_id, payload_json, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(request_id) DO UPDATE SET
                    payload_json = excluded.payload_json,
                    updated_at = excluded.updated_at
                """,
                (req_id, json.dumps(kb_payload), now),
            )
            conn.commit()
            return {"ok": True, "data": kb_payload}

        elif action == "get_auth_bootstrap_status":
            admin_cred_cnt = conn.execute(
                """
                SELECT COUNT(*) AS cnt FROM user_credentials c
                INNER JOIN users u ON u.id = c.user_id
                WHERE u.role = 'admin' AND u.active = 1;
                """
            ).fetchone()["cnt"]
            primary_admin = conn.execute(
                "SELECT id, name, email, role, title, specialties_json, active FROM users WHERE role = 'admin' AND active = 1 ORDER BY id ASC LIMIT 1;"
            ).fetchone()
            conn.commit()
            return {
                "ok": True,
                "data": {
                    "hasClaimedAdmin": admin_cred_cnt > 0,
                    "primaryAdmin": row_to_user(primary_admin) if primary_admin else None,
                },
            }

        elif action == "get_user_by_email":
            email = str(payload.get("email") or "").strip().lower()
            row = conn.execute(
                "SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1;",
                (email,),
            ).fetchone()
            if not row:
                conn.commit()
                return {"ok": True, "data": None}
            cred = conn.execute(
                "SELECT password_hash, salt, must_change_password FROM user_credentials WHERE user_id = ?;",
                (row["id"],),
            ).fetchone()
            conn.commit()
            return {
                "ok": True,
                "data": {
                    "user": row_to_user(row),
                    "credential": {
                        "passwordHash": cred["password_hash"],
                        "salt": cred["salt"],
                        "mustChangePassword": bool(cred["must_change_password"]),
                    }
                    if cred
                    else None,
                },
            }

        elif action == "get_user_by_id":
            uid = str(payload.get("id") or "").strip()
            row = conn.execute("SELECT * FROM users WHERE id = ?;", (uid,)).fetchone()
            conn.commit()
            return {"ok": True, "data": row_to_user(row) if row else None}

        elif action == "claim_admin_password":
            password_hash = str(payload.get("passwordHash") or "")
            salt = str(payload.get("salt") or "")
            if not password_hash or not salt:
                return {"ok": False, "statusCode": 400, "error": "Password hash and salt are required."}
            admin_cred_cnt = conn.execute(
                """
                SELECT COUNT(*) AS cnt FROM user_credentials c
                INNER JOIN users u ON u.id = c.user_id
                WHERE u.role = 'admin' AND u.active = 1;
                """
            ).fetchone()["cnt"]
            if admin_cred_cnt > 0:
                return {
                    "ok": False,
                    "statusCode": 409,
                    "error": "Admin account is already claimed. Use sign-in instead.",
                }
            admin_row = conn.execute(
                "SELECT * FROM users WHERE role = 'admin' AND active = 1 ORDER BY id ASC LIMIT 1;"
            ).fetchone()
            if not admin_row:
                return {"ok": False, "statusCode": 404, "error": "No active admin user found."}
            now = utc_now_iso()
            conn.execute(
                """
                INSERT INTO user_credentials (user_id, password_hash, salt, must_change_password, updated_at)
                VALUES (?, ?, ?, 0, ?)
                """,
                (admin_row["id"], password_hash, salt, now),
            )
            conn.commit()
            return {"ok": True, "data": row_to_user(admin_row)}

        elif action == "set_user_password":
            target_user_id = str(payload.get("userId") or "").strip()
            password_hash = str(payload.get("passwordHash") or "")
            salt = str(payload.get("salt") or "")
            if not target_user_id or not password_hash or not salt:
                return {"ok": False, "statusCode": 400, "error": "Invalid password update payload."}
            target = conn.execute("SELECT id, role FROM users WHERE id = ?;", (target_user_id,)).fetchone()
            if not target:
                return {"ok": False, "statusCode": 404, "error": "User not found."}
            if target["role"] not in ("admin", "reviewer", "team_member"):
                return {
                    "ok": False,
                    "statusCode": 400,
                    "error": "Only admins, reviewers, and team members have login accounts.",
                }
            now = utc_now_iso()
            conn.execute(
                """
                INSERT INTO user_credentials (user_id, password_hash, salt, must_change_password, updated_at)
                VALUES (?, ?, ?, 0, ?)
                ON CONFLICT(user_id) DO UPDATE SET
                    password_hash = excluded.password_hash,
                    salt = excluded.salt,
                    must_change_password = 0,
                    updated_at = excluded.updated_at
                """,
                (target_user_id, password_hash, salt, now),
            )
            # Revoke existing sessions for the user on password change
            if payload.get("revokeSessions", True):
                conn.execute("DELETE FROM auth_sessions WHERE user_id = ?;", (target_user_id,))
            conn.commit()
            return {"ok": True}

        elif action == "create_session":
            token_hash = str(payload.get("tokenHash") or "")
            user_id = str(payload.get("userId") or "")
            expires_at = str(payload.get("expiresAt") or "")
            if not token_hash or not user_id or not expires_at:
                return {"ok": False, "statusCode": 400, "error": "Invalid session payload."}
            now = utc_now_iso()
            conn.execute("DELETE FROM auth_sessions WHERE expires_at <= ?;", (now,))
            conn.execute(
                """
                INSERT INTO auth_sessions (token_hash, user_id, expires_at, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (token_hash, user_id, expires_at, now),
            )
            conn.commit()
            return {"ok": True}

        elif action == "get_session_user":
            token_hash = str(payload.get("tokenHash") or "")
            if not token_hash:
                conn.commit()
                return {"ok": True, "data": None}
            now = utc_now_iso()
            row = conn.execute(
                """
                SELECT u.*, s.expires_at FROM auth_sessions s
                INNER JOIN users u ON u.id = s.user_id
                WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1
                  AND u.role IN ('admin', 'reviewer', 'team_member')
                LIMIT 1;
                """,
                (token_hash, now),
            ).fetchone()
            conn.commit()
            if not row:
                return {"ok": True, "data": None}
            return {
                "ok": True,
                "data": {
                    "user": row_to_user(row),
                    "expiresAt": row["expires_at"],
                },
            }

        elif action == "delete_session":
            token_hash = str(payload.get("tokenHash") or "")
            if token_hash:
                conn.execute("DELETE FROM auth_sessions WHERE token_hash = ?;", (token_hash,))
            conn.commit()
            return {"ok": True}

        elif action == "list_mcp_connections":
            conn.commit()
            return {"ok": True, "data": list_mcp_connections(conn)}

        elif action == "upsert_mcp_connection":
            actor_name = str(payload.get("actorName") or "Admin").strip()[:80]
            cleaned, err_msg = validate_mcp_connection_input(payload.get("connection"))
            if err_msg or cleaned is None:
                return {"ok": False, "statusCode": 400, "error": err_msg or "Invalid MCP connection."}
            conn_id = cleaned["id"] or f"mcp-{cleaned['connector']}-{int(datetime.now().timestamp() * 1000)}"
            now = utc_now_iso()
            existing = conn.execute("SELECT id FROM mcp_connections WHERE id = ?;", (conn_id,)).fetchone()
            if existing:
                conn.execute(
                    """
                    UPDATE mcp_connections SET
                        name = ?, connector = ?, endpoint_url = ?, secret_env_var = ?,
                        allowed_scopes_json = ?, enabled_tools_json = ?, timeout_ms = ?,
                        enabled = ?, updated_at = ?, updated_by = ?
                    WHERE id = ?
                    """,
                    (
                        cleaned["name"],
                        cleaned["connector"],
                        cleaned["endpointUrl"],
                        cleaned["secretEnvVar"],
                        json.dumps(cleaned["allowedScopes"]),
                        json.dumps(cleaned["enabledTools"]),
                        cleaned["timeoutMs"],
                        1 if cleaned["enabled"] else 0,
                        now,
                        actor_name,
                        conn_id,
                    ),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO mcp_connections (
                        id, name, connector, endpoint_url, secret_env_var,
                        allowed_scopes_json, enabled_tools_json, timeout_ms, enabled,
                        updated_at, updated_by
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        conn_id,
                        cleaned["name"],
                        cleaned["connector"],
                        cleaned["endpointUrl"],
                        cleaned["secretEnvVar"],
                        json.dumps(cleaned["allowedScopes"]),
                        json.dumps(cleaned["enabledTools"]),
                        cleaned["timeoutMs"],
                        1 if cleaned["enabled"] else 0,
                        now,
                        actor_name,
                    ),
                )
            conn.commit()
            return {"ok": True, "id": conn_id, "data": list_mcp_connections(conn)}

        elif action == "delete_mcp_connection":
            conn_id = str(payload.get("id") or "").strip()
            conn.execute("DELETE FROM mcp_connections WHERE id = ?;", (conn_id,))
            conn.commit()
            return {"ok": True, "data": list_mcp_connections(conn)}

        elif action == "reset_demo":
            if not demo_mode:
                return {
                    "ok": False,
                    "statusCode": 403,
                    "error": "Demo reset is disabled outside VERITAS_DEMO_MODE=true.",
                }
            seed_initial_data(conn, force=True)
            ensure_demo_fixture_isolation_migration(conn)
            conn.commit()
            return {"ok": True, "data": fetch_full_state(conn, demo_mode=True)}

        else:
            return {"ok": False, "error": f"Unknown action: {action}"}
    finally:
        conn.close()


if __name__ == "__main__":
    raw = sys.stdin.read()
    req = json.loads(raw) if raw.strip() else {}
    action = req.get("action", "get_state")
    payload = req.get("payload", {})
    result = handle_action(action, payload)
    sys.stdout.write(json.dumps(result))
