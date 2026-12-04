// ============================================================================
//  FREE ENERGY DIAGRAMS  ·  main.js — binds the figures and the TeX readouts
// ----------------------------------------------------------------------------
//  Painters are in figs.js, numbers in physics.js, the quiz in quiz.js. TeX
//  readouts go through lib/sci-math.js (MathJax SVG) at most every 90 ms.
//  GREP MAP   grep -n 'function fig'   grep -n 'function frame'   grep -n 'saver'
// ============================================================================
import * as P from './physics.js';
import * as D from './draw.js';
import * as F from './figs.js';
import { buildQuiz } from './quiz.js';
import { typeset, typesetAll } from '../../lib/sci-math.js';
import './saver.js';

const $ = id => document.getElementById(id);
const num = id => parseFloat($(id).value);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pm = v => (v < 0 ? '-' : '') + Math.abs(v).toString();
const fix = (v, d = 1) => (+v.toFixed(d)).toString();
const pct = v => (100 * v).toFixed(v < 0.1 ? 1 : 0);
const painters = {};
const dirty = new Set();

// a figure: a canvas and a painter (ctx, W, H) -> void
function fig(id, fn) { painters[id] = fn; }
function paint(id) {
  const cv = $(id); if (!cv || !painters[id]) return;
  const { ctx, W, H } = D.fit(cv); painters[id](ctx, W, H);
}
function paintAll() { for (const id of Object.keys(painters)) paint(id); }
// a TeX readout, throttled
const tmr = {};
function tex(id, s) {
  const el = $(id); if (!el) return;
  el.dataset.want = s; if (tmr[id]) return;
  tmr[id] = setTimeout(() => { tmr[id] = 0; typeset(el, el.dataset.want, { display: true }); }, 90);
}
function bind(id, fn, fmt = v => pm(v)) {
  const el = $(id), o = $(id + 'v');
  const run = () => { if (o) o.textContent = fmt(parseFloat(el.value)); fn(); };
  el.addEventListener('input', run); run();
}
function seg(id, fn) {
  const box = $(id), set = b => { box.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); fn(b); };
  box.addEventListener('click', e => { const b = e.target.closest('button'); if (b) set(b); });
  return set;
}
const rngv = P.rng((Date.now() & 0xffffff) + 1);

// ---- 1: the ball ----------------------------------------------------------
const ball = { x: 0.18, drag: false, showH: false, lastTex: -9 };
fig('c1', (ctx, W, H) => F.paintBall(ctx, W, H, { x: ball.x, showH: ball.showH }));
function ball1Tex() {
  const G = P.profile(F.LAND1, ball.x);
  tex('tex1', `\\class{m5}{G}=${fix(G, 1)}\\ \\text{kJ/mol}\\quad\\text{at reaction coordinate }${fix(ball.x, 2)}`);
}
function ballStep(dt) {
  if (ball.drag) return;
  const jig = num('s1J'), kT = jig * 0.2, mu = 0.02;
  const g = P.profileSlope(F.LAND1, ball.x);
  const n = (rngv() + rngv() + rngv() + rngv() - 2) * 1.732;
  ball.x = clamp(ball.x - mu * g * dt * 60 + Math.sqrt(2 * mu * kT * dt * 60) * n * 0.5, 0.0, 1.0);
}
{
  const cv = $('c1');
  const at = e => { const r = cv.getBoundingClientRect(); const Fr = new D.Frame(r.width, r.height, -30, 35, { l: 40 }); return clamp(Fr.XI(e.clientX - r.left), 0, 1); };
  cv.addEventListener('pointerdown', e => { ball.drag = true; ball.x = at(e); try { cv.setPointerCapture(e.pointerId); } catch (_) {} paint('c1'); });
  cv.addEventListener('pointermove', e => { if (ball.drag) { ball.x = at(e); paint('c1'); } });
  const up = () => { ball.drag = false; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  $('b1Kick').addEventListener('click', () => { ball.x = clamp(ball.x + (rngv() < 0.5 ? -1 : 1) * (0.12 + 0.1 * rngv()), 0, 1); });
  $('b1Reset').addEventListener('click', () => { ball.x = 0.18; paint('c1'); ball1Tex(); });
  bind('s1J', () => {}, v => String(v));
  seg('s1H', b => { ball.showH = b.dataset.v === 'h'; paint('c1'); });
}

// ---- 2: equilibrium -------------------------------------------------------
const s2 = () => ({ dG0: num('s2G'), T: num('s2T') });
fig('c2a', (ctx, W, H) => F.paintLevels(ctx, W, H, s2()));
fig('c2b', (ctx, W, H) => F.paintBowl(ctx, W, H, { ...s2(), logQ: num('s2Q') }));
function upd2() {
  const { dG0, T } = s2(), K = P.kFromDG(dG0, T), xp = P.productFraction(dG0, T);
  tex('tex2a', `\\class{m5}{\\Delta G^{\\circ}}=${pm(dG0)}\\ \\text{kJ/mol},\\ RT=${fix(P.RT(T), 3)}\\ \\text{kJ/mol}\\ \\Rightarrow\\ \\class{m3}{K}=${P.texNum(K, 3)},\\ \\text{product }${pct(xp)}\\,\\%`);
  const lq = num('s2Q'), Q = Math.pow(10, lq), dG = P.reactionDG(dG0, Q, T);
  tex('tex2b', `\\Delta G=${pm(dG0)}+${fix(P.RT(T), 3)}\\ln(${P.texNum(Q, 3)})=${fix(dG, 1)}\\ \\text{kJ/mol}`);
  $('r2b').textContent = Math.abs(dG) < 0.05 ? 'ΔG = 0: Q = K, at equilibrium.' : dG < 0 ? 'ΔG < 0: Q is below K, the mixture runs forward.' : 'ΔG > 0: Q is above K, the mixture runs backward.';
  paint('c2a'); paint('c2b');
}
bind('s2G', upd2, v => pm(v)); bind('s2T', upd2); bind('s2Q', upd2, v => pm(v));

// ---- 3: the barrier, particles, Arrhenius ---------------------------------
const s3 = () => ({ B: num('s3B'), T: num('s3T') });
fig('c3a', (ctx, W, H) => F.paintBarrier(ctx, W, H, s3()));
fig('c3c', (ctx, W, H) => F.paintArrhenius(ctx, W, H, s3()));
const parts = { list: [], t: 0, hold: 0, N: 240 };
function resetParts() {
  parts.t = 0; parts.hold = 0;
  parts.list = Array.from({ length: parts.N }, () => ({ x: rngv(), y: rngv(), vx: 0, vy: 0, side: 0, flash: 0 }));
}
function stepParts(dt) {
  const { B, T } = s3(), k = P.eyringK(B, T), dtS = P.halfLife(k) * 0.006 * dt * 60;
  const p = 1 - Math.exp(-k * dtS); parts.t += dtS;
  let left = 0;
  for (const q of parts.list) {
    q.vx = clamp(q.vx * 0.9 + (rngv() - 0.5) * 0.02, -0.03, 0.03); q.vy = clamp(q.vy * 0.9 + (rngv() - 0.5) * 0.02, -0.03, 0.03);
    q.x = clamp(q.x + q.vx, 0, 1); q.y = clamp(q.y + q.vy, 0, 1);
    if (q.side === 0) { if (rngv() < p) { q.side = 1; q.flash = 1; } else left++; }
    q.flash = Math.max(0, q.flash - dt * 2);
  }
  if (left < parts.N * 0.03) { parts.hold += dt; if (parts.hold > 1.5) resetParts(); }
}
fig('c3b', (ctx, W, H) => {
  D.clear(ctx, W, H);
  const gap = 24, bw = (W - 3 * 10 - gap) / 2, y0 = 22, bh = H - y0 - 28;
  [[10, 'reactant', D.COL.r], [20 + bw + gap, 'product', D.COL.p]].forEach(([x, lab, c]) => { ctx.strokeStyle = c; ctx.lineWidth = 1.2; ctx.strokeRect(x, y0, bw, bh); D.text(ctx, lab, x, y0 - 6, { color: c }); });
  let left = 0;
  for (const q of parts.list) { const bx = q.side ? 20 + bw + gap : 10; if (!q.side) left++; D.dot(ctx, bx + 4 + q.x * (bw - 8), y0 + 4 + q.y * (bh - 8), 3 + 2 * q.flash, q.flash > 0.01 ? D.COL.bar : q.side ? D.COL.p : D.COL.r); }
  D.text(ctx, `elapsed ${P.fmtTime(parts.t)}   left ${(100 * left / parts.N).toFixed(0)} %`, W / 2, H - 8, { align: 'center', color: D.COL.dim, font: '11px ui-monospace, Menlo, monospace' });
});
function upd3() {
  const { B, T } = s3(), k = P.eyringK(B, T), fr = P.boltzmannFraction(B, T);
  tex('tex3a', `k=\\underbrace{${P.texSci(P.eyringPrefactor(T), 2)}\\ \\text{s}^{-1}}_{k_BT/h}\\times\\underbrace{${P.texSci(fr, 2)}}_{e^{-\\Delta G^{\\ddagger}/RT}}=${P.texSci(k, 2)}\\ \\text{s}^{-1}`);
  tex('tex3b', `t_{1/2}=\\frac{\\ln 2}{k}=${P.texTime(P.halfLife(k))}`);
  const Ea = P.arrheniusEa(B, T);
  tex('tex3c', `E_a=\\class{m6}{\\Delta H^{\\ddagger}}+RT=${fix(B, 0)}+${fix(P.RT(T), 2)}=${fix(Ea, 2)}\\ \\text{kJ/mol}`);
  $('r3').textContent = `In 1 s, ${(100 * -Math.expm1(-k)).toPrecision(3)} % of the reactant crosses.`;
  resetParts(); paint('c3a'); paint('c3c');
}
bind('s3B', upd3); bind('s3T', upd3); $('b3Reset').addEventListener('click', resetParts);

// ---- 4: down is not fast ---------------------------------------------------
const PRESETS = { diamond: { name: 'diamond → graphite', dG0: -2.9, B: 500 }, fastup: { name: 'uphill, fast', dG0: 8, B: 30 }, fastdown: { name: 'downhill, fast', dG0: -40, B: 20 }, slowdown: { name: 'downhill, slow', dG0: -30, B: 110 } };
const s4 = () => ({ dG0: num('s4G'), B: Math.max(num('s4B'), Math.max(0, num('s4G')) + 1) });
fig('c4a', (ctx, W, H) => F.paintOneStep(ctx, W, H, s4()));
fig('c4b', (ctx, W, H) => F.paintMap(ctx, W, H, { ...s4(), presets: Object.values(PRESETS) }));
function upd4() {
  const { dG0, B } = s4(), K = P.kFromDG(dG0), k = P.eyringK(B), th = P.halfLife(k);
  tex('tex4', `\\class{m3}{K}=${P.texNum(K, 3)}\\quad k=${P.texSci(k, 2)}\\ \\text{s}^{-1}\\quad t_{1/2}=${P.texTime(th)}`);
  const t1 = K > 1 ? `Thermodynamics: K = ${K < 1e4 ? (+K.toPrecision(3)).toString() : P.fmtSci(K, 2)} > 1, products favoured.` : `Thermodynamics: K = ${P.fmtSci(K, 2)} < 1, reactant favoured.`;
  const t2 = th > P.AGE_UNIVERSE ? 'Kinetics: the half-life is longer than the age of the universe.' : `Kinetics: half-life ${P.fmtTime(th)}.`;
  $('r4').textContent = `${t1} ${t2}`;
  paint('c4a'); paint('c4b');
}
const setPre = seg('s4P', b => { const q = PRESETS[b.dataset.p]; $('s4G').value = q.dG0; $('s4B').value = q.B; $('s4Gv').textContent = pm(q.dG0); $('s4Bv').textContent = String(q.B); upd4(); });
bind('s4G', () => { $('s4P').querySelectorAll('button').forEach(x => x.classList.remove('on')); upd4(); }, v => pm(v));
bind('s4B', () => { $('s4P').querySelectorAll('button').forEach(x => x.classList.remove('on')); upd4(); });

// ---- 5: temperature ------------------------------------------------------
const s5 = () => ({ dH: num('s5H'), dS: num('s5S'), T: num('s5T') });
fig('c5a', (ctx, W, H) => F.paintTemp(ctx, W, H, s5()));
fig('c5b', (ctx, W, H) => F.paintTerms(ctx, W, H, s5()));
function upd5() {
  const { dH, dS, T } = s5(), ts = -T * dS / 1000, dG = P.deltaGfromHS(dH, dS, T);
  tex('tex5', `\\class{m5}{\\Delta G}=\\class{m6}{${pm(dH)}}-\\class{m4}{(${fix(ts === 0 ? 0 : -ts, 1)})}=${fix(dG, 1)}\\ \\text{kJ/mol},\\ \\class{m3}{K}=${P.texNum(P.kFromDG(dG, T), 3)}`);
  $('r5').textContent = dS !== 0 && dH * dS > 0 ? `ΔG changes sign at T = ΔH/ΔS = ${P.crossoverT(dH, dS).toFixed(0)} K.` : dS === 0 ? 'With ΔS = 0, ΔG = ΔH at every temperature.' : 'ΔH and ΔS push the same way at every T, so ΔG does not change sign.';
  paint('c5a'); paint('c5b');
}
bind('s5T', upd5); bind('s5H', upd5); bind('s5S', upd5);

// ---- 6: many steps -------------------------------------------------------
const I6 = [0, -25, -50], DGR6 = -80;
const s6 = () => ({ I: I6, Ts: [num('s6a'), num('s6b'), num('s6c')], dGr: DGR6 });
fig('c6', (ctx, W, H) => { const c = s6(), sp = P.energeticSpan(c.I, c.Ts, c.dGr); F.paintCycle(ctx, W, H, { ...c, marks: sp }); });
function upd6() {
  const c = s6(), sp = P.energeticSpan(c.I, c.Ts, c.dGr), i = sp.tdts, j = sp.tdi;
  tex('tex6', `\\delta E=T_{${i + 1}}-I_{${j + 1}}${i < j ? '+\\Delta G_r' : ''}=${fix(sp.span, 1)}\\ \\text{kJ/mol},\\ \\mathrm{TOF}=${P.texSci(sp.tof, 2)}\\ \\text{s}^{-1}`);
  const hi = c.Ts.indexOf(Math.max(...c.Ts));
  $('r6').textContent = `TDTS: TS ${i + 1}. TDI: I${j + 1}. Highest peak: TS ${hi + 1}${hi === i ? ' (same)' : ' (not the rate-determining one)'}. Control of TS 1, 2, 3: ${sp.xTS.map(v => pct(v) + ' %').join(', ')}.`;
  paint('c6');
}
bind('s6a', upd6); bind('s6b', upd6); bind('s6c', upd6);
$('b6Reset').addEventListener('click', () => { for (const [id, v] of [['s6a', 45], ['s6b', 30], ['s6c', -10]]) { $(id).value = v; $(id + 'v').textContent = pm(v); } upd6(); });

// ---- 7: catalyst ---------------------------------------------------------
let mode7 = 'gen';
fig('c7', (ctx, W, H) => F.paintCat(ctx, W, H, { mode: mode7, lower: num('s7L') }));
function upd7() {
  const K = P.kFromDG(-25);
  $('s7L').disabled = mode7 === 'enz';
  if (mode7 === 'enz') {
    const sp = P.energeticSpan(F.ENZ.I, F.ENZ.Ts, F.ENZ.dGr), f = P.speedup(100 - sp.span);
    tex('tex7', `\\delta E=${fix(sp.span, 0)}\\ \\text{kJ/mol vs }100\\ \\Rightarrow\\ \\text{rate}\\times e^{${fix(100 - sp.span, 0)}/RT}=${P.texSci(f, 2)},\\ \\class{m3}{K}=${P.texNum(K, 3)}`);
    $('r7').textContent = `Enzyme path: both directions speed up, K = ${P.fmtSci(K, 2)} as before.`;
  } else {
    const L = num('s7L'), f = P.speedup(L);
    tex('tex7', `\\frac{k_{\\mathrm{cat}}}{k_{\\mathrm{plain}}}=e^{\\class{m2}{${fix(L, 0)}}/RT}=${P.texSci(f, 2)},\\ \\class{m3}{K}=${P.texNum(K, 3)}\\ (\\text{both})`);
    $('r7').textContent = `Forward and backward rate constants both grow ${P.fmtSci(f, 2)} times. K stays ${P.fmtSci(K, 2)}.`;
  }
  paint('c7');
}
bind('s7L', upd7); seg('s7M', b => { mode7 = b.dataset.v; upd7(); });

// ---- 8: Hammond ----------------------------------------------------------
fig('c8', (ctx, W, H) => F.paintHammond(ctx, W, H, { dG: num('s8G'), dGint: 40 }));
function upd8() {
  const dG = num('s8G'), x = P.crossingTS(dG, 40), B = P.crossingBarrier(dG, 40);
  tex('tex8', `x^{\\ddagger}=\\frac12+\\frac{${pm(dG)}}{320}=${fix(x, 3)},\\ \\class{m2}{\\Delta G^{\\ddagger}}=${fix(B, 1)}\\ \\text{kJ/mol}`);
  $('r8').textContent = P.hammondShift(dG) < 0 ? 'More exergonic: the top slides toward the reactant (early).' : P.hammondShift(dG) > 0 ? 'More endergonic: the top slides toward the product (late).' : 'ΔG = 0: the top is exactly halfway.';
  paint('c8');
}
bind('s8G', upd8);

// ---- 9: control ----------------------------------------------------------
const s9 = () => ({ T: num('s9T'), logt: num('s9t') });
fig('c9a', (ctx, W, H) => { const c = s9(); F.paintTwoP(ctx, W, H, { st: P.twoProductState(F.TWOP, c.T, Math.pow(10, c.logt)) }); });
fig('c9b', (ctx, W, H) => F.paintTwoPTime(ctx, W, H, s9()));
function upd9() {
  const { T, logt } = s9(), t = Math.pow(10, logt), st = P.twoProductState(F.TWOP, T, t), pp = F.TWOP;
  const rk = P.productRatioKinetic(pp.dGa1, pp.dGa2, T), rt = P.productRatioThermo(pp.G1, pp.G2, T), reg = P.controlRegime(pp, T, t);
  const r = st.P1 / st.P2;
  tex('tex9', `\\frac{[\\mathrm{P_1}]}{[\\mathrm{P_2}]}=${P.texNum(r, 3)}\\ \\ (\\text{kinetic limit }${P.texNum(rk, 3)},\\ \\text{thermodynamic limit }${P.texNum(rt, 3)})`);
  $('r9').textContent = { early: `Intermediate still left (${pct(st.I)} %). The ratio is still forming.`, kinetic: `Kinetic control: P1 (1,2) dominates, ${pct(st.P1 / (st.P1 + st.P2))} % of the product.`, thermodynamic: `Thermodynamic control: P2 (1,4) dominates, ${pct(st.P2 / (st.P1 + st.P2))} % of the product.`, between: `In between: P1 ${pct(st.P1 / (st.P1 + st.P2))} %, P2 ${pct(st.P2 / (st.P1 + st.P2))} % of the product.` }[reg];
  $('s9tv').textContent = fix(logt, 1) === '0' ? '0' : fix(logt, 1);
  paint('c9a'); paint('c9b');
}
bind('s9T', upd9); bind('s9t', upd9, v => fix(v, 1));

// ---- 10: coupling --------------------------------------------------------
let on10 = true;
const ATP = -30.5;
fig('c10', (ctx, W, H) => {
  const g1 = num('s10G'), net = g1 + ATP, dGq = P.reactionDG(ATP, Math.pow(10, num('s10Q')), P.T0);
  const cols = [{ dG0: g1, B: 20, color: D.COL.r, name: 'uphill step' }, { dG0: ATP, B: 30, color: D.COL.s, name: 'ATP → ADP + Pᵢ', extra: dGq, extraLabel: 'at this Q', ghost: !on10 }, { dG0: net, B: 25, color: D.COL.p, name: 'coupled', ghost: !on10 }];
  F.paintColumns(ctx, W, H, { cols: on10 ? cols : [cols[0], { ...cols[1], ghost: true }, { ...cols[2], ghost: true }], gmin: Math.min(-62, net - 10, dGq - 8), gmax: Math.max(g1 + 35, 45), ops: ['+', '='] });
});
function upd10() {
  const g1 = num('s10G'), net = g1 + ATP, lq = num('s10Q'), dGq = P.reactionDG(ATP, Math.pow(10, lq), P.T0);
  const K1 = P.kFromDG(g1), Kn = P.kFromDG(net), Kc = P.kFromDG(g1 + dGq);
  tex('tex10', `\\class{m5}{\\Delta G^{\\circ\\prime}_{\\mathrm{net}}}=${fix(g1, 1)}+(${ATP})=${fix(net, 1)}\\ \\text{kJ/mol},\\ \\Delta G_{\\mathrm{ATP}}=${ATP}+RT\\ln Q=${fix(dGq, 1)}\\ \\text{kJ/mol}`);
  $('r10').textContent = on10 ? `K alone ${P.fmtSci(K1, 2)}; coupled with standard ATP ${P.fmtSci(Kn, 2)}; coupled at this Q ${P.fmtSci(Kc, 2)}.` : `Alone: ΔG°′ = ${fix(g1, 1)} kJ/mol, K = ${P.fmtSci(K1, 2)}.`;
  paint('c10');
}
bind('s10G', upd10, v => fix(v, 1)); bind('s10Q', upd10, v => fix(v, 1)); seg('s10C', b => { on10 = b.dataset.v === 'on'; upd10(); });

// ---- 11: quiz ------------------------------------------------------------
const QUIZ = buildQuiz();
const qState = { done: 0, right: 0 };
function quizFig(item) {
  return (ctx, W, H) => {
    if (item.kind === 'three') F.paintColumns(ctx, W, H, { cols: item.curves.map(c => ({ dG0: c.dG0, B: c.dGact, color: c.color, name: c.name })), gmin: -55, gmax: 85, ops: ['', ''] });
    else if (item.kind === 'twop') F.paintTwoP(ctx, W, H, {});
    else if (item.kind === 'cat') F.paintCat(ctx, W, H, { mode: 'gen', lower: 40 });
    else if (item.kind === 'cycle') F.paintCycle(ctx, W, H, { I: [0, -25, -50], Ts: [45, 30, -10], dGr: -80 });
    else F.paintOneStep(ctx, W, H, { dG0: 8, B: 30 });
  };
}
{
  const host = $('quiz'); let total = 0; for (const it of QUIZ) total += it.questions.length;
  const score = () => { $('qScore').textContent = `Score: ${qState.right} of ${qState.done} answered (${total} questions)`; };
  for (const item of QUIZ) {
    const card = document.createElement('div'); card.className = 'qcard';
    card.innerHTML = `<h3></h3><div class="board flat"><canvas id="cq-${item.id}"></canvas></div>`;
    card.querySelector('h3').textContent = item.title; host.append(card);
    painters['cq-' + item.id] = quizFig(item);
    for (const q of item.questions) {
      const box = document.createElement('div'); const p = document.createElement('p'); p.className = 'qq'; p.textContent = q.q;
      const opts = document.createElement('div'); opts.className = 'qopts'; const why = document.createElement('div'); why.className = 'why'; why.hidden = true; why.textContent = q.why;
      q.options.forEach((t, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t;
        b.addEventListener('click', () => { if (box.dataset.done) return; box.dataset.done = '1'; qState.done++; if (i === q.answer) qState.right++; b.classList.add(i === q.answer ? 'right' : 'wrong'); opts.children[q.answer].classList.add('right'); why.hidden = false; score(); });
        opts.append(b); });
      box.append(p, opts, why); card.append(box);
    }
  }
  score();
}

// ---- boot ----------------------------------------------------------------
let last = 0, visible = true; const vis = new Set();
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016); last = t;
  if (!visible || document.hidden) return;
  ballStep(dt); paint('c1'); stepParts(dt); paint('c3b');
  if (Math.abs(ball.x - ball.lastTex) > 0.015) { ball.lastTex = ball.x; ball1Tex(); }
}
resetParts(); ball1Tex(); upd2(); upd3(); upd4(); setPre(document.querySelector('#s4P button[data-p="diamond"]')); upd5(); upd6(); upd7(); upd8(); upd9(); upd10();
typesetAll(document);
paintAll();
if (typeof ResizeObserver === 'function') new ResizeObserver(() => paintAll()).observe(document.body);
addEventListener('resize', paintAll);
if (typeof IntersectionObserver === 'function') { const io = new IntersectionObserver(es => { for (const e of es) { if (e.isIntersecting) vis.add(e.target); else vis.delete(e.target); } visible = vis.size > 0; }); io.observe($('c1')); io.observe($('c3b')); }
requestAnimationFrame(frame);
