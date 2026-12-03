// ============================================================================
//  RIEMANN ZETA  ·  draw.js  (canvas painters, no DOM)
// ----------------------------------------------------------------------------
//  Each painter takes a 2D context g that is already scaled to CSS pixels, a
//  rectangle R = { x, y, w, h } to fill, and an options object. The page
//  widgets (main.js) and the screensaver (saver.js) both call them, so the
//  page and the saver show the same drawings.
//
//    drawMapOverlay  the strip, the critical line, the pole, the zeros, the axes,
//                    on top of the domain colouring
//    drawWalk        the vector walk of a Dirichlet series, an η series or an
//                    Euler product, with the value ζ(s) marked
//    drawReal        ζ(x) on the real line, with the partial sums
//    drawCurve       the image of a vertical line s = σ + it under ζ
//    drawSym         s, 1−s and the conjugates, with the functional equation
//    drawZ           Hardy's Z(t), θ(t), the zeros and the Gram points
//    drawCount       the staircase N(T) against θ(T)/π + 1
//    drawPsi         ψ(x) against Riemann's formula with N zeros
//
//  grep -n 'export function draw' draw.js
// ============================================================================
import * as E from './engine.js';

export const COL = { m1: '#62c4ff', m2: '#ff9a62', m3: '#86dc7c', m4: '#e889dc', m5: '#ffd666', m6: '#a8a4ff',
  bg: '#07080d', panel: '#0d1018', ink: '#dfe3ec', dim: '#8b92a2', axis: 'rgba(170,180,230,0.30)', grid: 'rgba(170,180,230,0.09)' };
const SANS = 'Inter, system-ui, -apple-system, sans-serif', SERIF = '"STIX Two Text", "Times New Roman", serif';
export const font = (px, serif, italic) => `${italic ? 'italic ' : ''}${px}px ${serif ? SERIF : SANS}`;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export function txt(g, s, x, y, o = {}) {
  g.font = font(o.px || 12, o.serif, o.italic); g.fillStyle = o.col || COL.dim;
  g.textAlign = o.align || 'left'; g.textBaseline = o.base || 'alphabetic'; g.fillText(s, x, y);
}
function line(g, x0, y0, x1, y1, col, w = 1, dash) {
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.strokeStyle = col; g.lineWidth = w;
  g.setLineDash(dash || []); g.stroke(); g.setLineDash([]);
}
function dot(g, x, y, r, col, ring) {
  g.beginPath(); g.arc(x, y, r, 0, E.TAU);
  if (ring) { g.strokeStyle = col; g.lineWidth = 1.5; g.stroke(); } else { g.fillStyle = col; g.fill(); }
}
export const fmt = (v, d = 3) => {
  if (!isFinite(v)) return v > 0 ? '∞' : v < 0 ? '−∞' : 'NaN';
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e6)) return v.toExponential(2).replace('e', '·10^').replace('+', '').replace('^-', '^−');
  return (v < 0 ? '−' : '') + a.toFixed(d);
};
// a "nice" step near target
export function niceStep(span, n) {
  const raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
}
export function panel(g, R) { g.fillStyle = COL.panel; g.fillRect(R.x, R.y, R.w, R.h); }
// linear map of a data box onto R, with padding
function mapper(R, x0, x1, y0, y1, pad = { l: 40, r: 12, t: 12, b: 26 }) {
  const w = R.w - pad.l - pad.r, h = R.h - pad.t - pad.b;
  return { X: x => R.x + pad.l + (x - x0) / (x1 - x0) * w, Y: y => R.y + pad.t + (1 - (y - y0) / (y1 - y0)) * h,
    x0, x1, y0, y1, L: R.x + pad.l, T: R.y + pad.t, W: w, H: h, inv: px => x0 + (px - R.x - pad.l) / w * (x1 - x0) };
}
function axes(g, m, o = {}) {
  const xs = niceStep(m.x1 - m.x0, Math.max(3, m.W / 90)), ys = niceStep(m.y1 - m.y0, Math.max(3, m.H / 50));
  g.save(); g.beginPath(); g.rect(m.L - 1, m.T - 1, m.W + 2, m.H + 2); g.clip();
  for (let x = Math.ceil(m.x0 / xs) * xs; x <= m.x1 + 1e-9; x += xs) line(g, m.X(x), m.T, m.X(x), m.T + m.H, Math.abs(x) < 1e-9 ? COL.axis : COL.grid);
  for (let y = Math.ceil(m.y0 / ys) * ys; y <= m.y1 + 1e-9; y += ys) line(g, m.L, m.Y(y), m.L + m.W, m.Y(y), Math.abs(y) < 1e-9 ? COL.axis : COL.grid);
  g.restore();
  for (let x = Math.ceil(m.x0 / xs) * xs; x <= m.x1 + 1e-9; x += xs) txt(g, (+x.toFixed(6)).toString().replace('-', '−'), m.X(x), m.T + m.H + 15, { align: 'center', px: 11 });
  for (let y = Math.ceil(m.y0 / ys) * ys; y <= m.y1 + 1e-9; y += ys) txt(g, (+y.toFixed(6)).toString().replace('-', '−'), m.L - 6, m.Y(y) + 4, { align: 'right', px: 11 });
}
function clipTo(g, m) { g.save(); g.beginPath(); g.rect(m.L, m.T, m.W, m.H); g.clip(); }
function poly(g, pts, col, w = 1.5) {
  g.beginPath(); let pen = false;
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i], y = pts[i + 1];
    if (!isFinite(x) || !isFinite(y)) { pen = false; continue; }
    if (pen) g.lineTo(x, y); else { g.moveTo(x, y); pen = true; }
  }
  g.strokeStyle = col; g.lineWidth = w; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
}
const mix = (a, b, t) => `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;
const RGB = { m1: [98, 196, 255], m2: [255, 154, 98], m3: [134, 220, 124], m4: [232, 137, 220], m5: [255, 214, 102], m6: [168, 164, 255] };

// ---- the map ------------------------------------------------------------------
// view = { cx, cy, ppu }: the centre in the s-plane and pixels per unit
export function mapXY(R, v) { return { X: re => R.x + R.w / 2 + (re - v.cx) * v.ppu, Y: im => R.y + R.h / 2 - (im - v.cy) * v.ppu,
  re: x => v.cx + (x - R.x - R.w / 2) / v.ppu, im: y => v.cy - (y - R.y - R.h / 2) / v.ppu }; }
export function drawMapOverlay(g, R, v, o = {}) {
  const M = mapXY(R, v), zs = o.zeros || [];
  g.save(); g.beginPath(); g.rect(R.x, R.y, R.w, R.h); g.clip();
  if (o.strip !== false) {
    g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(M.X(0), R.y, M.X(1) - M.X(0), R.h);
    line(g, M.X(0), R.y, M.X(0), R.y + R.h, 'rgba(255,255,255,0.35)', 1, [2, 4]);
    line(g, M.X(1), R.y, M.X(1), R.y + R.h, 'rgba(255,255,255,0.35)', 1, [2, 4]);
    line(g, M.X(0.5), R.y, M.X(0.5), R.y + R.h, COL.m5, 1.5, [7, 5]);
  }
  line(g, R.x, M.Y(0), R.x + R.w, M.Y(0), 'rgba(255,255,255,0.28)', 1);
  // ticks
  const xs = niceStep(R.w / v.ppu, Math.max(3, R.w / 110)), ys = niceStep(R.h / v.ppu, Math.max(3, R.h / 80));
  g.fillStyle = 'rgba(7,8,13,0.55)';
  for (let x = Math.ceil(M.re(R.x) / xs) * xs; x <= M.re(R.x + R.w); x += xs) {
    const px = M.X(x); line(g, px, R.y + R.h - 6, px, R.y + R.h, 'rgba(255,255,255,0.6)');
    txt(g, String(+x.toFixed(6)).replace('-', '−'), px, R.y + R.h - 10, { align: 'center', px: 11, col: 'rgba(255,255,255,0.85)' });
  }
  for (let y = Math.ceil(M.im(R.y + R.h) / ys) * ys; y <= M.im(R.y); y += ys) {
    const py = M.Y(y); line(g, R.x, py, R.x + 6, py, 'rgba(255,255,255,0.6)');
    txt(g, String(+y.toFixed(6)).replace('-', '−') + 'i', R.x + 9, py + 4, { px: 11, col: 'rgba(255,255,255,0.85)' });
  }
  // pole, trivial zeros
  const lab = (s, x, y, col) => txt(g, s, x, y, { px: 13, serif: true, italic: true, col, align: 'center' });
  dot(g, M.X(1), M.Y(0), 5, '#ffffff'); dot(g, M.X(1), M.Y(0), 7.5, 'rgba(255,255,255,0.7)', true);
  if (o.labels !== false && M.X(1) > R.x && M.X(1) < R.x + R.w) lab('pole at 1', M.X(1) + 34, M.Y(0) - 12, '#fff');
  for (let k = 1; k <= 12; k++) {
    const x = M.X(-2 * k);
    if (x < R.x - 8) break;
    if (x < R.x + R.w + 8) { dot(g, x, M.Y(0), 4, 'rgba(7,8,13,0.9)'); dot(g, x, M.Y(0), 4, COL.m6, true); if (k === 1 && o.labels !== false && v.ppu > 14) lab('trivial zeros', x - 4, M.Y(0) - 12, COL.m6); }
  }
  // nontrivial zeros, and their mirror images (conjugates)
  let shown = 0;
  for (let k = 0; k < zs.length; k++) {
    for (const sg of [1, -1]) {
      const px = M.X(0.5), py = M.Y(sg * zs[k]);
      if (py < R.y - 10 || py > R.y + R.h + 10) continue;
      dot(g, px, py, 4.6, 'rgba(7,8,13,0.85)'); dot(g, px, py, 3.4, COL.m3);
      if (o.labels !== false && sg === 1 && v.ppu > 9 && shown < 14) { shown++; txt(g, `ρ${k + 1}  t = ${zs[k].toFixed(3)}`, px + 10, py + 4, { px: 11.5, col: 'rgba(206,245,200,0.95)' }); }
    }
  }
  if (o.probe) {
    const px = M.X(o.probe[0]), py = M.Y(o.probe[1]);
    line(g, px - 10, py, px + 10, py, '#fff', 1.2); line(g, px, py - 10, px, py + 10, '#fff', 1.2); dot(g, px, py, 14, 'rgba(255,255,255,0.8)', true);
  }
  g.restore();
}

// ---- the walk ------------------------------------------------------------------
// o = { pts: [[re,im]...] partial sums (starting from the first), target:[re,im], mode, shown }
export function drawWalk(g, R, o) {
  panel(g, R);
  const pts = [[0, 0], ...o.pts.slice(0, o.shown || o.pts.length)], T = o.target;
  let xa = 0, xb = 0, ya = 0, yb = 0;
  for (const p of pts) { xa = Math.min(xa, p[0]); xb = Math.max(xb, p[0]); ya = Math.min(ya, p[1]); yb = Math.max(yb, p[1]); }
  if (T && isFinite(T[0]) && isFinite(T[1])) { xa = Math.min(xa, T[0]); xb = Math.max(xb, T[0]); ya = Math.min(ya, T[1]); yb = Math.max(yb, T[1]); }
  const cx = (xa + xb) / 2, cy = (ya + yb) / 2, half = Math.max(0.6, (xb - xa) / 2, (yb - ya) / 2) * 1.18;
  const sc = Math.min(R.w, R.h) / (2 * half) * 0.94, X = x => R.x + R.w / 2 + (x - cx) * sc, Y = y => R.y + R.h / 2 - (y - cy) * sc;
  // axes
  line(g, R.x, Y(0), R.x + R.w, Y(0), COL.axis); line(g, X(0), R.y, X(0), R.y + R.h, COL.axis);
  const st = niceStep(2 * half, 5);
  for (let v = Math.ceil((cx - half * R.w / Math.min(R.w, R.h)) / st) * st; v < cx + half * R.w / Math.min(R.w, R.h); v += st) if (Math.abs(v) > 1e-9) { line(g, X(v), R.y, X(v), R.y + R.h, COL.grid); txt(g, String(+v.toFixed(6)).replace('-', '−'), X(v), Y(0) + 14, { px: 10.5, align: 'center' }); }
  for (let v = Math.ceil((cy - half) / st) * st; v < cy + half; v += st) if (Math.abs(v) > 1e-9) { line(g, R.x, Y(v), R.x + R.w, Y(v), COL.grid); txt(g, String(+v.toFixed(6)).replace('-', '−') + 'i', X(0) + 5, Y(v) - 3, { px: 10.5 }); }
  const n = pts.length - 1;
  for (let k = 1; k <= n; k++) {
    const t = n > 1 ? (k - 1) / (n - 1) : 0;
    line(g, X(pts[k - 1][0]), Y(pts[k - 1][1]), X(pts[k][0]), Y(pts[k][1]), mix(RGB.m1, RGB.m4, t), n > 80 ? 1.2 : 1.8);
  }
  if (n <= 60) for (let k = 0; k <= n; k++) dot(g, X(pts[k][0]), Y(pts[k][1]), 2.4, 'rgba(255,255,255,0.7)');
  const last = pts[n];
  dot(g, X(last[0]), Y(last[1]), 4.5, '#fff');
  if (T && isFinite(T[0]) && isFinite(T[1])) {
    const tx = X(T[0]), ty = Y(T[1]);
    dot(g, tx, ty, 9, COL.m5, true); line(g, tx - 14, ty, tx + 14, ty, COL.m5, 1); line(g, tx, ty - 14, tx, ty + 14, COL.m5, 1);
    txt(g, o.label || 'ζ(s)', tx + 12, ty - 10, { px: 14, serif: true, italic: true, col: COL.m5 });
  }
}

// ---- the real line ---------------------------------------------------------------
// o = { x0, x1, partial: M or 0, probe }
export function drawReal(g, R, o) {
  panel(g, R);
  const y0 = -4, y1 = 6, m = mapper(R, o.x0, o.x1, y0, y1);
  axes(g, m);
  clipTo(g, m);
  g.fillStyle = 'rgba(134,220,124,0.06)'; g.fillRect(m.X(1), m.T, m.X(o.x1) - m.X(1), m.H);
  line(g, m.X(1), m.T, m.X(1), m.T + m.H, 'rgba(255,255,255,0.5)', 1, [4, 4]);
  const n = Math.max(120, Math.round(m.W)), a = [], b = [], c = [];
  for (let i = 0; i <= n; i++) {
    const x = o.x0 + (o.x1 - o.x0) * i / n;
    if (Math.abs(x - 1) < 1e-6) { a.push(NaN, NaN); continue; }
    a.push(m.X(x), m.Y(clamp(E.zeta(x, 0)[0], -50, 50)));
  }
  // split the curve at the pole
  const left = [], right = [];
  for (let i = 0; i < a.length; i += 2) { const x = o.x0 + (o.x1 - o.x0) * (i / 2) / n; (x < 1 ? left : right).push(a[i], a[i + 1]); }
  poly(g, left, COL.m1, 2.2); poly(g, right, COL.m1, 2.2);
  if (o.partial) {
    for (let i = 0; i <= n; i++) {
      const x = Math.max(o.x0, 0.05) + (o.x1 - Math.max(o.x0, 0.05)) * i / n;
      let s = 0; for (let k = 1; k <= o.partial; k++) s += Math.pow(k, -x);
      b.push(m.X(x), m.Y(clamp(s, -50, 50)));
    }
    poly(g, b, COL.m2, 1.6);
  }
  g.restore();
  for (let k = 1; k <= 5; k++) if (-2 * k >= o.x0) { dot(g, m.X(-2 * k), m.Y(0), 4, COL.m6); }
  const mark = (x, y, s, dx = 8, dy = -8) => { if (x >= o.x0 && x <= o.x1) { dot(g, m.X(x), m.Y(y), 3.6, '#fff'); txt(g, s, m.X(x) + dx, m.Y(y) + dy, { px: 12, serif: true, italic: true, col: '#e8e8f4' }); } };
  mark(0, -0.5, 'ζ(0) = −½', 8, 18); mark(-1, -1 / 12, 'ζ(−1) = −1/12', 6, 18); mark(2, Math.PI ** 2 / 6, 'ζ(2) = π²/6', 8, -8);
  txt(g, 'pole', m.X(1) + 6, m.T + 14, { px: 12, serif: true, italic: true, col: '#ffffffcc' });
  if (o.x0 < -2.2) txt(g, 'trivial zeros', m.X(-2) - 4, m.Y(0) + 17, { px: 11.5, col: COL.m6, align: 'center' });
  if (o.probe != null) {
    const px = m.X(o.probe), z = E.zeta(o.probe, 0)[0];
    line(g, px, m.T, px, m.T + m.H, 'rgba(255,255,255,0.35)', 1);
    if (isFinite(z) && Math.abs(z) < 60) dot(g, px, m.Y(clamp(z, y0, y1)), 4.5, COL.m5);
  }
  return m;
}

// ---- the image of a line ----------------------------------------------------------
// The curve t -> ζ(σ + it) for t in [t0, t1] as xy pairs
export function lineImage(sigma, t0, t1, perUnit = 24) {
  const n = Math.max(2, Math.ceil((t1 - t0) * perUnit)), out = new Float64Array((n + 1) * 2);
  for (let i = 0; i <= n; i++) { const z = E.zeta(sigma, t0 + (t1 - t0) * i / n), f = isFinite(z[0]); out[2 * i] = f ? z[0] : NaN; out[2 * i + 1] = f ? z[1] : NaN; }
  return out;
}
// horizontal segment t fixed, σ from a to b
export function hLineImage(t, a, b, n = 60) {
  const out = new Float64Array((n + 1) * 2);
  for (let i = 0; i <= n; i++) { const z = E.zeta(a + (b - a) * i / n, t), f = isFinite(z[0]); out[2 * i] = f ? z[0] : NaN; out[2 * i + 1] = f ? z[1] : NaN; }
  return out;
}
// o = { curve (xy), frac (0..1 of the curve drawn), sigma, t1, half (view half-width), ghosts: [{sigma, xy, col}], grid: [{xy,col}], zerosHit }
export function drawCurve(g, R, o) {
  panel(g, R);
  const half = o.half, sc = Math.min(R.w, R.h) / (2 * half) * 0.96, cx = R.x + R.w / 2, cy = R.y + R.h / 2;
  const X = x => cx + (x - (o.cx || 0)) * sc, Y = y => cy - y * sc;
  line(g, R.x, Y(0), R.x + R.w, Y(0), COL.axis); line(g, X(0), R.y, X(0), R.y + R.h, COL.axis);
  const st = niceStep(2 * half, 6);
  for (let v = st; v < half * 1.8; v += st) for (const s of [-1, 1]) {
    line(g, X(s * v), R.y, X(s * v), R.y + R.h, COL.grid); line(g, R.x, Y(s * v), R.x + R.w, Y(s * v), COL.grid);
    txt(g, String(s * v).replace('-', '−'), X(s * v), Y(0) + 14, { px: 10.5, align: 'center' });
  }
  g.save(); g.beginPath(); g.rect(R.x, R.y, R.w, R.h); g.clip();
  const toPix = xy => { const a = new Array(xy.length); for (let i = 0; i < xy.length; i += 2) { a[i] = X(xy[i]); a[i + 1] = Y(xy[i + 1]); } return a; };
  for (const gr of o.grid || []) poly(g, toPix(gr.xy), gr.col, 1.1);
  for (const gh of o.ghosts || []) poly(g, toPix(gh.xy), gh.col, 1.1);
  const xy = o.curve, n = xy.length / 2 - 1, upto = Math.max(1, Math.floor(n * o.frac));
  // curve, in colour from blue (early t) to pink (late t), in runs of a few segments
  const run = Math.max(2, Math.ceil(n / 160));
  for (let i = 0; i < upto; i += run) {
    const j = Math.min(upto, i + run), seg = [];
    for (let k = i; k <= j; k++) seg.push(X(xy[2 * k]), Y(xy[2 * k + 1]));
    poly(g, seg, mix(RGB.m1, RGB.m4, i / n), o.thick || 2);
  }
  let k0 = upto; while (k0 > 0 && !isFinite(xy[2 * k0])) k0--;
  const hx = X(xy[2 * k0]), hy = Y(xy[2 * k0 + 1]);
  if (isFinite(hx) && isFinite(hy)) { dot(g, hx, hy, 7, 'rgba(255,255,255,0.18)'); dot(g, hx, hy, 3.6, '#fff'); }
  dot(g, X(0), Y(0), 5, '#07080d'); dot(g, X(0), Y(0), 5, o.zerosHit ? COL.m3 : COL.m5, true);
  if (o.zerosHit) dot(g, X(0), Y(0), 3, COL.m3);
  g.restore();
  txt(g, 'w = ζ(σ + it)', R.x + R.w - 10, R.y + R.h - 10, { px: 13, serif: true, italic: true, col: COL.dim, align: 'right' });
  // inset: the s-plane strip with the line that is drawn
  const iw = Math.min(88, R.w * 0.26), ih = Math.min(104, R.h * 0.3), ix = R.x + 10, iy = R.y + 10;
  g.fillStyle = 'rgba(7,8,13,0.78)'; g.fillRect(ix, iy, iw, ih);
  g.strokeStyle = COL.axis; g.lineWidth = 1; g.strokeRect(ix + 0.5, iy + 0.5, iw, ih);
  const sx = s => ix + 8 + (s + 0.25) / 1.75 * (iw - 16);
  g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(sx(0), iy + 8, sx(1) - sx(0), ih - 16);
  line(g, sx(0.5), iy + 8, sx(0.5), iy + ih - 8, COL.m5, 1, [3, 3]);
  line(g, sx(o.sigma), iy + 8, sx(o.sigma), iy + 8 + (ih - 16) * clamp(o.frac, 0.02, 1), '#fff', 2);
  txt(g, 's-plane', ix + iw / 2, iy + ih + 12, { px: 10.5, align: 'center' });
}

// ---- symmetry ----------------------------------------------------------------------
// half-height of the plane, in steps so the picture does not rescale on every move
export const symExtent = b => [5, 9, 17, 32, 44].find(e => e >= Math.abs(b) + 1) || 44;
// o = { s:[re,im], zeros:[t...] }
export function drawSym(g, R, o) {
  panel(g, R);
  const [a, b] = o.s, ext = symExtent(b), sc = Math.min(R.w, R.h) / (2 * ext), cx = R.x + R.w / 2, cy = R.y + R.h / 2;
  const X = re => cx + (re - 0.5) * sc, Y = im => cy - im * sc;
  g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(X(0), R.y, X(1) - X(0), R.h);
  line(g, X(0.5), R.y, X(0.5), R.y + R.h, COL.m5, 1.4, [7, 5]); line(g, R.x, Y(0), R.x + R.w, Y(0), COL.axis);
  line(g, X(0), R.y, X(0), R.y + R.h, 'rgba(255,255,255,0.25)', 1, [2, 4]); line(g, X(1), R.y, X(1), R.y + R.h, 'rgba(255,255,255,0.25)', 1, [2, 4]);
  for (const z of o.zeros || []) if (Math.abs(z) < ext) { dot(g, X(0.5), Y(z), 2.8, COL.m3); dot(g, X(0.5), Y(-z), 2.8, COL.m3); }
  const P = [[a, b, 's', COL.m1], [1 - a, -b, '1 − s̄', COL.m4], [1 - a, b, '1 − s', COL.m2], [a, -b, 's̄', COL.m6]];
  line(g, X(a), Y(b), X(1 - a), Y(b), 'rgba(255,255,255,0.3)', 1, [3, 4]);
  line(g, X(a), Y(-b), X(1 - a), Y(-b), 'rgba(255,255,255,0.3)', 1, [3, 4]);
  line(g, X(a), Y(b), X(a), Y(-b), 'rgba(255,255,255,0.3)', 1, [3, 4]);
  line(g, X(1 - a), Y(b), X(1 - a), Y(-b), 'rgba(255,255,255,0.3)', 1, [3, 4]);
  for (const [re, im, name, col] of P) { dot(g, X(re), Y(im), 6, col); txt(g, name, X(re) + 9, Y(im) - 8, { px: 14, serif: true, italic: true, col }); }
  txt(g, 'Re s = ½', X(0.5) + 6, R.y + 16, { px: 12, col: COL.m5 });
}

// ---- Hardy Z -------------------------------------------------------------------------
// o = { t0, t1, zeros, grams:[{n,t}], showTheta, probe }
export function drawZ(g, R, o) {
  panel(g, R);
  const n = Math.max(80, Math.round(R.w * 1.4)), zs = new Float64Array(n + 1);
  let zm = 1;
  for (let i = 0; i <= n; i++) { zs[i] = E.hardyZ(o.t0 + (o.t1 - o.t0) * i / n); zm = Math.max(zm, Math.abs(zs[i])); }
  zm = Math.ceil(zm * 1.08 * 2) / 2;
  const m = mapper(R, o.t0, o.t1, -zm, zm, { l: 40, r: o.showTheta ? 40 : 12, t: 14, b: 26 });
  axes(g, m);
  clipTo(g, m);
  const pts = []; for (let i = 0; i <= n; i++) pts.push(m.X(o.t0 + (o.t1 - o.t0) * i / n), m.Y(zs[i]));
  // fill between the curve and zero, blue above, pink below
  for (const [sgn, col] of [[1, 'rgba(98,196,255,0.13)'], [-1, 'rgba(232,137,220,0.13)']]) {
    g.beginPath(); g.moveTo(m.X(o.t0), m.Y(0));
    for (let i = 0; i <= n; i++) g.lineTo(pts[2 * i], m.Y(sgn * Math.max(0, sgn * zs[i])));
    g.lineTo(m.X(o.t1), m.Y(0)); g.closePath(); g.fillStyle = col; g.fill();
  }
  for (const gp of o.grams || []) if (gp.t >= o.t0 && gp.t <= o.t1) line(g, m.X(gp.t), m.T, m.X(gp.t), m.T + m.H, 'rgba(232,137,220,0.45)', 1, [2, 4]);
  let tl = null;
  if (o.showTheta) {
    const tv = []; let lo = Infinity, hi = -Infinity;
    for (let i = 0; i <= n; i++) { const v = E.theta(o.t0 + (o.t1 - o.t0) * i / n) / Math.PI; tv.push(v); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const span = Math.max(1e-6, hi - lo), Yt = v => m.T + m.H * (1 - ((v - lo) / span * 0.92 + 0.04));
    const step = Math.max(1, Math.round(niceStep(span, 6)));
    tl = [];
    for (let k = Math.ceil(lo / step) * step; k <= hi; k += step) { line(g, m.L, Yt(k), m.L + m.W, Yt(k), 'rgba(168,164,255,0.22)', 1, [2, 4]); tl.push([k, Yt(k)]); }
    const th = []; for (let i = 0; i <= n; i++) th.push(m.X(o.t0 + (o.t1 - o.t0) * i / n), Yt(tv[i]));
    poly(g, th, COL.m6, 1.6);
  }
  poly(g, pts, COL.m1, 2);
  g.restore();
  if (tl) for (const [k, y] of tl) txt(g, String(k), m.L + m.W + 6, y + 4, { px: 11, col: COL.m6 });
  for (const z of o.zeros || []) if (z >= o.t0 && z <= o.t1) { dot(g, m.X(z), m.Y(0), 4.8, '#07080d'); dot(g, m.X(z), m.Y(0), 3.4, COL.m3); }
  for (const gp of o.grams || []) if (gp.t >= o.t0 && gp.t <= o.t1 && (o.t1 - o.t0) < 70) txt(g, 'g' + String(gp.n).replace(/\d/g, d => '₀₁₂₃₄₅₆₇₈₉'[d]).replace('-', '₋'), m.X(gp.t), m.T + m.H - 5, { px: 10.5, col: COL.m4, align: 'center' });
  if (o.probe != null && o.probe >= o.t0 && o.probe <= o.t1) {
    const px = m.X(o.probe), z = E.hardyZ(o.probe);
    line(g, px, m.T, px, m.T + m.H, 'rgba(255,255,255,0.35)'); dot(g, px, m.Y(z), 4.5, COL.m5);
  }
  txt(g, 'Z(t)', m.L + 6, m.T + 14, { px: 14, serif: true, italic: true, col: COL.m1 });
  if (o.showTheta) txt(g, 'θ(t)/π', m.L + m.W - 6, m.T + 14, { px: 13, serif: true, italic: true, col: COL.m6, align: 'right' });
  return m;
}

// ---- N(T) ----------------------------------------------------------------------------
// o = { T, zeros }
export function drawCount(g, R, o) {
  panel(g, R);
  const T = o.T, top = Math.ceil(E.riemannN(T) * 1.04 + 1), m = mapper(R, 0, T, 0, top);
  axes(g, m); clipTo(g, m);
  const sm = []; for (let i = 0; i <= 200; i++) { const t = Math.max(9, T * i / 200); sm.push(m.X(t), m.Y(Math.max(0, E.riemannN(t)))); }
  poly(g, sm, COL.m6, 1.8);
  // staircase
  const zs = o.zeros.filter(z => z <= T); g.beginPath(); g.moveTo(m.X(0), m.Y(0));
  zs.forEach((z, k) => { g.lineTo(m.X(z), m.Y(k)); g.lineTo(m.X(z), m.Y(k + 1)); });
  g.lineTo(m.X(T), m.Y(zs.length)); g.strokeStyle = COL.m3; g.lineWidth = 2; g.stroke();
  g.restore();
  txt(g, 'N(T)', m.L + 6, m.T + 14, { px: 14, serif: true, italic: true, col: COL.m3 });
  txt(g, 'θ(T)/π + 1', m.L + 6, m.T + 32, { px: 13, serif: true, italic: true, col: COL.m6 });
  // residual strip S(T) = N(T) - θ/π - 1, beneath, in the lower fifth
  const rs = R.h * 0.2; g.save(); g.beginPath(); g.rect(m.L, m.T + m.H - rs, m.W, rs); g.clip();
  g.fillStyle = 'rgba(7,8,13,0.7)'; g.fillRect(m.L, m.T + m.H - rs, m.W, rs);
  const mid = m.T + m.H - rs / 2, k = rs / 3;
  line(g, m.L, mid, m.L + m.W, mid, COL.axis);
  const sp = []; for (let i = 0; i <= 400; i++) { const t = Math.max(9.7, T * i / 400); let c = 0; for (const z of zs) if (z <= t) c++; sp.push(m.X(t), mid - (c - E.riemannN(t)) * k); }
  poly(g, sp, COL.m5, 1.3); g.restore();
  txt(g, 'S(T)', m.L + m.W - 6, m.T + m.H - 6, { px: 12, serif: true, italic: true, col: COL.m5, align: 'right' });
}

// ---- ψ and the explicit formula -------------------------------------------------------
// o = { X, K, zeros, mode: 'psi' | 'dev', psiAt: array of ψ(n) cumulative for n=0..X }
export function drawPsi(g, R, o) {
  panel(g, R);
  const X = o.X, dev = o.mode === 'dev', ex = []; 
  const fx = x => (dev ? -x : 0), samples = Math.max(160, Math.round(R.w * 1.6));
  let lo = Infinity, hi = -Infinity;
  const exact = o.psiAt, val = x => exact[Math.floor(x)] + fx(x);
  for (let n = 2; n <= X; n++) { lo = Math.min(lo, exact[n] - (dev ? n : 0), exact[n - 1] - (dev ? n : 0)); hi = Math.max(hi, exact[n] - (dev ? n : 0)); }
  for (let i = 0; i <= samples; i++) { const x = 2 + (X - 2) * i / samples; const v = E.psiExplicit(x, o.zeros, o.K) + fx(x); ex.push(x, v); if (isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  const padv = (hi - lo) * 0.08 || 1; const m = mapper(R, 2, X, lo - padv, hi + padv, { l: 46, r: 12, t: 12, b: 26 });
  axes(g, m); clipTo(g, m);
  // the staircase
  g.beginPath(); g.moveTo(m.X(2), m.Y(val(2)));
  for (let n = 3; n <= X; n++) { g.lineTo(m.X(n), m.Y(val(n - 1))); g.lineTo(m.X(n), m.Y(val(n))); }
  g.lineTo(m.X(X), m.Y(val(X))); g.strokeStyle = 'rgba(223,227,236,0.55)'; g.lineWidth = 1.4; g.stroke();
  const p = []; for (let i = 0; i < ex.length; i += 2) p.push(m.X(ex[i]), m.Y(ex[i + 1]));
  poly(g, p, COL.m3, 2);
  g.restore();
  txt(g, dev ? 'ψ(x) − x' : 'ψ(x)', m.L + 6, m.T + 14, { px: 14, serif: true, italic: true, col: COL.ink });
  txt(g, o.K ? `first ${o.K} zeros` : 'no zeros: x − ln 2π − ½ ln(1 − x⁻²)', m.L + m.W - 6, m.T + 14, { px: 12.5, col: COL.m3, align: 'right' });
}
