// ============================================================================
//  THE BASEL PROBLEM  ·  main.js — widgets, TeX readouts, saver hook
// ----------------------------------------------------------------------------
//  Eight figures, each a View (charts.js) over engine.js numbers:
//    sineWidget      partial products of the sine product
//    fourierWidget   Fourier sums of x and the energy bars
//    squareWidget    the integrand, the 45 degree turn, the height map
//    cauchyWidget    cot^2 < 1/x^2 < csc^2 and the squeezed sums
//    lightWidget     Wastlund's lamps merging into feet of perpendiculars
//    coprimeWidget   visible lattice points, the sieve, a Monte Carlo run
//    convergeWidget  S_N and the Euler–Maclaurin estimates
//    zetakWidget     zeta(2k) from the Bernoulli numbers
//  The TeX readouts go through lib/sci-math.js (MathJax SVG). Numbers that
//  change on a slider are typeset at most every 80 ms.
//
//  GREP MAP
//    grep -n 'function sineWidget'      figure 1   (and fourier, square, ...)
//    grep -n 'function player'          the Play loop shared by the sliders
//    grep -n 'window.snSaver'           the screensaver hook
// ============================================================================
import * as E from './engine.js';
import * as G from './charts.js';
import { typeset, typesetAll } from '../../lib/sci-math.js';

const $ = id => document.getElementById(id);
const seed = (Date.now() & 0xffffff) + 1;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = t => { t = clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2; };
const f = (v, d = 4) => v.toFixed(d);

// ---- shared -----------------------------------------------------------------------------
// typeset a readout at most every 80 ms; the last text wins
const pend = new Map();
function tex(id, s, display = true) {
  const el = $(id); if (!el) return;
  if (el.dataset.tex === s && !pend.has(id)) return;
  clearTimeout(pend.get(id));
  pend.set(id, setTimeout(() => { pend.delete(id); typeset(el, s, { display }); }, 80));
}
// a Play button: steps a value over time, one frame loop, stops on a second press
function player(btn, o) {
  let raf = 0, t0 = 0, on = false;
  const label = btn.textContent;
  const stop = () => { on = false; cancelAnimationFrame(raf); btn.textContent = o.label || label; if (o.onStop) o.onStop(); };
  const tick = now => { if (!on) return; const u = (now - t0) / o.ms; if (u >= 1) { o.at(1); if (o.loop) { t0 = now; raf = requestAnimationFrame(tick); } else stop(); return; } if (o.at(u) === true) { stop(); return; } raf = requestAnimationFrame(tick); };
  btn.addEventListener('click', () => {
    if (on) { stop(); return; }
    on = true; btn.textContent = 'Pause'; t0 = performance.now(); if (o.start) o.start(); raf = requestAnimationFrame(tick);
  });
  return { stop };
}
function bindRange(id, fn) { const el = $(id); el.addEventListener('input', () => fn(+el.value)); return el; }
function setRange(el, v) { el.value = String(v); }
function seg(id, fn) {
  const box = $(id);
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !box.contains(b)) return;
    box.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); fn(b.dataset.v);
  });
  return { set(v) { box.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.v === String(v))); } };
}
const views = [];
const V = (id, fn) => { const v = new G.View($(id), fn); views.push(v); return v; };

// ---- 1. the sine product -----------------------------------------------------------------------------
function sineWidget() {
  const view = V('sineCv', G.drawSine), rg = $('sineN');
  const set = N => {
    N = clamp(Math.round(N), 1, 40); setRange(rg, N); $('sineNv').textContent = String(N); view.set({ N });
    const c = E.polyCoeffs(N, 1)[1];
    tex('sineTex', `\\class{m1}{[x^{2}]\\,P_{${N}}}=-S_{${N}}=${f(c, 6)}\\qquad\\class{m5}{[x^{2}]\\tfrac{\\sin\\pi x}{\\pi x}}=-\\tfrac{\\pi^{2}}{6}=${f(-E.Z2, 6)}`);
  };
  const pl = player($('sinePlay'), { ms: 9000, loop: false, start() { set(1); }, at: u => set(1 + 39 * ease(u)) });
  bindRange('sineN', v => { pl.stop(); set(v); });
  set(3);
}

// ---- 2. Fourier -----------------------------------------------------------------------------------------------
function fourierWidget() {
  const view = V('fouCv', G.drawFourier), rg = $('fouN');
  const set = N => {
    N = clamp(Math.round(N), 1, 80); setRange(rg, N); $('fouNv').textContent = String(N); view.set({ N });
    const pk = E.fpeak(N).v / Math.PI;
    tex('fouTex', `\\class{m3}{\\sum_{n\\le ${N}}\\tfrac1{n^{2}}}=${f(E.partial(N), 5)}\\to\\class{m5}{\\tfrac{\\pi^{2}}{6}}\\qquad\\class{m2}{\\max S_{${N}}}=${f(pk, 4)}\\,\\pi`);
  };
  const pl = player($('fouPlay'), { ms: 11000, start() { set(1); }, at: u => set(1 + 79 * ease(u) ** 1.6) });
  bindRange('fouN', v => { pl.stop(); set(v); });
  set(3);
}

// ---- 3. the square -----------------------------------------------------------------------------------------------
function squareWidget() {
  const view = V('sqCv', G.drawSquare), rot = $('sqRot'), kr = $('sqK');
  const st = { rot: 0, K: 0, mode: 'colour' };
  const draw = () => {
    view.set({ rot: st.rot, K: st.K, mode: st.mode });
    $('sqRotv').textContent = Math.round(st.rot * 45) + '°'; $('sqKv').textContent = st.K ? String(st.K) : 'all';
    if (st.K) tex('sqTex', `\\int_{0}^{1}\\!\\!\\int_{0}^{1}\\sum_{k<${st.K}}(xy)^{k}\\,dx\\,dy=\\class{m1}{S_{${st.K}}}=${f(E.partial(st.K), 5)}`);
    else tex('sqTex', st.rot > 0.5
      ? `\\class{m5}{I}=\\class{m3}{\\tfrac{\\pi^{2}}{18}}+\\class{m1}{\\tfrac{\\pi^{2}}{9}}=${f(E.pieceA() + E.pieceB(), 6)}=\\class{m5}{\\tfrac{\\pi^{2}}{6}}`
      : `\\class{m5}{I}=\\int_{0}^{1}\\!\\!\\int_{0}^{1}\\frac{dx\\,dy}{1-xy}=${f(E.squareIntegral(30, 6, 12), 6)}`);
  };
  bindRange('sqK', v => { st.K = v > 40 ? 0 : v; draw(); });
  seg('sqMode', v => { st.mode = v; draw(); });
  const pl = player($('sqPlay'), { ms: 4200, label: 'Turn it', at: u => { st.rot = u < 0.5 ? ease(u * 2) : ease(1 - (u - 0.5) * 2); setRange(rot, Math.round(st.rot * 100)); draw(); } });
  bindRange('sqRot', v => { pl.stop(); st.rot = v / 100; draw(); });
  void kr; draw();
}

// ---- 4. Cauchy ---------------------------------------------------------------------------------------------------------
function cauchyWidget() {
  const view = V('cauCv', G.drawCauchy), rg = $('cauM');
  const set = m => {
    m = clamp(Math.round(m), 1, 40); setRange(rg, m); $('cauMv').textContent = String(m); view.set({ m });
    tex('cauTex', `\\class{m1}{${f(E.cauchyLo(m), 4)}}<\\class{m5}{S_{${m}}=${f(E.partial(m), 4)}}<\\class{m4}{${f(E.cauchyHi(m), 4)}}\\qquad\\sum_{k\\le ${m}}\\cot^{2}\\theta_{k}=${f(E.cot2sum(m), 3)}=\\tfrac{${m}\\cdot ${2 * m - 1}}{3}`);
  };
  const pl = player($('cauPlay'), { ms: 9000, start() { set(1); }, at: u => set(1 + 39 * ease(u)) });
  bindRange('cauM', v => { pl.stop(); set(v); });
  set(4);
}

// ---- 5. lighthouses --------------------------------------------------------------------------------------------------------
function lightWidget() {
  const view = V('lhCv', G.drawLight);
  const st = { N: 8, x: 0.35, r: 0, u: 0 };
  let raf = 0;
  const info = () => {
    const R = G.lightRounds(st.N, st.x), last = R.length - 1, cur = R[st.r];
    const val = E.light(cur.pts, cur.P), closed = E.lightClosed(st.x);
    $('lhXv').textContent = f(st.x, 2);
    tex('lhTex', `\\class{m5}{f_{${cur.pts.length}}}(${f(st.x, 2)})=\\sum\\frac1{d^{2}}=${f(val, 5)}\\qquad\\Bigl(\\frac{\\pi}{\\sin\\pi x}\\Bigr)^{2}=${f(closed, 5)}`);
    $('lhCap').textContent = st.r === 0
      ? `${st.N} lamps on a circle. P is on the circle, ${f(st.x, 2)} lamp spacings from a lamp. Each lamp gives 1/d² at P. Press Merge: opposite lamps are seen from P at a right angle.`
      : st.r < last ? `After ${st.r} merge${st.r > 1 ? 's' : ''}: ${cur.pts.length} lamps on a circle of half the size, and the total light at P is the same.`
        : 'One lamp is left, on a circle of circumference 1. Its light is (π / sin πx)², the same total as at the start.';
    $('lhStep').querySelector('[data-k=next]').disabled = st.r >= last;
    $('lhStep').querySelector('[data-k=back]').disabled = st.r <= 0;
  };
  const draw = () => { view.set({ N: st.N, x: st.x, round: st.r, u: st.u }); info(); };
  seg('lhN', v => { st.N = +v; st.r = 0; st.u = 0; cancelAnimationFrame(raf); draw(); });
  bindRange('lhX', v => { st.x = v / 100; draw(); });
  $('lhStep').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const last = G.lightRounds(st.N, st.x).length - 1;
    cancelAnimationFrame(raf);
    if (b.dataset.k === 'reset') { st.r = 0; st.u = 0; draw(); }
    else if (b.dataset.k === 'back') { st.r = Math.max(0, st.r - 1); st.u = 0; draw(); }
    else if (st.r < last) {
      const t0 = performance.now(), run = now => { const u = (now - t0) / 1100; if (u >= 1) { st.r++; st.u = 0; draw(); return; } st.u = ease(u); draw(); raf = requestAnimationFrame(run); };
      raf = requestAnimationFrame(run);
    }
  });
  draw();
}

// ---- 6. coprime pairs -------------------------------------------------------------------------------------------------------------
const MC_MAX = 1e5, MC_M = 1e6;
function newMc(sd) { return { rng: E.rng(sd), n: 0, h: 0, dots: [], hist: [], next: 10 }; }
// n more pairs; keeps the last 300 for the scatter and a log-spaced history
export function mcStep(mc, n) {
  for (let i = 0; i < n && mc.n < MC_MAX; i++) {
    const a = 1 + Math.floor(mc.rng() * MC_M), b = 1 + Math.floor(mc.rng() * MC_M), c = E.gcd(a, b) === 1;
    mc.n++; if (c) mc.h++;
    mc.dots.push([a / MC_M, b / MC_M, c]); if (mc.dots.length > 300) mc.dots.shift();
    if (mc.n >= mc.next) { mc.hist.push([mc.n, mc.h / mc.n]); mc.next = Math.ceil(mc.n * 1.06); }
  }
}
function survivors(M, k) {
  const q = k ? G.SIEVE_PRIMES[k - 1] : 0; let s = 0;
  for (let a = 1; a <= M; a++) for (let b = 1; b <= M; b++) { const g = E.gcd(a, b); if (!(g > 1 && E.smallestPrime(g) <= q)) s++; }
  return s / (M * M);
}
function coprimeWidget() {
  const view = V('coCv', G.drawLattice), rg = $('coSieve');
  const st = { sieve: 0, mc: newMc(seed), M: 40 };
  const showMc = () => {
    const n = st.mc.n, p = n ? st.mc.h / n : 0;
    if (n) tex('coMcTex', `\\class{m3}{\\hat p}=${f(p, 4)}\\ \\text{after }${n}\\text{ pairs},\\qquad \\class{m5}{6/\\pi^{2}}=${f(E.COPRIME, 4)}`);
    else tex('coMcTex', `\\class{m5}{6/\\pi^{2}}=${f(E.COPRIME, 4)}\\qquad\\text{press Sample to draw pairs}`);
  };
  const draw = () => {
    const k = st.sieve, q = k ? G.SIEVE_PRIMES[k - 1] : 0, prod = G.SIEVE_PRIMES.slice(0, k).reduce((a, p) => a * (1 - 1 / (p * p)), 1);
    $('coSieveV').textContent = k ? `${k} primes` : 'none';
    view.set({ sieve: k, M: st.M, mc: st.mc, maxN: MC_MAX });
    tex('coTex', `\\class{m1}{${k ? `\\prod_{p\\le ${q}}\\Bigl(1-\\tfrac1{p^{2}}\\Bigr)` : '1'}}=${f(prod, 4)}\\qquad\\text{points left}=${f(survivors(st.M, k), 4)}`);
    showMc();
  };
  bindRange('coSieve', v => { st.sieve = v; draw(); });
  let shown = 0;
  const showNow = () => { shown = st.mc.n; showMc(); };
  player($('coRun'), { ms: 1e9, label: 'Sample', onStop: showNow, at: () => {
    mcStep(st.mc, 900); view.set({ mc: st.mc });
    if (st.mc.n - shown >= 4500 || st.mc.n >= MC_MAX) showNow();
    return st.mc.n >= MC_MAX;
  } });
  $('coReset').addEventListener('click', () => { st.mc = newMc(seed + Math.floor(Math.random() * 1e6)); shown = 0; draw(); });
  draw();
}

// ---- 7. convergence ---------------------------------------------------------------------------------------------------------------------
const EM_NAMES = ['S_N + 1/N', '… − 1/2N²', '… + 1/6N³', '… − 1/30N⁵', '… + 1/42N⁷', '… − 1/30N⁹'];
function convergeWidget() {
  const view = V('cvCv', G.drawConverge), rg = $('cvN');
  const st = { N: 10, terms: 3 };
  const draw = () => {
    const { N, terms } = st, s = E.partial(N);
    $('cvNv').textContent = String(N); view.set({ N, terms });
    tex('cvTex', `\\class{m1}{S_{${N}}}=${f(s, 10)}\\qquad\\class{m5}{\\tfrac{\\pi^{2}}{6}}=${f(E.Z2, 10)}`);
    const rows = [['S_N alone', s]];
    for (let t = 0; t <= 5; t++) rows.push([EM_NAMES[t], E.emSum(N, t)]);
    $('cvTable').innerHTML = rows.map(([n, v], i) => {
      const d = E.digits(v), on = i - 1 === terms;
      return `${on ? '<b>' : ''}${n.padEnd(12)} ${v.toFixed(13)}  ${d >= 16 ? '16+' : d.toFixed(1).padStart(4)} digits${on ? '</b>' : ''}`;
    }).join('\n');
  };
  bindRange('cvN', v => { st.N = clamp(Math.round(10 ** (v / 100)), 1, 1000); draw(); });
  seg('cvTerms', v => { st.terms = +v; draw(); });
  void rg; draw();
}

// ---- 8. zeta(2k) --------------------------------------------------------------------------------------------------------------------------------
const fracTex = ([n, d]) => (d === 1n ? String(n) : `${n < 0n ? '-' : ''}\\tfrac{${n < 0n ? -n : n}}{${d}}`);
function zetakWidget() {
  const view = V('zkCv', G.drawZetaK), rg = $('zkK');
  const set = k => {
    k = clamp(Math.round(k), 1, 10); setRange(rg, k); $('zkKv').textContent = String(k); view.set({ k });
    const B = E.bernoulli(2 * k), r = E.zeta2kRatio(k);
    tex('zkTex', `\\class{m3}{B_{${2 * k}}=${fracTex(B)}},\\qquad\\class{m5}{\\zeta(${2 * k})}=\\frac{${r[0] === 1n ? '' : r[0]}\\pi^{${2 * k}}}{${r[1]}}=${E.zeta2k(k).toPrecision(12)}`);
  };
  bindRange('zkK', set);
  const rows = [1, 2, 3, 4, 5, 6].map(k => { const r = E.zeta2kRatio(k); return `\\class{m5}{\\zeta(${2 * k})}&=\\frac{${r[0] === 1n ? '' : r[0]}\\pi^{${2 * k}}}{${r[1]}}&=${E.zeta2k(k).toPrecision(10)}`; });
  tex('zkTable', `\\begin{array}{rll}${rows.join('\\\\[2pt]')}\\end{array}`);
  set(1);
}

// ---- boot ------------------------------------------------------------------------------------------------------------------------------------------
sineWidget(); fourierWidget(); squareWidget(); cauchyWidget(); lightWidget(); coprimeWidget(); convergeWidget(); zetakWidget();
typesetAll(document);

// ---- the screensaver -----------------------------------------------------------------------------------------------------------------------------
//  Protocol: lib/screensaver.js. enter(opts) makes a canvas in the document
//  and returns { canvas, warmupMs }. A seeded shuffle of shots, 5 to 12 s,
//  each the same painter as the page, fades through black, sits in the clear
//  band of the label plate, and calls opts.label({ title, sub, tex, params }).
const FADE = 600;
const eq = {
  sine: ['\\class{m5}{\\frac{\\sin\\pi x}{\\pi x}}=\\class{m1}{\\prod_{n\\ge1}\\Bigl(1-\\frac{x^{2}}{n^{2}}\\Bigr)}', '[x^{2}]:\\quad-\\class{m1}{S_{N}}\\ \\to\\ -\\class{m5}{\\frac{\\pi^{2}}{6}}'],
  fourier: ['\\class{m1}{b_{n}}=\\frac{2(-1)^{n+1}}{n},\\qquad\\frac1\\pi\\int_{-\\pi}^{\\pi}x^{2}\\,dx=\\sum b_{n}^{2}', '4\\,\\class{m3}{\\sum\\tfrac1{n^{2}}}=\\tfrac{2\\pi^{2}}{3}'],
  square: ['\\class{m5}{I}=\\int_{0}^{1}\\!\\!\\int_{0}^{1}\\frac{dx\\,dy}{1-xy}=\\sum_{k\\ge1}\\frac1{k^{2}}', '\\class{m6}{u}=\\tfrac{x+y}{2},\\ \\class{m6}{v}=\\tfrac{y-x}{2}:\\quad\\class{m3}{\\tfrac{\\pi^{2}}{18}}+\\class{m1}{\\tfrac{\\pi^{2}}{9}}=\\class{m5}{\\tfrac{\\pi^{2}}{6}}'],
  cauchy: ['\\class{m1}{\\cot^{2}x}<\\class{m5}{\\frac1{x^{2}}}<\\class{m4}{\\csc^{2}x}', '\\sum_{k\\le m}\\cot^{2}\\tfrac{k\\pi}{2m+1}=\\tfrac{m(2m-1)}{3}'],
  light: ['\\frac1{h^{2}}=\\frac1{a^{2}}+\\frac1{b^{2}}', '\\sum_{n\\in\\mathbb{Z}}\\frac1{(n-x)^{2}}=\\Bigl(\\frac{\\pi}{\\sin\\pi x}\\Bigr)^{2}'],
  coprime: ['\\class{m1}{\\prod_{p}\\Bigl(1-\\frac1{p^{2}}\\Bigr)}=\\frac1{\\zeta(2)}=\\class{m5}{\\frac6{\\pi^{2}}}'],
  converge: ['\\zeta(2)=S_{N}+\\class{m1}{\\tfrac1N}\\class{m2}{-\\tfrac1{2N^{2}}}\\class{m3}{+\\tfrac1{6N^{3}}}\\class{m4}{-\\tfrac1{30N^{5}}}+\\cdots'],
  zetak: ['\\class{m5}{\\zeta(2k)}=\\frac{(2\\pi)^{2k}\\,\\class{m3}{|B_{2k}|}}{2\\,(2k)!}'],
};
const META = {
  sine: ['Euler’s sine product', 'The partial products gain zeros and close in on the sine'],
  fourier: ['Parseval for the line x', 'Fourier sums overshoot at the jump; the energy adds up to π²/6'],
  square: ['A double integral', 'The square turned by 45° splits into two triangles of π²/18 and π²/9'],
  cauchy: ['Cauchy’s squeeze', 'Three curves pinch the sum between two closed forms'],
  light: ['Lighthouses on a circle', 'Opposite lamps merge into feet of perpendiculars and the light stays the same'],
  coprime: ['Visible lattice points', 'Sieving primes leaves 6/π² of the points; random pairs agree'],
  converge: ['How Euler got the digits', 'Each correction term of the tail removes more of the error'],
  zetak: ['Every even power', 'ζ(2k) from the Bernoulli numbers falls to 1'],
};
const PAINT = { sine: G.drawSine, fourier: G.drawFourier, square: G.drawSquare, cauchy: G.drawCauchy, light: G.drawLight, coprime: G.drawLattice, converge: G.drawConverge, zetak: G.drawZetaK };
const ASPECT = { sine: 1.3, fourier: 1.0, square: 1.1, cauchy: 1.0, light: 1.1, coprime: 1.25, converge: 1.0, zetak: 1.4 };

// the shot list: every kind once, a few kinds twice with a different variant, shuffled
function buildShots(rng) {
  const kinds = Object.keys(PAINT), shots = kinds.map(kind => ({ kind }));
  for (const k of ['light', 'square', 'converge', 'sine']) if (rng() < 0.7) shots.push({ kind: k, again: true });
  for (let i = shots.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [shots[i], shots[j]] = [shots[j], shots[i]]; }
  for (let i = 1; i < shots.length; i++) if (shots[i].kind === shots[i - 1].kind) {
    const j = shots.findIndex((s, n) => n > i && s.kind !== shots[i - 1].kind);
    if (j > 0) [shots[i], shots[j]] = [shots[j], shots[i]];
  }
  return shots;
}
// the painter parameters at u in 0..1 of a shot
function shotParams(s, u, R) {
  switch (s.kind) {
    case 'sine': return { N: 1 + Math.round(39 * ease(u / 0.85)) };
    case 'fourier': return { N: 1 + Math.round(79 * ease(u / 0.9) ** 1.6) };
    case 'square': {
      const mode = s.again ? 'height' : 'colour', K = u < 0.4 ? 1 + Math.round(40 * ease(u / 0.4)) : 0;
      return { mode, K: K > 40 ? 0 : K, rot: mode === 'height' ? 0 : clamp((u - 0.4) / 0.4, 0, 1) < 1 ? ease(clamp((u - 0.4) / 0.4, 0, 1)) : 1 };
    }
    case 'cauchy': return { m: 1 + Math.round(39 * ease(u / 0.85)) };
    case 'light': {
      const N = s.N, last = Math.log2(N), pos = clamp(u / 0.8, 0, 1) * last, r = Math.min(last, Math.floor(pos)), uu = r >= last ? 0 : ease(pos - r);
      return { N, x: s.x + 0.06 * Math.sin(u * 6), round: r, u: uu };
    }
    case 'coprime': {
      if (!s.mc) s.mc = newMc(R());
      const target = Math.floor(1e5 * ease(u / 0.9) ** 2); if (target > s.mc.n) mcStep(s.mc, Math.min(3000, target - s.mc.n));
      return { sieve: Math.min(15, Math.floor(16 * clamp(u / 0.6, 0, 1))), M: 40, mc: s.mc, maxN: MC_MAX };
    }
    case 'converge': return { N: Math.round(10 ** (3 * ease(u / 0.9))), terms: s.terms };
    default: return { k: 1 + Math.floor(10 * clamp(u / 0.9, 0, 0.999)) };
  }
}
function shotParamList(s, p) {
  switch (s.kind) {
    case 'sine': return [{ sym: 'N', value: String(p.N), cls: 'm1' }];
    case 'fourier': return [{ sym: 'N', value: String(p.N), cls: 'm1' }];
    case 'square': return p.mode === 'height' ? [{ name: 'view', value: 'height map' }] : [{ sym: '\\text{turn}', value: `${Math.round(p.rot * 45)}°`, cls: 'm6' }];
    case 'cauchy': return [{ sym: 'm', value: String(p.m), cls: 'm6' }];
    case 'light': return [{ name: 'lamps', value: String(s.N >> Math.min(p.round, Math.log2(s.N))) }];
    case 'coprime': return [{ name: 'primes sieved', value: String(p.sieve) }, { name: 'pairs', value: String(p.mc.n) }];
    case 'converge': return [{ sym: 'N', value: String(p.N), cls: 'm1' }];
    default: return [{ sym: 'k', value: String(p.k), cls: 'm5' }];
  }
}
let S = null;
function nextShot() {
  const s = S.shots[S.i++ % S.shots.length], R = S.rng;
  const shot = Object.assign({}, s, { N: [8, 16, 32][Math.floor(R() * 3)], x: 0.2 + 0.6 * R(), terms: 1 + Math.floor(R() * 4), mc: null });
  shot.dur = 1000 * clamp(6 + 5 * S.calm + (R() * 2 - 1), 5, 12); shot.t0 = performance.now(); shot.key = '';
  S.shot = shot;
  S.label({ title: META[s.kind][0], sub: META[s.kind][1], tex: eq[s.kind], params: shotParamList(shot, shotParams(shot, 0, R)) });
}
function frame(now) {
  if (!S) return;
  S.raf = requestAnimationFrame(frame);
  if (S.bandFn && now - S.bandAt > 300) { S.bandAt = now; const b = S.bandFn(innerHeight); if (b) S.band = b; }
  const c = S.canvas, dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight, cw = Math.round(W * dpr), ch = Math.round(H * dpr);
  if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
  const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = G.C.bg; g.fillRect(0, 0, cw, ch);
  const shot = S.shot; if (!shot) return;
  const el = now - shot.t0, u = clamp(el / shot.dur, 0, 1), b = S.band;
  const t = b ? b.t : H * 0.2, bt = b ? b.b : H * 0.2, colW = b && b.w ? Math.min(W, b.w) : W, bh = Math.max(160, H - t - bt);
  const bw = Math.min(colW * 0.94, bh * ASPECT[shot.kind]), bhh = Math.min(bh, bw / ASPECT[shot.kind] * 1.0 + 0.5), x = (W - bw) / 2, y = (b ? t : (H - bh) / 2) + (bh - bhh) / 2;
  const p = shotParams(shot, u, S.rng);
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, bw, bhh); g.clip();
  g.fillStyle = G.C.panel; g.fillRect(0, 0, bw, bhh); PAINT[shot.kind](g, bw, bhh, p); g.restore();
  const key = JSON.stringify(shotParamList(shot, p));
  if (key !== shot.key && (!shot.keyed || now - shot.lab > 400)) { shot.key = key; shot.lab = now; if (shot.keyed) S.label({ title: META[shot.kind][0], sub: META[shot.kind][1], tex: eq[shot.kind], params: shotParamList(shot, p) }); shot.keyed = true; }
  const a = el < FADE ? 1 - el / FADE : el > shot.dur - FADE ? (el - (shot.dur - FADE)) / FADE : 0;
  if (a > 0) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = clamp(a, 0, 1); g.fillStyle = G.C.bg; g.fillRect(0, 0, cw, ch); g.globalAlpha = 1; }
  if (el >= shot.dur) nextShot();
}
window.snSaver = {
  enter(o = {}) {
    if (S) this.exit();
    const st = document.createElement('style');
    st.textContent = '.topbar,#doc{display:none!important}html,body{cursor:none;overflow:hidden}#blSaver{position:fixed;inset:0;width:100vw;height:100vh;display:block;z-index:100;background:#07080d}';
    document.head.append(st);
    const canvas = document.createElement('canvas'); canvas.id = 'blSaver'; document.body.append(canvas);
    const rr = E.rng((o.seed >>> 0) || seed);
    S = { calm: clamp(o.calm ?? 0.7, 0, 1), rng: rr, shots: buildShots(rr), i: 0, canvas, style: st, label: typeof o.label === 'function' ? o.label : () => {}, band: null, bandFn: null, bandAt: 0, shot: null };
    import('../../lib/saver-clear.js').then(m => { if (S) S.bandFn = m.plateBand; }).catch(() => {});
    nextShot();
    S.raf = requestAnimationFrame(frame);
    return { canvas, warmupMs: 300 };
  },
  exit() {
    if (!S) return;
    cancelAnimationFrame(S.raf);
    try { S.label(null); } catch (e) { /* the shell is gone */ }
    S.canvas.remove(); S.style.remove(); S = null;
  },
  debug() { return S && S.shot ? { kind: S.shot.kind, dur: Math.round(S.shot.dur), order: S.shots.map(s => s.kind).join(' ') } : null; },
};
