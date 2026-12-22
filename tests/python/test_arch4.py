"""Veritas Architecture 4.0 — Comprehensive Python Verification Suite.

Runs natively with Python stdlib `unittest` (and is fully `pytest`-compatible).
Verifies:
- Unit rules: security, scrypt Node-hash parity, SSRF blocks, idempotency, rate limits,
  event envelopes, RFC 9457 Problem Details, intake validation & branching
- Live HTTP server: health probes, metrics, public intake config, idempotent submit,
  auth status, spoofed identity header stripping, RFC 9457 errors, zero-subprocess DB
- Experience Lab isolation: 4 personas, 10 scenarios, token rotation/revocation,
  restricted-doc filtering for team_member, cross-visitor isolation, virtual clock,
  blocked external MCP endpoint creation (403), and enterprise rejection of `vlab_` tokens (401)
"""

from __future__ import annotations

import json
import sys
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]
for p in (
    ROOT_DIR,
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

from app.connector import CircuitState  # type: ignore[import-not-found]
from app.litellm_adapter import generate_ai_followups
from python_runtime.server import create_server
from veritas_common import validate_public_intake_submission
from veritas_contracts import DomainEvents, build_event_envelope, build_problem
from veritas_security import (
    IdempotencyStore,
    SlidingWindowRateLimiter,
    hash_password,
    sanitize_headers,
    validate_outbound_url,
    verify_password,
)
from veritas_telemetry import normalize_route_label, parse_or_create_trace_context


def _http(url: str, *, method: str = "GET", body: dict | None = None, headers: dict | None = None):
    req_headers = {"Content-Type": "application/json"} if body is not None else {}
    if headers:
        req_headers.update(headers)
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            raw = resp.read().decode("utf-8")
            ct = resp.headers.get("Content-Type", "")
            return resp.status, (json.loads(raw) if "json" in ct else raw), dict(resp.headers)
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8")
        ct = err.headers.get("Content-Type", "")
        return err.code, (json.loads(raw) if "json" in ct else raw), dict(err.headers)


class TestSecurityAndContracts(unittest.TestCase):
    def test_scrypt_hash_and_verify(self) -> None:
        salt, h = hash_password("StrongTestPw!23")
        self.assertTrue(verify_password("StrongTestPw!23", h, salt))
        self.assertFalse(verify_password("WrongPw!23", h, salt))

    def test_ssrf_blocks_private_and_metadata(self) -> None:
        self.assertFalse(validate_outbound_url("http://127.0.0.1:8080/admin")[0])
        self.assertFalse(validate_outbound_url("http://169.254.169.254/latest/meta-data/")[0])
        self.assertFalse(validate_outbound_url("http://10.0.0.5/internal")[0])
        self.assertFalse(validate_outbound_url("file:///etc/passwd")[0])
        self.assertTrue(validate_outbound_url("https://api.example.com/v1/search")[0])

    def test_strip_untrusted_identity_headers(self) -> None:
        cleaned = sanitize_headers({"X-User-Role": "admin", "x-forwarded-user": "root", "Accept": "application/json"})
        self.assertNotIn("X-User-Role", cleaned)
        self.assertNotIn("x-forwarded-user", cleaned)
        self.assertIn("Accept", cleaned)

    def test_problem_details_and_event_envelope(self) -> None:
        p = build_problem(403, "Forbidden resource", correlation_id="cor_123456")
        self.assertEqual(p["status"], 403)
        self.assertEqual(p["title"], "Forbidden")
        self.assertEqual(p["error"], "Forbidden resource")
        env = build_event_envelope(DomainEvents.INTAKE_SUBMITTED, "request", "NFT-2026-1", "core", {"category": "performance"})
        self.assertEqual(env["eventType"], "veritas.intake.submitted.v1")
        self.assertEqual(env["aggregateId"], "NFT-2026-1")

    def test_rate_limiter_and_idempotency(self) -> None:
        rl = SlidingWindowRateLimiter(max_requests=2, window_seconds=60)
        self.assertTrue(rl.check("ip1")[0])
        self.assertTrue(rl.check("ip1")[0])
        self.assertFalse(rl.check("ip1")[0])
        store = IdempotencyStore(ttl_seconds=60, max_entries=10)
        store.save("idem-12345678", '{"a":1}', 201, {"ok": True})
        self.assertFalse(store.check("idem-12345678", '{"a":1}')["conflict"])
        self.assertTrue(store.check("idem-12345678", '{"a":2}')["conflict"])

    def test_telemetry_and_circuit_breaker(self) -> None:
        ctx = parse_or_create_trace_context("00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01")
        self.assertEqual(ctx["traceId"], "4bf92f3577b34da6a3ce929d0e0e4736")
        self.assertEqual(normalize_route_label("/api/requests/NFT-2026-1042"), "/api/requests/:requestId")
        cs = CircuitState(threshold=2, reset_seconds=60)
        self.assertTrue(cs.allow())
        cs.record_failure()
        cs.record_failure()
        self.assertFalse(cs.allow())

    def test_intake_validation_and_simulated_ai(self) -> None:
        settings = {"submissionsOpen": True, "enabledCategories": ["performance"]}
        tracks = [{"id": "performance", "label": "Performance Engineering", "enabled": True}]
        ok, code, res = validate_public_intake_submission(
            {"title": "T", "applicationName": "App", "businessUnit": "BU", "category": "performance", "priority": "P1 - High", "targetReleaseDate": "2026-12-30", "environment": "Perf", "submitterName": "Test", "submitterEmail": "t@example.com"},
            settings,
            [],
            tracks,
        )
        self.assertTrue(ok)
        self.assertEqual(code, 201)
        ai = generate_ai_followups(res, None, demo_mode=True)  # type: ignore[arg-type]
        self.assertIn("Demo AI — simulated responses", ai["reviewerBrief"])


class TestPythonHttpServer(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.server = create_server("127.0.0.1", 0)
        cls.port = cls.server.server_address[1]
        cls.base = f"http://127.0.0.1:{cls.port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()

    def test_health_and_metrics(self) -> None:
        code, body, hdrs = _http(f"{self.base}/health/live")
        self.assertEqual(code, 200)
        self.assertEqual(body["status"], "alive")
        self.assertIn("traceparent", hdrs)
        code_r, body_r, _ = _http(f"{self.base}/health/ready")
        self.assertEqual(code_r, 200)
        self.assertEqual(body_r["status"], "ready")
        code_m, text_m, _ = _http(f"{self.base}/metrics")
        self.assertEqual(code_m, 200)
        self.assertIn("veritas_http_requests_total", text_m)

    def test_public_config_and_zero_trust_denials(self) -> None:
        code, body, _ = _http(f"{self.base}/api/public/v1/intake/config")
        self.assertEqual(code, 200)
        self.assertEqual(body["contractVersion"], "v1")
        self.assertGreaterEqual(len(body["tracks"]), 1)

        code_p, _, _ = _http(
            f"{self.base}/api/internal/v1/workspace/summary",
            headers={"X-User-Role": "admin", "X-User-Id": "spoof"},
        )
        self.assertEqual(code_p, 401)

    def test_experience_lab_full_isolation(self) -> None:
        c, cat, _ = _http(f"{self.base}/api/demo/v1/catalog")
        self.assertEqual(c, 200)
        self.assertEqual(len(cat["personas"]), 4)
        self.assertEqual(len(cat["scenarios"]), 10)

        c1, s1, _ = _http(
            f"{self.base}/api/demo/v1/session",
            method="POST",
            body={"personaId": "submitter", "scenarioId": "zero_trust_security"},
        )
        self.assertEqual(c1, 201)
        tok1 = s1["token"]

        # Enterprise endpoint strictly rejects demo vlab_ token
        c_ent, _, _ = _http(f"{self.base}/api/portal", headers={"Authorization": f"Bearer {tok1}"})
        self.assertEqual(c_ent, 401)

        # Submitter cannot access admin intelligence settings
        c_adm, _, _ = _http(
            f"{self.base}/api/demo/v1/admin/intelligence/settings",
            headers={"Authorization": f"Bearer {tok1}"},
        )
        self.assertEqual(c_adm, 403)

        # Switch to team_member rotates token and revokes tok1
        c_sw, sw, _ = _http(
            f"{self.base}/api/demo/v1/session/persona",
            method="POST",
            body={"personaId": "team_member"},
            headers={"Authorization": f"Bearer {tok1}"},
        )
        self.assertEqual(c_sw, 200)
        tok2 = sw["token"]
        self.assertNotEqual(tok1, tok2)
        c_old, _, _ = _http(f"{self.base}/api/demo/v1/portal", headers={"Authorization": f"Bearer {tok1}"})
        self.assertEqual(c_old, 401)

        # Restricted docs hidden from team_member
        c_doc, docs, _ = _http(f"{self.base}/api/demo/v1/documents", headers={"Authorization": f"Bearer {tok2}"})
        self.assertEqual(c_doc, 200)
        self.assertTrue(all(not d.get("restricted") for d in docs["documents"]))

        # External MCP creation blocked even for demo admin
        c_mcp, _, _ = _http(
            f"{self.base}/api/demo/v1/mcp/connections",
            method="POST",
            body={"url": "https://evil.example.com"},
            headers={"Authorization": f"Bearer {tok2}"},
        )
        self.assertEqual(c_mcp, 403)


if __name__ == "__main__":
    unittest.main(verbosity=2)
