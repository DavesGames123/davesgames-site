// ============================================================================
//  FREE ENERGY DIAGRAMS  ·  draw.js   (canvas helpers, no page state)
// ----------------------------------------------------------------------------
//  fit(canvas) sizes a canvas to its CSS box and returns {ctx, W, H}.
//  A Frame maps reaction coordinate x (0..1) and G (kJ/mol) to pixels.
//  Everything draws on a plain 2D context so tests can run it on a mock.
// ============================================================================
import * as P from './physics.js';

export const COL = { r: '#62c4ff', dg: '#ffd666', bar: '#ff9a62', p: '#86dc7c', s: '#e889dc', h: '#a8a4ff', ink: '#dfe3ec', dim: '#8b92a2', grid: 'rgba(160,175,255,0.12)', bg: '#10131c' };
const fin = (...a) => a.every(Number.isFinite);

export function fit(canvas) {
  const dpr = Math.min(2, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
  const r = canvas.getBoundingClientRect();
  const W = Math.max(60, r.width || 320), H = Math.max(60, r.height || 240);
  const w = Math.round(W * dpr), h = Math.round(H * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = canvas.getContext('2d');
  if (ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, W, H };
}

export class Frame {
  // box: left, top, width, height in px. g0..g1 the G range. x0..x1 the reaction coordinate range.
  constructor(W, H, g0, g1, o = {}) {
    this.W = W; this.H = H; this.g0 = g0; this.g1 = g1 === g0 ? g0 + 1 : g1;
    this.l = o.l ?? Math.min(46, W * 0.14); this.r = o.r ?? 10; this.t = o.t ?? 12; this.b = o.b ?? 30;
    this.x0 = o.x0 ?? 0; this.x1 = o.x1 ?? 1;
  }
  X(x) { return this.l + (x - this.x0) / (this.x1 - this.x0) * (this.W - this.l - this.r); }
  Y(g) { return this.t + (this.g1 - g) / (this.g1 - this.g0) * (this.H - this.t - this.b); }
  G(py) { return this.g1 - (py - this.t) / (this.H - this.t - this.b) * (this.g1 - this.g0); }
  XI(px) { return this.x0 + (px - this.l) / (this.W - this.l - this.r) * (this.x1 - this.x0); }
}

export function clear(ctx, W, H) { ctx.clearRect(0, 0, W, H); ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, W, H); }

export function text(ctx, s, x, y, o = {}) {
  if (!fin(x, y)) return;
  ctx.font = o.font || '12px Inter, system-ui, sans-serif';
  ctx.fillStyle = o.color || COL.ink; ctx.textAlign = o.align || 'left'; ctx.textBaseline = o.base || 'alphabetic';
  ctx.fillText(String(s), x, y);
}

// axes with a G scale (ticks every `step` kJ/mol) and the x label
export function axes(ctx, F, o = {}) {
  const step = o.step || 20;
  ctx.lineWidth = 1; ctx.strokeStyle = COL.grid;
  for (let g = Math.ceil(F.g0 / step) * step; g <= F.g1 + 1e-9; g += step) {
    const y = F.Y(g); ctx.beginPath(); ctx.moveTo(F.l, y); ctx.lineTo(F.W - F.r, y); ctx.stroke();
    text(ctx, o.fmt ? o.fmt(g) : g, F.l - 6, y + 4, { align: 'right', color: COL.dim, font: '10px ui-monospace, Menlo, monospace' });
  }
  for (const [x, lab] of o.xticks || []) { const px = F.X(x); if (!fin(px)) continue; ctx.strokeStyle = COL.grid; ctx.beginPath(); ctx.moveTo(px, F.t); ctx.lineTo(px, F.H - F.b); ctx.stroke(); text(ctx, lab, px, F.H - F.b + 13, { align: 'center', color: COL.dim, font: '10px ui-monospace, Menlo, monospace' }); }
  ctx.strokeStyle = 'rgba(200,210,255,0.5)';
  ctx.beginPath(); ctx.moveTo(F.l, F.t); ctx.lineTo(F.l, F.H - F.b); ctx.lineTo(F.W - F.r, F.H - F.b); ctx.stroke();
  text(ctx, o.xlabel ?? 'reaction coordinate →', (F.l + F.W - F.r) / 2, F.H - (o.xlabelDy ?? 8), { align: 'center', color: COL.dim, font: '11px Inter, system-ui, sans-serif' });
  ctx.save(); ctx.translate(11, (F.t + F.H - F.b) / 2); ctx.rotate(-Math.PI / 2);
  text(ctx, o.ylabel ?? 'G (kJ/mol)', 0, 0, { align: 'center', color: COL.dim, font: '11px Inter, system-ui, sans-serif' });
  ctx.restore();
}

// the curve through stationary points, from x = x0 to x1 (in frame coordinates)
export function curve(ctx, F, points, o = {}) {
  const n = o.n || 120, xa = o.xa ?? points[0].x - 0.08, xb = o.xb ?? points[points.length - 1].x + 0.08;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const x = xa + (xb - xa) * i / n, px = F.X(x), py = F.Y(P.profile(points, x));
    if (!fin(px, py)) continue;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = o.color || COL.ink; ctx.lineWidth = o.width || 2.4;
  ctx.setLineDash ? ctx.setLineDash(o.dash || []) : 0; ctx.stroke(); ctx.setLineDash ? ctx.setLineDash([]) : 0;
}

export function level(ctx, F, x0, x1, g, color, o = {}) {
  if (!fin(F.X(x0), F.X(x1), F.Y(g))) return;
  ctx.strokeStyle = color; ctx.lineWidth = o.width || 1.2; ctx.setLineDash ? ctx.setLineDash(o.dash ?? [4, 4]) : 0;
  ctx.beginPath(); ctx.moveTo(F.X(x0), F.Y(g)); ctx.lineTo(F.X(x1), F.Y(g)); ctx.stroke(); ctx.setLineDash ? ctx.setLineDash([]) : 0;
}

// vertical double arrow between two G values at x, with a label beside it
export function arrow(ctx, F, x, ga, gb, color, label, o = {}) {
  const px = F.X(x), ya = F.Y(ga), yb = F.Y(gb);
  if (!fin(px, ya, yb)) return;
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(px, ya); ctx.lineTo(px, yb); ctx.stroke();
  const d = yb < ya ? 1 : -1;   // head at b
  for (const [y, s] of [[yb, d], [ya, -d]]) { ctx.beginPath(); ctx.moveTo(px, y); ctx.lineTo(px - 4, y + 7 * s); ctx.lineTo(px + 4, y + 7 * s); ctx.closePath(); ctx.fill(); }
  if (label) text(ctx, label, px + (o.dx ?? 8), (ya + yb) / 2 + 4, { color, align: o.align || 'left', font: '600 12px Inter, system-ui, sans-serif' });
}

export function dot(ctx, x, y, r, color, o = {}) {
  if (!fin(x, y, r)) return;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  if (o.stroke) { ctx.strokeStyle = o.stroke; ctx.lineWidth = 1.5; ctx.stroke(); }
}

export function bar(ctx, x, y, w, h, color) { if (fin(x, y, w, h)) { ctx.fillStyle = color; ctx.fillRect(x, y, Math.max(0, w), Math.max(0, h)); } }

// a stacked fraction bar: parts [{f, color, label}] across x..x+w
export function stack(ctx, x, y, w, h, parts) {
  let a = x;
  for (const p of parts) { const pw = Math.max(0, p.f) * w; bar(ctx, a, y, pw, h, p.color); if (p.label && pw > 34) text(ctx, p.label, a + pw / 2, y + h / 2 + 4, { align: 'center', color: '#07080d', font: '600 11px Inter, system-ui, sans-serif' }); a += pw; }
  ctx.strokeStyle = 'rgba(200,210,255,0.4)'; ctx.lineWidth = 1; ctx.strokeRect(x, y, w, h);
}

// range of G values for a list of profiles with a margin
export function gRange(lists, pad = 0.14) {
  let lo = Infinity, hi = -Infinity;
  for (const pts of lists) for (const p of pts) { lo = Math.min(lo, p.G); hi = Math.max(hi, p.G); }
  const m = Math.max(10, (hi - lo) * pad);
  return [lo - m, hi + m];
}

// a "nice" tick step for a range
export function niceStep(range, n = 5) {
  const raw = Math.abs(range) / n, e = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / e;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e;
}
