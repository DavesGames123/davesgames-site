// ============================================================================
//  THE BASEL PROBLEM  ·  charts.js — the canvas figures (no DOM except heat())
// ----------------------------------------------------------------------------
//  Each painter draws one figure into the box (0, 0, W, H) of a 2D context.
//  The page widgets and the screensaver call the same painters, so a figure
//  on the page and the same figure in the saver are one piece of code.
//  A painter reads its numbers from engine.js and draws vectors only.
//
//  COLOURS  the six math colours of lib/sci.css. The same colour marks the
//  same quantity in the TeX above each figure.
//
//  GREP MAP
//    grep -n 'export function drawSine'       proof 1: partial products
//    grep -n 'export function drawFourier'    proof 2: Fourier sums, energy bars
//    grep -n 'export function drawSquare'     proof 3: the square, the rotation
//    grep -n 'export function drawCauchy'     proof 4: three curves, squeeze
//    grep -n 'export function drawLight'      proof 5: lighthouses on a circle
//    grep -n 'export function drawLattice'    proof 6: visible lattice points
//    grep -n 'export function drawConverge'   S_N and Euler–Maclaurin
//    grep -n 'export function drawZetaK'      zeta(2k)
// ============================================================================
import * as E from './engine.js';

export const C = { m1: '#62c4ff', m2: '#ff9a62', m3: '#86dc7c', m4: '#e889dc', m5: '#ffd666', m6: '#a8a4ff',
  ink: '#dfe3ec', dim: '#8b92a2', grid: 'rgba(160,175,255,0.11)', axis: 'rgba(190,200,255,0.38)', bg: '#07080d', panel: '#10131c' };
const SANS = 'Inter, system-ui, sans-serif', SERIF = "'STIX Two Text', 'Times New Roman', serif";
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fs = (W, k = 1) => Math.round(clamp(W / 46, 10, 14) * k);   // label size from the width

function txt(ctx, s, x, y, col = C.dim, size = 12, align = 'left', font = SANS) {
  ctx.font = `${size}px ${font}`; ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  ctx.fillText(s, x, y);
}
// a plot area: maps data to pixels
function area(ctx, b, xr, yr, o = {}) {
  const X = x => b.x + (x - xr[0]) / (xr[1] - xr[0]) * b.w, Y = y => b.y + b.h - (y - yr[0]) / (yr[1] - yr[0]) * b.h;
  const size = o.size || 11;
  ctx.lineWidth = 1;
  for (const x of o.xt || []) { ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(X(x), b.y); ctx.lineTo(X(x), b.y + b.h); ctx.stroke(); txt(ctx, o.xf ? o.xf(x) : String(x), X(x), b.y + b.h + size + 5, C.dim, size, 'center'); }
  for (const y of o.yt || []) { ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(b.x, Y(y)); ctx.lineTo(b.x + b.w, Y(y)); ctx.stroke(); txt(ctx, o.yf ? o.yf(y) : String(y), b.x - 6, Y(y) + 4, C.dim, size, 'right'); }
  if (xr[0] < 0 && xr[1] > 0 && !o.noAxis) { ctx.strokeStyle = C.axis; ctx.beginPath(); ctx.moveTo(X(0), b.y); ctx.lineTo(X(0), b.y + b.h); ctx.stroke(); }
  if (yr[0] < 0 && yr[1] > 0) { ctx.strokeStyle = C.axis; ctx.beginPath(); ctx.moveTo(b.x, Y(0)); ctx.lineTo(b.x + b.w, Y(0)); ctx.stroke(); }
  return { X, Y };
}
function clip(ctx, b) { ctx.save(); ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.clip(); }
function curve(ctx, f, xr, X, Y, col, lw = 2, n = 300) {
  ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.beginPath();
  for (let i = 0; i <= n; i++) { const x = xr[0] + (xr[1] - xr[0]) * i / n, y = f(x); i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)); }
  ctx.stroke();
}
function dash(ctx, a, b) { ctx.setLineDash(a ? [a, b] : []); }
function dot(ctx, x, y, r, fill, stroke) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.4; ctx.stroke(); } }
function pad(W, H) { const s = fs(W); return { l: 4 * s, r: 10, t: 12, b: 2.4 * s, s }; }

// ---- proof 1: the sine product ------------------------------------------------------
export function drawSine(ctx, W, H, p) {
  const q = pad(W, H), b = { x: q.l, y: q.t, w: W - q.l - q.r, h: H - q.t - q.b }, xr = [-4.5, 4.5], yr = [-0.4, 1.1];
  const { X, Y } = area(ctx, b, xr, yr, { xt: [-4, -3, -2, -1, 0, 1, 2, 3, 4], yt: [0, 0.5, 1], size: q.s });
  clip(ctx, b);
  // the gap between the two curves
  ctx.fillStyle = 'rgba(98,196,255,0.10)'; ctx.beginPath();
  for (let i = 0; i <= 240; i++) { const x = xr[0] + 9 * i / 240; i ? ctx.lineTo(X(x), Y(E.prodN(x, p.N))) : ctx.moveTo(X(x), Y(E.prodN(x, p.N))); }
  for (let i = 240; i >= 0; i--) { const x = xr[0] + 9 * i / 240; ctx.lineTo(X(x), Y(E.sinc(x))); }
  ctx.fill();
  curve(ctx, E.sinc, xr, X, Y, C.m5, 3.2, 400);
  curve(ctx, x => E.prodN(x, p.N), xr, X, Y, C.m1, 2, 400);
  ctx.restore();
  for (let n = 1; n <= 4; n++) for (const s of [-1, 1]) {
    const on = n <= p.N; dot(ctx, X(s * n), Y(0), on ? 4.5 : 3.6, on ? C.m2 : null, on ? null : C.m2);
  }
  txt(ctx, 'sin(πx)/(πx)', b.x + 8, b.y + q.s + 4, C.m5, q.s + 1, 'left', SERIF);
  txt(ctx, `∏ (1 − x²/n²),  n ≤ ${p.N}`, b.x + 8, b.y + 2 * q.s + 10, C.m1, q.s + 1, 'left', SERIF);
}

// ---- proof 2: Fourier --------------------------------------------------------------------
export function drawFourier(ctx, W, H, p) {
  const q = pad(W, H), gap = q.s * 2.6, hTop = (H - q.t - q.b - gap) * 0.62;
  const b = { x: q.l, y: q.t, w: W - q.l - q.r, h: hTop }, xr = [-1.6 * Math.PI, 1.6 * Math.PI], yr = [-4.4, 4.4];
  const pi = Math.PI;
  const { X, Y } = area(ctx, b, xr, yr, { xt: [-pi, 0, pi], xf: v => (v === 0 ? '0' : v < 0 ? '−π' : 'π'), yt: [-pi, 0, pi], yf: v => (v === 0 ? '0' : v < 0 ? '−π' : 'π'), size: q.s });
  const peak = E.fpeak(p.N);
  clip(ctx, b);
  // the jump lines
  ctx.strokeStyle = C.grid; for (const x of [-pi, pi]) { ctx.beginPath(); ctx.moveTo(X(x), b.y); ctx.lineTo(X(x), b.y + b.h); ctx.stroke(); }
  // the Gibbs level
  dash(ctx, 5, 5); ctx.strokeStyle = C.m2; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(b.x, Y(peak.v)); ctx.lineTo(b.x + b.w, Y(peak.v)); ctx.stroke(); dash(ctx, 0, 0);
  ctx.strokeStyle = 'rgba(223,227,236,0.55)'; ctx.lineWidth = 2.4;
  for (const o of [-2 * pi, 0, 2 * pi]) { ctx.beginPath(); ctx.moveTo(X(o - pi), Y(-pi)); ctx.lineTo(X(o + pi), Y(pi)); ctx.stroke(); }
  curve(ctx, x => E.fsum(x, p.N), xr, X, Y, C.m1, 2, 520);
  ctx.restore();
  dot(ctx, X(peak.x), Y(peak.v), 4.5, C.m2);
  txt(ctx, `peak ${(peak.v / pi).toFixed(3)}π`, b.x + b.w - 6, Y(peak.v) - 6, C.m2, q.s, 'right');
  txt(ctx, `f(x) = x and S_${p.N}(x)`, b.x + 8, b.y + q.s + 4, C.m1, q.s + 1, 'left', SERIF);
  // energy bars: 1/n^2, stacked into pi^2/6
  const e = { x: q.l, y: q.t + hTop + gap, w: W - q.l - q.r, h: H - q.t - q.b - hTop - gap }, nb = 24;
  const ex = area(ctx, e, [0.5, nb + 0.5], [0, 1.8], { yt: [0, 1, 1.645], yf: v => (v === 1.645 ? '' : String(v)), size: q.s });
  const bw = e.w / nb * 0.7;
  for (let n = 1; n <= nb; n++) { const on = n <= p.N; ctx.fillStyle = on ? C.m3 : 'rgba(134,220,124,0.18)'; ctx.fillRect(ex.X(n) - bw / 2, ex.Y(1 / (n * n)), bw, ex.Y(0) - ex.Y(1 / (n * n))); }
  dash(ctx, 4, 4); ctx.strokeStyle = C.m5; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(e.x, ex.Y(E.Z2)); ctx.lineTo(e.x + e.w, ex.Y(E.Z2)); ctx.stroke(); dash(ctx, 0, 0);
  ctx.strokeStyle = C.m5; ctx.lineWidth = 2; ctx.beginPath(); let s = 0;
  for (let n = 1; n <= nb; n++) { s += 1 / (n * n); const x = ex.X(n), y = ex.Y(Math.min(s, 1.8)); n === 1 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); if (n <= p.N) dot(ctx, x, y, 2.6, C.m5); }
  ctx.stroke();
  txt(ctx, 'π²/6', e.x + e.w - 4, ex.Y(E.Z2) - 5, C.m5, q.s, 'right', SERIF);
  txt(ctx, '1/n² (bars) and their running sum', e.x + e.w * 0.3, e.y + e.h - 5 - q.s * 0, C.dim, q.s - 1, 'left');
  txt(ctx, 'harmonic n', e.x + e.w / 2, e.y + e.h + q.s * 1.9, C.dim, q.s - 1, 'center');
}

// ---- proof 3: the square and the rotation ---------------------------------------------------
const STOPS = [[0, [14, 16, 48]], [0.28, [59, 42, 143]], [0.55, [177, 63, 168]], [0.8, [255, 122, 89]], [1, [255, 214, 102]]];
export function heatRGB(t) {
  t = clamp(t, 0, 1);
  for (let i = 1; i < STOPS.length; i++) if (t <= STOPS[i][0]) {
    const [t0, a] = STOPS[i - 1], [t1, c] = STOPS[i], u = (t - t0) / (t1 - t0);
    return [lerp(a[0], c[0], u) | 0, lerp(a[1], c[1], u) | 0, lerp(a[2], c[2], u) | 0];
  }
  return STOPS[STOPS.length - 1][1];
}
const heatCache = new Map();
// the integrand sum_{k<K} (xy)^k as a 96 x 96 image; K = 0 means the full 1/(1-xy)
export function heat(K, n = 96) {
  if (heatCache.has(K)) return heatCache.get(K);
  const cv = document.createElement('canvas'); cv.width = cv.height = n;
  const g = cv.getContext('2d'), id = g.createImageData && g.createImageData(n, n);
  if (id && id.data) {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n, y = 1 - (j + 0.5) / n, v = K ? E.kernelK(x, y, K) : E.kernel(x, y), t = Math.log(v) / Math.log(K ? Math.max(K, 1.5) : 90);
      const c = heatRGB(t), o = (j * n + i) * 4; id.data[o] = c[0]; id.data[o + 1] = c[1]; id.data[o + 2] = c[2]; id.data[o + 3] = 255;
    }
    g.putImageData(id, 0, 0);
  }
  if (heatCache.size > 24) heatCache.delete(heatCache.keys().next().value);
  heatCache.set(K, cv); return cv;
}
export function drawSquare(ctx, W, H, p) {
  const s = fs(W), cx = W / 2, cy = H / 2, L = Math.min(W, H) * 0.6, rot = clamp(p.rot, 0, 1);
  if (p.mode === 'height') return drawHeight(ctx, W, H, p);
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot * Math.PI / 4);
  const im = heat(p.K);
  ctx.imageSmoothingEnabled = true; ctx.drawImage(im, -L / 2, -L / 2, L, L);
  // the cut at u = 1/2 is the antidiagonal, y = 1 - x; the diamond's pieces are A and B
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(223,227,236,0.8)'; ctx.strokeRect(-L / 2, -L / 2, L, L);
  dash(ctx, 5, 4); ctx.strokeStyle = C.m3; ctx.beginPath(); ctx.moveTo(-L / 2, -L / 2); ctx.lineTo(L / 2, L / 2); ctx.stroke();
  ctx.strokeStyle = C.m1; ctx.beginPath(); ctx.moveTo(-L / 2, L / 2); ctx.lineTo(L / 2, -L / 2); ctx.stroke(); dash(ctx, 0, 0);
  ctx.restore();
  // axis labels that follow the square
  const rp = (x, y) => { const px = (x - 0.5) * L, py = -(y - 0.5) * L, a = rot * Math.PI / 4; return [cx + px * Math.cos(a) - py * Math.sin(a), cy + px * Math.sin(a) + py * Math.cos(a)]; };
  for (const [x, y, t] of [[0, 0, '(0,0)'], [1, 0, '(1,0)'], [1, 1, '(1,1)'], [0, 1, '(0,1)']]) {
    const [px, py] = rp(x, y), dx = px - cx, dy = py - cy, d = Math.hypot(dx, dy) || 1;
    txt(ctx, t, px + dx / d * (s * 2.4) , py + dy / d * s * 1.4 + 4, C.dim, s - 1, 'center');
  }
  // u and v axes, when the square has turned
  if (rot > 0.6) {
    const al = clamp((rot - 0.6) / 0.4, 0, 1);
    ctx.globalAlpha = al; ctx.lineWidth = 1.2;
    const o = rp(0, 0);
    ctx.strokeStyle = C.m6; ctx.beginPath(); ctx.moveTo(o[0] - 14, o[1]); ctx.lineTo(o[0] + L * 1.45, o[1]); ctx.stroke();
    txt(ctx, 'u', o[0] + L * 1.45 - 2, o[1] - 7, C.m6, s + 2, 'right', SERIF);
    ctx.beginPath(); ctx.moveTo(rp(0.5, 0.5)[0], rp(0.5, 0.5)[1] - L * 0.4); ctx.lineTo(rp(0.5, 0.5)[0], rp(0.5, 0.5)[1] + L * 0.4); ctx.stroke();
    txt(ctx, 'v', rp(0.5, 0.5)[0] + 8, rp(0.5, 0.5)[1] - L * 0.38, C.m6, s + 2, 'left', SERIF);
    const [ax, ay] = rp(0.25, 0.25), [bx, by] = rp(0.75, 0.75);
    txt(ctx, 'A  π²/18', ax, ay + 4, C.m3, s + 1, 'center', SERIF); txt(ctx, 'B  π²/9', bx - 4, by + 4, C.m1, s + 1, 'center', SERIF);
    ctx.globalAlpha = 1;
  }
  // colour key
  const kx = 14, ky = H - 16, kw = Math.min(110, W * 0.3);
  const key = heat(p.K, 96);
  for (let i = 0; i < kw; i++) { const c = heatRGB(i / kw); ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; ctx.fillRect(kx + i, ky, 1, 7); }
  txt(ctx, '1', kx, ky - 4, C.dim, s - 2); txt(ctx, p.K ? String(p.K) : '∞', kx + kw, ky - 4, C.dim, s - 2, 'right');
  void key;
}
function drawHeight(ctx, W, H, p) {
  const s = fs(W), rows = 28, cols = 52, zc = p.K ? Math.min(p.K, 8) : 8, top = zc * 3;
  const bw = W * 0.5, bh = H * 0.42, ox = W * 0.24, x0 = W * 0.14, y0 = H * 0.84;
  const hp = (x, y, v) => [x0 + x * bw + y * ox, y0 - y * H * 0.2 - Math.log(v + 1) / Math.log(top + 1) * bh];
  for (let j = rows; j >= 0; j--) {
    const y = j / rows, pts = [];
    for (let i = 0; i <= cols; i++) { const x = i / cols; pts.push([x, Math.min(p.K ? E.kernelK(x, y, p.K) : E.kernel(x, y), top)]); }
    ctx.beginPath();
    pts.forEach(([x, v], i) => { const q = hp(x, y, v); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); });
    const e1 = hp(1, y, 0), e0 = hp(0, y, 0); ctx.lineTo(e1[0], e1[1]); ctx.lineTo(e0[0], e0[1]); ctx.closePath();
    ctx.fillStyle = 'rgba(10,12,22,0.94)'; ctx.fill();
    ctx.lineWidth = 1.4;
    for (let i = 1; i <= cols; i++) {
      const A = hp(pts[i - 1][0], y, pts[i - 1][1]), B = hp(pts[i][0], y, pts[i][1]), col = heatRGB(Math.log(pts[i][1]) / Math.log(top));
      ctx.strokeStyle = `rgb(${col[0]},${col[1]},${col[2]})`; ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
    }
  }
  txt(ctx, 'height = 1/(1 − xy), cut off at the top', 12, 20, C.dim, s);
  const ex = hp(1, 0, 0), ey = hp(0, 1, 0);
  txt(ctx, 'x', ex[0] + 8, ex[1] + 4, C.dim, s + 2, 'left', SERIF); txt(ctx, 'y', ey[0] + 8, ey[1] + 4, C.dim, s + 2, 'left', SERIF);
}

// ---- proof 4: Cauchy --------------------------------------------------------------------------
export function drawCauchy(ctx, W, H, p) {
  const q = pad(W, H), gap = q.s * 2.4, hTop = (H - q.t - q.b - gap) * 0.64, pi = Math.PI;
  const b = { x: q.l, y: q.t, w: W - q.l - q.r, h: hTop }, xr = [0.08, pi / 2 + 0.06], yr = [0, 9];
  const { X, Y } = area(ctx, b, xr, yr, { xt: [0.5, 1, 1.5], xf: v => String(v), yt: [0, 2, 4, 6, 8], size: q.s, noAxis: true });
  clip(ctx, b);
  const csc = x => 1 / Math.sin(x) ** 2, inv = x => 1 / (x * x), cot = x => 1 / Math.tan(x) ** 2;
  curve(ctx, csc, xr, X, Y, C.m4, 2.2, 360); curve(ctx, inv, xr, X, Y, C.m5, 2.6, 360); curve(ctx, cot, xr, X, Y, C.m1, 2.2, 360);
  const m = p.m;
  for (let k = 1; k <= m; k++) {
    const x = k * pi / (2 * m + 1);
    ctx.strokeStyle = 'rgba(223,227,236,0.2)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(x), Y(0)); ctx.lineTo(X(x), Y(Math.min(csc(x), 9))); ctx.stroke();
    const r = m > 24 ? 1.8 : 3.2;
    dot(ctx, X(x), Y(csc(x)), r, C.m4); dot(ctx, X(x), Y(inv(x)), r, C.m5); dot(ctx, X(x), Y(cot(x)), r, C.m1);
  }
  ctx.restore();
  const lx = b.x + b.w - 8;
  txt(ctx, '1/sin²x', lx, b.y + q.s + 4, C.m4, q.s + 1, 'right', SERIF); txt(ctx, '1/x²', lx, b.y + 2 * q.s + 9, C.m5, q.s + 1, 'right', SERIF); txt(ctx, 'cot²x', lx, b.y + 3 * q.s + 14, C.m1, q.s + 1, 'right', SERIF);
  // the squeezed sums for m = 1..M
  const e = { x: q.l, y: q.t + hTop + gap, w: W - q.l - q.r, h: H - q.t - q.b - hTop - gap }, M = 40;
  const ex = area(ctx, e, [0, M + 1], [0.8, 1.8], { xt: [10, 20, 30, 40], yt: [1, 1.5], size: q.s });
  dash(ctx, 4, 4); ctx.strokeStyle = C.m5; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(e.x, ex.Y(E.Z2)); ctx.lineTo(e.x + e.w, ex.Y(E.Z2)); ctx.stroke(); dash(ctx, 0, 0);
  const series = (f, col, lw) => { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); for (let k = 1; k <= M; k++) { const x = ex.X(k), y = ex.Y(f(k)); k === 1 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); } ctx.stroke(); };
  series(E.cauchyHi, C.m4, 1.8); series(E.cauchyLo, C.m1, 1.8); series(k => E.partial(k), C.m5, 2.2);
  const mm = clamp(m, 1, M); ctx.strokeStyle = 'rgba(223,227,236,0.4)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ex.X(mm), e.y); ctx.lineTo(ex.X(mm), e.y + e.h); ctx.stroke();
  dot(ctx, ex.X(mm), ex.Y(E.cauchyHi(mm)), 3.4, C.m4); dot(ctx, ex.X(mm), ex.Y(E.cauchyLo(mm)), 3.4, C.m1); dot(ctx, ex.X(mm), ex.Y(E.partial(mm)), 3.4, C.m5);
  txt(ctx, 'π²/6', e.x + e.w - 4, ex.Y(E.Z2) - 5, C.m5, q.s, 'right', SERIF);
  txt(ctx, 'm', e.x + e.w / 2, e.y + e.h + q.s * 1.9, C.dim, q.s, 'center', SERIF);
}

// ---- proof 5: lighthouses --------------------------------------------------------------------------
const rcache = { k: '', v: null };
export function lightRounds(N, x) { const k = N + ':' + x.toFixed(5); if (rcache.k !== k) { rcache.k = k; rcache.v = E.rounds(N, x); } return rcache.v; }
export function drawLight(ctx, W, H, p) {
  const s = fs(W), N = p.N, R = lightRounds(N, p.x), last = R.length - 1, r = clamp(p.round, 0, last), u = clamp(p.u || 0, 0, 1);
  const cur = R[r], nxt = R[Math.min(r + 1, last)], Rr = cur.R, sc = Math.min(W, H) * 0.42 / Rr;
  const ang = -Math.PI / 2 - Math.atan2(cur.P[1], cur.P[0]);
  const T = pt => { const c = Math.cos(ang), sn = Math.sin(ang); return [W / 2 + (pt[0] * c - pt[1] * sn) * sc, H / 2 + (pt[0] * sn + pt[1] * c) * sc - Rr * sc * 0.0]; };
  // circles
  const c0 = T([0, 0]); ctx.lineWidth = 1.4; ctx.strokeStyle = 'rgba(190,200,255,0.4)'; ctx.beginPath(); ctx.arc(c0[0], c0[1], Rr * sc, 0, TAU); ctx.stroke();
  const P = T(cur.P);
  if (r < last) { const cn = T(nxt.centre); dash(ctx, 4, 4); ctx.strokeStyle = 'rgba(134,220,124,0.55)'; ctx.beginPath(); ctx.arc(cn[0], cn[1], nxt.rad * sc, 0, TAU); ctx.stroke(); dash(ctx, 0, 0); }
  // positions of the lights, in motion during a merge
  const len = cur.pts.length, h = len / 2, pos = [];
  for (let k = 0; k < len; k++) {
    if (r < last && u > 0) { const t = nxt.pts[k % h]; pos.push([lerp(cur.pts[k][0], t[0], u), lerp(cur.pts[k][1], t[1], u)]); } else pos.push(cur.pts[k]);
  }
  const I = pos.map(q => 1 / (((q[0] - cur.P[0]) ** 2 + (q[1] - cur.P[1]) ** 2) || 1e-9)), tot = I.reduce((a, b) => a + b, 0);
  // the merging pair at the top of the list: right angle at P
  if (r < last) {
    const A = T(cur.pts[0]), B = T(cur.pts[h]), Hf = T(nxt.pts[0]);
    ctx.lineWidth = 1.3; dash(ctx, 3, 4); ctx.strokeStyle = 'rgba(223,227,236,0.55)'; ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
    ctx.strokeStyle = C.m3; ctx.beginPath(); ctx.moveTo(P[0], P[1]); ctx.lineTo(Hf[0], Hf[1]); ctx.stroke(); dash(ctx, 0, 0);
    const ax = A[0] - P[0], ay = A[1] - P[1], bx = B[0] - P[0], by = B[1] - P[1], la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1, k = 9;
    ctx.strokeStyle = C.m3; ctx.lineWidth = 1.2; ctx.beginPath();
    ctx.moveTo(P[0] + ax / la * k, P[1] + ay / la * k); ctx.lineTo(P[0] + ax / la * k + bx / lb * k, P[1] + ay / la * k + by / lb * k); ctx.lineTo(P[0] + bx / lb * k, P[1] + by / lb * k); ctx.stroke();
  }
  // rays and glows: the share of the light of each lamp
  for (let k = 0; k < len; k++) {
    const q = T(pos[k]), f = I[k] / tot, a = clamp(0.1 + 0.8 * Math.sqrt(f), 0, 0.9);
    ctx.strokeStyle = `rgba(255,214,102,${a * 0.55})`; ctx.lineWidth = 1 + 2.4 * Math.sqrt(f); ctx.beginPath(); ctx.moveTo(P[0], P[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
  }
  for (let k = 0; k < len; k++) {
    const q = T(pos[k]), f = I[k] / tot, rr = 3 + 11 * Math.sqrt(f);
    ctx.fillStyle = 'rgba(255,214,102,0.10)'; ctx.beginPath(); ctx.arc(q[0], q[1], rr * 2.2, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,214,102,0.22)'; ctx.beginPath(); ctx.arc(q[0], q[1], rr * 1.4, 0, TAU); ctx.fill();
    dot(ctx, q[0], q[1], Math.max(2.4, rr * 0.55), C.m5);
  }
  dot(ctx, P[0], P[1], 5.5, C.m1); dot(ctx, c0[0], c0[1], 2.2, C.dim);
  txt(ctx, 'P', P[0] + 9, P[1] + 15, C.m1, s + 3, 'left', SERIF);
  txt(ctx, `${len} lamps`, 12, 20, C.dim, s);
}

// ---- proof 6: visible lattice points ------------------------------------------------------------------
const SCP = new Map();
function scpTable(M) {
  if (SCP.has(M)) return SCP.get(M);
  const t = new Uint8Array((M + 1) * (M + 1));
  for (let a = 1; a <= M; a++) for (let b = 1; b <= M; b++) { const g = E.gcd(a, b); t[a * (M + 1) + b] = g === 1 ? 1 : E.smallestPrime(g); }
  SCP.set(M, t); return t;
}
export const SIEVE_PRIMES = E.primesTo(47);
const PCOL = { 2: C.m1, 3: C.m2, 5: C.m3, 7: C.m4 };
const pcol = q => PCOL[q] || C.m6;
export function lattSplit(W, H) {
  if (W >= H * 1.1) { const g = Math.min(H - 8, W * 0.55); return { g: { x: 4, y: (H - g) / 2, w: g, h: g }, a: { x: g + 22, y: 6, w: W - g - 26, h: (H - 12) * 0.46 }, c: { x: g + 22, y: 6 + (H - 12) * 0.54, w: W - g - 26, h: (H - 12) * 0.46 } }; }
  const g = Math.min(W - 8, H * 0.58); return { g: { x: (W - g) / 2, y: 4, w: g, h: g }, a: { x: 4, y: g + 14, w: W * 0.4, h: H - g - 18 }, c: { x: W * 0.4 + 14, y: g + 14, w: W * 0.6 - 18, h: H - g - 18 } };
}
export function drawLattice(ctx, W, H, p) {
  const s = fs(W), M = p.M || 40, L = lattSplit(W, H), g = L.g, cell = g.w / M, tb = scpTable(M);
  const k = clamp(p.sieve, 0, SIEVE_PRIMES.length), qmax = k ? SIEVE_PRIMES[k - 1] : 0;
  ctx.fillStyle = 'rgba(16,19,28,0.9)'; ctx.fillRect(g.x, g.y, g.w, g.h);
  let surv = 0;
  for (let a = 1; a <= M; a++) for (let b = 1; b <= M; b++) {
    const sp = tb[a * (M + 1) + b], px = g.x + (a - 0.5) * cell, py = g.y + g.h - (b - 0.5) * cell, gone = sp > 1 && sp <= qmax;
    if (!gone) { surv++; dot(ctx, px, py, Math.max(1.2, cell * 0.3), sp === 1 ? C.m5 : 'rgba(255,214,102,0.5)'); }
    else dot(ctx, px, py, Math.max(1, cell * 0.2), pcol(sp));
  }
  // the ray through the origin to a point with gcd d: a few lines show why they vanish
  ctx.strokeStyle = C.grid; ctx.strokeRect(g.x, g.y, g.w, g.h);
  txt(ctx, 'a', g.x + g.w + 4, g.y + g.h + 3, C.dim, s + 1, 'left', SERIF); txt(ctx, 'b', g.x + 3, g.y + s, C.dim, s + 1, 'left', SERIF);
  drawLattice.last = { surv, frac: surv / (M * M) };
  // random pairs from 1..10^6: the recent scatter
  const mc = p.mc || { n: 0, h: 0, dots: [], hist: [] }, sc = L.a;
  ctx.fillStyle = 'rgba(16,19,28,0.9)'; ctx.fillRect(sc.x, sc.y, sc.w, sc.h);
  for (const d of mc.dots) dot(ctx, sc.x + d[0] * sc.w, sc.y + sc.h - d[1] * sc.h, 1.8, d[2] ? C.m5 : C.m2);
  ctx.strokeStyle = C.grid; ctx.strokeRect(sc.x, sc.y, sc.w, sc.h);
  txt(ctx, 'random pairs up to 10⁶', sc.x + 6, sc.y + s + 3, C.dim, s - 1);
  // the estimate against 6/pi^2, with the 3-sigma funnel
  const c = L.c, xr = [0, Math.log10(p.maxN || 1e5)], yr = [0.5, 0.7];
  const ca = area(ctx, c, [1, xr[1]], yr, { xt: [2, 3, 4, 5], xf: v => '10' + '⁰¹²³⁴⁵⁶'[v], yt: [0.5, 0.6, 0.7], size: s - 1, noAxis: true });
  clip(ctx, c);
  ctx.fillStyle = 'rgba(255,214,102,0.10)'; ctx.beginPath();
  for (let i = 0; i <= 60; i++) { const lx = 1 + (xr[1] - 1) * i / 60, n = 10 ** lx, y = E.COPRIME + 3 * Math.sqrt(E.COPRIME * (1 - E.COPRIME) / n); i ? ctx.lineTo(ca.X(lx), ca.Y(y)) : ctx.moveTo(ca.X(lx), ca.Y(y)); }
  for (let i = 60; i >= 0; i--) { const lx = 1 + (xr[1] - 1) * i / 60, n = 10 ** lx, y = E.COPRIME - 3 * Math.sqrt(E.COPRIME * (1 - E.COPRIME) / n); ctx.lineTo(ca.X(lx), ca.Y(y)); }
  ctx.fill();
  dash(ctx, 4, 4); ctx.strokeStyle = C.m5; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(c.x, ca.Y(E.COPRIME)); ctx.lineTo(c.x + c.w, ca.Y(E.COPRIME)); ctx.stroke(); dash(ctx, 0, 0);
  ctx.strokeStyle = C.m3; ctx.lineWidth = 1.8; ctx.beginPath();
  mc.hist.forEach((h, i) => { const x = ca.X(Math.log10(h[0])), y = ca.Y(h[1]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.stroke(); ctx.restore();
  txt(ctx, '6/π²', c.x + c.w - 3, ca.Y(E.COPRIME) - 5, C.m5, s - 1, 'right', SERIF);
  txt(ctx, 'pairs sampled', c.x + c.w / 2, c.y + c.h + s * 1.8, C.dim, s - 1, 'center');
}

// ---- S_N and Euler–Maclaurin ---------------------------------------------------------------------------------
export const EM_COL = [C.dim, C.m1, C.m2, C.m3, C.m4, C.m5];
export function drawConverge(ctx, W, H, p) {
  const q = pad(W, H), gap = q.s * 2.4, hTop = (H - q.t - q.b - gap) * 0.42;
  const b = { x: q.l, y: q.t, w: W - q.l - q.r, h: hTop }, NN = 30;
  const a = area(ctx, b, [0, NN + 1], [1, 1.7], { xt: [10, 20, 30], yt: [1, 1.5], size: q.s, noAxis: true });
  ctx.fillStyle = 'rgba(98,196,255,0.14)'; ctx.beginPath();
  for (let n = 1; n <= NN; n++) { const y = a.Y(E.Z2 - E.tailHi(n)); n === 1 ? ctx.moveTo(a.X(n), a.Y(E.Z2)) : ctx.lineTo(a.X(n), a.Y(E.Z2)); }
  for (let n = NN; n >= 1; n--) ctx.lineTo(a.X(n), a.Y(E.Z2));
  ctx.fill();
  dash(ctx, 4, 4); ctx.strokeStyle = C.m5; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(b.x, a.Y(E.Z2)); ctx.lineTo(b.x + b.w, a.Y(E.Z2)); ctx.stroke(); dash(ctx, 0, 0);
  for (let n = 1; n <= NN; n++) { const sN = E.partial(n); dot(ctx, a.X(n), a.Y(sN), n === p.N ? 4.2 : 2.4, n === p.N ? C.m1 : 'rgba(98,196,255,0.7)');
    ctx.strokeStyle = 'rgba(98,196,255,0.28)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a.X(n), a.Y(sN)); ctx.lineTo(a.X(n), a.Y(sN + E.tailLo(n))); ctx.stroke(); }
  txt(ctx, 'S_N', b.x + 8, b.y + b.h - 8, C.m1, q.s + 1, 'left', SERIF); txt(ctx, 'π²/6', b.x + b.w - 4, a.Y(E.Z2) - 5, C.m5, q.s, 'right', SERIF);
  txt(ctx, 'N', b.x + b.w / 2, b.y + b.h + q.s + 4, C.dim, q.s, 'center', SERIF);
  // errors on log axes
  const e = { x: q.l, y: q.t + hTop + gap, w: W - q.l - q.r, h: H - q.t - q.b - hTop - gap };
  const ea = area(ctx, e, [0, 3], [-16, 0], { xt: [0, 1, 2, 3], xf: v => '10' + '⁰¹²³'[v], yt: [-15, -10, -5, 0], yf: v => '10' + ('⁻' + String(-v).replace(/\d/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c])).replace('⁻⁰', '⁰'), size: q.s - 1, noAxis: true });
  clip(ctx, e);
  for (let t = 0; t <= 5; t++) {
    ctx.strokeStyle = EM_COL[t]; ctx.lineWidth = t === p.terms ? 2.8 : 1.4; ctx.globalAlpha = t === p.terms ? 1 : 0.6; ctx.beginPath();
    let started = false;
    for (let i = 0; i <= 90; i++) { const lx = 3 * i / 90, N = Math.max(1, Math.round(10 ** lx)), err = Math.abs(E.emSum(N, t) - E.Z2), y = Math.log10(Math.max(err, 1e-16)); started ? ctx.lineTo(ea.X(lx), ea.Y(y)) : ctx.moveTo(ea.X(lx), ea.Y(y)); started = true; }
    ctx.stroke();
  }
  ctx.globalAlpha = 1; ctx.restore();
  const lx = Math.log10(clamp(p.N, 1, 1000)); ctx.strokeStyle = 'rgba(223,227,236,0.35)'; ctx.beginPath(); ctx.moveTo(ea.X(lx), e.y); ctx.lineTo(ea.X(lx), e.y + e.h); ctx.stroke();
  dot(ctx, ea.X(lx), ea.Y(Math.log10(Math.max(Math.abs(E.emSum(Math.round(p.N), p.terms) - E.Z2), 1e-16))), 4.5, EM_COL[p.terms]);
  txt(ctx, 'error of the estimate, N from 1 to 1000', e.x + 8, e.y + q.s + 3, C.dim, q.s - 1);
}

// ---- zeta(2k) -------------------------------------------------------------------------------------------------------
export function drawZetaK(ctx, W, H, p) {
  const q = pad(W, H), b = { x: q.l + 4, y: q.t, w: W - q.l - q.r - 4, h: H - q.t - q.b }, K = 10, k0 = p.k || 1;
  const a = area(ctx, b, [0.5, K + 0.5], [-7, 0], { xt: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], yt: [-6, -4, -2, 0], yf: v => '10' + (v === 0 ? '⁰' : '⁻' + String(-v).replace(/\d/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c])), size: q.s, noAxis: true });
  const bw = b.w / K * 0.55;
  for (let k = 1; k <= K; k++) {
    const v = E.zeta2k(k) - 1, y = Math.log10(v), on = k === k0;
    ctx.fillStyle = on ? C.m5 : 'rgba(255,214,102,0.4)'; ctx.fillRect(a.X(k) - bw / 2, a.Y(y), bw, a.Y(-7) - a.Y(y));
    const g = Math.pow(4, -k); dot(ctx, a.X(k), a.Y(Math.log10(g)), 2.6, C.m4);
  }
  txt(ctx, 'ζ(2k) − 1  (bars)   and  4⁻ᵏ  (dots)', b.x + 8, b.y + q.s + 3, C.dim, q.s);
  txt(ctx, 'k', b.x + b.w / 2, b.y + b.h + q.s * 1.9, C.dim, q.s, 'center', SERIF);
}

// ---- canvas host ------------------------------------------------------------------------------------------------------------
// A view owns one canvas: it sizes it to its CSS box and the device pixel ratio
// (capped at 2) and redraws once per frame at most.
export class View {
  constructor(canvas, fn) {
    this.cv = canvas; this.fn = fn; this.p = {}; this.ready = false; this.w = 0; this.h = 0; this.pending = false; this.ctx = canvas.getContext('2d');
    if (typeof ResizeObserver !== 'undefined') { this.ro = new ResizeObserver(() => this.size()); this.ro.observe(canvas); }
    this.size();
  }
  size() {
    const r = this.cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width || 300)), h = Math.max(1, Math.round(r.height || 220));
    this.w = w; this.h = h; this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr); this.dpr = dpr; this.draw();
  }
  set(p) { Object.assign(this.p, p); this.ready = true; this.queue(); }
  queue() { if (this.pending) return; this.pending = true; requestAnimationFrame(() => { this.pending = false; this.draw(); }); }
  draw() {
    const c = this.ctx; if (!c || !this.w || !this.ready) return;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.clearRect(0, 0, this.w, this.h);
    c.fillStyle = C.panel; c.fillRect(0, 0, this.w, this.h);
    this.fn(c, this.w, this.h, this.p);
  }
}
