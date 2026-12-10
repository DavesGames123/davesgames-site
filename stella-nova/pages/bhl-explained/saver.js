// ============================================================================
//  HOW BERKELEY HUMANOID LITE WORKS  ·  saver.js — the screensaver hook (2D canvas)
// ----------------------------------------------------------------------------
//  Sets window.snSaver = { enter(opts), exit() } (lib/screensaver.js protocol) and
//  draws the page's own figures full-viewport as vectors. Four shots, a seeded bag
//  (each kind once, then reshuffled, never the same kind twice in a row):
//    cycloid  the reducer turning while the pin count steps up (ratio = N-1)
//    cost     the Table III bars growing, US and China
//    clocks   the three clocks, the window zooming in from 1 s
//    obs      the observation vector boxes filling, biped then humanoid
//  Shots are clipped to the clear band of the label plate (lib/saver-clear.js).
//  GREP MAP  KINDS · makePlan · bandRect · drawShot · plateOf · window.snSaver
// ============================================================================
import { COST, ELEC, OBS } from './data.js';
import { geom, discProfile, placed, pinCentres, discPose, ratio, lobes, obsLayout, ticks } from './logic.js';

const hasDOM = typeof document !== 'undefined';
export const DUR = [5, 12];
export const KINDS = {
  cycloid: { dur: [9, 12], view: [600, 360] },
  cost: { dur: [7, 10], view: [600, 420] },
  clocks: { dur: [8, 11], view: [600, 300] },
  obs: { dur: [7, 10], view: [600, 300] },
};
export const KIND_NAMES = Object.keys(KINDS);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

export function makePlan(seed, n = 40) {
  const r = rng(seed), out = []; let bag = [];
  while (out.length < n) {
    if (!bag.length) {
      bag = KIND_NAMES.slice();
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
      const last = out.length ? out[out.length - 1].kind : null;
      if (bag.length > 1 && bag[bag.length - 1] === last) [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
    }
    const kind = bag.pop(), K = KINDS[kind];
    out.push({ kind, dur: clamp(+(K.dur[0] + r() * (K.dur[1] - K.dur[0])).toFixed(2), DUR[0], DUR[1]), seed: 1 + Math.floor(r() * 99999) });
  }
  return out;
}
export function bandRect(W, H, band) {
  const t = band ? band.t : H * 0.14, b = band ? band.b : H * 0.14, cw = band && band.w ? Math.min(W, band.w) : W;
  return { x: (W - cw) / 2 + 10, y: t + 6, w: cw - 20, h: Math.max(H * 0.3, H - t - b - 12) };
}

const C = { bg: '#07080d', us: '#62c4ff', cn: '#ff9a62', good: '#86dc7c', gold: '#ffd666', ink: '#eef3fb', dim: '#8394ae', edge: 'rgba(150,200,255,.25)', m1: '#62c4ff', m2: '#ff9a62', m3: '#86dc7c', m4: '#e889dc', m5: '#ffd666', m6: '#a8a4ff' };
const text = (g, s, x, y, col = C.dim, px = 16, align = 'left', w = 400) => { g.fillStyle = col; g.font = `${w} ${px}px Inter, system-ui, sans-serif`; g.textAlign = align; g.fillText(s, x, y); };

function drawCycloid(g, shot, u, t) {
  const N = 8 + Math.min(12, Math.floor(u * 4) * 3), ge = geom(N), prof = drawCycloid.cache[N] || (drawCycloid.cache[N] = discProfile(ge, 80 * N));
  const theta = t * 1.2, pose = discPose(ge, theta), s = 1.25;
  g.save(); g.translate(300, 170); g.scale(s, -s);
  g.fillStyle = C.us; for (const [x, y] of pinCentres(ge)) { g.beginPath(); g.arc(x, y, ge.rp, 0, 6.2832); g.fill(); }
  const P = placed(ge, prof, theta);
  g.beginPath(); P.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
  g.fillStyle = 'rgba(255,154,98,.22)'; g.fill(); g.strokeStyle = C.cn; g.lineWidth = 1.6; g.stroke();
  g.beginPath(); g.moveTo(0, 0); g.lineTo(pose.cx, pose.cy); g.strokeStyle = C.gold; g.lineWidth = 2.5; g.stroke();
  g.restore();
  text(g, `${N} pins, ${lobes(N)} lobes: ratio ${ratio(N)} to 1`, 300, 24, C.ink, 20, 'center', 600);
  text(g, `input ${(theta / 6.2832).toFixed(1)} turns, output ${(-theta / 6.2832 / (N - 1) * 360).toFixed(1)} degrees (reversed)`, 300, 352, C.dim, 15, 'center');
  return [300, 170];
}
drawCycloid.cache = {};

function drawCost(g, shot, u) {
  const rows = COST.rows.concat([['Total', COST.total[0], COST.total[1]]]), e = ease(u / 0.6), X0 = 190, wmax = 330;
  text(g, 'Table III: the cost of building one, in US dollars', 300, 20, C.ink, 18, 'center', 600);
  rows.forEach((r, i) => {
    const y = 40 + i * 28;
    text(g, r[0], X0 - 8, y + 18, i === rows.length - 1 ? C.ink : C.dim, 13, 'right');
    [[1, C.us], [2, C.cn]].forEach(([k, col], j) => {
      const w = Math.max(2, wmax * r[k] / COST.total[0] * e);
      g.fillStyle = col; g.fillRect(X0, y + 3 + j * 11, w, 9);
      text(g, '$' + Math.round(r[k] * e), X0 + w + 5, y + 12 + j * 11, C.ink, 10);
    });
  });
  return [300, 210];
}
function drawClocks(g, shot, u) {
  const W = Math.pow(10, -2.4 * ease(u)), rows = [['policy', ELEC.policyHz.v, C.m5], ['CAN', ELEC.commHz.v, C.m1], ['physics', ELEC.physicsHz.v, C.m3]];
  text(g, `three clocks, window ${W >= 0.995 ? '1 s' : (W * 1000).toFixed(W < 0.01 ? 1 : 0) + ' ms'}`, 300, 22, C.ink, 18, 'center', 600);
  rows.forEach(([n, hz, col], i) => {
    const y = 50 + i * 80, T = ticks(hz, 0, W), px = 440 / (T.length || 1);
    text(g, `${n} ${hz} Hz`, 110, y + 36, C.dim, 14, 'right');
    g.strokeStyle = C.edge; g.strokeRect(120, y, 440, 64); g.fillStyle = col;
    if (px < 3) { g.globalAlpha = 0.5; g.fillRect(120, y + 3, 440, 58); g.globalAlpha = 1; } else for (const t of T) g.fillRect(120 + 440 * t / W - 1, y + 3, 2, 58);
  });
  return [340, 150];
}
function drawObs(g, shot, u) {
  const key = u < 0.5 ? 'biped' : 'humanoid', V = OBS.variants[key], segs = obsLayout(V.joints), per = 25, bw = 20, gap = 2;
  const filled = Math.floor(V.obs * ease((u < 0.5 ? u : u - 0.5) / 0.35));
  text(g, `${V.label}: ${V.obs} numbers in, ${V.joints} out`, 300, 24, C.ink, 20, 'center', 600);
  let k = 0;
  segs.forEach(s => {
    for (let j = 0; j < s.n; j++, k++) { g.globalAlpha = k < filled ? 0.9 : 0.12; g.fillStyle = C[s.cls]; g.fillRect(20 + (k % per) * (bw + gap), 56 + Math.floor(k / per) * 26, bw, 20); }
  });
  g.globalAlpha = 1;
  segs.forEach((s, i) => { g.fillStyle = C[s.cls]; g.fillRect(24, 150 + i * 22, 10, 10); text(g, `${s.label} · ${s.n}`, 42, 160 + i * 22, C.dim, 13); });
  return [300, 150];
}
export function drawShot(g, shot, u, t, rect) {
  const [vw, vh] = KINDS[shot.kind].view, fit = Math.min(rect.w / vw, rect.h / vh) * 0.94, z = 1 + 0.12 * ease(u);
  g.save(); g.beginPath(); g.rect(rect.x, rect.y, rect.w, rect.h); g.clip();
  g.translate(rect.x + rect.w / 2, rect.y + rect.h / 2); g.scale(fit * z, fit * z); g.translate(-vw / 2, -vh / 2);
  const fn = { cycloid: drawCycloid, cost: drawCost, clocks: drawClocks, obs: drawObs }[shot.kind];
  fn(g, shot, u, t); g.restore();
}
const SUBS = {
  cycloid: 'A cycloidal reducer: one lobe fewer than pins, so the ratio is the lobe count.',
  cost: 'Table III: the parts list, with US and China suppliers.',
  clocks: 'The policy at 25 Hz, the CAN bus at 250 Hz, the physics at 2 kHz.',
  obs: 'What the walking policy sees: 45 numbers for the biped, 75 for the humanoid.',
};
export function plateOf(shot) {
  return { title: 'How Berkeley Humanoid Lite works', sub: SUBS[shot.kind], params: [{ name: 'height', value: '0.8 m' }, { name: 'mass', value: '16 kg' }, { name: 'joints', value: '22' }], lines: ['Chi et al., UC Berkeley, RSS 2025, arXiv:2504.17249 · figures drawn by this site'] };
}

if (hasDOM && typeof window !== 'undefined') {
  let S = null;
  const HIDE = 'body>*:not(.bhx-saver){display:none!important}html,body{overflow:hidden!important;cursor:none}.bhx-saver{position:fixed;inset:0;width:100vw;height:100vh;display:block;z-index:100;background:#07080d}';
  const nextShot = now => { const shot = S.plan[S.i++ % S.plan.length]; S.shot = shot; S.t0 = now; try { S.label(plateOf(shot)); } catch (e) { /* no shell */ } };
  const frame = now => {
    if (!S) return;
    S.raf = requestAnimationFrame(frame);
    if (S.bandFn && now - S.bandAt > 300) { S.bandAt = now; try { S.band = S.bandFn(innerHeight); } catch (e) { S.band = null; } }
    const c = S.canvas, dpr = Math.min(2, devicePixelRatio || 1), cw = Math.round(innerWidth * dpr), ch = Math.round(innerHeight * dpr);
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    const g = c.getContext('2d'), shot = S.shot, t = (now - S.t0) / 1000, u = clamp(t / shot.dur, 0, 1);
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = C.bg; g.fillRect(0, 0, cw, ch);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawShot(g, shot, u, t, bandRect(innerWidth, innerHeight, S.band));
    const FADE = 0.6, a = t < FADE ? 1 - t / FADE : t > shot.dur - FADE ? (t - (shot.dur - FADE)) / FADE : 0;
    if (a > 0) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = Math.min(1, a); g.fillStyle = C.bg; g.fillRect(0, 0, cw, ch); g.globalAlpha = 1; }
    if (t >= shot.dur) nextShot(now);
  };
  window.snSaver = {
    enter(o = {}) {
      if (S) this.exit();
      const st = document.createElement('style'); st.textContent = HIDE; document.head.appendChild(st);
      const canvas = document.createElement('canvas'); canvas.className = 'bhx-saver'; canvas.setAttribute('aria-hidden', 'true');
      document.body.appendChild(canvas);
      const seed = (o.seed >>> 0) || ((Math.random() * 2 ** 32) >>> 0);
      S = { canvas, st, plan: makePlan(seed), i: 0, shot: null, t0: 0, raf: 0, band: null, bandFn: null, bandAt: 0, scrollX: window.scrollX, scrollY: window.scrollY, label: typeof o.label === 'function' ? o.label : () => {} };
      import('../../lib/saver-clear.js').then(m => { if (S) S.bandFn = m.plateBand; }).catch(() => { /* no band */ });
      nextShot(performance.now());
      S.raf = requestAnimationFrame(frame);
      return { canvas, warmupMs: 300 };
    },
    exit() {
      if (!S) return;
      const R = S; S = null; cancelAnimationFrame(R.raf);
      try { R.label(null); } catch (e) { /* the shell is gone */ }
      R.canvas.remove(); R.st.remove(); window.scrollTo(R.scrollX, R.scrollY);
    },
    debug: () => (S && S.shot ? { kind: S.shot.kind, dur: S.shot.dur, plan: S.plan.slice(0, 8).map(s => s.kind) } : null),
  };
}
