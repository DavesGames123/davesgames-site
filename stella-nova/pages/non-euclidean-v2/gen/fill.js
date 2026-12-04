// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  gen/fill.js - the fill pass after each furnisher
// ----------------------------------------------------------------------------
//  A furnisher places the room's main feature. fillRoom(ctx, budget) then
//  dresses what is left, in four steps, inside a prim budget:
//    1 trim      skirting, dado rail (some themes), cornice (closed rooms),
//                all set 1 cm into the wall, floor or ceiling so that no
//                face lies in a shell plane
//    2 pilasters every ~3 m along the free wall runs (piers through the
//                wall top in open rooms); they split each run into bays
//    3 pieces    theme wall pieces packed into the bays (shelves, cabinets,
//                benches, planters, lockers, crates and so on), then sconces
//    4 clusters  theme floor groups on a jittered grid, kept out of aisles
//                (two L paths from each door, hut or hole to the room centre)
//  After step 4, reachable() floods a 0.3 m grid with the walker's capsule
//  test. If a door, hut, hole or ramp foot that was reachable before the
//  fill is cut off, the clusters are taken out (prims cut back), and then
//  the wall pieces. Returns counts { trim, pilasters, pieces, clusters,
//  rollback, walkIns (room-local x, z), cutBefore (walk-ins already cut off
//  by the furnisher) } for meta.rooms[i].stats.fill.
//
//  grep -n targets: export function fillRoom  export function reachable
//    const FILL  function wallFrames  function runs  function aisles
//    const PIECE  const CLUSTER
// ============================================================================
import { add, mulv, rotY } from '../../non-euclidean/world.js';
import { primBounds } from '../engine/prims.js';
import { COLLIDE } from '../engine/collide.js';
import { plant, shelfUnit, capsule, cylinder, wedge } from './furnish.js';

// ---------------------------------------------------------------- theme tables
// pieces: wall piece weights; clusters: floor group weights; dado: a rail at 0.95 m; wainscot: the mat key of a
// panel band from the floor to the dado (closed rooms)
export const FILL = {
  monastery: { dado: true, wainscot: 'wood', pieces: { shelf: 3, cabinet: 2, chest: 1.5, bench: 1.5 }, clusters: { study: 3, lectern: 2, candles: 1.5, chests: 1 } },
  baths: { dado: true, wainscot: 'trim', pieces: { planter: 3, bench: 2, amphorae: 2, cabinet: 1 }, clusters: { palm: 3, lounger: 2, basin: 1.5, amphorae: 1 } },
  brutalist: { dado: false, pieces: { lockers: 3, bench: 2, planter: 2, crates: 1 }, clusters: { blocks: 3, palm: 2, sculpture: 2, crates: 1 } },
  rooftops: { dado: false, pieces: { crates: 3, barrels: 3, planter: 2, bench: 1 }, clusters: { crates: 3, barrels: 2, vent: 2, chimney: 1.5, palm: 1 } },
};
const pick = (r, tbl) => {
  const ks = Object.keys(tbl), tot = ks.reduce((s, k) => s + tbl[k], 0);
  let x = r() * tot;
  for (const k of ks) { x -= tbl[k]; if (x <= 0) return k; }
  return ks[ks.length - 1];
};

// ---------------------------------------------------------------- wall frames
// F.p(s): the wall face point at floor level, s along the wall from its middle; F.out points into the room
function wallFrames(R) {
  return {
    n: { key: 'n', L: R.w, p: s => [s, 0, R.d / 2], along: [1, 0, 0], out: [0, 0, -1], ax: 0 },
    s: { key: 's', L: R.w, p: s => [s, 0, -R.d / 2], along: [1, 0, 0], out: [0, 0, 1], ax: 0 },
    e: { key: 'e', L: R.d, p: s => [R.w / 2, 0, s], along: [0, 0, 1], out: [-1, 0, 0], ax: 2 },
    w: { key: 'w', L: R.d, p: s => [-R.w / 2, 0, s], along: [0, 0, 1], out: [1, 0, 0], ax: 2 },
  };
}
// a box in wall terms: along [s0, s1], out [o0, o1] from the face, height [y0, y1] -> { lo, hi } room-local
function wbox(F, s0, s1, o0, o1, y0, y1) {
  const a = add(F.p(s0), mulv(F.out, o0)), b = add(F.p(s1), mulv(F.out, o1));
  return { lo: [Math.min(a[0], b[0]), y0, Math.min(a[2], b[2])], hi: [Math.max(a[0], b[0]), y1, Math.max(a[2], b[2])] };
}
const overlap = (a, b) => a.lo[0] < b.hi[0] && a.hi[0] > b.lo[0] && a.lo[1] < b.hi[1] && a.hi[1] > b.lo[1] && a.lo[2] < b.hi[2] && a.hi[2] > b.lo[2];
// free intervals of [a, b] along F after the zones (of the given kinds) that reach into the strip [0, depth] off the wall
function runs(F, zones, a, b, depth, kinds) {
  const strip = wbox(F, a, b, 0, depth, 0, 40), cut = [];
  for (const z of zones) if (kinds.includes(z.kind || 'take') && overlap(strip, z)) cut.push([z.lo[F.ax], z.hi[F.ax]]);
  cut.sort((u, v) => u[0] - v[0]);
  const out = [];
  let cur = a;
  for (const [u, v] of cut) { if (u > cur) out.push([cur, Math.min(u, b)]); cur = Math.max(cur, v); if (cur >= b) break; }
  if (cur < b) out.push([cur, b]);
  return out.filter(([u, v]) => v - u > 0.05);
}
// door openings with their jambs on one wall, as zones (trim stops at the jamb, not at the clear zone)
function jambZones(R, F) {
  return R.doors.map(d => {
    const f = F[d.wall], hw = d.w / 2 + 0.14, b = wbox(f, d.at - hw, d.at + hw, -1, 1, 0, 40);
    return { lo: b.lo, hi: b.hi, kind: 'door' };
  });
}

// ---------------------------------------------------------------- wall pieces
// each gets (ctx, F, s0, s1) for its span and builds prims 12 mm off the wall; d: depth off the wall, h: height
const slabW = (ctx, F, s0, s1, o0, o1, y0, y1, mat, extra) => { const b = wbox(F, s0, s1, o0, o1, y0, y1); return ctx.S.slab(b.lo, b.hi, mat, extra); };
const PIECE = {
  shelf: { w: [1.0, 1.3], d: 0.42, h: ctx => Math.min(ctx.room.h - 0.6, 2.6), make(ctx, F, s0, s1, H) {
    const keep = ctx.bookP; ctx.bookP = 0.85;
    shelfUnit(ctx, F.p((s0 + s1) / 2), F.along, F.out, s1 - s0, H);
    ctx.bookP = keep;
  } },
  cabinet: { w: [0.9, 1.8], d: 0.56, h: ctx => (ctx.r() < 0.4 ? Math.min(2.1, ctx.room.h - 0.8) : 0.95), make(ctx, F, s0, s1, H) {
    const { M, r, S } = ctx, m = (s0 + s1) / 2;
    slabW(ctx, F, s0 + 0.02, s1 - 0.02, 0.012, 0.5, 0.004, H - 0.04, M.wood);
    slabW(ctx, F, s0, s1, 0.012, 0.535, H - 0.04, H, M.stone);
    const nd = (s1 - s0) > 1.3 ? 3 : 2, dw = (s1 - s0 - 0.08) / nd;
    for (let k = 0; k < nd; k++) {
      const a = s0 + 0.04 + k * dw;
      slabW(ctx, F, a + 0.015, a + dw - 0.015, 0.5, 0.518, 0.09, H - 0.1, M.trim);
      S.sphere(add(F.p(a + dw - 0.08), add([0, H * 0.55, 0], mulv(F.out, 0.535))), 0.022, M.metal, { deco: true });
    }
    if (H < 1.2 && r() < 0.7) topItem(ctx, add(F.p(m + r.range(-0.25, 0.25)), mulv(F.out, 0.27)), H);
  } },
  chest: { w: [0.9, 1.3], d: 0.6, h: () => 0.62, make(ctx, F, s0, s1) {
    const { M } = ctx;
    slabW(ctx, F, s0 + 0.02, s1 - 0.02, 0.03, 0.56, 0.004, 0.48, M.wood);
    slabW(ctx, F, s0, s1, 0.012, 0.58, 0.48, 0.6, M.trim);
    for (const s of [s0 + 0.12, s1 - 0.12]) slabW(ctx, F, s - 0.03, s + 0.03, 0.02, 0.574, 0.06, 0.55, M.metal);
  } },
  bench: { w: [1.4, 2.6], d: 0.5, h: () => 0.5, make(ctx, F, s0, s1) {
    const { M } = ctx;
    slabW(ctx, F, s0, s1, 0.05, 0.47, 0.42, 0.48, M.wood);
    const n = (s1 - s0) > 2 ? 3 : 2;
    for (let k = 0; k < n; k++) { const s = s0 + 0.2 + k * (s1 - s0 - 0.4) / (n - 1); slabW(ctx, F, s - 0.06, s + 0.06, 0.1, 0.42, 0.004, 0.42, M.stone); }
  } },
  planter: { w: [1.2, 2.4], d: 0.56, h: () => 2.2, make(ctx, F, s0, s1) {
    const { M, r } = ctx;
    slabW(ctx, F, s0, s1, 0.012, 0.52, 0.004, 0.55, M.trim);
    slabW(ctx, F, s0 + 0.05, s1 - 0.05, 0.06, 0.47, 0.55, 0.58, M.soil);
    const n = Math.max(1, Math.round((s1 - s0) / 1.1));
    for (let k = 0; k < n; k++) plant(ctx, add(F.p(s0 + (s1 - s0) * (k + 0.5) / n), add([0, 0.58, 0], mulv(F.out, 0.27))), r.range(1.0, 1.7), 2);
  } },
  amphorae: { w: [0.9, 1.6], d: 0.55, h: () => 1.1, make(ctx, F, s0, s1) {
    const { M, r } = ctx, n = Math.max(2, Math.floor((s1 - s0) / 0.5));
    for (let k = 0; k < n; k++) {
      const c = add(F.p(s0 + (s1 - s0) * (k + 0.5) / n), mulv(F.out, 0.27)), hh = r.range(0.3, 0.45);
      capsule(ctx.S, add(c, [0, 0.18, 0]), add(c, [0, 0.18 + hh, 0]), 0.17, k % 2 ? M.accent : M.stone);
      cylinder(ctx.S, add(c, [0, 0.36 + hh, 0]), 0.07, 0.12, k % 2 ? M.accent : M.stone);
    }
  } },
  lockers: { w: [1.2, 2.8], d: 0.52, h: ctx => Math.min(1.95, ctx.room.h - 0.8), make(ctx, F, s0, s1, H) {
    const { M, r } = ctx, n = Math.max(2, Math.floor((s1 - s0) / 0.42)), lw = (s1 - s0) / n;
    const col = r() < 0.5 ? M.metal : M.accent;
    for (let k = 0; k < n; k++) {
      const a = s0 + k * lw;
      slabW(ctx, F, a + 0.008, a + lw - 0.008, 0.012, 0.5, 0.004, H, col);
      slabW(ctx, F, a + 0.08, a + lw - 0.08, 0.5, 0.508, H - 0.32, H - 0.22, M.trim);
    }
  } },
  crates: { w: [1.0, 2.2], d: 0.9, h: () => 1.9, make(ctx, F, s0, s1) { crateStack(ctx, F, s0, s1); } },
  barrels: { w: [0.8, 2.0], d: 0.7, h: () => 1.0, make(ctx, F, s0, s1) {
    const { M, r } = ctx, n = Math.max(1, Math.floor((s1 - s0) / 0.66));
    for (let k = 0; k < n; k++) {
      const c = add(F.p(s0 + (s1 - s0) * (k + 0.5) / n), mulv(F.out, 0.34)), hh = r.range(0.4, 0.48);
      cylinder(ctx.S, add(c, [0, hh + 0.004, 0]), 0.29, hh, k % 3 === 1 ? M.metal : M.wood);
      cylinder(ctx.S, add(c, [0, hh * 0.55, 0]), 0.302, 0.03, M.metal, { deco: true });
      cylinder(ctx.S, add(c, [0, hh * 1.45, 0]), 0.302, 0.03, M.metal, { deco: true });
    }
  } },
};
function crateStack(ctx, F, s0, s1) {
  const { M, r, S } = ctx;
  let s = s0;
  while (s < s1 - 0.45) {
    const e = Math.min(r.range(0.45, 0.8), s1 - s);
    let y = 0.004, sz = e;
    for (let k = 0, n = r.int(1, 3); k < n && sz > 0.3; k++) {
      const c = add(F.p(s + e / 2), add([0, y + sz / 2, 0], mulv(F.out, 0.03 + e / 2)));
      S.box(c, [sz / 2 - 0.005, sz / 2, sz / 2 - 0.005], k % 2 ? M.trim : M.wood, rotY(r.range(-0.15, 0.15)));
      y += sz + 0.004; sz *= r.range(0.7, 0.9);
    }
    s += e + 0.06;
  }
}
// something on top of a low cabinet: a candle, a vase or a stack of books
function topItem(ctx, c, H) {
  const { M, r, S } = ctx, k = r.int(0, 2), y = H + 0.002;
  if (k === 0) { cylinder(S, add(c, [0, y + 0.1, 0]), 0.03, 0.1, M.ceil ?? M.stone); S.sphere(add(c, [0, y + 0.24, 0]), 0.025, M.lamp, { pflags: 2, deco: true }); }
  else if (k === 1) { capsule(S, add(c, [0, y + 0.1, 0]), add(c, [0, y + 0.22, 0]), 0.09, M.accent); }
  else for (let i = 0, yy = y; i < 3; i++) { const hh = r.range(0.025, 0.04); S.box(add(c, [0, yy + hh, 0]), [r.range(0.12, 0.16), hh, r.range(0.09, 0.12)], r.pick(M.books), rotY(r.range(-0.4, 0.4))); yy += 2 * hh + 0.003; }
}

// ---------------------------------------------------------------- floor clusters
// each: footprint half size [hx, hz] and make(ctx, c) at room-local floor point c
const CLUSTER = {
  study: { e: [1.4, 1.1], make(ctx, c) {
    const { M, r, S } = ctx, a = r() < 0.5, tw = 0.75, td = 0.45;
    const T = (x, z) => a ? [c[0] + x, 0, c[2] + z] : [c[0] + z, 0, c[2] + x];
    const hx = a ? tw : td, hz = a ? td : tw;
    S.slab([c[0] - hx, 0.74, c[2] - hz], [c[0] + hx, 0.78, c[2] + hz], M.wood);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) S.slab([c[0] + sx * (hx - 0.1) - 0.035, 0.004, c[2] + sz * (hz - 0.1) - 0.035], [c[0] + sx * (hx - 0.1) + 0.035, 0.74, c[2] + sz * (hz - 0.1) + 0.035], M.wood);
    for (const [x, z] of [[-0.4, -0.85], [0.4, -0.85], [-0.4, 0.85], [0.4, 0.85]]) {
      if (r() < 0.3) continue;
      const p = T(x, z);
      cylinder(S, [p[0], 0.44, p[2]], 0.17, 0.025, M.wood);
      cylinder(S, [p[0], 0.21, p[2]], 0.04, 0.205, M.wood);
    }
    topItem(ctx, [c[0] + r.range(-0.3, 0.3), 0, c[2]], 0.78);
  } },
  lectern: { e: [0.6, 0.6], make(ctx, c) {
    const { M, r, S } = ctx;
    S.slab([c[0] - 0.25, 0.004, c[2] - 0.25], [c[0] + 0.25, 0.06, c[2] + 0.25], M.stone);
    S.slab([c[0] - 0.06, 0.06, c[2] - 0.06], [c[0] + 0.06, 1.0, c[2] + 0.06], M.wood);
    wedge(S, [c[0], 1.08, c[2]], [0.3, 0.08, 0.22], M.wood, rotY(r.range(0, 6.28)));
  } },
  candles: { e: [0.5, 0.5], make(ctx, c) {
    const { M, S } = ctx;
    cylinder(S, [c[0], 0.03, c[2]], 0.22, 0.026, M.metal);
    cylinder(S, [c[0], 0.75, c[2]], 0.03, 0.7, M.metal);
    for (let k = 0; k < 3; k++) {
      const a = k * 2.094, p = [c[0] + Math.cos(a) * 0.2, 1.5, c[2] + Math.sin(a) * 0.2];
      capsule(S, [c[0], 1.38, c[2]], [p[0], 1.45, p[2]], 0.015, M.metal, { deco: true });
      cylinder(S, p, 0.025, 0.06, M.ceil ?? M.stone);
      S.sphere([p[0], 1.6, p[2]], 0.022, M.lamp, { pflags: 2, deco: true });
    }
  } },
  chests: { e: [0.9, 0.7], make(ctx, c) {
    const { M, r, S } = ctx, rot = rotY(r.range(-0.6, 0.6));
    S.box([c[0], 0.25, c[2]], [0.55, 0.246, 0.32], M.wood, rot);
    S.box([c[0], 0.53, c[2]], [0.57, 0.03, 0.34], M.trim, rot);
    if (r() < 0.6) S.box([c[0] + 0.05, 0.62, c[2]], [0.2, 0.06, 0.15], r.pick(M.books), rotY(r.range(0, 3)));
  } },
  palm: { e: [0.7, 0.7], make(ctx, c) {
    const { M, r } = ctx;
    cylinder(ctx.S, [c[0], 0.3, c[2]], 0.32, 0.296, M.trim);
    cylinder(ctx.S, [c[0], 0.58, c[2]], 0.27, 0.012, M.soil);
    plant(ctx, [c[0], 0.592, c[2]], r.range(1.3, 2.1), 2);
  } },
  lounger: { e: [1.1, 0.6], make(ctx, c) {
    const { M, r, S } = ctx, a = r() < 0.5 ? 0 : Math.PI / 2, R = rotY(a), ax = a ? [0, 0, 1] : [1, 0, 0];
    S.box([c[0], 0.2, c[2]], a ? [0.32, 0.196, 0.6] : [0.6, 0.196, 0.32], M.stone);
    wedge(S, add([c[0], 0.6, c[2]], mulv(ax, -0.45)), [0.3, 0.2, 0.15], M.wood, rotY(a + Math.PI / 2));
    if (r() < 0.5) S.box(add([c[0], 0.42, c[2]], mulv(ax, 0.3)), [0.2, 0.02, 0.15], M.accent, R);
  } },
  basin: { e: [0.9, 0.9], make(ctx, c) {
    const { M } = ctx;
    cylinder(ctx.S, [c[0], 0.3, c[2]], 0.7, 0.296, M.stone);
    cylinder(ctx.S, [c[0], 0.6, c[2]], 0.62, 0.008, M.water);
    cylinder(ctx.S, [c[0], 0.85, c[2]], 0.08, 0.25, M.stone);
    ctx.S.sphere([c[0], 1.16, c[2]], 0.12, M.accent);
  } },
  amphorae: { e: [0.7, 0.7], make(ctx, c) {
    const { M, r } = ctx;
    for (let k = 0; k < 3; k++) {
      const a = k * 2.094 + r() * 0.5, p = [c[0] + Math.cos(a) * 0.3, 0, c[2] + Math.sin(a) * 0.3], hh = r.range(0.25, 0.45);
      capsule(ctx.S, [p[0], 0.17, p[2]], [p[0], 0.17 + hh, p[2]], 0.16, k ? M.stone : M.accent);
    }
  } },
  blocks: { e: [1.2, 1.2], make(ctx, c) {
    const { M, r, S } = ctx;
    for (let k = 0, n = r.int(2, 4); k < n; k++) {
      const hx = r.range(0.25, 0.5), hz = r.range(0.25, 0.5), hy = r.range(0.2, 0.6);
      const x = c[0] + r.range(-0.6, 0.6), z = c[2] + r.range(-0.6, 0.6);
      S.box([x, hy + 0.004 + k * 0.0013, z], [hx, hy, hz], k % 2 ? M.stone : M.trim, rotY(r.range(-0.3, 0.3)));
    }
  } },
  sculpture: { e: [0.7, 0.7], make(ctx, c) {
    const { M, r, S } = ctx;
    S.slab([c[0] - 0.4, 0.004, c[2] - 0.4], [c[0] + 0.4, 0.9, c[2] + 0.4], M.stone);
    const k = r.int(0, 2);
    if (k === 0) S.sphere([c[0], 1.3, c[2]], 0.4, M.accent);
    else if (k === 1) wedge(S, [c[0], 1.3, c[2]], [0.35, 0.4, 0.35], M.accent, rotY(r() * 6.28));
    else capsule(S, [c[0] - 0.2, 1.05, c[2]], [c[0] + 0.2, 1.8, c[2] + 0.1], 0.15, M.metal);
  } },
  crates: { e: [1.0, 1.0], make(ctx, c) {
    const { M, r, S } = ctx;
    for (let k = 0, n = r.int(2, 4); k < n; k++) {
      const sz = r.range(0.4, 0.75), top = k === n - 1 && k > 0;
      const p = top ? [c[0] + r.range(-0.2, 0.2), 0, c[2] + r.range(-0.2, 0.2)] : [c[0] + r.range(-0.55, 0.55), 0, c[2] + r.range(-0.55, 0.55)];
      S.box([p[0], (top ? 0.8 : 0.004) + sz / 2, p[2]], [sz / 2, sz / 2, sz / 2], k % 2 ? M.trim : M.wood, rotY(r.range(0, 1.5)));
    }
  } },
  barrels: { e: [0.9, 0.9], make(ctx, c) {
    const { M, r } = ctx;
    for (let k = 0, n = r.int(2, 3); k < n; k++) {
      const a = k * 2.094 + r(), p = [c[0] + Math.cos(a) * 0.38, 0, c[2] + Math.sin(a) * 0.38], hh = r.range(0.38, 0.46);
      cylinder(ctx.S, [p[0], hh + 0.004, p[2]], 0.28, hh, k === 1 ? M.metal : M.wood);
      cylinder(ctx.S, [p[0], hh * 1.4, p[2]], 0.292, 0.03, M.metal, { deco: true });
    }
  } },
  vent: { e: [0.7, 0.7], make(ctx, c) {
    const { M, S } = ctx;
    S.slab([c[0] - 0.5, 0.004, c[2] - 0.5], [c[0] + 0.5, 0.3, c[2] + 0.5], M.stone);
    cylinder(S, [c[0], 0.75, c[2]], 0.22, 0.45, M.metal);
    cylinder(S, [c[0], 1.25, c[2]], 0.36, 0.05, M.metal);
    S.sphere([c[0], 1.32, c[2]], 0.16, M.metal);
  } },
  chimney: { e: [0.7, 0.6], make(ctx, c) {
    const { M, r, S } = ctx, hh = r.range(0.9, 1.4);
    S.slab([c[0] - 0.5, 0.004, c[2] - 0.35], [c[0] + 0.5, hh * 2, c[2] + 0.35], M.stone);
    S.slab([c[0] - 0.55, hh * 2, c[2] - 0.4], [c[0] + 0.55, hh * 2 + 0.1, c[2] + 0.4], M.trim);
    for (const x of [-0.22, 0.22]) cylinder(S, [c[0] + x, hh * 2 + 0.3, c[2]], 0.12, 0.2, M.accent);
  } },
};

// ---------------------------------------------------------------- aisles
// two L paths, 1.5 m wide, from each walk-in point to the room centre, plus a 2.4 m hub
function aisles(pts) {
  const out = [{ lo: [-1.2, 0, -1.2], hi: [1.2, 40, 1.2], kind: 'aisle' }], hw = 0.75;
  const seg = (a, b) => ({ lo: [Math.min(a[0], b[0]) - hw, 0, Math.min(a[1], b[1]) - hw], hi: [Math.max(a[0], b[0]) + hw, 40, Math.max(a[1], b[1]) + hw], kind: 'aisle' });
  for (const [x, z] of pts) out.push(seg([x, z], [x, 0]), seg([x, 0], [0, 0]), seg([x, z], [0, z]), seg([0, z], [0, 0]));
  return out;
}
// walk-in points (room-local x, z): in front of floor doors, in front of huts, on floor holes, ramp feet
function walkIns(ctx) {
  const R = ctx.room, F = wallFrames(R), pts = [];
  for (const d of R.doors) if ((d.y0 || 0) < 0.3) { const q = add(F[d.wall].p(d.at), mulv(F[d.wall].out, 1.0)); pts.push([q[0], q[2]]); }
  for (const o of R.objs) {
    if (o.type === 'hut') pts.push([o.c[0] + o.n[0] * 1.8, o.c[2] + o.n[2] * 1.8]);
    else if (o.type === 'floor') pts.push([o.c[0], o.c[2]]);
  }
  for (const p of ctx.reach || []) pts.push(p);
  return pts;
}

// ---------------------------------------------------------------- reach check
const SPH = [{ off: 1.3, r: 0.3 }, { off: 0.75, r: 0.3 }, { off: 0.2, r: 0.22 }];
// is every walk-in point joined to the first on a 0.3 m floor grid? returns { ok, cut: [indices not reached] }
export function reachable(W, R, pts, step = 0.3) {
  const ox = R.x, oz = R.z, prims = [];
  for (const p of W.prims) {
    if (p.room !== R.i || p.ghost) continue;
    const [lo, hi] = primBounds(p);
    // the floor, low rims (the walker steps up ledges below 0.42 m; 0.15 m keeps a margin) and things overhead never block
    if (hi[1] < 0.15 || lo[1] > 1.9) continue;
    prims.push({ p, lo, hi, reach: COLLIDE.reach(p) });
  }
  // a 1 m bucket grid of prims by their xz bounds (room-local), padded by the largest sphere
  const B = new Map(), key = (i, k) => i * 4096 + k;
  for (const q of prims) {
    for (let i = Math.floor(q.lo[0] - ox - 0.35); i <= Math.floor(q.hi[0] - ox + 0.35); i++)
      for (let k = Math.floor(q.lo[2] - oz - 0.35); k <= Math.floor(q.hi[2] - oz + 0.35); k++) {
        const kk = key(i + 2048, k + 2048);
        if (!B.has(kk)) B.set(kk, []);
        B.get(kk).push(q);
      }
  }
  const nx = Math.floor((R.w - 0.7) / step) + 1, nz = Math.floor((R.d - 0.7) / step) + 1;
  const cx = i => -R.w / 2 + 0.35 + i * step, cz = k => -R.d / 2 + 0.35 + k * step;
  const state = new Int8Array(nx * nz);                  // 0 unknown, 1 clear, 2 blocked
  const clear = (i, k) => {
    const j = i * nz + k;
    if (state[j]) return state[j] === 1;
    const x = cx(i), z = cz(k), list = B.get(key(Math.floor(x) + 2048, Math.floor(z) + 2048)) || [];
    let ok = true;
    for (const sp of SPH) {
      const q = [ox + x, 0.02 + 1.6 - sp.off, oz + z];
      for (const { p, reach } of list) {
        const dx = q[0] - p.c[0], dy = q[1] - p.c[1], dz = q[2] - p.c[2], rr = sp.r + reach;
        if (dx * dx + dy * dy + dz * dz > rr * rr) continue;
        if (COLLIDE.pushOut(p, q, sp.r)) { ok = false; break; }
      }
      if (!ok) break;
    }
    state[j] = ok ? 1 : 2;
    return ok;
  };
  const cellOf = ([x, z]) => {
    let best = null, bd = 1e9;
    const i0 = Math.round((x + R.w / 2 - 0.35) / step), k0 = Math.round((z + R.d / 2 - 0.35) / step);
    for (let i = i0 - 3; i <= i0 + 3; i++) for (let k = k0 - 3; k <= k0 + 3; k++) {
      if (i < 0 || k < 0 || i >= nx || k >= nz) continue;
      const dd = (cx(i) - x) ** 2 + (cz(k) - z) ** 2;
      if (dd < bd && clear(i, k)) { bd = dd; best = i * nz + k; }
    }
    return best;
  };
  const cells = pts.map(cellOf);
  const start = cells.find(c => c != null);
  if (start == null) return { ok: pts.length === 0, cut: pts.map((_, i) => i), cells };
  const seen = new Uint8Array(nx * nz), queue = [start];
  seen[start] = 1;
  while (queue.length) {
    const j = queue.pop(), i = Math.floor(j / nz), k = j % nz;
    for (const [a, b] of [[i + 1, k], [i - 1, k], [i, k + 1], [i, k - 1]]) {
      if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const jj = a * nz + b;
      if (seen[jj] || !clear(a, b)) continue;
      seen[jj] = 1; queue.push(jj);
    }
  }
  const cut = cells.map((c, i) => (c == null || !seen[c] ? i : -1)).filter(i => i >= 0);
  return { ok: cut.length === 0, cut, cells };
}

// ---------------------------------------------------------------- the fill pass
export function fillRoom(ctx, budget) {
  const { W, S, M, r, room: R } = ctx, cfg = FILL[ctx.themeKey];
  const st = { trim: 0, pilasters: 0, pieces: 0, clusters: 0, rollback: 0 };
  if (!cfg) return st;
  const keep = R.furn === 'stairwell' ? 'ne' : '';
  const F = wallFrames(R), p0 = W.prims.length, left = () => budget - (W.prims.length - p0);
  const pts = walkIns(ctx);
  st.walkIns = pts;
  const before = reachable(W, R, pts);
  st.cutBefore = before.cut.length;
  const closed = !R.open;

  // 1 trim (wainscot, skirting, dado, cornice): n and s runs stop short of the e and w trim (35 mm, 75 mm for the cornice), e and w runs end 1 cm inside the n and s walls
  for (const key of 'nsew') {
    if (keep.includes(key)) continue;
    const f = F[key], ns = key === 'n' || key === 's';
    const a = ns ? -f.L / 2 + 0.035 : -f.L / 2 - 0.01, b = -a;
    for (const [u, v] of runs(f, jambZones(R, F), a, b, 0.2, ['door'])) {
      if (cfg.wainscot && closed) { slabW(ctx, f, u, v, -0.015, 0.018, -0.012, 0.92, M[cfg.wainscot]); st.trim++; }
      slabW(ctx, f, u, v, -0.01, 0.025, -0.01, 0.14, M.trim); st.trim++;
      if (cfg.dado && closed) { slabW(ctx, f, u, v, -0.01, 0.022, 0.92, 0.97, M.trim); st.trim++; }
    }
    if (closed) { const c = ns ? 0.04 : 0; slabW(ctx, f, a + c, b - c, -0.01, 0.07, R.h - 0.16, R.h + 0.01, M.trim); st.trim++; }
  }

  // 2 pilasters split each free run into bays
  const bays = [];
  for (const key of 'nsew') {
    if (keep.includes(key)) continue;
    const f = F[key];
    for (const [u, v] of runs(f, ctx.zones, -f.L / 2 + 0.05, f.L / 2 - 0.05, 0.6, ['door', 'obj', 'take'])) {
      const m = Math.max(1, Math.round((v - u) / 3.0)), cuts = [u];
      for (let k = 1; k < m; k++) {
        const s = u + (v - u) * k / m;
        const z = wbox(f, s - 0.2, s + 0.2, 0, 0.13, 0, R.h);
        if (left() < 4 || !ctx.free(z.lo, z.hi)) continue;
        ctx.take(z.lo, z.hi);
        if (closed) slabW(ctx, f, s - 0.18, s + 0.18, -0.02, 0.11, -0.02, R.h + 0.02, M.stone);
        else slabW(ctx, f, s - 0.2, s + 0.2, -0.41, 0.11, -0.02, R.h + 0.22, M.stone);
        st.pilasters++; cuts.push(s - 0.2, s + 0.2);
      }
      cuts.push(v);
      for (let k = 0; k < cuts.length; k += 2) if (cuts[k + 1] - cuts[k] > 0.8) bays.push({ f, a: cuts[k] + 0.06, b: cuts[k + 1] - 0.06 });
    }
  }

  // 3 wall pieces packed into the bays, then a sconce on the wall above some of them;
  // the pieces may spend 55 % of what is left, so the floor clusters keep a share
  const pWall = W.prims.length, wallLeft = (cap => () => cap - (W.prims.length - pWall))(left() * 0.55);
  for (const bay of r.shuffle(bays)) {
    let s = bay.a + r.range(0, 0.3);
    for (let t = 0; t < 12 && s < bay.b - 0.7 && wallLeft() > 30; t++) {
      const k = pick(r, cfg.pieces), P = PIECE[k];
      const w = Math.min(r.range(P.w[0], P.w[1]), bay.b - s);
      if (w < P.w[0] * 0.75) { s += 0.25; continue; }
      const H = P.h(ctx), z = wbox(bay.f, s - 0.04, s + w + 0.04, 0, P.d + 0.05, 0, H + 0.05);
      if (!ctx.free(z.lo, z.hi)) { s += 0.35; continue; }
      ctx.take(z.lo, z.hi);
      P.make(ctx, bay.f, s, s + w, H);
      st.pieces++;
      s += w + r.range(0.12, 0.5);
    }
    const m = (bay.a + bay.b) / 2, z = wbox(bay.f, m - 0.15, m + 0.15, 0, 0.3, 2.0, 2.6);
    if (R.h > 3.4 && left() > 3 && r() < 0.6 && ctx.free(z.lo, z.hi)) {
      ctx.take(z.lo, z.hi);
      slabW(ctx, bay.f, m - 0.05, m + 0.05, -0.01, 0.16, 2.18, 2.3, M.metal);
      S.sphere(add(bay.f.p(m), add([0, 2.38, 0], mulv(bay.f.out, 0.17))), 0.075, M.lamp, { pflags: 2, deco: true });
    }
  }

  // 4 floor clusters on a jittered grid, out of the aisles; a spot tries up to three kinds, each kept 0.9 m off the walls
  const pFloor = W.prims.length, ais = aisles(pts);
  const freeA = (lo, hi) => !ais.some(a => overlap({ lo, hi }, a)) && ctx.free(lo, hi);
  const g = 2.4, spots = [];
  for (let x = -R.w / 2 + 1.5; x <= R.w / 2 - 1.5; x += g) for (let z = -R.d / 2 + 1.5; z <= R.d / 2 - 1.5; z += g) spots.push([x + r.range(-0.5, 0.5), z + r.range(-0.5, 0.5)]);
  for (const [sx, sz] of r.shuffle(spots)) {
    if (left() < 40) break;
    for (let t = 0; t < 3; t++) {
      const C = CLUSTER[pick(r, cfg.clusters)], [ex, ez] = C.e, mx = R.w / 2 - 1.2 - ex, mz = R.d / 2 - 1.2 - ez;
      if (mx < 0 || mz < 0) continue;
      const x = Math.max(-mx, Math.min(mx, sx)), z = Math.max(-mz, Math.min(mz, sz));
      const lo = [x - ex - 0.3, 0, z - ez - 0.3], hi = [x + ex + 0.3, 2.4, z + ez + 0.3];
      if (!freeA(lo, hi)) continue;
      ctx.take(lo, hi);
      C.make(ctx, [x, 0, z]);
      st.clusters++;
      break;
    }
  }

  // the reach check: what was reachable before must stay reachable
  const must = pts.map((_, i) => i).filter(i => !before.cut.includes(i));
  const lost = () => { const a = reachable(W, R, pts); return must.some(i => a.cut.includes(i)); };
  if (st.clusters && lost()) { W.prims.length = pFloor; st.clusters = 0; st.rollback = 1; }
  if (st.pieces && lost()) { W.prims.length = pWall; st.pieces = 0; st.rollback = 2; }
  return st;
}
