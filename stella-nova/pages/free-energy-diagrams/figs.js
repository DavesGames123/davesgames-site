// ============================================================================
//  FREE ENERGY DIAGRAMS  ·  figs.js   (the painters; used by main.js and saver.js)
// ----------------------------------------------------------------------------
//  Each painter is paint*(ctx, W, H, p) on a plain 2D context. No DOM.
//  Profiles and levels come from physics.js; nothing is drawn that the
//  physics does not compute.
// ============================================================================
import * as P from './physics.js';
import * as D from './draw.js';
const { COL } = D;
const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const lg = v => Math.log10(v);

export const LAND1 = [{ x: 0, G: 25 }, { x: 0.18, G: 0 }, { x: 0.5, G: 18 }, { x: 0.82, G: -12 }, { x: 1, G: 12 }];
export const DS1 = 120; // J/(mol K) for the H curve of section 1
export const H1 = (x, T = P.T0) => P.profile(LAND1, x) + T * DS1 * smooth(x) / 1000;

// 1: ball on a landscape. p: {x, showH}
export function paintBall(ctx, W, H, p) {
  D.clear(ctx, W, H);
  const hs = p.showH ? [0, 1].map(i => H1(i)) : [];
  const F = new D.Frame(W, H, -30, p.showH ? 45 : 35, { l: 40 });
  D.axes(ctx, F, { step: 20, ylabel: p.showH ? 'G and H (kJ/mol)' : 'G (kJ/mol)' });
  D.curve(ctx, F, LAND1, { xa: 0, xb: 1, color: COL.ink });
  if (p.showH) {
    ctx.beginPath();
    for (let i = 0; i <= 100; i++) { const x = i / 100, px = F.X(x), py = F.Y(H1(x)); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
    ctx.strokeStyle = COL.h; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]);
    D.text(ctx, 'H', F.X(0.97), F.Y(H1(1)) - 6, { color: COL.h, font: '600 12px Inter, sans-serif' });
    D.text(ctx, 'G', F.X(0.97), F.Y(12) + 14, { color: COL.ink, font: '600 12px Inter, sans-serif' });
  }
  D.text(ctx, 'reactants', F.X(0.18), F.Y(0) + 20, { align: 'center', color: COL.r });
  D.text(ctx, 'products', F.X(0.82), F.Y(-12) + 20, { align: 'center', color: COL.p });
  D.text(ctx, 'transition state', F.X(0.5), F.Y(18) - 8, { align: 'center', color: COL.bar });
  const x = Math.max(0, Math.min(1, p.x));
  D.dot(ctx, F.X(x), F.Y(P.profile(LAND1, x)) - 9, 9, COL.r, { stroke: '#fff' });
}

// 2a: levels and the equilibrium mixture bar. p: {dG0, T}
export function paintLevels(ctx, W, H, p) {
  D.clear(ctx, W, H);
  const F = new D.Frame(W, H, -48, 70, { l: 38, b: 78 });
  D.axes(ctx, F, { step: 20, xlabel: '', ylabel: 'G (kJ/mol)' });
  const pts = [{ x: 0.05, G: 0 }, { x: 0.5, G: Math.max(0, p.dG0) + 25 }, { x: 0.95, G: p.dG0 }];
  D.level(ctx, F, 0.05, 0.95, 0, COL.r); D.level(ctx, F, 0.5, 0.95, p.dG0, COL.p);
  D.curve(ctx, F, pts, { xa: 0.05, xb: 0.95 });
  D.arrow(ctx, F, 0.78, 0, p.dG0, COL.dg, 'ΔG°');
  D.text(ctx, 'R', F.X(0.05), F.Y(0) - 8, { color: COL.r, font: '600 12px Inter, sans-serif' });
  D.text(ctx, 'P', F.X(0.95), F.Y(p.dG0) - 8, { color: COL.p, font: '600 12px Inter, sans-serif', align: 'right' });
  const xp = P.productFraction(p.dG0, p.T), K = P.kFromDG(p.dG0, p.T), by = H - 66, bx = F.l, bw = W - F.l - F.r;
  D.stack(ctx, bx, by, bw, 20, [{ f: 1 - xp, color: COL.r, label: `R ${(100 * (1 - xp)).toFixed(1)} %` }, { f: xp, color: COL.p, label: `P ${(100 * xp).toFixed(1)} %` }]);
  D.text(ctx, 'equilibrium mixture', bx, by - 5, { color: COL.dim, font: '11px Inter, sans-serif' });
  // log10 K gauge: every notch is a factor of ten
  const gy = H - 22, lk = Math.max(-11, Math.min(11, lg(K)));
  ctx.strokeStyle = 'rgba(200,210,255,0.4)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(bx, gy); ctx.lineTo(bx + bw, gy); ctx.stroke();
  for (let k = -10; k <= 10; k++) { const x = bx + bw * (k + 11) / 22; ctx.beginPath(); ctx.moveTo(x, gy - (k % 5 === 0 ? 5 : 3)); ctx.lineTo(x, gy + (k % 5 === 0 ? 5 : 3)); ctx.stroke(); if (k % 5 === 0) D.text(ctx, k, x, gy + 16, { align: 'center', color: COL.dim, font: '10px ui-monospace, Menlo, monospace' }); }
  D.dot(ctx, bx + bw * (lk + 11) / 22, gy, 5, COL.p);
  D.text(ctx, 'log₁₀ K', bx, gy - 6, { color: COL.dim, font: '11px Inter, sans-serif' });
}

// 2b: free energy of the mixture against composition. p: {dG0, T, logQ}
export function paintBowl(ctx, W, H, p) {
  D.clear(ctx, W, H);
  const N = 160, ys = []; for (let i = 1; i < N; i++) ys.push(P.mixtureG(p.dG0, i / N, p.T));
  ys.push(0, p.dG0);
  const lo = Math.min(...ys), hi = Math.max(...ys), pad = Math.max(2, (hi - lo) * 0.18);
  const F = new D.Frame(W, H, lo - pad, hi + pad, { l: 44 });
  D.axes(ctx, F, { step: D.niceStep(hi - lo + 2 * pad), xlabel: 'fraction of product x →', ylabel: 'G of the mixture (kJ/mol)', xticks: [[0, '0'], [0.5, '0.5'], [1, '1']] });
  ctx.beginPath(); for (let i = 1; i < N; i++) { const x = i / N; const px = F.X(x), py = F.Y(ys[i - 1]); if (i > 1) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.4; ctx.stroke();
  const Q = Math.pow(10, p.logQ), x = P.xFromQ(Q), g = P.mixtureG(p.dG0, x, p.T), s = P.mixtureSlope(p.dG0, x, p.T);
  const K = P.kFromDG(p.dG0, p.T), xe = P.productFraction(p.dG0, p.T);
  D.dot(ctx, F.X(xe), F.Y(P.mixtureG(p.dG0, xe, p.T)), 5, COL.p); D.text(ctx, 'Q = K', F.X(xe), F.Y(P.mixtureG(p.dG0, xe, p.T)) + 16, { align: 'center', color: COL.p });
  ctx.save(); ctx.beginPath(); ctx.rect(F.l, F.t, W - F.l - F.r, H - F.t - F.b); ctx.clip();
  const L = 0.18;
  ctx.beginPath(); ctx.moveTo(F.X(x - L), F.Y(g - s * L)); ctx.lineTo(F.X(x + L), F.Y(g + s * L)); ctx.strokeStyle = COL.dg; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  D.dot(ctx, F.X(x), F.Y(g), 6, COL.h, { stroke: '#fff' });
}

// 3a: profile with Boltzmann tail. p: {B, T}
export function paintBarrier(ctx, W, H, p) {
  D.clear(ctx, W, H);
  const top = p.B + 30, F = new D.Frame(W, H, -35, top, { l: 40, x0: 0, x1: 1.6 });
  D.axes(ctx, F, { step: D.niceStep(top + 35), xlabel: '', ylabel: 'G (kJ/mol)' });
  const pts = [{ x: 0.08, G: 0 }, { x: 0.5, G: p.B }, { x: 0.92, G: -20 }];
  D.curve(ctx, F, pts, { xa: 0.08, xb: 0.92 });
  D.level(ctx, F, 0.08, 1.5, p.B, COL.bar);
  D.arrow(ctx, F, 0.3, 0, p.B, COL.bar, 'ΔG‡', { dx: -8, align: 'right' });
  // log-scale Boltzmann populations, one notch = factor 10
  const x0 = F.X(1.12), wmax = F.X(1.55) - x0, Lmax = 45, RTv = P.RT(p.T);
  D.text(ctx, 'molecules with this much energy', x0, F.t + 10, { color: COL.dim, font: '10px Inter, sans-serif' });
  for (let g = 0; g <= top; g += (top > 120 ? 2 : 1)) {
    const f = Math.exp(-g / RTv), w = Math.max(0, 1 + lg(f) / Lmax) * wmax;
    D.bar(ctx, x0, F.Y(g + (top > 120 ? 2 : 1)), w, Math.abs(F.Y(g) - F.Y(g + 1)) * (top > 120 ? 2 : 1) + 0.5, g >= p.B ? COL.bar : 'rgba(98,196,255,0.55)');
  }
  const fB = P.boltzmannFraction(p.B, p.T);
  D.text(ctx, `above barrier: ${P.fmtSci(fB, 2)}`, F.X(1.55), F.Y(p.B) - 6, { align: 'right', color: COL.bar, font: '11px ui-monospace, Menlo, monospace' });
  D.text(ctx, 'width: log scale', F.X(1.55), H - 8, { align: 'right', color: COL.dim, font: '10px Inter, sans-serif' });
}

// 3c: Arrhenius plot. p: {B, T}
export function paintArrhenius(ctx, W, H, p) {
  D.clear(ctx, W, H);
  const Ts = [], N = 60; for (let i = 0; i <= N; i++) Ts.push(200 + 250 * i / N);
  const ys = Ts.map(T => lg(P.eyringK(p.B, T))), lo = Math.min(...ys), hi = Math.max(...ys), pad = Math.max(0.5, (hi - lo) * 0.15);
  const F = new D.Frame(W, H, lo - pad, hi + pad, { l: 46, x0: 1000 / 450, x1: 1000 / 200 });
  D.axes(ctx, F, { step: D.niceStep(hi - lo + 2 * pad), xlabel: '1000 / T  (K⁻¹)', ylabel: 'log₁₀ k  (s⁻¹)', xticks: [2.5, 3, 3.5, 4, 4.5, 5].map(v => [v, String(v)]) });
  ctx.beginPath(); Ts.forEach((T, i) => { const px = F.X(1000 / T), py = F.Y(ys[i]); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.4; ctx.stroke();
  const u0 = 1000 / p.T, y0 = lg(P.eyringK(p.B, p.T)), slope = -P.arrheniusEa(p.B, p.T) / (P.R * Math.LN10);
  ctx.save(); ctx.beginPath(); ctx.rect(F.l, F.t, W - F.l - F.r, H - F.t - F.b); ctx.clip();
  ctx.beginPath(); ctx.moveTo(F.X(F.x0), F.Y(y0 + slope * (F.x0 - u0))); ctx.lineTo(F.X(F.x1), F.Y(y0 + slope * (F.x1 - u0)));
  ctx.strokeStyle = COL.dg; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]); ctx.restore();
  D.dot(ctx, F.X(u0), F.Y(y0), 6, COL.s, { stroke: '#fff' });
}

// 4a profile and 4b map. p: {dG0, B, pre}
export function paintOneStep(ctx, W, H, p) {
  D.clear(ctx, W, H);
  const top = Math.max(p.B, p.dG0) + 20, bot = Math.min(0, p.dG0) - 15;
  const F = new D.Frame(W, H, bot, top, { l: 42 });
  D.axes(ctx, F, { step: D.niceStep(top - bot), ylabel: 'G (kJ/mol)' });
  const pts = [{ x: 0.1, G: 0 }, { x: 0.5, G: Math.max(p.B, p.dG0 + 0.01) }, { x: 0.9, G: p.dG0 }];
  D.level(ctx, F, 0.1, 0.9, 0, COL.r); D.level(ctx, F, 0.5, 0.9, p.dG0, COL.p);
  D.curve(ctx, F, pts, { xa: 0.1, xb: 0.9 });
  D.arrow(ctx, F, 0.3, 0, p.B, COL.bar, 'ΔG‡', { dx: -8, align: 'right' });
  if (Math.abs(p.dG0) > (top - bot) * 0.04) D.arrow(ctx, F, 0.82, 0, p.dG0, COL.dg, 'ΔG°', { dx: -8, align: 'right' });
}
export const MAP = { g0: -14, g1: 82 };
export function paintMap(ctx, W, H, p) {
  D.clear(ctx, W, H);
  const F = new D.Frame(W, H, MAP.g0, MAP.g1, { l: 44, x0: -60, x1: 40, b: 34 });
  D.axes(ctx, F, { step: 20, xlabel: 'ΔG° (kJ/mol)', ylabel: 'log₁₀ half-life (s)', xticks: [-60, -40, -20, 0, 20, 40].map(v => [v, String(v)]), xlabelDy: 4 });
  const ly = lg(P.AGE_UNIVERSE);
  D.level(ctx, F, -60, 40, 0, COL.dim); D.level(ctx, F, -60, 40, ly, COL.bar);
  D.text(ctx, '1 s', F.X(-58), F.Y(0) - 4, { color: COL.dim, font: '10px Inter, sans-serif' });
  D.text(ctx, 'age of the universe', F.X(-58), F.Y(ly) - 4, { color: COL.bar, font: '10px Inter, sans-serif' });
  for (const q of p.presets || []) { D.dot(ctx, F.X(q.dG0), F.Y(lg(P.halfLife(P.eyringK(q.B, P.T0)))), 4, 'rgba(200,210,255,0.55)'); D.text(ctx, q.name, F.X(q.dG0) + 7, F.Y(lg(P.halfLife(P.eyringK(q.B, P.T0)))) + 4, { color: COL.dim, font: '10px Inter, sans-serif', align: q.dG0 > 10 ? 'right' : 'left' }); }
  D.dot(ctx, F.X(p.dG0), F.Y(lg(P.halfLife(P.eyringK(p.B, P.T0)))), 7, COL.dg, { stroke: '#fff' });
}

// 5a landscape with populations. p: {dH, dS, T}
export function paintTemp(ctx, W, H, p) {
  D.clear(ctx, W, H);
  const dG = P.deltaGfromHS(p.dH, p.dS, p.T), RTv = P.RT(p.T), B = 40;
  const pts = [{ x: 0.1, G: 0 }, { x: 0.5, G: Math.max(0, dG) + B }, { x: 0.9, G: dG }];
  const lo = Math.min(0, dG) - 20, hi = Math.max(0, dG) + B + 25;
  const F = new D.Frame(W, H, lo, hi, { l: 42, b: 52 });
  D.axes(ctx, F, { step: D.niceStep(hi - lo), xlabel: '', ylabel: 'G (kJ/mol)' });
  const gm = Math.min(0, dG);
  for (let i = 0; i < 100; i++) {
    const xa = 0.1 + 0.8 * i / 100, xb = 0.1 + 0.8 * (i + 1) / 100, w = Math.exp(-(P.profile(pts, (xa + xb) / 2) - gm) / RTv);
    ctx.beginPath(); ctx.moveTo(F.X(xa), F.Y(P.profile(pts, xa))); ctx.lineTo(F.X(xb), F.Y(P.profile(pts, xb)));
    ctx.strokeStyle = `rgba(255,214,102,${(0.25 + 0.75 * w).toFixed(3)})`; ctx.lineWidth = 2 + 6 * w; ctx.stroke();
  }
  D.text(ctx, `ΔG = ${dG.toFixed(1)} kJ/mol at ${p.T} K`, F.X(0.5), F.t + 12, { align: 'center', color: COL.dg, font: '600 12px Inter, sans-serif' });
  const xp = P.productFraction(dG, p.T);
  D.stack(ctx, F.l, H - 40, W - F.l - F.r, 18, [{ f: 1 - xp, color: COL.r, label: `R ${(100 * (1 - xp)).toFixed(1)} %` }, { f: xp, color: COL.p, label: `P ${(100 * xp).toFixed(1)} %` }]);
}
// 5b: the three terms against T. p: {dH, dS, T}
export function paintTerms(ctx, W, H, p) {
  D.clear(ctx, W, H);
  const f = T => [p.dH, -T * p.dS / 1000, P.deltaGfromHS(p.dH, p.dS, T)];
  const vals = [100, 700].flatMap(f).concat(0), lo = Math.min(...vals), hi = Math.max(...vals), pad = Math.max(5, (hi - lo) * 0.12);
  const F = new D.Frame(W, H, lo - pad, hi + pad, { l: 44, x0: 100, x1: 700 });
  D.axes(ctx, F, { step: D.niceStep(hi - lo + 2 * pad), xlabel: 'T (K)', ylabel: 'kJ/mol', xticks: [100, 300, 500, 700].map(v => [v, String(v)]), xlabelDy: 4 });
  D.level(ctx, F, 100, 700, 0, COL.dim, { dash: [2, 3] });
  [[0, COL.h, 'ΔH'], [1, COL.s, '−TΔS'], [2, COL.dg, 'ΔG']].forEach(([k, c, lab]) => {
    ctx.beginPath(); ctx.moveTo(F.X(100), F.Y(f(100)[k])); ctx.lineTo(F.X(700), F.Y(f(700)[k])); ctx.strokeStyle = c; ctx.lineWidth = k === 2 ? 3 : 2; ctx.stroke();
    D.text(ctx, lab, F.X(690), F.Y(f(700)[k]) - 5, { align: 'right', color: c, font: '600 12px Inter, sans-serif' });
    D.dot(ctx, F.X(p.T), F.Y(f(p.T)[k]), 4.5, c);
  });
  if (p.dS !== 0 && p.dH * p.dS > 0) { const Tx = P.crossoverT(p.dH, p.dS); if (Tx >= 100 && Tx <= 700) { D.dot(ctx, F.X(Tx), F.Y(0), 6, '#fff'); D.text(ctx, `T = ${Tx.toFixed(0)} K`, F.X(Tx), F.Y(0) - 10, { align: 'center', font: '11px Inter, sans-serif' }); } }
}

// 6: a cycle profile. p: {I, Ts, dGr, marks}
export function cycleXs(n) { const xs = []; for (let i = 0; i < n; i++) { xs.push(0.07 + i * 0.86 / (n)); xs.push(0.07 + (i + 0.5) * 0.86 / n); } xs.push(0.93); return xs; }
export function cyclePoints(I, Ts, dGr) {
  const n = I.length, xs = cycleXs(n), pts = [];
  for (let i = 0; i < n; i++) { pts.push({ x: xs[2 * i], G: I[i] }); pts.push({ x: xs[2 * i + 1], G: Ts[i] }); }
  pts.push({ x: xs[2 * n], G: I[0] + dGr }); return pts;
}
export function paintCycle(ctx, W, H, p) {
  D.clear(ctx, W, H);
  const pts = cyclePoints(p.I, p.Ts, p.dGr), [lo, hi] = D.gRange([pts], 0.12);
  const F = new D.Frame(W, H, lo, hi, { l: 42 });
  D.axes(ctx, F, { step: D.niceStep(hi - lo), ylabel: 'G (kJ/mol)' });
  D.curve(ctx, F, pts, { xa: pts[0].x, xb: pts[pts.length - 1].x });
  const n = p.I.length;
  for (let i = 0; i < n; i++) {
    D.text(ctx, 'I' + (i + 1), F.X(pts[2 * i].x), F.Y(p.I[i]) + 16, { align: 'center', color: COL.r, font: '600 12px Inter, sans-serif' });
    D.text(ctx, 'TS' + (i + 1), F.X(pts[2 * i + 1].x), F.Y(p.Ts[i]) - 8, { align: 'center', color: COL.bar, font: '600 12px Inter, sans-serif' });
  }
  D.text(ctx, 'I1 + ΔGr', F.X(0.93), F.Y(p.I[0] + p.dGr) + 16, { align: 'right', color: COL.dim });
  if (p.marks) {
    const { tdts, tdi } = p.marks, i = tdts, j = tdi, base = i >= j ? p.I[j] : p.I[j] - p.dGr;
    D.dot(ctx, F.X(pts[2 * i + 1].x), F.Y(p.Ts[i]), 6, COL.bar); D.dot(ctx, F.X(pts[2 * j].x), F.Y(p.I[j]), 6, COL.r);
    D.level(ctx, F, pts[2 * j].x, pts[2 * i + 1].x + 0.04, base, COL.r);
    D.arrow(ctx, F, pts[2 * i + 1].x + 0.04, base, p.Ts[i], COL.dg, 'δE', { dx: 6 });
  }
}

// 7: catalyst. p: {mode, lower}
export const ENZ = { I: [0, -20, -35], Ts: [10, 45, -20], dGr: -25 };
export function paintCat(ctx, W, H, p) {
  D.clear(ctx, W, H);
  const plain = [{ x: 0.07, G: 0 }, { x: 0.5, G: 100 }, { x: 0.93, G: -25 }];
  const F = new D.Frame(W, H, -50, 125, { l: 42 });
  D.axes(ctx, F, { step: 25, ylabel: 'G (kJ/mol)' });
  D.curve(ctx, F, plain, { xa: 0.07, xb: 0.93, color: COL.dim, dash: [6, 5], width: 2 });
  D.level(ctx, F, 0.07, 0.93, 0, COL.r); D.level(ctx, F, 0.5, 0.93, -25, COL.p);
  if (p.mode === 'enz') {
    const pts = cyclePoints(ENZ.I, ENZ.Ts, ENZ.dGr);
    D.curve(ctx, F, pts, { xa: 0.07, xb: 0.93, color: COL.p });
    ['E+S', 'ES', 'EP'].forEach((s, i) => D.text(ctx, s, F.X(pts[2 * i].x), F.Y(ENZ.I[i]) + 15, { align: 'center', color: COL.r }));
    D.text(ctx, 'E+P', F.X(0.93), F.Y(-25) + 15, { align: 'right', color: COL.p });
  } else {
    const c = [{ x: 0.07, G: 0 }, { x: 0.5, G: 100 - p.lower }, { x: 0.93, G: -25 }];
    D.curve(ctx, F, c, { xa: 0.07, xb: 0.93, color: COL.p });
    D.arrow(ctx, F, 0.62, 100 - p.lower, 100, COL.bar, 'lowered', { dx: 6 });
    D.text(ctx, 'with catalyst', F.X(0.5), F.Y(100 - p.lower) + 18, { align: 'center', color: COL.p });
  }
  D.text(ctx, 'without', F.X(0.5), F.Y(100) - 8, { align: 'center', color: COL.dim });
  D.arrow(ctx, F, 0.97, 0, -25, COL.dg, '', {});
}

// 8: Hammond. p: {dG, dGint}
export function paintHammond(ctx, W, H, p) {
  D.clear(ctx, W, H);
  const lam = 4 * p.dGint, F = new D.Frame(W, H, -100, 170, { l: 42, x0: -0.05, x1: 1.05 });
  D.axes(ctx, F, { step: 50, xlabel: 'reaction coordinate →', xticks: [[0, '0'], [0.5, '0.5'], [1, '1']] });
  const xs = P.crossingTS(p.dG, p.dGint), B = P.crossingBarrier(p.dG, p.dGint);
  ctx.save(); ctx.beginPath(); ctx.rect(F.l, F.t, W - F.l - F.r, H - F.t - F.b); ctx.clip();
  const N = 120; const par = f => { ctx.beginPath(); for (let i = 0; i <= N; i++) { const x = -0.05 + 1.1 * i / N, px = F.X(x), py = F.Y(f(x)); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); } };
  par(x => lam * x * x); ctx.strokeStyle = 'rgba(98,196,255,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  par(x => p.dG + lam * (1 - x) * (1 - x)); ctx.strokeStyle = 'rgba(134,220,124,0.35)'; ctx.stroke();
  ctx.beginPath(); for (let i = 0; i <= N; i++) { const x = i / N, px = F.X(x), py = F.Y(P.crossingG(p.dG, p.dGint, x)); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.6; ctx.stroke(); ctx.restore();
  D.level(ctx, F, 0.5, 0.5, 0, COL.dim);
  ctx.strokeStyle = COL.grid; ctx.beginPath(); ctx.moveTo(F.X(0.5), F.t); ctx.lineTo(F.X(0.5), H - F.b); ctx.stroke();
  ctx.strokeStyle = COL.bar; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(F.X(xs), F.Y(B)); ctx.lineTo(F.X(xs), H - F.b); ctx.stroke(); ctx.setLineDash([]);
  D.dot(ctx, F.X(xs), F.Y(B), 6, COL.bar, { stroke: '#fff' });
  D.text(ctx, p.dG < 0 ? 'early: looks like the reactant' : p.dG > 0 ? 'late: looks like the product' : 'halfway', F.X(xs), F.Y(B) - 12, { align: xs < 0.5 ? 'left' : 'right', color: COL.bar, font: '600 12px Inter, sans-serif' });
}

// 9a: two products. p: {T, t, pops?}
export const TWOP = { dGa1: 15, dGa2: 19, G1: -45, G2: -50 };
export const C1 = '#5fe0c8', C2 = '#ffd666';
export function paintTwoP(ctx, W, H, p, pp = TWOP) {
  D.clear(ctx, W, H);
  const a = [{ x: 0.08, G: 0 }, { x: 0.3, G: pp.dGa1 }, { x: 0.55, G: pp.G1 }], b = [{ x: 0.08, G: 0 }, { x: 0.32, G: pp.dGa2 }, { x: 0.82, G: pp.G2 }];
  const F = new D.Frame(W, H, -62, 30, { l: 42 });
  D.axes(ctx, F, { step: 20, ylabel: 'G (kJ/mol)' });
  D.curve(ctx, F, a, { xa: 0.08, xb: 0.55, color: C1 }); D.curve(ctx, F, b, { xa: 0.08, xb: 0.82, color: C2 });
  D.text(ctx, 'I', F.X(0.08), F.Y(0) - 10, { color: COL.r, font: '600 12px Inter, sans-serif' });
  D.text(ctx, 'P1 (1,2)', F.X(0.55), F.Y(pp.G1) + 15, { align: 'center', color: C1, font: '600 12px Inter, sans-serif' });
  D.text(ctx, 'P2 (1,4)', F.X(0.82), F.Y(pp.G2) + 15, { align: 'center', color: C2, font: '600 12px Inter, sans-serif' });
  if (p.st) for (const [x, g, f, c] of [[0.08, 0, p.st.I, COL.r], [0.55, pp.G1, p.st.P1, C1], [0.82, pp.G2, p.st.P2, C2]]) D.dot(ctx, F.X(x), F.Y(g) - 14, 3 + 9 * Math.sqrt(Math.max(0, f)), c);
}
// 9b: fractions against log t. p: {T, logt}
export function paintTwoPTime(ctx, W, H, p, pp = TWOP) {
  D.clear(ctx, W, H);
  const F = new D.Frame(W, H, -0.02, 1.02, { l: 40, x0: -12, x1: 10 });
  D.axes(ctx, F, { step: 0.25, fmt: v => v.toFixed(2), xlabel: 'log₁₀ (time / s)', ylabel: 'fraction', xticks: [-12, -8, -4, 0, 4, 8].map(v => [v, String(v)]), xlabelDy: 4 });
  const N = 110, rows = []; for (let i = 0; i <= N; i++) rows.push(P.twoProductState(pp, p.T, Math.pow(10, -12 + 22 * i / N)));
  for (const [k, c] of [['I', COL.dim], ['P1', C1], ['P2', C2]]) {
    ctx.beginPath(); rows.forEach((r, i) => { const px = F.X(-12 + 22 * i / N), py = F.Y(r[k]); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
    ctx.strokeStyle = c; ctx.lineWidth = 2.2; ctx.setLineDash(k === 'I' ? [4, 4] : []); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(F.X(p.logt), F.t); ctx.lineTo(F.X(p.logt), H - F.b); ctx.stroke();
  D.text(ctx, 'I', F.X(-11.5), F.Y(1) + 14, { color: COL.dim }); D.text(ctx, 'P1', F.X(9.5), F.Y(0.12), { color: C1, align: 'right' }); D.text(ctx, 'P2', F.X(9.5), F.Y(0.9), { color: C2, align: 'right' });
}

// 10 and 11: columns of one-step diagrams on a shared G axis. p: {cols: [{dG0, B, color, name}], gmin, gmax, ops}
export function paintColumns(ctx, W, H, p) {
  D.clear(ctx, W, H);
  const n = p.cols.length, F = new D.Frame(W, H, p.gmin, p.gmax, { l: 42, x0: 0, x1: n * 1.12 - 0.12 });
  D.axes(ctx, F, { step: D.niceStep(p.gmax - p.gmin), xlabel: '', ylabel: 'G (kJ/mol)' });
  p.cols.forEach((c, i) => {
    const o = i * 1.12, pts = [{ x: o + 0.1, G: 0 }, { x: o + 0.5, G: Math.max(0, c.dG0) + c.B }, { x: o + 0.9, G: c.dG0 }];
    if (c.ghost) { ctx.globalAlpha = 0.3; }
    D.level(ctx, F, o + 0.1, o + 0.9, 0, COL.r); D.level(ctx, F, o + 0.5, o + 0.9, c.dG0, COL.p);
    D.curve(ctx, F, pts, { xa: o + 0.1, xb: o + 0.9, color: c.color });
    D.arrow(ctx, F, o + 0.8, 0, c.dG0, COL.dg, `${c.dG0 > 0 ? '+' : '−'}${Math.abs(c.dG0).toFixed(1)}`, { dx: -6, align: 'right' });
    D.text(ctx, c.name, F.X(o + 0.5), F.t + 12, { align: 'center', color: c.color, font: '600 12px Inter, sans-serif' });
    if (c.extra !== undefined) { D.level(ctx, F, o + 0.1, o + 0.9, c.extra, COL.s); D.text(ctx, c.extraLabel || '', F.X(o + 0.1), F.Y(c.extra) - 4, { color: COL.s, font: '10px Inter, sans-serif' }); }
    ctx.globalAlpha = 1;
    if (i > 0 && p.ops) D.text(ctx, p.ops[i - 1], F.X(o - 0.06), F.Y((p.gmin + p.gmax) / 2), { align: 'center', font: '600 20px Inter, sans-serif', color: COL.dim });
  });
}
