// ============================================================================
//  PHONEBOT PLAYGROUND  ·  sim.js — the robot in MuJoCo: servo loop, push, stats
// ----------------------------------------------------------------------------
//  Needs the MuJoCo wasm (through ../mujoco-lab/core/engine.js) but no DOM: the
//  same file runs in the browser and in node (tests.mjs). The physics step is
//  fixed at the model timestep (2 ms). Each physics step the servo torque of
//  every joint is computed (controller.js servoTorque) and written to the
//  motor ctrl. Every 10th step (50 Hz) the gait or the pose sliders give new
//  targets. advance() has a step budget and a time budget: a slow phone runs
//  fewer steps and drops the rest of the time. It never catches up.
//
//  GREP MAP
//    export function loadRobot ...... createSim + joint addresses -> R
//    R.reset / R.setTerrain info ..... R.reset(), floor friction R.setFriction
//    R.advance(dt, { budgetMs }) ..... fixed steps under a budget
//    R.push(dir, impulse) ............ force on the pelvis for 0.1 s
//    R.stats() ....................... speed, height, torque sum, fell
//    R.mode / R.cmd / R.pose ......... 'walk' | 'pose', command, slider targets
// ============================================================================
import { createSim } from '../mujoco-lab/core/engine.js';
import { modelXML, JOINTS, ROOT_JOINT, BODY_PELVIS } from './model.js';
import { FLOOR_PREFIXES } from './terrain.js';
import { Gait, DelayLine, servoParams, servoTorque, tiltFromQuat, fellOver, CONTROL_DT, N_JOINTS } from './controller.js';

export const STEPS_PER_CONTROL = 10;
export const PUSH_SECONDS = 0.1;

export function loadRobot(mj, { terrain = 'flat', friction = 0.9, seed = 7 } = {}) {
  const S = createSim(mj, { xml: modelXML({ terrain, friction, seed }), name: 'phonebot' });
  const m = S.m, d = S.d, dt = m.opt.timestep;
  const jid = n => S.jointNames.indexOf(n);
  const qadr = JOINTS.map(j => m.jnt_qposadr[jid(j.name)]), vadr = JOINTS.map(j => m.jnt_dofadr[jid(j.name)]);
  const root = jid(ROOT_JOINT), rq = m.jnt_qposadr[root], rv = m.jnt_dofadr[root];
  const pelvis = S.bodyNames.indexOf(BODY_PELVIS);
  const floors = [];
  for (let g = 0; g < m.ngeom; g++) if (FLOOR_PREFIXES.some(p => (S.geomNames[g] || '').startsWith(p))) floors.push(g);

  const R = {
    S, m, d, dt, pelvis, terrain, qadr, vadr, floors,
    mode: 'walk', cmd: { fwd: 0, turn: 0 }, pose: JOINTS.map(j => j.stand),
    servoUI: { torque: 1, gain: 1, droop: 1, delay: 0 },
    gait: new Gait(), delay: new DelayLine(), params: servoParams(), targets: Float64Array.from(JOINTS.map(j => j.stand)),
    held: Float64Array.from(JOINTS.map(j => j.stand)), tau: new Float64Array(N_JOINTS), prevQd: new Float64Array(N_JOINTS),
    sub: 0, push: null, pushLeft: 0, fell: false, fellAt: -1, speed: 0, lastX: 0, lastY: 0, lastT: 0, speedAcc: 0, dropped: 0, lastSteps: 0,
    friction,
    setServo(ui) { Object.assign(R.servoUI, ui); R.params = servoParams(R.servoUI); },
    setFriction(mu) {
      R.friction = mu;
      for (const g of floors) m.geom_friction[3 * g] = mu;
    },
    reset() {
      S.keyframe('stand'); S.clearPerturb();
      d.xfrc_applied.fill(0); d.ctrl.fill(0); d.qvel.fill(0);
      R.gait.reset(); R.delay.reset(); R.sub = 0; R.push = null; R.pushLeft = 0; R.fell = false; R.fellAt = -1;
      R.targets.set(JOINTS.map(j => j.stand)); R.held.set(R.targets); R.tau.fill(0); R.prevQd.fill(0);
      R.speed = 0; R.speedAcc = 0; R.lastX = d.qpos[rq]; R.lastY = d.qpos[rq + 1]; R.lastT = d.time;
      mj.mj_forward(m, d);
      return R;
    },
    imu() {
      const q = [d.qpos[rq + 3], d.qpos[rq + 4], d.qpos[rq + 5], d.qpos[rq + 6]], t = tiltFromQuat(q);
      return { pitch: t.pitch, roll: t.roll, rollRate: d.qvel[rv + 3], pitchRate: d.qvel[rv + 4], yawRate: d.qvel[rv + 5] };
    },
    // one control step (50 Hz): new targets from the gait or the sliders
    control() {
      const raw = R.mode === 'pose' ? Float64Array.from(R.pose) : R.gait.step(CONTROL_DT, R.cmd, R.imu());
      R.held = Float64Array.from(R.delay.push(raw, R.params.delaySteps));
    },
    // one physics step: servo torque of each joint, then mj_step
    substep() {
      if (R.sub % STEPS_PER_CONTROL === 0) R.control();
      R.sub++;
      const p = R.params, tgt = R.held;
      for (let i = 0; i < N_JOINTS; i++) {
        const q = d.qpos[qadr[i]], qd = d.qvel[vadr[i]], qacc = (qd - R.prevQd[i]) / dt;
        R.prevQd[i] = qd;
        const tau = servoTorque(p, q, qd, qacc, tgt[i]);
        R.tau[i] = tau; d.ctrl[i] = tau;
      }
      if (R.pushLeft > 0) {
        R.pushLeft -= dt;
        if (R.pushLeft <= 0) { S.applyForce(pelvis, [0, 0, 0]); R.push = null; }
      }
      S.step(1);
      if (!R.fell && fellOver(R.stats())) { R.fell = true; R.fellAt = d.time; }
    },
    // dt: real seconds since the last frame. Runs at most maxSteps steps and
    // stops at budgetMs of wall time. The rest of the time is dropped.
    advance(seconds, { maxSteps = 40, budgetMs = 10 } = {}) {
      const want = Math.min(maxSteps * 4, Math.floor(Math.min(seconds, 0.1) / dt + 1e-9));
      const n = Math.min(want, maxSteps);
      const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
      let done = 0;
      for (; done < n; done++) {
        R.substep();
        if (budgetMs > 0 && (done & 3) === 3 && typeof performance !== 'undefined' && performance.now() - t0 > budgetMs) { done++; break; }
      }
      R.dropped += Math.max(0, Math.floor(Math.min(seconds, 0.1) / dt) - done);
      R.lastSteps = done;
      R.measure();
      return done;
    },
    // push: dir = [x, y] world (unit or not), impulse in N s, applied for PUSH_SECONDS
    doPush(dir, impulse = 0.4) {
      const n = Math.hypot(dir[0], dir[1]) || 1, F = impulse / PUSH_SECONDS;
      R.push = [dir[0] / n * F, dir[1] / n * F, 0];
      S.applyForce(pelvis, R.push);
      R.pushLeft = PUSH_SECONDS;
    },
    measure() {
      const t = d.time;
      if (t - R.lastT >= 0.25) {
        const vx = (d.qpos[rq] - R.lastX) / (t - R.lastT), vy = (d.qpos[rq + 1] - R.lastY) / (t - R.lastT);
        R.speed = Math.hypot(vx, vy); R.vx = vx;
        R.lastX = d.qpos[rq]; R.lastY = d.qpos[rq + 1]; R.lastT = t;
      }
    },
    stats() {
      let sum = 0; for (let i = 0; i < N_JOINTS; i++) sum += Math.abs(R.tau[i]);
      const q = [d.qpos[rq + 3], d.qpos[rq + 4], d.qpos[rq + 5], d.qpos[rq + 6]], t = tiltFromQuat(q);
      return { speed: R.speed, height: d.qpos[rq + 2], torqueSum: sum, tilt: Math.hypot(t.pitch, t.roll), pitch: t.pitch, roll: t.roll, x: d.qpos[rq], y: d.qpos[rq + 1], time: d.time, fell: R.fell };
    },
    jointValue(i) { return d.qpos[qadr[i]]; },
    dispose() { S.dispose(); },
  };
  R.setFriction(friction);
  R.reset();
  return R;
}
