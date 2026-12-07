// ============================================================================
//  PHONEBOT PLAYGROUND  ·  controller.js — servo model, hand-written gait, keys
// ----------------------------------------------------------------------------
//  Pure logic: no DOM, no wasm. THIS IS A HAND-WRITTEN GAIT, NOT THE LEARNED
//  CONTROLLER. The PhoneBot authors train a neural policy; this site does not
//  ship it. The gait is a sinusoid-and-IK walk with a small balance feedback.
//
//  1. SERVO MODEL (servoTorque). A model of a Dynamixel XL430 joint in the
//     shape that the paper describes (Sec. IV-A): a PD law, then a torque
//     clamp that falls as the joint speeds up, a stiffer gain when the load
//     drives the joint backwards, and a hard braking limit. The default
//     numbers are the ones that the unofficial MIT reimplementation
//     (Babean-cloud/phonebot-mjx-locomotion) lists for the XL430. This site
//     rewrote the formula; it copied no file.
//  2. CONTROL RATE. Targets update at CONTROL_HZ = 50 (the reimplementation's
//     20 ms control step). The servo torque is recomputed at every physics
//     step (2 ms). A DelayLine puts N control steps between the gait and the
//     servo, to show what latency does.
//  3. GAIT (Gait). Phase clock, two feet 0.5 out of phase. Foot targets in
//     the pelvis frame, then leg IK. A lateral sway puts the pelvis over the
//     stance foot. Pitch and roll feedback from the IMU (the phone's job).
//  4. KEYS (commandFromKeys). Arrows or WASD to a command.
//
//  GREP MAP
//    export const SERVO ............. default servo parameters
//    export function servoParams .... sliders -> parameters
//    export function servoTorque .... PD + speed-dependent clamp
//    export class DelayLine ......... N-step delay of the targets
//    export const GAIT .............. gait constants
//    export class Gait .............. phase clock, step(dt, cmd, imu) -> 13 targets
//    export function legIK .......... foot target -> hip roll, pitch, knee, ankle
//    export function tiltFromQuat ... pitch and roll from a quaternion
//    export function commandFromKeys / KEYMAP / isFormTag
//    export function fellOver ....... fall test
//    export function poseTargets .... slider values -> 13 targets (pose mode)
// ============================================================================
import { JOINTS, DIMS } from './model.js';

export const CONTROL_HZ = 50;
export const CONTROL_DT = 1 / CONTROL_HZ;
export const N_JOINTS = JOINTS.length;

// ---- 1. servo ------------------------------------------------------------------------
export const SERVO = {
  kp: 4.0,          // N m / rad
  kdMin: 0.162,     // N m s / rad, the servo's own damping
  rho: 3.0,         // gain multiplier when the load back-drives the joint
  tauMax: 0.93,     // N m, stall torque at low speed
  vTaper: 2.0,      // rad/s, torque starts to fall above this speed
  vMax: 5.97,       // rad/s, no-load speed: no torque to speed up past it
  tauResidual: 0.08,// N m, torque left at vMax
  tauBrake: 1.4,    // N m, braking limit (slowing the joint down)
  delaySteps: 0,    // control steps (20 ms each) between gait and servo
};
// ui: { torque, gain, droop } are multipliers (1 = default); delay in steps.
// droop < 1 makes the torque fall at a lower speed (a weaker, slower servo).
export function servoParams(ui = {}) {
  const t = ui.torque ?? 1, g = ui.gain ?? 1, dr = ui.droop ?? 1, dl = ui.delay ?? 0;
  const vMax = SERVO.vMax * dr;
  return {
    ...SERVO, kp: SERVO.kp * g, tauMax: SERVO.tauMax * t, tauResidual: SERVO.tauResidual * Math.min(1, t),
    vTaper: Math.min(SERVO.vTaper * dr, vMax * 0.9), vMax, delaySteps: Math.max(0, Math.round(dl)),
  };
}
const clip = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
// q, qd: joint angle and speed; qacc: joint acceleration (sign only matters)
export function servoTorque(p, q, qd, qacc, target) {
  const err = target - q;
  const kp = qacc * err < 0 ? p.rho * p.kp : p.kp;          // back-driven: stiffer
  const tauM = kp * err - p.kdMin * qd;
  const speed = Math.abs(qd);
  const slope = (p.tauResidual - p.tauMax) / Math.max(1e-6, p.vMax - p.vTaper);
  const tauAcc = clip(speed <= p.vTaper ? p.tauMax : p.tauMax + slope * (speed - p.vTaper), 0, p.tauMax);
  let tau = qd >= 0 ? clip(tauM, -p.tauBrake, tauAcc) : clip(tauM, -tauAcc, p.tauBrake);
  if (tauM * qd > 0 && speed > p.vMax) tau = -Math.sign(qd) * p.tauBrake;   // over speed: brake
  return tau;
}
// the available torque of a servo at a joint speed, same shape as above
export function torqueLimitAt(p, speed) {
  const slope = (p.tauResidual - p.tauMax) / Math.max(1e-6, p.vMax - p.vTaper);
  if (speed > p.vMax) return 0;
  return clip(speed <= p.vTaper ? p.tauMax : p.tauMax + slope * (speed - p.vTaper), 0, p.tauMax);
}

export class DelayLine {
  constructor(n = N_JOINTS) { this.n = n; this.buf = []; }
  // push this control step's targets, get the targets from `steps` steps ago
  push(targets, steps = 0) {
    this.buf.push(Float64Array.from(targets));
    const keep = Math.max(1, steps + 1);
    while (this.buf.length > keep) this.buf.shift();
    return this.buf[0];
  }
  reset() { this.buf = []; }
}

// ---- 3. gait -----------------------------------------------------------------------------
export const GAIT = {
  freq: 1.5,          // Hz, full cycle (two steps)
  stanceFrac: 0.56,   // fraction of a cycle that one foot is on the ground
  hipZ: 0.222,        // m, hip pitch axis height over the ankle axis while walking
  stepLen: 0.05,      // m, foot travel front to back at command 1
  lift: 0.032,        // m, foot lift in swing
  halfWidth: 0.052,   // m, ankle y offset from the pelvis centre
  sway: 0.028,        // m, pelvis shift over the stance foot
  yawMax: 0.22,       // rad, hip yaw swing at turn command 1
  fbPitch: 0.5, fbPitchRate: 0.04, fbRoll: 0.4, fbRollRate: 0.03,  // balance feedback
  standZ: 0.2285,
};
const LS = DIMS.thigh;       // equal thigh and shank
// leg IK in the frame of the hip: ankle at (dx forward, dy left, dz down)
export function legIK(dx, dy, dz) {
  const roll = Math.atan2(dy, dz), b = Math.hypot(dy, dz);
  const d = Math.min(Math.hypot(dx, b), 2 * LS * 0.9995);
  const knee = 2 * Math.acos(d / (2 * LS));
  const hip = Math.atan2(dx, b) + knee / 2;
  return { roll, hip, knee, ankle: hip - knee };
}
// stance: foot moves back at constant speed; swing: it returns (cosine lift)
function footCurve(u, stanceFrac, stepLen, lift) {
  if (u < stanceFrac) { const a = u / stanceFrac; return { x: stepLen * (0.5 - a), z: 0, s: 1 - 2 * a, swing: 0 }; }
  const a = (u - stanceFrac) / (1 - stanceFrac), e = 0.5 - 0.5 * Math.cos(Math.PI * a);
  return { x: stepLen * (-0.5 + e), z: lift * Math.sin(Math.PI * a), s: -1 + 2 * e, swing: 1 };
}
const TAU = Math.PI * 2;
const approach = (v, t, rate, dt) => v + clip(t - v, -rate * dt, rate * dt);

export function tiltFromQuat(q) {   // q = [w, x, y, z]; pitch: lean forward +, roll: lean right +
  const [w, x, y, z] = q;
  const ux = 2 * (x * z - w * y), uy = 2 * (y * z + w * x), uz = 1 - 2 * (x * x + y * y);
  return { pitch: Math.atan2(-ux, uz), roll: Math.atan2(uy, uz) };
}

export class Gait {
  constructor() { this.reset(); }
  reset() { this.phase = 0; this.vx = 0; this.turn = 0; this.amp = 0; this.t = 0; }
  // cmd = { fwd: -1..1, turn: -1..1 }; imu = { pitch, roll, pitchRate, rollRate }
  // returns Float64Array(13) of joint targets (order of JOINTS)
  step(dt, cmd = {}, imu = {}) {
    const G = GAIT;
    this.t += dt;
    const fwd = clip(cmd.fwd || 0, -1, 1), turn = clip(cmd.turn || 0, -1, 1);
    this.vx = approach(this.vx, fwd, 3, dt);
    this.turn = approach(this.turn, turn, 4, dt);
    const moving = Math.abs(fwd) > 0.01 || Math.abs(turn) > 0.01;
    // the clock runs only while a command is active (or the legs are not yet centred)
    this.amp = approach(this.amp, moving ? 1 : 0, 3, dt);
    if (this.amp > 0.02) this.phase = (this.phase + dt * G.freq) % 1;
    const pitch = imu.pitch || 0, roll = imu.roll || 0, pr = imu.pitchRate || 0, rr = imu.rollRate || 0;
    const out = new Float64Array(N_JOINTS);
    const stepLen = G.stepLen * this.vx * (this.amp > 0.5 ? 1 : this.amp * 2);
    const yaw = -G.yawMax * this.turn;   // positive turn = left (counter-clockwise)
    const sway = G.sway * this.amp * Math.sin(TAU * this.phase);
    let k = 1;
    for (const side of [1, -1]) {                       // left (+y) first, then right
      const u = (this.phase + (side > 0 ? 0 : 0.5)) % 1;
      const c = footCurve(u, G.stanceFrac, stepLen, G.lift * this.amp);
      const hipZ = G.standZ + (G.hipZ - G.standZ) * this.amp;
      // ankle y relative to its hip, in the pelvis frame. The pelvis sways by
      // `sway` toward +y while the left foot is the stance foot.
      const ay = side * (G.halfWidth - DIMS.hipHalf) - sway;
      const ik = legIK(c.x, ay, hipZ - c.z);
      out[k++] = this.amp > 0.02 ? yaw * c.s : 0;       // hip yaw
      out[k++] = ik.roll;                               // hip roll
      out[k++] = ik.hip;                                // hip pitch
      out[k++] = ik.knee;                               // knee
      out[k++] = ik.ankle;                              // ankle pitch
      out[k++] = -ik.roll;                              // ankle roll
    }
    // balance feedback: lean forward -> toes down (ankle) and hips back
    for (const base of [2, 8]) {
      out[base + 3] += G.fbPitch * pitch + G.fbPitchRate * pr;              // ankle pitch
    }
    for (const base of [1, 7]) {
      out[base + 5] += G.fbRoll * roll + G.fbRollRate * rr;                 // ankle roll
    }
    out[0] = 0;                                                             // torso yaw
    for (let i = 0; i < N_JOINTS; i++) { const [lo, hi] = JOINTS[i].range; out[i] = clip(out[i], lo, hi); }
    return out;
  }
}

// ---- fall test ---------------------------------------------------------------------------
// fell: the pelvis is low (a stand is about 0.29 m) or the trunk leans past 60 degrees
export const FALL = { minHeight: 0.15, maxTilt: 1.05 };
export function fellOver(s) { return s.height < FALL.minHeight || s.tilt > FALL.maxTilt; }

// ---- 4. keys -------------------------------------------------------------------------------
// key (e.key, lower case) -> which command it holds. Space resets the pose of the pushes: it is
// only claimed (preventDefault) so the page does not scroll.
export const KEYMAP = {
  ArrowUp: 'fwd', w: 'fwd', ArrowDown: 'back', s: 'back', ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right',
};
export const PREVENT_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '];
export const keyName = k => (k && k.length === 1 ? k.toLowerCase() : k);
export const isFormTag = tag => ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(String(tag || '').toUpperCase());
// held = Set of command names ('fwd', 'back', 'left', 'right') -> { fwd, turn }
export function commandFromKeys(held) {
  const h = held instanceof Set ? held : new Set(held || []);
  return { fwd: (h.has('fwd') ? 1 : 0) - (h.has('back') ? 1 : 0), turn: (h.has('left') ? 1 : 0) - (h.has('right') ? 1 : 0) };
}
// pose mode: slider values (rad), clamped to the joint ranges
export function poseTargets(values) {
  return JOINTS.map((j, i) => clip(Number.isFinite(values && values[i]) ? values[i] : j.stand, j.range[0], j.range[1]));
}
