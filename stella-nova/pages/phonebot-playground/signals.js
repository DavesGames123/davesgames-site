// ============================================================================
//  PHONEBOT PLAYGROUND  ·  signals.js — what the pictures show about the sim
// ----------------------------------------------------------------------------
//  Pure logic: no DOM, no three, no wasm. It only READS the robot (sim.js). It
//  turns its state into the face on the phone, the servo load colours and a
//  shadow position that does not shimmer.
//
//  GREP MAP
//    export function faceState ...... 'fallen'|'pushed'|'pose'|'walking'|'idle'
//    export function loadOf / loadRGB .. servo torque / limit, and its colour
//    export function snapToTexel .... shadow target on the shadow texel grid
// ============================================================================
export function faceState(R) {
  if (R.fell) return 'fallen';
  if (R.pushLeft > 0) return 'pushed';
  if (R.mode === 'pose') return 'pose';
  return Math.abs(R.cmd.fwd) > 0.01 || Math.abs(R.cmd.turn) > 0.01 ? 'walking' : 'idle';
}
export const loadOf = (tau, max) => Math.min(1, Math.abs(tau) / Math.max(1e-6, max));
// teal (idle) -> amber -> red (at the limit), 0..1 linear rgb
export function loadRGB(u, out = [0, 0, 0]) {
  const a = [0.02, 0.22, 0.28], b = [1.0, 0.42, 0.04], c = [1.0, 0.04, 0.02];
  const [p, q, s] = u < 0.55 ? [a, b, u / 0.55] : [b, c, Math.min(1, (u - 0.55) / 0.45)];
  for (let i = 0; i < 3; i++) out[i] = p[i] + (q[i] - p[i]) * s;
  return out;
}
// Move `target` (three.js [x, y, z]) to a whole number of shadow texels across
// the light direction `dir` (from the target to the light).
export function snapToTexel(target, dir, texel) {
  const n = Math.hypot(...dir), d = dir.map(v => v / n);
  let r = [d[2], 0, -d[0]]; const rl = Math.hypot(...r) || 1; r = r.map(v => v / rl);
  const u = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const a = Math.round(dot(target, r) / texel) * texel, b = Math.round(dot(target, u) / texel) * texel, c = dot(target, d);
  return [0, 1, 2].map(i => r[i] * a + u[i] * b + d[i] * c);
}
