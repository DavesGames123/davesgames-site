// ============================================================================
//  logic.js — the page's own maths, no DOM and no THREE (tests.mjs runs it)
// ----------------------------------------------------------------------------
//    ratio(pins)              cycloidal reducer: N pins, N-1 lobes -> ratio N-1
//    discProfile(g, n)        the disc outline (epitrochoid offset by a pin radius)
//    discPose(g, theta)       disc centre and rotation for an input angle
//    obsLayout(joints)        the observation vector as labelled segments
//    ticks(hz, t0, t1)        tick times of a clock inside a window (seconds)
//    groupOf(jointName)       arm_left / arm_right / leg_left / leg_right
//    jointPose(range, q0, s)  slider -1..1 to a joint angle inside its limits
//    prettyJoint(name)        'leg_left_knee_pitch_joint' -> 'left knee pitch'
// ============================================================================
import { OBS } from './data.js';

export const ratio = pins => pins - 1;                      // output turns per input turn, magnitude
export const lobes = pins => pins - 1;
export function geom(pins, R = 100, e = null, rp = 4) {
  const ecc = e == null ? 0.5 * R / pins : e;               // e N < R keeps the outline free of loops
  return { N: pins, R, e: ecc, rp };
}
// Outline of the disc in its own frame, centred on the disc centre. Built from
// the motion itself: a fixed pin, seen from the disc, traces a closed curve while
// the input turns N-1 times; the disc outline is that curve pulled in by the pin radius.
export function discProfile(g, n = 720) {
  const { N, R, e, rp } = g, T = 2 * Math.PI * (N - 1), path = [];
  for (let k = 0; k < n; k++) {
    const th = (T * k) / n, rot = -th / (N - 1), c = Math.cos(rot), s = Math.sin(rot);
    const x = R - e * Math.cos(th), y = -e * Math.sin(th);       // the pin at (R, 0) relative to the disc centre
    path.push([c * x + s * y, -s * x + c * y]);                  // into the disc frame (rotate by -rot)
  }
  return path.map((p, i) => {
    const a = path[(i + n - 1) % n], b = path[(i + 1) % n];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    if (nx * p[0] + ny * p[1] > 0) { nx = -nx; ny = -ny; }       // toward the disc centre
    return [p[0] + rp * nx, p[1] + rp * ny];
  });
}
// input (eccentric) angle theta: the disc centre orbits at radius e and the disc
// itself turns by -theta/(N-1): slowly, and the other way round
export function discPose(g, theta) {
  return { cx: g.e * Math.cos(theta), cy: g.e * Math.sin(theta), rot: -theta / (g.N - 1) };
}
export function pinCentres(g) {
  return Array.from({ length: g.N }, (_, i) => [g.R * Math.cos(2 * Math.PI * i / g.N), g.R * Math.sin(2 * Math.PI * i / g.N)]);
}
// smallest distance from point p to the closed polyline P
export function distToPoly(p, P) {
  let best = Infinity;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1];
    const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy));
  }
  return best;
}
export function placed(g, prof, theta) {
  const { cx, cy, rot } = discPose(g, theta), c = Math.cos(rot), s = Math.sin(rot);
  return prof.map(([x, y]) => [cx + c * x - s * y, cy + s * x + c * y]);
}

export function obsLayout(joints) {
  let at = 0;
  return OBS.groups.map(g => { const n = g.n(joints), seg = { id: g.id, label: g.label, cls: g.cls, start: at, n }; at += n; return seg; });
}
export const obsTotal = joints => obsLayout(joints).reduce((s, g) => s + g.n, 0);

export function ticks(hz, t0, t1) {
  const out = [];
  for (let k = Math.ceil(t0 * hz - 1e-9); k / hz < t1 - 1e-12; k++) out.push(k / hz);
  return out;
}
export const countIn = (hz, t0, t1) => ticks(hz, t0, t1).length;

export const groupOf = n => (n.match(/^(arm|leg)_(left|right)/) || []).slice(1, 3).join('_');
export function prettyJoint(n) { return n.replace(/_joint$/, '').replace(/^(arm|leg)_(left|right)_/, '$2 ').replace(/_/g, ' '); }
export function jointPose([lo, hi], q0, s) { return s >= 0 ? q0 + s * (hi - q0) : q0 + -s * (lo - q0); }
export const deg = r => Math.round(r * 180 / Math.PI);
