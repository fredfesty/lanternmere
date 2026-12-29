// Renders songs and effects to WAV files and prints level and spectrum figures. node tools/audiotest.mjs outDir [names]
import { createSynth } from '../src/audio/synth.js';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const [out, ...only] = process.argv.slice(2); mkdirSync(out, { recursive: true }); const S = createSynth(32000);
const wav = (L, R, sr) => { const n = L.length, b = Buffer.alloc(44 + n * 4); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40); for (let i = 0; i < n; i++) { b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4); b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4); } return b; };
const st = b => { let p = 0, r = 0, bad = 0; for (const v of b) { if (!(v === v)) bad++; p = Math.max(p, Math.abs(v)); r += v * v; } return { peak: p.toFixed(2), rms: (20 * Math.log10(Math.sqrt(r / b.length) + 1e-9)).toFixed(1), bad }; };
for (const k of Object.keys(S.songs)) { if (only.length && !only.includes(k)) continue; const t = Date.now(), r = S.song(k), a = st(r.L), b = st(r.R); console.log(k.padEnd(8), (r.L.length / r.sr).toFixed(1) + 's', 'loop', r.loop.map(v => v.toFixed(1)).join('-'), 'peak', a.peak, b.peak, 'rms', a.rms, b.rms, 'nan', a.bad + b.bad, (Date.now() - t) + 'ms'); writeFileSync(join(out, k + '.wav'), wav(r.L, r.R, r.sr)); }
if (!only.length) for (const k of Object.keys(S.fx)) { const t = Date.now(), r = S.sfx(k), a = st(r); if (a.bad || +a.peak < .3) console.log('CHECK', k, a); writeFileSync(join(out, 'fx_' + k + '.wav'), wav(r, r, 32000)); }
console.log('effects', Object.keys(S.fx).length);
