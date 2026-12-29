// The land: a lattice of whole-number heights where neighbours never differ by more than one step.
import { sin, floor, min, max, abs, makeRng, hypot, lerp } from '../core/math.js';
export const TILE = 2;
export const STEP = .82;
export const HMIN = -3;
export const HMAX = 8;
export const SEA = .45; // world units per tile and per height step; the water stands at sea + SEA steps
const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
export class Land {
  constructor(N) { this.N = N; this.W = N + 1; this.H = new Int8Array(this.W * this.W); this.rock = new Uint8Array(N * N); this.tree = new Uint8Array(N * N); this.char = new Float32Array(N * N); this.sea = 0; this.rev = 1; this.lo = [0, 0]; this.dirty = []; }
  h(x, y) { return x < 0 || y < 0 || x > this.N || y > this.N ? HMIN : this.H[y * this.W + x]; }
  inside(x, y) { return x >= 0 && y >= 0 && x < this.N && y < this.N; }
  // height of a tile when it is level, otherwise null
  level(x, y) { if (x < 0 || y < 0 || x >= this.N || y >= this.N) return null; const W = this.W, i = y * W + x, H = this.H, a = H[i]; return a === H[i + 1] && a === H[i + W] && a === H[i + W + 1] ? a : null; }
  mid(x, y) { if (!this.inside(x, y)) return HMIN; const W = this.W, i = y * W + x, H = this.H; return (H[i] + H[i + 1] + H[i + W] + H[i + W + 1]) / 4; }
  dry(x, y) { return this.mid(x, y) > this.sea + .4; }
  buildable(x, y) { const a = this.level(x, y); return a !== null && a > this.sea && !this.rock[y * this.N + x]; }
  // may this corner be moved at all? The rim of the map stays under water.
  free(x, y) { return x > 1 && y > 1 && x < this.N - 1 && y < this.N - 1; }
  // Moves one corner by a step and drags neighbours along. Returns the list [index, old height, ...], or null if impossible.
  shift(x, y, d) {
    if (!this.free(x, y)) return null; const W = this.W, H = this.H, i0 = y * W + x, h = H[i0] + d; if (h > HMAX || h < HMIN) return null;
    const log = [i0, H[i0]]; H[i0] = h; const q = [i0];
    for (let k = 0; k < q.length; k++) { const i = q[k], cx = i % W, cy = (i - cx) / W, v = H[i]; for (const [dx, dy] of D8) { const a = cx + dx, b = cy + dy; if (a < 0 || b < 0 || a >= W || b >= W) continue; const j = b * W + a; if (d > 0 ? H[j] < v - 1 : H[j] > v + 1) { if (!this.free(a, b) && (d > 0)) { this.undo(log); return null; } log.push(j, H[j]); H[j] = v - d; q.push(j); } } }
    return log;
  }
  undo(log) { for (let k = log.length - 2; k >= 0; k -= 2) this.H[log[k]] = log[k + 1]; }
  // tell everyone the land changed; boulders on moved ground crumble
  commit(log) { this.rev++; const { W, N } = this; for (let k = 0; k < log.length; k += 2) { const i = log[k], x = i % W, y = (i - x) / W; this.dirty.push(i); for (let b = y - 1; b <= y; b++) for (let a = x - 1; a <= x; a++) if (this.inside(a, b)) { const t = b * N + a; if (this.rock[t]) this.rock[t] = 0; if (this.tree[t] && this.mid(a, b) < this.sea + .5) this.tree[t] = 0; } } }
  settle() { const { W, H } = this; let ch = true; while (ch) { ch = false; for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let m = 99; for (const [a, b] of D8) { const u = x + a, v = y + b; if (u >= 0 && v >= 0 && u < W && v < W) m = min(m, H[v * W + u]); } if (H[i] > m + 1) { H[i] = m + 1; ch = true; } } } }
}
// ---------------------------------------------------------------- the visible surface (the shader uses the same formulas)
const S = t => { t = (t - .2) / .6; t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
export const warpX = (x, y) => x + .15 * sin(y * 2.3 + 1.7 * sin(x * .9));
export const warpY = (x, y) => y + .15 * sin(x * 2.1 + 1.9 * sin(y * .8) + 2);
// height in steps at a point given in tiles; F is a float height field of size W
export function surf(F, W, x, y) { const a = warpX(x, y), b = warpY(x, y); let i = floor(a), j = floor(b); i = i < 0 ? 0 : i > W - 2 ? W - 2 : i; j = j < 0 ? 0 : j > W - 2 ? W - 2 : j; const u = S(a - i), v = S(b - j), k = j * W + i; return lerp(lerp(F[k], F[k + 1], u), lerp(F[k + W], F[k + W + 1], u), v); }

// ---------------------------------------------------------------- shapes of new worlds
const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y, s) => { const i = floor(x), j = floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return lerp(lerp(hash(i, j, s), hash(i + 1, j, s), u), lerp(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v); };
export const fbm2 = (x, y, s, o = 4) => { let a = .5, r = 0, w = 0; for (let k = 0; k < o; k++) { r += a * vn(x, y, s + k * 17); w += a; x = x * 2.03 + 5.1; y = y * 2.03 + 1.7; a *= .5; } return r / w; };
// form: isle, twins, ring, shards, ridge, highland, lagoon, bridge
export function makeLand(o) {
  const { size: N, seed, form = 'isle', rough = .5, high = 1, wet = 0, rocks = .02, trees = .2 } = o, L = new Land(N), W = L.W, r = makeRng(seed), c = N / 2, tilt = r() * 6.283, ct = Math.cos(tilt), st = sin(tilt), fy = r() * 3;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const u = (x - c) / c, v = (y - c) / c, n = fbm2(x * .085, y * .085, seed, 4) - .5, n2 = fbm2(x * .19 + 9, y * .19, seed + 91, 3) - .5, wx = u + n * .45, wy = v + n2 * .30, R = hypot(wx, wy), a = wx * ct + wy * st, b = -wx * st + wy * ct; let f;
    if (form === 'twins') { f = 1 - min(hypot(a - .43, b * .82), hypot(a + .43, b * .82)) * 2.25; }
    else if (form === 'ring') f = .55 - abs(R - .55) * 2.6;
    else if (form === 'shards') f = (fbm2(x * .13 + 3, y * .13, seed + 7, 2) - .47) * 3.4 + .25 - max(0, R - .72) * 4;
    else if (form === 'ridge') f = .95 - R * 1.05 + (1 - abs(b + .25 * sin(a * 4 + fy)) * 4) * .35;
    else if (form === 'highland') f = 1.25 - R * 1.35;
    else if (form === 'lagoon') f = .80 - abs(R - .5) * 1.5 - max(0, .22 - R) * 2;
    else if (form === 'bridge') f = max(1 - min(hypot(a - .5, b), hypot(a + .5, b)) * 2.5, .28 - abs(b + .08 * sin(a * 7)) * 3.2 - max(0, abs(a) - .5) * 3);
    else f = .92 - R * 1.12;
    const edge = min(x, y, N - x, N - y); f += n * rough * 1.5 + n2 * rough * .7 - wet; let h = f * 5.2 * high; h = h > 0 ? h * .92 + .35 : h * 1.4; h = min(h, (edge - 3) * .8);
    L.H[y * W + x] = max(HMIN, min(HMAX - 1, Math.round(h)));
  }
  L.settle(); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (L.dry(x, y)) { const i = y * N + x, t = fbm2(x * .16, y * .16, seed + 400, 3); if (r() < rocks * (.4 + 2 * t)) L.rock[i] = 1 + r.int(3); else if (r() < trees * max(0, t - .42) * 7) L.tree[i] = 1 + r.int(3); }
  return L;
}
