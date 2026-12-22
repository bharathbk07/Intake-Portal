"""Database action handlers for the Veritas NFT Application Intelligence Engine.
Separated from db_service.py to keep the persistence layer modular and maintainable."""

import json
import re
import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _norm_text(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", str(s or "").lower())).strip()


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def _jload(val: Any, default: Any) -> Any:
    if val is None or val == "":
        return default
    try:
        return json.loads(val)
    except Exception:
        return default


def _jdumps(val: Any) -> str:
    return json.dumps(val, ensure_ascii=False)


def _row_to_settings(row: sqlite3.Row) -> Dict[str, Any]:
    return {
        "pipelineEnabled": bool(row["pipeline_enabled"]),
        "schedulerEnabled": bool(row["scheduler_enabled"]),
        "scheduleHour": int(row["schedule_hour"]),
        "scheduleMinute": int(row["schedule_minute"]),
        "scheduleTimezone": row["schedule_timezone"],
        "maxConcurrentJobs": int(row["max_concurrent_jobs"]),
        "maxRetries": int(row["max_retries"]),
        "retryBackoffBaseMs": int(row["retry_backoff_base_ms"]),
        "jobTimeoutMs": int(row["job_timeout_ms"]),
        "leaseDurationMs": int(row["lease_duration_ms"]),
        "maxDocsPerSync": int(row["max_docs_per_sync"]),
        "maxDocBytes": int(row["max_doc_bytes"]),
        "maxAttachmentBytes": int(row["max_attachment_bytes"]),
        "attachmentsEnabled": bool(row["attachments_enabled"]),
        "chunkTokenBudget": int(row["chunk_token_budget"]),
        "chunkOverlapTokens": int(row["chunk_overlap_tokens"]),
        "retentionDays": int(row["retention_days"]),
        "freshnessThresholdHours": int(row["freshness_threshold_hours"]),
        "anonJobsPerAppWindowMinutes": int(row["anon_jobs_per_app_window_minutes"]),
        "anonMaxJobsPerHour": int(row["anon_max_jobs_per_hour"]),
        "perSourceRequestBudget": int(row["per_source_request_budget"]),
        "embeddingProvider": row["embedding_provider"],
        "embeddingModel": row["embedding_model"],
        "embeddingDimensions": int(row["embedding_dimensions"]),
        "tokenBudgetPerJob": int(row["token_budget_per_job"]),
        "aiCostLimitUsdPerDay": float(row["ai_cost_limit_usd_per_day"]),
        "stageModels": _jload(row["stage_models_json"], {}),
        "approvedAiDataPolicy": row["approved_ai_data_policy"],
        "lastScheduledRunDate": row["last_scheduled_run_date"],
        "updatedAt": row["updated_at"],
        "updatedBy": row["updated_by"],
    }


def _row_to_application(conn: sqlite3.Connection, row: sqlite3.Row, include_relations: bool = True) -> Dict[str, Any]:
    app_id = row["id"]
    out: Dict[str, Any] = {
        "id": app_id,
        "apmId": row["apm_id"],
        "name": row["name"],
        "businessDomain": row["business_domain"],
        "description": row["description"],
        "businessCriticality": row["business_criticality"],
        "ownerName": row["owner_name"],
        "ownerEmail": row["owner_email"],
        "engineeringTeam": row["engineering_team"],
        "environments": _jload(row["environments_json"], []),
        "techStack": _jload(row["tech_stack_json"], []),
        "repoRefs": _jload(row["repo_refs_json"], []),
        "approvedDocLinks": _jload(row["approved_doc_links_json"], []),
        "lifecycleStatus": row["lifecycle_status"],
        "allowedRoles": _jload(row["allowed_roles_json"], ["admin", "reviewer", "team_member"]),
        "allowedUserIds": _jload(row["allowed_user_ids_json"], []),
        "isDemoFixture": bool(row["is_demo_fixture"]),
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
        "createdBy": row["created_by"],
    }
    if include_relations:
        aliases = conn.execute(
            "SELECT id, alias FROM application_aliases WHERE application_id = ? ORDER BY alias;",
            (app_id,),
        ).fetchall()
        sources = conn.execute(
            """
            SELECT id, source_system, connection_id, scope_key, scope_label, filter_query,
                   approved, approved_by, approved_at, enabled, created_at, updated_at
            FROM application_sources WHERE application_id = ? ORDER BY source_system, scope_key;
            """,
            (app_id,),
        ).fetchall()
        links = conn.execute(
            """
            SELECT request_id, match_method, match_score, confirmation_status, confirmed_by, confirmed_at
            FROM application_request_links WHERE application_id = ? ORDER BY created_at DESC;
            """,
            (app_id,),
        ).fetchall()
        prof = conn.execute(
            "SELECT latest_version, coverage_json, freshness_json, data_source, is_synthetic, published_at FROM application_profiles WHERE application_id = ?;",
            (app_id,),
        ).fetchone()
        latest_job = conn.execute(
            "SELECT id, status, current_stage, trigger_type, created_at, completed_at FROM sync_jobs WHERE application_id = ? ORDER BY created_at DESC LIMIT 1;",
            (app_id,),
        ).fetchone()
        risk_count = conn.execute(
            "SELECT COUNT(*) FROM knowledge_facts WHERE application_id = ? AND is_active = 1 AND category = 'risk';",
            (app_id,),
        ).fetchone()[0]
        gap_count = conn.execute(
            "SELECT COUNT(*) FROM knowledge_gaps WHERE application_id = ? AND resolved = 0;",
            (app_id,),
        ).fetchone()[0]
        doc_jira = conn.execute(
            "SELECT COUNT(*) FROM source_documents WHERE source_system = 'jira' AND status = 'active' AND application_ids_json LIKE ?;",
            (f'%"{app_id}"%',),
        ).fetchone()[0]
        doc_conf = conn.execute(
            "SELECT COUNT(*) FROM source_documents WHERE source_system = 'confluence' AND status = 'active' AND application_ids_json LIKE ?;",
            (f'%"{app_id}"%',),
        ).fetchone()[0]

        out["aliases"] = [{"id": a["id"], "alias": a["alias"]} for a in aliases]
        out["sources"] = [
            {
                "id": s["id"],
                "sourceSystem": s["source_system"],
                "connectionId": s["connection_id"],
                "scopeKey": s["scope_key"],
                "scopeLabel": s["scope_label"],
                "filterQuery": s["filter_query"],
                "approved": bool(s["approved"]),
                "approvedBy": s["approved_by"],
                "approvedAt": s["approved_at"],
                "enabled": bool(s["enabled"]),
                "createdAt": s["created_at"],
                "updatedAt": s["updated_at"],
            }
            for s in sources
        ]
        out["requestLinks"] = [
            {
                "requestId": l["request_id"],
                "matchMethod": l["match_method"],
                "matchScore": float(l["match_score"]),
                "confirmationStatus": l["confirmation_status"],
                "confirmedBy": l["confirmed_by"],
                "confirmedAt": l["confirmed_at"],
            }
            for l in links
        ]
        out["requestCount"] = len(links)
        out["jiraSourceCount"] = sum(1 for s in sources if s["source_system"] == "jira" and s["enabled"])
        out["confluenceSourceCount"] = sum(1 for s in sources if s["source_system"] == "confluence" and s["enabled"])
        out["jiraDocCount"] = int(doc_jira)
        out["confluenceDocCount"] = int(doc_conf)
        out["riskCount"] = int(risk_count)
        out["gapCount"] = int(gap_count)
        out["profileVersion"] = int(prof["latest_version"]) if prof else 0
        out["coverage"] = _jload(prof["coverage_json"], {}) if prof else {}
        out["freshness"] = _jload(prof["freshness_json"], {}) if prof else {}
        out["lastSyncedAt"] = prof["published_at"] if prof else None
        out["profileDataSource"] = prof["data_source"] if prof else "none"
        out["profileIsSynthetic"] = bool(prof["is_synthetic"]) if prof else False
        out["latestJob"] = (
            {
                "id": latest_job["id"],
                "status": latest_job["status"],
                "currentStage": latest_job["current_stage"],
                "triggerType": latest_job["trigger_type"],
                "createdAt": latest_job["created_at"],
                "completedAt": latest_job["completed_at"],
            }
            if latest_job
            else None
        )
    return out


def _user_can_view_application(row: sqlite3.Row, viewer_role: Optional[str], viewer_id: Optional[str]) -> bool:
    if viewer_role == "admin":
        return True
    if not viewer_role or viewer_role not in ("reviewer", "team_member"):
        return False
    allowed_roles = _jload(row["allowed_roles_json"], ["admin", "reviewer", "team_member"])
    allowed_users = _jload(row["allowed_user_ids_json"], [])
    if allowed_users and viewer_id in allowed_users:
        return True
    if viewer_role in allowed_roles:
        return True
    return False


def _row_to_job(row: sqlite3.Row) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "applicationId": row["application_id"],
        "requestIds": _jload(row["request_ids_json"], []),
        "triggerType": row["trigger_type"],
        "status": row["status"],
        "currentStage": row["current_stage"],
        "dedupeKey": row["dedupe_key"],
        "attemptCount": int(row["attempt_count"]),
        "maxAttempts": int(row["max_attempts"]),
        "nextRunAt": row["next_run_at"],
        "progress": _jload(row["progress_json"], {}),
        "errorClassification": row["error_classification"],
        "errorMessage": row["error_message"],
        "checkpoint": _jload(row["checkpoint_json"], {}),
        "workerId": row["worker_id"],
        "leaseExpiresAt": row["lease_expires_at"],
        "heartbeatAt": row["heartbeat_at"],
        "correlationId": row["correlation_id"],
        "requestedBy": row["requested_by"],
        "createdAt": row["created_at"],
        "startedAt": row["started_at"],
        "completedAt": row["completed_at"],
        "updatedAt": row["updated_at"],
    }


def _record_audit(conn: sqlite3.Connection, payload: Dict[str, Any]) -> None:
    conn.execute(
        """
        INSERT INTO audit_events (
            id, actor_id, actor_name, actor_role, action, resource_type, resource_id,
            outcome, detail, correlation_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """,
        (
            _new_id("aud"),
            payload.get("actorId"),
            payload.get("actorName"),
            payload.get("actorRole"),
            str(payload.get("action") or "unknown")[:120],
            str(payload.get("resourceType") or "intelligence")[:64],
            payload.get("resourceId"),
            str(payload.get("outcome") or "ok")[:32],
            str(payload.get("detail") or "")[:500],
            payload.get("correlationId"),
            _utc_now(),
        ),
    )


def enqueue_outbox_for_request(
    conn: sqlite3.Connection,
    request_id: str,
    application_name: str,
    category: str,
    is_anonymous: bool = False,
) -> None:
    """Insert an intelligence discovery outbox record inside the SAME transaction
    as request creation so a successfully submitted request never loses its job."""
    now = _utc_now()
    corr_id = f"corr_{uuid.uuid4().hex[:16]}"
    payload = {
        "requestId": request_id,
        "applicationName": application_name,
        "category": category,
        "triggerType": "intake",
        "isAnonymous": bool(is_anonymous),
        "correlationId": corr_id,
    }
    conn.execute(
        """
        INSERT INTO transactional_outbox (
            id, event_type, aggregate_type, aggregate_id, payload_json, status, attempts, created_at
        ) VALUES (?, 'intake_submitted', 'request', ?, ?, 'pending', 0, ?);
        """,
        (_new_id("obx"), request_id, _jdumps(payload), now),
    )


def _enqueue_job_internal(conn: sqlite3.Connection, payload: Dict[str, Any]) -> Dict[str, Any]:
    now = _utc_now()
    settings_row = conn.execute("SELECT * FROM intelligence_settings WHERE id = 1;").fetchone()
    max_attempts = int(payload.get("maxAttempts") or (settings_row["max_retries"] if settings_row else 3))
    dedupe_key = payload.get("dedupeKey")
    active_statuses = (
        "queued", "running", "collecting", "processing", "indexing",
        "extracting", "validating", "publishing", "retrying",
    )

    if dedupe_key:
        placeholders = ",".join("?" for _ in active_statuses)
        existing = conn.execute(
            f"SELECT * FROM sync_jobs WHERE dedupe_key = ? AND status IN ({placeholders}) ORDER BY created_at DESC LIMIT 1;",
            (dedupe_key, *active_statuses),
        ).fetchone()
        if existing:
            # Attach any newly arriving request ID to the existing active job without duplicating ingestion
            new_req_ids = payload.get("requestIds") or []
            if new_req_ids:
                current_ids = _jload(existing["request_ids_json"], [])
                merged = list(dict.fromkeys([*current_ids, *new_req_ids]))
                if merged != current_ids:
                    conn.execute(
                        "UPDATE sync_jobs SET request_ids_json = ?, updated_at = ? WHERE id = ?;",
                        (_jdumps(merged), now, existing["id"]),
                    )
                    existing = conn.execute("SELECT * FROM sync_jobs WHERE id = ?;", (existing["id"],)).fetchone()
            return {"deduplicated": True, "job": _row_to_job(existing)}

    # Check anonymous quota before creating intake-triggered jobs
    if payload.get("isAnonymous") and settings_row:
        window_mins = max(1, int(settings_row["anon_jobs_per_app_window_minutes"]))
        max_per_hour = max(1, int(settings_row["anon_max_jobs_per_hour"]))
        hour_ago = (datetime.now(timezone.utc) - timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
        recent_count = conn.execute(
            "SELECT COUNT(*) FROM sync_jobs WHERE trigger_type = 'intake' AND created_at >= ?;",
            (hour_ago,),
        ).fetchone()[0]
        if recent_count >= max_per_hour:
            return {"deduplicated": False, "quotaExceeded": True, "job": None}
        if payload.get("applicationId"):
            win_ago = (datetime.now(timezone.utc) - timedelta(minutes=window_mins)).strftime("%Y-%m-%dT%H:%M:%SZ")
            recent_app = conn.execute(
                "SELECT * FROM sync_jobs WHERE application_id = ? AND trigger_type = 'intake' AND created_at >= ? ORDER BY created_at DESC LIMIT 1;",
                (payload["applicationId"], win_ago),
            ).fetchone()
            if recent_app:
                current_ids = _jload(recent_app["request_ids_json"], [])
                merged = list(dict.fromkeys([*current_ids, *(payload.get("requestIds") or [])]))
                conn.execute(
                    "UPDATE sync_jobs SET request_ids_json = ?, updated_at = ? WHERE id = ?;",
                    (_jdumps(merged), now, recent_app["id"]),
                )
                recent_app = conn.execute("SELECT * FROM sync_jobs WHERE id = ?;", (recent_app["id"],)).fetchone()
                return {"deduplicated": True, "job": _row_to_job(recent_app)}

    job_id = _new_id("job")
    corr_id = payload.get("correlationId") or f"corr_{uuid.uuid4().hex[:16]}"
    status = payload.get("initialStatus") or "queued"
    conn.execute(
        """
        INSERT INTO sync_jobs (
            id, application_id, request_ids_json, trigger_type, status, current_stage,
            dedupe_key, attempt_count, max_attempts, next_run_at, progress_json,
            checkpoint_json, correlation_id, requested_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, '{}', '{}', ?, ?, ?, ?);
        """,
        (
            job_id,
            payload.get("applicationId"),
            _jdumps(payload.get("requestIds") or []),
            payload.get("triggerType") or "manual_refresh",
            status,
            status,
            dedupe_key,
            max_attempts,
            payload.get("nextRunAt") or now,
            corr_id,
            payload.get("requestedBy"),
            now,
            now,
        ),
    )
    conn.execute(
        "INSERT INTO job_events (id, job_id, stage, level, message, meta_json, created_at) VALUES (?, ?, ?, 'info', ?, '{}', ?);",
        (_new_id("jev"), job_id, status, f"Job created via trigger '{payload.get('triggerType') or 'manual_refresh'}'.", now),
    )
    row = conn.execute("SELECT * FROM sync_jobs WHERE id = ?;", (job_id,)).fetchone()
    return {"deduplicated": False, "job": _row_to_job(row)}


def handle_intel_action(conn: sqlite3.Connection, action: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    now = _utc_now()

    if action == "intel_get_settings":
        row = conn.execute("SELECT * FROM intelligence_settings WHERE id = 1;").fetchone()
        return {"ok": True, "data": _row_to_settings(row)}

    if action == "intel_update_settings":
        allowed_fields = {
            "pipelineEnabled": ("pipeline_enabled", lambda v: 1 if bool(v) else 0),
            "schedulerEnabled": ("scheduler_enabled", lambda v: 1 if bool(v) else 0),
            "scheduleHour": ("schedule_hour", lambda v: max(0, min(23, int(v)))),
            "scheduleMinute": ("schedule_minute", lambda v: max(0, min(59, int(v)))),
            "scheduleTimezone": ("schedule_timezone", lambda v: str(v or "UTC")[:64]),
            "maxConcurrentJobs": ("max_concurrent_jobs", lambda v: max(1, min(10, int(v)))),
            "maxRetries": ("max_retries", lambda v: max(0, min(8, int(v)))),
            "retryBackoffBaseMs": ("retry_backoff_base_ms", lambda v: max(1000, min(60000, int(v)))),
            "jobTimeoutMs": ("job_timeout_ms", lambda v: max(10000, min(600000, int(v)))),
            "leaseDurationMs": ("lease_duration_ms", lambda v: max(10000, min(300000, int(v)))),
            "maxDocsPerSync": ("max_docs_per_sync", lambda v: max(1, min(2000, int(v)))),
            "maxDocBytes": ("max_doc_bytes", lambda v: max(4096, min(5242880, int(v)))),
            "maxAttachmentBytes": ("max_attachment_bytes", lambda v: max(0, min(20971520, int(v)))),
            "attachmentsEnabled": ("attachments_enabled", lambda v: 1 if bool(v) else 0),
            "chunkTokenBudget": ("chunk_token_budget", lambda v: max(100, min(2000, int(v)))),
            "chunkOverlapTokens": ("chunk_overlap_tokens", lambda v: max(0, min(400, int(v)))),
            "retentionDays": ("retention_days", lambda v: max(7, min(3650, int(v)))),
            "freshnessThresholdHours": ("freshness_threshold_hours", lambda v: max(1, min(720, int(v)))),
            "anonJobsPerAppWindowMinutes": ("anon_jobs_per_app_window_minutes", lambda v: max(1, min(1440, int(v)))),
            "anonMaxJobsPerHour": ("anon_max_jobs_per_hour", lambda v: max(1, min(500, int(v)))),
            "perSourceRequestBudget": ("per_source_request_budget", lambda v: max(1, min(1000, int(v)))),
            "embeddingProvider": ("embedding_provider", lambda v: str(v or "none")[:64]),
            "embeddingModel": ("embedding_model", lambda v: str(v or "")[:120]),
            "embeddingDimensions": ("embedding_dimensions", lambda v: max(0, min(4096, int(v)))),
            "tokenBudgetPerJob": ("token_budget_per_job", lambda v: max(1000, min(500000, int(v)))),
            "aiCostLimitUsdPerDay": ("ai_cost_limit_usd_per_day", lambda v: max(0.0, min(1000.0, float(v)))),
            "stageModels": ("stage_models_json", lambda v: _jdumps(v if isinstance(v, dict) else {})),
            "approvedAiDataPolicy": ("approved_ai_data_policy", lambda v: str(v or "fail_closed_unconfigured")[:64]),
            "lastScheduledRunDate": ("last_scheduled_run_date", lambda v: str(v)[:32] if v else None),
        }
        sets = []
        vals: List[Any] = []
        for js_key, (col, conv) in allowed_fields.items():
            if js_key in payload:
                sets.append(f"{col} = ?")
                vals.append(conv(payload[js_key]))
        if sets:
            sets.extend(["updated_at = ?", "updated_by = ?"])
            vals.extend([now, payload.get("updatedBy") or "admin"])
            conn.execute(f"UPDATE intelligence_settings SET {', '.join(sets)} WHERE id = 1;", vals)
            _record_audit(conn, {
                "actorId": payload.get("actorId"),
                "actorName": payload.get("updatedBy"),
                "actorRole": "admin",
                "action": "update_intelligence_settings",
                "resourceType": "intelligence_settings",
                "resourceId": "1",
                "detail": f"Updated keys: {', '.join(k for k in payload.keys() if k in allowed_fields)}",
            })
        row = conn.execute("SELECT * FROM intelligence_settings WHERE id = 1;").fetchone()
        return {"ok": True, "data": _row_to_settings(row)}

    # --- Applications Registry ---
    if action == "intel_list_applications":
        demo_mode = bool(payload.get("demoMode"))
        viewer_role = payload.get("viewerRole")
        viewer_id = payload.get("viewerId")
        search = (payload.get("search") or "").strip().lower()
        rows = conn.execute("SELECT * FROM applications ORDER BY updated_at DESC;").fetchall()
        items = []
        for r in rows:
            if not demo_mode and bool(r["is_demo_fixture"]):
                continue
            if not _user_can_view_application(r, viewer_role, viewer_id):
                continue
            if search:
                hay = f"{r['name']} {r['apm_id'] or ''} {r['business_domain']} {r['engineering_team']}".lower()
                if search not in hay:
                    continue
            items.append(_row_to_application(conn, r, include_relations=True))
        return {"ok": True, "data": items}

    if action == "intel_get_application":
        app_id = str(payload.get("id") or "")
        row = conn.execute("SELECT * FROM applications WHERE id = ?;", (app_id,)).fetchone()
        if not row:
            return {"ok": False, "statusCode": 404, "error": "Application not found."}
        if not bool(payload.get("demoMode")) and bool(row["is_demo_fixture"]):
            return {"ok": False, "statusCode": 404, "error": "Application not found."}
        if payload.get("viewerRole") and not _user_can_view_application(row, payload.get("viewerRole"), payload.get("viewerId")):
            return {"ok": False, "statusCode": 403, "error": "Access denied for this application."}
        return {"ok": True, "data": _row_to_application(conn, row, include_relations=True)}

    if action == "intel_upsert_application":
        name = str(payload.get("name") or "").strip()[:140]
        if not name:
            return {"ok": False, "statusCode": 400, "error": "Application name is required."}
        app_id = str(payload.get("id") or "").strip()[:64] or _new_id("app")
        existing = conn.execute("SELECT id FROM applications WHERE id = ?;", (app_id,)).fetchone()
        norm_name = _norm_text(name)
        crit = payload.get("businessCriticality") or "medium"
        if crit not in ("critical", "high", "medium", "low"):
            crit = "medium"
        lifecycle = payload.get("lifecycleStatus") or "active"
        if lifecycle not in ("active", "pending_confirmation", "deprecated", "archived"):
            lifecycle = "active"
        if existing:
            conn.execute(
                """
                UPDATE applications SET
                    apm_id = ?, name = ?, normalized_name = ?, business_domain = ?, description = ?,
                    business_criticality = ?, owner_name = ?, owner_email = ?, engineering_team = ?,
                    environments_json = ?, tech_stack_json = ?, repo_refs_json = ?, approved_doc_links_json = ?,
                    lifecycle_status = ?, allowed_roles_json = ?, allowed_user_ids_json = ?, updated_at = ?
                WHERE id = ?;
                """,
                (
                    payload.get("apmId"), name, norm_name,
                    str(payload.get("businessDomain") or "")[:120],
                    str(payload.get("description") or "")[:1000],
                    crit,
                    str(payload.get("ownerName") or "")[:120],
                    str(payload.get("ownerEmail") or "")[:160],
                    str(payload.get("engineeringTeam") or "")[:120],
                    _jdumps(payload.get("environments") or []),
                    _jdumps(payload.get("techStack") or []),
                    _jdumps(payload.get("repoRefs") or []),
                    _jdumps(payload.get("approvedDocLinks") or []),
                    lifecycle,
                    _jdumps(payload.get("allowedRoles") or ["admin", "reviewer", "team_member"]),
                    _jdumps(payload.get("allowedUserIds") or []),
                    now, app_id,
                ),
            )
        else:
            conn.execute(
                """
                INSERT INTO applications (
                    id, apm_id, name, normalized_name, business_domain, description,
                    business_criticality, owner_name, owner_email, engineering_team,
                    environments_json, tech_stack_json, repo_refs_json, approved_doc_links_json,
                    lifecycle_status, allowed_roles_json, allowed_user_ids_json,
                    is_demo_fixture, created_at, updated_at, created_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    app_id, payload.get("apmId"), name, norm_name,
                    str(payload.get("businessDomain") or "")[:120],
                    str(payload.get("description") or "")[:1000],
                    crit,
                    str(payload.get("ownerName") or "")[:120],
                    str(payload.get("ownerEmail") or "")[:160],
                    str(payload.get("engineeringTeam") or "")[:120],
                    _jdumps(payload.get("environments") or []),
                    _jdumps(payload.get("techStack") or []),
                    _jdumps(payload.get("repoRefs") or []),
                    _jdumps(payload.get("approvedDocLinks") or []),
                    lifecycle,
                    _jdumps(payload.get("allowedRoles") or ["admin", "reviewer", "team_member"]),
                    _jdumps(payload.get("allowedUserIds") or []),
                    1 if payload.get("isDemoFixture") else 0,
                    now, now, payload.get("createdBy"),
                ),
            )
        for alias in (payload.get("aliases") or []):
            a_str = str(alias or "").strip()[:120]
            if a_str:
                conn.execute(
                    "INSERT OR IGNORE INTO application_aliases (id, application_id, alias, normalized_alias, created_at) VALUES (?, ?, ?, ?, ?);",
                    (_new_id("ali"), app_id, a_str, _norm_text(a_str), now),
                )
        row = conn.execute("SELECT * FROM applications WHERE id = ?;", (app_id,)).fetchone()
        return {"ok": True, "data": _row_to_application(conn, row, include_relations=True)}

    if action == "intel_delete_application":
        app_id = str(payload.get("id") or "")
        conn.execute("DELETE FROM applications WHERE id = ?;", (app_id,))
        return {"ok": True, "data": {"deletedId": app_id}}

    if action == "intel_add_alias":
        app_id = str(payload.get("applicationId") or "")
        alias = str(payload.get("alias") or "").strip()[:120]
        if not app_id or not alias:
            return {"ok": False, "statusCode": 400, "error": "Application ID and alias are required."}
        conn.execute(
            "INSERT OR IGNORE INTO application_aliases (id, application_id, alias, normalized_alias, created_at) VALUES (?, ?, ?, ?, ?);",
            (_new_id("ali"), app_id, alias, _norm_text(alias), now),
        )
        row = conn.execute("SELECT * FROM applications WHERE id = ?;", (app_id,)).fetchone()
        return {"ok": True, "data": _row_to_application(conn, row, include_relations=True)} if row else {"ok": False, "statusCode": 404, "error": "Application not found."}

    if action == "intel_upsert_app_source":
        app_id = str(payload.get("applicationId") or "")
        sys_name = str(payload.get("sourceSystem") or "").lower()
        scope_key = str(payload.get("scopeKey") or "").strip().upper()[:40]
        if not app_id or sys_name not in ("jira", "confluence") or not scope_key:
            return {"ok": False, "statusCode": 400, "error": "Valid applicationId, sourceSystem, and scopeKey are required."}
        approved = 1 if payload.get("approved") else 0
        existing = conn.execute(
            "SELECT id FROM application_sources WHERE application_id = ? AND source_system = ? AND scope_key = ?;",
            (app_id, sys_name, scope_key),
        ).fetchone()
        if existing:
            conn.execute(
                """
                UPDATE application_sources SET
                    connection_id = ?, scope_label = ?, filter_query = ?,
                    approved = ?, approved_by = ?, approved_at = ?, enabled = ?, updated_at = ?
                WHERE id = ?;
                """,
                (
                    payload.get("connectionId"),
                    str(payload.get("scopeLabel") or scope_key)[:120],
                    str(payload.get("filterQuery") or "")[:300],
                    approved,
                    payload.get("approvedBy") if approved else None,
                    now if approved else None,
                    1 if payload.get("enabled", True) else 0,
                    now,
                    existing["id"],
                ),
            )
        else:
            conn.execute(
                """
                INSERT INTO application_sources (
                    id, application_id, source_system, connection_id, scope_key, scope_label,
                    filter_query, approved, approved_by, approved_at, enabled, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    _new_id("src"), app_id, sys_name, payload.get("connectionId"), scope_key,
                    str(payload.get("scopeLabel") or scope_key)[:120],
                    str(payload.get("filterQuery") or "")[:300],
                    approved,
                    payload.get("approvedBy") if approved else None,
                    now if approved else None,
                    1 if payload.get("enabled", True) else 0,
                    now, now,
                ),
            )
        row = conn.execute("SELECT * FROM applications WHERE id = ?;", (app_id,)).fetchone()
        return {"ok": True, "data": _row_to_application(conn, row, include_relations=True)} if row else {"ok": False, "statusCode": 404, "error": "Application not found."}

    if action == "intel_link_request":
        app_id = str(payload.get("applicationId") or "")
        req_id = str(payload.get("requestId") or "")
        conf = payload.get("confirmationStatus") or "confirmed"
        if conf not in ("confirmed", "pending_review", "rejected"):
            conf = "pending_review"
        conn.execute(
            """
            INSERT INTO application_request_links (
                id, application_id, request_id, match_method, match_score,
                confirmation_status, confirmed_by, confirmed_at, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(application_id, request_id) DO UPDATE SET
                match_method = excluded.match_method,
                match_score = excluded.match_score,
                confirmation_status = excluded.confirmation_status,
                confirmed_by = excluded.confirmed_by,
                confirmed_at = excluded.confirmed_at;
            """,
            (
                _new_id("lnk"), app_id, req_id,
                str(payload.get("matchMethod") or "manual")[:64],
                float(payload.get("matchScore") or 1.0),
                conf,
                payload.get("confirmedBy") if conf == "confirmed" else None,
                now if conf == "confirmed" else None,
                now,
            ),
        )
        return {"ok": True, "data": {"applicationId": app_id, "requestId": req_id, "confirmationStatus": conf}}

    # --- Transactional Outbox & Durable Job Queue ---
    if action == "intel_enqueue_job":
        res = _enqueue_job_internal(conn, payload)
        return {"ok": True, "data": res}

    if action == "intel_process_outbox":
        rows = conn.execute(
            "SELECT * FROM transactional_outbox WHERE status = 'pending' ORDER BY created_at ASC LIMIT ?;",
            (max(1, min(50, int(payload.get("limit") or 20))),),
        ).fetchall()
        enqueued = []
        for row in rows:
            ev = _jload(row["payload_json"], {})
            job_res = _enqueue_job_internal(conn, {
                "requestIds": [ev.get("requestId")] if ev.get("requestId") else [],
                "triggerType": ev.get("triggerType") or "intake",
                "dedupeKey": f"intake:{_norm_text(ev.get('applicationName') or ev.get('requestId'))}" if ev.get("applicationName") else None,
                "isAnonymous": bool(ev.get("isAnonymous")),
                "correlationId": ev.get("correlationId"),
                "requestedBy": "system_outbox",
            })
            conn.execute(
                "UPDATE transactional_outbox SET status = 'processed', attempts = attempts + 1, processed_at = ? WHERE id = ?;",
                (now, row["id"]),
            )
            if job_res.get("job"):
                enqueued.append(job_res["job"])
        return {"ok": True, "data": {"processedOutbox": len(rows), "jobs": enqueued}}

    if action == "intel_recover_stale_jobs":
        stale_before = now
        active_states = ("running", "collecting", "processing", "indexing", "extracting", "validating", "publishing")
        ph = ",".join("?" for _ in active_states)
        rows = conn.execute(
            f"SELECT * FROM sync_jobs WHERE status IN ({ph}) AND lease_expires_at IS NOT NULL AND lease_expires_at < ?;",
            (*active_states, stale_before),
        ).fetchall()
        recovered = 0
        for row in rows:
            if int(row["attempt_count"]) >= int(row["max_attempts"]):
                conn.execute(
                    "UPDATE sync_jobs SET status = 'failed', error_classification = 'worker_timeout', error_message = 'Worker lease expired after max attempts.', worker_id = NULL, lease_expires_at = NULL, completed_at = ?, updated_at = ? WHERE id = ?;",
                    (now, now, row["id"]),
                )
            else:
                conn.execute(
                    "UPDATE sync_jobs SET status = 'retrying', next_run_at = ?, worker_id = NULL, lease_expires_at = NULL, updated_at = ? WHERE id = ?;",
                    (now, now, row["id"]),
                )
            conn.execute(
                "INSERT INTO job_events (id, job_id, stage, level, message, meta_json, created_at) VALUES (?, ?, 'recovery', 'warn', 'Recovered stale worker lease.', '{}', ?);",
                (_new_id("jev"), row["id"], now),
            )
            recovered += 1
        return {"ok": True, "data": {"recovered": recovered}}

    if action == "intel_claim_next_job":
        worker_id = str(payload.get("workerId") or "node-worker-1")[:64]
        lease_ms = max(10000, int(payload.get("leaseDurationMs") or 60000))
        lease_until = (datetime.now(timezone.utc) + timedelta(milliseconds=lease_ms)).strftime("%Y-%m-%dT%H:%M:%SZ")
        row = conn.execute(
            """
            SELECT * FROM sync_jobs
            WHERE status IN ('queued', 'retrying') AND (next_run_at IS NULL OR next_run_at <= ?)
            ORDER BY created_at ASC LIMIT 1;
            """,
            (now,),
        ).fetchone()
        if not row:
            return {"ok": True, "data": None}
        # Respect per-application concurrency lock
        if row["application_id"]:
            busy = conn.execute(
                """
                SELECT id FROM sync_jobs
                WHERE application_id = ? AND id != ?
                  AND status IN ('running','collecting','processing','indexing','extracting','validating','publishing')
                LIMIT 1;
                """,
                (row["application_id"], row["id"]),
            ).fetchone()
            if busy:
                return {"ok": True, "data": None}
        updated = conn.execute(
            """
            UPDATE sync_jobs SET
                status = 'running', current_stage = 'running', worker_id = ?,
                lease_expires_at = ?, heartbeat_at = ?, started_at = COALESCE(started_at, ?),
                attempt_count = attempt_count + 1, updated_at = ?
            WHERE id = ? AND status IN ('queued', 'retrying');
            """,
            (worker_id, lease_until, now, now, now, row["id"]),
        )
        if updated.rowcount == 0:
            return {"ok": True, "data": None}
        job_row = conn.execute("SELECT * FROM sync_jobs WHERE id = ?;", (row["id"],)).fetchone()
        conn.execute(
            "INSERT INTO sync_job_attempts (id, job_id, attempt_number, worker_id, status, started_at) VALUES (?, ?, ?, ?, 'running', ?);",
            (_new_id("jat"), row["id"], int(job_row["attempt_count"]), worker_id, now),
        )
        return {"ok": True, "data": _row_to_job(job_row)}

    if action == "intel_update_job":
        job_id = str(payload.get("id") or "")
        row = conn.execute("SELECT * FROM sync_jobs WHERE id = ?;", (job_id,)).fetchone()
        if not row:
            return {"ok": False, "statusCode": 404, "error": "Job not found."}
        sets = ["updated_at = ?", "heartbeat_at = ?"]
        vals: List[Any] = [now, now]
        for js_key, col, conv in [
            ("applicationId", "application_id", lambda v: v),
            ("status", "status", str),
            ("currentStage", "current_stage", str),
            ("progress", "progress_json", _jdumps),
            ("checkpoint", "checkpoint_json", _jdumps),
            ("errorClassification", "error_classification", lambda v: v),
            ("errorMessage", "error_message", lambda v: str(v)[:500] if v else None),
            ("nextRunAt", "next_run_at", lambda v: v),
            ("completedAt", "completed_at", lambda v: v),
            ("workerId", "worker_id", lambda v: v),
            ("leaseExpiresAt", "lease_expires_at", lambda v: v),
        ]:
            if js_key in payload:
                sets.append(f"{col} = ?")
                vals.append(conv(payload[js_key]))
        vals.append(job_id)
        conn.execute(f"UPDATE sync_jobs SET {', '.join(sets)} WHERE id = ?;", vals)
        if payload.get("eventMessage"):
            conn.execute(
                "INSERT INTO job_events (id, job_id, stage, level, message, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?);",
                (
                    _new_id("jev"), job_id,
                    str(payload.get("currentStage") or row["current_stage"])[:48],
                    str(payload.get("eventLevel") or "info")[:16],
                    str(payload.get("eventMessage"))[:400],
                    _jdumps(payload.get("eventMeta") or {}),
                    now,
                ),
            )
        if payload.get("stageCheckpoint"):
            sc = payload["stageCheckpoint"]
            conn.execute(
                """
                INSERT INTO sync_stage_checkpoints (id, job_id, stage, status, checkpoint_json, completed_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(job_id, stage) DO UPDATE SET status = excluded.status, checkpoint_json = excluded.checkpoint_json, completed_at = excluded.completed_at;
                """,
                (_new_id("scp"), job_id, str(sc["stage"]), str(sc.get("status") or "completed"), _jdumps(sc.get("data") or {}), now),
            )
        updated = conn.execute("SELECT * FROM sync_jobs WHERE id = ?;", (job_id,)).fetchone()
        return {"ok": True, "data": _row_to_job(updated)}

    if action == "intel_list_jobs":
        app_id = payload.get("applicationId")
        status_filter = payload.get("status")
        limit = max(1, min(100, int(payload.get("limit") or 50)))
        where = []
        args: List[Any] = []
        if app_id:
            where.append("application_id = ?")
            args.append(app_id)
        if status_filter:
            where.append("status = ?")
            args.append(status_filter)
        wsql = f"WHERE {' AND '.join(where)}" if where else ""
        rows = conn.execute(f"SELECT * FROM sync_jobs {wsql} ORDER BY created_at DESC LIMIT ?;", (*args, limit)).fetchall()
        return {"ok": True, "data": [_row_to_job(r) for r in rows]}

    if action == "intel_get_job":
        job_id = str(payload.get("id") or "")
        row = conn.execute("SELECT * FROM sync_jobs WHERE id = ?;", (job_id,)).fetchone()
        if not row:
            return {"ok": False, "statusCode": 404, "error": "Job not found."}
        events = conn.execute("SELECT * FROM job_events WHERE job_id = ? ORDER BY created_at ASC;", (job_id,)).fetchall()
        stages = conn.execute("SELECT * FROM sync_stage_checkpoints WHERE job_id = ? ORDER BY completed_at ASC;", (job_id,)).fetchall()
        out = _row_to_job(row)
        out["events"] = [
            {"id": e["id"], "stage": e["stage"], "level": e["level"], "message": e["message"], "meta": _jload(e["meta_json"], {}), "createdAt": e["created_at"]}
            for e in events
        ]
        out["stageCheckpoints"] = [
            {"stage": s["stage"], "status": s["status"], "data": _jload(s["checkpoint_json"], {}), "completedAt": s["completed_at"]}
            for s in stages
        ]
        return {"ok": True, "data": out}

    if action == "intel_retry_job":
        job_id = str(payload.get("id") or "")
        row = conn.execute("SELECT * FROM sync_jobs WHERE id = ?;", (job_id,)).fetchone()
        if not row:
            return {"ok": False, "statusCode": 404, "error": "Job not found."}
        if row["status"] not in ("failed", "partially_completed", "cancelled", "awaiting_authorization", "awaiting_app_confirmation"):
            return {"ok": False, "statusCode": 400, "error": f"Job in status '{row['status']}' cannot be retried."}
        conn.execute(
            "UPDATE sync_jobs SET status = 'queued', current_stage = 'queued', next_run_at = ?, error_message = NULL, error_classification = NULL, worker_id = NULL, lease_expires_at = NULL, completed_at = NULL, updated_at = ? WHERE id = ?;",
            (now, now, job_id),
        )
        conn.execute(
            "INSERT INTO job_events (id, job_id, stage, level, message, meta_json, created_at) VALUES (?, ?, 'queued', 'info', ?, '{}', ?);",
            (_new_id("jev"), job_id, f"Manual retry requested by {payload.get('requestedBy') or 'admin'}.", now),
        )
        _record_audit(conn, {
            "actorId": payload.get("actorId"), "actorName": payload.get("requestedBy"),
            "actorRole": payload.get("actorRole") or "admin",
            "action": "retry_intelligence_job", "resourceType": "sync_job", "resourceId": job_id,
        })
        return {"ok": True, "data": _row_to_job(conn.execute("SELECT * FROM sync_jobs WHERE id = ?;", (job_id,)).fetchone())}

    if action == "intel_cancel_job":
        job_id = str(payload.get("id") or "")
        row = conn.execute("SELECT * FROM sync_jobs WHERE id = ?;", (job_id,)).fetchone()
        if not row:
            return {"ok": False, "statusCode": 404, "error": "Job not found."}
        if row["status"] in ("completed", "cancelled"):
            return {"ok": False, "statusCode": 400, "error": f"Job already in terminal status '{row['status']}'."}
        conn.execute(
            "UPDATE sync_jobs SET status = 'cancelled', current_stage = 'cancelled', worker_id = NULL, lease_expires_at = NULL, completed_at = ?, updated_at = ? WHERE id = ?;",
            (now, now, job_id),
        )
        conn.execute(
            "INSERT INTO job_events (id, job_id, stage, level, message, meta_json, created_at) VALUES (?, ?, 'cancelled', 'warn', ?, '{}', ?);",
            (_new_id("jev"), job_id, f"Cancelled by {payload.get('requestedBy') or 'admin'}.", now),
        )
        _record_audit(conn, {
            "actorId": payload.get("actorId"), "actorName": payload.get("requestedBy"),
            "actorRole": payload.get("actorRole") or "admin",
            "action": "cancel_intelligence_job", "resourceType": "sync_job", "resourceId": job_id,
        })
        return {"ok": True, "data": _row_to_job(conn.execute("SELECT * FROM sync_jobs WHERE id = ?;", (job_id,)).fetchone())}

    # --- Source Sync Checkpoints ---
    if action == "intel_get_source_checkpoint":
        row = conn.execute(
            "SELECT * FROM source_sync_checkpoints WHERE application_id = ? AND source_system = ? AND connection_id = ? AND scope_key = ?;",
            (payload["applicationId"], payload["sourceSystem"], payload.get("connectionId") or "default", payload["scopeKey"]),
        ).fetchone()
        if not row:
            return {"ok": True, "data": None}
        return {"ok": True, "data": {
            "lastSuccessfulSyncAt": row["last_successful_sync_at"],
            "watermarkModifiedAt": row["watermark_modified_at"],
            "cursorToken": row["cursor_token"],
            "lastReconciliationAt": row["last_reconciliation_at"],
            "lastError": row["last_error"],
            "consecutiveFailures": int(row["consecutive_failures"]),
        }}

    if action == "intel_upsert_source_checkpoint":
        conn.execute(
            """
            INSERT INTO source_sync_checkpoints (
                id, application_id, source_system, connection_id, scope_key,
                last_successful_sync_at, watermark_modified_at, cursor_token,
                last_reconciliation_at, last_error, consecutive_failures, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(application_id, source_system, connection_id, scope_key) DO UPDATE SET
                last_successful_sync_at = COALESCE(excluded.last_successful_sync_at, source_sync_checkpoints.last_successful_sync_at),
                watermark_modified_at = COALESCE(excluded.watermark_modified_at, source_sync_checkpoints.watermark_modified_at),
                cursor_token = excluded.cursor_token,
                last_reconciliation_at = COALESCE(excluded.last_reconciliation_at, source_sync_checkpoints.last_reconciliation_at),
                last_error = excluded.last_error,
                consecutive_failures = excluded.consecutive_failures,
                updated_at = excluded.updated_at;
            """,
            (
                _new_id("sck"), payload["applicationId"], payload["sourceSystem"],
                payload.get("connectionId") or "default", payload["scopeKey"],
                payload.get("lastSuccessfulSyncAt"), payload.get("watermarkModifiedAt"),
                payload.get("cursorToken"), payload.get("lastReconciliationAt"),
                payload.get("lastError"), int(payload.get("consecutiveFailures") or 0), now,
            ),
        )
        return {"ok": True, "data": True}

    # --- Raw Documents & Versioning ---
    if action == "intel_upsert_source_document":
        doc = payload.get("document") or {}
        src_sys = doc.get("sourceSystem")
        ext_id = str(doc.get("externalDocId") or "")
        inst_id = str(doc.get("sourceInstanceId") or "default")
        app_id = payload.get("applicationId")
        existing = conn.execute(
            "SELECT * FROM source_documents WHERE source_system = ? AND source_instance_id = ? AND external_doc_id = ?;",
            (src_sys, inst_id, ext_id),
        ).fetchone()

        changed = False
        is_new = False
        if existing:
            doc_id = existing["id"]
            app_ids = _jload(existing["application_ids_json"], [])
            if app_id and app_id not in app_ids:
                app_ids.append(app_id)
            if existing["content_hash"] != doc.get("contentHash") or existing["status"] != "active":
                changed = True
                # Capture new version in history
                conn.execute(
                    """
                    INSERT INTO source_document_versions (
                        id, document_id, source_version, content_hash, title,
                        raw_content, normalized_content, metadata_json, captured_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
                    """,
                    (
                        _new_id("ver"), doc_id, str(doc.get("sourceVersion") or "1"),
                        doc["contentHash"], str(doc.get("title") or ext_id)[:300],
                        str(doc.get("rawContent") or ""), str(doc.get("normalizedContent") or ""),
                        _jdumps(doc.get("metadata") or {}), now,
                    ),
                )
            conn.execute(
                """
                UPDATE source_documents SET
                    scope_key = ?, source_url = ?, title = ?, raw_content = ?, normalized_content = ?,
                    content_type = ?, source_version = ?, content_hash = ?, source_modified_at = ?,
                    last_synced_at = ?, parent_external_id = ?, metadata_json = ?, status = 'active',
                    processing_status = ?, quality_flags_json = ?, application_ids_json = ?
                WHERE id = ?;
                """,
                (
                    str(doc.get("scopeKey") or ""), doc.get("sourceUrl"),
                    str(doc.get("title") or ext_id)[:300],
                    str(doc.get("rawContent") or ""), str(doc.get("normalizedContent") or ""),
                    str(doc.get("contentType") or "text/plain"), str(doc.get("sourceVersion") or "1"),
                    doc["contentHash"], doc.get("sourceModifiedAt"), now,
                    doc.get("parentExternalId"), _jdumps(doc.get("metadata") or {}),
                    "pending" if changed else "skipped_unchanged",
                    _jdumps(doc.get("qualityFlags") or []), _jdumps(app_ids), doc_id,
                ),
            )
        else:
            is_new = True
            changed = True
            doc_id = _new_id("doc")
            app_ids = [app_id] if app_id else []
            conn.execute(
                """
                INSERT INTO source_documents (
                    id, source_system, source_instance_id, external_doc_id, scope_key,
                    source_url, title, raw_content, normalized_content, content_type,
                    source_version, content_hash, source_created_at, source_modified_at,
                    retrieved_at, last_synced_at, parent_external_id, metadata_json,
                    status, processing_status, quality_flags_json, application_ids_json, is_demo_fixture
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'pending', ?, ?, ?);
                """,
                (
                    doc_id, src_sys, inst_id, ext_id, str(doc.get("scopeKey") or ""),
                    doc.get("sourceUrl"), str(doc.get("title") or ext_id)[:300],
                    str(doc.get("rawContent") or ""), str(doc.get("normalizedContent") or ""),
                    str(doc.get("contentType") or "text/plain"), str(doc.get("sourceVersion") or "1"),
                    doc["contentHash"], doc.get("sourceCreatedAt"), doc.get("sourceModifiedAt"),
                    now, now, doc.get("parentExternalId"), _jdumps(doc.get("metadata") or {}),
                    _jdumps(doc.get("qualityFlags") or []), _jdumps(app_ids),
                    1 if doc.get("isDemoFixture") else 0,
                ),
            )
            conn.execute(
                """
                INSERT INTO source_document_versions (
                    id, document_id, source_version, content_hash, title,
                    raw_content, normalized_content, metadata_json, captured_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    _new_id("ver"), doc_id, str(doc.get("sourceVersion") or "1"),
                    doc["contentHash"], str(doc.get("title") or ext_id)[:300],
                    str(doc.get("rawContent") or ""), str(doc.get("normalizedContent") or ""),
                    _jdumps(doc.get("metadata") or {}), now,
                ),
            )

        # Store permission metadata (defaulting safely to internal roles if not provided)
        perms = doc.get("permissions") or [{"principalType": "role", "principalId": r} for r in ("admin", "reviewer", "team_member")]
        conn.execute("UPDATE source_document_permissions SET revoked = 1 WHERE document_id = ?;", (doc_id,))
        for p in perms:
            conn.execute(
                """
                INSERT INTO source_document_permissions (id, document_id, principal_type, principal_id, permission_level, verified_at, revoked)
                VALUES (?, ?, ?, ?, 'read', ?, 0)
                ON CONFLICT(document_id, principal_type, principal_id) DO UPDATE SET revoked = 0, verified_at = excluded.verified_at;
                """,
                (_new_id("prm"), doc_id, p.get("principalType") or "role", str(p.get("principalId") or ""), now),
            )
        return {"ok": True, "data": {"documentId": doc_id, "isNew": is_new, "changed": changed}}

    if action == "intel_mark_documents_status":
        doc_ids = payload.get("documentIds") or []
        ext_ids = payload.get("externalDocIds") or []
        new_status = payload.get("status") or "deleted"
        if new_status not in ("active", "deleted", "inaccessible", "quarantined"):
            return {"ok": False, "statusCode": 400, "error": "Invalid document status."}
        updated_docs: List[str] = []
        for did in doc_ids:
            conn.execute("UPDATE source_documents SET status = ?, processing_status = 'quarantined' WHERE id = ?;", (new_status, did))
            updated_docs.append(did)
        for eid in ext_ids:
            rows = conn.execute(
                "SELECT id FROM source_documents WHERE source_system = ? AND external_doc_id = ?;",
                (payload.get("sourceSystem"), eid),
            ).fetchall()
            for r in rows:
                conn.execute("UPDATE source_documents SET status = ?, processing_status = 'quarantined' WHERE id = ?;", (new_status, r["id"]))
                updated_docs.append(r["id"])
        # Invalidate dependent facts/citations when deleted or revoked
        if new_status in ("deleted", "inaccessible", "quarantined") and updated_docs:
            ph = ",".join("?" for _ in updated_docs)
            conn.execute(
                f"UPDATE knowledge_facts SET is_active = 0, validation_status = 'quarantined' WHERE id IN (SELECT fact_id FROM knowledge_citations WHERE document_id IN ({ph}));",
                updated_docs,
            )
            conn.execute(
                f"UPDATE knowledge_citations SET validated = 0, validation_note = 'Source document status changed to {new_status}.' WHERE document_id IN ({ph});",
                updated_docs,
            )
            conn.execute(f"DELETE FROM document_chunks WHERE document_id IN ({ph});", updated_docs)
        return {"ok": True, "data": {"affectedDocumentIds": updated_docs}}

    if action == "intel_list_source_documents":
        app_id = payload.get("applicationId")
        src_sys = payload.get("sourceSystem")
        classification = payload.get("classification")
        viewer_role = payload.get("viewerRole")
        viewer_id = payload.get("viewerId")
        search = (payload.get("search") or "").strip().lower()
        where = []
        args: List[Any] = []
        if app_id:
            where.append("application_ids_json LIKE ?")
            args.append(f'%"{app_id}"%')
        if src_sys in ("jira", "confluence"):
            where.append("source_system = ?")
            args.append(src_sys)
        if not payload.get("includeInactive"):
            where.append("status = 'active'")
        wsql = f"WHERE {' AND '.join(where)}" if where else ""
        rows = conn.execute(f"SELECT * FROM source_documents {wsql} ORDER BY last_synced_at DESC LIMIT 200;", args).fetchall()
        results = []
        for r in rows:
            # Enforce document-level permission filtering strictly
            if viewer_role != "admin":
                perm_rows = conn.execute(
                    "SELECT principal_type, principal_id FROM source_document_permissions WHERE document_id = ? AND revoked = 0;",
                    (r["id"],),
                ).fetchall()
                allowed = any(
                    (p["principal_type"] == "role" and p["principal_id"] == viewer_role)
                    or (p["principal_type"] == "user" and p["principal_id"] == viewer_id)
                    for p in perm_rows
                )
                if not allowed:
                    continue
            cats = [c["category"] for c in conn.execute("SELECT category FROM document_classifications WHERE document_id = ?;", (r["id"],)).fetchall()]
            if classification and classification not in cats:
                continue
            if search and search not in f"{r['external_doc_id']} {r['title']} {r['normalized_content'][:400]}".lower():
                continue
            versions_count = conn.execute("SELECT COUNT(*) FROM source_document_versions WHERE document_id = ?;", (r["id"],)).fetchone()[0]
            results.append({
                "id": r["id"],
                "sourceSystem": r["source_system"],
                "externalDocId": r["external_doc_id"],
                "scopeKey": r["scope_key"],
                "sourceUrl": r["source_url"],
                "title": r["title"],
                "excerpt": r["normalized_content"][:360],
                "contentType": r["content_type"],
                "sourceVersion": r["source_version"],
                "contentHash": r["content_hash"],
                "sourceModifiedAt": r["source_modified_at"],
                "retrievedAt": r["retrieved_at"],
                "lastSyncedAt": r["last_synced_at"],
                "status": r["status"],
                "processingStatus": r["processing_status"],
                "qualityFlags": _jload(r["quality_flags_json"], []),
                "classifications": cats,
                "versionCount": int(versions_count),
                "isDemoFixture": bool(r["is_demo_fixture"]),
            })
        return {"ok": True, "data": results}

    if action == "intel_replace_document_index":
        doc_id = payload["documentId"]
        classifications = payload.get("classifications") or []
        chunks = payload.get("chunks") or []
        conn.execute("DELETE FROM document_classifications WHERE document_id = ?;", (doc_id,))
        for cls in classifications:
            conn.execute(
                "INSERT OR IGNORE INTO document_classifications (id, document_id, category, source_method, matched_signals_json, created_at) VALUES (?, ?, ?, 'deterministic', ?, ?);",
                (_new_id("cls"), doc_id, cls["category"], _jdumps(cls.get("signals") or []), now),
            )
        conn.execute("DELETE FROM document_chunks WHERE document_id = ?;", (doc_id,))
        for ch in chunks:
            ch_id = _new_id("chk")
            conn.execute(
                """
                INSERT INTO document_chunks (
                    id, document_id, chunk_index, section_heading, heading_path, content,
                    normalized_tokens, content_hash, source_version, start_offset, end_offset,
                    token_estimate, application_ids_json, classifications_json, source_system,
                    external_doc_id, source_url, doc_title, has_prompt_injection_signal, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    ch_id, doc_id, int(ch["chunkIndex"]), str(ch.get("sectionHeading") or "")[:200],
                    str(ch.get("headingPath") or "")[:300], str(ch["content"]),
                    str(ch.get("normalizedTokens") or ""), str(ch["contentHash"]),
                    str(ch.get("sourceVersion") or "1"), int(ch.get("startOffset") or 0),
                    int(ch.get("endOffset") or 0), int(ch.get("tokenEstimate") or 0),
                    _jdumps(ch.get("applicationIds") or []), _jdumps(ch.get("classifications") or []),
                    str(ch["sourceSystem"]), str(ch["externalDocId"]), ch.get("sourceUrl"),
                    str(ch.get("docTitle") or "")[:300],
                    1 if ch.get("hasPromptInjectionSignal") else 0, now,
                ),
            )
        conn.execute("UPDATE source_documents SET processing_status = 'processed' WHERE id = ?;", (doc_id,))
        return {"ok": True, "data": {"chunksIndexed": len(chunks), "classifications": len(classifications)}}

    if action == "intel_search_chunks":
        app_id = payload.get("applicationId")
        viewer_role = payload.get("viewerRole")
        viewer_id = payload.get("viewerId")
        src_sys = payload.get("sourceSystem")
        classification = payload.get("classification")
        limit = max(1, min(100, int(payload.get("limit") or 30)))
        query = (payload.get("query") or "").strip().lower()
        q_tokens = [t for t in re.split(r"[^a-z0-9_-]+", query) if len(t) >= 2][:12]

        where = ["sd.status = 'active'"]
        args: List[Any] = []
        if app_id:
            where.append("dc.application_ids_json LIKE ?")
            args.append(f'%"{app_id}"%')
        if src_sys in ("jira", "confluence"):
            where.append("dc.source_system = ?")
            args.append(src_sys)
        rows = conn.execute(
            f"""
            SELECT dc.*, sd.source_version AS current_doc_version
            FROM document_chunks dc
            JOIN source_documents sd ON sd.id = dc.document_id
            WHERE {' AND '.join(where)}
            LIMIT 400;
            """,
            args,
        ).fetchall()

        scored = []
        for r in rows:
            # Strict permission check BEFORE returning chunks to callers or LLMs
            if viewer_role != "admin":
                perm_rows = conn.execute(
                    "SELECT principal_type, principal_id FROM source_document_permissions WHERE document_id = ? AND revoked = 0;",
                    (r["document_id"],),
                ).fetchall()
                allowed = any(
                    (p["principal_type"] == "role" and p["principal_id"] == viewer_role)
                    or (p["principal_type"] == "user" and p["principal_id"] == viewer_id)
                    for p in perm_rows
                )
                if not allowed:
                    continue
            cats = _jload(r["classifications_json"], [])
            if classification and classification not in cats:
                continue
            hay = f"{r['external_doc_id']} {r['doc_title']} {r['section_heading']} {r['content']}".lower()
            score = 0.0
            if q_tokens:
                for tok in q_tokens:
                    if tok == r["external_doc_id"].lower():
                        score += 10.0
                    elif tok in r["doc_title"].lower():
                        score += 3.0
                    elif tok in hay:
                        score += 1.0 + min(3, hay.count(tok) * 0.25)
                if score == 0:
                    continue
            else:
                score = 1.0
            scored.append((score, r, cats))

        scored.sort(key=lambda x: x[0], reverse=True)
        out = []
        for score, r, cats in scored[:limit]:
            out.append({
                "chunkId": r["id"],
                "documentId": r["document_id"],
                "sourceSystem": r["source_system"],
                "externalDocId": r["external_doc_id"],
                "sourceVersion": r["current_doc_version"],
                "sourceUrl": r["source_url"],
                "docTitle": r["doc_title"],
                "sectionHeading": r["section_heading"],
                "headingPath": r["heading_path"],
                "content": r["content"],
                "classifications": cats,
                "tokenEstimate": int(r["token_estimate"]),
                "hasPromptInjectionSignal": bool(r["has_prompt_injection_signal"]),
                "score": round(score, 3),
            })
        return {"ok": True, "data": out}

    # --- Atomic Profile Publication & Read ---
    if action == "intel_publish_profile":
        app_id = payload["applicationId"]
        cur = conn.execute("SELECT latest_version FROM application_profiles WHERE application_id = ?;", (app_id,)).fetchone()
        next_ver = int(cur["latest_version"]) + 1 if cur else 1

        # Deactivate previous active facts/relationships/conflicts/gaps atomically
        conn.execute("UPDATE knowledge_facts SET is_active = 0 WHERE application_id = ?;", (app_id,))
        ev_map = {
            "documented": "directly_supported",
            "unverified": "requires_human_review",
        }
        val_map = {
            "stale_warning": "pending_review",
            "partial_citations": "pending_review",
        }
        for f in (payload.get("facts") or []):
            fid = f.get("id") or _new_id("fct")
            raw_ev = str(f.get("evidenceStatus") or "inferred")
            ev_status = ev_map.get(raw_ev, raw_ev)
            if ev_status not in ("directly_supported", "corroborated", "inferred", "conflicting", "outdated", "missing", "requires_human_review"):
                ev_status = "requires_human_review"
            raw_val = str(f.get("validationStatus") or "validated")
            val_status = val_map.get(raw_val, raw_val)
            if val_status not in ("validated", "quarantined", "rejected", "pending_review"):
                val_status = "pending_review"
            raw_rev = str(f.get("reviewStatus") or "unreviewed")
            if raw_rev not in ("unreviewed", "accepted", "rejected", "annotated"):
                raw_rev = "unreviewed"
            conn.execute(
                """
                INSERT INTO knowledge_facts (
                    id, application_id, profile_version, category, fact_key, value_json,
                    evidence_status, origin_type, validation_status, review_status,
                    model_id, extracted_at, is_active
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1);
                """,
                (
                    fid, app_id, next_ver, str(f["category"]), str(f["factKey"]),
                    _jdumps(f["value"]), ev_status, f.get("originType") or "source_fact",
                    val_status, raw_rev,
                    f.get("modelId"), now,
                ),
            )
            for c in (f.get("citations") or []):
                conn.execute(
                    """
                    INSERT INTO knowledge_citations (
                        id, fact_id, document_id, external_doc_id, source_system, source_version,
                        section_ref, excerpt, source_url, validated, validation_note, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                    """,
                    (
                        _new_id("cit"), fid, c.get("documentId"), str(c["externalDocId"]),
                        str(c["sourceSystem"]), str(c.get("sourceVersion") or "1"),
                        str(c.get("sectionRef") or ""), str(c.get("excerpt") or "")[:600],
                        c.get("sourceUrl"), 1 if c.get("validated") else 0,
                        str(c.get("validationNote") or "")[:240], now,
                    ),
                )

        conn.execute("DELETE FROM knowledge_relationships WHERE application_id = ?;", (app_id,))
        for rel in (payload.get("relationships") or []):
            conn.execute(
                """
                INSERT INTO knowledge_relationships (
                    id, application_id, profile_version, from_node_id, from_label, from_type,
                    to_node_id, to_label, to_type, protocol, direction, relationship_status,
                    evidence_doc_ids_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    _new_id("rel"), app_id, next_ver,
                    rel["fromNodeId"], rel["fromLabel"], rel.get("fromType") or "service",
                    rel["toNodeId"], rel["toLabel"], rel.get("toType") or "service",
                    rel.get("protocol") or "", rel.get("direction") or "outbound",
                    rel.get("relationshipStatus") or "documented",
                    _jdumps(rel.get("evidenceDocIds") or []), now,
                ),
            )

        conn.execute("DELETE FROM knowledge_conflicts WHERE application_id = ? AND resolution_status = 'open';", (app_id,))
        for cf in (payload.get("conflicts") or []):
            conn.execute(
                """
                INSERT INTO knowledge_conflicts (
                    id, application_id, profile_version, topic, category, description, positions_json, resolution_status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?);
                """,
                (_new_id("cnf"), app_id, next_ver, cf["topic"], cf["category"], cf["description"], _jdumps(cf.get("positions") or []), now),
            )

        conn.execute("DELETE FROM knowledge_gaps WHERE application_id = ? AND resolved = 0;", (app_id,))
        for gp in (payload.get("gaps") or []):
            conn.execute(
                """
                INSERT INTO knowledge_gaps (
                    id, application_id, profile_version, category, severity, title, description, suggested_action, resolved, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?);
                """,
                (_new_id("gap"), app_id, next_ver, gp["category"], gp.get("severity") or "medium", gp["title"], gp["description"], gp.get("suggestedAction") or "", now),
            )

        profile = payload.get("profile") or {}
        profile["profileVersion"] = next_ver
        profile["publishedAt"] = now
        coverage = payload.get("coverage") or {}
        freshness = payload.get("freshness") or {"lastSyncedAt": now, "state": "fresh"}
        data_source = payload.get("dataSource") or "none"
        is_syn = 1 if payload.get("isSynthetic") else 0

        conn.execute(
            """
            INSERT INTO application_profiles (application_id, latest_version, profile_json, coverage_json, freshness_json, data_source, is_synthetic, published_at, published_by_job_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(application_id) DO UPDATE SET
                latest_version = excluded.latest_version, profile_json = excluded.profile_json,
                coverage_json = excluded.coverage_json, freshness_json = excluded.freshness_json,
                data_source = excluded.data_source, is_synthetic = excluded.is_synthetic,
                published_at = excluded.published_at, published_by_job_id = excluded.published_by_job_id;
            """,
            (app_id, next_ver, _jdumps(profile), _jdumps(coverage), _jdumps(freshness), data_source, is_syn, now, payload.get("jobId")),
        )
        conn.execute(
            """
            INSERT INTO application_profile_versions (id, application_id, version, profile_json, coverage_json, change_summary_json, job_id, data_source, is_synthetic, published_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (_new_id("apv"), app_id, next_ver, _jdumps(profile), _jdumps(coverage), _jdumps(payload.get("changeSummary") or {}), payload.get("jobId"), data_source, is_syn, now),
        )
        return {"ok": True, "data": {"applicationId": app_id, "version": next_ver, "publishedAt": now}}

    if action == "intel_get_app_intelligence":
        app_id = payload["applicationId"]
        prof = conn.execute("SELECT * FROM application_profiles WHERE application_id = ?;", (app_id,)).fetchone()
        facts_rows = conn.execute(
            "SELECT * FROM knowledge_facts WHERE application_id = ? AND is_active = 1 ORDER BY category, extracted_at DESC;",
            (app_id,),
        ).fetchall()
        facts = []
        for fr in facts_rows:
            cits = conn.execute("SELECT * FROM knowledge_citations WHERE fact_id = ?;", (fr["id"],)).fetchall()
            # Filter citations by document permission if viewer is not admin
            visible_cits = []
            for c in cits:
                if payload.get("viewerRole") and payload["viewerRole"] != "admin" and c["document_id"]:
                    perm = conn.execute(
                        "SELECT principal_type, principal_id FROM source_document_permissions WHERE document_id = ? AND revoked = 0;",
                        (c["document_id"],),
                    ).fetchall()
                    if not any(
                        (p["principal_type"] == "role" and p["principal_id"] == payload["viewerRole"])
                        or (p["principal_type"] == "user" and p["principal_id"] == payload.get("viewerId"))
                        for p in perm
                    ):
                        continue
                visible_cits.append({
                    "id": c["id"], "documentId": c["document_id"], "externalDocId": c["external_doc_id"],
                    "sourceSystem": c["source_system"], "sourceVersion": c["source_version"],
                    "sectionRef": c["section_ref"], "excerpt": c["excerpt"], "sourceUrl": c["source_url"],
                    "validated": bool(c["validated"]), "validationNote": c["validation_note"],
                })
            # Do not leak facts whose source documents are restricted from this viewer
            if cits and not visible_cits and payload.get("viewerRole") and payload["viewerRole"] != "admin":
                continue
            facts.append({
                "id": fr["id"], "category": fr["category"], "factKey": fr["fact_key"],
                "value": _jload(fr["value_json"], {}), "evidenceStatus": fr["evidence_status"],
                "originType": fr["origin_type"], "validationStatus": fr["validation_status"],
                "reviewStatus": fr["review_status"], "modelId": fr["model_id"],
                "extractedAt": fr["extracted_at"], "citations": visible_cits,
            })
        rels = conn.execute("SELECT * FROM knowledge_relationships WHERE application_id = ?;", (app_id,)).fetchall()
        conflicts = conn.execute("SELECT * FROM knowledge_conflicts WHERE application_id = ? ORDER BY created_at DESC;", (app_id,)).fetchall()
        gaps = conn.execute("SELECT * FROM knowledge_gaps WHERE application_id = ? ORDER BY resolved, severity;", (app_id,)).fetchall()
        return {
            "ok": True,
            "data": {
                "profile": _jload(prof["profile_json"], None) if prof else None,
                "profileVersion": int(prof["latest_version"]) if prof else 0,
                "coverage": _jload(prof["coverage_json"], {}) if prof else {},
                "freshness": _jload(prof["freshness_json"], {}) if prof else {},
                "dataSource": prof["data_source"] if prof else "none",
                "isSynthetic": bool(prof["is_synthetic"]) if prof else False,
                "publishedAt": prof["published_at"] if prof else None,
                "facts": facts,
                "relationships": [
                    {
                        "id": r["id"], "fromNodeId": r["from_node_id"], "fromLabel": r["from_label"], "fromType": r["from_type"],
                        "toNodeId": r["to_node_id"], "toLabel": r["to_label"], "toType": r["to_type"],
                        "protocol": r["protocol"], "direction": r["direction"],
                        "relationshipStatus": r["relationship_status"], "evidenceDocIds": _jload(r["evidence_doc_ids_json"], []),
                    }
                    for r in rels
                ],
                "conflicts": [
                    {
                        "id": c["id"], "topic": c["topic"], "category": c["category"], "description": c["description"],
                        "positions": _jload(c["positions_json"], []), "resolutionStatus": c["resolution_status"],
                        "resolvedBy": c["resolved_by"], "resolvedNote": c["resolved_note"], "createdAt": c["created_at"],
                    }
                    for c in conflicts
                ],
                "gaps": [
                    {
                        "id": g["id"], "category": g["category"], "severity": g["severity"], "title": g["title"],
                        "description": g["description"], "suggestedAction": g["suggested_action"],
                        "resolved": bool(g["resolved"]), "createdAt": g["created_at"],
                    }
                    for g in gaps
                ],
            },
        }

    if action == "intel_list_profile_versions":
        rows = conn.execute(
            "SELECT id, application_id, version, coverage_json, change_summary_json, job_id, data_source, is_synthetic, published_at FROM application_profile_versions WHERE application_id = ? ORDER BY version DESC LIMIT 50;",
            (payload["applicationId"],),
        ).fetchall()
        return {"ok": True, "data": [
            {
                "id": r["id"], "version": int(r["version"]),
                "coverage": _jload(r["coverage_json"], {}),
                "changeSummary": _jload(r["change_summary_json"], {}),
                "jobId": r["job_id"], "dataSource": r["data_source"],
                "isSynthetic": bool(r["is_synthetic"]), "publishedAt": r["published_at"],
            }
            for r in rows
        ]}

    # --- Request-Specific Intelligence & Reviews ---
    if action == "intel_save_request_intelligence":
        req_id = payload["requestId"]
        conn.execute(
            """
            INSERT INTO request_intelligence (
                request_id, application_id, profile_version, analysis_json,
                data_source, is_synthetic, synthesis_mode, synthesis_model, generated_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(request_id) DO UPDATE SET
                application_id = excluded.application_id, profile_version = excluded.profile_version,
                analysis_json = excluded.analysis_json, data_source = excluded.data_source,
                is_synthetic = excluded.is_synthetic, synthesis_mode = excluded.synthesis_mode,
                synthesis_model = excluded.synthesis_model, updated_at = excluded.updated_at;
            """,
            (
                req_id, payload.get("applicationId"), payload.get("profileVersion"),
                _jdumps(payload["analysis"]), payload.get("dataSource") or "none",
                1 if payload.get("isSynthetic") else 0, payload.get("synthesisMode") or "none",
                payload.get("synthesisModel"), now, now,
            ),
        )
        return {"ok": True, "data": {"requestId": req_id, "updatedAt": now}}

    if action == "intel_get_request_intelligence":
        req_id = payload["requestId"]
        row = conn.execute("SELECT * FROM request_intelligence WHERE request_id = ?;", (req_id,)).fetchone()
        reviews = conn.execute("SELECT * FROM knowledge_reviews WHERE request_id = ? ORDER BY created_at DESC;", (req_id,)).fetchall()
        links = conn.execute("SELECT * FROM application_request_links WHERE request_id = ? ORDER BY created_at DESC;", (req_id,)).fetchall()
        return {
            "ok": True,
            "data": {
                "intelligence": (
                    {
                        "requestId": row["request_id"],
                        "applicationId": row["application_id"],
                        "profileVersion": row["profile_version"],
                        "analysis": _jload(row["analysis_json"], {}),
                        "dataSource": row["data_source"],
                        "isSynthetic": bool(row["is_synthetic"]),
                        "synthesisMode": row["synthesis_mode"],
                        "synthesisModel": row["synthesis_model"],
                        "generatedAt": row["generated_at"],
                        "updatedAt": row["updated_at"],
                    }
                    if row
                    else None
                ),
                "applicationLinks": [
                    {
                        "applicationId": l["application_id"], "matchMethod": l["match_method"],
                        "matchScore": float(l["match_score"]), "confirmationStatus": l["confirmation_status"],
                        "confirmedBy": l["confirmed_by"], "confirmedAt": l["confirmed_at"],
                    }
                    for l in links
                ],
                "reviews": [
                    {
                        "id": rv["id"], "targetType": rv["target_type"], "targetId": rv["target_id"],
                        "decision": rv["decision"], "comment": rv["comment"],
                        "reviewerId": rv["reviewer_id"], "reviewerName": rv["reviewer_name"],
                        "reviewerRole": rv["reviewer_role"], "createdAt": rv["created_at"],
                    }
                    for rv in reviews
                ],
            },
        }

    if action == "intel_save_review":
        rid = _new_id("rev")
        conn.execute(
            """
            INSERT INTO knowledge_reviews (
                id, target_type, target_id, application_id, request_id,
                decision, comment, reviewer_id, reviewer_name, reviewer_role, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                rid, payload["targetType"], payload["targetId"], payload.get("applicationId"),
                payload.get("requestId"), payload["decision"], str(payload.get("comment") or "")[:600],
                payload["reviewerId"], payload["reviewerName"], payload["reviewerRole"], now,
            ),
        )
        if payload["targetType"] == "fact":
            conn.execute("UPDATE knowledge_facts SET review_status = ? WHERE id = ?;", (payload["decision"], payload["targetId"]))
        _record_audit(conn, {
            "actorId": payload["reviewerId"], "actorName": payload["reviewerName"],
            "actorRole": payload["reviewerRole"], "action": f"review_{payload['targetType']}_{payload['decision']}",
            "resourceType": payload["targetType"], "resourceId": payload["targetId"],
        })
        return {"ok": True, "data": {"id": rid, "createdAt": now}}

    # --- Observability, Metrics, Audit & Evaluations ---
    if action == "intel_record_ai_execution":
        conn.execute(
            """
            INSERT INTO ai_executions (
                id, job_id, application_id, request_id, stage, provider, model_id,
                input_tokens, output_tokens, total_tokens, latency_ms, estimated_cost_usd,
                status, schema_valid, citation_failures, unsupported_claims, cache_hit,
                error_message, correlation_id, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                _new_id("aix"), payload.get("jobId"), payload.get("applicationId"), payload.get("requestId"),
                str(payload.get("stage") or "unknown"), str(payload.get("provider") or "deterministic"),
                str(payload.get("modelId") or "none"), int(payload.get("inputTokens") or 0),
                int(payload.get("outputTokens") or 0), int(payload.get("totalTokens") or 0),
                int(payload.get("latencyMs") or 0), float(payload.get("estimatedCostUsd") or 0.0),
                str(payload.get("status") or "ok"), 1 if payload.get("schemaValid", True) else 0,
                int(payload.get("citationFailures") or 0), int(payload.get("unsupportedClaims") or 0),
                1 if payload.get("cacheHit") else 0,
                str(payload["errorMessage"])[:240] if payload.get("errorMessage") else None,
                payload.get("correlationId"), now,
            ),
        )
        return {"ok": True, "data": True}

    if action == "intel_record_metric":
        conn.execute(
            "INSERT INTO pipeline_metrics (id, metric_name, metric_value, labels_json, correlation_id, recorded_at) VALUES (?, ?, ?, ?, ?, ?);",
            (_new_id("met"), str(payload["name"]), float(payload["value"]), _jdumps(payload.get("labels") or {}), payload.get("correlationId"), now),
        )
        return {"ok": True, "data": True}

    if action == "intel_record_audit":
        _record_audit(conn, payload)
        return {"ok": True, "data": True}

    if action == "intel_list_audit":
        limit = max(1, min(100, int(payload.get("limit") or 50)))
        rows = conn.execute("SELECT * FROM audit_events ORDER BY created_at DESC LIMIT ?;", (limit,)).fetchall()
        return {"ok": True, "data": [
            {
                "id": r["id"], "actorId": r["actor_id"], "actorName": r["actor_name"], "actorRole": r["actor_role"],
                "action": r["action"], "resourceType": r["resource_type"], "resourceId": r["resource_id"],
                "outcome": r["outcome"], "detail": r["detail"], "correlationId": r["correlation_id"], "createdAt": r["created_at"],
            }
            for r in rows
        ]}

    if action == "intel_dashboard_metrics":
        job_counts = {}
        for r in conn.execute("SELECT status, COUNT(*) AS cnt FROM sync_jobs GROUP BY status;").fetchall():
            job_counts[r["status"]] = int(r["cnt"])
        active_jobs = sum(job_counts.get(s, 0) for s in ("running", "collecting", "processing", "indexing", "extracting", "validating", "publishing"))
        total_apps = conn.execute("SELECT COUNT(*) FROM applications;").fetchone()[0]
        apps_with_profile = conn.execute("SELECT COUNT(*) FROM application_profiles;").fetchone()[0]
        total_docs = conn.execute("SELECT COUNT(*) FROM source_documents WHERE status = 'active';").fetchone()[0]
        total_chunks = conn.execute("SELECT COUNT(*) FROM document_chunks;").fetchone()[0]
        total_facts = conn.execute("SELECT COUNT(*) FROM knowledge_facts WHERE is_active = 1;").fetchone()[0]
        open_gaps = conn.execute("SELECT COUNT(*) FROM knowledge_gaps WHERE resolved = 0;").fetchone()[0]
        open_conflicts = conn.execute("SELECT COUNT(*) FROM knowledge_conflicts WHERE resolution_status = 'open';").fetchone()[0]
        ai_totals = conn.execute(
            "SELECT COUNT(*) AS calls, COALESCE(SUM(total_tokens), 0) AS tokens, COALESCE(SUM(estimated_cost_usd), 0) AS cost, COALESCE(AVG(latency_ms), 0) AS avg_latency, COALESCE(SUM(citation_failures), 0) AS cit_fail, COALESCE(SUM(unsupported_claims), 0) AS unsup FROM ai_executions;"
        ).fetchone()
        auth_failures = conn.execute("SELECT COUNT(*) FROM sync_jobs WHERE status = 'awaiting_authorization';").fetchone()[0]
        outbox_pending = conn.execute("SELECT COUNT(*) FROM transactional_outbox WHERE status = 'pending';").fetchone()[0]
        return {"ok": True, "data": {
            "activeJobs": active_jobs,
            "queuedJobs": job_counts.get("queued", 0) + job_counts.get("retrying", 0),
            "completedJobs": job_counts.get("completed", 0),
            "partialJobs": job_counts.get("partially_completed", 0),
            "failedJobs": job_counts.get("failed", 0),
            "authBlockedJobs": int(auth_failures),
            "outboxPending": int(outbox_pending),
            "totalApplications": int(total_apps),
            "applicationsWithKnowledge": int(apps_with_profile),
            "activeDocuments": int(total_docs),
            "indexedChunks": int(total_chunks),
            "activeFacts": int(total_facts),
            "openGaps": int(open_gaps),
            "openConflicts": int(open_conflicts),
            "aiCalls": int(ai_totals["calls"]),
            "aiTotalTokens": int(ai_totals["tokens"]),
            "aiEstimatedCostUsd": round(float(ai_totals["cost"]), 4),
            "aiAvgLatencyMs": round(float(ai_totals["avg_latency"]), 1),
            "citationFailures": int(ai_totals["cit_fail"]),
            "unsupportedClaims": int(ai_totals["unsup"]),
            "jobsByStatus": job_counts,
        }}

    if action == "intel_save_evaluation":
        eid = _new_id("eval")
        conn.execute(
            "INSERT INTO ai_evaluation_results (id, suite_name, run_by, total_cases, passed_cases, metrics_json, cases_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?);",
            (eid, payload["suiteName"], payload.get("runBy"), int(payload["totalCases"]), int(payload["passedCases"]), _jdumps(payload["metrics"]), _jdumps(payload["cases"]), now),
        )
        return {"ok": True, "data": {"id": eid, "createdAt": now}}

    if action == "intel_list_evaluations":
        rows = conn.execute("SELECT * FROM ai_evaluation_results ORDER BY created_at DESC LIMIT 20;").fetchall()
        return {"ok": True, "data": [
            {
                "id": r["id"], "suiteName": r["suite_name"], "runBy": r["run_by"],
                "totalCases": int(r["total_cases"]), "passedCases": int(r["passed_cases"]),
                "metrics": _jload(r["metrics_json"], {}), "cases": _jload(r["cases_json"], []),
                "createdAt": r["created_at"],
            }
            for r in rows
        ]}

    return {"ok": False, "statusCode": 400, "error": f"Unknown intelligence DB action: {action}"}
