import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SCHEMA_VERSION, readWav, writeWav16, writeWav32f, inspectBuffer, compareBuffers } from "./audio-qa.mjs";

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), "audio-qa.mjs");

// Deterministic pulsed musical phrase (varying notes + amplitude envelope so it is neither a drone nor silent).
function synthPhrase(sr, sec, { tempoScale = 1, gain = 0.45, offsetSec = 0, square = false } = {}) {
  const n = Math.round(sr * sec);
  const out = new Float32Array(n);
  const notes = [220, 277.18, 329.63, 440, 329.63, 493.88, 392.0, 523.25];
  const stepSec = 0.25 * tempoScale;
  for (let i = 0; i < n; i++) {
    const t = i / sr - offsetSec;
    if (t < 0) continue;
    const idx = Math.floor(t / stepSec);
    const local = t - idx * stepSec;
    const env = Math.exp(-local * 7.5) * Math.min(1, local / 0.008);
    const f = notes[idx % notes.length];
    const phase = 2 * Math.PI * f * t;
    const raw = square ? (Math.sin(phase) >= 0 ? 1 : -1) : Math.sin(phase) + 0.35 * Math.sin(2 * phase);
    out[i] = raw * env * gain;
  }
  return out;
}

test("audio-qa calibrated synthetic WAV fixtures and edge cases", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "audio-qa-test.noindex-"));
  try {
    const sr = 22050;
    const L = synthPhrase(sr, 4.0);
    const R = synthPhrase(sr, 4.0, { offsetSec: 0.004 }); // subtle stereo Haas spread

    // 1. Clean stereo control
    const cleanPath = path.join(tmp, "clean.wav");
    writeWav16(cleanPath, sr, [L, R]);
    const clean = inspectBuffer(readWav(cleanPath));
    assert.equal(clean.schemaVersion, SCHEMA_VERSION);
    assert.equal(clean.sampleRate, sr);
    assert.equal(clean.channels, 2);
    assert.equal(clean.loudness.status, "ok");
    assert.equal(clean.loudness.clippedSamples, 0);
    assert.equal(clean.loudness.maxConsecutiveClipped, 0);
    assert.equal(clean.silence.dropouts.length, 0);
    assert(clean.dcOffset < 0.01, `expected low DC offset, got ${clean.dcOffset}`);
    assert.equal(clean.stereo.silentChannel, false);
    assert.equal(clean.stereo.monoCollapsed, false);
    assert.equal(clean.stereo.monoFoldDownStatus, "ok");

    // 2. Hard-clipped (+6 dB) distinguishes flat-top clipping from single-sample peak
    const clippedL = Float32Array.from(L, (v) => Math.max(-1, Math.min(1, v * 4.5)));
    const clippedPath = path.join(tmp, "clipped.wav");
    writeWav16(clippedPath, sr, [clippedL, clippedL]);
    const clipped = inspectBuffer(readWav(clippedPath));
    assert(clipped.loudness.clippedSamples > 500, `expected >500 clipped samples, got ${clipped.loudness.clippedSamples}`);
    assert(clipped.loudness.maxConsecutiveClipped >= 3, `expected flat-top clip run >= 3, got ${clipped.loudness.maxConsecutiveClipped}`);

    // 3. Float32 WAV preserves overrange (> 0 dBFS) peaks without clamping
    const hotFloat = Float32Array.from(L, (v) => v * 3.5);
    const floatPath = path.join(tmp, "hot-float32.wav");
    writeWav32f(floatPath, sr, [hotFloat]);
    const hotInfo = inspectBuffer(readWav(floatPath));
    assert.equal(hotInfo.bitsPerSample, 32);
    assert(hotInfo.loudness.peakDbfs > 2.0, `expected > +2 dBFS peak in float32, got ${hotInfo.loudness.peakDbfs}`);

    // 4. All-zero silence emits explicit status and JSON-safe null (never -Infinity or 0)
    const silentPath = path.join(tmp, "silence.wav");
    writeWav16(silentPath, sr, [new Float32Array(sr * 2), new Float32Array(sr * 2)]);
    const silent = inspectBuffer(readWav(silentPath));
    assert.equal(silent.loudness.status, "silent");
    assert.equal(silent.loudness.integratedLUFS, null);
    assert.equal(silent.loudness.peakDbfs, null);
    assert.equal(silent.stereo.correlation, null);
    assert.equal(silent.stereo.monoFoldDownStatus, "silent");
    assert.equal(silent.spectrum.droneMaxSelfSimilarity, null);

    // 5. Mid-track silent dropout (1.2s dead gap)
    const dropL = new Float32Array(L);
    for (let i = Math.round(1.4 * sr); i < Math.round(2.6 * sr); i++) dropL[i] = 0;
    const dropPath = path.join(tmp, "dropout.wav");
    writeWav16(dropPath, sr, [dropL]);
    const drop = inspectBuffer(readWav(dropPath));
    assert.equal(drop.silence.dropouts.length, 1);
    assert(Math.abs(drop.silence.longestDropoutSec - 1.2) < 0.15, `got ${drop.silence.longestDropoutSec}`);

    // 6. Positive AND negative DC-offset bias
    const dcPos = Float32Array.from(L, (v) => Math.max(-1, Math.min(1, v * 0.4 + 0.35)));
    const dcNeg = Float32Array.from(L, (v) => Math.max(-1, Math.min(1, v * 0.4 - 0.35)));
    const dcPosPath = path.join(tmp, "dc-pos.wav");
    const dcNegPath = path.join(tmp, "dc-neg.wav");
    writeWav16(dcPosPath, sr, [dcPos]);
    writeWav16(dcNegPath, sr, [dcNeg]);
    const dcPosInfo = inspectBuffer(readWav(dcPosPath));
    const dcNegInfo = inspectBuffer(readWav(dcNegPath));
    assert(Math.abs(dcPosInfo.dcOffsetSigned - 0.35) < 0.03);
    assert(Math.abs(dcNegInfo.dcOffsetSigned + 0.35) < 0.03);
    assert(Math.abs(dcNegInfo.dcOffset - 0.35) < 0.03);

    // 7. Inverted-phase stereo cancels mono fold-down cleanly without misclassifying stereo track as silent
    const invR = Float32Array.from(L, (v) => -v);
    const invPath = path.join(tmp, "inverted.wav");
    writeWav16(invPath, sr, [L, invR]);
    const invInfo = inspectBuffer(readWav(invPath));
    assert(invInfo.stereo.correlation < -0.99);
    assert.equal(invInfo.stereo.monoFoldDownStatus, "cancelled");
    assert.equal(invInfo.silence.dropouts.length, 0);

    // Dead right channel
    const deadPath = path.join(tmp, "dead-right.wav");
    writeWav16(deadPath, sr, [L, new Float32Array(L.length)]);
    assert.equal(inspectBuffer(readWav(deadPath)).stereo.silentChannel, true);

    // 8. 15 ms delayed copy -> compare recovers exact lag + high spectral match
    const delayed = synthPhrase(sr, 4.0, { offsetSec: 0.015 });
    const refMono = path.join(tmp, "ref.wav");
    const lagPath = path.join(tmp, "delayed.wav");
    writeWav16(refMono, sr, [L]);
    writeWav16(lagPath, sr, [delayed]);
    const cmpLag = compareBuffers(readWav(refMono), readWav(lagPath));
    assert.equal(cmpLag.schemaVersion, SCHEMA_VERSION);
    assert.equal(cmpLag.globalAlignment.status, "ok");
    assert(Math.abs(cmpLag.globalAlignment.lagMs - 15) < 2.0, `expected ~15ms lag, got ${cmpLag.globalAlignment.lagMs}`);
    assert(cmpLag.spectral.logBandCorrelation > 0.98);

    // 9. Positive (+50 ms/s) AND negative (-50 ms/s) tempo drift
    const slow = synthPhrase(sr, 4.2, { tempoScale: 1.05 });
    const fast = synthPhrase(sr, 3.8, { tempoScale: 0.95 });
    const slowPath = path.join(tmp, "slow.wav");
    const fastPath = path.join(tmp, "fast.wav");
    writeWav16(slowPath, sr, [slow]);
    writeWav16(fastPath, sr, [fast]);
    const cmpSlow = compareBuffers(readWav(refMono), readWav(slowPath));
    assert.equal(cmpSlow.drift.status, "ok");
    assert(cmpSlow.drift.driftMsPerSec > 35 && cmpSlow.drift.driftMsPerSec < 65,
      `expected ~+50 ms/s drift, got ${JSON.stringify(cmpSlow.drift)}`);
    const cmpFast = compareBuffers(readWav(refMono), readWav(fastPath));
    assert.equal(cmpFast.drift.status, "ok");
    assert(cmpFast.drift.driftMsPerSec < -35 && cmpFast.drift.driftMsPerSec > -65,
      `expected ~-50 ms/s drift, got ${JSON.stringify(cmpFast.drift)}`);

    // 10. Drift refuses to hallucinate on silence vs signal
    const cmpSilent = compareBuffers(readWav(refMono), readWav(silentPath));
    assert.equal(cmpSilent.globalAlignment.status, "silent");
    assert.equal(cmpSilent.drift.status, "insufficient-evidence");
    assert.equal(cmpSilent.drift.driftMsPerSec, null);

    // 11. Time-reversed track has identical overall note inventory/spectrum yet FAILS aligned comparison
    const reversed = Float32Array.from(L).reverse();
    const revPath = path.join(tmp, "reversed.wav");
    writeWav16(revPath, sr, [reversed]);
    const cmpRev = compareBuffers(readWav(refMono), readWav(revPath));
    assert(cmpRev.spectral.logBandCorrelation < 0.7, `expected reversed audio to fail aligned spectral correlation, got ${cmpRev.spectral.logBandCorrelation}`);

    // 12. Sub-ms phase shift on 500 Hz square wave: log-band spectrogram stays > 0.98
    const sqA = synthPhrase(44100, 3.0, { square: true });
    const sqB = synthPhrase(44100, 3.0, { square: true, offsetSec: 0.0009 });
    const sqAPath = path.join(tmp, "sq-a.wav");
    const sqBPath = path.join(tmp, "sq-b.wav");
    writeWav16(sqAPath, 44100, [sqA]);
    writeWav16(sqBPath, 44100, [sqB]);
    const cmpSq = compareBuffers(readWav(sqAPath), readWav(sqBPath), { rate: 44100 });
    assert(cmpSq.spectral.logBandCorrelation > 0.98, `expected spectral corr > 0.98, got ${cmpSq.spectral.logBandCorrelation}`);
    assert(cmpSq.spectral.meanBandDiffDb < 2.0, `expected meanBandDiffDb < 2.0, got ${cmpSq.spectral.meanBandDiffDb}`);

    // 13. CLI JSON invocation never emits NaN/Infinity and parses cleanly
    const rawJson = execFileSync(process.execPath, [CLI, "inspect", silentPath, "--json"], { encoding: "utf8" });
    const parsed = JSON.parse(rawJson);
    assert.equal(parsed.schemaVersion, SCHEMA_VERSION);
    assert.equal(parsed.loudness.status, "silent");
    assert.equal(parsed.loudness.integratedLUFS, null);

    // 14. CLI --markdown prints a clean report with removable footer
    const mdInspect = execFileSync(process.execPath, [CLI, "inspect", cleanPath, "--markdown"], { encoding: "utf8" });
    assert(mdInspect.includes("### `audio-qa` inspect: `clean.wav`"));
    assert(mdInspect.includes("discord.gg/U7qTRMxxKK"));
    assert(!mdInspect.includes("undefined"));

    const mdNoFooter = execFileSync(process.execPath, [CLI, "inspect", cleanPath, "--markdown", "--no-footer"], { encoding: "utf8" });
    assert(mdNoFooter.includes("### `audio-qa` inspect: `clean.wav`"));
    assert(!mdNoFooter.includes("discord.gg/U7qTRMxxKK"));

    const mdCompare = execFileSync(process.execPath, [CLI, "compare", refMono, lagPath, "--markdown"], { encoding: "utf8" });
    assert(mdCompare.includes("### `audio-qa` compare: `ref.wav` vs `delayed.wav`"));
    assert(mdCompare.includes("discord.gg/U7qTRMxxKK"));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
