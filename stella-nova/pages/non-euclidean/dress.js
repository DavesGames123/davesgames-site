// ============================================================================
//  NON-EUCLIDEAN WORLDS  ·  dress.js - seeded props and extra portal ways
// ----------------------------------------------------------------------------
//  Shuffle and Re-roll call dressSpace after the space builder. The premade
//  joins stay as they are. dressSpace adds, from the seed:
//    props   crate stacks, columns, planters, lamp posts, tables, plinths
//            with a statue, on floors that are flat and clear
//    bodies  loose crates and balls for the hand tool (main.js makes Bodies)
//    ways    1-2 extra portal pairs on room walls, placed with the portal
//            gun's portalSpot, so they join rooms in new orders
//  A spot is used only if it is clear: away from portals, the spawn and
//  other props, with free room above. Each prop is tested against every prim
//  before it is added. settleFaces runs after, so no new face z-fights.
//
//  grep -n targets: export function dressSpace  function floorSpots
//    function clear  const PROPS  function addWays  export function walkThrough
// ============================================================================
import { add, sub, mulv, dot, len, norm, cross, rotY, I3, link, PF, slotTable, settleFaces, primBounds } from './world.js';
import { hitPrim, portalSpot } from './trace.js';
import { Player, pushOut } from './physics.js';

const UP = [0, 1, 0];

// nearest static prim hit along a ray (no portals)
function cast(prims, o, d, tmax) {
  let best = null;
  for (let i = 0; i < prims.length; i++) {
    const p = prims[i];
    if (p.ghost || (p.pflags & 2)) continue;
    const h = hitPrim(p, o, d);
    if (h && h.t < tmax && (!best || h.t < best.t)) best = { t: h.t, n: h.n, prim: i, p: add(o, mulv(d, h.t)) };
  }
  return best;
}
function inside(prims, q, r = 0.02) {
  for (const p of prims) {
    if (p.ghost || (p.pflags & 2)) continue;
    const [lo, hi] = primBounds(p);
    if (q[0] < lo[0] - r || q[1] < lo[1] - r || q[2] < lo[2] - r || q[0] > hi[0] + r || q[1] > hi[1] + r || q[2] > hi[2] + r) continue;
    if (p.kind === 1) { if (len(sub(q, p.c)) < p.h[0] + r) return true; continue; }
    const R = p.rot, v = sub(q, p.c);
    const l = [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
    if (Math.abs(l[0]) < p.h[0] + r && Math.abs(l[1]) < p.h[1] + r && Math.abs(l[2]) < p.h[2] + r) return true;
  }
  return false;
}

// flat floor spots in each island: { p (floor point), head (free height), island }
function floorSpots(W, r, tries) {
  const T = slotTable(W.prims), out = [];
  for (let k = 0; k < T.n; k++) {
    const lo = T.slots.slice(k * 8, k * 8 + 3), hi = T.slots.slice(k * 8 + 4, k * 8 + 7);
    for (let n = 0; n < tries; n++) {
      const o = [r.range(lo[0] + 0.6, hi[0] - 0.6), 0, r.range(lo[2] + 0.6, hi[2] - 0.6)];
      for (const fy of [0.25, 0.5, 0.75]) {      // a few heights: rooms with steps or levels
        o[1] = lo[1] + (hi[1] - lo[1]) * fy;
        if (inside(W.prims, o, 0.05)) continue;
        const dn = cast(W.prims, o, [0, -1, 0], 40);
        if (!dn || dn.n[1] < 0.99) continue;
        const up = cast(W.prims, add(dn.p, [0, 0.05, 0]), UP, 40);
        const head = up ? up.t : 6;
        if (head < 2.4) continue;
        // flat footprint: four probes at 0.6 m land at the same height
        const flat = [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].every(([x, z]) => {
          const h = cast(W.prims, [dn.p[0] + x, dn.p[1] + 0.4, dn.p[2] + z], [0, -1, 0], 1);
          return h && Math.abs(h.p[1] - dn.p[1]) < 0.01 && h.n[1] > 0.99;
        });
        if (flat) { out.push({ p: dn.p, head, island: k, floor: dn.prim }); break; }
      }
    }
  }
  return out;
}

// is a prop of radius rr and height hh at floor point f clear of prims, portals and spawn?
function clear(W, f, rr, hh, taken) {
  for (const P of W.portals) {
    if (P.off) continue;
    if (len(sub(P.c, f)) < Math.max(P.hw, P.hh) + rr + 1.4) return false;
  }
  if (W.spawn && len(sub(W.spawn.p, f)) < 2.6 * (W.spawn.s || 1) + rr) return false;
  for (const t of taken) if (len(sub(t.p, f)) < t.rr + rr + 0.8) return false;
  const d = rr * Math.SQRT1_2;
  for (const y of [0.15, hh * 0.5, hh - 0.05]) for (const [x, z] of [[0, 0], [rr, 0], [-rr, 0], [0, rr], [0, -rr], [d, d], [d, -d], [-d, d], [-d, -d]])
    if (inside(W.prims, [f[0] + x, f[1] + y, f[2] + z], 0.03)) return false;
  return true;
}

// prop makers: (S, f, r, M, head) -> list of prims; S.box(c, h, mat, rot) and S.sphere(c, rad, mat) build prim specs
const PROPS = {
  crates: { rr: 0.8, hh: 1.6, make(S, f, r, M) {
    const out = [], yaw = r.range(0, Math.PI), R = rotY(yaw);
    const n = r.int(1, 3); let y = 0;
    for (let i = 0; i < n; i++) {
      const s = r.range(0.28, 0.5) * (1 - i * 0.18);
      out.push(S.box(add(f, [r.range(-0.08, 0.08) * i, y + s, r.range(-0.08, 0.08) * i]), [s, s, s], M.wood, rotY(yaw + r.range(-0.4, 0.4))));
      y += 2 * s;
    }
    void R; return out;
  } },
  column: { rr: 0.6, hh: 2.4, make(S, f, r, M, head) {
    const h = Math.min(head, 7) , w = r.range(0.22, 0.38);
    return [S.box(add(f, [0, 0.12, 0]), [w + 0.14, 0.12, w + 0.14], M.stone),
      S.box(add(f, [0, (h - 0.24) / 2 + 0.24, 0]), [w, (h - 0.24) / 2 - 0.0005, w], M.stone2, rotY(Math.PI / 4 * r.int(0, 1)))];
  } },
  planter: { rr: 0.8, hh: 1.6, make(S, f, r, M) {
    const out = [S.box(add(f, [0, 0.3, 0]), [0.55, 0.3, 0.55], M.stone, rotY(r.range(0, Math.PI)))];
    const n = r.int(3, 6);
    for (let i = 0; i < n; i++) {
      const a = r.range(0, 2 * Math.PI), d = r.range(0, 0.25), rad = r.range(0.22, 0.38);
      out.push(S.sphere(add(f, [Math.cos(a) * d, 0.6 + rad * 0.7 + i * 0.12, Math.sin(a) * d]), rad, i % 2 ? M.leaf : M.leaf2));
    }
    return out;
  } },
  lamppost: { rr: 0.5, hh: 2.6, light: true, make(S, f, r, M) {
    const h = r.range(1.6, 2.3);
    return [S.box(add(f, [0, 0.06, 0]), [0.24, 0.06, 0.24], M.metal),
      S.box(add(f, [0, h / 2 + 0.12, 0]), [0.05, h / 2, 0.05], M.metal),
      S.sphere(add(f, [0, h + 0.32, 0]), 0.16, M.glow, { pflags: 2, light: true })];
  } },
  table: { rr: 0.9, hh: 1.3, make(S, f, r, M) {
    const yaw = r.range(0, Math.PI), R = rotY(yaw), ax = [Math.cos(yaw), 0, -Math.sin(yaw)], az = [Math.sin(yaw), 0, Math.cos(yaw)];
    const out = [S.box(add(f, [0, 0.76, 0]), [0.7, 0.04, 0.42], M.wood, R)];
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) out.push(S.box(add(add(f, mulv(ax, 0.6 * sx)), add(mulv(az, 0.33 * sz), [0, 0.36, 0])), [0.04, 0.36, 0.04], M.wood2, R));
    if (r() < 0.7) out.push(S.sphere(add(f, [r.range(-0.3, 0.3), 0.94, 0]), 0.14, M.accent));
    return out;
  } },
  statue: { rr: 0.7, hh: 2.5, make(S, f, r, M) {
    const out = [S.box(add(f, [0, 0.45, 0]), [0.45, 0.45, 0.45], M.stone)];
    let y = 0.9;
    const parts = r.int(2, 4);
    for (let i = 0; i < parts; i++) {
      if (r() < 0.5) { const s = r.range(0.14, 0.3); out.push(S.box(add(f, [0, y + s, 0]), [s, s, s], M.bronze, rotY(r.range(0, 1.5)))); y += 2 * s; }
      else { const s = r.range(0.14, 0.28); out.push(S.sphere(add(f, [0, y + s, 0]), s, M.bronze)); y += 2 * s; }
    }
    return out;
  } },
};

function propMats(W, r) {
  const hue = r(), col = (h, s, l) => { // small hsl
    const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h * 12) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return [f(0), f(8), f(4)];
  };
  return {
    wood: W.mat(col(0.08, 0.45, 0.38), 4, { cell: 0.5 }), wood2: W.mat(col(0.07, 0.4, 0.28), 0),
    stone: W.mat(col(hue, 0.08, 0.62), 1, { cell: 0.5 }), stone2: W.mat(col(hue + 0.05, 0.1, 0.72), 3, { cell: 0.6 }),
    leaf: W.mat(col(0.3, 0.45, 0.32), 0), leaf2: W.mat(col(0.26, 0.5, 0.4), 0),
    metal: W.mat(col(0.6, 0.06, 0.22), 0, { gloss: 0.7 }), bronze: W.mat(col(0.09, 0.55, 0.4), 0, { gloss: 0.8 }),
    glow: W.mat([1, 0.9, 0.72], 0, { emit: 2.4 }), accent: W.mat(col(hue + 0.5, 0.7, 0.55), 0, { gloss: 0.6 }),
  };
}

// walk a player into A from 1.6 m in front: true if it crosses once and comes out in front of B
export function walkThrough(W, A, B) {
  const feet = add(add(A.c, mulv(A.n, 1.6)), mulv(A.u, -A.hh + 0.05));
  const P = new Player({ p: feet, yaw: 0, s: 1 });
  P.F = norm([-A.n[0], 0, -A.n[2]]);
  let crossed = 0; P.onPortal = () => crossed++;
  const sc = { prims: W.prims, portals: W.portals, gravity: W.gravity };
  for (let i = 0; i < 150 && !crossed; i++) P.step(sc, { fwd: 1 }, 1 / 60);
  const q = P.feet();
  return crossed === 1 && dot(sub(q, B.c), B.n) > -0.05 && len(sub(q, B.c)) < 4 * B.s;
}

// extra portal pairs on room walls
function addWays(W, r, spots, want) {
  const walls = [];
  for (const s of r.shuffle(spots.slice())) {
    if (walls.length >= want * 4) break;
    const o = add(s.p, [0, 1.2, 0]), a = r.range(0, 2 * Math.PI), d = [Math.cos(a), 0, Math.sin(a)];
    const h = cast(W.prims, o, d, 30);
    if (!h || Math.abs(h.n[1]) > 0.05 || h.t < 1.6) continue;
    if (W.prims[h.prim].kind !== 0) continue;
    const hw = 0.62 * r.range(0.85, 1.35), hh = hw * (1.08 / 0.62);
    const spot = portalSpot(W.prims, { prim: h.prim, n: h.n, p: h.p }, UP, hw, hh, 1, true);
    if (spot.fail) continue;
    if (W.portals.some(P => !P.off && len(sub(P.c, spot.c)) < Math.max(P.hw, P.hh) + Math.max(hw, hh) + 0.6)) continue;
    if (walls.some(w => len(sub(w.c, spot.c)) < 3)) continue;
    if (W.spawn && len(sub(W.spawn.p, spot.c)) < 2.5) continue;
    walls.push({ ...spot, hw, hh, host: h.prim, island: s.island });
  }
  const made = [];
  const TINTS = [[0.62, 0.42, 1], [0.3, 0.95, 0.75], [1, 0.45, 0.6]];
  for (let i = 0; i + 1 < walls.length && made.length < want; i += 2) {
    const A = walls[i], B = walls[i + 1], tint = TINTS[made.length % TINTS.length];
    const pa = W.addPortal({ c: A.c, r: A.r, u: A.u, n: A.n, hw: A.hw, hh: A.hh, host: A.host, tint, flags: PF.RIM, way: true });
    const pb = W.addPortal({ c: B.c, r: B.r, u: B.u, n: B.n, hw: B.hw, hh: B.hh, host: B.host, tint, flags: PF.RIM, way: true });
    link(pa, pb);
    if (walkThrough(W, pa, pb) && walkThrough(W, pb, pa)) { made.push([pa.id, pb.id]); continue; }
    W.portals.length -= 2;           // not walkable both ways: take the pair back
    i -= 1;                          // and try the next wall as a partner for B
  }
  return made;
}

// r: an rng from spaces.js. Returns { props, bodies, ways }.
export function dressSpace(W, r, { props = 10, bodies = 4, ways = 2 } = {}) {
  const M = propMats(W, r);
  const spots = floorSpots(W, r, 40);
  const res = { props: 0, bodies: [], ways: [] };
  // ways first: props then keep clear of the new portals
  res.ways = addWays(W, r, spots, ways);
  const taken = [];
  const kinds = Object.keys(PROPS);
  const S = {
    box: (c, h, mat, rot = I3()) => ({ kind: 0, c, h, rot, mat, ps: 1, dressed: true }),
    sphere: (c, rad, mat, o = {}) => ({ kind: 1, c, h: [rad, rad, rad], rot: I3(), mat, ps: 1, pflags: o.pflags || 0, glow: !!o.light, dressed: true }),
  };
  for (const s of r.shuffle(spots.slice())) {
    if (res.props >= props) break;
    const kind = r.pick(kinds), K = PROPS[kind];
    if (K.light && W.lights.length >= 20) continue;
    if (!clear(W, s.p, K.rr, Math.min(K.hh, s.head - 0.2), taken)) continue;
    const parts = K.make(S, s.p, r, M, s.head);
    for (const p of parts) {
      W.addPrim(p);
      if (p.glow) W.lights.push({ p: p.c.slice(), color: [1.2, 0.98, 0.76], range: 9 });
    }
    taken.push({ p: s.p, rr: K.rr });
    res.props++;
  }
  // loose bodies for the hand tool, on clear floor
  for (const s of r.shuffle(spots.slice())) {
    if (res.bodies.length >= bodies) break;
    if (!clear(W, s.p, 0.5, 1.2, taken)) continue;
    const ball = r() < 0.4, size = ball ? 0.28 : 0.32, c = add(s.p, [0, size + 0.02, 0]);
    if (W.prims.some(p => pushOut(p, c, size * 1.5))) continue;
    res.bodies.push({ shape: ball ? 'ball' : 'box', c, size });
    taken.push({ p: s.p, rr: 0.5 });
  }
  settleFaces(W);
  return res;
}
