# Motion, Geometry, Focus & Desktop Chrome

## 1. The 1280px Half-5K Desktop Neighborhood
A 27" 5K display (`5120x2880 @2x`) has `2560 CSS px` logical width; half-screen
is `1280 CSS px`. Tailwind's default `xl:` (`min-width: 1280px`) applies
inclusively at `1280px`, so `1279px` hides desktop navigation while `1280px`
shows it. Tiling margins, scrollbars, browser sidebars, or non-100% zoom easily
push a half-screen window just below `1280px`.
- Compute drawer breakpoints from real usable work width:
  `usable = viewport - sidebarWidth - optionalInspector - gutters`.
- Illustrative range for typical notes/docs/AI workspaces (`220-260px` rail):
  collapse to a modal drawer around `760-900px`, not `1280px`.
- Beware adjacent `max-width: 860px` / `min-width: 861px` splits under
  fractional browser zoom (prefer `max-width: 860px` with `@media (width > 860px)`
  or mobile-first overrides so `860.5px` never falls into a dead zone).

## 2. Pattern A: Layout-Independent Peek (RTL-Safe, Interruptible)

```css
.workspace {
  --nav-width: 248px;
  --nav-exit: -100%;
  position: relative;
  display: grid;
  grid-template-columns: 0 minmax(0, 1fr);
}
.workspace:dir(rtl) { --nav-exit: 100%; }
.workspace[data-nav="pinned"] { grid-template-columns: var(--nav-width) minmax(0, 1fr); }

.nav-slot { position: relative; min-inline-size: 0; min-block-size: 0; }

.nav-panel {
  position: absolute;
  inset-block: 0;
  inset-inline-start: 0;
  inline-size: var(--nav-width);
  z-index: 40;
  transform: translateX(var(--nav-exit));
  pointer-events: none;
  visibility: hidden;
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 180ms;
}
.workspace:is([data-nav="peek"], [data-nav="pinned"]) .nav-panel {
  transform: translateX(0);
  visibility: visible;
  pointer-events: auto;
  transition-delay: 0s;
}
@media (prefers-reduced-motion: reduce) {
  .nav-panel { transition: none; }
}
```

Key invariants:
1. Work column width is identical in `hidden` and `peek` (`0 px` displacement).
2. Pinning commits the grid column once; pinning while peeking must not replay
   the entrance animation.
3. Mark hidden panels and closed narrow drawers `inert` (not only `transform`)
   so keyboard Tab never lands on offscreen links.
4. Keep the panel mounted across route changes and interruptions so CSS
   transitions reverse cleanly from their current interpolated position.

## 3. Pattern B: Actual Scroll Owner & Overflow Stability

```css
.sidebar { display: flex; flex-direction: column; min-block-size: 0; }
.sidebar-scroll {
  flex: 1 1 auto;
  min-block-size: 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
  overscroll-behavior-y: contain;
}
.sidebar-row {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr) auto;
  align-items: center;
}
.sidebar-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
```

- `scrollbar-gutter: stable` prevents horizontal jumps under classic OS
  scrollbars; `overscroll-behavior-y: contain` prevents scroll chaining. Apply
  each only where it fits (skip classic gutters on intentionally hidden-scrollbar
  TV/media drawers).

## 4. Pattern C: Fixed Inner Width vs. Adjacent Reflow

```css
.nav-clip { overflow: hidden; inline-size: var(--nav-width); }
.nav-content { inline-size: var(--nav-width); min-inline-size: var(--nav-width); }
[data-collapsed="true"] .nav-clip { inline-size: 0; }
```

Locking `.nav-content` stops sidebar labels from rewrapping during collapse,
but it does **not** prevent an adjacent TipTap/CodeMirror editor or terminal
from reflowing every frame if you animate the outer column width. Snap outer
column geometry across heavy editors; reserve width transitions for lightweight
layouts.

## 5. Resizable Handles, Mobile Drawers & Desktop Chrome
- **Resizable drag handles:** clamp `min`..`max` (e.g. `200-360px`), double-click
  to reset default width, set `user-select: none` while dragging, persist width
  separately from `collapsed`/`zen`, and expose `role="separator"` with Arrow
  Left/Right resizing.
- **Narrow modal drawers:** use `100dvh`, lock background scroll, make the
  closed drawer `inert`, move focus into the drawer on open, trap Tab while open,
  close on scrim click / navigation / `Escape`, and restore focus to the opener.
- **Electron / macOS shells:** confine `-webkit-app-region: drag` to explicit
  titlebar regions, set `no-drag` on all interactive sidebar controls, and keep
  `~74-80 px` left clearance for macOS traffic lights when pinned or collapsed.
