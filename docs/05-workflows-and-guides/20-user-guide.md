# 20 — User Guide

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Step-by-step usage guide for **Request Submitters**, **Testing Reviewers**, and **Testing Team Members**. For administrator workflows, see [Administrator Guide](21-administrator-guide.md).

---

## Table of Contents

- [Guide for Request Submitters (No Login Required)](#guide-for-request-submitters-no-login-required)
- [Light & Dark Theme Toggle](#light--dark-theme-toggle)
- [Internal Staff Sign-In](#internal-staff-sign-in)
- [Guide for Testing Reviewers](#guide-for-testing-reviewers)
- [Guide for Testing Team Members (Assignees)](#guide-for-testing-team-members-assignees)
- [Reading the Knowledge Base Panel](#reading-the-knowledge-base-panel)
- [Troubleshooting Common User Issues](#troubleshooting-common-user-issues)

---

## Guide for Request Submitters (No Login Required)

You do **not** need an account or password to submit a testing request.

1. **Open the Veritas NFT portal URL.** The public intake form opens immediately.
   - If an announcement banner is visible, review SLA/freeze guidance (e.g., standard 10-business-day lead time for E2E requests with partner dependencies).
   - If submissions are temporarily paused, contact the testing team directly using your organization's normal channel.
2. **Enter core request details:**
   - Request Title, Application Name, Business Unit
   - Priority, Target Release Date, Target Environment
   - Your Name and Corporate Email
3. **Select a Testing Track:**
   - **Primary Focus Tracks:** **End-to-End**, **Performance**, **Resilience**
   - **Supported Track:** **Security**
   - Only tracks enabled by your administrator are selectable.
4. **Answer visible questionnaire sections:**
   - Questions appear dynamically based on your track and prior answers (e.g., choosing *"AZ / Region Failover"* reveals region pair details; choosing *"Restricted (PCI / Regulated)"* reveals audit evidence controls).
   - Hidden conditional questions are **not** required.
   - Complete all required fields marked as required across **System Context**, **Track-Specific Targets**, and **Environment Readiness**.
5. **Optional — Generate AI Follow-Up Questions:**
   - Click the follow-up generation control to receive targeted clarifying questions tailored to your answers.
   - If live AI is unconfigured, the portal clearly indicates that fallback/mock questions are displayed.
   - Answering helpful follow-ups speeds up reviewer triage.
6. **Submit the Request:**
   - Submit once all required visible fields are complete.
   - **Save your Reference ID** (`NFT-2026-XXXX`) shown on the confirmation screen.

> **Important Limitation:** Without an account, there is currently **no login-free status tracking page**. Share your `NFT-2026-XXXX` reference ID with the testing team if you need updates or to provide clarifications.

---

## Light & Dark Theme Toggle

Use the theme toggle button in the top header bar to switch between **Light** and **Dark** themes. Your selection is saved in your browser for future visits and applies across the intake form, dashboards, drawers, and settings panels.

---

## Internal Staff Sign-In

1. Click **Staff Sign-In** in the header (only **Admins**, **Reviewers**, and **Team Members** sign in).
2. Enter your corporate email and password assigned by your administrator.
   - *First-time setup:* If no admin password exists yet and no passcode is configured, the screen presents the one-time **Admin Claim** form instead.
3. **Session note:** For security, your login token is held strictly in browser memory. **Refreshing the page signs you out** and returns you to the public intake screen.

---

## Guide for Testing Reviewers

1. After signing in, the **Reviewer Dashboard** displays submitted and active requests (demo fixture requests `NFT-2026-0104`–`0109` appear only when `VERITAS_DEMO_MODE=true`).
2. Use filters and search to find new `submitted` requests and click any row to open the **Request Detail Drawer**.
3. Review:
   - Core metadata & target release date
   - Conditional questionnaire answers
   - AI follow-up Q&A (if provided by the submitter)
   - Activity history timeline
4. Take triage actions:
   - **Claim for Review:** Move status to `under_review`.
   - **Request Changes:** Record clear guidance in **Reviewer Notes** and set status to `changes_requested` (follow up with the submitter out-of-band, as submitters cannot log in to view notes).
   - **Assign to Team Member:** Select an active `team_member`, set optional due date & reviewer notes, and save. Status moves to `assigned` and the system automatically attempts to generate a request Knowledge Base.

---

## Guide for Testing Team Members (Assignees)

1. Sign in to view **only the requests assigned to you**.
2. Open an assigned request to review scope, answers, AI follow-ups, reviewer notes, and due date.
3. Open the **Knowledge Base** panel inside the drawer (see below).
4. Keep stakeholders informed by updating:
   - **Status:** Move from `assigned` → `in_progress` → `completed`.
   - **Coordination Status** (e.g., `On Track`, `Waiting on Team`).
   - **Next Step:** Brief description of current blocker or upcoming milestone.
5. Before marking `completed`, record your **Execution Report** summary in the drawer.

---

## Reading the Knowledge Base Panel

Look closely at the badge/banner at the top of the Knowledge Base panel so you distinguish verified data from synthetic previews or errors:

- **`synthetic_demo`:** Sample Jira/Confluence records shown only when demo mode is enabled (`VERITAS_DEMO_MODE=true`). **Do not treat as real tickets.**
- **`unconfigured`:** MCP is disabled or no Jira/Confluence connections are active.
- **`auth_required` (`403`):** Live MCP access is intentionally blocked (fail-closed) until per-user Jira/Confluence source authorization is deployed.
- **`missing_data`:** Retrieval completed with no matching prior work found.
- **`error`:** Timeout or connection failure — retry later or consult Jira/Confluence directly.

---

## Troubleshooting Common User Issues

| Symptom | Cause | Action |
| :--- | :--- | :--- |
| Submitting says *"too many requests"* | Public rate limit hit (10 submissions / 15 min per IP) | Wait a few minutes before retrying |
| Submitting blocked as *"paused"* | Admin toggled submissions off | Contact testing team |
| Refreshing browser logs me out | Expected behavior (in-memory Bearer token) | Click Staff Sign-In again |
| *"Invalid credentials"* with submitter account | Submitters do not log in | Use the public intake form directly |
| Team Member cannot see a request | Not assigned to your user ID | Ask a Reviewer or Admin to verify assignment |
