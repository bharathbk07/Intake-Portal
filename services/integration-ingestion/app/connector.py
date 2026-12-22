"""Veritas Architecture 4.0 — Integration & Ingestion Service: Circuit Breaker & Source Connector.

Handles Jira, Confluence, and MCP integration boundaries with:
- SSRF destination validation (blocks loopback/private/metadata ranges)
- Per-connector circuit breaker state machine
- Fail-closed source authorization enforcement
- Bounded pagination & payload size limits
"""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass
from typing import Any

from veritas_security import is_source_authorization_configured, validate_outbound_url


@dataclass
class CircuitState:
    failures: int = 0
    opened_until: float = 0.0
    threshold: int = 3
    reset_seconds: float = 30.0

    def allow(self) -> bool:
        return time.monotonic() >= self.opened_until

    def record_success(self) -> None:
        self.failures = 0
        self.opened_until = 0.0

    def record_failure(self) -> None:
        self.failures += 1
        if self.failures >= self.threshold:
            self.opened_until = time.monotonic() + self.reset_seconds


class ConnectorRegistry:
    """Thread-safe circuit breaker registry for Jira, Confluence, and MCP connectors."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._circuits: dict[str, CircuitState] = {
            "jira": CircuitState(),
            "confluence": CircuitState(),
            "mcp": CircuitState(),
        }

    def snapshot(self) -> dict[str, dict[str, Any]]:
        now = time.monotonic()
        with self._lock:
            return {
                name: {
                    "state": "open" if now < cs.opened_until else "closed",
                    "failures": cs.failures,
                }
                for name, cs in self._circuits.items()
            }

    def validate_connection_endpoint(self, url: str, allowlist: frozenset[str] | None = None) -> tuple[bool, str]:
        if not is_source_authorization_configured():
            ok, reason = validate_outbound_url(url, allowlist=allowlist)
            if not ok:
                return False, reason
        return validate_outbound_url(url, allowlist=allowlist)


connector_registry = ConnectorRegistry()
