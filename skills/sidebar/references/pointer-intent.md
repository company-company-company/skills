# Pointer Intent, Overlay Ownership & Native Edge Mechanics

Hover-to-reveal sidebars feel effortless when they respect intent and broken
when they ambush crossings, fire mid-drag, or get stuck open.

## Starting Parameters (Calibrate With Traces)
- **Activation strip:** `8-12 CSS px` along the window edge (exclude titlebar /
  traffic lights and resize borders).
- **Dwell delay:** `100-140 ms` before opening.
- **Movement slop:** `4-6 CSS px` from the dwell anchor; exceeding slop resets
  the anchor and restarts dwell so crossings do not accumulate time.
- **Exit grace:** `200-300 ms` after leaving the revealed surface, canceled if
  the pointer returns.

## Pattern A: Cancellable Pointer-Intent Controller

```ts
export function createPeekIntent(opts: {
  enabled: () => boolean;
  held: () => boolean;
  onChange: (open: boolean) => void;
  dwellMs?: number;
  slopPx?: number;
  graceMs?: number;
}) {
  const dwellMs = opts.dwellMs ?? 120;
  const slopPx = opts.slopPx ?? 5;
  const graceMs = opts.graceMs ?? 250;
  let open = false;
  let inside = false;
  let anchor: [number, number] | undefined;
  let dwell: ReturnType<typeof setTimeout> | undefined;
  let grace: ReturnType<typeof setTimeout> | undefined;

  const cancelDwell = () => { clearTimeout(dwell); dwell = undefined; anchor = undefined; };
  const cancelGrace = () => { clearTimeout(grace); grace = undefined; };
  const show = (next: boolean) => { if (open !== next) { open = next; opts.onChange(next); } };

  const move = (e: { clientX: number; clientY: number; buttons: number; pointerType: string }) => {
    if (e.pointerType === "touch") return;
    inside = true;
    cancelGrace();
    if (!opts.enabled() || e.buttons !== 0) { cancelDwell(); return; }
    if (open) return;
    if (anchor && Math.hypot(e.clientX - anchor[0], e.clientY - anchor[1]) <= slopPx) return;
    cancelDwell();
    anchor = [e.clientX, e.clientY];
    dwell = setTimeout(() => { cancelDwell(); if (inside && opts.enabled()) show(true); }, dwellMs);
  };

  const reconsider = () => {
    cancelGrace();
    if (!open || inside || opts.held()) return;
    grace = setTimeout(() => { grace = undefined; if (!inside && !opts.held()) show(false); }, graceMs);
  };

  const leave = (pointerType = "mouse") => {
    if (pointerType === "touch") return;
    inside = false; cancelDwell(); reconsider();
  };

  const reset = () => { inside = false; cancelDwell(); cancelGrace(); show(false); };

  return { isOpen: () => open, move, leave, cancelDwell, reconsider, reset };
}
```

### Required Event Wiring

| Event | Action |
|---|---|
| Eligible `pointerenter` / `pointermove` on strip or panel | `move(e)` |
| `pointerdown` anywhere on strip while dwell is pending | `cancelDwell()` |
| `pointerleave` from combined strip + panel | `leave(e.pointerType)` |
| `pointercancel`, window `blur`, `visibilitychange` (hidden) | `reset()` |
| Outside `pointerdown` while open | `reset()` |
| Owned menu closes or focus leaves panel | `reconsider()` after focus settles |
| `Escape` (only if not already consumed by an inner menu/dialog) | `cancelDwell()` + `reset()` |
| Navigation, hover disabled, breakpoint switch, unmount | `reset()` |

## Pattern B: Scoped Overlay Ownership (Never Generic `aria-expanded`)

A tree folder chevron sets `aria-expanded="true"` to describe tree structure.
Never query bare `[aria-expanded="true"]` inside the sidebar to decide whether
to hold hover-peek open; expanding any folder will trap the sidebar open.

Mark sidebar-owned overlay triggers explicitly (or read portal state):

```ts
function shouldHoldPeek(slot: HTMLElement | null): boolean {
  if (!slot) return false;
  if (slot.querySelector('[data-sidebar-menu-trigger][aria-expanded="true"], [role="menu"], [role="dialog"]')) {
    return true;
  }
  const active = document.activeElement;
  return Boolean(active && active !== document.body && slot.contains(active));
}
```

Scope row-action hover visibility the same way, and keep actions reachable on
touch devices:

```css
.sidebar-row .row-actions { opacity: 0; pointer-events: none; }
.sidebar-row:is(:hover, :focus-within) .row-actions,
.sidebar-row:has([data-sidebar-menu-trigger][aria-expanded="true"]) .row-actions {
  opacity: 1; pointer-events: auto;
}
@media (hover: none) {
  .sidebar-row .row-actions { opacity: 1; pointer-events: auto; }
}
```

## Pattern C: Native Desktop Edge Helpers (e.g. macOS Window Polling)

When automating another application's sidebar externally:
- Take **one** window-list snapshot per tick; track originating window ID (not
  only PID) through async activation.
- Invalidate pending async triggers (`seq += 1`) whenever the target window
  disappears or intent reverses; recheck frontmost state before firing.
- Never treat arbitrary `CGWindowLayer > 0` as an open menu; menu-bar status
  items live at layer `25`. Filter for popup menus (`layer >= 100` overlapping
  the sidebar) or floating popovers (`0 < layer < 24` under pointer in visible
  screen bounds).
- Keep a low-frequency recheck alive while held by an overlay so dismissing a
  menu via `Escape` with a stationary cursor still closes the sidebar.
- Build trigger URLs with `URLComponents` / `URLQueryItem` (never raw string
  concatenation). Refuse `collapseNew` when show and hide share one blind toggle,
  and document single-shortcut inversion honestly.
