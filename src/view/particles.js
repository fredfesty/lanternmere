// Short-lived sparks, smoke, light and debris. Purely visual, so ordinary random numbers are fine. Positions are world units.
import { FX } from '../gfx/renderer.js';
import { trs, sin, cos, exp, lerp, TAU, min, max, floor } from '../core/math.js';
export const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export class Particles {
  constructor() { this.p = []; this.l = []; this.c = []; this.d = []; this.shake = 0; this.max = 2400; }
  clear() { this.p.length = this.l.length = this.c.length = this.d.length = 0; this.shake = 0; }
  add(o) { if (this.p.length >= this.max) return; this.p.push(Object.assign({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 1, s0: 1, s1: 1, w: 1, rot: 0, vr: 0, r: 1, g: 1, b: 1, a: 1, drag: 0, grav: 0, seed: Math.random(), layer: 1, soft: 0, p1: 0, p2: 0, delay: 0, fadeIn: 0 }, o)); }
  light(x, y, z, rad, c, life, air = 1) { if (this.l.length < 60) this.l.push({ x, y, z, rad, r: c[0], g: c[1], b: c[2], life, t: 0, air }); }
  ring(x, y, z, s, c, life = .5) { this.add({ k: FX.RING, x, y, z, s0: s * .2, s1: s, life, r: c[0], g: c[1], b: c[2], ease: 1, flat: 1, p1: .16, soft: -1 }); }
  warp(x, y, z, s, k, life = .5) { if (this.d.length < 24) this.d.push({ x, y, z, s, k, life, t: 0 }); }
  sparks(x, y, z, n, sp, c, up = 1) { for (let i = 0; i < n; i++) { const a = rnd(TAU), v = sp * rnd(.3, 1); this.add({ k: FX.EMBER, x, y, z, vx: cos(a) * v, vy: sin(a) * v, vz: rnd(.4, 1.3) * sp * up, grav: 7, drag: .8, life: rnd(.4, 1.1), s0: rnd(.05, .10), s1: .02, r: c[0], g: c[1], b: c[2], layer: 2 }); } }
  dust(x, y, z, n, s, c = [.55, .47, .36], a = .45) { for (let i = 0; i < n; i++) { const q = rnd(TAU), v = rnd(.3, 1.2) * s; this.add({ k: FX.SMOKE, x: x + cos(q) * s * .3, y: y + sin(q) * s * .3, z: z + rnd(.2) * s, vx: cos(q) * v, vy: sin(q) * v, vz: rnd(.2, .7) * s, drag: 1.6, life: rnd(.8, 1.7), s0: s * rnd(.35, .6), s1: s * rnd(.9, 1.5), rot: rnd(TAU), vr: rnd(-.5, .5), r: c[0], g: c[1], b: c[2], a, soft: .5 }); } }
  fire(x, y, z, s, hot = [1, 1, 1]) { this.add({ k: FX.FIRE, x: x + rnd(-.3, .3) * s, y: y + rnd(-.3, .3) * s, z, vz: rnd(.7, 1.5), life: rnd(.55, 1.05), s0: s * .3, s1: s * rnd(.55, .85), rot: rnd(TAU), vr: rnd(-1, 1), r: hot[0], g: hot[1], b: hot[2], a: .85, p2: 2.0, soft: .3, layer: 2 }); }
  boom(x, y, z, s) {
    this.shake = max(this.shake, min(1, s * .22)); this.add({ k: FX.FLASH, x, y, z: z + .4, s0: s * 3, s1: s * 4.5, life: .20, r: 5, g: 3.6, b: 2.2, layer: 2, soft: -1 }); this.light(x, y, z + 1.6, 6 + s * 5, [26 * s, 13 * s, 5 * s], .7);
    for (let i = 0; i < 5 + s * 5; i++) { const a = rnd(TAU), d = rnd(.8) * s; this.add({ k: FX.FIRE, x: x + cos(a) * d, y: y + sin(a) * d, z: z + rnd(.8) * s, vx: cos(a) * rnd(1.5) * s, vy: sin(a) * rnd(1.5) * s, vz: rnd(.5, 2.4) * s, drag: 1.7, life: rnd(.6, 1.4), s0: s * .5, s1: s * rnd(1.1, 1.9), rot: rnd(TAU), p2: 3.4, soft: .4, delay: rnd(.12), layer: 2 }); }
    this.sparks(x, y, z + .3, 14 + s * 12, 5 + s * 2, [4, 1.7, .5]); this.dust(x, y, z, 7 + s * 5, s * 1.5, [.22, .19, .17], .6); this.ring(x, y, z + .2, 3 + s * 2.4, [2.2, 1.2, .6], .55); this.warp(x, y, z + .5, 3 + s * 2.5, .04, .5);
  }
  chunks(x, y, z, n, s, part = 'rock1', scale = .3) { for (let i = 0; i < n && this.c.length < 60; i++) { const a = rnd(TAU), v = rnd(1.5, 5) * s; this.c.push({ m: part, x, y, z: z + .3, vx: cos(a) * v, vy: sin(a) * v, vz: rnd(3, 8) * s ** .5, rx: rnd(6), ry: rnd(6), rz: rnd(6), ax: rnd(-6, 6), ay: rnd(-6, 6), s: scale * rnd(.35, 1), life: rnd(1.1, 2.1), t: 0 }); } }
  update(dt) {
    const P = this.p; let n = 0; for (let i = 0; i < P.length; i++) { const p = P[i]; if (p.delay > 0) { p.delay -= dt; P[n++] = p; continue; } p.t += dt; if (p.t >= p.life) continue; if (p.drag) { const k = exp(-p.drag * dt); p.vx *= k; p.vy *= k; p.vz *= k; } p.vz -= p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt; P[n++] = p; } P.length = n;
    this.l = this.l.filter(l => (l.t += dt) < l.life); this.d = this.d.filter(d => (d.t += dt) < d.life); this.shake *= exp(-dt * 4.5); for (const c of this.c) { c.t += dt; c.vz -= 11 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.rx += c.ax * dt; c.ry += c.ay * dt; } this.c = this.c.filter(c => c.t < c.life);
  }
  draw(R) {
    for (const p of this.p) { if (p.delay > 0) continue; const t = p.t / p.life, e = p.ease ? 1 - (1 - t) ** 2.6 : t, s = lerp(p.s0, p.s1, e), age = p.k === FX.FIRE || p.k === FX.SMOKE || p.k === FX.RING ? t : 0, f = age ? 1 : 1 - t * t; const a = p.a * f * (p.fadeIn ? min(1, p.t / p.fadeIn) : 1); R.fx(p.layer, p.k, p.x, p.y, p.z, s * p.w, p.bolt ? .55 : s, p.rot, age, p.r, p.g, p.b, a, p.flat ? 1.5 : p.seed, p.p1, p.p2, p.soft); }
    for (const l of this.l) { const k = (1 - l.t / l.life) ** 1.7; R.light(l.x, l.y, l.z, l.rad, l.r * k, l.g * k, l.b * k, l.air); } for (const d of this.d) { const t = d.t / d.life; R.distort(d.x, d.y, d.z, .3 + d.s * (1 - (1 - t) ** 2.5), d.k * (1 - t), 0, 0); }
    for (const c of this.c) R.mesh(c.m, trs(c.x, c.y, c.z, c.rz, c.ry, c.rx, c.s), { seed: .3, fade: c.life - c.t < .3 ? (c.life - c.t) / .3 : 1 });
  }
}
