// ============================================================================
//  SIM KIT  ·  widgets/sim-kit/house2d.js — the calm house look of a 2D sim
// ----------------------------------------------------------------------------
//  Drawing helpers for the pendulum and bead pages, so that the pages keep
//  one look: a dark backdrop, thin steel rods and wires, shaded spheres,
//  and a thin trail that fades with age. The colours come from the theme
//  tokens of core.THEMES: one accent (t.accent) for the tracked body, steel
//  (t.wall) for the rest, and muted (t.dim) for secondary marks.
//
//  COST. A sphere is rendered once to a sprite for each colour, radius and
//  material, then copied with drawImage. A trail is TRAIL_ALPHA.length
//  strokes (one path for each age band, no style change inside a path) from
//  a typed ring buffer of the page. The backdrop gradient is cached.
//
//    backdrop(ctx, theme, w, h, view, gs)    view: centre of the soft light;
//                                            gs: grid spacing, 0 for none
//    trail(ctx, v, tx, ty, tN, TL, stride, off, color, width, dx, dy)
//    rods(ctx, v, x, y, theme, width, alpha, dx, dy)
//    wire(ctx, v, pts, theme, width)         pts: [[x, y], ...] in world units
//    ring(ctx, X, Y, R, theme, width)        a circular wire, screen units
//    pivot(ctx, X, Y, theme, dpr)
//    ball(ctx, X, Y, R, color, glass, alpha) glass: true for the glass look
//    halo(ctx, X, Y, R, color)               the optional Glow control
//    houseColors(id, theme)                  'house' or any kit palette id
//    housePalette(extra)                     the palette control, 'house' first
//
//  grep -n targets: "export function backdrop", "export function trail",
//  "function sprite", "export function ball", "export function houseColors"
// ============================================================================
import * as K from './core.js';

export const HOUSE = 'house';
export const TRAIL_ALPHA = [0.1, 0.26, 0.48, 0.78];   // oldest band first
const TAU = Math.PI * 2;

// ---- colour ------------------------------------------------------------------
function parse(c) {
  if (c[0] === '#') { const n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  return c.match(/[\d.]+/g).slice(0, 3).map(Number);
}
export function mix(a, b, t) {
  const p = parse(a), q = parse(b);
  return '#' + [0, 1, 2].map(i => Math.round(p[i] + (q[i] - p[i]) * t).toString(16).padStart(2, '0')).join('');
}
const rgba = (c, a) => { const p = parse(c); return `rgba(${p[0]},${p[1]},${p[2]},${a})`; };

const houseCache = new Map();
// The colours of a palette id. 'house' reads the theme: accent, steel, muted.
export function houseColors(id, t) {
  if (id !== HOUSE) return K.paletteColors(id);
  let c = houseCache.get(t.id);
  if (!c) { c = [t.accent, t.wall, t.dim]; houseCache.set(t.id, c); }
  return c;
}
export function housePalette(extra = {}) {
  const night = K.themeById('night');
  const house = { id: HOUSE, label: 'House', colors: [night.accent, night.wall, night.dim] };
  const base = K.paletteControl(HOUSE);
  return Object.assign(base, { options: [house].concat(base.options), random: false }, extra);
}

// ---- backdrop -----------------------------------------------------------------
const bgCache = new WeakMap();
export function backdrop(ctx, t, w, h, view, gs = 0) {
  const r = view && view.rect;
  const cx = r ? r.x + r.w / 2 : w / 2, cy = r ? r.y + r.h / 2 : h / 2;
  const key = `${t.id}|${w}|${h}|${cx}|${cy}`;
  let c = bgCache.get(ctx);
  if (!c || c.key !== key) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.65);
    g.addColorStop(0, t.bg2); g.addColorStop(1, t.bg);
    c = { key, g }; bgCache.set(ctx, c);
  }
  ctx.fillStyle = c.g; ctx.fillRect(0, 0, w, h);
  if (!view || !gs) return;
  ctx.strokeStyle = t.grid; ctx.lineWidth = 1; ctx.beginPath();
  for (let x = 0; x <= view.w + 1e-9; x += gs) { const X = Math.round(view.X(x)) + 0.5; ctx.moveTo(X, view.Y(0)); ctx.lineTo(X, view.Y(view.h)); }
  for (let y = 0; y <= view.h + 1e-9; y += gs) { const Y = Math.round(view.Y(y)) + 0.5; ctx.moveTo(view.X(0), Y); ctx.lineTo(view.X(view.w), Y); }
  ctx.stroke();
}

// ---- lines --------------------------------------------------------------------
// A trail from a ring buffer of TL samples. Sample j of body `off` is at
// index j * stride + off. tN counts all samples written.
export function trail(ctx, v, tx, ty, tN, TL, stride, off, color, width, dx = 0, dy = 0) {
  const N = Math.min(tN, TL);
  if (N < 2) return;
  const bands = TRAIL_ALPHA.length, first = tN - N;
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
  for (let b = 0; b < bands; b++) {
    const a = Math.floor((N - 1) * b / bands), e = Math.floor((N - 1) * (b + 1) / bands);
    if (e <= a) continue;
    ctx.globalAlpha = TRAIL_ALPHA[b];
    ctx.beginPath();
    for (let k = a; k <= e; k++) {
      const j = ((first + k) % TL) * stride + off, X = v.X(tx[j] + dx), Y = v.Y(ty[j] + dy);
      if (k === a) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
export function rods(ctx, v, x, y, t, width, alpha = 0.55, dx = 0, dy = 0) {
  ctx.strokeStyle = t.wall; ctx.globalAlpha = alpha; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(v.X(x[0] + dx), v.Y(y[0] + dy));
  for (let i = 1; i < x.length; i++) ctx.lineTo(v.X(x[i] + dx), v.Y(y[i] + dy));
  ctx.stroke(); ctx.globalAlpha = 1;
}
export function wire(ctx, v, pts, t, width) {
  ctx.strokeStyle = t.wall; ctx.globalAlpha = 0.42; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let k = 0; k < pts.length; k++) { const X = v.X(pts[k][0]), Y = v.Y(pts[k][1]); if (k) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }
  ctx.stroke(); ctx.globalAlpha = 1;
}
export function ring(ctx, X, Y, R, t, width) {
  ctx.strokeStyle = t.wall; ctx.globalAlpha = 0.42; ctx.lineWidth = width;
  ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
}
export function pivot(ctx, X, Y, t, dpr = 1) {
  ctx.fillStyle = t.bg; ctx.strokeStyle = t.wall; ctx.lineWidth = 1.5 * dpr;
  ctx.beginPath(); ctx.arc(X, Y, 5 * dpr, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.fillStyle = t.wall; ctx.beginPath(); ctx.arc(X, Y, 1.6 * dpr, 0, TAU); ctx.fill();
}

// ---- spheres ------------------------------------------------------------------
const sprites = new Map();
const MAX_SPRITES = 256;   // speed colouring and a resize make new keys
function makeCanvas(n) {
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(n, n);
  c.width = c.height = n;
  return c;
}
function disc(g, x, y, r, fill) { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
function radial(g, x0, y0, r0, x1, y1, r1, stops) {
  const gr = g.createRadialGradient(x0, y0, r0, x1, y1, r1);
  for (const [at, c] of stops) gr.addColorStop(at, c);
  return gr;
}
function paint(g, mode, c, R, o) {
  if (mode === 'halo') { disc(g, o, o, R * 3, radial(g, o, o, R * 0.6, o, o, R * 3, [[0, rgba(c, 0.28)], [1, rgba(c, 0)]])); return; }
  // a soft contact glow just outside the body
  disc(g, o, o, R * 1.5, radial(g, o, o, R * 0.9, o, o, R * 1.5, [[0, rgba(c, 0.16)], [1, rgba(c, 0)]]));
  const lx = o - R * 0.36, ly = o - R * 0.42;
  if (mode === 'glass') {
    disc(g, o, o, R, radial(g, lx, ly, 0, o, o, R, [[0, rgba(mix(c, '#ffffff', 0.5), 0.55)], [0.55, rgba(c, 0.2)], [1, rgba(c, 0.62)]]));
    g.strokeStyle = rgba(mix(c, '#ffffff', 0.35), 0.9); g.lineWidth = Math.max(1, R * 0.09);
    g.beginPath(); g.arc(o, o, R - g.lineWidth / 2, 0, TAU); g.stroke();
  } else {
    disc(g, o, o, R, radial(g, lx, ly, R * 0.05, o - R * 0.1, o - R * 0.12, R * 1.15,
      [[0, mix(c, '#ffffff', 0.7)], [0.32, c], [0.82, mix(c, '#000000', 0.45)], [1, mix(c, '#000000', 0.62)]]));
  }
  // the small specular point
  disc(g, lx, ly, R * 0.22, radial(g, lx, ly, 0, lx, ly, R * 0.22, [[0, 'rgba(255,255,255,0.85)'], [1, 'rgba(255,255,255,0)']]));
}
function sprite(mode, color, R) {
  const key = `${mode}|${color}|${R}`;
  let s = sprites.get(key);
  if (!s) {
    if (sprites.size >= MAX_SPRITES) sprites.clear();
    const half = Math.ceil(R * (mode === 'halo' ? 3 : 1.5)) + 1;
    s = { c: makeCanvas(half * 2), half };
    paint(s.c.getContext('2d'), mode, color, R, half);
    sprites.set(key, s);
  }
  return s;
}
export function ball(ctx, X, Y, R, color, glass = false, alpha = 1) {
  const s = sprite(glass ? 'glass' : 'metal', color, Math.max(2, Math.round(R)));
  ctx.globalAlpha = alpha; ctx.drawImage(s.c, X - s.half, Y - s.half); ctx.globalAlpha = 1;
}
export function halo(ctx, X, Y, R, color) {
  const s = sprite('halo', color, Math.max(2, Math.round(R)));
  ctx.drawImage(s.c, X - s.half, Y - s.half);
}
