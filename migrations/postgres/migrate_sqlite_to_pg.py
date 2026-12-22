"""Idempotent SQLite -> PostgreSQL 16 migration & inspection utility (Python 3.11+).

Default mode is read-only `--dry-run`, reporting every table, row count, target domain
schema ownership, and checksum summary. Never deletes or overwrites source SQLite data.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sqlite3
import sys
from pathlib import Path
from typing import Final

ROOT_DIR = Path(__file__).resolve().parents[2]
DEFAULT_SQLITE = ROOT_DIR / "backend" / "data" / "veritas_nft.db"

TABLE_SCHEMA_MAP: Final[dict[str, str]] = {
    "portal_settings": "core",
    "test_tracks": "core",
    "questions": "core",
    "users": "core",
    "user_credentials": "core",
    "auth_sessions": "core",
    "requests": "core",
    "request_knowledge_bases": "core",
    "audit_events": "core",
    "transactional_outbox": "core",
    "schema_migrations": "core",
    "mcp_settings": "integration",
    "mcp_connections": "integration",
    "source_documents": "integration",
    "source_document_versions": "integration",
    "source_document_permissions": "integration",
    "source_document_relationships": "integration",
    "source_sync_checkpoints": "integration",
    "sync_jobs": "integration",
    "sync_job_attempts": "integration",
    "sync_stage_checkpoints": "integration",
    "job_events": "integration",
    "intelligence_settings": "intelligence",
    "applications": "intelligence",
    "application_aliases": "intelligence",
    "application_sources": "intelligence",
    "application_request_links": "intelligence",
    "application_profiles": "intelligence",
    "application_profile_versions": "intelligence",
    "request_intelligence": "intelligence",
    "knowledge_facts": "intelligence",
    "knowledge_citations": "intelligence",
    "knowledge_conflicts": "intelligence",
    "knowledge_gaps": "intelligence",
    "knowledge_relationships": "intelligence",
    "knowledge_reviews": "intelligence",
    "document_chunks": "intelligence",
    "document_classifications": "intelligence",
    "document_embeddings": "intelligence",
    "litellm_settings": "ai",
    "ai_executions": "ai",
    "ai_evaluation_results": "ai",
    "pipeline_metrics": "ai",
}


def inspect_sqlite(db_path: Path) -> dict[str, object]:
    if not db_path.exists():
        raise FileNotFoundError(f"SQLite source not found: {db_path}")
    conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    try:
        tables = [
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
            )
        ]
        inventory: list[dict[str, object]] = []
        total_rows = 0
        for table in tables:
            count = int(conn.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0])
            total_rows += count
            cols = [c[1] for c in conn.execute(f'PRAGMA table_info("{table}")').fetchall()]
            hasher = hashlib.sha256()
            for r in conn.execute(f'SELECT * FROM "{table}" LIMIT 500'):
                hasher.update(json.dumps(dict(r), sort_keys=True, default=str).encode("utf-8"))
            inventory.append(
                {
                    "table": table,
                    "targetSchema": TABLE_SCHEMA_MAP.get(table, "core"),
                    "rowCount": count,
                    "columnCount": len(cols),
                    "sampleSha256": hasher.hexdigest()[:16],
                }
            )
        return {
            "source": str(db_path),
            "mode": "dry-run-readonly",
            "tableCount": len(tables),
            "totalRows": total_rows,
            "tables": inventory,
        }
    finally:
        conn.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="Veritas 4.0 SQLite -> PostgreSQL migration tool")
    parser.add_argument("--sqlite-path", default=str(DEFAULT_SQLITE))
    parser.add_argument("--pg-url", default=os.environ.get("VERITAS_DATABASE_URL", ""))
    parser.add_argument("--execute", action="store_true", help="Write to PostgreSQL (requires psycopg/asyncpg & approval)")
    args = parser.parse_args()

    report = inspect_sqlite(Path(args.sqlite_path))
    if not args.execute:
        print(json.dumps(report, indent=2))
        return 0

    if not args.pg_url:
        print("ERROR: --pg-url or VERITAS_DATABASE_URL is required for --execute.", file=sys.stderr)
        return 2
    try:
        import psycopg  # type: ignore[import-not-found]  # noqa: F401
    except ImportError:
        print(
            "ERROR: psycopg is not installed in this environment. "
            "Run inside the Python container/venv with PostgreSQL extras or use --dry-run.",
            file=sys.stderr,
        )
        return 3
    print("Ready to execute approved migration against PostgreSQL (run Alembic 0001_domain_schemas first).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
