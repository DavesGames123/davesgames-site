// ============================================================================
//  TYPEWRITER MECHANISM  ·  main.js — renderer, camera, keyboard, controls, loop
// ----------------------------------------------------------------------------
//  Runs the Machine of mechanism.js on a clock, poses the 3D scene of scene.js
//  from its snapshot each frame, and wires the visitor's keyboard (and taps on
//  the 3D keys) to the machine. Also: slow motion, one-typebar view, see-through
//  body, part labels, step readout, the bell and a quiet key click (WebAudio,
//  started by the first gesture).
//
//  GREP MAP
//    const PRESETS ............ camera views
//    function onKeyDown ....... real keyboard -> machine (event.code / event.key)
//    pointerdown on canvas .... tap a 3D key -> same as the keyboard
//    function drainEvents ..... print -> paper, bell -> sound + hammer, jam, margin
//    function frame ........... clock, pose, labels, step readout, render
//    function ring ............ the synthesized bell
// ============================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createBuild } from './kit.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { build } from './scene.js';
import './saver.js';   // sets window.snSaver; it reads window.twApp below
import { Machine, keyFromEvent, PREVENT_DEFAULT, EXTRA, KEY_BY_CODE, BELL_COL, MAXCOL, T } from './mechanism.js';

const $ = id => document.getElementById(id);
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
// phones: no shadow map and a lower pixel ratio
const coarse = matchMedia('(pointer:coarse)').matches;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = !coarse; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
// the room gives the metals and the enamel something to reflect
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture; pmrem.dispose();
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a2a1c, 0.35));
const key = new THREE.DirectionalLight(0xffedd6, 2.1); key.position.set(260, 520, 330); scene.add(key);
key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.8; key.shadow.radius = 4;
Object.assign(key.shadow.camera, { left: -320, right: 320, top: 320, bottom: -320, near: 100, far: 1200 });
const rim = new THREE.DirectionalLight(0x9fbcff, 1.1); rim.position.set(-420, 240, -300); scene.add(rim);
const camera = new THREE.PerspectiveCamera(32, 1, 10, 6000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.target.set(0, -55, 30); controls.minDistance = 150; controls.maxDistance = 1800;
const PRESETS = {
  front: { az: 14, el: 36, r: 850, t: [0, -68, 30] }, side: { az: 88, el: 10, r: 780, t: [0, -60, 20] },
  top: { az: 0, el: 74, r: 850, t: [0, -60, 30] }, close: { az: 38, el: 22, r: 340, t: [0, -34, 10] },
};
function setView(name) {
  const p = PRESETS[name], a = p.az * Math.PI / 180, e = p.el * Math.PI / 180;
  controls.target.set(...p.t);
  camera.position.set(p.t[0] + p.r * Math.sin(a) * Math.cos(e), p.t[1] + p.r * Math.sin(e), p.t[2] + p.r * Math.cos(a) * Math.cos(e));
  controls.update();
}
const B = createBuild(), sc = build(B);
scene.add(B.root);
setView('front');

let M = new Machine();
let speed = 1, iso = false, mute = false, labelsOn = !matchMedia('(max-width:700px)').matches, gotKey = false;
let audio = null, bellT = -9, lastCode = 'KeyT', saverOn = false;
function fit() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, coarse ? 1.5 : 2));
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(fit).observe(canvas); fit();

// ── sound: a synthesized bell and a soft key click, created on the first gesture
function wake() { if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; } } if (audio && audio.state === 'suspended') audio.resume(); }
function ring() {
  if (!audio || mute || saverOn) return;
  const t = audio.currentTime, out = audio.createGain(); out.gain.value = 0.18; out.connect(audio.destination);
  for (const [f, g, d] of [[1760, 1, 1.6], [2637, 0.6, 1.1], [4180, 0.35, 0.7], [5200, 0.2, 0.4]]) {
    const o = audio.createOscillator(), v = audio.createGain(); o.frequency.value = f; o.type = 'sine';
    v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(v); v.connect(out); o.start(t); o.stop(t + d + 0.05);
  }
}
function click() {
  if (!audio || mute || saverOn) return;
  const n = audio.sampleRate * 0.03, b = audio.createBuffer(1, n, audio.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const s = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain(); f.type = 'bandpass'; f.frequency.value = 1800; g.gain.value = 0.25;
  s.buffer = b; s.connect(f); f.connect(g); g.connect(audio.destination); s.start();
}

// ── keyboard and taps
function press(code) {
  if (!gotKey) { gotKey = true; $('hint').hidden = true; }
  wake();
  if (EXTRA[code] && EXTRA[code].kind === 'shift') { M.keyDown(code, M.mt); return; }
  lastCode = KEY_BY_CODE[code] ? code : lastCode;
  M.keyDown(code, M.mt);
  if (iso && KEY_BY_CODE[code]) sc.setIsolate(code);
}
const typing = t => t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.tagName === 'BUTTON' || t.isContentEditable);
function onKeyDown(e) {
  if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
  const code = keyFromEvent(e);
  if (!code) return;
  if (PREVENT_DEFAULT.has(e.code) || PREVENT_DEFAULT.has(code)) e.preventDefault();
  if (e.repeat) return;
  press(code);
}
function onKeyUp(e) { const code = keyFromEvent(e); if (code) M.keyUp(code); if (e.key === 'Shift') { M.keyUp('ShiftLeft'); M.keyUp('ShiftRight'); } }
addEventListener('keydown', onKeyDown); addEventListener('keyup', onKeyUp);
addEventListener('blur', () => { for (const c of [...M.keys, ...M.shiftHeld]) M.keyUp(c); });   // no keyup arrives after a blur
canvas.tabIndex = 0;
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
let tapKey = null;
canvas.addEventListener('pointerdown', e => {
  canvas.focus({ preventScroll: true }); wake();
  const r = canvas.getBoundingClientRect();
  ptr.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObjects(sc.keyMeshes, false)[0];
  if (hit && hit.object.userData.code) {
    const code = hit.object.userData.code; tapKey = code; controls.enabled = false;
    if (EXTRA[code] && EXTRA[code].kind === 'shift') { M.tapShift(); gotKey = true; $('hint').hidden = true; }
    else press(code);
  }
});
const lift = () => { controls.enabled = true; if (tapKey) M.keyUp(tapKey); tapKey = null; };
addEventListener('pointerup', lift);
addEventListener('pointercancel', lift);

// ── events from the machine
const msg = $('msg');
function drainEvents() {
  for (const e of M.drain()) {
    if (e.type === 'print') { sc.stamp(e.ch, e.col, e.line); click(); $('pos').textContent = `line ${e.line + 1}, column ${e.col + 2}`; }
    else if (e.type === 'bell') { bellT = M.mt; ring(); msg.textContent = `Bell: column ${BELL_COL}, five columns before the margin stop.`; }
    else if (e.type === 'jam') msg.textContent = 'Jam: two typebars met at the type guide. Release a key to free them.';
    else if (e.type === 'blocked') msg.textContent = e.why === 'margin' ? `Margin stop: the carriage is at column ${MAXCOL} and the typebars are locked. Press Enter.` : 'The carriage is returning.';
    else if (e.type === 'return') { msg.textContent = 'Carriage return: the lever turns the platen one line, then the carriage runs right.'; }
    else if (e.type === 'press' && e.state === 'run') { if (msg.textContent.startsWith('Margin') || msg.textContent.startsWith('Jam')) msg.textContent = ''; }
  }
}

// ── controls
const tog = (id, fn) => { const b = $(id); b.addEventListener('click', () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); fn(on); b.blur(); canvas.focus({ preventScroll: true }); }); };
tog('slow', on => { speed = on ? 0.12 : 1; });
tog('iso', on => { iso = on; sc.setIsolate(on ? lastCode : null); });
tog('ghost', on => sc.setGhost(on));
tog('labels', on => { labelsOn = on; });
tog('mute', on => { mute = on; $('mute').textContent = on ? 'Sound off' : 'Sound on'; });
$('mute').textContent = 'Sound on';
$('labels').setAttribute('aria-pressed', labelsOn);
for (const b of document.querySelectorAll('[data-view]')) b.addEventListener('click', () => { setView(b.dataset.view); b.blur(); });
$('clear').addEventListener('click', () => { sc.clearPaper(); M.text.length = 0; $('clear').blur(); canvas.focus({ preventScroll: true }); });
canvas.addEventListener('pointerdown', () => { $('hint').classList.add('pressed'); });
if (window !== window.top) $('hint').hidden = false;

// ── labels: the named parts, projected from 3D anchors
const labelEls = Object.entries(sc.anchors).map(([name, p]) => {
  const el = document.createElement('div'); el.className = 'plabel'; el.textContent = name; $('labelLayer').appendChild(el); return { el, p };
});
const v3 = new THREE.Vector3();
function placeLabels() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  for (const { el, p } of labelEls) {
    el.hidden = !labelsOn;
    if (!labelsOn) continue;
    v3.copy(p); v3.x += sc.car.position.x * (['Platen', 'Carriage', 'Escapement', 'Carriage return lever'].includes(el.textContent) ? 1 : 0); v3.project(camera);
    el.hidden = v3.z > 1;
    el.style.transform = `translate(${(v3.x * 0.5 + 0.5) * w}px, ${(-v3.y * 0.5 + 0.5) * h}px) translate(-50%,-50%)`;
  }
}
const STEPS = ['Key lever', 'Link and bell crank', 'Typebar swings', 'Ribbon lifts', 'Print', 'Escapement', 'Springs return'];
const stepEls = [...document.querySelectorAll('#steps li')];
function steps(S) {
  const s = S.strokes.find(x => x.kind === 'char') || S.strokes[0];
  let on = -1;
  if (s) {
    const t = M.mt - M.strokesT0(s.code);
    if (s.kind !== 'char') on = t < 0.07 ? 0 : 5;
    else on = t < 0.012 ? 0 : t < 0.03 ? 1 : t < 0.06 ? 2 : t < 0.08 ? 3 : t < 0.1 ? 4 : t < 0.13 ? 5 : 6;
  }
  stepEls.forEach((el, i) => el.classList.toggle('on', i === on));
}
const withT0 = m => { m.strokesT0 = code => { const s = m.strokes.find(x => x.code === code); return s ? s.t0 : 0; }; return m; };
withT0(M);

// ── loop, stopped while the page is hidden
let raf = 0, last = 0;
function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
  if (app.onFrame) app.onFrame(dt);
  M.step(M.mt + dt * speed);
  drainEvents();
  const S = M.snapshot(M.mt);
  const k = M.mt - bellT; sc.setBell(k < 0.5 ? 0.35 * Math.sin(k * 60) * Math.exp(-k * 8) : 0);
  sc.apply(S);
  steps(S);
  if (!saverOn) { controls.update(); placeLabels(); }
  renderer.render(scene, camera);
}
function start() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
function stop() { cancelAnimationFrame(raf); raf = 0; }
document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());
start();

// ── screensaver support (saver.js): the saver swaps in its own Machine and paper, then puts the visitor's back
const paperCv = sc.paperTex.image;
const app = {
  THREE, canvas, camera, sc, onFrame: null,
  get M() { return M; }, get speed() { return speed; }, set speed(v) { speed = v; },
  setMachine(m) { M = withT0(m); },
  saver(on) {
    const root = document.documentElement;
    if (on) {
      app.saved = { M, speed, iso, labelsOn, ghost: $('ghost').getAttribute('aria-pressed') === 'true', scroll: scrollY, enabled: controls.enabled,
        pos: camera.position.clone(), target: controls.target.clone(), msg: msg.textContent, ppos: $('pos').textContent, bellT,
        paper: paperCv.getContext('2d').getImageData(0, 0, paperCv.width, paperCv.height) };
      saverOn = true; controls.enabled = false; labelsOn = false; iso = false; sc.setIsolate(null);
      for (const e of labelEls) e.el.hidden = true;
      root.classList.add('tw-saver'); fit();
    } else if (app.saved) {
      const v = app.saved; app.saved = null; app.onFrame = null;
      saverOn = false; M = v.M; speed = v.speed; iso = v.iso; labelsOn = v.labelsOn; bellT = v.bellT;
      camera.clearViewOffset(); camera.position.copy(v.pos); controls.target.copy(v.target); controls.enabled = v.enabled;
      sc.setGhost(v.ghost); sc.setIsolate(iso ? lastCode : null);
      paperCv.getContext('2d').putImageData(v.paper, 0, 0); sc.paperTex.needsUpdate = true;
      msg.textContent = v.msg; $('pos').textContent = v.ppos;
      root.classList.remove('tw-saver'); fit(); controls.update(); scrollTo(0, v.scroll);
    }
  },
};
window.twApp = app;
window.__tw = { get M() { return M; }, sc, press };
