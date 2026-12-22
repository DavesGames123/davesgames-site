// ============================================================================
//  PHONEBOT PLAYGROUND  ·  motion.js — landings, mark pools, camera follow
// ----------------------------------------------------------------------------
//  Pure logic: no DOM, no three. sim.js exposes no contact list, so a landing
//  comes from the height of the sole above the floor (ground.js): a foot that
//  was higher than LIFT and comes below TOUCH has landed. Nothing here
//  allocates in a frame.
//
//  GREP MAP
//    export function createFootWatch . update() -> bit mask of landed feet
//    export function createPool ...... fixed slots with an age, oldest reused
//    export function createFollow .... critically damped look-at point
// ============================================================================
import { topZ } from './ground.js';

export const LIFT = 0.004;       // metres: the foot is in the air above this
export const TOUCH = 0.001;      // metres: and it has landed below this
export const FEET = ['l_sole', 'r_sole'];

export function createFootWatch(R, boxes) {
  const ids = FEET.map(n => R.S.geomNames.indexOf(n));
  const air = [false, false];
  const feet = ids.map(() => ({ x: 0, y: 0, z: 0, yaw: 0, clear: 0 }));
  return {
    feet,
    reset() { air[0] = air[1] = false; },
    update() {
      const P = R.d.geom_xpos, X = R.d.geom_xmat, S = R.m.geom_size;
      let landed = 0;
      for (let i = 0; i < ids.length; i++) {
        const g = ids[i]; if (g < 0) continue;
        const o = 9 * g, f = feet[i];
        const low = Math.abs(X[o + 6]) * S[3 * g] + Math.abs(X[o + 7]) * S[3 * g + 1] + Math.abs(X[o + 8]) * S[3 * g + 2];
        f.x = P[3 * g]; f.y = P[3 * g + 1]; f.z = topZ(boxes, f.x, f.y); f.yaw = Math.atan2(X[o + 3], X[o]);
        f.clear = P[3 * g + 2] - low - f.z;
        if (f.clear > LIFT) air[i] = true;
        else if (air[i] && f.clear < TOUCH) { air[i] = false; landed |= 1 << i; }
      }
      return landed;
    },
  };
}

export function createPool(n, life) {
  const age = new Float32Array(n).fill(life);
  let next = 0;
  return {
    n, life, age,
    spawn() { const i = next; next = (next + 1) % n; age[i] = 0; return i; },
    step(dt) { for (let i = 0; i < n; i++) if (age[i] < life) age[i] = Math.min(life, age[i] + dt); },
    // 1 when new, 0 when the slot is free
    left(i) { return 1 - age[i] / life; },
    clear() { age.fill(life); next = 0; },
  };
}

export function createFollow(start = [0, 0, 0.25], omega = 5) {
  const x = start.slice(), v = [0, 0, 0];
  return {
    x,
    step(tx, ty, tz, dt) {
      const e = Math.exp(-omega * dt);
      for (let i = 0; i < 3; i++) {
        const t = i === 0 ? tx : i === 1 ? ty : tz, d = x[i] - t, k = (v[i] + omega * d) * dt;
        v[i] = (v[i] - omega * k) * e;
        x[i] = t + (d + k) * e;
      }
      return x;
    },
  };
}
