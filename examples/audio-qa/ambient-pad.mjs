// Intentional quiet mono ambient pad renderer (zero technical defects).
import fs from "node:fs";
import path from "node:path";

const SAMPLE_RATE = 22050;
const DURATION_SEC = 5.0;

function writeWav16Mono(filePath, sampleRate, mono) {
  const frames = mono.length;
  const dataSize = frames * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataSize, 40);
  let off = 44;
  for (let i = 0; i < frames; i++) {
    const clamped = Math.max(-1, Math.min(1, mono[i]));
    const s = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, s)), off);
    off += 2;
  }
  fs.writeFileSync(filePath, buf);
}

function renderAmbient() {
  const frames = Math.round(SAMPLE_RATE * DURATION_SEC);
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    const t = i / SAMPLE_RATE;
    const fadeIn = Math.min(1, t / 0.4);
    const fadeOut = Math.min(1, (DURATION_SEC - t) / 0.4);
    const env = fadeIn * fadeOut;
    const pad =
      0.5 * Math.sin(2 * Math.PI * 110 * t) +
      0.3 * Math.sin(2 * Math.PI * 164.81 * t) +
      0.2 * Math.sin(2 * Math.PI * 220 * t);
    out[i] = pad * env * 0.14;
  }
  return out;
}

const outPath = path.resolve(process.argv[2] || "ambient.wav");
writeWav16Mono(outPath, SAMPLE_RATE, renderAmbient());
console.log("Wrote", outPath);
