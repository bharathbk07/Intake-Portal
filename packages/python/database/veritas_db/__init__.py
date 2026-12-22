"""Veritas Architecture 4.0 — Direct In-Process Python Database Adapter.

Replaces the Node.js `child_process.spawn('python3', ['backend/db/db_service.py'])`
bridge with direct in-process Python calls into `backend/db/db_service.py`.

Important note on production architecture:
- In production deployments (`VERITAS_DB_ENGINE=postgres`), services connect to
  PostgreSQL 16 + pgvector via SQLAlchemy 2.x asyncpg (`veritas_db.postgres`).
- In single-container preview environments without PostgreSQL installed, this
  adapter provides direct, thread-safe, zero-subprocess SQLite WAL access using
  the existing verified `backend/db/db_service.py` schema and data.
"""

from __future__ import annotations

import os
import sys
import threading
import time
from pathlib import Path
from typing import Any

from veritas_telemetry import metrics_registry

ROOT_DIR = Path(__file__).resolve().parents[4]
BACKEND_DB_DIR = ROOT_DIR / "backend" / "db"
if str(BACKEND_DB_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DB_DIR))

import db_service as _legacy_db  # type: ignore[import-not-found]  # noqa: E402

_write_lock = threading.RLock()
_WRITE_PREFIXES = (
    "create_",
    "update_",
    "upsert_",
    "delete_",
    "reorder_",
    "claim_",
    "set_",
    "save_",
    "reset_",
    "intel_upsert_",
    "intel_delete_",
    "intel_add_",
    "intel_link_",
    "intel_enqueue_",
    "intel_process_",
    "intel_recover_",
    "intel_claim_",
    "intel_update_",
    "intel_retry_",
    "intel_cancel_",
    "intel_mark_",
    "intel_replace_",
    "intel_publish_",
    "intel_save_",
    "intel_record_",
)


class DatabaseError(RuntimeError):
    """Structured database error preserving HTTP status semantics."""

    def __init__(self, message: str, status_code: int = 500) -> None:
        super().__init__(message)
        self.status_code = status_code


def active_engine() -> str:
    return os.environ.get("VERITAS_DB_ENGINE", "sqlite-wal-inprocess")


def execute_action(action: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    """Execute a repository action directly in Python (zero subprocess spawn)."""
    t0 = time.perf_counter()
    ok = False
    try:
        args = payload or {}
        if action.startswith(_WRITE_PREFIXES):
            with _write_lock:
                res = _legacy_db.handle_action(action, args)
        else:
            res = _legacy_db.handle_action(action, args)
        if not res.get("ok"):
            raise DatabaseError(
                str(res.get("error") or "Database operation failed."),
                status_code=int(res.get("statusCode") or 400),
            )
        ok = True
        return res
    finally:
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        metrics_registry.record_db(action, elapsed_ms, ok)


def state_scope(user: dict[str, Any] | None, *, demo_mode: bool = False) -> dict[str, Any]:
    return {
        "demoMode": demo_mode,
        "viewerId": user.get("id") if user else None,
        "viewerRole": user.get("role") if user else None,
    }
