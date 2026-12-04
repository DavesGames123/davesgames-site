// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  gen/tests-gen.mjs - generator gates (node, no GPU)
// ----------------------------------------------------------------------------
//  Run: node tests-gen.mjs        Prints "N passed, M failed".
//  1 holonomies() on a hand-built 3-room loop with known twist, scale, mirror
//  2 sweep: 4 themes x 6 seeds: zero coplanar faces (v2 and v1 check), prims,
//    lights, room tags, determinism, >= 2 non-trivial cycles, connected,
//    clear spawn, every 'both' join walked both ways, trapdoor drop, ramp,
//    density (furnisher + fill prims per floor m2 >= 0.2 in every room) and
//    reach (every door, hut, hole and ramp foot joined on the floor grid)
//  2b density by furnisher: the sweep mean >= 0.6 prims per m2 for each
//  3 coverage: all 13 joins and 8 furnishers appear; TILE = manifest tiles
//  4 time: 20 rooms < 1.5 s (cold run excluded)
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { World, space, link, coplanarPairs, m4mul } from '../../non-euclidean/world.js';
import { generateEstate, THEME_KEYS, clearAt } from './estate.js';
import { JOINS, holonomies, linkMirror } from './joins.js';
import { TILE } from './themes.js';
import { SPEC, FURNISH } from './furnish.js';
import { coplanarPairs2 } from './zfight.js';
import { walkEdge, dropTrapdoor, climbRamp } from './walk.js';
import { reachable } from './fill.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) pass++; else { fail++; if (fail < 60) console.log('FAIL', msg); } };

// ---------------------------------------------------------------- 1 holonomy, hand built
function ring(outHw, inHw, twists, mirrorAt = -1) {
  const W = new World('ring', 'ring'), rooms = [], edges = [];
  const mats = { floor: 0, wall: 0, ceil: 0 }; W.mat([1, 1, 1], 0);
  const ports = [];
  for (let k = 0; k < 3; k++) {
    const S = space(W, [k * 400, 0, 0]);
    const out = S.portal([0, 1, 5], [0, 0, -1], outHw * 2, 2), inn = S.portal([0, 1, -5], [0, 0, 1], inHw * 2, 2);
    ports.push({ out, inn });
    rooms.push({ centre: [k * 400, 1, 0] });
  }
  for (let k = 0; k < 3; k++) {
    const A = ports[k].out, B = ports[(k + 1) % 3].inn;
    if (k === mirrorAt) linkMirror(A, B); else link(A, B, { twist: twists[k] });
    edges.push({ a: k, b: (k + 1) % 3, join: 'test', A, B });
  }
  return holonomies({ rooms, edges });
}
{
  const q = Math.PI / 2;
  let h = ring(1, 1, [q, q, q]);
  ok(h.connected && h.cycles.length === 1, 'ring: one cycle, connected');
  ok(Math.abs(h.cycles[0].angle - q) < 1e-6, `ring 3 x quarter turn: angle ${h.cycles[0].angle} = pi/2 (3pi/2 folded)`);
  ok(Math.abs(h.cycles[0].scale - 1) < 1e-9 && !h.cycles[0].mirror && !h.cycles[0].trivial, 'ring 3 x quarter: scale 1, not mirror, not trivial');
  h = ring(1, 1, [Math.PI / 3, Math.PI / 3, Math.PI / 3]);
  ok(Math.abs(h.cycles[0].angle - Math.PI) < 1e-6, `ring 3 x 60 deg: angle ${h.cycles[0].angle} = pi`);
  h = ring(1, 1, [0, 0, 0]);
  ok(h.cycles[0].angle < 1e-6 && Math.abs(h.cycles[0].shift - 30) < 1e-6 && !h.cycles[0].trivial, 'ring with no twist: angle 0, shift 30 (3 rooms x 10 m of room depth), not trivial');
  h = ring(1, 2, [0, 0, 0]);
  ok(Math.abs(h.cycles[0].scale - 8) < 1e-9, `ring in/out = 2: scale ${h.cycles[0].scale} = 8`);
  h = ring(1, 1, [0, 0, 0], 1);
  ok(h.cycles[0].mirror && !h.cycles[0].trivial, 'ring with one mirror door: loop mirrors');
}

// ---------------------------------------------------------------- 2 sweep
const seeds = [1, 2, 3, 4, 5, 6];
const joinsSeen = new Set(), furnSeen = new Set(), dens = {};
let walks = 0, drops = 0, ramps = 0, estates = 0, maxPrims = 0, maxMs = 0, maxLights = 0, cycles = 0;
for (const theme of THEME_KEYS) for (const seed of seeds) {
  const tag = `${theme}/${seed}`;
  let G;
  const t0 = performance.now();
  try { G = generateEstate({ theme, seed }); } catch (e) { ok(false, `${tag}: ${e.message}`); continue; }
  const ms = performance.now() - t0; maxMs = Math.max(maxMs, ms);
  const { W, meta } = G; estates++;
  maxPrims = Math.max(maxPrims, W.prims.length); maxLights = Math.max(maxLights, W.lights.length);
  ok(coplanarPairs2(W).length === 0, `${tag}: coplanarPairs2 = 0`);
  ok(coplanarPairs(W).length === 0, `${tag}: v1 coplanarPairs = 0`);
  ok(W.prims.length <= 6000, `${tag}: prims ${W.prims.length} <= 6000`);
  ok(W.lights.length <= 40, `${tag}: lights ${W.lights.length} <= 40`);
  ok(W.key === 'estate-' + theme && W.gravity === 'world', `${tag}: key and gravity`);
  ok(W.prims.every(p => Number.isInteger(p.room) && p.room >= 0 && p.room < meta.rooms.length), `${tag}: every prim has p.room`);
  ok(meta.rooms.length >= 8 && meta.rooms.length <= 20, `${tag}: ${meta.rooms.length} rooms`);
  ok(meta.rooms.every((R, i) => R.i === i && R.centre[0] === (i % 5) * 400 && R.centre[2] === Math.floor(i / 5) * 400), `${tag}: slots on the 400 m grid`);
  ok(meta.holonomies.connected, `${tag}: graph connected`);
  const nt = meta.holonomies.cycles.filter(c => !c.trivial).length; cycles += nt;
  ok(nt >= 2, `${tag}: ${nt} non-trivial cycles`);
  ok(clearAt(W, 0, W.spawn.p), `${tag}: spawn clear`);
  ok(W.spawn.s === 1 && W.spawn.p.every(Number.isFinite), `${tag}: spawn finite`);
  ok(meta.edges.every(e => e.A && e.B && e.A.dest === e.B.id && e.B.dest === e.A.id), `${tag}: every edge linked both ways`);
  if (seed === 1) {
    const G2 = generateEstate({ theme, seed });
    ok(JSON.stringify(G2.W.prims) === JSON.stringify(W.prims) && JSON.stringify(G2.meta.rooms) === JSON.stringify(meta.rooms), `${tag}: deterministic`);
  }
  for (const R of meta.rooms) {
    furnSeen.add(R.furn);
    const area = R.w * R.d, n = R.stats.prims + R.stats.fillPrims;
    const D = dens[R.furn] ||= { n: 0, area: 0 }; D.n += n; D.area += area;
    ok(n / area >= 0.2, `${tag}: room ${R.i} ${R.furn}: ${n} prims on ${area.toFixed(0)} m2 >= 0.2 per m2`);
    const a = reachable(W, { i: R.i, x: R.centre[0], z: R.centre[2], w: R.w, d: R.d }, R.stats.fill.walkIns);
    ok(a.ok, `${tag}: room ${R.i} ${R.furn}: every walk-in reachable (cut ${a.cut})`);
  }
  for (const e of meta.edges) {
    joinsSeen.add(e.join);
    const J = JOINS[e.join];
    if (J.walk === 'both') {
      for (const from of ['a', 'b']) {
        const r = walkEdge(W, meta, e, from); walks++;
        ok(r.ok, `${tag}: walk ${e.join} ${e.a}->${e.b} from ${from}: ${r.why}`);
      }
    } else if (J.walk === 'down') {
      const r = dropTrapdoor(W, meta, e); drops++;
      ok(r.ok, `${tag}: trapdoor drop ${e.a}->${e.b}: ${r.why}`);
    }
    if (e.join === 'landing') {
      const r = climbRamp(W, meta, e.a, e.A); ramps++;
      ok(r.ok, `${tag}: ramp room ${e.a}: ${r.why}`);
    }
  }
}

// ---------------------------------------------------------------- 2b density by furnisher
for (const [k, D] of Object.entries(dens)) ok(D.n / D.area >= 0.6, `${k}: ${(D.n / D.area).toFixed(2)} prims per m2 >= 0.6 over the sweep`);

// ---------------------------------------------------------------- 3 coverage and tiles
for (const k of Object.keys(JOINS)) ok(joinsSeen.has(k), `join ${k} appears in the sweep`);
for (const k of Object.keys(FURNISH)) ok(furnSeen.has(k), `furnisher ${k} appears in the sweep`);
ok(Object.keys(SPEC).length === 8 && Object.keys(FURNISH).length === 8 && Object.keys(JOINS).length === 13, '8 furnishers, 13 joins');
const man = JSON.parse(fs.readFileSync(path.join(DIR, '../../../assets/architecture/manifest.json'), 'utf8'));
for (const s of man.sets) ok(TILE[s.id] === s.tile, `TILE ${s.id} = ${s.tile} (got ${TILE[s.id]})`);
ok(Object.keys(TILE).length === man.sets.length, 'TILE has every manifest set and no other');

// ---------------------------------------------------------------- 4 time
let worst = 0;
for (const theme of THEME_KEYS) { const t = performance.now(); const G = generateEstate({ theme, seed: 11, rooms: 20 }); const ms = performance.now() - t; worst = Math.max(worst, ms); ok(G.meta.rooms.length === 20, `${theme}: 20 rooms`); }
ok(worst < 1500, `20 rooms in ${worst.toFixed(0)} ms < 1500`);

console.log(`${estates} estates, ${walks} door walks, ${drops} trapdoor drops, ${ramps} ramps, max prims ${maxPrims}, max lights ${maxLights}, ${cycles} non-trivial cycles, slowest ${maxMs.toFixed(0)} ms, 20-room worst ${worst.toFixed(0)} ms`);
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
