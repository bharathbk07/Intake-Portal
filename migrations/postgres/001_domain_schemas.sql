-- Veritas Architecture 3.0 — Target PostgreSQL + pgvector Domain-Isolated Schemas
-- Derived directly from inspected SQLite tables in:
--   - backend/db/db_service.py (core_business, integration)
--   - backend/db/intelligence_schema.py (intelligence, ai_processing)
--
-- Non-destructive target schema for phased Strangler Fig migration.
-- Each domain owns its own schema and database role with least-privilege grants.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

CREATE SCHEMA IF NOT EXISTS core_business;
CREATE SCHEMA IF NOT EXISTS integration;
CREATE SCHEMA IF NOT EXISTS intelligence;
CREATE SCHEMA IF NOT EXISTS ai_processing;

-- ============================================================================
-- SCHEMA: core_business (Portal Config, Tracks, Questions, Requests, Auth)
-- ============================================================================
CREATE TABLE IF NOT EXISTS core_business.portal_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  portal_name TEXT NOT NULL,
  portal_tagline TEXT NOT NULL,
  submissions_open BOOLEAN NOT NULL DEFAULT TRUE,
  paused_message TEXT NOT NULL,
  announcement_banner TEXT NOT NULL,
  enabled_categories_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  triage_sla_hours INTEGER NOT NULL DEFAULT 24,
  standard_lead_time_days INTEGER NOT NULL DEFAULT 10,
  show_sla_guidance BOOLEAN NOT NULL DEFAULT TRUE,
  require_architecture_link BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS core_business.users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'reviewer', 'team_member', 'submitter')),
  title TEXT NOT NULL,
  specialties_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS core_business.user_credentials (
  user_id TEXT PRIMARY KEY REFERENCES core_business.users(id) ON DELETE CASCADE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS core_business.auth_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES core_business.users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON core_business.auth_sessions(expires_at);

CREATE TABLE IF NOT EXISTS core_business.test_tracks (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  short_label TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS core_business.questions (
  id TEXT PRIMARY KEY,
  section TEXT NOT NULL,
  category_scope TEXT NOT NULL,
  label TEXT NOT NULL,
  helper_text TEXT,
  placeholder TEXT,
  type TEXT NOT NULL,
  options_json JSONB,
  required BOOLEAN NOT NULL DEFAULT TRUE,
  is_visible BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL,
  is_core BOOLEAN NOT NULL DEFAULT FALSE,
  condition_json JSONB
);

CREATE TABLE IF NOT EXISTS core_business.requests (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  application_name TEXT NOT NULL,
  business_unit TEXT NOT NULL,
  category TEXT NOT NULL,
  priority TEXT NOT NULL,
  target_release_date TEXT NOT NULL,
  environment TEXT NOT NULL,
  status TEXT NOT NULL,
  submitter_id TEXT NOT NULL,
  submitter_name TEXT NOT NULL,
  submitter_email TEXT NOT NULL,
  reviewer_id TEXT,
  reviewer_name TEXT,
  reviewer_notes TEXT,
  assignee_id TEXT,
  assignee_name TEXT,
  due_date TEXT,
  answers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  execution_report_json JSONB,
  activity_log_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  coordination_status TEXT,
  next_step TEXT,
  ai_followups_json JSONB,
  is_demo_fixture BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_requests_status_created ON core_business.requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_requests_category ON core_business.requests(category);
CREATE INDEX IF NOT EXISTS idx_requests_assignee ON core_business.requests(assignee_id) WHERE assignee_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS core_business.transactional_outbox (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  aggregate_type TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  correlation_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_core_outbox_pending ON core_business.transactional_outbox(status, created_at) WHERE status = 'pending';

-- ============================================================================
-- SCHEMA: integration (MCP, Jira/Confluence Connections, Raw Source Documents)
-- ============================================================================
CREATE TABLE IF NOT EXISTS integration.mcp_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  mode TEXT NOT NULL DEFAULT 'fail_closed',
  auto_run_on_assign BOOLEAN NOT NULL DEFAULT TRUE,
  jira_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  confluence_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  timeout_ms INTEGER NOT NULL DEFAULT 10000,
  allowed_jira_projects_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  allowed_confluence_spaces_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  enabled_tools_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  demo_scenario TEXT NOT NULL DEFAULT 'normal',
  updated_at TIMESTAMPTZ,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS integration.mcp_connections (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  connector TEXT NOT NULL CHECK (connector IN ('jira', 'confluence')),
  endpoint_url TEXT NOT NULL,
  secret_env_var TEXT NOT NULL,
  allowed_scopes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  enabled_tools_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  timeout_ms INTEGER NOT NULL DEFAULT 10000,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS integration.source_documents (
  id TEXT PRIMARY KEY,
  source_system TEXT NOT NULL CHECK (source_system IN ('jira', 'confluence')),
  source_instance_id TEXT NOT NULL DEFAULT 'default',
  external_doc_id TEXT NOT NULL,
  scope_key TEXT NOT NULL DEFAULT '',
  source_url TEXT,
  title TEXT NOT NULL,
  object_storage_key TEXT,
  normalized_content TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'text/plain',
  source_version TEXT NOT NULL DEFAULT '1',
  content_hash TEXT NOT NULL,
  source_created_at TIMESTAMPTZ,
  source_modified_at TIMESTAMPTZ,
  retrieved_at TIMESTAMPTZ NOT NULL,
  last_synced_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deleted', 'inaccessible', 'quarantined')),
  processing_status TEXT NOT NULL DEFAULT 'pending',
  application_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (source_system, source_instance_id, external_doc_id)
);
CREATE INDEX IF NOT EXISTS idx_int_docs_hash ON integration.source_documents(content_hash);

-- ============================================================================
-- SCHEMA: intelligence (Application Registry, Profiles, Facts, Citations)
-- ============================================================================
CREATE TABLE IF NOT EXISTS intelligence.applications (
  id TEXT PRIMARY KEY,
  apm_id TEXT,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  business_domain TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  business_criticality TEXT NOT NULL DEFAULT 'medium' CHECK (business_criticality IN ('critical', 'high', 'medium', 'low')),
  owner_name TEXT NOT NULL DEFAULT '',
  owner_email TEXT NOT NULL DEFAULT '',
  engineering_team TEXT NOT NULL DEFAULT '',
  environments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  tech_stack_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  lifecycle_status TEXT NOT NULL DEFAULT 'active',
  allowed_roles_json JSONB NOT NULL DEFAULT '["admin","reviewer","team_member"]'::jsonb,
  is_demo_fixture BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_intel_apps_norm ON intelligence.applications(normalized_name);

CREATE TABLE IF NOT EXISTS intelligence.document_chunks (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  section_heading TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  token_estimate INTEGER NOT NULL DEFAULT 0,
  application_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_system TEXT NOT NULL,
  external_doc_id TEXT NOT NULL,
  embedding vector(1536),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_intel_chunks_doc ON intelligence.document_chunks(document_id);

CREATE TABLE IF NOT EXISTS intelligence.knowledge_facts (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES intelligence.applications(id) ON DELETE CASCADE,
  profile_version INTEGER NOT NULL DEFAULT 1,
  category TEXT NOT NULL,
  fact_key TEXT NOT NULL,
  value_json JSONB NOT NULL,
  evidence_status TEXT NOT NULL,
  origin_type TEXT NOT NULL DEFAULT 'source_fact',
  validation_status TEXT NOT NULL DEFAULT 'validated',
  review_status TEXT NOT NULL DEFAULT 'unreviewed',
  extracted_at TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS intelligence.audit_events (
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- SCHEMA: ai_processing (LiteLLM Settings, Durable Jobs, Executions, Evals)
-- ============================================================================
CREATE TABLE IF NOT EXISTS ai_processing.litellm_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  model TEXT NOT NULL DEFAULT '',
  timeout_ms INTEGER NOT NULL DEFAULT 12000,
  mock_fallback_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  max_questions INTEGER NOT NULL DEFAULT 4,
  updated_at TIMESTAMPTZ,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS ai_processing.sync_jobs (
  id TEXT PRIMARY KEY,
  application_id TEXT,
  request_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  trigger_type TEXT NOT NULL,
  status TEXT NOT NULL,
  current_stage TEXT NOT NULL DEFAULT 'queued',
  dedupe_key TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  next_run_at TIMESTAMPTZ,
  checkpoint_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  worker_id TEXT,
  lease_expires_at TIMESTAMPTZ,
  correlation_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_jobs_status ON ai_processing.sync_jobs(status, next_run_at);

CREATE TABLE IF NOT EXISTS ai_processing.ai_executions (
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
  estimated_cost_usd NUMERIC(10, 6) NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  schema_valid BOOLEAN NOT NULL DEFAULT TRUE,
  citation_failures INTEGER NOT NULL DEFAULT 0,
  correlation_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
