"""Veritas Architecture 4.0 — Core Business Service (FastAPI).

Owns: public intake, questionnaire configuration, testing tracks, branching,
request lifecycle, assignments, users/roles, auth sessions, and business audit events.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from veritas_common import (
    RuntimeSettings,
    validate_public_followups_request,
    validate_public_intake_submission,
)
from veritas_contracts import (
    PROBLEM_MEDIA_TYPE,
    DomainEvents,
    build_event_envelope,
    build_problem,
    utc_now_iso,
)
from veritas_db import execute_action, state_scope
from veritas_security import (
    extract_bearer_token,
    hash_session_token,
    is_demo_mode,
    is_demo_token,
    security_response_headers,
)
from veritas_telemetry import log_structured, metrics_registry, parse_or_create_trace_context

settings = RuntimeSettings.from_env("veritas-core-business")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    log_structured("info", "service_startup", {"service": settings.service_name, "version": "4.0.0"})
    yield
    log_structured("info", "service_shutdown", {"service": settings.service_name})


app = FastAPI(
    title="Veritas Core Business Service",
    version="4.0.0",
    docs_url="/docs",
    lifespan=lifespan,
)


@app.middleware("http")
async def zero_trust_and_trace(request: Request, call_next: Any) -> Any:
    ctx = parse_or_create_trace_context(request.headers.get("traceparent"))
    response = await call_next(request)
    response.headers["traceparent"] = ctx["traceparent"]
    for k, v in security_response_headers().items():
        response.headers[k] = v
    return response


@app.exception_handler(HTTPException)
async def rfc9457_handler(request: Request, exc: HTTPException) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        media_type=PROBLEM_MEDIA_TYPE,
        content=build_problem(exc.status_code, str(exc.detail), instance=request.url.path),
    )


def require_auth(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    token = extract_bearer_token(authorization)
    if not token or is_demo_token(token):
        raise HTTPException(status_code=401, detail="Authentication required.")
    res = execute_action("get_session_user", {"tokenHash": hash_session_token(token)})
    user = (res.get("data") or {}).get("user")
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired session.")
    return user


class PublicIntakePayload(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    applicationName: str = Field(min_length=1, max_length=140)
    businessUnit: str = Field(min_length=1, max_length=120)
    category: str = Field(min_length=1, max_length=32)
    priority: str = Field(min_length=1, max_length=32)
    targetReleaseDate: str = Field(min_length=10, max_length=10)
    environment: str = Field(min_length=1, max_length=100)
    submitterName: str = Field(min_length=1, max_length=120)
    submitterEmail: str = Field(min_length=3, max_length=160)
    answers: dict[str, Any] = Field(default_factory=dict)
    aiFollowUps: list[dict[str, Any]] = Field(default_factory=list)


@app.get("/health/live")
async def health_live() -> dict[str, Any]:
    return {"status": "alive", "service": settings.service_name, "timestamp": utc_now_iso()}


@app.get("/health/ready")
async def health_ready() -> dict[str, Any]:
    execute_action("get_public_intake_config")
    return {"status": "ready", "service": settings.service_name, "checks": {"persistence": "ok"}}


@app.get("/internal/v1/intake/config")
async def intake_config() -> dict[str, Any]:
    cfg = execute_action("get_public_intake_config")["data"]
    return {
        "settings": cfg["settings"],
        "tracks": cfg.get("tracks", []),
        "questions": cfg["questions"],
        "demoMode": is_demo_mode(),
    }


@app.post("/internal/v1/intake/validate-followups")
async def validate_followups(payload: dict[str, Any]) -> dict[str, Any]:
    cfg = execute_action("get_public_intake_config")["data"]
    ok, code, result = validate_public_followups_request(
        payload, cfg["settings"], cfg["questions"], cfg.get("tracks", [])
    )
    if not ok:
        raise HTTPException(status_code=code, detail=str(result))
    return {"validated": result}


@app.post("/internal/v1/intake/requests", status_code=201)
async def create_intake_request(payload: PublicIntakePayload) -> dict[str, Any]:
    cfg = execute_action("get_public_intake_config")["data"]
    ok, code, result = validate_public_intake_submission(
        payload.model_dump(), cfg["settings"], cfg["questions"], cfg.get("tracks", [])
    )
    if not ok or not isinstance(result, dict):
        raise HTTPException(status_code=code, detail=str(result))
    created = execute_action("create_public_request", result)
    envelope = build_event_envelope(
        DomainEvents.INTAKE_SUBMITTED,
        "request",
        created["createdId"],
        settings.service_name,
        {"category": result["category"], "priority": result["priority"]},
    )
    log_structured("info", "domain_event_emitted", {"eventId": envelope["eventId"], "eventType": envelope["eventType"]})
    return {"createdId": created["createdId"], "submittedAt": created["createdAt"], "status": "submitted"}


@app.get("/internal/v1/portal")
async def portal_state(user: dict[str, Any] = Depends(require_auth)) -> dict[str, Any]:
    return execute_action("get_state", state_scope(user, demo_mode=is_demo_mode()))["data"]


@app.get("/metrics")
async def metrics() -> dict[str, Any]:
    return metrics_registry.snapshot()
