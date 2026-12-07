// ============================================================================
//  PLANIMETER  ·  main.js — renderer, orbit camera, the tracer drag, controls
// ----------------------------------------------------------------------------
//  Runs the instrument of planimeter.js, poses the 3D scene of scene.js each
//  frame, and wires the page: shape buttons, draw-your-own, polar / linear,
//  views (orbit, top, wheel close-up), field and trail toggles, "trace for
//  me", direction and loops, the wheel and arm sliders, the readout. The 2D
//  diagrams are in figs.js; TeX is typeset by lib/sci-math.js (MathJax SVG).
//  The one 3D stage can move into the later sections (data-stage-slot).
//  window.planimeterApp is what saver.js drives.
//
//  GREP MAP
//    function chooseShape ..... new shape, instrument to its start
//    function startRun ........ "trace for me"
//    pointerdown (capture) .... tracer drag, draw-your-own, or orbit
//    function frame ........... run, move, pose, readout, render
//    function readout ......... turns, reading, true area, error
//    const env ................ the saver's view of the page
// ============================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createBuild } from './kit.js';
import { build } from './scene.js';
import * as P from './planimeter.js';
import { figCells, figField, figSweep, figWheel, figZero, figCal } from './figs.js';
import { typesetAll } from '../../lib/sci-math.js';

const $ = id => document.getElementById(id);
const canvas = $('view'), wrap = $('stageWrap');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.setClearColor(0x0a0c12, 1);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xdde6ff, 0x3a2a1a, 1.2));
const key = new THREE.DirectionalLight(0xfff3e0, 2.0); key.position.set(30, 80, 40); scene.add(key);
const camera = new THREE.PerspectiveCamera(32, 1, 1, 600);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.minDistance = 8; controls.maxDistance = 160; controls.maxPolarAngle = Math.PI * 0.49;
const B = createBuild(), sc = build(B); scene.add(B.root);

// ---- state ----
const S = { shape: P.makeShape('lake'), cfg: { ...P.DEF.polar }, inst: null, dir: 1, loops: 1, run: null, drag: false, drawing: false, view: 'orbit', follow: false, field: false, trail: false, saver: false, vel: { roll: 0, slip: 0 }, lastSw: 0, lastLog: null };
S.inst = P.makeInst(S.cfg);
const reachMsg = $('msg');
function fit() { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(w, h, false); camera.aspect = w / h; if (camera.view && camera.view.enabled) camera.setViewOffset(w, h, 0, camera.view.offsetY, w, h); camera.updateProjectionMatrix(); }
new ResizeObserver(fit).observe(canvas); fit();

function setView(name) {
  S.view = name; S.follow = name === 'close'; const t = controls.target;
  if (name === 'orbit') { t.set(0, 0, 0); camera.position.set(0, 58, 62); }
  else if (name === 'top') { t.set(-1, 0, 0); camera.position.set(-1, 78, 0.01); }
  else { t.copy(sc.wheelPos); camera.position.copy(sc.wheelPos).add(new THREE.Vector3(7, 9, 12)); }
  controls.update(); document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === name)));
}
function warn() {
  const r = P.reachShape(S.cfg, S.shape.pts), poleIn = S.shape.id === 'inside';
  reachMsg.textContent = r.ok ? (poleIn ? 'The pole is inside the curve: the reading is the area minus the zero circle.' : '') : 'The instrument cannot reach all of this shape. Change the pole position or the arm length.';
  reachMsg.classList.toggle('bad', !r.ok); return r.ok;
}
function sync() { S.inst.setCfg(S.cfg); sc.setMode(S.cfg); sc.setZero(S.cfg, S.shape.id === 'inside'); warn(); }
function zero() { S.run = null; S.inst.reset(S.shape.ref); sc.clearInk(); S.lastLog = null; S.lastSw = 0; $('bTrace').textContent = 'Trace for me'; }
function chooseShape(id, keepCfg) {
  S.drawing = false; if (id === 'inside' && !keepCfg) { S.cfg = { ...P.INSIDE_CFG }; syncUi(); } else if (S.shape.id === 'inside' && id !== 'inside' && !keepCfg) { S.cfg = { ...P.DEF.polar }; syncUi(); }
  S.shape = P.makeShape(id); sc.setShape(S.shape.pts); sync();
  S.inst.place(P.makeRunner(S.shape.pts).at(0)); zero();
  document.querySelectorAll('#shapes button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
}
function syncUi() {
  const c = S.cfg; $('fArm').min = c.mode === 'polar' ? (S.shape.id === 'inside' ? 7 : 8) : 14; $('fArm').max = c.mode === 'polar' ? (S.shape.id === 'inside' ? 9 : 12) : 18; $('fArm').value = c.L; $('fWheel').value = c.f;
  $('vArm').textContent = c.L.toFixed(1) + ' cm'; $('vWheel').textContent = (c.f * c.L).toFixed(1) + ' cm from the elbow';
  $('mPolar').setAttribute('aria-pressed', String(c.mode === 'polar')); $('mLinear').setAttribute('aria-pressed', String(c.mode === 'linear')); $('sPole').hidden = c.mode !== 'polar';
}
function startRun(seconds) {
  if (S.drawing) return; const R = P.makeRunner(S.shape.pts, { dir: S.dir, loops: S.loops });
  S.inst.place(R.at(0)); zero(); S.run = { R, s: 0, speed: seconds ? R.total / seconds : 7 }; $('bTrace').textContent = 'Stop';
}

// ---- pointer: tracer drag / draw / orbit ----
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.1), hit = new THREE.Vector3();
function boardPt(e) { const r = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera); return ray.ray.intersectPlane(plane, hit) ? [hit.x, -hit.z] : null; }
let draw = [];
wrap.addEventListener('pointerdown', e => {
  if (S.saver || e.target !== canvas) return;
  if (S.drawing) { const p = boardPt(e); if (!p) return; controls.enabled = false; draw = [p]; S.dragId = e.pointerId; sc.clearInk(); S.draw = true; e.preventDefault(); return; }
  const r = canvas.getBoundingClientRect(), v = sc.tracerPos.clone().project(camera), px = (v.x + 1) / 2 * r.width + r.left, py = (1 - v.y) / 2 * r.height + r.top;
  if (Math.hypot(e.clientX - px, e.clientY - py) < (e.pointerType === 'touch' ? 52 : 34)) { controls.enabled = false; S.drag = true; S.run = null; $('bTrace').textContent = 'Trace for me'; S.dragId = e.pointerId; e.preventDefault(); e.stopPropagation(); }
}, true);
window.addEventListener('pointermove', e => {
  if (e.pointerId !== S.dragId) return; const p = boardPt(e); if (!p) return;
  if (S.draw) { const l = draw[draw.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 0.15) { draw.push(p); sc.inkAdd(p); } } else if (S.drag) moveTo(p);
});
function endDrag(e) {
  if (e.pointerId !== S.dragId) return; controls.enabled = true; S.dragId = null;
  if (S.draw) { S.draw = false; const sh = P.fromDrawn(draw); if (!sh) { reachMsg.textContent = 'Draw a bigger closed loop.'; return; } S.drawing = false; S.shape = sh; sc.setShape(sh.pts); sc.clearInk(); sync(); S.inst.place(sh.pts[0]); zero(); $('bDraw').setAttribute('aria-pressed', 'false'); }
  S.drag = false;
}
window.addEventListener('pointerup', endDrag); window.addEventListener('pointercancel', endDrag);

function moveTo(p) {
  const r = S.inst.moveTo(p, 0.04), T = S.inst.S.T; sc.inkAdd(T);
  const d = S.inst.swept() - S.lastSw;
  if (!S.lastLog || Math.hypot(T[0] - S.lastLog[0], T[1] - S.lastLog[1]) > 0.3) { sc.logSweep(S.inst.S.E, T, d); S.lastLog = T.slice(); S.lastSw = S.inst.swept(); }
  return r;
}

// ---- readout ----
function readout() {
  const I = S.inst, c = S.cfg, st = P.loopStatus(I, S.shape.area, S.shape.id === 'inside'), d = P.drumReading(I.roll(), c.rw);
  $('rTurns').textContent = (d.neg ? '-' : '') + d.whole + ' + ' + String(d.div).padStart(2, '0') + '.' + d.ver + ' / 100  (' + d.turns.toFixed(3) + ' turns)';
  $('rRead').textContent = I.reading().toFixed(2) + ' cm²'; $('rTrue').textContent = S.shape.area.toFixed(2) + ' cm²' + (S.shape.id === 'inside' ? ' (zero circle ' + P.zeroCircle(c).area.toFixed(1) + ')' : '');
  $('rErr').textContent = st.errPct == null ? (st.k ? 'trace back to the start' : 'open path') : (st.k > 1 ? st.k + ' loops: ' : st.k < 0 ? st.k + ' loop: ' : '') + st.errPct.toFixed(3) + ' %';
  $('rLim').hidden = !I.S.limit;
  return st;
}

// ---- frame loop ----
let last = 0, raf = 0;
const app = { ready: true, canvas, env: null, onFrame: null, saver: null };
function frame(t) {
  raf = 0; if (document.hidden) return; raf = requestAnimationFrame(frame);
  const dt = Math.min(0.1, (t - last) / 1000 || 0.016); last = t; let dR = 0, dS = 0;
  if (S.run) {
    S.run.s = Math.min(S.run.R.total, S.run.s + S.run.speed * dt); const r = moveTo(S.run.R.at(S.run.s)); dR += r.dRoll; dS += r.dSlip;
    if (S.run.s >= S.run.R.total) { S.run = null; $('bTrace').textContent = 'Trace for me'; }
  } else { const r0 = S.inst.roll(), s0 = S.inst.slip(); dR = S.inst.roll() - r0; dS = S.inst.slip() - s0; }
  const k = Math.min(1, dt * 8); S.vel.roll += (dR / Math.max(dt, 1e-3) - S.vel.roll) * k; S.vel.slip += (dS / Math.max(dt, 1e-3) - S.vel.slip) * k;
  sc.update(S.inst, S.vel); readout();
  if (S.follow && !S.saver) { const d = sc.wheelPos.clone().sub(controls.target).multiplyScalar(Math.min(1, dt * 6)); controls.target.add(d); camera.position.add(d); }
  if (app.onFrame) app.onFrame(dt); else controls.update();
  renderer.render(scene, camera);
}
function kick() { if (!raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } }
document.addEventListener('visibilitychange', kick);

// ---- UI ----
const sb = $('shapes');
for (const s of [...P.SHAPES, { id: 'inside', name: 'Pole inside' }]) { const b = document.createElement('button'); b.type = 'button'; b.dataset.id = s.id; b.textContent = s.name; b.onclick = () => chooseShape(s.id); sb.appendChild(b); }
$('bDraw').onclick = () => { S.drawing = !S.drawing; $('bDraw').setAttribute('aria-pressed', String(S.drawing)); reachMsg.classList.remove('bad'); reachMsg.textContent = S.drawing ? 'Drag on the board to draw a closed curve, then let go.' : ''; if (S.drawing) { setView('top'); S.run = null; } };
$('bTrace').onclick = () => { if (S.run) { S.run = null; $('bTrace').textContent = 'Trace for me'; } else startRun(); };
$('bDir').onclick = () => { S.dir = -S.dir; $('bDir').textContent = S.dir > 0 ? 'Counter-clockwise' : 'Clockwise'; };
$('bLoops').onclick = () => { S.loops = S.loops === 1 ? 2 : 1; $('bLoops').textContent = S.loops + (S.loops === 1 ? ' loop' : ' loops'); };
$('bZero').onclick = () => { S.inst.reset(S.shape.ref); sc.clearInk(); S.run = null; $('bTrace').textContent = 'Trace for me'; };
$('bStart').onclick = () => { S.inst.place(P.makeRunner(S.shape.pts).at(0)); zero(); };
$('tField').onclick = () => { S.field = !S.field; sc.setField(S.field); $('tField').setAttribute('aria-pressed', String(S.field)); };
$('tTrail').onclick = () => { S.trail = !S.trail; sc.setTrail(S.trail); $('tTrail').setAttribute('aria-pressed', String(S.trail)); };
document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => setView(b.dataset.view));
function setMode(m) { S.cfg = m === 'linear' ? { ...P.DEF.linear } : (S.shape.id === 'inside' ? { ...P.INSIDE_CFG } : { ...P.DEF.polar }); syncUi(); sync(); zero(); S.inst.place(P.makeRunner(S.shape.pts).at(0)); }
$('mPolar').onclick = () => setMode('polar'); $('mLinear').onclick = () => setMode('linear');
$('sPole').onchange = e => { const k = P.POLES[e.target.value]; S.cfg = { ...S.cfg, pole: k.pole, sigma: k.sigma }; sync(); S.inst.place(P.makeRunner(S.shape.pts).at(0)); zero(); };
$('fArm').oninput = e => { S.cfg = { ...S.cfg, L: +e.target.value }; $('vArm').textContent = S.cfg.L.toFixed(1) + ' cm'; $('vWheel').textContent = (S.cfg.f * S.cfg.L).toFixed(1) + ' cm from the elbow'; sync(); S.inst.place(P.makeRunner(S.shape.pts).at(0)); zero(); };
$('fWheel').oninput = e => { S.cfg = { ...S.cfg, f: +e.target.value }; $('vWheel').textContent = (S.cfg.f * S.cfg.L).toFixed(1) + ' cm from the elbow'; S.inst.setCfg(S.cfg); };   // the reading follows: roll(s) is linear in s
// move the stage into a later section
document.querySelectorAll('[data-show]').forEach(b => b.onclick = () => {
  const slot = $(b.dataset.slot); slot.appendChild(wrap); const p = b.dataset.show;
  if (p === 'sweep') { chooseShape('lake'); S.trail = true; sc.setTrail(true); S.field = false; sc.setField(false); setView('top'); }
  if (p === 'wheel') { chooseShape('blob'); setView('close'); }
  if (p === 'zero') { chooseShape('inside'); setView('top'); }
  if (p === 'field') { chooseShape('circle'); S.field = true; sc.setField(true); setView('orbit'); }
  for (const [id, v] of [['tTrail', S.trail], ['tField', S.field]]) $(id).setAttribute('aria-pressed', String(v));
  slot.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});
$('bTop').onclick = () => { $('hero').appendChild(wrap); $('hero').scrollIntoView({ behavior: 'smooth' }); };

// ---- the saver's view of the page ----
let keep = null;
app.saver = on => {
  S.saver = on; document.documentElement.classList.toggle('pl-saver', on);
  if (on) { keep = { cfg: { ...S.cfg }, shape: S.shape.id, field: S.field, trail: S.trail, view: S.view, parent: wrap.parentElement }; $('hero').appendChild(wrap); controls.enabled = false; }
  else if (keep) { camera.clearViewOffset(); controls.enabled = true; keep.parent.appendChild(wrap); S.cfg = keep.cfg; chooseShape(keep.shape, true); S.field = keep.field; S.trail = keep.trail; sc.setField(S.field); sc.setTrail(S.trail); syncUi(); setView(keep.view); keep = null; }
  fit(); kick();
};
app.env = {
  fov: camera.fov, height: () => canvas.clientHeight, aspect: () => canvas.clientWidth / Math.max(1, canvas.clientHeight),
  apply(shot) { S.cfg = { ...({ ...(shot.shape === 'inside' ? P.INSIDE_CFG : shot.mode === 'linear' ? P.DEF.linear : P.DEF.polar) }), ...shotCfgOf(shot) }; S.dir = shot.dir; chooseShape(shot.shape, true);
    S.field = shot.kind === 'field'; S.trail = shot.kind === 'top'; sc.setField(S.field); sc.setTrail(S.trail); sc.setMode(S.cfg); sc.setZero(S.cfg, shot.shape === 'inside'); },
  run(sec, dir) { S.dir = dir; startRun(Math.max(3, sec)); },
  focus: () => ({ W: S.inst.W(), T: S.inst.S.T, E: S.inst.S.E }),
  lookAt({ c, az, el, dist, dy }) { const a = az * Math.PI / 180, e = el * Math.PI / 180, w = canvas.clientWidth, h = canvas.clientHeight;
    camera.position.set(c[0] + dist * Math.sin(a) * Math.cos(e), c[1] + dist * Math.sin(e), c[2] + dist * Math.cos(a) * Math.cos(e)); camera.lookAt(c[0], c[1], c[2]);
    camera.setViewOffset(w, h, 0, -dy, w, h); camera.updateProjectionMatrix(); },
  reading: () => 'reading ' + S.inst.reading().toFixed(1) + ' cm²' + (S.run ? '' : ' · true ' + S.shape.area.toFixed(1)),
};
import('./saver.js').then(m => { shotCfgOf = m.shotCfg; });
let shotCfgOf = s => s;
window.planimeterApp = app;

// ---- go ----
chooseShape('lake'); syncUi(); setView('orbit'); sc.setShape(S.shape.pts);
figCells($('figCells')); figField($('figField')); figSweep($('figSweep')); figWheel($('figWheel')); figZero($('figZero')); figCal($('figCal'));
typesetAll(document).catch(() => {});
kick();
