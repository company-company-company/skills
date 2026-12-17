---
name: audio-qa
description: >
  Verify audio outputs, synth renderers, emulators, TTS pipelines, and media
  transcodes by measuring actual PCM samples instead of guessing from code.
  Bundles a zero-dependency Node CLI (`scripts/audio-qa.mjs`) for single-file
  inspection (LUFS, true peak, clipping runs, DC offset, dropouts, stereo
  phase/mono fold-down, drone lock) and drift-tolerant, phase-tolerant A/B
  comparison against a reference recording.
---

# Audio QA

Coding agents are deaf. A renderer, emulator, TTS pipeline, or transcode can
pass every unit test while outputting silence, flat-top clipping, inverted
stereo that cancels in mono, mid-track dropouts, or a subtle sample-rate clock
bug.

Measure the actual PCM before claiming an audio change works or matches a
reference.

## 1. Run the bundled CLI

Zero dependencies, pure Node (`scripts/audio-qa.mjs` in this skill directory):

```bash
# Single render health check
node <skill-dir>/scripts/audio-qa.mjs inspect output.wav --json

# Reference vs candidate comparison
node <skill-dir>/scripts/audio-qa.mjs compare ref.wav candidate.wav --json
```

For MP3, M4A, OGG, FLAC, or Opus, decode to float32 WAV first so peaks above
`0 dBFS` are preserved and existing files are never clobbered:

```bash
ffmpeg -n -i input.m4a -map 0:a:0 -c:a pcm_f32le analysis.wav
```

## 2. Three distinct checks (do not confuse them)

1. **Tool sanity check** (`compare ref.wav ref.wav`): proves only that the
   measurement pipeline runs cleanly (`lagMs: 0`, `driftMsPerSec: 0`,
   `logBandCorrelation: 1`). It is **not** a product baseline.
2. **Product baseline**: compare an independently verified known-good capture
   (hardware recording, golden render, or verified prior build) against the
   current baseline to understand normal variance for that domain.
3. **Candidate validation**: compare the candidate against the reference, and
   run `inspect` on the candidate itself so loudness, clipping, DC, dropouts,
   and stereo defects cannot hide behind mono comparison.

## 3. Read `null` and status fields correctly

All JSON outputs include `"schemaVersion": 1`. Missing or unmeasurable values
are emitted as JSON `null` alongside explicit `status` fields:

- **Never interpret `null` as `0`.** `integratedLUFS: null` with
  `loudness.status: "silent"` means silence, not `0 LUFS`.
- **Never trust drift when `drift.status === "insufficient-evidence"`.** The
  CLI refuses to fabricate a slope on silent, noisy, or unrelated clips with
  fewer than 3 credible alignment windows.
- **Check clipping run length, not just sample count.** An isolated single
  sample touching `0 dBFS` (`maxConsecutiveClipped === 1`) differs from
  sustained flat-top clipping (`maxConsecutiveClipped >= 3`) or inter-sample
  true-peak overs (`truePeakOvers > 0`).
- **Check stereo phase and mono fold-down together.** `stereo.correlation`
  alone does not state loudness loss; read `stereo.monoFoldDownGainDb` and
  `stereo.monoFoldDownStatus` (`ok` / `loss` / `cancelled`).

## 4. Choose the right parity signal for the job

- **Use `compare` (`spectral` + `drift` + `onsets` + `durationRatio`)** for
  synths, emulators, lossy codecs, DSP rewrites, and cross-runtime ports where
  small phase or start-latency differences destroy raw waveform correlation.
  - High `logBandCorrelation` alone **never proves perceptual equivalence**.
    Require duration ratio, onset alignment, drift status, channel balance, and
    clean `inspect` metrics together.
  - Note that `compare` operates on mono downmixes; always pair it with
    `inspect` so channel swaps, dead channels, and phase inversion are caught.
- **Use raw waveform / sample diff** when testing bit-exact decoders, lossless
  packers, or deterministic resamplers where phase shifts are themselves bugs.

## 5. Diagnose before editing

Inspect the numbers first, map each defect to its root cause in
`references/interpreting-metrics.md`, fix only defects supported by evidence
and the task's expected sound (do not "fix" intentional silence, deliberate
mono, or ambient drones), and re-run `inspect` / `compare` to prove the fix.
