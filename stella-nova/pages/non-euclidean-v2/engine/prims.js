// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  engine/prims.js - primitive kinds (CPU side)
// ----------------------------------------------------------------------------
//  A prim has c (centre), h (half sizes), rot (mat3, world from local), kind.
//  The local frame of each kind:
//    BOX      0  |x| <= h.x, |y| <= h.y, |z| <= h.z
//    SPHERE   1  |p| <= h.x
//    CYLINDER 2  axis local y: x^2 + z^2 <= h.x^2, |y| <= h.y
//    CAPSULE  3  axis local y: distance to the segment y in [-h.y, h.y] <= h.x
//    WEDGE    4  the box cut by y / h.y + z / h.z <= 0: a ramp that is full
//                height at z = -h.z and zero height at z = +h.z
//  hitPrim gives the entry hit of a ray from outside (t > EPS), else null:
//  a ray that starts inside a solid sees no surface of it. This is the same
//  rule as v1 and as engine/trace.wgsl (hitKind).
//
//  grep -n targets: export const KIND  export function hitPrim  hitCylinder
//    hitCapsule  hitWedge  export function primBounds  export function inside
// ============================================================================
import { add, sub, mulv, dot, norm, m3v, m3tv } from '../../non-euclidean/world.js';

export const KIND = { BOX: 0, SPHERE: 1, CYLINDER: 2, CAPSULE: 3, WEDGE: 4 };
export const EPS = 1e-4;

const safe = v => (Math.abs(v) < 1e-12 ? (v < 0 ? -1e-12 : 1e-12) : v);

// slab test in the local frame; extra: an optional half-space { n, d } (n.p <= d)
function slabs(h, lo, ld, half) {
  let tn = -Infinity, tf = Infinity, nl = null;
  for (let i = 0; i < 3; i++) {
    const inv = 1 / safe(ld[i]);
    const t1 = (-h[i] - lo[i]) * inv, t2 = (h[i] - lo[i]) * inv;
    const a = Math.min(t1, t2), b = Math.max(t1, t2);
    if (a > tn) { tn = a; nl = [0, 0, 0]; nl[i] = ld[i] > 0 ? -1 : 1; }
    if (b < tf) tf = b;
  }
  if (half) {
    const den = dot(half.n, ld), num = half.d - dot(half.n, lo);
    if (Math.abs(den) < 1e-12) { if (num < 0) return null; }
    else if (den > 0) tf = Math.min(tf, num / den);
    else if (num / den > tn) { tn = num / den; nl = half.n.slice(); }
  }
  if (tf < tn || tn <= EPS) return null;
  return { t: tn, nl };
}

export function wedgePlane(h) { return { n: norm([0, 1 / h[1], 1 / h[2]]), d: 0 }; }

function hitCylinder(h, lo, ld) {
  const r = h[0], hh = h[1];
  let best = null;
  const a = ld[0] * ld[0] + ld[2] * ld[2];
  if (a > 1e-12) {
    const b = lo[0] * ld[0] + lo[2] * ld[2], c = lo[0] * lo[0] + lo[2] * lo[2] - r * r, disc = b * b - a * c;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / a, y = lo[1] + t * ld[1];
      if (t > EPS && Math.abs(y) <= hh) best = { t, nl: [(lo[0] + t * ld[0]) / r, 0, (lo[2] + t * ld[2]) / r] };
    }
  }
  if (Math.abs(ld[1]) > 1e-12) {
    const s = ld[1] > 0 ? -1 : 1;                  // the cap that faces the ray
    const t = (s * hh - lo[1]) / ld[1];
    const x = lo[0] + t * ld[0], z = lo[2] + t * ld[2];
    if (t > EPS && x * x + z * z <= r * r && (!best || t < best.t)) best = { t, nl: [0, s, 0] };
  }
  return best;
}

function hitSphereLocal(cy, r, lo, ld) {
  const oc = [lo[0], lo[1] - cy, lo[2]], b = dot(oc, ld), c = dot(oc, oc) - r * r, disc = b * b - c;
  if (disc < 0) return Infinity;
  return -b - Math.sqrt(disc);
}

function hitCapsule(h, lo, ld) {
  // after Inigo Quilez's capsule intersection (formula only)
  const r = h[0], hh = h[1], baba = 4 * hh * hh, bard = 2 * hh * ld[1];
  const oa = [lo[0], lo[1] + hh, lo[2]], baoa = 2 * hh * oa[1], rdoa = dot(ld, oa), oaoa = dot(oa, oa);
  const a = baba - bard * bard;
  let t = Infinity;
  if (a > 1e-10 * Math.max(1, baba)) {
    const b = baba * rdoa - baoa * bard, c = baba * oaoa - baoa * baoa - r * r * baba, k = b * b - a * c;
    if (k < 0) return null;
    const ts = (-b - Math.sqrt(k)) / a, y = baoa + ts * bard;
    if (y > 0 && y < baba) t = ts;
    else t = hitSphereLocal(y <= 0 ? -hh : hh, r, lo, ld);
  } else {
    t = Math.min(hitSphereLocal(-hh, r, lo, ld), hitSphereLocal(hh, r, lo, ld));
  }
  if (!(t > EPS) || !isFinite(t)) return null;
  const p = add(lo, mulv(ld, t)), y = Math.max(-hh, Math.min(hh, p[1]));
  return { t, nl: norm([p[0], p[1] - y, p[2]]) };
}

// d must be unit length; rot orthonormal, so t is the same in both frames
export function hitPrim(p, o, d) {
  const oc = sub(o, p.c);
  if (p.kind === KIND.SPHERE) {
    const r = p.h[0], b = dot(oc, d), c = dot(oc, oc) - r * r, disc = b * b - c;
    if (disc < 0) return null;
    const t = -b - Math.sqrt(disc);
    if (t <= EPS) return null;
    return { t, n: norm(add(oc, mulv(d, t))) };
  }
  const lo = m3tv(p.rot, oc), ld = m3tv(p.rot, d);
  let r = null;
  if (p.kind === KIND.BOX) r = slabs(p.h, lo, ld, null);
  else if (p.kind === KIND.CYLINDER) r = hitCylinder(p.h, lo, ld);
  else if (p.kind === KIND.CAPSULE) r = hitCapsule(p.h, lo, ld);
  else if (p.kind === KIND.WEDGE) r = slabs(p.h, lo, ld, wedgePlane(p.h));
  if (!r) return null;
  return { t: r.t, n: m3v(p.rot, r.nl), nl: r.nl };
}

// local half extents of the kind's bounding box
export function localExtent(p) {
  if (p.kind === KIND.SPHERE) return [p.h[0], p.h[0], p.h[0]];
  if (p.kind === KIND.CYLINDER) return [p.h[0], p.h[1], p.h[0]];
  if (p.kind === KIND.CAPSULE) return [p.h[0], p.h[1] + p.h[0], p.h[0]];
  return p.h;
}
export function primBounds(p) {
  const h = localExtent(p), R = p.rot;
  if (p.kind === KIND.SPHERE) return [sub(p.c, h), add(p.c, h)];
  const e = [0, 1, 2].map(i => Math.abs(R[i]) * h[0] + Math.abs(R[3 + i]) * h[1] + Math.abs(R[6 + i]) * h[2]);
  return [sub(p.c, e), add(p.c, e)];
}
export const isLive = p => !p.ghost && (p.h[0] > 0 || p.h[1] > 0 || p.h[2] > 0);

// point test (physics, placement, tests); pad grows the solid
export function inside(p, q, pad = 0) {
  const l = m3tv(p.rot, sub(q, p.c)), h = p.h;
  switch (p.kind) {
    case KIND.SPHERE: return Math.hypot(l[0], l[1], l[2]) <= h[0] + pad;
    case KIND.CYLINDER: return Math.hypot(l[0], l[2]) <= h[0] + pad && Math.abs(l[1]) <= h[1] + pad;
    case KIND.CAPSULE: { const y = Math.max(-h[1], Math.min(h[1], l[1])); return Math.hypot(l[0], l[1] - y, l[2]) <= h[0] + pad; }
    case KIND.WEDGE: { const P = wedgePlane(h); return Math.abs(l[0]) <= h[0] + pad && Math.abs(l[1]) <= h[1] + pad && Math.abs(l[2]) <= h[2] + pad && dot(P.n, l) <= pad; }
    default: return Math.abs(l[0]) <= h[0] + pad && Math.abs(l[1]) <= h[1] + pad && Math.abs(l[2]) <= h[2] + pad;
  }
}
