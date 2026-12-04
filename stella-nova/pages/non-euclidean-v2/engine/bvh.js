// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  engine/bvh.js - SAH bounding volume hierarchy
// ----------------------------------------------------------------------------
//  buildBVH(prims) builds a binned SAH tree over the live static prims and
//  flattens it depth first. Each node is 8 floats:
//      lo.xyz, a,  hi.xyz, n
//  n > 0: a leaf. Its prims are order[a .. a + n - 1].
//  n = 0: an inner node. The left child is the next node; a is the right child.
//  The renderer packs a GPU copy of the prims in `order`, so on the GPU a leaf
//  is one contiguous range and GPU prim ids are not JS prim ids. Ghost and
//  zero-size prims are in no leaf; they come last in order.
//  v1 islands (world.js slotTable) are a special case: rooms 400 m apart fall
//  into separate subtrees, and inside a room the tree splits further. That is
//  what v1 could not do (penrose-stairs: one island of 76 prims).
//  nearestBVH / anyBVH walk the tree near child first, the same walk as
//  engine/trace.wgsl (nearestB, anyB). The tree is exact, not approximate.
//
//  grep -n targets: export const FLOATS_NODE  export function buildBVH
//    function sah  export function nearestBVH  export function anyBVH  MAX_DEPTH
// ============================================================================
import { primBounds, isLive, hitPrim } from './prims.js';

export const FLOATS_NODE = 8;
export const MAX_DEPTH = 28;       // the GPU stack holds 32 entries
const BINS = 12, LEAF_MAX = 4;

const area = (lo, hi) => { const x = hi[0] - lo[0], y = hi[1] - lo[1], z = hi[2] - lo[2]; return x < 0 ? 0 : 2 * (x * y + y * z + z * x); };

export function buildBVH(prims) {
  const ids = [], box = [], cen = [];
  prims.forEach((p, i) => {
    if (!isLive(p)) return;
    const b = primBounds(p);
    ids.push(i); box.push(b); cen.push([(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2, (b[0][2] + b[1][2]) / 2]);
  });
  const nodes = [], order = [];
  let depthMax = 0;
  const bound = (list) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const k of list) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], box[k][0][i]); hi[i] = Math.max(hi[i], box[k][1][i]); }
    return [lo, hi];
  };
  // best SAH split of list (indices into ids), or null if a leaf is cheaper
  function sah(list, lo, hi) {
    const clo = [Infinity, Infinity, Infinity], chi = [-Infinity, -Infinity, -Infinity];
    for (const k of list) for (let i = 0; i < 3; i++) { clo[i] = Math.min(clo[i], cen[k][i]); chi[i] = Math.max(chi[i], cen[k][i]); }
    const parent = area(lo, hi) || 1;
    let best = null;
    for (let ax = 0; ax < 3; ax++) {
      const span = chi[ax] - clo[ax];
      if (span < 1e-9) continue;
      const bins = Array.from({ length: BINS }, () => ({ n: 0, lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }));
      for (const k of list) {
        const b = bins[Math.min(BINS - 1, Math.floor((cen[k][ax] - clo[ax]) / span * BINS))];
        b.n++; for (let i = 0; i < 3; i++) { b.lo[i] = Math.min(b.lo[i], box[k][0][i]); b.hi[i] = Math.max(b.hi[i], box[k][1][i]); }
      }
      // sweep: left counts/areas, then right
      const L = [], acc = { n: 0, lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
      for (let s = 0; s < BINS - 1; s++) {
        const b = bins[s]; acc.n += b.n;
        for (let i = 0; i < 3; i++) { acc.lo[i] = Math.min(acc.lo[i], b.lo[i]); acc.hi[i] = Math.max(acc.hi[i], b.hi[i]); }
        L.push({ n: acc.n, a: area(acc.lo, acc.hi) });
      }
      const racc = { n: 0, lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
      for (let s = BINS - 1; s >= 1; s--) {
        const b = bins[s]; racc.n += b.n;
        for (let i = 0; i < 3; i++) { racc.lo[i] = Math.min(racc.lo[i], b.lo[i]); racc.hi[i] = Math.max(racc.hi[i], b.hi[i]); }
        const l = L[s - 1];
        if (!l.n || !racc.n) continue;
        const cost = 1 + (l.a * l.n + area(racc.lo, racc.hi) * racc.n) / parent;
        if (!best || cost < best.cost) best = { cost, ax, at: clo[ax] + span * s / BINS };
      }
    }
    return best;
  }
  function build(list, depth) {
    depthMax = Math.max(depthMax, depth);
    const [lo, hi] = bound(list), me = nodes.length;
    nodes.push(null);
    const leaf = () => { nodes[me] = [lo, hi, order.length, list.length]; for (const k of list) order.push(ids[k]); };
    if (list.length <= 1 || depth >= MAX_DEPTH) return leaf();
    let s = sah(list, lo, hi), left, right;
    if (s && (s.cost < list.length || list.length > LEAF_MAX)) {
      left = list.filter(k => cen[k][s.ax] < s.at); right = list.filter(k => cen[k][s.ax] >= s.at);
    }
    if (!left || !left.length || !right.length) {
      if (list.length <= LEAF_MAX) return leaf();
      // all centroids in one bin: split at the median of the longest axis
      const ax = [0, 1, 2].reduce((a, i) => (hi[i] - lo[i] > hi[a] - lo[a] ? i : a), 0);
      const sorted = list.slice().sort((a, b) => cen[a][ax] - cen[b][ax]), m = sorted.length >> 1;
      left = sorted.slice(0, m); right = sorted.slice(m);
    }
    build(left, depth + 1);
    const r = nodes.length;
    build(right, depth + 1);
    nodes[me] = [lo, hi, r, 0];
  }
  if (ids.length) build(ids.map((_, k) => k), 0);
  const inTree = new Set(order);
  prims.forEach((p, i) => { if (!inTree.has(i)) order.push(i); });
  const data = new Float32Array(Math.max(1, nodes.length) * FLOATS_NODE);
  nodes.forEach(([lo, hi, a, n], k) => data.set([lo[0], lo[1], lo[2], a, hi[0], hi[1], hi[2], n], k * FLOATS_NODE));
  return { nodes: data, n: nodes.length, order, leaves: ids.length, depth: depthMax, list: nodes };
}

function boxEnter(lo, hi, o, inv, tmax) {
  let a = 0, b = tmax;
  for (let i = 0; i < 3; i++) {
    const t1 = (lo[i] - o[i]) * inv[i], t2 = (hi[i] - o[i]) * inv[i];
    a = Math.max(a, Math.min(t1, t2)); b = Math.min(b, Math.max(t1, t2));
  }
  return a <= b ? a : Infinity;
}
// the same guard as hitPrim (sign kept): a grazing ray must not be culled by its box
const invOf = d => d.map(v => 1 / (Math.abs(v) < 1e-12 ? (v < 0 ? -1e-12 : 1e-12) : v));

// nearest hit among tree prims: { prim (JS id), t, n } or null. skip(p) -> true skips
export function nearestBVH(bvh, prims, o, d, tmax, skip = null) {
  if (!bvh.n || !bvh.leaves) return null;
  const inv = invOf(d), L = bvh.list, stack = [0];
  let best = null;
  while (stack.length) {
    const k = stack.pop(), [lo, hi, a, n] = L[k];
    if (boxEnter(lo, hi, o, inv, tmax) === Infinity) continue;
    if (n > 0) {
      for (let j = a; j < a + n; j++) {
        const i = bvh.order[j], p = prims[i];
        if (skip && skip(p)) continue;
        const h = hitPrim(p, o, d);
        if (h && h.t < tmax) { tmax = h.t; best = { prim: i, t: h.t, n: h.n }; }
      }
      continue;
    }
    const l = k + 1, r = a;
    const tl = boxEnter(L[l][0], L[l][1], o, inv, tmax), tr = boxEnter(L[r][0], L[r][1], o, inv, tmax);
    // push the far child first so the near child pops first
    if (tl <= tr) { if (tr < Infinity) stack.push(r); if (tl < Infinity) stack.push(l); }
    else { if (tl < Infinity) stack.push(l); if (tr < Infinity) stack.push(r); }
  }
  return best;
}
export function anyBVH(bvh, prims, o, d, tmax, skip = null) {
  if (!bvh.n || !bvh.leaves) return false;
  const inv = invOf(d), L = bvh.list, stack = [0];
  while (stack.length) {
    const k = stack.pop(), [lo, hi, a, n] = L[k];
    if (boxEnter(lo, hi, o, inv, tmax) === Infinity) continue;
    if (n > 0) {
      for (let j = a; j < a + n; j++) {
        const p = prims[bvh.order[j]];
        if (skip && skip(p)) continue;
        const h = hitPrim(p, o, d);
        if (h && h.t < tmax) return true;
      }
      continue;
    }
    stack.push(a, k + 1);
  }
  return false;
}
