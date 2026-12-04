// ============================================================================
//  NON-EUCLIDEAN WORLDS  ·  world.js - maths, portals, space builder, packing
// ----------------------------------------------------------------------------
//  A world is a flat list of static primitives (oriented boxes and spheres),
//  materials, point lights and one-sided portals. Rooms that must feel joined
//  sit far apart in real space. Portals make the joins.
//
//  A portal is a quad: centre c, axes r (right), u (up), n (normal, the front
//  side), half sizes hw, hh. link(a, b) sets a.M, the affine map that takes a
//  point in front of a to the matching point in front of b:
//      M = F_b * S(s) * Rz(twist) * FLIP * F_a^-1,  s = b.hw / a.hw
//  FLIP turns the front of a into the front of b. b.M = M^-1.
//  A ray that hits the front of a goes through M and continues from b.
//  mirror(a) maps a to itself with z reflected (a solid mirror).
//
//  Space builder: space(world, origin, scale) places local geometry at
//  origin + scale * p. room() builds a shell of slabs with door openings.
//
//  grep -n targets: export function link  export function mirror
//    export function space  room(  export function packWorld  FLOATS_
//    export function slotTable (islands for ray culling)  primBounds
// ============================================================================

// --------------------------------------------------------------- vectors
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mulv = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// --------------------------------------------------------------- mat3 (column-major, world from local)
export const I3 = () => [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const m3col = (m, i) => [m[i * 3], m[i * 3 + 1], m[i * 3 + 2]];
export function m3mul(a, b) {
  const o = new Array(9);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++)
    o[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2];
  return o;
}
export const m3v = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
export const m3tv = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
export function rotX(a) { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, s, 0, -s, c]; }
export function rotY(a) { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 1, 0, s, 0, c]; }
export function rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, -s, c, 0, 0, 0, 1]; }
// rotation that takes unit vector a onto unit vector b (Rodrigues)
export function rotBetween(a, b) {
  const v = cross(a, b), c = dot(a, b);
  if (c < -0.99999) { const ax = norm(Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0])); return axisAngle(ax, Math.PI); }
  const k = 1 / (1 + c);
  return [v[0] * v[0] * k + c, v[1] * v[0] * k + v[2], v[2] * v[0] * k - v[1],
          v[0] * v[1] * k - v[2], v[1] * v[1] * k + c, v[2] * v[1] * k + v[0],
          v[0] * v[2] * k + v[1], v[1] * v[2] * k - v[0], v[2] * v[2] * k + c];
}
export function axisAngle(ax, t) {
  const [x, y, z] = ax, c = Math.cos(t), s = Math.sin(t), C = 1 - c;
  return [x * x * C + c, y * x * C + z * s, z * x * C - y * s,
          x * y * C - z * s, y * y * C + c, z * y * C + x * s,
          x * z * C + y * s, y * z * C - x * s, z * z * C + c];
}

// --------------------------------------------------------------- mat4 (column-major, affine)
export const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function m4mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
export const m4p = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
export const m4d = (m, d) => [m[0] * d[0] + m[4] * d[1] + m[8] * d[2], m[1] * d[0] + m[5] * d[1] + m[9] * d[2], m[2] * d[0] + m[6] * d[1] + m[10] * d[2]];
export const m4lin = m => [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
export function m4inv(m) {
  // affine inverse: invert the 3x3, then the translation
  const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C, k = 1 / det;
  const r = [A * k, B * k, C * k,
             -(b * i - c * h) * k, (a * i - c * g) * k, -(a * h - b * g) * k,
             (b * f - c * e) * k, -(a * f - c * d) * k, (a * e - b * d) * k];
  // r is row-major inverse rows -> build column-major
  const o = [r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1];
  // careful: r[0..2] is column 0 of the inverse (cofactor transpose)
  const t = [m[12], m[13], m[14]];
  o[12] = -(o[0] * t[0] + o[4] * t[1] + o[8] * t[2]);
  o[13] = -(o[1] * t[0] + o[5] * t[1] + o[9] * t[2]);
  o[14] = -(o[2] * t[0] + o[6] * t[1] + o[10] * t[2]);
  return o;
}
export const frame4 = (r, u, n, c) => [r[0], r[1], r[2], 0, u[0], u[1], u[2], 0, n[0], n[1], n[2], 0, c[0], c[1], c[2], 1];
const diag4 = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
const rotZ4 = t => { const c = Math.cos(t), s = Math.sin(t); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
export const portalFrame = p => frame4(p.r, p.u, p.n, p.c);
// a uniform scale factor of an affine map (cube root of |det|)
export const m4scale = m => Math.cbrt(Math.abs(m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2])));

// --------------------------------------------------------------- portal flags (shared with trace.wgsl)
export const PF = { ELLIPSE: 1, RIM: 2, MIRROR: 4, UNLINKED: 8, SEAM: 16 };

export function link(a, b, { twist = 0 } = {}) {
  const s = b.hw / a.hw;
  const M = m4mul(portalFrame(b), m4mul(diag4(s, s, s), m4mul(rotZ4(twist), m4mul(diag4(-1, 1, -1), m4inv(portalFrame(a))))));
  a.M = M; a.s = s; a.dest = b.id; a.flags &= ~PF.UNLINKED;
  b.M = m4inv(M); b.s = 1 / s; b.dest = a.id; b.flags &= ~PF.UNLINKED;
  a.twist = twist; b.twist = -twist;
}
export function mirror(a) {
  const F = portalFrame(a);
  a.M = m4mul(F, m4mul(diag4(1, 1, -1), m4inv(F)));
  a.s = 1; a.dest = a.id; a.flags = (a.flags | PF.MIRROR) & ~PF.UNLINKED;
}
export function unlink(a) { a.M = I4(); a.s = 1; a.dest = -1; a.flags |= PF.UNLINKED; }

// --------------------------------------------------------------- world
export class World {
  constructor(key, name) {
    this.key = key; this.name = name; this.blurb = ''; this.why = '';
    this.prims = []; this.mats = []; this.portals = []; this.lights = [];
    this.spawn = { p: [0, 1.6, 0], yaw: 0, s: 1 };
    this.sky = { top: [0.22, 0.38, 0.62], hor: [0.72, 0.78, 0.84], sun: [0.4, 0.8, 0.3], sunI: 0, sunCol: [1, 0.95, 0.85] };
    this.fog = { col: [0.06, 0.07, 0.09], density: 0.015 };
    this.ambient = 0.22;
    this.gravity = 'world';           // 'world' re-levels after a portal, 'portal' keeps the turned up
    this._matKey = new Map();
  }
  // pattern: 0 plain, 1 grid, 2 checker, 3 stripes, 4 tiles
  mat(color, pattern = 1, { emit = 0, gloss = 0, cell = 1 } = {}) {
    const k = color.map(v => v.toFixed(3)).join(',') + '|' + pattern + '|' + emit + '|' + gloss + '|' + cell;
    if (this._matKey.has(k)) return this._matKey.get(k);
    this.mats.push({ color: color.slice(), pattern, emit, gloss, cell });
    this._matKey.set(k, this.mats.length - 1);
    return this.mats.length - 1;
  }
  addPrim(p) { p.id = this.prims.length; this.prims.push(p); return p; }
  addPortal(p) {
    p.id = this.portals.length;
    p.M = I4(); p.s = 1; p.dest = -1; p.twist = 0;
    p.flags = (p.flags || 0) | PF.UNLINKED;
    if (p.host == null) p.host = -1;
    if (!p.tint) p.tint = [1, 1, 1];
    this.portals.push(p); return p;
  }
}

// --------------------------------------------------------------- space builder
// local frame: p_world = origin + scale * p_local (no rotation: rooms turn through portals)
export function space(world, origin = [0, 0, 0], scale = 1) {
  const W = (p) => add(origin, mulv(p, scale));
  const S = {
    world, origin, scale,
    at: W,
    box(c, h, mat, rot = null, extra = {}) {
      return world.addPrim(Object.assign({ kind: 0, c: W(c), h: mulv(h, scale), rot: rot ? rot.slice() : I3(), mat, ps: scale }, extra));
    },
    // box from min/max corners (axis aligned)
    slab(min, max, mat, extra) {
      return S.box([(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
        [Math.abs(max[0] - min[0]) / 2, Math.abs(max[1] - min[1]) / 2, Math.abs(max[2] - min[2]) / 2], mat, null, extra);
    },
    sphere(c, r, mat, extra = {}) {
      return world.addPrim(Object.assign({ kind: 1, c: W(c), h: [r * scale, r * scale, r * scale], rot: I3(), mat, ps: scale }, extra));
    },
    light(p, color, range) { world.lights.push({ p: W(p), color: color.slice(), range: range * scale }); },
    // n = front normal (unit axis), up default +y
    portal(c, n, w, h, opts = {}) {
      const up = opts.up || [0, 1, 0];
      const u = norm(sub(up, mulv(n, dot(up, n))));
      const r = cross(u, n);
      return world.addPortal(Object.assign({ c: W(c), r, u, n: n.slice(), hw: w / 2 * scale, hh: h / 2 * scale }, opts, { up: undefined }));
    },
    spawnAt(p, yaw = 0) { world.spawn = { p: W(p), yaw, s: scale }; },
    // ------------------------------------------------------------- rooms
    // min/max: inner corners (floor top at min[1]). doors: [{ wall: 'n'|'s'|'e'|'w', at, w, h, y0 }]
    // returns { doors: [portal...] } portals sit on the inner wall plane, front facing in.
    room(min, max, o = {}) {
      const t = o.t || 0.4, M = o.mats;
      const doors = o.doors || [];
      const out = { doors: [], min, max };
      if (!o.noFloor) S.slab([min[0] - t, min[1] - t, min[2] - t], [max[0] + t, min[1], max[2] + t], M.floor);
      if (!o.noCeil) S.slab([min[0] - t, max[1], min[2] - t], [max[0] + t, max[1] + t, max[2] + t], M.ceil);
      const walls = {
        n: { axis: 0, a0: min[0] - t, a1: max[0] + t, lo: [max[2], max[2] + t], nrm: [0, 0, -1], k: 2, at: max[2] },
        s: { axis: 0, a0: min[0] - t, a1: max[0] + t, lo: [min[2] - t, min[2]], nrm: [0, 0, 1], k: 2, at: min[2] },
        e: { axis: 2, a0: min[2], a1: max[2], lo: [max[0], max[0] + t], nrm: [-1, 0, 0], k: 0, at: max[0] },
        w: { axis: 2, a0: min[2], a1: max[2], lo: [min[0] - t, min[0]], nrm: [1, 0, 0], k: 0, at: min[0] },
      };
      for (const key of 'nsew') {
        if (o.open && o.open.includes(key)) continue;
        const wl = walls[key], ds = doors.filter(d => d.wall === key).sort((a, b) => a.at - b.at);
        const piece = (a0, a1, y0, y1) => {
          if (a1 - a0 < 1e-4 || y1 - y0 < 1e-4) return;
          const mn = [0, y0, 0], mx = [0, y1, 0];
          mn[wl.axis] = a0; mx[wl.axis] = a1; mn[wl.k] = wl.lo[0]; mx[wl.k] = wl.lo[1];
          S.slab(mn, mx, M.wall);
        };
        let cur = wl.a0;
        for (const d of ds) {
          const y0 = min[1] + (d.y0 || 0);
          piece(cur, d.at - d.w / 2, min[1], max[1]);
          piece(d.at - d.w / 2, d.at + d.w / 2, y0 + d.h, max[1]);
          piece(d.at - d.w / 2, d.at + d.w / 2, min[1], y0);
          cur = d.at + d.w / 2;
          const c = [0, y0 + d.h / 2, 0]; c[wl.axis] = d.at; c[wl.k] = wl.at;
          if (M.trim) {         // a thin frame that stands proud of the wall
            const f = 0.12, p = 0.06, ins = wl.nrm.map(v => v * p);
            const jam = (a, b, y1, y2) => { const mn = [0, y1, 0], mx = [0, y2, 0]; mn[wl.axis] = a; mx[wl.axis] = b; mn[wl.k] = wl.at; mx[wl.k] = wl.at + ins[wl.k] * 2; S.slab(mn.map((v, i) => i === wl.k ? Math.min(v, mx[i]) : v), mx.map((v, i) => i === wl.k ? Math.max(v, mn[i]) : v), M.trim); };
            jam(d.at - d.w / 2 - f, d.at - d.w / 2, y0, y0 + d.h + f);
            jam(d.at + d.w / 2, d.at + d.w / 2 + f, y0, y0 + d.h + f);
            jam(d.at - d.w / 2 - f, d.at + d.w / 2 + f, y0 + d.h, y0 + d.h + f);
          }
          const port = d.portal === false ? null : S.portal(c, wl.nrm, d.w, d.h, d.opts || {});
          d.p = port; out.doors.push(port);
        }
        piece(cur, wl.a1, min[1], max[1]);
      }
      return out;
    },
  };
  return S;
}

// --------------------------------------------------------------- GPU packing (layouts match trace.wgsl)
export const FLOATS_PRIM = 20;   // c+kind, h+mat, r0+ps, r1+flags, r2+pad
export const FLOATS_MAT = 8;     // color+pattern, emit, gloss, cell, pad
export const FLOATS_PORTAL = 36; // c+hw, r+hh, u+s, n+flags, m0..m3, tint+pad
export const FLOATS_LIGHT = 8;   // p+range, color+pad
export const PRIM_AVATAR = 1, PRIM_NOSHADOW = 2;

export function packPrims(prims, out = null) {
  const n = Math.max(1, prims.length), a = out && out.length >= n * FLOATS_PRIM ? out : new Float32Array(n * FLOATS_PRIM);
  prims.forEach((p, i) => {
    const o = i * FLOATS_PRIM, R = p.rot;
    a.set([p.c[0], p.c[1], p.c[2], p.kind, p.h[0], p.h[1], p.h[2], p.mat,
      R[0], R[1], R[2], p.ps || 1, R[3], R[4], R[5], p.pflags || 0, R[6], R[7], R[8], 0], o);
  });
  return a;
}
export function packMats(mats) {
  const a = new Float32Array(Math.max(1, mats.length) * FLOATS_MAT);
  mats.forEach((m, i) => a.set([m.color[0], m.color[1], m.color[2], m.pattern, m.emit, m.gloss, m.cell, 0], i * FLOATS_MAT));
  return a;
}
export function packPortals(portals) {
  const a = new Float32Array(Math.max(1, portals.length) * FLOATS_PORTAL);
  portals.forEach((p, i) => {
    a.set([p.c[0], p.c[1], p.c[2], p.hw, p.r[0], p.r[1], p.r[2], p.hh, p.u[0], p.u[1], p.u[2], p.s,
      p.n[0], p.n[1], p.n[2], p.flags, ...p.M, p.tint[0], p.tint[1], p.tint[2], p.off ? 1 : 0], i * FLOATS_PORTAL);
  });
  return a;
}
export function packLights(lights) {
  const a = new Float32Array(Math.max(1, lights.length) * FLOATS_LIGHT);
  lights.forEach((l, i) => a.set([l.p[0], l.p[1], l.p[2], l.range, l.color[0], l.color[1], l.color[2], 0], i * FLOATS_LIGHT));
  return a;
}

// --------------------------------------------------------------- slots (ray culling)
// slotTable(prims) groups the static prims into islands whose boxes do not
// overlap. The shader tests an island's prims only if the ray enters the
// island box before its best hit so far. This is exact, not an approximation.
// Ghost prims (size 0) go in no island. Returns { slots: Float32Array (8
// floats each: min.xyz, start, max.xyz, count), order: prim ids in island
// order (ghosts last), n }. The renderer packs a GPU copy of the statics in
// that order, so each island is one contiguous range. GPU prim ids are not
// JS prim ids.
export const FLOATS_SLOT = 8;
export function primBounds(p) {
  if (p.kind === 1) return [sub(p.c, p.h), add(p.c, p.h)];
  const R = p.rot, e = [0, 1, 2].map(i => Math.abs(R[i]) * p.h[0] + Math.abs(R[3 + i]) * p.h[1] + Math.abs(R[6 + i]) * p.h[2]);
  return [sub(p.c, e), add(p.c, e)];
}
export function slotTable(prims, margin = 0.05) {
  const live = [], bb = [];
  prims.forEach((p, i) => { if (!p.ghost && (p.h[0] > 0 || p.h[1] > 0 || p.h[2] > 0)) { live.push(i); bb.push(primBounds(p)); } });
  // islands: start one per prim, merge any two whose boxes (plus margin) overlap, until stable
  let isl = live.map((id, k) => ({ ids: [id], lo: bb[k][0].map(v => v - margin), hi: bb[k][1].map(v => v + margin) }));
  const touch = (a, b) => a.lo.every((v, i) => v <= b.hi[i]) && b.lo.every((v, i) => v <= a.hi[i]);
  for (let again = true; again;) {
    again = false;
    isl.sort((a, b) => a.lo[0] - b.lo[0]);
    const out = [];
    for (const s of isl) {
      let merged = false;
      for (const o of out) if (touch(o, s)) {
        o.ids.push(...s.ids); o.lo = o.lo.map((v, i) => Math.min(v, s.lo[i])); o.hi = o.hi.map((v, i) => Math.max(v, s.hi[i]));
        merged = again = true; break;
      }
      if (!merged) out.push(s);
    }
    isl = out;
  }
  const slots = new Float32Array(Math.max(1, isl.length) * FLOATS_SLOT), order = [];
  isl.forEach((s, k) => {
    s.ids.sort((a, b) => a - b);
    slots.set([...s.lo, order.length, ...s.hi, s.ids.length], k * FLOATS_SLOT);
    order.push(...s.ids);
  });
  const inIsland = new Set(order);
  prims.forEach((p, i) => { if (!inIsland.has(i)) order.push(i); });
  return { slots, order, n: isl.length };
}
