// ============================================================================
//  ESCHER'S PRINT GALLERY  ·  overlay.js  (geometry drawn ON the picture)
// ----------------------------------------------------------------------------
//  DOM-free ES module. It draws on a 2D canvas context that lies over the
//  stage canvas, in the SAME coordinates as the picture. All maths comes from
//  engine.js (alphaOf, twist, untwist, droste, latticeU, latticeS).
//
//  COORDINATES (the same as shader.js mode 0 and engine.paintRows)
//    view = { w, h, scale, cx = 0, cy = 0, ox = 0, oy = 0 }   (buffer or CSS px,
//    but one unit for all of them; main.js passes scale = h * 0.4)
//    pixel (px, py), py down  ->  p = ((px - w/2 - ox)/scale + cx,
//                                      (h/2 - py - oy)/scale + cy)
//    p is the point of the TWISTED picture (what Escher drew). The user-visible
//    names are: z the dragged point (this p), w = log z, w' = alpha w.
//    The straight picture D is seen at twist(p, t, r, s).
//
//  STATE (what draw() reads; missing fields are off)
//    grid    bool    the straight grid and its twisted image
//    gridT   number  0..1  strength = opacity of the grid lines (default 1)
//    point   {z:[x,y]} | null   dragged point z
//    radius  number | null      radius R of the followed circle (|z| = R,
//                               its handle sits at (R, 0))
//    centre  bool    mark 0 and say why it is blank
//    unroll  bool    the lattice (2 pi i, log r) and its twisted image
//    t, lnr  twist 0..1 and log r;  s  zoom in turns (default 0)
//
//  WHAT THE LINES MEAN. Circles and rays of the straight picture are the lines
//  Re u = const and Im u = const of the log plane. In the twisted picture they
//  are spirals, because p = exp(u / alpha) with 1/alpha = (1 + i a)/(1 + a^2),
//  a = t L / (2 pi). Only the principal sheet (-pi < arg p <= pi) is the
//  picture, so every spiral of the grid stops at the cut (the negative real
//  axis). The "straight" curves are the circles |p| = const and rays
//  arg p = const of the canvas (t = 0).
//
//  LABELS are short, sit next to their anchor with a thin leader, at most 6 on
//  a phone (<= 420 px wide), and cover at most 15 percent of the canvas. The
//  numbers live in the readout panel under the stage (main.js, ptRead).
//
//  GREP MAP
//    grep -n 'export function pxToZ'      pixel <-> plane
//    grep -n 'export function dragInfo'   readouts of the dragged point
//    grep -n 'export function gridCurves' grid and spirals
//    grep -n 'export function circlePair' circle and its spiral
//    grep -n 'export function latticeCurves'
//    grep -n 'export function placeLabels' label collision pass
//    grep -n 'export function draw'       the painter
//    grep -n 'export function hitTest'    drag targets
// ============================================================================
import * as E from './engine.js';

const { TAU, cmul, cdiv, cexp, clog, cabs } = E;
const R0 = E.R_ESCHER;

// Okabe-Ito colours: distinct for the common colour-vision types.
export const COL = {
  straight: '#56B4E9', circles: '#E69F00', rays: '#CC79A7', point: '#F0E442',
  path: '#FF7A3D', square: '#FF9E80', radius: '#56B4E9', spiral: '#E69F00',
  lattice: '#3DD6A3', centre: '#FFFFFF',
};

// ---- the view ----------------------------------------------------------------
export function pxToZ(view, px, py) {
  return [(px - view.w / 2 - (view.ox || 0)) / view.scale + (view.cx || 0),
          (view.h / 2 - py - (view.oy || 0)) / view.scale + (view.cy || 0)];
}
export function zToPx(view, v) {
  return [(v[0] - (view.cx || 0)) * view.scale + view.w / 2 + (view.ox || 0),
          view.h / 2 - (v[1] - (view.cy || 0)) * view.scale - (view.oy || 0)];
}
const sizes = view => {
  const m = Math.min(view.w, view.h);
  return { fs: Math.max(11, Math.min(16, Math.round(m * 0.032))), lw: Math.max(1.2, Math.min(3, m * 0.0045)), m };
};
const wrapPi = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const aOf = (t, lnr) => t * lnr / TAU;                       // alpha = 1 - i a
// range of log|p| that the canvas can show
function lvRange(view) {
  const rmax = Math.hypot(view.w / 2 + Math.abs(view.ox || 0), view.h / 2 + Math.abs(view.oy || 0)) / view.scale + Math.hypot(view.cx || 0, view.cy || 0);
  return [Math.log(1.5 / view.scale), Math.log(Math.max(rmax, 1e-6)) + 0.05];
}
const polar = (lv, ph) => { const e = Math.exp(lv); return [e * Math.cos(ph), e * Math.sin(ph)]; };

// ---- the dragged point --------------------------------------------------------
// v is the dragged point z of the picture. level = Droste ring number k of the
// straight picture at that point, droste(twist(v)).k. fprime = d(twist)/dv =
// alpha z / v: |f'| is the local scale, arg f' the local rotation (angles are
// kept, so a small square stays a square). path: where the same picture
// feature (the same straight point) sits on the canvas for t' = 0 .. 1.
export function dragInfo(v, t, lnr, s = 0, steps = 48) {
  const r = Math.exp(lnr), al = E.alphaOf(t, r);
  const w = clog(v), wp = cmul(al, w);
  const zT = E.twist(v, t, r, s);
  const dr = E.droste(zT, r);
  const fp = cdiv(cmul(al, zT), v);
  const path = [], zs = cexp([-s * lnr, 0]);
  const z0 = cmul(zT, zs);
  for (let i = 0; i <= steps; i++) path.push(E.untwist(z0, i / steps, r));
  return { z: v, w, wp, level: dr.k, kind: dr.j, ring: dr, zTwisted: zT, fprime: fp, fprimeAbs: cabs(fp),
    fprimeArg: Math.atan2(fp[1], fp[0]), alpha: al, path };
}

// ---- the circle and its spiral -------------------------------------------------
// The circle |p| = R of the canvas (the straight picture, t = 0) and the curve
// |twist(p)| = |twist(R, 0)| of the twisted picture: the same ring of the
// picture. They meet at the handle (R, 0).
function spiralCircle(c, a, s, lnr, lv0, lv1, ph0 = -Math.PI + 1e-7, ph1 = Math.PI - 1e-7, n = 96) {
  // ln|z| = lv + a ph + s L = c  ->  lv = c - sL - a ph, ph in (-pi, pi]
  const base = c - s * lnr;
  let lo = ph0, hi = ph1;
  if (Math.abs(a) < 1e-9) { if (base < lv0 || base > lv1) return null; }
  else {
    const p1 = (base - lv1) / a, p2 = (base - lv0) / a;
    lo = Math.max(lo, Math.min(p1, p2)); hi = Math.min(hi, Math.max(p1, p2));
  }
  if (!(hi > lo)) return null;
  const N = Math.max(6, Math.ceil(n * (hi - lo) / TAU)), pts = [];
  for (let i = 0; i <= N; i++) { const ph = lo + (hi - lo) * i / N; pts.push(polar(base - a * ph, ph)); }
  return pts;
}
export function circlePair(R, t, lnr, s = 0, view = null) {
  const a = aOf(t, lnr), N = 128, [lv0, lv1] = view ? lvRange(view) : [-12, 6];
  const straight = [];
  for (let i = 0; i <= N; i++) straight.push(polar(Math.log(R), TAU * i / N));
  const c = Math.log(R) + s * lnr;                     // ln|twist| at the handle (phi = 0)
  const spiral = spiralCircle(c, a, s, lnr, Math.min(lv0, Math.log(R) - 8), Math.max(lv1, Math.log(R) + 8)) || [];
  const handle = [R, 0], z = E.twist(handle, t, Math.exp(lnr), s);
  return { R, straight, spiral, handle, logZ: c, zHandle: z, turns: spiral.length ? Math.abs(a) * 2 * Math.PI / TAU : 0 };
}

// ---- the grid ------------------------------------------------------------------
// Returns [{ id, color, dash, kind, c|theta, pts: [[x, y], ...] }].
//  straight-circle / straight-ray   polar grid of the canvas (t = 0)
//  spiral-circle   circles of the straight picture, radius 4^k (c = k L / 4)
//  spiral-ray      rays of the straight picture, angle k pi / 4
export function gridCurves(t, lnr, view, s = 0) {
  const a = aOf(t, lnr), [lv0, lv1] = lvRange(view), out = [], lq = lnr / 4;
  for (let k = Math.ceil(lv0 / lq); k <= Math.floor(lv1 / lq); k++) {
    const pts = []; for (let i = 0; i <= 64; i++) pts.push(polar(k * lq, TAU * i / 64));
    out.push({ id: 'straight-circle', kind: 'circle', color: COL.straight, dash: true, c: k * lq, pts });
  }
  for (let k = 0; k < 8; k++) {
    const th = k * Math.PI / 4, ph = wrapPi(th), pts = [polar(lv0, ph), polar(lv1, ph)];
    out.push({ id: 'straight-ray', kind: 'ray', color: COL.straight, dash: true, theta: th, pts });
  }
  const cLo = lv0 - Math.abs(a) * Math.PI + s * lnr, cHi = lv1 + Math.abs(a) * Math.PI + s * lnr;
  for (let k = Math.ceil(cLo / lq); k <= Math.floor(cHi / lq); k++) {
    const pts = spiralCircle(k * lq, a, s, lnr, lv0, lv1);
    if (pts) out.push({ id: 'spiral-circle', kind: 'circle', color: COL.circles, dash: false, c: k * lq, pts });
  }
  // rays: arg = th (mod 2 pi) -> ph = th + a lv + 2 pi m in (-pi, pi]
  for (let k = 0; k < 8; k++) {
    const th = wrapPi(k * Math.PI / 4);
    if (Math.abs(a) < 1e-9) { out.push({ id: 'spiral-ray', kind: 'ray', color: COL.rays, dash: false, theta: th, pts: [polar(lv0, th), polar(lv1, th)] }); continue; }
    const m0 = Math.ceil((-Math.PI - th - a * lv1) / TAU), m1 = Math.floor((Math.PI - th - a * lv0) / TAU);
    for (let m = Math.min(m0, m1); m <= Math.max(m0, m1); m++) {
      const q1 = (-Math.PI + 1e-7 - th - TAU * m) / a, q2 = (Math.PI - 1e-7 - th - TAU * m) / a;
      const lo = Math.max(lv0, Math.min(q1, q2)), hi = Math.min(lv1, Math.max(q1, q2));
      if (!(hi > lo)) continue;
      const N = clamp(Math.ceil((hi - lo) * 14) + 2, 4, 90), pts = [];
      for (let i = 0; i <= N; i++) { const lv = lo + (hi - lo) * i / N; pts.push(polar(lv, th + a * lv + TAU * m)); }
      out.push({ id: 'spiral-ray', kind: 'ray', color: COL.rays, dash: false, theta: th, pts });
    }
  }
  return out;
}

// ---- the blank centre -----------------------------------------------------------
// z = 0 is the fixed point of the power map: 0^alpha = 0. In the log plane
// w = log z -> -infinity: the point is "infinitely far to the left", so no
// finite Droste level k reaches it (the rings q^k shrink to 0 as k -> -inf).
export function fixedPointInfo(t, lnr, view = null) {
  const r = Math.exp(lnr), al = E.alphaOf(t, r), q = Math.pow(r, 0.25);
  const out = { v: [0, 0], fixed: true, logAt: -Infinity, levels: -Infinity, alpha: al, q,
    lines: ['z = 0 is a fixed point: 0^alpha = 0', 'w = log z -> -inf, so no finite ring reaches it'] };
  if (view) { const k = Math.floor(Math.log(1 / view.scale) / Math.log(q)); out.finestLevelShown = k; out.holeRadius = 1 / view.scale; }
  return out;
}

// ---- the log-plane lattice ---------------------------------------------------------
// Lattice points of the picture in the log plane: lambda = m 2 pi i + n L in the
// u plane, log p = (lambda - s L)/alpha. Lines parallel to the periods:
//   'lattice-circle'  tau 2 pi i + n L   (a spiral, all sheets)
//   'lattice-ray'     m 2 pi i + sigma L (the ray arg = 0)
export function latticeCurves(t, lnr, view, s = 0, div = 4) {
  const r = Math.exp(lnr), al = E.alphaOf(t, r), G = E.latticeS(t, r), U = E.latticeU(r);
  const [lv0, lv1] = lvRange(view), off = cdiv([s * lnr, 0], al);
  const at = (m, n, tau = 0, sig = 0) => [(m + tau) * G[0][0] + (n + sig) * G[1][0] - off[0], (m + tau) * G[0][1] + (n + sig) * G[1][1] - off[1]];
  const lines = [], dots = [];
  let budget = 2000;
  const interval = (re0, dre, lo, hi) => {          // tau with lo <= re0 + tau dre <= hi, |tau| <= 6
    let a = -6, b = 6;
    if (Math.abs(dre) < 1e-9) return (re0 < lo || re0 > hi) ? null : [-0.5, 0.5];
    const p = (lo - re0) / dre, q = (hi - re0) / dre;
    a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q));
    return b > a ? [a, b] : null;
  };
  // Lines every 1/div of a period. Whole periods (strong) are the lattice itself;
  // the fine ones are the Droste ring edges (|z| = r^(n/4)) and the quarter turns.
  // When two lines are the same curve (at t = 1 the lattice also has the period 2 pi i)
  // only one is kept: the key is the angle where the curve crosses |v| = 1.
  const seen = new Set();
  const key = (s0, dir) => {
    if (Math.abs(dir[0]) < 1e-9) return 'c' + s0[0].toFixed(6);
    const tau = -s0[0] / dir[0], ang = ((s0[1] + tau * dir[1]) % TAU + TAU) % TAU;
    return (Math.round(ang * 1e5) % Math.round(TAU * 1e5)) + '';
  };
  const family = (fam, mk, dirv, perStep, mxs) => {
    for (let k = -4 * div; k <= 4 * div; k++) {
      const strong = k % div === 0, f = k / div, s0 = mk(f);
      const kk = fam + key(s0, dirv); if (seen.has(kk)) continue;
      const iv = interval(s0[0], dirv[0], lv0, lv1); if (!iv) continue;
      const N = clamp(Math.ceil((iv[1] - iv[0]) * perStep), 4, 140);
      if (budget < N) continue;
      budget -= N; seen.add(kk);
      const pts = [];
      for (let i = 0; i <= N; i++) { const x = iv[0] + (iv[1] - iv[0]) * i / N; pts.push(cexp([s0[0] + x * dirv[0], s0[1] + x * dirv[1]])); }
      lines.push({ id: fam === 'a' ? 'lattice-circle' : 'lattice-ray', k: f, strong, color: COL.lattice, pts });
    }
  };
  family('a', f => at(0, f), G[0], 40);                     // |z| = r^f: along 2 pi i / alpha
  family('b', f => at(f, 0), G[1], 14);                     // arg z = 2 pi f: along L / alpha
  for (let m = -8; m <= 8; m++) for (let n = -8; n <= 8; n++) {
    const q = at(m, n); if (q[0] < lv0 || q[0] > lv1) continue;
    dots.push({ m, n, v: cexp(q) });
  }
  // One tile of the picture: the image of a fundamental parallelogram B1, B2 of the lattice.
  // At t = 1 the lattice is generated by G1 and 2 pi i (G2 = 2 pi i - G1), and G1, G2 alone
  // give a parallelogram whose opposite edges coincide in the v plane, so use G1, 2 pi i.
  // The tile is then the ring between |v| = 1 and |v| = |exp(G1)|, cut along one spiral arc.
  const one = Math.abs(t - 1) < 1e-6, B1 = G[0], B2 = one ? [0, TAU] : G[1];
  const P0 = one ? [0, 0] : [-B2[0], -B2[1]];
  const pt = (a, b) => cexp([P0[0] + a * B1[0] + b * B2[0] - off[0], P0[1] + a * B1[1] + b * B2[1] - off[1]]);
  const tile = [], NE = 48;
  for (let i = 0; i < NE; i++) tile.push(pt(i / NE, 0));
  for (let i = 0; i < NE; i++) tile.push(pt(1, i / NE));
  for (let i = 0; i < NE; i++) tile.push(pt(1 - i / NE, 1));
  for (let i = 0; i < NE; i++) tile.push(pt(0, 1 - i / NE));
  const straight = [];
  for (let n = -8; n <= 8; n++) { const q = [n * U[1][0] - s * lnr, 0], v = cexp(q); if (q[0] >= lv0 && q[0] <= lv1) straight.push({ n, v }); }
  return { lines, dots, tile, tileBasis: [B1, B2], straight, G, U, alpha: al };
}

// ---- labels ---------------------------------------------------------------------------
export function boxesOverlap(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
const DIRS = [[1, -1], [1, 0], [1, 1], [0, -1], [0, 1], [-1, -1], [-1, 0], [-1, 1]];
// labels: [{ text, color, anchorX, anchorY, size? }]. measure(text, size) -> width.
// Returns the same labels with x, y (top-left of the box), w, h, tx, ty (text
// baseline), placed (false only if the canvas is too full), leader (box far from anchor).
export function placeLabels(labels, boxW, boxH, measure, opts = {}) {
  const pad = opts.pad == null ? 3 : opts.pad, gap = opts.gap == null ? 2 : opts.gap, fs0 = opts.fs || 12;
  const placed = [], out = [];
  const free = b => b.x >= 0 && b.y >= 0 && b.x + b.w <= boxW && b.y + b.h <= boxH &&
    !placed.some(p => boxesOverlap({ x: b.x - gap, y: b.y - gap, w: b.w + 2 * gap, h: b.h + 2 * gap }, p)) &&
    !(opts.obstacles || []).some(o => boxesOverlap(b, o));
  for (const L of labels) {
    const fs = L.size || fs0, w = Math.ceil(measure(L.text, fs)) + 2 * pad, h = Math.ceil(fs * 1.3);
    const ax = L.anchorX, ay = L.anchorY;
    let best = null;
    const box = (dx, dy, off) => ({
      x: dx > 0 ? ax + off : dx < 0 ? ax - off - w : ax - w / 2,
      y: dy > 0 ? ay + off : dy < 0 ? ay - off - h : ay - h / 2, w, h });
    const reach = opts.maxDist ? Math.min(opts.maxDist, Math.max(boxW, boxH)) : Math.max(boxW, boxH);
    search: for (let off = L.off0 || fs * 0.5; off <= reach; off = off < fs * 5 ? off + fs * 0.7 : off * 1.35) {
      for (const [dx, dy] of DIRS) { const b = box(dx, dy, off * (dx && dy ? 0.75 : 1)); if (free(b)) { best = b; break search; } }
    }
    if (!best && !opts.maxDist) {                        // any free spot, nearest to the anchor first
      let bd = Infinity;
      const st = Math.max(2, Math.floor(h / 3));
      for (let y = 0; y + h <= boxH; y += st) for (let x = 0; x + w <= boxW; x += st) {
        const b = { x, y, w, h }; if (!free(b)) continue;
        const d = Math.hypot(x + w / 2 - ax, y + h / 2 - ay); if (d < bd) { bd = d; best = b; }
      }
    }
    const o = Object.assign({}, L);
    if (best) { Object.assign(o, best, { placed: true }); placed.push(best); }
    else Object.assign(o, { x: clamp(ax - w / 2, 0, Math.max(0, boxW - w)), y: clamp(ay - h / 2, 0, Math.max(0, boxH - h)), w, h, placed: false });
    o.size = fs; o.tx = o.x + pad; o.ty = o.y + h * 0.76;
    const cx = clamp(ax, o.x, o.x + o.w), cy = clamp(ay, o.y, o.y + o.h);
    o.dist = Math.hypot(cx - ax, cy - ay);
    o.leader = o.dist > fs * 0.25;
    out.push(o);
  }
  return out;
}

// ---- hit test ------------------------------------------------------------------------------
// 'point' (the dragged point), 'radius' (the handle at v = (R, 0)) or null.
export function hitTest(state, view, px, py) {
  const { m } = sizes(view), tol = Math.max(18, m * 0.05);
  let best = null, bd = tol;
  if (state.point && state.point.z) { const p = zToPx(view, state.point.z), d = Math.hypot(p[0] - px, p[1] - py); if (d <= bd) { bd = d; best = 'point'; } }
  if (state.radius != null && state.radius > 0) { const p = zToPx(view, [state.radius, 0]), d = Math.hypot(p[0] - px, p[1] - py); if (d <= bd) { bd = d; best = 'radius'; } }
  return best;
}
// the radius R that a drag at (px, py) asks for (|v| of that pixel), kept inside the picture
export function radiusFromPx(view, px, py) {
  const v = pxToZ(view, px, py), [lv0, lv1] = lvRange(view);
  return Math.exp(clamp(Math.log(Math.max(Math.hypot(v[0], v[1]), 1e-12)), lv0 + 0.3, lv1 - 0.3));
}

// ---- the painter ----------------------------------------------------------------------------
const num = (x, d = 2) => (x >= 0 ? '' : '-') + Math.abs(x).toFixed(d);
const cstr = (c, d = 2) => `${num(c[0], d)} ${c[1] >= 0 ? '+' : '-'} ${Math.abs(c[1]).toFixed(d)}i`;
function poly(ctx, view, pts, close) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) { const p = zToPx(view, pts[i]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
  if (close && pts.length) { const p = zToPx(view, pts[0]); ctx.lineTo(p[0], p[1]); }
}
// pick an anchor on a polyline that is inside the canvas, near its middle
function anchorOn(view, pts, frac = 0.5, margin = 14) {
  const n = pts.length; if (n < 2) return null;
  for (const d of [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3, 0.4, -0.4]) {
    const i = clamp(Math.round((n - 1) * (frac + d)), 0, n - 1), p = zToPx(view, pts[i]);
    if (p[0] > margin && p[0] < view.w - margin && p[1] > margin && p[1] < view.h - margin) return p;
  }
  return null;
}
// the point of the polylines nearest to the pixel (tx, ty), inside the canvas
function anchorNear(view, curves, tx, ty, margin = 14) {
  let best = null, bd = Infinity;
  for (const pts of curves) for (const q of pts) {
    const p = zToPx(view, q);
    if (p[0] < margin || p[0] > view.w - margin || p[1] < margin || p[1] > view.h - margin) continue;
    const d = Math.hypot(p[0] - tx, p[1] - ty); if (d < bd) { bd = d; best = p; }
  }
  return best;
}
// returns { labels, segments }
export function draw(ctx, state, view) {
  const { fs, lw, m } = sizes(view), t = state.t == null ? 0 : state.t, lnr = state.lnr == null ? Math.log(R0) : state.lnr, s = state.s || 0;
  const labels = []; let segments = 0;
  const label = (text, color, p, prio = 5) => { if (p) labels.push({ text, color, anchorX: p[0], anchorY: p[1], prio }); };
  const stroke = (pts, color, width, dash, alpha, close) => {
    if (pts.length < 2) return;
    segments += pts.length - 1;
    ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha; ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.setLineDash(dash || []); poly(ctx, view, pts, close); ctx.stroke(); ctx.restore();
  };
  const dot = (p, rad, color, fill) => {
    ctx.save(); ctx.beginPath(); ctx.arc(p[0], p[1], rad, 0, TAU);
    if (fill) { ctx.fillStyle = color; ctx.fill(); }
    ctx.strokeStyle = fill ? '#101014' : color; ctx.lineWidth = fill ? lw * 0.8 : lw * 1.3; ctx.stroke(); ctx.restore();
  };
  ctx.save();
  // 1. lattice
  if (state.unroll) {
    const Lc = latticeCurves(t, lnr, view, s);
    ctx.save(); ctx.globalAlpha = 0.22; ctx.fillStyle = COL.lattice;
    poly(ctx, view, Lc.tile, true); ctx.fill(); ctx.restore();
    stroke(Lc.tile, '#FFFFFF', lw * 1.4, null, 0.95, true);
    for (const l of Lc.lines) stroke(l.pts, l.color, l.strong ? lw * 1.5 : lw * 0.8, l.id === 'lattice-ray' ? [lw * 3, lw * 2] : null, l.strong ? 1 : 0.7);
    for (const d of Lc.dots) { const p = zToPx(view, d.v); if (p[0] > 0 && p[0] < view.w && p[1] > 0 && p[1] < view.h) dot(p, lw * 1.8, COL.lattice, true); }
    for (const d of Lc.straight) { const p = zToPx(view, d.v); if (p[0] > 0 && p[0] < view.w && p[1] > 0 && p[1] < view.h) { ctx.save(); ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = lw; ctx.strokeRect(p[0] - lw * 2.2, p[1] - lw * 2.2, lw * 4.4, lw * 4.4); ctx.restore(); } }
    const inside = p => p && p[0] > 16 && p[0] < view.w - 16 && p[1] > 16 && p[1] < view.h - 16;
    const dd = Lc.dots.filter(d => inside(zToPx(view, d.v))).sort((a, b) => cabs(a.v) - cabs(b.v));
    const strong = Lc.lines.filter(l => l.strong).map(l => l.pts);
    label('lattice', COL.lattice, anchorNear(view, strong, view.w * 0.8, view.h * 0.8), 6);
    label('one tile', '#FFFFFF', anchorNear(view, [Lc.tile], view.w * 0.2, view.h * 0.8), 6);
    const sq = Lc.straight.map(d => zToPx(view, d.v)).find(inside);
    if (sq) label('straight', '#FFFFFF', sq, 7);
    void dd;
  }
  // 2. grid
  if (state.grid) {
    const al = state.gridT == null ? 1 : clamp(state.gridT, 0, 1);
    if (al > 0.01) {
      const G = gridCurves(t, lnr, view, s);
      for (const c of G) stroke(c.pts, c.color, c.dash ? lw * 0.9 : lw * 1.2, c.dash ? [lw * 4, lw * 3] : null, al * (c.dash ? 0.75 : 0.95));
      const tx = [['straight-circle', 'straight grid', 0.8, 0.9], ['spiral-circle', 'circles \u2192 spirals', 0.15, 0.15], ['spiral-ray', 'rays \u2192 spirals', 0.85, 0.15]];
      for (const [id, text, fx, fy] of tx) {
        const cs = G.filter(c => c.id === id); if (!cs.length) continue;
        label(text, cs[0].color, anchorNear(view, cs.map(c => c.pts), fx * view.w, fy * view.h), 6);
      }
    }
  }
  // 3. radius circle and spiral
  if (state.radius != null && state.radius > 0) {
    const C = circlePair(state.radius, t, lnr, s, view);
    stroke(C.straight, COL.radius, lw * 1.6, [lw * 4, lw * 3], 1, true);
    stroke(C.spiral, COL.spiral, lw * 2, null, 1);
    const hp = zToPx(view, C.handle);
    dot(hp, lw * 4.2, COL.radius, true);
    ctx.save(); ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(hp[0], hp[1], lw * 6.5, 0, TAU); ctx.stroke(); ctx.restore();
    label(`circle R=${C.R.toFixed(2)}`, COL.radius, hp, 3);
    const sp = anchorOn(view, C.spiral, 0.75) || anchorOn(view, C.spiral, 0.25);
    label('spiral', COL.spiral, sp, 3);
  }
  // 4. dragged point
  if (state.point && state.point.z) {
    const I = dragInfo(state.point.z, t, lnr, s), pp = zToPx(view, I.z);
    stroke(I.path, COL.path, lw * 1.6, null, 1);
    const p0 = zToPx(view, I.path[0]), p1 = zToPx(view, I.path[I.path.length - 1]);
    dot(p0, lw * 2, COL.path, false);
    // the small square: the unit square (grey) and its image under f' (rotated, scaled)
    const d = Math.max(10, m * 0.035), sc = clamp(I.fprimeAbs, 0.35, 2.8), th = -I.fprimeArg;  // canvas y is down
    const sqr = (k, ang) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => {
      const X = x * d * k, Y = y * d * k, c = Math.cos(ang), sn = Math.sin(ang);
      return [pp[0] + X * c - Y * sn, pp[1] + X * sn + Y * c];
    });
    const px4 = (pts, color, wd, dash) => {
      ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = wd; ctx.setLineDash(dash || []); ctx.beginPath();
      pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.lineTo(pts[0][0], pts[0][1]); ctx.stroke(); ctx.restore(); segments += 4;
    };
    px4(sqr(1, 0), '#FFFFFF', lw, [lw * 2, lw * 2]);
    const img = sqr(sc, th);
    ctx.save(); ctx.globalAlpha = 0.35; ctx.fillStyle = COL.square; ctx.beginPath();
    img.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.fill(); ctx.restore();
    px4(img, COL.square, lw * 1.6);
    dot(pp, lw * 3.5, COL.point, true);
    ctx.save(); ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(pp[0], pp[1], lw * 6, 0, TAU); ctx.stroke(); ctx.restore();
    label('z', COL.point, pp, 1);
    label(`|f'|=${I.fprimeAbs.toFixed(1)} ${(I.fprimeArg * 180 / Math.PI).toFixed(0)}\u00B0`, COL.square, img[1], 2);
    label(`k=${I.level}`, COL.point, [pp[0], pp[1] + 0.001], 4);
    label('path', COL.path, anchorOn(view, I.path, 0.5) || p1, 4);
  }
  // 5. the blank centre
  if (state.centre) {
    const c = zToPx(view, [0, 0]), r = Math.max(8, m * 0.03);
    ctx.save(); ctx.strokeStyle = COL.centre; ctx.lineWidth = lw * 1.3; ctx.setLineDash([lw * 2, lw * 2]);
    ctx.beginPath(); ctx.arc(c[0], c[1], r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(c[0] - r * 1.6, c[1]); ctx.lineTo(c[0] + r * 1.6, c[1]); ctx.moveTo(c[0], c[1] - r * 1.6); ctx.lineTo(c[0], c[1] + r * 1.6); ctx.stroke();
    ctx.restore(); segments += 3;
    const F = fixedPointInfo(t, lnr, view);
    label('z=0', COL.centre, c, 2);
    label('w \u2192 \u2212\u221E', COL.centre, [c[0] + 0.001, c[1]], 3);
    void F;
  }
  // 6. labels, placed last: short, close to their anchors, few, and a small share of the canvas
  const meas = (txt, size) => { ctx.font = `${size}px sans-serif`; return ctx.measureText(txt).width; };
  const phone = view.w <= 420, cap = phone ? 6 : 9, areaCap = 0.15 * view.w * view.h, pad = Math.round(fs * 0.3);
  const ranked = labels.map((l, i) => [l, i]).sort((a, b) => (a[0].prio - b[0].prio) || (a[1] - b[1])).map(x => x[0]);
  const picked = []; let area = 0;
  for (const l of ranked) {
    const a1 = (Math.ceil(meas(l.text, fs)) + 2 * pad) * Math.ceil(fs * 1.3);
    if (picked.length >= cap || area + a1 > areaCap) continue;
    picked.push(l); area += a1;
  }
  const placed = placeLabels(picked, view.w, view.h, meas, { fs, pad, maxDist: fs * 4.5 }).filter(l => l.placed);
  ctx.textBaseline = 'alphabetic';
  for (const L of placed) {
    if (L.leader) {
      ctx.save(); ctx.strokeStyle = L.color; ctx.lineWidth = lw * 0.8; ctx.globalAlpha = 0.9; ctx.beginPath();
      ctx.moveTo(L.anchorX, L.anchorY); ctx.lineTo(clamp(L.anchorX, L.x, L.x + L.w), clamp(L.anchorY, L.y, L.y + L.h)); ctx.stroke(); ctx.restore();
    }
    ctx.save(); ctx.fillStyle = 'rgba(12,12,16,0.78)'; ctx.fillRect(L.x, L.y, L.w, L.h);
    ctx.strokeStyle = L.color; ctx.lineWidth = 1; ctx.strokeRect(L.x, L.y, L.w, L.h);
    ctx.font = `${L.size}px sans-serif`; ctx.fillStyle = L.color; ctx.fillText(L.text, L.tx, L.ty); ctx.restore();
  }
  ctx.restore();
  return { labels: placed, segments };
}
