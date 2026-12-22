// ============================================================================
//  TYPEWRITER MECHANISM  ·  saver.js — the screensaver hook: the machine types by itself
// ----------------------------------------------------------------------------
//  This module sets window.snSaver = { enter, exit, debug, cut } (the protocol
//  is in lib/screensaver.js). main.js imports it and exposes window.twApp.
//
//  enter({ calm, seconds, caption, seed }) -> { canvas, warmupMs }
//      Calls twApp.saver(true): the page chrome is hidden, the canvas fills the
//      viewport, the visitor's machine, paper, camera and toggles are saved,
//      and a fresh Machine takes over. The canvas is the page's own #view.
//  exit()      twApp.saver(false): everything is put back exactly as it was.
//  debug()     the director state.   cut(kind)  cuts now, kind optional.
//
//  The director types a seeded phrase through the REAL Machine of mechanism.js
//  with machine.keyDown(), so each key lever, typebar, ribbon lift, escapement
//  step and carriage return moves as when a visitor types. There is no sound
//  (main.js mutes the click and the bell while the saver runs).
//
//  SHOTS (a seeded shuffle of all six, a new order each run, 6 to 12 s each;
//  the same shot never comes twice in a row)
//    wide ..... three-quarter view of the whole machine, a slow drift
//    basket ... the type basket and the print point, close
//    bar ...... ONE typebar only, slow motion: the camera follows one stroke
//               from the key to the platen
//    escape ... the escapement close-up, body see-through, the carriage steps
//    return ... a long line, then Enter: the carriage return
//    body ..... the see-through body, the whole machine
//  The paper is cleared between shots when it is full (page 18 lines or a
//  phrase that would pass the margin), so the bell zone never locks the bars.
//  plateBand(h) from lib/saver-clear.js gives the clear band of the label
//  plate; the camera backs off to fit the subject in it and setViewOffset
//  centres it there. fitDistance() sizes from the real aspect, so 16:9 and
//  9:16 frames both hold the subject.
//
//  The pure parts have no DOM and run in node (tests.mjs).
//
//  GREP MAP
//    export function rng .............. seeded random
//    export const PHRASES ............. neutral lines, letters and . , ; ' -
//    export function typeSchedule ..... phrase -> key times (machine seconds)
//    export function makePlan ......... the seeded shot list
//    export function aimOf ............ where the camera looks, per shot kind
//    export function fitDistance ...... camera distance for a clear band + aspect
//    export function cameraPose ....... camera position and look-at from az/el
//    export function startSaver ....... the director: tick, cut, typing
//    window.snSaver ................... the browser hook
// ============================================================================
import { KEYS, KEY_BY_CODE, Machine, T, MAXCOL, MAXLINE } from './mechanism.js';

const hasDOM = typeof document !== 'undefined';
export const DUR = [6, 12];
export const KINDS = ['wide', 'basket', 'bar', 'escape', 'return', 'body'];
export const FOV = 32;
export const SLOW = 0.18;               // machine speed of the one-typebar shot
export const LEAD = 0.5, TAIL = 0.9;    // machine seconds before the first key and after the last
export const GAP = [0.11, 0.8];         // human key gaps (machine s): fast typist to a pause
export const FULL_LINE = 18;            // clear the paper when it reaches this line

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (r, a) => a[Math.floor(r() * a.length) % a.length];
const shuffle = (r, a) => { const o = a.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };

// neutral lines of my own or in the public domain; every character is on the machine
export const PHRASES = [
  'Dear Sir, the parcel came safely.', 'Call me Ishmael.', 'The pen is mightier than the sword.', 'A stitch in time saves nine.',
  'It was a bright cold day in April.', 'Morning mist lay over the harbour.', 'Fortune favours the bold.', 'Pack my box with five dozen jugs.',
  'How vexingly quick daft zebras jump.', 'The quick brown fox jumps over the lazy dog.', 'Type slowly and watch the bars.', 'Rain fell on the quiet town.',
  'All is well that ends well.', 'We start again at nine.', 'Please send the report on Monday.', 'The carriage runs to the right.',
  'Small things, done well, last.', 'Every key moves a bar.', 'Truth is stranger than fiction.', 'Slow hands make steady lines.',
];
export const SHORT_WORDS = ['the', 'bar', 'key', 'type', 'ink', 'ribbon', 'line', 'page', 'bell', 'slug', 'gear', 'cam'];

// character -> { code, shift } on this machine, or null
const CH = {};
KEYS.forEach(k => { CH[k.lo] = { code: k.code, shift: false }; if (!CH[k.hi]) CH[k.hi] = { code: k.code, shift: true }; });
export function charKey(ch) {
  if (ch === ' ') return { code: 'Space', shift: false };
  if (ch === '\n') return { code: 'Enter', shift: false };
  return CH[ch] || null;
}

// A phrase -> [{ t, code, shift, ch }]: t is when the key goes down (machine
// seconds). The gap is a human rhythm: a base gap that changes by shot (pace),
// a jitter, a slower first letter of a word, now and then a short pause.
// opts: { pace (base gap, s), enter (end with Enter), lead }
export function typeSchedule(text, r, { pace = 0.19, enter = false, lead = LEAD } = {}) {
  const out = []; let t = lead, prev = null;
  const chars = [...text];
  chars.forEach((ch, i) => {
    const k = charKey(ch); if (!k) return;
    if (prev !== null) {
      let g = pace * (0.78 + 0.5 * r());
      if (prev === ' ') g += 0.04 + 0.06 * r();
      if (r() < 0.04) g += 0.25 + 0.25 * r();
      t += Math.min(GAP[1], Math.max(GAP[0], g));
    }
    out.push({ t: +t.toFixed(3), code: k.code, shift: k.shift && i === 0, ch }); prev = ch;
  });
  if (enter && out.length) { t += 0.4 + 0.15 * r(); out.push({ t: +t.toFixed(3), code: 'Enter', shift: false, ch: '\n' }); }
  return out;
}
export const scheduleEnd = s => (s.length ? s[s.length - 1].t : 0);

// a phrase that fits `room` machine seconds, or the longest word list that does
function fitPhrase(r, pool, room, opts) {
  const order = shuffle(r, pool), tl = opts.tail ?? TAIL;
  const seeds = order.map(p => [p, r()]);
  for (const [p, q] of seeds) {
    const s = typeSchedule(p, rng(Math.floor(q * 4294967296)), opts);
    if (scheduleEnd(s) + tl <= room) return { text: p, keys: s };
  }
  // cut the first phrase down to whole words
  const words = order[0].split(' ');
  while (words.length > 1) {
    words.pop();
    const text = words.join(' ') + '.', s = typeSchedule(text, rng(7), opts);
    if (scheduleEnd(s) + tl <= room) return { text, keys: s };
  }
  const w = 'ink', s = typeSchedule(w, rng(3), opts);
  return { text: w, keys: s };
}

// ── the seeded plan: a shuffled bag of the six kinds, again and again. The
//    first kind of a new bag is never the last kind of the old one.
export function makePlan(seed, n = 60) {
  const r = rng(seed), out = [];
  let last = null;
  while (out.length < n) {
    let bag = shuffle(r, KINDS);
    if (bag[0] === last) { const j = 1 + Math.floor(r() * (bag.length - 1)); [bag[0], bag[j]] = [bag[j], bag[0]]; }
    for (const kind of bag) {
      const dir = r() < 0.5 ? -1 : 1;
      const base = { kind, dir, el: 0, az0: 0, drift: 0, speed: 1, zoom: 1, ghost: false, iso: false };
      let want = DUR[0] + r() * (DUR[1] - DUR[0]), pace = 0.17 + 0.07 * r(), enter = false, pool = PHRASES, opts = {};
      if (kind === 'wide') { base.az0 = dir * (14 + r() * 26); base.el = 24 + r() * 8; base.drift = -dir * (10 + r() * 8); enter = r() < 0.4; }
      else if (kind === 'basket') { base.az0 = dir * (12 + r() * 24); base.el = 24 + r() * 10; base.drift = -dir * (6 + r() * 6); base.zoom = 1; }
      else if (kind === 'bar') { base.az0 = dir * (68 + r() * 26); base.el = 8 + r() * 10; base.drift = dir * (4 + r() * 4); base.speed = SLOW; base.iso = true; pace = 0.34 + 0.06 * r(); pool = SHORT_WORDS; opts = { lead: 0.25, tail: 0.45 }; }
      else if (kind === 'escape') { base.az0 = 180 + dir * (8 + r() * 24); base.el = 38 + r() * 12; base.drift = dir * (6 + r() * 6); base.ghost = true; pace = 0.2 + 0.05 * r(); }
      else if (kind === 'return') { base.az0 = dir * (14 + r() * 20); base.el = 26 + r() * 8; base.drift = -dir * (6 + r() * 6); enter = true; want = Math.max(want, 9); pace = 0.13 + 0.04 * r(); pool = PHRASES.filter(p => p.length >= 28); }
      else { base.az0 = dir * (26 + r() * 24); base.el = 18 + r() * 8; base.drift = -dir * (10 + r() * 8); base.ghost = true; enter = r() < 0.3; }
      const room = want * base.speed;
      const ph = fitPhrase(r, pool, room, { ...opts, pace, enter });
      let dur = Math.max(want, (scheduleEnd(ph.keys) + (opts.tail ?? TAIL)) / base.speed);
      dur = +Math.min(DUR[1], Math.max(DUR[0], dur)).toFixed(2);
      out.push({ ...base, dur, text: ph.text, keys: ph.keys, enter, seed: 1 + Math.floor(r() * 999998) });
      last = kind;
      if (out.length >= n) break;
    }
  }
  return out;
}

// ── framing: pure maths --------------------------------------------------------
const sm = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;
// live = { carX (world x of the carriage), keyX (x of the key last pressed or 0), u (0..1 stroke progress key -> platen) }
export function aimOf(kind, live = {}) {
  const carX = live.carX ?? 95, kx = live.keyX ?? 0, u = live.u ?? 0.5;
  switch (kind) {
    case 'basket': return { c: { x: kx * 0.25, y: -40, z: 20 }, r: 150 };
    case 'bar': { const e = sm(u); return { c: { x: kx * 0.4, y: lerp(-110, -30, e), z: lerp(130, 0, e) }, r: 130 }; }
    case 'escape': return { c: { x: 0, y: -28, z: -70 }, r: 95 };
    case 'return': return { c: { x: carX * 0.4 - 30, y: 10, z: -20 }, r: 240 };
    case 'body': return { c: { x: 0, y: -75, z: 30 }, r: 300 };
    default: return { c: { x: 0, y: -70, z: 35 }, r: 295 };   // wide
  }
}
// camera distance so a sphere of radius r fits the clear band (px) and the width.
// h, w: canvas CSS px; clear: band height (px); aspect w / h
export function fitDistance(r, fovDeg, w, h, clear) {
  const tn = Math.tan(fovDeg * Math.PI / 360);
  const fv = Math.min(1, Math.max(0.3, clear / h)) * 0.92;     // fraction of the height the sphere may take
  const fh = 0.92;                                              // and of the width
  const f = Math.min(fv, fh * (w / h));                         // the tighter of the two, as a fraction of the half-height
  const k = r / (f * tn);                                       // the sphere edge is at tan = r / sqrt(d^2 - r^2); set that to f * tn
  return Math.sqrt(r * r + k * k);
}
// the clear band of the plate -> { clear, dy }; dy is the view offset (px) that centres the subject in it
export function bandFrame(h, band) {
  if (!band || !(h > 0)) return { clear: h, dy: 0 };
  const t = Math.max(0, band.t), b = Math.max(0, band.b);
  return { clear: Math.max(h * 0.3, h - t - b), dy: (b - t) / 2 };
}
export function cameraPose(aim, azDeg, elDeg, dist) {
  const a = azDeg * Math.PI / 180, e = elDeg * Math.PI / 180;
  return { x: aim.c.x + dist * Math.sin(a) * Math.cos(e), y: aim.c.y + dist * Math.sin(e), z: aim.c.z + dist * Math.cos(a) * Math.cos(e) };
}

// ── the director ---------------------------------------------------------------
// env = { machine() -> Machine, setMachine(m), clearPaper(), setIsolate(code|null),
//         setGhost(on), setSpeed(v), carriageX(), setCamera({ pos, target, dy }), size() -> { w, h } }
export function startSaver(env, o = {}) {
  const seed = (o.seed >>> 0) || ((Math.random() * 2 ** 32) >>> 0);
  const plan = makePlan(seed, 90);
  let n = 0, shot = null, t = 0, tm = 0, ki = 0, alive = true, band = null, bandT = 0, bandFn = null, held = [];
  let keyX = 0, pressT = -9, follow = null, resets = 0;
  const cam = { az: 0, el: 0, dist: 0 };
  if (hasDOM) import('../../lib/saver-clear.js').then(m => { bandFn = m.plateBand; }).catch(() => { /* no band */ });

  function fresh() { env.setMachine(new Machine()); env.clearPaper(); resets++; }
  function cut(kind) {
    if (!alive) return;
    let s = null;
    if (kind) { const i = plan.findIndex((x, j) => j >= n && x.kind === kind); s = i >= 0 ? plan[i] : null; if (i >= 0) n = i; }
    shot = s || plan[n % plan.length]; n++; t = 0; tm = 0; ki = 0; pressT = -9; follow = null;
    for (const [code] of held) env.machine().keyUp(code);
    held = [];
    const M = env.machine(), len = shot.keys.length;
    if (M.line >= FULL_LINE || M.col + len > MAXCOL - 8 || M.line >= MAXLINE - 1) fresh();
    env.setIsolate(null); env.setGhost(shot.ghost); env.setSpeed(shot.speed);
    keyX = 0;
  }
  function typeDue() {
    const M = env.machine();
    // release held keys
    for (let i = held.length - 1; i >= 0; i--) if (tm >= held[i][1]) { M.keyUp(held[i][0]); held.splice(i, 1); }
    while (ki < shot.keys.length) {
      const k = shot.keys[ki];
      if (k.shift && tm < k.t - 0.1) break;
      if (k.shift && !held.some(h => h[0] === 'ShiftLeft')) { M.keyDown('ShiftLeft', M.mt); held.push(['ShiftLeft', k.t + 0.12]); }
      if (tm < k.t) break;
      ki++;
      M.keyDown(k.code, M.mt); held.push([k.code, tm + 0.09]);
      const kk = KEY_BY_CODE[k.code];
      if (kk) { keyX = kk.x; if (shot.iso) env.setIsolate(k.code); }
      pressT = tm;
    }
  }
  function tick(dt) {
    if (!alive || !shot) return;
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    const { w, h } = env.size();
    if (bandFn && (bandT += dt) > 0.5) { bandT = 0; try { band = bandFn(h); } catch (e) { band = null; } }
    t += dt; tm += dt * shot.speed;
    typeDue();
    const M = env.machine();
    // stroke progress of the key last pressed, for the follow shot
    const u = Math.min(1, Math.max(0, (tm - pressT) / (T.TP * 1.25)));
    const live = { carX: env.carriageX(), keyX, u: pressT < 0 ? 0.4 : u };
    let want = aimOf(shot.kind, live);
    if (!follow) follow = { c: { ...want.c }, r: want.r };
    const k = 1 - Math.exp(-dt / (shot.kind === 'bar' ? 0.35 : 0.5));
    for (const a of ['x', 'y', 'z']) follow.c[a] += (want.c[a] - follow.c[a]) * k;
    follow.r += (want.r - follow.r) * k;
    const bf = bandFrame(h, band), s = Math.min(1, t / shot.dur);
    cam.az = shot.az0 + shot.drift * s; cam.el = shot.el;
    cam.dist = fitDistance(follow.r * shot.zoom, FOV, w, h, bf.clear) * (1.04 - 0.06 * sm(s));
    env.setCamera({ pos: cameraPose(follow, cam.az, cam.el, cam.dist), target: follow.c, dy: bf.dy });
    if (t >= shot.dur) cut();
  }
  function dispose() { alive = false; for (const [code] of held) { try { env.machine().keyUp(code); } catch (e) { /* gone */ } } held = []; }
  cut();
  return {
    tick, dispose, cut, resets: () => resets,
    debug: () => ({ seed, n, t: +t.toFixed(2), kind: shot && shot.kind, text: shot && shot.text, key: ki, line: env.machine().line, col: env.machine().col, band, cam: { ...cam }, plan: plan.slice(0, 8).map(x => x.kind) }),
    get shot() { return shot; },
  };
}

// ---- the browser hook --------------------------------------------------------------
if (hasDOM && typeof window !== 'undefined') {
  let run = null, app = null;
  const waitApp = async () => {
    const t0 = performance.now();
    while (!window.twApp && performance.now() - t0 < 12000) await new Promise(r => setTimeout(r, 100));
    return window.twApp || null;
  };
  window.snSaver = {
    async enter(o = {}) {
      if (run) window.snSaver.exit();
      app = await waitApp();
      if (!app) throw new Error('typewriter-mechanism: the 3D view did not start');
      window.snSaverActive = true;
      try { window.dispatchEvent(new CustomEvent('sn-saver-enter')); } catch (e) { /* old browser */ }
      app.saver(true);
      app.setMachine(new Machine()); app.sc.clearPaper();
      const V = app.THREE.Vector3, cam = app.camera, cv = app.canvas;
      const env = {
        machine: () => app.M, setMachine: m => app.setMachine(m), clearPaper: () => app.sc.clearPaper(),
        setIsolate: c => app.sc.setIsolate(c), setGhost: on => app.sc.setGhost(on), setSpeed: v => { app.speed = v; },
        carriageX: () => app.sc.car.position.x, size: () => ({ w: cv.clientWidth || 1, h: cv.clientHeight || 1 }),
        setCamera: ({ pos, target, dy }) => {
          const w = cv.clientWidth || 1, h = cv.clientHeight || 1;
          cam.position.set(pos.x, pos.y, pos.z); cam.lookAt(new V(target.x, target.y, target.z));
          if (dy) cam.setViewOffset(w, h, 0, dy, w, h); else cam.clearViewOffset();
        },
      };
      run = startSaver(env, o);
      app.onFrame = dt => run && run.tick(dt);
      return { canvas: cv, warmupMs: 800 };
    },
    exit() {
      if (!run) return;
      const r = run; run = null; r.dispose();
      if (app) app.saver(false);
      window.snSaverActive = false;
      try { window.dispatchEvent(new CustomEvent('sn-saver-exit')); } catch (e) { /* old browser */ }
    },
    debug: () => (run ? run.debug() : null),
    cut: kind => { if (run) run.cut(kind); },
  };
}
