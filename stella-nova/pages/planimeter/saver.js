// ============================================================================
//  PLANIMETER  ·  saver.js — the screensaver hook and its shot director
// ----------------------------------------------------------------------------
//  Sets window.snSaver = { enter, exit, debug, cut } (protocol: lib/screensaver.js).
//  enter({ calm, seconds, caption, seed }) -> { canvas, warmupMs }. It waits for
//  window.planimeterApp (main.js), hides the page UI (html.pl-saver), and
//  starts the director. exit() stops it and puts the page back as it was.
//
//  SHOTS  (a seeded shuffle, a new plan for each seed, 6 to 12 s each)
//    wheel .... the tracer goes round a shape; the camera follows the wheel
//               close up, with the roll and slip arrows and the red index
//    top ...... the top view; the swept-segment trail grows over the board
//    field .... the vector field of the instrument on the board, seen from
//               an angle, while the tracer goes round
//  Each shot has its own shape and its own arm settings (polar or linear),
//  and never two shots of one kind in a row more than twice.
//
//  FRAMING. plateBand(h) from lib/saver-clear.js gives the clear band between
//  the label plate texts. frameFor() sizes the camera distance from the
//  subject's bounding sphere, the vertical field of view, the band share of
//  the height and the real aspect (16:9 and 9:16). setViewOffset moves the
//  image so the subject sits in the middle of the band.
//
//  The plan, the subjects and frameFor have no DOM: tests.mjs runs them.
//
//  GREP MAP
//    makePlan ........ the seeded shot list
//    shotCfg ......... instrument settings of a shot
//    subject ......... bounding circle of a shot's motion (cm, board plane)
//    frameFor ........ camera distance for the clear band and the aspect
//    startSaver ...... the director (springs, shot cuts, plate text)
//    window.snSaver .. the browser hook
// ============================================================================
import * as P from './planimeter.js';

const hasDOM = typeof document !== 'undefined';
export const DUR = [6, 12];
export const KINDS = ['wheel', 'top', 'field'];
const SHAPE_IDS = [...P.SHAPES.map(s => s.id), 'inside'];

export function shotCfg(shot) {
  if (shot.shape === 'inside') return { ...P.INSIDE_CFG, L: shot.L, f: shot.f };
  if (shot.mode === 'linear') return { ...P.DEF.linear, L: shot.L, y0: shot.y0, sigma: shot.sigma, f: shot.f };
  const pk = P.POLES[shot.pole];
  return { ...P.DEF.polar, pole: pk.pole, sigma: pk.sigma, L: shot.L, f: shot.f };
}

export function makePlan(seed, n = 120) {
  const r = P.rng(seed), out = [], pick = a => a[Math.floor(r() * a.length) % a.length];
  while (out.length < n) {
    const prev = out[out.length - 1], prev2 = out[out.length - 2];
    let kind = pick(KINDS);
    if (prev && prev2 && prev.kind === prev2.kind && kind === prev.kind) kind = KINDS[(KINDS.indexOf(kind) + 1 + Math.floor(r() * 2)) % KINDS.length];
    let shape = pick(SHAPE_IDS);
    if (prev && shape === prev.shape) shape = SHAPE_IDS[(SHAPE_IDS.indexOf(shape) + 1 + Math.floor(r() * (SHAPE_IDS.length - 1))) % SHAPE_IDS.length];
    let shot = null;
    for (let tries = 0; tries < 30 && !shot; tries++) {
      const c = { kind, shape, dur: +(DUR[0] + r() * (DUR[1] - DUR[0])).toFixed(2), dir: r() < 0.7 ? 1 : -1,
        mode: shape !== 'inside' && r() < 0.25 ? 'linear' : 'polar', pole: pick(Object.keys(P.POLES)), L: 0, f: +(0.3 + r() * 0.5).toFixed(2),
        y0: pick([-8, -10]), sigma: r() < 0.5 ? 1 : -1, az0: Math.round(r() * 360), el: +(26 + r() * 10).toFixed(1), zoom: +(1.0 + r() * 0.12).toFixed(3) };
      c.L = c.shape === 'inside' ? pick([7, 8, 9]) : c.mode === 'linear' ? pick([14, 15, 16, 18]) : pick([8, 9, 10, 11, 12]);
      if (P.reachShape(shotCfg(c), P.makeShape(shape).pts).ok) shot = c;
    }
    if (!shot) { shot = { kind, shape, dur: 8, dir: 1, mode: 'polar', pole: 'left', L: 10, f: 0.6, y0: -8, sigma: 1, az0: 30, el: 30, zoom: 1.05 }; if (shape === 'inside') { shot.L = 8; } }
    out.push(shot);
  }
  return out;
}

const subCache = new Map();
// bounding circle (cm, board plane) of the tracer, the elbow and the wheel over one loop
export function subject(shot) {
  const key = JSON.stringify([shot.shape, shot.mode, shot.pole, shot.L, shot.f, shot.y0, shot.sigma, shot.kind]);
  if (subCache.has(key)) return subCache.get(key);
  const cfg = shotCfg(shot), sh = P.makeShape(shot.shape), I = P.makeInst(cfg), R = P.makeRunner(sh.pts, {});
  I.place(R.at(0)); I.reset(sh.ref);
  const pts = [], pw = [], N = 160;
  for (let k = 0; k <= N; k++) { I.moveTo(R.at(R.total * k / N), 0.1); pts.push(I.S.T.slice(), I.S.E.slice()); pw.push(I.W(), I.S.T.slice()); }
  const circle = list => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const p of list) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    const c = [(x0 + x1) / 2, (y0 + y1) / 2]; let r = 0; for (const p of list) r = Math.max(r, Math.hypot(p[0] - c[0], p[1] - c[1])); return { c, r }; };
  let res;
  if (shot.kind === 'wheel') { const base = circle(pw); res = { c: base.c, r: Math.min(base.r + 2.5, 9.5), follow: true }; }
  else if (shot.kind === 'top') { const base = circle(pts); res = { c: base.c, r: base.r + 1.5, follow: false }; }
  else { const base = circle(sh.pts); res = { c: base.c, r: base.r + 5, follow: false }; }
  subCache.set(key, res); return res;
}

// camera distance so that a sphere of radius r fits the clear band of the frame
// (band = share of the frame height, aspect = w / h, fov = vertical, degrees)
export function frameFor(shot, aspect, band, fovDeg) {
  const sub = subject(shot), v = fovDeg * Math.PI / 180 / 2, hv = Math.atan(Math.tan(v) * aspect);
  const needed = sub.r / Math.min(Math.sin(v) * Math.max(0.3, band), Math.sin(hv));
  const dist = needed * shot.zoom;
  return { dist, needed, fit: dist / needed, r: sub.r, c: sub.c };
}

// ---- the director ----------------------------------------------------------------------
// env: { apply(shot), run(seconds, dir), focus() -> { W, T, E }, lookAt({ c, az, el, dist, dy }),
//        fov (deg), height(), aspect(), reading() -> text for the plate }
export function startSaver(env, o = {}) {
  const calm = Math.max(0, Math.min(1, o.calm ?? 0.6)), label = typeof o.label === 'function' ? o.label : () => {};
  const seed = (o.seed >>> 0) || ((Math.random() * 2 ** 32) >>> 0), plan = makePlan(seed, 160);
  let n = 0, shot = null, t = 0, alive = true, band = o.band || null, bandT = 0, bandFn = o.band ? () => o.band : null, sub = null, started = false;
  const cam = { az: 0, el: 30, dist: 40, c: [0, 0, 0], v: [0, 0, 0] };
  if (!bandFn && hasDOM) import('../../lib/saver-clear.js').then(m => { bandFn = m.plateBand; }).catch(() => { /* no band */ });
  function cut(force) {
    if (!alive) return;
    shot = force || plan[n % plan.length]; n++; t = 0; started = false; sub = subject(shot);
    env.apply(shot);
    cam.az = shot.az0; cam.el = shot.kind === 'top' ? 80 : shot.el; cam.c = [sub.c[0], 0.5, -sub.c[1]]; cam.v = [0, 0, 0];
    label(plate());
  }
  function bandInfo() {
    const h = env.height ? env.height() : 0;
    if (!band || !(h > 0)) return { frac: 1, dy: 0 };
    return { frac: Math.max(0.3, (h - band.t - band.b) / h), dy: (band.t - band.b) / 2 };
  }
  function tick(dt) {
    if (!alive || !shot) return;
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    if (bandFn && (bandT += dt) > 0.5) { bandT = 0; try { band = bandFn(env.height ? env.height() : 0); } catch (e) { band = null; } }
    t += dt;
    if (!started && t > 0.7) { started = true; env.run(shot.dur - 1.6, shot.dir); }
    const bi = bandInfo(), fr = frameFor(shot, env.aspect ? env.aspect() : 16 / 9, bi.frac, env.fov || 32);
    // focus: the wheel and tracer for 'wheel' shots, the shape for the others; a critically damped spring
    let tx = sub.c[0], ty = sub.c[1];
    if (sub.follow) { const f = env.focus(); tx = (f.W[0] + f.T[0]) / 2; ty = (f.W[1] + f.T[1]) / 2; }
    const goal = [tx, 0.5, -ty], k = 5 * (1 - 0.4 * calm), cd = 2 * Math.sqrt(k);
    for (let i = 0; i < 3; i++) { const a = k * (goal[i] - cam.c[i]) - cd * cam.v[i]; cam.v[i] += a * dt; cam.c[i] += cam.v[i] * dt; }
    const s = Math.min(1, t / shot.dur), e = s * s * (3 - 2 * s), rate = (shot.kind === 'top' ? 2.5 : shot.kind === 'wheel' ? 6 : 5) * (1 - 0.5 * calm);
    cam.az = shot.az0 + shot.dir * rate * t;
    cam.el = shot.kind === 'top' ? 78 + 6 * e : shot.el + 6 * (e - 0.5);
    cam.dist = fr.dist * (1.06 - 0.08 * e);
    env.lookAt({ c: cam.c, az: cam.az, el: cam.el, dist: cam.dist, dy: bi.dy });
    if (t >= shot.dur) cut();
  }
  function plate() {
    const s = shot, cfg = shotCfg(s), sh = P.makeShape(s.shape), mode = cfg.mode === 'linear' ? 'linear planimeter' : 'polar planimeter';
    const title = { wheel: 'The measuring wheel', top: 'The swept arm', field: 'The planimeter field' }[s.kind];
    const lines = [`${sh.name}: true area ${sh.area.toFixed(1)} cm²`, env.reading ? env.reading() : ''];
    const eq = s.kind === 'field' ? ['curl F = 1/L', '∮ F·dr = A/L'] : s.kind === 'top' ? ['L · roll = area swept by the arm', '+ rotation term → 0 on a closed loop'] : ['reading = L × rolled distance', 'A = ∮ x dy'];
    if (s.shape === 'inside') lines.push('pole inside: reading = A − zero circle');
    return { title, sub: `${mode} · arm L = ${cfg.L} cm`, lines: lines.filter(Boolean), eq };
  }
  cut();
  return { tick, cut, dispose() { alive = false; }, plate: () => (shot ? plate() : null),
    debug: () => ({ seed, n, t: +t.toFixed(2), kind: shot && shot.kind, shape: shot && shot.shape, band, cam: { ...cam }, plan: plan.slice(0, 8).map(x => x.kind + ':' + x.shape) }), get shot() { return shot; } };
}

// ---- the browser hook ------------------------------------------------------------------
if (hasDOM && typeof window !== 'undefined') {
  let run = null, app = null;
  const waitApp = async () => {
    const t0 = performance.now();
    while (!(window.planimeterApp && window.planimeterApp.ready) && performance.now() - t0 < 12000) await new Promise(r => setTimeout(r, 100));
    return window.planimeterApp && window.planimeterApp.ready ? window.planimeterApp : null;
  };
  window.snSaver = {
    async enter(o = {}) {
      if (run) window.snSaver.exit();
      app = await waitApp();
      if (!app) throw new Error('planimeter: the 3D view did not start');
      window.snSaverActive = true;
      try { window.dispatchEvent(new CustomEvent('sn-saver-enter')); } catch (e) { /* old browser */ }
      app.saver(true);
      run = startSaver(app.env, o);
      app.onFrame = dt => run && run.tick(dt);
      return { canvas: app.canvas, warmupMs: 1000 };
    },
    exit() {
      if (!run) return;
      const r = run; run = null; r.dispose();
      if (app) { app.onFrame = null; app.saver(false); }
      window.snSaverActive = false;
      try { window.dispatchEvent(new CustomEvent('sn-saver-exit')); } catch (e) { /* old browser */ }
    },
    debug: () => (run ? run.debug() : null),
    cut: () => { if (run) run.cut(); },
  };
}
