# Veritas NFT Experience 2.0 — UX Audit

## Scope
Baseline audit performed on the React + Vite + Tailwind v4 frontend (`src/`).

## Key Findings Addressed
1. **Hardcoded Colors & Missing Design Tokens** — Components repeated literal hex values (`#0F172A`, `#1D4ED8`, `#E2E8F0`) instead of semantic CSS custom properties. Experience 2.0 introduces `--v-*` tokens in `src/index.css` supporting dual light/dark themes and `comfortable`/`compact` density modes.
2. **Cold Public Entry** — Unauthenticated visitors landed directly on the full intake form with no overview, process explanation, or visual testing-track framing. Replaced with `PublicLandingView` featuring hero artwork, dynamic track cards sourced from `/api/public/intake/config`, and smooth entry into `IntakeFormView`.
3. **Receipt Screen Clarity** — Added a calm confirmation illustration (`submission-success.svg`) and one-click Copy Reference ID feedback.
4. **Sidebar Ergonomics & Navigation Clarity** — Fixed `w-64` sidebar lacked collapse support, lacked a global keyboard shortcut, and reused the same `Brain` icon for both `Application Intelligence` and Admin `Intelligence Engine`. Added collapsible desktop mode (`w-64` / `w-[68px]`), distinct `Activity` icon for `Intelligence Engine`, and global `Ctrl/⌘+K` `CommandPalette`.
5. **Visual Status Clutter** — `StatusIndicator` used bordered pill boxes across every list row. Upgraded to clean unboxed icon + text semantics with high contrast across light and dark themes.
6. **Reviewer & Team Member Visual Hierarchy** — Added real-data `DistributionBar`, Reviewer **List / Kanban Board / Table** views, specialist `CapacityBar` indicators, and Team Member factual intake-context completeness bars.
7. **Application Intelligence Visualizations** — Upgraded `ArchitectureDiagram` with zoom controls, component search, type filter, fullscreen toggle, and an accessible table view. Added domain coverage bars on `ApplicationDetailPage`, `OriginLabel` badges (`Source Fact` / `AI Interpretation` / `AI Recommendation` / `Human Confirmed`), and `PipelineWorkflow` for `sync_jobs` states on `AdminIntelligencePage` and Sync History.

## Preserved Behaviors
- Public intake without authentication
- All 77 questionnaire items, exact IDs, conditional branching, validation, and AI follow-ups
- In-memory Bearer session auth, RBAC, fail-closed Jira/Confluence source authorization, and demo fixture isolation
