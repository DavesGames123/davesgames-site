// ============================================================================
//  pages/typewriter/main.js — the Typewriter page: scene, keys, input, save, print
// ----------------------------------------------------------------------------
//  The page is a 1632 x 2112 canvas (192 pixels an inch). ink.js strikes into
//  its pixels. The scene canvas shows a window of it: the carriage and paper
//  move left one pitch per character while the print point stays in the
//  centre. machine.js holds the rules. Nothing typed is stored or sent.
//
//  GREP MAP
//    grep -n 'STATE'        page buffer, machine, ribbon, wear
//    grep -n 'ACTIONS'      strike, space, backspace, tab, return, release
//    grep -n 'SCENE'        the sheet and the cached layers; scene.js draws the machine
//    grep -n 'KEYS'         the drawn round keys and their hit test
//    grep -n 'INPUT'        keydown (desktop), beforeinput and input (phone)
//    grep -n 'EXPORT'       save PNG, print
// ============================================================================
import { createMachine, PAPERS, shiftChar, applyCaps, normalizeChar, baseKey, isShifted } from './machine.js';
import { SWING_MS, STRIKE_MS, DRAIN_MS, strikeLevel, ribbonLevel, returnPlan, returnState, approach, canRepeat } from './motion.js';
import { makePaper, strikeParams, strikeTiles, applyTiles, tileBounds, pressureFromInterval, wearFactor } from './ink.js';
import { glyphSegments } from './glyphs.js';
import { createSound } from './sound.js';
import { G, drawRoom, drawPlaten, drawPaperShade, drawBody, drawCarriage, drawWorks } from './scene.js';

const $ = (id) => document.getElementById(id);
const PPI = 192, PITCH = PPI / 10, ROWPX = PPI / 12;          // page pixels: a column, a twelfth of an inch
const K = 0.5;                                                // css pixels per page pixel (96 css ppi)
const PITCH_C = PITCH * K, ROW_C = ROWPX * K;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sound = createSound();
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {   // older Safari
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
}

// ---- STATE ------------------------------------------------------------------
const seed = (Math.random() * 4294967295) >>> 0;
let machine = createMachine({ paper: 'letter' });
let ribbon = 'black', wearCount = 0, strikeCount = 0, sheetSeed = seed;
let pageCanvas, pageCtx, pageImg, pageBuf, PW = 0, PH = 0;
let carX = machine.col, rowF = machine.row;
let crAnim = null, feedAnim = null, bar = null, queue = [];
let shiftOn = false, firstKey = false, lastKeyAt = -1e9, downAt = 0, lastRun = 0, lastFrame = 0, lastDrain = 0;
const keyDown = new Map();     // char -> time of press, for the key animation
let lockFlash = 0, shiftHeld = false;

function newPage() {
  const p = PAPERS[machine.paperKey];
  PW = Math.round(p.cols * PITCH); PH = Math.round(p.rows * ROWPX);
  pageCanvas = document.createElement('canvas'); pageCanvas.width = PW; pageCanvas.height = PH;
  pageCtx = pageCanvas.getContext('2d');
  sheetSeed = (seed + machine.pageNo * 7919) >>> 0;
  const paper = makePaper(PW, PH, sheetSeed);
  pageBuf = paper;                                   // ink.js writes these pixels ({ w, h, data })
  pageImg = new ImageData(paper.data, PW, PH);       // the same pixels, for putImageData
  pageCtx.putImageData(pageImg, 0, 0);
}

// ---- ACTIONS ----------------------------------------------------------------
const statusEl = () => $('status');
function say(msg, warn) { const s = statusEl(); s.textContent = msg; s.classList.toggle('warn', !!warn); }
function readout() {
  const m = machine;
  $('readout').textContent = `Sheet ${m.pageNo} · line ${m.lineNo()} of ${m.linesPerPage()} · column ${m.column()} · ${m.totalStrikes} characters`;
}
function noteKey() {
  if (!firstKey) { firstKey = true; $('hint').hidden = true; }
}
function pressAnim(ch) { keyDown.set(ch, performance.now()); keysDirty = true; }
const MARGIN_MSG = 'The keys are locked at the margin. Press Margin release, or Return.';
function blocked(msg) { sound.lockClick(); lockFlash = performance.now(); say(msg, true); kick(); }
// The slug reaches the paper: only now does the ink show and the bell ring.
function land() {
  if (!bar || bar.landed) return;
  bar.landed = true;
  const list = bar.list;
  applyTiles(pageBuf, list);
  if (list.length) {
    const b = tileBounds(list), x = clamp(b.x0, 0, PW), y = clamp(b.y0, 0, PH);
    pageCtx.putImageData(pageImg, 0, 0, x, y, clamp(b.x1, 0, PW) - x, clamp(b.y1, 0, PH) - y);
  }
  if (bar.bell) { sound.bell(); say('Ding. 8 columns to the right margin.'); }
  else if (bar.locked) say('Right margin: the keys are locked. Margin release, or Return.', true);
  else say('');
}

function strike(ch, dt) {
  land();                                                  // the bar before this one is on the paper first
  const ev = machine.type(ch);
  if (ev.type === 'blocked') { blocked(MARGIN_MSG); return; }
  const pressure = pressureFromInterval(dt);
  const sp = strikeParams(sheetSeed, ch, strikeCount++, pressure, wearCount);
  const list = strikeTiles(ch, sp, ribbon, PPI, ev.col * PITCH, ev.row * ROWPX);
  if (ribbon !== 'stencil') wearCount++;
  sound.clack(pressure, SWING_MS / 1000);
  bar = { t0: performance.now(), ch, col: ev.col, list, bell: ev.bell, locked: ev.locked, landed: false };
  pressAnim(baseKey(ch)); if (isShifted(ch)) pressAnim('shift');
  after();
}
function space() {
  land();
  const ev = machine.space();
  if (ev.type === 'blocked') { blocked(MARGIN_MSG); return; }
  sound.thunk(); pressAnim(' ');
  if (ev.bell) { sound.bell(); say('Ding. 8 columns to the right margin.'); }
  after();
}
function backspace() {
  land(); pressAnim('back');
  if (machine.backspace().type === 'blocked') { blocked('The carriage is at the left margin. Press Margin release to go past it.'); return; }
  sound.clack(0.25); say(''); after();
}
function tab() {
  land(); pressAnim('tab');
  const ev = machine.tab();
  if (ev.type === 'blocked') { blocked(MARGIN_MSG); return; }
  sound.zip(0.12); if (ev.bell) sound.bell(); after();
}
function release() { land(); pressAnim('release'); machine.marginRelease(); sound.lockClick(); say('Margin released: you may type past the margin until you return the carriage.'); after(); }
function startReturn(from, to, oldRow) { crAnim = { ...returnPlan(from, to), t0: performance.now(), oldRow }; }
function carriageReturn() {
  land(); pressAnim('cr');
  const from = carX, row = rowF;
  const ev = machine.carriageReturn();
  startReturn(from, ev.col, row);
  sound.zip((crAnim.feedMs + crAnim.sweepMs) / 1000); say('');
  if (ev.feed) feedPage();
  after();
}
function snapshot() {
  const old = document.createElement('canvas'); old.width = PW; old.height = PH; old.getContext('2d').drawImage(pageCanvas, 0, 0); return old;
}
function feedPage() {
  feedAnim = { old: snapshot(), t0: performance.now(), dur: 650, oldRow: rowF };
  newPage(); say('Sheet full: a new sheet is rolled in.');
}
function newSheet() {
  land(); bar = null; queue = [];
  const old = snapshot(), oldRow = rowF; machine.newSheet(); newPage();
  feedAnim = { old, t0: performance.now(), dur: 650, oldRow }; startReturn(carX, machine.col, rowF);
  sound.zip(0.3); say('New sheet.'); after();
}
function after() { readout(); kick(); }

function run(a) {
  if (crAnim || feedAnim || (queue.length && !a.queued)) { if (queue.length < 12) { a.queued = true; queue.push(a); kick(); } return; }
  noteKey();
  if (a.kind === 'char') {
    const ch = normalizeChar(a.ch);
    if (ch === ' ') space(); else if (glyphSegments(ch)) strike(ch, a.dt); else say('This machine has no key for that character.');
  }
  else if (a.kind === 'space') space(); else if (a.kind === 'back') backspace(); else if (a.kind === 'tab') tab();
  else if (a.kind === 'cr') carriageReturn(); else if (a.kind === 'release') release();
}
// Keys pressed during a return strike one after another, not all at once.
function drain(now) { if (queue.length && !crAnim && !feedAnim && now - lastDrain >= DRAIN_MS) { lastDrain = now; run(queue.shift()); } }
function press(a) {
  const now = performance.now(), dt = now - lastKeyAt; lastKeyAt = now; lastRun = now;
  sound.unlock();
  if (a.kind === 'char') { a.ch = normalizeChar(a.ch); a.ch = applyCaps(a.ch, machine.caps); a.dt = dt; }
  run(a);
}

// ---- SCENE ------------------------------------------------------------------
let sctx, sW = 0, sH = 0, dpr = 1, raf = 0, keysDirty = true, sceneDirty = true;
function kick() { sceneDirty = true; if (!raf) raf = requestAnimationFrame(frame); }
function sizeCanvas(c) {
  const r = c.getBoundingClientRect(); dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  return [r.width, r.height];
}
function resize() { [sW, sH] = sizeCanvas($('scene')); sctx = $('scene').getContext('2d'); [kW, kH] = sizeCanvas($('keys')); kctx = $('keys').getContext('2d'); layoutKeys(); keysDirty = true; kick(); }
const ease = (t) => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);

function frame(now) {
  raf = 0;
  let busy = false;
  const dt = lastFrame ? Math.min(50, now - lastFrame) : 16; lastFrame = now;
  if (bar) {
    if (now - bar.t0 >= SWING_MS) land();
    if (now - bar.t0 >= STRIKE_MS) bar = null; else busy = true;
  }
  if (crAnim) {
    const r = returnState(crAnim, now - crAnim.t0);
    carX = r.col; if (!feedAnim) rowF = crAnim.oldRow + (machine.row - crAnim.oldRow) * r.feed;
    if (r.done) { crAnim = null; rowF = machine.row; } else busy = true;
  } else {
    const col = bar && !bar.landed ? bar.col : machine.col;      // the escapement waits for the strike
    carX = approach(carX, col, dt, 28); rowF = approach(rowF, machine.row, dt, 60);
    if (carX !== col || rowF !== machine.row) busy = true;
  }
  if (feedAnim) { rowF = machine.row; if (now - feedAnim.t0 >= feedAnim.dur) feedAnim = null; else busy = true; }
  if (lockFlash && now - lockFlash > 600) lockFlash = 0; else if (lockFlash) busy = true;
  for (const [k, t] of keyDown) if (now - t > 140) { keyDown.delete(k); keysDirty = true; }
  if (keyDown.size) busy = true;
  drawScene(now);
  if (keysDirty) { drawKeys(); keysDirty = false; }
  drain(now);
  if (busy || crAnim || feedAnim || queue.length) { if (!raf) raf = requestAnimationFrame(frame); } else lastFrame = 0;
}

const env = { canvas: (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; return cv; } };
let layers = {};
// A static layer of the scene, drawn once for each size.
function layer(name, view, yp, draw) {
  const key = `${sW}x${sH}x${dpr}`;
  let l = layers[name];
  if (!l || l.key !== key) {
    const cv = env.canvas(Math.round(sW * dpr), Math.round(sH * dpr)), g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, dpr * Math.round(sW / 2), dpr * yp); draw(g, view);
    l = layers[name] = { key, cv };
  }
  return l.cv;
}
function drawScene(now) {
  const c = sctx, W = sW, H = sH; if (!c || !W) return;
  const yp = Math.round(Math.min(H * 0.6, H - G.below * 0.82)), cx = Math.round(W / 2);
  const v = { x0: -cx, x1: W - cx, y0: -yp, y1: H - yp };
  const blit = (cv) => { c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(cv, 0, 0); c.setTransform(dpr, 0, 0, dpr, dpr * cx, dpr * yp); };
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  blit(layer('room', v, yp, drawRoom));
  const snap = (x) => Math.round(x * dpr) / dpr;                 // whole device pixels keep the ink crisp
  const left = snap(-(carX + 0.5) * PITCH_C), right = left + PW * K;
  const lever = crAnim ? returnState(crAnim, now - crAnim.t0).lever : 0;
  const st = { left, right, row: rowF, col: carX, cols: machine.cols, lever, leftMargin: machine.leftMargin, rightMargin: machine.rightMargin, bellCol: machine.bellCol };
  drawPlaten(c, env, v, st);
  c.save(); c.beginPath(); c.rect(v.x0, v.y0, W, G.tuck - v.y0); c.clip();
  const sheet = (cv, top) => {
    // contact shadow as two gradients: a blurred shadow each frame is too slow on a phone
    const shade = (x0, x1, a) => { const g = c.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(Math.min(x0, x1), top + 4, Math.abs(x1 - x0), PH * K); };
    shade(left + PW * K, left + PW * K + 16, 0.5); shade(left, left - 8, 0.3);
    c.drawImage(cv, left, top, PW * K, PH * K);
  };
  const topNow = snap(-rowF * ROW_C);
  if (feedAnim) {
    const p = ease((now - feedAnim.t0) / feedAnim.dur), D = H + 60, oldTop = -feedAnim.oldRow * ROW_C - p * (D + feedAnim.oldRow * ROW_C);
    sheet(feedAnim.old, oldTop); sheet(pageCanvas, topNow + (1 - p) * D);
  } else sheet(pageCanvas, topNow);
  c.restore();
  drawPaperShade(c, v, st);
  const shift = shiftOn || shiftHeld || machine.caps ? 1 : 0;
  const bodyName = shift ? 'bodyShift' : 'body';
  blit(layer(bodyName, v, yp, (g) => drawBody(g, env, v, { shift })));
  drawCarriage(c, env, v, st);
  const bars = [];
  if (bar) {
    const ms = now - bar.t0, k = keyBarX(bar.ch) - 0.5;
    for (const [lag, alpha] of [[16, 0.18], [8, 0.34], [0, 1]]) { const p = strikeLevel(ms - lag); if (p > 0) bars.push({ k, p, alpha }); }
  }
  drawWorks(c, env, v, { ribbon, lift: bar ? ribbonLevel(now - bar.t0) : 0, wear: 1 - wearFactor(wearCount), spin: strikeCount, bars, shift });
  // lock lamp and column plate
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.font = '600 11px Inter,system-ui,sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'left';
  const plate = (x, w) => { c.fillStyle = 'rgba(6,14,12,.72)'; c.beginPath(); c.roundRect(x, H - 28, w, 20, 6); c.fill(); };
  plate(8, 62); c.fillStyle = '#d8e6df'; c.fillText(`col ${machine.column()}`, 16, H - 18);
  if (machine.isLocked() || lockFlash) {
    plate(W - 118, 110); c.fillStyle = (lockFlash && Math.floor(now / 90) % 2) ? '#ffb3a6' : '#e0553f';
    c.beginPath(); c.arc(W - 106, H - 18, 4.5, 0, 7); c.fill(); c.fillStyle = '#f0c4bc'; c.fillText('MARGIN LOCK', W - 96, H - 18);
  }
}

// ---- KEYS -------------------------------------------------------------------
const ROWS = ['1234567890-=', 'qwertyuiop[]', "asdfghjkl;'", 'zxcvbnm,./'];
const OFFS = [0, 0.25, 0.5, 0.75];
let kctx, kW = 0, kH = 0, keyRects = [], kD = 36;
function layoutKeys() {
  keyRects = []; const sp = Math.min(kW / 13.2, 52), top = 6, spaceH = 34;
  const py = (kH - top - spaceH - 10) / 4; kD = Math.max(20, Math.min(sp - 4, py - 5, 46));
  const rowW = 12 * sp, x0 = (kW - rowW - 0.75 * sp) / 2;
  ROWS.forEach((row, r) => [...row].forEach((ch, i) => keyRects.push({ ch, x: x0 + (OFFS[r] + i + 0.5) * sp, y: top + r * py + py / 2, r: kD / 2 })));
  const sw = Math.min(kW * 0.6, 420); keyRects.push({ ch: ' ', x: kW / 2, y: kH - 8 - spaceH / 2, bar: true, w: sw, h: spaceH });
}
function keyBarX(ch) {
  const k = keyRects.find(k => k.ch === baseKey(ch)); return k && kW ? k.x / kW : 0.5;
}
function drawKeys() {
  const c = kctx; if (!c || !kW) return; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, kW, kH);
  const now = performance.now(), upper = shiftOn || machine.caps;
  for (const k of keyRects) {
    const down = keyDown.has(k.ch.toLowerCase()) ? 1 : 0, dy = down * 3;
    if (k.bar) {
      c.fillStyle = '#05060a'; c.beginPath(); c.roundRect(k.x - k.w / 2 - 2, k.y - k.h / 2 + 1, k.w + 4, k.h + 3, 10); c.fill();
      const g = c.createLinearGradient(0, k.y - k.h / 2, 0, k.y + k.h / 2); g.addColorStop(0, down ? '#1a1d26' : '#2d3242'); g.addColorStop(1, '#14161e');
      c.fillStyle = g; c.beginPath(); c.roundRect(k.x - k.w / 2, k.y - k.h / 2 + dy, k.w, k.h, 9); c.fill();
      c.strokeStyle = '#8b93a5'; c.lineWidth = 1.5; c.stroke(); continue;
    }
    c.fillStyle = '#05060a'; c.beginPath(); c.arc(k.x, k.y + 3, k.r + 2, 0, 7); c.fill();               // shaft well
    const g = c.createLinearGradient(k.x, k.y - k.r, k.x, k.y + k.r); g.addColorStop(0, down ? '#c7ccd6' : '#e9edf3'); g.addColorStop(1, '#6b7280');
    c.fillStyle = g; c.beginPath(); c.arc(k.x, k.y + dy, k.r, 0, 7); c.fill();                          // metal ring
    const g2 = c.createRadialGradient(k.x - k.r * 0.3, k.y - k.r * 0.3 + dy, 1, k.x, k.y + dy, k.r * 0.8); g2.addColorStop(0, down ? '#2b2e38' : '#3b3f4c'); g2.addColorStop(1, '#14161d');
    c.fillStyle = g2; c.beginPath(); c.arc(k.x, k.y + dy, k.r * 0.78, 0, 7); c.fill();                  // black cap
    let label = k.ch; if (upper || /[^a-z]/.test(label)) { if (shiftOn) label = shiftChar(label); else if (machine.caps) label = label.toUpperCase(); else label = label.toUpperCase(); }
    c.fillStyle = '#f1f3f7'; c.font = `600 ${Math.round(kD * 0.42)}px Inter,system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(label, k.x, k.y + dy + 1);
  }
  c.fillStyle = '#7f8aa0'; c.font = '10px Inter,system-ui,sans-serif'; c.textAlign = 'center'; c.fillText('space', kW / 2, kH - 8 - 17);
}
function keyAt(x, y) {
  for (const k of keyRects) {
    if (k.bar) { if (Math.abs(x - k.x) <= k.w / 2 && Math.abs(y - k.y) <= k.h / 2 + 2) return k; }
    else if ((x - k.x) ** 2 + (y - k.y) ** 2 <= (k.r + 3) ** 2) return k;
  } return null;
}
function screenKey(k) {
  if (k.ch === ' ') { press({ kind: 'space' }); return; }
  let ch = k.ch; if (shiftOn) { ch = shiftChar(ch); shiftOn = false; setPressed($('btnShift'), false); keysDirty = true; }
  press({ kind: 'char', ch });
}

// ---- INPUT ------------------------------------------------------------------
function setPressed(b, on) { b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
function wireKeys() {
  const kc = $('keys');
  kc.addEventListener('pointerdown', (e) => {
    const r = kc.getBoundingClientRect(), k = keyAt(e.clientX - r.left, e.clientY - r.top);
    e.preventDefault(); if (!k) return;
    screenKey(k); if (e.pointerType === 'mouse') $('typer').focus({ preventScroll: true });
  });
  const hold = { back: ['btnBack', { kind: 'back' }], tab: ['btnTab', { kind: 'tab' }], cr: ['btnReturn', { kind: 'cr' }], rel: ['btnRelease', { kind: 'release' }] };
  for (const [, [id, a]] of Object.entries(hold)) {
    $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); press({ ...a }); if (e.pointerType === 'mouse') $('typer').focus({ preventScroll: true }); });
    $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); press({ ...a }); } });
  }
  $('btnShift').addEventListener('click', () => { shiftOn = !shiftOn; setPressed($('btnShift'), shiftOn); keysDirty = true; kick(); });
  $('btnCaps').addEventListener('click', () => { machine.setCaps(!machine.caps); setPressed($('btnCaps'), machine.caps); keysDirty = true; kick(); sound.unlock(); });
}
function holdShift(on) { if (shiftHeld === on) return; shiftHeld = on; keysDirty = true; kick(); }   // the basket drops
function syncLock(e) { machine.setCaps(e.getModifierState && e.getModifierState('CapsLock')); setPressed($('btnCaps'), machine.caps); keysDirty = true; kick(); }
function wireKeyboard() {
  const typer = $('typer');
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t !== typer && t !== document.body && t !== document.documentElement) return;   // buttons and selects keep their own keys
    if (e.key === 'Escape') { typer.blur(); return; }
    if (e.key === 'Shift') { holdShift(true); return; }
    if (e.isComposing || e.keyCode === 229) return;                                      // phone keyboards: beforeinput
    const now = performance.now();
    let a = null;
    if (e.key === 'Backspace') a = { kind: 'back' }; else if (e.key === 'Enter') a = { kind: 'cr' }; else if (e.key === 'Tab') a = { kind: 'tab' };
    else if (e.key === ' ') a = { kind: 'space' };
    else if (e.key === 'CapsLock') { syncLock(e); return; }
    else if (e.key.length === 1) a = { kind: 'char', ch: e.key };
    if (!a) return;
    if (a.kind === 'tab' && t !== typer) return;                                         // after Esc, Tab moves focus again
    e.preventDefault();                                                                  // no scroll, no back, no quick find
    if (e.repeat) { if (!canRepeat(a.kind) || now - downAt < 420 || now - lastRun < 95) return; } else downAt = now;
    sound.unlock(); press(a);
  });
  document.addEventListener('keyup', (e) => { if (e.key === 'CapsLock') syncLock(e); else if (e.key === 'Shift') holdShift(false); });   // macOS reports "off" on keyup
  typer.addEventListener('beforeinput', (e) => {
    const it = e.inputType;
    if (it === 'insertText' || it === 'insertReplacementText') { e.preventDefault(); sound.unlock(); for (const ch of (e.data || '')) press({ kind: ch === ' ' ? 'space' : 'char', ch }); }
    else if (it === 'deleteContentBackward' || it === 'deleteWordBackward') { e.preventDefault(); press({ kind: 'back' }); }
    else if (it === 'insertLineBreak' || it === 'insertParagraph') { e.preventDefault(); press({ kind: 'cr' }); }
    else if (it === 'insertFromPaste' || it === 'insertFromDrop') e.preventDefault();
  });
  let comp = '';   // predictive keyboards compose: strike only what was added
  typer.addEventListener('input', (e) => {
    const cur = typer.value;
    if (e.isComposing || e.inputType === 'insertCompositionText') {
      let i = 0; while (i < comp.length && i < cur.length && comp[i] === cur[i]) i++;
      for (const ch of cur.slice(i)) press({ kind: ch === ' ' ? 'space' : 'char', ch }); comp = cur;
    } else { comp = ''; typer.value = ''; }
  });
  typer.addEventListener('compositionend', () => { comp = ''; typer.value = ''; });
  typer.addEventListener('pointerdown', () => { sound.unlock(); });
  typer.addEventListener('focus', () => { if (!firstKey) $('hint').textContent = 'Now type on your keyboard'; else $('hint').hidden = true; });
  typer.addEventListener('blur', () => { if (firstKey) { $('hint').textContent = 'Click the paper to type again'; $('hint').hidden = false; } else $('hint').textContent = 'Click the paper, then type'; });
  window.addEventListener('blur', () => { holdShift(false); if (firstKey) { $('hint').textContent = 'Click the paper to type again'; $('hint').hidden = false; } });
}

// ---- controls and EXPORT ----------------------------------------------------
function seg(id, onPick) {
  const el = $(id);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    for (const x of el.querySelectorAll('button')) x.setAttribute('aria-checked', x === b ? 'true' : 'false');
    onPick(b.dataset.v); if (e.pointerType === 'mouse' || e.detail) $('typer').focus({ preventScroll: true });
  });
}
function canvasToBlobPromise(cv) { return new Promise((res) => cv.toBlob(res, 'image/png')); }
async function savePng() {
  land();
  const blob = await canvasToBlobPromise(pageCanvas); if (!blob) { say('Could not make the picture.', true); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `typewriter-sheet-${machine.pageNo}.png`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  say('Saved the sheet as a PNG.');
}
function printSheet() { land(); $('printImg').src = pageCanvas.toDataURL('image/png'); setTimeout(() => window.print(), 80); }

function start() {
  newPage(); readout();
  wireKeys(); wireKeyboard();
  seg('ribbon', (v) => { ribbon = v; say(v === 'stencil' ? 'Stencil: the ribbon is out of the way. The keys dent the paper but leave no ink.' : `${v[0].toUpperCase() + v.slice(1)} ribbon.`); kick(); });
  seg('spacing', (v) => { machine.setSpacing(parseFloat(v)); say(`Line spacing ${v}.`); });
  $('paperSel').addEventListener('change', (e) => {
    machine = createMachine({ paper: e.target.value, spacing: machine.spacing }); machine.setCaps($('btnCaps').getAttribute('aria-pressed') === 'true');
    bar = null; crAnim = null; feedAnim = null; queue = [];
    newPage(); carX = machine.col; rowF = machine.row; say(`${PAPERS[machine.paperKey].name}: a fresh sheet.`); readout(); kick(); $('typer').focus({ preventScroll: true });
  });
  $('newRibbon').addEventListener('click', () => { wearCount = 0; say('New ribbon: the ink is fresh.'); $('typer').focus({ preventScroll: true }); });
  $('newSheet').addEventListener('click', () => { sound.unlock(); newSheet(); $('typer').focus({ preventScroll: true }); });
  $('savePng').addEventListener('click', savePng);
  $('print').addEventListener('click', printSheet);
  window.addEventListener('beforeprint', () => { land(); $('printImg').src = pageCanvas.toDataURL('image/png'); });
  $('mute').addEventListener('click', () => { sound.setMuted(!sound.muted); $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'; setPressed($('mute'), sound.muted); sound.unlock(); });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe($('stage')); else window.addEventListener('resize', resize);
  resize();
}
start();
