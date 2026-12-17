// ============================================================================
//  Ariadne  ·  geometry.js — a shape as a signed distance (our 2D toy)
// ----------------------------------------------------------------------------
//  Section 2.4 in two dimensions: sample points on the outline of a made-up
//  plate, build the quadtree over them, put a 3 x 3 lattice of signed
//  distances in each leaf divided by the leaf half-size, and tokenize each
//  lattice with the same tokenizer as the fields (engine.js). The decoded
//  outline is the zero level set of the blended field.
//  grep -n: "export function sdf"  "export function contour"
//           "export function encodeShape"  "export function decodeGrid"
// ============================================================================
import { buildTree, locate, encodePatch, quantizer, patchField, weight, local, SUPPORT } from './engine.js';

const box = (x, y, cx, cy, hx, hy, r) => {
  const qx = Math.abs(x - cx) - hx + r, qy = Math.abs(y - cy) - hy + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const circ = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) - r;

// a plate with a round boss, a slot and three holes; positive outside
export function sdf(x, y) {
  let d = box(x, y, -0.12, 0, 0.6, 0.36, 0.12);
  d = Math.min(d, circ(x, y, 0.52, 0, 0.3));
  d = Math.min(d, box(x, y, -0.62, -0.42, 0.12, 0.2, 0.06));
  d = Math.max(d, -circ(x, y, 0.52, 0, 0.13));
  d = Math.max(d, -circ(x, y, -0.45, 0.16, 0.08));
  d = Math.max(d, -circ(x, y, -0.15, 0.16, 0.06));
  d = Math.max(d, -box(x, y, -0.25, -0.14, 0.2, 0.05, 0.05));
  return d;
}

// marching squares on an n x n grid of values over [-1, 1]^2: segments
export function contour(vals, n) {
  const seg = [], at = (i, j) => vals[j * n + i], X = i => -1 + 2 * i / (n - 1);
  const lerp = (a, b) => a / (a - b);
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    if ([a, b, c, d].some(Number.isNaN)) continue;
    const e = [];
    if ((a < 0) !== (b < 0)) e.push([X(i + lerp(a, b)), X(j)]);
    if ((b < 0) !== (c < 0)) e.push([X(i + 1), X(j + lerp(b, c))]);
    if ((c < 0) !== (d < 0)) e.push([X(i + 1 - lerp(c, d)), X(j + 1)]);
    if ((d < 0) !== (a < 0)) e.push([X(i), X(j + 1 - lerp(d, a))]);
    if (e.length === 2) seg.push(e);
    else if (e.length === 4) { seg.push([e[0], e[1]]); seg.push([e[2], e[3]]); }
  }
  return seg;
}

// points on the true outline, about one per `spacing`
export function outlinePoints(spacing = 0.012) {
  const n = 801, v = new Float64Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v[j * n + i] = sdf(-1 + 2 * i / (n - 1), -1 + 2 * j / (n - 1));
  const P = [];
  let carry = 0;
  for (const [p, q] of contour(v, n)) {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    let t = carry;
    while (t < L) { P.push([p[0] + (q[0] - p[0]) * t / L, p[1] + (q[1] - p[1]) * t / L, 0]); t += spacing; }
    carry = t - L;
  }
  return P;
}

const LATTICE = [];
for (const v of [-1, 0, 1]) for (const u of [-1, 0, 1]) LATTICE.push([u, v]);

// tree over the outline points; one 3 x 3 lattice of psi / h per leaf
export function encodeShape(P, nmax) {
  const tree = buildTree(P, nmax), Q = quantizer(-1.5, 1.5);
  const toks = tree.leaves.map(L => encodePatch(LATTICE, LATTICE.map(([u, v]) => sdf(L.c[0] + L.h * u, L.c[1] + L.h * v) / L.h), Q));
  const bits = 23 * tree.leaves.length + 4 * tree.internal;
  return { tree, Q, toks, bits, bpp: bits / P.length, compression: 64 * P.length / bits };
}

// decoded psi on an n x n grid (NaN outside every leaf): blended, then x h
export function decodeGrid(S, n) {
  const v = new Float64Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -1 + 2 * i / (n - 1), y = -1 + 2 * j / (n - 1), pid = locate(S.tree, x, y);
    if (pid < 0) { v[j * n + i] = NaN; continue; }
    let N = 0, D = 0;
    for (const q of [pid, ...S.tree.leaves[pid].nbr]) {
      const M = S.tree.leaves[q], [u, w] = local(M, x, y);
      if (Math.abs(u) >= SUPPORT || Math.abs(w) >= SUPPORT) continue;
      const b = weight(u, w); N += b * M.h * patchField(S.toks[q], S.Q, u, w); D += b;
    }
    v[j * n + i] = N / D;
  }
  return v;
}

// mean distance of the decoded outline to the true one, in point spacings
export function accuracy(seg, spacing) {
  let s = 0, n = 0, worst = 0;
  for (const e of seg) for (const p of e) { const d = Math.abs(sdf(p[0], p[1])); s += d; n++; worst = Math.max(worst, d); }
  return { mean: n ? s / n / spacing : NaN, worst: worst / spacing, verts: n };
}
