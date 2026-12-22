"""Additive, idempotent SQLite schema migrations for the Veritas NFT
Application Intelligence Engine. Never drops or modifies existing tables."""

import sqlite3
from datetime import datetime, timezone


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


MIGRATION_ID = "2026_12_application_intelligence_v1"

DEFAULT_INTELLIGENCE_SETTINGS = {
    "pipeline_enabled": 1,
    "scheduler_enabled": 1,
    "schedule_hour": 2,
    "schedule_minute": 0,
    "schedule_timezone": "UTC",
    "max_concurrent_jobs": 2,
    "max_retries": 3,
    "retry_backoff_base_ms": 5000,
    "job_timeout_ms": 120000,
    "lease_duration_ms": 60000,
    "max_docs_per_sync": 200,
    "max_doc_bytes": 524288,
    "max_attachment_bytes": 2097152,
    "attachments_enabled": 0,
    "chunk_token_budget": 450,
    "chunk_overlap_tokens": 60,
    "retention_days": 365,
    "freshness_threshold_hours": 36,
    "anon_jobs_per_app_window_minutes": 15,
    "anon_max_jobs_per_hour": 20,
    "per_source_request_budget": 100,
    "embedding_provider": "none",
    "embedding_model": "",
    "embedding_dimensions": 0,
    "token_budget_per_job": 24000,
    "ai_cost_limit_usd_per_day": 5.0,
    "stage_models_json": "{}",
    "approved_ai_data_policy": "fail_closed_unconfigured",
}


def init_intelligence_schema(conn: sqlite3.Connection) -> None:
    """Create all Application Intelligence tables and indexes idempotently."""
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS intelligence_settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            pipeline_enabled INTEGER NOT NULL DEFAULT 1,
            scheduler_enabled INTEGER NOT NULL DEFAULT 1,
            schedule_hour INTEGER NOT NULL DEFAULT 2,
            schedule_minute INTEGER NOT NULL DEFAULT 0,
            schedule_timezone TEXT NOT NULL DEFAULT 'UTC',
            max_concurrent_jobs INTEGER NOT NULL DEFAULT 2,
            max_retries INTEGER NOT NULL DEFAULT 3,
            retry_backoff_base_ms INTEGER NOT NULL DEFAULT 5000,
            job_timeout_ms INTEGER NOT NULL DEFAULT 120000,
            lease_duration_ms INTEGER NOT NULL DEFAULT 60000,
            max_docs_per_sync INTEGER NOT NULL DEFAULT 200,
            max_doc_bytes INTEGER NOT NULL DEFAULT 524288,
            max_attachment_bytes INTEGER NOT NULL DEFAULT 2097152,
            attachments_enabled INTEGER NOT NULL DEFAULT 0,
            chunk_token_budget INTEGER NOT NULL DEFAULT 450,
            chunk_overlap_tokens INTEGER NOT NULL DEFAULT 60,
            retention_days INTEGER NOT NULL DEFAULT 365,
            freshness_threshold_hours INTEGER NOT NULL DEFAULT 36,
            anon_jobs_per_app_window_minutes INTEGER NOT NULL DEFAULT 15,
            anon_max_jobs_per_hour INTEGER NOT NULL DEFAULT 20,
            per_source_request_budget INTEGER NOT NULL DEFAULT 100,
            embedding_provider TEXT NOT NULL DEFAULT 'none',
            embedding_model TEXT NOT NULL DEFAULT '',
            embedding_dimensions INTEGER NOT NULL DEFAULT 0,
            token_budget_per_job INTEGER NOT NULL DEFAULT 24000,
            ai_cost_limit_usd_per_day REAL NOT NULL DEFAULT 5.0,
            stage_models_json TEXT NOT NULL DEFAULT '{}',
            approved_ai_data_policy TEXT NOT NULL DEFAULT 'fail_closed_unconfigured',
            last_scheduled_run_date TEXT,
            updated_at TEXT,
            updated_by TEXT
        );

        -- Canonical Application Registry
        CREATE TABLE IF NOT EXISTS applications (
            id TEXT PRIMARY KEY,
            apm_id TEXT,
            name TEXT NOT NULL,
            normalized_name TEXT NOT NULL,
            business_domain TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL DEFAULT '',
            business_criticality TEXT NOT NULL DEFAULT 'medium'
                CHECK (business_criticality IN ('critical', 'high', 'medium', 'low')),
            owner_name TEXT NOT NULL DEFAULT '',
            owner_email TEXT NOT NULL DEFAULT '',
            engineering_team TEXT NOT NULL DEFAULT '',
            environments_json TEXT NOT NULL DEFAULT '[]',
            tech_stack_json TEXT NOT NULL DEFAULT '[]',
            repo_refs_json TEXT NOT NULL DEFAULT '[]',
            approved_doc_links_json TEXT NOT NULL DEFAULT '[]',
            lifecycle_status TEXT NOT NULL DEFAULT 'active'
                CHECK (lifecycle_status IN ('active', 'pending_confirmation', 'deprecated', 'archived')),
            allowed_roles_json TEXT NOT NULL DEFAULT '["admin","reviewer","team_member"]',
            allowed_user_ids_json TEXT NOT NULL DEFAULT '[]',
            is_demo_fixture INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            created_by TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_applications_norm_name ON applications(normalized_name);
        CREATE INDEX IF NOT EXISTS idx_applications_apm_id ON applications(apm_id);

        CREATE TABLE IF NOT EXISTS application_aliases (
            id TEXT PRIMARY KEY,
            application_id TEXT NOT NULL,
            alias TEXT NOT NULL,
            normalized_alias TEXT NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
            UNIQUE(application_id, normalized_alias)
        );
        CREATE INDEX IF NOT EXISTS idx_app_aliases_norm ON application_aliases(normalized_alias);

        CREATE TABLE IF NOT EXISTS application_sources (
            id TEXT PRIMARY KEY,
            application_id TEXT NOT NULL,
            source_system TEXT NOT NULL CHECK (source_system IN ('jira', 'confluence')),
            connection_id TEXT,
            scope_key TEXT NOT NULL,
            scope_label TEXT NOT NULL DEFAULT '',
            filter_query TEXT NOT NULL DEFAULT '',
            approved INTEGER NOT NULL DEFAULT 0,
            approved_by TEXT,
            approved_at TEXT,
            enabled INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
            UNIQUE(application_id, source_system, scope_key)
        );

        CREATE TABLE IF NOT EXISTS application_request_links (
            id TEXT PRIMARY KEY,
            application_id TEXT NOT NULL,
            request_id TEXT NOT NULL,
            match_method TEXT NOT NULL,
            match_score REAL NOT NULL DEFAULT 0.0,
            confirmation_status TEXT NOT NULL DEFAULT 'confirmed'
                CHECK (confirmation_status IN ('confirmed', 'pending_review', 'rejected')),
            confirmed_by TEXT,
            confirmed_at TEXT,
            created_at TEXT NOT NULL,
            FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
            FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
            UNIQUE(application_id, request_id)
        );
        CREATE INDEX IF NOT EXISTS idx_app_req_links_req ON application_request_links(request_id);

        -- Raw Document Store & Versioning
        CREATE TABLE IF NOT EXISTS source_documents (
            id TEXT PRIMARY KEY,
            source_system TEXT NOT NULL CHECK (source_system IN ('jira', 'confluence')),
            source_instance_id TEXT NOT NULL DEFAULT 'default',
            external_doc_id TEXT NOT NULL,
            scope_key TEXT NOT NULL DEFAULT '',
            source_url TEXT,
            title TEXT NOT NULL,
            raw_content TEXT NOT NULL,
            normalized_content TEXT NOT NULL,
            content_type TEXT NOT NULL DEFAULT 'text/plain',
            source_version TEXT NOT NULL DEFAULT '1',
            content_hash TEXT NOT NULL,
            source_created_at TEXT,
            source_modified_at TEXT,
            retrieved_at TEXT NOT NULL,
            last_synced_at TEXT NOT NULL,
            parent_external_id TEXT,
            metadata_json TEXT NOT NULL DEFAULT '{}',
            status TEXT NOT NULL DEFAULT 'active'
                CHECK (status IN ('active', 'deleted', 'inaccessible', 'quarantined')),
            processing_status TEXT NOT NULL DEFAULT 'pending'
                CHECK (processing_status IN ('pending', 'processed', 'skipped_unchanged', 'failed', 'quarantined')),
            quality_flags_json TEXT NOT NULL DEFAULT '[]',
            application_ids_json TEXT NOT NULL DEFAULT '[]',
            is_demo_fixture INTEGER NOT NULL DEFAULT 0,
            UNIQUE(source_system, source_instance_id, external_doc_id)
        );
        CREATE INDEX IF NOT EXISTS idx_src_docs_hash ON source_documents(content_hash);
        CREATE INDEX IF NOT EXISTS idx_src_docs_status ON source_documents(status, source_system);

        CREATE TABLE IF NOT EXISTS source_document_versions (
            id TEXT PRIMARY KEY,
            document_id TEXT NOT NULL,
            source_version TEXT NOT NULL,
            content_hash TEXT NOT NULL,
            title TEXT NOT NULL,
            raw_content TEXT NOT NULL,
            normalized_content TEXT NOT NULL,
            metadata_json TEXT NOT NULL DEFAULT '{}',
            captured_at TEXT NOT NULL,
            FOREIGN KEY (document_id) REFERENCES source_documents(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_src_doc_ver_doc ON source_document_versions(document_id);

        CREATE TABLE IF NOT EXISTS source_document_permissions (
            id TEXT PRIMARY KEY,
            document_id TEXT NOT NULL,
            principal_type TEXT NOT NULL CHECK (principal_type IN ('role', 'user', 'group', 'service')),
            principal_id TEXT NOT NULL,
            permission_level TEXT NOT NULL DEFAULT 'read',
            verified_at TEXT NOT NULL,
            source_perm_version TEXT NOT NULL DEFAULT '1',
            revoked INTEGER NOT NULL DEFAULT 0,
            FOREIGN KEY (document_id) REFERENCES source_documents(id) ON DELETE CASCADE,
            UNIQUE(document_id, principal_type, principal_id)
        );

        CREATE TABLE IF NOT EXISTS source_document_relationships (
            id TEXT PRIMARY KEY,
            from_document_id TEXT NOT NULL,
            to_document_id TEXT NOT NULL,
            relationship_type TEXT NOT NULL,
            evidence_text TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            FOREIGN KEY (from_document_id) REFERENCES source_documents(id) ON DELETE CASCADE,
            FOREIGN KEY (to_document_id) REFERENCES source_documents(id) ON DELETE CASCADE,
            UNIQUE(from_document_id, to_document_id, relationship_type)
        );

        -- Processing, Classification, Chunking & Indexing
        CREATE TABLE IF NOT EXISTS document_classifications (
            id TEXT PRIMARY KEY,
            document_id TEXT NOT NULL,
            category TEXT NOT NULL,
            source_method TEXT NOT NULL DEFAULT 'deterministic',
            matched_signals_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL,
            FOREIGN KEY (document_id) REFERENCES source_documents(id) ON DELETE CASCADE,
            UNIQUE(document_id, category)
        );

        CREATE TABLE IF NOT EXISTS document_chunks (
            id TEXT PRIMARY KEY,
            document_id TEXT NOT NULL,
            chunk_index INTEGER NOT NULL,
            section_heading TEXT NOT NULL DEFAULT '',
            heading_path TEXT NOT NULL DEFAULT '',
            content TEXT NOT NULL,
            normalized_tokens TEXT NOT NULL DEFAULT '',
            content_hash TEXT NOT NULL,
            source_version TEXT NOT NULL DEFAULT '1',
            start_offset INTEGER NOT NULL DEFAULT 0,
            end_offset INTEGER NOT NULL DEFAULT 0,
            token_estimate INTEGER NOT NULL DEFAULT 0,
            application_ids_json TEXT NOT NULL DEFAULT '[]',
            classifications_json TEXT NOT NULL DEFAULT '[]',
            source_system TEXT NOT NULL,
            external_doc_id TEXT NOT NULL,
            source_url TEXT,
            doc_title TEXT NOT NULL DEFAULT '',
            has_prompt_injection_signal INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            FOREIGN KEY (document_id) REFERENCES source_documents(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_doc_chunks_doc ON document_chunks(document_id);
        CREATE INDEX IF NOT EXISTS idx_doc_chunks_src ON document_chunks(source_system, external_doc_id);

        CREATE TABLE IF NOT EXISTS document_embeddings (
            id TEXT PRIMARY KEY,
            chunk_id TEXT NOT NULL,
            embedding_model TEXT NOT NULL,
            model_version TEXT NOT NULL DEFAULT '',
            dimensions INTEGER NOT NULL DEFAULT 0,
            vector_json TEXT,
            chunk_version TEXT NOT NULL DEFAULT '1',
            status TEXT NOT NULL DEFAULT 'unconfigured'
                CHECK (status IN ('unconfigured', 'pending', 'indexed', 'failed')),
            indexed_at TEXT,
            FOREIGN KEY (chunk_id) REFERENCES document_chunks(id) ON DELETE CASCADE,
            UNIQUE(chunk_id, embedding_model)
        );

        -- Structured Knowledge, Citations, Conflicts & Gaps
        CREATE TABLE IF NOT EXISTS knowledge_facts (
            id TEXT PRIMARY KEY,
            application_id TEXT NOT NULL,
            profile_version INTEGER NOT NULL DEFAULT 1,
            category TEXT NOT NULL,
            fact_key TEXT NOT NULL,
            value_json TEXT NOT NULL,
            evidence_status TEXT NOT NULL
                CHECK (evidence_status IN (
                    'directly_supported',
                    'corroborated',
                    'inferred',
                    'conflicting',
                    'outdated',
                    'missing',
                    'requires_human_review'
                )),
            origin_type TEXT NOT NULL DEFAULT 'source_fact'
                CHECK (origin_type IN ('source_fact', 'ai_interpretation', 'ai_recommendation', 'human_confirmed')),
            validation_status TEXT NOT NULL DEFAULT 'validated'
                CHECK (validation_status IN ('validated', 'quarantined', 'rejected', 'pending_review')),
            review_status TEXT NOT NULL DEFAULT 'unreviewed'
                CHECK (review_status IN ('unreviewed', 'accepted', 'rejected', 'annotated')),
            model_id TEXT,
            extracted_at TEXT NOT NULL,
            is_active INTEGER NOT NULL DEFAULT 1,
            FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_kfacts_app_active ON knowledge_facts(application_id, is_active, category);

        CREATE TABLE IF NOT EXISTS knowledge_citations (
            id TEXT PRIMARY KEY,
            fact_id TEXT NOT NULL,
            document_id TEXT,
            external_doc_id TEXT NOT NULL,
            source_system TEXT NOT NULL,
            source_version TEXT NOT NULL DEFAULT '1',
            section_ref TEXT NOT NULL DEFAULT '',
            excerpt TEXT NOT NULL,
            source_url TEXT,
            validated INTEGER NOT NULL DEFAULT 0,
            validation_note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            FOREIGN KEY (fact_id) REFERENCES knowledge_facts(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_kcit_fact ON knowledge_citations(fact_id);
        CREATE INDEX IF NOT EXISTS idx_kcit_doc ON knowledge_citations(document_id);

        CREATE TABLE IF NOT EXISTS knowledge_relationships (
            id TEXT PRIMARY KEY,
            application_id TEXT NOT NULL,
            profile_version INTEGER NOT NULL DEFAULT 1,
            from_node_id TEXT NOT NULL,
            from_label TEXT NOT NULL,
            from_type TEXT NOT NULL,
            to_node_id TEXT NOT NULL,
            to_label TEXT NOT NULL,
            to_type TEXT NOT NULL,
            protocol TEXT NOT NULL DEFAULT '',
            direction TEXT NOT NULL DEFAULT 'outbound',
            relationship_status TEXT NOT NULL DEFAULT 'documented'
                CHECK (relationship_status IN ('documented', 'inferred')),
            evidence_doc_ids_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL,
            FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS knowledge_conflicts (
            id TEXT PRIMARY KEY,
            application_id TEXT NOT NULL,
            profile_version INTEGER NOT NULL DEFAULT 1,
            topic TEXT NOT NULL,
            category TEXT NOT NULL,
            description TEXT NOT NULL,
            positions_json TEXT NOT NULL,
            resolution_status TEXT NOT NULL DEFAULT 'open'
                CHECK (resolution_status IN ('open', 'resolved', 'accepted_both')),
            resolved_by TEXT,
            resolved_note TEXT,
            created_at TEXT NOT NULL,
            FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS knowledge_gaps (
            id TEXT PRIMARY KEY,
            application_id TEXT NOT NULL,
            profile_version INTEGER NOT NULL DEFAULT 1,
            category TEXT NOT NULL,
            severity TEXT NOT NULL DEFAULT 'medium'
                CHECK (severity IN ('critical', 'high', 'medium', 'low')),
            title TEXT NOT NULL,
            description TEXT NOT NULL,
            suggested_action TEXT NOT NULL DEFAULT '',
            resolved INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
        );

        -- Versioned Application Profiles & Request-Specific Intelligence
        CREATE TABLE IF NOT EXISTS application_profiles (
            application_id TEXT PRIMARY KEY,
            latest_version INTEGER NOT NULL DEFAULT 1,
            profile_json TEXT NOT NULL,
            coverage_json TEXT NOT NULL,
            freshness_json TEXT NOT NULL,
            data_source TEXT NOT NULL DEFAULT 'none',
            is_synthetic INTEGER NOT NULL DEFAULT 0,
            published_at TEXT NOT NULL,
            published_by_job_id TEXT,
            FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS application_profile_versions (
            id TEXT PRIMARY KEY,
            application_id TEXT NOT NULL,
            version INTEGER NOT NULL,
            profile_json TEXT NOT NULL,
            coverage_json TEXT NOT NULL,
            change_summary_json TEXT NOT NULL DEFAULT '{}',
            job_id TEXT,
            data_source TEXT NOT NULL DEFAULT 'none',
            is_synthetic INTEGER NOT NULL DEFAULT 0,
            published_at TEXT NOT NULL,
            FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
            UNIQUE(application_id, version)
        );

        CREATE TABLE IF NOT EXISTS request_intelligence (
            request_id TEXT PRIMARY KEY,
            application_id TEXT,
            profile_version INTEGER,
            analysis_json TEXT NOT NULL,
            data_source TEXT NOT NULL DEFAULT 'none',
            is_synthetic INTEGER NOT NULL DEFAULT 0,
            synthesis_mode TEXT NOT NULL DEFAULT 'none',
            synthesis_model TEXT,
            generated_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS knowledge_reviews (
            id TEXT PRIMARY KEY,
            target_type TEXT NOT NULL CHECK (target_type IN ('fact', 'recommendation', 'conflict', 'gap')),
            target_id TEXT NOT NULL,
            application_id TEXT,
            request_id TEXT,
            decision TEXT NOT NULL CHECK (decision IN ('accepted', 'rejected', 'annotated')),
            comment TEXT NOT NULL DEFAULT '',
            reviewer_id TEXT NOT NULL,
            reviewer_name TEXT NOT NULL,
            reviewer_role TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_kreviews_req ON knowledge_reviews(request_id);
        CREATE INDEX IF NOT EXISTS idx_kreviews_app ON knowledge_reviews(application_id);

        -- Durable Pipeline Orchestration & Outbox
        CREATE TABLE IF NOT EXISTS sync_jobs (
            id TEXT PRIMARY KEY,
            application_id TEXT,
            request_ids_json TEXT NOT NULL DEFAULT '[]',
            trigger_type TEXT NOT NULL
                CHECK (trigger_type IN ('intake', 'scheduled_daily', 'manual_refresh', 'full_resync', 'reprocess', 'profile_regenerate', 'request_refresh')),
            status TEXT NOT NULL
                CHECK (status IN (
                    'queued',
                    'awaiting_app_confirmation',
                    'awaiting_authorization',
                    'running',
                    'collecting',
                    'processing',
                    'indexing',
                    'extracting',
                    'validating',
                    'publishing',
                    'completed',
                    'partially_completed',
                    'failed',
                    'retrying',
                    'cancelled'
                )),
            current_stage TEXT NOT NULL DEFAULT 'queued',
            dedupe_key TEXT,
            attempt_count INTEGER NOT NULL DEFAULT 0,
            max_attempts INTEGER NOT NULL DEFAULT 3,
            next_run_at TEXT,
            progress_json TEXT NOT NULL DEFAULT '{}',
            error_classification TEXT,
            error_message TEXT,
            checkpoint_json TEXT NOT NULL DEFAULT '{}',
            worker_id TEXT,
            lease_expires_at TEXT,
            heartbeat_at TEXT,
            correlation_id TEXT NOT NULL,
            requested_by TEXT,
            created_at TEXT NOT NULL,
            started_at TEXT,
            completed_at TEXT,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_sync_jobs_status ON sync_jobs(status, next_run_at);
        CREATE INDEX IF NOT EXISTS idx_sync_jobs_app ON sync_jobs(application_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_sync_jobs_dedupe ON sync_jobs(dedupe_key, status);

        CREATE TABLE IF NOT EXISTS sync_job_attempts (
            id TEXT PRIMARY KEY,
            job_id TEXT NOT NULL,
            attempt_number INTEGER NOT NULL,
            worker_id TEXT NOT NULL,
            status TEXT NOT NULL,
            error_classification TEXT,
            error_message TEXT,
            started_at TEXT NOT NULL,
            completed_at TEXT,
            FOREIGN KEY (job_id) REFERENCES sync_jobs(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS sync_stage_checkpoints (
            id TEXT PRIMARY KEY,
            job_id TEXT NOT NULL,
            stage TEXT NOT NULL,
            status TEXT NOT NULL,
            checkpoint_json TEXT NOT NULL DEFAULT '{}',
            completed_at TEXT NOT NULL,
            FOREIGN KEY (job_id) REFERENCES sync_jobs(id) ON DELETE CASCADE,
            UNIQUE(job_id, stage)
        );

        CREATE TABLE IF NOT EXISTS source_sync_checkpoints (
            id TEXT PRIMARY KEY,
            application_id TEXT NOT NULL,
            source_system TEXT NOT NULL CHECK (source_system IN ('jira', 'confluence')),
            connection_id TEXT NOT NULL DEFAULT 'default',
            scope_key TEXT NOT NULL,
            last_successful_sync_at TEXT,
            watermark_modified_at TEXT,
            cursor_token TEXT,
            last_reconciliation_at TEXT,
            last_error TEXT,
            consecutive_failures INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
            UNIQUE(application_id, source_system, connection_id, scope_key)
        );

        CREATE TABLE IF NOT EXISTS job_events (
            id TEXT PRIMARY KEY,
            job_id TEXT NOT NULL,
            stage TEXT NOT NULL,
            level TEXT NOT NULL DEFAULT 'info',
            message TEXT NOT NULL,
            meta_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL,
            FOREIGN KEY (job_id) REFERENCES sync_jobs(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_job_events_job ON job_events(job_id, created_at);

        CREATE TABLE IF NOT EXISTS transactional_outbox (
            id TEXT PRIMARY KEY,
            event_type TEXT NOT NULL,
            aggregate_type TEXT NOT NULL,
            aggregate_id TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'failed')),
            attempts INTEGER NOT NULL DEFAULT 0,
            last_error TEXT,
            created_at TEXT NOT NULL,
            processed_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_outbox_status ON transactional_outbox(status, created_at);

        -- Observability, AI Execution Metrics, Evaluations & Audit
        CREATE TABLE IF NOT EXISTS ai_executions (
            id TEXT PRIMARY KEY,
            job_id TEXT,
            application_id TEXT,
            request_id TEXT,
            stage TEXT NOT NULL,
            provider TEXT NOT NULL DEFAULT 'deterministic',
            model_id TEXT NOT NULL DEFAULT 'none',
            input_tokens INTEGER NOT NULL DEFAULT 0,
            output_tokens INTEGER NOT NULL DEFAULT 0,
            total_tokens INTEGER NOT NULL DEFAULT 0,
            latency_ms INTEGER NOT NULL DEFAULT 0,
            estimated_cost_usd REAL NOT NULL DEFAULT 0.0,
            status TEXT NOT NULL,
            schema_valid INTEGER NOT NULL DEFAULT 1,
            citation_failures INTEGER NOT NULL DEFAULT 0,
            unsupported_claims INTEGER NOT NULL DEFAULT 0,
            cache_hit INTEGER NOT NULL DEFAULT 0,
            error_message TEXT,
            correlation_id TEXT,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_ai_exec_created ON ai_executions(created_at);

        CREATE TABLE IF NOT EXISTS ai_evaluation_results (
            id TEXT PRIMARY KEY,
            suite_name TEXT NOT NULL,
            run_by TEXT,
            total_cases INTEGER NOT NULL,
            passed_cases INTEGER NOT NULL,
            metrics_json TEXT NOT NULL,
            cases_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS pipeline_metrics (
            id TEXT PRIMARY KEY,
            metric_name TEXT NOT NULL,
            metric_value REAL NOT NULL,
            labels_json TEXT NOT NULL DEFAULT '{}',
            correlation_id TEXT,
            recorded_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_pipe_metrics_name ON pipeline_metrics(metric_name, recorded_at);

        CREATE TABLE IF NOT EXISTS audit_events (
            id TEXT PRIMARY KEY,
            actor_id TEXT,
            actor_name TEXT,
            actor_role TEXT,
            action TEXT NOT NULL,
            resource_type TEXT NOT NULL,
            resource_id TEXT,
            outcome TEXT NOT NULL DEFAULT 'ok',
            detail TEXT NOT NULL DEFAULT '',
            correlation_id TEXT,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_events(created_at);
        """
    )

    # Seed default intelligence_settings row idempotently
    existing_settings = conn.execute("SELECT id FROM intelligence_settings WHERE id = 1;").fetchone()
    if not existing_settings:
        s = DEFAULT_INTELLIGENCE_SETTINGS
        conn.execute(
            """
            INSERT INTO intelligence_settings (
                id, pipeline_enabled, scheduler_enabled, schedule_hour, schedule_minute,
                schedule_timezone, max_concurrent_jobs, max_retries, retry_backoff_base_ms,
                job_timeout_ms, lease_duration_ms, max_docs_per_sync, max_doc_bytes,
                max_attachment_bytes, attachments_enabled, chunk_token_budget,
                chunk_overlap_tokens, retention_days, freshness_threshold_hours,
                anon_jobs_per_app_window_minutes, anon_max_jobs_per_hour,
                per_source_request_budget, embedding_provider, embedding_model,
                embedding_dimensions, token_budget_per_job, ai_cost_limit_usd_per_day,
                stage_models_json, approved_ai_data_policy, updated_at, updated_by
            ) VALUES (
                1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            );
            """,
            (
                s["pipeline_enabled"], s["scheduler_enabled"], s["schedule_hour"], s["schedule_minute"],
                s["schedule_timezone"], s["max_concurrent_jobs"], s["max_retries"], s["retry_backoff_base_ms"],
                s["job_timeout_ms"], s["lease_duration_ms"], s["max_docs_per_sync"], s["max_doc_bytes"],
                s["max_attachment_bytes"], s["attachments_enabled"], s["chunk_token_budget"],
                s["chunk_overlap_tokens"], s["retention_days"], s["freshness_threshold_hours"],
                s["anon_jobs_per_app_window_minutes"], s["anon_max_jobs_per_hour"],
                s["per_source_request_budget"], s["embedding_provider"], s["embedding_model"],
                s["embedding_dimensions"], s["token_budget_per_job"], s["ai_cost_limit_usd_per_day"],
                s["stage_models_json"], s["approved_ai_data_policy"], _utc_now(), "system_migration",
            ),
        )

    # Record migration idempotently
    already = conn.execute("SELECT id FROM schema_migrations WHERE id = ?;", (MIGRATION_ID,)).fetchone()
    if not already:
        conn.execute(
            "INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?);",
            (MIGRATION_ID, _utc_now()),
        )
