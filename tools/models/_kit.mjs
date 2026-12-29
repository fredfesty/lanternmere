// Shared materials and small building blocks. Colours are linear RGB.
export * from '../sdf.mjs';
import { box, cyl, cap, torus, union, move, lathe, rot, at, mirY, rng, cbox, tube, hose, sphere, inter, shell } from '../sdf.mjs';
// detail layers: 0 hull panels, 1 machinery, 2 ribbed hose, 3 bone/chitin, 4 flesh, 5 cast metal/rust, 6 scales, 7 smooth paint
// classes: 0 standard, 1 organic, 2 glass, 3 blinking lamp, 4 liquid, 5 energy
export const M = {
  white: { c: [0.72, 0.74, 0.78], m: 0.05, r: 0.34, l: 7, v: 0.05 },
  grey: { c: [0.30, 0.32, 0.36], m: 0.35, r: 0.42, l: 7, v: 0.07 },
  gun: { c: [0.15, 0.16, 0.185], m: 0.92, r: 0.36, l: 7, v: 0.1 },
  dark: { c: [0.035, 0.038, 0.045], m: 0.5, r: 0.55, l: 7, v: 0.1 },
  steel: { c: [0.42, 0.44, 0.48], m: 1, r: 0.27, l: 7, v: 0.08 },
  brass: { c: [0.72, 0.46, 0.17], m: 1, r: 0.3, l: 7, v: 0.1 },
  copper: { c: [0.70, 0.32, 0.17], m: 1, r: 0.34, l: 7, v: 0.12 },
  red: { c: [0.62, 0.022, 0.018], m: 0.05, r: 0.3, l: 7, v: 0.05 },
  orange: { c: [0.85, 0.24, 0.02], m: 0.05, r: 0.35, l: 7, v: 0.05 },
  glowBlue: { c: [0.16, 0.55, 1.0], e: 7, r: 0.4, l: 7, v: 0 },
  glowCyan: { c: [0.10, 0.85, 1.0], e: 5, r: 0.4, l: 7, v: 0 },
  glowAmber: { c: [1.0, 0.42, 0.06], e: 5, r: 0.4, l: 7, v: 0 },
  glowRed: { c: [1.0, 0.05, 0.03], e: 6, r: 0.4, l: 7, v: 0 },
  glowGreen: { c: [0.22, 1.0, 0.25], e: 4, r: 0.4, l: 7, v: 0 },
  glowPink: { c: [1.0, 0.12, 0.42], e: 5, r: 0.4, l: 7, v: 0 },
  glassAmber: { c: [0.95, 0.30, 0.03], m: 0, r: 0.06, k: 2, l: 7, v: 0 },
  glassBlue: { c: [0.03, 0.22, 0.55], m: 0, r: 0.06, k: 2, l: 7, v: 0 },
  bone: { c: [0.62, 0.55, 0.42], m: 0, r: 0.42, l: 3, k: 1, v: 0.16 },
  chitin: { c: [0.10, 0.085, 0.10], m: 0.35, r: 0.28, l: 3, k: 1, v: 0.2 },
  flesh: { c: [0.42, 0.07, 0.085], m: 0, r: 0.3, l: 4, k: 1, v: 0.25 },
  hull: { c: [0.20, 0.22, 0.25], m: 0.75, r: 0.45, l: 0, v: 0.12 },
  mech: { c: [0.12, 0.13, 0.15], m: 0.85, r: 0.45, l: 1, v: 0.14 },
  rust: { c: [0.25, 0.13, 0.075], m: 0.5, r: 0.7, l: 5, v: 0.25 },
  hoseM: { c: [0.06, 0.06, 0.07], m: 0.2, r: 0.5, l: 2, v: 0.1 },
};
export const tint = (m, c, o = {}) => Object.assign({}, m, { c, __f: undefined }, o);
// thin groove that only bites `depth` into a surface
export const groove = (surf, cutter, depth) => inter(shell(surf, depth), cutter);
// ring of bolts in the xy plane
export const bolts = (x, y, z, R, n, r, h) => union(...Array.from({ length: n }, (_, i) => cyl(x + R * Math.cos(i / n * 6.28318), y + R * Math.sin(i / n * 6.28318), z, 'z', r, h, r * 0.3)));
