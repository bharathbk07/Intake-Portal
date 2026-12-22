"""Veritas Architecture 4.0 — Distributed Observability & Telemetry (Python-native).

Provides:
- W3C `traceparent` parsing and generation
- Correlation ID propagation
- Structured JSON logging (scrubbing sensitive fields)
- Thread-safe low-cardinality Prometheus RED metrics registry
"""

from __future__ import annotations

import json
import os
import re
import secrets
import sys
import threading
import time
from datetime import datetime, timezone
from typing import Any, Final

TRACEPARENT_RE: Final[re.Pattern[str]] = re.compile(
    r"^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$"
)
UUID_PATH_RE: Final[re.Pattern[str]] = re.compile(
    r"/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.IGNORECASE
)
REQ_ID_RE: Final[re.Pattern[str]] = re.compile(r"/(?:NFT|DEMO)-[0-9]{4}-[0-9]{3,6}", re.IGNORECASE)
GENERIC_ID_RE: Final[re.Pattern[str]] = re.compile(r"/(?:app|job|req|usr|doc|conn)_[A-Za-z0-9_-]+")
SENSITIVE_KEYS: Final[frozenset[str]] = frozenset(
    {"password", "token", "secret", "authorization", "apikey", "api_key", "credential", "cookie"}
)


def parse_or_create_trace_context(traceparent_header: str | None) -> dict[str, str]:
    raw = (traceparent_header or "").strip().lower()
    match = TRACEPARENT_RE.match(raw)
    if match and match.group(2) != "0" * 32 and match.group(3) != "0" * 16:
        trace_id = match.group(2)
        parent_span_id = match.group(3)
        flags = match.group(4)
    else:
        trace_id = secrets.token_hex(16)
        parent_span_id = ""
        flags = "01"
    span_id = secrets.token_hex(8)
    return {
        "traceId": trace_id,
        "spanId": span_id,
        "parentSpanId": parent_span_id,
        "traceparent": f"00-{trace_id}-{span_id}-{flags}",
    }


def resolve_correlation_id(header_val: str | None) -> str:
    if header_val:
        cleaned = re.sub(r"[^A-Za-z0-9._:-]", "", header_val.strip())[:128]
        if len(cleaned) >= 6:
            return cleaned
    return f"cor_{secrets.token_hex(12)}"


def normalize_route_label(path: str) -> str:
    """Keep Prometheus metric cardinality strictly bounded."""
    norm = path.split("?", 1)[0]
    norm = UUID_PATH_RE.sub("/:uuid", norm)
    norm = REQ_ID_RE.sub("/:requestId", norm)
    norm = GENERIC_ID_RE.sub("/:id", norm)
    return norm[:96] or "/"


def _scrub(data: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k, v in data.items():
        if k.lower() in SENSITIVE_KEYS:
            out[k] = "[REDACTED]"
        elif isinstance(v, dict):
            out[k] = _scrub(v)
        else:
            out[k] = v
    return out


def log_structured(level: str, event: str, fields: dict[str, Any] | None = None) -> None:
    record: dict[str, Any] = {
        "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
        "level": level,
        "service": os.environ.get("VERITAS_SERVICE_NAME", "veritas-python-core"),
        "environment": os.environ.get("VERITAS_ENV", "development"),
        "event": event,
    }
    if fields:
        record.update(_scrub(fields))
    sys.stdout.write(json.dumps(record, default=str) + "\n")
    sys.stdout.flush()


class MetricsRegistry:
    """Low-cardinality Prometheus RED metrics registry."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._started_at = time.time()
        self._http_counts: dict[tuple[str, str, int], int] = {}
        self._http_duration_sum_ms: dict[tuple[str, str], float] = {}
        self._http_duration_count: dict[tuple[str, str], int] = {}
        self._db_calls: dict[tuple[str, str], int] = {}
        self._db_duration_sum_ms: dict[str, float] = {}

    def record_http(self, method: str, path: str, status: int, duration_ms: float) -> None:
        route = normalize_route_label(path)
        m = method.upper()
        with self._lock:
            key = (m, route, status)
            self._http_counts[key] = self._http_counts.get(key, 0) + 1
            dkey = (m, route)
            self._http_duration_sum_ms[dkey] = self._http_duration_sum_ms.get(dkey, 0.0) + duration_ms
            self._http_duration_count[dkey] = self._http_duration_count.get(dkey, 0) + 1

    def record_db(self, action: str, duration_ms: float, ok: bool) -> None:
        outcome = "ok" if ok else "error"
        with self._lock:
            key = (action, outcome)
            self._db_calls[key] = self._db_calls.get(key, 0) + 1
            self._db_duration_sum_ms[action] = self._db_duration_sum_ms.get(action, 0.0) + duration_ms

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            total_requests = sum(self._http_counts.values())
            total_errors = sum(v for (_, _, s), v in self._http_counts.items() if s >= 500)
            return {
                "uptimeSeconds": int(time.time() - self._started_at),
                "totalHttpRequests": total_requests,
                "totalHttp5xx": total_errors,
                "totalDbOperations": sum(self._db_calls.values()),
            }

    def to_prometheus_text(self) -> str:
        lines: list[str] = [
            "# HELP veritas_http_requests_total Total HTTP requests handled by Veritas Python runtime.",
            "# TYPE veritas_http_requests_total counter",
        ]
        with self._lock:
            for (method, route, status), count in sorted(self._http_counts.items()):
                lines.append(
                    f'veritas_http_requests_total{{method="{method}",route="{route}",status="{status}"}} {count}'
                )
            lines.append("# HELP veritas_http_request_duration_ms_sum Cumulative HTTP latency in ms.")
            lines.append("# TYPE veritas_http_request_duration_ms_sum counter")
            for (method, route), total_ms in sorted(self._http_duration_sum_ms.items()):
                lines.append(
                    f'veritas_http_request_duration_ms_sum{{method="{method}",route="{route}"}} {total_ms:.2f}'
                )
            lines.append("# HELP veritas_http_request_duration_ms_count HTTP latency observation count.")
            lines.append("# TYPE veritas_http_request_duration_ms_count counter")
            for (method, route), cnt in sorted(self._http_duration_count.items()):
                lines.append(
                    f'veritas_http_request_duration_ms_count{{method="{method}",route="{route}"}} {cnt}'
                )
            lines.append("# HELP veritas_db_operations_total Direct in-process Python DB operations.")
            lines.append("# TYPE veritas_db_operations_total counter")
            for (action, outcome), cnt in sorted(self._db_calls.items()):
                lines.append(
                    f'veritas_db_operations_total{{action="{action}",outcome="{outcome}"}} {cnt}'
                )
        return "\n".join(lines) + "\n"


metrics_registry = MetricsRegistry()
