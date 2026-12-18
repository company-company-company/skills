# Single-Owner Playback Lifecycle, Activation & Lock-Screen Hygiene

## Pattern A: Monotonic Token Ownership & Structured `PlaybackResult`

Never let overlapping `play()`, `load()`, `ctx.resume()`, or transport setup
promises race on the same media element. Normalize URLs before deciding whether
to skip `src` reassignment, and return structured outcomes instead of bare
booleans.

```ts
export type PlaybackResult =
  | { status: "playing" }
  | { status: "superseded" }
  | { status: "activation-required"; error: unknown }
  | { status: "failed"; error: unknown };

function normalizeUrl(raw: string, baseHref?: string): string {
  try {
    return new URL(raw, baseHref || globalThis.location?.href || "http://localhost/").href;
  } catch {
    return raw;
  }
}

export function createPlaybackOwner(getAudio: () => HTMLAudioElement) {
  let token = 0;
  let wantPlaying = false;

  const isCurrent = (t: number) => t === token;

  async function playUrl(
    url: string,
    opts: { baseHref?: string; beforePlay?: () => Promise<void> } = {},
  ): Promise<PlaybackResult> {
    const t = ++token;
    wantPlaying = true;

    // Avoid putting async work before play() inside a user gesture when possible;
    // when async setup is unavoidable, verify token immediately after awaiting.
    if (opts.beforePlay) {
      await opts.beforePlay();
      if (!isCurrent(t) || !wantPlaying) return { status: "superseded" };
    }

    const audio = getAudio();
    const targetHref = normalizeUrl(url, opts.baseHref);
    const currentHref = audio.src ? normalizeUrl(audio.src, opts.baseHref) : "";
    if (currentHref !== targetHref) {
      audio.src = url;
      audio.load?.();
    }

    try {
      await audio.play();
      if (!isCurrent(t)) {
        // Only pause if playback was explicitly stopped (not superseded by a newer playUrl).
        if (!wantPlaying) audio.pause();
        return { status: "superseded" };
      }
      if (!wantPlaying) {
        audio.pause();
        return { status: "superseded" };
      }
      return { status: "playing" };
    } catch (error) {
      if (!isCurrent(t)) return { status: "superseded" };
      wantPlaying = false;
      const name = (error as { name?: string })?.name;
      if (name === "NotAllowedError") {
        return { status: "activation-required", error };
      }
      return { status: "failed", error };
    }
  }

  function pause() {
    token++;
    wantPlaying = false;
    getAudio().pause();
  }

  return {
    playUrl,
    pause,
    isWantPlaying: () => wantPlaying,
    currentToken: () => token,
    invalidate: () => ++token,
  };
}
```

## Pattern B: Non-Contradictory Lock-Screen & `visibilitychange` Hygiene

Suspend **automatic** background sync/recovery timers while hidden, release
temporary startup alignment state, and **keep explicit lock-screen / AirPods
commands working** by updating `wantPlaying` directly. Clean up `MediaSession`
handlers on teardown only if this controller still owns them.

```ts
let activeSessionOwner: symbol | null = null;

export function bindLockScreenHygiene({
  doc,
  nav,
  releaseTemporaryAlign,
  onForegroundRecover,
  onPlayCommand,
  onPauseCommand,
}: {
  doc: Document;
  nav: Navigator;
  releaseTemporaryAlign: () => void;
  onForegroundRecover: () => void;
  onPlayCommand: () => void;
  onPauseCommand: () => void;
}) {
  const ownerId = Symbol("media-session-owner");
  activeSessionOwner = ownerId;

  const onVisibility = () => {
    if (doc.visibilityState !== "visible") {
      // Suspend automatic sync mutations and release any temporary muted alignment.
      // Do NOT override user-selected playback speed on on-demand players.
      releaseTemporaryAlign();
      return;
    }
    // Reconcile wantPlaying before attempting bounded foreground recovery.
    onForegroundRecover();
  };
  doc.addEventListener("visibilitychange", onVisibility);

  const ms = nav?.mediaSession;
  if (ms && typeof ms.setActionHandler === "function") {
    try {
      ms.setActionHandler("play", onPlayCommand);
      ms.setActionHandler("pause", onPauseCommand);
    } catch {}
  }

  return () => {
    doc.removeEventListener("visibilitychange", onVisibility);
    if (activeSessionOwner === ownerId && ms && typeof ms.setActionHandler === "function") {
      activeSessionOwner = null;
      try {
        ms.setActionHandler("play", null);
        ms.setActionHandler("pause", null);
      } catch {}
    }
  };
}
```

## User-Activation Rule of Thumb

When starting audio directly from a click or tap:
1. Select the safe media element synchronously (check `WeakMap` + `ctx.state`).
2. Assign `src` (if changed) and invoke `audio.play()` in the same synchronous
   turn whenever possible.
3. Call `ctx.resume()` without blocking `audio.play()` behind unrelated async
   fetches, and handle `NotAllowedError` cleanly with a visible tap-to-resume UI
   instead of silently marking playback active.
