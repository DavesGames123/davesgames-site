// ============================================================================
//  PENGPT SKETCHPAD  ·  saver.js — the screensaver tour (window.snSaver)
// ----------------------------------------------------------------------------
//  The shell (lib/screensaver.js) calls snSaver.enter(opts) with
//  { calm, seconds, caption, seed, label }. The saver is a full-viewport 2D
//  canvas on which a paper sheet is drawn on, stroke by stroke. Each run
//  differs: opts.seed shuffles the prompts, the shot lengths and the zoom.
//
//  A SHOT (5 to 12 s) is one prompt, drawn on one sheet. The camera stays on
//  the pen tip while the pen draws (a close view, so that the strokes are
//  large), then pulls back to show the whole sheet. The camera is a critically
//  damped spring (continuous velocity). Paper and ink are vectors drawn through
//  the camera each frame; no raster is scaled.
//
//  WHERE THE INK COMES FROM. The saver never starts the 76 MB download.
//    model not loaded  the drawings of strokes.js: ten drawings that the real
//                      model made in node. Only prompts of that set are played.
//    model loaded      (the visitor pressed "Load the drawing model" on the
//                      page) the worker draws the prompt. The next drawing is
//                      asked while the current shot plays; the worker does one
//                      job at a time. If a draw fails, a recorded one is played.
//
//  PAGE STATE. main.js hold() cancels its own run when the saver starts and
//  release() tells the visitor if a run was cut off. The saver adds one canvas
//  and one style element, and removes both on exit.
//
//  FRAME. The subject sits in the clear band of the label plate (plateBand,
//  lib/saver-clear.js): the sheet fits the band, in 16:9 and 9:16.
//
//  PLATE. Title: the page. Sub: the prompt. Params: the seed, the guidance and
//  where the ink came from. No code extract (a model page, no shader).
//
//  PURE (tests.mjs, node): makePlan, planShots, shotSeconds, viewOf, project,
//  followScale, followTarget, fitTarget, springStep, newCam, inkProgress,
//  drawSheet (with a stub context).
//
//  grep -n targets
//    prompt lists ......... "export const SAVER_PROMPTS"
//    shot plan ............ "export function makePlan"
//    camera maths ......... "export function viewOf"
//    one frame ............ "export function drawSheet"
//    hook ................. "window.snSaver"
// ============================================================================
import { DRAWINGS, strokesOf as recordedStrokes } from './strokes.js';
import { strokesOf, SHEET, PAPER } from './core.js';

const FADE = 0.45;                 // seconds of fade at each end of a shot
const ID0 = 1e6;                   // worker job ids of the saver; main.js keeps ids below this
const S0 = SHEET.min, S1 = SHEET.min + SHEET.size;
const INKS = ['#1a237e', '#14344f', '#1b4332', '#5f0f40', '#6b2d0f', '#2b2a27'];
const PAPERS = [PAPER, '#f6efd9', '#f3f5f8'];

// Harmless everyday objects. The first ten are in strokes.js; the model draws
// the rest only when it has been loaded.
export const RECORDED = DRAWINGS.map((d) => d.prompt);
export const SAVER_PROMPTS = [...RECORDED, 'a pickup truck', 'a giraffe', 'a robot', 'an owl wearing glasses', 'a mushroom house', 'a tennis racket'];

// ── the plan (pure) ────────────────────────────────────────────────────────
export function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function shuffle(a, r) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Seconds of a shot: 5 to 12 s; a calm viewer gets slightly longer shots.
export function shotSeconds(calm, r) {
  const s = 6.4 + r() * 3.6 + (calm - 0.5) * 1.5;
  return Math.max(5, Math.min(12, +s.toFixed(2)));
}

// A seeded, endless plan: next(pool) gives the next shot, with a prompt from
// pool. The same seed and the same pools give the same shots. No shot repeats
// the prompt of the one before it. recorded is the index in strokes.js, or -1.
export function makePlan(seed, calm = 0.7) {
  const r = rng(seed >>> 0 || 1);
  let order = [], key = '', prev = '', shot = 0;
  return {
    next(pool = SAVER_PROMPTS) {
      const k = pool.join('|');
      if (k !== key || !order.length) {
        key = k;
        order = shuffle(pool, r);
        if (order[0] === prev && order.length > 1) order.push(order.shift());
      }
      let prompt = order.shift();
      if (prompt === prev && order.length) { const q = prompt; prompt = order.shift(); order.push(q); }
      prev = prompt;
      return {
        n: shot++, prompt, recorded: RECORDED.indexOf(prompt), seed: Math.floor(r() * 1e6), seconds: shotSeconds(calm, r),
        zoom: +(1.9 + r() * 0.9).toFixed(2), draw: +(0.6 + r() * 0.1).toFixed(2), ink: INKS[Math.floor(r() * INKS.length)],
        paper: PAPERS[Math.floor(r() * PAPERS.length)],
      };
    },
  };
}

export function planShots(seed, count, pool = SAVER_PROMPTS, calm = 0.7) {
  const p = makePlan(seed, calm);
  return Array.from({ length: count }, () => p.next(pool));
}

// ── the ink (pure) ─────────────────────────────────────────────────────────
// The strokes of a shot with their running point counts.
export function layoutShot(strokes) {
  const cum = [];
  let n = 0;
  for (const s of strokes) { n += s.length; cum.push(n); }
  return { strokes, cum, total: n };
}

// How much of the ink is drawn after n points: whole strokes, the points of
// the next one, and the pen tip.
export function inkProgress(L, n) {
  n = Math.max(0, Math.min(L.total, n));
  let k = 0;
  while (k < L.cum.length && L.cum[k] <= n) k++;
  const part = k < L.cum.length ? n - (k ? L.cum[k - 1] : 0) : 0, s = L.strokes[Math.min(k, L.strokes.length - 1)];
  const j = k < L.cum.length ? Math.max(0, Math.floor(part) - 1) : s ? s.length - 1 : 0, tip = s ? s[j] : [0, 0];
  return { full: k, part: Math.floor(part), tip };
}

// ── the camera (pure) ──────────────────────────────────────────────────────
// A view is the canvas size and the clear band of the plate. The camera maps
// a sheet point to the screen with its centre on the middle of the band:
//   sx = W / 2 + (x - cx) * s        sy = mid + (y - cy) * s
export function viewOf(W, H, band) {
  const t = band ? band.t : H * 0.16, b = band ? band.b : H * 0.16;
  return { W, H, t, b, mid: (t + H - b) / 2, bh: H - t - b };
}
export const project = (cam, v, x, y) => [v.W / 2 + (x - cam.x) * cam.s, v.mid + (y - cam.y) * cam.s];
export function rectOnScreen(cam, v, r) {
  const [x0, y0] = project(cam, v, r.x, r.y), [x1, y1] = project(cam, v, r.x + r.w, r.y + r.h);
  return { x0, y0, x1, y1 };
}
// The whole sheet in the band, with a margin.
export const fitScale = (v) => 0.92 * Math.min(v.W, v.bh) / SHEET.size;
export const followScale = (v, zoom = 2.2) => fitScale(v) * zoom;
export const followTarget = (tip, v, zoom) => ({ x: tip[0], y: tip[1], s: followScale(v, zoom) });
export const fitTarget = (v) => ({ x: 0, y: 0, s: fitScale(v) });
// Critically damped spring of x, y and log scale: no overshoot, no jump in
// speed. dt in seconds.
export function springStep(c, tg, dt, w = 2.4) {
  dt = Math.min(dt, 0.05);
  const one = (p, vel, target, om) => { const a = om * om * (target - p) - 2 * om * vel; vel += a * dt; return [p + vel * dt, vel]; };
  [c.x, c.vx] = one(c.x, c.vx, tg.x, w);
  [c.y, c.vy] = one(c.y, c.vy, tg.y, w);
  [c.ls, c.vs] = one(c.ls, c.vs, Math.log(tg.s), w * 0.9);
  c.s = Math.exp(c.ls);
  return c;
}
export function newCam(tg) { return { x: tg.x, y: tg.y, s: tg.s, ls: Math.log(tg.s), vx: 0, vy: 0, vs: 0 }; }

// ── drawing (pure given a 2D context) ──────────────────────────────────────
// One frame of the sheet: the paper with a shadow, and the ink up to n points
// with the pen tip, all as vectors through the camera. g is in CSS px.
export function drawSheet(g, shot, cam, v, n, showTip = true) {
  const L = shot.layout, s = cam.s, P = (x, y) => project(cam, v, x, y);
  const [x0, y0] = P(S0, S0), [x1, y1] = P(S1, S1);
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 28; g.shadowOffsetY = 8;
  g.fillStyle = shot.paper || PAPER; g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.restore();
  g.save();
  g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip();
  const pr = inkProgress(L, n);
  g.strokeStyle = shot.ink; g.lineWidth = Math.max(1.4, Math.min(8, 0.011 * s)); g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath();
  const trace = (st, m) => {
    if (!m) return;
    const q0 = P(st[0][0], st[0][1]);
    g.moveTo(q0[0], q0[1]);
    if (m === 1) g.lineTo(q0[0] + 0.1, q0[1]);
    for (let i = 1; i < m; i++) { const q = P(st[i][0], st[i][1]); g.lineTo(q[0], q[1]); }
  };
  for (let k = 0; k < pr.full; k++) trace(L.strokes[k], L.strokes[k].length);
  if (pr.full < L.strokes.length && pr.part > 0) trace(L.strokes[pr.full], Math.min(pr.part, L.strokes[pr.full].length));
  g.stroke();
  if (showTip && L.total) {
    // The pen: a nib with its point on the end of the line.
    const [tx, ty] = P(pr.tip[0], pr.tip[1]), u = Math.max(8, 0.1 * s);
    g.fillStyle = '#2b2d33'; g.strokeStyle = '#0e0f12'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx + 0.35 * u, ty - u); g.lineTo(tx + 0.75 * u, ty - 0.85 * u); g.lineTo(tx + 0.4 * u, ty); g.closePath();
    g.fill(); g.stroke();
  }
  g.restore();
  return pr;
}

// ── the hook ───────────────────────────────────────────────────────────────
// api (main.js): { worker, ready(), hold(), release() }
export function installSaver(api) {
  let S = null, ids = ID0;

  const onMsg = ({ data: m }) => {
    const e = S && S.next;
    if (!e || !e.req || m.id !== e.req) return;
    if (m.error) e.failed = true;
    else if (m.points) e.last = m.points;
    else if (m.done) e.done = true;
  };

  // Get the ink of the next shot: from strokes.js at once, or from the worker.
  function prepare() {
    const live = api.ready(), plan = S.plan.next(live ? SAVER_PROMPTS : RECORDED);
    const e = { plan, live, strokes: null, req: 0, last: null, done: false, failed: false };
    if (live) {
      e.req = ++ids;
      api.worker.postMessage({ draw: { id: e.req, text: plan.prompt, n: 1, seed: plan.seed, temperature: 0.6, guidance: 2, ink: null } });
    } else {
      e.strokes = recordedStrokes(DRAWINGS[plan.recorded]);
    }
    S.next = e;
  }

  function ripe() {
    const e = S.next;
    if (!e) return false;
    if (e.failed || (e.live && e.done && !e.last)) {                      // the model could not draw: play a recording
      const p = S.plan.next(RECORDED), r = DRAWINGS[RECORDED.indexOf(p.prompt)];
      Object.assign(e, { plan: p, live: false, strokes: recordedStrokes(r), failed: false });
    }
    if (e.live && e.done && e.last) e.strokes = strokesOf(e.last);
    return !!e.strokes && e.strokes.length > 0;
  }

  function label(shot) {
    S.label({
      title: 'PenGPT Sketchpad',
      sub: 'Drawing “' + shot.plan.prompt + '”, one pen stroke at a time.',
      params: [{ name: 'seed', value: String(shot.plan.seed) }, { name: 'literal', value: '2' }, { name: 'ink', value: shot.live ? 'live model' : 'recorded' }],
      lines: ['PenGPT by Sam Greydanus (Apache-2.0)'],
      anchor: () => S && S.box ? { x: S.box.x + S.box.w / 2, y: S.box.y + S.box.h / 2, w: S.box.w, h: S.box.h, lead: false } : null,
    });
  }

  function begin(now, v) {
    const e = S.next, plan = e.plan;
    S.next = null;
    const layout = layoutShot(e.strokes);
    const shot = { plan, live: e.live, paper: plan.paper, ink: plan.ink, layout, t0: now, dur: plan.seconds, zoom: plan.zoom };
    shot.write = shot.dur * plan.draw;                    // seconds spent drawing
    S.shot = shot;
    S.cam = newCam(followTarget(layout.strokes[0][0], v, plan.zoom));
    label(shot);
    prepare();                                            // the next ink, while this shot plays
  }

  function frame(now) {
    if (!S) return;
    S.raf = requestAnimationFrame(frame);
    const c = S.canvas, dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight, cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    if (S.bandFn && now - S.bandAt > 300) { S.bandAt = now; S.band = S.bandFn(H); }
    const v = viewOf(W, H, S.band), dt = Math.min(0.05, Math.max(0.001, (now - (S.last || now)) / 1000));
    S.last = now;
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#16181d'; g.fillRect(0, 0, W, H);
    if (!S.shot && !S.next) prepare();
    if (!S.shot && ripe()) begin(now, v);
    const shot = S.shot;
    if (!shot) { drawSheet(g, { layout: layoutShot([]), paper: PAPER, ink: INKS[0] }, newCam(fitTarget(v)), v, 0, false); return; }
    const el = (now - shot.t0) / 1000, L = shot.layout;
    const n = L.total * Math.min(1, el / shot.write), pr = inkProgress(L, n), writing = el < shot.write;
    springStep(S.cam, writing ? followTarget(pr.tip, v, shot.zoom) : fitTarget(v), dt);
    drawSheet(g, shot, S.cam, v, n, writing);
    const a = rectOnScreen(S.cam, v, { x: S0, y: S0, w: SHEET.size, h: SHEET.size });
    S.box = { x: a.x0, y: a.y0, w: a.x1 - a.x0, h: a.y1 - a.y0 };
    const f = Math.max(0, Math.min(1, el < FADE ? 1 - el / FADE : el > shot.dur - FADE ? (el - (shot.dur - FADE)) / FADE : 0));
    if (f > 0) { g.globalAlpha = f; g.fillStyle = '#16181d'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    if (el >= shot.dur) { S.shot = null; S.box = null; }
  }

  window.snSaver = {
    enter(o = {}) {
      if (S) this.exit();
      api.hold();
      const st = document.createElement('style');
      st.textContent = 'html,body{cursor:none;overflow:hidden}#sketchSaver{position:fixed;inset:0;width:100vw;height:100vh;display:block;z-index:100;background:#16181d}' +
        'body>*:not(#sketchSaver):not(#sn-saver-label):not(script){visibility:hidden!important}';
      document.head.append(st);
      const canvas = document.createElement('canvas'); canvas.id = 'sketchSaver';
      document.body.append(canvas);
      S = { calm: Math.max(0, Math.min(1, o.calm ?? 0.7)), seed: (o.seed >>> 0) || ((Date.now() & 0xffffff) + 1), canvas, style: st,
        label: typeof o.label === 'function' ? o.label : () => {}, plan: null, next: null, shot: null, cam: null, box: null, band: null, bandFn: null, bandAt: 0, last: 0 };
      S.plan = makePlan(S.seed, S.calm);
      api.worker.addEventListener('message', onMsg);
      import('../../lib/saver-clear.js').then((m) => { if (S) S.bandFn = m.plateBand; }).catch(() => { /* no shell: the centre band */ });
      S.raf = requestAnimationFrame(frame);
      return { canvas, warmupMs: 600 };
    },
    exit() {
      if (!S) return;
      cancelAnimationFrame(S.raf);
      api.worker.removeEventListener('message', onMsg);
      if (S.next && S.next.live && !S.next.done) api.worker.postMessage({ cancel: true });
      try { S.label(null); } catch (e) { /* the shell is gone */ }
      S.canvas.remove(); S.style.remove();
      S = null;
      api.release();
    },
    // For checks: the shot on screen.
    debug() { return S && S.shot ? { n: S.shot.plan.n, prompt: S.shot.plan.prompt, live: S.shot.live, seconds: S.shot.dur, box: S.box, band: S.band } : null; },
  };
}
