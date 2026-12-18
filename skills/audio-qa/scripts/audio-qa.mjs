#!/usr/bin/env node
// audio-qa: zero-dependency deterministic WAV inspector and drift-tolerant A/B comparator.
// Usage:
//   node audio-qa.mjs inspect <file.wav> [--json]
//   node audio-qa.mjs compare <ref.wav> <cand.wav> [--json] [--rate 22050]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SCHEMA_VERSION = 1;

// ---- Tolerant RIFF/WAVE reader (supports unfinalized capture headers) ----
export function readWav(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error(`${filePath}: not a RIFF/WAVE file`);
  }
  let pos = 12;
  let fmt = null;
  let dataOff = -1;
  let dataLen = 0;
  while (pos + 8 <= buf.length) {
    const id = buf.toString("ascii", pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    if (id === "fmt ") {
      fmt = {
        format: buf.readUInt16LE(pos + 8),
        channels: buf.readUInt16LE(pos + 10),
        sampleRate: buf.readUInt32LE(pos + 12),
        bits: buf.readUInt16LE(pos + 22),
      };
      if (fmt.format === 0xfffe && size >= 40) {
        fmt.format = buf.readUInt16LE(pos + 8 + 24);
      }
    } else if (id === "data") {
      dataOff = pos + 8;
      // Tolerate unfinalized data chunk (size === 0 or > file length).
      dataLen = size > 0 && size <= buf.length - dataOff ? size : buf.length - dataOff;
      break;
    }
    pos += 8 + size + (size & 1);
  }
  if (!fmt) throw new Error(`${filePath}: missing fmt chunk`);
  if (dataOff < 0) throw new Error(`${filePath}: missing data chunk`);
  const bytesPer = fmt.bits >> 3;
  if (!bytesPer || fmt.channels < 1) throw new Error(`${filePath}: invalid WAV format`);
  const frames = Math.floor(dataLen / (bytesPer * fmt.channels));
  const channels = Array.from({ length: fmt.channels }, () => new Float32Array(frames));
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < fmt.channels; c++) {
      const off = dataOff + (i * fmt.channels + c) * bytesPer;
      let v;
      if (fmt.format === 3 && fmt.bits === 32) v = buf.readFloatLE(off);
      else if (fmt.format === 3 && fmt.bits === 64) v = buf.readDoubleLE(off);
      else if (fmt.bits === 16) v = buf.readInt16LE(off) / 32768;
      else if (fmt.bits === 24) {
        const raw = buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16);
        v = (raw & 0x800000 ? raw - 0x1000000 : raw) / 8388608;
      } else if (fmt.bits === 32) v = buf.readInt32LE(off) / 2147483648;
      else if (fmt.bits === 8) v = (buf[off] - 128) / 128;
      else throw new Error(`${filePath}: unsupported format=${fmt.format} bits=${fmt.bits}`);
      channels[c][i] = Number.isFinite(v) ? v : 0;
    }
  }
  return { sampleRate: fmt.sampleRate, bitsPerSample: fmt.bits, formatTag: fmt.format, channels };
}

export function writeWav16(filePath, sampleRate, channels) {
  const nCh = channels.length;
  const frames = channels[0].length;
  const dataSize = frames * nCh * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(nCh, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * nCh * 2, 28);
  buf.writeUInt16LE(nCh * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataSize, 40);
  let off = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < nCh; c++) {
      const clamped = Math.max(-1, Math.min(1, channels[c][i]));
      const s = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
      buf.writeInt16LE(Math.max(-32768, Math.min(32767, s)), off);
      off += 2;
    }
  }
  fs.writeFileSync(filePath, buf);
}

export function writeWav32f(filePath, sampleRate, channels) {
  const nCh = channels.length;
  const frames = channels[0].length;
  const dataSize = frames * nCh * 4;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(3, 20); // IEEE float
  buf.writeUInt16LE(nCh, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * nCh * 4, 28);
  buf.writeUInt16LE(nCh * 4, 32);
  buf.writeUInt16LE(32, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataSize, 40);
  let off = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < nCh; c++) {
      buf.writeFloatLE(channels[c][i], off);
      off += 4;
    }
  }
  fs.writeFileSync(filePath, buf);
}

// ---- Math & DSP primitives ----
const db20 = (v) => (v > 1e-12 ? +(20 * Math.log10(v)).toFixed(2) : null);
const lufsFromPower = (p) => (p > 1e-12 ? -0.691 + 10 * Math.log10(p) : null);
const round = (v, d = 3) => (Number.isFinite(v) ? +v.toFixed(d) : null);

function kWeightCoeffs(fs) {
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / fs);
  const Vh = Math.pow(10, G / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelf = {
    b0: (Vh + (Vb * K) / Q + K * K) / a0,
    b1: (2 * (K * K - Vh)) / a0,
    b2: (Vh - (Vb * K) / Q + K * K) / a0,
    a1: (2 * (K * K - 1)) / a0,
    a2: (1 - K / Q + K * K) / a0,
  };
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / fs);
  a0 = 1 + K / Q + K * K;
  const hp = { b0: 1, b1: -2, b2: 1, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0 };
  return [shelf, hp];
}

function biquad(x, c) {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const xi = x[i];
    const yi = c.b0 * xi + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    y[i] = yi;
    x2 = x1; x1 = xi; y2 = y1; y1 = yi;
  }
  return y;
}

function kWeight(x, fs) {
  const [shelf, hp] = kWeightCoeffs(fs);
  return biquad(biquad(x, shelf), hp);
}

function integratedLUFS(chans, sr) {
  const kw = chans.slice(0, 2).map((ch) => kWeight(ch, sr));
  const stereo = kw.length === 1 ? [kw[0], kw[0]] : kw;
  const n = stereo[0].length;
  if (n === 0) return null;
  const pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    pre[i + 1] = pre[i] + stereo[0][i] * stereo[0][i] + stereo[1][i] * stereo[1][i];
  }
  const block = Math.max(1, Math.round(0.4 * sr));
  const hop = Math.max(1, Math.round(0.1 * sr));
  const blocks = [];
  for (let a = 0; a + block <= n; a += hop) {
    blocks.push((pre[a + block] - pre[a]) / block);
  }
  if (!blocks.length && n > 0) blocks.push(pre[n] / n);
  const loud = blocks.map(lufsFromPower);
  const abs = blocks.filter((_, i) => loud[i] !== null && loud[i] > -70);
  if (!abs.length) return null;
  const meanAbsLufs = lufsFromPower(abs.reduce((s, p) => s + p, 0) / abs.length);
  if (meanAbsLufs === null) return null;
  const relGate = meanAbsLufs - 10;
  const gated = blocks.filter((_, i) => loud[i] !== null && loud[i] > -70 && loud[i] > relGate);
  if (!gated.length) return null;
  const finalLufs = lufsFromPower(gated.reduce((s, p) => s + p, 0) / gated.length);
  return finalLufs !== null ? +finalLufs.toFixed(2) : null;
}

function fftInPlace(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  const dir = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (dir * 2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cwr = 1, cwi = 0;
      const half = len >> 1;
      for (let k = 0; k < half; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + half] * cwr - im[i + k + half] * cwi;
        const vi = re[i + k + half] * cwi + im[i + k + half] * cwr;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + half] = ur - vr; im[i + k + half] = ui - vi;
        const nwr = cwr * wr - cwi * wi;
        cwi = cwr * wi + cwi * wr; cwr = nwr;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
}

function toMono(channels) {
  const n = channels[0].length;
  if (channels.length === 1) return channels[0];
  const out = new Float32Array(n);
  const inv = 1 / channels.length;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let c = 0; c < channels.length; c++) s += channels[c][i];
    out[i] = s * inv;
  }
  return out;
}

function resampleLinear(x, srcRate, dstRate) {
  if (srcRate === dstRate || x.length < 2) return x;
  const nOut = Math.max(1, Math.round((x.length * dstRate) / srcRate));
  const out = new Float32Array(nOut);
  const ratio = srcRate / dstRate;
  for (let i = 0; i < nOut; i++) {
    const t = i * ratio;
    const i0 = Math.min(x.length - 2, Math.floor(t));
    const f = t - i0;
    out[i] = x[i0] * (1 - f) + x[i0 + 1] * f;
  }
  return out;
}

function spectralAndOnsets(mono, sr, fftSize = 1024, hop = 512) {
  const win = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (fftSize - 1));
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  const frames = [];
  for (let a = 0; a + fftSize <= mono.length; a += hop) {
    for (let i = 0; i < fftSize; i++) { re[i] = mono[a + i] * win[i]; im[i] = 0; }
    fftInPlace(re, im, false);
    const mag = new Float32Array(fftSize >> 1);
    for (let k = 0; k < mag.length; k++) mag[k] = Math.hypot(re[k], im[k]);
    frames.push(mag);
  }
  const frameHz = sr / hop;
  const binHz = sr / fftSize;
  const flux = new Float32Array(frames.length);
  const centroids = [];
  for (let i = 0; i < frames.length; i++) {
    const m = frames[i];
    let num = 0, den = 0, fl = 0;
    for (let k = 1; k < m.length; k++) {
      num += k * binHz * m[k];
      den += m[k];
      if (i > 0) {
        const d = m[k] - frames[i - 1][k];
        if (d > 0) fl += d;
      }
    }
    if (den > 1e-6) centroids.push(num / den);
    flux[i] = fl;
  }
  const nbh = Math.max(4, Math.round(frameHz));
  const onsets = [];
  for (let i = 2; i < frames.length - 2; i++) {
    if (flux[i] < flux[i - 1] || flux[i] < flux[i + 1]) continue;
    let s = 0, s2 = 0, cnt = 0;
    for (let j = Math.max(0, i - nbh); j < Math.min(frames.length, i + nbh); j++) {
      s += flux[j]; s2 += flux[j] * flux[j]; cnt++;
    }
    const mean = s / cnt;
    const std = Math.sqrt(Math.max(0, s2 / cnt - mean * mean));
    if (flux[i] > mean + 1.5 * std && flux[i] > 1e-5) {
      const t = i / frameHz;
      if (!onsets.length || t - onsets[onsets.length - 1] >= 0.05) onsets.push(t);
    }
  }
  let cMean = null, cStd = null;
  if (centroids.length) {
    const meanVal = centroids.reduce((a, b) => a + b, 0) / centroids.length;
    cMean = +meanVal.toFixed(1);
    cStd = +Math.sqrt(centroids.reduce((a, b) => a + (b - meanVal) ** 2, 0) / centroids.length).toFixed(1);
  }
  return { frames, frameHz, onsets, centroidMeanHz: cMean, centroidStdHz: cStd };
}

function droneSelfSimilarity(frames, frameHz, windowSec = 8) {
  const perBlock = Math.max(1, Math.round(frameHz));
  const nBins = frames.length ? frames[0].length : 0;
  const blocks = [];
  for (let a = 0; a + perBlock <= frames.length; a += perBlock) {
    const v = new Float32Array(nBins);
    let rawEnergy = 0;
    for (let i = a; i < a + perBlock; i++) {
      for (let k = 0; k < nBins; k++) {
        v[k] += frames[i][k];
        rawEnergy += frames[i][k];
      }
    }
    if (rawEnergy <= 1e-9) continue;
    let norm = 0;
    for (let k = 0; k < nBins; k++) { v[k] = Math.log1p(v[k] / perBlock); norm += v[k] * v[k]; }
    norm = Math.sqrt(norm) || 1;
    for (let k = 0; k < nBins; k++) v[k] /= norm;
    blocks.push(v);
  }
  const w = Math.min(windowSec, blocks.length);
  if (w < 3) return null;
  let best = 0;
  for (let a = 0; a + w <= blocks.length; a++) {
    let sim = 0, pairs = 0;
    for (let i = a; i < a + w; i++) {
      for (let j = i + 1; j < a + w; j++) {
        let dot = 0;
        for (let k = 0; k < nBins; k++) dot += blocks[i][k] * blocks[j][k];
        sim += dot; pairs++;
      }
    }
    best = Math.max(best, sim / pairs);
  }
  return +best.toFixed(4);
}

// ---- Single-file inspection ----
export function inspectBuffer(wav, opts = {}) {
  const clipLevel = opts.clipLevel ?? 0.999;
  const silenceDb = opts.silenceDb ?? -60;
  const minDropoutSec = opts.minDropoutSec ?? 0.25;
  const sr = wav.sampleRate;
  const nCh = wav.channels.length;
  const frames = wav.channels[0].length;
  const durationSec = +(frames / sr).toFixed(3);

  // Peaks, RMS, DC offset, clipping (total + max consecutive run), 4x Catmull-Rom true peak
  let samplePeak = 0, truePeak = 0, clippedSamples = 0, maxConsecutiveClipped = 0, truePeakOvers = 0;
  let sumSqAll = 0;
  const channelRms = [];
  let maxDcOffset = 0;
  let dcOffsetSigned = 0;
  for (const ch of wav.channels) {
    let sum = 0, sumSq = 0, consec = 0;
    for (let i = 0; i < ch.length; i++) {
      const x = ch[i];
      const ax = Math.abs(x);
      sum += x;
      sumSq += x * x;
      if (ax >= clipLevel) {
        clippedSamples++;
        consec++;
        if (consec > maxConsecutiveClipped) maxConsecutiveClipped = consec;
      } else {
        consec = 0;
      }
      if (ax > samplePeak) samplePeak = ax;
      if (ax > truePeak) truePeak = ax;
      if (i >= 1 && i + 2 < ch.length) {
        const p0 = ch[i - 1], p1 = ch[i], p2 = ch[i + 1], p3 = ch[i + 2];
        for (let s = 1; s < 4; s++) {
          const t = s / 4;
          const v = 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
          const av = Math.abs(v);
          if (av > truePeak) truePeak = av;
          if (av > 1.0) truePeakOvers++;
        }
      }
    }
    sumSqAll += sumSq;
    channelRms.push(Math.sqrt(sumSq / Math.max(1, ch.length)));
    const mean = sum / Math.max(1, ch.length);
    if (Math.abs(mean) > maxDcOffset) {
      maxDcOffset = Math.abs(mean);
      dcOffsetSigned = mean;
    }
  }
  const rmsAll = Math.sqrt(sumSqAll / Math.max(1, frames * nCh));
  const lufsVal = integratedLUFS(wav.channels, sr);
  const loudnessStatus = samplePeak <= 1e-12 ? "silent" : lufsVal === null ? "below-gate" : "ok";

  // Silence & dropout scan (25 ms RMS blocks on stereo energy, not mono fold-down,
  // so out-of-phase stereo isn't misclassified as silence).
  const blockLen = Math.max(1, Math.round(sr * 0.025));
  const thrLin = Math.pow(10, silenceDb / 20);
  const silentFlags = [];
  for (let a = 0; a < frames; a += blockLen) {
    const end = Math.min(frames, a + blockLen);
    let sq = 0;
    for (let c = 0; c < nCh; c++) {
      const ch = wav.channels[c];
      for (let i = a; i < end; i++) sq += ch[i] * ch[i];
    }
    silentFlags.push(Math.sqrt(sq / Math.max(1, (end - a) * nCh)) < thrLin);
  }
  const blockSec = blockLen / sr;
  let totalSilentBlocks = 0;
  const silentRuns = [];
  let runStart = -1;
  for (let i = 0; i < silentFlags.length; i++) {
    if (silentFlags[i]) {
      totalSilentBlocks++;
      if (runStart < 0) runStart = i;
    } else if (runStart >= 0) {
      silentRuns.push({ start: runStart, end: i });
      runStart = -1;
    }
  }
  if (runStart >= 0) silentRuns.push({ start: runStart, end: silentFlags.length });

  const leadingSilentSec = silentRuns.length && silentRuns[0].start === 0 ? +(silentRuns[0].end * blockSec).toFixed(3) : 0;
  const lastRun = silentRuns[silentRuns.length - 1];
  const trailingSilentSec = lastRun && lastRun.end === silentFlags.length ? +((lastRun.end - lastRun.start) * blockSec).toFixed(3) : 0;
  const dropouts = silentRuns
    .filter((r) => r.start > 0 && r.end < silentFlags.length && (r.end - r.start) * blockSec >= minDropoutSec)
    .map((r) => ({
      startSec: +(r.start * blockSec).toFixed(3),
      endSec: +(r.end * blockSec).toFixed(3),
      durationSec: +((r.end - r.start) * blockSec).toFixed(3),
    }));
  const longestDropoutSec = dropouts.reduce((m, d) => Math.max(m, d.durationSec), 0);

  // Stereo health (correlation + measured mono fold-down gain/loss)
  const mono = toMono(wav.channels);
  let stereo = null;
  if (nCh >= 2) {
    const L = wav.channels[0], R = wav.channels[1];
    let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, maxDiff = 0, monoSq = 0;
    for (let i = 0; i < frames; i++) {
      const x = L[i], y = R[i];
      sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
      const m = 0.5 * (x + y);
      monoSq += m * m;
      const d = Math.abs(x - y);
      if (d > maxDiff) maxDiff = d;
    }
    const n = Math.max(1, frames);
    const cov = sxy / n - (sx / n) * (sy / n);
    const vx = sxx / n - (sx / n) * (sx / n);
    const vy = syy / n - (sy / n) * (sy / n);
    const den = Math.sqrt(Math.max(0, vx * vy));
    const corr = den > 1e-12 ? +(cov / den).toFixed(4) : null;
    const lDb = db20(channelRms[0]);
    const rDb = db20(channelRms[1]);
    const silentChannel =
      (channelRms[0] < thrLin && channelRms[1] >= thrLin) ||
      (channelRms[1] < thrLin && channelRms[0] >= thrLin);
    const stereoMeanPow = 0.5 * (channelRms[0] * channelRms[0] + channelRms[1] * channelRms[1]);
    const monoMeanPow = monoSq / n;
    let monoFoldDownGainDb = null;
    let monoFoldDownStatus = "silent";
    if (stereoMeanPow > 1e-24) {
      if (monoMeanPow <= 1e-24) {
        monoFoldDownGainDb = null;
        monoFoldDownStatus = "cancelled";
      } else {
        monoFoldDownGainDb = +(10 * Math.log10(monoMeanPow / stereoMeanPow)).toFixed(2);
        monoFoldDownStatus = monoFoldDownGainDb <= -20 ? "cancelled" : monoFoldDownGainDb <= -4.5 ? "loss" : "ok";
      }
    }
    stereo = {
      correlation: corr,
      monoCollapsed: samplePeak > 1e-12 && maxDiff < 1e-6,
      silentChannel,
      channelImbalanceDb: lDb !== null && rDb !== null ? +Math.abs(lDb - rDb).toFixed(2) : null,
      monoFoldDownGainDb,
      monoFoldDownStatus,
    };
  }

  const spec = spectralAndOnsets(mono, sr);
  const drone = droneSelfSimilarity(spec.frames, spec.frameHz);

  return {
    schemaVersion: SCHEMA_VERSION,
    sampleRate: sr,
    channels: nCh,
    bitsPerSample: wav.bitsPerSample,
    frames,
    durationSec,
    loudness: {
      status: loudnessStatus,
      integratedLUFS: lufsVal,
      rmsDbfs: db20(rmsAll),
      peakDbfs: db20(samplePeak),
      truePeakDbfs: db20(truePeak),
      clippedSamples,
      maxConsecutiveClipped,
      truePeakOvers,
    },
    dcOffset: +maxDcOffset.toFixed(5),
    dcOffsetSigned: +dcOffsetSigned.toFixed(5),
    silence: {
      totalSilentSec: +(totalSilentBlocks * blockSec).toFixed(3),
      leadingSilentSec,
      trailingSilentSec,
      longestDropoutSec,
      dropouts,
    },
    stereo,
    spectrum: {
      centroidMeanHz: spec.centroidMeanHz,
      centroidStdHz: spec.centroidStdHz,
      onsetCount: spec.onsets.length,
      onsetsPerSec: +(spec.onsets.length / Math.max(1e-6, durationSec)).toFixed(2),
      droneMaxSelfSimilarity: drone,
    },
  };
}

// ---- Drift-tolerant & phase-tolerant A/B comparison ----
function bestLagFft(a, b, maxLag) {
  let n = 1;
  while (n < a.length + b.length) n <<= 1;
  const faR = new Float64Array(n), faI = new Float64Array(n);
  const fbR = new Float64Array(n), fbI = new Float64Array(n);
  let ma = 0, mb = 0;
  for (let i = 0; i < a.length; i++) ma += a[i];
  for (let i = 0; i < b.length; i++) mb += b[i];
  ma /= Math.max(1, a.length);
  mb /= Math.max(1, b.length);
  let na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { const v = a[i] - ma; faR[i] = v; na += v * v; }
  for (let i = 0; i < b.length; i++) { const v = b[i] - mb; fbR[i] = v; nb += v * v; }
  if (na <= 1e-12 || nb <= 1e-12) {
    return { status: "silent", lag: 0, corr: null };
  }
  fftInPlace(faR, faI, false);
  fftInPlace(fbR, fbI, false);
  const ccR = new Float64Array(n), ccI = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    ccR[i] = faR[i] * fbR[i] + faI[i] * fbI[i];
    ccI[i] = faI[i] * fbR[i] - faR[i] * fbI[i];
  }
  fftInPlace(ccR, ccI, true);
  const denom = Math.sqrt(na * nb);
  let bestL = 0, bestV = -Infinity;
  const lim = Math.min(maxLag, (n >> 1) - 1);
  for (let lag = -lim; lag <= lim; lag++) {
    const idx = ((-lag % n) + n) % n;
    const v = ccR[idx] / denom;
    if (v > bestV) { bestV = v; bestL = lag; }
  }
  const corr = +bestV.toFixed(4);
  return { status: corr >= 0.15 ? "ok" : "low-confidence", lag: bestL, corr };
}

function logBandSpectrogram(mono, sr, fftSize = 1024, hop = 512) {
  const bands = [];
  for (let f = 40; f < sr / 2; f *= Math.SQRT2) bands.push([f, Math.min(f * Math.SQRT2, sr / 2)]);
  const win = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (fftSize - 1));
  const re = new Float64Array(fftSize), im = new Float64Array(fftSize);
  const frames = [];
  for (let a = 0; a + fftSize <= mono.length; a += hop) {
    for (let i = 0; i < fftSize; i++) { re[i] = mono[a + i] * win[i]; im[i] = 0; }
    fftInPlace(re, im, false);
    const row = new Float64Array(bands.length);
    for (let b = 0; b < bands.length; b++) {
      const lo = Math.max(1, Math.floor((bands[b][0] / sr) * fftSize));
      const hi = Math.min(fftSize >> 1, Math.ceil((bands[b][1] / sr) * fftSize));
      let s = 0;
      for (let k = lo; k < hi; k++) s += re[k] * re[k] + im[k] * im[k];
      row[b] = 10 * Math.log10(s + 1e-12);
    }
    frames.push(row);
  }
  return { frames, nBands: bands.length };
}

function compareSpectrograms(a, b) {
  const n = Math.min(a.frames.length, b.frames.length);
  if (!n) return { status: "empty", logBandCorrelation: null, meanBandDiffDb: null, maxBandDiffDb: null };
  const nB = a.nBands;
  let ma = 0, mb = 0;
  const cnt = n * nB;
  for (let i = 0; i < n; i++) for (let k = 0; k < nB; k++) { ma += a.frames[i][k]; mb += b.frames[i][k]; }
  ma /= cnt; mb /= cnt;
  let diff = 0, maxD = 0, sa = 0, sb = 0, sab = 0;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < nB; k++) {
      const x = a.frames[i][k], y = b.frames[i][k];
      const d = Math.abs(x - y);
      diff += d;
      if (d > maxD) maxD = d;
      sa += (x - ma) * (x - ma);
      sb += (y - mb) * (y - mb);
      sab += (x - ma) * (y - mb);
    }
  }
  const denom = Math.sqrt(sa * sb);
  return {
    status: denom > 1e-12 ? "ok" : "degenerate",
    logBandCorrelation: denom > 1e-12 ? +(sab / denom).toFixed(4) : null,
    meanBandDiffDb: +(diff / cnt).toFixed(2),
    maxBandDiffDb: +maxD.toFixed(2),
  };
}

export function compareBuffers(refWav, candWav, opts = {}) {
  const rate = opts.rate ?? Math.min(22050, refWav.sampleRate, candWav.sampleRate);
  const refInfo = inspectBuffer(refWav);
  const candInfo = inspectBuffer(candWav);
  const aFull = resampleLinear(toMono(refWav.channels), refWav.sampleRate, rate);
  const bFull = resampleLinear(toMono(candWav.channels), candWav.sampleRate, rate);

  // Global lag alignment (search up to ±0.5s)
  const maxLag = Math.min(Math.round(0.5 * rate), Math.floor(Math.min(aFull.length, bFull.length) / 3));
  const segLen = Math.min(aFull.length, bFull.length, Math.round(12 * rate));
  const global = bestLagFft(aFull.subarray(0, segLen), bFull.subarray(0, segLen), maxLag);
  const lagSamples = global.status === "silent" ? 0 : global.lag;

  // Align streams by global lag
  const aAligned = lagSamples >= 0 ? aFull.subarray(0, Math.min(aFull.length, bFull.length - lagSamples)) : aFull.subarray(-lagSamples);
  const bAligned = lagSamples >= 0 ? bFull.subarray(lagSamples) : bFull.subarray(0, Math.min(bFull.length, aFull.length + lagSamples));
  const commonLen = Math.min(aAligned.length, bAligned.length);
  const aUse = aAligned.subarray(0, commonLen);
  const bUse = bAligned.subarray(0, commonLen);

  // Incremental anchored local-lag drift estimation on RMS envelope (prevents beat-aliasing on periodic music).
  const envHop = Math.max(1, Math.round(rate / 200)); // 200 Hz envelope (5 ms resolution)
  const toEnv = (x) => {
    const out = new Float32Array(Math.floor(x.length / envHop));
    for (let i = 0; i < out.length; i++) {
      let s = 0;
      const base = i * envHop;
      for (let j = 0; j < envHop; j++) s += x[base + j] * x[base + j];
      out[i] = Math.sqrt(s / envHop);
    }
    return out;
  };
  const envRate = rate / envHop;
  const envA = toEnv(aUse), envB = toEnv(bUse);
  const winE = Math.round(0.8 * envRate);
  const hopE = Math.round(0.4 * envRate);
  const stepSearchE = Math.round(0.1 * envRate); // ±100 ms per 0.4s hop tracks up to ±25% drift without beat-wrap
  const allPts = [];
  const crediblePts = [];
  let prevLagE = 0;
  for (let p = 0; p + winE <= envA.length; p += hopE) {
    const bStart = p + prevLagE;
    if (bStart < 0 || bStart + winE > envB.length) break;
    const wa = envA.subarray(p, p + winE);
    const wb = envB.subarray(bStart, bStart + winE);
    let ea = 0, eb = 0;
    for (let i = 0; i < wa.length; i++) { ea += wa[i] * wa[i]; eb += wb[i] * wb[i]; }
    if (ea > 1e-6 && eb > 1e-6) {
      const r = bestLagFft(wa, wb, stepSearchE);
      if (r.status === "silent" || r.corr === null) continue;
      const totalLagE = prevLagE + r.lag;
      const pt = { t: (p + winE / 2) / envRate, lagMs: (totalLagE / envRate) * 1000, w: Math.max(0.05, r.corr), corr: r.corr };
      allPts.push(pt);
      if (r.corr >= 0.25) {
        prevLagE = totalLagE;
        crediblePts.push(pt);
      }
    }
  }

  let drift = {
    status: "insufficient-evidence",
    windows: allPts.length,
    credibleWindows: crediblePts.length,
    driftMsPerSec: null,
    driftPpm: null,
    localCorrMedian: null,
  };
  if (crediblePts.length >= 3) {
    const corrs = crediblePts.map((x) => x.corr).sort((x, y) => x - y);
    const medianCorr = round(corrs[corrs.length >> 1], 4);
    if (medianCorr !== null && medianCorr >= 0.35) {
      let sw = 0, st = 0, sl = 0, stt = 0, stl = 0;
      for (const pt of crediblePts) {
        sw += pt.w; st += pt.w * pt.t; sl += pt.w * pt.lagMs;
        stt += pt.w * pt.t * pt.t; stl += pt.w * pt.t * pt.lagMs;
      }
      const denom = sw * stt - st * st;
      if (denom > 1e-9) {
        const slopeMsPerSec = (sw * stl - st * sl) / denom;
        drift = {
          status: "ok",
          windows: allPts.length,
          credibleWindows: crediblePts.length,
          driftMsPerSec: round(slopeMsPerSec, 2),
          driftPpm: Math.round(slopeMsPerSec * 1000),
          localCorrMedian: medianCorr,
        };
      }
    } else {
      drift.localCorrMedian = medianCorr;
    }
  }

  // Phase-tolerant log-band spectral comparison
  const specA = logBandSpectrogram(aUse, rate);
  const specB = logBandSpectrogram(bUse, rate);
  const spectral = compareSpectrograms(specA, specB);

  // Onset matching error
  const onsA = spectralAndOnsets(aUse, rate).onsets;
  const onsB = spectralAndOnsets(bUse, rate).onsets;
  const errs = [];
  for (const t of onsA) {
    let best = Infinity;
    for (const u of onsB) {
      const d = Math.abs(u - t) * 1000;
      if (d < best) best = d;
    }
    if (best <= 120) errs.push(best);
  }
  errs.sort((x, y) => x - y);

  return {
    schemaVersion: SCHEMA_VERSION,
    sampleRateCompared: rate,
    durationRefSec: refInfo.durationSec,
    durationCandSec: candInfo.durationSec,
    durationRatio: refInfo.durationSec > 0 ? round(candInfo.durationSec / refInfo.durationSec, 4) : null,
    globalAlignment: {
      status: global.status,
      lagMs: global.status === "silent" ? null : round((lagSamples / rate) * 1000, 2),
      waveformCorrelation: global.corr,
    },
    drift,
    spectral,
    onsets: {
      refCount: onsA.length,
      candCount: onsB.length,
      matchedCount: errs.length,
      timingErrorMedianMs: errs.length ? round(errs[errs.length >> 1], 2) : null,
      timingErrorP90Ms: errs.length ? round(errs[Math.min(errs.length - 1, Math.floor(errs.length * 0.9))], 2) : null,
    },
    loudnessDeltaLu:
      candInfo.loudness.integratedLUFS !== null && refInfo.loudness.integratedLUFS !== null
        ? round(candInfo.loudness.integratedLUFS - refInfo.loudness.integratedLUFS, 2)
        : null,
    peakDeltaDb:
      candInfo.loudness.truePeakDbfs !== null && refInfo.loudness.truePeakDbfs !== null
        ? round(candInfo.loudness.truePeakDbfs - refInfo.loudness.truePeakDbfs, 2)
        : null,
    centroidDeltaHz:
      candInfo.spectrum.centroidMeanHz !== null && refInfo.spectrum.centroidMeanHz !== null
        ? round(candInfo.spectrum.centroidMeanHz - refInfo.spectrum.centroidMeanHz, 1)
        : null,
  };
}

const fmtVal = (v, suffix = "") => (v === null || v === undefined ? "n/a" : `${v}${suffix}`);

const DISCORD_FOOTER =
  "_Missed an edge case? Drop a 5s failing WAV in [CompanyCompanyCompany Discord (#skills)](https://discord.gg/U7qTRMxxKK) · [MIT skill](https://companycompany.company/skills)_";

export function formatInspectMarkdown(fileLabel, res, { includeFooter = true } = {}) {
  const stereoStr = res.stereo
    ? `corr \`${fmtVal(res.stereo.correlation)}\`, mono fold-down \`${fmtVal(res.stereo.monoFoldDownGainDb, " dB")}\` (\`${res.stereo.monoFoldDownStatus}\`)`
    : "mono";
  const lines = [
    `### \`audio-qa\` inspect: \`${fileLabel}\``,
    "",
    "| Metric | Value |",
    "|---|---|",
    `| Format | \`${res.durationSec}s\`, \`${res.sampleRate} Hz\`, \`${res.channels} ch\` |`,
    `| Loudness | \`${fmtVal(res.loudness.integratedLUFS, " LUFS")}\` (\`${res.loudness.status}\`) |`,
    `| Peak / True Peak | \`${fmtVal(res.loudness.peakDbfs, " dBFS")}\` / \`${fmtVal(res.loudness.truePeakDbfs, " dBFS")}\` (clips: \`${res.loudness.clippedSamples}\`, max run: \`${res.loudness.maxConsecutiveClipped}\`) |`,
    `| DC Offset | \`${res.dcOffsetSigned}\` |`,
    `| Dropouts | \`${res.silence.dropouts.length}\` (max \`${res.silence.longestDropoutSec}s\`) |`,
    `| Stereo | ${stereoStr} |`,
    `| Drone self-similarity | \`${fmtVal(res.spectrum.droneMaxSelfSimilarity)}\` |`,
    "",
    `Re-run: \`node scripts/audio-qa.mjs inspect ${fileLabel} --markdown\``,
  ];
  if (includeFooter) lines.push("", DISCORD_FOOTER);
  return lines.join("\n");
}

export function formatCompareMarkdown(refLabel, candLabel, res, { includeFooter = true } = {}) {
  const driftStr =
    res.drift.status === "ok"
      ? `\`${res.drift.driftMsPerSec} ms/s\` (\`${res.drift.driftPpm} ppm\`, \`ok\`)`
      : `\`${res.drift.status}\``;
  const lines = [
    `### \`audio-qa\` compare: \`${refLabel}\` vs \`${candLabel}\``,
    "",
    "| Metric | Value |",
    "|---|---|",
    `| Global alignment | lag \`${fmtVal(res.globalAlignment.lagMs, " ms")}\` (\`${res.globalAlignment.status}\`, wave corr \`${fmtVal(res.globalAlignment.waveformCorrelation)}\`) |`,
    `| Spectral match | corr \`${fmtVal(res.spectral.logBandCorrelation)}\`, mean diff \`${fmtVal(res.spectral.meanBandDiffDb, " dB")}\` |`,
    `| Clock drift | ${driftStr} |`,
    `| Duration ratio | \`${fmtVal(res.durationRatio)}\` |`,
    `| Loudness / Peak delta | \`${fmtVal(res.loudnessDeltaLu, " LU")}\` / \`${fmtVal(res.peakDeltaDb, " dB")}\` |`,
    "",
    `Re-run: \`node scripts/audio-qa.mjs compare ${refLabel} ${candLabel} --markdown\``,
  ];
  if (includeFooter) lines.push("", DISCORD_FOOTER);
  return lines.join("\n");
}

// ---- CLI ----
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const cmd = args[0];
  const json = args.includes("--json");
  const markdown = args.includes("--markdown");
  const includeFooter = !args.includes("--no-footer");
  const pos = [];
  let rate;
  for (let i = 1; i < args.length; i++) {
    if (args[i] === "--json" || args[i] === "--markdown" || args[i] === "--no-footer") continue;
    if (args[i] === "--rate" && args[i + 1]) {
      rate = Number(args[++i]);
      continue;
    }
    if (!args[i].startsWith("--")) pos.push(args[i]);
  }

  if (cmd === "inspect" && pos.length >= 1) {
    const res = inspectBuffer(readWav(pos[0]));
    if (json) console.log(JSON.stringify(res, null, 2));
    else if (markdown) console.log(formatInspectMarkdown(path.basename(pos[0]), res, { includeFooter }));
    else {
      console.log(
        `${path.basename(pos[0])}: ${res.durationSec}s ${res.sampleRate}Hz ${res.channels}ch | ` +
          `LUFS ${fmtVal(res.loudness.integratedLUFS)} (${res.loudness.status}) | ` +
          `peak ${fmtVal(res.loudness.peakDbfs, "dB")} (tp ${fmtVal(res.loudness.truePeakDbfs, "dB")}, clips ${res.loudness.clippedSamples}, run ${res.loudness.maxConsecutiveClipped}) | ` +
          `DC ${res.dcOffsetSigned} | dropouts ${res.silence.dropouts.length} (max ${res.silence.longestDropoutSec}s) | ` +
          `stereo ${res.stereo ? `${fmtVal(res.stereo.correlation)} (mono ${fmtVal(res.stereo.monoFoldDownGainDb, "dB")})` : "mono"} | ` +
          `drone ${fmtVal(res.spectrum.droneMaxSelfSimilarity)}`,
      );
    }
  } else if (cmd === "compare" && pos.length >= 2) {
    const res = compareBuffers(readWav(pos[0]), readWav(pos[1]), { rate });
    if (json) console.log(JSON.stringify(res, null, 2));
    else if (markdown) {
      console.log(formatCompareMarkdown(path.basename(pos[0]), path.basename(pos[1]), res, { includeFooter }));
    } else {
      console.log(
        `${path.basename(pos[0])} vs ${path.basename(pos[1])}: lag ${fmtVal(res.globalAlignment.lagMs, "ms")} (${res.globalAlignment.status}, wave corr ${fmtVal(res.globalAlignment.waveformCorrelation)}) | ` +
          `spectral corr ${fmtVal(res.spectral.logBandCorrelation)} (${fmtVal(res.spectral.meanBandDiffDb, " dB")}) | ` +
          `drift ${res.drift.status === "ok" ? `${res.drift.driftMsPerSec} ms/s (${res.drift.driftPpm} ppm)` : res.drift.status} | ` +
          `ratio ${fmtVal(res.durationRatio)} | dLUFS ${fmtVal(res.loudnessDeltaLu)}`,
      );
    }
  } else {
    console.error(
      "Usage:\n  audio-qa.mjs inspect <file.wav> [--json | --markdown [--no-footer]]\n  audio-qa.mjs compare <ref.wav> <cand.wav> [--json | --markdown [--no-footer]] [--rate N]",
    );
    process.exit(2);
  }
}
