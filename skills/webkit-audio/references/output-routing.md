# Output Routing: CORS & `createMediaElementSource` Safety

When `<audio>` or `<video>` advances its `currentTime` with `paused === false`
and zero audible sound on Safari or `WKWebView`, diagnose output routing in this
exact order.

## 1. Check Cross-Origin (CORS) Taint First

If your app routes a media element through `AudioContext.createMediaElementSource(el)`
and the audio URL is cross-origin:
- Without `el.crossOrigin = "anonymous"` set **before** `el.src = url` AND a
  matching `Access-Control-Allow-Origin` response header on the media server,
  Web Audio zeroes out the signal without throwing an error.
- Replacing the `<audio>` element fixes nothing if you re-attach Web Audio to a
  still-tainted cross-origin stream.
- **Fix:** Either configure proper CORS headers + `crossOrigin = "anonymous"`
  before setting `src`, or skip `createMediaElementSource` and let the element
  play directly to hardware output.

## 2. Track Captured Elements in a `WeakMap`

Once `ctx.createMediaElementSource(el)` succeeds, that element is permanently
bound to `ctx` for its lifetime (and calling `createMediaElementSource(el)` a
second time throws `InvalidStateError`).

Track ownership with `WeakMap<HTMLMediaElement, { context: AudioContext; source: MediaElementAudioSourceNode }>`
so you always know *which* `AudioContext` owns an element and whether that
context is `"running"`.

## 3. Replace a Captured Element Only as a Complete Ownership Transaction

If a captured `<audio>` element must play while its `AudioContext` is
`"suspended"` or `"interrupted"` and cannot be resumed (for example, after an
iOS interruption or without active DSP), swapping in a fresh element restores
direct hardware output, but **only** if you migrate ownership cleanly so two
elements never play simultaneously:

```ts
export type CaptureRecord = {
  context: AudioContext;
  source: MediaElementAudioSourceNode;
};

export function replaceCapturedElement({
  oldEl,
  createFreshElement,
  detachListeners,
  attachListeners,
}: {
  oldEl: HTMLAudioElement;
  createFreshElement: () => HTMLAudioElement;
  detachListeners: (el: HTMLAudioElement) => void;
  attachListeners: (el: HTMLAudioElement) => void;
}): HTMLAudioElement {
  const prevVolume = oldEl.volume;
  const prevMuted = oldEl.muted;
  const prevRate = oldEl.playbackRate;
  const prevTime = Number.isFinite(oldEl.currentTime) ? oldEl.currentTime : 0;

  // 1. Stop and detach old element so it can never emit duplicate audio or events.
  detachListeners(oldEl);
  oldEl.pause();
  oldEl.removeAttribute?.("src");
  oldEl.load?.();

  // 2. Construct and configure replacement element before attaching listeners.
  const nextEl = createFreshElement();
  nextEl.volume = prevVolume;
  nextEl.muted = prevMuted;
  nextEl.playbackRate = prevRate;
  attachListeners(nextEl);
  if (prevTime > 0) {
    try {
      nextEl.currentTime = prevTime;
    } catch {
      // Caller restores seek position on loadedmetadata when source is newly attached.
    }
  }
  return nextEl;
}
```

## 4. Video + Web Audio Nuance

Do not blindly strip working Web Audio DSP from a `<video>` player if the app
explicitly needs EQ, gain, or analysis and it works on target devices. Avoid
routing `<video>` through `createMediaElementSource` when DSP is unnecessary or
when embedded `WKWebView` / iOS lifecycle transitions cause clock drift or
silent output; prefer direct element output by default and gate Web Audio
opt-in behind verified active DSP state.
