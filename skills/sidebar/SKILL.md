---
name: sidebar
description: >
  Audit, repair, or build application sidebars and navigation drawers in web
  and desktop apps. Use when reviewing collapsible navigation, hover-to-reveal
  rails, file trees, workspace switchers, responsive drawers, or Zen modes,
  especially when navigation traps hover peeks, collapses awkwardly in tiled
  windows, shifts on scrollbar overflow, steals focus, or reflows active work.
---

# Sidebar Craft

Start with the user's work. Inspect the shell, breakpoints, scroll owners,
state model, focus behavior, keyboard bindings, and existing product
conventions before changing anything.

Choose the smallest applicable scope:
- **Audit:** report reproducible defects with exact file/line evidence. Do not edit.
- **Repair:** fix observed failures. Preserve working design and conventions.
- **Build:** derive the required presentations from the product's workflows.

An existing sidebar may need no changes. Do not introduce hover reveal, Zen
mode, new shortcuts, persistence, or customization UI solely because this skill
describes them. Read the relevant file in `references/` before implementing a
mechanism.

## The Ten Rules

### 1. Make every permanent column earn its width & hierarchy
Default to one primary navigation surface. Never stack a permanent icon rail,
tree, history list, and auxiliary panel by default, and never spawn a permanent
column as a side effect of visiting a feature. Establish clear visual hierarchy
across panes: quiet tinted workspace selection, stronger active-document
selection, distinct keyboard focus, and hover that never outranks selection.

### 2. Treat the 1280px desktop neighborhood as first-class
Half of a 5K Studio Display (`2560 CSS px`) is `1280px`. Tailwind's default
`xl:` (`min-width: 1280px`) is inclusive at `1280px`, so tiling gaps, browser
side panels, or zoom easily drop a half-screen window below `1280px` and lose
desktop navigation. Derive drawer thresholds from real usable work width
(`available - nav - optional inspector - gutters`) and preserve the user's
pinned preference across responsive narrowing.

### 3. Enforce presentation precedence & persistence boundaries
Do not collapse sidebar state into one `open: boolean`. Separate durable
preference (`"pinned" | "collapsed"`) from transient overlays and resolve
conflicts with one authoritative precedence table:

| Condition | Effective presentation | Durable preference |
|---|---|---|
| Zen active | Hidden, with accessible exit | Unchanged |
| Narrow, drawer closed | Hidden & `inert` | Unchanged |
| Narrow, drawer open | Modal drawer (focus contained) | Unchanged |
| Wide, pinned | In-flow navigation | `"pinned"` |
| Wide, collapsed, intentional hover | Non-modal overlay (`transform`) | `"collapsed"` |
| Wide, collapsed, otherwise | Hidden & `inert` | `"collapsed"` |

Entering Zen closes transient overlays and disables hover peek unless the
product explicitly opts in. Exiting Zen restores the exact prior layout.

### 4. Require pointer intent for hover-reveal & scope overlay holds
Never trigger hover-peek from raw `onMouseEnter` at `0 ms`.
- Require dwell (`~100-140 ms`) with movement-slop reset (`~4-6 px`) on a
  narrow activation strip (`~8-12 px`), plus exit grace (`~200-300 ms`).
- Cancel pending dwell on `pointerdown` (even stationary), `pointercancel`,
  `Escape`, window blur, hidden document, active drags (`e.buttons !== 0`),
  and touch (`e.pointerType === "touch"`).
- **Never hold peek open on a generic `[aria-expanded="true"]` descendant:**
  expanded folder chevrons carry `aria-expanded="true"` and will trap the
  sidebar open. Scope holds to explicitly owned menu/popover triggers or state.
- Always provide explicit Pin/Collapse controls, keyboard toggle, and a way to
  disable hover-reveal. See `references/pointer-intent.md`.

### 5. Animate surfaces cleanly without thrashing the work
A transient peek must be a positioned overlay animated with `transform`,
causing `0 px` displacement to underlying text, editors, or scroll offset. For
durable pin/collapse, snap the layout track across live editors, canvases, or
terminals instead of animating `width` or `grid-template-columns` frame by
frame; if width animation is used on lightweight views, lock inner content to a
fixed width inside `overflow: hidden`. Keep transitions interruptible without
remounting and honor `prefers-reduced-motion`. See `references/motion-and-geometry.md`.

### 6. Make scrollbar overflow geometrically boring
Where classic always-visible OS scrollbars can appear, put
`scrollbar-gutter: stable` and `overscroll-behavior-y: contain` on the actual
scroll owner (and scrollable submenus) so adding one row causes `0 CSS px`
horizontal shift. Do not blindly add gutters to containers whose scrollbars are
intentionally hidden; apply containment where scroll chaining is undesirable.

### 7. Reserve real space for controls, focus, and resize
Never float collapse controls over links, icons, or macOS traffic lights.
- Keep hidden sidebars and closed drawers `inert` so Tab never enters offscreen
  controls; disable pointer hit targets immediately when closed.
- Use full-row hit targets separate from tree chevrons; keep row actions
  visible while focused, hovered, on coarse pointers (`@media (hover: none)`),
  or while their own menu trigger is open.
- In Electron/macOS shells, confine `-webkit-app-region: drag` to explicit
  titlebar space and set `no-drag` on interactive sidebar content.
- If the sidebar is resizable, clamp min/max width, reset on double-click,
  disable text selection during drag, persist width separately from collapse,
  and expose `role="separator"` keyboard resizing.

### 8. Keep navigation alive across route changes
Mount the sidebar in a persistent shell above active views. Keep tree expansion
state at the persistent tree root keyed by normalized full paths (never bare
folder names, and never dropped when a parent collapses or overwritten by
background data refreshes). Preserve scroll position independently per pane,
and never replay sidebar entrance animations on navigation.

### 9. Respect user agency without inventing customization machinery
Keep defaults quiet and free of promotional upsells above user content. When a
product has optional sections, let users hide or favorite them while keeping
hidden destinations reachable via search or command palette. Do not invent a
sidebar editor when simpler defaults suffice.

### 10. Layer shortcuts and Escape safely
Preserve existing app shortcuts first; add `Cmd/Ctrl + .` or Zen mode only when
it fits the product. Guard shortcuts against `e.repeat`, `e.isComposing`,
already-handled events, and editable inputs (never hijack bare keys while
typing; use physical `e.code` fallback where shifted punctuation like
`Cmd+Shift+.` changes `e.key`). Enforce **one Escape per layer**:
`owned menu/popover -> modal drawer -> desktop peek -> Zen`.

## Finish

For every edit, state the failing interaction, its root cause, the minimal
repair, and the regression check. Distinguish source inspection, controller
tests, real browser measurements (`references/verification.md`), and native
device observation. Report what remains unverified. If no applicable defect is
found, leave the implementation unchanged.
