// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  gen/joins.js - the catalog of impossible joins
// ----------------------------------------------------------------------------
//  A join links two portals, one in each room (or two in one room). Each
//  entry says the door sizes on both sides, where the doors go, how a walker
//  can use it, and how to link:
//    place  'wall' (a wall door), 'upper' (side A on a stairwell landing),
//           'cabinet' (side A on the front of a small hut inside room A),
//           'floor' (A in the floor, B in the ceiling), 'self' (opposite walls
//           of one room)
//    walk   'both' (walked both ways in the gate), 'down' (a fall), 'none'
//    tree   true: the join can carry the spanning tree (both ways walkable)
//  link variants: link (world.js), a twist, and linkMirror (a reflection).
//  holonomies(estate) composes the portal maps around every fundamental
//  cycle of the room graph. A loop whose map is not the identity is a place
//  where walking round brings you back turned, moved, scaled or mirrored.
//
//  grep -n targets: export const JOINS  export function linkMirror
//    export function holonomies  function describe
// ============================================================================
import { m4mul, m4inv, m4lin, m4scale, portalFrame, link, PF } from '../../non-euclidean/world.js';

const D = (w, h, y0 = 0) => ({ w, h, y0 });
const diag = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];

// a reflection join: the room beyond is its own mirror image
export function linkMirror(a, b) {
  const s = b.hw / a.hw;
  const M = m4mul(portalFrame(b), m4mul(diag(s, s, s), m4mul(diag(1, 1, -1), m4inv(portalFrame(a)))));
  a.M = M; a.s = s; a.dest = b.id; a.flags &= ~PF.UNLINKED;
  b.M = m4inv(M); b.s = 1 / s; b.dest = a.id; b.flags &= ~PF.UNLINKED;
  a.twist = b.twist = 0; a.mirrorJoin = b.mirrorJoin = true;
}

export const JOINS = {
  door:          { name: 'Door', place: 'wall', walk: 'both', tree: true, a: D(1.2, 2.2), b: D(1.2, 2.2), link: (a, b) => link(a, b),
                   why: 'Two rooms far apart share one doorway.' },
  arch:          { name: 'Arch', place: 'wall', walk: 'both', tree: true, a: D(2.4, 3.0), b: D(2.4, 3.0), link: (a, b) => link(a, b),
                   why: 'A wide arch: you see the far room as if it stood next door.' },
  'quarter-left':  { name: 'Quarter turn left', place: 'wall', walk: 'both', tree: true, a: D(2.4, 2.4), b: D(2.4, 2.4), link: (a, b) => link(a, b, { twist: Math.PI / 2 }),
                   why: 'The door turns a quarter on its own axis: the far room stands on its side, until gravity sets you down.' },
  'quarter-right': { name: 'Quarter turn right', place: 'wall', walk: 'both', tree: true, a: D(2.4, 2.4), b: D(2.4, 2.4), link: (a, b) => link(a, b, { twist: -Math.PI / 2 }),
                   why: 'The same door turned the other way.' },
  shrink:        { name: 'Shrinking door', place: 'wall', walk: 'both', tree: true, a: D(1.2, 2.2), b: D(0.6, 1.1), link: (a, b) => link(a, b),
                   why: 'The far door is half as big, so you come out half as big.' },
  grow:          { name: 'Growing door', place: 'wall', walk: 'both', tree: true, a: D(1.2, 2.2), b: D(2.4, 4.4), link: (a, b) => link(a, b),
                   why: 'The far door is twice as big: the room beyond is a room for giants, or you are small.' },
  mousehole:     { name: 'Mouse hole', place: 'wall', walk: 'both', tree: true, a: D(1.2, 2.2), b: D(0.3, 0.55), link: (a, b) => link(a, b),
                   why: 'A full door on one side, a hole in the skirting on the other.' },
  mirror:        { name: 'Mirror door', place: 'wall', walk: 'both', tree: true, a: D(1.2, 2.2), b: D(1.2, 2.2), link: linkMirror,
                   why: 'The map through this door is a reflection: left and right swap, and the books read backwards.' },
  pocket:        { name: 'Pocket hut', place: 'cabinet', walk: 'both', tree: true, a: D(1.0, 2.0), b: D(1.0, 2.0), link: (a, b) => link(a, b),
                   why: 'A small hut stands in the room. Its door opens into a whole other room.' },
  landing:       { name: 'Landing', place: 'upper', walk: 'both', tree: true, a: D(1.2, 2.2), b: D(1.2, 2.2), link: (a, b) => link(a, b),
                   why: 'You climb the stairs to a door, and come out on the ground floor.' },
  loop:          { name: 'Endless room', place: 'self', walk: 'both', tree: false, a: D(1.6, 2.4), b: D(1.6, 2.4), link: (a, b) => link(a, b),
                   why: 'The far wall of the room opens onto its near wall.' },
  trapdoor:      { name: 'Trapdoor', place: 'floor', walk: 'down', tree: false, a: D(1.4, 1.4), b: D(1.4, 1.4), link: (a, b) => link(a, b),
                   why: 'A hole in the floor drops you out of the ceiling of another room.' },
  window:        { name: 'Window', place: 'wall', walk: 'none', tree: false, a: D(1.6, 1.0, 1.7), b: D(1.6, 1.0, 1.7), link: (a, b) => link(a, b),
                   why: 'A window into a room that is not behind the wall.' },
};

// what a loop map does: rotation angle, scale, shift of the room centre, mirror
function describe(M, centre) {
  const s = m4scale(M), L = m4lin(M).map(v => v / s);
  const det = L[0] * (L[4] * L[8] - L[7] * L[5]) - L[3] * (L[1] * L[8] - L[7] * L[2]) + L[6] * (L[1] * L[5] - L[4] * L[2]);
  const tr = L[0] + L[4] + L[8];
  const angle = det > 0 ? Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))) : NaN;
  const q = [M[0] * centre[0] + M[4] * centre[1] + M[8] * centre[2] + M[12], M[1] * centre[0] + M[5] * centre[1] + M[9] * centre[2] + M[13], M[2] * centre[0] + M[6] * centre[1] + M[10] * centre[2] + M[14]];
  const shift = Math.hypot(q[0] - centre[0], q[1] - centre[1], q[2] - centre[2]);
  const mirror = det < 0;
  const trivial = !mirror && Math.abs(s - 1) < 1e-6 && angle < 1e-5 && shift < 1e-4;
  return { scale: s, angle, shift, mirror, trivial };
}

// estate: { rooms: [{ centre }], edges: [{ a, b, A, B }] } with A, B portal objects
export function holonomies(est) {
  const n = est.rooms.length, adj = Array.from({ length: n }, () => []);
  est.edges.forEach((e, k) => { adj[e.a].push(k); if (e.b !== e.a) adj[e.b].push(k); });
  // BFS tree; pathMap[v] = map from room 0 to room v along the tree
  const parentEdge = new Array(n).fill(-1), seen = new Array(n).fill(false), toRoot = new Array(n);
  const I = diag(1, 1, 1);
  seen[0] = true; toRoot[0] = I;
  const queue = [0], treeEdges = new Set();
  while (queue.length) {
    const u = queue.shift();
    for (const k of adj[u]) {
      const e = est.edges[k], v = e.a === u ? e.b : e.a;
      if (seen[v]) continue;
      seen[v] = true; parentEdge[v] = k; treeEdges.add(k);
      const P = e.a === u ? e.A : e.B;          // the portal you step through, in room u
      toRoot[v] = m4mul(P.M, toRoot[u]);        // room 0 -> room v
      queue.push(v);
    }
  }
  const out = [];
  est.edges.forEach((e, k) => {
    if (treeEdges.has(k) || !seen[e.a]) return;
    // from room a through e to room b, then back to a along the tree
    const back = m4mul(toRoot[e.a], m4inv(toRoot[e.b]));
    const H = m4mul(back, e.A.M);              // room a -> room a
    out.push({ edge: k, join: e.join, rooms: [e.a, e.b], ...describe(H, est.rooms[e.a].centre) });
  });
  return { cycles: out, connected: seen.every(Boolean) };
}
