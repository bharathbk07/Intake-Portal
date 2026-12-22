"""Veritas Architecture 4.0 — Application Intelligence Service: Readiness & Hybrid Status."""

from __future__ import annotations

import os
from typing import Any


def get_embedding_provider_status() -> dict[str, Any]:
    provider = os.environ.get("VERITAS_EMBEDDING_PROVIDER", "none").strip() or "none"
    return {
        "provider": provider,
        "configured": provider != "none",
        "mode": "pgvector-hybrid" if provider != "none" else "lexical-fts-only",
    }


def get_production_adapters_status() -> dict[str, Any]:
    return {
        "postgres": bool(os.environ.get("VERITAS_DATABASE_URL")),
        "redis": bool(os.environ.get("VERITAS_REDIS_URL")),
        "rabbitmq": bool(os.environ.get("VERITAS_AMQP_URL")),
        "objectStorage": bool(os.environ.get("VERITAS_OBJECT_STORAGE_ENDPOINT")),
        "activePersistence": os.environ.get("VERITAS_DB_ENGINE", "sqlite-wal-inprocess"),
    }
