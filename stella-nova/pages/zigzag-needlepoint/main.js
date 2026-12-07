// ============================================================================
//  ZIGZAG NEEDLEPOINT  ·  main.js — the page: live canvas + image processor
// ----------------------------------------------------------------------------
//  ES module. All the logic is in the pure modules; this file reads the
//  controls, draws to canvases and handles files. A picture you choose is
//  decoded and processed in the browser only; nothing is sent anywhere.
//
//  GREP MAP
//    grep -n 'LIVE'        controls -> grid -> stitches -> canvas
//    grep -n 'PROCESSOR'   picture -> grid -> palette -> preview, chart, key
//    grep -n 'loadFile'    drop / pick a file, decode, downscale
//    grep -n 'drawChart'   the symbol chart on a canvas
//    grep -n 'download'    PNG and SVG exports
//    grep -n 'boot'        wires everything up
// ============================================================================
import * as Q from './quantize.js';
import * as S from './stitch.js';
import { drawFabric, drawStitches } from './render.js';
import { buildKey, chartSvg, tintOf } from './chart.js';
import { SAMPLES } from './samples.js';
import './saver.js';   // screensaver hook (window.snSaver)

const $ = id => document.getElementById(id);
const fill = (sel, items, val) => { sel.innerHTML = items.map(([v, t]) => `<option value="${v}">${t}</option>`).join(''); if (val != null) sel.value = val; };
const raf = fn => { let q = 0; return () => { if (q) return; q = requestAnimationFrame(() => { q = 0; fn(); }); }; };
const debounce = (fn, ms) => { let t = 0; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; };
const dpr = () => Math.min(2, window.devicePixelRatio || 1);
const fmt = (v, d = 1) => v.toFixed(d);

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const canvasPng = (cv, name) => cv.toBlob(b => b && download(b, name), 'image/png');

// Size a canvas for a grid, in device pixels, and return the cell size.
function fitCanvas(cv, gw, gh, maxPx, minCell, maxCell) {
  const css = Math.max(240, cv.parentElement.clientWidth - 16);
  const cell = Math.max(minCell, Math.min(maxCell, Math.floor(Math.min(css * dpr(), maxPx) / (gw + 1.2))));
  cv.width = Math.round((gw + 1.2) * cell);
  cv.height = Math.round((gh + 1.2) * cell);
  return cell;
}

// ---- LIVE ------------------------------------------------------------------
const live = {};
function liveParams() {
  const n = +$('lv-size').value;
  return { w: n, h: n, shape: $('lv-shape').value, pattern: $('lv-pattern').value, palette: $('lv-palette').value,
    angle: +$('lv-angle').value, scale: +$('lv-scale').value / 100, plaid: $('lv-plaid').checked, fade: +$('lv-fade').value };
}
function drawLive() {
  const p = liveParams(), cv = $('lv-canvas');
  const ground = S.CANVAS_COLORS.find(c => c.id === $('lv-ground').value);
  const type = $('lv-type').value;
  $('o-lv-size').textContent = `${p.w} x ${p.h}`;
  $('o-lv-thick').textContent = `${$('lv-thick').value}%`;
  $('o-lv-angle').textContent = `${p.angle}°`;
  $('o-lv-scale').textContent = `${Math.round(p.scale * 100)}%`;
  $('o-lv-fade').textContent = `${p.fade}%`;
  $('lv-hint').textContent = S.STITCH_TYPES.find(t => t.id === type).hint;
  const grid = S.buildGrid(p);
  const stitches = S.layoutStitches(grid, { type, slant: $('lv-slant').value, thickness: +$('lv-thick').value / 100 });
  const cell = fitCanvas(cv, grid.w, grid.h, 1500, 5, 24);
  const ctx = cv.getContext('2d');
  const pad = cell * 0.6;
  drawFabric(ctx, grid.w, grid.h, cell, pad, pad, ground, $('lv-mesh-on').checked);
  drawStitches(ctx, stitches, grid.palette, cell, pad, pad);
  const mesh = +$('lv-mesh').value, sz = Q.finishedSize(grid.w, grid.h, mesh);
  const len = S.threadLengthCells(stitches) * 2.54 / mesh / 100; // metres on the front
  $('lv-stats').textContent = `${stitches.length.toLocaleString()} stitches · ${fmt(sz.wCm)} x ${fmt(sz.hCm)} cm (${fmt(sz.wIn)} x ${fmt(sz.hIn)} in) at ${mesh} mesh · about ${fmt(len, 1)} m of thread on the front`;
}
function bootLive() {
  fill($('lv-type'), S.STITCH_TYPES.map(t => [t.id, t.label]), 'tent');
  fill($('lv-slant'), S.SLANTS.map(t => [t.id, t.label]), '/');
  fill($('lv-shape'), S.SHAPES.map(t => [t.id, t.label]), 'heart');
  fill($('lv-pattern'), S.PATTERNS.map(t => [t.id, t.label]), 'tartan');
  fill($('lv-palette'), S.PALETTES.map(t => [t.id, t.label]), 'heritage');
  fill($('lv-ground'), S.CANVAS_COLORS.map(t => [t.id, t.label]), 'ecru');
  fill($('lv-mesh'), Q.MESH_COUNTS.map(m => [m, `${m} (${fmt(m / 2.54)} per cm)`]), 14);
  const go = raf(drawLive);
  $('lv-controls').addEventListener('input', go);
  $('lv-controls').addEventListener('change', go);
  window.addEventListener('resize', debounce(go, 150));
  $('lv-png').addEventListener('click', () => canvasPng($('lv-canvas'), 'zigzag-needlepoint-live.png'));
  // dragging sideways on the canvas turns the pattern angle (vertical drag still scrolls)
  const cv = $('lv-canvas');
  cv.style.touchAction = 'pan-y';
  let down = false;
  const setAngle = e => { const r = cv.getBoundingClientRect(); $('lv-angle').value = Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 90); go(); };
  cv.addEventListener('pointerdown', e => { down = true; cv.setPointerCapture(e.pointerId); setAngle(e); });
  cv.addEventListener('pointermove', e => { if (down) setAngle(e); });
  const up = () => { down = false; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  drawLive();
}

// ---- PROCESSOR -------------------------------------------------------------
const pr = { src: null, result: null, key: null, dims: null };
const MAX_SIDE = 800;

function loadFile(file) {
  if (!file || !/^image\//.test(file.type)) { $('pr-status').textContent = 'That file is not a picture. Try a PNG, JPEG, GIF or WebP.'; return; }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, w, h);
    pr.src = { w, h, data: x.getImageData(0, 0, w, h).data };
    URL.revokeObjectURL(url);
    markSample(null);
    $('pr-status').textContent = `${file.name}: ${img.naturalWidth} x ${img.naturalHeight} px, read in this browser only.`;
    processSoon();
  };
  img.onerror = () => { URL.revokeObjectURL(url); $('pr-status').textContent = 'The browser could not read that picture.'; };
  img.src = url;
}
function markSample(id) { document.querySelectorAll('#pr-samples button').forEach(b => b.classList.toggle('on', b.dataset.id === id)); }

function process() {
  if (!pr.src) return;
  const gw = +$('pr-width').value, { h: gh } = Q.gridSizeFor(pr.src.w, pr.src.h, gw);
  $('o-pr-width').textContent = `${gw} x ${gh}`;
  $('o-pr-colors').textContent = $('pr-colors').value;
  const rgb = Q.boxResample(pr.src.data, pr.src.w, pr.src.h, gw, gh);
  const r = Q.reduce(rgb, gw, gh, { colors: +$('pr-colors').value, method: $('pr-method').value, dither: $('pr-dither').value });
  pr.result = r; pr.key = buildKey(r.palette, r.counts);
  drawPreview(); drawChart(); drawKey(); drawSize();
}
function drawPreview() {
  const r = pr.result, cv = $('pr-preview');
  const ground = S.CANVAS_COLORS.find(c => c.id === $('pr-ground').value);
  const grid = { w: r.w, h: r.h, cells: Int16Array.from(r.index), palette: pr.key.map(k => k.hex) };
  const stitches = S.layoutStitches(grid, { type: $('pr-type').value, slant: '/', thickness: 0.95 });
  const cell = fitCanvas(cv, r.w, r.h, 1800, 4, 16), pad = cell * 0.6, ctx = cv.getContext('2d');
  drawFabric(ctx, r.w, r.h, cell, pad, pad, ground, $('pr-mesh-on').checked && cell >= 5);
  drawStitches(ctx, stitches, grid.palette, cell, pad, pad);
}
function drawChart() {
  const r = pr.result, cv = $('pr-chart');
  const cell = Math.max(8, Math.min(18, Math.floor(3000 / r.w)));
  const L = Q.chartLayout(r.w, r.h, cell);
  cv.width = L.width; cv.height = L.height;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, L.width, L.height);
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    ctx.fillStyle = tintOf(r.palette[r.index[y * r.w + x]]);
    ctx.fillRect(L.gridX + x * cell, L.gridY + y * cell, cell, cell);
  }
  ctx.strokeStyle = '#bbb'; ctx.lineWidth = 0.5; ctx.beginPath();
  for (let x = 0; x <= r.w; x++) { ctx.moveTo(L.gridX + x * cell, L.gridY); ctx.lineTo(L.gridX + x * cell, L.gridY + r.h * cell); }
  for (let y = 0; y <= r.h; y++) { ctx.moveTo(L.gridX, L.gridY + y * cell); ctx.lineTo(L.gridX + r.w * cell, L.gridY + y * cell); }
  ctx.stroke();
  ctx.strokeStyle = '#222'; ctx.lineWidth = 1.4; ctx.beginPath();
  for (let x = 0; x <= r.w; x += 10) { ctx.moveTo(L.gridX + x * cell, L.gridY); ctx.lineTo(L.gridX + x * cell, L.gridY + r.h * cell); }
  for (let y = 0; y <= r.h; y += 10) { ctx.moveTo(L.gridX, L.gridY + y * cell); ctx.lineTo(L.gridX + r.w * cell, L.gridY + y * cell); }
  ctx.moveTo(L.gridX + r.w * cell, L.gridY); ctx.lineTo(L.gridX + r.w * cell, L.gridY + r.h * cell);
  ctx.moveTo(L.gridX, L.gridY + r.h * cell); ctx.lineTo(L.gridX + r.w * cell, L.gridY + r.h * cell);
  ctx.stroke();
  ctx.fillStyle = '#222'; ctx.font = '10px Arial, sans-serif';
  ctx.textAlign = 'center'; for (let x = 10; x <= r.w; x += 10) ctx.fillText(String(x), L.gridX + x * cell, L.gridY - 6);
  ctx.textAlign = 'right'; for (let y = 10; y <= r.h; y += 10) ctx.fillText(String(y), L.gridX - 4, L.gridY + y * cell + 3);
  ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `${Math.round(cell * 0.7)}px Arial, sans-serif`;
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    ctx.fillText(pr.key[r.index[y * r.w + x]].symbol, L.gridX + x * cell + cell / 2, L.gridY + y * cell + cell / 2 + 0.5);
  }
  ctx.textBaseline = 'alphabetic';
}
function drawKey() {
  $('pr-key').querySelector('tbody').innerHTML = pr.key.map(k =>
    `<tr><td class="sym">${k.symbol.replace('<', '&lt;').replace('&', '&amp;')}</td><td><span class="sw" style="background:${k.hex}"></span> ${k.hex}</td><td>${k.name}</td><td class="num">${k.count.toLocaleString()}</td><td class="num">${fmt(k.pct)}%</td></tr>`).join('');
}
function drawSize() {
  const r = pr.result, mesh = +$('pr-mesh').value, s = Q.finishedSize(r.w, r.h, mesh), c = Q.canvasSize(r.w, r.h, mesh, 2);
  $('pr-size').innerHTML = [
    [`${r.w} x ${r.h}`, 'stitches across x down'],
    [`${(r.w * r.h).toLocaleString()}`, 'stitches in all'],
    [`${fmt(s.wCm)} x ${fmt(s.hCm)} cm`, `finished size at ${mesh} mesh`],
    [`${fmt(s.wIn)} x ${fmt(s.hIn)} in`, 'finished size, inches'],
    [`${fmt(c.wCm, 0)} x ${fmt(c.hCm, 0)} cm`, 'canvas to buy, 5 cm margins'],
    [`${r.palette.length}`, 'thread colours used'],
  ].map(([b, t]) => `<div><b>${b}</b><span>${t}</span></div>`).join('');
}
const processSoon = debounce(process, 140);

function bootProcessor() {
  fill($('pr-mesh'), Q.MESH_COUNTS.map(m => [m, `${m} (${fmt(m / 2.54)} per cm)`]), 14);
  fill($('pr-ground'), S.CANVAS_COLORS.map(t => [t.id, t.label]), 'ecru');
  const box = $('pr-samples');
  for (const s of SAMPLES) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = s.label; b.dataset.id = s.id;
    b.addEventListener('click', () => { pr.src = s.make(); markSample(s.id); $('pr-status').textContent = `Sample: ${s.label}, drawn in code.`; process(); });
    box.appendChild(b);
  }
  const drop = $('pr-drop'), file = $('pr-file');
  drop.addEventListener('click', () => file.click());
  drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
  file.addEventListener('change', () => { if (file.files[0]) loadFile(file.files[0]); file.value = ''; });
  for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); });
  for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); });
  drop.addEventListener('drop', e => { const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) loadFile(f); });
  // a file dropped elsewhere on the page must not navigate away
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) loadFile(f); });
  const onCtl = e => { if (e.target.id === 'pr-mesh' && pr.result) drawSize(); else processSoon(); };
  $('pr-controls').addEventListener('input', onCtl);
  $('pr-controls').addEventListener('change', onCtl);
  window.addEventListener('resize', debounce(() => { if (pr.result) drawPreview(); }, 200));
  $('pr-png').addEventListener('click', () => pr.result && canvasPng($('pr-preview'), 'needlepoint-preview.png'));
  $('pr-chart-png').addEventListener('click', () => pr.result && canvasPng($('pr-chart'), 'needlepoint-chart.png'));
  $('pr-chart-svg').addEventListener('click', () => {
    if (!pr.result) return;
    const r = pr.result;
    download(new Blob([chartSvg(r.index, r.w, r.h, r.palette, pr.key, 16)], { type: 'image/svg+xml' }), 'needlepoint-chart.svg');
  });
  const zoom = () => $('pr-chart-wrap').classList.toggle('fit', $('pr-zoom').value === 'fit');
  $('pr-zoom').addEventListener('change', zoom); zoom();
  pr.src = SAMPLES[0].make(); markSample(SAMPLES[0].id);
  $('pr-status').textContent = `Sample: ${SAMPLES[0].label}, drawn in code. Drop your own picture to replace it.`;
  process();
}

function boot() {
  const n = $('noscript'); if (n) n.hidden = true;
  bootLive();
  bootProcessor();
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
}
export { boot, drawLive, process };
