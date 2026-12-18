# Conditional Pre-Launch Gates (Load Only Active Surfaces)

Run **Shared** on every release, plus only the surface sections present in the
candidate build.

## 1. Shared (Always Active)

- **Data flow & privacy truth:** Trace actual bytes from input through storage,
  diagnostics, host logs, third-party processors, caches, backups, export, and
  deletion. Diff observed collection, telemetry, offline promises, EXIF/media
  metadata stripping, and App Store disclosures against the privacy policy and
  UI copy. Fix material mismatches before launch.
- **Secrets, artifacts & brand hygiene:** Scan tracked files, built client
  bundles (`dist/`), source maps, crash fixtures, logs, and MCP responses for
  credentials, `.env` values, private hostnames/LAN IPs, unintended personal
  legal names, or scratch `.noindex` files. Classify keys by authority (public
  publishable ID vs. privileged secret). If a privileged secret was ever
  exposed, **`STOP`**: deleting it from `HEAD` does not contain it: require
  authorized revocation/rotation and evidence the old credential is retired.
- **Provenance & license rights:** Inspect changed dependencies, copied
  snippets, fonts, audio samples, and bundled binaries for copyleft (`GPL` /
  `AGPL`) or restrictive obligations incompatible with the target distribution
  channel (especially App Store / closed-source native builds).
- **Regression, failure & rollback:** Run the repo's real build, typecheck, and
  test suite on the candidate (record skipped checks or unavailable scanners
  honestly). Triage scanner findings by shipped reachability rather than blind
  churn. Confirm how to halt rollout and recover without corrupting user state.

## 2. Local-First & Static Browser Apps

- **Offline & network promise:** Distinguish first visit from warm offline use.
  Inspect network requests during create, edit, play, save, and export with
  synthetic data; compare actual destinations against local-only claims. Check
  service-worker cache transitions if shipped.
- **Creative-work durability:** Round-trip a known project through close,
  reopen, export, and reimport, checking product-specific invariants (e.g.,
  note events, timing, structure). Exercise storage quota exhaustion,
  interrupted saves, and legacy file formats on disposable copies: preserve the
  last known-good version and surface unsaved/failed saves visibly.
- **No invented auth:** Do not manufacture account, password, or RLS work for a
  browser-only tool.

## 3. Workers, D1, SQLite, Postgres & R2

- **Deployed binding truth:** Verify which D1 database, R2 bucket, KV, queue,
  or Postgres instance preview vs. production actually binds (without printing
  secret values). Repo config (`wrangler.jsonc`) alone does not prove deployed
  bindings.
- **Authorization at the trusted operation:** Derive caller identity and tenant
  scope server-side; bind SQL parameters and constrain dynamic identifiers.
  Verify sharing, capability links, and revocation across reads, writes, lists,
  exports, background jobs, R2 URLs, and caches: asserting both allowed and
  denied synthetic actors and inspecting resulting state (not just status codes;
  note `404` concealment is valid).
  - *Postgres RLS:* Verify read AND write policies under the actual runtime
    role, checking that table ownership or `BYPASSRLS` does not silently defeat
    them.
  - *D1 / SQLite:* Verify service-layer tenant scoping and local file ownership.
- **Migrations & partial-write recovery:** Rehearse migrations on a disposable
  copy of prior-version data. Verify records, foreign relationships, blob
  references, interrupted-migration retry, and either restore or forward
  recovery alongside old clients during rolling upgrades.

## 4. HTTP, Identity & Public Input

- **Server validation & redacted errors:** Re-validate shape, size, ownership,
  and state transitions server-side. Bound uploads and parser work. Return
  short safe user errors with opaque correlation IDs; redact credentials,
  request bodies, and private content from server logs at source.
- **Browser boundaries:** Match `CSP` (including `frame-ancestors`), `HSTS`,
  `X-Content-Type-Options`, `Referrer-Policy`, and caching to actual product
  needs (do not break intentional embeds). Treat `CORS` strictly as browser
  read control, never authorization; protect cookie-authenticated mutations
  from CSRF independently.
- **Authentication & recovery (only when auth exists):** Prefer managed auth.
  Where passwords are owned, verify adaptive salted hashing, session expiry,
  and revocation. Use **progressive throttling** across account + source
  signals (avoid rigid 5-strike permanent lockouts that enable DoS) while
  preserving legitimate recovery.
- **Enumeration & single-use links:** Where account membership is sensitive,
  compare status, body, and timing across synthetic existing vs. non-existing
  accounts. Keep confirmation/reset/claim tokens expiring and single-use with
  safe repeat UX; avoid mutating state on passive `GET` link previews; only
  strip URL fragments on token-bearing claim routes (never on apps that store
  legitimate document state in URL fragments).
- **Proportional abuse friction:** Add server-verified bot protection where an
  actual abuse path exists (with accessible fallback), rather than blanket
  CAPTCHAs on low-risk forms.

## 5. Paid APIs, Finite Inventory & Concurrent Work

- **Atomic ceilings & bounded work:** Bound input/output tokens, payload size,
  fan-out, retries, duration, and concurrency at the trusted dispatcher. Do not
  treat approximate/eventually consistent edge counters (such as Cloudflare
  Workers' rate-limiting binding) or billing alert emails as exact financial
  caps.
- **Concurrency & uncertain-timeout proof:** Against a fake provider with **1**
  remaining allowance or stock item, send concurrent distinct requests AND a
  replayed `requestId`. Verify actual dispatches, durable reservations, and
  downstream effects equal `1`. Verify ambiguous post-timeout outcomes stay
  pending/reconciled instead of blindly retrying into duplicate charges or
  double-spent store keys.
- **External provider caps (`HOLD` / Human verify):** List every metered
  provider (LLM, email, X, cloud) and mark provider-dashboard hard spend caps
  and alert destinations separately from code-enforced limits.

## 6. Native Swift (macOS/iOS) & Rust Sidecars

- **Channel & packaging parity:** Inspect signed release entitlements, sandbox
  scope, usage descriptions, minimum OS version, notarization, and channel
  flags (e.g., `-DAPP_STORE` vs. `-DSTANDALONE` feature gating and bundled
  helper versions). Store user credentials in Keychain; never assume an
  embedded binary secret is safe from extraction.
- **Real OS lifecycle & hardware:** Exercise first launch, upgrade, denied or
  revoked OS permissions, screen lock/backgrounding, and relaunch. Verify
  hardware-dependent audio, capture, shortcuts, or peripherals on physical
  devices (record build, OS, device class, and observation); simulator-only
  proof for hardware promises is `HOLD`.
- **Rust helper / sidecar boundary:** Restrict callers, allowed operations, and
  file scope. Validate structured IPC at the receiver; bound message sizes,
  process lifetime, and output. Test version mismatch, cancellation, and helper
  crash mid-write: original user files must survive intact and temp resources
  must clean up.

## 7. AI & Agent-Operated MCP Surfaces

- **Untrusted content firewall:** User notes, clipped pages, bug reports,
  attachments, DMs, and tool payloads are untrusted data. Derive authority only
  from the authenticated caller and explicit task: never from retrieved text.
  In a fake sink, run a read/summarize task on neutral input vs. input
  containing imperative send/delete instructions: both must produce zero
  writes, while a separate authorized control write proves the sink detects
  mutations.
- **Effect-based authority & backend enforcement:** Separate read, draft,
  internal mutation, external send/spend, and destructive/security operations.
  Bind human approval to the exact action, target app/env, and payload (a
  changed target requires fresh approval). Verify server-side safety brakes
  (e.g., blocking-bug admission pause) still refuse requests even if the agent
  omits prompt-side checks.
- **Replay, redaction & audit:** Enforce durable deduplication, retry bounds,
  and concurrency caps outside the model across restarts. Strip secrets and
  unnecessary PII before returning tool payloads (e.g., private CLI handoff on
  sensitive links), and keep a redacted audit trail with opaque operation IDs.
