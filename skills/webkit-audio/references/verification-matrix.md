# WebKit Audio Verification Matrix

Keep simulation, desktop Safari, physical iPhone, embedded `WKWebView`, and
wireless route results **strictly separate** in your report. Never claim a fix
is verified on iOS Safari from Chromium or unit mocks alone.

| Target Tier | Minimum Verification | What It Actually Proves |
|---|---|---|
| **1. Automated JS / Unit** | Stale token race (`play A -> play B -> A resolves late`), CORS/suspended `AudioContext` replacement without double-playback, `visibilitychange -> hidden` suspends auto-sync without breaking lock-screen Play/Pause or user speed, `MediaSession` owner-safe teardown | Deterministic state-machine logic and regression protection only |
| **2. Desktop Safari (macOS)** | Play/pause, source switch, seek, tab background/foreground, reload with DevTools console clean | WebKit `canPlayType`, `AudioContext` suspension, `getStartDate()` behavior, CORS audio routing |
| **3. Physical iPhone Safari** | Tap Play -> lock screen in pocket `>= 2 min` -> unlock -> Lock-Screen / AirPods Play/Pause -> switch apps -> return | Real iOS lock-screen survival, timer throttling, audio interruption recovery, unmute hygiene |
| **4. Embedded `WKWebView` (macOS / iOS)** | Host app playback (and multi-webview harness for live sync) | Embedded media policies, `ALPN h2` LL-HLS, host audio-session interaction |
| **5. AirPlay / Bluetooth** | Route switch mid-playback, headphone disconnect/reconnect | `webkitcurrentplaybacktargetiswirelesschanged`, pause-on-route-loss, latency shift |
| **6. Desktop Chromium (control)** | Non-native HLS / MSE fallback path | Confirms no non-Apple regression; zero proof of Apple WebKit behavior |

## Structured Event Trace Format

Log one compact JSON line per state transition while reproducing WebKit bugs:

```json
{"tMs":1420,"token":3,"ev":"visibilitychange","vis":"hidden","wantPlaying":true,"paused":false,"muted":false,"rate":1,"ct":18.42,"ready":4,"ctx":"interrupted"}
```
