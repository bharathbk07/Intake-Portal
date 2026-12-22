# 27 — Data Governance

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Data classification, storage inventory, personal data (PII) handling, demo fixture isolation, retention posture, external AI/MCP data-flow boundaries, and governance gaps.

---

## Table of Contents

- [Data Inventory & Classification](#data-inventory--classification)
- [Personal Data & Sensitive Intake Content](#personal-data--sensitive-intake-content)
- [Demo Fixture Isolation Policy](#demo-fixture-isolation-policy)
- [External Data Egress Boundaries](#external-data-egress-boundaries)
- [Retention, Backup & Deletion Gaps](#retention-backup--deletion-gaps)
- [Recommended Governance Controls for Production](#recommended-governance-controls-for-production)

---

## Data Inventory & Classification

| Data Asset | Table / Location | Classification | Contains Secrets? |
| :--- | :--- | :--- | :-: |
| Portal settings & SLA guidance | `portal_settings` | Internal | No |
| Intake questions & branching rules | `questions` | Internal | No |
| Intake requests & answers | `requests` | Confidential (may contain PII, architecture links, PCI/compliance notes) | No (submitters instructed not to paste secrets) |
| AI follow-up Q&A | `requests.ai_followups_json` | Confidential | No |
| Execution reports & activity logs | `requests.execution_report_json`, `activity_log_json` | Confidential / Internal Audit | No |
| Internal user directory | `users` | Internal (name, corporate email, role, title) | No |
| Local password hashes & salts | `user_credentials` | Restricted (hashed `scrypt`) | **Hash/Salt (Restricted)** |
| Session token hashes | `auth_sessions` | Restricted (SHA-256 hash) | **Token Hash (Restricted)** |
| LiteLLM runtime settings | `litellm_settings` | Internal (non-secret) | No |
| MCP settings & connection metadata | `mcp_settings`, `mcp_connections` | Internal (env var *names* only) | No |
| Generated knowledge bases | `request_knowledge_bases` | Confidential (derived from request + external source citations) | No |
| API keys & passcodes | Server `process.env` only | **Restricted / Secret** | **Yes** |

---

## Personal Data & Sensitive Intake Content

- **Submitter contact data:** `submitter_name`, `submitter_email` collected on every public submission.
- **Internal staff data:** `users.name`, `users.email`, `users.title`.
- **Note on seeded users:** The 8 seeded accounts in `data/veritas_nft.db` represent placeholder fixture identities for portal testing; sanitize or replace them with real corporate accounts via IdP/SSO before production rollout.
- **Regulated intake context:** Questions `q-data-classification`, `q-pci-scope`, and `q-pii-controls` ask submitters to describe data classification and masking controls — add clear UI guidance warning submitters never to paste production PII, credentials, tokens, or regulated payloads into free-text fields.

---

## Demo Fixture Isolation Policy

Migration `2026_12_isolate_demo_fixtures_v1` enforces **reversible non-destructive isolation**:
- Strictly the 6 seeded demo records (`NFT-2026-0104`–`0109`) matching both ID and seeded title are flagged `is_demo_fixture = 1`.
- Real or unrecognized records remain `is_demo_fixture = 0` and are never purged by migrations.
- `VERITAS_DEMO_MODE=false` (default) excludes `is_demo_fixture = 1` from `GET /api/portal`, disables `scenarioOverride`, and blocks `POST /api/reset-demo` (`403`).

---

## External Data Egress Boundaries

1. **LiteLLM (`backend/litellmService.mjs`):** When `LITELLM_BASE_URL` and `LITELLM_API_KEY` are configured, selected intake metadata/answers (and optionally MCP excerpts) are sent to the configured LiteLLM endpoint. Ensure the proxy is corporate-approved with appropriate DPA/retention terms and no public-model training retention before enabling in production.
2. **Jira & Confluence MCP (`backend/mcpKnowledgeService.mjs`):** Outbound calls are **blocked fail-closed (`403`)** until per-user source authorization is implemented. Read-only tool restrictions prevent write/mutation side effects on external systems.

---

## Retention, Backup & Deletion Gaps

- **No automated retention policy** for old `requests`, `request_knowledge_bases`, or expired `auth_sessions`.
- **No DSAR / anonymization workflow** to redact `submitter_name` / `submitter_email` upon request.
- **No automated encrypted backups** or tested disaster-recovery restore drills.
- **Unencrypted SQLite file** on disk (`data/veritas_nft.db`).

---

## Recommended Governance Controls for Production

1. Document and automate retention (e.g., archive completed requests after N months; purge expired `auth_sessions` daily).
2. Migrate to encrypted-at-rest managed PostgreSQL with point-in-time recovery.
3. Add explicit data-entry warning banner prohibiting secrets/production PII in intake textareas.
4. Establish formal AI data-processing approval before configuring a live `LITELLM_BASE_URL`.
5. Implement immutable audit logging covering reads/exports of confidential requests and admin configuration changes.
