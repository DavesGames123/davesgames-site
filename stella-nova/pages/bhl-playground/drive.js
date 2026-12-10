// ============================================================================
//  BERKELEY HUMANOID LITE PLAYGROUND  ·  drive.js — the page logic without a DOM
// ----------------------------------------------------------------------------
//  Pure functions and small classes that main.js and saver.js use. No DOM, no
//  THREE, no MuJoCo: tests.mjs runs them in node, alone and with the sim.
//
//  COMMAND
//    The sliders hold the cruise command (vx, vy, wz), in the training range
//    of the variant. A held key or the pad replaces the cruise value on its
//    axis. Keys give 80 % of the range on their axis, the pad any fraction.
//
//  OBSERVATION
//    obs = [ cmd 3, gyro 3, gravity 3, q - q0 N, dq N, last action N ] as in
//    robot.js makeObs. obsLayout(N) names the groups and gives each a plot
//    scale (the value that fills a bar); obsBars() turns the vector into bars.
//
//  GREP MAP
//    export const KEYS ............ key -> axis and sign
//    export function scaleAxis .... pad fraction -1..1 -> value in a range
//    export function mixCmd ....... cruise + keys + pad -> clamped command
//    export function obsLayout .... the observation groups for N joints
//    export function obsBars ...... obs vector -> [{ g, v }] with v in -1..1
//    export function torqueRows ... per joint torque against its limit
//    export function shortJoint ... 'leg_left_knee_pitch_joint' -> 'L knee p'
//    export function pushVec ...... a push button -> world velocity change
//    export function yawOf ........ yaw of a (w x y z) quaternion
//    export function latencyMs .... policy steps -> milliseconds
//    export function limitLabel ... the torque limit text for the slider
//    export class Ring ............ rolling samples for the velocity plot
//    export class Odometer ........ distance walked
//    export function makePlan ..... the screensaver route (used by saver.js)
//    export function cmdAt ........ route command at time t, ramped, in m/s
//    export function pushDue ...... the tick that crosses a shot's push time
//    export function camAt ........ the calm camera of a shot
//    export function bandFrame .... distance and offset for the label plate band
// ============================================================================
import { rng } from '../mujoco-lab/core/procedural.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// key (lower case) -> [axis, sign]; axis 0 vx, 1 vy, 2 wz. W S drive, A D
// turn, Q E sidestep, as on the legged-rl page.
export const KEYS = {
  w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1],
  a: [2, 1], arrowleft: [2, 1], d: [2, -1], arrowright: [2, -1],
  q: [1, 1], e: [1, -1],
};
export const KEY_FRAC = 0.8;

// u in -1..1 -> the positive end of the range for u > 0, the negative end for u < 0
export function scaleAxis(u, [lo, hi]) { return u >= 0 ? u * hi : -u * lo; }

// range = { vx: [lo, hi], vy, wz }. keys: Set of lower-case names. pad: null
// or [x, y] in -1..1 (y up). strafe: the pad's sideways axis is vy, not wz.
export function mixCmd({ cruise, keys, pad, strafe = false, range }) {
  const c = [cruise[0], cruise[1], cruise[2]], R = [range.vx, range.vy, range.wz];
  if (keys) for (const k of keys) { const m = KEYS[k]; if (m) c[m[0]] = scaleAxis(m[1] * KEY_FRAC, R[m[0]]); }
  if (pad) {
    c[0] = scaleAxis(pad[1], R[0]);
    // the pad's right (x > 0) turns right: negative yaw; and steps right: negative vy
    if (strafe) c[1] = scaleAxis(-pad[0], R[1]); else c[2] = scaleAxis(-pad[0], R[2]);
  }
  return c.map((v, i) => clamp(v, R[i][0], R[i][1]));
}

// the groups of robot.js makeObs, colours as the legged-rl plots; scale is
// the magnitude that fills a bar
export function obsLayout(N) {
  return [
    { id: 'cmd', label: 'cmd', count: 3, color: '#ffd666', scale: 1.5 },
    { id: 'gyro', label: 'gyro', count: 3, color: '#62c4ff', scale: 3 },
    { id: 'grav', label: 'gravity', count: 3, color: '#a8a4ff', scale: 1 },
    { id: 'q', label: 'q−q₀', count: N, color: '#86dc7c', scale: 0.8 },
    { id: 'dq', label: 'q̇', count: N, color: '#ff9a62', scale: 8 },
    { id: 'act', label: 'last a', count: N, color: '#e889dc', scale: 2 },
  ];
}
export const ACTION_SCALE = 2;

// obs (any array-like) -> one entry per value: { g: group index, v: -1..1, raw }
export function obsBars(obs, N) {
  const L = obsLayout(N), out = [];
  let i = 0;
  for (let g = 0; g < L.length; g++) for (let k = 0; k < L[g].count && i < obs.length; k++, i++) out.push({ g, v: clamp(obs[i] / L[g].scale, -1, 1), raw: obs[i] });
  return out;
}

// 'leg_left_knee_pitch_joint' -> 'L knee pitch'; 'arm_right_elbow_roll_joint' -> 'R elbow roll'
export function shortJoint(name) {
  const m = /^(?:arm|leg)_(left|right)_(.+?)(?:_joint)?$/.exec(name);
  if (!m) return name.replace(/_joint$/, '').replace(/_/g, ' ');
  return `${m[1] === 'left' ? 'L' : 'R'} ${m[2].replace(/_/g, ' ')}`;
}

// tau and the limit now (limit x torqueScale) of each joint of a sim
export function torqueRows(S) {
  const rows = [];
  for (let i = 0; i < S.N; i++) {
    const lim = S.effort[i] * S.torqueScale, t = S.tau[i];
    rows.push({ name: S.joints[i], tau: t, lim, frac: lim > 0 ? clamp(t / lim, -1, 1) : 0, clipped: Math.abs(t) >= lim - 1e-9 && S.mode !== 'limp' && lim > 0 });
  }
  return rows;
}

export const yawOf = q => Math.atan2(2 * (q[0] * q[3] + q[1] * q[2]), 1 - 2 * (q[2] * q[2] + q[3] * q[3]));

// buttons say where the robot is pushed to, in its own frame (forward = +x,
// left = +y). Returns the world velocity change [dvx, dvy].
export const PUSHES = { forward: [1, 0], back: [-1, 0], left: [0, 1], right: [0, -1] };
export function pushVec(dir, yaw, size = 0.5) {
  const [fx, fy] = PUSHES[dir], c = Math.cos(yaw), s = Math.sin(yaw);
  return [(c * fx - s * fy) * size, (s * fx + c * fy) * size];
}

export const latencyMs = (steps, policyDt) => Math.round(steps * policyDt * 1000);

// legs and arms can have different limits (humanoid 6 and 4 N m); say both
export function limitLabel(S, scale = S.torqueScale) {
  const set = [...new Set(Array.from(S.effort, e => +(e * scale).toFixed(2)))].sort((a, b) => b - a);
  return `×${scale.toFixed(2)} · ${set.join(' / ')} N m`;
}

// rolling samples, cols values each, oldest first when read with at()
export class Ring {
  constructor(n, cols) { this.n = n; this.cols = cols; this.a = new Float32Array(n * cols); this.len = 0; this.head = 0; }
  push(...v) { const o = this.head * this.cols; for (let k = 0; k < this.cols; k++) this.a[o + k] = v[k]; this.head = (this.head + 1) % this.n; if (this.len < this.n) this.len++; }
  at(i, k) { return this.a[((this.head - this.len + i + this.n * 2) % this.n) * this.cols + k]; }
  clear() { this.len = 0; this.head = 0; }
}

// path length of the base on the floor
export class Odometer {
  constructor() { this.d = 0; this.p = null; }
  add(x, y) { if (this.p) this.d += Math.hypot(x - this.p[0], y - this.p[1]); this.p = [x, y]; return this.d; }
  reset() { this.d = 0; this.p = null; }
}

// ── the screensaver route ────────────────────────────────────────────────────
// A shot is { variant, dur, segs: [{ t, cmd: [fx, fy, fz] }], push, cam }. A
// command is a fraction of the variant range (-1..1 on each axis), so the
// biped, with the smaller range, gets the same route scaled down. cmdAt()
// ramps between segments over RAMP seconds.
export const RAMP = 0.7;
export const DUR = [5, 12];
const MOVES = {
  walk: [0.7, 0, 0], fast: [1, 0, 0], arc: [0.7, 0, 0.45], arcR: [0.7, 0, -0.45], turn: [0, 0, 0.7], turnR: [0, 0, -0.7],
  side: [0.2, 0.7, 0], sideR: [0.2, -0.7, 0], back: [-0.6, 0, 0], stand: [0, 0, 0],
};
export const MOVE_NAMES = Object.keys(MOVES);

export function makePlan(seed, n = 60, { phone = false } = {}) {
  const r = rng((seed >>> 0) || 1), pick = a => a[Math.floor(r() * a.length) % a.length];
  const out = [];
  let variant = r() < 0.7 ? 'humanoid' : 'biped', left = 2 + Math.floor(r() * 2), lastLook = -1;
  while (out.length < n) {
    const dur = +(DUR[0] + r() * (DUR[1] - DUR[0])).toFixed(2);
    // segments of 1.5 to 3.5 s; the first is a walk so the robot always moves
    const segs = []; let t = 0, prev = null;
    while (t < dur) {
      const names = Object.keys(MOVES).filter(k => k !== prev && (segs.length || ['walk', 'fast', 'arc', 'arcR'].includes(k)));
      const name = pick(names), len = 1.5 + r() * 2;
      segs.push({ t: +t.toFixed(2), name, cmd: MOVES[name].slice() }); prev = name; t += len;
    }
    const doPush = r() < 0.35;
    const push = doPush ? { at: +(2.5 + r() * Math.max(0.5, dur - 5)).toFixed(2), dir: pick(['left', 'right', 'forward', 'back']), size: +(0.3 + 0.2 * r()).toFixed(2) } : null;
    // calm and wide: the camera orbits slowly; look is a different one each cut
    let look = Math.floor(r() * 4); if (look === lastLook) look = (look + 1) % 4; lastLook = look;
    const cam = { look, az0: Math.floor(r() * 360), dir: r() < 0.5 ? -1 : 1, el: -(10 + r() * 14), dist: 3.0 + r() * 0.8, rate: 4 + r() * 4, phase: r() };
    out.push({ i: out.length, variant, dur, segs, push, cam });
    if (--left <= 0) { variant = variant === 'humanoid' ? (r() < 0.6 ? 'biped' : 'humanoid') : 'humanoid'; left = 2 + Math.floor(r() * 2); }
  }
  return out;
}

// the command (fractions of the range, ramped) at time t of a shot, then
// scaled to the range of the variant: [vx, vy, wz]
export function cmdAt(shot, t, range) {
  const S = shot.segs;
  let k = 0; while (k + 1 < S.length && S[k + 1].t <= t) k++;
  const cur = S[k].cmd, prev = k ? S[k - 1].cmd : [0, 0, 0], u = clamp((t - S[k].t) / RAMP, 0, 1), s = u * u * (3 - 2 * u);
  const R = [range.vx, range.vy, range.wz];
  return [0, 1, 2].map(i => scaleAxis(prev[i] + (cur[i] - prev[i]) * s, R[i]));
}

// true on the one tick that crosses the push time (t0 < at <= t)
export function pushDue(shot, t0, t) { return !!shot.push && t0 < shot.push.at && t >= shot.push.at; }

// framing: fovy 45 (renderer default). aspect = width / height. The robot is
// about 1 m tall, so base 3 m puts it near a third of a landscape frame. A
// portrait frame (9:16 is 0.5625) is narrow: more distance keeps the stride in.
export function frameDist(base, aspect) { return base * (aspect < 1 ? 1 + 0.55 * (1 - aspect) : 1); }

// h: canvas height in CSS px; band: plateBand(h) = { t, b } or null. Returns
// the distance factor k and the view offset dy (px) that centre the robot in
// the clear band between the label plate's top and bottom text.
export function bandFrame(h, band) {
  if (!band || !(h > 0)) return { k: 1, dy: 0 };
  const clear = Math.max(h * 0.3, h - band.t - band.b);
  return { k: Math.min(2.2, Math.max(1, h / clear)), dy: (band.b - band.t) / 2 };
}

// camera of a shot: { azimuth, elevation, distance } for time t. The look
// kinds: 0 slow orbit, 1 low front three-quarter, 2 side drift, 3 high orbit.
export function camAt(shot, t, aspect = 16 / 9, calm = 0.7) {
  const c = shot.cam, k = 1 - 0.4 * calm, ph = c.az0 + c.dir * c.rate * k * t;
  let az = ph, el = c.el, d = c.dist;
  if (c.look === 1) { az = 150 + c.dir * 25 * Math.sin(t * 0.18 + c.phase * 6); el = -6 - 4 * Math.sin(t * 0.2); d *= 0.95; }
  else if (c.look === 2) { az = 90 * c.dir + 12 * Math.sin(t * 0.15 + c.phase * 6); el = c.el * 0.7; }
  else if (c.look === 3) { el = -30 - 8 * Math.sin(t * 0.2 + c.phase * 6); d *= 1.1; }
  return { azimuth: az, elevation: clamp(el, -60, -3), distance: frameDist(d, aspect) };
}
