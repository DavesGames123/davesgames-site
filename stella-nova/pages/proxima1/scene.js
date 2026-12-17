// ============================================================================
//  Proxima-1 page  ·  scene.js — our toy scenes on top of physics2d.js
// ----------------------------------------------------------------------------
//  MATERIALS   density, friction, bounce: our own round numbers, not data
//  decompose   a grid mask of an armchair into convex collider pieces
//  buildRoom   Figure 1: a small room, one item per role
//  buildCup    Figure 2: the armchair as a fixed collider, balls dropped in
//  buildPush   Figure 3: a puck hits a block of true or guessed mass
//
//  grep -n: "MATERIALS"  "function decompose"  "function buildRoom"
//           "function buildCup"  "function buildPush"  "function slideAnalytic"
// ============================================================================
import { World, makeBody, makeRng, rect, ngon, hull, polyArea, setStatic } from './physics2d.js';

export const MATERIALS = {
  wood:     { label: 'wood',       density: 600,  mu: 0.5,  e: 0.15 },
  steel:    { label: 'steel',      density: 7800, mu: 0.4,  e: 0.1 },
  ceramic:  { label: 'ceramic',    density: 2400, mu: 0.45, e: 0.1 },
  cardboard:{ label: 'cardboard',  density: 180,  mu: 0.55, e: 0.05 },
  foam:     { label: 'foam',       density: 60,   mu: 0.8,  e: 0.3 },
  paper:    { label: 'paper',      density: 700,  mu: 0.45, e: 0.05 },
  frame:    { label: 'hollow wood frame', density: 55, mu: 0.5, e: 0.1 },
};
export const ROLES = ['movable', 'support', 'fixed', 'excluded'];

// ── the armchair, as a mask of 0.09 m cells (side view, back on the left) ──
export const CHAIR_MASK = [
  'XXX.........',
  'XXX.........',
  'XXX.........',
  'XXX......XXX',
  'XXX......XXX',
  'XXXXXXXXXXXX',
  'XXXXXXXXXXXX',
  'XX........XX',
  'XX........XX',
  'XX........XX',
];
export const CELL = 0.09;
export function maskCells(mask = CHAIR_MASK) {
  const out = [];
  mask.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === 'X') out.push([i, mask.length - 1 - j]); }));
  return out;
}
const cellCorners = cells => cells.flatMap(([i, j]) => [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]);
// Split the cell set until each group's convex hull is within (1 + tol) of the
// group's own area. tol = 0 gives exactly-convex groups; a large tol gives one hull.
export function decompose(cells, tol) {
  const out = [];
  const rec = set => {
    const h = hull(cellCorners(set)), ratio = polyArea(h) / set.length;
    if (ratio <= 1 + tol + 1e-9 || set.length === 1) { out.push({ cells: set, poly: h.map(p => [p[0] * CELL, p[1] * CELL]) }); return; }
    const xs = set.map(c => c[0]), ys = set.map(c => c[1]);
    const ex = Math.max(...xs) - Math.min(...xs), ey = Math.max(...ys) - Math.min(...ys);
    const axis = ex >= ey ? 0 : 1, v = set.map(c => c[axis]), mid = (Math.min(...v) + Math.max(...v)) / 2;
    const lo = set.filter(c => c[axis] <= mid), hi = set.filter(c => c[axis] > mid);
    rec(lo); rec(hi);
  };
  rec(cells);
  return out;
}
export function colliderStats(pieces, cells) {
  const area = pieces.reduce((s, p) => s + polyArea(p.poly), 0), tru = cells.length * CELL * CELL;
  return { pieces: pieces.length, area, trueArea: tru, overshoot: area / tru - 1 };
}

// ── Figure 1: the room ──────────────────────────────────────────────────────
export const ROOM_W = 6, ROOM_H = 3.2;
function shell(world) {
  for (const [w, h, cx, cy] of [[ROOM_W + 1, 0.5, ROOM_W / 2, -0.25], [0.5, ROOM_H + 1, -0.25, ROOM_H / 2], [0.5, ROOM_H + 1, ROOM_W + 0.25, ROOM_H / 2], [ROOM_W + 1, 0.5, ROOM_W / 2, ROOM_H + 0.25]])
    world.add(makeBody({ x: cx, y: cy, shapes: [rect(w, h)], isStatic: true, mu: 0.6, e: 0.1, name: 'room' }));
}
export function buildRoom(seed = 1) {
  const r = makeRng(seed * 7919 + 13), jit = k => (r() - 0.5) * 2 * k;
  const world = new World(), items = [];
  shell(world);
  const put = (id, name, role, matKey, body, extra = {}) => {
    const it = { id, name, role, mat: matKey, body, ...extra };
    if (role === 'movable') setStatic(body, false); else if (role !== 'excluded') setStatic(body, true);
    if (role !== 'excluded') world.add(body);
    items.push(it); return it;
  };
  const mk = (matKey, o) => makeBody({ ...o, density: o.density ?? MATERIALS[matKey].density, mu: MATERIALS[matKey].mu, e: MATERIALS[matKey].e });
  // table: a support
  const tx = 1.9 + jit(0.25), top = 0.74;
  put('table', 'table', 'support', 'wood', mk('wood', { x: tx, y: top / 2, depth: 0.7, shapes: [rect(1.4, 0.05, 0, top / 2 - 0.025), rect(0.06, top - 0.05, -0.62, -0.025), rect(0.06, top - 0.05, 0.62, -0.025)], isStatic: true, name: 'table' }));
  // books and a mug on the table
  const sh = [0.04, 0.05, 0.035], bw = [0.26, 0.22, 0.24];
  let by = top;
  sh.forEach((h, i) => {
    const b = mk('paper', { x: tx - 0.35 + jit(0.05), y: by + h / 2 + 0.002, depth: 0.18, shapes: [rect(bw[i], h)], name: 'book ' + (i + 1) });
    by += h + 0.002; put('book' + i, 'book ' + (i + 1), 'movable', 'paper', b);
  });
  put('mug', 'mug', 'movable', 'ceramic', mk('ceramic', { x: tx + 0.42 + jit(0.06), y: top + 0.05 + 0.002, depth: 0.08, shapes: [rect(0.08, 0.1)], name: 'mug' }));
  // a foam ball on the floor, rolling in
  const ball = mk('foam', { x: 0.55 + jit(0.1), y: 0.11, depth: 0.22, shapes: [ngon(0.11, 14)], name: 'ball' });
  ball.vx = 0.8 + r() * 1.0;
  put('ball', 'foam ball', 'movable', 'foam', ball);
  // the armchair, from decompose(): a movable compound body
  const cells = maskCells(), pieces = decompose(cells, 0.15);
  const chair = mk('frame', { x: 4.15 + jit(0.15) - 0.54, y: 0.002, depth: 0.6, shapes: pieces.map(p => p.poly), name: 'armchair' });
  put('chair', 'armchair', 'movable', 'frame', chair, { pieces: pieces.length });
  // a fridge: fixed
  put('fridge', 'fridge', 'fixed', 'steel', mk('steel', { x: ROOM_W - 0.4, y: 0.85, depth: 0.1, density: 700, shapes: [rect(0.7, 1.7)], isStatic: true, name: 'fridge' }));
  // a crate with a box on top: both movable
  const cx = 0.45 + jit(0.05);
  put('crate', 'crate', 'movable', 'cardboard', mk('cardboard', { x: cx + 0.2, y: 0.2 + 0.002, depth: 0.4, shapes: [rect(0.5, 0.4)], name: 'crate' }));
  put('box', 'small box', 'movable', 'cardboard', mk('cardboard', { x: cx + 0.25 + jit(0.08), y: 0.4 + 0.15 + 0.006, depth: 0.25, shapes: [rect(0.3, 0.3)], name: 'small box' }));
  return { world, items, seed };
}
export function setRole(room, item, role) {
  item.role = role;
  const b = item.body, inWorld = room.world.bodies.includes(b);
  if (role === 'excluded') { if (inWorld) room.world.remove(b); return; }
  if (!inWorld) room.world.add(b);
  setStatic(b, role !== 'movable');
  if (role === 'movable') for (const o of room.world.bodies) room.world.wake(o);
}
export function nextRole(role) { return ROLES[(ROLES.indexOf(role) + 1) % ROLES.length]; }

// ── Figure 2: the cup (armchair as a fixed collider, balls dropped in) ─────
export function buildCup(tol) {
  const world = new World(), cells = maskCells(), pieces = decompose(cells, tol);
  world.add(makeBody({ x: -3, y: -0.25, shapes: [rect(9, 0.5, 3, 0)], isStatic: true, mu: 0.6, name: 'floor' }));
  const chair = makeBody({ x: 0.9, y: 0, shapes: pieces.map(p => p.poly), isStatic: true, mu: 0.5, e: 0.1, name: 'armchair' });
  world.add(chair);
  // the seat cavity (cells x 3..8, y 5..9 in mask rows), in metres
  const cav = { x0: 0.9 + 3 * CELL, x1: 0.9 + 9 * CELL, y0: 5 * CELL, y1: 7 * CELL };
  return { world, chair, pieces, cells, stats: colliderStats(pieces, cells), cav };
}
export function dropBall(cup, x, r = 0.07, rng = Math.random) {
  const b = makeBody({ x, y: 1.9, shapes: [ngon(r, 12, rng() * 6)], density: 300, depth: r * 2, mu: 0.4, e: 0.25, name: 'ball' });
  b.vx = (rng() - 0.5) * 0.2; cup.world.add(b); return b;
}
export function inCavity(cup, b) { const c = cup.cav; return b.x > c.x0 && b.x < c.x1 && b.y > c.y0 - 0.02 && b.y < c.y1; }

// ── Figure 3: the push test ─────────────────────────────────────────────────
export const BLOCK = { w: 0.4, h: 0.25, depth: 0.4 };
export const PUCK_MASS = 40;
export function buildPush(matKey, massScale, v0) {
  const M = MATERIALS[matKey], world = new World();
  world.add(makeBody({ x: 5, y: -0.25, shapes: [rect(16, 0.5)], isStatic: true, mu: 0.6, e: 0.1, name: 'floor' }));
  const block = makeBody({ x: 2.2, y: BLOCK.h / 2, shapes: [rect(BLOCK.w, BLOCK.h)], density: M.density * massScale, depth: BLOCK.depth, mu: M.mu, e: 0.2, name: 'block' });
  const pm = PUCK_MASS / (0.25 * 0.25 * BLOCK.depth);
  const puck = makeBody({ x: 0.9, y: 0.125 + 0.001, shapes: [rect(0.25, 0.25)], density: pm, depth: BLOCK.depth, mu: 0, e: 0.2, name: 'puck' });
  puck.vx = v0;
  world.add(block); world.add(puck);
  return { world, block, puck, x0: block.x, hit: false, gone: false, peak: 0, stopX: null, t: 0, mu: Math.sqrt(M.mu * 0.6) };
}
export function pushStep(p, dt) {
  p.world.step(dt); p.t += dt;
  const touching = p.world.contacts.some(c => (c.A === p.puck && c.B === p.block) || (c.A === p.block && c.B === p.puck));
  if (touching) p.hit = true;
  if (p.hit && !touching && !p.gone) { p.world.remove(p.puck); p.gone = true; }
  if (p.hit) p.peak = Math.max(p.peak, p.block.vx);
  if (p.gone && p.stopX === null && Math.abs(p.block.vx) < 0.02 && p.t > 0.2) p.stopX = p.block.x;
}
export function slideDistance(p) { return (p.stopX ?? p.block.x) - p.x0; }
// 1D impact with restitution e, then Coulomb slide: v_b = (1+e) mp/(mp+mb) v0, d = v_b^2 / (2 mu g)
export function slideAnalytic(mBlock, v0, mu, e = 0.2) {
  const vb = (1 + e) * PUCK_MASS / (PUCK_MASS + mBlock) * v0;
  return { vb, d: vb * vb / (2 * mu * 9.81) };
}
export function blockMass(matKey, scale) { return MATERIALS[matKey].density * scale * BLOCK.w * BLOCK.h * BLOCK.depth; }
