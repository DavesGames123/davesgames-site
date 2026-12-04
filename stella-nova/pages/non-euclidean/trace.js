// ============================================================================
//  NON-EUCLIDEAN WORLDS  ·  trace.js - the CPU portal ray tracer
// ----------------------------------------------------------------------------
//  The same intersection rules as trace.wgsl, in JS. The page uses it to aim
//  (portal gun, place, grab), to carry an object through portals, and the
//  thumbnail tool uses shadeCPU to render a still without a GPU.
//
//  trace(scene, o, d, opts) -> { kind: 'prim'|'rim'|'sky'|'hops', prim, t, p, n,
//                                M, s, hops, path, dist }
//    scene = { prims, portals, lights, mats, sky, fog, ambient }
//    M, s: the map from the start space to the space of the hit, and its scale
//    dist: travelled distance in start-space units (fog, footprint)
//  castPoint(scene, o, d, L, margin) -> { p, M, s, blocked }  a point L ahead
//
//  grep -n targets: export function hitPrim  export function hitPortal
//    export function trace  export function castPoint  export function portalSpot
//    export function shadeCPU
// ============================================================================
import { add, sub, mulv, dot, norm, cross, m3v, m3tv, m4mul, m4p, m4d, I4, PF, PRIM_AVATAR, PRIM_NOSHADOW } from './world.js';

export const EPS = 1e-4;

export function hitPrim(p, o, d) {
  const oc = sub(o, p.c);
  if (p.kind === 1) {
    const r = p.h[0], b = dot(oc, d), c = dot(oc, oc) - r * r, disc = b * b - c;
    if (disc < 0) return null;
    const t = -b - Math.sqrt(disc);
    if (t <= EPS) return null;
    return { t, n: norm(add(oc, mulv(d, t))) };
  }
  const lo = m3tv(p.rot, oc), ld = m3tv(p.rot, d);
  let tn = -Infinity, tf = Infinity, ax = 0;
  for (let i = 0; i < 3; i++) {
    const inv = 1 / (Math.abs(ld[i]) < 1e-12 ? (ld[i] < 0 ? -1e-12 : 1e-12) : ld[i]);
    const t1 = (-p.h[i] - lo[i]) * inv, t2 = (p.h[i] - lo[i]) * inv;
    const a = Math.min(t1, t2), b = Math.max(t1, t2);
    if (a > tn) { tn = a; ax = i; }
    if (b < tf) tf = b;
  }
  if (tf < tn || tn <= EPS) return null;
  const nl = [0, 0, 0]; nl[ax] = ld[ax] > 0 ? -1 : 1;
  return { t: tn, n: m3v(p.rot, nl), ax };
}

export function hitPortal(P, o, d) {
  const dn = dot(d, P.n);
  if (dn > -1e-7) return null;
  const t = dot(sub(P.c, o), P.n) / dn;
  if (t <= EPS) return null;
  const q = sub(add(o, mulv(d, t)), P.c);
  const x = dot(q, P.r) / P.hw, y = dot(q, P.u) / P.hh;
  const e = (P.flags & PF.ELLIPSE) ? Math.hypot(x, y) : Math.max(Math.abs(x), Math.abs(y));
  if (e > 1) return null;
  return { t, edge: e, x, y };
}

export function nearestPrim(prims, o, d, tmax, skipFlags = 0) {
  let best = null;
  for (let i = 0; i < prims.length; i++) {
    const p = prims[i];
    if ((p.pflags & skipFlags) || p.held) continue;
    const h = hitPrim(p, o, d);
    if (h && h.t < tmax) { tmax = h.t; best = { prim: i, t: h.t, n: h.n }; }
  }
  return best;
}
export function nearestPortal(portals, o, d, tmax) {
  let best = null;
  for (let i = 0; i < portals.length; i++) {
    const P = portals[i];
    if (P.off) continue;
    const h = hitPortal(P, o, d);
    if (h && h.t < tmax) { tmax = h.t; best = Object.assign({ portal: i }, h); }
  }
  return best;
}
// a ray that reaches a portal whose rim is drawn or that has no partner stops there
const stopsAt = (P, h) => (P.flags & PF.UNLINKED) || ((P.flags & PF.RIM) && h.edge > 0.9);

export function trace(scene, o, d, { maxHops = 16, maxDist = 1e6, skipAvatarFirst = true, skipFlags = 0 } = {}) {
  let M = I4(), s = 1, dist = 0;
  const path = [];
  for (let hop = 0; hop <= maxHops; hop++) {
    const flags = skipFlags | (hop === 0 && skipAvatarFirst ? PRIM_AVATAR : 0);
    const lim = (maxDist - dist) * s;
    const h = nearestPrim(scene.prims, o, d, lim, flags);
    const ph = nearestPortal(scene.portals, o, d, h ? h.t : lim);
    if (ph) {
      const P = scene.portals[ph.portal];
      if (stopsAt(P, ph)) {
        const p = add(o, mulv(d, ph.t));
        return { kind: 'rim', portal: ph.portal, t: ph.t, p, n: P.n, M, s, hops: hop, path, dist: dist + ph.t / s, dir: d };
      }
      dist += ph.t / s;
      const hp = add(o, mulv(d, ph.t));
      o = m4p(P.M, hp);
      d = norm(m4d(P.M, d));
      M = m4mul(P.M, M); s *= P.s;
      path.push(ph.portal);
      continue;
    }
    if (!h) return { kind: 'sky', t: Infinity, M, s, hops: hop, path, dist: Infinity, dir: d, o };
    const p = add(o, mulv(d, h.t));
    return { kind: 'prim', prim: h.prim, t: h.t, p, n: h.n, M, s, hops: hop, path, dist: dist + h.t / s, dir: d };
  }
  return { kind: 'hops', t: Infinity, M, s, hops: maxHops, path, dist: Infinity, dir: d };
}

// the point L (start-space units) along the ray, through portals; stops short of solids
export function castPoint(scene, o, d, L, margin = 0.3, skipFlags = 0) {
  let M = I4(), s = 1, rem = L;
  for (let hop = 0; hop < 12; hop++) {
    const lim = rem * s;
    const h = nearestPrim(scene.prims, o, d, lim, skipFlags | PRIM_AVATAR);
    const ph = nearestPortal(scene.portals, o, d, h ? h.t : lim);
    if (ph && !(scene.portals[ph.portal].flags & (PF.UNLINKED | PF.MIRROR))) {
      const P = scene.portals[ph.portal];
      rem -= ph.t / s;
      o = m4p(P.M, add(o, mulv(d, ph.t)));
      d = norm(m4d(P.M, d));
      M = m4mul(P.M, M); s *= P.s;
      continue;
    }
    if (h) return { p: add(o, mulv(d, Math.max(0, h.t - margin * s))), M, s, blocked: true, d };
    return { p: add(o, mulv(d, lim)), M, s, blocked: false, d };
  }
  return { p: o, M, s, blocked: true, d };
}

// ---------------------------------------------------------------- portal gun placement
// Fit a hw x hh portal on the face that hit r landed on: keep it inside the
// face, stand it on the floor on a wall, and slide it clear of solids that
// stand in front of the face (stairs, pillars). up: unit up on the face.
// Returns { c, r, u, n } or { fail: reason }.
export function portalSpot(prims, hit, up, hw, hh, sP, onWall) {
  const p = prims[hit.prim], n = hit.n, rr = cross(up, n);
  const lp = m3tv(p.rot, sub(hit.p, p.c)), nl = m3tv(p.rot, n);
  const ax = [0, 1, 2].reduce((a, i) => Math.abs(nl[i]) > Math.abs(nl[a]) ? i : a, 0);
  const rl = m3tv(p.rot, rr), ul = m3tv(p.rot, up), ext = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    if (i === ax) continue;
    ext[i] = Math.abs(rl[i]) * hw + Math.abs(ul[i]) * hh;
    if (ext[i] > p.h[i] + 1e-6) return { fail: 'that face is too small' };
  }
  const clampFace = q => { for (let i = 0; i < 3; i++) if (i !== ax) q[i] = Math.max(-p.h[i] + ext[i], Math.min(p.h[i] - ext[i], q[i])); return q; };
  clampFace(lp);
  if (onWall) for (let i = 0; i < 3; i++) {
    if (i === ax || Math.abs(ul[i]) < 0.7) continue;
    const sg = Math.sign(ul[i]), bottom = -sg * p.h[i], hitUp = (lp[i] - bottom) * sg;
    if (hitUp < 2.6 * sP + ext[i]) lp[i] = bottom + sg * (ext[i] + 0.02 * sP);
  }
  // sample the mouth just in front of the face; any solid there blocks the portal
  const blocked = q => {
    const c = add(p.c, m3v(p.rot, q));
    for (const [a, b] of [[0, 0], [0.99, 0], [-0.99, 0], [0, 0.99], [0, -0.99], [0.69, 0.69], [-0.69, 0.69], [0.69, -0.69], [-0.69, -0.69], [0.99, -0.5], [-0.99, -0.5]]) {
      const s = add(add(add(c, mulv(rr, a * hw)), mulv(up, b * hh)), mulv(n, 0.06 * sP));
      for (let j = 0; j < prims.length; j++) {
        const o = prims[j];
        if (j === hit.prim || o.ghost || o.body || (o.pflags & PRIM_AVATAR)) continue;
        const v = m3tv(o.rot, sub(s, o.c));
        if (o.kind === 1 ? Math.hypot(...sub(s, o.c)) < o.h[0] : Math.abs(v[0]) < o.h[0] && Math.abs(v[1]) < o.h[1] && Math.abs(v[2]) < o.h[2]) return true;
      }
    }
    return false;
  };
  let best = blocked(lp) ? null : lp;
  if (!best) {
    // slide along the face in growing steps, sideways first, then up
    const step = 0.25 * sP, dirs = [rl, mulv(rl, -1), ul, mulv(ul, -1)];
    search: for (let k = 1; k <= 24; k++) for (const d of dirs) {
      const q = clampFace(add(lp, mulv(d, k * step)));
      if (!blocked(q)) { best = q; break search; }
    }
  }
  if (!best) return { fail: 'something stands in front of that face' };
  return { c: add(add(p.c, m3v(p.rot, best)), mulv(n, 0.004 * sP)), r: rr, u: up, n: n.slice() };
}

// ---------------------------------------------------------------- shading (mirrors trace.wgsl)
const fract = x => x - Math.floor(x);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function patternCPU(kind, lp, nl, ps, foot) {
  const an = nl.map(Math.abs);
  let q = an[0] > 0.5 ? [lp[1], lp[2]] : an[1] > 0.5 ? [lp[0], lp[2]] : [lp[0], lp[1]];
  q = [q[0] / ps, q[1] / ps];
  const w = Math.min(0.25, Math.max(0.004, foot / ps));
  if (kind === 1) { const g = Math.min(Math.abs(fract(q[0] - 0.5) - 0.5), Math.abs(fract(q[1] - 0.5) - 0.5)); return 1 - 0.32 * (1 - smooth(0.012, 0.012 + w * 1.5, g)) * (1 - smooth(0.05, 0.25, w)); }
  if (kind === 2) { const c = ((Math.floor(q[0]) + Math.floor(q[1])) % 2 + 2) % 2; return 0.86 + 0.14 * (c ? 1 : 0) * (1 - smooth(0.05, 0.3, w)) + 0.07 * smooth(0.05, 0.3, w); }
  if (kind === 3) { const v = Math.abs(fract(q[1] * 2) - 0.5); return 0.9 + 0.1 * smooth(0.22, 0.28, v); }
  if (kind === 4) { const row = Math.floor(q[1] * 2), x = q[0] + (((row % 2) + 2) % 2) * 0.5; const g = Math.min(0.5 - Math.abs(fract(x) - 0.5), (0.5 - Math.abs(fract(q[1] * 2) - 0.5)) * 0.5); return 1 - 0.3 * (1 - smooth(0.015, 0.03 + w * 1.5, g)) * (1 - smooth(0.05, 0.25, w)); }
  if (kind === 5) { const sp = an[0] > 0.5 ? q[1] : q[0], h = (pcg32((Math.floor(sp) + 65536) >>> 0) >>> 8) / 16777216, g = 0.5 - Math.abs(fract(sp) - 0.5); const v = (0.62 + 0.6 * h) * (0.55 + 0.45 * smooth(0.03, 0.09 + w, g)), fa = 1 - smooth(0.3, 0.7, foot / ps); return 0.8 + (v - 0.8) * fa; }
  return 1;
}
// the pcg hash of trace.wgsl (pattern 5 book spines), in u32 arithmetic
export function pcg32(v) {
  const s = (Math.imul(v, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}
function anyHit(prims, o, d, tmax) {
  for (const p of prims) { if (p.pflags & (PRIM_AVATAR | PRIM_NOSHADOW)) continue; const h = hitPrim(p, o, d); if (h && h.t < tmax) return true; }
  return false;
}
export function skyCPU(scene, d) {
  const sk = scene.sky, k = Math.max(0, d[1]);
  let c = [0, 1, 2].map(i => sk.hor[i] + (sk.top[i] - sk.hor[i]) * Math.sqrt(k));
  if (sk.sunI > 0) { const sd = Math.max(0, dot(d, sk.sun)); c = c.map((v, i) => v + sk.sunCol[i] * Math.pow(sd, 400) * 4 + sk.sunCol[i] * Math.pow(sd, 8) * 0.15); }
  if (sk.sunI <= 0) c = scene.fog.col.slice();
  return c;
}
export function shadeCPU(scene, o, d, pixAngle, maxHops = 16) {
  const r = trace(scene, o, d, { maxHops });
  const fogMix = (c, dist) => { const f = 1 - Math.exp(-dist * scene.fog.density); return c.map((v, i) => v + (scene.fog.col[i] - v) * f); };
  if (r.kind === 'sky') return skyCPU(scene, r.dir);
  if (r.kind === 'hops') return scene.fog.col.slice();
  if (r.kind === 'rim') { const P = scene.portals[r.portal]; return fogMix(P.flags & PF.UNLINKED ? [0.5, 0.5, 0.55] : P.tint.map(v => v * 1.4), r.dist); }
  const P = scene.prims[r.prim], m = scene.mats[P.mat];
  const lp = m3tv(P.rot, r.p), nl = m3tv(P.rot, r.n);
  const foot = r.dist * pixAngle * r.s;
  const base = m.color.map(v => v * patternCPU(m.pattern, lp, nl, P.ps * m.cell, foot));
  if (m.emit > 0) return fogMix(base.map(v => v * m.emit), r.dist);
  const n = r.n, eps = 2e-3 * r.s, p = add(r.p, mulv(n, eps));
  const hemi = 0.72 + 0.28 * n[1];
  let col = base.map(v => v * scene.ambient * hemi);
  for (const L of scene.lights) {
    const ld = sub(L.p, p), dl = Math.hypot(...ld);
    if (dl > L.range) continue;
    const l = mulv(ld, 1 / dl), ndl = dot(n, l);
    if (ndl <= 0) continue;
    if (anyHit(scene.prims, p, l, dl)) continue;
    const w = Math.pow(Math.max(0, 1 - (dl / L.range) ** 2), 2), fall = w / (1 + 6 * (dl / L.range) ** 2);
    col = col.map((v, i) => v + base[i] * L.color[i] * ndl * fall);
  }
  const sk = scene.sky;
  if (sk.sunI > 0) {
    const ndl = dot(n, sk.sun);
    if (ndl > 0 && !anyHit(scene.prims, p, sk.sun, 1e4)) col = col.map((v, i) => v + base[i] * sk.sunCol[i] * sk.sunI * ndl);
  }
  return fogMix(col, r.dist);
}
export { cross };
