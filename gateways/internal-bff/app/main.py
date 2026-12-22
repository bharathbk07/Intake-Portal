"""Veritas Architecture 4.0 — Internal Operations BFF (FastAPI, /api/internal/v1).

Uses parallel async fan-out (`asyncio.gather`) across internal microservices and
strictly rejects demo (`vlab_`) tokens and untrusted client identity headers.
"""

from __future__ import annotations

import asyncio
import os
from typing import Any

import httpx  # type: ignore[import-not-found]
from fastapi import FastAPI, Header, HTTPException

from veritas_contracts import utc_now_iso
from veritas_security import extract_bearer_token, is_demo_token

CORE_URL = os.environ.get("CORE_BUSINESS_URL", "http://core-business:8001")
INTEL_URL = os.environ.get("INTELLIGENCE_URL", "http://application-intelligence:8003")

app = FastAPI(title="Veritas Internal Operations BFF", version="4.0.0")


def _require_enterprise_bearer(authorization: str | None = Header(default=None)) -> str:
    token = extract_bearer_token(authorization)
    if not token or is_demo_token(token):
        raise HTTPException(status_code=401, detail="Enterprise session required.")
    return authorization or ""


@app.get("/health/live")
async def live() -> dict[str, Any]:
    return {"status": "alive", "service": "veritas-internal-bff", "timestamp": utc_now_iso()}


@app.get("/api/internal/v1/workspace/summary")
async def workspace_summary(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    auth = _require_enterprise_bearer(authorization)
    async with httpx.AsyncClient(timeout=10.0) as client:
        portal_res, jobs_res = await asyncio.gather(
            client.get(f"{CORE_URL}/internal/v1/portal", headers={"Authorization": auth}),
            client.get(f"{INTEL_URL}/internal/v1/intelligence/jobs?limit=25"),
        )
    if portal_res.status_code != 200:
        raise HTTPException(status_code=portal_res.status_code, detail="Unauthorized.")
    state = portal_res.json()
    requests = state.get("requests", [])
    return {
        "contractVersion": "v1",
        "counts": {
            "totalRequests": len(requests),
            "activeTracks": sum(1 for t in state.get("tracks", []) if t.get("enabled", True)),
            "questionsConfigured": len(state.get("questions", [])),
            "recentJobsCount": len(jobs_res.json().get("jobs", [])) if jobs_res.status_code == 200 else 0,
        },
        "generatedAt": utc_now_iso(),
    }
