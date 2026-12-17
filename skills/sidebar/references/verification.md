# Sidebar Verification Checklist

Do not declare a sidebar change done from a static screenshot or fake-timer
controller tests alone. Measure real DOM behavior and report clearly what was
verified versus unverified.

## Automated Browser Matrix
1. **Viewport boundary matrix:** Render at `390`, `breakpoint - 1`, `breakpoint`,
   `breakpoint + 1`, `1024`, `1279`, `1280`, `1281`, and `1440 CSS px` under
   both `pinned` and `collapsed` stored preferences. Verify zero root horizontal
   overflow, usable work width, and no silent preference overwrite across
   narrow -> wide resizes.
2. **Instrument actual reveals (`MutationObserver`):** Do not only assert final
   `data-peek="false"`. Observe `data-peek` mutations (and computed `visibility`
   / `transform`) before pointer traces so transient accidental flashes are caught.
3. **Pointer-intent trace matrix:**
   - 10 fast crossings (`40-70 ms` in strip) -> `0` reveal mutations.
   - 10 deliberate rests (`> dwellMs`) -> `10/10` reveals and `10/10` hides.
   - Micro-jitter (`<= slopPx`) during dwell -> still reveals.
   - Active drag entering strip (`buttons: 1`) -> `0` reveals.
   - **Stationary `pointerdown` during pending dwell** (`enter -> 60 ms -> down -> 250 ms`) -> `0` reveals.
   - `Escape` during pending dwell -> `0` delayed reveals.
   - Exit grace cancellation (`leave -> return within grace`) -> stays open.
   - Hover disabled -> `0` reveals on rest; explicit button/shortcut still works.
4. **Expanded-folder non-trap regression (critical):**
   - Deep-link or expand a folder (so a tree chevron has `aria-expanded="true"`),
     focus the work surface, collapse sidebar, hover-peek, move pointer away,
     wait past exit grace -> **must close**.
   - Repeat with a real sidebar menu open -> **must stay open** until dismissed.
5. **One-layer-per-Escape:** With peek + owned menu open, press `Escape` once:
   only the menu closes and focus returns to its trigger; a second `Escape`
   closes peek; a third (if in Zen) exits Zen.
6. **Zero reflow on peek (`requestAnimationFrame`):** Sample work-surface rect,
   a plain text paragraph's `Range.getClientRects()`, and scroll offsets before,
   during, and after peek. Allowed displacement: `0 px`. For pin/collapse, count
   distinct layout widths to confirm no multi-frame editor rewrap thrash.
7. **Calibrated classic scrollbar stability:** First verify a control container
   with `scrollbar-gutter: auto` loses client width on overflow (otherwise label
   the run overlay-scrollbar only). Then cross from non-overflowing to
   overflowing on the sidebar and compare row label/chevron/count x-coordinates.
   Target: `0 CSS px`.
8. **Narrow drawer focus & `inert`:** At narrow width, Tab through the page
   with drawer closed -> `0` focus hits inside hidden navigation. Open drawer ->
   focus enters drawer, stays contained, `Escape` closes and returns focus to
   opener, entering Zen closes the drawer.
9. **State & continuity round-trip:**
   `pinned -> collapse -> peek -> navigate -> narrow -> wide -> Zen -> exit Zen -> reload`.
   Verify storage only changes on explicit preference actions, sidebar DOM node
   never remounts across 5 navigations, duplicate folder names (`Alpha/Notes`
   vs `Beta/Notes`) expand only the right ancestor, and `prefers-reduced-motion`
   zeroes transition duration while preserving behavior.

## Separate Native / Manual Boundary
Playwright cannot substantiate native macOS/Safari claims. Reserve manual
verification for physical Safari pointer/audio behavior, macOS Always Show
Scroll Bars, Electron traffic-light drag regions, and multi-window OS helpers
like `toggle-sidebar`.
