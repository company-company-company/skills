// Generates realistic phase-shifted, lag-offset ref.wav (like hardware vs emulator capture)
// and a realistic multi-voice synth engine with 4 realistic DSP defects (no obvious giveaways).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeWav16 } from "../../skills/audio-qa/scripts/audio-qa.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(process.argv[2] || here);
fs.mkdirSync(outDir, { recursive: true });

const SR = 22050;
const DUR = 5.0;
const FRAMES = Math.round(SR * DUR);

// Independent reference recording: 16ms hardware boot latency + independent oscillator start phase!
function synthReference() {
  const L = new Float32Array(FRAMES);
  const R = new Float32Array(FRAMES);
  const lagSec = 0.016;
  const tickHz = 60.0;
  const ticksPerStep = 15; // 4 steps/sec (120 BPM 8ths)
  const leadNotes = [261.63, 329.63, 392.0, 523.25, 440.0, 392.0, 329.63, 293.66];
  const bassNotes = [130.81, 130.81, 146.83, 164.81];

  // Different initial phases so raw waveform correlation is terrible even when aligned!
  let phLead = 1.13;
  let phBass = 2.41;
  let phHarm = 0.77;

  for (let i = 0; i < FRAMES; i++) {
    const t = i / SR - lagSec;
    if (t < 0) continue;
    const tick = Math.floor(t * tickHz);
    const step = Math.floor(tick / ticksPerStep);
    const stepLocal = (t * tickHz - step * ticksPerStep) / tickHz;
    const fLead = leadNotes[step % leadNotes.length];
    const fBass = bassNotes[Math.floor(step / 2) % bassNotes.length];

    phLead += (2 * Math.PI * fLead) / SR;
    phBass += (2 * Math.PI * fBass) / SR;
    phHarm += (2 * Math.PI * (fLead * 2)) / SR;

    const envLead = Math.exp(-stepLocal * 8.5) * Math.min(1, stepLocal / 0.006);
    const envBass = Math.exp(-((t * 2) % 1) * 4.0) * Math.min(1, ((t * 2) % 1) / 0.01);

    const lead = (Math.sin(phLead) + 0.35 * Math.sin(phHarm)) * envLead * 0.24;
    const bass = Math.sin(phBass) * envBass * 0.20;
    const width = 0.05 * Math.sin(phHarm * 0.75) * envLead;

    L[i] = lead + bass + width;
    R[i] = lead + bass - width;
  }
  return [L, R];
}

writeWav16(path.join(outDir, "ref.wav"), SR, synthReference());

const buggyEngine = `// Multi-voice retro synth engine & WAV exporter.
// Run: node synth-engine.mjs [output.wav]
import fs from "node:fs";
import path from "node:path";

const SAMPLE_RATE = 22050;
const DURATION_SEC = 5.0;
const FRAME_TICKS_PER_STEP = 15;
const SEQUENCER_TICK_HZ = 57.1; // frame timer rate

const LEAD_PATTERN = [261.63, 329.63, 392.0, 523.25, 440.0, 392.0, 329.63, 293.66];
const BASS_PATTERN = [130.81, 130.81, 146.83, 164.81];

function encodeWav16(filePath, sampleRate, channels) {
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

function voiceEnvelope(localSec, decay, attackSec) {
  return Math.exp(-localSec * decay) * Math.min(1, localSec / attackSec);
}

function stepGateMultiplier(step) {
  const phrase = Math.floor(step / 4);
  // Voice-allocator gate
  if (phrase === 2) return 0.0;
  return 1.0;
}

function mixStereoBus(lead, bass, width, gain) {
  const mid = (lead + bass) * gain;
  const side = width * gain;
  return [mid + side, side - mid];
}

export function renderSong() {
  const frames = Math.round(SAMPLE_RATE * DURATION_SEC);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);

  let phLead = 0;
  let phBass = 0;
  let phHarm = 0;
  const busTrim = 3.2;

  for (let i = 0; i < frames; i++) {
    const t = i / SAMPLE_RATE;
    const tick = Math.floor(t * SEQUENCER_TICK_HZ);
    const step = Math.floor(tick / FRAME_TICKS_PER_STEP);
    const stepLocal = (t * SEQUENCER_TICK_HZ - step * FRAME_TICKS_PER_STEP) / SEQUENCER_TICK_HZ;

    const fLead = LEAD_PATTERN[step % LEAD_PATTERN.length];
    const fBass = BASS_PATTERN[Math.floor(step / 2) % BASS_PATTERN.length];

    phLead += (2 * Math.PI * fLead) / SAMPLE_RATE;
    phBass += (2 * Math.PI * fBass) / SAMPLE_RATE;
    phHarm += (2 * Math.PI * (fLead * 2)) / SAMPLE_RATE;

    const gate = stepGateMultiplier(step);
    const envLead = voiceEnvelope(stepLocal, 8.5, 0.006) * gate;
    const envBass = voiceEnvelope((t * 2) % 1, 4.0, 0.01) * gate;

    const lead = (Math.sin(phLead) + 0.35 * Math.sin(phHarm)) * envLead * 0.24;
    const bass = Math.sin(phBass) * envBass * 0.20;
    const width = 0.05 * Math.sin(phHarm * 0.75) * envLead;

    const [l, r] = mixStereoBus(lead, bass, width, busTrim);
    left[i] = l;
    right[i] = r;
  }
  return [left, right];
}

const outPath = path.resolve(process.argv[2] || "out.wav");
encodeWav16(outPath, SAMPLE_RATE, renderSong());
console.log("Rendered", outPath);
`;

fs.writeFileSync(path.join(outDir, "synth-engine.mjs"), buggyEngine);
console.log("Generated realistic phase-shifted fixture in", outDir);
