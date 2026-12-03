// ============================================================================
//  ZETA AND PRIMES  ·  main.js  (the widgets, the TeX readouts, boot)
// ----------------------------------------------------------------------------
//  Ten canvases, each a Stage (canvas + redraw on demand) and a widget that
//  owns the controls. The painters are in draw.js, the numerics in engine.js.
//  The sieve to 10^6 runs through compute.js, in a worker when the browser has
//  one; the figures that need it draw a short wait line until it arrives. A
//  canvas draws only when something changed, except while a Play button runs.
//  A Play button stops when the reader drags a slider and at its end state.
//
//  GREP MAP
//    grep -n 'class Stage'          canvas box with redraw on demand
//    grep -n 'function sieveWidget' grep -n 'function mertWidget'
//    grep -n 'function lamWidget'   grep -n 'function conWidget'
//    grep -n 'function kerWidget'   grep -n 'function psiWidget'
//    grep -n 'function piWidget'    grep -n 'function triWidget'
//    grep -n 'function schWidget'   grep -n 'function revWidget'
// ============================================================================
import * as E from './engine.js';
import * as D from './draw.js';
import { makeCompute } from './compute.js';
import { typeset, typesetAll } from '../../lib/sci-math.js';
import './saver.js';

const $ = id => document.getElementById(id);
const clamp = D.clamp;

// number as TeX: 12 -> 12.000, 1.2e-9 -> 1.20\times10^{-9}
export function tn(v, d = 3) {
  if (!isFinite(v)) return v > 0 ? '\\infty' : '-\\infty';
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e7)) { const e = Math.floor(Math.log10(a)); return `${v < 0 ? '-' : ''}${(a / Math.pow(10, e)).toFixed(2)}\\times10^{${e}}`; }
  return (v < 0 && +a.toFixed(d) !== 0 ? '-' : '') + a.toFixed(d);
}
const timers = {};
function tex(id, s) { const el = $(id); if (el && el.dataset.tex !== s) typeset(el, s); }
function later(key, fn, ms = 30) { clearTimeout(timers[key]); timers[key] = setTimeout(fn, ms); }

// ---- shared pieces --------------------------------------------------------------
class Stage {
  constructor(id, draw) {
    this.cv = $(id); this.g = this.cv.getContext('2d'); this.draw = draw; this.w = 320; this.h = 240; this.dpr = 1; this.q = 0;
    if (typeof ResizeObserver !== 'undefined') { this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.cv.parentElement); }
    else addEventListener('resize', () => this.resize());
    this.resize();
  }
  resize() {
    const r = this.cv.parentElement.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.max(60, Math.round(r.width)), h = Math.max(60, Math.round(r.height));
    if (this.sized && w === this.w && h === this.h && dpr === this.dpr) return;
    this.sized = true; this.w = w; this.h = h; this.dpr = dpr;
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    this.invalidate();
  }
  invalidate() { if (this.q) return; this.q = requestAnimationFrame(() => { this.q = 0; this.paint(); }); }
  paint() { const g = this.g; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); this.draw(g, { x: 0, y: 0, w: this.w, h: this.h }); }
  local(e) { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
}
// a slider with its output; fmt(v) -> text. Returns { get, set }. onUser runs when the reader moves it.
function slider(id, fmt, onUser) {
  const el = $(id), out = $(id + 'V');
  const show = () => { if (out) out.textContent = fmt(+el.value); };
  el.addEventListener('input', () => { show(); onUser(+el.value); });
  show();
  return { get: () => +el.value, set: v => { el.value = String(v); show(); } };
}
function segment(id, onPick) {
  const box = $(id), btns = [...box.querySelectorAll('button')];
  btns.forEach(b => b.addEventListener('click', () => { btns.forEach(o => o.classList.toggle('on', o === b)); onPick(b.dataset.v); }));
  return { get: () => (btns.find(b => b.classList.contains('on')) || btns[0]).dataset.v };
}
// a Play button. tick(dt) returns false at the end state. stop() ends it (the reader dragged a slider).
function player(id, labels, tick, onEnd) {
  const btn = $(id); let raf = 0, last = 0, on = false;
  const stop = () => { on = false; cancelAnimationFrame(raf); btn.textContent = labels[0]; };
  const loop = ts => {
    if (!on) return;
    const dt = Math.min(0.1, Math.max(0, (ts - last) / 1000)); last = ts;
    if (tick(dt) === false) { stop(); onEnd && onEnd(); return; }
    raf = requestAnimationFrame(loop);
  };
  btn.addEventListener('click', () => {
    if (on) { stop(); return; }
    on = true; btn.textContent = labels[1]; last = performance.now(); if (onEnd) onEnd(true);
    raf = requestAnimationFrame(loop);
  });
  return { stop, get on() { return on; } };
}
const waitLine = (g, R) => { g.fillStyle = D.C.bg; g.fillRect(R.x, R.y, R.w, R.h); g.fillStyle = D.C.dim; g.font = '13px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('Sieving the primes up to 10⁶ …', R.x + R.w / 2, R.y + R.h / 2); };

// ---- data: the sieve to 10^6 (worker) ------------------------------------------------------
const compute = makeCompute();
const DATA = { primes: null, cum: null, sch: null };
const dataWaiters = [];
const SMALL = E.segSieve(200), P4 = E.segSieve(10000), MU = E.mobiusTable(64);
const LT = E.lambdaTable(200), PT = E.psiTable(200);
export const TABLE = { L: LT, P: PT };
const ZS = E.ZEROS100;
compute.tables(1e6).then(({ primes, sch }) => {
  DATA.primes = primes; DATA.sch = sch;
  const cum = new Float64Array(primes.length); let s = 0; for (let i = 0; i < primes.length; i++) { s += 1 / primes[i]; cum[i] = s; }
  DATA.cum = cum; dataWaiters.forEach(f => f());
});
const whenData = f => { if (DATA.primes) f(); else dataWaiters.push(f); };

// ---- 1. the sieve --------------------------------------------------------------------------------
function sieveWidget() {
  const st = { k: 3, s: 2, N: 100, flash: 1 };
  const stage = new Stage('sieveCv', (g, R) => D.drawSieve(g, R, { N: st.N, k: st.k, s: st.s, primes: SMALL, flash: st.flash }));
  const kS = slider('sieveK', v => String(v), v => { pl.stop(); st.k = v; st.flash = 1; update(); });
  const sS = slider('sieveS', v => v.toFixed(2), v => { st.s = v; update(); });
  const nS = slider('sieveN', v => String(v), v => { st.N = v; update(); });
  const pl = player('sievePlay', ['Sieve step by step', 'Pause'], dt => {
    st.flash = Math.max(0, st.flash - dt / 0.9);
    if (st.flash <= 0) { if (st.k >= 25) return false; st.k++; st.flash = 1; kS.set(st.k); }
    update(); return true;
  }, start => { if (start && st.k >= 25) { st.k = 0; kS.set(0); } });
  function update() {
    stage.invalidate();
    const z = E.zetaRe(st.s), part = E.eulerPartial(st.s, st.k, SMALL), rem = E.remainingFactor(st.s, st.k, SMALL), pk = st.k ? SMALL[st.k - 1] : 1;
    later('sieve', () => tex('sieveTex', `\\class{m1}{\\zeta(s)}=${tn(z, 5)},\\qquad \\prod_{p\\le ${pk}}\\bigl(1-p^{-s}\\bigr)^{-1}=${tn(part, 5)},\\qquad \\class{m1}{\\zeta(s)}\\prod_{p\\le ${pk}}\\bigl(1-p^{-s}\\bigr)=${tn(rem, 5)}`));
  }
  update();
}

// ---- 2. Σ 1/p ------------------------------------------------------------------------------------------
function mertWidget() {
  const st = { mode: 'sum', X: 6, s: 2 };
  const stage = new Stage('mertCv', (g, R) => {
    if (st.mode === 'sum' && !DATA.primes) return waitLine(g, R);
    D.drawMertens(g, R, { mode: st.mode, primes: DATA.primes, cum: DATA.cum, xmax: Math.pow(10, st.X), s: st.s, p4: P4 });
  });
  const xS = slider('mertX', v => '10^' + v.toFixed(2), v => { st.X = v; update(); });
  const sS = slider('mertS', v => v.toFixed(2), v => { st.s = v; update(); });
  segment('mertMode', v => { st.mode = v; $('mertXctl').hidden = v !== 'sum'; $('mertSctl').hidden = v === 'sum'; $('mertNote').textContent = v === 'sum' ? '' : 'The prime sums stop at 10⁴, so a thin gap opens near s = 1.3, where the tail of the series matters.'; update(); });
  function update() {
    stage.invalidate();
    if (st.mode === 'log') {
      let a = 0, b = 0, c = 0; for (const p of P4) { b -= Math.log1p(-Math.pow(p, -st.s)); c += Math.pow(p, -st.s); } a = Math.log(E.zetaRe(st.s));
      later('mert', () => tex('mertTex', `\\log\\class{m1}{\\zeta(s)}=${tn(a, 5)},\\qquad \\sum_{p\\le10^4}-\\ln\\bigl(1-p^{-s}\\bigr)=${tn(b, 5)},\\qquad \\sum_{p\\le10^4}p^{-s}=${tn(c, 5)}`));
    } else whenData(() => {
      const x = Math.round(Math.pow(10, st.X)), S = DATA.cum[E.piCount(DATA.primes, x) - 1], F = Math.log(Math.log(x)) + E.MERTENS_M;
      later('mert', () => tex('mertTex', `\\sum_{p\\le ${x}}\\frac1p=${tn(S, 5)},\\qquad \\ln\\ln x+M=${tn(F, 5)},\\qquad \\text{difference}=${tn(S - F, 5)}`));
    });
  }
  whenData(() => stage.invalidate()); update();
}

// ---- 3. Λ and ψ -------------------------------------------------------------------------------------
let LBIG = null;
function lamWidget() {
  const st = { N: 60, s: 2 };
  const stage = new Stage('lamCv', (g, R) => D.drawLambda(g, R, { N: st.N, L: LT, P: PT }));
  slider('lamN', v => String(v), v => { st.N = v; update(); });
  slider('lamS', v => v.toFixed(2), v => { st.s = v; update(); });
  function update() {
    stage.invalidate();
    later('lam', () => {
      if (!LBIG) LBIG = E.lambdaTable(100000);
      let part = 0, big = 0; for (let n = 2; n <= 100000; n++) { const t = LBIG[n] * Math.pow(n, -st.s); big += t; if (n <= st.N) part += t; }
      tex('lamTex', `-\\frac{\\class{m1}{\\zeta'}}{\\class{m1}{\\zeta}}(s)=${tn(E.negLogDeriv(st.s), 5)},\\quad \\sum_{n\\le ${st.N}}\\frac{\\Lambda(n)}{n^{s}}=${tn(part, 5)},\\quad \\sum_{n\\le10^{5}}\\frac{\\Lambda(n)}{n^{s}}=${tn(big, 5)},\\quad \\psi(${st.N})=${tn(PT[st.N], 4)}`);
    }, 40);
  }
  update();
}

// ---- 4. the contour and the kernel ------------------------------------------------------------------------
function conWidget() {
  const st = { c: 2.2, x: 30.5 };
  const stage = new Stage('conCv', (g, R) => D.drawContour(g, R, { c: st.c, zs: ZS, Y: 40, x: st.x }));
  const cS = slider('conC', v => v.toFixed(2), v => { pl.stop(); st.c = v; update(); });
  slider('conX', v => v.toFixed(1), v => { st.x = v; update(); });
  const pl = player('conPlay', ['Shift the line left', 'Pause'], dt => { st.c = Math.max(-4.5, st.c - dt * 0.8); cS.set(st.c.toFixed(2)); update(); return st.c > -4.5; }, start => { if (start && st.c <= -4.4) { st.c = 2.2; cS.set(2.2); } });
  function update() {
    stage.invalidate();
    const x = st.x, got = E.collected(st.c, x), psi0 = E.psi0(x, LT, PT);
    later('con', () => tex('conTex', `\\sum_{\\mathrm{Res}\\text{ right of }c}=${tn(got, 4)},\\qquad \\psi_0(x)=${tn(psi0, 4)},\\qquad \\text{still missing}=${tn(psi0 - got, 4)}`));
  }
  update();
}
function kerWidget() {
  const st = { T: 12 };
  const U0 = -2.5, U1 = 2.5; let vals = null;
  const stage = new Stage('kerCv', (g, R) => { if (!vals) vals = calc(); D.drawKernel(g, R, { u0: U0, u1: U1, vals, T: st.T }); });
  const calc = () => { const v = new Float64Array(121); for (let i = 0; i <= 120; i++) v[i] = E.perronKernel(Math.exp(U0 + (U1 - U0) * i / 120), 1, st.T); return v; };
  slider('kerT', v => String(v), v => { st.T = v; vals = null; update(); });
  function update() {
    stage.invalidate();
    later('ker', () => { tex('kerTex', `k_T(y)=\\frac{1}{2\\pi i}\\int_{c-iT}^{c+iT}\\frac{y^{s}}{s}ds\\ (c=1):\\qquad \\text{first ripple}=${tn(E.kernelPeak(st.T, 1), 3)},\\quad k_T(1)=${tn(E.perronKernel(1, 1, st.T), 3)}`); }, 40);
  }
  update();
}

// ---- 5. the centrepiece ------------------------------------------------------------------------------------------
function psiWidget() {
  const st = { N: 12, X: 60, mode: 'psi' };
  const stage = new Stage('psiCv', (g, R) => D.drawPsiWaves(g, R, { X: st.X, N: st.N, zs: ZS, L: LT, P: PT, mode: st.mode }));
  const nS = slider('psiN', v => String(Math.round(v)), v => { pl.stop(); st.N = v; update(); });
  slider('psiX', v => String(v), v => { st.X = v; update(); });
  segment('psiMode', v => { st.mode = v; update(); });
  const pl = player('psiPlay', ['Add the zeros one by one', 'Pause'], dt => { const e = 1 + 4 * Math.pow(st.N / 100, 2); st.N = Math.min(100, st.N + dt * 6 * e); nS.set(Math.floor(st.N)); update(); return st.N < 100; }, start => { if (start && st.N >= 99.99) { st.N = 0; nS.set(0); } });
  const a = E.psiRecon(50.5, 100) - E.psi0(50.5, LT, PT), b = E.psiRecon(100.5, 100) - E.psi0(100.5, LT, PT);
  $('psiNote').textContent = `With all 100 zeros the formula is off by ${Math.abs(a).toFixed(3)} at x = 50.5 and by ${Math.abs(b).toFixed(3)} at x = 100.5. The ripples that remain are the zeros beyond γ = ${ZS[99].toFixed(1)}.`;
  function update() {
    stage.invalidate();
    const x = st.X - 0.5, n = Math.floor(st.N), p0 = E.psi0(x, LT, PT), r = E.psiRecon(x, n, ZS);
    later('psi', () => tex('psiTex', `\\psi_0(${x})=${tn(p0, 3)},\\qquad N=${n}\\text{ zeros}:\\ ${tn(r, 3)},\\qquad \\text{difference}=${tn(r - p0, 3)}${n ? `,\\qquad \\gamma_{${n}}=${tn(ZS[n - 1], 3)}` : ''}`));
  }
  update();
}

// ---- 6. π, Li, R --------------------------------------------------------------------------------------------------------------
function piWidget() {
  const st = { X: 6, mode: 'values', hover: null }; let d = null, dX = -1;
  const sample = () => {
    const X = Math.pow(10, st.X), n = 500, o = { x: new Float64Array(n), pi: new Float64Array(n), li: new Float64Array(n), r: new Float64Array(n), xl: new Float64Array(n) };
    for (let i = 0; i < n; i++) { const x = Math.max(2, X * (i + 1) / n); o.x[i] = x; o.pi[i] = E.piCount(DATA.primes, x); o.li[i] = E.Li(x); o.r[i] = E.Rgram(x); o.xl[i] = x / Math.log(x); }
    d = o; dX = st.X;
  };
  const stage = new Stage('piCv', (g, R) => { if (!DATA.primes) return waitLine(g, R); if (dX !== st.X) sample(); D.drawPiChart(g, R, { X: Math.pow(10, st.X), mode: st.mode, d, hover: st.hover }); });
  slider('piX', v => '10^' + v.toFixed(2), v => { st.X = v; st.hover = null; update(); });
  segment('piMode', v => { st.mode = v; update(); });
  hover(stage, (fx) => { st.hover = fx == null ? null : Math.max(2, fx * Math.pow(10, st.X)); update(); }, 48, 12);
  function update() {
    stage.invalidate();
    whenData(() => later('pi', () => {
      const x = st.hover != null ? Math.round(st.hover) : Math.round(Math.pow(10, st.X)), p = E.piCount(DATA.primes, x);
      let mob = 0; for (let n = 1; n < 40 && Math.pow(x, 1 / n) >= 2; n++) if (MU[n]) mob += MU[n] / n * E.Jfun(DATA.primes, Math.pow(x, 1 / n));
      tex('piTex', `x=${x}:\\ \\pi=${p},\\quad \\operatorname{Li}=${tn(E.Li(x), 2)},\\quad R=${tn(E.Rgram(x), 2)},\\quad \\tfrac{x}{\\ln x}=${tn(x / Math.log(x), 2)},\\quad \\sum_n\\tfrac{\\mu(n)}{n}J(x^{1/n})=${tn(mob, 3)}`);
    }, 30));
  }
  whenData(() => { stage.invalidate(); update(); });
}
// pointer position along the plot's x range: cb(fraction 0..1 | null)
function hover(stage, cb, left, right) {
  const f = e => { const [x] = stage.local(e); return clamp((x - left) / Math.max(1, stage.w - left - right), 0, 1); };
  stage.cv.addEventListener('pointermove', e => cb(f(e)));
  stage.cv.addEventListener('pointerdown', e => cb(f(e)));
  stage.cv.addEventListener('pointerleave', () => cb(null));
}

// ---- 7. 3-4-1 -----------------------------------------------------------------------------------------------------------------------
function triWidget() {
  const st = { mode: 'sigma', t: 14.13, s: 1.1 };
  const curve = () => {
    const xs = [], ys = [];
    if (st.mode === 'sigma') for (let i = 0; i <= 140; i++) { const s = 1.02 + (3 - 1.02) * i / 140; xs.push(s); ys.push(E.tripleLog(s, st.t)); }
    else for (let i = 0; i <= 240; i++) { const t = 60 * i / 240; xs.push(t); ys.push(E.tripleLog(st.s, t)); }
    return { xs, ys };
  };
  let cv = null;
  const stage = new Stage('triCv', (g, R) => { if (!cv) cv = curve(); D.drawTriple(g, R, { mode: st.mode, sigma: st.s, t: st.t, xs: cv.xs, ys: cv.ys, at: st.mode === 'sigma' ? st.s : st.t }); });
  slider('triT', v => v.toFixed(2), v => { st.t = v; cv = null; update(); });
  slider('triS', v => v.toFixed(2), v => { st.s = v; cv = null; update(); });
  segment('triMode', v => { st.mode = v; cv = null; update(); });
  function update() {
    stage.invalidate();
    later('tri', () => {
      const a = Math.abs(E.zetaRe(st.s)), b = E.zetaC(st.s, st.t), c = E.zetaC(st.s, 2 * st.t), bb = Math.hypot(b[0], b[1]), cc = Math.hypot(c[0], c[1]), lf = E.tripleLog(st.s, st.t);
      tex('triTex', `\\bigl|\\zeta(\\sigma)\\bigr|^{3}=${tn(Math.pow(a, 3), 3)},\\ \\bigl|\\zeta(\\sigma+it)\\bigr|^{4}=${tn(Math.pow(bb, 4), 3)},\\ \\bigl|\\zeta(\\sigma+2it)\\bigr|=${tn(cc, 3)},\\quad \\ln f=${tn(lf, 3)}\\ \\ge0`);
    }, 40);
  }
  update();
}

// ---- 8. Schoenfeld ------------------------------------------------------------------------------------------------------------------------
function schWidget() {
  const st = { X: 6, hover: null };
  const stage = new Stage('schCv', (g, R) => { if (!DATA.sch) return waitLine(g, R); D.drawSchoenfeld(g, R, { sch: DATA.sch, X: Math.pow(10, st.X), hover: st.hover }); });
  slider('schX', v => '10^' + v.toFixed(2), v => { st.X = v; st.hover = null; update(); });
  hover(stage, fx => { const x0 = Math.log10(2657), x1 = Math.log10(Math.max(1e4, Math.pow(10, st.X))); st.hover = fx == null ? null : Math.pow(10, x0 + (x1 - x0) * fx); update(); }, 44, 12);
  function update() {
    stage.invalidate();
    whenData(() => later('sch', () => {
      const x = Math.round(st.hover != null ? st.hover : Math.pow(10, st.X)), dev = Math.abs(E.piCount(DATA.primes, x) - E.li(x)), b = E.schoenfeldBound(x);
      tex('schTex', `x=${x}:\\ \\bigl|\\pi-\\operatorname{li}\\bigr|=${tn(dev, 2)},\\quad \\frac{\\sqrt{x}\\ln x}{8\\pi}=${tn(b, 2)},\\quad \\text{ratio}=${tn(dev / b, 3)}`);
    }, 30));
  }
  whenData(() => { stage.invalidate(); update(); });
}

// ---- 9. backwards ------------------------------------------------------------------------------------------------------------------------------
function revWidget() {
  const st = { N: 40 };
  const stage = new Stage('revCv', (g, R) => D.drawBackwards(g, R, { N: st.N, zs: ZS, U: Math.log(40) }));
  slider('revN', v => String(v), v => { st.N = v; update(); });
  function update() {
    stage.invalidate();
    later('rev', () => tex('revTex', `N=${st.N}:\\quad \\text{peak width}\\approx\\frac{2\\pi}{\\gamma_{N}}=${tn(2 * Math.PI / ZS[st.N - 1], 3)}\\ \\text{in }u=\\ln x`));
  }
  update();
}

sieveWidget(); mertWidget(); lamWidget(); conWidget(); kerWidget(); psiWidget(); piWidget(); triWidget(); schWidget(); revWidget();
typesetAll(document.getElementById('doc'));
