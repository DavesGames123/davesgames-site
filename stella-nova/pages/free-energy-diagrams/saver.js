// ============================================================================
//  FREE ENERGY DIAGRAMS  ·  saver.js  (the screensaver director, window.snSaver)
// ----------------------------------------------------------------------------
//  Protocol: lib/screensaver.js. enter(opts) { calm, seed, label } hides the
//  page, makes a 2D canvas in the document (#fedSaver) and returns
//  { canvas, warmupMs }. exit() removes everything. debug() gives the state.
//
//  A seeded shuffle of SHOTS, 5 to 12 s each, drawn by the painters of figs.js
//  in the clear band of the shell plate (plateBand, lib/saver-clear.js):
//    levels    the product level slides, K and the mixture follow
//    barrier   the barrier rises and the Boltzmann tail thins
//    hammond   the transition state leans as the reaction gets more downhill
//    control   a time sweep from the kinetic to the thermodynamic product
//    temp      T sweeps, the entropy term takes over from the enthalpy term
//    cat       a catalyst lowers the barrier, K stays
//    cycle     the energetic span of a three-step cycle
//  GREP MAP   grep -n 'function nextShot'   grep -n 'function frame'   grep -n 'window.snSaver'
// ============================================================================
import * as P from './physics.js';
import * as F from './figs.js';

const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp01 = v => Math.max(0, Math.min(1, v));
export const KINDS = ['levels', 'barrier', 'hammond', 'control', 'temp', 'cat', 'cycle'];
let S = null;

function shuffle(a, r) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function buildShots(r) { return shuffle(KINDS, r).concat(shuffle(KINDS, r)); }

function nextShot(now = performance.now()) {
  const kind = S.shots[S.i++ % S.shots.length], r = S.rng, shot = { kind, t0: now, dur: 1000 * (5 + 5 * S.calm + r() * 2), a: r(), b: r() };
  const lab = o => S.label(o);
  if (kind === 'levels') lab({ title: 'Where the reaction ends up', sub: 'Lower the product level and K grows tenfold for every 5.7 kJ/mol.', tex: ['\\Delta G^{\\circ}=-RT\\ln K'], params: [{ name: 'T', value: '298 K' }] });
  else if (kind === 'barrier') lab({ title: 'The hill sets the speed', sub: 'Fewer molecules reach the top of a higher barrier.', tex: ['k=\\frac{k_B T}{h}\\,e^{-\\Delta G^{\\ddagger}/RT}'], params: [{ name: 'T', value: '298 K' }] });
  else if (kind === 'hammond') lab({ title: 'The Hammond postulate', sub: 'A more downhill reaction has an earlier transition state.', tex: ['x^{\\ddagger}=\\frac12+\\frac{\\Delta G}{8\\,\\Delta G^{\\ddagger}_{0}}'], params: [{ name: 'ΔG‡₀', value: '40 kJ/mol' }] });
  else if (kind === 'control') { shot.T = r() < 0.5 ? 195 : 400; lab({ title: 'Kinetic or thermodynamic control', sub: 'First the faster product, later the more stable one.', tex: ['\\frac{[\\mathrm{P_1}]}{[\\mathrm{P_2}]}=\\frac{k_1}{k_2}\\ \\to\\ e^{-(G_1-G_2)/RT}'], params: [{ name: 'T', value: shot.T + ' K' }] }); }
  else if (kind === 'temp') lab({ title: 'Temperature and the two halves of ΔG', sub: 'Entropy takes over as it gets hot.', tex: ['\\Delta G=\\Delta H-T\\Delta S'], params: [{ name: 'ΔH', value: '+20 kJ/mol' }, { name: 'ΔS', value: '+100 J/(mol K)' }] });
  else if (kind === 'cat') lab({ title: 'A catalyst lowers the hill', sub: 'Both directions speed up. K does not change.', tex: ['\\frac{k_{\\mathrm{cat}}}{k_{\\mathrm{plain}}}=e^{\\Delta\\Delta G^{\\ddagger}/RT}'], params: [{ name: 'lowered', value: '40 kJ/mol' }] });
  else lab({ title: 'The energetic span', sub: 'The highest peak is not always the one that sets the pace.', tex: ['\\delta E_{ij}=T_i-I_j+\\begin{cases}0 & i\\ge j\\\\ \\Delta G_r & i<j\\end{cases}'], params: [] });
  S.shot = shot;
}
function band() {
  const W = innerWidth, H = innerHeight, b = S.band;
  const t = b ? b.t : H * 0.18, bot = b ? b.b : H * 0.18, cw = b && b.w ? Math.min(W, b.w) : W;
  return { x: (W - cw) / 2 + 12, y: t + 6, w: cw - 24, h: Math.max(140, H - t - bot - 12) };
}
function drawShot(g, R, shot, u) {
  const w = R.w, h = R.h, e = ease(u);
  g.save(); g.translate(R.x, R.y);
  if (shot.kind === 'levels') F.paintLevels(g, w, h, { dG0: 30 - 70 * e, T: P.T0 });
  else if (shot.kind === 'barrier') F.paintBarrier(g, w, h, { B: 30 + 80 * e, T: P.T0 });
  else if (shot.kind === 'hammond') F.paintHammond(g, w, h, { dG: -70 + 140 * e, dGint: 40 });
  else if (shot.kind === 'control') F.paintTwoPTime(g, w, h, { T: shot.T, logt: -12 + 22 * e });
  else if (shot.kind === 'temp') F.paintTerms(g, w, h, { dH: 20, dS: 100, T: 100 + 600 * e });
  else if (shot.kind === 'cat') F.paintCat(g, w, h, { mode: 'gen', lower: 60 * e });
  else F.paintCycle(g, w, h, { I: [0, -25, -50], Ts: [45 + 40 * (1 - e), 30 + 50 * e, -10], dGr: -80, marks: P.energeticSpan([0, -25, -50], [45 + 40 * (1 - e), 30 + 50 * e, -10], -80) });
  g.restore();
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
  drawShot(g, R, shot, u);
  g.restore();
  const FADE = 600, a = el < FADE ? 1 - el / FADE : el > shot.dur - FADE ? (el - (shot.dur - FADE)) / FADE : 0;
  if (a > 0) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = Math.min(1, a); g.fillStyle = '#07080d'; g.fillRect(0, 0, cw, ch); g.globalAlpha = 1; }
  if (el >= shot.dur) nextShot(now);
}

window.snSaver = {
  enter(o = {}) {
    if (S) this.exit();
    const st = document.createElement('style');
    st.textContent = '.topbar,#doc{display:none!important}html,body{cursor:none;overflow:hidden}#fedSaver{position:fixed;inset:0;width:100vw;height:100vh;display:block;z-index:100;background:#07080d}';
    document.head.append(st);
    const canvas = document.createElement('canvas'); canvas.id = 'fedSaver'; document.body.append(canvas);
    const rr = P.rng((o.seed >>> 0) || ((Date.now() & 0xffffff) + 1));
    S = { calm: Math.max(0, Math.min(1, o.calm ?? 0.7)), rng: rr, shots: buildShots(rr), i: 0, canvas, style: st,
      label: typeof o.label === 'function' ? o.label : () => {}, band: null, bandFn: null, bandAt: 0, shot: null };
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
  debug() { return S && S.shot ? { kind: S.shot.kind, dur: Math.round(S.shot.dur), order: S.shots.join(' ') } : null; },
};
