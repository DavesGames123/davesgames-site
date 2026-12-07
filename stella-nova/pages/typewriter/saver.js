// ============================================================================
//  TYPEWRITER  ·  saver.js — the screensaver hook: the typewriter types a page by itself
// ----------------------------------------------------------------------------
//  This module sets window.snSaver = { enter, exit, debug, cut } (the protocol
//  is in lib/screensaver.js). index.html loads it after main.js. It touches
//  nothing of the page: the saver has its own machine.js carriage and sheet,
//  and draws on its own full-viewport canvas (#sn-typewriter-saver, in the
//  document), which exit() removes. The visitor's page, keys, toggles and
//  sheet are never changed. No sound is made.
//
//  enter({ calm, seconds, caption, seed }) -> { canvas, warmupMs }
//
//  WHAT IT SHOWS
//    The real machine.js (margins, bell column, carriage return, backspace
//    and overstrike) and the real ink.js (every strike, per pixel) type
//    seeded passages at a human rhythm: faster keys hit harder, now and then
//    a wrong key is backspaced and X-ed out, the line ends at the bell and the
//    carriage returns. When the sheet is full a new one is rolled in.
//    SHOTS (a seeded shuffle of four, 6 to 12 s each, never the same twice)
//      close .... the print point, about three inches wide
//      macro .... the last letters, the struck ink at its largest
//      page ..... the sheet as it fills
//      push ..... a slow push along a finished line
//    The ink is drawn at the pixel size of the shot: every strike is rendered
//    by ink.js at a pixel density (ppi level) at or above what the screen
//    needs, and only ever scaled down. No cached raster is scaled up.
//    plateBand(h) from lib/saver-clear.js gives the clear band of the label
//    plate; the subject box of each shot is fitted inside it.
//
//  The pure parts have no DOM and run in node (tests.mjs).
//
//  GREP MAP
//    export function rng .............. seeded random
//    export const PASSAGES ............ the text (own lines and public domain)
//    export function typeScript ....... passage -> timed key events
//    export function makePlan ......... the seeded shot list
//    export function viewFor .......... camera centre and scale for a shot
//    export function levelFor ......... ppi level for a screen need
//    export function strikeBuffer ..... one strike as pixels at a ppi level
//    export function createDirector ... machine, script, camera (no DOM)
//    function createRenderer .......... the canvas drawing (browser only)
//    window.snSaver ................... the browser hook
// ============================================================================
import { createMachine } from './machine.js';
import { strikeParams, strikeTiles, applyTiles, tileBounds, pressureFromInterval, makePaper } from './ink.js';

const hasDOM = typeof document !== 'undefined';
export const DUR = [6, 12];
export const KINDS = ['close', 'macro', 'page', 'push'];
export const GAP = [0.07, 1.6];                 // s between two key events (a fast typist to a carriage return)
export const LEVELS = [96, 144, 216, 324, 486, 730, 1100, 1650, 2500];   // ppi levels the ink is drawn at
const PAGE_W = 8.5;                             // inches (letter)

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const shuffle = (r, a) => { const o = a.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// own lines and public-domain text (no brand names)
export const PASSAGES = [
  "It was a bright cold day in April, and the clocks were striking thirteen. The wind came down the street in long gusts and the lamps were lit early.",
  "Call me Ishmael. Some years ago, never mind how long precisely, I thought I would sail about a little and see the watery part of the world.",
  "Dear Sir, the parcel you sent on Tuesday arrived this morning and everything inside was safe. Please thank the packers for their care, and send the next one in the same way.",
  "The quick brown fox jumps over the lazy dog. Pack my box with five dozen liquor jugs. How vexingly quick daft zebras jump!",
  "A stitch in time saves nine. Fortune favours the bold, but only the patient finish the page. Small things, done well, last a long while.",
  "Morning mist lay over the harbour. The boats rocked at their ropes, and gulls walked along the wet stones while the town woke up and lit its stoves.",
  "Memo: the meeting moves to nine on Monday. Bring the figures for the spring term, a pencil, and the keys to the store room.",
  "The carriage runs to the right as each letter is struck. When the bell rings the line is nearly full, so finish the word, then return the carriage and begin again.",
  "Rain fell all night on the slate roofs. By dawn the river had risen to the second step, and the market women carried their baskets high.",
  "We hold these small habits dear: a clean sheet, a fresh ribbon, a steady hand, and an hour with no telephone to interrupt the work.",
];

// ---- typing script --------------------------------------------------------------
const KB_ROWS = ['1234567890-=', 'qwertyuiop[]', "asdfghjkl;'", 'zxcvbnm,./'];
export function neighbours(ch) {
  const c = ch.toLowerCase();
  for (let r = 0; r < KB_ROWS.length; r++) {
    const i = KB_ROWS[r].indexOf(c); if (i < 0) continue;
    const out = []; for (const d of [-1, 1]) { const n = KB_ROWS[r][i + d]; if (n && /[a-z]/.test(n)) out.push(n); }
    return out;
  }
  return [];
}
const LM = 10, RM = 75, BELL = RM - 8;   // machine.js defaults for a letter sheet: left margin, right margin, bell column

// A passage -> [{ t, kind: 'char'|'space'|'back'|'cr', ch, dt (ms since the previous key), pressure }].
// t is seconds from the start of the passage. The lines are broken by the bell
// rule: when the carriage has passed the bell column, the next word break is a
// carriage return; a word that would not fit before the margin starts a new line.
// opts: { pace (s), mistake (chance per letter), col (start column), paragraph }
export function typeScript(text, r, { pace = 0.17, mistake = 0.03, col = LM, paragraph = true } = {}) {
  const ev = []; let t = 0, prevT = null;
  const push = (kind, ch, gap, pr) => {
    t += clamp(gap, GAP[0], GAP[1]);
    const dt = prevT === null ? Infinity : (t - prevT) * 1000; prevT = t;
    const pressure = pr ?? clamp(pressureFromInterval(dt) * (0.82 + 0.34 * r()), 0.3, 1);
    ev.push({ t: +t.toFixed(3), kind, ch, dt: isFinite(dt) ? +dt.toFixed(1) : null, pressure: +pressure.toFixed(3) });
  };
  const nl = () => { push('cr', null, 0.35 + 0.2 * r(), 0.5); t += 0.55 + 0.2 * r(); col = LM; prevT = null; };   // the carriage runs home
  const words = text.split(' ').filter(Boolean);
  let first = true;
  words.forEach((w, wi) => {
    if (col > LM && col + w.length + 2 > RM) nl();
    for (let i = 0; i < w.length; i++) {
      const ch = w[i];
      let g = pace * (0.7 + 0.6 * r());
      if (i === 0) g += 0.04 + 0.07 * r();
      if (/[A-Z]/.test(ch)) g += 0.07;
      if (first) { g = 0.5; first = false; }
      if (i >= 2 && i < w.length - 1 && /[a-z]/.test(ch) && r() < mistake) {
        const nb = neighbours(ch);
        if (nb.length) {
          push('char', nb[Math.floor(r() * nb.length)], g); col++;      // the wrong key
          push('back', null, 0.32 + 0.3 * r(), 0.3); col--;             // noticed: back one pitch
          push('char', 'x', 0.16 + 0.05 * r(), 0.85); col++;            // X it out, on top of the wrong letter
          g = 0.14 + 0.06 * r();
        }
      }
      push('char', ch, g); col++;
      if (/[.,;!?]/.test(ch) && i === w.length - 1) t += /[.!?]/.test(ch) ? 0.22 + 0.25 * r() : 0.1 + 0.1 * r();
    }
    if (wi < words.length - 1) {
      if (col >= BELL) nl();
      else { push('space', null, pace * (0.9 + 0.5 * r()), 0.5); col++; }
    }
  });
  if (paragraph) { nl(); nl(); }
  return ev;
}
export const scriptEnd = s => (s.length ? s[s.length - 1].t : 0);

// ---- the seeded plan ----------------------------------------------------------------
// A shuffled bag of the four kinds, again and again; the first of a new bag is
// never the last of the old one.
export function makePlan(seed, n = 60) {
  const r = rng(seed), out = [];
  let last = null;
  while (out.length < n) {
    const bag = shuffle(r, KINDS);
    if (bag[0] === last) { const j = 1 + Math.floor(r() * (bag.length - 1)); [bag[0], bag[j]] = [bag[j], bag[0]]; }
    for (const kind of bag) {
      const lo = kind === 'push' ? 8 : kind === 'macro' ? 6 : DUR[0], hi = kind === 'macro' ? 9.5 : DUR[1];
      const dur = +(lo + r() * (hi - lo)).toFixed(2);
      out.push({ kind, dur, dir: r() < 0.5 ? -1 : 1, zoom: +(0.88 + r() * 0.12).toFixed(3), lean: +((r() - 0.5) * 0.5).toFixed(3) });
      last = kind;
      if (out.length >= n) break;
    }
  }
  return out;
}
export const passageOrder = seed => shuffle(rng((seed >>> 0) ^ 0x5bd1e995), PASSAGES.map((_, i) => i));

// ---- framing (pure) ------------------------------------------------------------------
// h: canvas CSS height, band: plateBand(h) or null. -> { clear, mid } the height of the clear
// band and the screen y of its centre
export function bandFrame(h, band) {
  if (!band || !(h > 0)) return { clear: h, mid: h / 2 };
  const t = Math.max(0, band.t), b = Math.max(0, band.b), clear = Math.max(h * 0.3, h - t - b);
  return { clear, mid: t + (h - t - b) / 2 };
}
// css px per inch so a box bw x bh inches fits the clear band and 94% of the width
export const fitScale = (bw, bh, w, clear) => Math.min(0.94 * w / bw, 0.92 * clear / bh);
// The inch box that is the subject of a shot. st = { px, py (print point, inches), line: { y, x0, x1 } | null }
export const SUBJECT = { close: [1.15, 0.57], macro: [0.55, 0.30], push: [1.4, 0.36] };
// -> { cx, cy, S } : the page point at the centre of the clear band and css px per inch
export function viewFor(kind, st, w, h, band, u = 0, zoom = 1) {
  const bf = bandFrame(h, band);
  if (kind === 'page') {
    const S = Math.min(0.94 * w / (PAGE_W - 0.4), 0.95 * bf.clear / 6.0) * zoom;
    const half = bf.clear / S / 2;
    return { cx: PAGE_W / 2, cy: Math.max(st.py + 0.8 - half, half - 0.5), S, mid: bf.mid };
  }
  if (kind === 'push' && st.line) {
    const [bw, bh] = SUBJECT.push, S = fitScale(bw, bh, w, bf.clear) * zoom, e = u * u * (3 - 2 * u);
    const x0 = st.line.x0 + bw * 0.4, x1 = Math.max(x0, st.line.x1 - bw * 0.4);
    return { cx: x0 + (x1 - x0) * e, cy: st.line.y - 0.07, S, mid: bf.mid };
  }
  const k = kind === 'macro' ? 'macro' : 'close', [bw, bh] = SUBJECT[k], S = fitScale(bw, bh, w, bf.clear) * zoom;
  return { cx: st.px - bw * 0.36, cy: st.py - 0.07, S, mid: bf.mid };
}

// ---- the ink at a ppi level --------------------------------------------------------------
// the smallest level at or above the device pixels per inch the screen needs
export function levelFor(needPpi) { for (const l of LEVELS) if (l >= needPpi) return l; return LEVELS[LEVELS.length - 1]; }
// One strike (ink, red shadow and dent, as ink.js makes them) as opaque RGBA that is white where
// nothing was struck, so a multiply draw puts exactly ink.js' result on the paper.
// strike = { ch, col, row, sp, ribbon }. -> { x, y, w, h (inches), px: {w,h}, data } or null
export function strikeBuffer(strike, ppi) {
  const list = strikeTiles(strike.ch, strike.sp, strike.ribbon || 'black', ppi, strike.col * ppi / 10, strike.row * ppi / 12);
  if (!list.length) return null;
  const b = tileBounds(list), w = Math.max(1, Math.ceil(b.x1 - b.x0)), h = Math.max(1, Math.ceil(b.y1 - b.y0));
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  applyTiles({ w, h, data }, list.map(e => ({ ...e, tile: { ...e.tile, x0: e.tile.x0 - b.x0, y0: e.tile.y0 - b.y0 } })));
  return { x: b.x0 / ppi, y: b.y0 / ppi, w: w / ppi, h: h / ppi, px: { w, h }, data };
}

// ---- the director: machine, script, camera (no DOM) ----------------------------------------------
// env = { size() -> { w, h }, band() -> plateBand or null }
export function createDirector(env, o = {}) {
  const seed = (o.seed >>> 0) || ((Math.random() * 2 ** 32) >>> 0);
  const plan = makePlan(seed, 90), order = passageOrder(seed);
  const calm = clamp(o.calm ?? 0.6, 0, 1), pace = 0.17 + 0.05 * calm;
  let machine = createMachine({ paper: 'letter' }), sheetId = 0, strikes = [], strikeN = 0, wear = 0, sheetSeed = (seed + 7919) >>> 0;
  let n = 0, shot = null, t = 0, shotT = 0, queue = [], qBase = 0, qi = 0, pn = 0, alive = true;
  let carX = machine.col, rowF = machine.row, crAnim = null, bar = null, bellT = -9, lastStrike = null, sheets = 1, rngS = rng(seed ^ 0x9e3779b9);
  const view = { cx: 5, cy: 2, S: 100, mid: 400 };
  let st = { px: 1, py: 1, line: null };

  function pressStrike(ch, pressure) {
    const ev = machine.type(ch);
    if (ev.type === 'blocked') return;
    const sp = strikeParams(sheetSeed, ch, strikeN++, pressure, wear++);
    const s = { ch, col: ev.col, row: ev.row, sp, ribbon: 'black', id: strikes.length };
    strikes.push(s); lastStrike = s;
    bar = { t0: t, ch, col: ev.col, row: ev.row };
    if (ev.bell) bellT = t;
  }
  function apply(e, instant) {
    if (e.kind === 'char') pressStrike(e.ch, e.pressure);
    else if (e.kind === 'space') machine.space();
    else if (e.kind === 'back') machine.backspace();
    else if (e.kind === 'cr') {
      const ev = machine.carriageReturn();
      if (!instant) { const dist = Math.max(0, ev.fromCol - ev.col); crAnim = { from: carX, to: ev.col, t0: t, dur: clamp(0.2 + dist * 0.006, 0.22, 0.7) }; }
    }
  }
  function nextPassage() {
    const text = PASSAGES[order[pn % order.length]]; pn++;
    const r = rng(seed + pn * 104729);
    return typeScript(text, r, { pace, mistake: 0.025 + 0.02 * r(), col: machine.col });
  }
  function lines() { return Math.floor((machine.bottomRow - machine.row) / machine.lineStep()); }
  function newSheet() { machine.newSheet(); sheetId++; sheets++; strikes = []; strikeN = 0; sheetSeed = (seed + 7919 * (sheetId + 1)) >>> 0; carX = machine.col; rowF = machine.row; lastStrike = null; crAnim = null; bar = null; }
  // type the first lines of a sheet at once, so the page already has body text
  function prefill(nLines) {
    const row0 = machine.row;
    while ((machine.row - row0) / machine.lineStep() < nLines && lines() > 8) { const s = nextPassage(); for (const e of s) apply(e, true); }
    carX = machine.col; rowF = machine.row; bar = null; crAnim = null;
  }
  function lineInfo() {
    // the latest finished row that holds a line of text
    const by = new Map();
    for (const s of strikes) { if (s.row >= machine.row - 1) continue; const a = by.get(s.row) || { n: 0, c0: 999, c1: 0 }; a.n++; a.c0 = Math.min(a.c0, s.col); a.c1 = Math.max(a.c1, s.col); by.set(s.row, a); }
    let best = null; for (const [row, a] of by) if (a.n >= 20 && (!best || row > best.row)) best = { row, ...a };
    return best ? { y: best.row / 12, x0: best.c0 / 10, x1: (best.c1 + 1) / 10 } : null;
  }
  function cut(kind) {
    if (!alive) return;
    if (kind) { const i = plan.findIndex((x, j) => j >= n && x.kind === kind); if (i >= 0) n = i; }
    shot = plan[n % plan.length]; n++; shotT = 0;
    if (lines() < 7 && !queue.length) newSheet();
    st.line = lineInfo();
    if (shot.kind === 'push' && !st.line) shot = { ...shot, kind: 'close' };
    update(0, true);
  }
  function update(dt, snap) {
    const { w, h } = env.size(), band = env.band ? env.band() : null;
    st.px = (carX + 0.5) / 10; st.py = rowF / 12;
    const u = clamp(shotT / shot.dur, 0, 1);
    const v = viewFor(shot.kind, st, w, h, band, u, shot.zoom);
    if (snap) { Object.assign(view, v); return; }
    const k = 1 - Math.exp(-dt / (shot.kind === 'push' ? 0.12 : 0.3));       // a gentle follow
    view.cx += (v.cx - view.cx) * k; view.cy += (v.cy - view.cy) * k; view.mid = v.mid;
    view.S *= Math.exp(Math.log(v.S / view.S) * (1 - Math.exp(-dt / 0.6)));
  }
  function tick(dt) {
    if (!alive) return;
    dt = clamp(dt || 0, 0, 0.1); t += dt; shotT += dt;
    if (qi >= queue.length) {
      if (lines() < 5 && lines() >= 0) { newSheet(); cut(); }
      queue = nextPassage(); qBase = t; qi = 0;
    }
    while (qi < queue.length && queue[qi].t + qBase <= t) apply(queue[qi++], false);
    if (crAnim) { const p = (t - crAnim.t0) / crAnim.dur; if (p >= 1) { carX = crAnim.to; crAnim = null; } else carX = crAnim.from + (crAnim.to - crAnim.from) * p * p * (3 - 2 * p); }
    else carX += (machine.col - carX) * (1 - Math.exp(-dt / 0.04));
    rowF += (machine.row - rowF) * (1 - Math.exp(-dt / 0.07));
    if (bar && t - bar.t0 > 0.17) bar = null;
    update(dt, false);
    if (shotT >= shot.dur) cut();
  }
  prefill(6 + Math.floor(rngS() * 14));
  cut();
  return {
    tick, cut, dispose() { alive = false; },
    get view() { return view; }, get shot() { return shot; }, get machine() { return machine; }, get strikes() { return strikes; }, get sheetId() { return sheetId; },
    get carX() { return carX; }, get rowF() { return rowF; }, get bar() { return bar; }, get bellT() { return bellT; }, get t() { return t; }, get sheets() { return sheets; },
    get u() { return clamp(shotT / shot.dur, 0, 1); }, get subjectState() { return { ...st }; },
    debug: () => ({ seed, n, shot: shot && shot.kind, t: +t.toFixed(2), shotT: +shotT.toFixed(2), strikes: strikes.length, sheet: sheetId, col: machine.col, row: machine.row, view: { ...view }, plan: plan.slice(0, 8).map(x => x.kind) }),
  };
}

// ---- the renderer (browser) -------------------------------------------------------------------
function createRenderer(canvas, dir) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const cache = new Map(); let cachePx = 0;
  const paperCv = document.createElement('canvas'); paperCv.width = paperCv.height = 512;
  { const p = makePaper(512, 512, 4242); paperCv.getContext('2d').putImageData(new ImageData(p.data, 512, 512), 0, 0); }
  let pattern = null, lastSheet = -1;
  const queue = [];
  function strikeCanvas(s, level, budget) {
    const key = s.id + ':' + dir.sheetId + ':' + level, hit = cache.get(key);
    if (hit !== undefined) return hit;
    if (budget.ms <= 0) return undefined;
    const t0 = performance.now();
    const b = strikeBuffer(s, level);
    let ent = null;
    if (b) {
      const cv = document.createElement('canvas'); cv.width = b.px.w; cv.height = b.px.h;
      cv.getContext('2d').putImageData(new ImageData(b.data, b.px.w, b.px.h), 0, 0);
      ent = { cv, x: b.x, y: b.y, w: b.w, h: b.h }; cachePx += b.px.w * b.px.h;
    }
    cache.set(key, ent);
    budget.ms -= performance.now() - t0;
    if (cachePx > 28e6) { let i = 0; for (const [k, v] of cache) { if (i++ > cache.size / 2) break; if (v) cachePx -= v.cv.width * v.cv.height; cache.delete(k); } }
    return ent;
  }
  // a strike is drawn from its own level or a finer one, never a coarser one
  function best(s, level, budget) {
    const e = strikeCanvas(s, level, budget);
    if (e !== undefined) return e;
    for (const l of LEVELS) if (l > level) { const f = cache.get(s.id + ':' + dir.sheetId + ':' + l); if (f !== undefined) return f; }
    return undefined;
  }
  function draw(now, budgetMs) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    const v = dir.view, S = v.S, ox = w / 2 - v.cx * S, oy = v.mid - v.cy * S;     // screen = page inch * S + o
    const budget = { ms: budgetMs };
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over';
    const g = ctx.createLinearGradient(0, 0, 0, bh); g.addColorStop(0, '#0d1018'); g.addColorStop(1, '#171b28'); ctx.fillStyle = g; ctx.fillRect(0, 0, bw, bh);
    const platenY = dir.rowF / 12 + 0.31;
    const world = () => ctx.setTransform(dpr * S, 0, 0, dpr * S, dpr * ox, dpr * oy);
    // the sheet, above the platen
    ctx.save(); world(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 18 * dpr; ctx.fillStyle = '#f3efe3'; ctx.fillRect(0, -40, PAGE_W, platenY + 40); ctx.restore();
    ctx.save(); world(); ctx.beginPath(); ctx.rect(0, -40, PAGE_W, platenY + 40); ctx.clip();
    if (!pattern) pattern = ctx.createPattern(paperCv, 'repeat');
    ctx.setTransform(1, 0, 0, 1, Math.round(dpr * ox), Math.round(dpr * oy)); ctx.fillStyle = pattern;       // the grain keeps its pixel size
    ctx.fillRect(-Math.round(dpr * ox), -Math.round(dpr * oy), bw, bh);
    // the ink, at the pixel size of this shot
    const level = levelFor(S * dpr), x0 = -ox / S - 0.3, x1 = (w - ox) / S + 0.3, y0 = -oy / S - 0.3, y1 = (h - oy) / S + 0.3;
    world(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.globalCompositeOperation = 'multiply';
    for (const s of dir.strikes) {
      const x = s.col / 10, y = s.row / 12;
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const e = best(s, level, budget);
      if (e) ctx.drawImage(e.cv, e.x, e.y, e.w, e.h);
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.restore();
    // paper curves round the platen
    world(); let gg = ctx.createLinearGradient(0, platenY - 0.5, 0, platenY); gg.addColorStop(0, 'rgba(0,0,0,0)'); gg.addColorStop(1, 'rgba(0,0,0,.30)');
    ctx.fillStyle = gg; ctx.fillRect(0, platenY - 0.5, PAGE_W, 0.5);
    // the platen, the scale and the body below it
    const px = (dir.carX + 0.5) / 10, pyl = dir.rowF / 12;
    gg = ctx.createLinearGradient(0, platenY, 0, platenY + 0.34); gg.addColorStop(0, '#08080a'); gg.addColorStop(0.25, '#3a3a42'); gg.addColorStop(0.5, '#1c1c21'); gg.addColorStop(1, '#050507');
    ctx.fillStyle = gg; ctx.fillRect(-60, platenY, 120, 0.34);
    ctx.fillStyle = '#d9d6cb'; ctx.fillRect(-60, platenY + 0.34, 120, 0.2);
    ctx.strokeStyle = '#2a2a2e'; ctx.lineWidth = 0.004; ctx.beginPath();
    for (let c = Math.max(0, Math.floor(x0 * 10)); c <= Math.min(85, Math.ceil(x1 * 10)); c++) { const xx = c / 10, len = c % 10 === 0 ? 0.09 : c % 5 === 0 ? 0.06 : 0.03; ctx.moveTo(xx, platenY + 0.34); ctx.lineTo(xx, platenY + 0.34 + len); }
    ctx.stroke();
    ctx.save(); ctx.scale(0.01, 0.01); ctx.fillStyle = '#2a2a2e'; ctx.font = '8px Inter,system-ui,sans-serif'; ctx.textAlign = 'center';
    if (S > 90) for (let c = Math.max(0, Math.ceil(x0 * 10 / 10) * 10); c <= Math.min(85, x1 * 10); c += 10) ctx.fillText(String(c), c * 10, (platenY + 0.34 + 0.17) * 100);
    ctx.restore();
    const stop = (c, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(c / 10 - 0.05, platenY + 0.54); ctx.lineTo(c / 10 + 0.05, platenY + 0.54); ctx.lineTo(c / 10, platenY + 0.43); ctx.fill(); };
    stop(10, '#c0392b'); stop(75, '#c0392b'); stop(67, '#d9a21b');
    // the bell rings at the margin marker (silent: a mark that swells)
    const bk = dir.t - dir.bellT;
    if (bk >= 0 && bk < 0.9) { ctx.strokeStyle = `rgba(255,214,102,${0.8 * (1 - bk / 0.9)})`; ctx.lineWidth = 0.012; ctx.beginPath(); ctx.arc(6.7, platenY + 0.49, 0.06 + 0.5 * bk, 0, 7); ctx.stroke(); }
    ctx.fillStyle = '#272c3c'; ctx.fillRect(-60, platenY + 0.55, 120, 80);
    // ribbon, type guide at the print point, and the typebar that has just struck
    ctx.fillStyle = '#17171c'; ctx.fillRect(px - 0.8, pyl + 0.08, 1.6, 0.1); ctx.fillStyle = '#26262e'; ctx.fillRect(px - 0.8, pyl + 0.08, 1.6, 0.02);
    for (const sx of [-0.12, 0.07]) { const gx = ctx.createLinearGradient(px + sx, 0, px + sx + 0.05, 0); gx.addColorStop(0, '#cfd5df'); gx.addColorStop(0.5, '#7d8594'); gx.addColorStop(1, '#4a505c'); ctx.fillStyle = gx; ctx.fillRect(px + sx, pyl - 0.08, 0.05, 0.34); }
    ctx.fillStyle = '#9aa2b0'; ctx.fillRect(px - 0.14, pyl - 0.11, 0.3, 0.04);
    const b = dir.bar;
    if (b) {
      const tt = (dir.t - b.t0) / 0.17, p = tt < 0.3 ? tt / 0.3 : tt < 0.45 ? 1 : 1 - (tt - 0.45) / 0.55, ep = p * p * (3 - 2 * p);
      const ox0 = px + 0.7 * (KB_X(b.ch) - 0.5), oy0 = platenY + 0.62, bx = ox0 + (px - ox0) * ep, by = oy0 + (pyl + 0.14 - oy0) * ep;
      ctx.lineCap = 'round'; ctx.strokeStyle = '#b9c0cc'; ctx.lineWidth = 0.04; ctx.beginPath(); ctx.moveTo(ox0, oy0); ctx.lineTo(bx, by); ctx.stroke();
      ctx.save(); ctx.translate(bx, by); ctx.rotate(Math.atan2(by - oy0, bx - ox0) + Math.PI / 2); ctx.fillStyle = '#d6dbe4'; ctx.fillRect(-0.04, -0.13, 0.08, 0.13); ctx.restore();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return { level, S, cache: cache.size, px: cachePx };
  }
  return { draw, cache };
}
function KB_X(ch) { for (const row of KB_ROWS) { const i = row.indexOf(ch.toLowerCase()); if (i >= 0) return (i + 0.5) / row.length; } return 0.5; }

// ---- the browser hook ---------------------------------------------------------------------------
if (hasDOM && typeof window !== 'undefined') {
  let run = null, canvas = null, raf = 0, bandFn = null, band = null, bandT = 0;
  window.snSaver = {
    async enter(o = {}) {
      if (run) window.snSaver.exit();
      window.snSaverActive = true;
      try { window.dispatchEvent(new CustomEvent('sn-saver-enter')); } catch (e) { /* old browser */ }
      canvas = document.createElement('canvas'); canvas.id = 'sn-typewriter-saver';
      canvas.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2147483000;display:block;cursor:none;background:#0d1018';
      document.body.appendChild(canvas);
      try { bandFn = (await import('../../lib/saver-clear.js')).plateBand; } catch (e) { bandFn = null; }
      const env = { size: () => ({ w: canvas.clientWidth || 1, h: canvas.clientHeight || 1 }), band: () => band };
      const dir = createDirector(env, o), rend = createRenderer(canvas, dir);
      run = { dir, rend };
      rend.draw(performance.now(), 600);                         // the first frame draws the ink of the first shot at once
      let last = performance.now(), info = null;
      const frame = now => {
        if (!run) return;
        raf = requestAnimationFrame(frame);
        const dt = Math.min(0.1, (now - last) / 1000); last = now;
        if (bandFn && (bandT += dt) > 0.5) { bandT = 0; try { band = bandFn(canvas.clientHeight); } catch (e) { band = null; } }
        dir.tick(dt); info = rend.draw(now, 9);
      };
      raf = requestAnimationFrame(frame);
      return { canvas, warmupMs: 800 };
    },
    exit() {
      if (!run) return;
      run.dir.dispose(); run = null; cancelAnimationFrame(raf);
      if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
      canvas = null; window.snSaverActive = false;
      try { window.dispatchEvent(new CustomEvent('sn-saver-exit')); } catch (e) { /* old browser */ }
    },
    debug: () => (run ? run.dir.debug() : null),
    cut: kind => { if (run) run.dir.cut(kind); },
  };
}
