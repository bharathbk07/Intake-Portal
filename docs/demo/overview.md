# Veritas Experience Lab — Overview & Architecture

*Explore. Experience. Understand.*

## Purpose
Veritas Experience Lab lets leadership, stakeholders, customers, and engineers explore the full Veritas NFT platform **without login credentials, corporate SSO, Jira/Confluence credentials, LiteLLM tokens, or production data**.

## Entry Points
- **From Portal Landing**: Click **Explore Interactive Demo** on the public overview page.
- **Direct Shareable URL**: Open `/demo` directly to land on the persona selector.

## Security & Isolation Architecture
```text
Anonymous Visitor (/demo)
   ↓ POST /api/demo/v1/session
Isolated Visitor Sandbox (`sb_*`) + HMAC-signed `vlab_*` token (2h TTL, in-memory only)
   ↓ Authorization: Bearer vlab_*
Demo BFF (/api/demo/v1/*)  ──X──> Enterprise API (/api/* rejects `vlab_*` tokens with 401)
   ↓ Role & Resource RBAC inside sandbox
Synthetic Dataset (12 apps, 60 reqs, 20 users) + Mock Jira/Confluence + Demo AI
```

## Key Safeguards
- Separate issuer (`veritas-experience-lab`), audience (`veritas-demo-bff`), and token prefix (`vlab_`).
- Token rotation on every persona switch; old tokens are immediately revoked.
- Visitor A and Visitor B have independent sandboxes; mutations never leak across visitors.
- Adding external MCP/Jira/Confluence endpoints is explicitly blocked (HTTP `403`).
- All AI responses are clearly labeled **`Demo AI — simulated responses`** with zero outbound calls or paid tokens.
- Max active sandboxes capped (`200`) with automatic 5-minute TTL cleanup sweep.

## Personas (Strictly Mapped to Implemented Roles)
| Persona | Role | Synthetic Identity | Primary Workflow |
| --- | --- | --- | --- |
| External Requester | `submitter` | Maya Lin | Submit intake with `Fill Sample Answers`, conditional branching & Demo AI follow-ups |
| NFT Reviewer | `reviewer` | David Patel | Triage list/Kanban/table queue, inspect branching, assign engineers |
| Team Member / Perf Engineer | `team_member` | Elena Vance | Execute assigned tasks, explore Architecture & Evidence, submit verdicts |
| Administrator | `admin` | Marcus Thorne | Manage tracks, Form Builder, mock integrations, Intelligence Engine, synthetic users |

> Note: `Engineering Manager` and `Executive / VP` are not separate backend roles in Veritas NFT today; executive journeys are delivered through the **Leadership Demo** guided tour and **Presentation Mode**.

## 10-Scenario Library
A. Healthy Application · B. New Application Onboarding · C. Performance Bottleneck · D. Resilience Incident · E. Missing NFRs · F. Failed Intelligence Pipeline · G. Zero Trust Security · H. Stale Knowledge · I. Conflicting Requirements · J. Large-Scale Application.

## Dual Runtime Implementations (Verified)
- **Preview Runtime (Node.js):** `packages/demo-*`, `services/demo-session/`, `adapters/demo/`, `gateways/demo-bff/` — verified via `node tests/demo/verify-experience-lab.mjs` (**12/12 passed**).
- **Python 4.0 Runtime:** `demo/veritas_demo/__init__.py` served by `python_runtime/server.py` under `/api/demo/v1/*` — verified via `python3 -m unittest tests/python/test_arch4.py -v` (**10/10 passed**).

