// ============================================================================
//  THE MATHS OF PARTICLES4ALL  ·  main.js — three small live figures + TeX
//  Figures use the pure step functions of toys.js. Each is drawn on demand
//  (A, C) or runs a loop (B) that stops when it is off screen, when the tab
//  is hidden and on pagehide (the shell swaps pages in an iframe).
//    figA  density constraint, k Jacobi iterations     (section 5)
//    figB  live 2D water, the substep of section 1     (sections 1 to 6)
//    figC  shape matching, Newton iterations           (section 7)
// ============================================================================
import * as T from './toys.js';
import { typesetAll } from '../../lib/sci-math.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const COL = { bg: '#10131c', m1: '#62c4ff', m2: '#ff9a62', m3: '#86dc7c', m4: '#e889dc', m5: '#ffd666', dim: '#8b92a2', ink: '#dfe3ec' };
const stoppers = [];          // everything that must stop on teardown

function setup(cv) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), r = cv.getBoundingClientRect();
  const w = Math.max(10, Math.round(r.width || 300)), h = Math.max(10, Math.round(r.height || 300));
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = COL.bg; g.fillRect(0, 0, w, h);
  return { g, w, h };
}
function dot(g, x, y, r, c) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill(); }
function lerpCol(t, a, b) { return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`; }
function slider(id, fn) { const el = $(id); if (!el) return null; el.addEventListener('input', () => fn(+el.value)); return el; }
// redraw a static figure on resize; paint once now
function onResize(cv, paint) {
  if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(() => paint()); ro.observe(cv); stoppers.push(() => ro.disconnect()); }
}
// a loop that runs only while its canvas is on screen and the tab is visible
function visibleLoop(cv, step) {
  let vis = true, raf = 0, on = true, last = 0;
  const run = () => { if (!raf && vis && on && !document.hidden) raf = requestAnimationFrame(tick); };
  const tick = now => { raf = 0; if (!(vis && on && !document.hidden)) return; if (now - last >= 14) { last = now; step(); } run(); };
  if (typeof IntersectionObserver === 'function') { const io = new IntersectionObserver(es => { vis = es[es.length - 1].isIntersecting; run(); }); io.observe(cv); stoppers.push(() => io.disconnect()); }
  document.addEventListener('visibilitychange', run);
  stoppers.push(() => { on = false; cancelAnimationFrame(raf); raf = 0; document.removeEventListener('visibilitychange', run); });
  return { set(v) { on = v; run(); }, get on() { return on; }, run };
}

// ---- figure A: relaxing a compressed block ------------------------------------
function figA() {
  const cv = $('cvA'); if (!cv) return;
  const S0 = T.makeFluid({ nx: 12, ny: 14 }); T.compress(S0, 0.85);
  let curves = { on: null, off: null }, k = 0, withS = true;
  const compute = () => {
    curves.on = T.relaxCurve(S0, 12, { sCorrK: 0.1, iterations: 4 });
    curves.off = T.relaxCurve(S0, 12, { sCorrK: 0, iterations: 4 });
  };
  const paint = () => {
    const { g, w, h } = setup(cv), cur = (withS ? curves.on : curves.off), e = cur[k];
    const bw = S0.box[0], bh = S0.box[1], pw = w, ph = h * 0.74, sc = Math.min(pw / bw, ph / bh), ox = (pw - bw * sc) / 2, oy = 4;
    g.strokeStyle = 'rgba(170,165,255,0.3)'; g.strokeRect(ox, oy, bw * sc, bh * sc);
    const rr = Math.max(2, S0.d * sc * 0.5);
    for (let i = 0; i < S0.n; i++) {
      const c = clamp((e.rho[i] / S0.rho0 - 1) / 0.6, 0, 1);
      dot(g, ox + e.px[i] * sc, oy + (bh - e.py[i]) * sc, rr, lerpCol(c, [230, 235, 245], [255, 130, 60]));
    }
    // graph of maxC against k
    const gx = 28, gy = h * 0.77, gw = w - 40, gh = h * 0.2, mx = Math.max(...cur.map(q => q.maxC), 0.05);
    g.strokeStyle = 'rgba(170,165,255,0.25)'; g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx, gy + gh); g.lineTo(gx + gw, gy + gh); g.stroke();
    g.strokeStyle = COL.m2; g.lineWidth = 1.5; g.beginPath();
    cur.forEach((q, i) => { const x = gx + gw * i / 12, y = gy + gh * (1 - q.maxC / mx); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); g.lineWidth = 1;
    dot(g, gx + gw * k / 12, gy + gh * (1 - e.maxC / mx), 3.5, COL.m5);
    g.fillStyle = COL.dim; g.font = '10px Inter, sans-serif'; g.fillText('max C+', 2, gy + 8); g.fillText('k = 0 .. 12', gx + gw - 52, gy + gh + 11);
    $('aOut').textContent = `k = ${k}   max C+ = ${e.maxC.toFixed(3)}   mean C+ = ${e.meanC.toFixed(3)}`;
  };
  compute();
  slider('aK', v => { k = clamp(Math.round(v), 0, 12); $('aKv').textContent = String(k); paint(); });
  $('aS')?.addEventListener('change', ev => { withS = ev.target.checked; paint(); });
  onResize(cv, paint); paint();
}

// ---- figure B: live 2D water ------------------------------------------------------
function figB() {
  const cv = $('cvB'); if (!cv) return;
  let S = T.makeFluid({ nx: 12, ny: 14 }), it = 4, sub = 2, withS = true, frame = 0;
  const P = () => ({ dt: 1 / 60 / sub, iterations: it, sCorrK: withS ? 0.1 : 0 });
  const paint = () => {
    const { g, w, h } = setup(cv), bw = S.box[0], bh = S.box[1], sc = Math.min(w / bw, h / bh), ox = (w - bw * sc) / 2, oy = (h - bh * sc) / 2;
    g.strokeStyle = 'rgba(170,165,255,0.3)'; g.strokeRect(ox, oy, bw * sc, bh * sc);
    const rr = Math.max(2, S.d * sc * 0.5);
    for (let i = 0; i < S.n; i++) {
      const sp = clamp(Math.hypot(S.vx[i], S.vy[i]) / 2, 0, 1);
      dot(g, ox + S.x[i] * sc, oy + (bh - S.y[i]) * sc, rr, lerpCol(sp, [26, 90, 217], [191, 235, 255]));
    }
  };
  const step = () => {
    for (let s = 0; s < sub; s++) T.substep(S, P());
    if (++frame % 6 === 0) { const st = T.densityStats(S, P()); $('bOut').textContent = `mean rho/rho0 = ${st.meanRatio.toFixed(3)}   max C+ = ${st.maxC.toFixed(3)}`; }
    paint();
  };
  const loop = visibleLoop(cv, step);
  slider('bIt', v => { it = clamp(Math.round(v), 1, 8); $('bItv').textContent = String(it); });
  slider('bSub', v => { sub = clamp(Math.round(v), 1, 4); $('bSubv').textContent = String(sub); });
  $('bS')?.addEventListener('change', ev => { withS = ev.target.checked; });
  $('bPlay')?.addEventListener('click', () => { loop.set(!loop.on); $('bPlay').textContent = loop.on ? 'Pause' : 'Play'; });
  $('bReset')?.addEventListener('click', () => { S = T.makeFluid({ nx: 12, ny: 14 }); paint(); });
  onResize(cv, paint); paint(); loop.run();
}

// ---- figure C: shape matching --------------------------------------------------------
function figC() {
  const cv = $('cvC'); if (!cv) return;
  const Q = T.lShape(), st = { th: 60, sh: 0.7, j: 0.08, k: 1, proj: false };
  const jit = Q.map((_, i) => [Math.sin(i * 12.9898) * 0.5, Math.cos(i * 78.233) * 0.5]);   // fixed pseudo-random offsets
  const cloud = () => {
    const a = st.th * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return Q.map((q, i) => { const x = q[0] + st.sh * q[1] + st.j * jit[i][0], y = q[1] + st.j * jit[i][1]; return [c * x - s * y, s * x + c * y]; });
  };
  const paint = () => {
    const { g, w, h } = setup(cv), P = cloud(), ex = T.shapeMatch(P, Q, 40), cur = T.shapeMatch(P, Q, st.k);
    const sc = Math.min(w, h * 0.7) / 3.4, cx = w / 2, cy = h * 0.37, X = p => cx + p[0] * sc, Y = p => cy - p[1] * sc;
    const ref = T.projectShape(cur.c, cur.R, Q), best = T.projectShape(ex.c, ex.R, Q);
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.setLineDash([3, 3]);
    best.forEach(p => { g.beginPath(); g.arc(cx + (p[0] - ex.c[0]) * sc, cy - (p[1] - ex.c[1]) * sc, 4.5, 0, 6.2832); g.stroke(); }); g.setLineDash([]);
    const rp = T.rmsDeform(P, cur.c, cur.R, Q);
    ref.forEach(p => dot(g, cx + (p[0] - cur.c[0]) * sc, cy - (p[1] - cur.c[1]) * sc, 3.2, COL.m4));
    P.forEach((p, i) => { const q = st.proj ? ref[i] : p; const oxp = st.proj ? q[0] - cur.c[0] : q[0] - cur.c[0], oyp = q[1] - cur.c[1]; dot(g, cx + oxp * sc, cy - oyp * sc, 2.4, COL.m2); });
    // error of R_k against the closed form, k = 0 .. 8, log scale
    const gx = 28, gy = h * 0.74, gw = w - 40, gh = h * 0.2;
    g.strokeStyle = 'rgba(170,165,255,0.25)'; g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx, gy + gh); g.lineTo(gx + gw, gy + gh); g.stroke();
    const errs = []; for (let k = 0; k <= 8; k++) { const m = T.shapeMatch(P, Q, k); errs.push(Math.hypot(...m.R.map((v, i) => v - ex.R[i]))); }
    const lg = e => clamp(Math.log10(Math.max(e, 1e-12)), -12, 1), pos = e => gy + gh * (1 - (lg(e) + 12) / 13);
    g.strokeStyle = COL.m4; g.lineWidth = 1.5; g.beginPath(); errs.forEach((e, i) => { const x = gx + gw * i / 8, y = pos(e); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); g.lineWidth = 1;
    dot(g, gx + gw * st.k / 8, pos(errs[st.k]), 3.5, COL.m5);
    g.fillStyle = COL.dim; g.font = '10px Inter, sans-serif'; g.fillText('log |R_k - R*|', 2, gy + 8); g.fillText('k = 0 .. 8', gx + gw - 44, gy + gh + 11);
    $('cOut').textContent = `k = ${st.k}   |R_k - R*| = ${errs[st.k].toExponential(1)}   rms deformation = ${rp.toFixed(3)}   Newton steps used = ${cur.iters}`;
  };
  const bind = (id, outId, key, fmt, scale = 1) => slider(id, v => { st[key] = v * scale; $(outId).textContent = fmt(st[key]); paint(); });
  bind('cTh', 'cThv', 'th', v => `${Math.round(v)}°`); bind('cSh', 'cShv', 'sh', v => v.toFixed(2), 0.01);
  bind('cJ', 'cJv', 'j', v => v.toFixed(2), 0.01); bind('cK', 'cKv', 'k', v => String(v));
  $('cP')?.addEventListener('change', ev => { st.proj = ev.target.checked; paint(); });
  onResize(cv, paint); paint();
}

figA(); figB(); figC();
typesetAll(document);

// teardown: the shell swaps pages inside an iframe
addEventListener('pagehide', () => { for (const f of stoppers.splice(0)) f(); });
