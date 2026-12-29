// ============================================================================
//  NOBODY, TAKEN APART  ·  models.js — the maths of the figures (no DOM)
// ----------------------------------------------------------------------------
//  These are our own simplified models, written from published formulas and
//  from the method of the studied project. They are not its renderer.
//    grep -n "OPTICS"  "COLOUR"  "GGX"  "HAIR"  "BLOOD"  "SOFT"  "GAZE"
//           "PASSES"
// ============================================================================

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// ── OPTICS ──────────────────────────────────────────────────────────────────
// 31 wavelengths, 400 to 700 nm in 10 nm steps.
export const LAMBDA = Array.from({ length: 31 }, (_, i) => 400 + 10 * i);
// Molar extinction of haemoglobin, cm^-1/M, with and without oxygen.
// Table by Scott Prahl, https://omlc.org/spectra/hemoglobin/summary.html,
// compiled from data of W. B. Gratzer and N. Kollias. Read on 29 December 2026.
export const HBO2 = [266232, 466840, 480360, 246072, 102580, 62816, 44480, 33209.2, 26629.2, 23684.4, 20932.8, 20035.2, 24202.4, 39956.8, 53236, 43016, 32613.2, 44496, 50104, 14400.8, 3200, 1506, 942, 610, 442, 368, 319.6, 294, 277.6, 276, 290];
export const HB = [223296, 303956, 407560, 528600, 413280, 103292, 23388.8, 16156.4, 14550, 16684, 20862, 25773.6, 31589.6, 39036.4, 46592, 53412, 53788, 45072, 37020, 28324.4, 14677.2, 9443.6, 6509.6, 5148.8, 4345.2, 3750.12, 3226.56, 2795.12, 2407.92, 2051.96, 1794.28];
// Absorption and scattering fits of S. L. Jacques, "Skin optics", OMLC, 1998,
// https://omlc.org/news/jan98/skinoptics.html. All in cm^-1, l in nm.
export const muMelanosome = l => 6.6e11 * l ** -3.33;
export const muBaseline = l => 7.84e8 * l ** -3.255;
export const muScatter = l => 2e5 * l ** -1.5 + 2e12 * l ** -4;
// 150 g of haemoglobin per litre of blood, 64500 g per mole.
export const muBlood = (i, oxy) => Math.LN10 * 150 / 64500 * (oxy * HBO2[i] + (1 - oxy) * HB[i]);

// Kubelka-Munk: a thin upper layer (epidermis, melanin) over a thick lower
// one (dermis, blood). K = 2 mu_a and S = 0.75 mu_s' are the usual rough map
// from transport coefficients. EPI is the upper thickness in cm.
const EPI = 0.006;
export function skinSpectrum(mel, blood, oxy) {
  return LAMBDA.map((l, i) => {
    const S = 0.75 * muScatter(l), base = muBaseline(l);
    const Ku = 2 * (mel * muMelanosome(l) + (1 - mel) * base);
    const Kl = 2 * (blood * muBlood(i, oxy) + (1 - blood) * base);
    const f = 1 + Kl / S, Rlow = f - Math.sqrt(f * f - 1);
    const a = 1 + Ku / S, b = Math.sqrt(a * a - 1), x = b * S * EPI;
    const den = a * Math.sinh(x) + b * Math.cosh(x), R1 = Math.sinh(x) / den, T1 = b / den;
    const R = R1 + T1 * T1 * Rlow / (1 - R1 * Rlow);
    return 0.5 * R / (1 - 0.5 * R);   // Saunderson: light held in by the surface
  });
}

// ── COLOUR ──────────────────────────────────────────────────────────────────
// CIE 1931 observer as the multi-lobe fit of Wyman, Sloan and Shirley (JCGT
// 2013). Daylight is replaced by a 6500 K black body.
const g = (x, m, s1, s2) => Math.exp(-0.5 * ((x - m) / (x < m ? s1 : s2)) ** 2);
export const cie = l => [
  1.056 * g(l, 599.8, 37.9, 31.0) + 0.362 * g(l, 442.0, 16.0, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2),
  0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1),
  1.217 * g(l, 437.0, 11.8, 36.0) + 0.681 * g(l, 459.0, 26.0, 13.8),
];
const planck = l => (l / 560) ** -5 / (Math.exp(1.4388e7 / (l * 6500)) - 1);
const WEIGHT = LAMBDA.map(l => cie(l).map(c => c * planck(l)));
function integrate(spec) {
  let X = 0, Y = 0, Z = 0;
  for (let i = 0; i < 31; i++) { X += spec[i] * WEIGHT[i][0]; Y += spec[i] * WEIGHT[i][1]; Z += spec[i] * WEIGHT[i][2]; }
  return [3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z, -0.969266 * X + 1.8760108 * Y + 0.041556 * Z, 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z];
}
const WHITE = integrate(LAMBDA.map(() => 1));
export const spectrumRGB = spec => integrate(spec).map((v, i) => clamp(v / WHITE[i], 0, 1));   // linear sRGB
export const skinRGB = (mel, blood, oxy) => spectrumRGB(skinSpectrum(mel, blood, oxy));
export const encode = x => x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
export const hex = rgb => '#' + rgb.map(v => Math.round(255 * encode(clamp(v, 0, 1))).toString(16).padStart(2, '0')).join('');
export const luminance = ([r, gr, b]) => 0.2126 * r + 0.7152 * gr + 0.0722 * b;

// The colour table of the head shader: N x N over blood and melanin, both on
// a log scale, at oxygen 0.7.
export const LUT = { n: 32, mel: [0.005, 0.3], blood: [0.001, 0.2], oxy: 0.7 };
export function colourTable() {
  const { n, mel, blood, oxy } = LUT, t = new Float32Array(n * n * 4);
  const at = (r, i) => r[0] * (r[1] / r[0]) ** (i / (n - 1));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) t.set([...skinRGB(at(mel, i), at(blood, j), oxy), 1], (j * n + i) * 4);
  return t;
}

// ── GGX ─────────────────────────────────────────────────────────────────────
// alpha is the GGX width (roughness squared in many engines).
export const ggxD = (nh, a) => { const d = nh * nh * (a * a - 1) + 1; return a * a / (Math.PI * d * d); };
export const smithV = (nv, nl, a) => 0.5 / Math.max(1e-7, nl * Math.sqrt(nv * nv * (1 - a * a) + a * a) + nv * Math.sqrt(nl * nl * (1 - a * a) + a * a));
export const schlick = (vh, f0) => f0 + (1 - f0) * (1 - clamp(vh, 0, 1)) ** 5;
export const lobe = (nh, nv, nl, vh, a, f0) => ggxD(nh, a) * smithV(nv, nl, a) * schlick(vh, f0);
// Two lobes. The wide width is the base plus 0.16, capped at 0.7: the rule
// in the studied code. The narrow width, 0.75 of the base, is our choice.
export const lobeWidths = a => [0.75 * a, Math.min(a + 0.16, 0.7)];
export function twoLobes(nh, nv, nl, vh, a, narrow, f0) {
  const [an, aw] = lobeWidths(a);
  return narrow * lobe(nh, nv, nl, vh, an, f0) + (1 - narrow) * lobe(nh, nv, nl, vh, aw, f0);
}
// Share of the light that leaves again, for a view at cosine nv (midpoint sum
// over half vectors, importance sampled by D).
export function albedo(brdfAlpha, nv, f0 = 1, n = 48) {
  const a = brdfAlpha, v = [Math.sqrt(1 - nv * nv), 0, nv];
  let sum = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const u = (i + 0.5) / n, phi = 2 * Math.PI * (j + 0.5) / n;
    const ch = Math.sqrt((1 - u) / (1 + (a * a - 1) * u)), sh = Math.sqrt(1 - ch * ch);
    const h = [sh * Math.cos(phi), sh * Math.sin(phi), ch], vh = v[0] * h[0] + v[2] * h[2];
    const nl = 2 * vh * h[2] - v[2];
    if (vh <= 0 || nl <= 0) continue;
    sum += 4 * smithV(nv, nl, a) * schlick(vh, f0) * nl * vh / h[2];
  }
  return sum / (n * n);
}

// ── HAIR ────────────────────────────────────────────────────────────────────
// A patch of skin as a grid of triangles. t in 0..1 swells and shifts it.
export const PATCH = { nx: 9, nz: 4, w: 100, d: 36 };   // millimetres
export function patch(t) {
  const { nx, nz, w, d } = PATCH, v = [], tri = [];
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const u = i / (nx - 1), x = u * w, z = k / (nz - 1) * d;
    const rest = 8 * Math.sin(Math.PI * u);
    const swell = t * 22 * Math.exp(-(((u - 0.55) / 0.2) ** 2));
    v.push([x + t * 9 * Math.sin(Math.PI * u), rest + swell, z]);
  }
  for (let k = 0; k < nz - 1; k++) for (let i = 0; i < nx - 1; i++) {
    const a = k * nx + i, b = a + 1, c = a + nx, e = c + 1;
    tri.push([a, b, c], [b, e, c]);
  }
  return { v, tri };
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
// A root is { tri, b: [b0, b1, b2] }. It has no position of its own.
export function rootFrame(mesh, root) {
  const [A, B, C] = mesh.tri[root.tri].map(i => mesh.v[i]);
  const p = [0, 1, 2].map(k => root.b[0] * A[k] + root.b[1] * B[k] + root.b[2] * C[k]);
  let n = unit(cross(sub(B, A), sub(C, A)));
  if (n[1] < 0) n = n.map(x => -x);
  return { p, n, e: unit(sub(B, A)) };
}
export function makeRoots(count, seed = 7) {
  const r = rng(seed), m = patch(0);
  return Array.from({ length: count }, () => {
    const s = Math.sqrt(r()), q = r();
    return { tri: Math.floor(r() * m.tri.length), b: [1 - s, s * (1 - q), s * q], len: 7 + 6 * r() };
  });
}
// Part of one pixel (a unit square) under a strip of half-width r whose axis
// is at distance d from the pixel centre, with unit normal (nx, ny). The
// square seen along the normal is a trapezoid; F is its cumulative.
export function coverage(d, r, nx, ny) {
  const c = Math.max(Math.abs(nx), Math.abs(ny)), s = Math.min(Math.abs(nx), Math.abs(ny));
  const A = (c + s) / 2, B = (c - s) / 2;
  const F = x => {
    const u = Math.abs(x);
    const h = u <= B ? u / c : u < A ? 0.5 - (A - u) ** 2 / (2 * c * s) : 0.5;
    return x < 0 ? -h : h;
  };
  return F(d + r) - F(d - r);
}

// ── BLOOD ───────────────────────────────────────────────────────────────────
// Pressure lets blood leave fast and return slowly. 0.12 s is the drain time
// constant in the studied code; the refill time here is our own choice.
export const DRAIN = 0.12, REFILL = 0.9;
export const bloodStep = (b, target, dt) => target + (b - target) * Math.exp(-dt / (target < b ? DRAIN : REFILL));

// ── SOFT ────────────────────────────────────────────────────────────────────
// A small 2D XPBD body: a slab of cheek on bone. Particles, edge constraints
// and triangle area constraints. A block in the middle is stiff (cartilage).
export function makeBody(nx = 17, ny = 7, gap = 1) {
  const p = [], edges = [], tris = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) p.push({ x: i * gap, y: j * gap, px: i * gap, py: j * gap, rx: i * gap, ry: j * gap, w: j === 0 ? 0 : 1 });
  const id = (i, j) => j * nx + i;
  const stiffAt = (i, j) => i >= nx * 0.62 && i < nx * 0.84 && j >= 2;
  const edge = (a, b, stiff) => edges.push({ a, b, len: Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y), c: stiff ? 1e-7 : 4e-3, l: 0 });
  const area = t => { const [a, b, c] = t.map(i => p[i]); return ((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (i < nx - 1) edge(id(i, j), id(i + 1, j), stiffAt(i, j));
    if (j < ny - 1) edge(id(i, j), id(i, j + 1), stiffAt(i, j));
    if (i < nx - 1 && j < ny - 1) {
      const s = stiffAt(i, j);
      edge(id(i, j), id(i + 1, j + 1), s); edge(id(i + 1, j), id(i, j + 1), s);
      for (const t of [[id(i, j), id(i + 1, j), id(i + 1, j + 1)], [id(i, j), id(i + 1, j + 1), id(i, j + 1)]]) tris.push({ t, area: area(t), stiff: s, c: s ? 1e-7 : 6e-4, l: 0 });
    }
  }
  return { nx, ny, p, edges, tris, area, grab: null };
}
const REACH = 2, FLOOR = 0.2;            // cells, share of the rest area
// grab = { i, x, y }: particle i is pulled toward (x, y).
export function stepBody(body, dt = 1 / 60, subs = 8, iters = 2) {
  const h = dt / subs, { p, edges, tris } = body, damp = Math.exp(-6 * h);
  for (let s = 0; s < subs; s++) {
    for (const q of p) {
      if (!q.w) continue;
      const vx = (q.x - q.px) * damp, vy = (q.y - q.py) * damp;
      q.px = q.x; q.py = q.y; q.x += vx; q.y += vy;
    }
    for (const e of edges) e.l = 0;
    for (const t of tris) t.l = 0;
    for (let it = 0; it < iters; it++) {
      if (body.grab) {
        // A soft pull: the neighbours follow by a Gaussian, and the reach has a limit.
        const q = p[body.grab.i], gx = body.grab.x - q.rx, gy = body.grab.y - q.ry, k = Math.min(1, REACH / (Math.hypot(gx, gy) || 1));
        for (const n of p) {
          const f = Math.exp(-((n.rx - q.rx) ** 2 + (n.ry - q.ry) ** 2) / 2.25);
          if (!n.w || f < 0.02) continue;
          n.x += (n.rx + gx * k * f - n.x) * 0.35 * f; n.y += (n.ry + gy * k * f - n.y) * 0.35 * f;
        }
      }
      for (const e of edges) {
        const a = p[e.a], b = p[e.b], dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy) || 1e-9, W = a.w + b.w;
        if (!W) continue;
        const at = e.c / (h * h), dl = (-(d - e.len) - at * e.l) / (W + at); e.l += dl;
        const gx = dx / d * dl, gy = dy / d * dl;
        a.x += a.w * gx; a.y += a.w * gy; b.x -= b.w * gx; b.y -= b.w * gy;
      }
      for (const t of tris) {
        const a = p[t.t[0]], b = p[t.t[1]], c = p[t.t[2]];
        const C = ((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2 - t.area;
        const g1x = (c.y - a.y) / 2, g1y = (a.x - c.x) / 2, g2x = (a.y - b.y) / 2, g2y = (b.x - a.x) / 2, g0x = -g1x - g2x, g0y = -g1y - g2y;
        const W = a.w * (g0x * g0x + g0y * g0y) + b.w * (g1x * g1x + g1y * g1y) + c.w * (g2x * g2x + g2y * g2y);
        if (!W) continue;
        // Below FLOOR of its rest area a cell is rigid, so that it cannot turn inside out.
        const lack = FLOOR * t.area - (C + t.area), at = t.c / (h * h), dl = lack > 0 ? lack / W : (-C - at * t.l) / (W + at);
        if (lack <= 0) t.l += dl;
        a.x += a.w * g0x * dl; a.y += a.w * g0y * dl; b.x += b.w * g1x * dl; b.y += b.w * g1y * dl; c.x += c.w * g2x * dl; c.y += c.w * g2y * dl;
      }
    }
  }
}
export const areaRatio = (body, t) => body.area(t.t) / t.area;

// ── GAZE ────────────────────────────────────────────────────────────────────
// Angles in degrees from straight at the reader. Eye, eye, mouth: a small
// triangle. Dwell 0.22 to 0.82 s, saccade 30 + 2.4 A ms (at most 80), blink
// gap log-normal with median 6.2 s, lid closing 134 ms: values from the code.
// The order of the targets, the aversions and the spread are ours.
export const TARGETS = [{ name: 'his right-side eye', x: 1.5, y: 0.6 }, { name: 'his left-side eye', x: -1.5, y: 0.6 }, { name: 'the mouth', x: 0, y: -1.6 }, { name: 'away', x: 9, y: -3 }];
export const saccadeTime = A => Math.min(80, 30 + 2.4 * A) / 1000;
export const BLINK = { close: 0.134, hold: 0.004, open: 0.3 };
export function makeTimeline(seed = 3, dur = 30) {
  const r = rng(seed), fix = [], blinks = [];
  let t = 0, at = 0, x = TARGETS[0].x, y = TARGETS[0].y, contact = 0, until = 3.2 + 8.8 * r();
  while (t < dur) {
    const dwell = 0.22 + 0.6 * r();
    let next = (at + 1 + Math.floor(r() * 2)) % 3, hold = dwell;
    if (contact > until) { next = 3; hold = 0.5 + 0.8 * r(); contact = 0; until = 3.2 + 8.8 * r(); }
    const to = { x: TARGETS[next].x + (next === 3 ? (r() < 0.5 ? -18 : 0) : 0), y: TARGETS[next].y };
    const sac = saccadeTime(Math.hypot(to.x - x, to.y - y));
    fix.push({ t0: t, sac, t1: t + sac + hold, from: { x, y }, to, target: next });
    t += sac + hold; contact += next === 3 ? 0 : sac + hold; at = next === 3 ? 0 : next; x = to.x; y = to.y;
  }
  for (let b = 1 + 3 * r(); b < dur;) {
    blinks.push(b);
    const n = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
    b += clamp(6.2 * Math.exp(0.45 * n), 1, 14);
  }
  return { fix, blinks, dur };
}
export function lidAt(tl, t) {          // 0 open, 1 shut
  for (const b of tl.blinks) {
    const u = t - b;
    if (u < 0 || u > 0.55) continue;
    if (u < BLINK.close) { const k = u / BLINK.close; return Math.min(1, k * k * (1.95 - 0.95 * k)); }
    if (u < BLINK.close + BLINK.hold) return 1;
    const s = (u - BLINK.close - BLINK.hold) / 0.064;
    return Math.min(1, (1 + s / 2) * Math.exp(-s));
  }
  return 0;
}
export function gazeAt(tl, t) {
  const f = tl.fix.find(q => t < q.t1) || tl.fix[tl.fix.length - 1];
  const u = clamp((t - f.t0) / f.sac, 0, 1), k = u * u * (3 - 2 * u);
  return { x: f.from.x + (f.to.x - f.from.x) * k, y: f.from.y + (f.to.y - f.from.y) * k, target: f.target, lid: lidAt(tl, t) };
}

// ── PASSES ──────────────────────────────────────────────────────────────────
// The order of one frame in the studied renderer, from our reading of its
// code. space: 'mesh', 'uv', 'light' or 'screen'. view: does it run again
// for a second camera?
export const PASSES = [
  { name: 'Move the mesh', space: 'mesh', view: false, what: 'Blends the age tables, places the vertices, rebuilds their frames and patches the eyelids.' },
  { name: 'Unwrap position and normal', space: 'uv', view: false, what: 'Draws the head into its own texture map, 1024 by 1024, so later steps can work on the skin and not on the screen.' },
  { name: 'Refit the ray tree', space: 'mesh', view: false, what: 'Updates the bounding volumes that the bounce rays walk.' },
  { name: 'Shadow atlas', space: 'light', view: false, what: 'Draws a light proxy from 32 points on the three lamps into one 4096 by 5120 depth texture. Runs each frame.' },
  { name: 'Visibility and transmission', space: 'uv', view: false, what: 'For each texel of skin: how much of each lamp it sees, and how much light comes through thin parts.' },
  { name: 'Bounce light', space: 'uv', view: false, what: 'Traces rays from skin to skin in a compute shader, a few each frame, and adds them up over time (512 by 512).' },
  { name: 'Light and spread under the skin', space: 'uv', view: false, what: 'Stores the light that arrives, then blurs it four times at growing radius, in real millimetres.' },
  { name: 'Find the visible triangle', space: 'screen', view: true, what: 'A thin pass that writes only which triangle each pixel sees.' },
  { name: 'Shade skin and eyes', space: 'screen', view: true, what: 'Full-screen shading of the skin from that triangle number: colour, pores, highlights. The eyes are drawn here too.' },
  { name: 'Temporal anti-aliasing', space: 'screen', view: true, what: 'Mixes the frame with the last ones to remove jagged and flickering edges.' },
  { name: 'Hair', space: 'screen', view: true, what: 'Compute shaders draw each strand with exact pixel coverage, after the anti-aliasing, with an unshaken camera.' },
  { name: 'Depth of field', space: 'screen', view: true, what: 'Blurs what is outside the focal plane.' },
  { name: 'Bloom and film look', space: 'screen', view: true, what: 'Glare from bright spots, then the final tone and lens pass at output size.' },
];

// ── BAKED ───────────────────────────────────────────────────────────────────
// What the studied page computes at load, before the first frame.
export const BAKED = [
  { name: 'Build the head', what: 'Workers on the processor subdivide the control mesh, shape it and build the soft body. Results are kept in the browser.' },
  { name: 'Build skin, hair and tables', what: 'Pores are scattered once, hair roots are grown from a seed and the skin colour table is computed.' },
];
