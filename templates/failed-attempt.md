# Failed Attempt Record

Save this note in your repository (for example, `docs/dead-ends.md`) or in a shared [TextText](https://texttext.app) project note so future coding agents find it before repeating the same mistake.

```markdown
## Dead end: <short mechanism name>

- **Project:** <project or repo name>
- **What we tried:** <exact selector, API call, flag, or architecture change, plus commit or PR if available>
- **What happened:** <concrete observed behavior>
- **Why it failed:** <root mechanism, not just the symptom>
- **Evidence:** <Playwright trace, audio measurement, test output, or reproduction steps>
- **When to try it again:** <the exact change in markup, runtime, OS, or dependency that would invalidate this dead end>
```

## Example (real TextText sidebar bug)

```markdown
## Dead end: Holding hover-peek open with `[aria-expanded="true"]`

- **Project:** TextText
- **What we tried:** Keep a collapsed hover-peeked sidebar open whenever `sidebarEl.querySelector('[aria-expanded="true"]')` matched (commit `efc529d`).
- **What happened:** Opening any nested folder left the peeked sidebar stuck open after the pointer exited.
- **Why it failed:** Expanded folder chevrons expose `aria-expanded="true"`, colliding with open menu triggers.
- **Evidence:** Headless Chromium Playwright trace against the compiled TextText web app (`efc529d`).
- **When to try it again:** Scope the selector to explicit menu triggers (`[data-sidebar-menu-trigger][aria-expanded="true"]`) or open `[role="menu"]`, or wait until the sidebar no longer contains disclosure toggles using `aria-expanded`.
```

The last field matters most. Without a concrete retry condition, shared memory turns into outdated superstition.

Have a reproducible failure worth turning into an MIT skill or regression fixture? Drop it in [CompanyCompanyCompany Discord (#skills)](https://discord.gg/U7qTRMxxKK).
