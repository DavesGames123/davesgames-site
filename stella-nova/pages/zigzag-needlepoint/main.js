// ============================================================================
//  ZIGZAG NEEDLEPOINT  ·  main.js — the page: live canvas + image processor
// ----------------------------------------------------------------------------
//  ES module. All the logic is in the pure modules; this file reads the
//  controls, draws to canvases and handles files. The live canvas has a 3D
//  view (view3d.js, three.js loaded by the importmap) and a flat view; both
//  read one progress state, so the needle stitches in either. A picture you choose is
//  decoded and processed in the browser only; nothing is sent anywhere.
//
//  GREP MAP
//    grep -n 'LIVE'        controls -> grid -> stitches -> progress state
//    grep -n 'function rebuild'   relayout, keep done stitches, paint first
//    grep -n 'function tick'      one loop: needle speed, 3D or flat frame
//    grep -n 'function boot3d'    three.js import, world, picking, fallback
//    grep -n 'function paintCell' Paint and Unpick tools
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
import * as T3 from './thread3d.js';
import * as V3 from './view3d.js';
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
// One progress state feeds both views: list = stitches in stitching order,
// k = how far the needle is (floor(k) done, the next at phase k - floor(k)).
const live = {
  list: [], k: 0, playing: true, rushTo: 0, grid: null, paint: new Map(), tool: 'orbit', brush: 0,
  view: '3d', world: null, gl: null, follow: false, flat: null, last2d: -2, dirty2d: true, scrub: false, onScreen: true,
};
function liveParams() {
  const n = +$('lv-size').value;
  return { w: n, h: n, shape: $('lv-shape').value, pattern: $('lv-pattern').value, palette: $('lv-palette').value,
    angle: +$('lv-angle').value, scale: +$('lv-scale').value / 100, plaid: $('lv-plaid').checked, fade: +$('lv-fade').value };
}
const liveGround = () => S.CANVAS_COLORS.find(c => c.id === $('lv-ground').value);

// Controls or paint changed: lay the stitches again and keep the done ones.
// focus: Set of cell indices painted just now; the needle goes there next.
function rebuild(focus = null) {
  const p = liveParams(), type = $('lv-type').value;
  $('o-lv-size').textContent = `${p.w} x ${p.h}`;
  $('o-lv-thick').textContent = `${$('lv-thick').value}%`;
  $('o-lv-angle').textContent = `${p.angle}°`;
  $('o-lv-scale').textContent = `${Math.round(p.scale * 100)}%`;
  $('o-lv-fade').textContent = `${p.fade}%`;
  $('lv-hint').textContent = S.STITCH_TYPES.find(t => t.id === type).hint;
  const grid = T3.applyPaint(S.buildGrid(p), live.paint);
  const stitches = S.layoutStitches(grid, { type, slant: $('lv-slant').value, thickness: +$('lv-thick').value / 100 });
  const m = T3.mergeProgress(live, stitches, focus, grid.w);
  live.list = m.list; live.k = m.k; live.grid = grid;
  live.rushTo = focus && m.fresh ? m.k + m.fresh : 0;
  if (live.world) live.world.setPiece({ grid, list: live.list, ground: liveGround(), palette: grid.palette });
  live.dirty2d = true;
  drawSwatches();
  updateLiveUi(true);
}
function drawSwatches() {
  const pal = S.PALETTES.find(p => p.id === $('lv-palette').value) || S.PALETTES[0], box = $('lv-swatches');
  live.brush = Math.min(live.brush, pal.colors.length - 1);
  box.innerHTML = pal.colors.map(([name, hex], i) =>
    `<button type="button" class="sw-btn${i === live.brush ? ' on' : ''}" data-i="${i}" style="--c:${hex}" aria-label="Paint with ${name}" aria-pressed="${i === live.brush}" title="${name}"></button>`).join('');
}
function updateLiveUi(force) {
  const N = live.list.length, done = Math.min(N, Math.floor(live.k));
  if (!force && done === live.uiDone) return;
  live.uiDone = done;
  if (!live.scrub) $('lv-prog').value = N ? Math.round(1000 * live.k / N) : 0;
  $('o-lv-prog').textContent = `${done.toLocaleString()} of ${N.toLocaleString()}`;
  $('lv-play').textContent = done >= N ? 'Again' : live.playing ? 'Pause' : 'Play';
  $('lv-play').setAttribute('aria-label', $('lv-play').textContent);
  const mesh = +$('lv-mesh').value, g = live.grid, sz = Q.finishedSize(g.w, g.h, mesh);
  const len = S.threadLengthCells(live.list) * 2.54 / mesh / 100; // metres on the front
  $('lv-stats').textContent = `${N.toLocaleString()} stitches · ${fmt(sz.wCm)} x ${fmt(sz.hCm)} cm (${fmt(sz.wIn)} x ${fmt(sz.hIn)} in) at ${mesh} mesh · about ${fmt(len, 1)} m of thread on the front` + (live.paint.size ? ` · ${live.paint.size} cells painted by you` : '');
}

// The flat view: the done stitches, and the next one growing from its first hole.
function drawFlat() {
  const g = live.grid, cv = $('lv-canvas');
  const cell = fitCanvas(cv, g.w, g.h, 1500, 5, 24), ctx = cv.getContext('2d'), pad = cell * 0.6;
  live.flat = { cell, pad };
  drawFabric(ctx, g.w, g.h, cell, pad, pad, liveGround(), $('lv-mesh-on').checked);
  const done = Math.min(live.list.length, Math.floor(live.k));
  drawStitches(ctx, live.list.slice(0, done), g.palette, cell, pad, pad);
  const cur = live.list[done];
  if (cur) {
    const f = Math.min(1, (live.k - done) / 0.8);
    if (f > 0.02) drawStitches(ctx, [{ ...cur, x2: cur.x1 + (cur.x2 - cur.x1) * f, y2: cur.y1 + (cur.y2 - cur.y1) * f }], g.palette, cell, pad, pad);
    // the needle's place: a ring round the next stitch
    ctx.strokeStyle = '#ffffffcc'; ctx.lineWidth = Math.max(1.5, cell * 0.1);
    ctx.beginPath(); ctx.arc(pad + (cur.x1 + cur.x2) / 2 * cell, pad + (cur.y1 + cur.y2) / 2 * cell, cell * 0.9, 0, Math.PI * 2); ctx.stroke();
  }
}
function flatCell(e) {
  const cv = $('lv-canvas'), r = cv.getBoundingClientRect(), F = live.flat;
  if (!F) return null;
  const px = (e.clientX - r.left) * cv.width / r.width, py = (e.clientY - r.top) * cv.height / r.height;
  const x = Math.floor((px - F.pad) / F.cell), y = Math.floor((py - F.pad) / F.cell);
  return x >= 0 && y >= 0 && x < live.grid.w && y < live.grid.h ? { x, y } : null;
}

// Paint or unpick one cell; rebuilds are batched to one a frame.
let paintFocus = null;
const paintFlush = raf(() => { const f = paintFocus; paintFocus = null; rebuild(f); });
function paintCell(c) {
  if (!c) return;
  const key = `${c.x},${c.y}`, val = live.tool === 'unpick' ? -1 : live.brush;
  if (live.paint.get(key) === val) return;
  live.paint.set(key, val);
  (paintFocus ||= new Set()).add(c.y * live.grid.w + c.x);
  paintFlush();
}
function setTool(tool) {
  live.tool = tool;
  for (const [id, t] of [['lv-t-orbit', 'orbit'], ['lv-t-paint', 'paint'], ['lv-t-unpick', 'unpick']]) { $(id).classList.toggle('on', t === tool); $(id).setAttribute('aria-pressed', t === tool); }
  if (live.gl) live.gl.controls.enabled = tool === 'orbit';
  if (live.world && tool === 'orbit') live.world.setHover(null);
  $('lv-stage3d').classList.toggle('painting', tool !== 'orbit');
  $('lv-stage2d').classList.toggle('painting', tool !== 'orbit');
}
function setView(v) {
  if (v === '3d' && !live.gl) v = '2d';
  live.view = v;
  $('lv-stage3d').hidden = v !== '3d'; $('lv-stage2d').hidden = v !== '2d';
  $('lv-camera').classList.toggle('dim', v !== '3d');
  for (const [id, t] of [['lv-v3d', '3d'], ['lv-v2d', '2d']]) { $(id).classList.toggle('on', t === v); $(id).setAttribute('aria-pressed', t === v); }
  live.dirty2d = true;
  if (v === '3d') live.gl.resize();
}
function togglePlay() {
  const N = live.list.length;
  if (Math.floor(live.k) >= N) { live.k = 0; live.playing = true; }
  else live.playing = !live.playing;
  updateLiveUi(true);
}

// One loop for both views. Slow speeds show the needle pull each stitch.
let lastT = 0;
function tick(t) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, Math.max(0, (t - lastT) / 1000)); lastT = t;
  if (document.hidden || document.getElementById('zzSaver')) return;
  const N = live.list.length, sp = T3.speedOf(+$('lv-speed').value);
  let rate = 0;
  if (live.scrub) rate = 0;
  else if (live.playing && live.k < N) rate = sp;
  else if (live.k < live.rushTo) rate = Math.max(sp, 6);
  if (rate) {
    const cap = live.playing ? N : Math.min(N, live.rushTo);
    live.k = Math.min(cap, live.k + rate * dt);
    if (live.k >= cap && !live.playing) live.rushTo = 0;
  }
  updateLiveUi(false);
  if (!live.onScreen) return;
  if (live.view === '3d' && live.gl) {
    const p = live.world.setProgress(live.k, rate > 0 && rate <= 16);
    live.gl.step(dt, live.follow && p ? p : null);
  } else if (live.view === '2d') {
    const key = rate && rate <= 16 ? live.k : Math.floor(live.k);
    if (live.dirty2d || key !== live.last2d) { live.last2d = key; live.dirty2d = false; drawFlat(); }
  }
}

async function boot3d() {
  try {
    const THREE = await import('three');
    const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
    const cv = $('lv-3d');
    live.world = V3.createWorld(THREE);
    live.gl = V3.mount(THREE, OrbitControls, cv, live.world, { lowPower: matchMedia('(pointer:coarse)').matches });
    live.world.setPiece({ grid: live.grid, list: live.list, ground: liveGround(), palette: live.grid.palette });
    live.gl.frame();
    let down = false;
    const paintEv = e => live.tool !== 'orbit';
    cv.addEventListener('pointerdown', e => { if (!paintEv(e)) return; down = true; cv.setPointerCapture(e.pointerId); paintCell(live.gl.pick(e.clientX, e.clientY)); });
    cv.addEventListener('pointermove', e => {
      if (!paintEv(e)) return;
      const c = live.gl.pick(e.clientX, e.clientY);
      live.world.setHover(c);
      if (down) paintCell(c);
    });
    const up = () => { down = false; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', () => live.world.setHover(null));
    new ResizeObserver(() => { if (live.view === '3d') live.gl.resize(); }).observe(cv);
    setView('3d');
    setTool(live.tool);
  } catch (err) {
    live.gl = null;
    $('lv-v3d').disabled = true;
    const m = $('lv-glmsg'); m.hidden = false; m.textContent = 'This browser could not start the 3D view (WebGL), so the flat view is shown.';
    setView('2d');
    console.warn('3D view off:', err);
  }
}

function bootLive() {
  fill($('lv-type'), S.STITCH_TYPES.map(t => [t.id, t.label]), 'tent');
  fill($('lv-slant'), S.SLANTS.map(t => [t.id, t.label]), '/');
  fill($('lv-shape'), S.SHAPES.map(t => [t.id, t.label]), 'heart');
  fill($('lv-pattern'), S.PATTERNS.map(t => [t.id, t.label]), 'tartan');
  fill($('lv-palette'), S.PALETTES.map(t => [t.id, t.label]), 'heritage');
  fill($('lv-ground'), S.CANVAS_COLORS.map(t => [t.id, t.label]), 'ecru');
  fill($('lv-mesh'), Q.MESH_COUNTS.map(m => [m, `${m} (${fmt(m / 2.54)} per cm)`]), 14);
  const go = raf(() => rebuild());
  $('lv-controls').addEventListener('input', e => { if (e.target.id === 'lv-mesh' || e.target.id === 'lv-mesh-on') { live.dirty2d = true; updateLiveUi(true); } else go(); });
  $('lv-controls').addEventListener('change', e => { if (e.target.id === 'lv-mesh' || e.target.id === 'lv-mesh-on') { live.dirty2d = true; updateLiveUi(true); } else go(); });
  window.addEventListener('resize', debounce(() => { live.dirty2d = true; }, 150));
  $('lv-png').addEventListener('click', () => {
    if (live.view === '3d' && live.gl) { live.gl.step(0, null); canvasPng($('lv-3d'), 'zigzag-needlepoint-3d.png'); }
    else { drawFlat(); canvasPng($('lv-canvas'), 'zigzag-needlepoint-live.png'); }
  });
  // views, tools, colours
  $('lv-v3d').addEventListener('click', () => setView('3d'));
  $('lv-v2d').addEventListener('click', () => setView('2d'));
  $('lv-t-orbit').addEventListener('click', () => setTool('orbit'));
  $('lv-t-paint').addEventListener('click', () => setTool('paint'));
  $('lv-t-unpick').addEventListener('click', () => setTool('unpick'));
  $('lv-swatches').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    live.brush = +b.dataset.i; drawSwatches(); setTool('paint');
  });
  // playback
  $('lv-play').addEventListener('click', togglePlay);
  $('lv-restart').addEventListener('click', () => { live.k = 0; live.rushTo = 0; live.playing = true; updateLiveUi(true); });
  const prog = $('lv-prog');
  prog.addEventListener('input', () => { live.scrub = true; live.playing = false; live.rushTo = 0; live.k = Math.round(+prog.value / 1000 * live.list.length); updateLiveUi(true); });
  prog.addEventListener('change', () => { live.scrub = false; updateLiveUi(true); });
  const speedOut = () => { const s = T3.speedOf(+$('lv-speed').value); $('o-lv-speed').textContent = `${s < 10 ? fmt(s, 1) : Math.round(s)} a second${s <= 16 ? ', needle shown' : ''}`; };
  $('lv-speed').addEventListener('input', speedOut); speedOut();
  // camera
  $('lv-flip').addEventListener('click', () => live.gl && live.gl.flip());
  $('lv-fit').addEventListener('click', () => { if (live.gl) { $('lv-follow').checked = live.follow = false; live.gl.frame(live.gl.camera.position.z < 0); } });
  $('lv-close').addEventListener('click', () => {
    if (!live.gl) return;
    const p = live.world.setProgress(live.k, false); if (p) live.gl.closeUp(p);
    $('lv-follow').checked = live.follow = true;
    if (T3.speedOf(+$('lv-speed').value) > 16) { $('lv-speed').value = 40; speedOut(); }
  });
  $('lv-follow').addEventListener('change', e => { live.follow = e.target.checked; });
  $('lv-clear').addEventListener('click', () => { live.paint.clear(); rebuild(); });
  // the flat canvas: Turn drags the pattern angle, Paint and Unpick paint
  const cv = $('lv-canvas');
  cv.style.touchAction = 'pan-y';
  let down = false;
  const setAngle = e => { const r = cv.getBoundingClientRect(); $('lv-angle').value = Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 90); go(); };
  const act = e => (live.tool === 'orbit' ? setAngle(e) : paintCell(flatCell(e)));
  cv.addEventListener('pointerdown', e => { down = true; cv.setPointerCapture(e.pointerId); act(e); });
  cv.addEventListener('pointermove', e => { if (down) act(e); });
  const up = () => { down = false; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { live.onScreen = es[0].isIntersecting; }).observe($('live'));
  rebuild();
  setView('2d');
  requestAnimationFrame(tick);
  boot3d();
}
// kept for the old export name
const drawLive = () => { live.dirty2d = true; };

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
