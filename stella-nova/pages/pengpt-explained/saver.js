// ============================================================================
//  HOW PENGPT WRITES  ·  saver.js — the screensaver tour (window.snSaver)
// ----------------------------------------------------------------------------
//  The shell (lib/screensaver.js) calls snSaver.enter(opts) with
//  { calm, seconds, caption, seed, label }. The saver is a full-viewport 2D
//  canvas that redraws the page's own figures on a dark ground. opts.seed
//  shuffles the shots, so each run differs. A shot takes 5 to 12 s:
//    word    a word the model wrote, drawn token by token in colours on the
//            grid, with the smooth ink under it (as the "word as tokens"
//            figure). The camera follows the newest token, then pulls back
//            to show the whole word.
//    vocab   72 of the 512 learned tokens, revealed in order as tiles (as
//            the vocabulary figure). The camera follows the row in work,
//            then pulls back to the tiles shown.
//    hands   one phrase written in four different hands, one under the
//            other (as the hands figure). The camera follows the pen down the
//            rows, then pulls back to show all four.
//  The camera is a critically damped spring (the one of ../pengpt/saver.js).
//  Grid, tokens and ink are vectors drawn through the camera each frame.
//
//  DATA. The model is the one worker of main.js, through api.ask (its queue).
//  The data of the next shot is asked as soon as a shot starts. The vocab
//  shot needs no worker job. If the next shot is not ready after 2.5 s, a
//  vocab shot fills the gap and the plan keeps its order.
//
//  WAITING. enter() returns the canvas at once. Until the model is ready the
//  canvas shows the empty grid; shots start when the model tables are in.
//
//  FRAME. The subject sits in the clear band of the label plate (plateBand,
//  lib/saver-clear.js) and is sized to stay inside it, in 16:9 and 9:16.
//
//  PAGE STATE. The saver adds one canvas and one style element and removes
//  both on exit. It touches no figure of the page.
//
//  PLATE. Title: the page. Sub: the shot. Params: its numbers. No code.
//
//  PURE (tests.mjs, node): makePlan, planShots, shotSeconds, wordData,
//  vocabTiles, vocabLayout, handsData, the *Follow and *Fit cameras and the
//  draw functions with a stub context.
//
//  grep -n targets
//    shot plan ............ "export function makePlan"
//    word shot ............ "export function wordData"
//    vocab shot ........... "export function vocabTiles"
//    hands shot ........... "export function handsData"
//    hook ................. "window.snSaver"
// ============================================================================
import { merge, expand, trace } from './tokens.js';
import { strokesOf, bounds, SPACE, rng } from '../pengpt/layout.js';
import { viewOf, project, rectOnScreen, springStep, newCam, inkProgress } from '../pengpt/saver.js';

export const GROUND = '#0e1520';
const TOKEN_COLOURS = ['#5b8cff', '#ff6b81', '#3fd08f', '#ffb13b', '#b184ff', '#33c7d4'];
const ROW_COLOURS = ['#9db8ff', '#ff9fae', '#7fe3b4', '#ffcd7a'];
const FADE = 0.45;
export const WORDS = ['hello', 'pencil', 'whisper', 'tokens', 'strokes', 'paper', 'cursive', 'garden', 'lantern', 'wonder', 'river', 'alphabet', 'signature', 'quick', 'ink', 'morning'];
export const PHRASES = ['a quick brown fox', 'good morning', 'hello world', 'small and clever', 'ink on paper', 'writing by hand', 'the cat sat down'];
export const KINDS = ['word', 'vocab', 'hands'];
export const VOCAB_COUNT = 72, HANDS_ROWS = 4, PITCH = 0.8;

// ── the plan (pure) ────────────────────────────────────────────────────────
function shuffle(a, r) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Seconds of a shot, 5 to 12.
export function shotSeconds(kind, calm, r) {
  const base = { word: 6.2, vocab: 8, hands: 9.2 }[kind] || 7;
  return Math.max(5, Math.min(12, +(base + calm * 2 + (r() - 0.5) * 1.8).toFixed(2)));
}

// An endless seeded plan. next() gives the next shot; filler() gives a vocab
// shot for a gap (it does not move the plan). The same seed and the same
// hand list give the same shots. A kind never follows itself and the content
// (word, token range, phrase) changes between two shots of a kind.
export function makePlan(seed, writers, calm = 0.7) {
  const r = rng((seed >>> 0) || 1), hands = shuffle(writers.slice().sort(), r);
  const ranges = [0, 1, 2, 3, 4, 5, 6].map((k) => Math.min(440, 72 * k));
  let kinds = [], words = [], froms = [], phrases = [], prev = '', n = 0, nHand = 0;
  const take = (list, make) => { if (!list.length) list.push(...make()); return list.shift(); };
  const vocab = () => ({ kind: 'vocab', from: take(froms, () => shuffle(ranges, r)), seconds: 0 });
  return {
    next() {
      if (!kinds.length) { kinds = shuffle(KINDS, r); if (kinds[0] === prev) kinds.push(kinds.shift()); }
      const kind = kinds.shift();
      prev = kind;
      let s;
      if (kind === 'word') s = { kind, word: take(words, () => shuffle(WORDS, r)), hand: r() < 0.4 ? 'sam' : hands[nHand++ % hands.length] };
      else if (kind === 'vocab') s = vocab();
      else s = { kind, phrase: take(phrases, () => shuffle(PHRASES, r)), hands: Array.from({ length: HANDS_ROWS }, () => hands[nHand++ % hands.length]), temperature: 0.2 };
      s.n = n++; s.seconds = shotSeconds(kind, calm, r);
      return s;
    },
    filler() { const s = vocab(); s.n = -1; s.seconds = shotSeconds('vocab', calm, r); return s; },
  };
}

export function planShots(seed, count, writers, calm = 0.7) {
  const p = makePlan(seed, writers, calm);
  return Array.from({ length: count }, () => p.next());
}

// ── word: tokens on the grid ───────────────────────────────────────────────
// m: the worker answer to a {tokens} job. M: {merges, T, grid}. Cell units.
export function wordData(m, M) {
  const base = expand(m.tokens[0] || [], M.merges), recs = trace(merge(base, M.merges), M.T);
  let lo = Infinity;
  for (const r of recs) for (const s of r.segs) for (const [x] of s) lo = Math.min(lo, x);
  if (lo === Infinity) lo = 0;
  recs.forEach((r) => { r.dx = -lo; });
  const ink = (m.ink[0] ? strokesOf(m.ink[0]) : []).map((s) => s.map(([x, y]) => [x / M.grid - lo, y / M.grid]));
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const tips = recs.map((r) => { const last = r.segs.length ? r.segs[r.segs.length - 1] : null, p = last ? last[last.length - 1] : r.to; return [p[0] + r.dx, p[1]]; });
  for (const r of recs) for (const s of r.segs.concat(r.air ? [r.air] : [])) for (const [x, y] of s) { x0 = Math.min(x0, x + r.dx); x1 = Math.max(x1, x + r.dx); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x0 === Infinity) { x0 = 0; x1 = 10; y0 = -4; y1 = 4; }
  const pad = 3;
  return { recs, ink, tips, box: { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad } };
}
// The pen window of a follow shot: 13 cells tall, 24 wide, centred on the tip;
// the scale fits both in the band and in the width.
export const wordScale = (v) => Math.min(v.bh / 14, v.W / 26);
export const wordRect = (tip) => ({ x: tip[0] - 12, y: tip[1] - 6.5, w: 24, h: 13 });
export const wordFollow = (tip, v) => ({ x: tip[0], y: tip[1], s: wordScale(v) });
export function boxFit(box, v, sMax) {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2, s: Math.min(0.92 * v.W / box.w, 0.92 * v.bh / box.h, sMax) };
}

// A line through the camera: pts in world units.
function line(g, cam, v, pts) {
  pts.forEach(([x, y], i) => { const [X, Y] = project(cam, v, x, y); if (i) g.lineTo(X, Y); else g.moveTo(X, Y); });
}
function gridLines(g, cam, v, step, colour) {
  if (cam.s * step < 5) return;
  const x0 = cam.x - v.W / 2 / cam.s, x1 = cam.x + v.W / 2 / cam.s, y0 = cam.y - v.mid / cam.s, y1 = cam.y + (v.H - v.mid) / cam.s;
  g.strokeStyle = colour; g.lineWidth = 1; g.beginPath();
  for (let x = Math.floor(x0 / step); x <= x1 / step; x++) { const [X] = project(cam, v, x * step, 0); g.moveTo(Math.round(X) + 0.5, 0); g.lineTo(Math.round(X) + 0.5, v.H); }
  for (let y = Math.floor(y0 / step); y <= y1 / step; y++) { const [, Y] = project(cam, v, 0, y * step); g.moveTo(0, Math.round(Y) + 0.5); g.lineTo(v.W, Math.round(Y) + 0.5); }
  g.stroke();
}

// step: how many tokens are drawn (a number). Returns the tip of the newest.
export function drawWord(g, D, step, cam, v) {
  const s = cam.s;
  g.lineCap = 'round'; g.lineJoin = 'round';
  gridLines(g, cam, v, 1, '#18232f');
  // The smooth ink that the walk stands for, under the tokens.
  g.strokeStyle = '#24344a'; g.lineWidth = Math.max(4, s * 0.9); g.beginPath();
  for (const st of D.ink) if (st.length > 1) line(g, cam, v, st);
  g.stroke();
  const n = Math.min(D.recs.length, Math.floor(step));
  D.recs.forEach((r, i) => {
    if (i >= n) return;
    const now = i === n - 1 && n < D.recs.length;
    if (r.air) { g.setLineDash([3, 4]); g.strokeStyle = '#5b6b80'; g.lineWidth = 1; g.beginPath(); line(g, cam, v, r.air.map(([x, y]) => [x + r.dx, y])); g.stroke(); g.setLineDash([]); }
    g.strokeStyle = g.fillStyle = TOKEN_COLOURS[i % TOKEN_COLOURS.length];
    g.lineWidth = now ? Math.max(4.5, s * 0.42) : Math.max(1.8, Math.min(4, s * 0.28));
    for (const sg of r.segs) {
      g.beginPath();
      if (sg.length === 1) { const [X, Y] = project(cam, v, sg[0][0] + r.dx, sg[0][1]); g.arc(X, Y, g.lineWidth * 0.6, 0, 7); g.fill(); } else { line(g, cam, v, sg.map(([x, y]) => [x + r.dx, y])); g.stroke(); }
    }
    if (r.segs.length && s >= 4) { const [x, y] = r.segs[0][0], [X, Y] = project(cam, v, x + r.dx, y); g.beginPath(); g.arc(X, Y, Math.min(3.5, s * 0.3), 0, 7); g.fill(); }
  });
  return D.tips[Math.max(0, n - 1)] || [0, 0];
}

// ── vocab: the learned tokens as tiles ─────────────────────────────────────
// One entry per merge: polylines in tile units (about -0.4 to 0.4), as the
// vocabulary figure scales them.
export function vocabTiles(M) {
  const n = M.merges.length / 3, out = [];
  for (let k = 0; k < n; k++) {
    const r = trace([10 + k], M.T, { x: 0, y: 0, down: true })[0], all = r.segs.concat(r.air ? [r.air] : []);
    let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
    for (const s of all) for (const [x, y] of s) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const sc = 0.76 / Math.max(x1 - x0, y1 - y0, 1), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, f = ([x, y]) => [(x - cx) * sc, (y - cy) * sc];
    out.push({ segs: r.segs.map((s) => s.map(f)), air: r.air ? r.air.map(f) : null, dot: r.dot ? f(r.dot) : null });
  }
  return out;
}
export const vocabCols = (aspect) => (aspect >= 1.1 ? 24 : 12);
export const vocabPos = (k, cols) => [(k % cols) + 0.5, Math.floor(k / cols) + 0.5];
// Row in work: the whole row width in view, a little under 2.6 rows tall.
export function vocabFollow(k, cols, v) {
  const [, y] = vocabPos(k, cols);
  return { x: cols / 2, y, s: Math.min(0.94 * v.W / cols, v.bh / 2.6) };
}
export const vocabRect = (k, cols) => ({ x: 0, y: Math.floor(k / cols), w: cols, h: 1 });
// Nine rows that end with the last tile shown (or begin at row 0).
export function vocabBox(from, count, cols) {
  const last = Math.floor((from + count - 1) / cols), top = Math.max(0, last - 8);
  return { x: -0.3, y: top - 0.1, w: cols + 0.6, h: last - top + 1.2 };
}

// upto: how many tokens of the shot are shown (float); the tiles before from are shown complete.
export function drawVocab(g, tiles, cols, from, count, upto, cam, v) {
  const s = cam.s, k0 = Math.max(0, Math.floor((cam.y - v.mid / s) * cols) - cols), k1 = Math.min(tiles.length, Math.ceil((cam.y + (v.H - v.mid) / s) * cols + cols));
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = '#18232f'; g.lineWidth = 1; g.beginPath();
  for (let k = k0; k < k1; k++) { const [x, y] = vocabPos(k, cols), [X, Y] = project(cam, v, x - 0.5, y - 0.5); g.rect(X + 1, Y + 1, s - 2, s - 2); }
  g.stroke();
  const shown = from + Math.floor(upto);
  for (let k = k0; k < k1; k++) {
    if (k >= shown) break;
    const t = tiles[k], [x, y] = vocabPos(k, cols), nowT = k === shown - 1 && upto < count, old = k < from;
    if (nowT) { const [X, Y] = project(cam, v, x - 0.5, y - 0.5); g.fillStyle = '#1c3a63'; g.fillRect(X + 1, Y + 1, s - 2, s - 2); }
    const at = (p) => project(cam, v, x + p[0], y + p[1]);
    if (t.air) { g.strokeStyle = '#4a5870'; g.lineWidth = 1; g.setLineDash([2, 3]); g.beginPath(); t.air.forEach((p, i) => { const [X, Y] = at(p); if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }); g.stroke(); g.setLineDash([]); }
    g.strokeStyle = old ? '#8fa6c4' : '#dcebff'; g.lineWidth = Math.max(1.4, Math.min(4, s * 0.03));
    for (const sg of t.segs) { g.beginPath(); sg.forEach((p, i) => { const [X, Y] = at(p); if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }); if (sg.length === 1) { const [X, Y] = at(sg[0]); g.lineTo(X + 0.1, Y); } g.stroke(); }
    if (t.dot) { const [X, Y] = at(t.dot); g.fillStyle = '#ff7a6b'; g.beginPath(); g.arc(X, Y, Math.max(1.5, Math.min(3.5, s * 0.03)), 0, 7); g.fill(); }
  }
  return shown - 1;
}

// ── hands: one phrase, several hands ───────────────────────────────────────
// rows: [{label, words: [Float32Array]}]. Model units; row r has its baseline at r * PITCH.
export function handsData(rows) {
  const strokes = [], cum = [], marks = [];
  let n = 0, x1 = 0;
  rows.forEach((row, r) => {
    let x = 0.15;
    const first = strokes.length;
    for (const p of row.words) {
      if (!p || !p.length) continue;
      const { lo, hi } = bounds(p);
      for (const st of strokesOf(p, x - lo, r * PITCH)) { strokes.push(st); n += st.length; cum.push(n); }
      x += hi - lo + SPACE;
    }
    x1 = Math.max(x1, x);
    marks.push({ label: row.label, y: r * PITCH, first, colour: ROW_COLOURS[r % ROW_COLOURS.length] });
  });
  const lab = 1.6, box = { x: -lab, y: -0.55, w: x1 + lab + 0.2, h: (rows.length - 1) * PITCH + 0.95 };
  return { strokes, cum, total: n, marks, x1, box, geo: { left: 0, top: 0 } };
}
export const handsScale = (v) => Math.min(v.bh / 1.9, v.W / 2.6);
export const handsRect = (tip) => ({ x: tip[0] - 0.3, y: tip[1] - 0.5, w: 0.6, h: 0.95 });
// The pen's row in view; across, the phrase when it fits, else the pen.
export function handsFollow(tip, D, v) {
  const s = handsScale(v), half = v.W / (2 * s), x0 = D.box.x + 1.2, x1 = D.x1 + 0.15;
  const x = 2 * half >= x1 - x0 ? (x0 + x1) / 2 : Math.max(x0 + half, Math.min(x1 - half, tip[0]));
  return { x, y: tip[1] - 0.1, s };
}

export function drawHands(g, D, n, cam, v) {
  const s = cam.s, pr = inkProgress(D, n);
  g.save();
  g.fillStyle = '#9aa8bb'; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.font = `italic ${Math.max(9, 0.2 * s)}px Georgia, serif`;
  g.strokeStyle = '#1d2a3a'; g.lineWidth = 1; g.beginPath();
  D.marks.forEach((m) => { const [a, y] = project(cam, v, -1.5, m.y), [b] = project(cam, v, D.x1 + 0.1, 0); g.moveTo(a, y); g.lineTo(b, y); });
  g.stroke();
  D.marks.forEach((m, r) => { if (m.first <= pr.full) { const [x, y] = project(cam, v, -0.05, m.y); g.fillStyle = '#9aa8bb'; g.fillText(m.label, x, y); } });
  g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = Math.max(1.5, Math.min(6, 0.02 * s));
  D.marks.forEach((m, r) => {
    const end = r + 1 < D.marks.length ? D.marks[r + 1].first : D.strokes.length;
    g.strokeStyle = m.colour; g.beginPath();
    for (let k = m.first; k < end && k <= pr.full; k++) {
      const st = D.strokes[k], c = k < pr.full ? st.length : pr.part;
      if (c < 1) continue;
      line(g, cam, v, st.slice(0, c));
      if (c === 1) { const [X, Y] = project(cam, v, st[0][0], st[0][1]); g.lineTo(X + 0.1, Y); }
    }
    g.stroke();
  });
  g.restore();
  return pr.tip;
}

// ── the hook ───────────────────────────────────────────────────────────────
// api (main.js): { ask(kind, req) -> Promise, model() -> {writers, merges, grid, T} or null }
export function installSaver(api) {
  let S = null, tiles = null;

  function prepare(plan) {
    const M = api.model();
    if (plan.kind === 'vocab') { tiles = tiles || vocabTiles(M); return Promise.resolve({ tiles }); }
    if (plan.kind === 'word') return api.ask('tokens', { text: plan.word, writer: plan.hand, temperature: 0, seed: 0 }).then((m) => ({ D: wordData(m, M), tokens: (m.tokens[0] || []).length }));
    return Promise.all(plan.hands.map((h) => api.ask('write', { text: plan.phrase, writer: h, temperature: plan.temperature, seed: 0 }).then((words) => ({ label: h, words })))).then((rows) => ({ D: handsData(rows) }));
  }
  function queue(plan) {
    const job = { plan, data: null, err: false };
    prepare(plan).then((d) => { job.data = d; }, () => { job.err = true; });
    return job;
  }

  function label(shot) {
    const p = shot.plan, M = api.model();
    const info = p.kind === 'word' ? { sub: `The word "${p.word}" as ${shot.data.D.recs.length} stroke tokens on the grid, with the smooth ink under them.`, params: [{ name: 'hand', value: p.hand }, { name: 'tokens', value: String(shot.data.D.recs.length) }, { name: 'merges', value: String(M.merges.length / 3) }] }
      : p.kind === 'vocab' ? { sub: `${VOCAB_COUNT} of the ${M.merges.length / 3} stroke tokens that the model learned, revealed in order.`, params: [{ name: 'first token', value: String(10 + p.from) }, { name: 'tokens', value: String(VOCAB_COUNT) }] }
        : { sub: `"${p.phrase}" in ${p.hands.length} different hands, one under the other.`, params: p.hands.map((h, i) => ({ name: 'hand ' + (i + 1), value: h })) };
    S.label({ title: 'How PenGPT Writes', sub: info.sub, params: info.params, lines: ['A 6 MB transformer that holds a pen. The figures run the real model.'],
      anchor: () => S && S.box ? { x: S.box.x + S.box.w / 2, y: S.box.y + S.box.h / 2, w: S.box.w, h: S.box.h, lead: false } : null });
  }

  function begin(job, now, v) {
    const p = job.plan, shot = { plan: p, data: job.data, t0: now, dur: p.seconds, write: p.seconds * (p.kind === 'vocab' ? 0.72 : 0.68) };
    S.shot = shot;
    const D = job.data.D;
    if (p.kind === 'word') S.cam = newCam(wordFollow(D.tips[0] || [0, 0], v));
    else if (p.kind === 'vocab') S.cam = newCam(vocabFollow(p.from, vocabCols(v.W / v.H), v));
    else S.cam = newCam(handsFollow([0.15, 0], D, v));
    label(shot);
  }

  function frame(now) {
    if (!S) return;
    S.raf = requestAnimationFrame(frame);
    const c = S.canvas, dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    if (S.bandFn && now - S.bandAt > 300) { S.bandAt = now; S.band = S.bandFn(H); }
    const v = viewOf(W, H, S.band), dt = Math.min(0.05, Math.max(0.001, (now - (S.last || now)) / 1000)), g = c.getContext('2d');
    S.last = now;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = GROUND; g.fillRect(0, 0, W, H);
    const M = api.model();
    if (!M) { drawIdle(g, v); return; }
    if (!S.plan) { S.plan = makePlan(S.seed, M.writers, S.calm); S.job = queue(S.plan.next()); S.waitAt = now; }
    if (!S.shot) {
      let job = S.job;
      if (job.err) { job = S.job = queue(S.plan.next()); S.waitAt = now; }
      if (!job.data && job.plan.kind !== 'vocab' && now - S.waitAt > 2500) {
        // The worker is busy with the page's figures: a vocab shot fills the gap.
        if (!S.fill) S.fill = queue(S.plan.filler());
        if (S.fill.data) { job = S.fill; S.fill = null; } else job = null;
      } else if (!job.data) job = null;
      if (!job) { drawIdle(g, v); return; }
      if (job === S.job) { S.job = queue(S.plan.next()); S.waitAt = now; }
      begin(job, now, v);
    }
    const shot = S.shot, p = shot.plan, el = (now - shot.t0) / 1000, w = Math.min(1, el / shot.write), D = shot.data.D;
    let tg, subj;
    if (p.kind === 'word') {
      const step = D.recs.length * w, tip = D.tips[Math.max(0, Math.min(D.recs.length, Math.floor(step)) - 1)] || [0, 0];
      tg = el < shot.write ? wordFollow(tip, v) : boxFit(D.box, v, wordScale(v));
      springStep(S.cam, tg, dt);
      drawWord(g, D, step, S.cam, v);
      subj = el < shot.write ? wordRect(tip) : D.box;
    } else if (p.kind === 'vocab') {
      const cols = vocabCols(W / H), upto = VOCAB_COUNT * w, head = Math.min(511, p.from + Math.max(0, Math.floor(upto) - 1));
      tg = el < shot.write ? vocabFollow(head, cols, v) : boxFit(vocabBox(p.from, VOCAB_COUNT, cols), v, vocabFollow(head, cols, v).s);
      springStep(S.cam, tg, dt, 1.8);
      drawVocab(g, shot.data.tiles || tiles, cols, p.from, VOCAB_COUNT, upto, S.cam, v);
      subj = el < shot.write ? vocabRect(head, cols) : vocabBox(p.from, VOCAB_COUNT, cols);
    } else {
      const tip = inkProgress(D, D.total * w).tip;
      tg = el < shot.write ? handsFollow(tip, D, v) : boxFit(D.box, v, handsScale(v));
      springStep(S.cam, tg, dt, 2);
      drawHands(g, D, D.total * w, S.cam, v);
      subj = el < shot.write ? handsRect(tip) : D.box;
    }
    const a = rectOnScreen(S.cam, v, subj);
    S.box = { x: a.x0, y: a.y0, w: a.x1 - a.x0, h: a.y1 - a.y0 };
    const f = Math.max(0, Math.min(1, el < FADE ? 1 - el / FADE : el > shot.dur - FADE ? (el - (shot.dur - FADE)) / FADE : 0));
    if (f > 0) { g.globalAlpha = f; g.fillStyle = GROUND; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    if (el >= shot.dur) { S.shot = null; S.box = null; }
  }

  // The empty grid while the model downloads (or the next shot is made).
  function drawIdle(g, v) {
    const cam = { x: 0, y: 0, s: Math.max(14, wordScale(v)) };
    gridLines(g, cam, v, 1, '#18232f');
  }

  window.snSaver = {
    enter(o = {}) {
      if (S) this.exit();
      const st = document.createElement('style');
      st.textContent = 'html,body{cursor:none;overflow:hidden}#peSaver{position:fixed;inset:0;width:100vw;height:100vh;display:block;z-index:100;background:' + GROUND + '}';
      document.head.append(st);
      const canvas = document.createElement('canvas'); canvas.id = 'peSaver';
      document.body.append(canvas);
      S = { calm: Math.max(0, Math.min(1, o.calm ?? 0.7)), seed: (o.seed >>> 0) || ((Date.now() & 0xffffff) + 1), canvas, style: st,
        label: typeof o.label === 'function' ? o.label : () => {}, plan: null, job: null, fill: null, shot: null, cam: null, box: null, band: null, bandFn: null, bandAt: 0, last: 0, waitAt: 0 };
      import('../../lib/saver-clear.js').then((m) => { if (S) S.bandFn = m.plateBand; }).catch(() => { /* no shell: the centre band */ });
      S.raf = requestAnimationFrame(frame);
      return { canvas, warmupMs: 1200 };
    },
    exit() {
      if (!S) return;
      cancelAnimationFrame(S.raf);
      try { S.label(null); } catch (e) { /* the shell is gone */ }
      S.canvas.remove(); S.style.remove();
      S = null;
    },
    // For checks: the shot on screen.
    debug() { return S && S.shot ? { n: S.shot.plan.n, kind: S.shot.plan.kind, seconds: S.shot.dur, box: S.box, band: S.band } : null; },
  };
}
