# 10 — Intake and Branching Engine

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Complete specification of the dynamic questionnaire engine, conditional branching operators, dual client/server validation, and the exact catalog of **all 77 seeded questions** verified from `data/veritas_nft.db`.

---

## Table of Contents

- [Engine Architecture & Dual Evaluation](#engine-architecture--dual-evaluation)
- [Sections, Scopes & Field Types](#sections-scopes--field-types)
- [Conditional Branching Operators](#conditional-branching-operators)
- [Question Distribution Summary](#question-distribution-summary)
- [Complete Catalog of All 77 Seeded Questions](#complete-catalog-of-all-77-seeded-questions)
- [Public Intake Metadata Fields](#public-intake-metadata-fields)
- [Admin Customization & Orphan Cleanup](#admin-customization--orphan-cleanup)

---

## Engine Architecture & Dual Evaluation

Both the browser (`src/utils/branching.ts`) and server (`backend/intakeValidation.mjs`) independently evaluate which questions belong to the **active branch** for a submission:

1. Filter questions where `is_visible = 1` and `category_scope === 'all'` or `category_scope === selectedCategory`.
2. For each question with a `condition_json`, evaluate the condition against the current `answers` map (including cascading/chained visibility checks).
3. **Client UX:** Displays only matching questions and recalculates completion progress immediately.
4. **Server Enforcement:** `validatePublicIntakeSubmission()` ignores hidden branch fields and enforces `required` strictly on currently visible active-branch questions.

---

## Sections, Scopes & Field Types

- **Sections:** `system_context`, `nfr_targets`, `environment_readiness` (plus `custom` supported for admin-created questions).
- **Scopes:** `all`, `e2e`, `performance`, `resilience`, `security`.
- **Field Types:** `text`, `textarea`, `select`, `multiselect`, `number`, `boolean`.

---

## Conditional Branching Operators

| Operator | Semantics | Typical Target Types |
| :--- | :--- | :--- |
| `equals` | Answer strictly equals `condition.value` | `select`, `text` |
| `not_equals` | Answer is non-empty/present and differs from `condition.value` | `select`, `text` |
| `includes` | Array answer contains `condition.value` | `multiselect` |
| `is_true` | Boolean answer is `true` | `boolean` |
| `is_false` | Boolean answer is `false` | `boolean` |

---

## Question Distribution Summary

Total seeded questions verified in `data/veritas_nft.db`: **77** (all `is_visible = 1`).

| Scope | Count | Core (`is_core=1`) | Conditional (`condition_json != null`) | Sort Range |
| :--- | ---: | ---: | ---: | :--- |
| `all` (`system_context` + `environment_readiness`) | 12 | 3 | 5 | `1–6`, `72–77` |
| `e2e` (`nfr_targets`) | 25 | 0 | 12 | `7–31` |
| `performance` (`nfr_targets`) | 14 | 0 | 4 | `32–45` |
| `resilience` (`nfr_targets`) | 13 | 0 | 6 | `46–58` |
| `security` (`nfr_targets`) | 13 | 0 | 6 | `59–71` |
| **Total** | **77** | **3** | **33** | `1–77` |

---

## Complete Catalog of All 77 Seeded Questions

### `system_context` — `all` (6 questions)

| # | ID | Type | Req | Core | Opts | Label | Condition |
| :-: | :--- | :--- | :-: | :-: | :-: | :--- | :--- |
| 1 | `q-arch-diagram` | `text` | Y | Y | 0 | Architecture & Data-Flow Specification Link | — |
| 2 | `q-change-scope` | `textarea` | Y | Y | 0 | Scope Summary & Critical User Journeys | — |
| 3 | `q-change-driver` | `select` | Y | N | 5 | Request Driver / Release Type | — |
| 4 | `q-data-classification` | `select` | Y | Y | 4 | Data Classification Tier | — |
| 5 | `q-pci-scope` | `multiselect` | Y | N | 4 | Regulated Audit & Evidence Controls | `q-data-classification` `equals` `"Restricted (PCI / Regulated)"` |
| 6 | `q-pii-controls` | `multiselect` | Y | N | 4 | PII Handling & Masking Controls | `q-data-classification` `equals` `"Confidential (PII)"` |

### `nfr_targets` — `e2e` (25 questions, Primary Focus)

| # | ID | Type | Req | Opts | Label | Condition |
| :-: | :--- | :--- | :-: | :-: | :--- | :--- |
| 7 | `q-e2e-journey-type` | `select` | Y | 4 | Primary Journey Pattern | — |
| 8 | `q-e2e-cutover-plan` | `textarea` | Y | 0 | Dual-Run, Parallel Comparison & Rollback Approach | `q-e2e-journey-type` `equals` `"Platform Migration / Cutover"` |
| 9 | `q-e2e-partner-sandbox` | `textarea` | Y | 0 | External Partner Sandbox, SLA & Rate Limits | `q-e2e-journey-type` `equals` `"Partner / Third-Party Integration"` |
| 10 | `q-e2e-dependencies` | `textarea` | Y | 0 | Downstream Systems & Contract Dependencies | — |
| 11 | `q-e2e-dep-availability` | `select` | Y | 3 | Dependent Services Ready in Target Environment? | — |
| 12 | `q-e2e-dep-coordination` | `textarea` | Y | 0 | Stubbed Endpoints, Partner Owners & Readiness ETA | `q-e2e-dep-availability` `not_equals` `"All live & ready"` |
| 13 | `q-e2e-browsers-channels` | `multiselect` | Y | 4 | Target Execution Channels | — |
| 14 | `q-e2e-viewport-matrix` | `multiselect` | Y | 4 | Required Browser & Viewport Matrix | `q-e2e-browsers-channels` `includes` `"Web (Chromium / WebKit)"` |
| 15 | `q-e2e-api-contract` | `text` | Y | 0 | OpenAPI / GraphQL Schema & Auth Notes | `q-e2e-browsers-channels` `includes` `"REST / GraphQL API Suite"` |
| 16 | `q-e2e-async-events` | `textarea` | Y | 0 | Topics, Webhooks & Async Settlement Timeout | `q-e2e-browsers-channels` `includes` `"Event-Driven Async Flows"` |
| 17 | `q-e2e-batch-details` | `text` | Y | 0 | Batch Schedule, Input Volume & Reconciliation File | `q-e2e-browsers-channels` `includes` `"Batch Reconciliation"` |
| 18 | `q-e2e-test-data` | `select` | Y | 4 | Test Data Strategy | — |
| 19 | `q-e2e-test-data-details` | `textarea` | Y | 0 | Test Accounts, Fixture Needs & Reset Expectations | `q-e2e-test-data` `not_equals` `"Self-service generator / scripts"` |
| 20 | `q-e2e-automation-status` | `select` | Y | 4 | Existing Test Cases & Automation Readiness | — |
| 21 | `q-e2e-automation-link` | `text` | N | 0 | Test Suite Repository / CI Pipeline Link | `q-e2e-automation-status` `equals` `"Automated suite exists"` |
| 22 | `q-e2e-test-case-link` | `text` | N | 0 | Test Plan / TestRail / Zephyr Link | `q-e2e-automation-status` `equals` `"Manual test cases ready"` |
| 23 | `q-e2e-design-inputs` | `textarea` | Y | 0 | Acceptance Scenarios, Figma Flows & Spec Links | `q-e2e-automation-status` `equals` `"Needs new test design / cases"` |
| 24 | `q-e2e-negative-scenarios` | `multiselect` | N | 5 | Negative & Error-Handling Scenarios in Scope | — |
| 25 | `q-e2e-feature-flags` | `boolean` | Y | 0 | Are Feature Flags or Config Toggles Required? | — |
| 26 | `q-e2e-feature-flag-names` | `textarea` | Y | 0 | Feature Flag Keys, Target Values & Toggle Owner | `q-e2e-feature-flags` `is_true` |
| 27 | `q-e2e-acceptance-criteria` | `textarea` | Y | 0 | Acceptance Criteria & Release Sign-Off Gate | — |
| 28 | `q-e2e-execution-window` | `text` | Y | 0 | Code-Ready Date & Preferred Testing Window | — |
| 29 | `q-e2e-out-of-scope` | `textarea` | N | 0 | Deferred Scenarios & Known Environment Limitations | — |
| 30 | `q-e2e-partner-contacts` | `textarea` | N | 0 | Partner Teams & Coordination Contacts | — |
| 31 | `q-e2e-defect-triage` | `text` | N | 0 | Defect Triage Channel & Bug Tracking Project | — |

### `nfr_targets` — `performance` (14 questions, Primary Focus)

| # | ID | Type | Req | Opts | Label | Condition |
| :-: | :--- | :--- | :-: | :-: | :--- | :--- |
| 32 | `q-perf-rps` | `number` | Y | 0 | Target Peak Throughput (Requests / Sec) | — |
| 33 | `q-perf-latency` | `text` | Y | 0 | Latency SLO Targets (p95 / p99) | — |
| 34 | `q-perf-workload-mix` | `textarea` | Y | 0 | Critical Endpoint / Transaction Mix & Weights | — |
| 35 | `q-perf-payload-size` | `select` | N | 4 | Typical Request / Payload Profile | — |
| 36 | `q-perf-profiles` | `multiselect` | Y | 4 | Required Load Profiles | — |
| 37 | `q-perf-soak-notes` | `textarea` | Y | 0 | Soak Endurance Stability & Memory Criteria | `q-perf-profiles` `includes` `"8-Hour Soak Endurance"` |
| 38 | `q-perf-spike-factor` | `text` | Y | 0 | Spike Multiplier & Ramp Window | `q-perf-profiles` `includes` `"Spike / Burst"` |
| 39 | `q-perf-data-volume` | `textarea` | Y | 0 | Target Database Row Count & Cache Warm-Up State | — |
| 40 | `q-perf-baseline-exists` | `boolean` | Y | 0 | Do Previous Production or Load-Test Baselines Exist? | — |
| 41 | `q-perf-baseline-ref` | `text` | Y | 0 | Baseline Report Link & Key Comparison Metrics | `q-perf-baseline-exists` `is_true` |
| 42 | `q-perf-autoscaling` | `boolean` | Y | 0 | Validate Horizontal Autoscaling Under Load? | — |
| 43 | `q-perf-autoscale-params` | `text` | Y | 0 | Min/Max Replicas, Trigger Metric & Scale-Up Time | `q-perf-autoscaling` `is_true` |
| 44 | `q-perf-exit-criteria` | `textarea` | Y | 0 | Resource Ceiling & Pass/Fail Gate | — |
| 45 | `q-perf-exec-window` | `text` | N | 0 | Preferred Load Window & Shared-Environment Constraints | — |

### `nfr_targets` — `resilience` (13 questions, Primary Focus)

| # | ID | Type | Req | Opts | Label | Condition |
| :-: | :--- | :--- | :-: | :-: | :--- | :--- |
| 46 | `q-res-rto-rpo` | `text` | Y | 0 | RTO & RPO Recovery Objectives | — |
| 47 | `q-res-chaos-scenarios` | `multiselect` | Y | 5 | Fault Injection Scenarios Requested | — |
| 48 | `q-res-region-pair` | `text` | Y | 0 | Primary & Failover Regions / AZs | `q-res-chaos-scenarios` `includes` `"AZ / Region Failover"` |
| 49 | `q-res-db-engine` | `select` | Y | 4 | Database Engine & Replication Mode | `q-res-chaos-scenarios` `includes` `"Database Primary Termination"` |
| 50 | `q-res-latency-targets` | `text` | Y | 0 | Target Dependencies, Injected Delay & Fallback Behavior | `q-res-chaos-scenarios` `includes` `"Downstream Latency Injection"` |
| 51 | `q-res-queue-details` | `textarea` | Y | 0 | Affected Topics / Queues, DLQ Handling & Replay Verification | `q-res-chaos-scenarios` `includes` `"Kafka / Queue Partition"` |
| 52 | `q-res-dns-details` | `text` | Y | 0 | Domains / Certs in Scope & Automated Rotation Owner | `q-res-chaos-scenarios` `includes` `"DNS / Certificate Expiry"` |
| 53 | `q-res-steady-state` | `textarea` | Y | 0 | Steady-State Hypothesis & Health Signals | — |
| 54 | `q-res-blast-radius` | `textarea` | Y | 0 | Blast Radius Guardrails & Abort Triggers | — |
| 55 | `q-res-gameday-mode` | `select` | Y | 3 | Execution Format | — |
| 56 | `q-res-oncall-owner` | `text` | Y | 0 | Service On-Call Lead & Incident Bridge / Channel | `q-res-gameday-mode` `equals` `"Guided SRE GameDay"` |
| 57 | `q-res-runbook-link` | `text` | N | 0 | Recovery Runbook & Rollback Procedure Link | — |
| 58 | `q-res-backup-restore` | `boolean` | N | 0 | Include Backup Restore / Point-in-Time Recovery Verification? | — |

### `nfr_targets` — `security` (13 questions, Supported Track)

| # | ID | Type | Req | Opts | Label | Condition |
| :-: | :--- | :--- | :-: | :-: | :--- | :--- |
| 59 | `q-sec-testing-depth` | `select` | Y | 4 | Assessment Type & Depth | — |
| 60 | `q-sec-retest-ref` | `text` | Y | 0 | Prior Finding IDs / Ticket Links to Retest | `q-sec-testing-depth` `equals` `"Pre-Release Verification Retest"` |
| 61 | `q-sec-surface` | `multiselect` | Y | 5 | Attack Surface & Authentication Model | — |
| 62 | `q-sec-waf-url` | `text` | Y | 0 | External Staging Base URL & WAF Allowlist | `q-sec-surface` `includes` `"Public Internet API"` |
| 63 | `q-sec-oauth-scopes` | `textarea` | Y | 0 | Test Tenant Credentials & OAuth Scopes | `q-sec-surface` `includes` `"OAuth 2.0 / OIDC"` |
| 64 | `q-sec-rbac-matrix` | `textarea` | Y | 0 | Role Hierarchy & Cross-Tenant Test Accounts | `q-sec-surface` `includes` `"RBAC / Multi-Tenant Isolation"` |
| 65 | `q-sec-upload-details` | `textarea` | Y | 0 | Accepted File Types, Max Size & Webhook Signature Scheme | `q-sec-surface` `includes` `"File Upload / Webhook Ingestion"` |
| 66 | `q-sec-mtls-notes` | `text` | Y | 0 | Service Identity, Cert Issuer & Allowed Caller Policies | `q-sec-surface` `includes` `"Internal mTLS Mesh"` |
| 67 | `q-sec-compliance` | `textarea` | Y | 0 | Compliance & Threat Focus Areas | — |
| 68 | `q-sec-prior-scans` | `multiselect` | N | 5 | Automated Scans Already Completed | — |
| 69 | `q-sec-repo-access` | `text` | N | 0 | Source Repo, API Collection & Branch Under Review | — |
| 70 | `q-sec-out-of-scope` | `textarea` | N | 0 | Out-of-Scope Hosts, Rate-Limit Exceptions & Do-Not-Test Rules | — |
| 71 | `q-sec-severity-gate` | `select` | N | 3 | Release Blocking Severity Threshold | — |

### `environment_readiness` — `all` (6 questions)

| # | ID | Type | Req | Opts | Label | Condition |
| :-: | :--- | :--- | :-: | :-: | :--- | :--- |
| 72 | `q-env-parity` | `boolean` | Y | 0 | Production-Like Scale & Masking Confirmed | — |
| 73 | `q-env-observability` | `text` | N | 0 | APM / Telemetry Dashboard URL | `q-env-parity` `is_true` |
| 74 | `q-env-gap-plan` | `textarea` | Y | 0 | Scale Gap & Data Masking Remediation Plan | `q-env-parity` `is_false` |
| 75 | `q-env-access-needed` | `boolean` | Y | 0 | Special Environment Access or Approvals Required? | — |
| 76 | `q-env-access-details` | `textarea` | Y | 0 | Access Groups, Permissions & Approver Contact | `q-env-access-needed` `is_true` |
| 77 | `q-env-known-risks` | `textarea` | N | 0 | Release Freeze Dates, Blockers & Pre-Existing Issues | — |

---

## Public Intake Metadata Fields

In addition to the 77 dynamic questions, `backend/intakeValidation.mjs` validates fixed metadata fields:
- `title`, `applicationName`, `businessUnit`
- `category` (`e2e`, `performance`, `resilience`, `security`)
- `priority`, `targetReleaseDate`, `environment`
- `submitterName`, `submitterEmail`
- `website` (honeypot — must remain empty)
- Optional `aiFollowUps` array (persisted to `requests.ai_followups_json`)

---

## Admin Customization & Orphan Cleanup

Via `src/components/AdminFormBuilder.tsx` (`POST/PUT/DELETE /api/questions`, `POST /api/questions/reorder`):
- Admins can add custom questions, toggle visibility (`is_visible`), change `required`, edit `options_json`, reorder `sort_order`, and assign single-condition `condition_json` rules.
- `DELETE /api/questions/:id` automatically clears any downstream `condition_json` referencing the deleted question ID so forms never enter an unreachable state.
- `src/components/BranchingMap.tsx` renders parent→child links visually for auditability.
