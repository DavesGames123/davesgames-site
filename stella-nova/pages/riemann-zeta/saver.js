// ============================================================================
//  RIEMANN ZETA  ·  saver.js  (the screensaver director, window.snSaver)
// ----------------------------------------------------------------------------
//  Protocol: lib/screensaver.js. enter(opts) { calm, seed, label } hides the
//  page, makes a 2D canvas in the document (#rzSaver) and returns
//  { canvas, warmupMs }. exit() removes everything. debug() gives the state.
//
//  The director plays a seeded shuffle of SHOTS, a new order and new
//  parameters each run, drawn by the painters of draw.js:
//    curve    the critical line mapped by ζ draws itself and flashes at each zero
//    z        Hardy's Z(t) scrolls along the line, zeros and Gram points marked
//    map      a drift across the domain colouring (rendered a few ms per frame)
//    walk     the series as a walk of vectors while t sweeps
//    psi      the prime staircase rebuilt as zeros are added
//    sym      s, 1−s and the conjugates move together
//  A shot lasts 5 to 12 s, fades through black, and fills the clear band of the
//  shell plate (plateBand, lib/saver-clear.js). label() gets TeX only.
//
//  GREP MAP
//    grep -n 'function buildShots'   the shot list      grep -n 'function frame'  the loop
//    grep -n 'function nextShot'     plate payloads     grep -n 'window.snSaver'  the hook
// ============================================================================
import * as E from './engine.js';
import * as D from './draw.js';

const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const KINDS = ['curve', 'z', 'map', 'walk', 'psi', 'sym'];
let S = null;

function shuffle(a, r) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function buildShots(r) { return shuffle(KINDS, r).concat(shuffle(KINDS, r)); }
const psiTable = n => { const a = new Float64Array(n + 1); for (const p of E.primesUpTo(n)) for (let q = p; q <= n; q *= p) a[q] += Math.log(p); for (let i = 1; i <= n; i++) a[i] += a[i - 1]; return a; };

function nextShot(now = performance.now()) {
  const kind = S.shots[S.i++ % S.shots.length], r = S.rng, shot = { kind, t0: now, dur: 1000 * (5 + 5 * S.calm + r() * 2) };
  const lab = o => S.label(o);
  if (kind === 'curve') {
    shot.sigma = r() < 0.7 ? 0.5 : 0.35 + r() * 0.5; shot.T = Math.round(45 + r() * 45); shot.xy = D.lineImage(shot.sigma, 0, shot.T, 24);
    lab({ title: 'The critical line under ζ', sub: 'The curve passes through 0 each time t reaches a zero.', tex: ['t\\longmapsto\\zeta\\bigl(\\sigma+it\\bigr)'], params: [{ name: 'σ', value: shot.sigma.toFixed(2) }, { name: 't up to', value: String(shot.T) }] });
  } else if (kind === 'z') {
    shot.t0z = 8 + r() * 120; shot.speed = 5 + r() * 4; shot.W = 40;
    lab({ title: 'Hardy’s Z function', sub: 'A real function whose zeros are the zeros of ζ on the critical line.', tex: ['Z(t)=e^{i\\theta(t)}\\zeta\\bigl(\\tfrac12+it\\bigr)'], params: [{ name: 'window', value: '40' }] });
  } else if (kind === 'map') {
    shot.cx = 0.5 + (r() - 0.5) * 3; shot.cy = 6 + r() * 50; shot.span = 18 + r() * 8; shot.dir = r() < 0.5 ? 1 : -1; shot.img = null; shot.gen = null; shot.row = 0;
    lab({ title: 'ζ on the complex plane', sub: 'Hue is the argument of ζ(s), brightness its size. The dots are zeros.', tex: ['w=\\zeta(s),\\qquad \\arg w\\mapsto\\text{hue}'], params: [{ name: 'height', value: String(Math.round(shot.cy)) }] });
  } else if (kind === 'walk') {
    shot.s = 1.15 + r() * 0.9; shot.t1 = 4 + r() * 6; shot.t2 = shot.t1 + 8 + r() * 12; shot.N = 220;
    lab({ title: 'The series as a walk', sub: 'Each term n^−s is a step of length n^−σ turned by −t ln n.', tex: ['\\zeta(s)=\\sum_{n\\ge1}n^{-s}=\\prod_{p}\\frac{1}{1-p^{-s}}'], params: [{ name: 'σ', value: shot.s.toFixed(2) }] });
  } else if (kind === 'psi') {
    shot.X = 50 + Math.round(r() * 60); shot.mode = r() < 0.5 ? 'psi' : 'dev';
    lab({ title: 'Primes from the zeros', sub: 'The staircase of prime powers, rebuilt from waves, one zero at a time.', tex: ['\\psi(x)=x-\\sum_{\\rho}\\frac{x^{\\rho}}{\\rho}-\\ln 2\\pi-\\tfrac12\\ln\\bigl(1-x^{-2}\\bigr)'], params: [{ name: 'x up to', value: String(shot.X) }] });
  } else {
    shot.a = -0.3 + r() * 1.4; shot.b = 3 + r() * 8; shot.b2 = shot.b + 4 + r() * 8;
    lab({ title: 'The functional equation', sub: 'ζ(s) and ζ(1 − s) are tied by the factor χ(s); zeros come in mirror sets.', tex: ['\\zeta(s)=\\chi(s)\\,\\zeta(1-s)'], params: [] });
  }
  S.shot = shot;
}
function band() {
  const W = innerWidth, H = innerHeight, b = S.band;
  const t = b ? b.t : H * 0.18, bot = b ? b.b : H * 0.18, cw = b && b.w ? Math.min(W, b.w) : W;
  return { x: (W - cw) / 2 + 12, y: t + 6, w: cw - 24, h: Math.max(140, H - t - bot - 12) };
}
function drawShot(g, R, shot, u, now) {
  const zs = S.zeros;
  if (shot.kind === 'curve') {
    const n = shot.xy.length / 2 - 1, upto = Math.floor(n * ease(u * 1.15)); let mx = 0;
    for (let i = 0; i <= upto; i++) { const v = Math.hypot(shot.xy[2 * i], shot.xy[2 * i + 1]); if (isFinite(v)) mx = Math.max(mx, v); }
    const tc = shot.T * ease(u * 1.15), hit = Math.abs(shot.sigma - 0.5) < 0.005 && zs.some(z => Math.abs(z - tc) < 0.35);
    D.drawCurve(g, R, { curve: shot.xy, frac: Math.max(0.01, ease(u * 1.15)), sigma: shot.sigma, half: Math.max(1.6, mx * 1.12), zerosHit: hit, thick: 2.4 });
  } else if (shot.kind === 'z') {
    const t0 = shot.t0z + shot.speed * (now - shot.t0) / 1000, t1 = t0 + shot.W;
    D.drawZ(g, R, { t0, t1, zeros: zs, grams: gramList(t0, t1), showTheta: u > 0.5 });
  } else if (shot.kind === 'map') {
    renderMap(shot, R);
    if (shot.img) {
      const ppu = (R.w / shot.span) * (1 + 0.25 * ease(u)), vcx = shot.cx + shot.dir * (u - 0.5) * 2;
      const k = ppu / shot.ppuImg, dw = shot.pw * k, dh = shot.ph * k;
      g.imageSmoothingEnabled = true;
      g.drawImage(shot.img, R.x + R.w / 2 + (shot.cx - vcx) * ppu - dw / 2, R.y + R.h / 2 - dh / 2, dw, dh);
      D.drawMapOverlay(g, R, { cx: vcx, cy: shot.cy, ppu }, { zeros: zs, labels: false, strip: true });
    }
  } else if (shot.kind === 'walk') {
    const t = shot.t1 + (shot.t2 - shot.t1) * ease(u), N = Math.max(2, Math.round(shot.N * ease(Math.min(1, u * 2))));
    D.drawWalk(g, R, { pts: E.walkSums(shot.s, t, N, false), target: E.zeta(shot.s, t) });
  } else if (shot.kind === 'psi') {
    if (!shot.table) shot.table = psiTable(shot.X);
    D.drawPsi(g, R, { X: shot.X, K: Math.round(Math.min(zs.length, 100 * ease(u * 1.1))), zeros: zs, mode: shot.mode, psiAt: shot.table });
  } else {
    const k = ease(u), b = shot.b + (shot.b2 - shot.b) * k;
    D.drawSym(g, R, { s: [shot.a + 0.3 * Math.sin(u * 5), b], zeros: zs });
  }
}
const GC = new Map();
function gramList(t0, t1) {
  const out = [], n0 = Math.max(-1, Math.ceil(E.theta(Math.max(t0, 7)) / Math.PI)), n1 = Math.floor(E.theta(t1) / Math.PI);
  for (let n = n0; n <= n1 && out.length < 40; n++) { if (!GC.has(n)) GC.set(n, E.gram(n)); out.push({ n, t: GC.get(n) }); }
  return out;
}
// the domain colouring for the map shot, a few ms per frame into an offscreen canvas
function renderMap(shot, R) {
  if (shot.done) return;
  if (!shot.gen) {
    shot.ppuImg = 14; shot.pw = 400; shot.ph = Math.round(shot.pw * Math.max(0.55, Math.min(1.9, R.h / R.w)));
    shot.img = document.createElement('canvas'); shot.img.width = shot.pw; shot.img.height = shot.ph;
    shot.gen = E.renderRows({ cx: shot.cx, cy: shot.cy, scale: 1 / shot.ppuImg, w: shot.pw, h: shot.ph, rows: 4 });
  }
  const t0 = performance.now(), c = shot.img.getContext('2d');
  while (performance.now() - t0 < 8) {
    const r = shot.gen.next();
    if (r.done) { shot.done = true; break; }
    if (typeof ImageData === 'function') c.putImageData(new ImageData(r.value.data, shot.pw, r.value.y1 - r.value.y0), 0, r.value.y0);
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
const clamp01 = v => Math.max(0, Math.min(1, v));

window.snSaver = {
  enter(o = {}) {
    if (S) this.exit();
    const st = document.createElement('style');
    st.textContent = '.topbar,#doc{display:none!important}html,body{cursor:none;overflow:hidden}#rzSaver{position:fixed;inset:0;width:100vw;height:100vh;display:block;z-index:100;background:#07080d}';
    document.head.append(st);
    const canvas = document.createElement('canvas'); canvas.id = 'rzSaver'; document.body.append(canvas);
    const rr = E.rng((o.seed >>> 0) || ((Date.now() & 0xffffff) + 1));
    S = { calm: Math.max(0, Math.min(1, o.calm ?? 0.7)), rng: rr, shots: buildShots(rr), i: 0, canvas, style: st, zeros: E.zeros(150),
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
