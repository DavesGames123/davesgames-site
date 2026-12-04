// ============================================================================
//  ESCHER'S PRINT GALLERY  ·  main.js
// ----------------------------------------------------------------------------
//  Wires the stage (the twisted picture), the side views (log plane, torus
//  rectangle, donut), the controls, the TeX readouts, the photo input, the
//  numeric curvature check, and the CPU fallback. The maths is in engine.js,
//  the shader in shader.js, the screensaver in saver.js.
//
//  FRAME LOOP. kick() asks for one frame. A frame runs only while something
//  moves (the zoom, a morph, the spinning donut) or something changed, and
//  only for a canvas that is on screen and a tab that is visible. Moving
//  frames use 2x2 sub-samples; when the picture rests it is drawn once more
//  with 3x3. A slow frame rate lowers the sub-samples, then the buffer size.
//  Compile and link are polled (KHR_parallel_shader_compile), so the main
//  thread is never held by the shader build.
//
//  PHOTO. A file chosen by the visitor is drawn into a canvas of at most
//  2048 px and uploaded as a mipmapped texture. It never leaves the page.
//
//  GREP MAP
//    grep -n 'function kick'         the frame loop
//    grep -n 'function mainParams'   uniforms of the stage
//    grep -n 'function sideParams'   uniforms of the side views
//    grep -n 'function cpuPaint'     the fallback
//    grep -n 'curvBtn'               K measured by finite differences
//    grep -n 'window.snSaver'        in saver.js
// ============================================================================
import * as E from './engine.js';
import { Gl } from './shader.js';
import { typeset } from '../../lib/sci-math.js';
import { installSaver } from './saver.js';
import * as O from './overlay.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

const st = {
  t: 0, lnr: Math.log(E.R_ESCHER), s: 0, zoom: !reduce, secs: 16, grid: 0, gridTo: 0,
  photo: false, view: 'plane', lat: 1, spin: !reduce, rot: [0.6, 0.95], morph: null,
  saver: false, q: 1, ss: 1, ema: 16, frames: 0, input: 0,
};
// Load budget. The first frames use 1 sample per pixel; 2x2 starts after
// WARM_FRAMES and drops back to 1 for 300 ms after a slider move. The buffer
// is capped at DPR 1.5 and at MAX_PX pixels (stage) or SIDE_PX (side view).
export const DPR_CAP = 1.5, MAX_PX = 2e6, SIDE_PX = 1.2e6, WARM_FRAMES = 40;
export function bufferSize(w, h, dpr, q, maxPx) {
  let k = Math.min(dpr, DPR_CAP) * q;
  if (w * h * k * k > maxPx) k = Math.sqrt(maxPx / (w * h));
  return [Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k))];
}

// ---- the views ------------------------------------------------------------------
// The stage compiles a program with the stage view only. The side view gets
// its own context later (see ensureSide), after the stage is on screen.
function makeView(cv, opts, lazy) {
  const v = { cv, gl: null, dirty: true, visible: true, still: 0, opts, tried: false };
  if (!lazy) openGl(v);
  return v;
}
function openGl(v) {
  v.tried = true;
  try {
    v.gl = new Gl(v.cv, v.opts);
    if (v.opts.stage) v.cv.addEventListener('webglcontextlost', e => { e.preventDefault(); v.gl = null; v.lost = true; setFallback(); });
  } catch (e) { v.gl = null; }
}
const main = makeView($('mainCv'), { stage: true }, false);
const side = makeView($('sideCv'), {}, true);
let frameDone = false, onFrame = null;       // first picture on screen
const firstFrame = new Promise(res => { onFrame = res; });
function shown() { if (!frameDone) { frameDone = true; onFrame(); } }
function ensureSide() {
  if (side.tried || cpuMode || !side.visible) return;
  if (main.gl && !main.gl.ready) return;
  openGl(side);
}
let cpuMode = !main.gl;
function setFallback() { cpuMode = true; $('fallback').hidden = false; cpuPaint(); kick(); }
if (cpuMode) $('fallback').hidden = false;

function fit(v) {
  const r = v.cv.getBoundingClientRect();
  const [w, h] = bufferSize(r.width, r.height, window.devicePixelRatio || 1, st.q, v === main ? MAX_PX : SIDE_PX);
  if (v.cv.width !== w || v.cv.height !== h) { v.cv.width = w; v.cv.height = h; v.dirty = true; }
}

function mainParams(ss) {
  const h = main.cv.height;
  return { mode: 0, t: st.t, L: st.lnr, s: st.s, scale: h * 0.4, grid: st.grid, ss, photo: st.photo };
}
function sideParams(ss) {
  const w = side.cv.width, h = side.cv.height, L = st.lnr, P = { t: st.t, L, ss, grid: 0, lat: st.lat ? 1 : 0, photo: st.photo };
  if (st.view === 'plane') return Object.assign(P, { mode: 1, scale: h / 13 });
  if (st.view === 'rect') return Object.assign(P, { mode: 2, scale: Math.min(w / (L * 1.3), h / (E.TAU * 1.3)) });
  return Object.assign(P, { mode: 3, scale: 0.5 * h * 1.12, rot: st.rot });
}

// ---- frame loop -------------------------------------------------------------------
let raf = 0, last = 0, sharpTimer = 0;
const animating = () => !!st.morph || (st.zoom && !st.saver) || (st.view === 'donut' && st.spin && side.visible);
function kick() { if (!raf && !st.saver) raf = requestAnimationFrame(tick); }
function markDirty() { main.dirty = side.dirty = true; if (ovActive()) ovInvalidate(); kick(); }

function tick(now) {
  raf = 0;
  if (st.saver || document.hidden) return;
  if (!main.visible && !side.visible) { last = 0; return; }     // nothing on screen: no frames until it scrolls back
  st.frames++;
  if (st.ss < 2 && st.frames > WARM_FRAMES && !st.lowered) st.ss = 2;
  const dt = clamp((now - (last || now)) / 1000, 0, 0.1); last = now;
  if (st.morph) {
    st.morph.u = Math.min(1, st.morph.u + dt / st.morph.dur);
    const e = st.morph.u < 0.5 ? 2 * st.morph.u ** 2 : 1 - (-2 * st.morph.u + 2) ** 2 / 2;
    st.t = st.morph.a + (st.morph.b - st.morph.a) * e;
    if (st.morph.u >= 1) { st.t = st.morph.b; st.morph = null; }
    syncTw(); readoutsSoon(); main.dirty = side.dirty = true;
  }
  if (st.zoom) { st.s = (st.s + dt / st.secs) % 1; $('zoomPos').value = String(Math.round(st.s * 1000)); main.dirty = true; }
  if ((st.zoom || st.morph) && ovActive()) ovInvalidate();       // the overlay follows t and s; it never asks for a shader frame
  if (st.view === 'donut' && st.spin && side.visible) { st.rot[0] += dt * 0.35; side.dirty = true; }
  if (Math.abs(st.grid - st.gridTo) > 1e-3) { st.grid += (st.gridTo - st.grid) * Math.min(1, dt * 9); main.dirty = true; } else st.grid = st.gridTo;
  const moving = animating() || st.grid !== st.gridTo;
  const busy = now - st.input < 300;                 // a slider is moving: keep the frames cheap
  const ssNow = busy ? 1 : st.ss;
  ensureSide();
  if (!cpuMode && main.gl && main.visible && main.dirty) {
    fit(main);
    if (main.gl.poll() || main.gl.failed) {
      if (main.gl.failed) { main.gl = null; setFallback(); }
      else { main.gl.draw(mainParams(moving || busy ? ssNow : 3)); main.dirty = false; shown(); }
    }
    else main.dirty = true;
    adapt(now, moving);
  } else if (cpuMode && main.dirty) { cpuPaint(); main.dirty = false; shown(); }
  if (side.gl && side.visible && side.dirty) {
    fit(side);
    if (side.gl.poll()) { side.gl.draw(sideParams(moving || busy ? Math.min(ssNow, 2) : 3)); side.dirty = false; }
    else if (side.gl.failed) side.gl = null; else side.dirty = true;
  }
  if (busy) { clearTimeout(sharpTimer); sharpTimer = setTimeout(markDirty, 320); }   // the sharp frame after the slider rests
  if (moving || main.dirty || side.dirty) kick();
}
// A frame time above about 24 ms lowers the sub-samples, then the buffer.
let slow = 0, fast = 0, lastNow = 0;
function adapt(now, moving) {
  if (!moving) { lastNow = 0; return; }
  if (lastNow) {
    const d = now - lastNow; st.ema += (Math.min(d, 120) - st.ema) * 0.08;
    if (st.ema > 26) { slow++; fast = 0; } else if (st.ema < 18) { fast++; slow = 0; } else slow = fast = 0;
    if (slow > 40) { slow = 0; st.lowered = true; if (st.ss > 1) st.ss--; else st.q = Math.max(0.55, st.q - 0.1); main.dirty = side.dirty = true; }
    if (fast > 400 && (st.q < 1 || st.ss < 2)) { fast = 0; if (st.q < 1) st.q = Math.min(1, st.q + 0.1); else { st.ss = 2; st.lowered = false; } main.dirty = true; }
  }
  lastNow = now;
}

if (window.IntersectionObserver) {
  const io = new IntersectionObserver(es => { for (const e of es) { const v = e.target === main.cv ? main : side; v.visible = e.isIntersecting; if (v.visible) { v.dirty = true; last = 0; if (v === main) ovInvalidate(); kick(); } } });
  io.observe(main.cv); io.observe(side.cv);
}
if (window.ResizeObserver) {
  const ro = new ResizeObserver(() => { main.dirty = side.dirty = true; ovInvalidate(); kick(); });
  ro.observe(main.cv); ro.observe(side.cv);
}
document.addEventListener('visibilitychange', () => { last = 0; if (!document.hidden) { markDirty(); ovInvalidate(); } });

// ---- the CPU fallback ----------------------------------------------------------------
let cpuToken = 0;
function cpuPaint() {
  const cv = main.cv, r = cv.getBoundingClientRect();
  const w = Math.max(80, Math.min(260, Math.round((r.width || 400) / 3))), h = Math.max(60, Math.round(w * (r.height || 250) / (r.width || 400)));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const g = cv.getContext('2d'); if (!g) return;
  const img = g.createImageData(w, h), tok = ++cpuToken, P = { t: st.t, r: Math.exp(st.lnr), s: st.s, scale: h * 0.4, grid: st.grid > 0.5 };
  let y = 0;
  (function slice() {
    if (tok !== cpuToken) return;
    const t0 = performance.now();
    while (y < h && performance.now() - t0 < 24) { E.paintRows(img.data, w, h, y, y + 2, P); y += 2; }
    if (y < h) setTimeout(slice, 0); else g.putImageData(img, 0, 0);
  })();
}

// ---- controls ------------------------------------------------------------------------
function syncTw() { $('tw').value = String(st.t); $('twVal').textContent = st.t.toFixed(3); }
function syncRr() { $('rr').value = String(st.lnr); $('rrVal').textContent = String(Math.round(Math.exp(st.lnr))); }
function syncZoom() { $('zoomBtn').textContent = st.zoom ? 'Pause zoom' : 'Play zoom'; $('zoomPos').value = String(Math.round(st.s * 1000)); }

$('tw').addEventListener('input', e => { st.input = performance.now(); st.morph = null; st.t = +e.target.value; $('twVal').textContent = st.t.toFixed(3); readoutsSoon(); markDirty(); });
$('rr').addEventListener('input', e => { st.input = performance.now(); st.lnr = +e.target.value; $('rrVal').textContent = String(Math.round(Math.exp(st.lnr))); readoutsSoon(); markDirty(); });
$('zoomPos').addEventListener('input', e => { st.input = performance.now(); st.zoom = false; st.s = +e.target.value / 1000; syncZoom(); markDirty(); });
$('zoomBtn').addEventListener('click', () => { st.zoom = !st.zoom; last = 0; syncZoom(); markDirty(); });
$('spd').addEventListener('input', e => { st.secs = +e.target.value; $('spdVal').textContent = st.secs + ' s'; });
$('presetStraight').addEventListener('click', () => { st.morph = null; st.t = 0; syncTw(); readoutsSoon(); markDirty(); });
$('presetEscher').addEventListener('click', () => { st.morph = null; st.t = 1; st.lnr = Math.log(E.R_ESCHER); syncTw(); syncRr(); readoutsSoon(); markDirty(); });
$('presetMorph').addEventListener('click', () => { st.t = 0; st.morph = { a: 0, b: 1, u: 0, dur: 5 }; last = 0; syncTw(); markDirty(); });
$('latChk').addEventListener('change', e => { st.lat = e.target.checked ? 1 : 0; side.dirty = true; kick(); });
$('spinChk').addEventListener('change', e => { st.spin = e.target.checked; side.dirty = true; kick(); });

// ---- the overlay layer (geometry drawn on the picture, overlay.js) ------------------------
// A second canvas (#ov) lies exactly over the stage. It has its own dirty flag
// and its own requestAnimationFrame, so dragging a point or a handle redraws
// only this 2D layer: the shader is never asked for a frame (no markDirty, no
// st.input, no full-quality frame) from a pointer move. It works the same in
// CPU fallback mode, because it does not depend on the stage's context.
const OV_PX = 1.2e6, OV_READ_MS = 250;
const ov = { cv: $('ov'), dirty: true, raf: 0, drag: null, lastRead: 0 };
const ovs = { grid: false, gridT: 1, ptOn: false, point: null, radOn: false, radius: null, centre: false, unroll: false };
const ovActive = () => ovs.grid || (ovs.ptOn && !!ovs.point) || (ovs.radOn && ovs.radius != null) || ovs.centre || ovs.unroll;
const ovInteractive = () => ovs.ptOn || ovs.radOn;
function ovView() { const w = ov.cv.width, h = ov.cv.height; return { w, h, scale: h * 0.4, cx: 0, cy: 0, ox: 0, oy: 0 }; }
function ovState() {
  return { grid: ovs.grid, gridT: ovs.gridT, point: ovs.ptOn ? ovs.point : null, radius: ovs.radOn ? ovs.radius : null,
    centre: ovs.centre, unroll: ovs.unroll, t: st.t, lnr: st.lnr, s: st.s };
}
function ovInvalidate() { ov.dirty = true; if (!ov.raf) ov.raf = requestAnimationFrame(ovFrame); }
const ovNum = (x, d = 3) => (x < 0 ? '−' : '') + Math.abs(x).toFixed(d);
const ovCx = (c, d = 3) => `${ovNum(c[0], d)} ${c[1] < 0 ? '−' : '+'} ${Math.abs(c[1]).toFixed(d)}i`;
function ovReadout() {
  if (!ovs.ptOn || !ovs.point) { $('ptRead').textContent = ''; return; }
  const I = O.dragInfo(ovs.point.z, st.t, st.lnr, st.s);
  $('ptRead').textContent = `z = ${ovCx(I.z)}   w = log z = ${ovCx(I.w)}   w′ = α w = ${ovCx(I.wp)}   Droste level ${I.level}   |f′| = ${I.fprimeAbs.toFixed(3)}   arg f′ = ${(I.fprimeArg * 180 / Math.PI).toFixed(1)}°`;
}
function ovFrame(now) {
  ov.raf = 0;
  if (!ov.dirty) return;
  if (document.hidden || !main.visible) return;          // stays dirty; the observers call ovInvalidate when it is back
  ov.dirty = false;
  const r = ov.cv.getBoundingClientRect();
  const [w, h] = bufferSize(r.width || 640, r.height || 400, window.devicePixelRatio || 1, 1, OV_PX);
  if (ov.cv.width !== w || ov.cv.height !== h) { ov.cv.width = w; ov.cv.height = h; }
  const g = ov.cv.getContext('2d'); if (!g) return;
  g.clearRect(0, 0, w, h);
  if (ovActive()) O.draw(g, ovState(), ovView());
  if (!ov.drag || now - ov.lastRead > OV_READ_MS) { ov.lastRead = now || 0; ovReadout(); }   // the live region is not read out on every frame
  else setTimeout(ovInvalidate, OV_READ_MS);
}
function ovMode() { ov.cv.classList.toggle('live', ovInteractive()); ovInvalidate(); }
const ovPos = e => { const r = ov.cv.getBoundingClientRect(); return [(e.clientX - r.left) * ov.cv.width / (r.width || 1), (e.clientY - r.top) * ov.cv.height / (r.height || 1)]; };
function ovMove(e) {
  const [px, py] = ovPos(e), view = ovView();
  if (ov.drag === 'radius') ovs.radius = O.radiusFromPx(view, px, view.h / 2);       // along the horizontal axis
  else if (ov.drag === 'point') ovs.point = { z: O.pxToZ(view, px, py) };
  ovInvalidate();
}
ov.cv.addEventListener('pointerdown', e => {
  if (!ovInteractive()) return;
  const [px, py] = ovPos(e), hit = O.hitTest(ovState(), ovView(), px, py);
  if (hit === 'radius') ov.drag = 'radius'; else if (ovs.ptOn) ov.drag = 'point'; else return;
  try { ov.cv.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ }
  if (e.preventDefault) e.preventDefault();
  ovMove(e);
});
ov.cv.addEventListener('pointermove', e => { if (ov.drag) ovMove(e); });
const ovEnd = () => { if (ov.drag) { ov.drag = null; ovInvalidate(); } };
ov.cv.addEventListener('pointerup', ovEnd); ov.cv.addEventListener('pointercancel', ovEnd);
$('gridChk').addEventListener('change', e => { ovs.grid = e.target.checked; ovInvalidate(); });
$('gridStr').addEventListener('input', e => { ovs.gridT = clamp(+e.target.value, 0, 1); $('gridStrVal').textContent = ovs.gridT.toFixed(2); ovInvalidate(); });
$('ptChk').addEventListener('change', e => { ovs.ptOn = e.target.checked; if (ovs.ptOn && !ovs.point) ovs.point = { z: [0.8, 0.45] }; ovMode(); });
$('radChk').addEventListener('change', e => { ovs.radOn = e.target.checked; if (ovs.radOn && ovs.radius == null) ovs.radius = 1; ovMode(); });
$('ctrChk').addEventListener('change', e => { ovs.centre = e.target.checked; ovInvalidate(); });
$('unrollChk').addEventListener('change', e => { ovs.unroll = e.target.checked; ovInvalidate(); });

const CAP = {
  plane: 'The log plane of the twisted picture, s = log v. The blue and orange lines are the two periods of the picture; the bright cell is one fundamental domain, and every cell holds the whole picture once. Move the twist slider and the lattice turns: at t = 1 one period is the loop round the centre.',
  rect: 'The torus cut open: the rectangle [0, log r] × [0, 2π] of the log plane. Glue the two orange sides together and the two blue sides together, with the arrows matching, and you have the torus. The shaded tiles around it are the same picture repeated.',
  donut: 'The same rectangle glued into a donut. Orange is the loop round the hole (the scaling), blue is the loop round the tube (the turn). Drag sideways to turn it. This is a picture of the topology, not an isometric embedding.',
};
function setView(v) {
  st.view = v; $('sideCap').textContent = CAP[v];
  for (const b of document.querySelectorAll('#sideTabs button')) { b.classList.toggle('on', b.dataset.view === v); b.setAttribute('aria-selected', b.dataset.view === v ? 'true' : 'false'); }
  $('spinWrap').hidden = v !== 'donut';
  side.dirty = true; kick();
}
for (const b of document.querySelectorAll('#sideTabs button')) b.addEventListener('click', () => setView(b.dataset.view));
setView('plane');

// drag the donut sideways (vertical drags still scroll the page: touch-action is pan-y)
{
  let drag = null;
  side.cv.addEventListener('pointerdown', e => { if (st.view === 'donut') { drag = { x: e.clientX, r: st.rot[0] }; try { side.cv.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ } } });
  side.cv.addEventListener('pointermove', e => { if (drag) { st.rot[0] = drag.r + (e.clientX - drag.x) * 0.01; side.dirty = true; kick(); } });
  const end = () => { drag = null; };
  side.cv.addEventListener('pointerup', end); side.cv.addEventListener('pointercancel', end);
}

// ---- photo (local only) -----------------------------------------------------------------
let photoCanvas = null;
$('photoFile').addEventListener('change', e => {
  const f = e.target.files && e.target.files[0];
  if (!f || !/^image\//.test(f.type)) return;
  if (!main.gl) { $('photoNote').textContent = 'A photo needs WebGL2, which this browser does not have.'; return; }
  const url = URL.createObjectURL(f), img = new Image();
  img.onload = () => {
    const k = Math.min(1, 2048 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    photoCanvas = c;
    for (const v of [main, side]) if (v.gl) v.gl.setPhoto(c);
    st.photo = true; $('photoReset').hidden = false; markDirty();
  };
  img.onerror = () => { URL.revokeObjectURL(url); $('photoNote').textContent = 'That file could not be read as an image.'; };
  img.src = url;
});
$('photoReset').addEventListener('click', () => { st.photo = false; $('photoReset').hidden = true; $('photoFile').value = ''; markDirty(); });

// ---- TeX readouts ---------------------------------------------------------------------------
const f4 = v => v.toFixed(4);
export function alphaTexOf(t, lnr) {
  const b = t * lnr / E.TAU;
  if (t === 1 && Math.abs(lnr - Math.log(256)) < 1e-9) return `\\class{m1}{\\alpha}=\\frac{2\\pi i+\\log 256}{2\\pi i}=1-${f4(b)}\\,i`;
  return `\\class{m1}{\\alpha}(t)=1-${f4(b)}\\,i`;
}
export function symTexOf(t, lnr) {
  const r = Math.round(Math.exp(lnr));
  if (t < 1e-3) return `D(\\class{m2}{r}\\,z)=D(z),\\qquad \\class{m2}{r}=${r}`;
  if (t > 1 - 1e-3) {
    const n = E.numbers(Math.exp(lnr));
    return `T(\\lambda v)=T(v),\\quad |\\lambda|^{-1}=${n.shrink.toFixed(2)},\\quad \\text{turn }${n.rotationCwDeg.toFixed(2)}^{\\circ}`;
  }
  return `\\text{cut: the picture jumps by } r^{t}=${Math.exp(t * lnr).toFixed(1)}`;
}
let rdTimer = 0;
function readouts() { typeset($('alphaTex'), alphaTexOf(st.t, st.lnr), { display: false }); typeset($('symTex'), symTexOf(st.t, st.lnr), { display: false }); }
function readoutsSoon() { clearTimeout(rdTimer); rdTimer = setTimeout(readouts, 110); }

// ---- TeX load: none before the first picture, then by section ---------------------------
// MathJax (2 MB) loads and typesets only after the first frame is drawn. The
// stage boxes come first, then each box as it nears the screen (800 px early),
// at most TEX_SLICE_MS of work per slice. After TEX_IDLE_MS the rest drain one
// box per idle slice, so a reader who only scrolls still gets every formula.
export const TEX_SLICE_MS = 8, TEX_IDLE_MS = 2500;
const texWait = new Set(), texWork = [];
let texBusy = false;
const yieldIdle = () => new Promise(res => (window.requestIdleCallback ? window.requestIdleCallback(() => res(), { timeout: 200 }) : setTimeout(res, 16)));
function texPush(el) { if (texWait.delete(el)) { texWork.push(el); texPump(); } }
async function texPump() {
  if (texBusy) return;
  texBusy = true;
  await firstFrame;
  while (texWork.length) {
    const t0 = performance.now();
    while (texWork.length && performance.now() - t0 < TEX_SLICE_MS) {
      const el = texWork.shift();
      await typeset(el, el.dataset.tex, { display: !('inline' in el.dataset) });
    }
    if (texWork.length) await yieldIdle();
  }
  texBusy = false;
}
function scheduleTex() {
  const els = [...$('doc').querySelectorAll('[data-tex]')];
  for (const el of els) texWait.add(el);
  for (const el of els) if (el.closest('#stage')) texPush(el);          // the controls and readouts, first
  if (window.IntersectionObserver) {
    const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); texPush(e.target); } }, { rootMargin: '800px 0px' });
    for (const el of els) if (texWait.has(el)) io.observe(el);
  }
  setTimeout(async function drain() {
    await firstFrame;
    for (const el of [...texWait]) { texPush(el); await yieldIdle(); }
  }, TEX_IDLE_MS);
}

// ---- numeric curvature check -------------------------------------------------------------------
$('curvBtn').addEventListener('click', () => {
  const pts = [[0.8, 0.3], [1.7, -0.9], [-2.2, 1.4], [0.35, 2.6], [-1.1, -1.9]];
  const inDisc = [[0.1, 0.2], [0.4, -0.3], [-0.5, 0.2], [0.3, 0.6], [-0.2, -0.7]];
  const rows = [['cylinder |dz|²/|z|²', E.phiCylinder, pts], ['pull-back by z^α (α at t = 1)', E.phiPower(E.alphaOf(1)), pts],
    ['sphere 2/(1+|z|²)', E.phiSphere, pts], ['disc 2/(1−|z|²)', (x, y) => Math.log(2 / (1 - x * x - y * y)), inDisc]];
  const fmt = k => (Math.abs(k) < 1e-4 ? k.toExponential(1) : k.toFixed(4));
  let h = '<table><tr><th>metric</th><th>K at five points</th></tr>';
  for (const [n, phi, ps] of rows) h += `<tr><td>${n}</td><td>${ps.map(p => fmt(E.curvature(phi, p[0], p[1]))).join('  ')}</td></tr>`;
  $('curvOut').innerHTML = h + '</table>';
});

// ---- boot ---------------------------------------------------------------------------------------
syncTw(); syncRr(); syncZoom(); $('spdVal').textContent = st.secs + ' s';
scheduleTex();
firstFrame.then(readouts);
if (cpuMode) cpuPaint();
markDirty();
if (!reduce) setTimeout(() => { if (st.t === 0 && !st.morph && !st.saver) { st.morph = { a: 0, b: 1, u: 0, dur: 6 }; last = 0; kick(); } }, 900);

installSaver({ st, E, Gl, makeSaverActive(on) { st.saver = on; if (!on) { last = 0; markDirty(); } } });
