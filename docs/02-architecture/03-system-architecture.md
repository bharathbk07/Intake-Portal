# 03 — System Architecture

> **Current Snapshot (`2026-12-22`):** Diagrams below document the original Express monolith (`11` tables). The live schema now has **43 tables**, **Architecture 3.0** BFF/observability boundaries, **Experience Lab** (`/demo`), and **Architecture 4.0** Python-native services — see [Current State](../architecture/current-state.md), [Target State](../architecture/target-state.md), and [Python Backend Architecture](../architecture/python-backend.md).

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Current implemented system architecture (plus comparison to target production architecture) with all 13 required Mermaid diagrams grounded strictly in the repository source code.

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [1. System Context Diagram](#1-system-context-diagram)
- [2. Container Architecture](#2-container-architecture)
- [3. Component Architecture](#3-component-architecture)
- [4. Deployment Architecture](#4-deployment-architecture)
- [5. Public Intake Submission Sequence](#5-public-intake-submission-sequence)
- [6. Internal Authentication Sequence](#6-internal-authentication-sequence)
- [7. Reviewer Assignment Sequence](#7-reviewer-assignment-sequence)
- [8. Team Member Task Completion Sequence](#8-team-member-task-completion-sequence)
- [9. AI Follow-Up Generation Sequence](#9-ai-follow-up-generation-sequence)
- [10. MCP Knowledge Retrieval Sequence](#10-mcp-knowledge-retrieval-sequence)
- [11. Database Entity Relationship Diagram](#11-database-entity-relationship-diagram)
- [12. Request Lifecycle State Diagram](#12-request-lifecycle-state-diagram)
- [13. Security Trust Boundary Diagram](#13-security-trust-boundary-diagram)
- [Current vs. Proposed Production Architecture](#current-vs-proposed-production-architecture)

---

## Architecture Overview

Veritas NFT follows a single-node, three-layer architecture:

1. **Presentation Layer (Browser SPA):** React 19 + TypeScript + Vite 8 + Tailwind CSS v4. Communicates exclusively over JSON HTTP calls (`src/utils/api.ts`). Holds internal staff Bearer tokens solely in JavaScript memory (`inMemoryToken`).
2. **Application & API Layer (Node.js ESM / Express 4):** `server.mjs` listens on port `3000` (configurable via `PORT`). Enforces rate limiting, authentication/RBAC (`backend/authService.mjs`), intake validation (`backend/intakeValidation.mjs`), AI follow-up orchestration (`backend/litellmService.mjs`), and MCP knowledge base synthesis (`backend/mcpKnowledgeService.mjs`). In development, Express mounts Vite middlewares directly; in production, it serves compiled `dist/` assets with an SPA fallback.
3. **Persistence Layer (Python 3 Bridge + SQLite):** For every DB operation, `server.mjs` spawns `python3 backend/db_service.py`, passing an action payload on `stdin` and reading structured JSON on `stdout`. SQLite runs in `WAL` mode with `PRAGMA foreign_keys = ON`.

---

## 1. System Context Diagram

```mermaid
flowchart TB
    Submitter["Request Submitter<br/>(Unauthenticated External / Internal Engineer)"]
    Reviewer["Testing Reviewer<br/>(Authenticated Internal Staff)"]
    TeamMember["Testing Team Member<br/>(Authenticated Assignee)"]
    Admin["Portal Administrator<br/>(Authenticated Admin)"]

    Veritas["Veritas NFT Portal<br/>(React SPA + Express 4 + Python/SQLite)"]

    LiteLLM["LiteLLM Proxy<br/>(Optional External Service)<br/>Env: LITELLM_BASE_URL / API_KEY"]
    JiraMCP["Jira MCP Server<br/>(Configured via mcp_connections)<br/>Status: Fail-Closed"]
    ConfluenceMCP["Confluence MCP Server<br/>(Configured via mcp_connections)<br/>Status: Fail-Closed"]

    Submitter -->|"Submits intake form &<br/>answers AI follow-ups (HTTPS)"| Veritas
    Reviewer -->|"Triages, reviews & assigns<br/>requests (HTTPS + Bearer)"| Veritas
    TeamMember -->|"Executes assigned requests &<br/>views KB (HTTPS + Bearer)"| Veritas
    Admin -->|"Manages questions, users, settings,<br/>LiteLLM & MCP (HTTPS + Bearer)"| Veritas

    Veritas -.->|"Optional chat completions<br/>(fallback to mock if unset)"| LiteLLM
    Veritas -.->|"Planned read-only JSON-RPC<br/>(blocked 403 until source auth)"| JiraMCP
    Veritas -.->|"Planned read-only JSON-RPC<br/>(blocked 403 until source auth)"| ConfluenceMCP
```

---

## 2. Container Architecture

```mermaid
flowchart TB
    subgraph Client ["Browser Container"]
        SPA["React 19 SPA<br/>(Vite Bundle / Tailwind v4)<br/>In-memory Bearer Token"]
    end

    subgraph Runtime ["Single Host / Container (Node v22 + Python 3.11)"]
        Express["Express 4 API Server<br/>(server.mjs, port 3000)<br/>32 API Routes + Vite/Static SPA"]
        PyBridge["Python 3 DB Subprocess<br/>(backend/db_service.py)<br/>Spawned per DB action"]
        SQLite[("SQLite 3.40.1 DB<br/>data/veritas_nft.db<br/>WAL mode, 11 tables")]
    end

    subgraph External ["External Dependencies (Optional / Unverified)"]
        LiteLLM["LiteLLM HTTP Endpoint"]
        Jira["Jira MCP Endpoint"]
        Confluence["Confluence MCP Endpoint"]
    end

    SPA -->|"HTTP/JSON (/api/*)"| Express
    Express -->|"stdin/stdout JSON"| PyBridge
    PyBridge -->|"sqlite3 stdlib (parameterized SQL)"| SQLite
    Express -.->|"fetch POST /chat/completions"| LiteLLM
    Express -.->|"fetch JSON-RPC (fail-closed)"| Jira
    Express -.->|"fetch JSON-RPC (fail-closed)"| Confluence
```

---

## 3. Component Architecture

```mermaid
flowchart LR
    subgraph Frontend ["src/"]
        App["App.tsx<br/>Root Orchestrator & Theme"]
        Intake["IntakeFormView.tsx<br/>Public Questionnaire"]
        AuthGate["AuthGate.tsx<br/>Login & Admin Claim"]
        RevDash["ReviewerDashboard.tsx"]
        TMDash["TeamMemberDashboard.tsx"]
        AdmDash["AdminDashboard.tsx"]
        FormBld["AdminFormBuilder.tsx<br/>+ BranchingMap.tsx"]
        McpCard["AdminMcpSettingsCard.tsx"]
        KBPanel["RequestKnowledgeBasePanel.tsx"]
        Drawer["RequestDetailDrawer.tsx<br/>+ RequestsTable.tsx"]
        ApiClient["utils/api.ts<br/>Bearer Client"]
        BranchUtil["utils/branching.ts"]
    end

    subgraph Backend ["server.mjs & backend/"]
        Srv["server.mjs<br/>Routes, Rate Limits, Middleware"]
        AuthSvc["authService.mjs<br/>scrypt, SHA-256 Sessions, RBAC"]
        ValSvc["intakeValidation.mjs<br/>Branch & Payload Validator"]
        AiSvc["litellmService.mjs<br/>Follow-Ups & KB Synthesis"]
        McpSvc["mcpKnowledgeService.mjs<br/>MCP Connections, SSRF, JSON-RPC"]
        DbPy["db_service.py<br/>Schema, Migrations, CRUD"]
    end

    App --> Intake
    App --> AuthGate
    App --> RevDash
    App --> TMDash
    App --> AdmDash
    AdmDash --> FormBld
    AdmDash --> McpCard
    Drawer --> KBPanel
    Intake --> BranchUtil
    FormBld --> BranchUtil
    App --> ApiClient

    ApiClient --> Srv
    Srv --> AuthSvc
    Srv --> ValSvc
    Srv --> AiSvc
    Srv --> McpSvc
    Srv --> DbPy
    McpSvc --> AiSvc
```

---

## 4. Deployment Architecture

Current deployment model (preview / single-node dev/QA runtime):

```mermaid
flowchart TB
    Internet["Corporate / Browser Clients"]
    Proxy["Cloud Run / Reverse Proxy TLS Termination<br/>(ais-dev / ais-pre preview host)"]

    subgraph Container ["Application Container (Port 3000)"]
        Node["node server.mjs<br/>(NODE_ENV=production serves dist/)<br/>or dev Vite middleware"]
        Env["Server Environment Secrets<br/>VERITAS_ADMIN_PASSCODE<br/>VERITAS_DEMO_MODE<br/>VERITAS_DB_PATH<br/>LITELLM_BASE_URL / API_KEY<br/>JIRA/CONFLUENCE_MCP_*"]
        Python["python3 backend/db_service.py"]
        Disk[("Local Persistent / Ephemeral Volume<br/>data/veritas_nft.db (+ -wal / -shm)")]
    end

    Internet -->|"HTTPS"| Proxy
    Proxy -->|"HTTP :3000"| Node
    Env -.->|"process.env"| Node
    Node -->|"child_process.spawn"| Python
    Python -->|"File I/O"| Disk
```

> **Operational Warning:** Single-file SQLite + local disk + in-memory rate limiters cannot be horizontally scaled across multiple stateless replicas without replacing SQLite with a managed RDBMS and externalizing rate-limit state.

---

## 5. Public Intake Submission Sequence

```mermaid
sequenceDiagram
    actor Sub as Submitter (Unauthenticated)
    participant UI as IntakeFormView
    participant API as server.mjs
    participant Val as intakeValidation.mjs
    participant AI as litellmService.mjs
    participant DB as db_service.py / SQLite

    Sub->>UI: Open Portal URL
    UI->>API: GET /api/public/intake/config
    API->>API: Check IP/Global Rate Limit (120/m, 600/m)
    API->>DB: get_public_intake_config
    DB-->>API: settings + visible questions (77 max)
    API-->>UI: 200 JSON (Cache-Control: no-store)

    opt Optional AI Follow-Up Questions
        Sub->>UI: Click Generate Follow-Ups
        UI->>API: POST /api/public/intake/follow-ups
        API->>API: Check Rate Limit (12/10m, 60/10m)
        API->>Val: Validate base payload & active answers
        API->>AI: generateAiFollowUps (sanitized mode)
        AI-->>API: Questions (LiteLLM or mock fallback)
        API-->>UI: 200 JSON (no env/host leakage)
    end

    Sub->>UI: Complete form & Submit
    UI->>API: POST /api/public/intake/requests (128kb max)
    API->>API: Check Rate Limit (10/15m, 60/15m) & honeypot
    API->>DB: get_public_intake_config
    API->>Val: validatePublicIntakeSubmission (active branch only)
    Val-->>API: Sanitized payload (or 400 errors)
    API->>DB: create_public_request
    DB->>DB: Check submissionsOpen & enabledCategories
    DB->>DB: Assign NFT-2026-XXXX, is_demo_fixture=0
    DB-->>API: createdId + createdAt
    API-->>UI: 201 Created { id, status: "submitted", createdAt }
```

---

## 6. Internal Authentication Sequence

```mermaid
sequenceDiagram
    actor Staff as Internal Staff (Admin / Reviewer / Team Member)
    participant UI as AuthGate / api.ts
    participant API as server.mjs
    participant Auth as authService.mjs
    participant DB as db_service.py / SQLite

    UI->>API: GET /api/auth/status
    API->>DB: Check user_credentials count & admin passcode flag
    DB-->>API: { needsAdminClaim, passcodeConfigured }
    API-->>UI: 200 Status

    alt First-Run Admin Claim (no passcode & no admin credential)
        Staff->>UI: Submit new admin password
        UI->>API: POST /api/auth/claim-admin
        API->>Auth: hashPassword() (random salt + scrypt 64B)
        API->>DB: Persist user_credentials for admin
        API->>Auth: generateSessionToken() + SHA-256 hash
        API->>DB: Insert auth_sessions (12h TTL)
        API-->>UI: 200 { token, user }
    else Standard Internal Login
        Staff->>UI: Enter email & password
        UI->>API: POST /api/auth/login
        API->>API: Check Login Rate Limit (15/15m, 120/15m)
        API->>DB: Fetch user & credential (reject submitter role)
        API->>Auth: Verify scrypt (timingSafeEqual) OR env passcode SHA-256
        API->>Auth: generateSessionToken() + hashToken()
        API->>DB: Insert auth_sessions (12h TTL)
        API-->>UI: 200 { token, user }
    end

    UI->>UI: Store token in JS memory (inMemoryToken)
    UI->>API: GET /api/portal (Authorization: Bearer <token>)
    API->>Auth: requireAuth -> SHA-256 lookup in auth_sessions
    API-->>UI: 200 Role-scoped portal state
```

---

## 7. Reviewer Assignment Sequence

```mermaid
sequenceDiagram
    actor Rev as Testing Reviewer
    participant UI as ReviewerDashboard
    participant API as server.mjs
    participant DB as db_service.py / SQLite
    participant MCP as mcpKnowledgeService.mjs

    Rev->>UI: Select request & assign team member
    UI->>API: PATCH /api/requests/:id (Bearer token)
    API->>API: requireAuth + role check (reviewer/admin)
    API->>DB: Load existing request
    API->>DB: update_request (status="assigned", assigneeId, assigneeName, dueDate, activityEvent)
    DB-->>API: Updated portal state

    Note over API,MCP: Auto-run KB trigger when status transitions to "assigned"
    API->>DB: Load mcp_settings & mcp_connections
    alt autoRunOnAssign = true
        API->>MCP: generateRequestKnowledgeBase(request, settings, connections)
        MCP-->>API: KB payload (synthetic_demo / unconfigured / auth_required)
        API->>DB: save_request_knowledge_base (errors caught silently)
    end

    API-->>UI: 200 Updated portal state
```

---

## 8. Team Member Task Completion Sequence

```mermaid
sequenceDiagram
    actor TM as Assigned Team Member
    participant UI as TeamMemberDashboard / RequestDetailDrawer
    participant API as server.mjs
    participant DB as db_service.py / SQLite

    TM->>UI: Open My Assigned Requests
    UI->>API: GET /api/portal (Bearer token)
    API->>DB: fetch_full_state (scoped WHERE assignee_id = viewer_id)
    DB-->>API: Only assigned requests
    API-->>UI: 200 Scoped state

    TM->>UI: Open Knowledge Base tab
    UI->>API: GET /api/requests/:id/knowledge-base
    API->>API: Verify assignee_id === req.authUser.id
    API->>DB: fetch_request_knowledge_base
    API-->>UI: 200 KB payload

    TM->>UI: Update coordinationStatus, nextStep, status="in_progress"
    UI->>API: PATCH /api/requests/:id
    API->>API: Verify team_member owns request
    API->>DB: update_request + append activityEvent
    API-->>UI: 200 Updated state

    TM->>UI: Enter executionReport & mark status="completed"
    UI->>API: PATCH /api/requests/:id
    API->>DB: update_request (execution_report_json, status="completed")
    API-->>UI: 200 Completed state
```

---

## 9. AI Follow-Up Generation Sequence

```mermaid
sequenceDiagram
    participant Caller as Public Intake or Internal UI
    participant API as server.mjs
    participant DB as db_service.py / SQLite
    participant AI as litellmService.mjs
    participant LLM as External LiteLLM Proxy

    Caller->>API: POST /api/public/intake/follow-ups OR /api/ai/follow-ups
    API->>DB: fetch_litellm_settings (runtime row id=1)
    DB-->>API: enabled, model, timeoutMs, mockFallbackEnabled, maxQuestions
    API->>AI: generateAiFollowUps(input, runtimeSettings)

    alt enabled == false
        AI-->>API: { status: "disabled", questions: [] }
    else LITELLM_BASE_URL & LITELLM_API_KEY configured
        AI->>LLM: POST {LITELLM_BASE_URL}/chat/completions (AbortSignal timeout)
        alt Valid JSON response
            LLM-->>AI: Structured follow-up array
            AI-->>API: { status: "live", source: "litellm", questions }
        else Timeout / Error / Bad JSON
            alt mockFallbackEnabled == true
                AI-->>API: Deterministic track-specific mock questions (fallback notice)
            else mockFallbackEnabled == false
                AI-->>API: { status: "error", questions: [] }
            end
        end
    else Env credentials missing
        alt mockFallbackEnabled == true
            AI-->>API: Deterministic track-specific mock questions (source: "mock")
        else mockFallbackEnabled == false
            AI-->>API: { status: "unconfigured", questions: [] }
        end
    end

    Note over API: Public endpoint strips env var names & host details
    API-->>Caller: 200 JSON follow-up payload
```

---

## 10. MCP Knowledge Retrieval Sequence

```mermaid
sequenceDiagram
    actor User as Admin / Reviewer / Assigned Team Member
    participant API as server.mjs
    participant Auth as authService.mjs
    participant DB as db_service.py / SQLite
    participant MCP as mcpKnowledgeService.mjs
    participant AI as litellmService.mjs

    User->>API: POST /api/requests/:id/knowledge-base/generate
    API->>API: Verify role & assignee ownership
    API->>API: Verify request status in [assigned, in_progress, completed]
    API->>DB: Load mcp_settings & mcp_connections
    API->>MCP: generateRequestKnowledgeBase(...)

    alt mode == "live_mcp"
        MCP->>Auth: isSourceAuthorizationConfigured()
        Auth-->>MCP: false (HARDCODED FAIL-CLOSED)
        MCP-->>API: { status: "auth_required" }
        API-->>User: 403 Forbidden (fail-closed)
    else mode == "synthetic_demo" AND VERITAS_DEMO_MODE == true
        MCP->>MCP: Build synthetic Jira & Confluence fixtures (honors scenarioOverride)
        MCP->>AI: Optional LiteLLM synthesis OR deterministic builder
        MCP->>DB: save_request_knowledge_base
        API-->>User: 200 KB payload (source marked synthetic_demo)
    else mode == "synthetic_demo" AND VERITAS_DEMO_MODE == false
        MCP-->>API: { status: "unconfigured" / disabled notice }
        API-->>User: 200 Status payload (no fake live claims)
    end
```

---

## 11. Database Entity Relationship Diagram

```mermaid
erDiagram
    users ||--o| user_credentials : "has password hash (CASCADE)"
    users ||--o{ auth_sessions : "owns active sessions (CASCADE)"
    users ||--o{ requests : "reviewer_id / assignee_id (logical)"
    requests ||--o| request_knowledge_bases : "request_id (logical)"

    portal_settings {
        int id PK "CHECK id=1"
        text portal_name
        text portal_tagline
        int submissions_open
        text paused_message
        text announcement_banner
        text enabled_categories_json
        int triage_sla_hours
        int standard_lead_time_days
        int show_sla_guidance
        int require_architecture_link
    }

    users {
        text id PK
        text name
        text email
        text role
        text title
        text specialties_json
        int active
    }

    user_credentials {
        text user_id PK,FK
        text password_hash
        text salt
        int must_change_password
        text updated_at
    }

    auth_sessions {
        text token_hash PK
        text user_id FK
        text expires_at
        text created_at
    }

    questions {
        text id PK
        text section
        text category_scope
        text label
        text helper_text
        text placeholder
        text type
        text options_json
        int required
        int is_visible
        int sort_order
        int is_core
        text condition_json
    }

    requests {
        text id PK "NFT-2026-XXXX"
        text title
        text application_name
        text business_unit
        text category
        text priority
        text target_release_date
        text environment
        text status
        text submitter_id
        text submitter_name
        text submitter_email
        text reviewer_id
        text assignee_id
        text answers_json
        text ai_followups_json
        text execution_report_json
        text activity_log_json
        int is_demo_fixture
        text coordination_status
        text next_step
        text created_at
        text updated_at
    }

    litellm_settings {
        int id PK "CHECK id=1"
        int enabled
        text model
        int timeout_ms
        int mock_fallback_enabled
        int max_questions
        text updated_at
        text updated_by
    }

    mcp_settings {
        int id PK "CHECK id=1"
        int enabled
        text mode
        int auto_run_on_assign
        int jira_enabled
        int confluence_enabled
        int timeout_ms
        text allowed_jira_projects_json
        text allowed_confluence_spaces_json
        text enabled_tools_json
        text demo_scenario
        text updated_at
        text updated_by
    }

    mcp_connections {
        text id PK
        text name
        text connector "CHECK jira|confluence"
        text endpoint_url
        text secret_env_var
        text allowed_scopes_json
        text enabled_tools_json
        int timeout_ms
        int enabled
        text updated_at
        text updated_by
    }

    request_knowledge_bases {
        text request_id PK
        text payload_json
        text updated_at
    }

    schema_migrations {
        text id PK
        text applied_at
    }
```

---

## 12. Request Lifecycle State Diagram

```mermaid
stateDiagram-v2
    [*] --> submitted : Public intake submit or Admin create

    submitted --> under_review : Reviewer / Admin claims
    submitted --> changes_requested : Reviewer / Admin requests info
    submitted --> assigned : Reviewer / Admin assigns directly

    under_review --> changes_requested : Needs more details
    under_review --> assigned : Reviewer / Admin assigns

    changes_requested --> under_review : Re-opened by Reviewer / Admin
    changes_requested --> assigned : Reviewer / Admin assigns

    assigned --> in_progress : Team Member starts work (or Reviewer/Admin)
    assigned --> under_review : Reassigned / pulled back by Reviewer/Admin

    in_progress --> completed : Team Member / Admin / Reviewer submits report
    in_progress --> assigned : Reassigned / paused

    completed --> [*]
```

*Note:* The backend `PATCH /api/requests/:id` enforces role ownership rather than a rigid finite-state transition table; exact allowed role actions are documented in [Workflow & Request Lifecycle](../05-workflows-and-guides/11-workflow-and-request-lifecycle.md).

---

## 13. Security Trust Boundary Diagram

```mermaid
flowchart TB
    subgraph Untrusted ["Zone 0: Untrusted Internet / Public"]
        Anon["Anonymous Submitter"]
        ExtAI["LiteLLM Response<br/>(Untrusted Model Output)"]
        ExtMCP["Jira / Confluence Responses<br/>(Untrusted External Content)"]
    end

    subgraph PublicGate ["Zone 1: Public API Gate (No Auth)"]
        PubRoutes["/api/public/intake/*<br/>/api/health, /api/auth/login<br/>128kb cap, honeypot, rate limits"]
    end

    subgraph InternalGate ["Zone 2: Authenticated Staff Boundary"]
        Bearer["requireAuth (Bearer SHA-256 lookup)"]
        RBAC["requireRole(admin|reviewer|team_member)<br/>+ assignee_id ownership checks"]
    end

    subgraph Core ["Zone 3: Trusted Backend & Storage"]
        SrvLogic["server.mjs + validation"]
        SecretEnv["Server-Only Env Secrets<br/>(Never serialized to UI/SQLite)"]
        PyDB["python3 db_service.py<br/>Parameterized SQLite WAL"]
    end

    subgraph FailClosed ["Zone 4: Fail-Closed Gate"]
        Gate["isSourceAuthorizationConfigured() === false<br/>Blocks live_mcp with HTTP 403"]
    end

    Anon -->|"Sanitized intake only"| PubRoutes
    PubRoutes --> SrvLogic
    Bearer --> RBAC
    RBAC --> SrvLogic
    SrvLogic --> PyDB
    SecretEnv --> SrvLogic
    SrvLogic -.->|"Gap: Missing SSRF check"| ExtAI
    SrvLogic --> Gate
    Gate -.->|"SSRF validated + redirect:error"| ExtMCP
```

---

## Current vs. Proposed Production Architecture

| Aspect | Current Snapshot (Dev/QA) | Proposed Production Target |
| :--- | :--- | :--- |
| **Database Engine** | Single-file SQLite (`data/veritas_nft.db`) via spawned Python subprocess | Managed PostgreSQL with connection pooling (or Node-native driver) |
| **Authentication** | Local salted `scrypt` passwords + in-memory Bearer token | Enterprise OIDC/SAML SSO + MFA + `HttpOnly; Secure; SameSite` session cookies |
| **Source Authorization** | Fail-closed (`return false`) | Per-user OAuth / scoped ACL delegation against Jira & Confluence |
| **Rate Limiting** | In-memory `Map` without `trust proxy` | Distributed store (e.g., Redis) + API gateway WAF + explicit `trust proxy` |
| **Horizontal Scaling** | Single process, local disk | Stateless replicas behind load balancer |
| **Observability** | Minimal `console.error` | Structured JSON logs, correlation IDs, metrics, health/readiness probes |
| **Security Headers** | `x-powered-by` disabled only | Full Helmet/CSP/HSTS/X-Content-Type-Options/Referrer-Policy |
| **Secrets Management** | `.env` / runtime env vars | Managed secret store (e.g., Secret Manager / Vault) with rotation |
