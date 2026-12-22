// ============================================================================
//  PHONEBOT PLAYGROUND  ·  saver.js — the screensaver hook and shot director
// ----------------------------------------------------------------------------
//  This module sets window.snSaver = { enter(opts), exit() } (lib/screensaver.js
//  has the protocol). main.js imports it. The robot walks by itself, in shots
//  of 6 to 12 s that are a seeded shuffle of six kinds (a bag: every kind once,
//  shuffled again when empty, never the same kind twice in a row):
//    walkSide   tracking side view of a forward walk (3/4 front or rear)
//    turnFront  front view while it turns on the spot
//    feet       low close-up of the feet and ankles, tracking them
//    slope      a walk up the 6 degree ramp, side view
//    push       it stands; two gentle side pushes (0.8 N s), it recovers
//    pose       pose mode glides through four joint poses
//
//  enter({ calm, seconds, caption, seed, label }) -> { canvas, warmupMs }
//      Puts a full-viewport canvas in the document (fixed, over the hidden
//      page), makes its OWN renderer and its OWN robots (flat floor and
//      slope floor, made when a shot needs them). The page keeps its robot,
//      camera, sliders, floor and mode untouched: main.js frame() already
//      pauses on window.snSaverActive, so nothing of the visitor's state
//      changes and exit() has nothing to put back except the page itself.
//  exit()   stops the loop, frees both robots (wasm MjModel and MjData) and
//      the renderer, removes the canvas and the style, sends a resize event.
//
//  The camera: critically damped springs on the look-at point, the angles and
//  the distance (continuous velocity, no snaps), a slow push-in in each shot.
//  The look-at follows the pelvis. plateBand(h) from lib/saver-clear.js gives
//  the clear band between the text of the label plate; the distance is
//  sized from the shot's real extent, the column aspect and the band, and a
//  view offset puts the robot in the middle of the band (16:9 and 9:16).
//  A fall (the sim flag, or tilt over 0.75 rad) resets the robot and cuts.
//
//  The plan, the scenario (commands, pushes, poses) and the camera targets are
//  pure: tests.mjs runs them in node, with the real wasm for the push and slope.
//
//  GREP MAP
//    export const KINDS .............. the six shot kinds: duration, floor, extent
//    export function makePlan ........ seeded bag of shots
//    export function applyScenario ... commands, pushes and poses of a shot at time ts
//    export function shotCamera ...... camera targets of a shot
//    export function frameDistance ... distance that fits an extent in the clear band
//    export function spring .......... critically damped step
//    export function startSaver ...... the director: cut, tick, plate
//    window.snSaver .................. the browser hook (enter, exit)
// ============================================================================
import { seeded } from './terrain.js';
import { JOINTS } from './model.js';
import { poseTargets } from './controller.js';

const hasDOM = typeof document !== 'undefined';
export const DUR = [5, 12];
export const STEP_CAP = 40;          // physics steps per frame at most (same as main.js, sim.js default)
export const BUDGET_MS = 10;         // wall time for physics in one frame
export const PUSH_IMPULSE = 0.8;     // N s; tests.mjs: it recovers from this (1.5 topples it)
export const PUSH_TIMES = [1.4, 4.4];
export const FALL_TILT = 0.75;       // rad: cut before the robot is on the floor
const TV = Math.tan(22.5 * Math.PI / 180);   // fovy 45
export const KINDS = {
  walkSide: { dur: [7.5, 10], terrain: 'flat', need: { w: 0.62, h: 0.66 } },
  turnFront: { dur: [6, 8], terrain: 'flat', need: { w: 0.52, h: 0.66 } },
  feet: { dur: [6, 8], terrain: 'flat', need: { w: 0.36, h: 0.2 } },
  slope: { dur: [9, 11], terrain: 'slope', need: { w: 1.0, h: 0.8 } },
  push: { dur: [7, 9], terrain: 'flat', need: { w: 0.8, h: 0.66 } },
  pose: { dur: [9, 12], terrain: 'flat', need: { w: 0.8, h: 0.66 } },
};
export const KIND_NAMES = Object.keys(KINDS);

// ---- poses (pose mode) -------------------------------------------------------------------------
const poseVec = o => JOINTS.map(j => (o[j.name] != null ? o[j.name] : j.stand));
export const STAND = poseVec({});
export const POSES = {
  squat: poseVec({ l_hip_pitch: 0.8, r_hip_pitch: 0.8, l_knee: 1.5, r_knee: 1.5, l_ankle_pitch: -0.7, r_ankle_pitch: -0.7 }),
  twistL: poseVec({ torso_yaw: 0.7 }),
  twistR: poseVec({ torso_yaw: -0.7 }),
  wide: poseVec({ l_hip_roll: 0.25, r_hip_roll: -0.25, l_ankle_roll: -0.25, r_ankle_roll: 0.25 }),
  toeOut: poseVec({ l_hip_yaw: 0.4, r_hip_yaw: -0.4 }),
  tall: poseVec({ l_hip_pitch: 0.1, r_hip_pitch: 0.1, l_knee: 0.2, r_knee: 0.2, l_ankle_pitch: -0.1, r_ankle_pitch: -0.1 }),
};
export const POSE_NAMES = Object.keys(POSES);
const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const lerp = (a, b, s) => a + (b - a) * s;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---- the plan ----------------------------------------------------------------------------------------
export function makePlan(seed, n = 60) {
  const r = seeded((seed >>> 0) || 1), out = [];
  let bag = [];
  while (out.length < n) {
    if (!bag.length) {
      bag = KIND_NAMES.slice();
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
      const last = out.length ? out[out.length - 1].kind : null;
      // pop() takes from the end: never the kind that just played
      if (bag.length > 1 && bag[bag.length - 1] === last) [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
    }
    const kind = bag.pop(), K = KINDS[kind];
    const dur = clamp(+(K.dur[0] + r() * (K.dur[1] - K.dur[0])).toFixed(2), DUR[0], DUR[1]);
    const shot = { kind, dur, terrain: K.terrain, dir: r() < 0.5 ? -1 : 1, flip: r() < 0.5, fwd: r() < 0.5 ? 1 : 0.7, turn: r() < 0.5 ? -0.5 : 0.5, pushSign: r() < 0.5 ? -1 : 1 };
    if (kind === 'pose') {
      const names = POSE_NAMES.slice();
      for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
      shot.poses = names.slice(0, 4);
    }
    out.push(shot);
  }
  return out;
}

// ---- the scenario: what the robot is told to do at shot time ts (sim seconds) ---------------------
export function poseAt(shot, ts) {
  const n = shot.poses.length, seg = shot.dur / n, i = clamp(Math.floor(ts / seg), 0, n - 1);
  const f = ease((ts - i * seg) / (seg * 0.45)), from = i ? POSES[shot.poses[i - 1]] : STAND, to = POSES[shot.poses[i]];
  return from.map((a, k) => a + (to[k] - a) * f);
}
export function pushesOf(shot) {
  return shot.kind === 'push' ? PUSH_TIMES.map((at, i) => ({ at, dir: [0, shot.pushSign * (i % 2 ? -1 : 1)] })) : [];
}
export function commandAt(shot) {
  if (shot.kind === 'walkSide') return { fwd: shot.fwd, turn: 0 };
  if (shot.kind === 'turnFront') return { fwd: 0, turn: shot.turn };
  if (shot.kind === 'feet' || shot.kind === 'slope') return { fwd: 1, turn: 0 };
  return { fwd: 0, turn: 0 };
}
// st = { done: Set } keeps which pushes were given; returns the push given now or null
export function applyScenario(R, shot, ts, st = { done: new Set() }) {
  if (shot.kind === 'pose') { R.mode = 'pose'; R.pose = poseTargets(poseAt(shot, ts)); } else { R.mode = 'walk'; R.cmd = commandAt(shot); }
  let given = null;
  pushesOf(shot).forEach((p, i) => { if (ts >= p.at && !st.done.has(i)) { st.done.add(i); R.doPush(p.dir, PUSH_IMPULSE); given = p; } });
  return given;
}

// ---- the camera --------------------------------------------------------------------------------------
// critically damped spring: st = { x, v }
export function spring(st, target, dt, omega) {
  const x = st.x - target, e = Math.exp(-omega * dt), tmp = (st.v + omega * x) * dt;
  st.x = target + (x + tmp) * e; st.v = (st.v - omega * tmp) * e;
  return st.x;
}
// distance at which an extent need = { w, h } (metres) fits the column of
// the given aspect and the clear fraction of its height, with a 12% margin
export function frameDistance(need, aspect, clear) {
  return 1.12 * Math.max(need.w / (2 * TV * Math.max(0.2, aspect)), need.h / (2 * TV * clamp(clear, 0.3, 1)));
}
export const fits = (dist, need, aspect, clear) => dist >= Math.max(need.w / (2 * TV * aspect), need.h / (2 * TV * clamp(clear, 0.3, 1)));
// u: progress 0..1 of the shot. ctx = { pos [x y z of the pelvis], yaw (deg, unwrapped), feet [x y z] or null }.
// fr = { aspect, clear }. Returns { az, el, dist, look }.
export function shotCamera(shot, u, ctx, fr, calm = 0.7) {
  const K = KINDS[shot.kind], e = ease(u), P = ctx.pos, hd = ctx.yaw * Math.PI / 180, sw = 1.2 - 0.5 * calm, d = shot.dir;
  const ahead = (m, p = P) => [p[0] + m * Math.cos(hd), p[1] + m * Math.sin(hd), p[2] - 0.05];
  let az, el, scale, look;
  switch (shot.kind) {
    case 'walkSide': az = (shot.flip ? 270 : 90) + d * sw * (6 + 22 * e); el = -7 - 4 * e; scale = lerp(1.1, 0.94, e); look = ahead(0.08); break;
    case 'turnFront': az = 180 + 0.65 * ctx.yaw + d * 8; el = -6 - 3 * e; scale = lerp(1.14, 0.95, e); look = ahead(0); break;
    case 'feet': {
      const F = ctx.feet || [P[0], P[1], 0.05];
      az = (shot.flip ? 210 : 150) + d * sw * (-15 + 30 * e); el = -5 - 4 * e; scale = lerp(1.3, 0.9, e);
      look = [F[0] + 0.05 * Math.cos(hd), F[1] + 0.05 * Math.sin(hd), F[2] + 0.03]; break;
    }
    case 'slope': az = (shot.flip ? 270 : 90) + d * sw * (4 + 16 * e); el = -5 - 5 * e; scale = lerp(1.12, 0.95, e); look = ahead(0.15); break;
    case 'push': az = 180 + d * sw * (-35 + 70 * e); el = -7; scale = lerp(1.12, 0.95, e); look = ahead(0); break;
    default: az = 150 + d * sw * 60 * e; el = -9 - 3 * e; scale = lerp(1.12, 0.95, e); look = ahead(0); break;   // pose
  }
  return { az, el, dist: frameDistance(K.need, fr.aspect, fr.clear) * scale, look };
}

// ---- the director ------------------------------------------------------------------------------------
// env = { robot(terrain) -> R (sim.js loadRobot), view (renderer or null), canvas (or null), step (default true) }
export function startSaver(env, o = {}) {
  const calm = clamp(o.calm ?? 0.7, 0, 1), label = typeof o.label === 'function' ? o.label : () => {};
  const seed = (o.seed >>> 0) || ((Math.random() * 2 ** 32) >>> 0);
  const plan = makePlan(seed, 400), fadeMs = o.fadeMs ?? 600;
  let shot = null, R = null, n = 0, t = 0, ts0 = 0, busy = true, alive = true, bandT = 0, band = null, bandFn = null, yawU = 0, lastYaw = 0, st = null, timer = 0;
  const bots = {}, push = { at: -9, dir: [0, 0], pos: [0, 0, 0] }, cam = {};
  const springs = { az: { x: 0, v: 0 }, el: { x: 0, v: 0 }, dist: { x: 1, v: 0 }, lx: { x: 0, v: 0 }, ly: { x: 0, v: 0 }, lz: { x: 0, v: 0 } };
  if (o.band) bandFn = () => o.band;
  else if (hasDOM) import('../../lib/saver-clear.js').then(m => { bandFn = m.plateBand; }).catch(() => { /* no band */ });
  const fade = v => { if (env.canvas && env.canvas.style) env.canvas.style.opacity = v; };

  function robot(terrain) { return bots[terrain] || (bots[terrain] = env.robot(terrain)); }
  function cut() {
    busy = true; clearTimeout(timer);
    if (fadeMs > 0) { fade('0'); timer = setTimeout(doCut, fadeMs); } else doCut();
  }
  function doCut() {
    if (!alive) return;
    const next = plan[n++ % plan.length];
    const R2 = robot(next.terrain);
    if (env.view && R !== R2) env.view.setSim(R2.S);
    R = R2; shot = next; t = 0;
    R.setServo({ torque: 1, gain: 1, droop: 1, delay: 0 }); R.setFriction(0.9); R.reset();
    st = { done: new Set() }; push.at = -9;
    ts0 = R.d.time;
    applyScenario(R, shot, 0, st);
    const c = ctxOf(); yawU = c.yaw; lastYaw = rawYaw();
    const tg = shotCamera(shot, 0, c, frame(), calm);
    springs.az.x = tg.az; springs.el.x = tg.el; springs.dist.x = tg.dist; springs.lx.x = tg.look[0]; springs.ly.x = tg.look[1]; springs.lz.x = tg.look[2];
    for (const k in springs) springs[k].v = 0;
    applyCam();
    label(plate());
    busy = false;
    if (fadeMs) timer = setTimeout(() => { if (alive) fade('1'); }, 120);
  }
  function rawYaw() { const q = R.d.qpos; return Math.atan2(2 * (q[3] * q[6] + q[4] * q[5]), 1 - 2 * (q[5] * q[5] + q[6] * q[6])) * 180 / Math.PI; }
  function ctxOf() {
    const y = rawYaw(); let dy = y - lastYaw; if (dy > 180) dy -= 360; if (dy < -180) dy += 360;
    yawU += dy; lastYaw = y;
    const q = R.d.qpos, xp = R.d.xpos, S = R.S, a = S.bodyNames.indexOf('l_foot'), b = S.bodyNames.indexOf('r_foot');
    const feet = xp && a > 0 && b > 0 ? [(xp[3 * a] + xp[3 * b]) / 2, (xp[3 * a + 1] + xp[3 * b + 1]) / 2, (xp[3 * a + 2] + xp[3 * b + 2]) / 2] : null;
    return { pos: [q[0], q[1], q[2]], yaw: yawU, feet };
  }
  // aspect of the visible column and the clear fraction of the height
  function frame() {
    const h = env.canvas ? env.canvas.clientHeight : 0, w = env.canvas ? env.canvas.clientWidth : 0;
    if (!(h > 0 && w > 0)) return { aspect: o.aspect || 16 / 9, clear: 1, w: 0, h: 0 };
    const cw = band && band.w ? Math.min(w, band.w) : w;
    return { aspect: cw / h, clear: band ? clamp((h - band.t - band.b) / h, 0.3, 1) : 1, w, h };
  }
  function applyCam() {
    const v = env.view; if (!v) return;
    const f = frame(), S = springs;
    cam.az = S.az.x; cam.el = S.el.x; cam.dist = S.dist.x; cam.look = [S.lx.x, S.ly.x, S.lz.x];
    v.setCamera({ mode: 'free', azimuth: cam.az, elevation: clamp(cam.el, -60, -2), distance: cam.dist, lookat: cam.look });
    const c = v.camera, dy = band && f.h ? (band.b - band.t) / 2 : 0;
    if (c && c.setViewOffset && f.w > 0) { if (dy) c.setViewOffset(f.w, f.h, 0, dy, f.w, f.h); else if (c.clearViewOffset) c.clearViewOffset(); c.updateProjectionMatrix(); }
  }
  function tick(dt) {
    if (bandFn && (bandT += dt) > 0.5) { bandT = 0; try { band = bandFn(env.canvas ? env.canvas.clientHeight : 0); } catch (e) { band = null; } }
    if (busy || !shot || !R) return;
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    t += dt;
    const given = applyScenario(R, shot, R.d.time - ts0, st);
    if (given) { push.at = t; push.dir = given.dir; push.pos = ctxOf().pos; }
    if (env.step !== false) R.advance(dt, { maxSteps: STEP_CAP, budgetMs: BUDGET_MS });
    const s = R.stats();
    if (!Number.isFinite(s.height) || s.fell || s.tilt > FALL_TILT) { cut(); return; }
    const tg = shotCamera(shot, Math.min(1, t / shot.dur), ctxOf(), frame(), calm), om = 2.6 - 0.9 * calm;
    spring(springs.az, tg.az, dt, om * 0.8); spring(springs.el, tg.el, dt, om * 0.8); spring(springs.dist, tg.dist, dt, om * 0.8);
    spring(springs.lx, tg.look[0], dt, om); spring(springs.ly, tg.look[1], dt, om); spring(springs.lz, tg.look[2], dt, om);
    applyCam();
    if (t >= shot.dur) cut();
  }
  const SUBS = {
    walkSide: 'Tracking shot: a hand-written gait walks the 48 cm biped forward.',
    turnFront: 'Front view: it turns on the spot by swinging its hip yaw joints.',
    feet: 'Low close-up: the ankles and feet take the weight of each step.',
    slope: 'A 6 degree ramp: the same gait climbs it under the same servo limits.',
    push: 'A gentle push from the side: balance feedback from the phone IMU brings it back.',
    pose: 'Pose mode: 13 joint targets glide from pose to pose and the servos follow.',
  };
  function plate() {
    const params = [{ sym: 'n', name: 'joints', value: '13' }, { sym: 'm', name: 'mass', value: '1.8 kg' }, { sym: 'h', name: 'height', value: '48 cm' }];
    if (shot.kind === 'push') params.push({ sym: 'J', name: 'push', value: `${PUSH_IMPULSE} N s` });
    return { title: 'PhoneBot playground', sub: SUBS[shot.kind], params, lines: ['Hand-written gait, not the learned PhoneBot controller · this site’s own approximate model', 'MuJoCo physics · servo model with a torque limit that falls with speed'] };
  }
  function dispose() {
    alive = false; busy = true; clearTimeout(timer);
    for (const k in bots) { try { bots[k].dispose(); } catch (e) { /* freed */ } delete bots[k]; }
    R = null;
  }
  cut();
  return {
    tick, dispose, cut: () => cut(), plate: () => (shot && R ? plate() : null),
    debug: () => ({ kind: shot && shot.kind, n, t, busy, cam: { ...cam }, band, plan: plan.slice(0, 12).map(s => s.kind) }),
    pushView: () => ({ age: t - push.at, dir: push.dir.slice(), pos: push.pos.slice() }),
    get robot() { return R; }, get shot() { return shot; }, get plan() { return plan; },
  };
}

// ---- the browser hook ------------------------------------------------------------------------------------
if (hasDOM && typeof window !== 'undefined') {
  let run = null;
  const HIDE = 'body>*:not(.pb-saver-canvas){display:none!important}.pb-saver-canvas{position:fixed;inset:0;width:100vw;height:100vh;display:block;cursor:none;transition:opacity .6s ease;background:#06080d}';
  window.snSaver = {
    enter(o = {}) {
      if (run) window.snSaver.exit();
      window.snSaverActive = true;     // main.js frame() pauses its own physics and drawing
      try { window.dispatchEvent(new CustomEvent('sn-saver-enter')); } catch (e) { /* old browser */ }
      const st = document.createElement('style'); st.textContent = HIDE; document.head.appendChild(st);
      const canvas = document.createElement('canvas'); canvas.className = 'pb-saver-canvas'; canvas.setAttribute('aria-hidden', 'true');
      document.body.appendChild(canvas);
      const S = run = { st, canvas, view: null, sv: null, raf: 0, alive: true, arrow: null };
      start(S, o).catch(e => console.error('phonebot saver', e));
      return { canvas, warmupMs: 3000 };
    },
    exit() {
      const S = run; if (!S) return;
      run = null; S.alive = false;
      cancelAnimationFrame(S.raf);
      if (S.onResize) window.removeEventListener('resize', S.onResize);
      try { S.sv && S.sv.dispose(); } catch (e) { /* freed */ }
      try { if (S.arrow) { S.arrow.dispose && S.arrow.dispose(); S.arrow.parent && S.arrow.parent.remove(S.arrow); } } catch (e) { /* gone */ }
      try { S.show && S.show.dispose(); } catch (e) { /* freed */ }
      try { S.view && S.view.dispose(); } catch (e) { /* freed */ }
      S.canvas.remove(); S.st.remove();
      window.snSaverActive = false;
      try { window.dispatchEvent(new CustomEvent('sn-saver-exit')); window.dispatchEvent(new Event('resize')); } catch (e) { /* old browser */ }
    },
    debug: () => (run && run.sv ? run.sv.debug() : null),
  };

  async function start(S, o) {
    const here = p => new URL(p, import.meta.url).href;
    const [eng, sim, rend, dress, THREE] = await Promise.all([
      import('../mujoco-lab/core/engine.js'), import('./sim.js'), import('../mujoco-lab/render/renderer.js'), import('./show.js'),
      globalThis.THREE ? Promise.resolve(globalThis.THREE) : import('three').catch(() => import(here('../../vendor/three@0.160.0/build/three.module.js'))),
    ]);
    const mj = await eng.loadMuJoCo();
    if (!S.alive) return;
    const phone = typeof matchMedia === 'function' && matchMedia('(max-width:768px), (pointer:coarse)').matches;
    S.view = rend.createMjRenderer(S.canvas, null, { THREE, phone, theme: 'night', interact: false, flags: { perturb: false } });
    S.view.resize();
    S.show = dress.createShow(S.view, { THREE, phone, arrow: false });
    S.onResize = () => S.view && S.view.resize();
    window.addEventListener('resize', S.onResize);
    S.sv = startSaver({ view: S.view, canvas: S.canvas, robot: terrain => sim.loadRobot(mj, { terrain }) }, { ...o, label: o.label });
    // a short arrow at the pelvis while a push lasts, so the push can be seen
    const A = S.arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(), 0.16, 0xf0a35e, 0.05, 0.035);
    A.visible = false; S.view.scene.add(A);
    let last = performance.now();
    const loop = now => {
      if (!S.alive) return;
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      S.sv.tick(dt);
      const pv = S.sv.pushView();
      if (pv.age >= 0 && pv.age < 0.9) {
        // MuJoCo (x, y, z) to three (x, z, -y); the arrow points the way the robot is pushed
        A.position.set(pv.pos[0] - pv.dir[0] * 0.2, pv.pos[2], -(pv.pos[1] - pv.dir[1] * 0.2));
        A.setDirection(new THREE.Vector3(pv.dir[0], 0, -pv.dir[1]).normalize()); A.visible = true;
        A.line.material.transparent = A.cone.material.transparent = true; A.line.material.opacity = A.cone.material.opacity = 1 - pv.age / 0.9;
      } else A.visible = false;
      if (S.sv.robot) { S.show.frame(S.sv.robot, dt); S.view.render(); }
      S.raf = requestAnimationFrame(loop);
    };
    S.raf = requestAnimationFrame(loop);
  }
}
