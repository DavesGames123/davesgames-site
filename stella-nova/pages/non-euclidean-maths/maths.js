// ============================================================================
//  NON-EUCLIDEAN MATHS  ·  maths.js - the page's formulas, no DOM
// ----------------------------------------------------------------------------
//  Written out by hand and kept apart from pages/non-euclidean/world.js on
//  purpose: tests-maths.mjs checks that these closed forms give the same map
//  as world.js link(), to 1e-9. Matrices are column-major 4x4 like the engine.
//
//  A frame is { c, r, u, n }. frameFromYaw(c, yaw) gives the plan-view frame
//  used by the sliders: n = (sin yaw, 0, cos yaw), u = +y, r = u x n.
//
//  grep -n targets: export function frameFromYaw  export function portalMap
//    export function applyMap  export function mul4  export function holonomy
//    export function hopLadder  export function relevelStep  export function relevelTable
// ============================================================================
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function frameFromYaw(c, yaw) {
  const n = [Math.sin(yaw), 0, Math.cos(yaw)], u = [0, 1, 0];
  return { c: c.slice(), r: cross(u, n), u, n };
}

// M p = c_b + s * (r_b x' + u_b y' + n_b z'),  with local = (r_a.q, u_a.q, n_a.q), q = p - c_a,
// FLIP: (x, y, z) -> (-x, y, -z), then Rz(twist): x' = cos t * x - sin t * y, y' = sin t * x + cos t * y.
// Returns { M (column-major, = world.js link() a.M), s }. s = hwB / hwA.
export function portalMap(a, hwA, b, hwB, twist = 0) {
  const s = hwB / hwA, ct = Math.cos(twist), st = Math.sin(twist);
  // linear part: columns are the images of the world axes e_i
  const lin = e => {
    const x = -dot(a.r, e), y = dot(a.u, e), z = -dot(a.n, e);
    const xr = ct * x - st * y, yr = st * x + ct * y;
    return [0, 1, 2].map(i => s * (b.r[i] * xr + b.u[i] * yr + b.n[i] * z));
  };
  const c0 = lin([1, 0, 0]), c1 = lin([0, 1, 0]), c2 = lin([0, 0, 1]);
  // translation: M 0 = c_b + (linear part applied to -c_a)
  const t = [0, 1, 2].map(i => b.c[i] - (c0[i] * a.c[0] + c1[i] * a.c[1] + c2[i] * a.c[2]));
  return { M: [...c0, 0, ...c1, 0, ...c2, 0, ...t, 1], s };
}
export const applyMap = (M, p) => [0, 1, 2].map(i => M[i] * p[0] + M[4 + i] * p[1] + M[8 + i] * p[2] + M[12 + i]);
export const applyDir = (M, d) => [0, 1, 2].map(i => M[i] * d[0] + M[4 + i] * d[1] + M[8 + i] * d[2]);
export function mul4(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
export const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// Holonomy of a loop: Ms are the maps of the portals crossed, in order. Between two
// portals of one room the frame is carried unchanged, so H = M_n ... M_1.
// Returns { H, scale, yaw (rotation about +y of the linear part, radians), trivial }.
export function holonomy(Ms, tol = 1e-9) {
  let H = I4;
  for (const M of Ms) H = mul4(M, H);
  const scale = Math.cbrt(Math.abs(H[0] * (H[5] * H[10] - H[9] * H[6]) - H[4] * (H[1] * H[10] - H[9] * H[2]) + H[8] * (H[1] * H[6] - H[5] * H[2])));
  const yaw = Math.atan2(-H[2], H[0]);
  const lin = [0, 1, 2, 4, 5, 6, 8, 9, 10].every((k, i) => Math.abs(H[k] - [1, 0, 0, 0, 1, 0, 0, 0, 1][i]) < tol);
  return { H, scale, yaw, trivial: lin && [12, 13, 14].every(k => Math.abs(H[k]) < tol) };
}

// The hop loop of trace.wgsl: segment k has length t_k in the frame of the room it is in.
// sacc_k = s^k. dist adds t_k / sacc_k. Fog is 1 - exp(-density * dist).
export function hopLadder(s, hops, t = 3, density = 0.015) {
  const rows = []; let sacc = 1, dist = 0;
  for (let k = 0; k <= hops; k++) {
    const metres = t / sacc;
    dist += metres;
    rows.push({ k, sacc, local: t, metres, dist, fog: 1 - Math.exp(-dist * density) });
    sacc *= s;
  }
  return rows;
}

// Player.relevel: rotate U towards +y by min(angle, dt * (3 + 4 angle)). Returns the new angle.
export function relevelStep(ang, dt) { return ang - Math.min(ang, dt * (3 + 4 * ang)); }
export function relevelTable(ang0, dt, frames) {
  const out = [{ frame: 0, deg: ang0 * 180 / Math.PI }]; let a = ang0;
  for (let i = 1; i <= frames; i++) { a = relevelStep(a, dt); out.push({ frame: i, deg: a * 180 / Math.PI }); }
  return out;
}
