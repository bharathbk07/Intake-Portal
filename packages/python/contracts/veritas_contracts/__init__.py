"""Veritas Architecture 4.0 — Shared Python API & Event Contracts.

Provides RFC 9457 Problem Details, CloudEvents-inspired domain event envelopes,
and Pydantic v2 schemas (with clean dataclass fallbacks when Pydantic is absent in
minimal stdlib runtimes such as AI Studio preview containers).
"""

from __future__ import annotations

import uuid
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any, Final

PROBLEM_MEDIA_TYPE: Final[str] = "application/problem+json"

DEFAULT_STATUS_TITLES: Final[dict[int, str]] = {
    400: "Bad Request",
    401: "Unauthorized",
    403: "Forbidden",
    404: "Not Found",
    405: "Method Not Allowed",
    409: "Conflict",
    413: "Payload Too Large",
    422: "Unprocessable Entity",
    429: "Too Many Requests",
    500: "Internal Server Error",
    502: "Bad Gateway",
    503: "Service Unavailable",
}


class DomainEvents:
    """Canonical versioned domain event types matching Architecture 3.0/4.0."""

    INTAKE_SUBMITTED: Final[str] = "veritas.intake.submitted.v1"
    REQUEST_CREATED: Final[str] = "veritas.request.created.v1"
    REQUEST_ASSIGNED: Final[str] = "veritas.request.assigned.v1"
    REQUEST_STATUS_CHANGED: Final[str] = "veritas.request.status_changed.v1"
    APPLICATION_REGISTERED: Final[str] = "veritas.application.registered.v1"
    KNOWLEDGE_REFRESH_REQUESTED: Final[str] = "veritas.intelligence.refresh_requested.v1"
    SOURCE_DOCUMENT_UPDATED: Final[str] = "veritas.source.document_updated.v1"
    SOURCE_PERMISSION_CHANGED: Final[str] = "veritas.source.permission_changed.v1"
    DOCUMENT_PROCESSING_COMPLETED: Final[str] = "veritas.document.processing_completed.v1"
    KNOWLEDGE_EXTRACTION_COMPLETED: Final[str] = "veritas.intelligence.extraction_completed.v1"
    KNOWLEDGE_PUBLISHED: Final[str] = "veritas.intelligence.knowledge_published.v1"
    KNOWLEDGE_REFRESH_FAILED: Final[str] = "veritas.intelligence.refresh_failed.v1"


VALID_PRIORITIES: Final[frozenset[str]] = frozenset({"P0 - Critical", "P1 - High", "P2 - Standard"})
VALID_ROLES: Final[frozenset[str]] = frozenset({"submitter", "reviewer", "team_member", "admin"})
INTERNAL_ROLES: Final[frozenset[str]] = frozenset({"admin", "reviewer", "team_member"})
VALID_COORD_STATUSES: Final[frozenset[str]] = frozenset(
    {"On Track", "Waiting on Team", "Environment Blocked", "Ready for Sign-Off"}
)
VALID_VERDICTS: Final[frozenset[str]] = frozenset({"Pass", "Conditional Pass", "Fail"})
ALLOWED_REVIEWER_STATUSES: Final[frozenset[str]] = frozenset(
    {
        "submitted",
        "under_review",
        "changes_requested",
        "assigned",
        "in_progress",
        "completed",
        "rejected",
    }
)
ALLOWED_ASSIGNEE_STATUSES: Final[frozenset[str]] = frozenset(
    {"assigned", "in_progress", "completed"}
)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


@dataclass(frozen=True, slots=True)
class ProblemDetail:
    """RFC 9457 Problem Details error payload with legacy `error` field parity."""

    status: int
    detail: str
    title: str | None = None
    type_uri: str = "about:blank"
    instance: str | None = None
    correlation_id: str | None = None
    trace_id: str | None = None
    code: str | None = None

    def to_dict(self) -> dict[str, Any]:
        resolved_title = self.title or DEFAULT_STATUS_TITLES.get(self.status, "Error")
        payload: dict[str, Any] = {
            "type": self.type_uri,
            "title": resolved_title,
            "status": self.status,
            "detail": self.detail,
            "error": self.detail,
        }
        if self.instance:
            payload["instance"] = self.instance
        if self.correlation_id:
            payload["correlationId"] = self.correlation_id
        if self.trace_id:
            payload["traceId"] = self.trace_id
        if self.code:
            payload["code"] = self.code
        return payload


@dataclass(frozen=True, slots=True)
class EventEnvelope:
    """CloudEvents-inspired versioned domain event envelope for RabbitMQ / Outbox."""

    event_type: str
    aggregate_type: str
    aggregate_id: str
    producer: str
    payload: dict[str, Any] = field(default_factory=dict)
    event_id: str = field(default_factory=lambda: f"evt_{uuid.uuid4().hex}")
    schema_version: str = "1.0"
    timestamp: str = field(default_factory=utc_now_iso)
    correlation_id: str | None = None
    causation_id: str | None = None
    trace_id: str | None = None
    idempotency_key: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "eventId": self.event_id,
            "eventType": self.event_type,
            "schemaVersion": self.schema_version,
            "timestamp": self.timestamp,
            "producer": self.producer,
            "aggregateType": self.aggregate_type,
            "aggregateId": self.aggregate_id,
            "correlationId": self.correlation_id or self.event_id,
            "causationId": self.causation_id,
            "traceId": self.trace_id,
            "idempotencyKey": self.idempotency_key,
            "payload": dict(self.payload),
        }


def build_problem(
    status: int,
    detail: str,
    *,
    title: str | None = None,
    instance: str | None = None,
    correlation_id: str | None = None,
    trace_id: str | None = None,
    code: str | None = None,
) -> dict[str, Any]:
    return ProblemDetail(
        status=status,
        detail=detail,
        title=title,
        instance=instance,
        correlation_id=correlation_id,
        trace_id=trace_id,
        code=code,
    ).to_dict()


def build_event_envelope(
    event_type: str,
    aggregate_type: str,
    aggregate_id: str,
    producer: str,
    payload: dict[str, Any],
    *,
    correlation_id: str | None = None,
    causation_id: str | None = None,
    trace_id: str | None = None,
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    return EventEnvelope(
        event_type=event_type,
        aggregate_type=aggregate_type,
        aggregate_id=aggregate_id,
        producer=producer,
        payload=payload,
        correlation_id=correlation_id,
        causation_id=causation_id,
        trace_id=trace_id,
        idempotency_key=idempotency_key,
    ).to_dict()
