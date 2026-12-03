// ============================================================================
//  ESCHER'S PRINT GALLERY  ·  engine.js  (pure math, no DOM)
// ----------------------------------------------------------------------------
//  The Droste picture D on the plane (D(r z) = D(z), scale factor r, the
//  Escher value r = 256), the twist z = v^alpha, the lattices, and the
//  numbers the page quotes. main.js, saver.js and tests.mjs import this.
//  The fragment shader in shader.js repeats the same formulas in GLSL; the
//  tests compare the two on the numbers that matter (alpha, lambda, rings).
//
//  CONVENTIONS (the page's own, written out so the tests can check them)
//    v     a point of the twisted picture (what Escher drew), complex
//    z     a point of the straight Droste picture, z = v^alpha
//    u     the log plane of the straight picture, u = log z
//    s     the log plane of the twisted picture, s = log v, u = alpha s
//    L     log r;   alpha(t) = 1 - i t L / (2 pi);  t = 1 is Escher's value
//    A complex number is [re, im].
//
//  GREP MAP
//    grep -n 'export function alphaOf'    alpha(t, r)
//    grep -n 'export function twist'      v -> z, and the inverse
//    grep -n 'export function droste'     z -> level, ring coordinate
//    grep -n 'export function numbers'    the numbers the page prints
//    grep -n 'export function curvature'  K = -e^{-2 phi} Laplacian(phi)
//    grep -n 'export function paintCpu'   the CPU fallback painter
// ============================================================================
export const TAU = 2 * Math.PI;
export const R_ESCHER = 256;
export const LEVELS = 4;                 // 256 = 4^4: Escher's four sketches

export const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
export const cdiv = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
export const cexp = a => { const e = Math.exp(a[0]); return [e * Math.cos(a[1]), e * Math.sin(a[1])]; };
export const clog = a => [Math.log(Math.hypot(a[0], a[1])), Math.atan2(a[1], a[0])];
export const cabs = a => Math.hypot(a[0], a[1]);

// alpha(t, r) = 1 + t (alpha_E - 1) with alpha_E = (2 pi i + log r)/(2 pi i)
export function alphaOf(t = 1, r = R_ESCHER) {
  return [1, -t * Math.log(r) / TAU];
}
// the same number from the form in the paper: (2 pi i + L) / (2 pi i)
export function alphaEscher(r = R_ESCHER) { return cdiv([Math.log(r), TAU], [0, TAU]); }

// z = v^alpha = exp(alpha log v) (principal branch: the cut is the negative
// real axis of v), then the zoom: z -> r^s z.
export function twist(v, t = 1, r = R_ESCHER, s = 0) {
  if (Math.hypot(v[0], v[1]) < 1e-30) v = [1e-30, 0];       // the centre itself has no value
  const lz = cmul(alphaOf(t, r), clog(v));
  return cexp([lz[0] + s * Math.log(r), lz[1]]);
}
// A preimage of z: log v = (log z + 2 pi i n) / alpha. n = 0 is the
// principal one. At t = 1 every n gives a point v with twist(v) = z: the
// map is a covering of C* by C*, which is the page's point.
export function untwist(z, t = 1, r = R_ESCHER, n = 0) {
  const l = clog(z);
  return cexp(cdiv([l[0], l[1] + TAU * n], alphaOf(t, r)));
}
// The self-similarity of the twisted picture at t = 1 (and at any integer
// t): T(lambda v) = T(v), lambda = exp(2 pi i / alpha).
export function lambdaOf(t = 1, r = R_ESCHER) { return cexp(cdiv([0, TAU], alphaOf(t, r))); }

// Droste decomposition. q = r^(1/4); ring k is q^k <= |z|_inf < q^(k+1);
// j = k mod 4 is the kind of ring (0 building, 1 harbour, 2 the print,
// 3 gallery); p = z / q^(k+1) lies in the square ring 1/q <= |p|_inf < 1.
export function droste(z, r = R_ESCHER) {
  const q = Math.pow(r, 1 / LEVELS), lnq = Math.log(r) / LEVELS;
  const l = clog(z), c = Math.max(Math.abs(Math.cos(l[1])), Math.abs(Math.sin(l[1])));
  const k = Math.floor((l[0] + Math.log(c)) / lnq);
  const lx = l[0] - (k + 1) * lnq, e = Math.exp(lx);
  return { k, j: ((k % LEVELS) + LEVELS) % LEVELS, p: [e * Math.cos(l[1]), e * Math.sin(l[1])], q };
}
// The twisted picture's ring coordinates at v.
export const twisted = (v, t, r, s = 0) => droste(twist(v, t, r, s), r);

// The lattices. In the u plane the picture P(u) = D(e^u) has the periods
// 2 pi i and L. In the s plane (u = alpha s) they become 2 pi i / alpha
// and L / alpha. At t = 1, L / alpha = 2 pi i - 2 pi i / alpha, so the
// lattice also has the period 2 pi i: going once round v = 0 is a symmetry.
export function latticeU(r = R_ESCHER) { return [[0, TAU], [Math.log(r), 0]]; }
export function latticeS(t = 1, r = R_ESCHER) {
  const a = alphaOf(t, r);
  return [cdiv([0, TAU], a), cdiv([Math.log(r), 0], a)];
}
// Coordinates (a, b) of a point w in the lattice basis [g1, g2].
export function latticeCoords(w, g) {
  const det = g[0][0] * g[1][1] - g[0][1] * g[1][0];
  return [(w[0] * g[1][1] - w[1] * g[1][0]) / det, (g[0][0] * w[1] - g[0][1] * w[0]) / det];
}

// The numbers the page prints, from alpha and from the lattice.
export function numbers(r = R_ESCHER) {
  const L = Math.log(r), a = alphaOf(1, r);
  const ll = cdiv([0, TAU], a);                    // log lambda = 2 pi i / alpha
  const shrink = Math.exp(-ll[0]);
  let rot = -ll[1] * 180 / Math.PI;                // clockwise degrees
  rot = ((rot % 360) + 360) % 360;
  return { L, alpha: a, absAlpha: cabs(a), argAlphaDeg: Math.atan2(a[1], a[0]) * 180 / Math.PI,
    logLambda: ll, shrink, rotationCwDeg: rot, twoPiAlpha: [L, TAU], q: Math.pow(r, 1 / LEVELS) };
}

// Gaussian curvature of the metric e^{2 phi}(dx^2 + dy^2):
//   K = -e^{-2 phi} (phi_xx + phi_yy). Central differences, step h.
export function curvature(phi, x, y, h = 1e-3) {
  const lap = (phi(x + h, y) + phi(x - h, y) + phi(x, y + h) + phi(x, y - h) - 4 * phi(x, y)) / (h * h);
  return -Math.exp(-2 * phi(x, y)) * lap;
}
// phi of the pull-back |f'(z)|^2 |dz|^2 of the flat metric by f(z) = z^alpha:
//   f'(z) = alpha z^(alpha - 1), phi = log |f'|.
export function phiPower(alpha) {
  return (x, y) => { const z = [x, y], l = clog(z), e = cexp(cmul([alpha[0] - 1, alpha[1]], l)); return Math.log(cabs(alpha) * cabs(e)); };
}
export const phiCylinder = (x, y) => -Math.log(Math.hypot(x, y));            // |dz|^2/|z|^2
export const phiSphere = (x, y) => Math.log(2 / (1 + x * x + y * y));        // K = 1: a check of the formula

// ---- the CPU fallback painter ------------------------------------------------
// The GPU shader paints the four rings with edges, windows, boats and a
// figure. The CPU painter keeps the structure (the nesting, the four kinds
// of ring, the grid) with flat colours, so the picture still reads and
// stays correct when WebGL2 is missing.
const RING = [
  (p, h0) => (Math.abs(p[1]) > 0.8 || Math.abs(p[0]) > 0.8 ? [196, 160, 112] : ((Math.floor(p[0] * 8) + Math.floor(p[1] * 16)) & 1 ? [214, 180, 132] : [204, 168, 120])),
  p => (p[1] > -0.35 ? (p[1] > 0.5 + 0.2 * Math.sin(p[0] * 9) ? [244, 190, 150] : [150 + 40 * Math.sin(Math.floor(p[0] * 4) * 3.1), 86, 70]) : [40, 100, 120]),
  (p) => { const c = Math.max(Math.abs(p[0]), Math.abs(p[1])); return c > 0.86 ? [200, 160, 70] : c > 0.66 ? [240, 232, 214] : p[1] > -0.1 ? [90, 80, 140] : [36, 70, 110]; },
  p => (p[1] < -0.55 ? [120, 78, 48] : p[1] < -0.3 ? [90, 56, 40] : [28, 84, 90]),
];
export function paintCpu(d, o = {}) {
  const c = Math.max(Math.abs(d.p[0]), Math.abs(d.p[1]));
  let col = RING[d.j](d.p, 1 / d.q);
  if (o.grid) { const f = x => Math.abs(((x * 8 + 0.5) % 1 + 1) % 1 - 0.5); if (f(d.p[0]) < 0.04 || f(d.p[1]) < 0.04) col = [255, 220, 120]; }
  if (c > 0.988 || c < 1 / d.q + 0.012) col = [20, 18, 24];
  return col;
}
// Paint a w x h image (Uint8ClampedArray RGBA) rows y0..y1. The view maps
// pixel (x, y) to v = ((x - w/2), (h/2 - y)) / scale.
export function paintRows(img, w, h, y0, y1, P) {
  for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
    const v = [(x + 0.5 - w / 2) / P.scale + (P.cx || 0), (h / 2 - y - 0.5) / P.scale + (P.cy || 0)];
    const col = paintCpu(twisted(v, P.t, P.r, P.s || 0), P);
    const i = (y * w + x) * 4; img[i] = col[0]; img[i + 1] = col[1]; img[i + 2] = col[2]; img[i + 3] = 255;
  }
}
