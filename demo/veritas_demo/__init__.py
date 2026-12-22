"""Veritas Experience Lab — Python-Native Isolated Demo Mode Engine.

Provides login-free, HMAC-SHA256 signed `vlab_` demo sandboxes with:
- 4 approved personas matching real backend roles (`submitter`, `reviewer`, `team_member`, `admin`)
- 10 switchable scenarios (`healthy` .. `large_scale`)
- Deterministic fixed-seed generator (12 fictional apps, 20 synthetic users, 60 requests in standard profile)
- Token rotation on persona switch (old token immediately revoked)
- Strict visitor sandbox isolation, virtual clock advancement, and idempotent reset
- Zero outbound calls; simulated AI outputs explicitly labeled
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import random
import secrets
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Final

from veritas_security import DEMO_TOKEN_PREFIX

DEMO_ISSUER: Final[str] = "veritas-experience-lab"
DEMO_AUDIENCE: Final[str] = "veritas-demo-bff"
DEMO_TTL_SECONDS: Final[int] = 2 * 60 * 60
MAX_SANDBOXES: Final[int] = 200

_SIGNING_KEY: bytes = (
    os.environ.get("VERITAS_DEMO_TOKEN_SECRET", "").encode("utf-8") or secrets.token_bytes(32)
)

PERSONAS: Final[list[dict[str, Any]]] = [
    {
        "id": "submitter",
        "role": "submitter",
        "label": "Public Intake Submitter",
        "shortLabel": "Submitter",
        "description": "Explore the guided public intake questionnaire, conditional branching, and simulated AI follow-ups.",
        "defaultView": "intake",
        "badge": "Public Journey",
    },
    {
        "id": "reviewer",
        "role": "reviewer",
        "label": "Testing Reviewer",
        "shortLabel": "Reviewer",
        "description": "Triage incoming requests, inspect Application Intelligence context, and assign engineering owners.",
        "defaultView": "dashboard",
        "badge": "Triage & Governance",
    },
    {
        "id": "team_member",
        "role": "team_member",
        "label": "Engineering Team Member",
        "shortLabel": "Engineer",
        "description": "Execute assigned engagements, review authorized docs, and submit execution reports.",
        "defaultView": "dashboard",
        "badge": "Execution & Evidence",
    },
    {
        "id": "admin",
        "role": "admin",
        "label": "Platform Administrator",
        "shortLabel": "Admin",
        "description": "Manage tracks, questions, users, and safe read-only demo intelligence settings.",
        "defaultView": "admin",
        "badge": "Configuration",
    },
]

SCENARIOS: Final[list[dict[str, Any]]] = [
    {"id": "healthy", "code": "A", "label": "Healthy Enterprise State", "description": "Balanced portfolio with fresh knowledge profiles and steady throughput."},
    {"id": "onboarding", "code": "B", "label": "New Application Onboarding", "description": "Fresh application entering intake with sparse initial documentation."},
    {"id": "perf_bottleneck", "code": "C", "label": "Performance Bottleneck", "description": "Checkout & claims services showing p95 latency regression under peak load."},
    {"id": "resilience_incident", "code": "D", "label": "Resilience & DR Incident", "description": "Multi-region failover test with active recovery gaps flagged."},
    {"id": "missing_nfrs", "code": "E", "label": "Missing NFR Evidence", "description": "Requests awaiting SLO/RTO targets and workload sizing inputs."},
    {"id": "failed_pipeline", "code": "F", "label": "Failed Sync Pipeline", "description": "Transient connector failures demonstrating safe retry & previous-version preservation."},
    {"id": "zero_trust_security", "code": "G", "label": "Zero Trust & Restricted Docs", "description": "Role-filtered restricted security documents hidden from team_member persona."},
    {"id": "stale_knowledge", "code": "H", "label": "Stale Knowledge Alert", "description": "Documentation older than freshness SLA triggering refresh recommendations."},
    {"id": "conflicting_requirements", "code": "I", "label": "Conflicting Requirements", "description": "Divergent throughput targets across Jira epics and Confluence specs."},
    {"id": "large_scale", "code": "J", "label": "Large Enterprise Scale", "description": "High-volume request queue validating filtering, pagination, and summaries."},
]

DATASET_PROFILES: Final[dict[str, int]] = {
    "minimal": 16,
    "standard": 60,
    "showcase": 90,
    "large": 140,
}

APP_NAMES: Final[list[tuple[str, str]]] = [
    ("Claims Processing Engine", "Core Operations"),
    ("Pharmacy Management Platform", "Clinical Systems"),
    ("Payment Gateway", "Digital Payments"),
    ("Digital Commerce Platform", "Customer Channels"),
    ("Enterprise Data Hub", "Data & Analytics"),
    ("Customer Identity Platform", "Security & IAM"),
    ("Provider Management Portal", "Partner Ecosystem"),
    ("Notification Platform", "Platform Services"),
    ("API Management Platform", "Platform Engineering"),
    ("Reporting and Analytics Platform", "Data & Analytics"),
    ("Document Processing Platform", "Automation"),
    ("Customer Experience Portal", "Customer Channels"),
]

TRACK_IDS: Final[list[tuple[str, str]]] = [
    ("performance", "End-to-End Quality & Performance Engineering"),
    ("resilience", "Resilience & Chaos Engineering"),
    ("security", "Security & Zero Trust Testing"),
    ("observability", "Observability & Telemetry Validation"),
    ("cadf", "CADF Testing & Engineering"),
    ("client_impl", "Client Implementation Testing & Engineering"),
]

PRIORITIES: Final[list[str]] = ["P0 - Critical", "P1 - High", "P2 - Standard"]
STATUSES: Final[list[str]] = ["submitted", "under_review", "assigned", "in_progress", "completed", "changes_requested"]


def _b64u_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64u_decode(text: str) -> bytes:
    pad = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + pad)


def _sign_token(claims: dict[str, Any]) -> str:
    body = _b64u_encode(json.dumps(claims, separators=(",", ":")).encode("utf-8"))
    sig = _b64u_encode(hmac.new(_SIGNING_KEY, body.encode("ascii"), hashlib.sha256).digest())
    return f"{DEMO_TOKEN_PREFIX}{body}.{sig}"


def verify_demo_token(token: str | None) -> dict[str, Any] | None:
    if not token or not token.startswith(DEMO_TOKEN_PREFIX):
        return None
    raw = token[len(DEMO_TOKEN_PREFIX) :]
    if "." not in raw:
        return None
    body, sig = raw.split(".", 1)
    expected = _b64u_encode(hmac.new(_SIGNING_KEY, body.encode("ascii"), hashlib.sha256).digest())
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        claims = json.loads(_b64u_decode(body).decode("utf-8"))
    except Exception:
        return None
    if claims.get("iss") != DEMO_ISSUER or claims.get("aud") != DEMO_AUDIENCE:
        return None
    if float(claims.get("exp", 0)) < time.time():
        return None
    return claims


def _iso(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def generate_sandbox_dataset(
    scenario_id: str,
    profile_id: str,
    seed: int = 20260401,
    clock_offset_days: int = 0,
    template_config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Deterministic fixed-seed synthetic enterprise dataset."""
    rng = random.Random(seed + sum(ord(c) for c in scenario_id))
    now = datetime.now(timezone.utc) + timedelta(days=clock_offset_days)
    target_reqs = DATASET_PROFILES.get(profile_id, 60)
    if scenario_id == "large_scale":
        target_reqs = max(target_reqs, 120)

    users: list[dict[str, Any]] = [
        {"id": "demo-usr-rev-1", "name": "Priya Nair (Demo)", "email": "reviewer.demo@veritas-lab.local", "role": "reviewer", "title": "Lead Quality Reviewer", "specialties": ["performance", "resilience"], "active": True},
        {"id": "demo-usr-adm-1", "name": "Jordan Blake (Demo)", "email": "admin.demo@veritas-lab.local", "role": "admin", "title": "Platform Administrator", "specialties": ["security", "observability"], "active": True},
        {"id": "demo-usr-sub-1", "name": "Alex Rivera (Demo)", "email": "submitter.demo@veritas-lab.local", "role": "submitter", "title": "Product Delivery Lead", "specialties": [], "active": True},
    ]
    for i in range(1, 18):
        users.append(
            {
                "id": f"demo-usr-tm-{i}",
                "name": f"Engineer {i:02d} (Demo)",
                "email": f"engineer{i:02d}.demo@veritas-lab.local",
                "role": "team_member",
                "title": "Staff NFT Engineer" if i <= 5 else "Senior Quality Engineer",
                "specialties": [TRACK_IDS[i % len(TRACK_IDS)][0]],
                "active": True,
            }
        )

    apps: list[dict[str, Any]] = []
    docs: list[dict[str, Any]] = []
    for idx, (app_name, domain) in enumerate(APP_NAMES, start=1):
        app_id = f"demo-app-{idx:02d}"
        freshness_hours = 140 if scenario_id == "stale_knowledge" and idx <= 4 else rng.randint(2, 20)
        apps.append(
            {
                "id": app_id,
                "apmId": f"APM-{1000 + idx}",
                "name": app_name,
                "businessDomain": domain,
                "businessCriticality": "critical" if idx <= 4 else ("high" if idx <= 8 else "medium"),
                "lifecycleStatus": "active",
                "freshnessHours": freshness_hours,
                "lastSyncedAt": _iso(now - timedelta(hours=freshness_hours)),
                "confidence": 0.91 if scenario_id != "missing_nfrs" else 0.58,
                "conflictsCount": 2 if scenario_id == "conflicting_requirements" and idx <= 3 else 0,
            }
        )
        docs.append(
            {
                "id": f"demo-doc-{idx:02d}-arch",
                "applicationId": app_id,
                "source": "confluence",
                "title": f"{app_name} — Architecture Overview",
                "restricted": False,
                "updatedAt": _iso(now - timedelta(hours=freshness_hours)),
            }
        )
        if scenario_id == "zero_trust_security" or idx <= 3:
            docs.append(
                {
                    "id": f"demo-doc-{idx:02d}-sec",
                    "applicationId": app_id,
                    "source": "jira",
                    "title": f"{app_name} — Restricted Threat Model",
                    "restricted": True,
                    "updatedAt": _iso(now - timedelta(hours=6)),
                }
            )

    requests: list[dict[str, Any]] = []
    for i in range(1, target_reqs + 1):
        app_name, domain = APP_NAMES[(i - 1) % len(APP_NAMES)]
        track_id, track_label = TRACK_IDS[(i - 1) % len(TRACK_IDS)]
        status = STATUSES[(i - 1) % len(STATUSES)]
        assignee = users[3] if status in {"assigned", "in_progress", "completed"} and i % 3 == 0 else users[3 + (i % 10)]
        created_at = now - timedelta(days=rng.randint(1, 45))
        requests.append(
            {
                "id": f"DEMO-2026-{2000 + i}",
                "title": f"{app_name} — {track_label.split()[0]} Readiness Assessment #{i}",
                "applicationName": app_name,
                "businessUnit": domain,
                "category": track_id,
                "categoryLabel": track_label,
                "priority": PRIORITIES[(i - 1) % len(PRIORITIES)],
                "targetReleaseDate": (now + timedelta(days=rng.randint(5, 45))).strftime("%Y-%m-%d"),
                "environment": "Perf-Staging" if i % 2 == 0 else "Pre-Prod-East",
                "status": status,
                "submitterId": "demo-usr-sub-1",
                "submitterName": "Alex Rivera (Demo)",
                "submitterEmail": "submitter.demo@veritas-lab.local",
                "reviewerId": "demo-usr-rev-1",
                "reviewerName": "Priya Nair (Demo)",
                "assigneeId": assignee["id"] if status in {"assigned", "in_progress", "completed"} else None,
                "assigneeName": assignee["name"] if status in {"assigned", "in_progress", "completed"} else None,
                "answers": {"peakTps": str(rng.randint(120, 2400)), "targetP95Ms": "200"},
                "createdAt": _iso(created_at),
                "updatedAt": _iso(created_at + timedelta(hours=rng.randint(2, 48))),
            }
        )

    jobs: list[dict[str, Any]] = [
        {
            "id": f"demo-job-{i}",
            "applicationId": f"demo-app-{i:02d}",
            "status": "failed" if scenario_id == "failed_pipeline" and i == 1 else "completed",
            "mode": "simulated",
            "label": "Demo AI — simulated sync",
            "createdAt": _iso(now - timedelta(hours=i * 3)),
        }
        for i in range(1, 5)
    ]

    return {
        "scenarioId": scenario_id,
        "profileId": profile_id,
        "clockOffsetDays": clock_offset_days,
        "users": users,
        "applications": apps,
        "documents": docs,
        "requests": requests,
        "jobs": jobs,
        "nextReqSeq": 2000 + target_reqs + 1,
        "templateConfig": template_config or {},
        "auditEvents": [
            {"id": "demo-aud-1", "action": "sandbox_initialized", "scenario": scenario_id, "at": _iso(now)}
        ],
    }


class DemoSandboxStore:
    """Thread-safe in-memory per-visitor sandbox registry with TTL cleanup."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._sandboxes: dict[str, dict[str, Any]] = {}

    def _evict_expired(self) -> None:
        now = time.time()
        expired = [sid for sid, sb in self._sandboxes.items() if sb["expiresAt"] < now]
        for sid in expired:
            self._sandboxes.pop(sid, None)

    @staticmethod
    def _persona_user(dataset: dict[str, Any], persona_id: str) -> dict[str, Any]:
        mapping = {
            "submitter": "demo-usr-sub-1",
            "reviewer": "demo-usr-rev-1",
            "team_member": "demo-usr-tm-1",
            "admin": "demo-usr-adm-1",
        }
        target_id = mapping.get(persona_id, "demo-usr-rev-1")
        for u in dataset["users"]:
            if u["id"] == target_id:
                return u
        return dataset["users"][0]

    def _mint(self, sandbox_id: str, persona_id: str, session_jti: str, exp: float) -> str:
        claims = {
            "iss": DEMO_ISSUER,
            "aud": DEMO_AUDIENCE,
            "sid": sandbox_id,
            "per": persona_id,
            "jti": session_jti,
            "iat": int(time.time()),
            "exp": int(exp),
        }
        return _sign_token(claims)

    def create_session(
        self,
        *,
        persona_id: str = "reviewer",
        scenario_id: str = "healthy",
        profile_id: str = "standard",
        template_config: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        if persona_id not in {p["id"] for p in PERSONAS}:
            persona_id = "reviewer"
        if scenario_id not in {s["id"] for s in SCENARIOS}:
            scenario_id = "healthy"
        if profile_id not in DATASET_PROFILES:
            profile_id = "standard"

        with self._lock:
            self._evict_expired()
            if len(self._sandboxes) >= MAX_SANDBOXES:
                oldest = min(self._sandboxes, key=lambda k: self._sandboxes[k]["expiresAt"])
                self._sandboxes.pop(oldest, None)

            sandbox_id = f"sbx_{secrets.token_hex(12)}"
            jti = secrets.token_hex(12)
            exp = time.time() + DEMO_TTL_SECONDS
            dataset = generate_sandbox_dataset(scenario_id, profile_id, template_config=template_config)
            self._sandboxes[sandbox_id] = {
                "sandboxId": sandbox_id,
                "activeJti": jti,
                "personaId": persona_id,
                "expiresAt": exp,
                "dataset": dataset,
            }
            token = self._mint(sandbox_id, persona_id, jti, exp)
            return {
                "token": token,
                "sandboxId": sandbox_id,
                "personaId": persona_id,
                "scenarioId": scenario_id,
                "profileId": profile_id,
                "user": self._persona_user(dataset, persona_id),
                "expiresAt": _iso(datetime.fromtimestamp(exp, tz=timezone.utc)),
                "label": "DEMO ENVIRONMENT — Synthetic Data",
            }

    def resolve_session(self, token: str | None) -> tuple[dict[str, Any], dict[str, Any]] | None:
        claims = verify_demo_token(token)
        if not claims:
            return None
        with self._lock:
            self._evict_expired()
            sb = self._sandboxes.get(str(claims.get("sid")))
            if not sb or sb["activeJti"] != claims.get("jti"):
                return None
            user = self._persona_user(sb["dataset"], str(claims.get("per")))
            return sb, user

    def switch_persona(self, token: str | None, new_persona_id: str) -> dict[str, Any] | None:
        if new_persona_id not in {p["id"] for p in PERSONAS}:
            return None
        claims = verify_demo_token(token)
        if not claims:
            return None
        with self._lock:
            sb = self._sandboxes.get(str(claims.get("sid")))
            if not sb or sb["activeJti"] != claims.get("jti"):
                return None
            # Rotate jti immediately so the old token is permanently revoked.
            new_jti = secrets.token_hex(12)
            sb["activeJti"] = new_jti
            sb["personaId"] = new_persona_id
            new_token = self._mint(sb["sandboxId"], new_persona_id, new_jti, sb["expiresAt"])
            return {
                "token": new_token,
                "sandboxId": sb["sandboxId"],
                "personaId": new_persona_id,
                "scenarioId": sb["dataset"]["scenarioId"],
                "user": self._persona_user(sb["dataset"], new_persona_id),
                "expiresAt": _iso(datetime.fromtimestamp(sb["expiresAt"], tz=timezone.utc)),
            }

    def switch_scenario(self, token: str | None, scenario_id: str) -> dict[str, Any] | None:
        if scenario_id not in {s["id"] for s in SCENARIOS}:
            return None
        resolved = self.resolve_session(token)
        if not resolved:
            return None
        sb, user = resolved
        with self._lock:
            old_ds = sb["dataset"]
            sb["dataset"] = generate_sandbox_dataset(
                scenario_id,
                old_ds["profileId"],
                clock_offset_days=old_ds["clockOffsetDays"],
                template_config=old_ds.get("templateConfig"),
            )
            return {"sandboxId": sb["sandboxId"], "scenarioId": scenario_id, "user": user}

    def reset_sandbox(self, token: str | None) -> dict[str, Any] | None:
        resolved = self.resolve_session(token)
        if not resolved:
            return None
        sb, user = resolved
        with self._lock:
            old_ds = sb["dataset"]
            sb["dataset"] = generate_sandbox_dataset(
                old_ds["scenarioId"],
                old_ds["profileId"],
                clock_offset_days=0,
                template_config=old_ds.get("templateConfig"),
            )
            return {"sandboxId": sb["sandboxId"], "scenarioId": sb["dataset"]["scenarioId"], "reset": True, "user": user}

    def advance_clock(self, token: str | None, days: int = 1) -> dict[str, Any] | None:
        bounded_days = max(1, min(30, int(days)))
        resolved = self.resolve_session(token)
        if not resolved:
            return None
        sb, _ = resolved
        with self._lock:
            ds = sb["dataset"]
            ds["clockOffsetDays"] += bounded_days
            for app in ds["applications"]:
                app["freshnessHours"] += bounded_days * 24
            return {"sandboxId": sb["sandboxId"], "clockOffsetDays": ds["clockOffsetDays"]}

    def destroy_session(self, token: str | None) -> bool:
        claims = verify_demo_token(token)
        if not claims:
            return False
        with self._lock:
            sb = self._sandboxes.get(str(claims.get("sid")))
            if sb and sb["activeJti"] == claims.get("jti"):
                self._sandboxes.pop(sb["sandboxId"], None)
                return True
            return False

    def submit_request(self, sb: dict[str, Any], value: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            ds = sb["dataset"]
            req_id = f"DEMO-2026-{ds['nextReqSeq']}"
            ds["nextReqSeq"] += 1
            now_iso = _iso(datetime.now(timezone.utc) + timedelta(days=ds["clockOffsetDays"]))
            record = {
                "id": req_id,
                "status": "submitted",
                "createdAt": now_iso,
                "updatedAt": now_iso,
                **value,
            }
            ds["requests"].insert(0, record)
            return record

    def list_documents_for_role(self, sb: dict[str, Any], role: str) -> list[dict[str, Any]]:
        docs = sb["dataset"]["documents"]
        if role == "team_member":
            return [d for d in docs if not d.get("restricted")]
        return list(docs)

    def stats(self) -> dict[str, int]:
        with self._lock:
            self._evict_expired()
            return {"activeSandboxes": len(self._sandboxes), "maxSandboxes": MAX_SANDBOXES}


demo_store = DemoSandboxStore()
