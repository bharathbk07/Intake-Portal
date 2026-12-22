# 13 — MCP Integrations (Jira & Confluence)

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Architecture of `backend/mcpKnowledgeService.mjs`, global MCP policy (`mcp_settings`), connection CRUD (`mcp_connections`), read-only tool allowlist, SSRF protections, synthetic demo mode, and the intentional fail-closed live-access gate.

> **Verification Status:** **Fail-Closed / Live Calls Blocked.** No live Jira or Confluence MCP servers are connected or verified in this snapshot. `isSourceAuthorizationConfigured()` intentionally returns `false`.

---

## Table of Contents

- [Purpose & Workflow Role](#purpose--workflow-role)
- [Fail-Closed Real Access Gate](#fail-closed-real-access-gate)
- [Read-Only Tool Allowlist](#read-only-tool-allowlist)
- [Global MCP Settings (`mcp_settings`)](#global-mcp-settings-mcp_settings)
- [Connection Management (`mcp_connections`)](#connection-management-mcp_connections)
- [SSRF & Outbound Request Hardening](#ssrf--outbound-request-hardening)
- [Knowledge Base States & Synthetic Demo Mode](#knowledge-base-states--synthetic-demo-mode)
- [Dual Configuration Nuance](#dual-configuration-nuance)
- [Prerequisites to Enable Live MCP](#prerequisites-to-enable-live-mcp)

---

## Purpose & Workflow Role

When a reviewer assigns an intake request to a team member (or when an authorized staff member clicks Generate in `RequestKnowledgeBasePanel`), Veritas NFT builds a **request-specific knowledge base** containing:
- End-to-end / testing scope summary grounded in intake answers.
- Relevant prior Jira stories/work and each story's acceptance criteria.
- Relevant Confluence architecture/runbook pages.
- Explicit source citations/links, plus transparent indicators distinguishing **synthetic demo data**, **missing data**, **connection errors**, and **auth-required fail-closed blocks**.

---

## Fail-Closed Real Access Gate

In `backend/authService.mjs:20-25`:

```js
export function isSourceAuthorizationConfigured() {
  return false;
}
```

As a result:
- `PUT /api/mcp/settings` rejects `mode: "live_mcp"` with **HTTP `403`**.
- `POST /api/requests/:id/knowledge-base/generate` returns **HTTP `403`** with `status: "auth_required"` if live execution is attempted.
- No outbound request to Jira or Confluence can bypass this check until enterprise per-user source authorization is built.

---

## Read-Only Tool Allowlist

Write, delete, comment, transition, and administrative MCP tools are strictly forbidden. Only these **5 read-only operations** are allowed in `mcp_settings` and `mcp_connections`:

| Connector | Allowed Tool Name | Purpose |
| :--- | :--- | :--- |
| Jira | `jira_search_issues` | Search prior stories/work matching request context |
| Jira | `jira_get_issue` | Fetch specific Jira issue metadata |
| Jira | `jira_get_acceptance_criteria` | Extract story acceptance criteria |
| Confluence | `confluence_search_pages` | Search architecture, QA, SRE, and security docs |
| Confluence | `confluence_get_page` | Read specific Confluence page content/metadata |

---

## Global MCP Settings (`mcp_settings`)

Snapshot defaults in `data/veritas_nft.db`:
- `enabled`: `true` (`1`)
- `mode`: `"synthetic_demo"`
- `auto_run_on_assign`: `true` (`1`)
- `jira_enabled`: `true` (`1`)
- `confluence_enabled`: `true` (`1`)
- `timeout_ms`: `10000`
- `allowed_jira_projects_json`: `["PAY", "PLAT", "IDN", "RES"]`
- `allowed_confluence_spaces_json`: `["ARCH", "QA", "SRE", "SEC"]`
- `enabled_tools_json`: all 5 read-only tools above
- `demo_scenario`: `"normal"`

---

## Connection Management (`mcp_connections`)

Admins manage connections via `src/components/AdminMcpSettingsCard.tsx` (`/api/mcp/connections`):
- `connector`: strictly `'jira'` or `'confluence'` (DB `CHECK` constraint).
- `endpoint_url`: validated by `validateSafeOutboundUrl()`.
- `secret_env_var`: stores the **name** of a server-side environment variable (e.g., `JIRA_MCP_API_TOKEN`, `CONFLUENCE_MCP_API_TOKEN`) — **never** the secret value itself.
- `allowed_scopes_json`: allowed Jira project keys or Confluence space keys.
- `enabled_tools_json`: subset of the 5 read-only tools.
- `timeout_ms`, `enabled`: per-connection controls.

Snapshot currently has **`0` rows** in `mcp_connections`.

---

## SSRF & Outbound Request Hardening

`backend/mcpKnowledgeService.mjs` applies strict outbound controls:
- **`validateSafeOutboundUrl()`:** Allows only `http:`/`https:`, rejects embedded URL credentials (`user:pass@host`), blocks loopback (`127.0.0.1`, `::1`, `localhost`), RFC1918 private ranges, link-local/cloud metadata (`169.254.169.254`), and invalid hostnames.
- **`redirect: 'error'`:** Prevents open-redirect SSRF bypasses on JSON-RPC `fetch` calls.
- **Untrusted Source Handling:** External source responses and citation URLs are treated as untrusted input, bounded, validated, and rendered safely without HTML injection.

---

## Knowledge Base States & Synthetic Demo Mode

`RequestKnowledgeBasePanel.tsx` renders distinct visual states so users never confuse mock data or errors with live facts:
- **`synthetic_demo`:** Shown **only** when `VERITAS_DEMO_MODE=true`. `scenarioOverride` is ignored unless demo mode is active.
- **`missing_data`:** Retrieval succeeded but no matching Jira stories or Confluence pages were found.
- **`error`:** Connection timeout, HTTP failure, or malformed JSON-RPC response.
- **`auth_required`:** Live MCP access blocked fail-closed (`403`).
- **`unconfigured`:** MCP disabled or no active connections configured outside demo mode.

---

## Dual Configuration Nuance

`computeMcpStatus()` in `backend/mcpKnowledgeService.mjs` reads `JIRA_MCP_BASE_URL` and `CONFLUENCE_MCP_BASE_URL` from `.env` for status display, while the actual JSON-RPC transport pulls endpoint URLs from SQLite `mcp_connections`. Aligning these into a single source of truth is noted in [Technical Debt](../06-operations-and-quality/23-known-limitations-and-technical-debt.md).

---

## Prerequisites to Enable Live MCP

Before removing the fail-closed gate in `isSourceAuthorizationConfigured()`:
1. Integrate enterprise SSO/OIDC so users carry verified corporate identities.
2. Implement per-user OAuth delegation (or verified object-level ACL enforcement) for Jira and Confluence.
3. Confirm private-network egress policy if internal enterprise MCP endpoints use RFC1918 addresses (adjust SSRF allowlist explicitly for approved internal CIDRs only — do not disable SSRF checks).
4. Provision secrets via a managed secret store (never `.env` files in shared environments or SQLite).
5. Run security review and integration tests against non-production Jira/Confluence sandboxes.
