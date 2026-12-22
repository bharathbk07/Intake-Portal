# Veritas NFT — Application Intelligence Engine

**Last Updated:** 2026-12-22  
**Status:** Phase 1 Operational Foundation (SQLite + Deterministic Extraction + Fail-Closed Auth Gate + Optional LiteLLM Enhancement)

The Application Intelligence Engine upgrades Veritas NFT from a ticket-only knowledge blob (`request_knowledge_bases`) into a canonical, versioned, citation-validated **Application Intelligence & Knowledge Discovery Platform** supporting Jira/Confluence ingestion, durable background processing, permission-scoped keyword/RRF retrieval, contradiction and gap detection, interactive architecture topology, and 6-discipline NFT recommendations.

---

## 1. Evidence-Backed Gap Assessment

| Area | Severity | Finding | Current Resolution |
| :--- | :--- | :--- | :--- |
| DB Path Drift | High | `backend/db/db_service.py` resolves `BASE_DIR = dirname(dirname(__file__))`, creating `backend/data/veritas_nft.db` (newer active DB) alongside the older `data/veritas_nft.db`. | Both files are preserved untouched to prevent losing user credentials. Manual reconciliation is recommended before production cutover. |
| Ticket-Centric Knowledge Blob | High | `request_knowledge_bases` previously stored one overwritten JSON per request. | Additive migration `2026_12_application_intelligence_v1` introduces 30 canonical tables (`applications`, `source_documents`, `document_chunks`, `knowledge_facts`, `application_profiles`, `application_profile_versions`, etc.). |
| Synchronous Execution & No Outbox | High | KB generation ran inline on `PATCH /api/requests/:id`; public intake triggered no discovery job. | `enqueue_outbox_for_request` inserts atomically inside request-creation transactions; durable SQLite lease-based job queue runs asynchronously. |
| Shallow MCP Retrieval | High | Legacy MCP search capped at 5 stories / 4 pages with no versioning, deletion handling, or circuit breaker. | `sourceConnector.mjs` adds connector interface, circuit breaker, retry/backoff, and capability reporting; `documentProcessor.mjs` handles normalization, hashing, classification, and chunking. |
| Shallow Citation Validation | High | Legacy validation checked Jira key presence only. | `evidenceValidator.mjs` verifies retrieved document presence, active status, app linkage, version match, excerpt support, numeric unit preservation, and contradiction preservation. |
| Fail-Closed Source Auth Gate | Critical | `backend/auth/authService.mjs` (`isSourceAuthorizationConfigured()`) returns `false` unconditionally. | Preserved intentionally. Live external Jira/Confluence calls halt at `awaiting_authorization` until an approved service identity and ACL provider is configured. |
| Subprocess Timeout Risk | Medium | `server/db/pythonBridge.mjs` had no timeout or output cap. | Hardened with 30s default timeout (60s max), SIGTERM on timeout, 10MB stdout cap, and 16KB stderr cap. |

---

## 2. End-to-End Architecture Diagram

```mermaid
flowchart LR
  Intake["Public Intake / Manual Refresh / Daily Scheduler"] --> Outbox["Transactional Outbox\n(SQLite)"]
  Outbox --> Worker["Durable Pipeline Worker\n(Lease Recovery + Dedupe)"]
  Worker --> Identity["Identity Resolver\n(APM/Name/Alias/Fuzzy)"]
  Identity --> AuthGate{"Fail-Closed\nSource Auth Gate"}
  AuthGate -- "Unconfigured" --> Blocked["awaiting_authorization"]
  AuthGate -- "Approved / Test Fixture" --> Connectors["Jira & Confluence Connectors\n(Circuit Breaker + Retry)"]
  Connectors --> RawStore["Raw Document Store\n& Version History"]
  RawStore --> Processor["Normalization, Dedup,\nInjection Signals & Chunking"]
  Processor --> Index["Keyword + RRF Index\n(No Fake Embeddings)"]
  Index --> Orchestrator["AI Orchestrator\n(Deterministic + Optional LiteLLM)"]
  Orchestrator --> Validator["Citation, Unit & Conflict Validator"]
  Validator --> Profile["Atomic Versioned\nApplication Profile"]
  Profile --> ReqIntel["Request-Specific NFT Recs\n(6 Disciplines + Human Review)"]
  Profile --> UI["Application Intelligence UI\n(Registry + 15-Tab Detail + Admin)"]
```

---

## 3. Pipeline Execution Sequence

```mermaid
sequenceDiagram
  participant Sub as Submitter
  participant DB as SQLite (Outbox + Jobs)
  participant W as Pipeline Worker
  participant C as Source Connector
  participant V as Evidence Validator

  Sub->>DB: Submit intake request
  DB-->>DB: Insert request + transactional_outbox row
  W->>DB: Drain outbox & deduplicate job by app key
  W->>DB: Claim job lease (worker_id, lease_expires_at)
  W->>W: Resolve application identity
  alt Real connector without source auth
    W->>DB: Mark job awaiting_authorization
  else Authorized / fixture connector
    W->>C: fetchChanges + fetchDocument + fetchPermissions
    W->>DB: Upsert raw docs, versions, classifications, chunks
    W->>V: Validate citations, numeric units & contradictions
    W->>DB: Atomically publish profile vN + request recommendations
  end
```

---

## 4. Database Schema Domains (`2026_12_application_intelligence_v1`)

| Domain | Tables |
| :--- | :--- |
| Settings | `intelligence_settings` |
| Application Registry | `applications`, `application_aliases`, `application_sources`, `application_request_links` |
| Source & Processing | `source_documents`, `source_document_versions`, `source_document_permissions`, `source_document_relationships`, `document_classifications`, `document_chunks`, `document_embeddings` |
| Structured Intelligence | `knowledge_facts`, `knowledge_citations`, `knowledge_relationships`, `knowledge_conflicts`, `knowledge_gaps`, `application_profiles`, `application_profile_versions` |
| Request & Review | `request_intelligence`, `knowledge_reviews` |
| Orchestration | `sync_jobs`, `sync_job_attempts`, `sync_stage_checkpoints`, `source_sync_checkpoints`, `job_events`, `transactional_outbox` |
| Governance & Eval | `ai_executions`, `ai_evaluation_results`, `pipeline_metrics`, `audit_events` |

---

## 5. Protected API Endpoints

All routes require a verified Bearer session (`401` when unauthenticated). Anonymous intake callers cannot browse, read, search, or trigger intelligence APIs.

- **Application Registry (`admin`, `reviewer` for writes; permission-scoped internal roles for reads):**
  - `GET /api/applications`, `POST /api/applications`
  - `GET /api/applications/:id`, `PATCH /api/applications/:id`, `DELETE /api/applications/:id` (`admin` only)
  - `POST /api/applications/:id/aliases`, `POST /api/applications/:id/sources`, `POST /api/applications/:id/confirm-identity`
  - `GET /api/applications/:id/{intelligence,architecture,nfrs,risks,sources,versions,sync-history}`
  - `POST /api/applications/:id/{refresh,reprocess}`
- **Request-Specific Intelligence (`admin`, `reviewer`, or assigned `team_member`):**
  - `GET /api/requests/:id/intelligence`
  - `POST /api/requests/:id/intelligence/refresh`
  - `POST /api/requests/:id/intelligence/reviews`
- **Permission-Scoped Knowledge Search:**
  - `GET /api/knowledge/search?q=...&applicationId=...&sourceSystem=...`
- **Admin Intelligence Control Center (`admin` only):**
  - `GET /api/admin/intelligence/{settings,metrics,jobs,jobs/:id,audit,evaluations,adapters}`
  - `PATCH /api/admin/intelligence/settings`
  - `POST /api/admin/intelligence/jobs/:id/{retry,cancel}`
  - `POST /api/admin/intelligence/{run-scheduler,evaluate}`

---

## 6. AI Extraction, Security & Data Policy

- **Zero Fabricated Facts:** When no authorized Jira/Confluence evidence exists, profiles report explicit knowledge gaps rather than invented summaries or metrics.
- **No Fake Embeddings:** Vector indexing stays `unconfigured` until an approved embedding endpoint and store (`pgvector`) are configured. Keyword + RRF retrieval fallback is active.
- **Prompt Injection Defense:** Source documents containing instruction-override patterns are flagged with `prompt_injection_signal`, excluded from instruction context, and blocked from published facts.
- **Permission Isolation:** `source_document_permissions` is enforced strictly inside SQLite queries before returning chunks, source docs, or derived facts to non-admin users.
- **Fail-Closed AI Data Policy:** `approvedAiDataPolicy` defaults to `fail_closed_unconfigured`, keeping extraction deterministic unless explicitly switched to an approved internal LiteLLM gateway.

---

## 7. Production Adapter Readiness

| Adapter | Status | Notes |
| :--- | :--- | :--- |
| SQLite (WAL Mode) | `operational` | Active development/QA store. |
| PostgreSQL | `not_configured` | Requires `pg`/`psycopg` driver + approved `DATABASE_URL`. |
| pgvector Semantic Index | `not_configured` | Requires PostgreSQL `pgvector` extension + approved embedding provider. |
| Redis / Worker Broker | `not_configured` | Current runtime uses durable SQLite lease queue + transactional outbox. |
| S3 / GCS Object Storage | `not_configured` | Attachments remain disabled until approved storage and scanning exist. |
| Direct Jira/Confluence REST | `blocked_auth_required` | Requires approved read-only service identity + ACL sync. |
| OTel / Prometheus / Langfuse | `not_configured` | Local DB metrics, AI execution logs, and audit events are active. |
| Daily Scheduler | In-process polling | Requires an always-on host or external CronJob (Kubernetes/OpenShift) for guaranteed daily runs. |

---

## 8. Isolated Verification & Evaluation Metrics

All automated tests run strictly against an isolated temporary SQLite file (`/tmp/veritas_intel_test.db` via `VERITAS_DB_PATH`) and delete it afterwards:

- Transactional outbox creation & 2-request deduplication: **Passed**
- Fail-closed real connector gate (`awaiting_authorization`): **Passed**
- Synthetic fixture ingestion, raw doc storage, chunking & v1 profile publish: **Passed**
- Permission isolation (reviewer blocked from admin-only doc in search & facts): **Passed**
- Contradiction preservation (Jira `p95 < 500ms` vs Confluence `p95 < 200ms`): **Passed**
- Partial source failure isolation (Jira error while Confluence deletion succeeded): **Passed**
- Stale worker lease recovery, daily scheduler tick, job cancel: **Passed**
- Request-specific NFT recommendations across all 6 disciplines: **Passed**
- Synthetic AI Evaluation Suite (`veritas-intelligence-synthetic-v1`): **14/14 passed** (`passRate: 1.0`, `citationPrecision: 1.0`, `unsupportedClaimsRejected: 2`, `conflictsDetected: 1`, `factsExtracted: 27`, `relationshipsExtracted: 4`, `isSynthetic: true`).

---

## 9. Manual DB Path Reconciliation Procedure

1. Stop the application server before inspecting live SQLite files.
2. Back up both `data/veritas_nft.db` and `backend/data/veritas_nft.db`.
3. Compare row counts and latest `updated_at` timestamps across `users`, `user_credentials`, `requests`, `questions`, and `test_tracks` (the newer active database in this snapshot is `backend/data/veritas_nft.db`).
4. Set `VERITAS_DB_PATH` explicitly to the chosen canonical path in deployment configuration so `BASE_DIR` nesting cannot create a second database file.
