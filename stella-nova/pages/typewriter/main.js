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
//    grep -n 'SCENE'        drawing the paper, platen, guide, ribbon, typebar
//    grep -n 'KEYS'         the drawn round keys and their hit test
//    grep -n 'INPUT'        keydown (desktop), beforeinput and input (phone)
//    grep -n 'EXPORT'       save PNG, print
// ============================================================================
import { createMachine, PAPERS, shiftChar, applyCaps, normalizeChar, baseKey, isShifted } from './machine.js';
import { SWING_MS, STRIKE_MS, DRAIN_MS, strikeLevel, ribbonLevel, returnPlan, returnState, approach, canRepeat } from './motion.js';
import { INK, makePaper, strikeParams, strikeTiles, applyTiles, tileBounds, pressureFromInterval } from './ink.js';
import { glyphSegments } from './glyphs.js';
import { createSound } from './sound.js';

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
let lockFlash = 0;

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

function drawScene(now) {
  const c = sctx, W = sW, H = sH; if (!c || !W) return;
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0d1018'); bg.addColorStop(1, '#171b28');
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  const yp = Math.round(H * 0.6), cx = W / 2, edge = yp + 30;
  c.save(); c.beginPath(); c.rect(0, 0, W, edge); c.clip();
  const drawSheet = (cv, left, top) => {
    c.save(); c.shadowColor = 'rgba(0,0,0,.65)'; c.shadowBlur = 16; c.fillStyle = '#f3efe3'; c.fillRect(left, top, PW * K, PH * K); c.restore();
    c.drawImage(cv, left, top, PW * K, PH * K);
  };
  const left = cx - (carX + 0.5) * PITCH_C;
  if (feedAnim) {
    const p = ease((now - feedAnim.t0) / feedAnim.dur), D = H + 60;
    const oldTop = yp - feedAnim.oldRow * ROW_C - p * (D + feedAnim.oldRow * ROW_C);
    drawSheet(feedAnim.old, left, oldTop);
    drawSheet(pageCanvas, left, yp - rowF * ROW_C + (1 - p) * D);
  } else drawSheet(pageCanvas, left, yp - rowF * ROW_C);
  // the paper curves round the platen: dark at the top edge of view and just above the platen
  let g = c.createLinearGradient(0, 0, 0, 50); g.addColorStop(0, 'rgba(10,12,18,.55)'); g.addColorStop(1, 'rgba(10,12,18,0)'); c.fillStyle = g; c.fillRect(0, 0, W, 50);
  g = c.createLinearGradient(0, yp + 6, 0, edge); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.34)'); c.fillStyle = g; c.fillRect(0, yp + 6, W, edge - yp - 6);
  // ribbon in front of the paper at the print line: lifted away for stencil
  const lift = ribbon === 'stencil' || !bar ? 0 : ribbonLevel(now - bar.t0);
  const ry = ribbon === 'stencil' ? yp + 24 : yp + 8 - lift * 17, rw = Math.min(150, W * 0.3);
  c.globalAlpha = ribbon === 'stencil' ? 0.45 : 1;
  const half = ribbon === 'red' ? '#8a1f1f' : '#17171c';
  c.fillStyle = half; c.fillRect(cx - rw, ry, rw * 2, 10);
  c.fillStyle = ribbon === 'red' ? '#a63030' : '#26262e'; c.fillRect(cx - rw, ry, rw * 2, 2);
  c.strokeStyle = 'rgba(255,255,255,.07)'; c.lineWidth = 1; c.beginPath();
  for (let x = cx - rw; x < cx + rw; x += 3) { c.moveTo(x, ry); c.lineTo(x + 2, ry + 10); } c.stroke();
  c.globalAlpha = 1;
  // type guide: two steel posts with the slot between them
  for (const sx of [-12, 7]) {
    const gx = c.createLinearGradient(cx + sx, 0, cx + sx + 5, 0); gx.addColorStop(0, '#cfd5df'); gx.addColorStop(0.5, '#7d8594'); gx.addColorStop(1, '#4a505c');
    c.fillStyle = gx; c.fillRect(cx + sx, yp - 8, 5, 34);
  }
  c.fillStyle = '#9aa2b0'; c.fillRect(cx - 14, yp - 11, 30, 4);
  c.restore();
  // platen with the scale and the margin stops
  const py = edge; g = c.createLinearGradient(0, py, 0, py + 34);
  g.addColorStop(0, '#08080a'); g.addColorStop(0.25, '#3a3a42'); g.addColorStop(0.5, '#1c1c21'); g.addColorStop(1, '#050507');
  c.fillStyle = g; c.fillRect(0, py, W, 34);
  drawScale(c, W, py + 34, cx, left);
  // body below
  const by = py + 34 + 20; g = c.createLinearGradient(0, by, 0, H); g.addColorStop(0, '#272c3c'); g.addColorStop(1, '#161a26');
  c.fillStyle = g; c.fillRect(0, by, W, H - by);
  c.fillStyle = 'rgba(255,255,255,.1)'; c.fillRect(0, by, W, 1);
  c.fillStyle = '#05060a'; c.beginPath(); c.roundRect ? c.roundRect(cx - 46, by + 4, 92, 16, 5) : c.rect(cx - 46, by + 4, 92, 16); c.fill();
  // typebar: rises from the basket to the guide, strikes, falls back
  if (bar) {
    const p = strikeLevel(now - bar.t0);
    const ox = cx + (keyBarX(bar.ch) - 0.5) * 70, oy = by + 12, tx = cx, ty = yp + 2;
    const x = ox + (tx - ox) * p, y = oy + (ty - oy) * p;
    c.save(); c.lineCap = 'round'; c.strokeStyle = '#b9c0cc'; c.lineWidth = 4; c.beginPath(); c.moveTo(ox, oy); c.lineTo(x, y); c.stroke();
    c.strokeStyle = '#6c7482'; c.lineWidth = 1.2; c.stroke();
    c.translate(x, y); c.rotate(Math.atan2(y - oy, x - ox) + Math.PI / 2); c.fillStyle = '#d6dbe4'; c.fillRect(-4, -13, 8, 13); c.restore();
  }
  // lock lamp and bell mark
  const locked = machine.isLocked();
  c.font = '600 11px Inter,system-ui,sans-serif'; c.textBaseline = 'middle';
  if (locked || lockFlash) { c.fillStyle = (lockFlash && Math.floor(now / 90) % 2) ? '#ff9c8d' : '#e0553f'; c.beginPath(); c.arc(W - 86, H - 22, 5, 0, 7); c.fill(); c.fillStyle = '#e3b0a8'; c.fillText('MARGIN LOCK', W - 76, H - 22); }
  c.fillStyle = '#94a1b8'; c.fillText(`col ${machine.column()}`, 14, H - 22);
}
function drawScale(c, W, y, cx, left) {
  c.fillStyle = '#d9d6cb'; c.fillRect(0, y, W, 20);
  c.fillStyle = '#b9b5a8'; c.fillRect(0, y + 19, W, 1);
  c.font = '9px Inter,system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'top'; c.fillStyle = '#2a2a2e'; c.strokeStyle = '#2a2a2e'; c.lineWidth = 1;
  c.beginPath();
  const c0 = Math.max(0, Math.floor((0 - left) / PITCH_C)), c1 = Math.min(machine.cols, Math.ceil((W - left) / PITCH_C));
  for (let col = c0; col <= c1; col++) {
    const x = Math.round(left + col * PITCH_C) + 0.5, long = col % 10 === 0, mid = col % 5 === 0;
    c.moveTo(x, y); c.lineTo(x, y + (long ? 9 : mid ? 6 : 3));
  }
  c.stroke();
  for (let col = Math.ceil(c0 / 10) * 10; col <= c1; col += 10) c.fillText(String(col), left + col * PITCH_C, y + 10);
  const stop = (col, colour) => { const x = left + col * PITCH_C; c.fillStyle = colour; c.beginPath(); c.moveTo(x - 5, y + 20); c.lineTo(x + 5, y + 20); c.lineTo(x, y + 9); c.closePath(); c.fill(); };
  stop(machine.leftMargin, '#c0392b'); stop(machine.rightMargin, '#c0392b'); stop(machine.bellCol, '#d9a21b');
  c.fillStyle = '#e0553f'; c.beginPath(); c.moveTo(cx - 5, y); c.lineTo(cx + 5, y); c.lineTo(cx, y + 8); c.closePath(); c.fill();   // print point
  c.textAlign = 'start';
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
function syncLock(e) { machine.setCaps(e.getModifierState && e.getModifierState('CapsLock')); setPressed($('btnCaps'), machine.caps); keysDirty = true; kick(); }
function wireKeyboard() {
  const typer = $('typer');
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t !== typer && t !== document.body && t !== document.documentElement) return;   // buttons and selects keep their own keys
    if (e.key === 'Escape') { typer.blur(); return; }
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
  document.addEventListener('keyup', (e) => { if (e.key === 'CapsLock') syncLock(e); });   // macOS reports "off" on keyup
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
  window.addEventListener('blur', () => { if (firstKey) { $('hint').textContent = 'Click the paper to type again'; $('hint').hidden = false; } });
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
