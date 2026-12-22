# Veritas Experience Lab — Page-by-Page Demo Coverage Matrix

| Page / Module | Persona(s) | Demo Data | Interactive Actions | Backend Connected | Verified Status |
| --- | --- | --- | --- | --- | --- |
| Entry & Persona Selector (`/demo`) | All visitors | 4 personas, 10 scenarios, 4 dataset profiles | Pick scenario, dataset size, enter immediately | `GET /api/demo/v1/catalog`, `POST /api/demo/v1/session` | Automated + Build verified |
| Public Intake Form (`IntakeFormView`) | Requester, Admin preview | Real live tracks & 103 questions + conditional rules | `Fill Sample Answers`, branch peek, Demo AI follow-ups, submit | `/api/demo/v1/public/intake/*`, `/api/demo/v1/requests` | Build verified |
| Submitter Dashboard | Requester | Submitter-scoped requests across statuses | View details, edit/resubmit, submit new request | `/api/demo/v1/portal` | Verified via automated test |
| Reviewer Dashboard (List/Kanban/Table + Branching) | Reviewer | Full 60-request sandbox queue & workload | Filter, switch view modes, prioritize, assign to engineer | `/api/demo/v1/portal`, `PATCH /api/demo/v1/requests/:id` | Verified via automated test |
| Team Member Dashboard | Engineer | Assigned tasks with coordination status | Start execution, update coordination, submit verdict report | `/api/demo/v1/portal`, `PATCH /api/demo/v1/requests/:id` | Verified via automated test |
| Request Detail Drawer + KB Panel | All internal | Timeline, reviewer notes, synthetic Jira/Confluence KB | Review findings, regenerate mock KB | `/api/demo/v1/requests/:id/knowledge-base*` | Build verified |
| Application Registry | Reviewer, Engineer, Admin | 12 fictional enterprise applications (`APM-1042`..`APM-1302`) | Search, inspect criticality/stack, register fictional app | `/api/demo/v1/applications` | Build verified |
| Application Intelligence Detail | Reviewer, Engineer, Admin | Facts, citations, topology, conflicts, gaps, versions, sync jobs | Filter sources, run simulated sync/reprocess, review evidence | `/api/demo/v1/applications/:id/*` | Verified via automated test |
| Admin Overview / Tracks / Form Builder / Settings / Users | Admin | Full sandbox counts, real tracks/questions, 20 synthetic users | CRUD tracks/questions/settings/synthetic users inside sandbox | `/api/demo/v1/{tracks,questions,settings,users}` | Build verified |
| Admin Integrations (LiteLLM & MCP) | Admin | Mock Jira/Confluence connections & Demo AI config | Toggle mock settings; external endpoints blocked (403) | `/api/demo/v1/{ai,mcp}/*` | Verified (403 block tested) |
| Admin Intelligence Control Centre | Admin | Metrics, sync jobs, evaluations, adapter status, audit log | Retry job, trigger daily sync, run citation evaluation | `/api/demo/v1/admin/intelligence/*` | Build verified |
| Demo Control Bar, Guided Tours & Presentation Mode | All demo personas | 4 tours, virtual clock offset, confirmation modals | Switch persona/scenario, `+1d`, Present, Reset, Exit | `/api/demo/v1/session/*` | Verified via automated test |

## Limitations & Future Work
- Sandbox state is stored in server memory (single-node); multi-replica production demo deployments should swap the session store to Redis + dedicated demo PostgreSQL database.
- Demo AI uses deterministic fixture-backed responses and does not reflect live LLM latency or reasoning accuracy.
