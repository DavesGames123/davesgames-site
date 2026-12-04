// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  gen/estate.js - the estate generator
// ----------------------------------------------------------------------------
//  generateEstate({ theme, seed, rooms }) -> { W, meta }. See CONTRACT.md.
//  Steps: 1 rooms and sizes from the theme's furnisher weights, 2 a spanning
//  tree of joins (tree: true) plus 2-4 extra edges and 0-1 loop, each join
//  placing its doors on free wall spans (a door has a 2.8 m clear zone in
//  front), 3 room shells with v1 space().room, huts and trapdoors, 4 links,
//  5 furnishers (libraries last), then the fill pass (gen/fill.js) in each
//  room with a self-balancing share of the prim budget (LIMITS.content),
//  6 settleFaces + settle2, 7 gates. A failed gate retries with a derived
//  seed (up to 8); meta.attempts is the number of tries used.
//
//  grep -n targets: export function generateEstate  function build
//    function allocDoor  function addEdge  function furnishRoom  function gates
// ============================================================================
import { World, space, norm, sub, add, mulv, dot } from '../../non-euclidean/world.js';
import { rng } from '../../non-euclidean/spaces.js';
import { COLLIDE } from '../engine/collide.js';
import { THEMES } from './themes.js';
import { JOINS, holonomies } from './joins.js';
import { SPEC, FURNISH } from './furnish.js';
import { coplanarPairs2, settle2 } from './zfight.js';
import { fillRoom } from './fill.js';

export const THEME_KEYS = Object.keys(THEMES);
export const LIMITS = { prims: 6000, lights: 40, attempts: 8, content: 5750 };
// prim budget weights: a library takes 3.5 shares (shelves and books), every other room 1
const SHARE = R => (R.furn === 'library' ? 3.5 : 1);
const ZD = 2.8;
const WALLS = 'nsew';

const wpick = (r, table, keys) => {
  const tot = keys.reduce((s, k) => s + (table[k] || 1), 0);
  let x = r() * tot;
  for (const k of keys) { x -= (table[k] || 1); if (x <= 0) return k; }
  return keys[keys.length - 1];
};
const overlap = (a, b) => a.lo[0] < b.hi[0] && a.hi[0] > b.lo[0] && a.lo[1] < b.hi[1] && a.hi[1] > b.lo[1] && a.lo[2] < b.hi[2] && a.hi[2] > b.lo[2];

// ---------------------------------------------------------------- zones and doors
function doorZone(R, d) {
  const sc = Math.max(1, d.w / 1.2), depth = Math.max(ZD, 1.75 * sc), hw = d.w / 2 + 0.5 * sc;
  const lo = [0, 0, 0], hi = [0, 40, 0];
  if (d.wall === 'n' || d.wall === 's') {
    lo[0] = d.at - hw; hi[0] = d.at + hw;
    if (d.wall === 'n') { lo[2] = R.d / 2 - depth; hi[2] = R.d / 2; } else { lo[2] = -R.d / 2; hi[2] = -R.d / 2 + depth; }
  } else {
    lo[2] = d.at - hw; hi[2] = d.at + hw;
    if (d.wall === 'e') { lo[0] = R.w / 2 - depth; hi[0] = R.w / 2; } else { lo[0] = -R.w / 2; hi[0] = -R.w / 2 + depth; }
  }
  return { lo, hi, kind: 'door' };
}
const objZones = R => R.objs.map(o => o.zone);
function span(R, wall, w) {
  const L = (wall === 'n' || wall === 's') ? R.w : R.d, m = 0.9 + w / 2;
  let lo = -L / 2 + m, hi = L / 2 - m;
  if (R.furn === 'stairwell') {
    if (wall === 'n' || wall === 'e') return null;
    if (wall === 'w') hi = Math.min(hi, R.d / 2 - 3.2 - 1.6 - w / 2);
  }
  return hi > lo ? [lo, hi] : null;
}
function doorFits(R, d) {
  for (const o of R.doors) if (o.wall === d.wall && Math.abs(o.at - d.at) < (o.w + d.w) / 2 + 1.0) return false;
  const z = doorZone(R, d);
  return !objZones(R).some(q => overlap(z, q));
}
function allocDoor(r, R, spec, want = {}) {
  for (let t = 0; t < 14; t++) {
    const wall = want.wall || r.pick(WALLS.split(''));
    const sp = span(R, wall, spec.w);
    if (!sp) { if (want.wall && !want.force) return null; continue; }
    const at = want.at != null ? want.at : r.range(sp[0], sp[1]);
    const d = { room: R.i, wall, at, w: spec.w, h: spec.h, y0: spec.y0 || 0 };
    if (doorFits(R, d)) { R.doors.push(d); return d; }
    if (want.at != null) return null;
  }
  return null;
}
function allocObj(r, R, mk, tries = 24) {
  for (let t = 0; t < tries; t++) {
    const o = mk();
    const z = o.zone;
    if (z.lo[0] < -R.w / 2 + 0.3 || z.hi[0] > R.w / 2 - 0.3 || z.lo[2] < -R.d / 2 + 0.3 || z.hi[2] > R.d / 2 - 0.3) continue;
    if (R.doors.some(d => overlap(z, doorZone(R, d))) || R.objs.some(q => overlap(z, q.zone))) continue;
    R.objs.push(o); return o;
  }
  return null;
}
const HUT = { w: 0.8, h: 1.3 };
const FACES = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]];
function allocHut(r, R) {
  return allocObj(r, R, () => {
    const n = r.pick(FACES), x = r.range(-R.w / 2 + 2.5, R.w / 2 - 2.5), z = r.range(-R.d / 2 + 2.5, R.d / 2 - 2.5);
    const lo = [x - HUT.w - 0.5, 0, z - HUT.w - 0.5], hi = [x + HUT.w + 0.5, 3, z + HUT.w + 0.5];
    const k = Math.abs(n[0]) ? 0 : 2;
    if (n[k] > 0) hi[k] = (k ? z : x) + HUT.w + ZD; else lo[k] = (k ? z : x) - HUT.w - ZD;
    return { type: 'hut', c: [x, 0, z], n, zone: { lo, hi, kind: 'obj' } };
  });
}
function allocHole(r, R, ceil) {
  return allocObj(r, R, () => {
    const x = r.range(-R.w / 2 + 2, R.w / 2 - 2), z = r.range(-R.d / 2 + 2, R.d / 2 - 2);
    return { type: ceil ? 'ceil' : 'floor', c: [x, 0, z], zone: { lo: [x - 1.3, 0, z - 1.3], hi: [x + 1.3, 40, z + 1.3], kind: 'obj', shaft: !!ceil } };
  });
}
const free = R => R.furn !== 'stairwell';
const closedFree = R => free(R) && !R.open;

// ---------------------------------------------------------------- edges (data only)
function tryEdge(r, rooms, a, b, key) {
  const J = JOINS[key], A = rooms[a], B = rooms[b];
  const rec = { a, b, join: key };
  const undo = [];
  const door = (R, spec, want) => { const d = allocDoor(r, R, spec, want); if (d) { undo.push([R.doors, d]); } return d; };
  const objd = (R, o) => { if (o) undo.push([R.objs, o]); return o; };
  const fail = () => { for (const [arr, x] of undo) arr.splice(arr.indexOf(x), 1); return null; };
  if (J.place === 'wall') {
    if (a === b) return null;
    if (!(rec.da = door(A, J.a)) || !(rec.db = door(B, J.b))) return fail();
  } else if (J.place === 'upper') {
    if (A.furn !== 'stairwell' || A.upper || a === b) return null;
    const d = { room: a, wall: 'n', at: A.w / 2 - 1.5, w: J.a.w, h: J.a.h, y0: A.hm };
    if (!doorFits(A, d)) return null;
    A.doors.push(d); undo.push([A.doors, d]); rec.da = d;
    if (!(rec.db = door(B, J.b))) return fail();
    A.upper = true; rec.upper = true;
  } else if (J.place === 'cabinet') {
    if (!free(A) || a === b) return null;
    if (!(rec.hut = objd(A, allocHut(r, A))) || !(rec.db = door(B, J.b))) return fail();
  } else if (J.place === 'floor') {
    if (!free(A) || !closedFree(B) || a === b) return null;
    if (!(rec.hole = objd(A, allocHole(r, A, false))) || !(rec.ceil = objd(B, allocHole(r, B, true)))) return fail();
  } else if (J.place === 'self') {
    if (a !== b || !free(A)) return null;
    const sp = span(A, 'n', J.a.w);
    if (!sp) return null;
    for (let t = 0; t < 12 && !rec.da; t++) {
      const at = r.range(sp[0], sp[1]);
      const dn = { room: a, wall: 'n', at, w: J.a.w, h: J.a.h, y0: 0 }, ds = { room: a, wall: 's', at, w: J.b.w, h: J.b.h, y0: 0 };
      if (doorFits(A, dn)) { A.doors.push(dn); if (doorFits(A, ds)) { A.doors.push(ds); rec.da = dn; rec.db = ds; undo.push([A.doors, dn], [A.doors, ds]); } else A.doors.pop(); }
    }
    if (!rec.da) return null;
  }
  return rec;
}

// extras favour the joins that cannot carry the tree (trapdoor, window): they only ever appear as extras
const XW = tbl => Object.fromEntries(Object.entries(tbl).map(([k, v]) => [k, JOINS[k].tree ? v : v * 4]));

// ---------------------------------------------------------------- the build
function build(theme, seed, nReq) {
  const T = THEMES[theme], r = rng(seed >>> 0);
  const N = nReq || r.int(8, 20), fkeys = Object.keys(T.furnish);
  const rooms = [];
  for (let i = 0; i < N; i++) {
    const furn = wpick(r, T.furnish, fkeys), S = SPEC[furn];
    rooms.push({ i, furn, w: r.range(...S.w), d: r.range(...S.d), h: r.range(...S.h), open: S.open, hm: furn === 'stairwell' ? r.range(2.6, 3.4) : 0, doors: [], objs: [], upper: false,
      centre: null });
  }
  rooms[0].spawnRoom = true;
  const edges = [];
  const jkeys = Object.keys(JOINS), treeKeys = jkeys.filter(k => JOINS[k].tree && k !== 'landing');
  const extraKeys = jkeys.filter(k => k !== 'landing' && k !== 'loop');
  const put = (a, b, key) => { const e = tryEdge(r, rooms, a, b, key); if (e) edges.push(e); return e; };
  // spanning tree
  for (let i = 1; i < N; i++) {
    let done = false;
    for (let t = 0; t < 40 && !done; t++) {
      const p = r.int(0, i - 1);
      let key = t > 20 ? 'door' : wpick(r, T.joins, treeKeys), a = p, b = i;
      const RI = rooms[i], RP = rooms[p];
      if (RI.furn === 'stairwell' && !RI.upper) { key = 'landing'; a = i; b = p; }
      else if (RP.furn === 'stairwell' && !RP.upper) { key = 'landing'; a = p; b = i; }
      else if (r() < 0.5) { a = i; b = p; }
      done = !!put(a, b, key);
    }
    if (!done) return { fail: 'tree edge ' + i };
  }
  // extras
  const nx = r.int(2, 4);
  for (let k = 0, got = 0; got < nx && k < 60; k++) {
    const a = r.int(0, N - 1), b = r.int(0, N - 1);
    if (a === b) continue;
    if (put(a, b, wpick(r, XW(T.joins), extraKeys))) got++;
  }
  if (r() < 0.65) for (let k = 0; k < 20; k++) { const a = r.int(0, N - 1); if (put(a, a, 'loop')) break; }
  return { T, r, rooms, edges, N, seed };
}

// ---------------------------------------------------------------- construction
const SPH = [{ off: 1.3, r: 0.3 }, { off: 0.75, r: 0.3 }, { off: 0.2, r: 0.22 }];
export function clearAt(W, room, feet, margin = 0) {
  for (const sp of SPH) {
    const q = [feet[0], feet[1] + 1.6 - sp.off + margin, feet[2]], rr = sp.r + margin;
    for (const p of W.prims) {
      if (p.room !== room || p.ghost) continue;
      const dc = sub(q, p.c), reach = rr + COLLIDE.reach(p);
      if (dot(dc, dc) > reach * reach) continue;
      if (COLLIDE.pushOut(p, q, rr)) return false;
    }
  }
  return true;
}

function construct(P, theme) {
  const { T, r, rooms, edges, N, seed } = P;
  const W = new World('estate-' + theme, T.name);
  W.key = 'estate-' + theme; W.gravity = 'world'; W.seed = seed;
  W.blurb = T.name + ': ' + N + ' rooms joined by impossible doors.';
  W.why = 'Every join is a pair of portals. Some turn, scale or mirror the room beyond; the room graph has loops whose maps are not the identity.';
  let cur = -1;
  const addPrim = W.addPrim.bind(W), addPortal = W.addPortal.bind(W);
  W.addPrim = p => { p.room = cur; return addPrim(p); };
  W.addPortal = p => { p.room = cur; return addPortal(p); };
  const M = T.mats(W);
  // room heights: above the highest door top
  for (const R of rooms) {
    for (const d of R.doors) R.h = Math.max(R.h, d.y0 + d.h + 0.5);
    if (R.objs.some(o => o.type === 'hut')) R.h = Math.max(R.h, 3.3);
    if (R.furn === 'stairwell') R.h = Math.max(R.h, R.hm + 2.2 + 0.5);
    R.x = (R.i % 5) * 400; R.z = Math.floor(R.i / 5) * 400;
    R.centre = [R.x, R.h / 2, R.z];
  }
  // shells
  for (const R of rooms) {
    cur = R.i;
    const S = R.S = space(W, [R.x, 0, R.z], 1);
    R.floorId = W.prims.length;
    S.room([-R.w / 2, 0, -R.d / 2], [R.w / 2, R.h, R.d / 2], { mats: { floor: R.open ? M.open : M.floor, wall: M.wall, ceil: M.ceil, trim: M.trim }, doors: R.doors, noCeil: R.open });
    R.ceilId = R.open ? -1 : R.floorId + 1;
    for (const o of R.objs) {
      const [x, , z] = o.c;
      if (o.type === 'hut') {
        const hb = S.box([x, HUT.h, z], [HUT.w, HUT.h, HUT.w], M.wood);
        S.box([x, 2 * HUT.h + 0.05, z], [HUT.w + 0.15, 0.05, HUT.w + 0.15], M.stone);
        o.p = S.portal([x + o.n[0] * (HUT.w + 0.004), 1.0, z + o.n[2] * (HUT.w + 0.004)], o.n, 1.0, 2.0, { host: hb.id });
      } else {
        const up = o.type === 'ceil', y = up ? R.h : 0, s = up ? -1 : 1;
        o.p = S.portal([x, y + s * 0.004, z], [0, s, 0], 1.4, 1.4, { up: [0, 0, 1], host: up ? R.ceilId : R.floorId });
        const f = 0.08, hh = 0.03, y0 = up ? R.h - hh : 0, y1 = up ? R.h : hh;
        S.slab([x - 0.7 - f, y0, z - 0.7 - f], [x + 0.7 + f, y1, z - 0.7], M.trim);
        S.slab([x - 0.7 - f, y0, z + 0.7], [x + 0.7 + f, y1, z + 0.7 + f], M.trim);
        S.slab([x - 0.7 - f, y0, z - 0.7], [x - 0.7, y1, z + 0.7], M.trim);
        S.slab([x + 0.7, y0, z - 0.7], [x + 0.7 + f, y1, z + 0.7], M.trim);
      }
    }
  }
  // links
  for (const e of edges) {
    const J = JOINS[e.join];
    e.A = e.hut ? e.hut.p : e.hole ? e.hole.p : e.da.p;
    e.B = e.ceil ? e.ceil.p : e.db.p;
    J.link(e.A, e.B);
  }
  // furnish: libraries last. Each room gets a share of the prims left (LIMITS.content less what is built),
  // so the budget balances itself; the furnisher spends first, the fill pass gets the rest (at least 60).
  const perRoom = Math.max(1, Math.floor(LIMITS.lights / N));
  let shares = rooms.reduce((s, R) => s + SHARE(R), 0);
  const order = [...rooms.filter(R => R.furn !== 'library'), ...rooms.filter(R => R.furn === 'library')];
  for (const R of order) {
    cur = R.i;
    const S = R.S, zones = [...R.doors.map(d => doorZone(R, d)), ...objZones(R)];
    let lights = 0;
    const inZone = (p, shaftOnly) => zones.some(z => (!shaftOnly || z.shaft) && p[0] > z.lo[0] && p[0] < z.hi[0] && p[1] > z.lo[1] && p[1] < z.hi[1] && p[2] > z.lo[2] && p[2] < z.hi[2]);
    const ctx = {
      W, S, r: rng((seed * 2654435761 + R.i * 40503 + 17) >>> 0), M, room: R, zones, theme: T, themeKey: theme,
      stats: { tried: 0, placed: 0, door: 0, obj: 0, take: 0 },
      free(lo, hi) {
        this.stats.tried++;
        const z = zones.find(q => overlap({ lo, hi }, q));
        if (z) this.stats[z.kind || 'take']++;
        return !z;
      },
      take(lo, hi) { zones.push({ lo, hi, kind: 'take' }); this.stats.placed++; },
      lamp(p) {
        if (inZone(p)) return false;
        S.sphere([p[0], p[1] + 0.05, p[2]], 0.12, M.lamp, { pflags: 2 });
        if (lights < perRoom) { W.lights.push({ p: S.at(p), color: T.lamp.slice(), range: 18, radius: 0.15 }); lights++; }
        return true;
      },
    };
    const budget = Math.max(0, LIMITS.content - W.prims.length) * SHARE(R) / shares;
    shares -= SHARE(R);
    if (R.furn === 'library') ctx.cap = budget * 0.85;
    const p0 = W.prims.length;
    FURNISH[R.furn](ctx);
    const furnPrims = W.prims.length - p0;
    for (let t = 0; t < 30 && !lights; t++) ctx.lamp([r.range(-R.w / 3, R.w / 3), R.h - 0.5, r.range(-R.d / 3, R.d / 3)]);
    if (!lights) { S.sphere([0, R.h - 0.45, 0], 0.12, M.lamp, { pflags: 2 }); W.lights.push({ p: S.at([0, R.h - 0.45, 0]), color: T.lamp.slice(), range: 18, radius: 0.15 }); }
    const fill = fillRoom(ctx, Math.max(60, budget - furnPrims));
    R.furnStats = { ...ctx.stats, prims: furnPrims, fillPrims: W.prims.length - p0 - furnPrims, fill, budget: Math.round(budget) };
  }
  cur = -1;
  delete W.addPrim; delete W.addPortal;
  // sky and ambient
  W.ambient = T.ambient;
  if (rooms.some(R => R.open)) {
    W.sky = { top: [0.25, 0.45, 0.75], hor: [0.78, 0.84, 0.9], sun: norm([r.range(-0.6, 0.6), 0.75, r.range(0.2, 0.7)]), sunI: 1.15, sunCol: [1, 0.94, 0.82], sunRadius: 0.03 };
    W.fog = { col: [0.72, 0.8, 0.88], density: 0.006 };
  }
  // spawn: the clear spot in room 0 nearest its centre, facing the first door
  const R0 = rooms[0], cand = [];
  for (let x = -R0.w / 2 + 1.5; x <= R0.w / 2 - 1.5; x += 1) for (let z = -R0.d / 2 + 1.5; z <= R0.d / 2 - 1.5; z += 1) cand.push([x, 0.02, z]);
  cand.sort((a, b) => Math.hypot(a[0], a[2]) - Math.hypot(b[0], b[2]));
  const feet = cand.find(c => clearAt(W, 0, [R0.x + c[0], c[1], R0.z + c[2]], 0.25)) || null;
  if (feet) {
    const d0 = R0.doors.length ? R0.doors[0].p : null;
    const yaw = d0 ? Math.atan2(d0.c[0] - (R0.x + feet[0]), d0.c[2] - (R0.z + feet[2])) : 0;
    W.spawn = { p: [R0.x + feet[0], feet[1], R0.z + feet[2]], yaw, s: 1 };
  }
  return { W, spawnOk: !!feet };
}

// ---------------------------------------------------------------- gates
function gates(W, meta, spawnOk) {
  const bad = [];
  if (!spawnOk) bad.push('spawn blocked');
  if (W.prims.length > LIMITS.prims) bad.push('prims ' + W.prims.length);
  if (W.lights.length > LIMITS.lights) bad.push('lights ' + W.lights.length);
  if (!meta.holonomies.connected) bad.push('graph not connected');
  const nt = meta.holonomies.cycles.filter(c => !c.trivial).length;
  if (nt < 2) bad.push('non-trivial cycles ' + nt);
  if (W.prims.some(p => !p.c.every(Number.isFinite) || !p.h.every(Number.isFinite))) bad.push('NaN prim');
  const cp = settle2.left === 0 ? 0 : coplanarPairs2(W).length;
  if (cp) bad.push('coplanar ' + cp);
  return bad;
}

export function generateEstate({ theme = 'monastery', seed = 1, rooms } = {}) {
  if (!THEMES[theme]) throw new Error('unknown theme ' + theme);
  let last = '';
  for (let k = 0; k < LIMITS.attempts; k++) {
    const s = k === 0 ? seed : (Math.imul(seed + 1, 0x9e3779b1) + k * 0x85ebca6b) >>> 0;
    const P = build(theme, s, rooms);
    if (P.fail) { last = P.fail; continue; }
    const { W, spawnOk } = construct(P, theme);
    settle2(W);
    const meta = {
      theme, seed, attempts: k + 1, spawnRoom: 0,
      rooms: P.rooms.map(R => ({ i: R.i, furn: R.furn, centre: R.centre, w: R.w, d: R.d, h: R.h, hm: R.hm, open: R.open, stats: R.furnStats })),
      edges: P.edges.map(e => ({ a: e.a, b: e.b, join: e.join, A: e.A, B: e.B })),
    };
    meta.holonomies = holonomies({ rooms: meta.rooms, edges: meta.edges });
    meta.holonomies.cycles.forEach(c => { c.rooms = c.rooms.slice(); });
    const bad = gates(W, meta, spawnOk);
    if (!bad.length) return { W, meta };
    last = bad.join('; ');
  }
  throw new Error(`generateEstate(${theme}, ${seed}) failed after ${LIMITS.attempts} attempts: ${last}`);
}
