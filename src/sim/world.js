// The rules of one world. Knows nothing about graphics or sound: it only reports events.
import { Land, makeLand, HMIN } from './land.js';
import { makeRng, hypot, min, max, floor, round, clamp, abs, sqrt } from '../core/math.js';
export const DT = .1;
export const WARD = 21; // seconds per tick; most tiles a settlement can light
export const DISC = []; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (abs(x) + abs(y) < 4) DISC.push([x, y]);
DISC.sort((a, b) => hypot(...a) - hypot(...b));
export const TIERS = [{ need: 1, cap: 12, name: 'Camp' }, { need: 4, cap: 26, name: 'Hut' }, { need: 9, cap: 52, name: 'Homestead' }, { need: 14, cap: 90, name: 'Hall' }, { need: 18, cap: 145, name: 'Lamphouse' }, { need: 21, cap: 230, name: 'Great Lantern' }];
export const POWERS = {
  bloom: { cost: 70, r: 4.2 }, thorns: { cost: 110, r: 2.3 }, moths: { cost: 160, r: 2 }, storm: { cost: 240, r: 3.4 },
  starfall: { cost: 340, r: 3 }, maw: { cost: 420, r: 3.4 }, colossus: { cost: 520, r: 1.2 }, tide: { cost: 760, r: 0 },
};
export const GLOWMAX = 1000;
export const SHAPE = .55; // price of moving one corner by one step
const D8 = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]], K = .20, INF = 30000;

export class World {
  constructor(def) {
    this.def = def; const L = this.L = def.land || makeLand(def), N = this.N = L.N; this.r = makeRng((def.seed || 1) * 7 + 3); this.t = 0; this.n = 0; this.id = 1; this.events = []; this.over = 0; this.winner = -1;
    this.S = []; this.B = []; this.fx = []; this.own = new Int32Array(N * N); this.site = new Uint8Array(N * N); this.thorn = new Uint8Array(N * N); this.thornT = new Float32Array(N * N); this.reach = [new Uint8Array(L.W * L.W), new Uint8Array(L.W * L.W)]; this.q = new Int32Array(N * N); this.byId = new Map();
    this.T = [0, 1].map(i => ({ song: 'hearth', banner: null, glow: def.glow ? def.glow[i] : 90, rate: def.rate ? def.rate[i] : 1, grow: def.grow ? def.grow[i] : 1, income: 0, pop: 0, peak: 0, field: null, fieldK: '', lost: 0, won: 0, cast: 0, shaped: 0 }));
    this.tideT = 0; this.tideUp = 0; this.drown = def.drown || 960; this.drownN = 0; this.wells = []; this.tideBase = 0; this.places(def); this.claims(); this.reaches(); this.count();
  }
  ev(e, x = 0, y = 0, o = null) { this.events.push(o ? Object.assign({ e, x, y }, o) : { e, x, y }); }
  // ---------------------------------------------------------------- setting up
  places(def) { // the two peoples start as far apart as the land allows, on fairly level ground
    const { L, N } = this, c = []; let best = null; for (let y = 3; y < N - 3; y++) for (let x = 3; x < N - 3; x++) if (L.dry(x, y)) { let s = 0; for (const [a, b] of DISC) if (L.dry(x + a, y + b)) s++; if (s >= 14) { let f = 0; for (const [a, b] of DISC) if (L.buildable(x + a, y + b)) f++; c.push([x, y, f]); } }
    if (!c.length) c.push([N >> 1, N >> 1, 0], [(N >> 1) + 5, N >> 1, 0]); let sc = -1; for (let k = 0; k < 4000; k++) { const a = this.r.pick(c), b = this.r.pick(c), d = min(hypot(a[0] - b[0], a[1] - b[1]), N * .62) * 1.4 + a[2] * .55 + b[2] * .55 - abs(a[2] - b[2]) * .7; if (d > sc) { sc = d; best = [a, b]; } }
    this.home = best.map(p => [p[0] + .5, p[1] + .5]); const nb = def.bands || [4, 4], ns = def.folk || [11, 11]; for (let t = 0; t < 2; t++) for (let i = 0; i < nb[t]; i++) { let x = best[t][0], y = best[t][1]; for (let k = 0; k < 30; k++) { const u = best[t][0] + this.r.int(5) - 2, v = best[t][1] + this.r.int(5) - 2; if (L.dry(u, v)) { x = u; y = v; break; } } this.band(t, x + .5, y + .5, ns[t]); }
    for (const p of best) for (const [a, b] of DISC) if (L.inside(p[0] + a, p[1] + b)) L.rock[(p[1] + b) * N + p[0] + a] = 0;
    const nw = def.wells ?? 3; for (let k = 0; k < 600 && this.wells.length < nw; k++) { const p = this.r.pick(c), d0 = hypot(p[0] - best[0][0], p[1] - best[0][1]), d1 = hypot(p[0] - best[1][0], p[1] - best[1][1]); if (min(d0, d1) < 7 || abs(d0 - d1) > 9 + k * .05 || this.wells.some(w => hypot(w.x - p[0], w.y - p[1]) < 8)) continue; L.rock[p[1] * N + p[0]] = 0; L.tree[p[1] * N + p[0]] = 0; this.wells.push({ x: p[0], y: p[1], team: -1, id: this.id++ }); }
  }
  band(team, x, y, n) { const b = { id: this.id++, team, x, y, px: x, py: y, n, path: null, k: 0, goal: null, foe: null, fight: 0, tired: 0, wait: this.r() * .8, ox: this.r() * .5 - .25, oy: this.r() * .5 - .25, a: this.r() * 6.28, moving: 0, burn: 0, born: this.t }; this.B.push(b); this.byId.set(b.id, b); return b; }
  settle(team, x, y, n) { const s = { id: this.id++, team, x, y, h: this.L.level(x, y), pop: n, flats: 1, tier: 0, cap: 12, burn: 0, dim: 0, bloom: 0, cool: 3, siege: 0, born: this.t }; this.S.push(s); this.byId.set(s.id, s); this.L.tree[y * this.N + x] = 0; this.ev('settle', x + .5, y + .5, { team, id: s.id }); this.stale = true; return s; }
  // ---------------------------------------------------------------- who lights which tile
  claims() {
    const { L, N, own, S } = this; own.fill(0); this.stale = false; this.landRev = L.rev; for (const s of S) if (own[s.y * N + s.x] === 0) own[s.y * N + s.x] = s.id;
    for (const s of S) { let f = 0; s.h = L.level(s.x, s.y) ?? s.h; for (const [a, b] of DISC) { const x = s.x + a, y = s.y + b; if (!L.inside(x, y)) continue; const i = y * N + x; if (own[i] && own[i] !== s.id) continue; if (L.level(x, y) === s.h && !L.rock[i] && !(this.thorn[i] && this.thorn[i] !== s.team + 1)) { own[i] = s.id; f++; if (L.tree[i]) { L.tree[i] = 0; } } } const o = s.tier; s.flats = max(1, f); s.tier = 0; while (s.tier < 5 && s.flats >= TIERS[s.tier + 1].need) s.tier++; s.cap = TIERS[s.tier].cap; if (s.tier > o && this.t > 0) this.ev('tier', s.x + .5, s.y + .5, { team: s.team, tier: s.tier, id: s.id }); }
    // how good would every free tile be?
    const { site } = this; site.fill(0); for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) { const i = y * N + x; if (own[i] || !L.buildable(x, y) || this.thorn[i]) continue; const h = L.level(x, y); let f = 0; for (const [a, b] of DISC) { const j = i + b * N + a; if (!own[j] && L.level(x + a, y + b) === h && !L.rock[j]) f++; } site[i] = f; }
    for (const w of this.wells) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) site[(w.y + b) * N + w.x + a] = 0; for (const s of S) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) site[(s.y + b) * N + s.x + a] = 0;
  }
  reaches() { const W = this.L.W; for (let t = 0; t < 2; t++) { const R = this.reach[t]; R.fill(0); const put = (x, y, r) => { const r2 = r * r; for (let j = max(0, floor(y - r)); j <= min(W - 1, y + r); j++) for (let i = max(0, floor(x - r)); i <= min(W - 1, x + r); i++) { const d = (i - x) ** 2 + (j - y) ** 2; if (d <= r2) R[j * W + i] = max(R[j * W + i], round(255 * min(1, (r - sqrt(d)) / 2 + .35))); } }; for (const s of this.S) if (s.team === t) put(s.x + .5, s.y + .5, 6.5 + s.tier * .7); for (const b of this.B) if (b.team === t) put(b.x, b.y, 4.2); } }
  can(team, x, y) { return this.reach[team][y * this.L.W + x] > 0; }
  // ---------------------------------------------------------------- divine deeds
  // one step up (+1) or down (-1) at a corner. Returns the number of corners moved, or a reason for refusing.
  shape(team, x, y, d) {
    const L = this.L, T = this.T[team]; if (!L.free(x, y)) return 'edge'; if (!this.can(team, x, y)) return 'far'; if (T.glow < SHAPE) return 'glow'; for (const [a, b] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) { const i = (y + b) * this.N + x + a; if (this.thorn[i] && this.thorn[i] !== team + 1) return 'thorns'; }
    const log = L.shift(x, y, d); if (!log) return 'edge'; const n = log.length / 2, c = n * SHAPE; if (c > T.glow) { L.undo(log); return 'glow'; } T.glow -= c; T.shaped += n; L.commit(log); this.ev('shape', x, y, { team, d, n }); return n;
  }
  cast(team, k, x, y) {
    const P = POWERS[k], T = this.T[team], { L, N } = this; if (!P || this.over) return 'no'; if (T.glow < P.cost) return 'glow'; const tx = floor(x), ty = floor(y); if (k !== 'tide' && !L.inside(tx, ty)) return 'edge';
    if (k === 'bloom' && !this.can(team, round(x), round(y))) return 'far'; if (k === 'tide' && this.tideT > 0) return 'busy'; if (k === 'colossus' && (!L.dry(tx, ty) || !this.can(team, round(x), round(y)))) return 'far';
    T.glow -= P.cost; T.cast++; this.ev('cast', x, y, { team, k });
    if (k === 'bloom') { for (const s of this.S) if (s.team === team && hypot(s.x + .5 - x, s.y + .5 - y) <= P.r) { s.bloom = 24; s.burn = 0; s.dim = 0; } for (const b of this.B) if (b.team === team && hypot(b.x - x, b.y - y) <= P.r) b.n += 3 + b.n * .25; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const u = tx + i, v = ty + j, q = v * N + u; if (!L.inside(u, v) || hypot(i, j) > P.r) continue; L.char[q] = 0; if (this.thorn[q] && this.thorn[q] !== team + 1) { this.thorn[q] = 0; this.thornRev = (this.thornRev || 0) + 1; } if (L.dry(u, v) && !this.own[q] && !L.rock[q] && !L.tree[q] && this.r() < .22) L.tree[q] = 1 + this.r.int(3); } this.stale = true; }
    else if (k === 'thorns') { for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const u = tx + i, v = ty + j, q = v * N + u; if (L.inside(u, v) && hypot(i, j) <= P.r && L.dry(u, v)) { this.thorn[q] = team + 1; this.thornT[q] = 85 + this.r() * 8; } } this.thornRev = (this.thornRev || 0) + 1; this.stale = true; }
    else if (k === 'moths') this.fx.push({ k, team, x, y, t: 0, id: this.id++, hops: 5, to: 0, seen: [] });
    else if (k === 'storm') this.fx.push({ k, team, x, y, t: 0, id: this.id++, next: 1.4, dx: 0, dy: 0 });
    else if (k === 'starfall') this.fx.push({ k, team, x, y, t: 0, id: this.id++ });
    else if (k === 'maw') this.fx.push({ k, team, x, y, t: 0, id: this.id++, next: 1.2 });
    else if (k === 'colossus') this.fx.push({ k, team, x, y, px: x, py: y, t: 0, id: this.id++, hp: 300, a: 0, stomp: 0, walk: 0 });
    else if (k === 'tide') { this.tideT = .01; this.tideBy = team; }
    return 'ok';
  }
  sing(team, song, banner) { const T = this.T[team]; if (banner) { T.banner = [banner[0], banner[1]]; T.fieldK = ''; } if (T.song !== song || banner) { T.song = song; for (const b of this.B) if (b.team === team) { b.path = null; b.goal = null; b.wait = this.r() * .4; } this.ev('song', banner ? banner[0] : 0, banner ? banner[1] : 0, { team, song }); } }
  // ---------------------------------------------------------------- finding the way
  pass(team, i, x, y) { return this.L.dry(x, y) && !(this.thorn[i] && this.thorn[i] !== team + 1); }
  flood(team, src) { const { N, q } = this, D = new Int16Array(N * N).fill(INF); let a = 0, b = 0; for (const i of src) if (D[i] === INF) { D[i] = 0; q[b++] = i; } while (a < b) { const i = q[a++], x = i % N, y = (i - x) / N, d = D[i] + 1; for (const [u, v] of D8) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; const j = Y * N + X; if (D[j] <= d || !this.pass(team, j, X, Y)) continue; if (u && v && !this.L.dry(x + u, y) && !this.L.dry(x, y + v)) continue; D[j] = d; q[b++] = j; } } return D; }
  field(team) { const T = this.T[team], k = T.song + (T.song === 'road' ? T.banner : floor(this.t / 1.2)) + '/' + this.L.rev + '/' + (this.thornRev || 0); if (T.fieldK === k) return T.field; if (T.fieldAt && this.t - T.fieldAt < .5) return T.field || (T.field = this.flood(team, [])); T.fieldAt = this.t; T.fieldK = k; const N = this.N, src = []; if (T.song === 'road' && T.banner) src.push(floor(T.banner[1]) * N + floor(T.banner[0])); else { for (const s of this.S) if (s.team !== team) src.push(s.y * N + s.x); for (const b of this.B) if (b.team !== team && this.L.inside(floor(b.x), floor(b.y)) && this.L.dry(floor(b.x), floor(b.y))) src.push(floor(b.y) * N + floor(b.x)); } return T.field = this.flood(team, src); }
  // best free place to live, weighing size against distance; falls back to a home with room to spare
  seek(b) {
    const { N, q, site, L } = this, sx = floor(b.x), sy = floor(b.y), s0 = sy * N + sx; if (!L.inside(sx, sy)) return null; const D = this.par || (this.par = new Int32Array(N * N)), G = this.gen || (this.gen = new Int16Array(N * N)); D.fill(-1); D[s0] = s0; G[s0] = 0; let a = 0, e = 0, best = -1, bs = .0, home = -1, hs = -1e9; q[e++] = s0; const taken = this.taken;
    while (a < e) { const i = q[a++], x = i % N, y = (i - x) / N, g = G[i]; if (g > 34) break; if (site[i] && !(taken.has(i) && taken.get(i) !== b.id)) { let near = 0; for (const [j, id] of taken) if (id !== b.id) { const jx = j % N, jy = (j - jx) / N; if (abs(jx - x) < 3 && abs(jy - y) < 3) { near = 1; break; } } const v = site[i] * (near ? .35 : 1) - g * .42 + 3; if (v > bs) { bs = v; best = i; } } const o = this.own[i]; if (o) { const s = this.byId.get(o); if (s && s.team === b.team && s.x === x && s.y === y) { const v = s.cap * 1.05 - s.pop - g * 1.5; if (s.pop + b.n < s.cap * 1.15 && v > hs) { hs = v; home = i; } } }
      for (const [u, v] of D8) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; const j = Y * N + X; if (D[j] >= 0 || !this.pass(b.team, j, X, Y) || (u && v && !L.dry(x + u, y) && !L.dry(x, y + v))) continue; D[j] = i; G[j] = g + 1; q[e++] = j; } }
    const g = best >= 0 ? best : home; if (g < 0) return null; const path = []; for (let i = g; i !== s0; i = D[i]) path.push(i); path.reverse(); return { goal: g, path, site: best >= 0 };
  }
  // ---------------------------------------------------------------- one tick
  step() {
    if (this.over) this.over += DT; const { L, N, S, B, T } = this; this.t += DT; this.n++; if (this.stale || (this.landRev !== L.rev && this.n % 3 === 0) || this.n % 40 === 0) this.claims(); if (this.n % 5 === 0) this.reaches();
    this.taken = new Map(); for (const b of B) if (b.goal !== null && b.site) this.taken.set(b.goal, b.id);
    // --- settlements
    for (const s of S) {
      const t = T[s.team]; if (L.level(s.x, s.y) === null || s.h <= L.sea || s.pop < 1) { s.dead = 1; if (s.pop >= 2 && !s.razed) { const b = this.band(s.team, s.x + .5, s.y + .5, s.pop * .75); b.wait = 0; } this.ev('ruin', s.x + .5, s.y + .5, { team: s.team, tier: s.tier, wet: s.h <= L.sea ? 1 : 0 }); this.stale = true; continue; }
      const q = s.y * N + s.x; if (s.siege > 0) s.siege -= DT; if (s.cool > 0) s.cool -= DT; if (s.bloom > 0) s.bloom -= DT; if (s.dim > 0) s.dim -= DT;
      if (s.burn > 0) { s.burn -= DT; s.pop -= (.7 + s.pop * .055) * DT; } if (this.thorn[q] && this.thorn[q] !== s.team + 1) s.pop -= (.3 + s.pop * .02) * DT;
      else if (s.siege <= 0 && s.burn <= 0 && s.dim <= 0) { const g = .034 * t.grow * (s.bloom > 0 ? 3.2 : 1); if (s.pop < s.cap) s.pop = min(s.cap, s.pop + (s.pop * g * (1 - s.pop / (s.cap * 1.06)) + .10) * DT); else s.pop -= (s.pop - s.cap) * .04 * DT; }
      // a full house sends people out
      const go = t.song === 'hearth' ? s.pop >= min(s.cap * .88, 34) && this.freeSite : s.pop >= s.cap * .68; if (go && s.cool <= 0 && s.siege <= 0 && s.pop > 9 && B.length < 260) { const n = t.song === 'hearth' ? min(s.pop * .42, 24) : s.pop * .55; s.pop -= n; s.cool = t.song === 'hearth' ? 9 : 7; const b = this.band(s.team, s.x + .5, s.y + .5, n); b.wait = 0; this.ev('leave', s.x + .5, s.y + .5, { team: s.team }); }
    }
    if (this.n % 10 === 0) { let f = 0; for (const v of this.site) if (v > f) f = v; this.freeSite = f >= 3; }
    // --- bands
    for (const b of B) this.walk(b); this.fights(); this.meet();
    for (const b of B) if (b.n < 1 && !b.dead) { b.dead = 1; this.ev('fall', b.x, b.y, { team: b.team, why: b.why || 'war' }); }
    this.effects(); this.sweep(S); this.sweep(B); this.sweep(this.fx);
    if (this.n % 10 === 0) this.count(); for (const t of T) t.glow = min(GLOWMAX, t.glow + t.income * DT);
    // --- the sea
    if (this.tideT > 0) { const a = this.tideT; this.tideT += DT; if (a < 4 && this.tideT >= 4) { L.sea++; this.ev('sea', 0, 0, { d: 1 }); L.rev++; } if (this.tideT >= 26) { L.sea--; this.tideT = 0; this.ev('sea', 0, 0, { d: -1 }); L.rev++; } }
    if (this.t > this.drown + this.drownN * 60 && this.drownN < 7 && !this.over) { if (this.drownN === 0) this.ev('drown'); this.drownN++; L.sea++; L.rev++; this.ev('sea', 0, 0, { d: 1, last: 1 }); }
    // --- brambles wither
    if (this.n % 10 === 0) { let ch = 0; for (let i = 0; i < N * N; i++) if (this.thorn[i] && (this.thornT[i] -= 1) <= 0) { this.thorn[i] = 0; ch = 1; } if (ch) { this.thornRev = (this.thornRev || 0) + 1; this.stale = true; } for (let i = 0; i < N * N; i++) if (L.char[i] > 0) L.char[i] = max(0, L.char[i] - .008); }
    // --- the end
    if (!this.over && this.t > 1) { const a = this.alive(0), b = this.alive(1); if (!a || !b) { this.winner = a ? 0 : 1; this.over = DT; this.ev('end', 0, 0, { winner: this.winner }); } }
  }
  alive(t) { return this.S.some(s => s.team === t) || this.B.some(b => b.team === t); }
  sweep(A) { let k = 0; for (let i = 0; i < A.length; i++) if (!A[i].dead) A[k++] = A[i]; else this.byId.delete(A[i].id); A.length = k; }
  count() {
    for (const t of this.T) { t.pop = 0; t.homes = 0; t.bands = 0; t.income = 1.1; } for (const s of this.S) { const t = this.T[s.team]; t.pop += s.pop; t.homes++; if (s.dim <= 0) t.income += s.pop * .0105 * (s.bloom > 0 ? 1.5 : 1); } for (const b of this.B) { this.T[b.team].pop += b.n; this.T[b.team].bands++; }
    for (const w of this.wells) { let bd = 5.2, tm = -1; if (this.L.dry(w.x, w.y)) for (const s of this.S) { const d = hypot(s.x - w.x, s.y - w.y) - s.tier * .15; if (d < bd) { bd = d; tm = s.team; } } if (tm !== w.team) { w.team = tm; this.ev('well', w.x + .5, w.y + .5, { team: tm }); } if (tm >= 0) this.T[tm].income += 1.1; } for (const t of this.T) { t.income *= t.rate; t.peak = max(t.peak, t.pop); }
  }
  walk(b) {
    const { L, N } = this, T = this.T[b.team]; b.px = b.x; b.py = b.y; b.moving = 0; const cx = clamp(floor(b.x), 0, N - 1), cy = clamp(floor(b.y), 0, N - 1), ci = cy * N + cx; if (b.burn > 0) { b.burn -= DT; b.n -= (.5 + b.n * .05) * DT; }
    if (!L.dry(cx, cy)) { b.wet = 1; b.why = 'sea'; b.n -= (1.2 + b.n * .16) * DT; b.path = null; b.goal = null; let bd = 99, gx = 0, gy = 0; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) if (L.dry(cx + i, cy + j)) { const d = hypot(i, j); if (d < bd) { bd = d; gx = cx + i + .5; gy = cy + j + .5; } } if (bd < 99) this.go(b, gx, gy, .6); return; } b.wet = 0; b.why = '';
    let sp = 1.25; if (this.thorn[ci] && this.thorn[ci] !== b.team + 1) { sp *= .22; b.n -= (.8 + b.n * .05) * DT; b.why = 'thorns'; } if (b.pull) { sp *= .4; b.pull = 0; }
    if (b.fight > 0) { b.fight -= DT; return; } if (b.wait > 0) { b.wait -= DT; return; }
    if (T.song === 'hearth') {
      if (!b.path) { const p = this.seek(b); if (p) { b.path = p.path; b.k = 0; b.goal = p.goal; b.site = p.site; b.tired = 0; } else { b.tired += .5; b.wait = .2; b.n -= b.n * .004; const c = D8.filter(([u, v]) => this.pass(b.team, (cy + v) * N + cx + u, cx + u, cy + v)); if (c.length) { const [u, v] = this.r.pick(c); b.path = [(cy + v) * N + cx + u]; b.k = 0; b.goal = null; b.site = false; } else b.wait = 1; return; } }
      if (b.k >= b.path.length) { // arrived
        const g = b.goal; b.path = null; b.goal = null; if (g === null) return; const gx = g % N, gy = (g - gx) / N, o = this.own[g], s = o && this.byId.get(o); if (s && s.team === b.team && s.x === gx && s.y === gy) { if (s.pop + b.n <= s.cap * 1.3) { s.pop += b.n; b.dead = 1; this.ev('join', b.x, b.y, { team: b.team }); } else b.wait = .5; return; } if (this.site[g] && !this.S.some(q => abs(q.x - gx) < 2 && abs(q.y - gy) < 2)) { this.settle(b.team, gx, gy, b.n); b.dead = 1; this.claims(); } return;
      }
      const g = b.path[b.k], x = g % N, y = (g - x) / N; if (!this.pass(b.team, g, x, y)) { b.path = null; b.goal = null; return; } if (this.go(b, x + .5 + b.ox, y + .5 + b.oy, sp)) { b.k++; if (b.site && b.goal !== null && !this.site[b.goal]) { b.path = null; b.goal = null; } } return;
    }
    if (T.song === 'road' && !T.banner) return; const F = this.field(b.team), here = F[ci]; if (T.song === 'road' && here <= 1) { const [x, y] = T.banner; if (hypot(b.x - x, b.y - y) > .7) this.go(b, x + b.ox * 2, y + b.oy * 2, sp); return; } if (here === 0) { b.nx = null; return; }
    if (b.nx === null || b.nx === undefined || b.ni !== ci && hypot(b.nx - b.x, b.ny - b.y) < .3) { let bd = here, g = -1; const o = this.r.int(8); for (let k = 0; k < 8; k++) { const [u, v] = D8[(k + o) % 8], x = cx + u, y = cy + v; if (x < 0 || y < 0 || x >= N || y >= N) continue; const j = y * N + x; if (F[j] < bd && !(u && v && !L.dry(cx + u, cy) && !L.dry(cx, cy + v))) { bd = F[j]; g = j; } } if (g < 0) { b.wait = .6; b.nx = null; if (here >= INF) b.stuck = 1; return; } b.stuck = 0; const x = g % N; b.nx = x + .5 + b.ox; b.ny = (g - x) / N + .5 + b.oy; b.ni = ci; }
    if (this.go(b, b.nx, b.ny, sp * 1.08)) b.nx = null;
  }
  go(b, x, y, sp) { const dx = x - b.x, dy = y - b.y, d = hypot(dx, dy), s = sp * DT; if (d <= s) { b.x = x; b.y = y; return true; } b.a = Math.atan2(dy, dx); b.x += dx / d * s; b.y += dy / d * s; b.moving = 1; return false; }
  fights() {
    const A = this.B.filter(b => !b.dead && b.team === 0), E = this.B.filter(b => !b.dead && b.team === 1), hit = new Map(), hurt = (o, d) => hit.set(o, (hit.get(o) || 0) + d); for (const a of A) for (const e of E) { const dx = a.x - e.x, dy = a.y - e.y; if (dx > .85 || dx < -.85 || dy > .85 || dy < -.85) continue; if (!a.fight || a.fight < .05) this.ev('clash', (a.x + e.x) / 2, (a.y + e.y) / 2); a.fight = e.fight = .3; a.a = Math.atan2(-dy, -dx); e.a = Math.atan2(dy, dx); hurt(a, K * e.n + .3); hurt(e, K * a.n + .3); }
    for (const s of this.S) { let sum = 0; const L = []; for (const b of s.team ? A : E) { if (this.T[b.team].song === 'hearth' || b.dead) continue; const dx = b.x - s.x - .5, dy = b.y - s.y - .5; if (dx * dx + dy * dy < 1.15) { sum += b.n; L.push(b); } } if (!L.length) { s.foes = 0; continue; } if (s.siege <= 0) this.ev('siege', s.x + .5, s.y + .5, { team: s.team }); s.siege = .5; s.foes = L; const pw = K * (s.pop * (1 + .13 * s.tier) + 2); for (const b of L) { b.fight = .3; b.a = Math.atan2(s.y + .5 - b.y, s.x + .5 - b.x); hurt(b, pw * b.n / sum); } s.pop -= (K * sum + .3) * DT; if (s.pop <= 0) { L.sort((p, q) => q.n - p.n); const b = L.find(q => q.n - (hit.get(q) || 0) * DT > 1); if (b) { const was = s.team; s.team = b.team; s.pop = max(2, b.n * .9); s.burn = 0; s.dim = 0; s.bloom = 0; s.siege = 0; s.cool = 6; b.dead = 1; this.T[b.team].won++; this.T[was].lost++; this.stale = true; this.ev('taken', s.x + .5, s.y + .5, { team: s.team, tier: s.tier, id: s.id }); } else s.pop = 1.01; } }
    for (const [o, d] of hit) { o.n -= d * DT; o.why = 'war'; }
  }
  meet() { // on the road, bands that meet walk on as one
    for (let t = 0; t < 2; t++) { if (this.T[t].song !== 'road') continue; const G = new Map(); for (const b of this.B) { if (b.dead || b.team !== t || b.wet || this.t - b.born < 1.5) continue; const k = floor(b.y) * this.N + floor(b.x), o = G.get(k); if (!o) G.set(k, b); else { const [p, q] = o.n >= b.n ? [o, b] : [b, o]; p.n = min(999, p.n + q.n); q.dead = 1; G.set(k, p); this.ev('merge', p.x, p.y, { team: t, n: p.n }); } } }
  }
  // the place where a team hurts most: used by drifting storms, moths and the rival
  crowd(team, x, y, rad = 99) { let b = null, s = -1; for (const q of this.S) if (q.team === team) { const d = hypot(q.x - x, q.y - y); if (d > rad) continue; const v = (q.pop + 12) / (6 + d); if (v > s) { s = v; b = q; } } return b; }
  effects() {
    const { L, N } = this; for (const f of this.fx) {
      f.t += DT; const foe = 1 - f.team; switch (f.k) {
        case 'storm': { const g = this.crowd(foe, f.x, f.y, 30); if (g) { const d = hypot(g.x + .5 - f.x, g.y + .5 - f.y) || 1; f.dx += ((g.x + .5 - f.x) / d - f.dx) * .04; f.dy += ((g.y + .5 - f.y) / d - f.dy) * .04; if (d > .8) { f.x += f.dx * .75 * DT; f.y += f.dy * .75 * DT; } } f.next -= DT; if (f.next <= 0 && f.t < 25) { f.next = .75 + this.r() * .8; const C = []; for (const s of this.S) if (hypot(s.x + .5 - f.x, s.y + .5 - f.y) < 3.4) C.push(s, ...(s.team === foe ? [s, s] : [])); for (const b of this.B) if (hypot(b.x - f.x, b.y - f.y) < 3.4) C.push(b, ...(b.team === foe ? [b] : [])); if (C.length && this.r() < .8) { const o = this.r.pick(C), h = o.cap ? .5 : 0; if (o.cap) { o.burn = max(o.burn, 6.5); o.pop -= 5; } else { o.n = o.n * .72 - 4; o.why = 'bolt'; } this.ev('bolt', o.x + h, o.y + h, { hit: 1 }); } else { const x = f.x + (this.r() - .5) * 6, y = f.y + (this.r() - .5) * 6, i = floor(y) * N + floor(x); if (L.inside(floor(x), floor(y))) { L.char[i] = min(1, L.char[i] + .6); if (L.tree[i]) { L.tree[i] = 0; } if (this.thorn[i]) { this.thorn[i] = 0; this.thornRev = (this.thornRev || 0) + 1; } } this.ev('bolt', x, y, { hit: 0 }); } } if (f.t > 27) f.dead = 1; break; }
        case 'moths': { let g = f.to && this.byId.get(f.to); if (!g || g.dead || g.team !== foe) { g = null; let bd = f.hops === 5 ? 60 : 16; for (const s of this.S) if (s.team === foe && s.dim < 4 && !f.seen.includes(s.id)) { const d = hypot(s.x + .5 - f.x, s.y + .5 - f.y); if (d < bd) { bd = d; g = s; } } f.to = g ? g.id : 0; } if (!g || f.t > 60) { f.gone = (f.gone || 0) + DT; if (f.gone > 1.5) f.dead = 1; break; } if (f.stay > 0) { f.stay -= DT; if (f.stay <= 0) { f.to = 0; if (--f.hops <= 0) { f.dead = 1; } } break; } const dx = g.x + .5 - f.x, dy = g.y + .5 - f.y, d = hypot(dx, dy); if (d < .4) { g.dim = 30; f.seen.push(g.id); f.stay = 1.6; this.ev('dim', g.x + .5, g.y + .5, { id: g.id, team: foe }); } else { f.x += dx / d * 3 * DT; f.y += dy / d * 3 * DT; } break; }
        case 'starfall': if (f.t >= 2.4) { f.dead = 1; this.ev('impact', f.x, f.y); this.crater(f.x, f.y); } break;
        case 'maw': { const R = 3.4; for (const b of this.B) { const dx = f.x - b.x, dy = f.y - b.y, d = hypot(dx, dy); if (d < R + 1 && d > .1) { b.x += dx / d * .5 * DT; b.y += dy / d * .5 * DT; b.pull = 1; if (d < 1.4) { b.n -= (3 + b.n * .3) * DT; b.why = 'maw'; } } } f.next -= DT; if (f.next <= 0 && f.t < 10.5) { f.next = 1.15; f.n = (f.n || 0) + 1; const all = []; const r = min(R, 1.2 + f.n * .42); for (let y = floor(f.y - R); y <= f.y + R + 1; y++) for (let x = floor(f.x - R); x <= f.x + R + 1; x++) if (hypot(x - f.x, y - f.y) <= r && L.free(x, y) && L.h(x, y) > L.sea - 2) { const g = L.shift(x, y, -1); if (g) all.push(...g); } if (all.length) L.commit(all); this.ev('suck', f.x, f.y); } if (f.t > 12) f.dead = 1; break; }
        case 'colossus': { f.px = f.x; f.py = f.y; f.walk = 0; if (f.t < 2.6) break; if (f.hp <= 0 || f.t > 80) { f.dead = 1; this.ev('crumble', f.x, f.y, { team: f.team }); const x = round(f.x), y = round(f.y); for (let k = 0; k < 2; k++) { const g = L.shift(x, y, 1); if (g) L.commit(g); } const i = floor(f.y) * N + floor(f.x); break; }
          let g = null, bd = 1e9; for (const s of this.S) if (s.team === foe) { const d = hypot(s.x + .5 - f.x, s.y + .5 - f.y) - s.tier * .5; if (d < bd) { bd = d; g = [s.x + .5, s.y + .5]; } } if (!g) for (const b of this.B) if (b.team === foe) { const d = hypot(b.x - f.x, b.y - f.y); if (d < bd) { bd = d; g = [b.x, b.y]; } } f.stomp -= DT; for (const b of this.B) if (b.team === foe && hypot(b.x - f.x, b.y - f.y) < 1.4) { f.hp -= b.n * .10 * DT; b.fight = max(b.fight, .2); } for (const s of this.S) if (s.team === foe && hypot(s.x + .5 - f.x, s.y + .5 - f.y) < 1.7) f.hp -= (3 + s.pop * .08) * DT; if (!g) break; const dx = g[0] - f.x, dy = g[1] - f.y, d = hypot(dx, dy); f.a = Math.atan2(dy, dx); if (d > .95) { f.x += dx / d * .72 * DT; f.y += dy / d * .72 * DT; f.walk = 1; } else if (f.stomp <= 0) { f.stomp = 1.9; f.slam = f.t; this.ev('stomp', g[0], g[1]); for (const s of this.S) if (s.team === foe && hypot(s.x + .5 - g[0], s.y + .5 - g[1]) < 1.2) { s.pop -= 34; s.siege = 1; if (s.pop < 1) { s.razed = 1; s.pop = 0; } } for (const b of this.B) if (b.team === foe && hypot(b.x - g[0], b.y - g[1]) < 1.5) { b.n -= 14 + b.n * .15; b.why = 'stomp'; } } break; }
      }
    }
  }
  crater(x, y) { const { L, N } = this, all = [], cx = round(x), cy = round(y); for (let k = 0; k < 3; k++) for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const d = hypot(cx + i - x, cy + j - y); if (d <= 2.9 - k * .85) { const g = L.shift(cx + i, cy + j, -1); if (g) all.push(...g); } } L.commit(all); for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const u = floor(x) + i, v = floor(y) + j; if (!L.inside(u, v)) continue; const d = hypot(u + .5 - x, v + .5 - y), q = v * N + u; if (d < 4.6) { L.char[q] = max(L.char[q], min(1, 1.5 - d * .3)); if (d < 4) L.tree[q] = 0; if (this.thorn[q]) this.thorn[q] = 0; } } this.thornRev = (this.thornRev || 0) + 1; for (const s of this.S) { const d = hypot(s.x + .5 - x, s.y + .5 - y); if (d < 2) { s.pop *= .12; s.razed = 1; s.pop = 0; } else if (d < 4.4) { s.burn = 8; s.pop *= .75; } } for (const b of this.B) { const d = hypot(b.x - x, b.y - y); if (d < 2) { b.n = 0; b.why = 'star'; } else if (d < 4) { b.n *= .6; b.burn = 5; } } }
}
