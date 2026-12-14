// ============================================================================
//  Mosaic4D  ·  boxes.js — our 2D toy of ray-anchored boxes (no DOM)
// ----------------------------------------------------------------------------
//  A flatland seen from above. The camera sits at the origin and looks along
//  +z; x is lateral; the "image" is one row of W pixels. A creature made of
//  capsules walks, turns and stretches over 16 frames. For every frame the
//  module builds the three generation boxes that the paper compares:
//    sequence box     one world square around all frames (earlier 4D work)
//    per-frame cube   a square around this frame's object (Pixal3D style)
//    ray-anchored     Sec. 3.2: the virtual camera R_t turns toward the
//                     mask's box centre, Eq. 1 gives the crop half angle and
//                     d_t, Eq. 2 maps X to Q = s_t R^T X + (0, d_t)
//  Then: the pad target p* (smallest pad that holds every surface point
//  with a two-voxel margin at 64), the box optimization of Eq. 4 with
//  a noisy oracle in place of the pad head, and the scale recovery of
//  Eq. S2 from noisy pairwise log-ratios. Our code; the paper's equations.
//
//  grep -n: "export function creature"  "export function sdf"
//           "export function silhouette"  "export function rayBox"
//           "export function padTarget"  "export function optimizePads"
//           "export function recoverScales"  "export function occupancy"
//           "export function sequence"  "export const CAM"
// ============================================================================

export const CAM = { W: 160, fov: 60 };
CAM.F = (CAM.W / 2) / Math.tan(CAM.fov * Math.PI / 360);
export const FRAMES = 16;
export const GRID = 64;            // occupancy grid, as the paper's 64^3
export const MARGIN = 2 / GRID;    // two voxels of a unit box
export const PAD0 = 1.2, PAD_MIN = 1 / (1 - 4 / GRID);

// seeded random numbers (mulberry32) and a normal deviate
export function rng(seed) {
  let a = seed >>> 0;
  const r = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.n = () => { let u = 0, v = 0; while (!u) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  return r;
}

const lerp = (a, b, t) => a + (b - a) * t;
const rot = (x, z, c, s) => [x * c - z * s, x * s + z * c];

// ── the creature: capsules {a:[x,z], b:[x,z], r} for frame t ────────────────
// path: walk from near-left to far-right; heading turns through "along the
// ray" mid-clip (the frames that need a large pad); stretch and arm swing
// change its size (the frames where a constant-size guess fails).
export const PATHS = [
  { name: 'walk across and away', p0: [-0.75, 3.7], p1: [1.7, 6.6], bend: 0.9, h0: 0.15, h1: Math.PI - 0.1, stretch: 0.38, swing: 1.0 },
  { name: 'come toward the camera', p0: [1.2, 7.2], p1: [-0.55, 3.4], bend: -0.6, h0: -0.3, h1: -Math.PI / 2 - 0.2, stretch: 0.25, swing: 0.7 },
  { name: 'stay put, change shape', p0: [0.2, 4.6], p1: [0.35, 4.8], bend: 0, h0: 0.1, h1: 1.45, stretch: 0.55, swing: 1.2 },
];

export function creature(t, path = PATHS[0]) {
  const u = t / (FRAMES - 1);
  const cx = lerp(path.p0[0], path.p1[0], u), cz = lerp(path.p0[1], path.p1[1], u) + path.bend * Math.sin(Math.PI * u);
  const h = lerp(path.h0, path.h1, u * u * (3 - 2 * u));
  const L = 0.62 * (1 + path.stretch * Math.sin(Math.PI * u) ** 2);
  const sw = path.swing * (0.35 + 0.55 * (0.5 + 0.5 * Math.sin(2.4 * t)));
  const c = Math.cos(h), s = Math.sin(h);
  const P = (x, z) => { const [rx, rz] = rot(x, z, c, s); return [cx + rx, cz + rz]; };
  const parts = [
    { a: P(-L, 0), b: P(L, 0), r: 0.24 },                                    // body
    { a: P(L, 0), b: P(L + 0.34, 0.05), r: 0.17 },                           // head
    { a: P(-L, 0), b: P(-L - 0.55, 0.22 * Math.sin(1.7 * t)), r: 0.07 },     // tail
  ];
  for (const sd of [-1, 1]) {                                                // two pairs of legs
    for (const at of [-0.55 * L, 0.55 * L]) {
      const ang = sd * (0.6 + sw * (at > 0 ? 1 : 0.7));
      parts.push({ a: P(at, 0), b: P(at + 0.62 * Math.sin(ang) * 0.6, sd * 0.62 * Math.abs(Math.cos(ang * 0.6))), r: 0.065 });
    }
  }
  return parts;
}

function segDist(px, pz, a, b) {
  const vx = b[0] - a[0], vz = b[1] - a[1], wx = px - a[0], wz = pz - a[1];
  const k = Math.max(0, Math.min(1, (wx * vx + wz * vz) / (vx * vx + vz * vz || 1)));
  return Math.hypot(wx - k * vx, wz - k * vz);
}
export function sdf(parts, x, z) {
  let d = Infinity;
  for (const p of parts) d = Math.min(d, segDist(x, z, p.a, p.b) - p.r);
  return d;
}

// outline samples of the union (the "mesh surface" of the toy)
export function surface(parts, per = 40) {
  const out = [];
  for (const p of parts) {
    const vx = p.b[0] - p.a[0], vz = p.b[1] - p.a[1], len = Math.hypot(vx, vz) || 1e-9, nx = -vz / len, nz = vx / len;
    const ring = (cx, cz, a0) => { for (let i = 0; i <= per / 2; i++) { const a = a0 + Math.PI * i / (per / 2); out.push([cx + p.r * Math.cos(a), cz + p.r * Math.sin(a)]); } };
    const base = Math.atan2(nz, nx);
    ring(p.b[0], p.b[1], base - Math.PI); ring(p.a[0], p.a[1], base);
    const n = Math.max(2, Math.ceil(len / 0.04));
    for (let i = 0; i <= n; i++) for (const sd of [-1, 1]) out.push([p.a[0] + vx * i / n + sd * nx * p.r, p.a[1] + vz * i / n + sd * nz * p.r]);
  }
  return out.filter(([x, z]) => sdf(parts, x, z) > -1e-3);
}

// ── camera rays and the mask ────────────────────────────────────────────────
export function pixelRay(u, W = CAM.W, F = CAM.F * W / CAM.W) {
  const x = (u + 0.5 - W / 2) / F, n = Math.hypot(x, 1);
  return [x / n, 1 / n];
}

// sphere-trace each pixel; hits[u] = [x, z] or null
export function silhouette(parts, W = CAM.W) {
  const hits = new Array(W).fill(null);
  for (let u = 0; u < W; u++) {
    const [dx, dz] = pixelRay(u, W);
    let t = 0.5;
    for (let i = 0; i < 160 && t < 30; i++) {
      const d = sdf(parts, dx * t, dz * t);
      if (d < 1e-4) { hits[u] = [dx * t, dz * t]; break; }
      t += Math.max(d, 1e-3);
    }
  }
  let u0 = -1, u1 = -1;
  hits.forEach((h, u) => { if (h) { if (u0 < 0) u0 = u; u1 = u; } });
  return { hits, u0, u1 };
}

// ── the ray-anchored box (Eqs. 1 and 2) ─────────────────────────────────────
// axis c: the ray through the centre of the mask's bounding box.
export function rayBox(sil, pad, W = CAM.W) {
  const F = CAM.F * W / CAM.W;
  const uc = (sil.u0 + sil.u1 + 1) / 2;
  const cx = (uc - W / 2) / F, cn = Math.hypot(cx, 1);
  const c = [cx / cn, 1 / cn], perp = [c[1], -c[0]];
  let m = 0;   // max |r'_x / r'_z| over silhouette pixels, in the virtual camera
  for (let u = sil.u0; u <= sil.u1; u++) {
    if (!sil.hits[u]) continue;
    for (const e of [0, 1]) {   // both pixel edges, so the crop holds the whole pixel
      const x = (u + e - W / 2) / F;
      const rz = c[0] * x + c[1], rx = perp[0] * x + perp[1];
      m = Math.max(m, Math.abs(rx / rz));
    }
  }
  const tanA = pad * m, d = 1 / (2 * tanA);
  return { c, perp, tanA, d, pad, m };
}

// box coordinates of a world point for scale s: Q = s R^T X + (0, d) is the
// paper's camera-down-minus-z form; here the axis points away from the camera,
// so the box spans a in [d - 0.5, d + 0.5], l in [-0.5, 0.5].
export const toQ = (box, s, X) => [s * (box.perp[0] * X[0] + box.perp[1] * X[1]), s * (box.c[0] * X[0] + box.c[1] * X[1])];
export const inBox = (box, s, X, margin = 0) => { const [l, a] = toQ(box, s, X); return Math.abs(l) <= 0.5 - margin && Math.abs(a - box.d) <= 0.5 - margin; };
// the four world corners of the box for scale s
export function boxCorners(box, s) {
  const o = [];
  for (const [l, a] of [[-0.5, box.d - 0.5], [0.5, box.d - 0.5], [0.5, box.d + 0.5], [-0.5, box.d + 0.5]])
    o.push([(box.perp[0] * l + box.c[0] * a) / s, (box.perp[1] * l + box.c[1] * a) / s]);
  return o;
}
// training scale: s = d / zbar, zbar the depth midpoint of the object along c
export function trueScale(box, pts) {
  let lo = Infinity, hi = -Infinity;
  for (const p of pts) { const a = box.c[0] * p[0] + box.c[1] * p[1]; lo = Math.min(lo, a); hi = Math.max(hi, a); }
  return box.d / ((lo + hi) / 2);
}

// p*: the smallest pad whose box (at the training scale) holds every surface
// point with a two-voxel margin; never below PAD_MIN. The paper counts the
// visible surface points; the toy counts all of them, hidden legs too, so a
// box at p* never clips.
export function padTarget(sil, pts) {
  const ok = p => { const b = rayBox(sil, p), s = trueScale(b, pts); return pts.every(X => inBox(b, s, X, MARGIN)); };
  if (ok(PAD_MIN)) return PAD_MIN;
  let lo = PAD_MIN, hi = 2;
  while (!ok(hi) && hi < 16) hi *= 1.5;
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (ok(mid)) hi = mid; else lo = mid; }
  return hi;
}

// ── Eq. 4 with a noisy oracle for the pad head ──────────────────────────────
// qhat = log(p*/p) + sigma * n. Returns pads[k][t] for k = 0..K.
export function optimizePads(pstar, K, sigma, seed = 1) {
  const r = rng(seed);
  const out = [pstar.map(() => PAD0)];
  for (let k = 0; k < K; k++) out.push(out[k].map((p, t) => Math.max(p * Math.exp(Math.log(pstar[t] / p) + sigma * r.n()), PAD_MIN)));
  return out;
}

// ── Eq. S2: one log-scale per frame from pairwise log-ratios ────────────────
// logS: true log s_t. Noise on r_uv is antisymmetric, as Eq. 7 makes it.
export function recoverScales(logS, sigma, seed = 1) {
  const T = logS.length, r = rng(seed), R = [];
  for (let u = 0; u < T; u++) R.push(new Array(T).fill(0));
  for (let u = 0; u < T; u++) for (let v = u + 1; v < T; v++) {
    const e = sigma * r.n();
    R[u][v] = logS[u] - logS[v] + e; R[v][u] = -R[u][v];
  }
  const mean = R.map(row => row.reduce((a, b) => a + b, 0) / T);
  const sorted = mean.slice().sort((a, b) => a - b);
  const med = T % 2 ? sorted[(T - 1) / 2] : (sorted[T / 2 - 1] + sorted[T / 2]) / 2;
  return { R, lambda: mean.map(m => m - med) };
}

// ── resolution: grid cells of a box that land inside the object ─────────────
// box: { centre:[x,z], u:[x,z] lateral unit, v:[x,z] depth unit, side }
export function occupancy(parts, B, N = GRID) {
  let n = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const l = ((i + 0.5) / N - 0.5) * B.side, a = ((j + 0.5) / N - 0.5) * B.side;
    if (sdf(parts, B.centre[0] + B.u[0] * l + B.v[0] * a, B.centre[1] + B.u[1] * l + B.v[1] * a) < 0) n++;
  }
  return n;
}
function aabbSquare(pts, grow = 1) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return { centre: [(x0 + x1) / 2, (z0 + z1) / 2], u: [1, 0], v: [0, 1], side: grow * Math.max(x1 - x0, z1 - z0) };
}

// ── one whole clip ──────────────────────────────────────────────────────────
// Every frame: parts, surface, silhouette, visible points, p*, the
// ray-anchored box at PAD0 and at p*, the training scales, occupancy of the
// three boxes, and the share of surface points the PAD0 box clips.
export function sequence(path = PATHS[0]) {
  const frames = [];
  for (let t = 0; t < FRAMES; t++) {
    const parts = creature(t, path), pts = surface(parts), sil = silhouette(parts);
    const pstar = padTarget(sil, pts);
    const b0 = rayBox(sil, PAD0), s0 = trueScale(b0, pts);
    const bs = rayBox(sil, pstar), ss = trueScale(bs, pts);
    const clipped = pts.filter(X => !inBox(b0, s0, X)).length / pts.length;
    frames.push({ t, parts, pts, sil, pstar, b0, s0, bs, ss, clipped });
  }
  const seqBox = aabbSquare(frames.flatMap(f => f.pts), 1.04);
  for (const f of frames) {
    const cube = aabbSquare(f.pts, 1.04);
    const rb = { centre: [f.bs.c[0] * f.bs.d / f.ss, f.bs.c[1] * f.bs.d / f.ss], u: f.bs.perp, v: f.bs.c, side: 1 / f.ss };
    f.cube = cube; f.rb = rb;
    f.occ = { seq: occupancy(f.parts, seqBox), cube: occupancy(f.parts, cube), ray: occupancy(f.parts, rb) };
  }
  return { path, frames, seqBox };
}
