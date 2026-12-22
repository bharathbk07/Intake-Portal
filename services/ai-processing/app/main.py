"""Veritas Architecture 4.0 — AI Processing Service (FastAPI) & Celery Worker Spec."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, HTTPException

from veritas_contracts import utc_now_iso
from veritas_db import execute_action

from .litellm_adapter import generate_ai_followups, get_litellm_status

app = FastAPI(title="Veritas AI Processing Service", version="4.0.0")


@app.get("/health/live")
async def health_live() -> dict[str, Any]:
    return {"status": "alive", "service": "veritas-ai-processing", "timestamp": utc_now_iso()}


@app.get("/health/ready")
async def health_ready() -> dict[str, Any]:
    settings = execute_action("get_litellm_settings").get("data")
    return {"status": "ready", "service": "veritas-ai-processing", "litellm": get_litellm_status(settings)}


@app.post("/internal/v1/ai/follow-ups")
async def ai_followups(payload: dict[str, Any]) -> dict[str, Any]:
    settings = execute_action("get_litellm_settings").get("data")
    try:
        return generate_ai_followups(payload, settings)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
