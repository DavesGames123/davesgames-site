// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  gen/walk.js - walk a join with the real walker
// ----------------------------------------------------------------------------
//  v1 Player + engine COLLIDE, on a scene that holds only the prims and
//  portals of the rooms involved, cut to a radius round each door (a prim
//  keeps its host link: host ids are remapped to the cut list).
//    walkEdge(W, meta, edge, from)  'a' or 'b': stand 1.6 s in front of that
//                                   door, walk forward through it; ok when
//                                   the walker crossed that portal and stands
//                                   in the far room, scale = the far door's
//    dropTrapdoor(W, meta, edge)    fall from above the floor portal
//    climbRamp(W, meta, room)       walk up a stairwell ramp to its door
//  s of a side = door height / 2.2 (the standard door is 1.2 x 2.2 m); after a crossing s = s * P.s.
//
//  grep -n targets: export function walkEdge  export function dropTrapdoor
//    export function climbRamp  function miniScene
// ============================================================================
import { Player } from '../../non-euclidean/physics.js';
import { sub, dot } from '../../non-euclidean/world.js';
import { COLLIDE } from '../engine/collide.js';

export const sideScale = P => (P.hh * 2) / 2.2;

export function miniScene(W, spots) {
  const prims = [], map = new Map(), portals = [];
  for (const { room, c, R } of spots) {
    W.prims.forEach((p, i) => {
      if (p.room !== room || map.has(i)) return;
      const d = sub(p.c, c), reach = R + COLLIDE.reach(p);
      if (dot(d, d) > reach * reach) return;
      map.set(i, prims.length); prims.push(p);
    });
  }
  for (const P of W.portals) if (spots.some(s => s.room === P.room)) portals.push(Object.assign(Object.create(Object.getPrototypeOf(P)), P, { host: P.host >= 0 && map.has(P.host) ? map.get(P.host) : -1 }));
  return { prims, portals, gravity: W.gravity, ...COLLIDE };
}
const inRoom = (meta, i, p, pad = 0.5) => {
  const R = meta.rooms[i];
  return Math.abs(p[0] - R.centre[0]) < R.w / 2 + pad && Math.abs(p[2] - R.centre[2]) < R.d / 2 + pad && p[1] > -pad && p[1] < R.h + pad;
};
function run(pl, scene, input, steps, until) {
  let crossed = null;
  pl.onPortal = P => { crossed = crossed || P; };
  let lost = null;
  for (let k = 0; k < steps; k++) {
    lost = pl.step(scene, input, 1 / 60);
    if (lost || pl.eye.some(v => !Number.isFinite(v))) return { crossed, lost: lost || 'NaN', k };
    if (until && until(k, crossed)) return { crossed, lost: null, k };
  }
  return { crossed, lost: null, k: steps };
}

export function walkEdge(W, meta, e, from) {
  const P = from === 'a' ? e.A : e.B, Q = from === 'a' ? e.B : e.A;
  const sP = sideScale(P), sQ = sideScale(Q);
  const feet = sub(P.c, [P.u[0] * P.hh, P.u[1] * P.hh, P.u[2] * P.hh]);
  const n = P.n, d = 1.6 * sP;
  const scene = miniScene(W, [{ room: P.room, c: P.c, R: 20 * sP }, { room: Q.room, c: Q.c, R: 20 * Math.max(sQ, sP * P.s) }]);
  const pl2 = new Player({ p: [feet[0] + n[0] * d, feet[1] + 0.02 * sP, feet[2] + n[2] * d], yaw: Math.atan2(-n[0], -n[2]), s: sP });
  let at = -1;
  const r = run(pl2, scene, { fwd: 1 }, 420, (k, c) => { if (c && at < 0) at = k; return at >= 0 && k - at >= 12; });
  if (r.lost) return { ok: false, why: 'lost ' + r.lost };
  if (!r.crossed) return { ok: false, why: 'never crossed (stopped at ' + pl2.eye.map(v => v.toFixed(2)) + ')' };
  if (r.crossed.id !== P.id) return { ok: false, why: 'crossed portal ' + r.crossed.id + ' not ' + P.id };
  if (!inRoom(meta, Q.room, pl2.eye)) return { ok: false, why: 'not in room ' + Q.room + ' at ' + pl2.eye.map(v => v.toFixed(1)) };
  if (Math.abs(pl2.s / (sP * P.s) - 1) > 1e-6) return { ok: false, why: 'scale ' + pl2.s + ' vs ' + sP * P.s };
  return { ok: true };
}

export function dropTrapdoor(W, meta, e) {
  const A = e.A, B = e.B;
  const pl = new Player({ p: [A.c[0], 1.2, A.c[2]], yaw: 0, s: 1 });
  const scene = miniScene(W, [{ room: A.room, c: A.c, R: 20 }, { room: B.room, c: B.c, R: 20 }]);
  const r = run(pl, scene, {}, 300, (k, c) => !!c && pl.grounded && k > 5);
  if (r.lost) return { ok: false, why: 'lost ' + r.lost };
  if (!r.crossed || r.crossed.id !== A.id) return { ok: false, why: 'no drop through the floor portal' };
  if (!inRoom(meta, B.room, pl.eye)) return { ok: false, why: 'landed outside room ' + B.room + ' at ' + pl.eye.map(v => v.toFixed(1)) };
  if (!pl.grounded || pl.eye[1] > 2.2) return { ok: false, why: 'not on the floor, eye y ' + pl.eye[1].toFixed(2) };
  return { ok: true };
}

export function climbRamp(W, meta, roomIdx, doorPortal) {
  const R = meta.rooms[roomIdx], L = R.hm / Math.tan(0.47), zEdge = R.d / 2 - 3.2;
  const pl = new Player({ p: [doorPortal.c[0], 0.02, R.centre[2] + zEdge - L - 0.8], yaw: 0, s: 1 });
  const scene = miniScene(W, [{ room: roomIdx, c: R.centre, R: 20 }]);
  const r = run(pl, scene, { fwd: 1 }, 900, (k, c) => !!c);
  if (r.lost) return { ok: false, why: 'lost ' + r.lost };
  if (!r.crossed || r.crossed.id !== doorPortal.id) return { ok: false, why: 'ramp walk ended at ' + pl.eye.map(v => v.toFixed(2)) };
  return { ok: true };
}
