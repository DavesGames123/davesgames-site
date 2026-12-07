// ============================================================================
//  PENGPT PAGE WRITER  ·  saver.js — the screensaver tour (window.snSaver)
// ----------------------------------------------------------------------------
//  The shell (lib/screensaver.js) calls snSaver.enter(opts) with
//  { calm, seconds, caption, seed, label }. The saver is a full-viewport 2D
//  canvas on which the model writes a short public domain passage (the page's
//  texts.js) on ruled paper, stroke by stroke. Each run differs: opts.seed
//  shuffles the texts, the passages and the hands.
//
//  A SHOT (5 to 12 s) is one passage in one hand. The ink comes from the
//  worker with the same `write` message that main.js sends; layout.js (Flow)
//  puts the words on a narrow sheet. The pen then draws the points in order.
//    follow  the camera stays on the pen tip, two lines tall, and ends on the
//            line that was written
//    pull    as follow, then the camera pulls back and shows all the lines
//  The camera is a critically damped spring (continuous velocity). Paper,
//  rules and ink are drawn as vectors through the camera each frame; no
//  raster is scaled. The next passage is asked from the worker as soon as the
//  ink of the shot on screen has arrived (the worker does one write at a
//  time, so a second write would cancel the first).
//
//  WAITING. enter() returns the canvas at once. Until the model is ready (the
//  5.8 MB download) the canvas shows an empty sheet of paper; the first shot
//  starts when the ink of the first passage is in.
//
//  FRAME. The subject sits in the clear band of the label plate (plateBand,
//  lib/saver-clear.js): the pen line (follow) or all the ink (pull) is
//  centred in the band and sized so it stays inside it, in 16:9 and 9:16.
//
//  PAGE STATE. main.js hold() cancels its own model run when the saver
//  starts; release() runs the page text again if it was cut off. The saver
//  adds one canvas and one style element, and removes both on exit.
//
//  PLATE. Title: the page. Sub: the passage. Params: the hand, the looseness
//  and the word count. No code extract (a handwriting page, no shader).
//
//  PURE (tests.mjs, node): candidates, planShots, shotSeconds, sheetGeo,
//  layoutPassage, viewOf, followScale, followTarget, fitTarget, project,
//  rectOnScreen, springStep, inkProgress, drawSheet (with a stub context).
//
//  grep -n targets
//    shot plan ............ "export function planShots"
//    camera maths ......... "export function viewOf"
//    layout of a passage .. "export function layoutPassage"
//    one frame ............ "export function drawSheet"
//    hook ................. "window.snSaver"
// ============================================================================
import { parse, Flow, strokesOf, LINE, rng } from './layout.js';
import { TEXTS } from './texts.js';

const INKS = [[26, 35, 126], [15, 76, 92], [27, 67, 50], [95, 15, 64], [107, 45, 15], [43, 42, 39]];
const FADE = 0.45;                 // seconds of fade at each end of a shot
const ID0 = 1e6;                   // worker job ids of the saver; main.js keeps ids below this
const BASE_ASC = 0.38, BASE_DESC = 0.2;   // the pen line: ink rises 0.38 above the baseline, falls 0.2

// ── the plan (pure) ────────────────────────────────────────────────────────
function shuffle(a, r) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function inkOf(name) {
  let h = 0;
  for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 9973;
  const t = h / 9973 * INKS.length, a = INKS[t | 0], b = INKS[((t | 0) + 1) % INKS.length];
  return 'rgb(' + a.map((u, i) => Math.round(u + (b[i] - u) * (t % 1))).join(',') + ')';
}

// The places where a passage of a text may start: the first word, a new line
// or paragraph, and the word after the end of a sentence.
export function candidates(parsed) {
  const out = [];
  parsed.words.forEach((w, i) => { if (i === 0 || parsed.brk[i] >= 1 || /[.!?;:]$/.test(parsed.words[i - 1])) out.push(i); });
  return out.filter((i) => parsed.words.length - i >= 7);
}

// 7 to 18 words from start, ended at a sentence end when one is near.
export function passageAt(parsed, start, want) {
  const { words, brk } = parsed, last = Math.min(words.length - 1, start + 17);
  let end = Math.min(words.length - 1, start + want - 1);
  for (let j = start + 6; j <= last; j++) if (/[.!?;]$/.test(words[j]) || (j + 1 < words.length && brk[j + 1] >= 1)) { end = j; if (j >= start + want - 3) break; }
  let text = '';
  for (let k = start; k <= end; k++) text += (k > start ? (brk[k] >= 1 ? '\n' : ' ') : '') + words[k];
  return { text, count: end - start + 1 };
}

// Seconds of a shot: 5 to 12 s, longer for more words and for a pull-back.
export function shotSeconds(words, kind, calm, r) {
  const s = 3.2 + 0.42 * words + (kind === 'pull' ? 1.4 : 0) + (calm - 0.5) * 1.2 + (r() - 0.5) * 1.6;
  return Math.max(5, Math.min(12, +s.toFixed(2)));
}

// A seeded, endless plan: next() gives the next shot. The same seed (with the
// same hand list) gives the same shots. No shot repeats the one before it:
// the text and the hand both change.
export function makePlan(seed, writers, calm = 0.7, texts = TEXTS) {
  const r = rng((seed >>> 0) || 1), hands = shuffle(writers.slice().sort(), r), parsed = texts.map((t) => parse(t.text));
  const starts = parsed.map(candidates), used = new Set();
  let order = [], prevText = -1, nHand = 0, shot = 0, prevHand = '';
  return {
    next() {
      if (!order.length) { order = shuffle(texts.map((_, i) => i), r); if (order[0] === prevText && order.length > 1) order.push(order.shift()); }
      const ti = order.shift(), p = parsed[ti];
      let pool = starts[ti].filter((i) => !used.has(ti + ':' + i));
      if (!pool.length) { for (const k of [...used]) if (k.startsWith(ti + ':')) used.delete(k); pool = starts[ti]; }
      const start = pool[Math.floor(r() * pool.length)];
      used.add(ti + ':' + start);
      const want = 9 + Math.floor(r() * 7), pas = passageAt(p, start, want);
      let hand = hands[nHand++ % hands.length];
      if (hand === prevHand && hands.length > 1) hand = hands[nHand++ % hands.length];
      const kind = r() < 0.55 ? 'pull' : 'follow', paper = r() < 0.7 ? 'ruled' : 'cream';
      const out = { n: shot++, textId: texts[ti].id, label: texts[ti].label, start, passage: pas.text, words: pas.count, hand, temperature: +(0.1 + r() * 0.35).toFixed(2),
        seed: Math.floor(r() * 1e6), ink: inkOf(hand), paper, kind, zoom: +(0.88 + r() * 0.22).toFixed(3), seconds: shotSeconds(pas.count, kind, calm, r) };
      prevText = ti; prevHand = hand;
      return out;
    },
  };
}

export function planShots(seed, count, writers, calm = 0.7, texts = TEXTS) {
  const p = makePlan(seed, writers, calm, texts);
  return Array.from({ length: count }, () => p.next());
}

// ── the sheet and the ink (pure) ───────────────────────────────────────────
// A narrow sheet: wide in a landscape frame, narrower in a portrait frame,
// so that the words stay large when the camera pulls back.
export function sheetGeo(aspect) {
  const W = aspect >= 1.1 ? 7.2 : 4.6, left = 0.55, right = 0.2;
  return { W, H: 0, left, right, top: 0.95, line: LINE, lines: 80, text: W - left - right };
}

// points: the Float32Array of each word. Returns the sheet, the strokes
// [[x, y], ...] in order, and the ink box (the subject of a pull-back).
export function layoutPassage(passage, points, aspect, seed) {
  const { words, brk } = parse(passage), geo = sheetGeo(aspect), flow = new Flow(geo, { wander: 0.5, seed });
  const strokes = [];
  let maxLine = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  words.forEach((w, i) => {
    const at = flow.place(points[i], brk[i] || 0);
    if (!at) return;
    maxLine = Math.max(maxLine, at.line);
    for (const s of strokesOf(points[i], at.dx, at.dy)) {
      strokes.push(s);
      for (const [x, y] of s) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
  });
  if (!strokes.length) { x0 = geo.left; x1 = geo.W - geo.right; y0 = geo.top - BASE_ASC; y1 = geo.top + BASE_DESC; }
  geo.nLines = maxLine + 1;
  geo.H = geo.top + (maxLine + 1) * LINE + 0.8;
  const pad = 0.22, box = { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
  const cum = [];
  let n = 0;
  for (const s of strokes) { n += s.length; cum.push(n); }
  return { geo, strokes, cum, total: n, box };
}

// How much of the ink is drawn after n points: whole strokes, the points of
// the next one, and the pen tip.
export function inkProgress(L, n) {
  n = Math.max(0, Math.min(L.total, n));
  let k = 0;
  while (k < L.cum.length && L.cum[k] <= n) k++;
  const part = k < L.cum.length ? n - (k ? L.cum[k - 1] : 0) : 0, s = L.strokes[Math.min(k, L.strokes.length - 1)];
  const j = k < L.cum.length ? Math.max(0, Math.floor(part) - 1) : s ? s.length - 1 : 0, tip = s ? s[j] : [L.geo.left, L.geo.top];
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
// Close on the pen: a little under two lines fill the band, and the width
// shows at least 3.6 units (a few words).
export const followScale = (v, zoom = 1) => Math.min(v.bh / (2 * LINE), v.W / 3.6) * zoom;
export const penRect = (tip) => ({ x: tip[0] - 1.2, y: tip[1] - BASE_ASC, w: 2.4, h: BASE_ASC + BASE_DESC });
export function followTarget(tip, v, zoom = 1) {
  const r = penRect(tip);
  return { x: tip[0], y: r.y + r.h / 2, s: followScale(v, zoom) };
}
// All the ink in the band; never closer than the follow scale.
export function fitTarget(box, v, sMax) {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2, s: Math.min(0.92 * v.W / box.w, 0.92 * v.bh / box.h, sMax) };
}
// Critically damped spring of x, y and log scale: no overshoot, no jump in
// speed. dt in seconds.
export function springStep(c, tg, dt, w = 2.2) {
  dt = Math.min(dt, 0.05);
  const one = (p, vel, target, om) => { const a = om * om * (target - p) - 2 * om * vel; vel += a * dt; return [p + vel * dt, vel]; };
  [c.x, c.vx] = one(c.x, c.vx, tg.x, w);
  [c.y, c.vy] = one(c.y, c.vy, tg.y, w * 1.25);
  [c.ls, c.vs] = one(c.ls, c.vs, Math.log(tg.s), w * 0.9);
  c.s = Math.exp(c.ls);
  return c;
}
export function newCam(tg) { return { x: tg.x, y: tg.y, s: tg.s, ls: Math.log(tg.s), vx: 0, vy: 0, vs: 0 }; }

// ── drawing (pure given a 2D context) ──────────────────────────────────────
const PAPER = { ruled: ['#fdfcf8', '#bccadb'], cream: ['#f6efd9', '#d6c9a2'] };
// One frame of the sheet: the paper with a shadow, the rules, the margin and
// the ink up to n points, all as vectors through the camera. g is in CSS px.
export function drawSheet(g, shot, cam, v, n, dpr = 1) {
  const L = shot.layout, geo = L.geo, s = cam.s, [px, py] = PAPER[shot.paper] || PAPER.ruled;
  const P = (x, y) => project(cam, v, x, y);
  const [x0, y0] = P(0, 0), [x1, y1] = P(geo.W, geo.H);
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 28; g.shadowOffsetY = 8;
  g.fillStyle = px; g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.restore();
  g.save();
  g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip();
  g.lineWidth = Math.max(1, 0.009 * s); g.strokeStyle = py; g.beginPath();
  for (let k = 0; k < geo.nLines + 2; k++) { const [a, y] = P(0, geo.top + k * LINE), [b] = P(geo.W, 0); g.moveTo(a, y); g.lineTo(b, y); }
  g.stroke();
  const [mx, my0] = P(geo.left - 0.18, 0), [, my1] = P(0, geo.H);
  g.strokeStyle = '#e7a3a3'; g.lineWidth = Math.max(1, 0.01 * s); g.beginPath(); g.moveTo(mx, my0); g.lineTo(mx, my1); g.stroke();
  const pr = inkProgress(L, n);
  g.strokeStyle = shot.ink; g.lineWidth = Math.max(1.4, Math.min(6, 0.019 * s)); g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath();
  const trace = (st, m) => {
    // Skip a stroke that is wholly off screen.
    let seen = false;
    const pts = [];
    for (let i = 0; i < m; i++) { const q = P(st[i][0], st[i][1]); pts.push(q); if (q[0] > -20 && q[0] < v.W + 20 && q[1] > -20 && q[1] < v.H + 20) seen = true; }
    if (!seen) return;
    g.moveTo(pts[0][0], pts[0][1]);
    if (m === 1) g.lineTo(pts[0][0] + 0.1, pts[0][1]);
    for (let i = 1; i < m; i++) g.lineTo(pts[i][0], pts[i][1]);
  };
  for (let k = 0; k < pr.full; k++) trace(L.strokes[k], L.strokes[k].length);
  if (pr.full < L.strokes.length && pr.part > 0) trace(L.strokes[pr.full], Math.min(pr.part, L.strokes[pr.full].length));
  g.stroke();
  g.restore();
  return pr;
}

// ── the hook ───────────────────────────────────────────────────────────────
// api (main.js): { worker, ready(), writers(), hold(), release() }
export function installSaver(api) {
  let S = null, ids = ID0;

  const onMsg = ({ data: m }) => {
    const e = S && S.req;
    if (!e || m.id !== e.id) return;
    if (m.error) e.err = true; else if (m.points) e.words[m.i] = m.points; else if (m.done) e.done = true;
  };
  function ask(plan) {
    const e = { id: ++ids, plan, words: [], done: false, err: false };
    S.req = e;
    api.worker.postMessage({ write: { id: e.id, text: parse(plan.passage).words.join(' '), writer: plan.hand, temperature: plan.temperature, seed: plan.seed } });
  }

  function label(shot) {
    S.label({
      title: 'PenGPT Page Writer',
      sub: 'A small neural network writes by hand, one pen stroke at a time.',
      params: [{ name: 'hand', value: shot.hand }, { name: 'looseness', value: shot.temperature.toFixed(2) }, { name: 'words', value: String(shot.words) }],
      lines: [shot.label + ' (public domain)'],
      anchor: () => S && S.box ? { x: S.box.x + S.box.w / 2, y: S.box.y + S.box.h / 2, w: S.box.w, h: S.box.h, lead: false } : null,
    });
  }

  function begin(now, v) {
    const e = S.req, plan = e.plan;
    S.req = null;
    const layout = layoutPassage(plan.passage, e.words, v.W / v.H, plan.seed);
    const shot = { plan, paper: plan.paper, ink: plan.ink, layout, t0: now, dur: plan.seconds, kind: plan.kind, zoom: plan.zoom };
    shot.write = shot.dur * (plan.kind === 'pull' ? 0.6 : 0.78);   // seconds spent writing
    S.shot = shot;
    S.cam = newCam(followTarget(layout.strokes.length ? layout.strokes[0][0] : [layout.geo.left, layout.geo.top], v, plan.zoom));
    label(plan);
    ask(S.plan.next());          // the next ink, now that the worker is free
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
    // Model not ready: the plan starts when the hand list is known.
    if (!S.plan && api.ready() && api.writers().length) { S.plan = makePlan(S.seed, api.writers(), S.calm); ask(S.plan.next()); }
    if (!S.shot && S.req && S.req.err) { S.req = null; ask(S.plan.next()); }
    if (!S.shot && S.req && S.req.done) begin(now, v);
    const shot = S.shot;
    if (!shot) { drawWaiting(g, v, now); return; }
    const el = (now - shot.t0) / 1000, L = shot.layout;
    const n = L.total * Math.min(1, el / shot.write), pr = inkProgress(L, n);
    const writing = el < shot.write, follow = followTarget(pr.tip, v, shot.zoom);
    // Writing: stay on the pen. After it: pull back to all the ink, or stay on the line a little wider.
    const tg = writing ? follow : shot.kind === 'pull' ? fitTarget(L.box, v, followScale(v, shot.zoom)) : { ...follow, s: follow.s * 0.9 };
    springStep(S.cam, tg, dt);
    drawSheet(g, shot, S.cam, v, n, dpr);
    // The anchor of the plate: the pen line or all the ink.
    const r = el >= shot.write && shot.kind === 'pull' ? L.box : penRect(pr.tip), a = rectOnScreen(S.cam, v, r);
    S.box = { x: a.x0, y: a.y0, w: a.x1 - a.x0, h: a.y1 - a.y0 };
    const f = Math.max(0, Math.min(1, el < FADE ? 1 - el / FADE : el > shot.dur - FADE ? (el - (shot.dur - FADE)) / FADE : 0));
    if (f > 0) { g.globalAlpha = f; g.fillStyle = '#16181d'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    if (el >= shot.dur) { S.shot = null; S.box = null; }
  }

  // The empty sheet while the model downloads or writes the first words.
  function drawWaiting(g, v, now) {
    const geo = sheetGeo(v.W / v.H), L = { geo: Object.assign(geo, { nLines: 3, H: geo.top + 3 * LINE + 0.8 }), strokes: [], cum: [], total: 0 };
    const sc = Math.min(v.bh * 0.92 / (LINE * 3.4), v.W * 0.9 / geo.W * 1.6, followScale(v));
    const cam = { x: geo.W / 2, y: geo.top + LINE, s: sc };
    drawSheet(g, { layout: L, paper: 'ruled', ink: '#1a237e' }, cam, v, 0);
  }

  window.snSaver = {
    enter(o = {}) {
      if (S) this.exit();
      api.hold();
      const st = document.createElement('style');
      st.textContent = 'html,body{cursor:none;overflow:hidden}#pgSaver{position:fixed;inset:0;width:100vw;height:100vh;display:block;z-index:100;background:#16181d}' +
        'body>*:not(#pgSaver):not(#sn-saver-label):not(script){visibility:hidden!important}';
      document.head.append(st);
      const canvas = document.createElement('canvas'); canvas.id = 'pgSaver';
      document.body.append(canvas);
      S = { calm: Math.max(0, Math.min(1, o.calm ?? 0.7)), seed: (o.seed >>> 0) || ((Date.now() & 0xffffff) + 1), canvas, style: st,
        label: typeof o.label === 'function' ? o.label : () => {}, plan: null, req: null, shot: null, cam: null, box: null, band: null, bandFn: null, bandAt: 0, last: 0 };
      api.worker.addEventListener('message', onMsg);
      import('../../lib/saver-clear.js').then((m) => { if (S) S.bandFn = m.plateBand; }).catch(() => { /* no shell: the centre band */ });
      S.raf = requestAnimationFrame(frame);
      return { canvas, warmupMs: 1200 };
    },
    exit() {
      if (!S) return;
      cancelAnimationFrame(S.raf);
      api.worker.removeEventListener('message', onMsg);
      if (S.req && !S.req.done) api.worker.postMessage({ cancel: true });
      try { S.label(null); } catch (e) { /* the shell is gone */ }
      S.canvas.remove(); S.style.remove();
      S = null;
      api.release();
    },
    // For checks: the shot on screen.
    debug() { return S && S.shot ? { n: S.shot.plan.n, hand: S.shot.plan.hand, kind: S.shot.kind, seconds: S.shot.dur, box: S.box, band: S.band } : null; },
  };
}
