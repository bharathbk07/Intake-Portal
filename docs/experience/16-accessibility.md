# Veritas NFT Experience 2.0 — Accessibility Notes

## Implemented Controls
- **Global Focus Ring**: `:focus-visible` outline (`2px solid var(--v-primary)`, `2px` offset) applied in `src/index.css`.
- **Keyboard Navigation**: `CommandPalette` supports `Ctrl/⌘+K`, `↑`/`↓`, `Enter`, and `Escape`; Kanban board cards are real `<button>` elements opening the detail drawer on click/Enter/Space.
- **Accessible Diagram Alternative**: `ArchitectureDiagram` provides a `Diagram / Table` toggle so screen-reader and keyboard users can inspect every node, direction, protocol, confidence state, and evidence doc ID without relying on SVG hit targets.
- **Reduced Motion**: `@media (prefers-reduced-motion: reduce)` suppresses keyframe animations and shortens transitions.
- **ARIA & Labels**: Icon-only controls (sidebar collapse/expand, theme switch, zoom controls, fullscreen toggle, command palette trigger) include explicit `aria-label` / `aria-pressed` attributes.
- **Color Independence**: `StatusIndicator` pairs semantic colors with distinct icons and text labels; `DistributionBar` includes a labeled legend with numeric counts.

## Limitations (Not Verified Here)
No formal automated WCAG 2.1 AA audit, screen-reader traversal session, or contrast-ratio measurement across every legacy admin subpage was executed during this turn.
