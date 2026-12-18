---
name: webkit-audio
description: >
  Diagnose and repair Safari, iOS Safari, and embedded WKWebView web audio
  playback that works in desktop Chromium but advances silently, drops on
  screen lock, glitches on playbackRate nudges, loses user activation, or
  races across source switches, AirPlay, and background/foreground transitions.
---

# WebKit & Safari Audio Craft

Your iPhone is playing the song. The progress bar is moving. `paused === false`.
The speakers are silent. Every desktop Chromium test passed.

Safari, iOS Safari, and embedded `WKWebView` enforce stricter audio routing,
activation, background, and HLS transport rules than Chromium. Inspect the
actual player architecture, element lifecycle, CORS headers, `AudioContext`
graph, and visibility handlers before editing. Choose the smallest applicable
scope (**Audit / Repair / Build**). Preserve working user features (such as
podcast playback speed or working DSP) and leave compliant code unchanged.

## Symptom Router (read only what matches)

| Symptom | Check first | Reference |
|---|---|---|
| `currentTime` advances in silence, or audio dies after iOS lock/suspend | Cross-origin CORS taint on Web Audio, or `createMediaElementSource` bound to a non-running `AudioContext` | `references/output-routing.md` |
| `play()` fails with `NotAllowedError`, or rapid track switches race/play stale URLs | `await` before `play()` breaking user activation, missing monotonic generation token, unnormalized URL checks | `references/ownership-and-lifecycle.md` |
| Lock-screen / AirPods buttons desync, or audio stalls/mutes when iPhone locks | Hidden background timers mutating playback, or unhandled/overwritten `MediaSession` handlers | `references/ownership-and-lifecycle.md` |
| Live HLS audio stalls ~200 ms on sync ticks, drops when locked, or drifts | Forced MSE instead of native HLS, micro-rate nudges on live `AVPlayer`, `getStartDate()` rounding, missing ALPN `h2` | `references/hls-and-live-sync.md` |
| Fullscreen or AirPlay handoff confuses player UI or pause/play state | Relying only on `document.fullscreenElement` instead of WebKit presentation/wireless events | `references/hls-and-live-sync.md` |

## The Eight Rules

### 1. Check CORS and `AudioContext` state before capturing output with `createMediaElementSource`
Calling `ctx.createMediaElementSource(el)` permanently detaches that DOM node
from direct speaker output for its lifetime:
- **CORS trap:** If the media URL is cross-origin without `el.crossOrigin = "anonymous"`
  (set *before* assigning `src`) and matching `Access-Control-Allow-Origin` headers,
  Web Audio silently outputs zeros while `el.currentTime` keeps advancing.
- **Suspension trap:** If `ctx.state !== "running"` (autoplay policy, iOS lock,
  interruption), a captured `<audio>` keeps advancing in complete silence.
- **Rule:** Keep direct media output by default when DSP/EQ/analysis is not
  needed. Track captured elements in a `WeakMap<HTMLMediaElement, { context, source }>`.
  Preserve existing `<video>` DSP if it is required and verified on target;
  otherwise avoid routing `<video>` through `createMediaElementSource` when
  direct output suffices. If a captured `<audio>` must play while its context
  cannot resume, replace it as a clean ownership transaction (pause old, tear
  down listeners, migrate state, ensure only one active output).

### 2. Preserve user activation on gesture-initiated `play()`
Safari/WebKit expires transient user activation across unrelated async hops.
- Never place arbitrary `await prepare()` or `await ctx.resume()` before the
  initial `el.play()` inside a tap/click handler unless activation is preserved
  or fallback UI handles `NotAllowedError`.
- Kick off `ctx.resume()` concurrently or after verifying activation, and model
  playback attempts with structured results (`playing | superseded | activation-required | failed`).

### 3. Own playback with a single state machine and monotonic generation tokens
Stamp every play, source switch, or recovery attempt with a monotonic token.
Check `token === currentToken && wantPlaying` after every `await` before
mutating `src`, `currentTime`, `muted`, or `play()`. Normalize URLs (`new URL(url, base).href`)
before comparing against `el.src` so relative paths do not trigger needless
reloads. See `references/ownership-and-lifecycle.md`.

### 4. Use native HLS capability detection for Apple background continuity
Use `advertisesNativeHls(el)` (checking `application/vnd.apple.mpegurl` and
`application/x-mpegURL`) as a capability hint, not a browser-identity assertion.
When native HLS is available for live or long-form Apple web audio, attach the
`.m3u8` directly so iOS delegates decoding and lock-screen continuity to native
`AVPlayer`; reserve `hls.js` / MSE for environments without native HLS or
explicit foreground-only codecs native HLS cannot decode.

### 5. Never break user playback speed; keep passive `1.0x` scoped to measured live-sync `AVPlayer`
- **On-demand audio (podcasts, audiobooks, music):** Always preserve the user's
  chosen `playbackRate` (e.g., `1.5x`, `1.75x`). Never force `1.0x` on hide or
  pause when the user asked for faster playback.
- **Synchronized live streams on native Apple `AVPlayer`:** Measured live-sync
  testing (see `references/hls-and-live-sync.md`) showed non-`1.0` micro-rate
  nudges (`0.98x-1.02x`) cause ~170-260 ms stalls on `AVPlayer`. For live-sync
  streams on native HLS, align once on join and hold `playbackRate = 1` instead
  of micro-rate nudging; repair only sustained foreground drift.

### 6. Separate background silence from explicit lock-screen controls
While `document.visibilityState !== "visible"`:
- Suspend nonessential **automatic** sync timers, seek loops, and auto-recovery
  mutations so iOS does not interrupt or stall background playback.
- Release temporary alignment state only (for example, unmute a temporary
  startup alignment mute; reset live-sync micro-nudges if active; never clobber
  an explicit user speed preference).
- **Still honor explicit user `MediaSession` Play/Pause commands** from the lock
  screen or AirPods, updating `wantPlaying` directly.
- On `visibilitychange -> visible`, reconcile `wantPlaying` first, resume a
  suspended `AudioContext` if DSP is active, and run bounded recovery (never an
  unbounded retry loop). Clean up `MediaSession` handlers on destroy only if
  this player still owns them.

### 7. Handle WebKit video, AirPlay, and LL-HLS specifics when relevant
- Set `playsinline` on `<video>` elements (standardized for inline mobile video).
- Track Apple presentation and wireless ownership events (`webkitbeginfullscreen`,
  `webkitendfullscreen`, `webkitpresentationmodechanged`,
  `webkitcurrentplaybacktargetiswirelesschanged`) on video/hybrid players.
- For sub-second live HLS sync, see `references/hls-and-live-sync.md`
  (`getStartDate()` rounding, `#EXT-X-DATERANGE`, seek headroom, ALPN `h2`).

### 8. Verify honestly by target class
Never claim iPhone Safari or `WKWebView` fixes are verified from desktop
Chromium or unit mocks alone. Report explicitly which target tiers in
`references/verification-matrix.md` were tested and which remain unverified.
