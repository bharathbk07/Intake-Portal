"""Veritas Architecture 4.0 — Shared Python Common Utilities, Settings, & Intake Validation.

Ports all public intake sanitization, branching, and validation rules directly from
`backend/validation/intakeValidation.mjs` and `server/utils/sanitize.mjs` to typed Python.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from typing import Any, Final
from urllib.parse import urlparse

from veritas_contracts import VALID_PRIORITIES, VALID_VERDICTS

EMAIL_RE: Final[re.Pattern[str]] = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
DATE_RE: Final[re.Pattern[str]] = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MAX_TITLE: Final[int] = 180
MAX_APP: Final[int] = 140
MAX_BU: Final[int] = 120
MAX_ENV: Final[int] = 100
MAX_NAME: Final[int] = 120
MAX_EMAIL: Final[int] = 160
MAX_ANSWER_LEN: Final[int] = 4000
MAX_ANSWERS_COUNT: Final[int] = 120
MAX_FOLLOWUPS: Final[int] = 8


@dataclass(frozen=True, slots=True)
class RuntimeSettings:
    """Validated runtime configuration (pydantic-settings compatible in FastAPI profile)."""

    service_name: str
    environment: str
    host: str
    port: int
    database_url: str
    redis_url: str
    amqp_url: str
    litellm_base_url: str
    litellm_model: str
    demo_mode: bool
    metrics_token: str | None

    @classmethod
    def from_env(cls, default_service: str = "veritas-python-core") -> RuntimeSettings:
        return cls(
            service_name=os.environ.get("VERITAS_SERVICE_NAME", default_service),
            environment=os.environ.get("VERITAS_ENV", "development"),
            host=os.environ.get("HOST", "0.0.0.0"),
            port=int(os.environ.get("PORT", "8000")),
            database_url=os.environ.get("VERITAS_DATABASE_URL", ""),
            redis_url=os.environ.get("VERITAS_REDIS_URL", ""),
            amqp_url=os.environ.get("VERITAS_AMQP_URL", ""),
            litellm_base_url=os.environ.get("LITELLM_BASE_URL", ""),
            litellm_model=os.environ.get("LITELLM_MODEL", ""),
            demo_mode=os.environ.get("VERITAS_DEMO_MODE", "").lower() == "true",
            metrics_token=os.environ.get("VERITAS_METRICS_TOKEN") or None,
        )


def clean_string(value: Any, max_len: int = 500) -> str:
    if value is None:
        return ""
    s = str(value).strip()
    s = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", s)
    return s[:max_len]


def is_valid_email(email: str) -> bool:
    return bool(EMAIL_RE.match(email)) and len(email) <= MAX_EMAIL


def is_valid_http_url(raw: str) -> bool:
    try:
        parsed = urlparse(raw.strip())
        return parsed.scheme in {"http", "https"} and bool(parsed.hostname)
    except Exception:
        return False


def sanitize_answers_object(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict):
        return {}
    out: dict[str, Any] = {}
    for idx, (k, v) in enumerate(raw.items()):
        if idx >= MAX_ANSWERS_COUNT:
            break
        key = clean_string(k, 96)
        if not key:
            continue
        if isinstance(v, list):
            out[key] = [clean_string(item, 400) for item in v[:30] if clean_string(item, 400)]
        elif isinstance(v, bool):
            out[key] = v
        elif isinstance(v, (int, float)):
            out[key] = v
        else:
            out[key] = clean_string(v, MAX_ANSWER_LEN)
    return out


def sanitize_ai_followups(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, list):
        return []
    out: list[dict[str, Any]] = []
    for item in raw[:MAX_FOLLOWUPS]:
        if not isinstance(item, dict):
            continue
        prompt = clean_string(item.get("prompt") or item.get("question"), 400)
        if not prompt:
            continue
        out.append(
            {
                "id": clean_string(item.get("id"), 64) or f"fu-{len(out) + 1}",
                "prompt": prompt,
                "rationale": clean_string(item.get("rationale"), 300),
                "answer": clean_string(item.get("answer"), 2000),
                "severity": clean_string(item.get("severity"), 32) or "medium",
            }
        )
    return out


def sanitize_execution_report(raw: Any, author_name: str) -> tuple[dict[str, Any] | None, str | None]:
    if not isinstance(raw, dict):
        return None, "Execution report must be an object."
    verdict = clean_string(raw.get("verdict"), 32)
    if verdict and verdict not in VALID_VERDICTS:
        return None, "Invalid execution report verdict."
    return (
        {
            "verdict": verdict or "Conditional Pass",
            "summary": clean_string(raw.get("summary"), 3000),
            "bottlenecks": clean_string(raw.get("bottlenecks"), 2000),
            "recommendations": clean_string(raw.get("recommendations"), 2000),
            "evidenceLinks": [
                link
                for link in (
                    clean_string(x, 400)
                    for x in (raw.get("evidenceLinks") if isinstance(raw.get("evidenceLinks"), list) else [])[:15]
                )
                if is_valid_http_url(link)
            ],
            "metrics": raw.get("metrics") if isinstance(raw.get("metrics"), dict) else {},
            "completedBy": clean_string(author_name, 120),
        },
        None,
    )


def _question_matches_condition(question: dict[str, Any], answers: dict[str, Any]) -> bool:
    cond = question.get("condition")
    if not cond or not isinstance(cond, dict):
        return True
    target_id = cond.get("questionId")
    if not target_id:
        return True
    val = answers.get(target_id)
    expected = cond.get("value")
    op = cond.get("operator", "equals")
    if op == "equals":
        if isinstance(val, list):
            return expected in val
        return str(val or "") == str(expected or "")
    if op == "includes":
        if isinstance(val, list):
            return expected in val
        return str(expected or "").lower() in str(val or "").lower()
    if op == "not_empty":
        if isinstance(val, list):
            return len(val) > 0
        return bool(str(val or "").strip())
    return True


def _resolve_track(category: str, tracks: list[dict[str, Any]], settings: dict[str, Any]) -> dict[str, Any] | None:
    enabled_set = set(settings.get("enabledCategories") or [])
    for t in tracks:
        tid = str(t.get("id", "")).lower()
        if tid == category:
            if t.get("enabled") is False:
                return None
            if enabled_set and tid not in enabled_set:
                return None
            return t
    return None


def validate_public_followups_request(
    body: Any,
    settings: dict[str, Any],
    questions: list[dict[str, Any]],
    tracks: list[dict[str, Any]],
) -> tuple[bool, int, dict[str, Any] | str]:
    if not isinstance(body, dict):
        return False, 400, "Invalid request payload."
    category = clean_string(body.get("category"), 32).lower()
    matched = _resolve_track(category, tracks, settings)
    if not matched:
        return False, 400, "Selected testing track is invalid or currently disabled."
    title = clean_string(body.get("title"), MAX_TITLE)
    app_name = clean_string(body.get("applicationName"), MAX_APP)
    if not title or not app_name:
        return False, 400, "Request title and application name are required for follow-up analysis."
    answers = sanitize_answers_object(body.get("answers"))
    return (
        True,
        200,
        {
            "title": title,
            "applicationName": app_name,
            "businessUnit": clean_string(body.get("businessUnit"), MAX_BU),
            "category": category,
            "categoryLabel": matched.get("label", category),
            "priority": clean_string(body.get("priority"), 32) or "P2 - Standard",
            "environment": clean_string(body.get("environment"), MAX_ENV),
            "answers": answers,
        },
    )


def validate_public_intake_submission(
    body: Any,
    settings: dict[str, Any],
    questions: list[dict[str, Any]],
    tracks: list[dict[str, Any]],
) -> tuple[bool, int, dict[str, Any] | str]:
    if not settings.get("submissionsOpen", True):
        return False, 403, settings.get("pausedMessage") or "Submissions are currently paused."
    if not isinstance(body, dict):
        return False, 400, "Invalid intake submission payload."

    title = clean_string(body.get("title"), MAX_TITLE)
    application_name = clean_string(body.get("applicationName"), MAX_APP)
    business_unit = clean_string(body.get("businessUnit"), MAX_BU)
    category = clean_string(body.get("category"), 32).lower()
    priority = clean_string(body.get("priority"), 32)
    target_release_date = clean_string(body.get("targetReleaseDate"), 32)
    environment = clean_string(body.get("environment"), MAX_ENV)
    submitter_name = clean_string(body.get("submitterName"), MAX_NAME)
    submitter_email = clean_string(body.get("submitterEmail"), MAX_EMAIL).lower()

    if not all([title, application_name, business_unit, environment, target_release_date]):
        return (
            False,
            400,
            "Title, application name, business unit, environment, and target release date are required.",
        )
    if not DATE_RE.match(target_release_date):
        return False, 400, "Target release date must be formatted as YYYY-MM-DD."
    if not submitter_name or not is_valid_email(submitter_email):
        return False, 400, "A valid submitter name and email address are required."
    if priority not in VALID_PRIORITIES:
        return False, 400, "Invalid priority level."
    matched = _resolve_track(category, tracks, settings)
    if not matched:
        return False, 400, "Selected testing track is invalid or currently disabled."

    answers = sanitize_answers_object(body.get("answers"))
    ai_followups = sanitize_ai_followups(body.get("aiFollowUps"))

    for q in questions:
        if not q.get("isVisible", True) or not q.get("required", False):
            continue
        scope = str(q.get("categoryScope", "all")).lower()
        if scope != "all" and scope != category:
            continue
        if not _question_matches_condition(q, answers):
            continue
        qid = q.get("id")
        if qid in {"title", "applicationName", "businessUnit", "priority", "targetReleaseDate", "environment", "submitterName", "submitterEmail"}:
            continue
        val = answers.get(qid)
        missing = (len(val) == 0) if isinstance(val, list) else not str(val or "").strip()
        if missing:
            label = clean_string(q.get("label") or qid, 120)
            return False, 400, f"Required question is missing an answer: {label}"

    return (
        True,
        201,
        {
            "title": title,
            "applicationName": application_name,
            "businessUnit": business_unit,
            "category": category,
            "categoryLabel": matched.get("label", category),
            "priority": priority,
            "targetReleaseDate": target_release_date,
            "environment": environment,
            "submitterName": submitter_name,
            "submitterEmail": submitter_email,
            "answers": answers,
            "aiFollowUps": ai_followups,
        },
    )
