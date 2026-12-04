// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  gen/zfight.js - the coplanar gate, five kinds
// ----------------------------------------------------------------------------
//  v1 world.js coplanarPairs sees box faces and portal quads. This adds the
//  flat faces of the new kinds, so the generator can demand zero z-fights:
//    wedge     bottom, back (the high end), two sides (as full rectangles,
//              which is more than the true triangles: a safe over-count),
//              and the slope
//    cylinder  two caps (as squares around the discs: a safe over-count)
//    sphere, capsule: no flat face
//  settle2 moves faces apart: a box face shrinks as in v1 settleFaces; a prim
//  of another kind moves back along the face normal by the same inset.
//
//  grep -n targets: function flatFaces  export function coplanarPairs2
//    export function settle2
// ============================================================================
import { add, sub, mulv, dot, norm, m3col, boxFaces, quadArea, planeTol, PRIM_AVATAR } from '../../non-euclidean/world.js';
import { KIND } from '../engine/prims.js';

function face(p, i, tag, nl, cl, b1l, b2l, e1, e2) {
  const W = v => [0, 1, 2].reduce((o, k) => add(o, mulv(m3col(p.rot, k), v[k])), [0, 0, 0]);
  const n = norm(W(nl)), c = add(p.c, W(cl));
  return { i, a: tag, sg: 1, n, d: dot(n, c), c, b1: norm(W(b1l)), b2: norm(W(b2l)), e1, e2, area: 4 * e1 * e2 };
}
function flatFaces(p, i) {
  if (p.kind === KIND.BOX) return boxFaces(p, i);
  const [hx, hy, hz] = p.h;
  if (p.kind === KIND.WEDGE) {
    const L = Math.hypot(hy, hz);
    return [
      face(p, i, 'bottom', [0, -1, 0], [0, -hy, 0], [1, 0, 0], [0, 0, 1], hx, hz),
      face(p, i, 'back', [0, 0, -1], [0, 0, -hz], [1, 0, 0], [0, 1, 0], hx, hy),
      face(p, i, 'left', [-1, 0, 0], [-hx, 0, 0], [0, 1, 0], [0, 0, 1], hy, hz),
      face(p, i, 'right', [1, 0, 0], [hx, 0, 0], [0, 1, 0], [0, 0, 1], hy, hz),
      face(p, i, 'slope', [0, 1 / hy, 1 / hz], [0, 0, 0], [1, 0, 0], [0, hy / L, -hz / L], hx, L / 2),
    ];
  }
  if (p.kind === KIND.CYLINDER) return [
    face(p, i, 'top', [0, 1, 0], [0, hy, 0], [1, 0, 0], [0, 0, 1], hx, hx),
    face(p, i, 'base', [0, -1, 0], [0, -hy, 0], [1, 0, 0], [0, 0, 1], hx, hx),
  ];
  return [];
}

export function coplanarPairs2(world, minArea = 1e-6) {
  const F = [];
  world.prims.forEach((p, i) => { if (!p.ghost && !p.body && !(p.pflags & PRIM_AVATAR)) F.push(...flatFaces(p, i)); });
  for (const P of world.portals) if (!P.off) F.push({ portal: P.id, n: P.n, d: dot(P.n, P.c), c: P.c, b1: P.r, b2: P.u, e1: P.hw, e2: P.hh, area: 4 * P.hw * P.hh });
  // hash: normal + plane distance + a 6 m grid cell of the face's bounding box (a face is listed in every cell it covers)
  const Q = 1e-3, CELL = 6, nk = n => n.map(v => Math.round(v / Q)).join(',');
  const cells = f => {
    const ext = [0, 1, 2].map(a => Math.abs(f.b1[a]) * f.e1 + Math.abs(f.b2[a]) * f.e2 + 1e-3), out = [];
    f.lo = [0, 1, 2].map(a => f.c[a] - ext[a]); f.hi = [0, 1, 2].map(a => f.c[a] + ext[a]);
    const lo = [0, 1, 2].map(a => Math.floor((f.c[a] - ext[a]) / CELL)), hi = [0, 1, 2].map(a => Math.floor((f.c[a] + ext[a]) / CELL));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) out.push(x + ',' + y + ',' + z);
    return out;
  };
  const buckets = new Map(), FC = F.map(cells), NK = F.map(f => nk(f.n)), DK = F.map(f => Math.round(f.d / Q));
  F.forEach((f, k) => {
    const base = NK[k] + '|' + DK[k] + '|';
    for (const c of FC[k]) { const kk = base + c; if (!buckets.has(kk)) buckets.set(kk, []); buckets.get(kk).push(k); }
  });
  const pairs = [];
  F.forEach((A, ka) => {
    const dk = DK[ka], seen = new Set(), n0 = NK[ka] + '|';
    for (const c of FC[ka]) for (let dd = -1; dd <= 1; dd++) for (const kb of buckets.get(n0 + (dk + dd) + '|' + c) || []) {
      if (kb <= ka || seen.has(kb)) continue;
      seen.add(kb);
      const B = F[kb];
      if (A.portal != null && B.portal != null) continue;
      if (A.i != null && A.i === B.i) continue;
      // a box test first: shelf boards and book blocks share planes by the dozen but seldom touch
      if (A.lo[0] > B.hi[0] || B.lo[0] > A.hi[0] || A.lo[1] > B.hi[1] || B.lo[1] > A.hi[1] || A.lo[2] > B.hi[2] || B.lo[2] > A.hi[2]) continue;
      if (dot(A.n, B.n) < 1 - 1e-6 || Math.abs(A.d - B.d) > planeTol(A.c)) continue;
      const area = quadArea(A, B);
      if (area > minArea) pairs.push({ A, B, area });
    }
  });
  return pairs;
}

export function settle2(world, passes = 6) {
  let moved = 0;
  settle2.left = -1;                 // 0 after a pass found nothing; -1: unknown, recheck
  for (let k = 0; k < passes; k++) {
    const pairs = coplanarPairs2(world);
    if (!pairs.length) { settle2.left = 0; break; }
    const done = new Set();
    for (const { A, B } of pairs) {
      const f = A.portal != null ? B : B.portal != null ? A : (A.area <= B.area ? A : B);
      const tag = f.i + ':' + f.a + ':' + f.sg;
      if (done.has(tag)) continue;
      done.add(tag);
      const p = world.prims[f.i];
      const inset = Math.max(1e-3 * (p.ps || 1), 8 * planeTol(f.c));
      if (p.kind === KIND.BOX) {
        if (p.h[f.a] <= inset) continue;
        p.h[f.a] -= inset / 2;
        p.c = sub(p.c, mulv(f.n, inset / 2));
      } else p.c = sub(p.c, mulv(f.n, inset));
      moved++;
    }
  }
  return moved;
}
