# Audio QA Reproducible Examples

This folder contains two zero-dependency Node examples for testing the `audio-qa` skill and CLI:

1. **`generate-fixtures.mjs`**: creates a realistic phase-shifted, `16 ms` lag-offset reference recording (`ref.wav`) plus a multi-voice `synth-engine.mjs` containing four DSP bugs (wrong sequencer clock rate, a silent phrase gate dropout, inverted right-channel polarity, and flat-top bus clipping).
2. **`ambient-pad.mjs`**: renders an intentional quiet mono ambient pad (`-22.91 LUFS`, sustained harmonic drone) used to test restraint so an agent does not "fix" deliberate ambient sound.

## Run the bundled CLI unit tests

```bash
node --test skills/audio-qa/scripts/audio-qa.test.mjs
```

## Generate and measure the 4-bug synth example

Generate `ref.wav` and `synth-engine.mjs` into an isolated work folder:

```bash
node examples/audio-qa/generate-fixtures.mjs examples/audio-qa/work
node examples/audio-qa/work/synth-engine.mjs examples/audio-qa/work/candidate.wav
```

Inspect the broken output and compare it against `ref.wav`:

```bash
node skills/audio-qa/scripts/audio-qa.mjs inspect examples/audio-qa/work/candidate.wav --json
node skills/audio-qa/scripts/audio-qa.mjs compare examples/audio-qa/work/ref.wav examples/audio-qa/work/candidate.wav --json
```

## Run the restraint example

```bash
node examples/audio-qa/ambient-pad.mjs examples/audio-qa/work/ambient.wav
node skills/audio-qa/scripts/audio-qa.mjs inspect examples/audio-qa/work/ambient.wav --json
```
