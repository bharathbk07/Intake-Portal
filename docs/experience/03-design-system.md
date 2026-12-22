# Veritas NFT Experience 2.0 — Design System

## Typography
Preserved existing pairing configured in `index.html` and `src/index.css`:
- Display / Headings: **Bricolage Grotesque** (`--font-display`)
- Body / UI: **Public Sans** (`--font-sans`)
- IDs / Metrics / Code: **JetBrains Mono** (`--font-mono`, `tabular-nums`)

## Semantic Tokens (`src/index.css`)
- Brand & Intelligence: `--v-navy` (`#172554`), `--v-primary` (`#2563EB`), `--v-violet` (`#7C3AED`), `--v-teal` (`#0D9488`)
- Status: `--v-success` (`#16A34A`), `--v-warning` (`#D97706`), `--v-danger` (`#DC2626`)
- Surfaces: `--v-canvas`, `--v-surface`, `--v-surface-muted`, `--v-border`, `--v-border-strong`
- Density: `[data-density="compact"]` adjusts `--v-card-pad`, `--v-row-py`, and `--v-section-gap`

## Reusable Primitives (`src/components/ui/`)
- `VeritasAssetImage` — Lazy/eager image wrapper with `referrerPolicy="no-referrer"` and styled fallback
- `SectionHeader` — Consistent display heading, subtitle, and right-aligned actions
- `EmptyState` — Visual empty state with optional illustration, clear message, and action slot
- `SkeletonBlock` — Compositor-friendly loading placeholder
- `DistributionBar` — Proportional segmented bar displaying real counts and legend
- `CapacityBar` — Horizontal workload meter displaying real active/completed counts
- `OriginLabel` — Distinguishes `Source Fact`, `AI Interpretation`, `AI Recommendation`, and `Human Confirmed`
- `CommandPalette` — Keyboard-accessible (`Ctrl/⌘+K`) quick navigation and authorized request search
- `PipelineWorkflow` — Real-data stage visualizer for `sync_jobs` states (no simulated progress)

## Motion & Reduced Motion
Short compositor-only transitions (`200ms cubic-bezier(0.22, 1, 0.36, 1)`) wrapped with `@media (prefers-reduced-motion: reduce)` overrides disabling animations and transitions when requested by the OS.
