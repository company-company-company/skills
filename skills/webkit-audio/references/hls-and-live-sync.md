# Native HLS, Live-Sync Physics & Apple Ownership Events

Load this reference when building or debugging HLS streams, multi-listener live
audio sync, LL-HLS, or Safari video/AirPlay handoffs. (Skip live-sync rules for
normal on-demand podcast/music players.)

## 1. Native HLS Capability Hint vs. MSE (`hls.js`)

```ts
export function advertisesNativeHls(el: HTMLMediaElement): boolean {
  return Boolean(
    el.canPlayType("application/vnd.apple.mpegurl") ||
      el.canPlayType("application/x-mpegURL"),
  );
}
```

Treat `advertisesNativeHls(el)` as a **transport capability hint**, not a
browser-identity check (some non-Apple mobile browsers also report `"maybe"`).
- On Apple WebKit (`Safari`, iOS Safari, `WKWebView`), native HLS routes
  decoding and lock-screen survival through `AVPlayer`.
- Where native HLS is unavailable (or cannot decode the required container/codec
  in a foreground-only desktop workflow), fall back to `hls.js` / MSE.

## 2. Live-Sync Case Study (`PartyParty` Measured Provenance)

The following measurements come from real multi-device iOS Safari and staggered
macOS `WKWebView` testing of the `PartyParty` synchronized silent-disco player.
Treat the numbers as starting empirical baselines to measure on your own target
devices, not universal constants:

- **Micro-rate nudging on live `AVPlayer`:** Changing `playbackRate` away from
  `1.0` (e.g., `0.98x-1.02x`) repeatedly caused `~170-260 ms` live playback
  stalls on Apple `AVPlayer`. Holding `playbackRate = 1` after initial join
  avoided those stalls while keeping drift low across lock-screen playback.
  - **Scope strictly to live-sync streams:** Never apply passive `1.0x` locking
    to on-demand podcasts or audiobooks where users explicitly choose `1.5x` or
    `2.0x`.
  - On MSE (`hls.js`) in Chromium/Firefox, pitch-preserved micro-rate lock
    (`preservesPitch = true`, small deadband) worked without stalls.
- **Sustained drift repair (foreground only):** Repair only after sustained
  foreground error (e.g. `> 65 ms` across 3 consecutive measurements), and
  never seek backward past already-heard live audio.

## 3. Sub-Second Live Origin (`getStartDate()` Trap)

`el.getStartDate()` in WebKit rounds to whole seconds (up to `±500 ms` error)
and can return `NaN` during fMP4 LL-HLS playback or seeks. For tight live sync,
embed sparse `#EXT-X-DATERANGE` cues (`com.apple.quicktime.HLS`) carrying server
millisecond timestamps and require `>= 2` agreeing cues (e.g. within `12 ms`)
before locking timeline origin (`origin = stampMs - cue.startTime * 1000`).

## 4. Seek Settling & Safe Live-Edge Headroom

- Observed `AVPlayer` seek latency ranged `~110-500 ms` across devices.
- Do not trust `currentTime` immediately on `seeked`; wait for steady-state
  progress (timing error stable within a tight tolerance over `>= 220 ms`)
  before concluding alignment.
- Keep safety headroom inside both `seekable.end` (`>= 80 ms`) and
  `buffered.end` (`>= 100 ms`) so repair seeks do not collide with the live
  edge and stall.

## 5. Offline / LAN LL-HLS Requires HTTP/2 TLS (`ALPN h2`)

Apple `AVPlayer` requires RFC 8216bis Low-Latency HLS over HTTP/2 + TLS
(`ALPN h2`) rather than plain HTTP/1.1, including on offline local networks.

## 6. Apple-Only Fullscreen & AirPlay Ownership Events

Do not rely solely on `document.fullscreenElement` on Safari/iOS video or
hybrid players. Observe:
- `webkitbeginfullscreen` / `webkitendfullscreen`
- `webkitpresentationmodechanged` (`inline` | `fullscreen` | `picture-in-picture`)
- `webkitcurrentplaybacktargetiswirelesschanged` (`el.webkitCurrentPlaybackTargetIsWireless` for AirPlay)
