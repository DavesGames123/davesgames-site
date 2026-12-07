// ============================================================================
//  HOW PHONEBOT WORKS  ·  saver.js — the screensaver hook (a 2D canvas)
// ----------------------------------------------------------------------------
//  The figures of this page are SVG; the shell needs a canvas. This module sets
//  window.snSaver = { enter(opts), exit() } and draws saver versions of the
//  page's own figures on a full-viewport 2D canvas, every frame, as vectors
//  (the SVG is not rasterised). The maths is logic.js (torqueLimit, curve,
//  scaledServo, servoTorque, mirror, rng) and the numbers are data.js.
//
//  Six shots, a seeded bag (each kind once, shuffled again when empty, never
//  the same kind twice in a row), each 6 to 12 s, with a slow push-in that is
//  clipped to the clear band of the label plate (plateBand from
//  lib/saver-clear.js, so nothing is drawn under the plate text):
//    robotLegs   the robot schematic: joints light up in turn, right leg
//                top to bottom, then left leg, then the torso
//    robotPairs  the same schematic: mirrored pairs (J1 and J7, ...) together
//    servoSweep  the torque limit against speed, the limit sweeping along it
//    servoFamily the nominal curve, then randomised servos added one by one
//    mirrorFlip  a collected pose and its mirrored copy, flipping left/right
//    mirrorBars  the symmetry errors without and with mirroring, growing
//
//  enter({ calm, seconds, caption, seed, label }) -> { canvas, warmupMs }
//      hides the article (a style on body children), saves window.scrollY,
//      puts the canvas in the document.
//  exit()  stops the loop, removes the canvas and the style, restores the
//      scroll position. Nothing else of the page is touched.
//
//  GREP MAP
//    export const KINDS ........... the six shots
//    export function makePlan ..... seeded bag
//    export function bandRect ..... the clear rectangle in canvas px
//    export function viewFor ...... fit and push-in of a shot in the rectangle
//    export const POS ............. joint layout (same numbers as main.js bodyFig)
//    function drawRobot / drawServo / drawMirror / drawBars   the figures
//    window.snSaver ............... the browser hook
// ============================================================================
import { JOINTS, SERVO, RESULTS } from './data.js';
import { rng, torqueLimit, servoTorque, scaledServo, curve, mirror } from './logic.js';

const hasDOM = typeof document !== 'undefined';
export const DUR = [5, 12];
export const KINDS = {
  robotLegs: { dur: [10, 12], view: [420, 470] },
  robotPairs: { dur: [8, 10], view: [420, 470] },
  servoSweep: { dur: [7, 10], view: [600, 330] },
  servoFamily: { dur: [8, 11], view: [600, 330] },
  mirrorFlip: { dur: [9, 12], view: [580, 300] },
  mirrorBars: { dur: [6, 8], view: [560, 330] },
};
export const KIND_NAMES = Object.keys(KINDS);
// joint layout of the robot figure: the same numbers as main.js bodyFig (tests.mjs compares them)
export const POS = {
  J13: [210, 128],
  J1: [172, 238], J2: [172, 262], J3: [172, 286], J4: [172, 352], J5: [172, 418], J6: [172, 440],
  J7: [248, 238], J8: [248, 262], J9: [248, 286], J10: [248, 352], J11: [248, 418], J12: [248, 440],
};
const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const lerp = (a, b, s) => a + (b - a) * s;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function makePlan(seed, n = 60) {
  const r = rng((seed >>> 0) || 1), out = [];
  let bag = [];
  while (out.length < n) {
    if (!bag.length) {
      bag = KIND_NAMES.slice();
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
      const last = out.length ? out[out.length - 1].kind : null;
      if (bag.length > 1 && bag[bag.length - 1] === last) [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
    }
    const kind = bag.pop(), K = KINDS[kind];
    out.push({ kind, dur: clamp(+(K.dur[0] + r() * (K.dur[1] - K.dur[0])).toFixed(2), DUR[0], DUR[1]), seed: 1 + Math.floor(r() * 99999), dir: r() < 0.5 ? -1 : 1, zoom: +(1.12 + r() * 0.22).toFixed(3) });
  }
  return out;
}

// The clear rectangle of the canvas (CSS px): between the top and the bottom text of the plate.
export function bandRect(W, H, band) {
  const t = band ? band.t : H * 0.14, b = band ? band.b : H * 0.14, cw = band && band.w ? Math.min(W, band.w) : W;
  return { x: (W - cw) / 2 + 10, y: t + 6, w: cw - 20, h: Math.max(H * 0.3, H - t - b - 12) };
}
// Fit the shot's view box in the rectangle, then push in: scale, and the box point at the rectangle centre.
export function viewFor(shot, u, rect, focus) {
  const [vw, vh] = KINDS[shot.kind].view, fit = Math.min(rect.w / vw, rect.h / vh) * 0.94, e = ease(u);
  const z = lerp(1, shot.zoom, e), c = [vw / 2 + (focus[0] - vw / 2) * 0.6 * e, vh / 2 + (focus[1] - vh / 2) * 0.6 * e];
  return { s: fit * z, cx: c[0], cy: c[1], fit, z };
}
// does the whole box fit in the rectangle at the start of the shot (u = 0)
export function fitsAtStart(shot, rect) { const [vw, vh] = KINDS[shot.kind].view, v = viewFor(shot, 0, rect, [vw / 2, vh / 2]); return vw * v.s <= rect.w + 1e-6 && vh * v.s <= rect.h + 1e-6; }

// ---- colours and text -----------------------------------------------------------------------------
const C = { bg: '#07080d', body: '#131b2b', edge: '#44526b', blue: '#96c8ff', good: '#86dc7c', bad: '#ff9a62', gold: '#f2c76b', ink: '#eef3fb', dim: '#8394ae', grid: 'rgba(150,200,255,.16)' };
const font = (g, px, w = 400) => { g.font = `${w} ${px}px 'Inter', system-ui, sans-serif`; };
const text = (g, s, x, y, col = C.dim, px = 16, align = 'left', w = 400) => { g.fillStyle = col; font(g, px, w); g.textAlign = align; g.fillText(s, x, y); };

// ---- the robot ----------------------------------------------------------------------------------------
export function jointOrder(kind) {
  const ids = JOINTS.map(j => j.id);
  if (kind === 'robotLegs') return ids.slice(0, 6).concat(ids.slice(6, 12), ['J13']).map(j => [j]);
  const out = []; for (let i = 0; i < 6; i++) out.push([ids[i], ids[i + 6]]);
  out.push(['J13']); return out;
}
function drawRobot(g, shot, u) {
  g.lineWidth = 2; g.strokeStyle = C.edge; g.fillStyle = C.body;
  const box = (x, y, w, h, r) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fill(); g.stroke(); };
  box(150, 14, 120, 92, 12); box(150, 140, 120, 82, 8);
  text(g, 'smartphone', 210, 60, C.blue, 17, 'center', 500); text(g, 'camera, IMU, compute', 210, 82, C.dim, 13, 'center');
  text(g, 'trunk: small computer,', 210, 178, C.dim, 13, 'center'); text(g, 'battery', 210, 195, C.dim, 13, 'center');
  for (const x of [172, 248]) { box(x - 9, 226, 18, 70, 6); box(x - 8, 296, 16, 62, 6); box(x - 8, 358, 16, 62, 6); box(x - 26, 446, 52, 12, 5); }
  text(g, 'robot right', 60, 300, C.dim, 13, 'center'); text(g, 'robot left', 360, 300, C.dim, 13, 'center');
  const order = jointOrder(shot.kind), k = Math.min(order.length - 1, Math.floor(u * order.length)), f = u * order.length - k;
  const lit = new Set(order[k]);
  const seen = new Set(order.slice(0, k).flat());
  for (const j of JOINTS) {
    const [x, y] = POS[j.id], on = lit.has(j.id), ring = on ? Math.sin(Math.PI * clamp(f, 0, 1)) : 0;
    if (on) { g.strokeStyle = `rgba(242,199,107,${0.2 + 0.6 * ring})`; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 10 + 12 * f, 0, 6.2832); g.stroke(); }
    g.beginPath(); g.arc(x, y, on ? 12 : 9, 0, 6.2832); g.fillStyle = on ? C.gold : seen.has(j.id) ? '#4f8f66' : '#2f4a73'; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = on ? '#fff' : C.edge; g.stroke();
    text(g, j.id, x + (x < 210 ? -18 : 18), y + 5, on ? C.gold : C.dim, on ? 15 : 12, x < 210 ? 'right' : 'left', on ? 600 : 400);
  }
  const j = JOINTS.find(q => q.id === order[k][0]);
  text(g, order[k].length > 1 ? `${order[k][0]} and ${order[k][1]}: a mirrored pair` : `${j.id} ${j.name}`, 210, 488, C.ink, 17, 'center', 500);
  text(g, `range ${j.range[0]} to ${j.range[1]} degrees · one XL430 servo each`, 210, 508, C.dim, 13, 'center');
  return POS[order[k][0]];
}

// ---- the servo ----------------------------------------------------------------------------------------
const SV = { L: 70, R: 570, T: 36, B: 262, SMAX: 6.6, TMAX: 1.6 };
const sx = s => SV.L + (SV.R - SV.L) * s / SV.SMAX, sy = t => SV.B - (SV.B - SV.T) * t / SV.TMAX;
function servoAxes(g) {
  g.lineWidth = 1; g.strokeStyle = C.grid;
  for (let t = 0; t <= 1.5; t += 0.5) { g.beginPath(); g.moveTo(SV.L, sy(t)); g.lineTo(SV.R, sy(t)); g.stroke(); text(g, t.toFixed(1), SV.L - 8, sy(t) + 5, C.dim, 14, 'right'); }
  for (let s = 0; s <= 6; s++) text(g, String(s), sx(s), SV.B + 20, C.dim, 14, 'center');
  text(g, 'joint speed (rad/s)', (SV.L + SV.R) / 2, SV.B + 44, C.dim, 15, 'center'); text(g, 'torque, N m', 6, 22, C.dim, 15);
  g.strokeStyle = C.bad; g.setLineDash([6, 5]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(SV.L, sy(SERVO.tauBrake)); g.lineTo(SV.R, sy(SERVO.tauBrake)); g.stroke(); g.setLineDash([]);
  text(g, 'braking limit 1.4', SV.R, sy(SERVO.tauBrake) - 7, C.bad, 14, 'right');
}
function poly(g, p, col, w, alpha = 1) {
  g.globalAlpha = alpha; g.strokeStyle = col; g.lineWidth = w; g.beginPath();
  curve(p).forEach(([s, t], i) => (i ? g.lineTo(sx(s), sy(t)) : g.moveTo(sx(s), sy(t)))); g.stroke(); g.globalAlpha = 1;
}
function drawServo(g, shot, u, t) {
  servoAxes(g);
  const cv = curve(SERVO);
  if (shot.kind === 'servoSweep') {
    g.fillStyle = 'rgba(134,220,124,.10)'; g.beginPath(); g.moveTo(sx(0), sy(0)); for (const [s, q] of cv) g.lineTo(sx(s), sy(q)); g.lineTo(sx(cv[cv.length - 1][0]), sy(0)); g.fill();
    poly(g, SERVO, C.good, 3.5);
    const ph = u * 2, s = SERVO.speedMax * 1.08 * (ph <= 1 ? ease(ph) : 1 - ease(ph - 1));
    const lim = s > SERVO.speedMax ? 0 : torqueLimit(s), r = servoTorque(0.3, s);
    g.strokeStyle = 'rgba(242,199,107,.5)'; g.setLineDash([4, 4]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(sx(s), sy(0)); g.lineTo(sx(s), sy(TMAXC(r.req))); g.stroke(); g.setLineDash([]);
    g.beginPath(); g.arc(sx(s), sy(TMAXC(r.req)), 6, 0, 6.2832); g.strokeStyle = C.bad; g.lineWidth = 2; g.stroke();
    g.beginPath(); g.arc(sx(s), sy(lim), 8, 0, 6.2832); g.fillStyle = C.gold; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke();
    text(g, `${s.toFixed(1)} rad/s`, sx(s), SV.B - 8, C.gold, 15, s < 4.6 ? 'left' : 'right', 600);
    text(g, `limit ${lim.toFixed(2)} N m`, sx(s) + (s < 4.6 ? 14 : -14), sy(lim) - 12, C.ink, 16, s < 4.6 ? 'left' : 'right', 600);
    text(g, 'a plain motor would ask for ' + TMAXC(r.req).toFixed(2) + ' N m', SV.L + 10, SV.T - 12, C.bad, 14);
    return [sx(s), sy(lim)];
  }
  poly(g, SERVO, C.good, 3.5);
  const n = Math.min(14, Math.floor(u * 15 / 0.85) + 1), r = rng(shot.seed);
  for (let i = 0; i < n; i++) poly(g, scaledServo(r), C.blue, 1.8, i === n - 1 ? 0.8 : 0.4);
  text(g, `${n} random servos (gain 0.7 to 1.3, torque 0.75 to 1.1, speed 0.9 to 1.1)`, SV.L + 6, SV.T - 12, C.blue, 14);
  text(g, 'nominal servo', sx(2.4), sy(SERVO.tauMax) + 24, C.good, 15, 'left', 600);
  return [sx(3.5), sy(0.6)];
}
const TMAXC = x => Math.min(SV.TMAX, Math.abs(x));

// ---- the mirror -------------------------------------------------------------------------------------------
export function poseOf(seed) {
  const r = rng(seed);
  return Array.from({ length: 13 }, (_, i) => Math.round((r() * 2 - 1) * (i === 12 ? 30 : 60) * (i < 6 ? 1 : 0.4)));
}
function drawMirror(g, shot, u, t) {
  const cyc = 3.2, k = Math.floor(t / cyc), f = ease(((t % cyc) - 0.9) / 1.3), q = poseOf(shot.seed + k * 7), m = mirror(q);
  const W = 540 / 13, mid = 100, names = JOINTS.map(j => j.id);
  g.strokeStyle = C.grid; g.lineWidth = 1;
  for (const y of [mid, mid + 130]) { g.beginPath(); g.moveTo(20, y); g.lineTo(560, y); g.stroke(); }
  text(g, 'collected pose, degrees', 24, 22, C.ink, 16, 'left', 500); text(g, f < 0.5 ? 'mirrored copy: swap the legs, flip every sign' : 'mirrored copy', 24, 152, C.good, 16, 'left', 500);
  text(g, 'robot right leg', 24 + 3 * W - 4, 280, C.dim, 13, 'center'); text(g, 'robot left leg', 24 + 9 * W - 4, 280, C.dim, 13, 'center');
  const bars = (v, y0, col) => v.forEach((a, i) => {
    const h = a / 90 * 62;
    g.fillStyle = col; g.fillRect(24 + i * W, h >= 0 ? y0 - h : y0, W - 8, Math.max(1, Math.abs(h)));
    text(g, names[i], 24 + i * W + (W - 8) / 2, y0 + 78, C.dim, 12, 'center');
  });
  bars(q, mid, C.bad);
  // the copy flips in: each bar glides from the original value to the mirrored one
  bars(m.map((a, i) => lerp(q[i], a, f)), mid + 130, C.good);
  return [24 + (f < 0.5 ? 3 : 9) * W, mid + 70];
}
function drawBars(g, shot, u) {
  const e = ease(u / 0.7);
  text(g, 'what mirroring does to the walking policy (paper, Sec. VI-A)', 20, 22, C.ink, 17, 'left', 500);
  RESULTS.forEach((r, i) => {
    const y = 56 + i * 96, max = r.without;
    text(g, r.label, 20, y, C.dim, 15);
    [['without mirroring', r.without, C.bad], ['with mirroring', r.with, C.good]].forEach(([l, v, col], j) => {
      const yy = y + 12 + j * 30, w = 330 * v / max * e;
      g.fillStyle = col; g.fillRect(170, yy, Math.max(2, w), 22);
      text(g, l, 160, yy + 16, C.dim, 14, 'right'); text(g, String(+(v * e).toFixed(3)), 176 + Math.max(2, w), yy + 17, C.ink, 15, 'left', 600);
    });
  });
  return [280, 150];
}

// ---- the scene --------------------------------------------------------------------------------------------
export function drawShot(g, shot, u, t, rect) {
  const [vw, vh] = KINDS[shot.kind].view, ctr = [vw / 2, vh / 2];
  const f = shot.focus || (shot.focus = ctr.slice()), v = viewFor(shot, u, rect, f);
  g.save(); g.beginPath(); g.rect(rect.x, rect.y, rect.w, rect.h); g.clip();
  g.translate(rect.x + rect.w / 2, rect.y + rect.h / 2); g.scale(v.s, v.s); g.translate(-v.cx, -v.cy);
  const want = figure(g, shot, u, t) || ctr;
  g.restore();
  f[0] += (want[0] - f[0]) * 0.06; f[1] += (want[1] - f[1]) * 0.06;     // the focus glides, it never jumps
  return v;
}
function figure(g, shot, u, t) {
  if (shot.kind.startsWith('robot')) return drawRobot(g, shot, u);
  if (shot.kind.startsWith('servo')) return drawServo(g, shot, u, t);
  return shot.kind === 'mirrorFlip' ? drawMirror(g, shot, u, t) : drawBars(g, shot, u);
}

const SUBS = {
  robotLegs: 'The 13 joints of PhoneBot, one servo each: right leg, left leg, then the torso yaw.',
  robotPairs: 'Mirrored pairs of joints: J1 with J7, J2 with J8, and so on down the legs.',
  servoSweep: 'The servo model: the torque it can push with is flat, then falls as the joint speeds up.',
  servoFamily: 'Each training run draws a different servo: gain, torque and speed scaled at random.',
  mirrorFlip: 'Mirror augmentation: swap the legs, flip every angle, and a walk becomes its mirror image.',
  mirrorBars: 'With mirroring, the left and right legs act almost alike: far smaller asymmetry.',
};
export function plateOf(shot) {
  return { title: 'How PhoneBot works', sub: SUBS[shot.kind], params: [{ name: 'joints', value: '13' }, { name: 'mass', value: '1.8 kg' }, { name: 'servo', value: 'XL430' }], lines: ['Hou, Wang, Koh and Hong, UCLA RoMeLa, arXiv:2610.08737 · figures drawn by this site'] };
}

// ---- the browser hook ------------------------------------------------------------------------------------
if (hasDOM && typeof window !== 'undefined') {
  let S = null;
  const HIDE = 'body>*:not(.pbx-saver){display:none!important}html,body{overflow:hidden!important;cursor:none}.pbx-saver{position:fixed;inset:0;width:100vw;height:100vh;display:block;z-index:100;background:#07080d}';
  const nextShot = now => {
    const shot = S.plan[S.i++ % S.plan.length];
    shot.focus = null; S.shot = shot; S.t0 = now; try { S.label(plateOf(shot)); } catch (e) { /* no shell */ }
  };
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
      const canvas = document.createElement('canvas'); canvas.className = 'pbx-saver'; canvas.setAttribute('aria-hidden', 'true');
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
      const R = S; S = null;
      cancelAnimationFrame(R.raf);
      try { R.label(null); } catch (e) { /* the shell is gone */ }
      R.canvas.remove(); R.st.remove();
      window.scrollTo(R.scrollX, R.scrollY);       // the article is back: put the reader where they were
    },
    debug: () => (S && S.shot ? { kind: S.shot.kind, dur: S.shot.dur, plan: S.plan.slice(0, 12).map(s => s.kind) } : null),
  };
}
