// ============================================================================
//  ZETA AND PRIMES  ·  saver.js  (the screensaver director, window.snSaver)
// ----------------------------------------------------------------------------
//  Protocol: lib/screensaver.js. enter(opts) { calm, seed, label } hides the
//  page, makes a 2D canvas in the document (#zpSaver) and returns
//  { canvas, warmupMs }. exit() removes everything. debug() gives the state.
//
//  The director plays a seeded shuffle of SHOTS, a new order and new
//  parameters each run, drawn by the painters of draw.js:
//    sieve     the sieve removes the multiples of each prime, the product closes on ζ(s)
//    mertens   Σ 1/p climbing with ln ln x, or log ζ(s) from the primes
//    lambda    Λ(n) bars and the ψ staircase growing
//    contour   the line Re s = c sweeps left past the poles
//    kernel    Perron's step sharpening as T doubles
//    waves     ψ rebuilt from the zeros, one at a time
//    pi        π(x) against Li, R and x/ln x
//    triple    ln |ζ(σ)³ ζ(σ+it)⁴ ζ(σ+2it)| stays above 0 as t sweeps
//    schoenfeld |π − li| under the bound
//    backwards the zeros' cosines peaking at the prime powers
//  A shot lasts 5 to 12 s, fades through black, and fills the clear band of the
//  shell plate (plateBand, lib/saver-clear.js). label() gets TeX only.
//
//  GREP MAP
//    grep -n 'function buildShots'  grep -n 'function nextShot'  grep -n 'function frame'
//    grep -n 'window.snSaver'
// ============================================================================
import * as E from './engine.js';
import * as D from './draw.js';

const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp01 = v => Math.max(0, Math.min(1, v));
const KINDS = ['sieve', 'mertens', 'lambda', 'contour', 'kernel', 'waves', 'pi', 'triple', 'schoenfeld', 'backwards'];
let S = null;

function shuffle(a, r) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function buildShots(r) { return shuffle(KINDS, r).concat(shuffle(KINDS, r)); }
// The tables are built in three slices, each well under the 50 ms frame budget:
// small (200 and 10^4, a few ms), primes (the sieve to 10^6 and the 1/p sums,
// about 15 ms) and sch (the Schoenfeld table, about 17 ms). enter() builds only
// small; the others run on timers, one per tick, and shots that need them wait
// until they are ready. drawShot() builds a missing slice at once as a fallback.
const DATA = {};
const STAGES = {
  small() { DATA.small = E.segSieve(200); DATA.p4 = E.segSieve(10000); DATA.L = E.lambdaTable(200); DATA.P = E.psiTable(200); },
  primes() {
    const primes = E.segSieve(1e6), cum = new Float64Array(primes.length); let s = 0;
    for (let i = 0; i < primes.length; i++) { s += 1 / primes[i]; cum[i] = s; }
    DATA.primes = primes; DATA.cum = cum;
  },
  sch() { STAGES.primes_(); DATA.sch = E.schoenfeldTable(DATA.primes); },
};
STAGES.primes_ = () => { if (!DATA.primes) STAGES.primes(); };
const NEEDS = { sieve: ['small'], mertens: ['small', 'primes'], lambda: ['small'], waves: ['small'], pi: ['primes'], schoenfeld: ['sch'] };
const has = st => st === 'small' ? !!DATA.small : st === 'primes' ? !!DATA.primes : !!DATA.sch;
const ready = kind => (NEEDS[kind] || []).every(has);
function need(kind) { for (const st of NEEDS[kind] || []) if (!has(st)) STAGES[st](); }
let timer = 0;
function warm() {
  clearTimeout(timer); timer = 0;
  const st = ['small', 'primes', 'sch'].find(k => !has(k));
  if (st && S) timer = setTimeout(() => { timer = 0; if (S) { STAGES[st](); warm(); } }, 0);
}
const tcurve = (sigma, n = 240) => { const xs = [], ys = []; for (let i = 0; i <= n; i++) { xs.push(60 * i / n); ys.push(E.tripleLog(sigma, 60 * i / n)); } return { xs, ys }; };

function nextShot(now = performance.now()) {
  // take the next shot whose tables are ready; a shot that must wait swaps back into the queue
  const n = S.shots.length, i0 = S.i % n; // only positions not yet played
  for (let k = i0; k < n; k++) {
    if (ready(S.shots[k])) { [S.shots[i0], S.shots[k]] = [S.shots[k], S.shots[i0]]; break; }
  }
  const kind = S.shots[S.i++ % n], r = S.rng, shot = { kind, t0: now, dur: 1000 * (5 + 5 * S.calm + r() * 2) };
  const lab = o => S.label(o);
  if (kind === 'sieve') {
    shot.s = 1.2 + r() * 1.6; shot.N = 80 + Math.round(r() * 60);
    lab({ title: 'The sieve on the series', sub: 'Each prime removes its multiples; what is left sums to 1.', tex: ['\\zeta(s)\\prod_{j\\le k}\\bigl(1-p_j^{-s}\\bigr)=1+\\sum_{\\substack{n>p_k\\\\ \\text{no }p_j\\,\\mid\\,n}}n^{-s}', '\\zeta(s)=\\prod_{p}\\bigl(1-p^{-s}\\bigr)^{-1}'], params: [{ name: 's', value: shot.s.toFixed(2) }] });
  } else if (kind === 'mertens') {
    shot.mode = r() < 0.6 ? 'sum' : 'log'; shot.s = 1.4 + r() * 1.2;
    lab({ title: shot.mode === 'sum' ? 'The primes just barely diverge' : 'The logarithm sees the primes', sub: shot.mode === 'sum' ? 'The sum of 1/p tracks ln ln x plus a constant.' : 'log ζ(s) is a sum over primes of −ln(1 − p^−s).', tex: shot.mode === 'sum' ? ['\\sum_{p\\le x}\\frac1p=\\ln\\ln x+M+O\\bigl(1/\\ln x\\bigr)'] : ['\\log\\zeta(s)=\\sum_p\\sum_{k\\ge1}\\frac{p^{-ks}}{k}'], params: [{ name: 'M', value: '0.26150' }] });
  } else if (kind === 'lambda') {
    shot.N0 = 20 + Math.round(r() * 20);
    lab({ title: 'Prime powers, weighted by ln p', sub: 'The coefficients of −ζ′/ζ add up to Chebyshev’s staircase.', tex: ['-\\frac{\\zeta\'(s)}{\\zeta(s)}=\\sum_{n}\\frac{\\Lambda(n)}{n^{s}}', '\\psi(x)=\\sum_{n\\le x}\\Lambda(n)'], params: [] });
  } else if (kind === 'contour') {
    shot.x = 20 + r() * 60; shot.c0 = 2.2;
    lab({ title: 'Shifting the contour', sub: 'Every pole the line passes adds its residue to ψ(x).', tex: ['\\psi(x)=\\frac{1}{2\\pi i}\\int_{c-i\\infty}^{c+i\\infty}-\\frac{\\zeta\'}{\\zeta}(s)\\frac{x^{s}}{s}\\,ds'], params: [{ name: 'x', value: shot.x.toFixed(1) }] });
  } else if (kind === 'kernel') {
    shot.Ts = [2, 4, 8, 16, 32, 64, 128, 256]; shot.cache = {};
    lab({ title: 'Perron’s step', sub: 'Cut at height T, the integral is a step with ripples that narrow.', tex: ['\\frac{1}{2\\pi i}\\int_{c-iT}^{c+iT}\\frac{y^{s}}{s}\\,ds\\ \\to\\ \\begin{cases}1&y>1\\\\0&y<1\\end{cases}'], params: [{ name: 'c', value: '1' }] });
  } else if (kind === 'waves') {
    shot.X = 50 + Math.round(r() * 70); shot.mode = r() < 0.5 ? 'psi' : 'dev';
    lab({ title: 'The music of the primes', sub: 'The staircase of prime powers, rebuilt from waves, one zero at a time.', tex: ['\\psi_0(x)=x-\\sum_{\\rho}\\frac{x^{\\rho}}{\\rho}-\\ln 2\\pi-\\tfrac12\\ln\\bigl(1-x^{-2}\\bigr)', '2\\operatorname{Re}\\frac{x^{\\rho}}{\\rho}=\\frac{2\\sqrt{x}}{|\\rho|}\\cos\\bigl(\\gamma\\ln x-\\arg\\rho\\bigr)'], params: [{ name: 'x up to', value: String(shot.X) }] });
  } else if (kind === 'pi') {
    shot.mode = r() < 0.5 ? 'values' : 'diff'; shot.X0 = 2.3 + r() * 0.7;
    lab({ title: 'Counting primes', sub: 'π(x) against Gauss’s x/ln x, Li(x) and Riemann’s R(x).', tex: ['R(x)=\\sum_{n}\\frac{\\mu(n)}{n}\\operatorname{li}\\bigl(x^{1/n}\\bigr)'], params: [{ name: 'x up to', value: '10^6' }] });
  } else if (kind === 'triple') {
    shot.sigma = 1.03 + r() * 0.3; shot.cv = tcurve(shot.sigma);
    lab({ title: 'The 3-4-1 inequality', sub: 'No zero can sit on Re s = 1, or this product would dip below 1.', tex: ['\\bigl|\\zeta(\\sigma)^{3}\\zeta(\\sigma+it)^{4}\\zeta(\\sigma+2it)\\bigr|\\ge1', '3+4\\cos\\theta+\\cos2\\theta=2(1+\\cos\\theta)^{2}'], params: [{ name: 'σ', value: shot.sigma.toFixed(2) }] });
  } else if (kind === 'schoenfeld') {
    lab({ title: 'The error against its bound', sub: 'The distance from π(x) to li(x) stays below √x ln x / 8π.', tex: ['\\bigl|\\pi(x)-\\operatorname{li}(x)\\bigr|<\\frac{\\sqrt{x}\\,\\ln x}{8\\pi}'], params: [{ name: 'x ≥', value: '2657' }] });
  } else {
    shot.N0 = 1 + Math.round(r() * 10);
    lab({ title: 'Running the formula backwards', sub: 'Waves from the zeros cancel everywhere except at ln of a prime power.', tex: ['-\\sum_{\\gamma}\\cos(\\gamma u)\\ \\text{peaks at}\\ u=\\ln p^{k}'], params: [] });
  }
  S.shot = shot;
}
function band() {
  const W = innerWidth, H = innerHeight, b = S.band;
  const t = b ? b.t : H * 0.18, bot = b ? b.b : H * 0.18, cw = b && b.w ? Math.min(W, b.w) : W;
  return { x: (W - cw) / 2 + 12, y: t + 6, w: cw - 24, h: Math.max(140, H - t - bot - 12) };
}
function drawShot(g, R, shot, u, now) {
  need(shot.kind); const d = DATA;
  if (shot.kind === 'sieve') {
    const f = ease(u * 1.1) * 25, k = Math.min(25, Math.floor(f));
    D.drawSieve(g, R, { N: shot.N, k, s: shot.s, primes: d.small, flash: 1 - (f - k) });
  } else if (shot.kind === 'mertens') {
    D.drawMertens(g, R, { mode: shot.mode, primes: d.primes, cum: d.cum, xmax: Math.pow(10, 2 + 4 * ease(u)), s: shot.s, p4: d.p4 });
  } else if (shot.kind === 'lambda') {
    D.drawLambda(g, R, { N: Math.round(shot.N0 + (200 - shot.N0) * ease(u * 1.05)), L: d.L, P: d.P });
  } else if (shot.kind === 'contour') {
    D.drawContour(g, R, { c: shot.c0 - 6.7 * ease(u * 1.05), zs: S.zeros, Y: 40, x: shot.x });
  } else if (shot.kind === 'kernel') {
    const i = Math.min(shot.Ts.length - 1, Math.floor(u * shot.Ts.length)), T = shot.Ts[i];
    if (!shot.cache[T]) { const v = new Float64Array(121); for (let j = 0; j <= 120; j++) v[j] = E.perronKernel(Math.exp(-2.5 + 5 * j / 120), 1, T); shot.cache[T] = v; }
    D.drawKernel(g, R, { u0: -2.5, u1: 2.5, vals: shot.cache[T], T });
  } else if (shot.kind === 'waves') {
    D.drawPsiWaves(g, R, { X: shot.X, N: 100 * ease(u * 1.1), zs: S.zeros, L: d.L, P: d.P, mode: shot.mode });
  } else if (shot.kind === 'pi') {
    const X = shot.X0 + (6 - shot.X0) * ease(u), n = 360, x = new Float64Array(n), pi = new Float64Array(n), li = new Float64Array(n), r = new Float64Array(n), xl = new Float64Array(n), Xv = Math.pow(10, X);
    for (let i = 0; i < n; i++) { const v = Math.max(2, Xv * (i + 1) / n); x[i] = v; pi[i] = E.piCount(d.primes, v); li[i] = E.Li(v); r[i] = E.Rgram(v); xl[i] = v / Math.log(v); }
    D.drawPiChart(g, R, { X: Xv, mode: shot.mode, d: { x, pi, li, r, xl }, hover: null });
  } else if (shot.kind === 'triple') {
    D.drawTriple(g, R, { mode: 't', sigma: shot.sigma, t: 60 * u, xs: shot.cv.xs, ys: shot.cv.ys, at: 60 * ease(u) });
  } else if (shot.kind === 'schoenfeld') {
    const X = Math.pow(10, 4 + 2 * ease(u * 1.05));
    D.drawSchoenfeld(g, R, { sch: d.sch, X, hover: null });
  } else {
    D.drawBackwards(g, R, { N: Math.max(1, Math.round(shot.N0 + (100 - shot.N0) * ease(u * 1.1))), zs: S.zeros, U: Math.log(40) });
  }
}
function frame(now) {
  if (!S) return;
  S.raf = requestAnimationFrame(frame);
  if (S.bandFn && now - S.bandAt > 300) { S.bandAt = now; const b = S.bandFn(innerHeight); if (b) S.band = b; }
  const c = S.canvas, dpr = Math.min(2, devicePixelRatio || 1), cw = Math.round(innerWidth * dpr), ch = Math.round(innerHeight * dpr);
  if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
  const g = c.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#07080d'; g.fillRect(0, 0, cw, ch);
  const shot = S.shot, el = now - shot.t0, u = clamp01(el / shot.dur);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const R = band();
  g.save(); g.beginPath(); g.rect(R.x, R.y, R.w, R.h); g.clip();
  drawShot(g, R, shot, u, now);
  g.restore();
  const FADE = 600, a = el < FADE ? 1 - el / FADE : el > shot.dur - FADE ? (el - (shot.dur - FADE)) / FADE : 0;
  if (a > 0) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = Math.min(1, a); g.fillStyle = '#07080d'; g.fillRect(0, 0, cw, ch); g.globalAlpha = 1; }
  if (el >= shot.dur) nextShot(now);
}

window.snSaver = {
  enter(o = {}) {
    if (S) this.exit();
    const st = document.createElement('style');
    st.textContent = '.topbar,#doc{display:none!important}html,body{cursor:none;overflow:hidden}#zpSaver{position:fixed;inset:0;width:100vw;height:100vh;display:block;z-index:100;background:#07080d}';
    document.head.append(st);
    const canvas = document.createElement('canvas'); canvas.id = 'zpSaver'; document.body.append(canvas);
    const rr = E.rng((o.seed >>> 0) || ((Date.now() & 0xffffff) + 1));
    S = { calm: Math.max(0, Math.min(1, o.calm ?? 0.7)), rng: rr, shots: buildShots(rr), i: 0, canvas, style: st, zeros: E.ZEROS100,
      label: typeof o.label === 'function' ? o.label : () => {}, band: null, bandFn: null, bandAt: 0, shot: null };
    import('../../lib/saver-clear.js').then(m => { if (S) S.bandFn = m.plateBand; }).catch(() => {});
    STAGES.small(); nextShot(); warm();
    S.raf = requestAnimationFrame(frame);
    return { canvas, warmupMs: 300 };
  },
  exit() {
    if (!S) return;
    cancelAnimationFrame(S.raf); clearTimeout(timer); timer = 0;
    try { S.label(null); } catch (e) { /* the shell is gone */ }
    S.canvas.remove(); S.style.remove(); S = null;
  },
  debug() { return S && S.shot ? { kind: S.shot.kind, dur: Math.round(S.shot.dur), order: S.shots.join(' '), ready: ['small', 'primes', 'sch'].filter(has).join(' ') } : null; },
};
