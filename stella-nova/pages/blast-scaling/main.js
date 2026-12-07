// ============================================================================
//  BLAST SCALING  ·  main.js  (ES module)
// ----------------------------------------------------------------------------
//  The five widgets of the page "Dimensional analysis: the blast wave" and
//  the TeX boxes. All physics comes from physics.js (no DOM there); this file
//  only reads inputs, draws and writes text. TeX goes through
//  lib/sci-math.js (MathJax SVG, local copy in vendor/).
//
//  Every drag is a pointer event or a native range input. Controls are at
//  least 44 px high (style.css). No timers run unless the Play button is on.
//
//  GREP MAP
//    grep -n 'function frontWidget'   the expanding front, clock, scale bar, scrub
//    grep -n 'function expWidget'     three exponent sliders, leftover units, lock
//    grep -n 'function solveWidget'   the linear system, one step at a time
//    grep -n 'function fitWidget'     log-log plot, drag the line, best fit
//    grep -n 'function calcWidget'    rho, R, t to E, with presets
//    grep -n '// ---- boot'           start-up
// ============================================================================
import * as P from './physics.js';
import { typeset } from '../../lib/sci-math.js';
import './saver.js';   // screensaver hook (window.snSaver)

const $ = id => document.getElementById(id);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const rg = (label, value, warn) => `<div class="rg${warn ? ' warn' : ''}"><small>${label}</small><b>${value}</b></div>`;
const texFrac = f => { const [n, d] = f; return d === 1 ? String(n) : `${n < 0 ? '-' : ''}\\frac{${Math.abs(n)}}{${d}}`; };
const f20 = n => P.fracStr(P.frac(n, 20));
function sciHtml(v, d = 2) {
  if (!Number.isFinite(v)) return String(v);
  if (v === 0) return '0';
  const e = Math.floor(Math.log10(Math.abs(v))); const m = v / Math.pow(10, e);
  if (e >= -3 && e < 4) return String(Number(v.toPrecision(3)));
  return `${m.toFixed(d)} × 10<sup>${e}</sup>`;
}
function canvasPoint(cv, ev) {
  const r = cv.getBoundingClientRect();
  return { x: (ev.clientX - r.left) * cv.width / r.width, y: (ev.clientY - r.top) * cv.height / r.height };
}

// ---- 1. the front ------------------------------------------------------------------
function frontWidget() {
  const cv = $('frontCv'), ctx = cv.getContext('2d'), slider = $('frontT'), play = $('frontPlay'), read = $('frontRead');
  const W = cv.width, H = cv.height, cx = W / 2, cy = H / 2 + 6, unit = H * 0.46;   // R(t=1) = 1 unit
  const tOf = v => Math.pow(10, -2 + 2 * v / 1000);
  // fixed random gas dots
  let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const dots = Array.from({ length: 420 }, () => { const a = rnd() * 6.2832, r = Math.sqrt(rnd()) * 1.06; return { x: Math.cos(a) * r, y: Math.sin(a) * r, k: 0.5 + rnd() }; });
  function draw() {
    const t = tOf(+slider.value), R = P.frontRadius(t);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0d1019'; ctx.fillRect(0, 0, W, H);
    // interior glow
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * unit);
    g.addColorStop(0, 'rgba(255,196,107,0.30)'); g.addColorStop(0.7, 'rgba(255,196,107,0.10)'); g.addColorStop(1, 'rgba(143,208,255,0.16)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * unit, 0, 6.2832); ctx.fill();
    // gas dots
    for (const d of dots) {
      const inside = Math.hypot(d.x, d.y) < R;
      ctx.fillStyle = inside ? `rgba(255,214,150,${0.55 * d.k})` : `rgba(150,165,200,${0.28 * d.k})`;
      ctx.fillRect(cx + d.x * unit, cy + d.y * unit * 1.0, 2, 2);
    }
    // earlier fronts, equally spaced in log time
    ctx.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      const te = Math.pow(10, -2 + i * 0.25); if (te >= t) break;
      ctx.strokeStyle = 'rgba(143,208,255,0.22)'; ctx.beginPath(); ctx.arc(cx, cy, P.frontRadius(te) * unit, 0, 6.2832); ctx.stroke();
    }
    // the front
    ctx.lineWidth = 3; ctx.strokeStyle = '#8fd0ff'; ctx.beginPath(); ctx.arc(cx, cy, R * unit, 0, 6.2832); ctx.stroke();
    // radius line
    ctx.lineWidth = 1.5; ctx.strokeStyle = '#ffc46b'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + R * unit * 0.7071, cy - R * unit * 0.7071); ctx.stroke();
    ctx.fillStyle = '#ffc46b'; ctx.font = '600 20px STIX Two Text, Georgia, serif'; ctx.fillText('R', cx + R * unit * 0.36 + 6, cy - R * unit * 0.36 - 6);
    // scale bar: 0.25 units, fixed
    const bx = 28, by = H - 34, bl = 0.25 * unit;
    ctx.strokeStyle = '#dde2ee'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + bl, by); ctx.moveTo(bx, by - 6); ctx.lineTo(bx, by + 6); ctx.moveTo(bx + bl, by - 6); ctx.lineTo(bx + bl, by + 6); ctx.stroke();
    ctx.fillStyle = '#dde2ee'; ctx.font = '500 15px Inter, system-ui, sans-serif'; ctx.fillText('0.25 length units', bx, by - 12);
    // clock: dial with one hand on a log scale, and the digital time
    const kx = W - 70, ky = 70, kr = 40, frac = +slider.value / 1000;
    ctx.strokeStyle = 'rgba(160,180,255,0.4)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(kx, ky, kr, 0, 6.2832); ctx.stroke();
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832 - 1.5708; ctx.beginPath(); ctx.moveTo(kx + Math.cos(a) * (kr - 6), ky + Math.sin(a) * (kr - 6)); ctx.lineTo(kx + Math.cos(a) * kr, ky + Math.sin(a) * kr); ctx.stroke(); }
    const ha = frac * 6.2832 - 1.5708; ctx.strokeStyle = '#ffc46b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(kx, ky); ctx.lineTo(kx + Math.cos(ha) * (kr - 8), ky + Math.sin(ha) * (kr - 8)); ctx.stroke();
    ctx.fillStyle = '#dde2ee'; ctx.textAlign = 'center'; ctx.font = '600 20px Inter, system-ui, sans-serif'; ctx.fillText('t = ' + t.toFixed(t < 0.1 ? 3 : 2), kx, ky + kr + 28);
    ctx.font = '12px Inter, system-ui, sans-serif'; ctx.fillStyle = '#8a92a6'; ctx.fillText('time units, log dial', kx, ky + kr + 46); ctx.textAlign = 'left';
    read.innerHTML = `t = ${t.toFixed(3)}, R = t<sup>2/5</sup> = ${R.toFixed(3)}. Doubling t multiplies R by ${Math.pow(2, 0.4).toFixed(3)}; speed dR/dt = (2/5) R/t = ${(0.4 * R / t).toFixed(2)}.`;
  }
  slider.addEventListener('input', draw);
  let raf = 0, last = 0;
  function tick(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    let v = +slider.value + dt * 120; if (v > 1000) v = 0;
    slider.value = v; draw(); raf = requestAnimationFrame(tick);
  }
  play.addEventListener('click', () => {
    if (raf) { cancelAnimationFrame(raf); raf = 0; play.textContent = 'Play'; return; }
    play.textContent = 'Pause'; last = performance.now(); raf = requestAnimationFrame(tick);
  });
  draw();
}

// ---- 2. exponent sliders ---------------------------------------------------------------
function expWidget() {
  const box = $('expDemo'), ins = { a: $('expA'), b: $('expB'), c: $('expC') }, outs = { a: $('expAv'), b: $('expBv'), c: $('expCv') };
  const left = $('expLeft'), verdict = $('expVerdict'), tex = $('expTex');
  function update() {
    const v = { a: +ins.a.value, b: +ins.b.value, c: +ins.c.value };
    for (const k of 'abc') outs[k].textContent = f20(v[k]);
    const res = P.residual(v.a, v.b, v.c);
    left.innerHTML = ['M mass', 'L length', 'T time'].map((nm, i) => `<div class="cell${res[i] === 0 ? ' zero' : ''}"><small>${nm}</small><b>${f20(res[i])}</b></div>`).join('');
    const locked = P.unitsCancel(v.a, v.b, v.c);
    box.classList.toggle('locked', locked);
    const lead = `E^{${texFrac(P.frac(v.a, 20))}}\\,\\rho^{${texFrac(P.frac(v.b, 20))}}\\,t^{${texFrac(P.frac(v.c, 20))}}`;
    typeset(tex, locked ? `R=S\\,${lead}\\quad\\checkmark` : `R\;\\overset{?}{\\sim}\;${lead}`);
    verdict.textContent = locked
      ? 'Locked. The units cancel: this is the only choice, a = 1/5, b = −1/5, c = 2/5.'
      : (res.every(x => x === 0) ? '' : `Left over: M^${f20(res[0])} L^${f20(res[1])} T^${f20(res[2])}. Make all three zero.`);
  }
  for (const k of 'abc') ins[k].addEventListener('input', update);
  box.querySelectorAll('.exprow').forEach(row => row.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    const inp = ins[row.dataset.k]; inp.value = Math.max(-20, Math.min(20, +inp.value + +b.dataset.d)); update();
  })));
  update();
}

// ---- 3. the linear system, step by step --------------------------------------------------
function solveWidget() {
  const sol = P.solveExponents();
  const A = P.fracStr(sol.a), B = P.fracStr(sol.b), C = P.fracStr(sol.c);
  const steps = [
    { tex: '[E]=\\mathrm{M\\,L^{2}\\,T^{-2}},\\quad[\\rho]=\\mathrm{M\\,L^{-3}},\\quad[t]=\\mathrm{T},\\quad[R]=\\mathrm{L}', text: 'Write the units of each quantity as powers of M, L and T.' },
    { tex: '[E^{a}\\rho^{b}t^{c}]=\\mathrm{M^{a+b}\;L^{2a-3b}\;T^{-2a+c}}\;\\overset{!}{=}\;\\mathrm{L}^{1}', text: 'Multiply the units with the trial exponents. The product must be a length, so M and T must disappear and L must appear once.' },
    { tex: '\\begin{aligned}\\mathrm{M:}\;&a+b=0\\\\ \\mathrm{L:}\;&2a-3b=1\\\\ \\mathrm{T:}\;&-2a+c=0\\end{aligned}', text: 'Matching each unit gives three linear equations in three unknowns.' },
    { tex: 'b=-a,\\qquad 2a+3a=1\\;\\Rightarrow\\;a=\\tfrac{1}{5},\\quad b=-\\tfrac{1}{5}', text: 'Mass gives b = −a. Put that in the length equation: 5a = 1, so a = 1/5 and b = −1/5.' },
    { tex: `c=2a=\\tfrac{2}{5}`, text: 'Time gives c = 2a = 2/5.' },
    { tex: 'R=S\\,E^{1/5}\\rho^{-1/5}t^{2/5}=S\\left(\\frac{E\\,t^{2}}{\\rho}\\right)^{1/5}', text: `The exponents are (a, b, c) = (${A}, ${B}, ${C}), found by exact elimination in physics.js. Only the number S is still open.` },
  ];
  let i = 0;
  const show = () => {
    typeset($('solveTex'), steps[i].tex); $('solveText').textContent = steps[i].text;
    $('solveCount').textContent = `step ${i + 1} of ${steps.length}`;
    $('solvePrev').disabled = i === 0; $('solveNext').disabled = i === steps.length - 1;
  };
  $('solvePrev').addEventListener('click', () => { if (i > 0) { i--; show(); } });
  $('solveNext').addEventListener('click', () => { if (i < steps.length - 1) { i++; show(); } });
  show();
}

// ---- 4. the fit -------------------------------------------------------------------------
function fitWidget() {
  const cv = $('fitCv'), ctx = cv.getContext('2d'), slider = $('fitE'), readEl = $('fitRead');
  const W = cv.width, H = cv.height, M = { l: 74, r: 20, t: 20, b: 58 };
  const RHO = 1.25, pts = P.points(), best = P.bestLog10E(pts, RHO);
  let mode = 'log', logE = 13;
  const X0 = -4.2, X1 = -1.0;
  const Y = { log: [0.9, 2.5], tay: [7.4, 11.0] };
  const px = x => M.l + (x - X0) / (X1 - X0) * (W - M.l - M.r);
  const py = y => { const [a, b] = Y[mode]; return H - M.b - (y - a) / (b - a) * (H - M.t - M.b); };
  const ix = X => X0 + (X - M.l) / (W - M.l - M.r) * (X1 - X0);
  const iy = Pp => { const [a, b] = Y[mode]; return a + (H - M.b - Pp) / (H - M.t - M.b) * (b - a); };
  const yOfPoint = p => mode === 'log' ? Math.log10(p.R) : P.taylorY(p.R);
  const lineY = x => mode === 'log' ? Math.log10(P.blastRadius(Math.pow(10, logE), RHO, Math.pow(10, x))) : x + 5 + 0.5 * (logE - Math.log10(RHO));
  const logEat = (x, y) => mode === 'log' ? 5 * y - 2 * x + Math.log10(RHO) : 2 * (y - x - 5) + Math.log10(RHO);
  function draw() {
    ctx.fillStyle = '#0d1019'; ctx.fillRect(0, 0, W, H);
    ctx.font = '13px Inter, system-ui, sans-serif'; ctx.lineWidth = 1;
    // grid and ticks: x decades of time
    const xt = [[-4, '0.1 ms'], [-3, '1 ms'], [-2, '10 ms'], [-1, '100 ms']];
    ctx.textAlign = 'center';
    for (const [x, l] of xt) { ctx.strokeStyle = 'rgba(160,180,255,0.12)'; ctx.beginPath(); ctx.moveTo(px(x), M.t); ctx.lineTo(px(x), H - M.b); ctx.stroke(); ctx.fillStyle = '#8a92a6'; ctx.fillText(l, px(x), H - M.b + 20); }
    ctx.textAlign = 'right';
    const yt = mode === 'log' ? [10, 20, 50, 100, 200].map(r => [Math.log10(r), r + ' m']) : [8, 9, 10, 11].map(v => [v, String(v)]);
    for (const [y, l] of yt) { ctx.strokeStyle = 'rgba(160,180,255,0.12)'; ctx.beginPath(); ctx.moveTo(M.l, py(y)); ctx.lineTo(W - M.r, py(y)); ctx.stroke(); ctx.fillStyle = '#8a92a6'; ctx.fillText(l, M.l - 8, py(y) + 4); }
    ctx.strokeStyle = 'rgba(160,180,255,0.4)'; ctx.strokeRect(M.l, M.t, W - M.l - M.r, H - M.t - M.b);
    ctx.textAlign = 'center'; ctx.fillStyle = '#c3cadb';
    ctx.fillText('time t (log scale)', (M.l + W - M.r) / 2, H - 10);
    ctx.save(); ctx.translate(16, (M.t + H - M.b) / 2); ctx.rotate(-Math.PI / 2);
    ctx.fillText(mode === 'log' ? 'radius R (log scale)' : '(5/2) log10 R, R in cm', 0, 0); ctx.restore();
    // clip the plot
    ctx.save(); ctx.beginPath(); ctx.rect(M.l, M.t, W - M.l - M.r, H - M.t - M.b); ctx.clip();
    // the line
    ctx.lineWidth = 3; ctx.strokeStyle = '#ffc46b'; ctx.beginPath(); ctx.moveTo(px(X0), py(lineY(X0))); ctx.lineTo(px(X1), py(lineY(X1))); ctx.stroke();
    // the points
    for (const p of pts) { ctx.fillStyle = '#8fd0ff'; ctx.beginPath(); ctx.arc(px(Math.log10(p.t)), py(yOfPoint(p)), 4.5, 0, 6.2832); ctx.fill(); }
    ctx.restore();
    ctx.textAlign = 'left'; ctx.fillStyle = '#ffc46b'; ctx.fillText(mode === 'log' ? 'slope 2/5' : 'slope 1 (45 degrees)', M.l + 12, M.t + 22);
    ctx.fillStyle = '#8fd0ff'; ctx.fillText('● Taylor 1950, Table 1 (25 points)', M.l + 12, M.t + 42);
    // readout
    const E = Math.pow(10, logE), rms = P.rmsLogR(pts, logE, RHO);
    readEl.innerHTML = rg('energy E, S = 1', sciHtml(E) + ' J') + rg('energy with S = 1.033', sciHtml(E * Math.pow(P.S_AIR, -5)) + ' J') +
      rg('miss of the line', `${(100 * (Math.pow(10, rms) - 1)).toFixed(0)}% in R (rms)`, rms > 0.06) + rg('best fit for comparison', sciHtml(Math.pow(10, best)) + ' J');
  }
  function setLog(v) { logE = Math.max(10, Math.min(17, v)); slider.value = Math.round(logE * 100); draw(); }
  slider.addEventListener('input', () => setLog(+slider.value / 100));
  $('fitBest').addEventListener('click', () => setLog(best));
  for (const b of [$('fitModeLog'), $('fitModeTay')]) b.addEventListener('click', () => {
    mode = b.dataset.m; $('fitModeLog').classList.toggle('on', mode === 'log'); $('fitModeTay').classList.toggle('on', mode === 'tay'); draw();
  });
  let dragging = false;
  const move = ev => { const p = canvasPoint(cv, ev); setLog(logEat(ix(p.x), iy(p.y))); };
  cv.addEventListener('pointerdown', ev => { dragging = true; cv.setPointerCapture(ev.pointerId); move(ev); ev.preventDefault(); });
  cv.addEventListener('pointermove', ev => { if (dragging) move(ev); });
  const end = ev => { dragging = false; try { cv.releasePointerCapture(ev.pointerId); } catch (e) { /* not captured */ } };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  setLog(logE);
}

// ---- 5. calculator -----------------------------------------------------------------------
function calcWidget() {
  const ins = { rho: $('inRho'), R: $('inR'), t: $('inT'), c: $('inC') }, out = $('calcOut'), note = $('calcNote');
  function update() {
    const v = {}; let bad = false;
    for (const k in ins) { v[k] = P.parseNum(ins[k].value); const b = !(v[k] > 0); ins[k].classList.toggle('bad', b); bad = bad || b; }
    if (bad) { out.innerHTML = rg('result', 'Enter four positive numbers.', true); return; }
    const E = P.blastEnergy(v.rho, v.R, v.t), Es = P.blastEnergy(v.rho, v.R, v.t, P.S_AIR);
    const speed = P.shockSpeed(v.R, v.t), M = speed / v.c;
    out.innerHTML = rg('E ≈ ρ R⁵ / t²', sciHtml(E) + ' J') + rg('with S = 1.033 (γ = 1.4 only)', sciHtml(Es) + ' J') +
      rg('in erg', sciHtml(E * 1e7) + ' erg') + rg('shock speed (2/5) R/t', sciHtml(speed) + ' m/s') +
      rg('Mach number', M.toFixed(M < 10 ? 1 : 0) + (M < 3 ? ' (too weak: formula not valid)' : M < 5 ? ' (marginal)' : ' (strong)'), M < 5);
  }
  for (const k in ins) ins[k].addEventListener('input', () => { note.textContent = ''; update(); });
  document.querySelectorAll('#calc [data-p]').forEach(b => b.addEventListener('click', () => {
    const p = P.PRESETS[b.dataset.p];
    ins.rho.value = String(p.rho); ins.R.value = String(p.R); ins.t.value = String(p.t); ins.c.value = String(p.c0);
    note.textContent = p.note; update();
  }));
  update();
}

// ---- boot --------------------------------------------------------------------------------
for (const e of $('doc').querySelectorAll('[data-tex]')) if (e.dataset.tex) typeset(e, e.dataset.tex, { display: !('inline' in e.dataset) });
frontWidget();
expWidget();
solveWidget();
fitWidget();
calcWidget();
