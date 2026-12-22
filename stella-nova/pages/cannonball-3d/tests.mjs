// ============================================================================
//  CANNONBALL 3D TESTS  ·  node stella-nova/pages/cannonball-3d/tests.mjs
// ----------------------------------------------------------------------------
//  random scenes  N seeds of the page randomizer (scene.js with its guard)
//                 run 600 frames each: no NaN, every ball inside the box,
//                 on or above the floor. N = 40 (CB_FULL=1: 200).
//  upstream       the upstream scene (one ball, e = 1) keeps its energy
//                 bounded within 15 % over 20 s (the upstream floor clamp
//                 is not energy exact) and bounces off the walls
//  impulse        two balls head on, no gravity: momentum kept, e = 1
//                 swaps the velocities of equal balls
//  cannon         the fired ball starts on the barrel axis beyond the muzzle,
//                 leaves parallel to it (200 shots) and fits the bore; the
//                 aim turns no faster than AIM_RATE; one count per shot
//  theme          200 random scenes keep the default Night background
//  throw          a grabbed ball follows the pointer; release sets its
//                 velocity
//  determinism    one seed, one scene, one result
//  hash           every control round-trips through the share link
//  saver          the saver plan: no back-to-back repeats, 6-12 s cuts
//  model          the muzzle of the three.js model is the muzzle of sim.js;
//                 recoil, flash and smoke start and end
//  page           main.js boots under the DOM stub (no WebGL: the stage
//                 runs without a renderer), autoplays, rebuilds on a new
//                 scene, and the saver cuts with TeX plates and no code
// ============================================================================
import vm from 'node:vm';
import fs from 'node:fs';
import * as SIM from './sim.js';
import * as SC from './scene.js';
import { SHOTS } from './saver.js';
import * as K from '../../widgets/sim-kit/core.js';
import { installDom } from '../../widgets/sim-kit/test/stubs.mjs';

let pass = 0, fail = 0;
const ok = (c, name, info = '') => { if (c) pass++; else fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); };
const SCHEMA = SC.makeSchema(false);
const sceneOf = (seed, over = {}) => Object.assign(K.randomize(SCHEMA, seed, K.defaults(SCHEMA), { guard: SC.guard }).state, over);
function run(st, seed, frames) {
  const S = SIM.createSim();
  SC.applyParams(S, st);
  SIM.buildScene(S, SC.sceneConfig(st), SC.sceneRng(seed));
  for (let f = 0; f < frames; f++) S.step(1 / 60);
  return S;
}
const inside = (S, b) => Number.isFinite(b.x + b.y + b.z + b.vx + b.vy + b.vz) && Math.abs(b.x) <= S.P.hx - b.r + 1e-6 && Math.abs(b.z) <= S.P.hz - b.r + 1e-6 && b.y >= b.r - 1e-6 && b.y < 80;

{
  const N = process.env.CB_FULL ? 200 : 40, bad = [];
  let balls = 0;
  for (let s = 1; s <= N; s++) {
    const st = sceneOf(s), S = run(st, s, 600);
    balls += S.balls.length;
    if (!S.balls.every(b => inside(S, b))) bad.push(s + ':' + st.start);
  }
  ok(!bad.length, `random scenes: ${N} seeds x 600 frames stay finite and inside the box`, bad.length ? 'bad ' + bad.slice(0, 6).join(' ') : `${balls} balls at the end`);
}
{
  const st = sceneOf(5, { start: 'upstream' }), S = SIM.createSim();
  SC.applyParams(S, SC.guard(st)); SIM.buildScene(S, SC.sceneConfig(SC.guard(st)), SC.sceneRng(5));
  const E0 = SIM.energy(S); let walls = 0, emax = 0;
  for (let f = 0; f < 1200; f++) { const vx = S.balls[0].vx, vz = S.balls[0].vz; S.step(1 / 60); if (Math.sign(vx) !== Math.sign(S.balls[0].vx) || Math.sign(vz) !== Math.sign(S.balls[0].vz)) walls++; emax = Math.max(emax, Math.abs(SIM.energy(S) - E0) / E0); }
  ok(S.balls.length === 1 && emax < 0.15 && walls > 4, 'upstream: one ball, e = 1, energy bounded within 15 %, wall bounces', `drift ${(100 * emax).toFixed(2)} %, ${walls} wall hits in 20 s`);
}
{
  const S = SIM.createSim();
  Object.assign(S.P, { g: 0, drag: 0, e: 1, collide: true, substeps: 4 });
  S.balls = [SIM.makeBall(-0.5, 1, 0, 2, 0, 0, 0.2, 1), SIM.makeBall(0.5, 1, 0, -1, 0, 0, 0.2, 1)];
  const p0 = S.balls.reduce((a, b) => a + b.m * b.vx, 0);
  for (let f = 0; f < 40; f++) S.step(1 / 60);
  const p1 = S.balls.reduce((a, b) => a + b.m * b.vx, 0);
  ok(Math.abs(p1 - p0) < 1e-9 && Math.abs(S.balls[0].vx + 1) < 1e-6 && Math.abs(S.balls[1].vx - 2) < 1e-6, 'impulse: momentum kept; e = 1 swaps equal balls', `p ${p0.toFixed(3)} -> ${p1.toFixed(3)}, v ${S.balls[0].vx.toFixed(3)}, ${S.balls[1].vx.toFixed(3)}`);
}
{
  const S = SIM.createSim(); Object.assign(S.P, { g: 10, drag: 0 });
  S.balls = [SIM.makeBall(0, 1, 0, 0, 0, 0, 0.2, 1)];
  const hit = SIM.pick(S, [0, 1, 5], [0, 0, -1]);
  SIM.grab(S, hit.i, [0, 1, 0]);
  for (let f = 0; f < 30; f++) { SIM.hold(S, [0.5, 1.2, 0], [2, 0, 0]); S.step(1 / 60); }
  const b = S.balls[0], near = Math.hypot(b.x - 0.5, b.y - 1.2, b.z) < 0.05;
  SIM.release(S, [3, 4, 0]);
  ok(hit.i === 0 && near && b.vx === 3 && b.vy === 4 && S.held === -1, 'throw: a held ball follows the pointer; release sets its velocity', `at ${b.x.toFixed(2)}, ${b.y.toFixed(2)}`);
}
{
  const S = SIM.createSim(), r = K.rng(11);
  SIM.buildScene(S, { start: 'cannon', count: 1, rMin: 0.1, rMax: 0.1, density: 1, speed: 5 }, r);
  S.P.cap = 400;
  const H = 1 / 60;
  let onAxis = 0, past = Infinity, cross = 0, rmax = 0, rate = 0, counts = 0, along = Infinity;
  for (let k = 0; k < 200; k++) {
    for (let f = 0, n = 1 + Math.floor(r() * 20); f < n; f++) {
      const { yaw, pitch } = S.aim; S.step(H);
      rate = Math.max(rate, Math.hypot(S.aim.yaw - yaw, S.aim.pitch - pitch) / H);
    }
    const n0 = S.shots, m = SIM.muzzleAt(S, S.aim.yaw, S.aim.pitch), b = SIM.fire(S, r), a = m.axis;
    if (S.shots !== n0 + 1 || S.shot.n !== S.shots) counts++;
    const d = [b.x - m.point[0], b.y - m.point[1], b.z - m.point[2]], t = d[0] * a[0] + d[1] * a[1] + d[2] * a[2];
    onAxis = Math.max(onAxis, Math.hypot(d[0] - t * a[0], d[1] - t * a[1], d[2] - t * a[2]));
    past = Math.min(past, t - b.r);
    cross = Math.max(cross, Math.hypot(b.vy * a[2] - b.vz * a[1], b.vz * a[0] - b.vx * a[2], b.vx * a[1] - b.vy * a[0]));
    along = Math.min(along, b.vx * a[0] + b.vy * a[1] + b.vz * a[2]);
    rmax = Math.max(rmax, b.r);
  }
  ok(onAxis < 1e-6 && past > -1e-6, 'cannon: a fired ball starts on the barrel axis beyond the muzzle point', `off axis ${onAxis.toExponential(1)}, gap ${past.toExponential(1)}`);
  ok(cross < 1e-9 && along > 0, 'cannon: 200 shots leave parallel to the barrel', `max |v x a| ${cross.toExponential(1)}`);
  ok(rmax < SIM.BORE_R, 'cannon: a fired ball is smaller than the bore', `${rmax} < ${SIM.BORE_R}`);
  ok(rate > 0 && rate <= SIM.AIM_RATE + 1e-9 && !counts, 'cannon: the aim turns at no more than AIM_RATE; one count per shot', `max ${rate.toFixed(3)} rad/s, ${S.shots} shots`);
  S.P.cannon = true; S.fireT = 0; S.P.cannonRate = 2;
  const n0 = S.shots; let f = 0; while (S.shots === n0 && f++ < 120) S.step(H);
  const b = S.balls[S.balls.length - 1], p = S.shot.point, gap = Math.hypot(b.x - p[0], b.y - p[1], b.z - p[2]);
  ok(Math.abs(gap - SIM.SHOT_R) < 1e-9, 'cannon: after the step that fires, the ball is still at the muzzle', `${gap.toFixed(6)} m from the face`);
}
{
  const bad = [];
  for (let s = 1; s <= 200; s++) { const t = sceneOf(s).theme; if (t !== 'night') bad.push(s + ':' + t); }
  ok(!bad.length, 'theme: 200 random scenes keep the default Night background', bad.length ? `${bad.length} changed, for example ${bad.slice(0, 3).join(' ')}` : '');
}
{
  const st = sceneOf(77), a = run(st, 77, 300), b = run(st, 77, 300);
  ok(a.balls.length === b.balls.length && a.balls.every((x, i) => x.x === b.balls[i].x && x.vy === b.balls[i].vy), 'determinism: one seed gives one result');
}
{
  let bad = [];
  for (let s = 1; s <= 30; s++) {
    const st = sceneOf(s), str = K.encodeHash(SCHEMA, st, s), d = K.decodeHash(SCHEMA, str);
    for (const k of Object.keys(st)) if (JSON.stringify(d.state[k]) !== JSON.stringify(st[k])) bad.push(k);
  }
  ok(!bad.length, 'hash: every control round-trips through the share link', bad.slice(0, 5).join(' '));
}
{
  const plan = K.planShots(SHOTS, 5, 200);
  ok(SHOTS.length >= 6 && plan.every((p, i) => !i || p.key !== plan[i - 1].key) && plan.every(p => p.sec >= 6 && p.sec <= 12) && SHOTS.every(s => s.tex && !s.code),
    `saver plan: ${SHOTS.length} shots, no repeats, 6-12 s cuts, TeX and no code`);
}
{
  installDom({ w: 1280, h: 800 });
  vm.runInThisContext(fs.readFileSync(new URL('../../vendor/three@0.139.2/build/three.min.js', import.meta.url), 'utf8'));
  globalThis.TMP = { page() {}, creditLines: () => ['Cannonball 3D by Matthias Müller'] };
  globalThis.performance = globalThis.performance || { now: () => Date.now() };
  await import('./main.js');
  const P = window.__cb;
  runRaf(40);
  const n0 = P.S.balls.length, f0 = P.S.frame;
  ok(P.kit.playing && f0 > 0 && n0 > 0 && !P.stage.gl, 'page: boots without WebGL, builds a random scene and autoplays', `${n0} balls, ${f0} frames, seed ${P.kit.seed}`);
  runRaf(300);
  ok(P.kit.state.start === 'cannon' && P.kit.state.cannon && P.cannon.group.visible && P.S.shots > 0, 'page: the first view has the cannon start and fires', `${P.S.shots} shots in ${P.S.t.toFixed(1)} s`);
  {
    const THREE = globalThis.THREE, W = new THREE.Vector3();
    let err = 0;
    for (const [yaw, pitch] of [[0, 0.75], [0.25, 0.9], [-0.2, 0.6]]) {
      P.cannon.pose(SIM.cannonPose(P.S), yaw, pitch, 0); P.cannon.group.updateMatrixWorld(true);
      P.cannon.muzzle.getWorldPosition(W);
      const p = SIM.muzzleAt(P.S, yaw, pitch).point;
      err = Math.max(err, Math.hypot(W.x - p[0], W.y - p[1], W.z - p[2]));
    }
    ok(err < 1e-6, 'model: the muzzle of the mesh is the muzzle of sim.js', `max ${err.toExponential(1)} m`);
    const fx = P.fx;
    fx.clear(); fx.fire({ point: [0, 1, 0], axis: [0, 0, 1] });
    const start = fx.flash.visible && fx.light.intensity > 0 && fx.kick === 0 && fx.puffs.some(q => q.s.visible);
    fx.tick(0.05); const mid = fx.kick;
    for (let k = 0; k < 200; k++) fx.tick(1 / 60);
    ok(start && mid > 0.9 && fx.kick === 0 && !fx.flash.visible && fx.light.intensity === 0 && !fx.puffs.some(q => q.s.visible), 'model: flash, recoil and smoke start on a shot and end', `kick at 0.05 s ${mid.toFixed(2)}`);
  }
  const seed0 = P.kit.seed; P.kit.newScene(); runRaf(5);
  ok(P.kit.seed !== seed0 && P.S.frame < f0, 'page: a new scene rebuilds the sim');
  const labels = [];
  await window.snSaver.enter({ seed: 9, label: L => labels.push(L) });
  for (let k = 0; k < 12; k++) { window.snSaver.cut(); runRaf(20); }
  const hist = window.snSaver.debug().hist; let rep = 0; for (let i = 1; i < hist.length; i++) if (hist[i].shot === hist[i - 1].shot) rep++;
  const fin = P.S.balls.every(b => inside(P.S, b)), cam = P.stage.camera.position;
  ok(hist.length === 13 && rep === 0 && fin && Number.isFinite(cam.x + cam.y + cam.z) && labels.every(L => L.tex && !L.code), 'page saver: 13 cuts, no repeats, finite sim and camera, TeX plates, no code', hist.map(x => x.shot).join(' '));
  window.snSaver.exit();
  ok(!document.documentElement.classList.contains('sk-saver') && !P.stage.cam.auto, 'page saver: exit restores the page');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
