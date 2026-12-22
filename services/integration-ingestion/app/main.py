"""Veritas Architecture 4.0 — Integration & Ingestion Service (FastAPI)."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from veritas_contracts import utc_now_iso
from veritas_security import is_source_authorization_configured

from .connector import connector_registry

app = FastAPI(title="Veritas Integration & Ingestion Service", version="4.0.0")


class EndpointCheckRequest(BaseModel):
    url: str


@app.get("/health/live")
async def health_live() -> dict[str, Any]:
    return {"status": "alive", "service": "veritas-integration-ingestion", "timestamp": utc_now_iso()}


@app.get("/health/ready")
async def health_ready() -> dict[str, Any]:
    return {
        "status": "ready",
        "service": "veritas-integration-ingestion",
        "sourceAuthorizationConfigured": is_source_authorization_configured(),
        "circuits": connector_registry.snapshot(),
    }


@app.post("/internal/v1/connectors/validate-endpoint")
async def validate_endpoint(body: EndpointCheckRequest) -> dict[str, Any]:
    ok, detail = connector_registry.validate_connection_endpoint(body.url)
    if not ok:
        raise HTTPException(status_code=400, detail=detail)
    return {"valid": True, "url": detail}


@app.get("/internal/v1/connectors/circuits")
async def circuits() -> dict[str, Any]:
    return {"circuits": connector_registry.snapshot()}
