// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  main.js - boot, input, tools, estate panel, frame loop
// ----------------------------------------------------------------------------
//  Boot: fetch engine/trace.wgsl + blit.wgsl, createRenderer (no WebGPU ->
//  #nogpu), build an estate with gen-adapter.js makeEstate(theme, seed) from
//  ?theme=&seed= (default monastery, 7), load the architecture textures, loop.
//  Each frame: input -> Player.step -> bodyWalk.step -> held object -> render.
//  The walker and each awake body use near-room lists (engine/walk-scene.js).
//  Two scenes: physScene() is the v1 flat list (statics, body prims, avatar)
//  plus COLLIDE for the walker; traceScene() is the engine/trace.js scene
//  (BVH over the statics, dyn = bodies + avatar) for aiming and the saver.
//  Prim ids agree: statics 0..n-1, then dyn. Removed statics become ghosts
//  (moved away, size 0) so indexes do not shift, and the BVH is rebuilt.
//  Tools: hand (grab, drop, throw), portal gun (blue/orange, size ratio, twist),
//  build (crate, ball, block, pillar, ramp, lamp; right-click removes).
//  Estate panel: theme picker, Shuffle (new theme + seed), Re-roll (same theme,
//  new seed), rooms, joins with their why, holonomy cycles.
//  window.__ne = handle for saver.js and the console.
//
//  grep -n targets: function loadEstate  function physScene  function traceScene
//    function frame  function placePortal  function build  function erase
//    function grab  function bindInput  function bindTouch  function bindPanel
//    function renderEstate  __ne  touchGain (touch look speed)
//    const hold (Jump, Down)  const release
// ============================================================================
import { link, unlink, PF, PRIM_NOSHADOW, add, sub, mulv, dot, cross, norm, len, m3mul, m4d, m4lin, rotY, rotX, I3 } from '../non-euclidean/world.js';
import { portalSpot } from '../non-euclidean/trace.js';
import { Player, Body } from '../non-euclidean/physics.js';
import { makeScene, rebuild, primAt, trace, castPoint } from './engine/trace.js';
import { COLLIDE } from './engine/collide.js';
import { createWalkScene, createBodyWalk } from './engine/walk-scene.js';
import { createRenderer } from './engine/render.js';
import { makeEstate, THEMES, status as genStatus, joinInfo, describeCycle, roomAt } from './gen-adapter.js';
import { install as installSaver } from './saver.js';

const $ = id => document.getElementById(id);
const canvas = $('view');
const coarse = matchMedia('(pointer: coarse)').matches;

const opt = {
  quality: coarse ? 0.5 : 0.75, hops: 16, fov: 75, sens: 1, ao: !coarse, seams: false, hopTint: false, gravity: 'space',
  blue: 1, orange: 1, twist: 0, oval: true, item: 'crate', tool: 'hand',
};
let R = null, W = null, meta = null, T = null, walk = null, bodyWalk = null, theme = 'monastery', curSeed = 7, loadTok = 0, roomNow = -1, player = null, bodies = [], held = null, holdK = 1, crossed = 0;
let gun = { blue: -1, orange: -1 }, built = [];
let mats = {}, last = performance.now(), stopped = false, raf = 0, autopilot = null;
const keys = new Set();
const look = { dx: 0, dy: 0 };
const touch = { fwd: 0, strafe: 0, jump: false, down: false };
let uses = 0;
// touch look: a swipe across 0.75 x the screen width turns 180 degrees at look speed 1
const touchGain = () => Math.PI / (0.0024 * 0.75 * Math.max(1, innerWidth));

// ---------------------------------------------------------------- estates
const themeName = k => (THEMES.find(t => t[0] === k) || [k, k])[1];
const randSeed = () => (Math.random() * 2 ** 31) | 0;
async function loadEstate(key, seed) {
  if (!THEMES.some(t => t[0] === key)) key = 'monastery';
  if (seed == null) seed = randSeed();
  const tok = ++loadTok;
  await new Promise(r => setTimeout(r, 0));            // let the "building" state paint before the generator runs
  const est = await makeEstate(key, seed);
  if (tok !== loadTok) return W;                       // a newer request won
  W = est.W; meta = est.meta; theme = key; curSeed = seed;
  if (!W.name) W.name = themeName(key) + ' estate';
  if (!W.blurb) W.blurb = meta.rooms.length + ' rooms, ' + meta.edges.length + ' joins';
  T = makeScene(W);
  walk = createWalkScene(W, eye => roomAt(meta, eye));
  bodyWalk = createBodyWalk(W, eye => roomAt(meta, eye));
  mats.avatar = W.mat([0.85, 0.42, 0.3], 0);
  mats.head = W.mat([0.92, 0.8, 0.7], 0);
  mats.crate = W.mat([0.62, 0.42, 0.24], 4, { cell: 0.5 });
  mats.ball = W.mat([0.9, 0.25, 0.35], 0, { gloss: 0.6 });
  mats.block = W.mat([0.8, 0.8, 0.82], 1);
  mats.lamp = W.mat([1, 0.92, 0.8], 0, { emit: 2.2 });
  player = new Player(W.spawn);
  player.fly = $('t-fly').classList.contains('on');
  player.onPortal = P => { crossed++; hud(); if (Math.abs(Math.log(P.s)) > 0.01) toast(P.s > 1 ? `grew ×${P.s.toFixed(2)}` : `shrank ×${P.s.toFixed(2)}`); };
  bodies = []; held = null; crossed = 0; gun = { blue: -1, orange: -1 }; built = []; roomNow = -1;
  if (W.dress) for (const b of W.dress.bodies) bodies.push(new Body(b.shape, b.c, b.size, b.shape === 'ball' ? mats.ball : mats.crate, 1));
  if (R) R.setWorld(W);
  $('h-name').textContent = '· ' + W.name;
  $('h-blurb').textContent = W.blurb;
  $('h-why').textContent = W.why || 'Rooms sit far apart in real space. Each door is a one-sided portal with an affine map: it can move, turn, scale or mirror what you see through it.';
  $('seed').textContent = 'seed ' + seed;
  document.querySelectorAll('#theme-list button').forEach(b => b.classList.toggle('on', b.dataset.key === key));
  if (W.maxHops && opt.hops < W.maxHops) setHops(W.maxHops);
  if (W.sandbox && opt.tool === 'hand') setTool('portal');
  try { history.replaceState(null, '', `?theme=${key}&seed=${seed}`); } catch (e) { /* file: or sandbox */ }
  renderEstate();
  hud();
  return W;
}
function shuffle() {
  const others = THEMES.map(t => t[0]).filter(k => k !== theme);
  loadEstate(others[(Math.random() * others.length) | 0], randSeed()).then(toastEstate);
}
function reroll() { loadEstate(theme, randSeed()).then(toastEstate); }
function toastEstate() {
  if (!W) return;
  const d = W.dress;
  toast(d ? `${W.name}: ${d.props} props, ${d.ways.length} new way${d.ways.length === 1 ? '' : 's'}` : `${W.name}: ${meta.rooms.length} rooms, ${meta.edges.length} joins`);
}
const gravityMode = () => opt.gravity === 'space' ? W.gravity : opt.gravity;

// statics are copied only when W or its prim count changes (prims only grow;
// ghost() edits a prim in place). The returned list is reused: valid until the next call.
const physCache = { W: null, n: -1, list: null };
function dynPrims() { return bodies.map(b => b.prim()).concat(player.avatarPrims(mats.avatar, mats.head)); }
function sceneBase() {
  return { portals: W.portals, lights: W.lights, mats: W.mats, sky: W.sky, fog: W.fog, ambient: W.ambient, gravity: gravityMode(), ...COLLIDE };
}
function physScene(dyn = dynPrims()) {
  const c = physCache;
  if (c.W !== W || c.n !== W.prims.length) { c.W = W; c.n = W.prims.length; c.list = W.prims.slice(); }
  c.list.length = c.n;
  for (const p of dyn) c.list.push(p);
  return { ...sceneBase(), prims: c.list, dyn };
}
// the walker collides against the near rooms only (engine/walk-scene.js); same prim objects, same order
function walkScene(dyn = dynPrims()) {
  const w = walk.sync(player.eye, player.s);
  if (w.prims === W.prims) return physScene(dyn);
  return { ...sceneBase(), prims: w.prims.concat(dyn), dyn, portals: w.portals };
}
function traceScene() { T.dyn = dynPrims(); return T; }
const sceneList = traceScene;

// ---------------------------------------------------------------- HUD
let toastT = 0;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 1600); }
function hud() {
  if (!player) return;
  const s = player.s;
  $('h-scale').textContent = 'you ×' + (s >= 10 || s < 0.1 ? s.toPrecision(2) : s.toFixed(2));
  $('h-cross').textContent = crossed + (crossed === 1 ? ' portal' : ' portals') + ' crossed';
  const rm = meta && meta.rooms[roomNow];
  $('h-room').textContent = rm ? `room ${rm.i + 1}${rm.furn ? ' · ' + rm.furn : ''}` : '';
  document.querySelectorAll('#estate li[data-room]').forEach(li => li.classList.toggle('here', +li.dataset.room === roomNow));
  $('h-tool').textContent = opt.tool === 'portal' ? 'portal gun' : opt.tool === 'build' ? 'build: ' + opt.item : 'hand';
}
// the estate panel: rooms, joins with their why, holonomy cycles (text nodes only)
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function renderEstate() {
  const box = $('estate'); box.textContent = '';
  const hol = meta.holonomies || { cycles: [], connected: true };
  const cycles = hol.cycles || [], odd = cycles.filter(c => !c.trivial).length;
  box.appendChild(el('p', 'dim', `${meta.rooms.length} room${meta.rooms.length === 1 ? '' : 's'}, ${meta.edges.length} join${meta.edges.length === 1 ? '' : 's'}`
    + (hol.connected ? ', all connected' : ', NOT connected') + (meta.attempts > 1 ? `, built on try ${meta.attempts}` : '')
    + (meta.fallback ? `. Generator not loaded: showing the v1 space "${meta.v1Key}".` : '')));
  box.appendChild(el('div', 'cap', 'Rooms'));
  const rl = el('ul', 'est');
  for (const r of meta.rooms) {
    const li = el('li', r.i === meta.spawnRoom ? 'start' : '', `${r.i + 1}. ${r.furn || 'room'}` + (r.w ? ` · ${r.w.toFixed(0)}×${r.d.toFixed(0)}×${r.h.toFixed(1)} m` : '') + (r.open ? ' · open sky' : '') + (r.i === meta.spawnRoom ? ' · start' : ''));
    li.dataset.room = r.i; rl.appendChild(li);
  }
  box.appendChild(rl);
  box.appendChild(el('div', 'cap', 'Joins'));
  const jl = el('ul', 'est');
  for (const e of meta.edges) {
    const info = joinInfo(e.join), li = el('li');
    li.appendChild(el('b', '', info.name));
    li.appendChild(document.createTextNode(e.a === e.b ? ` · room ${e.a + 1}` : ` · room ${e.a + 1} to ${e.b + 1}`));
    if (info.why) li.appendChild(el('div', 'why', info.why));
    jl.appendChild(li);
  }
  box.appendChild(jl);
  box.appendChild(el('div', 'cap', `Loops (${odd} of ${cycles.length} change you)`));
  if (!cycles.length) box.appendChild(el('p', 'dim', 'No loops in this space.'));
  const cl = el('ul', 'est');
  for (const c of cycles) {
    const li = el('li', c.trivial ? 'dim' : '');
    li.appendChild(el('b', '', joinInfo(c.join).name));
    li.appendChild(document.createTextNode(` via rooms ${(c.rooms || []).map(n => n + 1).join(', ')}: ${describeCycle(c)}`));
    cl.appendChild(li);
  }
  box.appendChild(cl);
}
function setTool(t) {
  opt.tool = t;
  $('b-tool').textContent = t === 'portal' ? 'Portal gun' : t === 'build' ? 'Build' : 'Hand';
  $('b-alt').textContent = t === 'portal' ? 'Orange' : t === 'build' ? 'Remove' : 'Throw';
  $('cross').className = t === 'portal' ? 'portal' : t === 'build' ? 'build' : '';
  hud();
}
function setHops(n) { opt.hops = n; $('s-hops').value = n; $('o-hops').textContent = n; }

// ---------------------------------------------------------------- aiming
function aim(skipFlags = 0) {
  const S = traceScene();
  return { S, r: trace(S, player.eye, player.camFwd, { maxHops: 12, maxDist: 60 * player.s, skipFlags }) };
}
function placePortal(which) {
  const { S, r } = aim();
  if (r.kind !== 'prim' || r.prim >= W.prims.length) return toast('no surface there');
  const p = primAt(S, r.prim);
  if (p.kind !== 0 || p.ghost) return toast('portals need a flat face');
  const sP = player.s * r.s, n = r.n;
  const Uf = norm(m4d(r.M, player.U)), dirF = r.dir;
  let up = Math.abs(dot(n, Uf)) < 0.7 ? sub(Uf, mulv(n, dot(Uf, n))) : sub(mulv(dirF, 1), mulv(n, dot(dirF, n)));
  if (len(up) < 1e-4) up = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1];
  up = norm(up);
  const k = which === 'blue' ? opt.blue : opt.orange;
  const hw = 0.62 * k * sP, hh = 1.08 * k * sP;
  const spot = portalSpot(physScene().prims, r, up, hw, hh, sP, Math.abs(dot(n, Uf)) < 0.7);
  if (spot.fail) return toast(spot.fail);
  const fields = { c: spot.c, r: spot.r, u: spot.u, n: spot.n, hw, hh, host: r.prim, tint: which === 'blue' ? [0.3, 0.62, 1] : [1, 0.58, 0.2],
    flags: (opt.oval ? PF.ELLIPSE : 0) | PF.RIM | PF.UNLINKED, gun: which, k };
  let P;
  if (gun[which] >= 0) { P = Object.assign(W.portals[gun[which]], fields); P.off = false; }
  else { P = W.addPortal(fields); gun[which] = P.id; }
  relinkGun();
}
function relinkGun() {
  const b = gun.blue >= 0 ? W.portals[gun.blue] : null, o = gun.orange >= 0 ? W.portals[gun.orange] : null;
  if (b && o && !b.off && !o.off) link(b, o, { twist: opt.twist * Math.PI / 180 });
  else { if (b) unlink(b); if (o) unlink(o); }
  R && R.setPortals(W.portals);
}
function resizeGun() {
  // keep each gun portal's centre, change its size (the link scale follows)
  for (const w of ['blue', 'orange']) {
    if (gun[w] < 0) continue;
    const P = W.portals[gun[w]], k = w === 'blue' ? opt.blue : opt.orange, base = P.hw / (P.k || 1);
    P.k = k; P.hw = base * k; P.hh = base * k * 1.08 / 0.62;
    P.flags = opt.oval ? (P.flags | PF.ELLIPSE) : (P.flags & ~PF.ELLIPSE);
  }
  relinkGun();
}
function clearPortals() { for (const w of ['blue', 'orange']) if (gun[w] >= 0) { W.portals[gun[w]].off = true; } relinkGun(); }

function build() {
  const { r } = aim();
  if (r.kind !== 'prim') return toast('nothing to build on');
  const sP = player.s * r.s, n = r.n, Uf = norm(m4d(r.M, player.U)), Ff = norm(m4d(r.M, player.F));
  const floorish = dot(n, Uf) > 0.7;
  const item = opt.item;
  if (item === 'crate' || item === 'ball') {
    const size = item === 'crate' ? 0.32 : 0.28;
    const b = new Body(item === 'crate' ? 'box' : 'ball', add(r.p, mulv(n, size * sP * 1.05)), size, item === 'crate' ? mats.crate : mats.ball, sP);
    b.rot = m3mul(m4lin(r.M).map(v => v / r.s), I3());
    bodies.push(b); return;
  }
  const yaw = Math.atan2(Ff[0], Ff[2]);
  let prim;
  if (item === 'block') prim = { kind: 0, c: add(r.p, mulv(n, 0.5 * sP)), h: [0.5 * sP, 0.5 * sP, 0.5 * sP], rot: rotY(Math.round(yaw / (Math.PI / 2)) * Math.PI / 2), mat: mats.block, ps: sP };
  else if (item === 'pillar') prim = { kind: 0, c: add(r.p, mulv(floorish ? Uf : n, (floorish ? 1.5 : 0.3) * sP)), h: [0.3 * sP, (floorish ? 1.5 : 0.3) * sP, 0.3 * sP], rot: I3(), mat: mats.block, ps: sP };
  else if (item === 'ramp') prim = { kind: 0, c: add(add(r.p, mulv(Uf, 0.55 * sP)), mulv(Ff, 1.2 * sP)), h: [1.0 * sP, 0.08 * sP, 1.6 * sP], rot: m3mul(rotY(yaw), rotX(-0.36)), mat: mats.block, ps: sP };
  else if (item === 'lamp') {
    const c = add(r.p, mulv(n, 0.35 * sP));
    prim = { kind: 1, c, h: [0.12 * sP, 0.12 * sP, 0.12 * sP], rot: I3(), mat: mats.lamp, ps: sP, pflags: PRIM_NOSHADOW };
    prim.light = { p: c, color: [1.25, 1, 0.78], range: 11 * sP };
    W.lights.push(prim.light); R && R.setLights(W.lights);
  }
  prim.user = true;
  W.addPrim(prim); built.push(prim.id);
  rebuild(T); R && R.setStatics(W.prims);
}
function ghost(p) {
  p.c = [1e7, 1e7, 1e7]; p.h = [0, 0, 0]; p.ghost = true;
  if (p.light) { W.lights.splice(W.lights.indexOf(p.light), 1); p.light = null; R && R.setLights(W.lights); }
  rebuild(T); R && R.setStatics(W.prims);
}
function erase() {
  const { S, r } = aim();
  if (r.kind === 'rim') { const P = W.portals[r.portal]; if (P.gun) { P.off = true; relinkGun(); return; } }
  if (r.kind !== 'prim') return;
  const p = primAt(S, r.prim);
  if (p.body) { bodies = bodies.filter(b => b !== p.body); if (held === p.body) held = null; return; }
  if (p.user) { for (const P of W.portals) if (P.gun && P.host === r.prim) P.off = true; relinkGun(); ghost(W.prims[r.prim]); return; }
  toast('only things you built can be removed');
}
function clearBuild() {
  bodies = []; held = null;
  for (const id of built) if (!W.prims[id].ghost) ghost(W.prims[id]);
  built = [];
}
function grab() {
  if (held) { held.held = false; held = null; return; }
  const { S, r } = aim();
  if (r.kind === 'prim' && primAt(S, r.prim).body && r.dist < 3.5 * player.s) {
    held = primAt(S, r.prim).body; held.held = true; holdK = held.s / (player.s * r.s);
  } else toast('nothing to grab in reach');
}
function throwHeld() {
  if (!held) return grab();
  const cp = holdPoint();
  held.vel = add(held.vel, m4d(cp.M, mulv(player.camFwd, 9 * player.s)));
  held.held = false; held.rest = 0; held = null;
}
function holdPoint() {
  const S = traceScene();
  const sz = held.size * holdK * player.s;
  return castPoint(S, player.eye, player.camFwd, 1.1 * player.s + sz * 1.8, sz * 1.1);
}
function updateHeld() {
  if (!held) return;
  const cp = holdPoint();
  held.c = cp.p; held.s = holdK * player.s * cp.s;
  const X = norm(cross(player.U, player.F));
  held.rot = m3mul(m4lin(cp.M).map(v => v / cp.s), [...X, ...player.U, ...player.F]);
  held.vel = m4d(cp.M, player.vel); held.rest = 0;
}
function primary() { uses++; if (opt.tool === 'portal') placePortal('blue'); else if (opt.tool === 'build') build(); else grab(); }
function secondary() { uses++; if (opt.tool === 'portal') placePortal('orange'); else if (opt.tool === 'build') erase(); else throwHeld(); }

// ---------------------------------------------------------------- input
function bindInput() {
  addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input, select')) return;
    const k = e.key.toLowerCase();
    keys.add(k);
    if (k === ' ') e.preventDefault();
    if (k === '1') setTool('hand'); else if (k === '2') setTool('portal'); else if (k === '3') setTool('build');
    else if (k === 'n') shuffle();
    else if (k === 'r') { player.reset(W.spawn); hud(); }
    else if (k === 'e') grab();
    else if (k === 'q') throwHeld();
    else if (k === 'f') toggle('t-fly');
  });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());
  let drag = null;
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') return;
    if (document.pointerLockElement === canvas) { (e.button === 2 ? secondary : primary)(); return; }
    drag = { x: e.clientX, y: e.clientY, moved: 0, b: e.button, pen: e.pointerType === 'pen' };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* no capture */ }
  });
  canvas.addEventListener('pointermove', e => {
    if (document.pointerLockElement === canvas) { look.dx += e.movementX; look.dy += e.movementY; return; }
    if (!drag || e.pointerType === 'touch') return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
    look.dx += dx; look.dy += dy;
  });
  canvas.addEventListener('pointerup', e => {
    if (!drag || e.pointerType === 'touch') return;
    const d = drag; drag = null;
    if (d.moved < 6) {
      if (d.b === 2) secondary();
      else if (d.pen) primary();
      else if (canvas.requestPointerLock) { try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => primary()); } catch (err) { primary(); } }
      else primary();
    }
  });
  document.addEventListener('pointerlockchange', () => document.documentElement.classList.toggle('locked', document.pointerLockElement === canvas));
}
function bindTouch() {
  const stick = $('stick'), knob = stick.firstElementChild;
  let mv = null, lk = null;
  // a stylus also arrives as pointerType 'pen'; the pointer path in bindInput owns it
  const finger = t => t.touchType !== 'stylus';
  canvas.addEventListener('touchstart', e => {
    for (const t of e.changedTouches) {
      if (!finger(t)) continue;
      if (!mv && t.clientX < innerWidth * 0.42 && t.clientY > innerHeight * 0.3) {
        mv = { id: t.identifier, x: t.clientX, y: t.clientY };
        stick.hidden = false; stick.style.left = t.clientX + 'px'; stick.style.top = t.clientY + 'px'; knob.style.transform = '';
      } else if (!lk) lk = { id: t.identifier, x: t.clientX, y: t.clientY, t: performance.now(), moved: 0 };
    }
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (mv && t.identifier === mv.id) {
        let dx = t.clientX - mv.x, dy = t.clientY - mv.y; const l = Math.hypot(dx, dy), m = 50, dz = 6;
        if (l > m) { dx *= m / l; dy *= m / l; }
        const k = l > dz ? (Math.min(l, m) - dz) / ((m - dz) * Math.min(l, m)) : 0;
        touch.strafe = dx * k; touch.fwd = -dy * k;
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
      } else if (lk && t.identifier === lk.id) {
        const dx = t.clientX - lk.x, dy = t.clientY - lk.y;
        lk.moved += Math.abs(dx) + Math.abs(dy); lk.x = t.clientX; lk.y = t.clientY;
        const g = touchGain(); look.dx += dx * g; look.dy += dy * g;
      }
    }
    e.preventDefault();
  }, { passive: false });
  const end = e => {
    for (const t of e.changedTouches) {
      if (mv && t.identifier === mv.id) { mv = null; touch.fwd = touch.strafe = 0; stick.hidden = true; }
      if (lk && t.identifier === lk.id) { if (lk.moved < 10 && performance.now() - lk.t < 300) primary(); lk = null; }
    }
  };
  canvas.addEventListener('touchend', end); canvas.addEventListener('touchcancel', end);
  // hold buttons: release on up, cancel, leave and lost capture, so a system gesture cannot leave them on
  const hold = (btn, key) => {
    btn.addEventListener('pointerdown', e => { touch[key] = true; try { btn.setPointerCapture(e.pointerId); } catch (err) { /* no capture */ } });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) btn.addEventListener(type, () => { touch[key] = false; });
  };
  hold($('b-jump'), 'jump'); hold($('b-down'), 'down');
  $('b-alt').addEventListener('click', secondary);
  $('dock').addEventListener('contextmenu', e => e.preventDefault());
  const release = () => { mv = lk = null; touch.fwd = touch.strafe = 0; touch.jump = touch.down = false; stick.hidden = true; };
  addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
}
function toggle(id) {
  const b = $(id), on = !b.classList.contains('on');
  b.classList.toggle('on', on);
  if (id === 't-ao') opt.ao = on; else if (id === 't-seams') opt.seams = on; else if (id === 't-hoptint') opt.hopTint = on;
  else if (id === 't-fly') { player.fly = on; $('b-down').hidden = !on; $('b-jump').textContent = on ? 'Up' : 'Jump'; toast(on ? 'fly: Space up, C down' : 'walking'); }
}
function bindPanel() {
  const panel = $('panel'), bs = $('b-spaces'), bm = $('b-more');
  const show = (btn, sec) => {
    const open = btn.getAttribute('aria-expanded') !== 'true';
    bs.setAttribute('aria-expanded', 'false'); bm.setAttribute('aria-expanded', 'false');
    panel.hidden = !open;
    if (open) { btn.setAttribute('aria-expanded', 'true'); $('sec-estate').hidden = sec !== 'estate'; $('sec-tools').hidden = sec !== 'more'; $('sec-settings').hidden = sec !== 'more'; }
    if (open && document.pointerLockElement) document.exitPointerLock();
  };
  bs.addEventListener('click', () => show(bs, 'estate'));
  bm.addEventListener('click', () => show(bm, 'more'));
  const list = $('theme-list');
  for (const [key, name] of THEMES) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.key = key; b.textContent = name;
    b.addEventListener('click', () => { loadEstate(key, randSeed()).then(toastEstate); }); list.appendChild(b);
  }
  $('b-shuffle').addEventListener('click', shuffle); $('b-shuffle2').addEventListener('click', shuffle);
  $('b-reroll').addEventListener('click', reroll);
  $('b-why').addEventListener('click', () => { const w = $('h-why'), b = $('b-why'); w.hidden = !w.hidden; b.setAttribute('aria-expanded', String(!w.hidden)); });
  $('b-tool').addEventListener('click', () => setTool(opt.tool === 'hand' ? 'portal' : opt.tool === 'portal' ? 'build' : 'hand'));
  const slider = (id, key, fmt, after) => {
    const s = $('s-' + id), o = $('o-' + id);
    const set = () => { opt[key] = +s.value; if (o) o.textContent = fmt(opt[key]); if (after) after(); };
    s.addEventListener('input', set); s.value = opt[key]; set();
  };
  slider('quality', 'quality', v => Math.round(v * 100) + '%');
  slider('hops', 'hops', v => String(v));
  slider('fov', 'fov', v => v + '°');
  slider('sens', 'sens', v => v.toFixed(2));
  slider('blue', 'blue', v => '×' + v.toFixed(2), () => W && resizeGun());
  slider('orange', 'orange', v => '×' + v.toFixed(2), () => W && resizeGun());
  $('s-twist').addEventListener('change', e => { opt.twist = +e.target.value; relinkGun(); });
  $('s-shape').addEventListener('change', e => { opt.oval = e.target.value === '1'; resizeGun(); });
  $('s-gravity').addEventListener('change', e => { opt.gravity = e.target.value; });
  $('b-clear-portals').addEventListener('click', clearPortals);
  $('b-clear-build').addEventListener('click', clearBuild);
  document.querySelectorAll('#items button').forEach(b => b.addEventListener('click', () => {
    opt.item = b.dataset.item; document.querySelectorAll('#items button').forEach(x => x.classList.toggle('on', x === b)); setTool('build');
  }));
  for (const id of ['t-ao', 't-seams', 't-hoptint', 't-fly']) $(id).addEventListener('click', () => toggle(id));
  $('t-ao').classList.toggle('on', opt.ao);
}

// ---------------------------------------------------------------- frame
function frame(now) {
  if (stopped) return;
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
  const sens = 0.0024 * opt.sens;
  player.look(look.dx * sens, look.dy * sens); look.dx = look.dy = 0;
  const kb = k => keys.has(k) ? 1 : 0;
  let input = {
    fwd: kb('w') + kb('arrowup') - kb('s') - kb('arrowdown') + touch.fwd,
    strafe: kb('d') + kb('arrowright') - kb('a') - kb('arrowleft') + touch.strafe,
    jump: keys.has(' ') || touch.jump, run: keys.has('shift'), up: (keys.has(' ') || touch.jump ? 1 : 0) - (kb('c') || touch.down ? 1 : 0),
  };
  if (autopilot) input = autopilot(dt, input);
  const dyn = dynPrims();
  if (player.step(walkScene(dyn), input, dt) === 'lost') { player.reset(W.spawn); toast('lost in space: back to the start'); }
  bodyWalk.step(bodies, dyn, sceneBase(), () => physScene(dyn), dt);
  bodies = bodies.filter(b => !b.dead);
  updateHeld();
  if (Math.abs(player.s - (hud.s || 1)) > 1e-6) { hud.s = player.s; hud(); }
  const drawDyn = dynPrims(), asp = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  let fov = opt.fov * Math.PI / 180;
  if (asp < 1) fov = 2 * Math.atan(Math.tan(fov / 2) / Math.max(0.45, asp) * 0.8);
  const rm = roomAt(meta, player.eye);
  if (rm !== roomNow) { roomNow = rm; hud(); }
  if (R.frame({ eye: player.eye, right: player.right, up: player.camUp, fwd: player.camFwd, fov }, drawDyn,
    { scale: opt.quality, maxHops: opt.hops, ao: opt.ao, time: now / 1000, seams: opt.seams, hopTint: opt.hopTint })) handle.frames++;
}

// ---------------------------------------------------------------- boot
const handle = {
  get world() { return W; }, get meta() { return meta; }, get player() { return player; }, get stopped() { return stopped; }, opt, frames: 0,
  get ready() { return !!(R && W); }, get theme() { return theme; },
  loadSpace: loadEstate, loadEstate, shuffle, reroll, setAutopilot(f) { autopilot = f; }, sceneList, trace,
  setTool, primary, secondary, get bodies() { return bodies; }, get held() { return held; },
  touch, look, get uses() { return uses; },
};
window.__ne = handle;
installSaver(() => (R && W ? handle : null));

async function boot() {
  bindPanel(); bindInput(); bindTouch(); setTool('hand');
  const q = new URLSearchParams(location.search);
  const key = THEMES.some(t => t[0] === q.get('theme')) ? q.get('theme') : 'monastery';
  const seed = q.get('seed') != null ? (+q.get('seed') | 0) : 7;
  await loadEstate(key, seed);
  try {
    const get = async f => (await fetch(new URL('./engine/' + f, import.meta.url))).text();
    const [tr, bl] = await Promise.all([get('trace.wgsl'), get('blit.wgsl')]);
    R = await createRenderer(canvas, { trace: tr, blit: bl });
  } catch (e) {
    $('nogpu').hidden = false; $('loading').classList.add('gone');
    if (String(e.message || e).startsWith('wgsl')) $('nogpu-msg').textContent = 'The shader did not compile here: ' + e.message;
    return;
  }
  R.setWorld(W);
  try { await R.loadTextures(new URL('../../assets/architecture', import.meta.url).href); }
  catch (e) { toast('textures did not load: plain colours'); }
  $('loading').classList.add('gone');
  last = performance.now();
  raf = requestAnimationFrame(frame);
  addEventListener('pagehide', () => { stopped = true; cancelAnimationFrame(raf); R.destroy(); });
}
boot();
