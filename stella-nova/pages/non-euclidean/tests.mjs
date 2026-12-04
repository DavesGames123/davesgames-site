// ============================================================================
//  NON-EUCLIDEAN WORLDS  ·  tests.mjs - node checks (no browser, no GPU)
// ----------------------------------------------------------------------------
//  Run: NODE_PATH=<dir>/node_modules node tests.mjs   (jsdom 24 for part 9)
//  1 markup: guard order, wishlist, [hidden] rule, credit link
//  2 portal maths: link inverse, front-to-front map, scale, twist, mirror
//  3 every space x 6 seeds: finite, all portals linked, hw/hh ratio kept,
//    spawn clear of solids, sizes inside budget   3b slot islands for ray culling
//  3c z-fight: zero coplanar same-facing overlaps after settleFaces
//  3d Shuffle dressing: props, bodies, extra ways (walked both ways)
//  4 walks: pocket hut door, endless hall loop, droste shrink, pillar rooms
//    count, penrose drop, quarter-turn gravity, three-corners closure
//  5 CPU trace through portals   6 portal-gun host skip (walk into a wall)
//  7 bodies fall and cross a portal with scale   8 WGSL: struct sizes, naga
//  9 no-WebGPU boot shows #nogpu   10 saver plan + steer
//  Prints "N passed, M failed".
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as Wm from './world.js';
import { SPACES, buildSpace, shuffleSpace } from './spaces.js';
import { trace, castPoint, portalSpot } from './trace.js';
import { Player, Body, stepBodies, pushOut } from './physics.js';
import { makePlan, steer } from './saver.js';
import { walkThrough } from './dress.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const vnear = (a, b, e = 1e-6) => a.every((v, i) => near(v, b[i], e));
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');
const { link, mirror, m4mul, m4p, m4d, I4, World, space, PF } = Wm;

// 1 ---------------------------------------------------------------- markup
{
  const html = read('index.html'), css = read('style.css');
  ok(html.indexOf('gpu-guard.js') < html.indexOf('wishlist.js') && html.indexOf('wishlist.js') < html.indexOf('main.js'), 'guard then wishlist then main');
  ok(/\[hidden\]\s*\{\s*display:\s*none\s*!important/.test(css), '[hidden] rule');
  ok(html.includes('https://github.com/HackerPoet/NonEuclidean'), 'credit link to the idea');
  for (const id of ['view', 'nogpu', 'loading', 'dock', 'panel', 'space-list', 'b-shuffle', 'b-tool', 's-blue', 's-orange', 's-twist', 's-hops', 'items'])
    ok(html.includes(`id="${id}"`), 'element #' + id);
  ok(!/Liquid Glass|KaTeX/.test(html), 'no banned names');
}

// 2 ---------------------------------------------------------------- portal maths
{
  const W = new World('t', 't'), S = space(W);
  const a = S.portal([0, 1, 5], [0, 0, -1], 2, 3), b = S.portal([100, 2, 0], [1, 0, 0], 4, 6);
  link(a, b);
  ok(vnear(m4mul(a.M, b.M), I4(), 1e-9), 'b.M is the inverse of a.M');
  ok(near(a.s, 2) && near(b.s, 0.5), 'scale = size ratio');
  ok(vnear(m4p(a.M, a.c), b.c, 1e-9), 'centre maps to centre');
  ok(vnear(Wm.norm(m4d(a.M, Wm.mulv(a.n, -1))), b.n, 1e-9), 'into a = out of b front');
  ok(vnear(m4p(a.M, Wm.add(a.c, Wm.mulv(a.r, 1))), Wm.add(b.c, Wm.mulv(b.r, -2)), 1e-9), 'right edge maps mirrored and scaled');
  ok(near(Wm.m4scale(a.M), 2, 1e-9), 'm4scale');
  const c = S.portal([0, 0, 0], [0, 0, 1], 2, 2), d = S.portal([50, 0, 0], [0, 0, -1], 2, 2);
  link(c, d, { twist: Math.PI / 2 });
  const upOut = Wm.norm(m4d(c.M, [0, 1, 0]));
  ok(near(Math.abs(Wm.dot(upOut, [0, 1, 0])), 0, 1e-9) && near(Wm.len(upOut), 1, 1e-9), 'twist 90 turns up sideways');
  const m = S.portal([0, 0, 0], [0, 0, 1], 2, 2); mirror(m);
  ok(vnear(m4d(m.M, [0.3, 0.2, -1]), [0.3, 0.2, 1], 1e-9), 'mirror reflects depth only');
  ok(m.flags & PF.MIRROR, 'mirror flag');
}

// 3 ---------------------------------------------------------------- spaces
const SEEDS = [1, 2, 3, 7, 99, 12345];
for (const [key] of SPACES) for (const seed of SEEDS) {
  const W = buildSpace(key, seed), tag = `${key}#${seed}`;
  ok(W.prims.length > 0 && W.prims.length < 400, tag + ' prim budget ' + W.prims.length);
  ok(W.portals.length < 48, tag + ' portal budget');
  ok(W.prims.every(p => [...p.c, ...p.h, ...p.rot].every(Number.isFinite) && p.h.every(v => v >= 0)), tag + ' finite prims');
  ok(W.portals.every(p => p.dest >= 0 && !(p.flags & PF.UNLINKED)), tag + ' all portals linked');
  ok(W.portals.every(p => p.M.every(Number.isFinite)), tag + ' finite maps');
  ok(W.portals.every(p => { if (p.dest === p.id) return true; const q = W.portals[p.dest]; return near(q.hw / p.hw, q.hh / p.hh, 1e-6); }), tag + ' portal pairs keep aspect');
  ok(W.mats.length < 64 && W.lights.length <= 24, tag + ' mats/lights budget');
  const P = new Player(W.spawn), sc = { prims: W.prims, portals: W.portals, gravity: W.gravity };
  const hits = [0.3, 0.75, 1.3].map(off => W.prims.filter(p => pushOut(p, Wm.sub(P.eye, [0, off * P.s, 0]), 0.2 * P.s)).length);
  ok(hits.every(n => n === 0), tag + ' spawn clear ' + hits);
  // standing still for 2 s keeps you on the ground near the spawn
  for (let i = 0; i < 120; i++) P.step(sc, {}, 1 / 60);
  ok(P.grounded || W.gravity === 'portal', tag + ' grounded at spawn');
  ok(Wm.len(Wm.sub(P.feet(), W.spawn.p)) < 0.6 * W.spawn.s, tag + ' stays at spawn');
}
ok(new Set(SEEDS.map(s => buildSpace('labyrinth', s).portals.length)).size > 1, 'labyrinth varies by seed');
ok(JSON.stringify(buildSpace('labyrinth', 5).prims.map(p => p.c)) === JSON.stringify(buildSpace('labyrinth', 5).prims.map(p => p.c)), 'labyrinth is seeded');
{
  const seen = new Set(); for (let i = 0; i < 60; i++) seen.add(shuffleSpace(i * 7919).key);
  ok(seen.size >= 9 && !seen.has('portal-yard'), 'shuffle covers the spaces ' + seen.size);
}

// 3b --------------------------------------------------------------- slot islands (ray culling, labyrinth lag 2026-12-03)
for (const [key] of SPACES) {
  const W = buildSpace(key, 7), T = Wm.slotTable(W.prims), tag = 'slots ' + key;
  const box = k => ({ lo: [...T.slots.slice(k * 8, k * 8 + 3)], hi: [...T.slots.slice(k * 8 + 4, k * 8 + 7)], a: T.slots[k * 8 + 3], n: T.slots[k * 8 + 7] });
  ok(T.order.length === W.prims.length && new Set(T.order).size === W.prims.length, tag + ' order is a permutation');
  let covered = 0, inside = true, disjoint = true;
  for (let k = 0; k < T.n; k++) {
    const B = box(k); covered += B.n;
    for (const id of T.order.slice(B.a, B.a + B.n)) { const [lo, hi] = Wm.primBounds(W.prims[id]); if (lo.some((v, i) => v < B.lo[i]) || hi.some((v, i) => v > B.hi[i])) inside = false; }
    for (let j = k + 1; j < T.n; j++) { const C = box(j); if (B.lo.every((v, i) => v <= C.hi[i]) && C.lo.every((v, i) => v <= B.hi[i])) disjoint = false; }
  }
  ok(covered === W.prims.filter(p => !p.ghost).length, tag + ' every live prim in one island');
  ok(inside, tag + ' island boxes hold their prims');
  ok(disjoint, tag + ' island boxes do not overlap');
}
ok(Wm.slotTable(buildSpace('labyrinth', 7).prims).n >= 4, 'labyrinth splits into one island per room');
// 3c z-fight: no two surfaces share a plane, face the same way and overlap (box/box and box/portal)
{
  let raw = 0;
  for (const [key] of SPACES) raw += Wm.coplanarPairs(buildSpace(key, 7, { settle: false })).length;
  ok(raw > 300, 'checker finds the raw builder overlaps (' + raw + ')');
  for (const [key] of SPACES) for (const seed of SEEDS) {
    const P = Wm.coplanarPairs(buildSpace(key, seed));
    ok(P.length === 0, `zfight ${key}#${seed}: ${P.length} pairs` + (P[0] ? ` e.g. prim ${P[0].A.i ?? 'portal ' + P[0].A.portal} / ${P[0].B.i ?? 'portal ' + P[0].B.portal} area ${P[0].area.toFixed(4)}` : ''));
  }
  const W = buildSpace('penrose-stairs', 7), raw2 = Wm.coplanarPairs(buildSpace('penrose-stairs', 7, { settle: false }));
  ok(raw2.some(p => p.A.portal != null || p.B.portal != null), 'checker sees the penrose step face in the portal plane');
}

// 3d --------------------------------------------------------------- Shuffle dressing (dress.js)
{
  let props = 0, ways = 0, walked = 0, tried = 0;
  for (const [key] of SPACES) for (const seed of [1, 2, 3]) {
    const W = buildSpace(key, seed, { dress: true }), tag = `dress ${key}#${seed}`, D = W.dress;
    props += D.props; ways += D.ways.length;
    ok(Wm.coplanarPairs(W).length === 0, tag + ' no z-fight after dressing');
    ok(W.portals.every(p => p.dest >= 0 && !(p.flags & PF.UNLINKED)), tag + ' all portals linked');
    ok(W.lights.length <= 24 && W.mats.length < 64 && W.prims.length < 400, tag + ' budgets');
    const P0 = new Player(W.spawn), hits = [0.3, 0.75, 1.3].map(off => W.prims.filter(p => pushOut(p, Wm.sub(P0.eye, [0, off * P0.s, 0]), 0.2 * P0.s)).length);
    ok(hits.every(n => n === 0), tag + ' spawn still clear');
    ok(D.bodies.every(b => !W.prims.some(p => pushOut(p, b.c, b.size * 0.9))), tag + ' bodies start clear');
    // walk into each new way from 1.6 m in front: the player crosses it and comes out in front of its partner
    for (const [ia, ib] of D.ways) for (const [x, y] of [[ia, ib], [ib, ia]]) {
      const A = W.portals[x], B = W.portals[y]; tried++;
      // after all props are in: a prop placed later must not block the way
      if (walkThrough(W, A, B)) walked++; else console.log(`  way ${key}#${seed} ${x}->${y} is blocked`);
    }
  }
  ok(props >= 150, 'Shuffle dressing adds props: ' + props);
  ok(ways >= 25, 'Shuffle dressing adds extra ways: ' + ways);
  ok(walked === tried, `every extra way is walkable both ways: ${walked}/${tried}`);
}

// 4 ---------------------------------------------------------------- walks
function walk(W, P, secs, inp = { fwd: 1 }, each) {
  const sc = { prims: W.prims, portals: W.portals, gravity: W.gravity };
  let n = 0; P.onPortal = () => n++;
  for (let i = 0; i < secs * 60; i++) { P.step(sc, typeof inp === 'function' ? inp(i) : inp, 1 / 60); if (each) each(P, i); }
  return n;
}
const slotOf = P => Math.round(P.eye[0] / 400);
{
  const W = buildSpace('pocket-hut', 3), P = new Player(W.spawn);
  const n = walk(W, P, 4);
  ok(n === 1 && slotOf(P) === 1, `pocket hut: walked into the hall (portals ${n}, slot ${slotOf(P)})`);
  ok(P.eye[2] > 400 * 0 + 1 && P.eye[1] > 1 && P.eye[1] < 2.2, 'pocket hut: on the hall floor');
}
{
  const W = buildSpace('endless-hall', 4), P = new Player(W.spawn);
  const z0 = W.portals[0].c[2];
  const n = walk(W, P, 20);
  ok(n >= 2, 'endless hall: looped ' + n + ' times');
  ok(P.eye[2] > 0 && P.eye[2] < z0 + 0.01 && Math.abs(P.eye[0]) < 3, 'endless hall: still inside the hall');
}
{
  const W = buildSpace('droste-room', 8), P = new Player(W.spawn);
  const k = W.portals[1].hw / W.portals[0].hw;
  const n = walk(W, P, 6);
  ok(n === 1 && near(P.s, k, 1e-9), `droste: one pass shrinks you to ${k.toFixed(3)} (s ${P.s.toFixed(3)})`);
  const n2 = walk(W, P, 4, { fwd: -1 });
  ok(n2 === 1 && near(P.s, 1, 1e-9), 'droste: back out the small door grows you back');
}
{
  const W = buildSpace('pillar-rooms', 2), k = W.portals.length / 2, P = new Player(W.spawn);
  // spawn (4, 0, -4) facing +z: walk north across the seam
  const n = walk(W, P, 2);
  ok(n === 1 && slotOf(P) === 1 % k, `pillar rooms: north across the seam -> room ${slotOf(P)} of ${k}`);
  const n2 = walk(W, P, 2, { fwd: -1 });
  ok(n2 === 1 && slotOf(P) === 0, 'pillar rooms: back south -> room 0');
}
{
  const W = buildSpace('penrose-stairs', 5), top = W.portals[0], bot = W.portals[1];
  const P = new Player({ p: [top.c[0], top.c[1] - top.hh, top.c[2] + 2], yaw: Math.PI, s: 1 });
  const y0 = P.eye[1];
  const n = walk(W, P, 1.5);
  ok(n === 1 && near(P.eye[1], y0 - (top.c[1] - bot.c[1]), 0.3), `penrose: the last flight drops you ${(top.c[1] - bot.c[1]).toFixed(2)} m unseen`);
  // walk the whole square: 4 flights, turning left at each corner (counter-clockwise from above is +x, +z, -x, -z)
  const W2 = buildSpace('penrose-stairs', 5), Q = new Player(W2.spawn);
  const sc = { prims: W2.prims, portals: W2.portals, gravity: 'world' }, ys = [];
  let crossed = 0; Q.onPortal = () => crossed++;
  const corners = [[8, -8], [8, 8], [-8, 8], [-8, -8]];
  for (const [cx, cz] of corners) {
    for (let i = 0; i < 60 * 8; i++) {
      const to = Wm.norm([cx - Q.eye[0], 0, cz - Q.eye[2]]);
      Q.F = to;
      Q.step(sc, { fwd: 1 }, 1 / 60);
      if (Math.hypot(cx - Q.eye[0], cz - Q.eye[2]) < 0.6) break;
    }
    ys.push(+Q.feet()[1].toFixed(2));
  }
  ok(crossed === 1 && near(ys[3], 0, 0.05) && ys[0] > 0.5 && ys[1] > ys[0] && ys[2] > ys[1], 'penrose: up, up, up, and home at y 0: ' + ys);
}
{
  const W = buildSpace('quarter-turn', 6), P = new Player(W.spawn);
  const twist = W.portals[0].twist;
  const laps = walk(W, P, 6);
  const expect = Math.cos(twist * laps);
  ok(near(Wm.dot(P.U, [0, 1, 0]), expect, 1e-6), `quarter turn: up turned ${laps} x ${(twist * 180 / Math.PI).toFixed(0)} deg (U ${P.U.map(v => v.toFixed(2))})`);
  ok(P.grounded, 'quarter turn: standing on the new floor');
}
{
  // three corners: walk each leg, turn right, walk into the end portal; n legs bring you home
  for (const seed of SEEDS) {
    const W = buildSpace('three-corners', seed), n = W.portals.length / 2, P = new Player(W.spawn);
    const sc = { prims: W.prims, portals: W.portals, gravity: 'world' };
    let crossed = 0, turns = 0; P.onPortal = () => crossed++;
    for (let leg = 0; leg < n; leg++) {
      const o = slotOf(P) * 400, c0 = crossed;
      for (const [tx, tz, untilCross] of [[o, 11.5, false], [o - 20, 11.5, true]]) {
        for (let i = 0; i < 60 * 8; i++) {
          if (untilCross ? crossed > c0 : Math.hypot(tx - P.eye[0], tz - P.eye[2]) < 0.4) break;
          P.F = Wm.norm([tx - P.eye[0], 0, tz - P.eye[2]]);
          P.step(sc, { fwd: 1 }, 1 / 60);
        }
        if (!untilCross) turns++;
      }
    }
    ok(crossed === n && slotOf(P) === 0 && turns === n && near(P.F[2], 1, 0.05), `three corners (n ${n}): ${n} right turns and home, slot ${slotOf(P)}`);
  }
}

// 5 ---------------------------------------------------------------- CPU trace
{
  const W = buildSpace('endless-hall', 4), P = new Player(W.spawn);
  const sc = { prims: W.prims, portals: W.portals };
  const r = trace(sc, P.eye, [0, 0, 1], { maxHops: 8 });
  ok(r.path.length >= 1, 'trace down the hall goes through the end portal (' + r.kind + ', hops ' + r.hops + ')');
  const W2 = buildSpace('droste-room', 8), P2 = new Player(W2.spawn);
  const r2 = trace({ prims: W2.prims, portals: W2.portals }, P2.eye, [0, 0, 1], { maxHops: 6 });
  ok(r2.hops === 6 && r2.kind === 'hops', 'droste: a ray down the middle never lands (' + r2.kind + ' ' + r2.hops + ')');
  const cp = castPoint(sc, P.eye, [0, 0, 1], 100, 0);
  ok(cp.blocked === false && Wm.len(Wm.sub(m4p(cp.M, P.eye), P.eye)) > 1, 'castPoint carries through portals');
}

// 6 ---------------------------------------------------------------- portal on a wall
{
  const W = new World('w', 'w'), S = space(W), m = W.mat([0.5, 0.5, 0.5]);
  S.slab([-10, -0.4, -10], [10, 0, 10], m);
  const wall = S.slab([-10, 0, 5], [10, 4, 5.4], m);
  S.slab([-10, 0, -5.4], [10, 4, -5], m);
  const a = S.portal([0, 1.1, 4.996], [0, 0, -1], 1.3, 2.2); a.host = wall.id;
  const b = S.portal([4, 1.1, -4.996], [0, 0, 1], 1.3, 2.2); b.host = W.prims.length - 1;
  link(a, b);
  const P = new Player({ p: [0, 0, 2], yaw: 0, s: 1 });
  const n = walk(W, P, 1.2);
  ok(n === 1 && P.eye[2] > -5 && P.eye[2] < 0 && Math.abs(P.eye[0] - 4) < 0.5, `walk into a wall portal comes out of the other (z ${P.eye[2].toFixed(2)})`);
  a.off = true;
  const Q = new Player({ p: [0, 0, 2], yaw: 0, s: 1 });
  walk(W, Q, 3);
  ok(Q.eye[2] < 5 - 0.29, 'with the portal off the wall stops you');
}

// 7 ---------------------------------------------------------------- bodies
{
  const W = buildSpace('droste-room', 8), sc = { prims: W.prims, portals: W.portals };
  const b = new Body('ball', [0, 3, 6], 0.3, 0, 1);
  for (let i = 0; i < 180; i++) stepBodies([b], sc, 1 / 60);
  ok(near(b.c[1], 0.3, 0.03), 'ball comes to rest on the floor (y ' + b.c[1].toFixed(3) + ')');
  const far = W.portals[0];
  const c = new Body('box', [far.c[0], 0.4, far.c[2] - 1], 0.3, 0, 1); c.vel = [0, 0, 6];
  for (let i = 0; i < 60; i++) stepBodies([c], sc, 1 / 60);
  ok(near(c.s, W.portals[0].s, 1e-9), 'crate through the far door shrinks with the map');
}

// 7b --------------------------------------------------------------- review fixes (headless run 2026-12-03)
{
  // a held object is never hit by the carry ray (it pulled itself into the camera)
  const W = buildSpace('droste-room', 7), P = new Player(W.spawn);
  const b = new Body('box', Wm.add(P.eye, [0, 0, 1.5]), 0.32, 0, 1); b.held = true;
  const sc = { prims: W.prims.concat([b.prim()]), portals: W.portals };
  const cp = castPoint(sc, P.eye, [0, 0, 1], 1.7, 0.35);
  ok(cp.p[2] - P.eye[2] > 1.6, 'carry ray passes the held crate (z ahead ' + (cp.p[2] - P.eye[2]).toFixed(2) + ')');
  // portal gun on the yard block next to the stairs slides clear of the steps
  const Y = buildSpace('portal-yard', 7);
  const blk = Y.prims.findIndex(p => p.c[2] === 10 && p.h[1] === 1.5);
  const hitP = [-0.2, 1.4, 8], spot = portalSpot(Y.prims, { prim: blk, p: hitP, n: [0, 0, -1] }, [0, 1, 0], 0.62, 1.08, 1, true);
  const stairs = Y.prims.filter(p => p.c[2] === 7.25);
  const clear = !spot.fail && stairs.every(st => spot.c[0] - 0.62 >= st.c[0] + st.h[0] - 1e-6 || spot.c[0] + 0.62 <= st.c[0] - st.h[0] + 1e-6 || spot.c[1] - 1.08 >= st.c[1] + st.h[1] - 1e-6);
  ok(clear, 'portal slides clear of the stairs (x ' + (spot.c ? spot.c[0].toFixed(2) : spot.fail) + ')');
  ok(spot.c && Math.abs(spot.c[1] - 1.1) < 0.05, 'wall portal stands on the floor (y ' + (spot.c ? spot.c[1].toFixed(2) : '-') + ')');
  const P2 = new Player({ p: [spot.c[0], 0, 5], yaw: 0, s: 1 });
  const a = Y.addPortal({ c: spot.c, r: spot.r, u: spot.u, n: spot.n, hw: 0.62, hh: 1.08, host: blk });
  const o = Y.addPortal({ c: [19.996, 1.1, 0], r: [0, 0, 1], u: [0, 1, 0], n: [-1, 0, 0], hw: 0.62, hh: 1.08, host: Y.prims.findIndex(p => p.c[0] === 20.5) });
  link(a, o);
  const n = walk(Y, P2, 1.5);
  ok(n === 1 && P2.eye[0] < 19.9 && P2.eye[0] > 15, 'walk into the gun portal on the block, out of the wall (x ' + P2.eye[0].toFixed(2) + ')');
}

// 8 ---------------------------------------------------------------- WGSL
{
  const src = read('trace.wgsl');
  const size = name => { const m = src.match(new RegExp('struct ' + name + ' \\{([^}]*)\\}')); return m ? (m[1].match(/vec4[fu]/g) || []).length * 4 : -1; };
  ok(size('Prim') === Wm.FLOATS_PRIM, 'Prim layout ' + size('Prim'));
  ok(size('Mat') === Wm.FLOATS_MAT, 'Mat layout');
  ok(size('Portal') === Wm.FLOATS_PORTAL, 'Portal layout');
  ok(size('Light') === Wm.FLOATS_LIGHT, 'Light layout');
  ok(size('Uni') * 4 === 192, 'uniform block 192 bytes');
  ok(!/[^(]\b\w+\s*&&[^()]*\|\|/.test(src), 'no unparenthesised && || mix (Tint)');
  const naga = path.join(process.env.HOME, '.cargo/bin/naga');
  if (fs.existsSync(naga)) {
    let out = ''; try { out = execFileSync(naga, [path.join(DIR, 'trace.wgsl')], { encoding: 'utf8' }); } catch (e) { out = String(e.stdout || e); }
    ok(/Validation successful/.test(out), 'naga validates trace.wgsl');
  } else console.log('skip: naga not found');
  const flags = src.match(/const PF_(\w+) = (\d+)u/g).map(s => s.match(/PF_(\w+) = (\d+)/).slice(1));
  ok(flags.every(([k, v]) => Wm.PF[k] === +v), 'portal flags match world.js');
}

// 9 ---------------------------------------------------------------- no-WebGPU boot
try {
  const require = createRequire(import.meta.url);
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM(read('index.html').replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g, ''), { url: 'http://localhost/pages/non-euclidean/', pretendToBeVisual: true });
  const g = globalThis, w = dom.window;
  for (const k of ['window', 'document', 'navigator', 'location', 'history', 'HTMLElement', 'matchMedia', 'requestAnimationFrame', 'cancelAnimationFrame', 'addEventListener', 'innerWidth', 'innerHeight', 'URLSearchParams'])
    try { Object.defineProperty(g, k, { value: k === 'matchMedia' ? (() => ({ matches: false })) : (typeof w[k] === 'function' && !/^[A-Z]/.test(k) ? w[k].bind(w) : w[k]), configurable: true, writable: true }); } catch (e) { /* read-only */ }
  g.fetch = async () => ({ text: async () => read('trace.wgsl') });
  let err = null;
  try { await import(pathToFileURL(path.join(DIR, 'main.js')).href + '?t=' + Date.now()); await new Promise(r => setTimeout(r, 50)); } catch (e) { err = e; }
  ok(!err, 'main.js imports without WebGPU ' + (err ? err.stack : ''));
  ok(w.document.getElementById('nogpu').hidden === false, '#nogpu is shown without WebGPU');
  ok(w.document.querySelectorAll('#space-list button').length === SPACES.length, 'space list built');
  ok(w.document.getElementById('h-name').textContent.includes('Pocket Hut'), 'default space named in the HUD');
  ok(typeof w.snSaver === 'object' || typeof g.window.snSaver === 'object', 'snSaver installed');
  // 9b touch input (phone review 2026-12-03): the frame loop does not run here, so look and touch state stay readable
  const ne = w.__ne, doc = w.document, cv = doc.getElementById('view');
  const ev = (el, type, props) => { const e = new w.Event(type, { bubbles: true, cancelable: true }); for (const k in props) Object.defineProperty(e, k, { value: props[k] }); el.dispatchEvent(e); return e; };
  const tch = (el, type, id, x, y, extra) => ev(el, type, { changedTouches: [{ identifier: id, clientX: x, clientY: y, ...extra }] });
  ok(ne && ne.touch && ne.look, '__ne exposes touch and look');
  // stick: left low touch walks, drift inside the dead zone does not, blur releases it
  const W0 = w.innerWidth, H0 = w.innerHeight;
  tch(cv, 'touchstart', 1, 0.1 * W0, 0.8 * H0);
  tch(cv, 'touchmove', 1, 0.1 * W0 + 3, 0.8 * H0);
  ok(ne.touch.strafe === 0 && ne.touch.fwd === 0, 'stick dead zone ignores 3 px drift');
  tch(cv, 'touchmove', 1, 0.1 * W0, 0.8 * H0 - 40);
  ok(ne.touch.fwd > 0.5, 'stick up walks forward ' + ne.touch.fwd);
  w.dispatchEvent(new w.Event('blur'));
  ok(ne.touch.fwd === 0 && ne.touch.strafe === 0 && doc.getElementById('stick').hidden, 'blur releases the stick');
  tch(cv, 'touchend', 1, 0, 0);
  // look gain: a swipe of 0.75 x screen width turns 180 degrees at look speed 1
  ne.look.dx = 0;
  tch(cv, 'touchstart', 2, 0.7 * W0, 0.5 * H0);
  tch(cv, 'touchmove', 2, 0.7 * W0 - 0.75 * W0 * 0.2, 0.5 * H0);
  tch(cv, 'touchend', 2, 0, 0);
  ok(near(Math.abs(ne.look.dx) * 0.0024 * ne.opt.sens, Math.PI * 0.2, 1e-6), 'touch look gain: 0.75 width = 180 deg ' + ne.look.dx);
  ne.look.dx = ne.look.dy = 0;
  // jump: pointercancel and lostpointercapture release it
  const jb = doc.getElementById('b-jump');
  ev(jb, 'pointerdown', { pointerId: 5, pointerType: 'touch' });
  ok(ne.touch.jump === true, 'jump press');
  ev(jb, 'pointercancel', { pointerId: 5, pointerType: 'touch' });
  ok(ne.touch.jump === false, 'pointercancel releases jump');
  // fly: Down button shows only while flying and drives touch.down
  const bd = doc.getElementById('b-down');
  ok(bd && bd.hidden, 'Down hidden while walking');
  doc.getElementById('t-fly').click();
  ok(bd && !bd.hidden, 'Down shown while flying');
  if (bd) { ev(bd, 'pointerdown', { pointerId: 6, pointerType: 'touch' }); ok(ne.touch.down === true, 'Down press'); ev(bd, 'pointerup', { pointerId: 6, pointerType: 'touch' }); ok(ne.touch.down === false, 'Down release'); }
  doc.getElementById('t-fly').click();
  ok(bd && bd.hidden, 'Down hidden again after fly off');
  // one tap = one use, for a finger and for a pencil (Safari sends a stylus as touch and as pen)
  let u = ne.uses;
  tch(cv, 'touchstart', 3, 0.5 * W0, 0.5 * H0); tch(cv, 'touchend', 3, 0.5 * W0, 0.5 * H0);
  ok(ne.uses === u + 1, 'finger tap uses the tool once');
  u = ne.uses;
  ev(cv, 'pointerdown', { pointerId: 9, pointerType: 'pen', button: 0, clientX: 0.5 * W0, clientY: 0.5 * H0 });
  tch(cv, 'touchstart', 4, 0.5 * W0, 0.5 * H0, { touchType: 'stylus' });
  tch(cv, 'touchend', 4, 0.5 * W0, 0.5 * H0, { touchType: 'stylus' });
  ev(cv, 'pointerup', { pointerId: 9, pointerType: 'pen', button: 0, clientX: 0.5 * W0, clientY: 0.5 * H0 });
  ok(ne.uses === u + 1, 'pencil tap uses the tool once, not twice: ' + (ne.uses - u));
} catch (e) { if (/Cannot find module 'jsdom'/.test(e.message)) console.log('skip 9: set NODE_PATH to a jsdom install'); else { fail++; console.log('FAIL 9 ' + e.stack); } }

// 10 --------------------------------------------------------------- saver
{
  const a = makePlan(42, 20), b = makePlan(42, 20);
  ok(JSON.stringify(a) === JSON.stringify(b), 'saver plan is seeded');
  ok(a.every((s, i) => i === 0 || s.key !== a[i - 1].key), 'no space twice in a row');
  ok(a.every(s => s.dur >= 10 && s.dur <= 18.5), 'shot lengths 10-18 s');
  ok(steer([5, 5, 0.5, 9, 9]) > 0 && steer([9, 9, 0.5, 5, 5]) < 0, 'steer turns to the open side');
}

console.log(`${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
