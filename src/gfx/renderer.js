// Deferred HDR renderer: shadows, occlusion, volumetric light, hundreds of point lights, temporal anti-aliasing, bloom.
import { gl, canvas, caps, Program, programs, tex, freeTex, fbo, freeFbo, target, tri, blend } from './gl.js';
import * as G from './shaders_gen.js';
import * as S from './shaders.js';
import * as NA from './nature.js';
import { m4, perspective, ortho, lookAt, mul4, inv4, hypot, min, max, floor, clamp, PI } from '../core/math.js';

const IN = 20, FXN = 16;
export const FX = { GLOW: 0, SPARK: 1, FIRE: 2, SMOKE: 3, RING: 4, FLASH: 5, ORB: 6, NEEDLE: 7, BOLT: 8, WAVE: 9, HELIX: 10, RICO: 11, FLAME: 12, EXHAUST: 13, PLASMA: 14, CHARGE: 15, ARC: 16, SHIELD: 17, MOTE: 18, BEAM: 19, AIM: 20, HALO: 21, EMBER: 22, RETICLE: 23, BUBBLE: 24 };
export const QUALITY = {
  ultra: { scale: 1, fog: 24, shadow: 3072, ao: 1, det: 1024, fire: 2048, tuft: 230, ssr: 1, res: 10 },
  high: { scale: 0.9, fog: 16, shadow: 2048, ao: 1, det: 1024, fire: 2048, tuft: 170, ssr: 1, res: 8 },
  medium: { scale: 0.72, fog: 12, shadow: 1536, ao: 1, det: 512, fire: 1024, tuft: 110, ssr: 0, res: 8 },
  low: { scale: 0.55, fog: 8, shadow: 1024, ao: 0, det: 512, fire: 1024, tuft: 0, ssr: 0, res: 6 },
};

export class Renderer {
  constructor({ quality = 'ultra' } = {}) {
    this.canvas = canvas; this.q = Object.assign({}, QUALITY[quality]); this.quality = quality; this.meshes = {}; this.lists = new Map(); this.frame = 0; this.stats = { gpu: 0 };
    this.fxA = [new Float32Array(FXN * 4096), new Float32Array(FXN * 2048), new Float32Array(FXN * 4096)]; this.fxN = [0, 0, 0]; this.lA = new Float32Array(8 * 256); this.lN = 0; this.dA = new Float32Array(8 * 64); this.dN = 0;
    this.V = m4(); this.P = m4(); this.PJ = m4(); this.VP = m4(); this.VPn = m4(); this.PVP = m4(); this.IVP = m4(); this.IVPn = m4(); this.SV = m4(); this.SP = m4(); this.SVP = m4(); this.reset = true; this.dyn = 1;
    const P = this.p = {};
    P.detH = new Program('detailH', G.DETAIL_H); P.detN = new Program('detailN', G.DETAIL_N); P.env = new Program('env', G.ENV); P.fire = new Program('fire', G.FIRE); P.noise = new Program('noise', G.NOISETEX);
    P.gbuf = new Program('gbuffer', S.GBUF_FS, S.GBUF_VS); P.shadow = new Program('shadow', S.SHADOW_FS, S.SHADOW_VS); P.ao = new Program('ao', S.AO_FS); P.aob = new Program('aoblur', S.AOBLUR_FS); P.fog = new Program('fog', S.FOG_FS, undefined, `#define STEPS ${this.q.fog}\n`); P.fogup = new Program('fogup', S.FOGUP_FS);
    P.light = new Program('light', S.LIGHT_FS); P.pl = new Program('points', S.PL_FS, S.PL_VS); P.taa = new Program('taa', S.TAA_FS); P.fx = new Program('fx', S.FX_FS, S.FX_VS); P.dist = new Program('distort', S.DIST_FS, S.DIST_VS); P.down = new Program('down', S.DOWN_FS); P.up = new Program('up', S.UP_FS); P.final = new Program('final', S.FINAL_FS); P.copy = new Program('copy', S.COPY_FS); P.cau = new Program('caustic', S.CAUSTIC_FS);
    P.land = new Program('land', NA.LAND_FS, NA.LAND_VS); P.landS = new Program('landshadow', NA.LAND_SH_FS, NA.LAND_SH_VS); P.tuft = new Program('tuft', NA.TUFT_FS, NA.TUFT_VS); P.water = new Program('water', NA.WATER_FS);
  }
  async init(assets, tick = () => { }) {
    this.loadMeshes(assets); await tick(0.15);
    for (let i = 0; i < programs.length; i++) { let n = 0; while (!programs[i].done() && n++ < 2000) await tick(0.15 + 0.45 * i / programs.length, true); programs[i].finish(); }
    await tick(0.6); gl.disable(gl.DITHER); this.makeTextures(); await tick(0.9); this.makeBuffers(); this.setShadow(this.q.shadow);
  }
  // ---------------------------------------------------------------- resources
  loadMeshes(list) {
    let nv = 0, ni = 0; for (const m of list) { nv += m.n; ni += m.m; }
    const vb = new ArrayBuffer(nv * 20), u16 = new Uint16Array(vb), i16 = new Int16Array(vb), u8 = new Uint8Array(vb), ib = new Uint32Array(ni); let v0 = 0, i0 = 0;
    for (const m of list) {
      for (let i = 0; i < m.n; i++) { const o = (v0 + i) * 10; u16[o] = m.pos[i * 3]; u16[o + 1] = m.pos[i * 3 + 1]; u16[o + 2] = m.pos[i * 3 + 2]; i16[o + 4] = m.nrm[i * 2]; i16[o + 5] = m.nrm[i * 2 + 1]; const b = o * 2 + 12; for (let k = 0; k < 4; k++) { u8[b + k] = m.col[i * 4 + k]; u8[b + 4 + k] = m.par[i * 4 + k]; } }
      for (let i = 0; i < m.m; i++) ib[i0 + i] = m.idx[i] + v0;
      this.meshes[m.name] = { name: m.name, first: i0 * 4, count: m.m, b0: m.bb.slice(0, 3), b1: [m.bb[3] - m.bb[0], m.bb[4] - m.bb[1], m.bb[5] - m.bb[2]], bb: m.bb, tex: m.tex || 1, data: new Float32Array(IN * 16), n: 0, off: 0, vao: null }; v0 += m.n; i0 += m.m;
    }
    this.order = Object.values(this.meshes);
    this.tris = (this.tris || 0) + ni / 3; const vao = gl.createVertexArray(); for (const m of list) this.meshes[m.name].vao = vao; gl.bindVertexArray(vao); const B = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, B); gl.bufferData(gl.ARRAY_BUFFER, vb, gl.STATIC_DRAW);
    const at = (l, n, t, norm, off) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, t, norm, 20, off); }; at(0, 3, gl.UNSIGNED_SHORT, true, 0); at(1, 2, gl.SHORT, true, 8); at(2, 4, gl.UNSIGNED_BYTE, true, 12); at(3, 4, gl.UNSIGNED_BYTE, true, 16);
    const I = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, I); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ib, gl.STATIC_DRAW);
    if (!this.iB) { this.iB = gl.createBuffer(); this.iCap = 0; this.iD = new Float32Array(IN * 1024); } for (let l = 4; l < 9; l++) { gl.enableVertexAttribArray(l); gl.vertexAttribDivisor(l, 1); } gl.bindVertexArray(null);
  }
  // ---------------------------------------------------------------- land
  setLand(N) {
    const W = N + 1; if (this.gN === N) return; this.gN = N; for (const k of ['gH', 'gT', 'gR']) freeTex(this[k]); this.gH = tex(W, W, 'r32f', { filter: 'nearest' }); this.gT = tex(N, N, 'rgba8'); this.gR = tex(W, W, 'rgba8');
    if (!this.patch) { const mk = n => { const v = new Float32Array((n + 1) * (n + 1) * 2), I = new Uint16Array(n * n * 6); for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++) { v[k++] = i / n; v[k++] = j / n; } for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; if ((i + j) & 1) { I[k++] = a; I[k++] = b; I[k++] = d; I[k++] = a; I[k++] = d; I[k++] = c; } else { I[k++] = a; I[k++] = b; I[k++] = c; I[k++] = b; I[k++] = d; I[k++] = c; } } const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(), inst = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1); gl.bindVertexArray(null); return { vao, inst, count: I.length, n: 0 }; }; this.patch = [mk(this.q.res), mk(4), mk(4)];
      const T = []; for (let k = 0; k < 3; k++) T.push(-1, 0, k, 1, 0, k, -.7, .5, k, 1, 0, k, .7, .5, k, -.7, .5, k, -.7, .5, k, .7, .5, k, 0, 1, k); this.tuV = gl.createVertexArray(); const b = gl.createBuffer(); gl.bindVertexArray(this.tuV); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(T), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); }
  }
  put(t, f, ty, data) { gl.bindTexture(gl.TEXTURE_2D, t.t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, t.w, t.h, f, ty, data); }
  landHeights(F) { this.put(this.gH, gl.RED, gl.FLOAT, F); } landTiles(U) { this.put(this.gT, gl.RGBA, gl.UNSIGNED_BYTE, U); } landReach(U) { this.put(this.gR, gl.RGBA, gl.UNSIGNED_BYTE, U); }
  // lists of tiles: near (fine), far (coarse), everything that may cast a shadow
  landLists(a, b, c) { [a, b, c].forEach((l, i) => { const p = this.patch[i]; p.n = l.length / 2; gl.bindBuffer(gl.ARRAY_BUFFER, p.inst); gl.bufferData(gl.ARRAY_BUFFER, l, gl.DYNAMIC_DRAW); }); }
  drawPatch(p) { if (!p.n) return; gl.bindVertexArray(p.vao); gl.drawElementsInstanced(gl.TRIANGLES, p.count, gl.UNSIGNED_SHORT, 0, p.n); gl.bindVertexArray(null); }
  makeBuffers() {
    const mk = (attrs) => { const v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); for (let i = 0; i < attrs; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, attrs * 16, i * 16); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null); return { v, b }; };
    this.fxV = mk(4); this.lV = mk(2); this.dV = mk(2);
  }
  makeTextures() {
    const { det, fire } = this.q, p = this.p, mip = s => floor(Math.log2(s)) + 1, one = (pr, t, u, o) => { const f = fbo([t], null, o); target(f); pr.use(u); tri(); freeFbo(f); }; blend(null); gl.disable(gl.DEPTH_TEST);
    this.det = tex(det, det, 'rgba8', { layers: 8, mips: mip(det), wrap: 'repeat', filter: 'mip', aniso: 4 }); const H = tex(det, det, 'rgba16f', { wrap: 'repeat' });
    for (let l = 0; l < 8; l++) { one(p.detH, H, { uL: l }); one(p.detN, this.det, { uH: H, uL: l, uN: det }, { layer: l }); } gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.det.t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); freeTex(H);
    this.envT = tex(256, 256, 'rgba16f', { mips: 7, filter: 'mip' }); for (let m = 0; m < 7; m++) one(p.env, this.envT, { uR: m / 6 }, { mip: m });
    this.fire = tex(fire, fire, 'rgba8', { layers: 2 }); for (let l = 0; l < 2; l++) one(p.fire, this.fire, { uSeed: l + 1 }, { layer: l });
    this.noise = tex(512, 512, 'rgba8', { mips: 10, wrap: 'repeat', filter: 'mip' }); one(p.noise, this.noise, {}); gl.bindTexture(gl.TEXTURE_2D, this.noise.t); gl.generateMipmap(gl.TEXTURE_2D);
    this.cau = tex(512, 512, 'rgba16f', { mips: 10, wrap: 'repeat', filter: 'mip' }); this.cauF = fbo([this.cau]);
  }
  setShadow(n) { if (this.sh) { freeTex(this.sh); freeFbo(this.shF); } this.sh = tex(n, n, 'd32', { compare: true, filter: 'linear' }); this.shF = fbo([], this.sh); this.shN = n; }
  resize(W, H) { // output size in device pixels; the drawing keeps the shape of the screen
    const k = max(this.q.scale * this.dyn, min(1, 240 / min(W, H))), w = max(2, Math.round(W * k)), h = max(2, Math.round(H * k)); if (this.W === W && this.H === H && this.w === w && this.h === h) return; this.W = W; this.H = H; this.w = w; this.h = h; if (this.canvas.width !== W) this.canvas.width = W; if (this.canvas.height !== H) this.canvas.height = H;
    if (this.T) { for (const k in this.T) freeTex(this.T[k]); for (const k in this.F) freeFbo(this.F[k]); for (const b of this.bl) { freeTex(b.t); freeFbo(b.f); } } const hw = (w + 1) >> 1, hh = (h + 1) >> 1;
    const T = this.T = { g0: tex(w, h, 'rgba8', { filter: 'nearest' }), g1: tex(w, h, 'rgba16f', { filter: 'nearest' }), g2: tex(w, h, 'r11g11b10', { filter: 'nearest' }), vel: tex(w, h, 'rg16f', { filter: 'nearest' }), d: tex(w, h, 'd32', { filter: 'nearest' }), ao0: tex(hw, hh, 'rg16f'), ao1: tex(hw, hh, 'rg16f'), fog: tex(hw, hh, 'rgba16f'), lit: tex(w, h, 'rgba16f'), h0: tex(w, h, 'rgba16f'), h1: tex(w, h, 'rgba16f'), hdr: tex(w, h, 'rgba16f'), ds: tex(hw, hh, 'rg16f') };
    this.F = { wat: fbo([T.lit, T.vel]), g: fbo([T.g0, T.g1, T.g2, T.vel], T.d), ao0: fbo([T.ao0]), ao1: fbo([T.ao1]), fog: fbo([T.fog]), lit: fbo([T.lit]), h0: fbo([T.h0]), h1: fbo([T.h1]), hdr: fbo([T.hdr]), ds: fbo([T.ds]) };
    this.bl = []; let bw = hw, bh = hh; for (let i = 0; i < 7 && min(bw, bh) > 4; i++) { const t = tex(bw, bh, 'rgba16f'); this.bl.push({ t, f: fbo([t]), w: bw, h: bh }); bw = (bw + 1) >> 1; bh = (bh + 1) >> 1; } this.reset = true;
  }
  // ---------------------------------------------------------------- submission
  begin() { for (const k in this.meshes) this.meshes[k].n = 0; this.fxN[0] = this.fxN[1] = this.fxN[2] = 0; this.lN = 0; this.dN = 0; }
  // T: 3x4 transform. o: flash, glow, burn, wobble, seed, hero, vx, vy, vz (movement since last frame)
  mesh(name, T, o = null) {
    const m = this.meshes[name]; if (!m) { if (!this.warned) this.warned = {}; if (!this.warned[name]) { this.warned[name] = 1; console.warn('missing mesh ' + name); } return; } let i = m.n * IN; if (i + IN > m.data.length) { const d = new Float32Array(m.data.length * 2); d.set(m.data); m.data = d; } const d = m.data; m.n++; for (let k = 0; k < 12; k++) d[i + k] = T[k];
    if (o) { d[i + 12] = o.vx || 0; d[i + 13] = o.vy || 0; d[i + 14] = o.vz || 0; d[i + 15] = o.fade !== undefined && o.fade < 1 ? -1 - o.fade : (o.flash || 0); d[i + 16] = o.glow === undefined ? 1 : o.glow; d[i + 17] = o.burn || 0; d[i + 18] = o.wobble || 0; d[i + 19] = min(o.seed || 0, 0.99) + (o.hero ? 1 : 0); } else { d[i + 12] = d[i + 13] = d[i + 14] = d[i + 15] = 0; d[i + 16] = 1; d[i + 17] = d[i + 18] = d[i + 19] = 0; }
  }
  fx(layer, type, x, y, z, hw, hh, rot, age, r, g, b, a, seed = 0, p1 = 0, p2 = 0, soft = -1) {
    let A = this.fxA[layer], i = this.fxN[layer]++ * FXN; if (i + FXN > A.length) { const n = new Float32Array(A.length * 2); n.set(A); A = this.fxA[layer] = n; }
    A[i] = x; A[i + 1] = y; A[i + 2] = z; A[i + 3] = type; A[i + 4] = hw; A[i + 5] = hh; A[i + 6] = rot; A[i + 7] = age; A[i + 8] = r; A[i + 9] = g; A[i + 10] = b; A[i + 11] = a; A[i + 12] = seed; A[i + 13] = p1; A[i + 14] = p2; A[i + 15] = soft;
  }
  light(x, y, z, rad, r, g, b, air = 1) { if (this.lN >= 256) return; const i = this.lN++ * 8, A = this.lA; A[i] = x; A[i + 1] = y; A[i + 2] = z; A[i + 3] = rad; A[i + 4] = r; A[i + 5] = g; A[i + 6] = b; A[i + 7] = air; }
  distort(x, y, z, rad, k, type = 0, seed = 0) { if (this.dN >= 64) return; const i = this.dN++ * 8, A = this.dA; A[i] = x; A[i + 1] = y; A[i + 2] = z; A[i + 3] = rad; A[i + 4] = k; A[i + 5] = type; A[i + 6] = seed; A[i + 7] = 0; }
  // ---------------------------------------------------------------- frame
  drawMeshes(pr, shadow) {
    gl.bindBuffer(gl.ARRAY_BUFFER, this.iB); const u = pr.u; let cur = null;
    for (const m of this.order) { if (!m.n || (shadow && m.noShadow)) continue; if (m.vao !== cur) gl.bindVertexArray(cur = m.vao); for (let l = 0; l < 5; l++) gl.vertexAttribPointer(4 + l, 4, gl.FLOAT, false, IN * 4, m.off + l * 16); gl.uniform3fv(u.uB0.l, m.b0); gl.uniform3fv(u.uB1.l, m.b1); if (!shadow) gl.uniform1f(u.uTexS.l, m.tex); gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, m.first, m.n); }
    gl.bindVertexArray(null);
  }
  render(cam, E, time, dt) {
    const { p, T, F, w, h } = this, fr = this.frame++, tq = this.timerStart(); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true);
    // matrices
    const asp = w / h, near = 0.6, far = E.far || 160; perspective(this.P, cam.fov, asp, near, far); lookAt(this.V, cam.eye, cam.at, cam.up); mul4(this.VPn, this.P, this.V); this.PJ.set(this.P);
    const hal = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = floor(i / b); } return r; }, jx = (hal((fr % 8) + 1, 2) - 0.5) * 2 / w, jy = (hal((fr % 8) + 1, 3) - 0.5) * 2 / h; this.PJ[8] = jx; this.PJ[9] = jy; mul4(this.VP, this.PJ, this.V); inv4(this.IVP, this.VP); if (this.reset || cam.cut) { this.PVP.set(this.VPn); }
    const V3 = this.V, CR = [V3[0], V3[4], V3[8]], CU = [V3[1], V3[5], V3[9]], Z = [near, far], px = [1 / w, 1 / h];
    // instances
    let tot = 0; for (const k in this.meshes) tot += this.meshes[k].n; if (this.iD.length < tot * IN) this.iD = new Float32Array(tot * IN * 2); let o = 0; for (const k in this.meshes) { const m = this.meshes[k]; if (!m.n) continue; m.off = o * 4; this.iD.set(m.data.subarray(0, m.n * IN), o); o += m.n * IN; }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.iB); if (this.iCap < o) { this.iCap = max(o * 2, 4096); } gl.bufferData(gl.ARRAY_BUFFER, this.iCap * 4, gl.DYNAMIC_DRAW); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.iD, 0, o);
    const wz = E.wz ?? -99, sea = [E.cau ?? 1, 0, .11, wz], sp = E.spot, skyU = { uSkZ: E.skyZ, uSkH: E.skyH, uSunD: E.sunD, uSunC: E.sunC, uMoonD: E.moonD, uMoonC: E.moonC, uAur: E.aur, uNight: E.night, uCloud: E.cloud, uSkT: time, uNoise: this.noise }, G = E.land ? Object.assign({ uH: this.gH, uGW: [this.gN, E.stepZ] }, E.land) : null, tm = { uTm0: E.tm0, uTm1: E.tm1, uTop: E.land ? E.land.uTop : [1, 1, 1], uSnowy: E.snowy || 0, uWinK: E.win ?? 1 }, water = { uCau: this.cau, uSea: sea, uSpP: sp ? sp.p : [0, 0, 0, 1], uSpD: sp ? sp.d : [1, 0, 0, .9], uSpC: sp ? sp.c : [0, 0, 0, 0] }; if (sea[0] > 0 || sea[1] > 0) { gl.disable(gl.DEPTH_TEST); blend(null); target(this.cauF); p.cau.use({ uTime: time }); tri(); gl.bindTexture(gl.TEXTURE_2D, this.cau.t); gl.generateMipmap(gl.TEXTURE_2D); }
    // shadow map, snapped to texels
    const c = E.focus || [cam.at[0], cam.at[1], -8], hx = E.shX || 34, hy = E.shY || 24, hz = E.shZ || 15; const LL = E.L; lookAt(this.SV, [c[0] + LL[0] * 80, c[1] + LL[1] * 80, c[2] + LL[2] * 80], c, [0, 1, 0.01]); let r = 0, u = 0, z0 = 1e9, z1 = -1e9; const s = this.SV; for (let i = 0; i < 8; i++) { const x = (i & 1 ? hx : -hx), y = (i & 2 ? hy : -hy), z = (i & 4 ? hz : -hz); r = max(r, Math.abs(s[0] * x + s[4] * y + s[8] * z)); u = max(u, Math.abs(s[1] * x + s[5] * y + s[9] * z)); const d = s[2] * x + s[6] * y + s[10] * z; z0 = min(z0, d); z1 = max(z1, d); }
    const tx = 2 * r / this.shN, ty = 2 * u / this.shN, ox = s[0] * c[0] + s[4] * c[1] + s[8] * c[2], oy = s[1] * c[0] + s[5] * c[1] + s[9] * c[2], sx = ox - Math.round(ox / tx) * tx, sy = oy - Math.round(oy / ty) * ty; ortho(this.SP, -r - sx, r - sx, -u - sy, u - sy, 80 - z1 - 6, 80 - z0 + 2); mul4(this.SVP, this.SP, this.SV);
    target(this.shF); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); blend(null); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3); gl.disable(gl.CULL_FACE); p.shadow.use({ uVP: this.SVP, uTime: time }); this.drawMeshes(p.shadow, true); if (G) { p.landS.use({ uVP: this.SVP, uH: this.gH, uGW: G.uGW }); this.drawPatch(this.patch[2]); } gl.disable(gl.POLYGON_OFFSET_FILL);
    // g-buffer
    target(F.g); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 1, [0, 0, 1, 0]); gl.clearBufferfv(gl.COLOR, 2, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 3, [0, 0, 0, 0]); gl.clearBufferfv(gl.DEPTH, 0, [1]); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    p.gbuf.use({ uVP: this.VP, uVPn: this.VPn, uPVP: this.PVP, uTime: time, uDet: this.det, uNoise: this.noise, uCam: cam.eye, ...tm }); this.drawMeshes(p.gbuf, false);
    if (G) { const M = { uVP: this.VP, uVPn: this.VPn, uPVP: this.PVP, uTime: time, uCam: cam.eye, uWz: wz, uTile: this.gT, uRch: this.gR, uDet: this.det, uNoise: this.noise, uFocus: [cam.at[0], cam.at[1]], ...tm, ...G }; p.land.use(M); this.drawPatch(this.patch[0]); this.drawPatch(this.patch[1]); if (this.q.tuft && G.uTuft > 0) { gl.disable(gl.CULL_FACE); p.tuft.use({ ...M, uSide: this.q.tuft, uCell: .27 * 230 / this.q.tuft * (E.tuftZ || 1) }); gl.bindVertexArray(this.tuV); gl.drawArraysInstanced(gl.TRIANGLES, 0, 27, this.q.tuft * this.q.tuft); gl.bindVertexArray(null); } }
    gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    // occlusion
    target(F.ao0); if (this.q.ao) { p.ao.use({ uD: T.d, uN: T.g1, uIVP: this.IVP, uPx: px, uZ: Z, uF: 0.5 / Math.tan(cam.fov / 2), uFrame: fr }); tri(); target(F.ao1); p.aob.use({ uT: T.ao0, uDir: [2 / w, 0] }); tri(); target(F.ao0); p.aob.set({ uT: T.ao1, uDir: [0, 2 / h] }); tri(); } else { p.ao.use({ uD: T.d, uN: T.g1, uIVP: this.IVP, uPx: px, uZ: Z, uF: 0, uFrame: fr }); tri(); }
    // volumetric light
    const sh = { uSh: this.sh, uSVP: this.SVP, uShT: 1 / this.shN }; target(F.fog); p.fog.use(Object.assign({ uD: T.d, uNoise: this.noise, uIVP: this.IVP, uCam: cam.eye, uFogA: E.fogA, uFogK: E.fogK, uFog: E.fog, uTime: time, uFrame: fr, uWind: E.wind || [1, 0.3], uL: E.L }, sh, water)); tri();
    // surfaces lit by sun, fill, sky
    target(F.lit); p.light.use(Object.assign({ uG0: T.g0, uG1: T.g1, uG2: T.g2, uD: T.d, uAO: T.ao0, uEnv: this.envT, uNoise: this.noise, uIVP: this.IVP, uCam: cam.eye, uL: E.L, uKey: E.key, uSky: E.sky, uGnd: E.gnd, uFillD: E.fillD, uFill: E.fill, uRim: E.rim, uEnvK: E.envK, uEnvS: E.envS, uEnvR: E.envR, uFrame: fr, uTime: time, ...skyU }, sh, water)); tri();
    // point lights
    if (this.lN) { blend('add'); gl.bindVertexArray(this.lV.v); gl.bindBuffer(gl.ARRAY_BUFFER, this.lV.b); gl.bufferData(gl.ARRAY_BUFFER, this.lA.subarray(0, this.lN * 8), gl.DYNAMIC_DRAW); p.pl.use({ uV: this.V, uPr: [this.P[0], this.P[5]], uG0: T.g0, uG1: T.g1, uD: T.d, uAO: T.ao0, uFogT: T.fog, uIVP: this.IVP, uCam: cam.eye, uPx: px, uAir: E.air ?? 0.008 }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.lN); gl.bindVertexArray(null); }
    // water
    if (wz > -90) { blend(null); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, F.lit.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, F.hdr.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); target(F.wat); p.water.use({ uC: T.hdr, uD: T.d, uIVP: this.IVP, uVP: this.VP, uVPn: this.VPn, uPVP: this.PVP, uCam: cam.eye, uL: E.L, uKey: E.key, uWA: E.watA, uWS: E.watS, uBioL: E.watG, uFar: E.watF || [1, 1, 1], uTime: time, uWz: wz, uSSR: this.q.ssr, uRough: E.rough ?? 1, uFrame: fr, uSt: E.rain || 0, uMaw: E.maw || [0, 0, 1, 0], ...sh, ...skyU }); tri(); }
    target(F.lit); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.SRC_ALPHA, gl.ZERO, gl.ONE); p.fogup.use({ uT: T.fog, uAO: T.ao0, uD: T.d, uPx: [2 / w, 2 / h], uZ: Z }); tri();
    // temporal resolve
    blend(null); const a = fr & 1, hO = a ? F.h1 : F.h0, tO = a ? T.h1 : T.h0, tI = a ? T.h0 : T.h1; target(hO); p.taa.use({ uC: T.lit, uH: tI, uVel: T.vel, uD: T.d, uPx: px, uReset: this.reset || cam.cut ? 1 : 0 }); tri(); this.reset = false;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, hO.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, F.hdr.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    // sprites, beams, particles
    target(F.hdr); blend('pre'); p.fx.use({ uVP: this.VPn, uCam: cam.eye, uCR: CR, uCU: CU, uD: T.d, uNoise: this.noise, uFire: this.fire, uPx: px, uZ: Z, uTime: time, uAmb: E.sky, uKeyC: E.key }); gl.bindVertexArray(this.fxV.v); gl.bindBuffer(gl.ARRAY_BUFFER, this.fxV.b);
    for (let l = 0; l < 3; l++) if (this.fxN[l]) { gl.bufferData(gl.ARRAY_BUFFER, this.fxA[l].subarray(0, this.fxN[l] * FXN), gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.fxN[l]); } gl.bindVertexArray(null);
    target(F.ds); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); if (this.dN) { blend('add'); p.dist.use({ uVP: this.VPn, uCR: CR, uCU: CU, uNoise: this.noise, uTime: time }); gl.bindVertexArray(this.dV.v); gl.bindBuffer(gl.ARRAY_BUFFER, this.dV.b); gl.bufferData(gl.ARRAY_BUFFER, this.dA.subarray(0, this.dN * 8), gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.dN); gl.bindVertexArray(null); }
    // bloom
    blend(null); let src = T.hdr; this.bl.forEach((b, i) => { target(b.f); p.down.use({ uT: src, uPx: [1 / src.w, 1 / src.h], uFirst: i === 0 ? 1 : 0 }); tri(); src = b.t; }); blend('add'); for (let i = this.bl.length - 1; i > 0; i--) { const b = this.bl[i], t = this.bl[i - 1]; target(t.f); p.up.use({ uT: b.t, uPx: [1 / b.w, 1 / b.h], uK: E.bloomSpread ?? 0.85 }); tri(); }
    // grade and output
    blend(null); target(null, this.W, this.H); p.final.use({ uT: T.hdr, uB: this.bl[0].t, uDs: T.ds, uPx: px, uRes: [this.W, this.H], uTint: E.tint || [1, 1, 1], uLift: E.lift || [0, 0, 0], uExp: E.exp ?? 1, uBl: (E.bloom ?? 0.10) / 3, uCa: E.ca ?? 1, uVig: E.vig ?? 0.45, uSat: E.sat ?? 1.08, uCon: E.con ?? 1.06, uGrain: E.grain ?? 0.022, uTime: time, uFade: E.fade ?? 1, uFlash: E.flash || 0, uFlashC: E.flashC || [1, 1, 1], uCrt: E.crt ? 1 : 0, uSharp: E.sharp ?? 0.55, uWob: E.wob || 0 }); tri();
    this.PVP.set(this.VPn); this.timerEnd(tq);
  }
  timerStart() { const t = caps.timer; if (!t) return null; this.tq = this.tq || []; while (this.tq.length && gl.getQueryParameter(this.tq[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.tq.shift(); if (!gl.getParameter(t.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.stats.gpu += (ms - this.stats.gpu) * 0.1; this.stats.last = ms; } gl.deleteQuery(q); } if (this.tq.length > 6) return null; const q = gl.createQuery(); gl.beginQuery(t.TIME_ELAPSED_EXT, q); return q; }
  timerEnd(q) { if (q) { gl.endQuery(caps.timer.TIME_ELAPSED_EXT); this.tq.push(q); } }
}
export { caps };
