// ============================================================================
//  ZETA AND PRIMES  ·  draw.js  (the canvas painters, shared by the page and the saver)
// ----------------------------------------------------------------------------
//  Every painter is  fn(g, R, P)  with g a 2D context, R = { x, y, w, h } the
//  rectangle to fill and P the parameters. A painter fills its own background and
//  does no layout outside R. The colours are the six math colours of lib/sci.css:
//    ζ blue, primes orange, zeros green, x pink, s and t yellow, n violet.
//
//    drawSieve       1..N as tiles, the sieve, Π_{p<=P} against ζ(s)
//    drawMertens     Σ 1/p against ln ln x + M;  log ζ(s) against the prime sums
//    drawLambda      Λ(n) as bars, ψ(x) as a staircase against y = x
//    drawContour     the s-plane: the contour Re s = c and the poles of the integrand
//    drawKernel      the step that Perron's formula uses, cut off at height T
//    drawPsiWaves    ψ_0(x) rebuilt from N zeros, the waves stacked below
//    drawPiChart     π(x), Li(x), R(x), x/ln x
//    drawSchoenfeld  |π(x) − li(x)| against √x ln x /(8π)
//    drawTriple      ln |ζ(σ)³ ζ(σ+it)⁴ ζ(σ+2it)| ≥ 0
//    drawBackwards   −Σ cos(γ ln x): peaks at the prime powers
// ============================================================================
import * as E from './engine.js';

export const C = { zeta: '#62c4ff', prime: '#ff9a62', zero: '#86dc7c', x: '#e889dc', s: '#ffd666', n: '#a8a4ff', ink: '#dfe3ec', dim: '#8b92a2', grid: 'rgba(170,180,255,0.10)', axis: 'rgba(170,180,255,0.32)', bg: '#0d1018' };
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FONT = 'Inter, system-ui, sans-serif', SERIF = "'STIX Two Text', 'Times New Roman', serif";
const hue = (k, a = 1, l = 62) => `hsla(${(k * 47) % 360},70%,${l}%,${a})`;
const fsz = R => clamp(R.w / 34, 10.5, 13.5);

function bg(g, R) { g.fillStyle = C.bg; g.fillRect(R.x, R.y, R.w, R.h); }
function txt(g, s, x, y, o = {}) {
  g.font = `${o.italic ? 'italic ' : ''}${o.size || 12}px ${o.serif ? SERIF : FONT}`;
  g.fillStyle = o.c || C.dim; g.textAlign = o.a || 'left'; g.textBaseline = o.b || 'alphabetic'; g.fillText(s, x, y);
}
function nice(a, b, n = 5) {
  const span = b - a || 1, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag, out = [];
  for (let v = Math.ceil(a / step - 1e-9) * step; v <= b + 1e-9; v += step) out.push(+v.toPrecision(10));
  return out;
}
const fmt = v => Math.abs(v) >= 1e4 ? v.toExponential(0).replace('e+', '·10^').replace(/^1·/, '') : String(+v.toPrecision(4));
// A plot box with a linear or log mapping. m = { x0, x1, y0, y1 }; xl, yl: log10 axes (values are log10 already).
function plotBox(R, l = 40, t = 10, r = 12, b = 26) { return { x: R.x + l, y: R.y + t, w: R.w - l - r, h: R.h - t - b }; }
function mapper(B, m) {
  return { X: v => B.x + (v - m.x0) / (m.x1 - m.x0) * B.w, Y: v => B.y + B.h - (v - m.y0) / (m.y1 - m.y0) * B.h };
}
function axes(g, B, m, o = {}) {
  const M = mapper(B, m), sz = o.size || 11;
  g.lineWidth = 1;
  for (const v of o.xt || nice(m.x0, m.x1, Math.max(3, Math.round(B.w / 90)))) {
    const x = M.X(v); if (x < B.x - 1 || x > B.x + B.w + 1) continue;
    g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x, B.y); g.lineTo(x, B.y + B.h); g.stroke();
    txt(g, o.xf ? o.xf(v) : fmt(v), x, B.y + B.h + sz + 5, { a: 'center', size: sz });
  }
  for (const v of o.yt || nice(m.y0, m.y1, Math.max(3, Math.round(B.h / 44)))) {
    const y = M.Y(v); if (y < B.y - 1 || y > B.y + B.h + 1) continue;
    g.strokeStyle = C.grid; g.beginPath(); g.moveTo(B.x, y); g.lineTo(B.x + B.w, y); g.stroke();
    txt(g, o.yf ? o.yf(v) : fmt(v), B.x - 6, y + 4, { a: 'right', size: sz });
  }
  g.strokeStyle = C.axis; g.strokeRect(B.x + 0.5, B.y + 0.5, B.w, B.h);
  return M;
}
function path(g, pts, col, w = 1.6, dash = null) {
  g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.beginPath();
  let pen = false;
  for (let i = 0; i < pts.length; i += 2) { const x = pts[i], y = pts[i + 1]; if (!isFinite(x) || !isFinite(y)) { pen = false; continue; } if (pen) g.lineTo(x, y); else { g.moveTo(x, y); pen = true; } }
  g.stroke(); g.setLineDash([]);
}
function legend(g, items, x, y, size = 11, lh = 16) {
  items.forEach((it, i) => {
    g.fillStyle = it[1]; g.fillRect(x, y + i * lh - 4, 12, 3);
    txt(g, it[0], x + 18, y + i * lh, { size, c: '#c3c8d6' });
  });
}
const clipTo = (g, B) => { g.save(); g.beginPath(); g.rect(B.x, B.y, B.w, B.h); g.clip(); };

// ---- 1. the sieve ----------------------------------------------------------------
// P = { N, k (primes sieved), s, primes, flash (0..1, the newest step) }
export function drawSieve(g, R, P) {
  bg(g, R);
  const { N, k, s, primes } = P, pad = 10, gw = R.w - 2 * pad, gh = R.h * 0.56;
  const cols = Math.max(1, Math.ceil(Math.sqrt(N * gw / gh))), rows = Math.ceil(N / cols), cs = Math.min(gw / cols, gh / rows), gap = cs * 0.1;
  const ox = R.x + (R.w - cols * cs) / 2, oy = R.y + pad;
  const owner = new Int16Array(N + 1).fill(-1);
  for (let j = 0; j < k; j++) { const p = primes[j]; for (let n = p; n <= N; n += p) if (owner[n] < 0) owner[n] = j; }
  const size = clamp(cs * 0.42, 6, 15);
  for (let n = 1; n <= N; n++) {
    const c = (n - 1) % cols, r = Math.floor((n - 1) / cols), x = ox + c * cs + gap / 2, y = oy + r * cs + gap / 2, w = cs - gap, o = owner[n];
    const isPivot = o >= 0 && primes[o] === n;
    if (o < 0) { g.fillStyle = n === 1 ? 'rgba(98,196,255,0.9)' : 'rgba(223,232,255,0.82)'; }
    else if (isPivot) g.fillStyle = 'rgba(255,154,98,0.92)';
    else g.fillStyle = hue(o, o === k - 1 ? 0.2 + 0.3 * (P.flash == null ? 0.5 : P.flash) : 0.1, 55);
    g.fillRect(x, y, w, w);
    if (cs >= 15) txt(g, String(n), x + w / 2, y + w / 2 + size * 0.36, { a: 'center', size, c: o < 0 || isPivot ? '#10131c' : 'rgba(180,188,210,0.45)' });
  }
  // convergence: Π_{p_j <= p_k} (1 - p^-s)^-1 / ζ(s)
  const K = Math.min(25, primes.length), z = E.zetaRe(s), B = { x: R.x + 44, y: oy + gh + 24, w: R.w - 44 - 14, h: R.y + R.h - (oy + gh + 24) - 26 };
  const rat = []; for (let j = 0; j <= K; j++) rat.push(E.eulerPartial(s, j, primes) / z);
  const lo = Math.max(0, Math.floor(rat[0] * 10) / 10 - 0.05), m = { x0: 0, x1: K, y0: lo, y1: 1.04 };
  const M = axes(g, B, m, { xt: nice(0, K, 5), yt: nice(lo, 1, 3), yf: v => v.toFixed(2) });
  txt(g, 'primes used', B.x + B.w / 2, B.y + B.h + 24, { a: 'center', size: 11 });
  g.strokeStyle = 'rgba(98,196,255,0.7)'; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(B.x, M.Y(1)); g.lineTo(B.x + B.w, M.Y(1)); g.stroke(); g.setLineDash([]);
  txt(g, 'ζ(s)', B.x + B.w - 2, M.Y(1) - 5, { a: 'right', size: 12, c: C.zeta, italic: true, serif: true });
  const pts = []; for (let j = 0; j <= K; j++) pts.push(M.X(j), M.Y(rat[j]));
  path(g, pts, C.prime, 2);
  for (let j = 0; j <= K; j++) { g.fillStyle = j === Math.min(k, K) ? '#fff' : C.prime; g.beginPath(); g.arc(M.X(j), M.Y(rat[j]), j === Math.min(k, K) ? 4.5 : 2.2, 0, 7); g.fill(); }
  txt(g, 'Π / ζ(s)', B.x + 6, B.y + 13, { size: 11.5, c: C.prime });
}

// ---- 2. Σ 1/p and log ζ -----------------------------------------------------------------
// P = { mode: 'sum' | 'log', primes, cum (Σ_{p<=primes[i]} 1/p), xmax, s, p4 (primes up to 10^4) }
export function drawMertens(g, R, P) {
  bg(g, R);
  if (P.mode === 'log') {
    const B = plotBox(R, 40, 12, 12, 28), m = { x0: 1.3, x1: 3, y0: 0, y1: Math.log(E.zetaRe(1.3)) * 1.08 }, M = axes(g, B, m, { xf: v => v.toFixed(1) });
    txt(g, 's', B.x + B.w / 2, B.y + B.h + 25, { a: 'center', size: 13, c: C.s, italic: true, serif: true });
    const a = [], b = [], c = [], n = 70;
    for (let i = 0; i <= n; i++) {
      const s = m.x0 + (m.x1 - m.x0) * i / n; let s1 = 0, s2 = 0;
      for (const p of P.p4) { s1 += Math.pow(p, -s); s2 -= Math.log1p(-Math.pow(p, -s)); }
      a.push(M.X(s), M.Y(Math.log(E.zetaRe(s)))); b.push(M.X(s), M.Y(s2)); c.push(M.X(s), M.Y(s1));
    }
    clipTo(g, B); path(g, a, C.zeta, 3); path(g, b, C.prime, 1.6, [5, 4]); path(g, c, C.n, 1.8);
    const sx = M.X(clamp(P.s, m.x0, m.x1)); g.strokeStyle = C.s; g.lineWidth = 1; g.beginPath(); g.moveTo(sx, B.y); g.lineTo(sx, B.y + B.h); g.stroke(); g.restore();
    legend(g, [['log ζ(s)', C.zeta], ['Σ over p ≤ 10⁴ of Σ p^(−ks)/k', C.prime], ['only k = 1: Σ p^(−s)', C.n]], B.x + 10, B.y + 16, fsz(R) - 1);
    return;
  }
  const { primes, cum } = P, x1 = Math.log10(P.xmax), B = plotBox(R, 40, 12, 12, 28), B1 = { x: B.x, y: B.y, w: B.w, h: B.h * 0.66 }, B2 = { x: B.x, y: B.y + B.h * 0.74, w: B.w, h: B.h * 0.26 };
  const S = x => cum[Math.max(0, E.piCount(primes, x) - 1)], F = x => Math.log(Math.log(x)) + E.MERTENS_M, N = 360, xs = [], ss = [], fs = [], df = [];
  for (let i = 0; i <= N; i++) { const x = Math.pow(10, 0.3 + (x1 - 0.3) * i / N); xs.push(x); ss.push(S(x)); fs.push(F(x)); df.push(S(x) - F(x)); }
  const ymax = Math.ceil(Math.max(F(P.xmax), ss[N]) * 2 + 0.4) / 2, m1 = { x0: 0.3, x1, y0: -0.5, y1: ymax };
  const xt = []; for (let e = 1; e <= x1; e++) xt.push(e);
  const M1 = axes(g, B1, m1, { xt, xf: v => '10^' + v, yt: nice(0, ymax, 4) });
  clipTo(g, B1);
  const a = [], b = []; for (let i = 0; i <= N; i++) { a.push(M1.X(Math.log10(xs[i])), M1.Y(ss[i])); b.push(M1.X(Math.log10(xs[i])), M1.Y(fs[i])); }
  path(g, b, C.zeta, 2.2, [6, 4]); path(g, a, C.prime, 2); g.restore();
  legend(g, [['Σ 1/p over p ≤ x', C.prime], ['ln ln x + M', C.zeta]], B1.x + 10, B1.y + 16, fsz(R) - 1);
  const dm = Math.max(0.01, Math.max(...df.map(Math.abs))) * 1.1, m2 = { x0: 0.3, x1, y0: -dm, y1: dm };
  const M2 = axes(g, B2, m2, { xt, xf: v => '10^' + v, yt: [-dm / 1.1, 0, dm / 1.1], yf: v => v.toFixed(3) });
  clipTo(g, B2); const d = []; for (let i = 0; i <= N; i++) d.push(M2.X(Math.log10(xs[i])), M2.Y(df[i])); path(g, d, C.prime, 1.6); g.restore();
  txt(g, 'difference', B2.x + 8, B2.y + 13, { size: 11, c: C.dim });
  txt(g, 'x', B.x + B.w / 2, B2.y + B2.h + 25, { a: 'center', size: 13, c: C.x, italic: true, serif: true });
}

// ---- 3. Λ and ψ ------------------------------------------------------------------------------
// P = { N, L (Λ table), P (ψ table) }
export function drawLambda(g, R, P) {
  bg(g, R);
  const { N, L, P: PS } = P, B = plotBox(R, 40, 10, 12, 26), h1 = B.h * 0.36, B1 = { x: B.x, y: B.y, w: B.w, h: h1 }, B2 = { x: B.x, y: B.y + h1 + 30, w: B.w, h: B.h - h1 - 30 };
  const ym = Math.ceil(Math.log(N)), m1 = { x0: 0.5, x1: N + 0.5, y0: 0, y1: ym }, M1 = axes(g, B1, m1, { xt: [], yt: nice(0, ym, 3) });
  const bw = Math.max(1.5, B1.w / N * 0.7);
  for (let n = 1; n <= N; n++) if (L[n] > 0) {
    const p = Math.round(Math.exp(L[n])), x = M1.X(n), y = M1.Y(L[n]);
    g.fillStyle = hue(p, 0.92); g.fillRect(x - bw / 2, y, bw, M1.Y(0) - y);
    if (N <= 40) txt(g, String(n), x, M1.Y(0) + 12, { a: 'center', size: 10, c: '#c3c8d6' });
  }
  txt(g, 'Λ(n)', B1.x + 8, B1.y + 14, { size: 12, c: C.prime, italic: true, serif: true });
  const ym2 = Math.max(N, PS[N]) * 1.04, m2 = { x0: 0, x1: N, y0: 0, y1: ym2 }, M2 = axes(g, B2, m2, {});
  clipTo(g, B2);
  g.strokeStyle = C.x; g.setLineDash([5, 4]); g.lineWidth = 1.4; g.beginPath(); g.moveTo(M2.X(0), M2.Y(0)); g.lineTo(M2.X(N), M2.Y(N)); g.stroke(); g.setLineDash([]);
  g.fillStyle = 'rgba(255,154,98,0.10)'; g.beginPath(); g.moveTo(M2.X(0), M2.Y(0));
  for (let n = 1; n <= N; n++) { g.lineTo(M2.X(n), M2.Y(PS[n - 1])); g.lineTo(M2.X(n), M2.Y(PS[n])); }
  g.lineTo(M2.X(N), M2.Y(0)); g.fill();
  g.strokeStyle = C.prime; g.lineWidth = 2; g.beginPath(); g.moveTo(M2.X(0), M2.Y(0));
  for (let n = 1; n <= N; n++) { g.lineTo(M2.X(n), M2.Y(PS[n - 1])); g.lineTo(M2.X(n), M2.Y(PS[n])); }
  g.lineTo(M2.X(N), M2.Y(PS[N])); g.stroke(); g.restore();
  txt(g, 'ψ(x)', B2.x + 8, B2.y + 14, { size: 12, c: C.prime, italic: true, serif: true });
  txt(g, 'y = x', B2.x + B2.w - 8, B2.y + 14, { a: 'right', size: 12, c: C.x, italic: true, serif: true });
  txt(g, 'n', B.x + B.w / 2, B2.y + B2.h + 22, { a: 'center', size: 13, c: C.n, italic: true, serif: true });
}

// ---- 4. the contour -------------------------------------------------------------------------------
// P = { c, zs, Y (half height, default 40), x }
export function drawContour(g, R, P) {
  bg(g, R);
  const Y = P.Y || 40, B = plotBox(R, 12, 10, 12, 22), m = { x0: -5.4, x1: 2.6, y0: -Y, y1: Y }, M = mapper(B, m);
  clipTo(g, B);
  g.fillStyle = 'rgba(134,220,124,0.07)'; g.fillRect(M.X(0), B.y, M.X(1) - M.X(0), B.h);
  g.fillStyle = 'rgba(255,214,102,0.07)'; if (P.c > m.x0) g.fillRect(M.X(m.x0), B.y, M.X(P.c) - M.X(m.x0), B.h);
  g.strokeStyle = C.axis; g.lineWidth = 1; g.beginPath(); g.moveTo(M.X(0), B.y); g.lineTo(M.X(0), B.y + B.h); g.moveTo(B.x, M.Y(0)); g.lineTo(B.x + B.w, M.Y(0)); g.stroke();
  g.strokeStyle = 'rgba(134,220,124,0.5)'; g.setLineDash([4, 5]); g.beginPath(); g.moveTo(M.X(0.5), B.y); g.lineTo(M.X(0.5), B.y + B.h); g.stroke(); g.setLineDash([]);
  const pole = (re, im, col, r, label, side) => {
    const got = re > P.c, x = M.X(re), y = M.Y(im);
    g.beginPath(); g.arc(x, y, got ? r + 1 : r, 0, 7);
    if (got) { g.fillStyle = col; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.2; g.stroke(); } else { g.strokeStyle = col; g.globalAlpha = 0.55; g.lineWidth = 1.4; g.stroke(); g.globalAlpha = 1; }
    if (label) txt(g, label, x + (side || 8), y - 8, { size: 11.5, c: got ? '#fff' : C.dim, a: side < 0 ? 'right' : 'left' });
  };
  pole(1, 0, C.s, 5.5, 'x', 8); pole(0, 0, C.x, 5, '−ln 2π', 8);
  for (let k = 1; k <= 2; k++) pole(-2 * k, 0, C.n, 4.5, k === 1 ? 'x⁻²/(−2)' : null, 4);
  for (const g0 of (P.zs || [])) if (g0 < Y) { pole(0.5, g0, C.zero, 3.6, g0 === P.zs[0] ? '−x^ρ/ρ' : null, 8); pole(0.5, -g0, C.zero, 3.6, null); }
  // the contour with arrowheads
  const cx = M.X(clamp(P.c, m.x0, m.x1)); g.strokeStyle = C.s; g.lineWidth = 2.6; g.beginPath(); g.moveTo(cx, B.y + B.h); g.lineTo(cx, B.y); g.stroke();
  g.fillStyle = C.s; g.beginPath(); g.moveTo(cx, B.y + 2); g.lineTo(cx - 6, B.y + 14); g.lineTo(cx + 6, B.y + 14); g.fill();
  g.restore();
  txt(g, 'Re s = ' + P.c.toFixed(2), clamp(cx + 8, B.x + 4, B.x + B.w - 60), B.y + B.h - 8, { size: 12, c: C.s });
  txt(g, 'Im s', B.x + 4, B.y + 12, { size: 11 });
  txt(g, '−4', M.X(-4), B.y + B.h + 15, { a: 'center', size: 10.5 }); txt(g, '−2', M.X(-2), B.y + B.h + 15, { a: 'center', size: 10.5 }); txt(g, '0', M.X(0), B.y + B.h + 15, { a: 'center', size: 10.5 }); txt(g, '1', M.X(1), B.y + B.h + 15, { a: 'center', size: 10.5 }); txt(g, '2', M.X(2), B.y + B.h + 15, { a: 'center', size: 10.5 });
}

// ---- 4b. Perron's kernel -------------------------------------------------------------------------------
// P = { u0, u1, vals (k_T at 120 steps of u = ln y), T }
export function drawKernel(g, R, P) {
  bg(g, R);
  const B = plotBox(R, 40, 10, 12, 28), m = { x0: P.u0, x1: P.u1, y0: -0.35, y1: 1.35 }, n = P.vals.length - 1;
  const ts = [0.1, 0.25, 0.5, 1, 2, 4, 10].filter(y => Math.log(y) > P.u0 && Math.log(y) < P.u1).map(y => Math.log(y));
  const M = axes(g, B, m, { xt: ts, xf: v => String(+Math.exp(v).toPrecision(2)), yt: [0, 0.5, 1] });
  clipTo(g, B);
  g.strokeStyle = 'rgba(232,137,220,0.8)'; g.lineWidth = 1.4; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(M.X(P.u0), M.Y(0)); g.lineTo(M.X(0), M.Y(0)); g.lineTo(M.X(0), M.Y(1)); g.lineTo(M.X(P.u1), M.Y(1)); g.stroke(); g.setLineDash([]);
  const pts = []; for (let i = 0; i <= n; i++) pts.push(M.X(P.u0 + (P.u1 - P.u0) * i / n), M.Y(P.vals[i]));
  path(g, pts, C.s, 2.4); g.restore();
  txt(g, 'y', B.x + B.w / 2, B.y + B.h + 25, { a: 'center', size: 13, c: C.x, italic: true, serif: true });
  legend(g, [['the integral up to height T', C.s], ['the ideal step', C.x]], B.x + 10, B.y + 16, fsz(R) - 1);
}

// ---- 5. ψ from the zeros -----------------------------------------------------------------------------------
// P = { X, N, mode: 'psi' | 'dev', zs, L, P (ψ table), waves (how many strips) }
export function drawPsiWaves(g, R, P) {
  bg(g, R);
  const { X, N, zs, L, P: PS } = P, dev = P.mode === 'dev', B = plotBox(R, 40, 10, 12, 8), hT = B.h * 0.56;
  const B1 = { x: B.x, y: B.y, w: B.w, h: hT }, B2 = { x: B.x, y: B.y + hT + 12, w: B.w, h: B.h - hT - 12 - 18 };
  const f = (v, x) => dev ? v - x : v, xa = 1.5;
  const step = Math.max(1.5, B1.w / 260), rec = [], xsr = [];
  let lo = Infinity, hi = -Infinity;
  for (let px = 0; px <= B1.w; px += step) { const x = xa + (X - xa) * px / B1.w; xsr.push(x); const v = f(E.psiRecon(x, N, zs), x); rec.push(v); }
  for (let n = 2; n <= X; n++) { for (const v of [f(PS[n - 1], n), f(PS[n], n)]) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  for (const v of rec) { if (isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  if (!dev) { lo = 0; hi = Math.max(hi, X) * 1.04; } else { const pad = (hi - lo) * 0.08 + 0.5; lo -= pad; hi += pad; }
  const m1 = { x0: xa, x1: X, y0: lo, y1: hi }, M1 = axes(g, B1, m1, { xf: v => String(Math.round(v)) });
  clipTo(g, B1);
  if (!dev) { g.strokeStyle = C.x; g.setLineDash([5, 4]); g.lineWidth = 1.2; g.beginPath(); g.moveTo(M1.X(xa), M1.Y(xa)); g.lineTo(M1.X(X), M1.Y(X)); g.stroke(); g.setLineDash([]); }
  else { g.strokeStyle = C.x; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(B1.x, M1.Y(0)); g.lineTo(B1.x + B1.w, M1.Y(0)); g.stroke(); g.setLineDash([]); }
  g.strokeStyle = 'rgba(255,214,150,0.95)'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(M1.X(xa), M1.Y(f(PS[1], xa)));
  for (let n = 2; n <= Math.ceil(X); n++) { g.lineTo(M1.X(n), M1.Y(f(PS[n - 1], n))); g.lineTo(M1.X(n), M1.Y(f(PS[n], n))); if (dev) g.lineTo(M1.X(Math.min(n + 1, X)), M1.Y(f(PS[n], Math.min(n + 1, X)))); }
  g.stroke();
  const pts = []; for (let i = 0; i < rec.length; i++) pts.push(M1.X(xsr[i]), M1.Y(rec[i]));
  path(g, pts, C.zero, 2.4); g.restore();
  txt(g, dev ? 'ψ₀(x) − x' : 'ψ₀(x)', B1.x + 8, B1.y + 14, { size: 12, c: 'rgb(255,214,150)', italic: true, serif: true });
  legend(g, [['from N zeros', C.zero]], B1.x + B1.w - 120, B1.y + 16, 11);
  // the stacked waves: the terms −2 Re(x^ρ/ρ), one strip per zero
  const m = Math.min(6, Math.ceil(N)), strips = []; for (let j = 0; j < m; j++) strips.push(j);
  const lastIdx = Math.ceil(N) - 1; if (N > 6) strips.push(lastIdx);
  const rows = Math.max(1, strips.length), sh = B2.h / rows, amp = 2 * Math.sqrt(X) / Math.hypot(0.5, zs[0]);
  clipTo(g, { x: B2.x - 36, y: B2.y - 4, w: B2.w + 40, h: B2.h + 8 });
  strips.forEach((j, row) => {
    const yc = B2.y + sh * (row + 0.5), col = j === lastIdx && N > 6 ? '#ffffff' : `hsl(${150 + j * 24},70%,62%)`, w = Math.min(1, N - j), p2 = [];
    g.strokeStyle = 'rgba(170,180,255,0.09)'; g.lineWidth = 1; g.beginPath(); g.moveTo(B2.x, yc); g.lineTo(B2.x + B2.w, yc); g.stroke();
    for (let px = 0; px <= B2.w; px += 1.5) { const x = xa + (X - xa) * px / B2.w; p2.push(B2.x + px, yc - (-w * E.wave(x, zs[j])) / amp * sh * 0.46); }
    path(g, p2, col, 1.4);
    txt(g, 'γ=' + zs[j].toFixed(1), B2.x - 4, yc + 4, { a: 'right', size: 10, c: col });
  });
  g.restore();
  txt(g, 'x', B.x + B.w / 2, R.y + R.h - 5, { a: 'center', size: 13, c: C.x, italic: true, serif: true });
}

// ---- 6. π, Li, R, x / ln x -----------------------------------------------------------------------------------
// P = { X, mode: 'values' | 'diff', d: { x, pi, li, r, xl } (arrays of equal length), hover (x or null) }
export function drawPiChart(g, R, P) {
  bg(g, R);
  const { d, X } = P, B = plotBox(R, 48, 10, 12, 28), diff = P.mode === 'diff', n = d.x.length;
  const series = diff ? [[d.li.map((v, i) => d.pi[i] - v), C.zeta, 'π − Li'], [d.r.map((v, i) => d.pi[i] - v), C.zero, 'π − R']] : [[d.pi, '#ffd8a8', 'π(x)'], [d.li, C.zeta, 'Li(x)'], [d.r, C.zero, 'R(x)'], [d.xl, C.n, 'x / ln x']];
  let lo = diff ? Infinity : 0, hi = -Infinity;
  for (const [a] of series) for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (diff) { const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad; } else hi *= 1.04;
  const M = axes(g, B, { x0: 0, x1: X, y0: lo, y1: hi }, { xf: v => fmt(v) });
  clipTo(g, B);
  if (diff) { g.strokeStyle = C.axis; g.beginPath(); g.moveTo(B.x, M.Y(0)); g.lineTo(B.x + B.w, M.Y(0)); g.stroke(); }
  series.forEach(([a, col, name], si) => { const pts = []; for (let i = 0; i < n; i++) pts.push(M.X(d.x[i]), M.Y(a[i])); path(g, pts, col, si === 0 && !diff ? 2.8 : 1.8, !diff && si === 1 ? [6, 4] : null); });
  if (P.hover != null) { const hx = M.X(P.hover); g.strokeStyle = C.s; g.lineWidth = 1; g.beginPath(); g.moveTo(hx, B.y); g.lineTo(hx, B.y + B.h); g.stroke(); }
  g.restore();
  legend(g, series.map(s => [s[2], s[1]]), B.x + 10, B.y + 16, fsz(R) - 1);
  txt(g, 'x', B.x + B.w / 2, B.y + B.h + 25, { a: 'center', size: 13, c: C.x, italic: true, serif: true });
}

// ---- 8. Schoenfeld ------------------------------------------------------------------------------------------------------
// P = { sch, X, hover }
export function drawSchoenfeld(g, R, P) {
  bg(g, R);
  const { sch, X } = P, B = plotBox(R, 44, 10, 12, 28), x0 = Math.log10(2657), x1 = Math.log10(Math.max(X, 1e4));
  const L = v => Math.log10(Math.max(v, 0.3)), top = Math.ceil(L(E.schoenfeldBound(Math.pow(10, x1))) + 0.3);
  const m = { x0, x1, y0: -0.3, y1: top }, xt = []; for (let e = 4; e <= x1; e++) xt.push(e);
  const M = axes(g, B, m, { xt, xf: v => '10^' + v, yt: nice(0, top, 5), yf: v => '10^' + v });
  clipTo(g, B);
  const dv = [], mx = [], bd = []; let last = 0;
  for (let i = 0; i < sch.x.length && sch.x[i] <= X; i++) { const lx = Math.log10(sch.x[i]); dv.push(M.X(lx), M.Y(L(Math.abs(sch.dev[i])))); mx.push(M.X(lx), M.Y(L(sch.max[i]))); last = i; }
  for (let i = 0; i <= 60; i++) { const lx = x0 + (x1 - x0) * i / 60; bd.push(M.X(lx), M.Y(L(E.schoenfeldBound(Math.pow(10, lx))))); }
  path(g, bd, C.zeta, 2.6); path(g, dv, 'rgba(255,154,98,0.75)', 1.2); path(g, mx, C.prime, 2.4);
  if (P.hover != null) { const hx = M.X(Math.log10(P.hover)); g.strokeStyle = C.s; g.lineWidth = 1; g.beginPath(); g.moveTo(hx, B.y); g.lineTo(hx, B.y + B.h); g.stroke(); }
  g.restore();
  legend(g, [['√x ln x / 8π', C.zeta], ['largest |π − li| so far', C.prime], ['|π − li| at the primes', 'rgba(255,154,98,0.75)']], B.x + 10, B.y + 16, fsz(R) - 1);
  txt(g, 'x', B.x + B.w / 2, B.y + B.h + 25, { a: 'center', size: 13, c: C.x, italic: true, serif: true });
}

// ---- 7. 3-4-1 -------------------------------------------------------------------------------------------------------------
// P = { mode: 'sigma' | 't', sigma, t, xs, ys (ln f), at (the marked x) }
export function drawTriple(g, R, P) {
  bg(g, R);
  const B = plotBox(R, 40, 10, 12, 28), m0 = P.xs[0], m1 = P.xs[P.xs.length - 1];
  const ymax = Math.max(1, Math.min(6, Math.max(...P.ys.filter(isFinite)) * 1.05)), m = { x0: m0, x1: m1, y0: -ymax * 0.18, y1: ymax }, M = axes(g, B, m, { xf: v => (+v.toFixed(2)).toString() });
  clipTo(g, B);
  g.fillStyle = 'rgba(255,90,90,0.10)'; g.fillRect(B.x, M.Y(0), B.w, B.y + B.h - M.Y(0));
  g.strokeStyle = 'rgba(255,120,120,0.7)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(B.x, M.Y(0)); g.lineTo(B.x + B.w, M.Y(0)); g.stroke();
  const pts = []; for (let i = 0; i < P.xs.length; i++) pts.push(M.X(P.xs[i]), M.Y(Math.min(P.ys[i], ymax * 1.2)));
  path(g, pts, C.zeta, 2.6);
  const ax = M.X(clamp(P.at, m0, m1)); g.strokeStyle = C.s; g.lineWidth = 1; g.beginPath(); g.moveTo(ax, B.y); g.lineTo(ax, B.y + B.h); g.stroke();
  g.restore();
  txt(g, 'ln f ≥ 0', B.x + 8, B.y + 14, { size: 12, c: C.zeta });
  txt(g, 'forbidden: f < 1', B.x + 8, B.y + B.h - 8, { size: 11, c: 'rgba(255,140,140,0.85)' });
  txt(g, P.mode === 'sigma' ? 'σ' : 't', B.x + B.w / 2, B.y + B.h + 25, { a: 'center', size: 13, c: C.s, italic: true, serif: true });
  // inset: 3 + 4 cos θ + cos 2θ = 2 (1 + cos θ)²
  const iw = Math.min(150, B.w * 0.36), ih = Math.min(84, B.h * 0.3), ix = B.x + B.w - iw - 8, iy = B.y + 8;
  g.fillStyle = 'rgba(7,8,13,0.82)'; g.fillRect(ix - 4, iy - 4, iw + 8, ih + 22); g.strokeStyle = C.axis; g.strokeRect(ix - 3.5, iy - 3.5, iw + 7, ih + 21);
  const ip = []; for (let i = 0; i <= 60; i++) { const th = 2 * Math.PI * i / 60; ip.push(ix + iw * i / 60, iy + ih - (3 + 4 * Math.cos(th) + Math.cos(2 * th)) / 8 * ih); }
  g.strokeStyle = 'rgba(255,120,120,0.6)'; g.beginPath(); g.moveTo(ix, iy + ih); g.lineTo(ix + iw, iy + ih); g.stroke(); path(g, ip, C.prime, 1.8);
  txt(g, '3 + 4 cos θ + cos 2θ ≥ 0', ix + iw / 2, iy + ih + 14, { a: 'center', size: 10.5, c: '#c3c8d6' });
}

// ---- 9. backwards ------------------------------------------------------------------------------------------------------------
// P = { N, zs, U (largest u = ln x) }
export function drawBackwards(g, R, P) {
  bg(g, R);
  const { N, zs, U } = P, B = plotBox(R, 40, 12, 12, 28), n = Math.min(1600, Math.round(B.w * 2.2)), v = new Float64Array(n + 1);
  let lo = 0, hi = 1;
  for (let i = 0; i <= n; i++) { v[i] = E.reverseSum(0.05 + (U - 0.05) * i / n, N, zs); lo = Math.min(lo, v[i]); hi = Math.max(hi, v[i]); }
  const pad = (hi - lo) * 0.06, m = { x0: 0.05, x1: U, y0: lo - pad, y1: hi + pad };
  const xt = [], M0 = mapper(B, m); for (const q of [2, 3, 5, 10, 20, 40]) if (Math.log(q) < U) xt.push(Math.log(q));
  const M = axes(g, B, m, { xt, xf: u => String(Math.round(Math.exp(u))), yt: nice(lo, hi, 3) });
  clipTo(g, B);
  const L = E.lambdaTable(Math.ceil(Math.exp(U)) + 1);
  for (let q = 2; q < L.length; q++) if (L[q] > 0 && Math.log(q) <= U) {
    const x = M.X(Math.log(q)), p = Math.round(Math.exp(L[q]));
    g.strokeStyle = hue(p, 0.55); g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, B.y); g.lineTo(x, B.y + B.h); g.stroke();
    if (q <= 16 || (q <= 40 && P.labels !== false && B.w > 500)) txt(g, String(q), x, B.y + 10, { a: 'center', size: 10, c: hue(p, 1, 70) });
  }
  const pts = []; for (let i = 0; i <= n; i++) pts.push(M.X(0.05 + (U - 0.05) * i / n), M.Y(v[i]));
  path(g, pts, C.zero, 1.8); g.restore();
  txt(g, 'ln x', B.x + B.w / 2, B.y + B.h + 25, { a: 'center', size: 12.5, c: C.x, italic: true, serif: true });
  txt(g, '−Σ cos(γ ln x)', B.x + 8, B.y + B.h - 8, { size: 12, c: C.zero });
}
