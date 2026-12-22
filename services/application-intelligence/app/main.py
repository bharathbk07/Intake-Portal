"""Veritas Architecture 4.0 — Application Intelligence Service (FastAPI)."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI

from veritas_contracts import utc_now_iso
from veritas_db import execute_action

from .engine import get_embedding_provider_status, get_production_adapters_status

app = FastAPI(title="Veritas Application Intelligence Service", version="4.0.0")


@app.get("/health/live")
async def health_live() -> dict[str, Any]:
    return {"status": "alive", "service": "veritas-application-intelligence", "timestamp": utc_now_iso()}


@app.get("/health/ready")
async def health_ready() -> dict[str, Any]:
    return {
        "status": "ready",
        "service": "veritas-application-intelligence",
        "embeddings": get_embedding_provider_status(),
        "storageAdapters": get_production_adapters_status(),
    }


@app.get("/internal/v1/intelligence/jobs")
async def list_jobs(limit: int = 25) -> dict[str, Any]:
    safe_limit = max(1, min(100, limit))
    res = execute_action("intel_list_jobs", {"limit": safe_limit})
    return {"jobs": res.get("data", [])}
