# 23 — Known Limitations and Technical Debt

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Truthful inventory of resolved items and remaining open technical debt verified against the current repository.

---

## Recently Resolved Items
| ID | Previously Open Issue | Resolution |
| :--- | :--- | :--- |
| ~~TD-00~~ | Missing `src/data/seedData.ts` | **Resolved** — `npm run lint` and `npm run build` pass with 0 errors. |
| ~~TD-12~~ | Missing HTTP security headers | **Resolved** — `securityHeadersMiddleware` (Node) & `security_response_headers` (Python) implemented. |
| ~~TD-18~~ | Unbounded Python subprocess spawning | **Mitigated / Resolved** — Node bridge now has 30s timeout + 10 MB cap; `python_runtime/server.py` eliminates subprocess spawning completely (**14.3× throughput gain**). |
| ~~TD-24~~ | No Dockerfile, CI, probes, metrics, structured logs, or automated tests | **Resolved** — `Dockerfile.python`, `docker-compose.python.yml`, K8s/OpenShift YAML, `.github/workflows/python-ci.yml`, `/health/*`, `/metrics`, and 3 passing test suites (**35 automated checks**). |
| ~~TD-25 (partial)~~ | Monolithic Admin dashboard & 1.35 MB JS bundle | **Resolved** — Split into modular admin sub-pages and lazy-loaded domain chunks (~678 KB initial bundle). |

---

## Remaining Open Limitations & Technical Debt

### Functional & UX
| ID | Limitation | Status |
| :--- | :--- | :--- |
| TD-01 | No login-free request status lookup for anonymous submitters | Open |
| TD-02 | No email, Slack, or webhook notifications | Open |
| TD-03 | Partial URL routing (`/demo` deep-linked; full sub-page router pending) | Open |
| TD-04 | Full page refresh logs internal staff out (by design: in-memory Bearer token) | Accepted trade-off |
| TD-05 | No live LiteLLM endpoint verified in this environment (uses deterministic fallback) | Blocked by credentials |
| TD-06 | Live Jira/Confluence MCP intentionally fail-closed (`403`) | Pending per-user source auth |

### Architecture, Migration & Scale
| ID | Limitation | Status |
| :--- | :--- | :--- |
| TD-07 | `server.mjs` retained for AI Studio port-3000 preview host (`fastapi`/`uvicorn` not installed in container) | Environment constraint |
| TD-08 | Remaining legacy admin/CRUD/MCP/intelligence write routes not yet ported into FastAPI routers | Next migration phase |
| TD-09 | PostgreSQL 16 + pgvector, Redis, RabbitMQ, and Celery not running in preview container (SQLite WAL active) | Blocked by environment |
| TD-10 | Corporate OIDC/SSO/MFA not yet wired | Pending IdP provisioning |
| TD-11 | Legacy Node.js `backend/integrations/litellmService.mjs` still active on preview host (Python adapter already validates outbound URLs) | Resolves with FastAPI cutover |
| TD-12 | Expired `auth_sessions` purge job defined in Celery Beat spec but not scheduled on SQLite preview | Pending worker deployment |
| TD-13 | Separate `Engineering Manager` and `Executive / VP` backend roles do not exist (covered via Leadership Demo tour & Presentation Mode) | Product decision |
| TD-14 | No `LICENSE` file declared in repository root | Open |
