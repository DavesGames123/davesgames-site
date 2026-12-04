// ============================================================================
//  PARTICLES4ALL  ·  saver.js - the window.snSaver hook (screensaver tour)
// ----------------------------------------------------------------------------
//  Our code around Ryo Matsuoka's Particles4All solver (MIT, vendor/).
//  Protocol: lib/screensaver.js.
//
//  window.snSaver = { enter(opts), exit(), cut(key), debug() }
//    enter({ calm, seconds, caption, seed, label, labels })
//        -> { canvas, warmupMs }   (canvas = #view, in the document)
//      Waits for the sim (up to 15 s), hides the GUI (html.p4-saver), pauses
//      nothing, and starts a seeded shot director: every 6-12 s (calm =
//      longer) a new shot = a solids set (trio, sphere, torus, box, none), a
//      reset, a pour on or off, a slow orbit direction and elevation. The
//      camera stays on the tank centre; the distance is sized for the aspect
//      (16:9 or 9:16) and the clear band of the label plate (plateBand).
//      opts.label({ title, sub, lines }) names the shot.
//    exit()    stops the director, restores the GUI, leaves the sim running.
//    cut(key)  force a shot now; key = a solids kind (see SHOTS) or omitted.
//    debug()   { running, shot, index, plan, dist, aspect, band }
//
//  makePlan(seed, n) is pure (no DOM): tests.mjs runs it in node.
//  grep -n targets: export function makePlan  export function fitDist  function install
// ============================================================================
import { plateBand } from '../../lib/saver-clear.js';

export const SHOTS = ['trio', 'sphere', 'torus', 'box', 'none'];

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// n shots from a seed. No solids set twice in a row; durations 6-12 s, longer when calm.
export function makePlan(seed, n = 40, calm = 0.7) {
  const r = rng(seed), out = [];
  let prev = '';
  while (out.length < n) {
    let solids = SHOTS[Math.floor(r() * SHOTS.length)];
    if (solids === prev) solids = SHOTS[(SHOTS.indexOf(solids) + 1) % SHOTS.length];
    prev = solids;
    out.push({ solids, dur: +(6 + calm * 2 + r() * (4 + calm * 2)).toFixed(2),
      pour: r() < 0.55, dir: r() < 0.5 ? -1 : 1, el: +(0.2 + r() * 0.35).toFixed(3),
      az: +((r() - 0.5) * 1.4).toFixed(3) });
  }
  return out;
}

// camera distance for a tank, an aspect (w/h) and the plate band { t, b } of height h
export function fitDist(box, aspect, band, h) {
  const base = 1.8 * Math.max(box[0], box[1], box[2]);
  const widen = aspect < 1 ? Math.pow(1 / Math.max(aspect, 0.3), 0.7) : 1;
  const free = band && h > 0 ? Math.max(0.3, 1 - (band.t + band.b) / h) : 1;
  return base * widen / Math.pow(free, 0.8);
}

export function install(getHandle, win = window) {
  const doc = win.document;
  let S = null;
  const sleep = ms => new Promise(r => win.setTimeout(r, ms));

  function band() { try { return plateBand(win.innerHeight); } catch { return null; } }
  function frameCam(h, shot) {
    const box = h.ui.params.box, aspect = win.innerWidth / Math.max(1, win.innerHeight), b = band();
    h.cam.target = [box[0] / 2, box[1] * 0.42, box[2] / 2];
    h.cam.dist = Math.min(15, fitDist(box, aspect, b, win.innerHeight));
    h.cam.el = shot.el;
    S.band = b; S.aspect = aspect;
  }
  function label(shot) {
    if (!S.label) return;
    const h = getHandle(), p = h && h.ui.params;
    S.label({ title: 'Particles4All', sub: 'position-based fluids, WebGPU',
      lines: [`${h ? h.sim.n.toLocaleString() : ''} particles · solids: ${shot.solids}${shot.pour ? ' · pouring' : ''}`,
        p ? `gravity ${p.gravity.toFixed(2)} m/s² · ${p.substeps} substeps x ${p.iterations} iterations` : '',
        'solver by Ryo Matsuoka (matsuoka-601), MIT'].filter(Boolean) });
  }
  function cut(key) {
    const h = getHandle();
    if (!S || !h || h.stopped) return;
    S.index++;
    const shot = Object.assign({}, S.plan[S.index % S.plan.length]);
    if (key && SHOTS.includes(key)) shot.solids = key;
    S.shot = shot;
    h.setSolids(shot.solids);          // rebuilds the scene
    frameCam(h, shot);
    h.cam.az = shot.az;
    h.pour(shot.pour);
    S.until = win.performance.now() + shot.dur * 1000;
    label(shot);
  }
  function tick(now) {
    if (!S) return;
    const h = getHandle();
    if (h && !h.stopped) {
      const dt = Math.min(0.05, Math.max(0, (now - S.last) / 1000));
      h.cam.az += S.shot.dir * dt * (0.22 - 0.14 * S.calm);
      if (now >= S.until) cut();
    }
    S.last = now;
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
      doc.documentElement.classList.add('p4-saver');
      h.setPaused(false);
      S = { calm, label: opts.label, plan: makePlan(seed, 40, calm), index: -1, shot: null, until: 0,
            last: win.performance.now(), raf: 0, band: null, aspect: 1, userMode: h.ui.mode };
      cut();
      S.raf = win.requestAnimationFrame(tick);
      return { canvas: doc.getElementById('view'), warmupMs: 1500 };
    },
    exit() {
      if (!S) return;
      try { win.cancelAnimationFrame(S.raf); } catch {}
      if (S.label) { try { S.label(null); } catch {} }
      doc.documentElement.classList.remove('p4-saver');
      S = null;
    },
    cut(key) { cut(key); },
    debug() {
      return S ? { running: true, shot: S.shot, index: S.index, plan: S.plan.slice(0, 5),
        dist: getHandle() ? getHandle().cam.dist : 0, aspect: S.aspect, band: S.band }
               : { running: false };
    },
  };
  return win.snSaver;
}
