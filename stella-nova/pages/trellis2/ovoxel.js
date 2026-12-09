// ============================================================================
//  TRELLIS.2  ·  ovoxel.js — a small O-Voxel round trip in plain JS
// ----------------------------------------------------------------------------
//  Our own implementation of the conversion that section 3.1 of the paper
//  describes, written from the text. It is not the authors' code (their
//  o_voxel package is CUDA/C++). No DOM, so node tests can run it.
//
//  Grid units: the mesh is placed in [0, N]^3. Voxel (i,j,k) spans
//  [i,i+1] x [j,j+1] x [k,k+1]. Lattice edge (ax,i,j,k) runs along axis ax
//  from lattice point (i,j,k) to the next point; the four voxels round it
//  share it.
//
//  toOVoxel(mesh, N, opt)  mesh -> O-Voxel
//     1  every lattice edge that a triangle cuts: Hermite data (point, normal)
//     2  the four voxels round each cut edge become active
//     3  one dual vertex per active voxel from the QEF of equation (2):
//        plane terms + lambda_bound boundary-line terms + lambda_reg pull
//        to the mean cut point, then clamped into the voxel
//     4  six material channels per voxel: closest point on each cut
//        triangle, weighted by distance (base colour rgb, metallic,
//        roughness, alpha)
//  fromOVoxel(O)  O-Voxel -> mesh
//     one quad per cut edge over the four dual vertices, split into two
//     triangles on the flatter diagonal; vertex materials by trilinear
//     interpolation of the voxel channels
//  fieldMesh(mesh, N, eps)  the field-based foil: unsigned distance, a
//     flood fill from outside (the watertight step), surface nets
//  chamfer(A, B)  two-sided mean distance between two triangle meshes
//
//  Toy choices that the paper does not state: lambda values, the diagonal
//  rule (the paper's split weights are learnable), one facing bit per cut
//  edge for consistent winding, boundary lines found by sampling.
//
//  grep -n: "export function toOVoxel"  "export function fromOVoxel"
//           "export function fieldMesh"  "export function chamfer"
//           "function solveQEF"  "function closestOnTri"  "function triHash"
// ============================================================================

export const CHANNELS = ['base', 'metal', 'rough', 'alpha'];

// ── small vector helpers on arrays ──
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function vtx(mesh, N, v) { const p = mesh.pos; return [p[3 * v] * N, p[3 * v + 1] * N, p[3 * v + 2] * N]; }

// Closest point on triangle abc to p (Ericson, Real-Time Collision Detection 5.1.5).
// A degenerate triangle (two dual vertices meet) can give 0/0: return a then.
export function closestOnTri(p, a, b, c) {
  const q = closestRaw(p, a, b, c);
  return Number.isFinite(q[0] + q[1] + q[2]) ? q : a;
}
function closestRaw(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [a[0] + v * ab[0], a[1] + v * ab[1], a[2] + v * ab[2]]; }
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [a[0] + w * ac[0], a[1] + w * ac[1], a[2] + w * ac[2]]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
    return [b[0] + w * (c[0] - b[0]), b[1] + w * (c[1] - b[1]), b[2] + w * (c[2] - b[2])];
  }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
}

// Solve the symmetric 3x3 system A x = b (A as 6 numbers xx xy xz yy yz zz).
export function solveQEF(A, b) {
  const [a, d, e, bb, f, c] = A;
  const c00 = bb * c - f * f, c01 = e * f - d * c, c02 = d * f - e * bb;
  const det = a * c00 + d * c01 + e * c02;
  if (Math.abs(det) < 1e-12) return null;
  const c11 = a * c - e * e, c12 = d * e - a * f, c22 = a * bb - d * d;
  return [
    (c00 * b[0] + c01 * b[1] + c02 * b[2]) / det,
    (c01 * b[0] + c11 * b[1] + c12 * b[2]) / det,
    (c02 * b[0] + c12 * b[1] + c22 * b[2]) / det,
  ];
}

// ── mesh -> O-Voxel ──
export function toOVoxel(mesh, N, opt = {}) {
  const lb = opt.lambdaBound ?? 1, lr = opt.lambdaReg ?? 0.05, useBound = opt.boundary !== false;
  const t0 = now();
  const nt = mesh.idx.length / 3, N1 = N + 1;
  const edgeKey = (ax, i, j, k) => ((ax * N + i) * N1 + j) * N1 + k;
  const edges = new Map();          // key -> {ax,i,j,k, pts:[], nx,ny,nz, tris:Set}
  const T = new Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = vtx(mesh, N, mesh.idx[3 * t]), b = vtx(mesh, N, mesh.idx[3 * t + 1]), c = vtx(mesh, N, mesh.idx[3 * t + 2]);
    const n = cross(sub(b, a), sub(c, a));
    T[t] = { a, b, c, n: norm(n) };
    for (let ax = 0; ax < 3; ax++) {
      const u = (ax + 1) % 3, w = (ax + 2) % 3;
      const den = (b[u] - a[u]) * (c[w] - a[w]) - (c[u] - a[u]) * (b[w] - a[w]);
      if (Math.abs(den) < 1e-12) continue;            // triangle parallel to this axis
      const j0 = Math.max(1, Math.ceil(Math.min(a[u], b[u], c[u]))), j1 = Math.min(N - 1, Math.floor(Math.max(a[u], b[u], c[u])));
      const k0 = Math.max(1, Math.ceil(Math.min(a[w], b[w], c[w]))), k1 = Math.min(N - 1, Math.floor(Math.max(a[w], b[w], c[w])));
      for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) {
        const l1 = ((b[u] - j) * (c[w] - k) - (c[u] - j) * (b[w] - k)) / den;
        const l2 = ((c[u] - j) * (a[w] - k) - (a[u] - j) * (c[w] - k)) / den;
        const l3 = 1 - l1 - l2;
        if (l1 < 0 || l2 < 0 || l3 < 0) continue;
        const s = l1 * a[ax] + l2 * b[ax] + l3 * c[ax];
        const i = Math.floor(s);
        if (i < 0 || i >= N) continue;
        const key = edgeKey(ax, i, j, k);
        let E = edges.get(key);
        if (!E) { E = { ax, i, j, k, pts: [], nx: 0, ny: 0, nz: 0, tris: [] }; edges.set(key, E); }
        const q = [0, 0, 0]; q[ax] = s; q[u] = j; q[w] = k;
        E.pts.push(q, T[t].n); E.tris.push(t);
        E.nx += T[t].n[0]; E.ny += T[t].n[1]; E.nz += T[t].n[2];
      }
    }
  }
  // active voxels round each cut edge
  const vkey = (i, j, k) => (i * N + j) * N + k;
  const vox = new Map();
  const touch = (i, j, k) => {
    if (i < 0 || j < 0 || k < 0 || i >= N || j >= N || k >= N) return null;
    const key = vkey(i, j, k);
    let V = vox.get(key);
    if (!V) { V = { i, j, k, pts: [], tris: new Set(), lines: [], flags: 0 }; vox.set(key, V); }
    return V;
  };
  for (const E of edges.values()) {
    const u = (E.ax + 1) % 3, w = (E.ax + 2) % 3;
    for (const [du, dw] of [[-1, -1], [0, -1], [0, 0], [-1, 0]]) {
      // lattice coords of the edge: i on ax, j on u, k on w
      const c = [0, 0, 0]; c[E.ax] = E.i; c[u] = E.j + du; c[w] = E.k + dw;
      const V = touch(c[0], c[1], c[2]);
      if (!V) continue;
      for (let p = 0; p < E.pts.length; p += 2) V.pts.push(E.pts[p], E.pts[p + 1]);
      for (const t of E.tris) V.tris.add(t);
      if (du === 0 && dw === 0) V.flags |= 1 << E.ax;   // the edge at the voxel's min corner
    }
  }
  // boundary edges of the mesh (one triangle) and their lines in each voxel
  let nBoundary = 0;
  if (useBound) {
    const cnt = new Map();
    for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) {
      const p = mesh.idx[3 * t + e], q = mesh.idx[3 * t + (e + 1) % 3];
      const key = p < q ? p * 4294967296 + q : q * 4294967296 + p;
      cnt.set(key, (cnt.get(key) || 0) + 1);
    }
    for (const [key, n] of cnt) {
      if (n !== 1) continue;
      nBoundary++;
      const p = Math.floor(key / 4294967296), q = key % 4294967296;
      const o = vtx(mesh, N, p), e = vtx(mesh, N, q), d = norm(sub(e, o));
      const len = Math.hypot(e[0] - o[0], e[1] - o[1], e[2] - o[2]);
      const steps = Math.max(1, Math.ceil(len * 4)), seen = new Set();
      for (let s = 0; s <= steps; s++) {
        const f = s / steps, x = o[0] + (e[0] - o[0]) * f, y = o[1] + (e[1] - o[1]) * f, z = o[2] + (e[2] - o[2]) * f;
        const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), vk = vkey(i, j, k);
        if (seen.has(vk)) continue;
        seen.add(vk);
        const V = vox.get(vk);
        if (V) V.lines.push(o, d);
      }
    }
  }
  const tConvert0 = now();
  // dual vertices (equation 2)
  const L = vox.size, keys = new Int32Array(3 * L), v = new Float32Array(3 * L), flags = new Uint8Array(L);
  const mat = new Float32Array(6 * L), index = new Map();
  let n = 0;
  for (const [key, V] of vox) {
    index.set(key, n);
    keys[3 * n] = V.i; keys[3 * n + 1] = V.j; keys[3 * n + 2] = V.k; flags[n] = V.flags;
    const A = [0, 0, 0, 0, 0, 0], b = [0, 0, 0], m = [0, 0, 0];
    const np = V.pts.length / 2;
    for (let p = 0; p < V.pts.length; p += 2) {
      const q = V.pts[p], nn = V.pts[p + 1], d = dot(nn, q);
      A[0] += nn[0] * nn[0]; A[1] += nn[0] * nn[1]; A[2] += nn[0] * nn[2];
      A[3] += nn[1] * nn[1]; A[4] += nn[1] * nn[2]; A[5] += nn[2] * nn[2];
      b[0] += nn[0] * d; b[1] += nn[1] * d; b[2] += nn[2] * d;
      m[0] += q[0] / np; m[1] += q[1] / np; m[2] += q[2] / np;
    }
    for (let l = 0; l < V.lines.length; l += 2) {
      const o = V.lines[l], d = V.lines[l + 1];   // P = I - d d^T
      const P = [1 - d[0] * d[0], -d[0] * d[1], -d[0] * d[2], 1 - d[1] * d[1], -d[1] * d[2], 1 - d[2] * d[2]];
      for (let r = 0; r < 6; r++) A[r] += lb * P[r];
      b[0] += lb * (P[0] * o[0] + P[1] * o[1] + P[2] * o[2]);
      b[1] += lb * (P[1] * o[0] + P[3] * o[1] + P[4] * o[2]);
      b[2] += lb * (P[2] * o[0] + P[4] * o[1] + P[5] * o[2]);
    }
    A[0] += lr; A[3] += lr; A[5] += lr;
    b[0] += lr * m[0]; b[1] += lr * m[1]; b[2] += lr * m[2];
    const x = solveQEF(A, b) || m;
    v[3 * n] = clamp(x[0], V.i, V.i + 1); v[3 * n + 1] = clamp(x[1], V.j, V.j + 1); v[3 * n + 2] = clamp(x[2], V.k, V.k + 1);
    // materials: closest point on each cut triangle to the voxel centre
    const cc = [V.i + 0.5, V.j + 0.5, V.k + 0.5], acc = [0, 0, 0, 0, 0, 0];
    let ws = 0;
    for (const t of V.tris) {
      const P = closestOnTri(cc, T[t].a, T[t].b, T[t].c);
      const d2 = (P[0] - cc[0]) ** 2 + (P[1] - cc[1]) ** 2 + (P[2] - cc[2]) ** 2, wgt = 1 / (d2 + 0.01);
      const s = mesh.material(P[0] / N, P[1] / N, P[2] / N, mesh.part[t]);
      for (let c = 0; c < 6; c++) acc[c] += wgt * s[c];
      ws += wgt;
    }
    for (let c = 0; c < 6; c++) mat[6 * n + c] = ws ? acc[c] / ws : 0.5;
    n++;
  }
  const cut = new Int32Array(4 * edges.size), cutSign = new Int8Array(edges.size);
  let e = 0;
  for (const E of edges.values()) {
    cut[4 * e] = E.ax; cut[4 * e + 1] = E.i; cut[4 * e + 2] = E.j; cut[4 * e + 3] = E.k;
    cutSign[e] = ([E.nx, E.ny, E.nz][E.ax] >= 0) ? 1 : -1;
    e++;
  }
  const t1 = now();
  return {
    N, count: L, keys, v, flags, mat, index, cut, cutSign, tris: T,
    stats: { tris: nt, cutEdges: edges.size, voxels: L, boundaryEdges: nBoundary, ms: t1 - t0, msQEF: t1 - tConvert0 },
  };
}

// ── O-Voxel -> mesh ──
export function fromOVoxel(O) {
  const t0 = now();
  const { N, v, index, cut, cutSign, mat } = O;
  const vkey = (i, j, k) => (i * N + j) * N + k;
  const idx = [];
  const P = q => [v[3 * q], v[3 * q + 1], v[3 * q + 2]];
  for (let e = 0; e < cutSign.length; e++) {
    const ax = cut[4 * e], i = cut[4 * e + 1], j = cut[4 * e + 2], k = cut[4 * e + 3];
    const u = (ax + 1) % 3, w = (ax + 2) % 3;
    const q = [];
    for (const [du, dw] of [[-1, -1], [0, -1], [0, 0], [-1, 0]]) {
      const c = [0, 0, 0]; c[ax] = i; c[u] = j + du; c[w] = k + dw;
      const id = index.get(vkey(c[0], c[1], c[2]));
      if (id === undefined) break;
      q.push(id);
    }
    if (q.length !== 4) continue;
    if (cutSign[e] < 0) q.reverse();
    // split on the flatter diagonal (the paper learns a weight per voxel)
    const [a, b, c, d] = q.map(P);
    const f02 = dot(norm(cross(sub(b, a), sub(c, a))), norm(cross(sub(c, a), sub(d, a))));
    const f13 = dot(norm(cross(sub(c, b), sub(d, b))), norm(cross(sub(d, b), sub(a, b))));
    if (f02 >= f13) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    else idx.push(q[1], q[2], q[3], q[1], q[3], q[0]);
  }
  // vertex materials: trilinear over the voxel centres round each vertex
  const L = O.count, attr = new Float32Array(6 * L);
  for (let n = 0; n < L; n++) {
    const x = v[3 * n] - 0.5, y = v[3 * n + 1] - 0.5, z = v[3 * n + 2] - 0.5;
    const i0 = Math.floor(x), j0 = Math.floor(y), k0 = Math.floor(z), fx = x - i0, fy = y - j0, fz = z - k0;
    const acc = [0, 0, 0, 0, 0, 0];
    let ws = 0;
    for (let c = 0; c < 8; c++) {
      const di = c & 1, dj = (c >> 1) & 1, dk = (c >> 2) & 1;
      const id = index.get(vkey(i0 + di, j0 + dj, k0 + dk));
      if (id === undefined || i0 + di < 0 || j0 + dj < 0 || k0 + dk < 0 || i0 + di >= N || j0 + dj >= N || k0 + dk >= N) continue;
      const wgt = (di ? fx : 1 - fx) * (dj ? fy : 1 - fy) * (dk ? fz : 1 - fz) + 1e-6;
      for (let ch = 0; ch < 6; ch++) acc[ch] += wgt * mat[6 * id + ch];
      ws += wgt;
    }
    for (let ch = 0; ch < 6; ch++) attr[6 * n + ch] = ws ? acc[ch] / ws : mat[6 * n + ch];
  }
  return { pos: Float32Array.from(v), idx: Uint32Array.from(idx), attr, ms: now() - t0 };
}

// ── field-based foil: unsigned distance, watertight flood fill, surface nets ──
export function fieldMesh(mesh, N, eps = 0.75) {
  const t0 = now();
  const N1 = N + 1, nt = mesh.idx.length / 3;
  const ci = (i, j, k) => (i * N1 + j) * N1 + k;
  const udf = new Float32Array(N1 * N1 * N1).fill(1e9);
  const r = Math.ceil(eps + 1);
  for (let t = 0; t < nt; t++) {
    const a = vtx(mesh, N, mesh.idx[3 * t]), b = vtx(mesh, N, mesh.idx[3 * t + 1]), c = vtx(mesh, N, mesh.idx[3 * t + 2]);
    const lo = [0, 1, 2].map(x => Math.max(0, Math.floor(Math.min(a[x], b[x], c[x])) - r));
    const hi = [0, 1, 2].map(x => Math.min(N, Math.ceil(Math.max(a[x], b[x], c[x])) + r));
    for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) {
      const p = [i, j, k], q = closestOnTri(p, a, b, c);
      const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), id = ci(i, j, k);
      if (d < udf[id]) udf[id] = d;
    }
  }
  // flood fill from the box faces through corners that are not on the surface band
  const out = new Uint8Array(N1 * N1 * N1), stack = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) for (let k = 0; k <= N; k++) {
    if (i && j && k && i < N && j < N && k < N) continue;
    const id = ci(i, j, k);
    if (udf[id] >= eps && !out[id]) { out[id] = 1; stack.push(id); }
  }
  while (stack.length) {
    const id = stack.pop(), k = id % N1, j = ((id - k) / N1) % N1, i = (id - k - j * N1) / (N1 * N1);
    for (const [di, dj, dk] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const a = i + di, b = j + dj, c = k + dk;
      if (a < 0 || b < 0 || c < 0 || a > N || b > N || c > N) continue;
      const nid = ci(a, b, c);
      if (out[nid] || udf[nid] < eps) continue;
      out[nid] = 1; stack.push(nid);
    }
  }
  // surface nets: one vertex per cell with a crossing, one quad per crossing edge
  const cellV = new Map(), pos = [], idx = [];
  const ck = (i, j, k) => (i * N + j) * N + k;
  const crossing = (p0, p1, u0, u1) => {
    const t = (u0 !== u1 && Math.min(u0, u1) < eps && Math.max(u0, u1) >= eps) ? (eps - u0) / (u1 - u0) : 0.5;
    return [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, p0[2] + (p1[2] - p0[2]) * t];
  };
  const cellVertex = (i, j, k) => {
    if (i < 0 || j < 0 || k < 0 || i >= N || j >= N || k >= N) return -1;
    const key = ck(i, j, k);
    if (cellV.has(key)) return cellV.get(key);
    const s = [0, 0, 0];
    let n = 0;
    for (let ax = 0; ax < 3; ax++) for (let e = 0; e < 4; e++) {
      const p0 = [i, j, k]; const u = (ax + 1) % 3, w = (ax + 2) % 3;
      p0[u] += e & 1; p0[w] += e >> 1;
      const p1 = p0.slice(); p1[ax] += 1;
      const a = ci(p0[0], p0[1], p0[2]), b = ci(p1[0], p1[1], p1[2]);
      if (out[a] === out[b]) continue;
      const x = crossing(p0, p1, udf[a], udf[b]);
      s[0] += x[0]; s[1] += x[1]; s[2] += x[2]; n++;
    }
    const id = pos.length / 3;
    pos.push(s[0] / n, s[1] / n, s[2] / n);
    cellV.set(key, id);
    return id;
  };
  for (let ax = 0; ax < 3; ax++) {
    const u = (ax + 1) % 3, w = (ax + 2) % 3;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) for (let k = 0; k <= N; k++) {
      const p0 = [i, j, k];
      if (p0[ax] >= N || p0[u] < 1 || p0[w] < 1 || p0[u] >= N || p0[w] >= N) continue;
      const p1 = p0.slice(); p1[ax] += 1;
      const a = out[ci(p0[0], p0[1], p0[2])], b = out[ci(p1[0], p1[1], p1[2])];
      if (a === b) continue;
      const q = [];
      for (const [du, dw] of [[-1, -1], [0, -1], [0, 0], [-1, 0]]) {
        const c = p0.slice(); c[u] += du; c[w] += dw;
        q.push(cellVertex(c[0], c[1], c[2]));
      }
      if (q.includes(-1)) continue;
      if (a) q.reverse();   // outside at the low end: the surface faces -ax
      idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  }
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx), ms: now() - t0 };
}

// ── two-sided distance: area-weighted samples on each mesh, nearest triangle of the other ──
export function triHash(pos, idx, cell) {
  const H = new Map(), nt = idx.length / 3;
  for (let t = 0; t < nt; t++) {
    const P = [0, 1, 2].map(e => [pos[3 * idx[3 * t + e]], pos[3 * idx[3 * t + e] + 1], pos[3 * idx[3 * t + e] + 2]]);
    const lo = [0, 1, 2].map(x => Math.floor(Math.min(P[0][x], P[1][x], P[2][x]) / cell));
    const hi = [0, 1, 2].map(x => Math.floor(Math.max(P[0][x], P[1][x], P[2][x]) / cell));
    for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) {
      const key = i + ',' + j + ',' + k;
      let a = H.get(key);
      if (!a) H.set(key, a = []);
      a.push(P);
    }
  }
  return H;
}
function nearest(H, cell, p, maxRing) {
  const i0 = Math.floor(p[0] / cell), j0 = Math.floor(p[1] / cell), k0 = Math.floor(p[2] / cell);
  let best = Infinity;
  for (let r = 0; r <= maxRing; r++) {
    for (let i = i0 - r; i <= i0 + r; i++) for (let j = j0 - r; j <= j0 + r; j++) for (let k = k0 - r; k <= k0 + r; k++) {
      if (Math.max(Math.abs(i - i0), Math.abs(j - j0), Math.abs(k - k0)) !== r) continue;
      const a = H.get(i + ',' + j + ',' + k);
      if (!a) continue;
      for (const P of a) { const q = closestOnTri(p, P[0], P[1], P[2]); best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); }
    }
    if (best <= r * cell) break;
  }
  return best === Infinity ? maxRing * cell : best;
}
function samples(pos, idx, n, rnd) {
  const nt = idx.length / 3, area = new Float64Array(nt);
  let tot = 0;
  for (let t = 0; t < nt; t++) {
    const a = [0, 1, 2].map(x => pos[3 * idx[3 * t] + x]), b = [0, 1, 2].map(x => pos[3 * idx[3 * t + 1] + x]), c = [0, 1, 2].map(x => pos[3 * idx[3 * t + 2] + x]);
    tot += Math.hypot(...cross(sub(b, a), sub(c, a))) / 2; area[t] = tot;
  }
  const out = [];
  for (let s = 0; s < n && tot > 0; s++) {
    const x = rnd() * tot;
    let lo = 0, hi = nt - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (area[m] < x) lo = m + 1; else hi = m; }
    let u = rnd(), v = rnd();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const t = lo;
    const A = [0, 1, 2].map(x => pos[3 * idx[3 * t] + x]), B = [0, 1, 2].map(x => pos[3 * idx[3 * t + 1] + x]), C = [0, 1, 2].map(x => pos[3 * idx[3 * t + 2] + x]);
    out.push([0, 1, 2].map(x => A[x] + u * (B[x] - A[x]) + v * (C[x] - A[x])));
  }
  return out;
}
// A and B: {pos, idx} in the same units. Returns {ab, ba, mean} in those units.
export function chamfer(A, B, n = 3000, seed = 7) {
  const rnd = mulberry(seed), cell = 2;
  const HA = triHash(A.pos, A.idx, cell), HB = triHash(B.pos, B.idx, cell);
  const sa = samples(A.pos, A.idx, n, rnd), sb = samples(B.pos, B.idx, n, rnd);
  let ab = 0, ba = 0;
  for (const p of sa) ab += nearest(HB, cell, p, 8);
  for (const p of sb) ba += nearest(HA, cell, p, 8);
  ab /= sa.length || 1; ba /= sb.length || 1;
  return { ab, ba, mean: (ab + ba) / 2 };
}

// mesh in grid units, from a unit-cube mesh
export function scaleMesh(mesh, N) { return { pos: mesh.pos.map(x => x * N), idx: mesh.idx }; }

export function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
function now() { return (typeof performance !== 'undefined' ? performance : Date).now(); }
