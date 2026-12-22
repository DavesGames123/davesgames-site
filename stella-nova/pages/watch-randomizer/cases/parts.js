// ============================================================================
//  TIMEPIECE RANDOMIZER  ·  cases/parts.js — turned and chamfered case solids
// ────────────────────────────────────────────────────────────────────────────
//  loft() sweeps a closed profile round an outline (round, cushion, tonneau)
//  about the z axis. Each profile segment is its own band with its own
//  material and a hard edge, so brushed faces and polished chamfers sit side
//  by side. A point may add a flute, coin or knurl modulation. No DOM.
//
//  GREP MAP
//    function radiusFn ........ outline points -> radius by angle
//    function loft ............ [{ d | r, z, m, mat }] -> one mesh per material
//    const flutes / teeth ..... edge modulations
//    function crown ........... knurled or onion crown along +z
//    function dome ............ sapphire crystal with a ground rim chamfer
//    function sweep ........... a moulding round a radius or any outline
//    function turned .......... a creased lathe solid about +y
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
const TAU = Math.PI * 2;

export function radiusFn(out) {
  if (typeof out === 'number') return () => out;
  const p = out.map(([x, y]) => [(Math.atan2(y, x) + TAU) % TAU, Math.hypot(x, y)]).sort((a, b) => a[0] - b[0]);
  return a => {
    a = ((a % TAU) + TAU) % TAU;
    let lo = 0, hi = p.length;
    while (lo < hi) { const m = lo + hi >> 1; if (p[m][0] <= a) lo = m + 1; else hi = m; }
    const i = p[(lo - 1 + p.length) % p.length], j = p[lo % p.length];
    const span = (j[0] - i[0] + TAU) % TAU || 1, t = ((a - i[0] + TAU) % TAU) / span;
    return i[1] + (j[1] - i[1]) * t;
  };
}
// rounded flutes and sharp teeth, both in [-depth, 0]
export const flutes = (n, depth) => a => -depth * (1 - Math.pow(Math.abs(Math.sin(a * n / 2)), 0.6));
export const teeth = (n, depth) => a => -depth * Math.min(1, Math.abs((((a * n / TAU) % 1) + 1) % 1 - 0.5) * 3);

// prof: closed loop of points. r is an absolute radius, d an offset from the
// outline, m the share of o.mod, mat the material of the band that STARTS at
// the point.
export function loft(B, outline, prof, o = {}) {
  const R = radiusFn(outline), N = o.seg || 192, mod = o.mod || (() => 0);
  const at = (q, a) => (q.r !== undefined ? q.r : R(a) + q.d) + (q.m || 0) * mod(a);
  const bands = [];
  let vol = 0;
  for (let k = 0; k < prof.length; k++) {
    const p = prof[k], q = prof[(k + 1) % prof.length];
    const pos = [], uv = [], idx = [];
    const w = Math.hypot((q.r ?? R(0) + q.d) - (p.r ?? R(0) + p.d), q.z - p.z);
    if (w < 1e-6) continue;
    let s = 0, px, py;
    for (let i = 0; i <= N; i++) {
      const a = (i % N) / N * TAU, c = Math.cos(a), sn = Math.sin(a);
      for (const [pt, v] of [[p, 0], [q, w]]) {
        const r = Math.max(0.001, at(pt, a));
        if (v === 0) { if (i) s += Math.hypot(c * r - px, sn * r - py); px = c * r; py = sn * r; }
        pos.push(c * r, sn * r, pt.z); uv.push(s, v);
      }
    }
    for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    for (let t = 0; t < idx.length; t += 3) {
      const [i0, i1, i2] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
      vol += pos[i0] * (pos[i1 + 1] * pos[i2 + 2] - pos[i1 + 2] * pos[i2 + 1]) - pos[i0 + 1] * (pos[i1] * pos[i2 + 2] - pos[i1 + 2] * pos[i2]) + pos[i0 + 2] * (pos[i1] * pos[i2 + 1] - pos[i1 + 1] * pos[i2]);
    }
    bands.push({ pos, uv, idx, mat: p.mat || o.mat || 'polished' });
  }
  const by = {};
  for (const b of bands) {
    if (vol < 0) for (let t = 0; t < b.idx.length; t += 3) [b.idx[t + 1], b.idx[t + 2]] = [b.idx[t + 2], b.idx[t + 1]];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.setIndex(b.idx); g.computeVertexNormals();
    const n = g.attributes.normal, last = N * 2;              // weld the seam normals
    for (let v = 0; v < 2; v++) {
      const x = n.getX(v) + n.getX(last + v), y = n.getY(v) + n.getY(last + v), z = n.getZ(v) + n.getZ(last + v), l = Math.hypot(x, y, z) || 1;
      n.setXYZ(v, x / l, y / l, z / l); n.setXYZ(last + v, x / l, y / l, z / l);
    }
    (by[b.mat] ||= []).push(g);
  }
  return Object.entries(by).map(([mat, gs]) => { const g = mergeGeometries(gs); gs.forEach(x => x.dispose()); return B.mesh(g, mat); });
}

// a crown along +z from z = 0: a chamfered knurled drum, or a fluted onion
export function crown(B, style, R, len) {
  const onion = style === 'onion', n = onion ? 14 : Math.round(R * 14);
  const prof = onion
    ? [{ r: 0.01, z: 0 }, { r: R * 0.62, z: 0 }, { r: R * 0.95, z: len * 0.22, m: 0.6 }, { r: R * 1.1, z: len * 0.45, m: 1 }, { r: R * 0.92, z: len * 0.7, m: 0.8 }, { r: R * 0.45, z: len * 0.92 }, { r: 0.01, z: len }]
    : [{ r: 0.01, z: 0 }, { r: R * 0.78, z: 0 }, { r: R, z: len * 0.13, m: 1 }, { r: R, z: len * 0.76, m: 1 }, { r: R * 0.82, z: len * 0.9, mat: 'satin' }, { r: R * 0.55, z: len * 0.9 }, { r: R * 0.48, z: len }, { r: 0.01, z: len }];
  return loft(B, R, prof, { seg: n * 6, mod: onion ? flutes(n, R * 0.14) : teeth(n, R * 0.1) });
}

// a single-surface sapphire of radius r: rim at z0, bulging h toward -z
export function dome(B, r, h, z0) {
  const pts = [new THREE.Vector2(r, z0), new THREE.Vector2(r - 0.12, z0 - 0.3)];
  for (let i = 1; i <= 16; i++) { const t = i / 16, x = (r - 0.12) * Math.cos(t * Math.PI / 2); pts.push(new THREE.Vector2(Math.max(0.001, x), z0 - 0.3 - h * (1 - Math.pow(x / (r - 0.12), 2)))); }
  const g = new THREE.LatheGeometry(pts, 96);
  g.rotateX(Math.PI / 2);
  // face the viewer (-z)
  const n = g.attributes.normal, top = g.attributes.position.count - 1;
  if (n.getZ(top) > 0) { const ix = g.index.array; for (let t = 0; t < ix.length; t += 3) { const a = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = a; } g.computeVertexNormals(); }
  const m = B.mesh(g, 'glass'); m.userData.noShadow = true;
  return m;
}

// outline: a radius, or a counterclockwise polygon. prof: a closed loop of
// { d (offset outward), z, mat }; mat is the band that STARTS at the point.
// Curves stay smooth, chamfers stay hard. One mesh per material. UVs in mm.
export function sweep(B, outline, prof, o = {}) {
  const round = typeof outline === 'number', N = round ? o.seg || 160 : outline.length;
  const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  const path = Array.from({ length: N }, (_, i) => {
    if (round) { const a = i / N * TAU; return [outline * Math.cos(a), outline * Math.sin(a), Math.cos(a), Math.sin(a)]; }
    const a = outline[(i + N - 1) % N], b = outline[i], c = outline[(i + 1) % N];
    const m = unit(b[1] - a[1], a[0] - b[0]), n = unit(c[1] - b[1], b[0] - c[0]), k = 1 / Math.max(0.3, 1 + m[0] * n[0] + m[1] * n[1]);
    return [b[0], b[1], (m[0] + n[0]) * k, (m[1] + n[1]) * k];
  });
  const at = (p, q) => [p[0] + p[2] * q.d, p[1] + p[3] * q.d, q.z];
  const by = {};
  let vol = 0, u = 0;
  for (let k = 0; k < prof.length; k++) {
    const p = prof[k], q = prof[(k + 1) % prof.length], w = Math.hypot(q.d - p.d, q.z - p.z);
    const out = by[p.mat || o.mat || 'polished'] ||= { pos: [], uv: [] };
    let v = 0;
    for (let i = 0; i < N; i++) {
      const a = path[i], b = path[(i + 1) % N], A = at(a, p), C = at(a, q), D = at(b, p), E = at(b, q), v1 = v + Math.hypot(D[0] - A[0], D[1] - A[1]);
      for (const [t, tu] of [[[A, D, C], [u, v, u, v1, u + w, v]], [[C, D, E], [u + w, v, u, v1, u + w, v1]]]) {
        const [a0, a1, a2] = t, x = a1.map((c, j) => c - a0[j]), y = a2.map((c, j) => c - a0[j]);
        const n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
        if (Math.hypot(...n) < 1e-7) continue;
        vol += a0[0] * n[0] + a0[1] * n[1] + a0[2] * n[2];
        out.pos.push(...a0, ...a1, ...a2); out.uv.push(...tu);
      }
      v = v1;
    }
    u += w;
  }
  return Object.entries(by).map(([mat, { pos, uv }]) => {
    if (vol < 0) for (const [arr, m] of [[pos, 3], [uv, 2]]) for (let t = 0; t < arr.length; t += 3 * m)
      for (let j = 0; j < m; j++) [arr[t + m + j], arr[t + 2 * m + j]] = [arr[t + 2 * m + j], arr[t + m + j]];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return B.mesh(toCreasedNormals(g, 32 * Math.PI / 180), mat);
  });
}

// a solid of revolution about +y from [[r, h], ...], h rising from the axis
export function turned(B, prof, mat, x = 0, y = 0, z = 0, seg = 40) {
  const g = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(Math.max(0.01, r), h)), seg);
  const m = B.mesh(toCreasedNormals(g, 32 * Math.PI / 180), mat); m.position.set(x, y, z); return m;
}
