# Interpreting `audio-qa` Metrics

## Canonical JSON Schema (`schemaVersion: 1`)

### `inspect <file.wav> --json`

```json
{
  "schemaVersion": 1,
  "sampleRate": 44100,
  "channels": 2,
  "bitsPerSample": 16,
  "frames": 176400,
  "durationSec": 4.0,
  "loudness": {
    "status": "ok | below-gate | silent",
    "integratedLUFS": -16.4,
    "rmsDbfs": -18.2,
    "peakDbfs": -1.5,
    "truePeakDbfs": -1.42,
    "clippedSamples": 0,
    "maxConsecutiveClipped": 0,
    "truePeakOvers": 0
  },
  "dcOffset": 0.00012,
  "dcOffsetSigned": -0.00012,
  "silence": {
    "totalSilentSec": 0.0,
    "leadingSilentSec": 0.0,
    "trailingSilentSec": 0.0,
    "longestDropoutSec": 0.0,
    "dropouts": []
  },
  "stereo": {
    "correlation": 0.84,
    "monoCollapsed": false,
    "silentChannel": false,
    "channelImbalanceDb": 0.12,
    "monoFoldDownGainDb": -0.36,
    "monoFoldDownStatus": "ok | loss | cancelled | silent"
  },
  "spectrum": {
    "centroidMeanHz": 1120.4,
    "centroidStdHz": 310.2,
    "onsetCount": 16,
    "onsetsPerSec": 4.0,
    "droneMaxSelfSimilarity": 0.62
  }
}
```

### `compare <ref.wav> <cand.wav> --json`

```json
{
  "schemaVersion": 1,
  "sampleRateCompared": 22050,
  "durationRefSec": 4.0,
  "durationCandSec": 4.0,
  "durationRatio": 1.0,
  "globalAlignment": {
    "status": "ok | silent | low-confidence",
    "lagMs": 15.87,
    "waveformCorrelation": 0.6631
  },
  "drift": {
    "status": "ok | insufficient-evidence",
    "windows": 9,
    "credibleWindows": 9,
    "driftMsPerSec": 0.0,
    "driftPpm": 0,
    "localCorrMedian": 0.996
  },
  "spectral": {
    "status": "ok | empty | degenerate",
    "logBandCorrelation": 0.9859,
    "meanBandDiffDb": 0.73,
    "maxBandDiffDb": 6.4
  },
  "onsets": {
    "refCount": 12,
    "candCount": 12,
    "matchedCount": 12,
    "timingErrorMedianMs": 0.0,
    "timingErrorP90Ms": 0.0
  },
  "loudnessDeltaLu": 0.04,
  "peakDeltaDb": -0.2,
  "centroidDeltaHz": -12.3
}
```

## Sign Convention & Clock-Drift Reference Table

`driftMsPerSec` is the slope of `candidateEventTime - refEventTime` vs
`refEventTime`:

- **Positive (`+ms/s`)**: the candidate is stretched (running **slower** than
  reference; events arrive later as the file progresses).
- **Negative (`-ms/s`)**: the candidate is compressed (running **faster** than
  reference; events arrive earlier as the file progresses).

| Common clock / rate mismatch | Candidate / Reference duration ratio | Expected `driftMsPerSec` |
|---|---|---|
| `48000 Hz` buffer played at `44100 Hz` | `48000 / 44100 = 1.0884` | **`+88.44 ms/s`** |
| `44100 Hz` buffer played at `48000 Hz` | `44100 / 48000 = 0.9188` | **`-81.25 ms/s`** |
| `60 Hz` tick driven at `50 Hz` (NTSC -> PAL) | `60 / 50 = 1.2000` | **`+200.00 ms/s`** |
| `50 Hz` tick driven at `60 Hz` (PAL -> NTSC) | `50 / 60 = 0.8333` | **`-166.67 ms/s`** |
| `tempoScale = 1.05` (5% stretched, ~4.76% slower) | `1.0500` | **`+50.00 ms/s`** |
| Nominal clock lock | `~1.0000` | **`0 ± 2 ms/s`** |

## Defect Signatures -> Root Causes

| Measured signal | Likely root cause | False-positive restraint check |
|---|---|---|
| `loudness.status === "silent"` or `peakDbfs === null` | Muted bus, unstarted AudioContext, wrong channel map, broken gain | Confirm the clip is not intentionally silent |
| `maxConsecutiveClipped >= 3` or `truePeakDbfs > 0` | Gain staging overflow, missing limiter, integer wraparound | A single sample hitting `0 dBFS` (`maxConsecutiveClipped === 1`) in a peak-normalized export is not flat-top clipping |
| `dcOffset > 0.02` (check sign in `dcOffsetSigned`) | Unsigned-to-signed PCM decode bug (`0..255` not centered), unipolar DAC without DC blocker | Check `dcOffsetSigned` to tell `+` vs `-` bias |
| `silence.dropouts.length > 0` | Buffer underrun, dropped ring-buffer chunk, muted section gain | Check whether the musical arrangement has an intentional long rest |
| `stereo.correlation < -0.5` and `monoFoldDownStatus !== "ok"` | Inverted polarity on one channel (`R = -L` cancels to silence; `r = -0.5` drops ~`-6 dB` in mono) | Intentional wide-stereo FX can dip briefly; verify full-track fold-down |
| `stereo.silentChannel === true` | Wrong stride/interleave or mono buffer copied into left only | Verify the source isn't hard-panned by design |
| `droneMaxSelfSimilarity > 0.96` with `onsetCount` near `0` | Stuck synth voice, frozen step sequencer, ring-buffer loop | Ambient pads and test sine tones naturally score high; check expected content |
| Low `waveformCorrelation` + high `logBandCorrelation` + `driftMsPerSec ~ 0` | Real hardware/emulator phase or initial start-latency offset (e.g. `15.87 ms` vblank lag -> `0.6631` raw waveform corr vs `0.9859` spectral corr) | Only treat as a pass when `durationRatio`, `onsets`, `drift`, and `inspect` are also clean |
| High `meanBandDiffDb` + large `centroidDeltaHz` | Missing low-pass/high-pass filter, wrong duty cycle, broken resampling anti-aliasing | Confirm reference and candidate had the same post-processing chain |
