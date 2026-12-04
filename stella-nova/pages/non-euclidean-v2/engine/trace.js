// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  engine/trace.js - the CPU portal ray tracer
// ----------------------------------------------------------------------------
//  The same rules as engine/trace.wgsl, in JS: five prim kinds, statics in a
//  BVH, dynamic prims tested one by one, portals from v1 (hitPortal). The
//  portal maths and the portal hit are imported from ../non-euclidean, so v1
//  and v2 are one engine to explain.
//
//  makeScene(world, dyn) -> scene { prims, dyn, portals, lights, mats, sky, fog,
//    ambient, bvh }. Prim ids in results: statics 0..n-1 (world.prims order),
//    dynamic prims n + k. primAt(scene, id) gives the prim.
//  rebuild(scene) after a static prim changes (rebuilds the BVH).
//  trace(scene, o, d, opts) -> { kind: 'prim'|'rim'|'sky'|'hops', prim, t, p, n,
//    M, s, hops, path, dist }  (the v1 result)
//  castPoint(scene, o, d, L, margin)  a point L ahead, through portals
//  shadeCPU(scene, o, d, pixAngle)  one pixel of the first GPU frame, without
//    AO; textures if scene.tex holds decoded maps (see sampleTex)
//
//  grep -n targets: export function makeScene  export function nearestPrim
//    export function anyHit  export function trace  export function castPoint
//    export function shadeCPU  function sampleTex  function triplanar
// ============================================================================
import { add, sub, mulv, dot, norm, m3tv, m4mul, m4p, m4d, I4, PF, PRIM_AVATAR, PRIM_NOSHADOW } from '../../non-euclidean/world.js';
import { hitPortal, nearestPortal, patternCPU, skyCPU } from '../../non-euclidean/trace.js';
import { hitPrim } from './prims.js';
import { buildBVH, nearestBVH, anyBVH } from './bvh.js';

export { hitPortal, nearestPortal, hitPrim };

export function makeScene(world, dyn = []) {
  const s = { prims: world.prims, dyn, portals: world.portals, lights: world.lights, mats: world.mats,
    sky: world.sky, fog: world.fog, ambient: world.ambient, tex: null, bvh: null };
  rebuild(s);
  return s;
}
export function rebuild(scene) { scene.bvh = buildBVH(scene.prims); return scene; }
export const primAt = (scene, id) => (id < scene.prims.length ? scene.prims[id] : scene.dyn[id - scene.prims.length]);

export function nearestPrim(scene, o, d, tmax, skipFlags = 0) {
  const skip = p => (p.pflags & skipFlags) || p.held;
  let best = nearestBVH(scene.bvh, scene.prims, o, d, tmax, skip);
  if (best) tmax = best.t;
  const n0 = scene.prims.length;
  scene.dyn.forEach((p, k) => {
    if (skip(p)) return;
    const h = hitPrim(p, o, d);
    if (h && h.t < tmax) { tmax = h.t; best = { prim: n0 + k, t: h.t, n: h.n }; }
  });
  return best;
}
export function anyHit(scene, o, d, tmax) {
  const skip = p => (p.pflags & (PRIM_AVATAR | PRIM_NOSHADOW)) || p.held;
  if (anyBVH(scene.bvh, scene.prims, o, d, tmax, skip)) return true;
  for (const p of scene.dyn) { if (skip(p)) continue; const h = hitPrim(p, o, d); if (h && h.t < tmax) return true; }
  return false;
}
const portalsOf = scene => scene.portals;
const stopsAt = (P, h) => (P.flags & PF.UNLINKED) || ((P.flags & PF.RIM) && h.edge > 0.9);

export function trace(scene, o, d, { maxHops = 16, maxDist = 1e6, skipAvatarFirst = true, skipFlags = 0 } = {}) {
  let M = I4(), s = 1, dist = 0;
  const path = [];
  for (let hop = 0; hop <= maxHops; hop++) {
    const flags = skipFlags | (hop === 0 && skipAvatarFirst ? PRIM_AVATAR : 0);
    const lim = (maxDist - dist) * s;
    const h = nearestPrim(scene, o, d, lim, flags);
    const ph = nearestPortal(portalsOf(scene), o, d, h ? h.t : lim);
    if (ph) {
      const P = scene.portals[ph.portal];
      if (stopsAt(P, ph)) return { kind: 'rim', portal: ph.portal, t: ph.t, p: add(o, mulv(d, ph.t)), n: P.n, M, s, hops: hop, path, dist: dist + ph.t / s, dir: d };
      dist += ph.t / s;
      o = m4p(P.M, add(o, mulv(d, ph.t)));
      d = norm(m4d(P.M, d));
      M = m4mul(P.M, M); s *= P.s;
      path.push(ph.portal);
      continue;
    }
    if (!h) return { kind: 'sky', t: Infinity, M, s, hops: hop, path, dist: Infinity, dir: d, o };
    return { kind: 'prim', prim: h.prim, t: h.t, p: add(o, mulv(d, h.t)), n: h.n, M, s, hops: hop, path, dist: dist + h.t / s, dir: d };
  }
  return { kind: 'hops', t: Infinity, M, s, hops: maxHops, path, dist: Infinity, dir: d };
}

export function castPoint(scene, o, d, L, margin = 0.3, skipFlags = 0) {
  let M = I4(), s = 1, rem = L;
  for (let hop = 0; hop < 12; hop++) {
    const lim = rem * s;
    const h = nearestPrim(scene, o, d, lim, skipFlags | PRIM_AVATAR);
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

// ---------------------------------------------------------------- textures (CPU)
// scene.tex = { layer(id) -> { albedo: { w, h, data } } } with sRGB bytes.
// Bilinear at the top level, linear light out. Thumbnails supersample.
const toLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
function sampleTex(img, u, v) {
  const { w, h, data } = img;
  const x = (u - Math.floor(u)) * w - 0.5, y = (v - Math.floor(v)) * h - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, out = [0, 0, 0];
  for (const [dx, dy, wt] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
    const i = ((((y0 + dy) % h) + h) % h * w + (((x0 + dx) % w) + w) % w) * 4;
    for (let c = 0; c < 3; c++) out[c] += toLin(data[i + c]) * wt;
  }
  return out;
}
// the same projection as trace.wgsl triplanar(): local coords, weights |n|^4
function triplanar(img, lp, nl, scale) {
  const w = nl.map(v => v ** 4), sw = w[0] + w[1] + w[2];
  const q = lp.map(v => v / scale), out = [0, 0, 0];
  const proj = [[q[2], -q[1]], [q[0], q[2]], [q[0], -q[1]]];
  for (let a = 0; a < 3; a++) { if (w[a] / sw < 0.01) continue; const c = sampleTex(img, proj[a][0], proj[a][1]); for (let k = 0; k < 3; k++) out[k] += c[k] * w[a] / sw; }
  return out;
}

export function shadeCPU(scene, o, d, pixAngle, maxHops = 16) {
  const r = trace(scene, o, d, { maxHops });
  const fogMix = (c, dist) => { const f = 1 - Math.exp(-dist * scene.fog.density); return c.map((v, i) => v + (scene.fog.col[i] - v) * f); };
  if (r.kind === 'sky') return skyCPU(scene, r.dir);
  if (r.kind === 'hops') return scene.fog.col.slice();
  if (r.kind === 'rim') { const P = scene.portals[r.portal]; return fogMix(P.flags & PF.UNLINKED ? [0.5, 0.5, 0.55] : P.tint.map(v => v * 1.4), r.dist); }
  const P = primAt(scene, r.prim), m = scene.mats[P.mat];
  const lp = m3tv(P.rot, sub(r.p, P.c)), nl = m3tv(P.rot, r.n);
  const foot = r.dist * pixAngle * r.s;
  const img = m.tex != null && scene.tex ? scene.tex.layer(m.tex) : null;
  const base = img ? triplanar(img.albedo, lp, nl.map(Math.abs), (m.tile || 2) * (P.ps || 1)).map((v, i) => v * m.color[i])
    : m.color.map(v => v * patternCPU(m.pattern, m3tv(P.rot, r.p), nl, (P.ps || 1) * m.cell, foot));
  if (m.emit > 0) return fogMix(base.map(v => v * m.emit), r.dist);
  const n = r.n, p = add(r.p, mulv(n, 2e-3 * r.s));
  const hemi = 0.72 + 0.28 * n[1];
  let col = base.map(v => v * scene.ambient * hemi);
  for (const L of scene.lights) {
    const ld = sub(L.p, p), dl = Math.hypot(...ld);
    if (dl > L.range) continue;
    const l = mulv(ld, 1 / dl), ndl = dot(n, l);
    if (ndl <= 0 || anyHit(scene, p, l, dl)) continue;
    const x2 = (dl / L.range) ** 2, fall = Math.pow(Math.max(0, 1 - x2), 2) / (1 + 6 * x2);
    col = col.map((v, i) => v + base[i] * L.color[i] * ndl * fall);
  }
  const sk = scene.sky;
  if (sk.sunI > 0) {
    const ndl = dot(n, sk.sun);
    if (ndl > 0 && !anyHit(scene, p, sk.sun, 1e4)) col = col.map((v, i) => v + base[i] * sk.sunCol[i] * sk.sunI * ndl);
  }
  return fogMix(col, r.dist);
}
