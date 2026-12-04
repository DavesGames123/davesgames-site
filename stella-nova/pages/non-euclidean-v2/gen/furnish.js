// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  gen/furnish.js - room furnishers, plants, vines
// ----------------------------------------------------------------------------
//  A furnisher fills one room shell. ctx = { W, S (space at the room slot),
//  r (rng), M (theme mats), room { w, d, h, hm, open }, zones (boxes that must
//  stay clear: door paths, huts, trapdoor shafts), lamp(p) }. Room inner
//  space: x in [-w/2, w/2], z in [-d/2, d/2], floor y = 0.
//  ctx.free(lo, hi) is true if a box hits no zone and nothing placed with
//  ctx.take; furnishers test, then take, then add prims.
//  SPEC gives each furnisher its room sizes, whether it is open to the sky,
//  and the walls it keeps for itself (the stairwell keeps n and e).
//  plant() grows an L-system bush or tree of capsules and spheres; vines()
//  grows a DLA cluster (lib/dla-engine.js) in a wall plane as capsules.
//
//  grep -n targets: export const SPEC  export const FURNISH  export function plant
//    export function vines  function capsule  colonnade(  library(  stairwell(
//    baths(  greenhouse(  courtyard(  gallery(  rooftop(
// ============================================================================
import { add, sub, mulv, norm, len, cross, rotY, rotBetween, axisAngle, m3v, I3 } from '../../non-euclidean/world.js';
import { createModel } from '../../../lib/dla-engine.js';
import { KIND } from '../engine/prims.js';

export const SPEC = {
  library:    { w: [8, 14], d: [8, 16], h: [4.5, 7], open: false, keep: '' },
  colonnade:  { w: [9, 14], d: [16, 26], h: [6, 9], open: false, keep: '' },
  stairwell:  { w: [9, 12], d: [11, 15], h: [6.2, 8], open: false, keep: 'ne' },
  baths:      { w: [10, 16], d: [12, 18], h: [5, 7.5], open: false, keep: '' },
  greenhouse: { w: [10, 14], d: [12, 18], h: [5, 7], open: true, keep: '' },
  courtyard:  { w: [12, 18], d: [12, 18], h: [4, 6], open: true, keep: '' },
  gallery:    { w: [9, 14], d: [12, 20], h: [5, 7], open: false, keep: '' },
  rooftop:    { w: [14, 20], d: [14, 20], h: [4.5, 6.5], open: true, keep: '' },
};

// ---------------------------------------------------------------- prim helpers
const box = (S, c, h, mat, rot = null, extra) => S.box(c, h, mat, rot, extra);
export function capsule(S, a, b, rad, mat, extra = {}) {
  const v = sub(b, a), L = len(v);
  if (L < 1e-4) return null;
  return S.world.addPrim(Object.assign({ kind: KIND.CAPSULE, c: S.at(mulv(add(a, b), 0.5)), h: [rad, L / 2, rad].map(x => x * S.scale),
    rot: rotBetween([0, 1, 0], mulv(v, 1 / L)), mat, ps: S.scale }, extra));
}
export const cylinder = (S, c, r, hh, mat, extra = {}) => S.world.addPrim(Object.assign({ kind: KIND.CYLINDER, c: S.at(c), h: [r, hh, r].map(x => x * S.scale), rot: I3(), mat, ps: S.scale }, extra));
export const wedge = (S, c, h, mat, rot) => S.world.addPrim({ kind: KIND.WEDGE, c: S.at(c), h: h.map(x => x * S.scale), rot, mat, ps: S.scale });
const sphere = (S, c, r, mat, extra) => S.sphere(c, r, mat, extra);

// ---------------------------------------------------------------- plants (an L-system of capsules)
// axiom F, rule F -> F[+F][-F][&F]: each branch spawns 2-3 shorter ones
export function plant(ctx, base, height, depth = 3) {
  const { S, r, M } = ctx;
  let n = 0;
  const grow = (p, dir, L, rad, k) => {
    const q = add(p, mulv(dir, L));
    capsule(S, p, q, rad, k === depth ? M.bark : M.bark, { deco: true }); n++;
    if (k === 0) { sphere(S, q, Math.max(0.12, L * 0.55), M.leaf, { pflags: 2, deco: true }); n++; return; }
    const kids = r() < 0.5 ? 2 : 3, side = norm(cross(dir, Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    for (let i = 0; i < kids; i++) {
      const spin = axisAngle(dir, (i / kids) * Math.PI * 2 + r() * 0.8);
      const tilt = axisAngle(m3v(spin, side), 0.45 + r() * 0.35);
      grow(q, norm(add(m3v(tilt, dir), [0, 0.25, 0])), L * (0.62 + r() * 0.12), rad * 0.62, k - 1);
    }
  };
  grow(base, [0, 1, 0], height * 0.38, Math.max(0.03, height * 0.035), depth);
  return n;
}

// ---------------------------------------------------------------- vines (DLA in a wall plane)
// o: base point on the wall face, t: along the wall, u: up, nrm: out of the wall
export function vines(ctx, o, t, u, nrm, count = 90, scale = 0.09, maxUp = 3) {
  const { S, r, M } = ctx;
  const m = createModel({ dim: 2, seed: (r() * 1e9) | 0 });
  m.add([0, 0, 0]);
  m.grow(count);
  const P = i => [m.pos[i * 3] * scale, m.pos[i * 3 + 1] * scale];
  let n = 0;
  const at = ([x, y]) => add(add(add(o, mulv(t, x)), mulv(u, Math.abs(y) * 0.9 + 0.02)), mulv(nrm, 0.06));
  for (let i = 1; i < m.count; i++) {
    const a = P(i), b = P(m.parent[i]);
    if (Math.abs(a[1]) > maxUp || Math.abs(a[0]) > 2.2) continue;
    if (capsule(S, at(b), at(a), 0.025, M.vine, { pflags: 2, deco: true })) n++;
  }
  return n;
}

// ---------------------------------------------------------------- furnishers
function columns(ctx, xs, z0, z1, n, rad) {
  const { S, M, room } = ctx;
  let made = 0;
  for (let i = 0; i < n; i++) {
    const z = z0 + (z1 - z0) * (i + 0.5) / n;
    for (const x of xs) {
      if (!ctx.free([x - 0.6, 0, z - 0.6], [x + 0.6, room.h, z + 0.6])) continue;
      ctx.take([x - 0.6, 0, z - 0.6], [x + 0.6, room.h, z + 0.6]);
      box(S, [x, 0.15, z], [rad + 0.18, 0.15, rad + 0.18], M.stone);
      cylinder(S, [x, room.h / 2, z], rad, room.h / 2 - 0.3 - 0.001, M.stone);
      box(S, [x, room.h - 0.15, z], [rad + 0.14, 0.15, rad + 0.14], M.stone);
      made++;
    }
  }
  return made;
}

// c: a point on the wall face at floor level; along: unit vector along the wall; out: into the room.
// The back stands 12 mm off the wall. Books are blocks of pattern-5 material (one stripe per spine),
// so a full shelf costs about three prims per board. ctx.bookP is the chance that a board holds books.
export function shelfUnit(ctx, c, along, out, width, height) {
  const { S, M, r } = ctx;
  const rot = rotY(-Math.atan2(along[2], along[0]));
  const depth = 0.38, o0 = 0.012;
  const P = (x, y, z) => add(c, add(add(mulv(along, x), [0, y, 0]), mulv(out, o0 + z)));
  let n = 0;
  S.box(P(0, height / 2 - 0.008, 0.02), [width / 2 - 0.03, height / 2 - 0.012, 0.015], M.wood, rot); n++;
  for (const s of [-1, 1]) { S.box(P(s * (width / 2 - 0.02), height / 2, depth / 2), [0.02, height / 2, depth / 2], M.wood, rot); n++; }
  const levels = Math.max(3, Math.floor(height / 0.4)), gap = (height - 0.08) / levels;
  for (let k = 0; k < levels; k++) {
    const y = 0.05 + k * gap;
    S.box(P(0, y + 0.0125, 0.2), [width / 2 - 0.035, 0.0125, 0.16], M.wood, rot); n++;
    if (r() >= (ctx.bookP == null ? 1 : ctx.bookP)) continue;
    let x = -width / 2 + 0.05 + r() * 0.08;
    while (x < width / 2 - 0.15) {
      const bw = Math.min(r.range(0.16, 0.48), width / 2 - 0.05 - x), bh = Math.min(gap - 0.07, r.range(0.19, 0.3)), bd = r.range(0.17, 0.25);
      if (bw < 0.08) break;
      S.box(P(x + bw / 2, y + 0.028 + bh / 2, depth - 0.04 - bd / 2), [bw / 2, bh / 2, bd / 2], r.pick(M.books), rot); n++;
      x += bw + (r() < 0.3 ? r.range(0.03, 0.12) : 0.006);
    }
  }
  return n;
}

function table(ctx, c, w, d, h = 0.78) {
  const { S, M } = ctx;
  S.box([c[0], h - 0.03, c[2]], [w / 2, 0.03, d / 2], M.wood);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) S.box([c[0] + sx * (w / 2 - 0.08), (h - 0.06) / 2, c[2] + sz * (d / 2 - 0.08)], [0.04, (h - 0.06) / 2, 0.04], M.wood);
}

const FURNISH = {
  colonnade(ctx) {
    const { room } = ctx;
    const n = Math.max(3, Math.round(room.d / 4));
    columns(ctx, [-room.w * 0.28, room.w * 0.28], -room.d / 2 + 1, room.d / 2 - 1, n, 0.32);
    for (let i = 0; i < 3; i++) ctx.lamp([0, room.h - 0.6, -room.d / 2 + room.d * (i + 0.5) / 3]);
    // a long low basin or bench down the middle
    if (ctx.free([-0.6, 0, -room.d * 0.2], [0.6, 1, room.d * 0.2])) { ctx.take([-0.6, 0, -room.d * 0.2], [0.6, 1, room.d * 0.2]); ctx.S.box([0, 0.25, 0], [0.5, 0.25, room.d * 0.18], ctx.M.stone); }
  },
  library(ctx) {
    const { room, r } = ctx;
    // shelves along all four walls, broken where a zone is; p(s) is the wall face point at along position s
    const H = Math.min(room.h - 0.6, 3.2);
    const walls = [
      { p: s => [s, 0, room.d / 2], along: [1, 0, 0], out: [0, 0, -1], L: room.w },
      { p: s => [s, 0, -room.d / 2], along: [-1, 0, 0], out: [0, 0, 1], L: room.w },
      { p: s => [room.w / 2, 0, s], along: [0, 0, -1], out: [-1, 0, 0], L: room.d },
      { p: s => [-room.w / 2, 0, s], along: [0, 0, 1], out: [1, 0, 0], L: room.d },
    ];
    // claim the unit spots first, then size the books to the prim budget: ctx.cap prims at most,
    // a unit costs 3 + levels x (1 board + about 3 book blocks)
    const unit = 1.2, levels = Math.max(3, Math.floor(H / 0.4)), spots = [];
    for (const wl of walls) {
      const n = Math.floor((wl.L - 1) / unit);
      for (let k = 0; k < n; k++) {
        const s = -((n - 1) * unit) / 2 + k * unit, c = wl.p(s);
        // the unit's footprint: half a unit each way along the wall (+2 cm), 0.45 m out from the wall
        const a = add(c, mulv(wl.along, -unit / 2 - 0.02)), b = add(add(c, mulv(wl.along, unit / 2 + 0.02)), mulv(wl.out, 0.45));
        const lo = [Math.min(a[0], b[0]), 0, Math.min(a[2], b[2])], hi = [Math.max(a[0], b[0]), H, Math.max(a[2], b[2])];
        if (!ctx.free(lo, hi)) continue;
        ctx.take(lo, hi);
        spots.push([c, wl]);
      }
    }
    ctx.bookP = ctx.cap == null ? 1 : Math.max(0, Math.min(1, (ctx.cap / Math.max(1, spots.length) - 3 - levels) / (levels * 3)));
    for (const [c, wl] of spots) shelfUnit(ctx, c, wl.along, wl.out, unit - 0.04, H);
    // reading tables
    for (let k = 0; k < 2; k++) {
      const c = [r.range(-room.w / 4, room.w / 4), 0, (k ? 1 : -1) * room.d / 5];
      if (!ctx.free([c[0] - 1.2, 0, c[2] - 0.8], [c[0] + 1.2, 1.2, c[2] + 0.8])) continue;
      ctx.take([c[0] - 1.2, 0, c[2] - 0.8], [c[0] + 1.2, 1.2, c[2] + 0.8]);
      table(ctx, c, 1.8, 0.9);
    }
    ctx.lamp([0, room.h - 0.5, -room.d / 4]); ctx.lamp([0, room.h - 0.5, room.d / 4]);
  },
  stairwell(ctx) {
    const { S, M, room } = ctx;
    const hm = room.hm, depth = 3.2, zEdge = room.d / 2 - depth;
    // the landing along the north wall
    S.slab([-room.w / 2, hm - 0.3, zEdge], [room.w / 2, hm, room.d / 2], M.floor);
    // a ramp up the east side: full height at its north end
    const L = hm / Math.tan(0.47), rw = 2.0;
    const x = room.w / 2 - rw / 2 - 0.05;
    wedge(S, [x, hm / 2, zEdge - L / 2 - 0.002], [rw / 2, hm / 2, L / 2], M.stone, rotY(Math.PI));
    ctx.take([room.w / 2 - rw - 0.6, 0, zEdge - L - 1.5], [room.w / 2, room.h, room.d / 2]);
    ctx.take([-room.w / 2, 0, zEdge - 0.6], [room.w / 2, room.h, room.d / 2]);
    ctx.reach = [[x, Math.max(-room.d / 2 + 0.6, zEdge - L - 0.8)]];
    // a rail on the landing edge, open over the ramp
    for (let px = -room.w / 2 + 0.3; px < room.w / 2 - rw - 0.4; px += 0.9) S.box([px, hm + 0.5, zEdge + 0.06], [0.03, 0.5, 0.03], M.metal);
    S.slab([-room.w / 2 + 0.25, hm + 1.0, zEdge + 0.02], [room.w / 2 - rw - 0.35, hm + 1.06, zEdge + 0.1], M.metal);
    // supports under the landing
    for (let px = -room.w / 2 + 1.5; px < room.w / 2 - rw - 0.5; px += 3) {
      if (ctx.free([px - 0.4, 0, zEdge - 0.4], [px + 0.4, hm, zEdge + 0.6])) cylinder(S, [px, (hm - 0.3) / 2, zEdge + 0.3], 0.18, (hm - 0.3) / 2 - 0.001, M.metal);
    }
    ctx.lamp([0, room.h - 0.5, 0]); ctx.lamp([0, room.h - 0.5, zEdge + depth / 2]);
  },
  baths(ctx) {
    const { S, M, room, r } = ctx;
    const rimH = 0.5;
    // the pool: the largest size and place (from a short list) that keeps out of the door zones
    let pool = null;
    for (const f of [1, 0.82, 0.66, 0.52]) {
      for (const [fx, fz] of [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12], [0.12, 0.12], [-0.12, -0.12]]) {
        const pw = room.w * 0.36 * f, pd = room.d * 0.3 * f, ox = room.w * fx, oz = room.d * fz;
        if (ctx.free([ox - pw - 0.8, 0, oz - pd - 0.8], [ox + pw + 0.8, 1, oz + pd + 0.8])) { pool = { pw, pd, ox, oz }; break; }
      }
      if (pool) break;
    }
    if (pool) {
      const { pw, pd, ox, oz } = pool, T = (x, y, z) => [x + ox, y, z + oz];
      ctx.take(T(-pw - 0.8, 0, -pd - 0.8), T(pw + 0.8, 1, pd + 0.8));
      // rim: four low walls, water inside a little below the rim top
      S.slab(T(-pw - 0.3, 0, -pd - 0.3), T(pw + 0.3, rimH, -pd), M.trim);
      S.slab(T(-pw - 0.3, 0, pd), T(pw + 0.3, rimH, pd + 0.3), M.trim);
      S.slab(T(-pw - 0.3, 0, -pd + 0.001), T(-pw, rimH, pd - 0.001), M.trim);
      S.slab(T(pw, 0, -pd + 0.001), T(pw + 0.3, rimH, pd - 0.001), M.trim);
      S.slab(T(-pw + 0.001, 0, -pd + 0.001), T(pw - 0.001, rimH - 0.12, pd - 0.001), M.water);
      // coral in one corner (a DLA cluster grown in 3D, as capsules)
      const m = createModel({ dim: 3, seed: (r() * 1e9) | 0 });
      m.add([0, 0, 0]); m.grow(70);
      const base = T(-pw + 0.8, rimH - 0.12, -pd + 0.8), sc = 0.06;
      for (let i = 1; i < m.count; i++) {
        const a = [m.pos[i * 3] * sc, Math.abs(m.pos[i * 3 + 1]) * sc, m.pos[i * 3 + 2] * sc];
        const b = [m.pos[m.parent[i] * 3] * sc, Math.abs(m.pos[m.parent[i] * 3 + 1]) * sc, m.pos[m.parent[i] * 3 + 2] * sc];
        if (Math.abs(a[0]) > 0.7 || Math.abs(a[2]) > 0.7) continue;
        capsule(S, add(base, b), add(base, a), 0.03, M.accent, { pflags: 2, deco: true });
      }
      // a fountain in the middle
      cylinder(S, T(0, (rimH - 0.12) / 2 + 0.3, 0), 0.25, (rimH - 0.12) / 2 + 0.3 - 0.001, M.stone);
      sphere(S, T(0, rimH + 0.75, 0), 0.32, M.stone);
    }
    columns(ctx, [-room.w / 2 + 1.2, room.w / 2 - 1.2], -room.d / 2 + 1.5, room.d / 2 - 1.5, Math.max(2, Math.round(room.d / 5)), 0.28);
    ctx.lamp([0, room.h - 0.6, -room.d / 4]); ctx.lamp([0, room.h - 0.6, room.d / 4]);
  },
  greenhouse(ctx) {
    const { S, M, room, r } = ctx;
    // a lattice of beams overhead (the roof is open: sun and sky show through)
    for (let x = -room.w / 2 + 1.5; x < room.w / 2 - 0.5; x += 1.5) S.slab([x - 0.05, room.h - 0.25, -room.d / 2 + 0.002], [x + 0.05, room.h - 0.1, room.d / 2 - 0.002], M.metal);
    for (let z = -room.d / 2 + 2; z < room.d / 2 - 0.5; z += 2) S.slab([-room.w / 2 + 0.002, room.h - 0.4, z - 0.04], [room.w / 2 - 0.002, room.h - 0.3, z + 0.04], M.metal);
    // planter rows with plants
    for (const x of [-room.w / 4, room.w / 4]) {
      for (let z = -room.d / 2 + 2; z < room.d / 2 - 2; z += 2.6) {
        const lo = [x - 0.9, 0, z - 0.9], hi = [x + 0.9, 3, z + 0.9];
        if (!ctx.free(lo, hi)) continue;
        ctx.take(lo, hi);
        S.box([x, 0.3, z], [0.7, 0.3, 0.7], M.trim);
        S.box([x, 0.58, z], [0.6, 0.03, 0.6], M.soil);
        plant(ctx, [x, 0.61, z], r.range(1.2, 2.4), r() < 0.5 ? 2 : 3);
      }
    }
    ctx.lamp([0, room.h - 1, 0]);
  },
  courtyard(ctx) {
    const { S, M, room, r } = ctx;
    // a tree in the middle on a raised bed
    if (ctx.free([-1.6, 0, -1.6], [1.6, 6, 1.6])) {
      ctx.take([-1.6, 0, -1.6], [1.6, 6, 1.6]);
      S.slab([-1.3, 0, -1.3], [1.3, 0.45, 1.3], M.stone);
      S.slab([-1.1, 0.45, -1.1], [1.1, 0.5, 1.1], M.soil);
      plant(ctx, [0, 0.5, 0], r.range(3.5, 5), 4);
    }
    // benches
    for (const [x, z, a] of [[0, -room.d / 3, 0], [0, room.d / 3, 0], [-room.w / 3, 0, Math.PI / 2], [room.w / 3, 0, Math.PI / 2]]) {
      const ex = a ? [0.4, 0.6, 1.2] : [1.2, 0.6, 0.4];
      if (!ctx.free([x - ex[0], 0, z - ex[2]], [x + ex[0], 1, z + ex[2]])) continue;
      ctx.take([x - ex[0], 0, z - ex[2]], [x + ex[0], 1, z + ex[2]]);
      S.box([x, 0.42, z], [ex[0] * 0.85, 0.04, ex[2] * 0.85].map((v, i) => (i === 1 ? v : Math.max(v, 0.2))), M.wood);
      S.box([x, 0.2, z], a ? [0.15, 0.2, 0.9] : [0.9, 0.2, 0.15], M.stone);
    }
    // ivy on two walls, away from doors
    let v = 0;
    for (const [o, t, nrm] of [[[-room.w / 2, 0, r.range(-room.d / 4, room.d / 4)], [0, 0, 1], [1, 0, 0]], [[room.w / 2, 0, r.range(-room.d / 4, room.d / 4)], [0, 0, -1], [-1, 0, 0]]]) {
      const lo = [Math.min(o[0], o[0] + nrm[0]) - 0.1, 0, o[2] - 2.4], hi = [Math.max(o[0], o[0] + nrm[0]) + 0.1, 3.4, o[2] + 2.4];
      if (!ctx.free(lo, hi)) continue;
      ctx.take(lo, hi);
      v += vines(ctx, o, t, [0, 1, 0], nrm, 110, 0.09, Math.min(3.2, room.h - 0.3));
    }
    ctx.lamp([room.w / 4, 3, room.d / 4]);
  },
  gallery(ctx) {
    const { S, M, room, r } = ctx;
    const nx = room.w > 11 ? 3 : 2, nz = Math.max(2, Math.round(room.d / 3.6));
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      const x = (i - (nx - 1) / 2) * room.w * (nx === 3 ? 0.3 : 0.45), z = -room.d / 2 + room.d * (k + 0.5) / nz;
      const lo = [x - 0.9, 0, z - 0.9], hi = [x + 0.9, 3.4, z + 0.9];
      if (!ctx.free(lo, hi)) continue;
      ctx.take(lo, hi);
      S.box([x, 0.5, z], [0.45, 0.5, 0.45], M.stone);
      // a sculpture from the five kinds
      const y = 1.0, pick = r.int(0, 3);
      if (pick === 0) { sphere(S, [x, y + 0.45, z], 0.4, M.accent); }
      else if (pick === 1) { capsule(S, [x - 0.2, y + 0.25, z], [x + 0.2, y + 1.3, z + 0.1], 0.18, M.metal); }
      else if (pick === 2) { cylinder(S, [x, y + 0.6, z], 0.12, 0.6, M.metal); sphere(S, [x, y + 1.4, z], 0.22, M.accent); }
      else { wedge(S, [x, y + 0.35, z], [0.3, 0.35, 0.4], M.accent, rotY(r() * 6.28)); }
    }
    if (ctx.free([-1, 0, -0.5], [1, 1, 0.5])) { ctx.take([-1, 0, -0.5], [1, 1, 0.5]); S.box([0, 0.22, 0], [0.9, 0.22, 0.3], M.wood); }
    for (let k = 0; k < Math.min(nz, 4); k++) ctx.lamp([0, room.h - 0.5, -room.d / 2 + room.d * (k + 0.5) / nz]);
  },
  rooftop(ctx) {
    const { S, M, room, r } = ctx;
    // little houses with gable roofs (two wedges back to back) and chimneys
    const want = 3 + Math.floor(room.w * room.d / 70);
    for (let k = 0, got = 0; k < 24 && got < want; k++) {
      const hw = r.range(1.4, 2.2), hd = r.range(1.4, 2.4), hh = r.range(1.0, 1.8), rh = r.range(0.7, 1.2);
      const x = r.range(-room.w / 2 + hw + 1, room.w / 2 - hw - 1), z = r.range(-room.d / 2 + hd + 1, room.d / 2 - hd - 1);
      const lo = [x - hw - 0.5, 0, z - hd - 0.5], hi = [x + hw + 0.5, hh + rh + 1.2, z + hd + 0.5];
      if (!ctx.free(lo, hi)) continue;
      ctx.take(lo, hi); got++;
      S.box([x, hh / 2, z], [hw, hh / 2, hd], M.stone);
      // each wedge: full height at its local -z; rotY(-pi/2) and rotY(pi/2) turn the high ends to meet on the ridge
      wedge(S, [x - hw / 2, hh + rh / 2, z], [hd + 0.1, rh / 2, hw / 2 + 0.1], M.alt, rotY(-Math.PI / 2));
      wedge(S, [x + hw / 2, hh + rh / 2, z], [hd + 0.08, rh / 2, hw / 2 + 0.1], M.alt, rotY(Math.PI / 2));
      if (r() < 0.7) S.box([x + hw * 0.4, hh + rh + 0.3, z + hd * 0.3], [0.18, 0.6, 0.18], M.stone);
    }
    // a water tank on legs
    for (const [sx, sz] of r.shuffle([[1, -1], [-1, -1], [1, 1], [-1, 1]])) {
      const tx = sx * (room.w / 2 - 2.5), tz = sz * (room.d / 2 - 2.5);
      if (!ctx.free([tx - 1.3, 0, tz - 1.3], [tx + 1.3, 4, tz + 1.3])) continue;
      ctx.take([tx - 1.3, 0, tz - 1.3], [tx + 1.3, 4, tz + 1.3]);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) S.box([tx + sx * 0.7, 0.8, tz + sz * 0.7], [0.06, 0.8, 0.06], M.metal);
      cylinder(S, [tx, 2.3, tz], 1.0, 0.7, M.metal);
      break;
    }
    ctx.lamp([0, 2.6, 0]);
  },
};
export { FURNISH };
