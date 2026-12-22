// ============================================================================
//  SPATIAL HASHING  ·  pages/spatial-hashing/perf.js — frame cost rules
// ----------------------------------------------------------------------------
//  No DOM and no three.js, so app.js and tests.mjs use the same rules:
//    sphereLOD(n, phone)    sphere segments of a ball by ball count
//    advance(acc, ...)      the fixed-step loop with a time budget
//    shadowTier(n, phone)   shadow map size and caster detail
//    shadowFrustum(...)     the key light's shadow camera for one box
//
//  grep -n targets: "export function sphereLOD", "export function advance",
//  "export function shadowFrustum"
// ============================================================================

// [widthSegments, heightSegments]; triangles = 2 w (h - 1)
export function sphereLOD(n, phone) {
  if (phone) return n <= 1500 ? [10, 7] : [7, 5];
  return n <= 3000 ? [12, 9] : n <= 10000 ? [8, 6] : [7, 5];
}
export const sphereTris = ([w, h]) => 2 * w * (h - 1);

// Real shadows at every ball count: the balls cast through a second mesh
// of 36-triangle spheres, so the shadow pass stays small.
export function shadowTier(n, phone) { return { cast: true, map: phone ? 1024 : 2048, seg: [6, 4] }; }

// the direction from the scene to the key light
const L = [3.3, 7, 2.7], LN = Math.hypot(...L);
export const LIGHT_DIR = L.map(v => v / LN);
export const SHADOW_PAD = 0.04;

// The orthographic shadow camera that just holds the box [x0,y0,z0,x1,y1,z1]
// and its shadow on the floor (the box bottom). A floor shadow lies on the
// same light ray as its caster, so it needs more depth but no more width.
export function shadowFrustum(b, radius, map) {
  const [dx, dy, dz] = LIGHT_DIR;
  // camera axes, as lookAt builds them: X = up x Z, Y = Z x X
  const h = Math.hypot(dx, dz), X = [dz / h, 0, -dx / h];
  const Y = [dy * X[2] - dz * X[1], dz * X[0] - dx * X[2], dx * X[1] - dy * X[0]];
  const c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
  let w = 0, v = 0, lo = Infinity, hi = -Infinity;
  for (let k = 0; k < 8; k++) {
    const p = [0, 1, 2].map(a => b[k >> a & 1 ? a + 3 : a] - c[a]);
    w = Math.max(w, Math.abs(p[0] * X[0] + p[2] * X[2]));
    v = Math.max(v, Math.abs(p[0] * Y[0] + p[1] * Y[1] + p[2] * Y[2]));
    const z = p[0] * dx + p[1] * dy + p[2] * dz, floorZ = z - (p[1] + c[1] - b[1]) / dy;
    hi = Math.max(hi, z); lo = Math.min(lo, floorZ);
  }
  w += SHADOW_PAD; v += SHADOW_PAD;
  const D = hi + 2, near = D - hi - 0.3, far = D - lo + 0.3;
  const texel = 2 * Math.max(w, v) / map;
  return {
    target: c, position: [c[0] + dx * D, c[1] + dy * D, c[2] + dz * D],
    left: -w, right: w, top: v, bottom: -v, near, far, texel,
    // both offsets follow the texel size; normalBias stays well under a
    // ball radius, so a ball's shadow does not come away from it
    bias: -0.5 * texel / (far - near), normalBias: Math.min(1.2 * texel, 0.2 * radius),
  };
}

// Run whole steps of length H from the accumulator. At most two steps, and
// the second only when the first left time in the budget (ms). Time that
// does not fit is dropped, so a slow machine runs slower and never builds a
// backlog. Returns the accumulator for the next frame.
export function advance(acc, H, step, now, budget = 7) {
  const t0 = now();
  let n = 0;
  while (acc >= H && n < 2 && (n === 0 || now() - t0 < budget / 2)) { step(); acc -= H; n++; }
  return acc >= H ? 0 : acc;
}
