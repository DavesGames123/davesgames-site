// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  engine/collide.js - sphere contacts, five kinds
// ----------------------------------------------------------------------------
//  The v1 walker (non-euclidean/physics.js Player.collide) reads these from
//  its scene: { prims, portals, gravity, pushOut, topAlong, reach }. COLLIDE
//  is that triple; spread it into the scene object.
//    pushOut(p, q, r)  -> { n, depth } | null   push a sphere (q, r) out of p
//    topAlong(p, u)    the highest point of p along unit u (step-up test)
//    reach(p)          a radius around p.c that holds the whole prim
//  Box and sphere use the v1 functions. Cylinder and capsule are exact.
//  The wedge uses max(box distance, slope-plane distance): exact on faces,
//  a little short near edges, so it pushes a little early there (safe).
//
//  grep -n targets: export function pushOut2  export function topAlong2
//    export function reach2  export const COLLIDE
// ============================================================================
import { sub, mulv, dot, norm, m3v, m3tv, m3col } from '../../non-euclidean/world.js';
import { pushOut, topAlong } from '../../non-euclidean/physics.js';
import { KIND, wedgePlane } from './prims.js';

export function pushOut2(p, q, rr) {
  if (p.kind === KIND.BOX || p.kind === KIND.SPHERE) return pushOut(p, q, rr);
  const l = m3tv(p.rot, sub(q, p.c)), h = p.h;
  const out = (nl, depth) => ({ n: m3v(p.rot, nl), depth });
  if (p.kind === KIND.CAPSULE) {
    const y = Math.max(-h[1], Math.min(h[1], l[1])), v = [l[0], l[1] - y, l[2]], dl = Math.hypot(...v), R = h[0] + rr;
    if (dl >= R) return null;
    return out(dl < 1e-9 ? [1, 0, 0] : mulv(v, 1 / dl), R - dl);
  }
  if (p.kind === KIND.CYLINDER) {
    const d = Math.hypot(l[0], l[2]), dir = d < 1e-9 ? [1, 0, 0] : [l[0] / d, 0, l[2] / d];
    if (d <= h[0] && Math.abs(l[1]) <= h[1]) {
      const side = h[0] - d, cap = h[1] - Math.abs(l[1]);
      return side < cap ? out(dir, side + rr) : out([0, l[1] < 0 ? -1 : 1, 0], cap + rr);
    }
    const cl = [dir[0] * Math.min(d, h[0]), Math.max(-h[1], Math.min(h[1], l[1])), dir[2] * Math.min(d, h[0])];
    const v = sub(l, cl), dl = Math.hypot(...v);
    if (dl >= rr) return null;
    return out(mulv(v, 1 / dl), rr - dl);
  }
  // wedge
  const qd = [0, 1, 2].map(i => Math.abs(l[i]) - h[i]);
  const mo = qd.map(v => Math.max(v, 0)), outLen = Math.hypot(...mo);
  let sdBox, gBox;
  if (outLen > 0) { sdBox = outLen; gBox = norm([0, 1, 2].map(i => Math.sign(l[i]) * mo[i])); }
  else { const a = qd.indexOf(Math.max(...qd)); sdBox = qd[a]; gBox = [0, 0, 0]; gBox[a] = l[a] < 0 ? -1 : 1; }
  const P = wedgePlane(h), sp = dot(P.n, l);
  const sd = Math.max(sdBox, sp);
  if (sd >= rr) return null;
  return out(sp > sdBox ? P.n : gBox, rr - sd);
}

export function topAlong2(p, u) {
  if (p.kind === KIND.CYLINDER || p.kind === KIND.CAPSULE) {
    const ax = Math.abs(dot(m3col(p.rot, 1), u)), r = p.h[0];
    return dot(p.c, u) + ax * p.h[1] + (p.kind === KIND.CAPSULE ? r : r * Math.sqrt(Math.max(0, 1 - ax * ax)));
  }
  return topAlong(p, u);        // box, sphere; the wedge as its box (a high end is not a step)
}

export function reach2(p) {
  const h = p.h;
  if (p.kind === KIND.SPHERE) return h[0];
  if (p.kind === KIND.CYLINDER) return Math.hypot(h[0], h[1]);
  if (p.kind === KIND.CAPSULE) return h[1] + h[0];
  return Math.hypot(h[0], h[1], h[2]);
}

export const COLLIDE = { pushOut: pushOut2, topAlong: topAlong2, reach: reach2 };
