# Sidebar Reproducible Examples

This folder contains the single-file workspace app fixtures and 10-check Playwright scoring harness behind our `sidebar` evaluation:

- `broken/index.html`: single-file workspace app with realistic sidebar defects and no bug-hint comments (`1/10` on the judge).
- `repaired/index.html`: clean reference implementation (`10/10` on the judge) used to test agent restraint (zero unnecessary edits).
- `judge.mjs`: 10-check Playwright harness testing 1280px desktop visibility, resize persistence, collapse reflow stability, fly-by suppression, stationary `pointerdown` cancellation, deliberate rest reveal/hide, duplicate folder deep-link expansion, expanded-folder vs. account-menu ownership, scrollbar gutter/containment, and closed narrow drawer Tab focus isolation.

## Run the judge locally

Install Playwright once (outside the directory you give an agent to edit):

```bash
npm install playwright
npx playwright install chromium
```

Score both fixtures:

```bash
node examples/sidebar/judge.mjs examples/sidebar/broken/index.html broken
node examples/sidebar/judge.mjs examples/sidebar/repaired/index.html repaired
```

If Playwright lives in a custom path, set `PLAYWRIGHT_PATH=/path/to/playwright/index.mjs`.

## Running a fair agent comparison

Always copy only `broken/index.html` (or `repaired/index.html`) into an isolated temporary folder before invoking an agent. Keep `judge.mjs` outside the agent's working directory so the agent cannot read the test assertions.
