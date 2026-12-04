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
// The picture is a real photograph (img/gallery.jpg, see CREDITS.md), a grey
// square that already holds 1/q-scale copies of itself. The ring coordinate p
// (|p|_inf in [1/q, 1)) maps to the texture at uv = (p.x/2 + 0.5, 0.5 - p.y/2),
// top row first, for every ring kind j. The page sets the texture once with
// setTexture(grey, w, h); the GPU shader reads the same file the same way.
// Until it is set the painter returns a flat grey.
export const TEXTURE_URL = './img/gallery.jpg';
const MID = 0.5;                         // flat grey before the texture is set
let TEX = null;                          // { lv: [{ g, w, h }, ...] } box-filtered mip chain
export function setTexture(grey, w, h) {
  if (!grey || !(w > 0) || !(h > 0) || grey.length < w * h) throw new Error('setTexture: bad grey array');
  const lv = [{ g: grey, w, h }];
  for (let a = lv[0]; a.w > 1 || a.h > 1;) {
    const nw = Math.max(1, a.w >> 1), nh = Math.max(1, a.h >> 1), g = new Float32Array(nw * nh);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      const x0 = Math.min(a.w - 1, 2 * x), x1 = Math.min(a.w - 1, 2 * x + 1), y0 = Math.min(a.h - 1, 2 * y), y1 = Math.min(a.h - 1, 2 * y + 1);
      g[y * nw + x] = (a.g[y0 * a.w + x0] + a.g[y0 * a.w + x1] + a.g[y1 * a.w + x0] + a.g[y1 * a.w + x1]) / 4;
    }
    a = { g, w: nw, h: nh }; lv.push(a);
  }
  TEX = { lv };
}
export const hasTexture = () => !!TEX;
function tap(L, u, v) {                  // bilinear, texel centres, clamp to edge; grey 0..255
  const x = Math.min(L.w - 1, Math.max(0, u * L.w - 0.5)), y = Math.min(L.h - 1, Math.max(0, v * L.h - 0.5));
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(L.w - 1, x0 + 1), y1 = Math.min(L.h - 1, y0 + 1), fx = x - x0, fy = y - y0;
  const g = L.g;
  return (g[y0 * L.w + x0] * (1 - fx) + g[y0 * L.w + x1] * fx) * (1 - fy) + (g[y1 * L.w + x0] * (1 - fx) + g[y1 * L.w + x1] * fx) * fy;
}
// grey 0..255 at ring coordinate p; wp is one pixel in ring units (picks the mip level)
export function sampleTexture(p, wp = 0) {
  if (!TEX) return MID * 255;
  const u = p[0] * 0.5 + 0.5, v = 0.5 - p[1] * 0.5, top = TEX.lv.length - 1;
  const lod = Math.min(top, Math.max(0, Math.log2(Math.max(wp * 0.5 * TEX.lv[0].w, 1)))), l0 = Math.floor(lod), f = lod - l0;
  const a = tap(TEX.lv[l0], u, v);
  return f > 1e-3 && l0 < top ? a + (tap(TEX.lv[l0 + 1], u, v) - a) * f : a;
}
export function paintCpu(d, o = {}) {
  const c = Math.max(Math.abs(d.p[0]), Math.abs(d.p[1])), h0 = 1 / d.q;
  const wp = o.wp || 0;
  const g = Math.round(sampleTexture(d.p, wp));
  let col = [g, g, g];
  if (o.grid) { const f = x => Math.abs(((x * 8 + 0.5) % 1 + 1) % 1 - 0.5); if (f(d.p[0]) < 0.04 || f(d.p[1]) < 0.04) col = [255, 220, 120]; }
  if (c > 0.988 || c < h0 + 0.012) col = [13, 11, 15];
  return col;
}
// Decode a grey texture in the browser (canvas getImageData) and hand it to
// setTexture. Cached: one fetch for the page. Resolves { grey, w, h, canvas },
// or null if the file cannot be read (the painters then stay flat grey).
let loading = null;
export function loadTexture(url = TEXTURE_URL) {
  if (loading) return loading;
  loading = new Promise(res => {
    try {
      const img = new Image();
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
          const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
          const px = g.getImageData(0, 0, w, h).data, grey = new Uint8Array(w * h);
          for (let i = 0; i < w * h; i++) grey[i] = px[i * 4];
          setTexture(grey, w, h);
          res({ grey, w, h, canvas: cv });
        } catch (e) { res(null); }
      };
      img.onerror = () => res(null);
      img.src = new URL(url, import.meta.url).href;
    } catch (e) { res(null); }
  });
  return loading;
}
// Paint a w x h image (Uint8ClampedArray RGBA) rows y0..y1. The view maps
// pixel (x, y) to v = ((x - w/2), (h/2 - y)) / scale. If no texture is set
// and the page can load one, the load starts and the next paint uses it.
export function paintRows(img, w, h, y0, y1, P) {
  if (!TEX && typeof Image !== 'undefined' && typeof document !== 'undefined') loadTexture().then(r => { if (r && typeof document !== 'undefined') document.dispatchEvent(new Event('visibilitychange')); });
  const al = Math.hypot(1, Math.log(P.r || R_ESCHER) * (P.t == null ? 1 : P.t) / TAU);
  const o = Object.assign({}, P);
  for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
    const v = [(x + 0.5 - w / 2) / P.scale + (P.cx || 0), (h / 2 - y - 0.5) / P.scale + (P.cy || 0)];
    const d = twisted(v, P.t, P.r, P.s || 0);
    o.wp = Math.hypot(d.p[0], d.p[1]) * al / (Math.max(Math.hypot(v[0], v[1]), 1e-9) * P.scale);
    const col = paintCpu(d, o);
    const i = (y * w + x) * 4; img[i] = col[0]; img[i + 1] = col[1]; img[i + 2] = col[2]; img[i + 3] = 255;
  }
}
