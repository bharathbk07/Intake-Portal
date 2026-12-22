# 01 — Product Overview

> **Current Snapshot (`2026-12-22`):** Veritas NFT supports **6 testing & engineering tracks** (`e2e`, `performance`, `resilience`, `security`, `cadf`, `client_implementation`), **103 dynamic intake questions**, modular Admin pages, custom SVG visual assets, **Veritas Experience Lab** (`/demo`), and the **Architecture 4.0 Python-native backend**. See [README.md](../../README.md) for verified counts and benchmarks.

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Executive and product-level overview of Veritas NFT, target users, testing tracks, value proposition, and current delivery status.

---

## Table of Contents

- [Purpose & Vision](#purpose--vision)
- [Problem Statement](#problem-statement)
- [Primary Focus & Supported Testing Tracks](#primary-focus--supported-testing-tracks)
- [Stakeholders & Personas](#stakeholders--personas)
- [Core Value Proposition](#core-value-proposition)
- [High-Level End-to-End Flow](#high-level-end-to-end-flow)
- [Current Product Maturity](#current-product-maturity)

---

## Purpose & Vision

**Veritas NFT** (from `metadata.json`: *"Enterprise non-functional testing intake portal for performance, security, resilience audits, and end-to-end testing workflows"*) provides a single, structured front door for engineering teams requesting validation across release readiness and non-functional testing disciplines.

Rather than relying on scattered Slack threads, spreadsheets, or inconsistent Jira tickets, Veritas NFT captures complete, branch-aware intake details up front, enriches missing context with optional AI-generated follow-up questions, routes requests through an internal review and assignment workflow, and assists assigned testing engineers with a cited knowledge base drawn from prior Jira and Confluence work (currently synthetic/fail-closed pending source authorization).

---

## Problem Statement

Enterprise testing teams face recurring intake bottlenecks:

1. **Incomplete submissions:** Teams request "E2E testing" or "load testing" without specifying dependencies, environments, test data strategy, SLO targets, or rollback/blast-radius constraints.
2. **Form fatigue:** Static mega-forms ask irrelevant questions (e.g., asking web viewport questions for an API-only batch job or PCI questions for public data).
3. **Opaque triage & ownership:** Requests lack clear ownership transitions between submission, reviewer triage, assignee execution, and completion reporting.
4. **Slow ramp-up for assignees:** Assigned engineers manually hunt through Jira stories, acceptance criteria, and Confluence runbooks to establish context.
5. **High friction for submitters:** Requiring internal portal accounts just to submit an intake request discourages timely submissions.

---

## Primary Focus & Supported Testing Tracks

Consistent with the UI and `portal_settings.enabled_categories_json`, Veritas NFT supports four testing tracks. **End-to-End**, **Performance**, and **Resilience** are presented consistently as **primary focus tracks** in the intake UI, while **Security** remains fully supported:

| Track Key | Display Label | Positioning | Key Intake Dimensions |
| :--- | :--- | :--- | :--- |
| `e2e` | End-to-End Testing | Primary Focus | Journey patterns, cutover/partner sandboxes, downstream dependencies, execution channels, viewports/API/async/batch, test data, automation status, feature flags, acceptance criteria, timelines |
| `performance` | Performance Testing | Primary Focus | Peak RPS, p95/p99 latency SLOs, workload mix, payload profile, load profiles (soak, spike), DB row counts, baselines, autoscaling, pass/fail gates |
| `resilience` | Resilience Testing | Primary Focus | RTO/RPO, fault injection scenarios (AZ/region failover, DB termination, latency injection, queue partition, DNS/cert expiry), steady-state hypotheses, blast radius, GameDay format, runbooks |
| `security` | Security Assessment | Supported Track | Assessment depth, retest references, attack surface (public API, OAuth/OIDC, RBAC/multi-tenant, file uploads, mTLS), compliance threats, prior scans, severity gates |

Administrators can toggle any track on or off globally via `portal_settings.enabled_categories_json` without redeploying.

---

## Stakeholders & Personas

| Persona | Auth Required | Role Key | Responsibilities |
| :--- | :--- | :--- | :--- |
| **Request Submitter** | **No** (public intake) | `public-intake` (system marker) | Opens the intake form directly, selects an enabled track, answers relevant branched questions + optional AI follow-ups, submits request, receives reference ID (`NFT-2026-XXXX`). |
| **Testing Reviewer** | Yes | `reviewer` | Views submitted/active requests, claims for triage (`under_review`), requests clarifications (`changes_requested`), sets priority/notes/due dates, assigns to a team member (`assigned`). |
| **Testing Team Member (Assignee)** | Yes | `team_member` | Views **only** assigned requests, reviews intake details + AI follow-ups + Knowledge Base, updates coordination status & next step, moves through `in_progress` to `completed` with execution report. |
| **Portal Administrator** | Yes | `admin` | Manages portal settings, tracks, SLAs, announcement banners, dynamic questions & branching rules, internal user directory & passwords, LiteLLM runtime settings, and MCP connections. |

> **Legacy Note:** A `submitter` user role exists in seed data (`usr-sub-1`, `usr-sub-2`) and `SubmitterDashboard.tsx`, but internal login for `submitter` is disabled (`401`). Submitters use the unauthenticated public intake path.

---

## Core Value Proposition

1. **Zero-Friction Public Intake:** Request submitters need no account, yet strict server-side validation, rate limiting, and honeypot protection keep internal queues safe.
2. **Relevant-Only Questionnaires:** 77 seeded questions dynamically filter by track and conditional answers across 5 operators — submitters see only what matters.
3. **Admin Agility Without Redeploys:** Question ordering, requiredness, options, branching conditions, track toggles, SLA guidance, and LiteLLM non-secret settings persist in SQLite and take effect immediately.
4. **AI-Ready & Context-Aware Workflow:** Optional LiteLLM follow-up generation catches missing edge cases before submission, and the MCP Knowledge Base framework prepares request-specific context with explicit source citations and missing-data transparency.
5. **Security-First Fail-Closed Posture:** Real external MCP execution stays locked (`403`) until enterprise per-user source authorization is integrated, preventing accidental data leakage.

---

## High-Level End-to-End Flow

1. **Submit (Anonymous):** Submitter fills core metadata → selects testing track → answers visible conditional questions → optionally answers AI follow-up questions → submits request (`submitted`).
2. **Triage (Reviewer / Admin):** Internal reviewer reviews request and either requests changes (`changes_requested`), puts under review (`under_review`), or assigns to a specialist team member (`assigned`).
3. **Auto-Enrich (System):** Transitioning to `assigned` automatically triggers knowledge-base generation (in `synthetic_demo` mode if `VERITAS_DEMO_MODE=true`; otherwise fail-closed/unconfigured notice).
4. **Execute & Coordinate (Assigned Team Member):** Assignee updates `coordination_status`, `next_step`, moves status to `in_progress`, logs execution findings, and marks `completed`.
5. **Govern (Admin):** Admin continuously tunes questions, branching rules, users, LiteLLM settings, and MCP connectors.

---

## Current Product Maturity

- **Current Stage:** Dev/QA transition snapshot (single-node Express + SQLite + Python bridge).
- **Build Health:** Currently blocked by missing `src/data/seedData.ts`.
- **External Integrations:** LiteLLM live path implemented (unverified); Jira/Confluence MCP transport implemented (live mode intentionally fail-closed).
- **Recommended Next Milestone:** Restore `src/data/seedData.ts`, add automated tests, remediate High-priority security items (SSO/OIDC, LiteLLM SSRF check, source authorization), and replace per-request Python subprocess spawning before production rollout. See [Production Readiness](../06-operations-and-quality/24-production-readiness.md).
