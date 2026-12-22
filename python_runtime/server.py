"""Veritas Architecture 4.0 — Executable Python 3.11+ HTTP Runtime (Zero External Dependencies).

Executes all migrated Python domain packages directly in-process (zero Node.js
subprocess spawning) over Python stdlib `ThreadingHTTPServer`, providing:
- Full API contract parity with Node.js/Express during Strangler Fig verification
- Direct SQLite WAL access via `veritas_db` (or PostgreSQL in container deployments)
- RFC 9457 Problem Details, W3C `traceparent`, `X-Correlation-Id`, Prometheus RED `/metrics`
- Full Zero Trust enterprise auth (`scrypt` compatible with existing hashes) + RBAC
- Strictly isolated Veritas Experience Lab (`/api/demo/v1/*`) with token rotation
- Production static `dist/` SPA serving with zero Node.js runtime dependency

NOTE: Production multi-service deployments run the FastAPI apps under Uvicorn +
PostgreSQL/pgvector + Redis + RabbitMQ + Celery (see `infrastructure/docker/docker-compose.yml`).
"""

from __future__ import annotations

import json
import mimetypes
import os
import re
import signal
import sys
import threading
import time
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

ROOT_DIR = Path(__file__).resolve().parents[1]
DIST_DIR = ROOT_DIR / "dist"

for p in (
    ROOT_DIR / "packages" / "python" / "contracts",
    ROOT_DIR / "packages" / "python" / "security",
    ROOT_DIR / "packages" / "python" / "telemetry",
    ROOT_DIR / "packages" / "python" / "common",
    ROOT_DIR / "packages" / "python" / "database",
    ROOT_DIR / "demo",
    ROOT_DIR / "services" / "ai-processing",
    ROOT_DIR / "services" / "integration-ingestion",
    ROOT_DIR / "services" / "application-intelligence",
):
    sp = str(p)
    if sp not in sys.path:
        sys.path.insert(0, sp)

from app.connector import connector_registry  # type: ignore[import-not-found]  # noqa: E402
from app.engine import get_embedding_provider_status, get_production_adapters_status  # type: ignore[import-not-found]  # noqa: E402
from app.litellm_adapter import generate_ai_followups, get_litellm_status  # type: ignore[import-not-found]  # noqa: E402
from veritas_common import (  # noqa: E402
    clean_string,
    validate_public_followups_request,
    validate_public_intake_submission,
)
from veritas_contracts import (  # noqa: E402
    INTERNAL_ROLES,
    PROBLEM_MEDIA_TYPE,
    DomainEvents,
    build_event_envelope,
    build_problem,
    utc_now_iso,
)
from veritas_db import DatabaseError, active_engine, execute_action, state_scope  # noqa: E402
from veritas_demo import DATASET_PROFILES, PERSONAS, SCENARIOS, demo_store  # noqa: E402
from veritas_security import (  # noqa: E402
    IdempotencyStore,
    SlidingWindowRateLimiter,
    compute_session_expiry_iso,
    extract_bearer_token,
    generate_session_token,
    get_env_admin_passcode,
    hash_password,
    hash_session_token,
    is_demo_mode,
    is_demo_token,
    is_source_authorization_configured,
    sanitize_headers,
    security_response_headers,
    validate_password_input,
    verify_password,
    verify_secret_constant_time,
)
from veritas_telemetry import (  # noqa: E402
    log_structured,
    metrics_registry,
    parse_or_create_trace_context,
    resolve_correlation_id,
)

MAX_PUBLIC_BODY = 128 * 1024
MAX_DEFAULT_BODY = 1024 * 1024
_STARTUP_COMPLETE = False

_submit_idempotency = IdempotencyStore(ttl_seconds=900, max_entries=500)
_config_limiter = SlidingWindowRateLimiter(max_requests=120, window_seconds=60)
_followup_limiter = SlidingWindowRateLimiter(max_requests=30, window_seconds=60)
_submit_limiter = SlidingWindowRateLimiter(max_requests=20, window_seconds=60)
_login_limiter = SlidingWindowRateLimiter(max_requests=15, window_seconds=60)


class VeritasRequestHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "VeritasPython/4.0"
    sys_version = ""

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        # Suppress default stderr logs; we emit structured JSON logs cleanly.
        return

    def _client_key(self) -> str:
        return self.client_address[0] if self.client_address else "unknown"

    def _init_request_context(self) -> tuple[dict[str, str], str, float]:
        t0 = time.perf_counter()
        raw_headers = {k.lower(): v for k, v in self.headers.items()}
        safe_headers = sanitize_headers(raw_headers)
        trace_ctx = parse_or_create_trace_context(safe_headers.get("traceparent"))
        corr_id = resolve_correlation_id(safe_headers.get("x-correlation-id"))
        self._trace_ctx = trace_ctx
        self._corr_id = corr_id
        self._safe_headers = safe_headers
        self._body_consumed = False
        return trace_ctx, corr_id, t0

    def _drain_body(self) -> None:
        if getattr(self, "_body_consumed", False):
            return
        try:
            length = int(self.headers.get("Content-Length") or "0")
        except ValueError:
            length = 0
        if 0 < length <= MAX_DEFAULT_BODY:
            self.rfile.read(length)
        self._body_consumed = True

    def _write_headers(self, status: int, content_type: str, length: int, extra: dict[str, str] | None = None) -> None:
        if status >= 400:
            self._drain_body()
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(length))
        self.send_header("traceparent", self._trace_ctx["traceparent"])
        self.send_header("X-Correlation-Id", self._corr_id)
        for k, v in security_response_headers().items():
            self.send_header(k, v)
        if extra:
            for k, v in extra.items():
                self.send_header(k, v)
        self.send_header("Connection", "close")
        self.end_headers()

    def _send_json(self, status: int, payload: Any, extra: dict[str, str] | None = None, *, content_type: str = "application/json; charset=utf-8") -> None:
        body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        self._write_headers(status, content_type, len(body), extra)
        self.wfile.write(body)
        self._last_status = status

    def _send_problem(self, status: int, detail: str, *, title: str | None = None, extra: dict[str, str] | None = None) -> None:
        problem = build_problem(
            status,
            detail,
            title=title,
            instance=urlparse(self.path).path,
            correlation_id=self._corr_id,
            trace_id=self._trace_ctx["traceId"],
        )
        self._send_json(status, problem, extra, content_type=PROBLEM_MEDIA_TYPE)

    def _send_text(self, status: int, text: str, content_type: str = "text/plain; charset=utf-8") -> None:
        body = text.encode("utf-8")
        self._write_headers(status, content_type, len(body), {"Cache-Control": "no-store"})
        self.wfile.write(body)
        self._last_status = status

    def _read_json(self, max_bytes: int = MAX_DEFAULT_BODY) -> tuple[bool, Any, str]:
        try:
            length = int(self.headers.get("Content-Length") or "0")
        except ValueError:
            return False, None, "Invalid Content-Length header."
        if length < 0 or length > max_bytes:
            self._send_problem(413, f"Request body exceeds limit of {max_bytes} bytes.")
            return False, None, "__sent__"
        if length == 0:
            self._body_consumed = True
            return True, {}, "{}"
        raw = self.rfile.read(length)
        self._body_consumed = True
        try:
            text = raw.decode("utf-8")
            parsed = json.loads(text)
            if not isinstance(parsed, dict):
                return False, None, "JSON request body must be an object."
            return True, parsed, text
        except (UnicodeDecodeError, json.JSONDecodeError):
            return False, None, "Malformed JSON payload."

    def _resolve_enterprise_session(self) -> tuple[dict[str, Any], str] | None:
        token = extract_bearer_token(self._safe_headers.get("authorization"))
        if not token or is_demo_token(token):
            return None
        token_hash = hash_session_token(token)
        res = execute_action("get_session_user", {"tokenHash": token_hash})
        data = res.get("data") or {}
        user = data.get("user")
        if not user or user.get("role") not in INTERNAL_ROLES:
            return None
        return data, token_hash

    def _resolve_demo_session(self) -> tuple[dict[str, Any], dict[str, Any], str] | None:
        token = extract_bearer_token(self._safe_headers.get("authorization"))
        if not token or not is_demo_token(token):
            return None
        resolved = demo_store.resolve_session(token)
        if not resolved:
            return None
        return resolved[0], resolved[1], token

    def _serve_static(self, path: str) -> None:
        if not DIST_DIR.exists():
            self._send_problem(404, "Endpoint not found.")
            return
        rel = path.lstrip("/") or "index.html"
        target = (DIST_DIR / rel).resolve()
        dist_root = DIST_DIR.resolve()
        if not str(target).startswith(str(dist_root) + os.sep) and target != dist_root:
            self._send_problem(403, "Forbidden path.")
            return
        if not target.is_file():
            target = dist_root / "index.html"
        if not target.is_file():
            self._send_problem(404, "Asset not found.")
            return
        mime, _ = mimetypes.guess_type(str(target))
        content = target.read_bytes()
        self._write_headers(200, mime or "application/octet-stream", len(content))
        self.wfile.write(content)
        self._last_status = 200

    def _dispatch(self, method: str) -> None:
        _, _, t0 = self._init_request_context()
        self._last_status = 500
        parsed_url = urlparse(self.path)
        path = parsed_url.path.rstrip("/") or "/"
        query = parse_qs(parsed_url.query)

        try:
            # --- Observability & Probes ---
            if method == "GET" and path == "/health/live":
                self._send_json(
                    200,
                    {
                        "status": "alive",
                        "service": os.environ.get("VERITAS_SERVICE_NAME", "veritas-python-core"),
                        "runtime": "python-3.11",
                        "timestamp": utc_now_iso(),
                    },
                    {"Cache-Control": "no-store"},
                )
                return
            if method == "GET" and path == "/health/startup":
                if not _STARTUP_COMPLETE:
                    self._send_json(503, {"status": "starting", "timestamp": utc_now_iso()})
                else:
                    self._send_json(200, {"status": "started", "timestamp": utc_now_iso()})
                return
            if method == "GET" and path == "/health/ready":
                execute_action("get_public_intake_config")
                self._send_json(
                    200,
                    {
                        "status": "ready",
                        "runtime": "python-3.11",
                        "checks": {"persistence": "ok"},
                        "timestamp": utc_now_iso(),
                    },
                    {"Cache-Control": "no-store"},
                )
                return
            if method == "GET" and path == "/metrics":
                req_token = os.environ.get("VERITAS_METRICS_TOKEN", "")
                if req_token:
                    provided = extract_bearer_token(self._safe_headers.get("authorization")) or ""
                    if not verify_secret_constant_time(provided, req_token):
                        self._send_problem(401, "Valid metrics scrape token is required.")
                        return
                self._send_text(
                    200,
                    metrics_registry.to_prometheus_text(),
                    "text/plain; version=0.0.4; charset=utf-8",
                )
                return

            # --- Public Intake (v1 BFF + Legacy) ---
            if method == "GET" and path in {"/api/public/v1/intake/config", "/api/public/intake/config"}:
                ok, retry = _config_limiter.check(self._client_key())
                if not ok:
                    self._send_problem(429, f"Too many requests. Retry after {retry}s.", extra={"Retry-After": str(retry)})
                    return
                cfg = execute_action("get_public_intake_config")["data"]
                llm = execute_action("get_litellm_settings")["data"]
                ai_full = get_litellm_status(llm)
                body: dict[str, Any] = {
                    "settings": cfg["settings"],
                    "tracks": cfg.get("tracks", []),
                    "questions": cfg["questions"],
                    "aiStatus": {
                        "enabled": ai_full["enabled"],
                        "mode": ai_full["mode"],
                        "configured": ai_full["configured"],
                        "mockFallbackEnabled": ai_full["mockFallbackEnabled"],
                        "maxQuestions": ai_full["maxQuestions"],
                    },
                    "demoMode": is_demo_mode(),
                }
                extra = {"Cache-Control": "no-store"}
                if path.startswith("/api/public/v1"):
                    body["contractVersion"] = "v1"
                    extra["X-Veritas-Boundary"] = "public-bff-v1"
                self._send_json(200, body, extra)
                return

            if method == "POST" and path in {"/api/public/v1/intake/follow-ups", "/api/public/intake/follow-ups"}:
                ok, retry = _followup_limiter.check(self._client_key())
                if not ok:
                    self._send_problem(429, f"Too many requests. Retry after {retry}s.", extra={"Retry-After": str(retry)})
                    return
                good, body_obj, err = self._read_json(MAX_PUBLIC_BODY)
                if not good:
                    if err != "__sent__":
                        self._send_problem(400, err)
                    return
                cfg = execute_action("get_public_intake_config")["data"]
                llm = execute_action("get_litellm_settings")["data"]
                v_ok, v_code, v_res = validate_public_followups_request(
                    body_obj, cfg["settings"], cfg["questions"], cfg.get("tracks", [])
                )
                if not v_ok:
                    self._send_problem(v_code, str(v_res))
                    return
                try:
                    ai_res = generate_ai_followups(v_res, llm)  # type: ignore[arg-type]
                except RuntimeError:
                    self._send_problem(503, "AI follow-up suggestions are currently unavailable.")
                    return
                if path.startswith("/api/public/v1"):
                    ai_res["contractVersion"] = "v1"
                self._send_json(200, ai_res, {"X-Veritas-Boundary": "public-bff-v1"})
                return

            if method == "POST" and path in {"/api/public/v1/intake/requests", "/api/public/intake/requests"}:
                ok, retry = _submit_limiter.check(self._client_key())
                if not ok:
                    self._send_problem(429, f"Too many requests. Retry after {retry}s.", extra={"Retry-After": str(retry)})
                    return
                good, body_obj, body_text = self._read_json(MAX_PUBLIC_BODY)
                if not good:
                    if body_text != "__sent__":
                        self._send_problem(400, body_text)
                    return
                raw_idem = self._safe_headers.get("idempotency-key")
                idem_key = None
                if raw_idem is not None:
                    idem_key = _submit_idempotency.normalize_key(raw_idem)
                    if not idem_key:
                        self._send_problem(400, "Invalid Idempotency-Key format.")
                        return
                    hit = _submit_idempotency.check(idem_key, body_text)
                    if hit.get("hit"):
                        if hit.get("conflict"):
                            self._send_problem(409, "Idempotency-Key conflict with different payload.")
                            return
                        self._send_json(200, hit["response"], {"X-Idempotency-Replayed": "true", "X-Veritas-Boundary": "public-bff-v1"})
                        return
                cfg = execute_action("get_public_intake_config")["data"]
                v_ok, v_code, v_res = validate_public_intake_submission(
                    body_obj, cfg["settings"], cfg["questions"], cfg.get("tracks", [])
                )
                if not v_ok or not isinstance(v_res, dict):
                    self._send_problem(v_code, str(v_res))
                    return
                created = execute_action("create_public_request", v_res)
                env = build_event_envelope(
                    DomainEvents.INTAKE_SUBMITTED,
                    "request",
                    created["createdId"],
                    "veritas-python-public-bff",
                    {"category": v_res["category"], "priority": v_res["priority"]},
                    correlation_id=self._corr_id,
                    trace_id=self._trace_ctx["traceId"],
                    idempotency_key=idem_key,
                )
                log_structured("info", "domain_event_emitted", {"eventId": env["eventId"], "eventType": env["eventType"]})
                resp_payload: dict[str, Any] = {
                    "createdId": created["createdId"],
                    "submittedAt": created["createdAt"],
                    "category": v_res["category"],
                    "status": "submitted",
                    "correlationId": self._corr_id,
                    "trackingNote": (
                        "Save this reference ID for your records. Because intake submission does not require an account, "
                        "status updates and follow-up changes are handled directly with the Internal Testing Reviewer team."
                    ),
                }
                if path.startswith("/api/public/v1"):
                    resp_payload["contractVersion"] = "v1"
                if idem_key:
                    _submit_idempotency.save(idem_key, body_text, 201, resp_payload)
                self._send_json(201, resp_payload, {"X-Veritas-Boundary": "public-bff-v1"})
                return

            # --- Health & Auth ---
            if method == "GET" and path == "/api/health":
                execute_action("get_auth_bootstrap_status")
                self._send_json(200, {"ok": True, "engine": f"python+{active_engine()}", "demoMode": is_demo_mode()})
                return

            if method == "GET" and path == "/api/auth/status":
                session_pair = self._resolve_enterprise_session()
                boot = execute_action("get_auth_bootstrap_status")["data"]
                has_claimed = bool(boot.get("hasClaimedAdmin"))
                env_pw = bool(get_env_admin_passcode())
                needs_claim = (not env_pw) and (not has_claimed)
                user = session_pair[0]["user"] if session_pair else None
                expires = session_pair[0].get("expiresAt") if session_pair else None
                self._send_json(
                    200,
                    {
                        "authenticated": bool(user),
                        "user": user,
                        "expiresAt": expires,
                        "needsAdminClaim": needs_claim,
                        "primaryAdminEmail": (boot.get("primaryAdmin") or {}).get("email") if needs_claim else None,
                        "sessionAuthConfigured": True,
                        "externalIdpConfigured": False,
                        "sourceAuthorizationConfigured": is_source_authorization_configured(),
                        "envPasscodeConfigured": env_pw,
                        "demoMode": is_demo_mode(),
                    },
                )
                return

            if method == "POST" and path == "/api/auth/login":
                ok, retry = _login_limiter.check(self._client_key())
                if not ok:
                    self._send_problem(429, f"Too many login attempts. Retry after {retry}s.", extra={"Retry-After": str(retry)})
                    return
                good, body_obj, err = self._read_json()
                if not good:
                    if err != "__sent__":
                        self._send_problem(400, err)
                    return
                email = clean_string(body_obj.get("email"), 160).lower()
                pw = str(body_obj.get("password") or "")
                if not email or not pw:
                    self._send_problem(400, "Email and password are required.")
                    return
                entry = execute_action("get_user_by_email", {"email": email}).get("data") or {}
                user = entry.get("user")
                if not user or not user.get("active") or user.get("role") not in INTERNAL_ROLES:
                    self._send_problem(401, "Invalid email or password.")
                    return
                env_pw = get_env_admin_passcode()
                verified = False
                if user.get("role") == "admin" and env_pw:
                    verified = verify_secret_constant_time(pw, env_pw)
                elif entry.get("credential"):
                    cred = entry["credential"]
                    verified = verify_password(pw, cred["passwordHash"], cred["salt"])
                if not verified:
                    self._send_problem(401, "Invalid email or password.")
                    return
                token = generate_session_token()
                expires = compute_session_expiry_iso(12)
                execute_action("create_session", {"tokenHash": hash_session_token(token), "userId": user["id"], "expiresAt": expires})
                self._send_json(200, {"token": token, "user": user, "expiresAt": expires})
                return

            if method == "POST" and path == "/api/auth/logout":
                tok = extract_bearer_token(self._safe_headers.get("authorization"))
                if tok and not is_demo_token(tok):
                    execute_action("delete_session", {"tokenHash": hash_session_token(tok)})
                self._send_json(200, {"ok": True})
                return

            if method == "POST" and path == "/api/auth/claim-admin":
                if get_env_admin_passcode():
                    self._send_problem(403, "First-run admin claim is disabled because VERITAS_ADMIN_PASSCODE is configured.")
                    return
                good, body_obj, err = self._read_json()
                if not good:
                    if err != "__sent__":
                        self._send_problem(400, err)
                    return
                pw_ok, pw_val = validate_password_input(body_obj.get("password"))
                if not pw_ok:
                    self._send_problem(400, pw_val)
                    return
                salt, pw_hash = hash_password(pw_val)
                admin_user = execute_action("claim_admin_password", {"passwordHash": pw_hash, "salt": salt})["data"]
                token = generate_session_token()
                expires = compute_session_expiry_iso(12)
                execute_action("create_session", {"tokenHash": hash_session_token(token), "userId": admin_user["id"], "expiresAt": expires})
                self._send_json(201, {"token": token, "user": admin_user, "expiresAt": expires})
                return

            # --- Experience Lab Demo BFF (/api/demo/v1/*) ---
            if path.startswith("/api/demo/v1"):
                self._handle_demo_bff(method, path)
                return

            # --- Internal BFF (/api/internal/v1/*) & Protected Legacy Portal ---
            if path.startswith("/api/internal/v1/") or path == "/api/portal":
                session_pair = self._resolve_enterprise_session()
                if not session_pair:
                    self._send_problem(401, "Authentication required. Please sign in.")
                    return
                user = session_pair[0]["user"]
                if path == "/api/portal" and method == "GET":
                    data = execute_action("get_state", state_scope(user, demo_mode=is_demo_mode()))["data"]
                    self._send_json(200, data)
                    return
                if path == "/api/internal/v1/workspace/summary" and method == "GET":
                    st = execute_action("get_state", state_scope(user, demo_mode=is_demo_mode()))["data"]
                    reqs = st.get("requests") or []
                    by_status: dict[str, int] = {}
                    by_track: dict[str, int] = {}
                    by_priority: dict[str, int] = {}
                    for r in reqs:
                        by_status[r["status"]] = by_status.get(r["status"], 0) + 1
                        by_track[r["category"]] = by_track.get(r["category"], 0) + 1
                        by_priority[r["priority"]] = by_priority.get(r["priority"], 0) + 1
                    self._send_json(
                        200,
                        {
                            "contractVersion": "v1",
                            "role": user["role"],
                            "demoMode": is_demo_mode(),
                            "counts": {
                                "totalRequests": len(reqs),
                                "activeTracks": sum(1 for t in (st.get("tracks") or []) if t.get("enabled") is not False),
                                "questionsConfigured": len(st.get("questions") or []),
                            },
                            "breakdown": {"byStatus": by_status, "byTrack": by_track, "byPriority": by_priority},
                            "generatedAt": utc_now_iso(),
                        },
                        {"Cache-Control": "no-store", "X-Veritas-Boundary": "internal-bff-v1"},
                    )
                    return
                if path == "/api/internal/v1/intelligence/overview" and method == "GET":
                    apps = execute_action(
                        "intel_list_applications",
                        {"demoMode": is_demo_mode(), "viewerRole": user["role"], "viewerId": user["id"], "search": ""},
                    ).get("data") or []
                    jobs = execute_action("intel_list_jobs", {"limit": 25}).get("data") or []
                    job_counts: dict[str, int] = {}
                    for j in jobs:
                        job_counts[j["status"]] = job_counts.get(j["status"], 0) + 1
                    self._send_json(
                        200,
                        {
                            "contractVersion": "v1",
                            "applicationCount": len(apps),
                            "recentJobsCount": len(jobs),
                            "jobStatusBreakdown": job_counts,
                            "sourceAuthorizationConfigured": is_source_authorization_configured(),
                            "embeddings": get_embedding_provider_status(),
                            "storageAdapters": get_production_adapters_status(),
                            "circuits": connector_registry.snapshot(),
                            "generatedAt": utc_now_iso(),
                        },
                        {"Cache-Control": "no-store", "X-Veritas-Boundary": "internal-bff-v1"},
                    )
                    return
                if path == "/api/internal/v1/architecture/topology" and method == "GET":
                    if user["role"] not in {"admin", "reviewer"}:
                        self._send_problem(403, "Access denied. Required role: admin or reviewer.")
                        return
                    self._send_json(
                        200,
                        {
                            "contractVersion": "v1",
                            "architectureGeneration": "4.0-python-native",
                            "deploymentMode": "python-inprocess-preview-and-fastapi-microservices",
                            "activeBoundaries": [
                                {"name": "public-intake-bff", "prefix": "/api/public/v1", "auth": "public-rate-limited"},
                                {"name": "internal-ops-bff", "prefix": "/api/internal/v1", "auth": "session-bearer-rbac"},
                                {"name": "experience-lab-bff", "prefix": "/api/demo/v1", "auth": "isolated-demo-vlab"},
                                {"name": "observability-probes", "prefix": "/health/*", "auth": "probe-safe"},
                            ],
                            "persistence": {
                                "activeEngine": active_engine(),
                                "targetEngine": "postgresql-pgvector-domain-schemas",
                                "outboxPattern": "enabled-in-schema",
                            },
                            "observability": {
                                "traceContext": "w3c-traceparent",
                                "correlationHeader": "X-Correlation-Id",
                                "errorFormat": "rfc-9457-problem-json",
                                "metrics": metrics_registry.snapshot(),
                            },
                        },
                        {"Cache-Control": "no-store", "X-Veritas-Boundary": "internal-bff-v1"},
                    )
                    return

            # --- Catch-all API 404 vs Static SPA ---
            if path.startswith("/api/"):
                session_pair = self._resolve_enterprise_session()
                if not session_pair:
                    self._send_problem(401, "Authentication required. Please sign in.")
                    return
                self._send_problem(404, f"Route not migrated in stdlib preview runtime: {method} {path}")
                return

            if method == "GET":
                self._serve_static(path)
                return

            self._send_problem(405, "Method not allowed.")
        except DatabaseError as db_err:
            self._send_problem(db_err.status_code, str(db_err))
        except Exception:
            self._send_problem(500, "An internal server error occurred.")
        finally:
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            metrics_registry.record_http(method, path, self._last_status, elapsed_ms)

    def _handle_demo_bff(self, method: str, path: str) -> None:
        if method == "GET" and path == "/api/demo/v1/catalog":
            self._send_json(
                200,
                {
                    "personas": PERSONAS,
                    "scenarios": SCENARIOS,
                    "datasetProfiles": [{"id": k, "requestCount": v} for k, v in DATASET_PROFILES.items()],
                    "stats": demo_store.stats(),
                    "label": "DEMO ENVIRONMENT — Synthetic Data",
                },
            )
            return
        if method == "POST" and path == "/api/demo/v1/session":
            good, body_obj, err = self._read_json()
            if not good:
                if err != "__sent__":
                    self._send_problem(400, err)
                return
            cfg = execute_action("get_public_intake_config")["data"]
            session = demo_store.create_session(
                persona_id=clean_string(body_obj.get("personaId") or "reviewer", 32),
                scenario_id=clean_string(body_obj.get("scenarioId") or "healthy", 48),
                profile_id=clean_string(body_obj.get("profileId") or "standard", 32),
                template_config=cfg,
            )
            self._send_json(201, session, {"X-Veritas-Boundary": "demo-bff-v1"})
            return

        demo_pair = self._resolve_demo_session()
        if not demo_pair:
            self._send_problem(401, "Valid Experience Lab demo token is required.")
            return
        sb, user, token = demo_pair

        if method == "POST" and path == "/api/demo/v1/session/persona":
            good, body_obj, err = self._read_json()
            if not good:
                if err != "__sent__":
                    self._send_problem(400, err)
                return
            switched = demo_store.switch_persona(token, clean_string(body_obj.get("personaId"), 32))
            if not switched:
                self._send_problem(400, "Invalid persona selection.")
                return
            self._send_json(200, switched)
            return
        if method == "POST" and path == "/api/demo/v1/session/scenario":
            good, body_obj, err = self._read_json()
            if not good:
                if err != "__sent__":
                    self._send_problem(400, err)
                return
            switched = demo_store.switch_scenario(token, clean_string(body_obj.get("scenarioId"), 48))
            if not switched:
                self._send_problem(400, "Invalid scenario selection.")
                return
            self._send_json(200, switched)
            return
        if method == "POST" and path == "/api/demo/v1/session/reset":
            res = demo_store.reset_sandbox(token)
            self._send_json(200, res)
            return
        if method == "POST" and path == "/api/demo/v1/session/clock/advance":
            good, body_obj, err = self._read_json()
            if not good:
                if err != "__sent__":
                    self._send_problem(400, err)
                return
            res = demo_store.advance_clock(token, int(body_obj.get("days") or 1))
            self._send_json(200, res)
            return
        if method == "POST" and path == "/api/demo/v1/session/logout":
            demo_store.destroy_session(token)
            self._send_json(200, {"ok": True})
            return
        if method == "GET" and path == "/api/demo/v1/intake/config":
            cfg = sb["dataset"].get("templateConfig") or execute_action("get_public_intake_config")["data"]
            self._send_json(200, {**cfg, "demoMode": True, "label": "DEMO ENVIRONMENT — Synthetic Data"})
            return
        if method == "POST" and path == "/api/demo/v1/intake/follow-ups":
            good, body_obj, err = self._read_json(MAX_PUBLIC_BODY)
            if not good:
                if err != "__sent__":
                    self._send_problem(400, err)
                return
            self._send_json(200, generate_ai_followups(body_obj, None, demo_mode=True))
            return
        if method == "POST" and path == "/api/demo/v1/intake/requests":
            good, body_obj, err = self._read_json(MAX_PUBLIC_BODY)
            if not good:
                if err != "__sent__":
                    self._send_problem(400, err)
                return
            cfg = sb["dataset"].get("templateConfig") or execute_action("get_public_intake_config")["data"]
            v_ok, v_code, v_res = validate_public_intake_submission(
                body_obj, cfg["settings"], cfg["questions"], cfg.get("tracks", [])
            )
            if not v_ok or not isinstance(v_res, dict):
                self._send_problem(v_code, str(v_res))
                return
            rec = demo_store.submit_request(sb, v_res)
            self._send_json(201, {"createdId": rec["id"], "submittedAt": rec["createdAt"], "status": "submitted", "demo": True})
            return
        if method == "GET" and path == "/api/demo/v1/portal":
            ds = sb["dataset"]
            self._send_json(
                200,
                {
                    "user": user,
                    "requests": ds["requests"],
                    "applications": ds["applications"],
                    "documents": demo_store.list_documents_for_role(sb, user["role"]),
                    "users": ds["users"],
                    "jobs": ds["jobs"],
                    "scenarioId": ds["scenarioId"],
                    "demo": True,
                },
            )
            return
        if method == "GET" and path == "/api/demo/v1/documents":
            self._send_json(200, {"documents": demo_store.list_documents_for_role(sb, user["role"])})
            return
        if method == "GET" and path == "/api/demo/v1/admin/intelligence/settings":
            if user["role"] != "admin":
                self._send_problem(403, "Demo administrator role required.")
                return
            self._send_json(200, {"pipelineEnabled": True, "mode": "simulated", "externalWriteBlocked": True})
            return
        if method == "POST" and path == "/api/demo/v1/mcp/connections":
            self._send_problem(403, "Adding external endpoints or credentials is disabled in Veritas Experience Lab.")
            return
        self._send_problem(404, f"Unknown demo endpoint: {method} {path}")

    def do_GET(self) -> None:  # noqa: N802
        self._dispatch("GET")

    def do_POST(self) -> None:  # noqa: N802
        self._dispatch("POST")

    def do_PATCH(self) -> None:  # noqa: N802
        self._dispatch("PATCH")

    def do_DELETE(self) -> None:  # noqa: N802
        self._dispatch("DELETE")


def create_server(host: str = "0.0.0.0", port: int = 8000) -> ThreadingHTTPServer:
    global _STARTUP_COMPLETE
    execute_action("get_state", {"demoMode": is_demo_mode()})
    _STARTUP_COMPLETE = True
    return ThreadingHTTPServer((host, port), VeritasRequestHandler)


def main() -> int:
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8000"))
    server = create_server(host, port)
    stop_event = threading.Event()

    def _shutdown(_signum: int, _frame: Any) -> None:
        stop_event.set()
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, _shutdown)
    signal.signal(signal.SIGINT, _shutdown)
    log_structured("info", "veritas_python_server_started", {"host": host, "port": port, "engine": active_engine()})
    try:
        server.serve_forever()
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
