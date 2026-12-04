// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  saver.js - the window.snSaver hook
// ----------------------------------------------------------------------------
//  Protocol: lib/screensaver.js.
//  window.snSaver = { enter(opts), exit(), cut(key), debug() }
//    enter({ calm, seed, label }) -> { canvas, warmupMs } or null (no WebGPU)
//      Hides the GUI (html.ne-saver) and starts a seeded tour: every 10-18 s
//      (calm = longer) a new estate (theme + seed) from makePlan, walked by an autopilot.
//    exit()    stops the tour and gives the controls back.
//    cut(key)  go to the next shot now; key = a theme key or omitted.
//    debug()   { running, shot, index, plan }
//  The autopilot walks forward and steers to the most open of five probe
//  rays (CPU trace through portals), with a slow seeded drift. It does not
//  look up or down, so the view stays level for a 9:16 crop.
//
//  makePlan(seed, n, calm) and steer(free, drift) are pure: tests.mjs runs them.
//  grep -n targets: export function makePlan  export function steer  export function install
// ============================================================================
import { rng } from '../non-euclidean/spaces.js';
import { THEMES } from './gen-adapter.js';

const TOUR = THEMES.map(t => t[0]);

export function makePlan(seed, n = 30, calm = 0.7) {
  const r = rng(seed), out = [];
  let bag = [];
  while (out.length < n) {
    if (!bag.length) bag = r.shuffle(TOUR.slice());
    let key = bag.pop();
    if (out.length && key === out[out.length - 1].key && bag.length) { const k2 = bag.pop(); bag.push(key); key = k2; }
    out.push({ key, seed: (r() * 2 ** 31) | 0, dur: +(10 + calm * 4 + r() * 4).toFixed(2), drift: +((r() - 0.5) * 0.3).toFixed(3) });
  }
  return out;
}
// free: distances for probe angles [-1.2, -0.6, 0, 0.6, 1.2] rad. Returns a turn rate (rad/s).
export function steer(free, drift = 0) {
  const ang = [-1.2, -0.6, 0, 0.6, 1.2];
  if (free[2] > 4) return drift + (free[3] - free[1]) * 0.02;
  let best = 0; for (let i = 1; i < 5; i++) if (free[i] > free[best]) best = i;
  return Math.sign(ang[best] || 1) * 1.6;
}

export function install(getHandle, win = window) {
  const doc = win.document;
  let S = null;
  const sleep = ms => new Promise(r => win.setTimeout(r, ms));
  function label(h) {
    if (!S || !S.label) return;
    const W = h.world;
    S.label({ title: 'Non-Euclidean Worlds', sub: W.name, lines: [W.blurb, 'impossible rooms, ray traced through portals'] });
  }
  async function cut(key) {
    const h = getHandle();
    if (!S || !h || S.busy) return;
    S.busy = true;
    S.index++;
    const shot = Object.assign({}, S.plan[S.index % S.plan.length]);
    if (key) shot.key = key;
    S.shot = shot;
    try { await h.loadSpace(shot.key, shot.seed); } catch (e) { /* keep the old estate */ }
    if (!S) return;
    S.busy = false;
    S.until = win.performance.now() + shot.dur * 1000;
    S.stuck = 0;
    label(h);
  }
  function pilot(dt) {
    const h = getHandle(), p = h.player, Sc = h.sceneList();
    const free = [-1.2, -0.6, 0, 0.6, 1.2].map(a => {
      const c = Math.cos(a), s = Math.sin(a), R = p.right;
      const d = [p.F[0] * c + R[0] * s, p.F[1] * c + R[1] * s, p.F[2] * c + R[2] * s];
      const eye = [p.eye[0] - p.U[0] * 0.9 * p.s, p.eye[1] - p.U[1] * 0.9 * p.s, p.eye[2] - p.U[2] * 0.9 * p.s];
      const r = h.trace(Sc, eye, d, { maxHops: 6, maxDist: 12 * p.s });
      return Math.min(12, r.dist / p.s);
    });
    const turn = steer(free, S.shot.drift);
    S.look = turn * dt;
    p.pitch += (0 - p.pitch) * Math.min(1, dt * 2);
    if (free[2] < 0.6) S.stuck += dt; else S.stuck = 0;
    return { fwd: free[2] > 1.2 ? 0.75 - 0.2 * S.calm : 0.15, strafe: 0, jump: S.stuck > 1.5, run: false, up: 0 };
  }
  function tick(now) {
    if (!S) return;
    const h = getHandle();
    if (h && !h.stopped && !S.busy && now >= S.until) cut();
    S.raf = win.requestAnimationFrame(tick);
  }
  win.snSaver = {
    async enter(opts = {}) {
      if (S) this.exit();
      for (let i = 0; i < 150 && !getHandle(); i++) await sleep(100);
      const h = getHandle();
      if (!h) return null;
      const calm = Math.min(1, Math.max(0, opts.calm == null ? 0.7 : opts.calm));
      const seed = opts.seed == null ? (Math.random() * 2 ** 31) | 0 : opts.seed | 0;
      doc.documentElement.classList.add('ne-saver');
      S = { calm, label: opts.label, plan: makePlan(seed, 30, calm), index: -1, busy: false, shot: null, until: 0, raf: 0, look: 0, stuck: 0 };
      h.setAutopilot((dt) => { const inp = pilot(dt); h.player.look(S.look, 0); return inp; });
      cut();
      S.raf = win.requestAnimationFrame(tick);
      return { canvas: doc.getElementById('view'), warmupMs: 1200 };
    },
    exit() {
      if (!S) return;
      try { win.cancelAnimationFrame(S.raf); } catch (e) { /* gone */ }
      const h = getHandle(); if (h) h.setAutopilot(null);
      if (S.label) { try { S.label(null); } catch (e) { /* shell gone */ } }
      doc.documentElement.classList.remove('ne-saver');
      S = null;
    },
    cut(key) { cut(key); },
    debug() { return S ? { running: true, shot: S.shot, index: S.index, plan: S.plan.slice(0, 5) } : { running: false }; },
  };
  return win.snSaver;
}
