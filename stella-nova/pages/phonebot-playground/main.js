// ============================================================================
//  PHONEBOT PLAYGROUND  ·  main.js — the page: view, panel, dock, keys, loop
// ----------------------------------------------------------------------------
//  sim.js runs the physics (no DOM). show.js draws the designed robot over the
//  physics geoms. This file mounts the MuJoCo Lab three.js
//  renderer (../mujoco-lab/render), owns the pointer (orbit, pinch, tap = push),
//  the keys, the sliders and the loop. The robot model is this site's own
//  approximation and the gait is hand-written (controller.js), see the page text.
//
//  CONTROLS  arrows / WASD walk and turn · tap or click the scene: push ·
//            Space pause · R reset · P push · drag orbit · pinch or wheel zoom
//  PHONE     #dock at the base; portrait #panel is a bottom sheet (grip tap =
//            half/full), landscape a drawer. occlusion() shifts the camera view
//            offset so the panel never covers the robot.
//  LOOP      fixed 2 ms physics steps; at most STEP_CAP per frame and a wall
//            time budget; the rest is dropped, never caught up.
//
//  GREP MAP
//    async function boot ........... MuJoCo + first robot
//    async function loadScene ...... (re)build for a new floor
//    function mountView ............ renderer into #stage, pixel ratio <= 2
//    function bindPointer .......... orbit, pinch, wheel, tap push
//    function onKey / onKeyUp ...... keyboard; held commands
//    function frame ................ loop, budget, HUD
//    function buildLoad / hudLoad .. one bar for each servo in the HUD
//    function drawCurve ............ servo torque against speed
//    function buildPose ............ 13 joint sliders (Pose mode)
//    function release .............. pagehide cleanup
//    import './saver.js' ........... screensaver hook, see saver.js
// ============================================================================
import { loadMuJoCo } from '../mujoco-lab/core/engine.js';
import { createMjRenderer } from '../mujoco-lab/render/renderer.js';
import { loadRobot } from './sim.js';
import { createShow } from './show.js';
import { createFollow } from './motion.js';
import { loadOf } from './signals.js';
import { JOINTS } from './model.js';
import { TERRAINS } from './terrain.js';
import './saver.js';             // the screensaver hook (window.snSaver); main.js frame() pauses on snSaverActive
import { KEYMAP, PREVENT_KEYS, keyName, isFormTag, commandFromKeys, poseTargets, servoParams, torqueLimitAt } from './controller.js';

const $ = id => document.getElementById(id);
const PHONE_Q = matchMedia('(max-width:768px), (max-height:500px) and (pointer:coarse)');
const COARSE_Q = matchMedia('(pointer:coarse)');
const follow = createFollow([0, 0, 0.25]), camArg = { lookat: follow.x };   // the camera eases after the robot
const STEP_CAP = 40;            // physics steps per frame at most (80 ms)
const BUDGET_MS = 10;           // wall time for physics in one frame
const DPR_CAP = 2;
let mj = null, R = null, view = null, show = null, THREE = null, canvas = null;
let terrain = 'flat', friction = 0.9, push = 0.5, playing = true, hidden = false, released = false;
let raf = 0, lastT = 0, frameNo = 0, loadToken = 0, poseRows = [];
const held = new Set(), occ = { l: 0, r: 0, t: 0, b: 0 };
const servoUI = { torque: 1, gain: 1, droop: 1, delay: 0 };
const poseVals = JOINTS.map(j => j.stand);

function status(msg, err = false) { $('boot').hidden = !msg; $('boot').textContent = msg || ''; $('boot').classList.toggle('err', !!err); }

async function boot() {
  status('Loading MuJoCo…');
  try { mj = await loadMuJoCo(); } catch (e) { console.error(e); status('MuJoCo could not load: ' + (e && e.message || e), true); return; }
  await loadScene();
  raf = requestAnimationFrame(frame);
}

async function loadScene() {
  const token = ++loadToken;
  let R2;
  try { R2 = loadRobot(mj, { terrain, friction }); } catch (e) { console.error(e); status('The robot could not load: ' + (e && e.message || e), true); return; }
  if (token !== loadToken || released) { R2.dispose(); return; }
  R2.setServo(servoUI); R2.pose = poseTargets(poseVals); R2.mode = $('modeSeg').querySelector('.on').dataset.mode;
  const old = R; R = R2;
  if (view) view.setSim(R.S); else await mountView();
  if (show) show.bind(R);
  if (old) old.dispose();
  syncCmd();
  status(view ? '' : 'The 3D view could not start (WebGL).', !view);
}

async function mountView() {
  if (view || released) return view;
  try {
    THREE = THREE || globalThis.THREE || await import('three');
    canvas = document.createElement('canvas'); canvas.id = 'view'; canvas.tabIndex = 0; canvas.setAttribute('aria-hidden', 'true');
    $('stage').appendChild(canvas);
    view = createMjRenderer(canvas, R.S, { THREE, phone: PHONE_Q.matches, theme: 'night', interact: false, flags: { perturb: false } });
    view.resize();
    show = createShow(view, { THREE, phone: PHONE_Q.matches, coarse: PHONE_Q.matches || COARSE_Q.matches });
    view.setCamera({ mode: 'free', azimuth: 148, elevation: -14, distance: PHONE_Q.matches ? 1.35 : 1.0, lookat: follow.x });
    bindPointer();
    return view;
  } catch (e) { console.error(e); view = null; return null; }
}

// ---- pointer: orbit, pinch, wheel, tap = push ------------------------------------------
function bindPointer() {
  const pts = new Map();
  let start = null, pinch = 0, moved = 0;
  const cam = () => view.getCamera();
  canvas.addEventListener('pointerdown', e => {
    canvas.focus({ preventScroll: true });          // the page runs in an iframe: take the keys
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* old browser */ }
    if (pts.size === 1) { start = { x: e.clientX, y: e.clientY, t: performance.now() }; moved = 0; }
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); moved = 99; }
    $('hint').classList.add('gone');
  });
  canvas.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p || !view) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1];
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) {
      moved += Math.abs(dx) + Math.abs(dy);
      const c = cam(); view.setCamera({ azimuth: c.azimuth - dx * 0.3, elevation: Math.max(-80, Math.min(10, c.elevation - dy * 0.3)) });
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch > 1 && d > 1) zoom(pinch / d);
      pinch = d;
    }
  });
  const up = e => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (pts.size === 0 && start && moved < 8 && performance.now() - start.t < 400 && e.type === 'pointerup') doPush();
    if (pts.size === 0) start = null;
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(Math.max(-100, Math.min(100, e.deltaY)) * 0.002)); }, { passive: false });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
}
function zoom(f) { if (!view) return; const c = view.getCamera(); view.setCamera({ distance: Math.max(0.35, Math.min(4, c.distance * f)) }); }
// push away from the camera, along the ground
function doPush() {
  if (!R || !view) return;
  const a = view.getCamera().azimuth * Math.PI / 180;
  R.doPush([Math.cos(a), Math.sin(a)], push);
}

// ---- view offset: the panel never covers the robot ----------------------------------
const OVERLAYS = () => [$('panel'), $('dock'), document.querySelector('.topbar')].filter(Boolean);
function occlusion(w, h) {
  const o = { l: 0, r: 0, t: 0, b: 0 };
  for (const e of OVERLAYS()) {
    const q = e.getBoundingClientRect();
    const x0 = Math.max(0, q.left), x1 = Math.min(w, q.right), y0 = Math.max(0, q.top), y1 = Math.min(h, q.bottom);
    if (x1 - x0 < 1 || y1 - y0 < 1) continue;
    const fw = (x1 - x0) / w, fh = (y1 - y0) / h;
    if (fw >= fh) { if (fw < 0.5) continue; if (y0 + y1 > h) o.b = Math.max(o.b, h - y0); else o.t = Math.max(o.t, y1); }
    else { if (fh < 0.5) continue; if (x0 + x1 < w) o.l = Math.max(o.l, x1); else o.r = Math.max(o.r, w - x0); }
  }
  return o;
}
function frameView(snap = false) {
  if (!view || !view.camera || !view.camera.setViewOffset) return;
  const w = innerWidth, h = innerHeight, o = occlusion(w, h);
  for (const k in occ) occ[k] = snap ? o[k] : occ[k] + (o[k] - occ[k]) * 0.18;
  view.camera.setViewOffset(w, h, (occ.r - occ.l) / 2, (occ.b - occ.t) / 2, w, h);
  view.camera.updateProjectionMatrix();
}

// ---- loop -------------------------------------------------------------------------------
function frame(t) {
  raf = requestAnimationFrame(frame);
  if (!R || !view || released || hidden || window.snSaverActive) { lastT = t; return; }
  const dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 1 / 60;
  lastT = t;
  if (playing) { R.cmd = commandFromKeys(held); R.advance(dt, { maxSteps: STEP_CAP, budgetMs: BUDGET_MS }); }
  show.frame(R, playing ? dt : 0);
  const q = R.d.qpos;
  follow.step(q[0], q[1], q[2] - 0.03, dt);
  view.setCamera(camArg);
  frameView();
  view.render();
  if (++frameNo % 4 === 0) hud();
}
function hud() {
  const s = R.stats();
  $('rSpeed').textContent = `${s.speed.toFixed(2)} m/s`;
  $('rHeight').textContent = `${s.height.toFixed(2)} m`;
  $('rTorque').textContent = `${s.torqueSum.toFixed(1)} N·m`;
  const f = $('rFell');
  f.textContent = s.fell ? 'FELL - press Reset' : (R.pushLeft > 0 ? 'pushed' : 'upright');
  f.className = s.fell ? 'bad' : 'ok';
  hudLoad();
  if (R.mode === 'pose') for (const r of poseRows) r.val.textContent = (R.jointValue(r.i) * 180 / Math.PI).toFixed(0) + '°';
}

// ---- servo load bars: torso, left leg, right leg (the order of JOINTS) -----------------
const loadBars = [], loadShown = [];
function buildLoad() {
  JOINTS.forEach((j, i) => {
    const bar = document.createElement('i'), fill = document.createElement('b');
    bar.title = j.name.replace(/_/g, ' ');
    if (i === 1 || i === 7) bar.className = 'gap';
    bar.appendChild(fill); $('rLoad').appendChild(bar); loadBars.push(fill); loadShown.push(-1);
  });
}
function hudLoad() {
  let peak = 0;
  for (let i = 0; i < loadBars.length; i++) {
    const u = loadOf(R.tau[i], R.params.tauMax), pc = Math.round(u * 50) * 2;
    if (u > peak) peak = u;
    if (pc === loadShown[i]) continue;
    loadShown[i] = pc;
    loadBars[i].style.transform = `scaleY(${Math.max(0.06, pc / 100)})`;
    loadBars[i].className = pc >= 90 ? 'hot' : pc >= 55 ? 'warm' : '';
  }
  $('rPeak').textContent = `peak ${Math.round(peak * 100)}%`;
}

// ---- servo curve --------------------------------------------------------------------------
function drawCurve() {
  const c = $('torqueCurve'), g = c.getContext('2d'), W = c.width, H = c.height;
  g.clearRect(0, 0, W, H);
  const base = servoParams(), p = servoParams(servoUI), vmax = 9, tmax = 1.9;
  const X = v => 28 + (W - 36) * v / vmax, Y = t => H - 14 - (H - 24) * t / tmax;
  g.strokeStyle = 'rgba(150,180,230,0.1)'; g.fillStyle = '#8b93a5'; g.font = '10px system-ui'; g.lineWidth = 1;
  for (let t = 0.5; t < tmax; t += 0.5) { g.beginPath(); g.moveTo(28, Y(t)); g.lineTo(W - 6, Y(t)); g.stroke(); }
  g.strokeStyle = 'rgba(150,180,230,0.3)';
  g.beginPath(); g.moveTo(28, 6); g.lineTo(28, H - 14); g.lineTo(W - 6, H - 14); g.stroke();
  g.fillText('N·m', 2, 14); g.fillText('joint speed, rad/s', W - 100, H - 2);
  const line = (q, col) => { g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); for (let v = 0; v <= vmax; v += 0.1) { const y = Y(torqueLimitAt(q, v)); v === 0 ? g.moveTo(X(v), y) : g.lineTo(X(v), y); } g.stroke(); };
  line(base, 'rgba(139,147,165,0.7)');
  g.fillStyle = 'rgba(240,163,94,0.14)'; g.beginPath(); g.moveTo(X(0), Y(0)); for (let v = 0; v <= vmax; v += 0.1) g.lineTo(X(v), Y(torqueLimitAt(p, v))); g.lineTo(X(vmax), Y(0)); g.fill();
  line(p, '#f0a35e');
}

// ---- panel, sliders, floor ------------------------------------------------------------
function bindSlider(id, out, fmt, on) {
  const s = $(id), o = $(out), upd = () => { o.textContent = fmt(+s.value); };
  s.addEventListener('input', () => { upd(); on(+s.value); });
  upd();
}
function applyServo() { if (R) R.setServo(servoUI); drawCurve(); }
function setPose(on) {
  if (!R) return;
  R.mode = on ? 'pose' : 'walk';
  for (const b of $('modeSeg').querySelectorAll('button')) { const a = (b.dataset.mode === 'pose') === on; b.classList.toggle('on', a); b.setAttribute('aria-pressed', String(a)); }
  $('joints').classList.toggle('off', !on);
  if (on) { for (let i = 0; i < poseVals.length; i++) poseVals[i] = R.targets[i]; R.pose = poseTargets(poseVals); syncPoseSliders(); }
}
function syncPoseSliders() { for (const r of poseRows) r.inp.value = poseVals[r.i]; }
function buildPose() {
  const box = $('joints'); box.textContent = ''; poseRows = [];
  JOINTS.forEach((j, i) => {
    const lab = document.createElement('label'); lab.className = 'sl';
    const nm = document.createElement('span'); nm.textContent = j.name.replace(/_/g, ' ');
    const inp = document.createElement('input'); inp.type = 'range'; inp.min = j.range[0]; inp.max = j.range[1]; inp.step = 0.01; inp.value = j.stand; inp.setAttribute('aria-label', j.name + ' target');
    const val = document.createElement('output'); val.textContent = '';
    inp.addEventListener('input', () => { if (R && R.mode !== 'pose') setPose(true); poseVals[i] = +inp.value; if (R) R.pose = poseTargets(poseVals); });
    lab.append(nm, inp, val); box.appendChild(lab); poseRows.push({ i, inp, val });
  });
  box.classList.add('off');
}
function buildFloor() {
  const seg = $('floorSeg');
  for (const t of TERRAINS) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = t.label; b.dataset.floor = t.id;
    b.className = t.id === terrain ? 'on' : ''; b.setAttribute('aria-pressed', String(t.id === terrain));
    b.addEventListener('click', () => {
      terrain = t.id;
      for (const x of seg.querySelectorAll('button')) { const a = x.dataset.floor === terrain; x.classList.toggle('on', a); x.setAttribute('aria-pressed', String(a)); }
      loadScene();
    });
    seg.appendChild(b);
  }
}
function setOpen(open) {
  const p = $('panel');
  p.classList.toggle('open', open); if (!open) p.classList.remove('full');
  document.body.classList.toggle('panel-closed', !open);
  $('dockPanel').setAttribute('aria-expanded', String(open)); $('gear').setAttribute('aria-expanded', String(open));
  setTimeout(() => frameView(true), 320);
}
function doReset() { if (R) { R.reset(); held.clear(); syncCmd(); } }
function syncCmd() { for (const b of document.querySelectorAll('[data-cmd]')) b.classList.toggle('held', held.has(b.dataset.cmd)); }
function bindUI() {
  const toggle = () => setOpen(!$('panel').classList.contains('open'));
  $('gear').addEventListener('click', toggle); $('dockPanel').addEventListener('click', toggle); $('panelClose').addEventListener('click', () => setOpen(false));
  setOpen(!PHONE_Q.matches);
  PHONE_Q.addEventListener('change', e => setOpen(!e.matches));
  const grip = $('sheetGrip'); let gy = null;
  grip.addEventListener('pointerdown', e => { gy = e.clientY; try { grip.setPointerCapture(e.pointerId); } catch (x) { /* old browser */ } });
  grip.addEventListener('pointerup', e => {
    if (gy === null) return;
    const dy = e.clientY - gy, p = $('panel'); gy = null;
    if (Math.abs(dy) < 8) p.classList.toggle('full'); else if (dy < -40) p.classList.add('full');
    else if (dy > 40) { if (p.classList.contains('full')) p.classList.remove('full'); else setOpen(false); }
  });
  grip.addEventListener('pointercancel', () => { gy = null; });
  for (const b of $('modeSeg').querySelectorAll('button')) b.addEventListener('click', () => setPose(b.dataset.mode === 'pose'));
  // drive buttons: hold while the pointer is down
  for (const b of document.querySelectorAll('[data-cmd]')) {
    const on = e => { e.preventDefault(); held.add(b.dataset.cmd); if (R && R.mode === 'pose') setPose(false); syncCmd(); try { b.setPointerCapture(e.pointerId); } catch (x) { /* old */ } };
    const off = () => { held.delete(b.dataset.cmd); syncCmd(); };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
  }
  $('btnReset').addEventListener('click', doReset); $('dockReset').addEventListener('click', doReset);
  $('btnPush').addEventListener('click', doPush); $('dockPush').addEventListener('click', doPush);
  $('btnPause').addEventListener('click', () => { playing = !playing; $('btnPause').setAttribute('aria-pressed', String(!playing)); $('btnPause').textContent = playing ? 'Pause' : 'Play'; });
  bindSlider('slPush', 'oPush', v => `${v.toFixed(2)}`, v => { push = v; });
  bindSlider('slTorque', 'oTorque', v => `x${v.toFixed(2)}`, v => { servoUI.torque = v; applyServo(); });
  bindSlider('slGain', 'oGain', v => `x${v.toFixed(2)}`, v => { servoUI.gain = v; applyServo(); });
  bindSlider('slDroop', 'oDroop', v => `x${v.toFixed(2)}`, v => { servoUI.droop = v; applyServo(); });
  bindSlider('slDelay', 'oDelay', v => `${v * 20} ms`, v => { servoUI.delay = v; applyServo(); });
  bindSlider('slFric', 'oFric', v => v.toFixed(2), v => { friction = v; if (R) R.setFriction(v); });
  buildFloor(); buildPose(); buildLoad(); drawCurve();
  addEventListener('keydown', onKey); addEventListener('keyup', onKeyUp);
  addEventListener('blur', () => { held.clear(); syncCmd(); });
  addEventListener('resize', () => { if (view) { view.resize(); frameView(true); } });
  document.addEventListener('visibilitychange', () => { hidden = document.hidden; lastT = 0; if (hidden) { held.clear(); syncCmd(); } });
  setTimeout(() => $('hint').classList.add('gone'), 20000);
}
function onKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (isFormTag(e.target && e.target.tagName)) return;
  const k = keyName(e.key);
  if (PREVENT_KEYS.includes(e.key)) e.preventDefault();
  if (KEYMAP[k]) { held.add(KEYMAP[k]); if (R && R.mode === 'pose') setPose(false); syncCmd(); }
  else if (k === ' ') $('btnPause').click();
  else if (k === 'r') doReset();
  else if (k === 'p') doPush();
  else return;
  $('hint').classList.add('gone');
}
function onKeyUp(e) { const k = keyName(e.key); if (KEYMAP[k]) { held.delete(KEYMAP[k]); syncCmd(); } }

function release() {
  released = true; cancelAnimationFrame(raf);
  try { if (show) show.dispose(); if (view) view.dispose(); } catch (e) { /* gone */ }
  try { const gl = canvas && (canvas.getContext('webgl2') || canvas.getContext('webgl')); const x = gl && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) { /* gone */ }
  try { if (R) R.dispose(); } catch (e) { /* gone */ }
  view = null; show = null; R = null;
}
addEventListener('pagehide', e => { if (!e.persisted) release(); });
window.__phonebot = { get robot() { return R; }, get view() { return view; }, reset: doReset, push: doPush };

bindUI();
boot();
