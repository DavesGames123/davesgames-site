// ============================================================================
//  FREE ENERGY DIAGRAMS  ·  tests.mjs
// ----------------------------------------------------------------------------
//  node pages/free-energy-diagrams/tests.mjs
//  With jsdom@24.1.3 and mathjax-full@3.2.2 on NODE_PATH the boot and mathjax
//  groups run too; without them they print a skip.
//    physics   K from dG0, Eyring, Arrhenius, Boltzmann, Hammond, control, span
//    quiz      every quiz answer recomputed
//    figures   no NaN reaches the canvas
//    page      ids, head scripts, [hidden], sources, claims quoted in the text
//    boot      main.js in jsdom: every control, the quiz, the saver
//    mathjax   every static and generated TeX string typesets
// ============================================================================
import * as P from './physics.js';
import * as F from './figs.js';
import * as Q from './quiz.js';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const rel = (a, b, tol) => Math.abs(a / b - 1) <= tol;
const section = s => console.log('\n' + s);
const findReq = mod => {
  for (const d of (process.env.NODE_PATH || '').split(':').filter(Boolean)) {
    try { const req = createRequire(path.join(d, 'x.js')); req.resolve(mod); return req; } catch (e) { /* next */ }
  }
  return null;
};
const html = readFileSync(path.join(HERE, 'index.html'), 'utf8');
const css = readFileSync(path.join(HERE, 'style.css'), 'utf8');
const main = readFileSync(path.join(HERE, 'main.js'), 'utf8');

section('physics');
ok(P.R === 8.314 && P.KB === 1.380649e-23 && P.H === 6.62607015e-34, 'constants: R = 8.314, k_B = 1.380649e-23, h = 6.62607015e-34');
ok(rel(P.kFromDG(-5.708, 298.15), 10, 1e-3), `K from dG0 = -5.708 kJ/mol at 298.15 K is ${P.kFromDG(-5.708, 298.15).toFixed(4)} (about 10)`);
ok(rel(P.kFromDG(-11.416, 298.15), 100, 2e-3), 'dG0 = -11.416 kJ/mol gives K about 100');
ok(P.kFromDG(0) === 1, 'dG0 = 0 gives K = 1');
ok(near(P.dGFromK(10, 298.15), -5.708, 2e-3), `dGFromK(10) = ${P.dGFromK(10, 298.15).toFixed(4)} kJ/mol`);
for (const [g, T] of [[-30, 250], [12.5, 310], [3, 400]]) ok(rel(P.dGFromK(P.kFromDG(g, T), T), g, 1e-12) || near(P.dGFromK(P.kFromDG(g, T), T), g, 1e-9), `dGFromK(kFromDG(${g}, ${T})) round trip`);
ok(near(P.productFraction(-5.708), 10 / 11, 1e-3), 'K = 10 is 90.9 % product');
ok(near(P.reactionDG(-5.708, 10), 0, 2e-3), 'reactionDG with Q = K is 0 (equilibrium)');
ok(P.reactionDG(-5.708, 1) === -5.708 && P.reactionDG(-5.708, 0.1) < -5.708 && P.reactionDG(-5.708, 100) > 0, 'dG = dG0 + RT ln Q: Q = 1 gives dG0, Q < K runs forward, Q > K runs backward');
{
  // the mixture bowl bottoms out at x = K/(1+K) and its slope there is 0; the slope is reactionDG
  const g0 = -8, T = 310, xe = P.productFraction(g0, T), G = x => P.mixtureG(g0, x, T);
  ok(G(xe) < G(xe - 0.01) && G(xe) < G(xe + 0.01) && near(P.mixtureSlope(g0, xe, T), 0, 1e-9), 'mixture free energy has its minimum at K/(1+K), slope 0 there');
  const x = 0.3, num = (G(x + 1e-6) - G(x - 1e-6)) / 2e-6;
  ok(near(num, P.reactionDG(g0, x / (1 - x), T), 1e-5), 'slope of the mixture bowl equals dG0 + RT ln Q with Q = x/(1-x)');
}
ok(rel(P.eyringPrefactor(298), 6.21e12, 2e-3), `Eyring k_B T / h at 298 K = ${P.fmtSci(P.eyringPrefactor(298), 3)} s^-1 (about 6.21e12)`);
ok(rel(P.eyringK(0, 298), P.eyringPrefactor(298), 1e-12), 'zero barrier: k = k_B T / h');
ok(rel(P.eyringK(5.708, 298.15) / P.eyringK(0, 298.15), 0.1, 1e-3), 'a barrier of 5.708 kJ/mol cuts k by ten at 298.15 K');
ok(rel(P.eyringK(100, 298.15), 1.9e-5, 0.05) && P.fmtTime(P.halfLife(P.eyringK(100))).startsWith('10.3 h'), `barrier 100 kJ/mol: k = ${P.fmtSci(P.eyringK(100), 2)} s^-1, t1/2 = ${P.fmtTime(P.halfLife(P.eyringK(100)))}`);
ok(near(P.halfLife(0.693147), 1, 1e-4), 'half-life = ln 2 / k');
ok(P.eyringK(60, 350) > P.eyringK(60, 300) && P.eyringK(40, 300) > P.eyringK(60, 300), 'k rises with T and falls with the barrier');
ok(P.boltzmannFraction(0, 300) === 1 && rel(P.boltzmannFraction(P.RT(300), 300), Math.exp(-1), 1e-12), 'Boltzmann fraction exp(-E/RT): 1 at E = 0, 1/e at E = RT');
{
  // Arrhenius: Ea = RT^2 dlnk/dT = dH + RT, A = e (kBT/h) exp(dS/R)
  const T = 330, dH = 75, e = 1e-4, num = P.R * T * T * (Math.log(P.eyringK(dH, T + e)) - Math.log(P.eyringK(dH, T - e))) / (2 * e) / 1000;
  ok(near(num, P.arrheniusEa(dH, T), 1e-4), `Arrhenius Ea = RT^2 dln k/dT = ${num.toFixed(4)} = dH + RT = ${P.arrheniusEa(dH, T).toFixed(4)} kJ/mol`);
  const dS = -35, dG = P.deltaGfromHS(dH, dS, T);
  ok(rel(P.arrheniusK(P.arrheniusA(dS, T), P.arrheniusEa(dH, T), T), P.eyringK(dG, T), 1e-12), 'A exp(-Ea/RT) with A = e kBT/h exp(dS/R) equals the Eyring k with dG = dH - T dS');
}
ok(near(P.deltaGfromHS(20, 100, 298.15), -9.815, 1e-9) && near(P.deltaGfromHS(20, 100, 200), 0, 1e-12) && P.crossoverT(20, 100) === 200, 'dG = dH - T dS: 20 kJ/mol, 100 J/(mol K) is zero at 200 K');
ok(near(-298.15 * 120 / 1000, -35.778, 1e-9), 'section 1 entropy term: -T dS = -35.8 kJ/mol for dS = 120');
ok(near(P.dGFromK(1, 298), 0, 1e-12) && P.kFromDG(-2.9, 298.15) > 3 && P.kFromDG(-2.9, 298.15) < 3.4, `diamond to graphite: dG0 = -2.9 kJ/mol gives K = ${P.kFromDG(-2.9).toFixed(2)} (about 3)`);
ok(P.halfLife(P.eyringK(500)) > P.AGE_UNIVERSE * 1e40, 'diamond with a 500 kJ/mol barrier: half-life far beyond the age of the universe');
ok(near(P.AGE_UNIVERSE, 4.355e17, 0.01e17), 'age of the universe 13.8 Gyr = 4.36e17 s');
ok(P.eyringK(14, 298.15) > 0 && near(P.relaxationTime(8, 30), 1.11e-9, 0.02e-9), `uphill-fast example relaxes in ${P.fmtTime(P.relaxationTime(8, 30))}`);
ok(rel(P.speedup(40), 1.02e7, 0.02) && rel(P.speedup(35), 1.3e6, 0.05), 'lowering a barrier 40 kJ/mol speeds up by about 1e7, 35 kJ/mol by about 1.3e6');
ok(rel(P.kFromDG(-16.7, 298.15), 843, 0.02) && rel(Math.exp(30.5 / P.RT(298.15)), 2.2e5, 0.02), 'ATP coupling: K of -16.7 kJ/mol is 843; e^(30.5/RT) is about 2.2e5');
ok(near(P.reactionDG(-30.5, Math.pow(10, -3.8), 298.15), -52.2, 0.1), 'ATP at Q = 10^-3.8: dG = -52.2 kJ/mol');
ok(near(13.8 - 30.5, -16.7, 1e-12), 'glucose phosphorylation 13.8 + ATP hydrolysis -30.5 = -16.7 kJ/mol');
// Hammond
section('hammond');
ok(P.hammondShift(-30) === -1 && P.hammondShift(30) === 1 && P.hammondShift(0) === 0, 'hammondShift: exergonic -1 (early, toward reactant), endergonic +1 (late), zero 0');
ok(P.crossingTS(0, 40) === 0.5 && P.crossingTS(-60, 40) < 0.5 && P.crossingTS(60, 40) > 0.5, 'crossing-parabola TS is at 1/2 at dG = 0, earlier for exergonic, later for endergonic');
{
  let mono = true, prev = -1; for (let g = -80; g <= 80; g += 5) { const x = P.crossingTS(g, 40); if (x <= prev) mono = false; prev = x; }
  ok(mono, 'TS position increases steadily with dG from -80 to +80');
  let all = true; for (let g = -80; g <= 80; g += 10) { const x = P.crossingTS(g, 40), lam = 160, a = lam * x * x, b = g + lam * (1 - x) * (1 - x); if (!near(a, b, 1e-9) || !near(a, P.crossingBarrier(g, 40), 1e-9)) all = false; }
  ok(all, 'at x_TS the two parabolas meet at the barrier height (-80 to 80)');
  ok(P.crossingBarrier(0, 40) === 40 && P.crossingBarrier(-160, 40) === 0 && P.crossingBarrier(-80, 40) === 10 && P.crossingBarrier(80, 40) === 90, 'crossing barrier: 40 at dG = 0, 10 at -80, 90 at +80, 0 at -160');
}
// control
section('control');
{
  const p = Q.TWOP;
  const rk = P.productRatioKinetic(p.dGa1, p.dGa2, 195), rt = P.productRatioThermo(p.G1, p.G2, 400);
  ok(rk > 1 && rt < 1, `kinetic ratio P1/P2 = ${rk.toFixed(2)} > 1 and thermodynamic ratio = ${rt.toFixed(3)} < 1`);
  ok(rel(P.productRatioAt(p, 195, 1e-3), rk, 1e-3), 'cold and early (195 K, 1 ms): the ratio equals the kinetic ratio');
  ok(rel(P.productRatioAt(p, 400, 1e3), rt, 1e-4), 'hot and late (400 K, 1000 s): the ratio equals the thermodynamic ratio');
  ok(P.productRatioAt(p, 195, 1e-3) > 1 && P.productRatioAt(p, 400, 1e3) < 1, 'P1 (kinetic) dominates cold and early, P2 (more stable) dominates hot and late');
  ok(P.productRatioThermo(p.G1, p.G2, 195) < P.productRatioKinetic(p.dGa1, p.dGa2, 195), 'at one temperature the kinetic ratio exceeds the thermodynamic ratio');
  ok(P.controlRegime(p, 195, 1e-3) === 'kinetic' && P.controlRegime(p, 400, 1e3) === 'thermodynamic', 'regimes: kinetic at 195 K and 1 ms, thermodynamic at 400 K and 1000 s');
  const s = P.twoProductState(p, 250, 1e-2); ok(near(s.I + s.P1 + s.P2, 1, 1e-9), 'populations sum to 1');
  {
    let all = true, n = 0;
    for (const [T, t] of [[313, 1e-12], [313, 1e-10], [400, 1e-9], [250, 1e-9], [195, 3e-9]]) {
      const r = P.twoProductRates(p, T), M = [[-(r.kf1 + r.kf2) * t, r.kr1 * t, r.kr2 * t], [r.kf1 * t, -r.kr1 * t, 0], [r.kf2 * t, 0, -r.kr2 * t]], E = P.expm(M), c = P.twoProductState(p, T, t); n++;
      if (!(near(E[0][0], c.I, 1e-9) && near(E[1][0], c.P1, 1e-9) && near(E[2][0], c.P2, 1e-9))) all = false;
    }
    ok(all, `closed-form populations agree with the matrix exponential in ${n} short-time cases`);
    let sane = true; for (const T of [150, 195, 313, 450]) for (let lt = -12; lt <= 10; lt += 0.5) { const q = P.twoProductState(p, T, Math.pow(10, lt)); if (!(q.I >= 0 && q.P1 >= 0 && q.P2 >= 0 && near(q.I + q.P1 + q.P2, 1, 1e-12))) sane = false; }
    ok(sane, 'populations are finite, non-negative and sum to 1 over 150-450 K and 1e-12 to 1e10 s');
  }
  const r = P.productRatioAt(p, 195, 1e4); ok(r < P.productRatioAt(p, 195, 1e-3) && r > P.productRatioThermo(p.G1, p.G2, 195), 'at 195 K the ratio drifts from the kinetic value down toward the thermodynamic value');
  ok(near(P.productRatioThermo(p.G1, p.G2, 313) / (1 + P.productRatioThermo(p.G1, p.G2, 313)), 0.128, 0.002), 'page claim: about 13 % 1,2 at equilibrium at 313 K');
  ok(near(P.productRatioAt(p, 195, 100), 11.4, 0.1) && near(P.productRatioAt(p, 195, 1e5), 0.105, 0.005), 'page claim: at 195 K the early ratio holds near 100 s, and by 1e5 s the second has taken over');
}
// span
section('span');
{
  const { I, Ts, dGr } = Q.CYCLE, sp = P.energeticSpan(I, Ts, dGr);
  ok(sp.span === 55 && sp.tdts === 1 && sp.tdi === 1, 'cycle: span 55 kJ/mol, TDTS = TS 2, TDI = I2 (TS 1 is the highest peak)');
  ok(rel(sp.tof, P.cycleTOF(I, Ts, dGr), 1e-9), `energetic-span TOF ${sp.tof.toFixed(3)} equals the exact steady-state TOF ${P.cycleTOF(I, Ts, dGr).toFixed(3)}`);
  let all = true, n = 0;
  for (const T of [250, 298.15, 400]) for (const t1 of [20, 50, 90]) for (const t2 of [-10, 30, 70]) for (const g of [-40, -80, -120]) {
    const I2 = [0, -20, -35], T2 = [t1, t2, -15], c = P.energeticSpan(I2, T2, g, T).tof, e = P.cycleTOF(I2, T2, g, T); n++;
    if (!rel(c, e, 1e-4)) all = false;
  }
  ok(all, `the energetic-span TOF matches the exact steady state (to 1e-4, limited by the stiff linear solve) in ${n} cycles at 250, 298 and 400 K`);
  ok(rel(P.energeticSpan([0], [60], -50).tof, P.eyringPrefactor(P.T0) * (1 - Math.exp(-50 / P.RT(P.T0))) * Math.exp(-60 / P.RT(P.T0)), 1e-12), 'one-step cycle: TOF = (kBT/h)(1 - e^(dGr/RT)) e^(-span/RT)');
  ok(near(sp.xTS.reduce((a, b) => a + b, 0), 1, 1e-9) && near(sp.xI.reduce((a, b) => a + b, 0), 1, 1e-9), 'degrees of rate control sum to 1');
  const hi = P.energeticSpan(I, [45, 40, -10], dGr); ok(hi.span > sp.span && hi.tof < sp.tof, 'raising the controlling TS lowers the TOF');
  const lo = P.energeticSpan(I, [45, 30, -10], dGr), up = P.energeticSpan(I, [45, 30, 25], dGr); ok(up.tdts === 2, 'raising TS 3 makes it the controlling one');
  const e = P.energeticSpan(F.ENZ.I, F.ENZ.Ts, F.ENZ.dGr); ok(e.span === 65 && e.tdts === 1, 'enzyme profile: span 65 kJ/mol, controlled by the chemical step');
}
section('format');
ok(P.fmtSci(6209312498751, 2) === '6.21 × 10^12' && P.texSci(0.000123, 2) === '1.23\\times10^{-4}' && P.texNum(12.3456, 3) === '12.3', 'number formats');
ok(P.fmtTime(36900) === '10.3 h' && P.fmtTime(2e-9) === '2.00 ns' && P.fmtTime(P.YEAR * 3) === '3.00 years', 'time formats');
ok(P.profile([{ x: 0, G: 0 }, { x: 0.5, G: 40 }, { x: 1, G: -10 }], 0.5) === 40 && P.profile([{ x: 0, G: 0 }, { x: 1, G: -10 }], 1) === -10, 'profile passes through its stationary points');

section('quiz');
{
  const quiz = Q.buildQuiz();
  ok(quiz.length === 5 && quiz.every(i => i.questions.length >= 1), 'five diagrams with questions');
  const ks = Q.THREE.map(c => P.eyringK(c.dGact)), Ks = Q.THREE.map(c => P.kFromDG(c.dG0));
  ok(quiz[0].questions[0].answer === ks.indexOf(Math.max(...ks)) && Q.THREE[quiz[0].questions[0].answer].name === 'C', 'Q1 fastest forward is C (lowest barrier, though uphill)');
  ok(quiz[0].questions[1].answer === Ks.indexOf(Math.max(...Ks)) && Q.THREE[quiz[0].questions[1].answer].name === 'B', 'Q1 largest K is B (lowest product)');
  ok(quiz[1].questions[0].answer === 0 && quiz[1].questions[1].answer === 1, 'Q2 kinetic P1 cold, thermodynamic P2 hot');
  ok(quiz[2].questions[0].answer === 1, 'Q3 a catalyst speeds both directions, K unchanged');
  ok(quiz[3].questions[0].answer === 1 && /TS 1\./.test(quiz[3].questions[0].why), 'Q4 TS 2 controls, the highest peak is TS 1');
  ok(quiz[4].questions[0].answer === 1 && /3\.8 % product/.test(quiz[4].questions[0].why), 'Q5 mostly reactant, 3.8 % product');
  ok(quiz.every(i => i.questions.every(q => q.answer >= 0 && q.answer < q.options.length && q.why.length > 40)), 'every answer index is valid and explained');
  ok(/\b1\.02 × 10\^7\b/.test(quiz[2].questions[0].why), 'Q3 explanation quotes the 1.02e7 speed-up');
}

section('figures');
{
  const bad = []; let calls = 0, cur = '';
  const mk = () => new Proxy({}, { get(t, k) {
    if (k === 'measureText') return s => ({ width: String(s).length * 6 });
    if (k in t) return t[k];
    return (...a) => { calls++; if (['moveTo', 'lineTo', 'arc', 'fillRect', 'strokeRect', 'rect', 'translate', 'fillText'].includes(k)) for (const v of a) if (typeof v === 'number' && !Number.isFinite(v)) bad.push(cur + ' ' + k + ' ' + a.slice(0, 4).join(',')); };
  }, set(t, k, v) { t[k] = v; return true; } });
  const sizes = [[320, 240], [480, 300], [900, 520]];
  const cases = {
    paintBall: [{ x: 0, showH: false }, { x: 0.5, showH: true }, { x: 1, showH: true }],
    paintLevels: [-40, -5.7, 0, 40].flatMap(dG0 => [200, 298, 450].map(T => ({ dG0, T }))),
    paintBowl: [-40, 0, 40].flatMap(dG0 => [-4, 0, 4].map(logQ => ({ dG0, T: 298, logQ }))),
    paintBarrier: [10, 70, 150].flatMap(B => [200, 450].map(T => ({ B, T }))),
    paintArrhenius: [10, 70, 150].map(B => ({ B, T: 298 })),
    paintOneStep: [{ dG0: -2.9, B: 500 }, { dG0: 8, B: 30 }, { dG0: -60, B: 5 }, { dG0: 40, B: 41 }],
    paintMap: [{ dG0: -2.9, B: 500 }, { dG0: 40, B: 41, presets: [{ name: 'a', dG0: 1, B: 20 }] }],
    paintTemp: [[-80, -200, 100], [20, 100, 298], [80, 200, 700], [0, 0, 400]].map(([dH, dS, T]) => ({ dH, dS, T })),
    paintTerms: [[-80, -200, 100], [20, 100, 298], [80, 200, 700], [0, 0, 400]].map(([dH, dS, T]) => ({ dH, dS, T })),
    paintCycle: [{ I: [0, -25, -50], Ts: [45, 30, -10], dGr: -80 }, { I: [0, -25, -50], Ts: [0, -20, -50], dGr: -80, marks: P.energeticSpan([0, -25, -50], [0, -20, -50], -80) }, { I: [0, -25, -50], Ts: [120, 120, 120], dGr: -80, marks: P.energeticSpan([0, -25, -50], [120, 120, 120], -80) }],
    paintCat: [{ mode: 'gen', lower: 0 }, { mode: 'gen', lower: 60 }, { mode: 'enz', lower: 0 }],
    paintHammond: [-80, -1, 0, 1, 80].map(dG => ({ dG, dGint: 40 })),
    paintTwoP: [{}, { st: { I: 0.2, P1: 0.5, P2: 0.3 } }],
    paintTwoPTime: [150, 195, 313, 450].flatMap(T => [-12, 0, 10].map(logt => ({ T, logt }))),
    paintColumns: [{ cols: [{ dG0: 13.8, B: 20, color: '#fff', name: 'a' }, { dG0: -30.5, B: 30, color: '#fff', name: 'b', extra: -52, ghost: true }], gmin: -62, gmax: 49, ops: ['+'] }],
  };
  for (const [name, list] of Object.entries(cases)) for (const [w, h] of sizes) for (const p of list) { cur = `${name} ${w}x${h} ${JSON.stringify(p).slice(0, 50)}`; F[name](mk(), w, h, p); }
  ok(!bad.length && calls > 5000, `${Object.keys(cases).length} painters at ${sizes.length} sizes: ${calls} canvas calls, no NaN or infinite coordinate` + (bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''));
}

section('page');
{
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]), dup = ids.filter((v, i) => ids.indexOf(v) !== i);
  ok(!dup.length, `no duplicate ids (${ids.length} ids)` + (dup.length ? ': ' + dup.join() : ''));
  const used = [...main.matchAll(/\$\('([A-Za-z0-9-]+)'\)/g)].map(m => m[1]), missing = [...new Set(used)].filter(i => !ids.includes(i));
  ok(!missing.length, `every id main.js looks up exists in index.html` + (missing.length ? ': ' + missing.join() : ''));
  const binds = [...main.matchAll(/(?:bind|seg)\('([A-Za-z0-9]+)'/g)].map(m => m[1]).filter(i => !ids.includes(i)); ok(!binds.length, 'every bound control exists' + (binds.length ? ': ' + binds.join() : ''));
  const head = html.slice(html.indexOf('<head>'), html.indexOf('<meta charset'));
  ok([...head.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]).join() === '../../lib/gpu-guard.js,../../lib/wishlist.js,../../lib/stats-beacon.js', 'head scripts: gpu-guard, wishlist, stats-beacon in order');
  ok(/\[hidden\]\{display:none!important\}/.test(css), '[hidden]{display:none!important} in style.css');
  ok(html.indexOf('style.css') < html.indexOf('sci.css') && /<meta name="viewport"[^>]*viewport-fit=cover/.test(html) && /<meta name="description" content="[^"]{60,}"/.test(html), 'stylesheet order, viewport, description');
  ok(/@media \(pointer:coarse\)\{[^@]*min-height:44px/.test(css) && /@media \(max-width:760px\)/.test(css), '44 px touch targets and the phone layout');
  ok(!/katex/i.test(html + main + css), 'no KaTeX');
  ok(/<script type="module" src="main\.js">/.test(html) && /import '\.\/saver\.js'/.test(main), 'module script and saver import');
  const sec = [...html.matchAll(/<section id="s-(\w+)">\s*<h2>(\d+) /g)].map(m => m[2]); ok(sec.join() === '1,2,3,4,5,6,7,8,9,10,11', 'eleven numbered sections');
  const refs = html.slice(html.indexOf('id="s-refs"')), lis = [...refs.matchAll(/<li>/g)].length;
  ok(/Eyring/.test(refs) && /Hammond/.test(refs) && /Kozuch/.test(refs) && /1935/.test(refs) && /1955/.test(refs) && /2011/.test(refs), 'sources: Eyring 1935, Hammond 1955, Kozuch and Shaik 2011');
  const body = html.replace(/<!--[\s\S]*?-->/g, '');
  ok(!/\b(19|20)\d\d\)?[,.]? *\d+[–-]\d+/.test(body.slice(0, body.indexOf('id="s-refs"'))), 'no citation volume and page outside the sources list');
  ok(html.includes('−2.9 kJ/mol') && html.includes('−30.5 kJ/mol') && html.includes('+13.8 kJ/mol') && html.includes('−16.7 kJ/mol'), 'quoted numbers: -2.9, -30.5, +13.8, -16.7 kJ/mol');
  ok(html.includes('6.2 × 10<sup>12</sup>') && P.eyringPrefactor(298).toExponential(1) === '6.2e+12', 'page quotes 6.2e12 per second at 298 K');
  ok(html.includes('1,2-adduct') && html.includes('1,4-adduct') && /kinetic product<\/b>/.test(html) && /thermodynamic product<\/b>/.test(html), 'HBr and 1,3-butadiene: 1,2 kinetic, 1,4 thermodynamic');
  ok(/1,2-adduct forms faster/.test(html) && /1,4-adduct has the more substituted double bond and is more stable/.test(html), 'page states 1,2 forms faster and 1,4 is more stable');
  ok(/illustrative/.test(html) && !/(?:^|[^a-z])wiki/i.test(html), 'illustrative energies are labelled');
  const files = readdirSync(HERE).filter(n => n.endsWith('.js') || n.endsWith('.mjs')).sort().join();
  ok(files === 'draw.js,figs.js,main.js,physics.js,quiz.js,saver.js,tests.mjs', 'the folder holds only the page files: ' + files);
}

const jreq = findReq('jsdom');
const texSeen = new Set([...html.matchAll(/data-tex="([^"]*)"/g)].map(m => m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"')));
section('boot');
if (!jreq) console.log('  skip jsdom not on NODE_PATH');
else {
  const { JSDOM } = jreq('jsdom');
  const dom = new JSDOM(html, { url: 'http://localhost/stella-nova/pages/free-energy-diagrams/index.html', pretendToBeVisual: true });
  const w = dom.window; let texts = 0, strokes = 0; const errors = [];
  const ctx = new Proxy({}, { get(t, k) { if (k === 'measureText') return s => ({ width: String(s).length * 6 }); if (k === 'fillText') return () => { texts++; }; if (k === 'stroke') return () => { strokes++; }; if (k in t) return t[k]; return () => {}; }, set(t, k, v) { t[k] = v; return true; } });
  w.HTMLCanvasElement.prototype.getContext = () => ctx;
  w.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 480, height: 300, right: 480, bottom: 300 });
  w.ResizeObserver = class { constructor(f) { this.f = f; } observe() {} disconnect() {} };
  w.MathJax = { tex2svgPromise: async tex => { texSeen.add(tex); const c = w.document.createElement('mjx-container'); c.innerHTML = '<svg></svg>'; return c; } };
  const raf = []; w.requestAnimationFrame = f => { raf.push(f); return raf.length; }; w.cancelAnimationFrame = () => {};
  for (const k of ['window', 'document', 'ResizeObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'HTMLElement', 'Event', 'MouseEvent', 'innerWidth', 'innerHeight', 'devicePixelRatio', 'addEventListener'])
    Object.defineProperty(globalThis, k, { value: k === 'window' ? w : (typeof w[k] === 'function' && k === 'addEventListener') ? w.addEventListener.bind(w) : w[k] ?? globalThis[k], configurable: true, writable: true });
  w.addEventListener('error', e => errors.push(e.message));
  const wait = ms => new Promise(res => setTimeout(res, ms));
  const pump = (n, t0 = performance.now(), dt = 40) => { for (let k = 0; k < n && raf.length; k++) { const f = raf.shift(); f(t0 + k * dt); } };
  try { await import('./main.js'); } catch (e) { errors.push(String(e) + (e.stack ? ' ' + e.stack.split('\n')[1] : '')); }
  await wait(120);
  ok(!errors.length, 'main.js boots' + (errors.length ? ': ' + errors.join('; ') : ''));
  pump(40);
  ok(texts > 100 && strokes > 100, `figures drew labels and strokes (${texts} texts, ${strokes} strokes)`);
  const doc = w.document;
  const slide = (id, v) => { const el = doc.getElementById(id); el.value = String(v); el.dispatchEvent(new w.Event('input', { bubbles: true })); };
  const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  try {
    const sl = { s1J: [0, 100], s2G: [-40, 0, 40], s2T: [200, 450], s2Q: [-4, 0, 4], s3B: [10, 70, 150], s3T: [200, 450], s4G: [-60, 40], s4B: [5, 520], s5T: [100, 700], s5H: [-80, 80], s5S: [-200, 0, 200], s6a: [0, 120], s6b: [-20, 120], s6c: [-50, 120], s7L: [0, 60], s8G: [-80, 0, 80], s9T: [150, 450], s9t: [-12, 0, 10], s10G: [0, 40], s10Q: [-6, 0] };
    for (const [id, vals] of Object.entries(sl)) for (const v of vals) { slide(id, v); pump(3); }
    await wait(150);
    ok(!errors.length, `every one of ${Object.keys(sl).length} sliders runs at its ends and middle` + (errors.length ? ': ' + errors.join('; ') : ''));
    for (const b of doc.querySelectorAll('.seg button')) { click(b); pump(2); }
    for (const id of ['s1H', 's4P', 's7M', 's10C']) ok(doc.querySelectorAll(`#${id} button.on`).length === 1, `${id} keeps exactly one button on`);
    for (const id of ['b1Kick', 'b1Reset', 'b3Reset', 'b6Reset']) click(doc.getElementById(id));
    slide('s2G', -5.7); slide('s2T', 298); await wait(150);
    ok(/K\}=10\b|K\}=10\.0|K\}=9\.9/.test(doc.getElementById('tex2a').dataset.tex || ''), 'section 2 readout at the default shows K = 10: ' + (doc.getElementById('tex2a').dataset.tex || '').slice(0, 120));
    slide('s3B', 70); slide('s3T', 298); await wait(150);
    ok(/6\.21\\times10\^\{12\}/.test(doc.getElementById('tex3a').dataset.tex || ''), 'section 3 readout shows k_B T / h = 6.21e12 at 298 K');
    doc.querySelector('#s4P button[data-p="diamond"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await wait(150);
    ok(doc.getElementById('s4G').value === '-2.9' && doc.getElementById('s4B').value === '500' && /age of the universe/.test(doc.getElementById('r4').textContent), 'diamond preset: -2.9 kJ/mol, 500, longer than the age of the universe');
    doc.querySelector('#s4P button[data-p="diamond"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await wait(150);
    ok(/K = 3\.22 > 1/.test(doc.getElementById('r4').textContent) && !/10\^/.test(doc.getElementById('r4').textContent.split('Kinetics')[0]), 'diamond preset #r4 reads K = 3.22 without 10^: ' + doc.getElementById('r4').textContent.slice(0, 50));
    slide('s4G', -60); slide('s4B', 30); await wait(150);
    ok(!/[{}]/.test(doc.getElementById('r4').textContent) && /3\.\d+ × 10\^10/.test(doc.getElementById('r4').textContent), '#r4 readout at dG0 = -60 has no braces: ' + doc.getElementById('r4').textContent.slice(0, 60));
    doc.getElementById('s6a').value = 45; doc.getElementById('s6b').value = 30; doc.getElementById('s6c').value = -10; slide('s6b', 30); await wait(150);
    ok(/TDTS: TS 2\. TDI: I2\. Highest peak: TS 1 \(not/.test(doc.getElementById('r6').textContent), 'section 6 readout: TDTS is TS 2 and the highest peak is TS 1: ' + doc.getElementById('r6').textContent.slice(0, 80));
    slide('s8G', -60); await wait(150);
    ok(/early|exergonic/.test(doc.getElementById('r8').textContent) && /0\.31/.test(doc.getElementById('tex8').dataset.tex), 'Hammond readout at dG = -60: x = 0.3125 and the top slides toward the reactant');
    slide('s9T', 195); slide('s9t', -3); await wait(150);
    ok(/Kinetic control/.test(doc.getElementById('r9').textContent), 'section 9 at 195 K and 1 ms: kinetic control');
    slide('s9T', 400); slide('s9t', 3); await wait(150);
    ok(/Thermodynamic control/.test(doc.getElementById('r9').textContent), 'section 9 at 400 K and 1000 s: thermodynamic control');
    const cards = doc.querySelectorAll('.qcard'); ok(cards.length === 5, 'five quiz cards');
    const qs = doc.querySelectorAll('.qopts'); ok(qs.length === 7, 'seven quiz questions');
    const quiz = Q.buildQuiz(); let qi = 0;
    for (const it of quiz) for (const q of it.questions) { click(qs[qi].children[q.answer]); qi++; }
    ok(/Score: 7 of 7/.test(doc.getElementById('qScore').textContent) && doc.querySelectorAll('.why:not([hidden])').length === 7, 'clicking every right answer scores 7 of 7 and shows 7 explanations');
    click(doc.querySelector('.qopts button'));
    ok(/Score: 7 of 7/.test(doc.getElementById('qScore').textContent), 'a second click on an answered question does not change the score');
  } catch (e) { ok(false, 'controls: ' + e + (e.stack ? ' ' + e.stack.split('\n')[1] : '')); }
  try {
    const run = seedv => {
      const labels = [], dur = [];
      const res = w.snSaver.enter({ seed: seedv, calm: 0.5, label: l => { labels.push(l); const d = w.snSaver.debug(); if (l && d) dur.push(d.dur); } });
      ok(res && res.canvas && doc.getElementById('fedSaver') === res.canvas && res.warmupMs >= 0, `saver enter returns its canvas in the document (seed ${seedv})`);
      raf.length = 0; w.snSaver.exit(); const res2 = w.snSaver.enter({ seed: seedv, calm: 0.5, label: l => { labels.push(l); const d = w.snSaver.debug(); if (l && d) dur.push(d.dur); } });
      const t0 = performance.now(); let order = null;
      for (let k = 0; k < 1500 && raf.length; k++) { const f = raf.shift(); f(t0 + k * 100); if (!order && w.snSaver.debug()) order = w.snSaver.debug().order; }
      const shots = labels.filter(l => l && l.title), titles = [...new Set(shots.map(l => l.title))];
      for (const l of labels) if (l && l.tex) l.tex.forEach(t => texSeen.add(t));
      w.snSaver.exit(); return { labels, shots, titles, order, dur };
    };
    const a = run(7);
    ok(a.titles.length >= 5 && a.titles.length <= 7, `saver cut ${a.titles.length} different shots in 150 s of frames`);
    ok(a.dur.length > 0 && a.dur.every(d => d >= 5000 && d <= 12000), `shot lengths are 5 to 12 s (${Math.min(...a.dur)} to ${Math.max(...a.dur)} ms)`);
    ok(a.shots.every(l => Array.isArray(l.tex) && l.tex.length >= 1 && l.title && l.sub && Array.isArray(l.params)), 'every label has title, sub, TeX and params');
    ok(a.labels[a.labels.length - 1] === null && !doc.getElementById('fedSaver'), 'saver exit clears the label and removes the canvas');
    const b = run(8); ok(b.order !== a.order, 'the shuffle differs for another seed');
  } catch (e) { ok(false, 'saver: ' + e + (e.stack ? ' ' + e.stack.split('\n')[1] : '')); }
}

section('mathjax');
const mreq = findReq('mathjax-full/js/mathjax.js');
if (!mreq) console.log('  skip mathjax-full not on NODE_PATH');
else {
  const { mathjax } = mreq('mathjax-full/js/mathjax.js');
  const { TeX } = mreq('mathjax-full/js/input/tex.js');
  const { SVG } = mreq('mathjax-full/js/output/svg.js');
  const { liteAdaptor } = mreq('mathjax-full/js/adaptors/liteAdaptor.js');
  const { RegisterHTMLHandler } = mreq('mathjax-full/js/handlers/html.js');
  RegisterHTMLHandler(liteAdaptor());
  mreq('mathjax-full/js/input/tex/AllPackages.js');
  const mdoc = mathjax.document('', { InputJax: new TeX({ packages: ['base', 'ams', 'html', 'color', 'noundefined'], formatError: (j, err) => { throw err; } }), OutputJax: new SVG({ fontCache: 'none' }) });
  const bad = [];
  for (const t of texSeen) {
    try { const s = mdoc.adaptor.outerHTML(mdoc.convert(t, { display: true })); if (/data-mjx-error|merror|fill="red"/.test(s)) throw new Error('error node'); }
    catch (e) { bad.push(t.slice(0, 80) + ' -> ' + e.message); }
  }
  ok(!bad.length && texSeen.size > 25, `${texSeen.size} TeX strings (static and generated) typeset with MathJax 3.2.2` + (bad.length ? ':\n       ' + bad.join('\n       ') : ''));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
