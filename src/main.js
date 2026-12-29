import { caps, canvas } from './gfx/gl.js';
import { Renderer, FX, QUALITY } from './gfx/renderer.js';
import { inflate, unpack } from './gfx/assets.js';
import { World, DT } from './sim/world.js';
import { Mind } from './sim/rival.js';
import { WORLDS, REACHES, setup, PLAYERS } from './sim/worlds.js';
import { Scene } from './view/scene.js';
import { mood } from './view/moods.js';
const Q = new URLSearchParams(location.search);
const fail = m => { const e = document.getElementById('err'); e.style.display = 'block'; e.textContent = m; window.__err = m; };
addEventListener('error', e => fail(e.message + '\n' + (e.error && e.error.stack || ''))); addEventListener('unhandledrejection', e => fail(String(e.reason && e.reason.stack || e.reason)));
let R, S, w;
async function boot() { const meshes = unpack(await inflate(document.getElementById('assets').textContent)); R = new Renderer({ quality: Q.get('q') || 'high' }); await R.init(meshes, async () => { await new Promise(r => setTimeout(r, 0)); }); R.resize(innerWidth, innerHeight); S = new Scene(R); window.__ready = true; }
window.LM = { get R() { return R; }, get S() { return S; }, get w() { return w; },
  view({ name, el = .5, az = .9, zoom = 1, biome = 'meadow', tod = .1, hero = 0 }) { const m = R.meshes[name]; if (!m) return 'missing'; const b = m.bb, c = [0, 1, 2].map(i => (b[i] + b[i + 3]) / 2), r = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2, d = r * 3.3 / zoom, E = mood(biome, tod); R.reset = true; for (let k = 0; k < 6; k++) { R.begin(); R.mesh(name, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], { hero }); R.render({ eye: [c[0] + Math.cos(el) * Math.cos(az) * d, c[1] + Math.cos(el) * Math.sin(az) * d, c[2] + Math.sin(el) * d], at: c, up: [0, 0, 1], fov: .62 }, Object.assign(E, { land: null, tm0: [1, .5, .13], tm1: [.05, .7, .85], focus: c, shX: r * 1.6, shY: r * 1.6, shZ: r * 1.6, far: d + r * 6, wz: -99, fog: [0, 0, 1, 0] }), 5 + k * .016, .016); } return m.count / 3 + ' tris'; },
  // simulate a world for some seconds with two minds, then draw it
  run(i, sec, o = {}) { const def = setup(i - 1, o.def); w = new World(def); const a = new Mind(w, 0, { ...PLAYERS.sharp, powers: o.quiet ? [] : def.powers }), b = new Mind(w, 1, o.quiet ? { ...def.rival, powers: [] } : def.rival); while (w.t < sec && !w.over) { a.step(DT); b.step(DT); w.step(); w.events.length = 0; } S.setWorld(w, REACHES[def.reach].biome, o.tod ?? .1); S.minds = [a, b]; const t = w.S.filter(s => s.team === (o.team || 0)).sort((p, q) => q.pop - p.pop)[0] || { x: 20, y: 20 }; S.look({ x: t.x * 2 + 1, y: t.y * 2 + 1, dist: o.dist || 34, yaw: o.yaw ?? -.9, pitch: o.pitch ?? .85 }); if (o.all) S.look({ x: w.N, y: w.N }); return w.T.map(t => [t.homes, t.pop | 0, t.song]).join(' | '); },
  draw(n = 6, dt = .05, live = false) { for (let k = 0; k < n; k++) { if (live) { for (const m of S.minds) m.step(DT); w.step(); S.events(w.events); w.events.length = 0; } S.frame(dt); } return 1; } };
boot();
