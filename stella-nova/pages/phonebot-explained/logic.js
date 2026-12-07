// ============================================================================
//  HOW PHONEBOT WORKS  ·  logic.js — the maths of the figures (no DOM)
// ----------------------------------------------------------------------------
//  Follows the equations of the paper (arXiv:2610.08737, Sec. IV-A and IV-C),
//  written here from the paper's description, not copied from any code.
//  GREP MAP
//    torqueLimit ...... "export function torqueLimit"   Eq. 4, push side
//    servoTorque ...... "export function servoTorque"   Eq. 2 and 5, clamp
//    scaledServo ...... "export function scaledServo"   per-episode random servo
//    curve ............ "export function curve"
//    mirror ........... "export function mirror"        sagittal mirror of 13 joints
//    sampleCommand .... "export function sampleCommand" velocity command draw
//    isStand .......... "export function isStand"
//    rng .............. "export function rng"           seeded random numbers
//    obsSums .......... "export function obsSums"
//    cpuBars .......... "export function cpuBars"
// ============================================================================
import { SERVO, RANDOMISE, TRAIN, OBS } from './data.js';

export function rng(seed) {                    // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Largest torque the servo can push with at speed |qd| (paper Eq. 4). */
export function torqueLimit(qd, p = SERVO) {
  const s = Math.abs(qd);
  if (s <= p.speedTaper) return p.tauMax;
  return p.tauMax + (p.tauResidual - p.tauMax) / (p.speedMax - p.speedTaper) * (s - p.speedTaper);
}

/** Torque that the model applies: PD request, then the asymmetric clamp (Eq. 2, 5).
 *  err = target - position (rad), qd = joint speed (rad/s). Back-drive stiffening is left out. */
export function servoTorque(err, qd, p = SERVO) {
  const req = p.kp * err - p.kdMin * qd;
  const acc = torqueLimit(qd, p), br = p.tauBrake;
  const clip = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const applied = qd >= 0 ? clip(req, -br, acc) : clip(req, -acc, br);
  // an accelerating command above the no-load speed triggers full braking
  if (Math.abs(qd) > p.speedMax && req * qd > 0) return { req, applied: -Math.sign(qd) * br, acc, braked: true };
  return { req, applied, acc, braked: false };
}

/** One random servo: the paper's per-episode scale factors applied to the nominal one. */
export function scaledServo(rand, p = SERVO, R = RANDOMISE) {
  const u = ([a, b]) => a + (b - a) * rand();
  const kg = u(R.gains), ts = u(R.torques), sp = u(R.speeds);
  return { ...p, kp: p.kp * kg, tauMax: p.tauMax * ts, tauBrake: p.tauBrake * ts, tauResidual: p.tauResidual * ts,
    speedTaper: p.speedTaper * sp, speedMax: p.speedMax * sp, kdMin: p.kdMin * sp, rho: p.rho * u(R.rho) };
}

/** Points of the torque limit against speed, 0..max speed (plus a margin). */
export function curve(p = SERVO, n = 60, top = 1.1) {
  const out = [];
  for (let i = 0; i <= n; i++) { const s = p.speedMax * top * i / n; out.push([s, s > p.speedMax ? 0 : torqueLimit(s, p)]); }
  return out;
}

/** Sagittal mirror of the 13 joint angles (paper Sec. IV-C): swap legs, negate every angle.
 *  Index 0-5 right leg J1-J6, 6-11 left leg J7-J12, 12 torso yaw J13. */
export function mirror(q) {
  const out = new Array(13);
  for (let i = 0; i < 6; i++) { out[i] = -q[i + 6]; out[i + 6] = -q[i]; }
  out[12] = -q[12];
  return out;
}

/** A velocity command as the training draws it (paper Sec. IV-B). */
export function sampleCommand(rand, T = TRAIN) {
  if (rand() < T.standProb) return [0, 0, 0];
  const u = ([a, b]) => a + (b - a) * rand();
  return [u(T.vxRange), u(T.vyRange), u(T.wzRange)];
}
/** Below the deadzone the policy is shown the stand-still phase. */
export function isStand(c, T = TRAIN) { return Math.hypot(c[0], c[1], c[2]) < T.deadzone; }

export function obsSums(rows = OBS) {
  return { actor: rows.reduce((n, r) => n + (r[2] ? r[1] : 0), 0), critic: rows.reduce((n, r) => n + (r[3] ? r[1] : 0), 0) };
}

/** CPU bars of one phone: [label, percent or null (not run)]. */
export function cpuBars(ph) {
  return [['Idle', ph.idle], ['IMU 200 Hz', ph.imu], ['Policy', ph.policy], ['Vision', ph.vision], ['SLAM', ph.slam], ['Human interaction', ph.hri]];
}
