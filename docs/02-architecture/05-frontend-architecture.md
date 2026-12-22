# 05 — Frontend Architecture

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** React 19 SPA architecture, state management, client routing, authentication token handling, branching UI evaluation, theming, and component hierarchy.

---

## Table of Contents

- [Architecture Summary](#architecture-summary)
- [Entry Point & Build Integration](#entry-point--build-integration)
- [Navigation & View Switching](#navigation--view-switching)
- [State Management & Data Fetching](#state-management--data-fetching)
- [Component Hierarchy](#component-hierarchy)
- [Client-Side Security Posture](#client-side-security-posture)
- [Theme Architecture (Light / Dark)](#theme-architecture-light--dark)
- [Known Frontend Issues & Debt](#known-frontend-issues--debt)

---

## Architecture Summary

The frontend is a **single-page application (SPA)** built with **React 19.0.1**, **TypeScript 7.0.2**, **Vite 8.3.0**, and **Tailwind CSS 4.3.3** (`@tailwindcss/vite`). It does **not** use a third-party router (no React Router) or global state library (no Redux/Zustand). All top-level state lives inside `src/App.tsx` and flows down via props and callbacks.

---

## Entry Point & Build Integration

- `index.html` mounts `/src/main.tsx` into `#root`.
- `src/main.tsx` renders `<App />` with `StrictMode`.
- `vite.config.ts` registers `@vitejs/plugin-react` and `@tailwindcss/vite`, and disables HMR when `DISABLE_HMR` is configured.
- In development (`npm run dev`), `server.mjs` runs Vite in middleware mode on port `3000`.
- In production (`NODE_ENV=production npm start`), `server.mjs` serves static assets built to `dist/` by `npm run build` (`vite build`).

---

## Navigation & View Switching

Because there is no URL router, `src/App.tsx` switches views using React state:

- **Default public view:** `IntakeFormView` renders immediately without requiring sign-in, hydrated by `GET /api/public/intake/config`.
- **Staff sign-in view:** Clicking internal staff login opens `AuthGate` (checks `GET /api/auth/status` to render either first-run Admin Claim or standard login).
- **Authenticated internal views (role-driven):**
  - `admin` → `AdminDashboard` (tabs for requests, Portal & Users, LiteLLM settings, MCP connections, Form Builder, Branching Map)
  - `reviewer` → `ReviewerDashboard`
  - `team_member` → `TeamMemberDashboard`
  - `submitter` → Legacy `SubmitterDashboard` (unreachable in normal operation because `submitter` login is rejected)
- **Shared detail view:** `RequestDetailDrawer` opens over dashboards to inspect answers, AI follow-ups, activity history, lifecycle actions, and `RequestKnowledgeBasePanel`.

---

## State Management & Data Fetching

All HTTP communication goes through `src/utils/api.ts`:

- Holds `inMemoryToken: string | null` strictly in module-level JavaScript memory (never written to `localStorage` or `sessionStorage`).
- Attaches `Authorization: Bearer <token>` on authenticated API calls.
- Surfaces structured errors (`error`, HTTP status codes, field validation details).
- `src/App.tsx` refreshes full role-scoped portal state via `GET /api/portal` after sign-in and after mutations (`PATCH /api/requests/:id`, question edits, user edits, settings edits).
- **Public intake isolation:** `IntakeFormView` calls only `/api/public/intake/config`, `/api/public/intake/follow-ups`, and `/api/public/intake/requests` — it never invokes `/api/portal` or reads internal state.

---

## Component Hierarchy

```text
App.tsx
├── Header (Brand, Theme Toggle, Public Intake / Staff Sign-In / Sign-Out)
├── IntakeFormView.tsx            # Unauthenticated public intake + AI follow-ups
├── AuthGate.tsx                  # Staff login + first-run Admin Claim
├── ReviewerDashboard.tsx
│   └── RequestsTable.tsx
│       └── StatusIndicator.tsx
├── TeamMemberDashboard.tsx
│   └── RequestsTable.tsx
│       └── StatusIndicator.tsx
├── AdminDashboard.tsx
│   ├── RequestsTable.tsx
│   ├── AdminFormBuilder.tsx
│   │   └── BranchingMap.tsx
│   └── AdminMcpSettingsCard.tsx
├── SubmitterDashboard.tsx        # LEGACY / UNREACHABLE
└── RequestDetailDrawer.tsx
    ├── StatusIndicator.tsx
    └── RequestKnowledgeBasePanel.tsx
```

---

## Client-Side Security Posture

- **No `VITE_*` secrets:** No API keys, passcodes, or backend URLs are referenced via `import.meta.env`.
- **In-memory tokens:** Reduces XSS token persistence compared to `localStorage`, at the cost of signing internal users out on full page refresh.
- **No `window.alert` / `window.open`:** Keeps the app compatible with embedded iframe preview environments.
- **Client validation is UX-only:** `src/utils/branching.ts` improves responsiveness, but `backend/intakeValidation.mjs` re-evaluates active branches and validates every submitted field server-side.
- **Untrusted content rendering:** React JSX escapes interpolated strings by default; no raw HTML injection sinks are used for intake answers or MCP knowledge-base citations.

---

## Theme Architecture (Light / Dark)

- Theme state (`light` / `dark`) is controlled in `src/App.tsx` via a toggle button and persisted client-side in `localStorage`.
- Both themes apply explicit surface, border, text, input, and badge contrast classes so intake forms, admin settings, status indicators, and drawers remain legible in both modes.

---

## Known Frontend Issues & Debt

1. **Missing `src/data/seedData.ts` (Critical):** 12 files import constants from `src/data/seedData`, preventing compilation and builds.
2. **Large monolithic components:** `IntakeFormView.tsx` (1,833 lines), `App.tsx` (1,155 lines), `AdminDashboard.tsx` (1,001 lines), `AdminFormBuilder.tsx` (975 lines), and `RequestDetailDrawer.tsx` (943 lines) would benefit from decomposition into smaller feature hooks/subcomponents.
3. **No URL routing:** Users cannot bookmark or deep-link directly to `/login`, `/admin`, or a specific request drawer.
4. **Refresh logs staff out:** Because `inMemoryToken` is JS-only, refreshing the browser clears the authenticated session.
5. **Legacy files:** `SubmitterDashboard.tsx` and `localStorage` state helpers in `src/utils/storage.ts` remain in the repo.
