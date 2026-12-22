"""Veritas Architecture 4.0 — Public Intake BFF (FastAPI, /api/public/v1)."""

from __future__ import annotations

import json
import os
from typing import Any

import httpx  # type: ignore[import-not-found]
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse

from veritas_contracts import PROBLEM_MEDIA_TYPE, build_problem, utc_now_iso
from veritas_security import IdempotencyStore, SlidingWindowRateLimiter

CORE_URL = os.environ.get("CORE_BUSINESS_URL", "http://core-business:8001")
AI_URL = os.environ.get("AI_PROCESSING_URL", "http://ai-processing:8004")

app = FastAPI(title="Veritas Public Intake BFF", version="4.0.0")
_submit_idem = IdempotencyStore(ttl_seconds=900, max_entries=500)
_submit_limiter = SlidingWindowRateLimiter(max_requests=15, window_seconds=60)


@app.exception_handler(HTTPException)
async def problem_handler(request: Request, exc: HTTPException) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        media_type=PROBLEM_MEDIA_TYPE,
        content=build_problem(exc.status_code, str(exc.detail), instance=request.url.path),
    )


@app.get("/health/live")
async def live() -> dict[str, Any]:
    return {"status": "alive", "service": "veritas-public-bff", "timestamp": utc_now_iso()}


@app.get("/api/public/v1/intake/config")
async def public_config() -> dict[str, Any]:
    async with httpx.AsyncClient(timeout=8.0) as client:
        resp = await client.get(f"{CORE_URL}/internal/v1/intake/config")
    if resp.status_code != 200:
        raise HTTPException(status_code=resp.status_code, detail="Unable to load intake configuration.")
    data = resp.json()
    data["contractVersion"] = "v1"
    return data


@app.post("/api/public/v1/intake/follow-ups")
async def public_followups(body: dict[str, Any]) -> dict[str, Any]:
    async with httpx.AsyncClient(timeout=15.0) as client:
        val = await client.post(f"{CORE_URL}/internal/v1/intake/validate-followups", json=body)
        if val.status_code != 200:
            raise HTTPException(status_code=val.status_code, detail=val.text)
        ai_resp = await client.post(f"{AI_URL}/internal/v1/ai/follow-ups", json=val.json()["validated"])
    if ai_resp.status_code != 200:
        raise HTTPException(status_code=ai_resp.status_code, detail="AI follow-up service unavailable.")
    data = ai_resp.json()
    data["contractVersion"] = "v1"
    return data


@app.post("/api/public/v1/intake/requests", status_code=201)
async def public_submit(
    request: Request,
    body: dict[str, Any],
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
) -> JSONResponse:
    client_ip = request.client.host if request.client else "unknown"
    ok, retry_after = _submit_limiter.check(client_ip)
    if not ok:
        raise HTTPException(status_code=429, detail=f"Rate limit exceeded. Retry after {retry_after}s.")
    body_text = json.dumps(body, sort_keys=True)
    norm_key = _submit_idem.normalize_key(idempotency_key) if idempotency_key is not None else None
    if idempotency_key is not None and not norm_key:
        raise HTTPException(status_code=400, detail="Invalid Idempotency-Key format.")
    if norm_key:
        hit = _submit_idem.check(norm_key, body_text)
        if hit.get("hit"):
            if hit.get("conflict"):
                raise HTTPException(status_code=409, detail="Idempotency-Key conflict.")
            return JSONResponse(status_code=200, content=hit["response"], headers={"X-Idempotency-Replayed": "true"})

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(f"{CORE_URL}/internal/v1/intake/requests", json=body)
    if resp.status_code >= 400:
        raise HTTPException(status_code=resp.status_code, detail=resp.json().get("detail", "Submission failed."))
    data = resp.json()
    data["contractVersion"] = "v1"
    if norm_key:
        _submit_idem.save(norm_key, body_text, 201, data)
    return JSONResponse(status_code=201, content=data, headers={"X-Veritas-Boundary": "public-bff-v1"})
