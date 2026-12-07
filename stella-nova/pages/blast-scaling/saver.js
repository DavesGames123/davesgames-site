// ============================================================================
//  BLAST SCALING  ·  saver.js  (ES module, window.snSaver)
// ----------------------------------------------------------------------------
//  The screensaver tour of the page. The shell (lib/screensaver.js) calls
//  snSaver.enter({ calm, seconds, caption, seed, label }) and gets back
//  { canvas, warmupMs }: one full-viewport 2D canvas that this file draws
//  with its own animation loop. snSaver.exit() takes it away again and the
//  page is as the visitor left it (scroll position, controls: nothing in the
//  page is touched, the canvas only covers it).
//
//  CONTENT. Abstract mathematics only: axes, points, circles and symbols,
//  drawn with the canvas font (no TeX). Three kinds of shot:
//    fit    points appear one by one on a log-log plot (made-up numbers that
//           follow R = (E t^2)^(1/5) with a little scatter), the camera
//           follows the newest point, then a line wobbles and settles on
//           them with slope 2/5 (or slope 1 in the 5/2 form)
//    front  a plain circle grows as t^(2/5) with a clock dial, a scale bar
//           and rings at earlier times, for one energy or for two energies
//           whose radii differ by a fixed ratio
//    exps   the three exponents of E, rho and t step one unit at a time
//           until the three leftover units are all zero
//  The numbers are in abstract units. No real data, names or events.
//
//  TOUR. planShots(seed, calm) is a seeded shuffle of every variant of every
//  kind, no kind twice in a row, each shot 5 to 12 s. The tour re-plans with
//  a new seed when the list is used up. Each shot sets the shell label plate.
//
//  FRAMING. clearRegion(W, H, band) is the clear middle band between the top
//  and bottom text of the plate (plateBand, lib/saver-clear.js) and the
//  column width of the 9:16 frame. Every shot is clipped to that region and
//  sized from it, so a 1280x800 frame and a 720x1280 frame both read well.
//  Everything is drawn as vectors through the camera each frame (no cached
//  raster is scaled).
//
//  GREP MAP
//    grep -n 'export function planShots'   the seeded shot plan
//    grep -n 'export function clearRegion' the clear band of the plate
//    grep -n 'export function fitCam'      camera of the plot shot
//    grep -n 'export function frontView'   camera of the circle shot
//    grep -n 'export function expCam'      camera of the exponent shot
//    grep -n 'function drawFit'            the three draw functions
//    grep -n 'window.snSaver'              the hook
// ============================================================================
import * as P from './physics.js';

// ---- seeded random ---------------------------------------------------------
export function makeRng(seed) {
  let s = ((seed >>> 0) ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sm = (u, a, b) => { const t = clamp((u - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- the shot plan -----------------------------------------------------------
export const KINDS = ['fit', 'front', 'exps'];
// logE is the log10 of an abstract energy; form 'half' plots (5/2) log R (slope 1).
export const FIT_VARIANTS = [{ logE: 0, form: 'log' }, { logE: 1.5, form: 'log' }, { logE: -1, form: 'half' }, { logE: 2.5, form: 'half' }];
// pair: a second circle with this many times the energy (32 gives twice the radius).
export const FRONT_VARIANTS = [{ E: 1 }, { E: 0.1 }, { E: 10 }, { E: 1, pair: 32 }, { E: 0.1, pair: 1024 }];
export const EXP_VARIANTS = [{ start: [0, 0, 0] }, { start: [10, -8, 2] }, { start: [-2, 2, -2] }, { start: [8, 0, -4] }];
export const VARIANTS = { fit: FIT_VARIANTS, front: FRONT_VARIANTS, exps: EXP_VARIANTS };
export const MIN_MS = 5000, MAX_MS = 12000;

// Shots in a seeded order. No kind twice in a row, and the first kind is not
// `avoid` (the kind that ended the last plan). Every variant is used once.
export function planShots(seed, calm = 0.7, avoid = null) {
  const r = makeRng(seed);
  const pools = {};
  for (const k of KINDS) pools[k] = shuffle(VARIANTS[k].map((_, i) => i), r);
  const out = []; let prev = avoid;
  for (;;) {
    const ks = KINDS.filter(k => k !== prev && pools[k].length);
    if (!ks.length) break;
    let tot = 0; for (const k of ks) tot += pools[k].length;
    let x = r() * tot, kind = ks[ks.length - 1];
    for (const k of ks) { x -= pools[k].length; if (x < 0) { kind = k; break; } }
    const v = pools[kind].pop();
    // 5 to 12 s; a calm tour leans to the middle and long end
    const u = r() * (1 - 0.5 * calm) + 0.3 * calm;
    out.push({ kind, v, dur: Math.round(MIN_MS + (MAX_MS - MIN_MS) * clamp(u, 0, 1)), seed: Math.floor(r() * 4294967296) >>> 0 });
    prev = kind;
  }
  return out;
}

// ---- framing -----------------------------------------------------------------
// The clear region of the frame, in CSS px. band = { t, b, w } from plateBand
// (the text above, the text below, the column width) or null (no shell).
export function clearRegion(W, H, band) {
  const t = band ? band.t : H * 0.18, b = band ? band.b : H * 0.18;
  const cw = band && band.w ? Math.min(W, band.w) : W;
  const pad = Math.round(Math.min(cw, H) * 0.02);
  const x = (W - cw) / 2 + pad, y = t + pad, w = Math.max(1, cw - 2 * pad), h = Math.max(1, H - t - b - 2 * pad);
  return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
}

// ---- shot 1: points and the slope line --------------------------------------
export const NPTS = 22;
export function fitData(variant, seed) {
  const r = makeRng(seed), half = variant.form === 'half';
  const pts = [];
  for (let i = 0; i < NPTS; i++) {
    const x = -2 + 3 * i / (NPTS - 1);                                   // log10 t, abstract units
    const logR = 0.2 * variant.logE + 0.4 * x + 0.025 * (r() + r() + r() - 1.5) * 2;
    pts.push({ x, y: half ? 2.5 * logR : logR });
  }
  const m = half ? 1 : 0.4;
  let mx = 0, my = 0; for (const p of pts) { mx += p.x; my += p.y; } mx /= NPTS; my /= NPTS;
  // the settled line: slope m through the mean of the points
  const c = my - m * mx;
  let lo = Infinity, hi = -Infinity; for (const p of pts) { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); }
  const s = Math.max(hi - lo, 0.6);
  return { pts, m, c, mx, my, half, B: { x0: -2.55, x1: 1.35, y0: lo - 0.4 * s, y1: hi + 0.25 * s }, m0: (half ? 1 : 0.4) + (r() < 0.5 ? -1 : 1) * (0.45 + 0.2 * r()) * (half ? 1.5 : 1) };
}
// Where the newest point is, as a position along the list (0..NPTS-1).
export const fitReveal = u => clamp((u - 0.08) / (0.62 - 0.08), 0, 1) * (NPTS - 1);
export function fitCam(d, u, region) {
  const B = d.B, bx = (B.x0 + B.x1) / 2, by = (B.y0 + B.y1) / 2;
  const k0 = Math.min(region.w / (B.x1 - B.x0), region.h / (B.y1 - B.y0));
  const f = sm(u, 0.04, 0.22) * (1 - sm(u, 0.6, 0.78));
  const pos = fitReveal(u), i = Math.min(NPTS - 2, Math.floor(pos)), q = pos - i;
  const tx = d.pts[i].x + (d.pts[i + 1].x - d.pts[i].x) * q, ty = d.pts[i].y + (d.pts[i + 1].y - d.pts[i].y) * q;
  const z = 1 + 1.1 * f;
  return { cx: bx + (tx - bx) * f, cy: by + (ty - by) * f, k: k0 * z, k0, z, tx, ty };
}
export const fitProject = (cam, region, wx, wy) => ({ x: region.cx + (wx - cam.cx) * cam.k, y: region.cy - (wy - cam.cy) * cam.k });
// Slope of the line while it settles: a damped wobble onto m.
export const fitSlope = (d, u) => { const s = clamp((u - 0.6) / 0.3, 0, 1); return d.m + (d.m0 - d.m) * Math.cos(s * 8) * Math.exp(-3 * s) * (1 - sm(s, 0.6, 1)); };

// ---- shot 2: the circle -------------------------------------------------------
// Time runs on a log scale from t = 0.01 to 1 over u = 0.06 .. 0.86.
export const frontTau = u => sm(u, 0.06, 0.86) * 0.5 + clamp((u - 0.06) / 0.8, 0, 1) * 0.5;
export const frontT = u => Math.pow(10, -2 + 2 * frontTau(u));
export const frontR = (E, t) => Math.pow(E * t * t, 0.2);
export function frontView(variant, u, region) {
  const Emax = variant.pair ? variant.E * variant.pair : variant.E;
  const rFinal = frontR(Emax, 1);
  const kFinal = 0.44 * Math.min(region.w, region.h) / rFinal;
  const z = 1 + 1.2 * (1 - sm(u, 0.06, 0.9));
  return { k: kFinal * z, kFinal, z, cx: region.cx, cy: region.cy, rFinal };
}
const niceLen = x => { const e = Math.pow(10, Math.floor(Math.log10(x))), m = x / e; return e * (m >= 5 ? 5 : m >= 2 ? 2 : 1); };
export const barLength = (k, region) => niceLen(0.18 * region.w / k);

// ---- shot 3: the exponents --------------------------------------------------
export const TARGET = [4, -4, 8];     // twentieths: a = 1/5, b = -1/5, c = 2/5
// A list of exponent triples (in twentieths), one unit step at a time, one
// exponent after another in a seeded order, ending where the units cancel.
export function exponentPath(start, seed) {
  const r = makeRng(seed), order = shuffle([0, 1, 2], r);
  const cur = start.slice(), path = [{ s: cur.slice(), k: order[0] }];
  for (const k of order) while (cur[k] !== TARGET[k]) { cur[k] += Math.sign(TARGET[k] - cur[k]); path.push({ s: cur.slice(), k }); }
  return path;
}
export const expProgress = u => clamp((u - 0.1) / 0.55, 0, 1);
export function expStep(path, u) { return Math.min(path.length - 1, Math.floor(expProgress(u) * path.length)); }
export function expLayout(region) {
  const cw = region.w / 3, cell = Math.min(cw * 0.84, region.h * 0.26);
  const col = j => region.x + cw * (j + 0.5);
  return { cw, cell, col, yE: region.y + region.h * 0.24, yR: region.y + region.h * 0.58, yF: region.y + region.h * 0.9 };
}
// Camera in screen px: a centre (where the world point cx,cy lands) and zoom z.
export function expCam(path, u, region) {
  const L = expLayout(region), i = expStep(path, u), prev = path[Math.max(0, i - 1)].k, now = path[i].k;
  const f = sm(u, 0.06, 0.16) * (1 - sm(u, 0.68, 0.8));
  const blend = i > 0 ? sm((expProgress(u) * path.length) % 1, 0, 0.5) : 1;
  const x = L.col(prev) + (L.col(now) - L.col(prev)) * blend, y = (L.yE + L.yR) / 2;
  return { cx: region.cx + (x - region.cx) * f, cy: region.cy + (y - region.cy) * f, z: 1 + 0.55 * f, x, y };
}

// ---- plate text (no real data, no names) --------------------------------------
export function plateFor(kind, variant) {
  if (kind === 'fit') {
    return variant.form === 'half'
      ? { title: 'A straight line on log paper', sub: 'Plot five halves of log R against log t and the slope becomes one.', eq: ['(5/2) log R = log t + const'], params: [{ name: 'slope', value: '1' }] }
      : { title: 'A power law on a log-log plot', sub: 'The points fall on a line, and the slope of the line is the exponent.', eq: ['log R = (2/5) log t + const'], params: [{ name: 'slope', value: '2/5' }] };
  }
  if (kind === 'front') {
    return variant.pair
      ? { title: 'Two circles, two energies', sub: `The energy ratio is ${variant.pair}, so the radii differ by a factor ${Math.round(Math.pow(variant.pair, 0.2))} at every time.`, eq: ['R = (E t² / ρ)^(1/5)'], params: [{ name: 'energy ratio', value: String(variant.pair) }, { name: 'radius ratio', value: String(Math.round(Math.pow(variant.pair, 0.2))) }] }
      : { title: 'A self-similar circle', sub: 'Every circle is the same shape: only the scale changes, as t to the two fifths.', eq: ['R = (E t² / ρ)^(1/5)'], params: [{ name: 'E', value: String(variant.E) }] };
  }
  return { title: 'Matching the units', sub: 'Step the three exponents until mass, length and time all cancel.', eq: ['R = E^a ρ^b t^c', 'a = 1/5,  b = −1/5,  c = 2/5'], params: [{ name: 'unknowns', value: '3' }, { name: 'solutions', value: '1' }] };
}

// ---- drawing --------------------------------------------------------------------
const SANS = 'Inter, system-ui, sans-serif', SERIF = '"STIX Two Text", Georgia, serif';
const COL = { bg: '#07080d', blue: '#8fd0ff', amber: '#ffc46b', ink: '#dde2ee', dim: '#8a92a6', grid: 'rgba(160,180,255,0.14)', axis: 'rgba(160,180,255,0.5)' };
const fsOf = region => clamp(Math.min(region.w, region.h) * 0.045, 12, 26);

function clipTo(g, r) { g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip(); }
function line(g, x0, y0, x1, y1) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
function circle(g, x, y, r, fill) { g.beginPath(); g.arc(x, y, Math.max(0.01, r), 0, 6.2832); fill ? g.fill() : g.stroke(); }
// text with an optional raised exponent; returns the width
function expr(g, x, y, parts, fs, color, align = 'center') {
  g.textBaseline = 'alphabetic';
  const w = parts.map(p => { g.font = (p[2] || SERIF_I(fs)); const a = g.measureText(p[0]).width; g.font = SANS_S(fs * 0.62); return a + (p[1] ? g.measureText(p[1]).width : 0); });
  const tot = w.reduce((a, b) => a + b, 0);
  let cx = align === 'center' ? x - tot / 2 : align === 'right' ? x - tot : x;
  g.fillStyle = color; g.textAlign = 'left';
  parts.forEach((p, i) => {
    g.font = p[2] || SERIF_I(fs); g.fillText(p[0], cx, y); const a = g.measureText(p[0]).width;
    if (p[1]) { g.font = SANS_S(fs * 0.62); g.fillText(p[1], cx + a, y - fs * 0.42); }
    cx += w[i];
  });
}
const SERIF_I = fs => `italic 500 ${fs}px ${SERIF}`, SANS_S = fs => `500 ${fs}px ${SANS}`;
function text(g, s, x, y, fs, color, align = 'left', font) { g.font = font || SANS_S(fs); g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(s, x, y); }

export function drawFit(g, shot, u, region) {
  const d = shot.data, cam = fitCam(d, u, region), B = d.B, fs = fsOf(region) * 0.8;
  const px = x => region.cx + (x - cam.cx) * cam.k, py = y => region.cy - (y - cam.cy) * cam.k;
  const xa = -2.3, ya = d.B.y0 + 0.12 * (B.y1 - B.y0);
  clipTo(g, region);
  g.lineWidth = 1; g.strokeStyle = COL.grid;
  for (let x = Math.ceil(B.x0); x <= B.x1; x++) line(g, px(x), py(ya), px(x), py(B.y1));
  const ys = d.half ? 0.5 : 0.2;
  for (let y = Math.ceil(ya / ys) * ys; y <= B.y1; y += ys) line(g, px(xa), py(y), px(B.x1), py(y));
  g.strokeStyle = COL.axis; g.lineWidth = 1.5; line(g, px(xa), py(ya), px(B.x1), py(ya)); line(g, px(xa), py(ya), px(xa), py(B.y1));
  for (let x = Math.ceil(xa); x <= B.x1; x++) text(g, String(x), px(x), py(ya) + fs * 1.3, fs, COL.dim, 'center');
  for (let y = Math.ceil(ya / ys) * ys; y <= B.y1; y += ys) text(g, y.toFixed(1), px(xa) - fs * 0.5, py(y) + fs * 0.35, fs, COL.dim, 'right');
  text(g, 'log t', px(B.x1) - fs * 0.5, py(ya) - fs * 0.6, fs * 1.1, COL.ink, 'right', `italic 500 ${fs * 1.1}px ${SERIF}`);
  text(g, d.half ? '(5/2) log R' : 'log R', px(xa) + fs * 0.6, py(B.y1) + fs * 1.4, fs * 1.1, COL.ink, 'left', `italic 500 ${fs * 1.1}px ${SERIF}`);
  // the line: wobbles onto its slope after the last point
  if (u > 0.6) {
    const m = fitSlope(d, u), a = sm(u, 0.6, 0.66);
    g.globalAlpha = a; g.lineWidth = Math.max(2, fs * 0.2); g.strokeStyle = COL.amber;
    line(g, px(xa), py(d.my + m * (xa - d.mx)), px(B.x1), py(d.my + m * (B.x1 - d.mx)));
    g.globalAlpha = 1;
  }
  // the points, one by one
  const pos = fitReveal(u), rad = Math.max(3, fs * 0.3);
  g.fillStyle = COL.blue;
  for (let i = 0; i < NPTS; i++) {
    const a = clamp(pos - i + 0.6, 0, 1); if (a <= 0 && !(u > 0.62)) continue;
    const s = u > 0.62 ? 1 : sm(a, 0, 1);
    circle(g, px(d.pts[i].x), py(d.pts[i].y), rad * s, true);
  }
  if (u < 0.64) { g.strokeStyle = COL.amber; g.lineWidth = 1.5; g.globalAlpha = 0.8; circle(g, px(cam.tx), py(cam.ty), rad * 2.1, false); g.globalAlpha = 1; }
  // slope triangle once the line has settled
  const sa = sm(u, 0.86, 0.94);
  if (sa > 0) {
    g.globalAlpha = sa; g.strokeStyle = COL.ink; g.lineWidth = 1.5;
    const x0 = 0.1, x1 = 0.1 + 1, y0 = d.my + d.m * (x0 - d.mx), y1 = d.my + d.m * (x1 - d.mx);
    g.beginPath(); g.moveTo(px(x0), py(y0)); g.lineTo(px(x1), py(y0)); g.lineTo(px(x1), py(y1)); g.stroke();
    text(g, '1', (px(x0) + px(x1)) / 2, py(y0) + fs * 1.3, fs * 1.1, COL.ink, 'center');
    text(g, d.half ? '1' : '2/5', px(x1) + fs * 0.5, (py(y0) + py(y1)) / 2 + fs * 0.35, fs * 1.1, COL.amber, 'left');
    g.globalAlpha = 1;
  }
  g.restore();
}

export function drawFront(g, shot, u, region) {
  const v = shot.variant, cam = frontView(v, u, region), t = frontT(u), fs = fsOf(region);
  const Es = v.pair ? [v.E, v.E * v.pair] : [v.E];
  clipTo(g, region);
  const cx = cam.cx, cy = cam.cy, Rb = frontR(Es[Es.length - 1], t);
  // fixed gas dots: bright inside the front
  for (const d of shot.dots) {
    const inside = Math.hypot(d.x, d.y) * cam.rFinal < Rb;
    g.fillStyle = inside ? `rgba(255,214,150,${0.6 * d.k})` : `rgba(150,165,200,${0.3 * d.k})`;
    g.fillRect(cx + d.x * cam.rFinal * cam.k - 1, cy + d.y * cam.rFinal * cam.k - 1, 2, 2);
  }
  // rings at earlier times, equally spaced in log time
  g.lineWidth = 1; g.strokeStyle = 'rgba(143,208,255,0.22)';
  for (let i = 0; i <= 8; i++) { const te = Math.pow(10, -2 + i * 0.25); if (te >= t) break; for (const E of Es) circle(g, cx, cy, frontR(E, te) * cam.k, false); }
  Es.forEach((E, j) => {
    const R = frontR(E, t) * cam.k, col = j === 0 ? COL.blue : COL.amber;
    g.lineWidth = Math.max(2.5, fs * 0.18); g.strokeStyle = col; circle(g, cx, cy, R, false);
    const a = 3.6 + j * 0.0; // label angle (radians), lower left
    const lbl = v.pair ? (j === 0 ? 'E' : v.pair + ' E') : 'E = ' + E;
    if (R > fs * 2.2) text(g, lbl, cx + Math.cos(a) * R * 0.78, cy + Math.sin(a) * R * 0.78 + fs * 0.3, fs, col, 'center', SERIF_I(fs));
  });
  // radius arm of the outer circle with its label
  const Ro = frontR(Es[Es.length - 1], t) * cam.k;
  g.lineWidth = 1.5; g.strokeStyle = COL.amber; line(g, cx, cy, cx + Ro * 0.7071, cy - Ro * 0.7071);
  if (Ro > fs * 2.5) text(g, 'R', cx + Ro * 0.36 + fs * 0.4, cy - Ro * 0.36 - fs * 0.3, fs * 1.2, COL.amber, 'left', SERIF_I(fs * 1.2));
  // scale bar, a round length in world units
  const L = barLength(cam.k, region), bl = L * cam.k, bx = region.x + fs, by = region.y + region.h - fs * 1.6;
  g.strokeStyle = COL.ink; g.lineWidth = 2; line(g, bx, by, bx + bl, by); line(g, bx, by - 6, bx, by + 6); line(g, bx + bl, by - 6, bx + bl, by + 6);
  text(g, `${L} length units`, bx, by - fs * 0.7, fs * 0.8, COL.ink);
  // clock dial: one hand on a log scale, and the digital time
  const kr = Math.min(region.w, region.h) * 0.085, kx = region.x + region.w - kr - fs, ky = region.y + kr + fs * 0.8;
  g.strokeStyle = 'rgba(160,180,255,0.5)'; g.lineWidth = 2; circle(g, kx, ky, kr, false);
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832 - 1.5708; line(g, kx + Math.cos(a) * kr * 0.85, ky + Math.sin(a) * kr * 0.85, kx + Math.cos(a) * kr, ky + Math.sin(a) * kr); }
  const ha = frontTau(u) * 6.2832 - 1.5708; g.strokeStyle = COL.amber; g.lineWidth = 3; line(g, kx, ky, kx + Math.cos(ha) * kr * 0.8, ky + Math.sin(ha) * kr * 0.8);
  text(g, 't = ' + t.toFixed(t < 0.1 ? 3 : 2), kx, ky + kr + fs * 1.4, fs, COL.ink, 'center');
  g.restore();
}

export function drawExps(g, shot, u, region) {
  const path = shot.path, i = expStep(path, u), st = path[i].s, cam = expCam(path, u, region), L = expLayout(region), fs = fsOf(region);
  const res = P.residual(st[0], st[1], st[2]), locked = res.every(v => v === 0);
  const names = [[['E', '', SERIF_I(fs)]], [['ρ', '', SERIF_I(fs)]], [['t', '', SERIF_I(fs)]]];
  const unit = ['M', 'L', 'T'], ex = ['a', 'b', 'c'];
  clipTo(g, region);
  g.translate(region.cx, region.cy); g.scale(cam.z, cam.z); g.translate(-cam.cx, -cam.cy);
  const since = (expProgress(u) * path.length) % 1, pulse = i > 0 && expProgress(u) < 1 ? 1 - since : 0;
  for (let j = 0; j < 3; j++) {
    const x = L.col(j), w = L.cell * 0.9, h = L.cell * 0.55, active = path[i].k === j && expProgress(u) < 1;
    // exponent cell
    g.lineWidth = 2; g.strokeStyle = active ? COL.amber : 'rgba(160,180,255,0.5)';
    if (active) { g.fillStyle = `rgba(255,196,107,${0.1 + 0.15 * pulse})`; g.fillRect(x - w / 2, L.yE - h / 2, w, h); }
    g.strokeRect(x - w / 2, L.yE - h / 2, w, h);
    expr(g, x, L.yE + fs * 0.35, [[ex[j] + ' = ' + P.fracStr(P.frac(st[j], 20)), '', SANS_S(fs * 1.1)]], fs * 1.1, COL.ink);
    text(g, 'exponent of', x, L.yE - h / 2 - fs * 1.2, fs * 0.7, COL.dim, 'center');
    expr(g, x, L.yE - h / 2 - fs * 0.15, names[j], fs, COL.blue);
    // leftover unit cell
    const zero = res[j] === 0;
    g.strokeStyle = zero ? COL.amber : 'rgba(160,180,255,0.35)'; g.lineWidth = zero ? 3 : 1.5;
    if (zero) { g.fillStyle = 'rgba(255,196,107,0.12)'; g.fillRect(x - w / 2, L.yR - h / 2, w, h); }
    g.strokeRect(x - w / 2, L.yR - h / 2, w, h);
    text(g, P.fracStr(P.frac(res[j], 20)), x, L.yR + fs * 0.38, fs * 1.1, zero ? COL.amber : COL.ink, 'center');
    text(g, `${unit[j]} left over`, x, L.yR - h / 2 - fs * 0.35, fs * 0.7, COL.dim, 'center');
  }
  const f = k => P.fracStr(P.frac(st[k], 20));
  expr(g, region.cx, L.yF, [['R ' + (locked ? '=' : '~') + ' ', '', SERIF_I(fs * 1.1)], ['E', f(0), SERIF_I(fs * 1.1)], [' ρ', f(1), SERIF_I(fs * 1.1)], [' t', f(2), SERIF_I(fs * 1.1)]], fs * 1.1, locked ? COL.amber : COL.ink);
  if (locked) { g.globalAlpha = sm(u, 0.66, 0.74); text(g, 'the units cancel', region.cx, L.yR + L.cell * 0.55 + fs * 1.7, fs * 0.9, COL.amber, 'center'); g.globalAlpha = 1; }
  g.restore();
}

// ---- the hook ---------------------------------------------------------------------
let S = null;
function startShot(now) {
  if (S.i >= S.plan.length) { const last = S.plan[S.plan.length - 1]; S.cycle++; S.plan = planShots(S.seed + S.cycle * 7919, S.calm, last ? last.kind : null); S.i = 0; }
  const p = S.plan[S.i++], v = VARIANTS[p.kind][p.v], r = makeRng(p.seed);
  const shot = { kind: p.kind, variant: v, dur: p.dur, t0: now };
  if (p.kind === 'fit') shot.data = fitData(v, p.seed);
  else if (p.kind === 'front') shot.dots = Array.from({ length: 320 }, () => { const a = r() * 6.2832, q = Math.sqrt(r()) * 1.2; return { x: Math.cos(a) * q, y: Math.sin(a) * q, k: 0.5 + r() * 0.5 }; });
  else shot.path = exponentPath(v.start, p.seed);
  S.shot = shot;
  try { S.label(plateFor(p.kind, v)); } catch (e) { /* no shell */ }
}
function frame(now) {
  if (!S) return;
  S.raf = requestAnimationFrame(frame);
  if (S.bandFn && now - S.bandAt > 300) { S.bandAt = now; const b = S.bandFn(innerHeight); if (b) S.band = b; }
  const c = S.canvas, dpr = Math.min(2, devicePixelRatio || 1), cw = Math.round(innerWidth * dpr), ch = Math.round(innerHeight * dpr);
  if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = COL.bg; g.fillRect(0, 0, innerWidth, innerHeight);
  const shot = S.shot, el = now - shot.t0, u = clamp(el / shot.dur, 0, 1), region = clearRegion(innerWidth, innerHeight, S.band);
  (shot.kind === 'fit' ? drawFit : shot.kind === 'front' ? drawFront : drawExps)(g, shot, u, region);
  const FADE = 600, a = el < FADE ? 1 - el / FADE : el > shot.dur - FADE ? (el - (shot.dur - FADE)) / FADE : 0;
  if (a > 0) { g.globalAlpha = Math.min(1, a); g.fillStyle = COL.bg; g.fillRect(0, 0, innerWidth, innerHeight); g.globalAlpha = 1; }
  if (el >= shot.dur) startShot(now);
}
if (typeof window !== 'undefined') window.snSaver = {
  enter(o = {}) {
    if (S) this.exit();
    const seed = (o.seed >>> 0) || ((Date.now() & 0xffffff) + 1), calm = clamp(o.calm ?? 0.7, 0, 1);
    const st = document.createElement('style'); st.id = 'bsSaverStyle';
    st.textContent = 'html,body{cursor:none;overflow:hidden}#bsSaver{position:fixed;inset:0;width:100vw;height:100vh;display:block;z-index:100000;background:#07080d}';
    document.head.append(st);
    const canvas = document.createElement('canvas'); canvas.id = 'bsSaver'; document.body.append(canvas);
    S = { seed, calm, cycle: 0, plan: planShots(seed, calm), i: 0, canvas, style: st, scrollY: window.scrollY, label: typeof o.label === 'function' ? o.label : () => {}, band: null, bandFn: null, bandAt: 0, shot: null };
    import('../../lib/saver-clear.js').then(m => { if (S) S.bandFn = m.plateBand; }).catch(() => { /* no shell: the centre band */ });
    startShot(performance.now());
    S.raf = requestAnimationFrame(frame);
    return { canvas, warmupMs: 300 };
  },
  exit() {
    if (!S) return;
    cancelAnimationFrame(S.raf);
    try { S.label(null); } catch (e) { /* the shell is gone */ }
    const y = S.scrollY;
    S.canvas.remove(); S.style.remove(); S = null;
    window.scrollTo(0, y);
  },
  debug() { return S && S.shot ? { kind: S.shot.kind, dur: S.shot.dur, order: S.plan.map(p => p.kind + p.v).join(' ') } : null; },
};
