// ============================================================================
//  Ariadne  ·  engine.js — our 2D toy tokenizer (not the paper's model)
// ----------------------------------------------------------------------------
//  A made-up "supersonic flow past an airfoil" density on [-1, 1]^2, sampled
//  as a refined point cloud or as a 128 x 128 grid. The toy follows the
//  structure of the method, with hand-made parts in place of the learned
//  networks:
//    patches   adaptive quadtree, split above nmax points (grid: 4 x 4 blocks)
//    encoder   per-patch normalization (Eq. 1), then the shape code with the
//              largest cosine similarity: a hand-made codebook of 256 shapes
//    token     23 bits = 10-bit level + 13-bit morphology; the toy spends
//              8 of the 13 bits on the shape and 5 on the scale
//    decoder   f_P(u) = m + s g_k(u), defined on |u|inf <= 1.5
//    blending  partition of unity with b(t) = max(1 - t^2, 0)^2 (Eq. 2)
//    optimize  discrete sweeps through the frozen decoder (Section 2.6)
//  grep -n: "export function rho"  "export function samplePoints"
//           "export function buildTree"  "export const SHAPES"
//           "export function encode"  "export function decodeAt"
//           "export function coverage"  "export function relL1"
//           "export function optimizeSweep"  "export function locate"
// ============================================================================

export const LEVELS = 1024, SHAPE_N = 256, SCALES = 32, SUPPORT = 1.5, NBR = 12;

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ── the airfoil (NACA 2412 thickness and camber formulas), chord 0.9 ──
const CH = 0.9, X0 = -0.45;
function naca(xc) {
  const t = 0.12, m = 0.02, p = 0.4;
  const yt = 5 * t * (0.2969 * Math.sqrt(xc) - 0.126 * xc - 0.3516 * xc * xc + 0.2843 * xc ** 3 - 0.1015 * xc ** 4);
  const yc = xc < p ? m / (p * p) * (2 * p * xc - xc * xc) : m / ((1 - p) ** 2) * (1 - 2 * p + 2 * p * xc - xc * xc);
  return [yc, yt];
}
export function inAirfoil(x, y) {
  const xc = (x - X0) / CH;
  if (xc <= 0 || xc >= 1) return false;
  const [yc, yt] = naca(xc);
  return Math.abs(y / CH - yc) < yt;
}
export const AIRFOIL = (() => {
  const up = [], lo = [];
  for (let i = 0; i <= 80; i++) {
    const xc = 0.5 - 0.5 * Math.cos(Math.PI * i / 80), [yc, yt] = naca(xc);
    up.push([X0 + CH * xc, CH * (yc + yt)]); lo.push([X0 + CH * xc, CH * (yc - yt)]);
  }
  return up.concat(lo.reverse());
})();

// ── the made-up density field ──
export const shockX = y => -0.6 + 0.85 * y * y;
export function rho(x, y) {
  const s = 0.5 + 0.5 * Math.tanh((x - shockX(y)) / 0.012);
  let r = 1 + 0.85 * s * Math.exp(-0.9 * Math.max(0, x - shockX(y)));
  r += 0.7 * Math.exp(-((x + 0.46) ** 2 + (y - 0.005) ** 2) / 0.006);
  r -= 0.4 * Math.exp(-((x - 0.02) ** 2) / 0.05 - ((y - 0.11) ** 2) / 0.006);
  r += 0.18 * (0.5 + 0.5 * Math.tanh((x - 0.45) / 0.03)) * Math.exp(-((y + 0.01) ** 2) / 0.0015);
  r += 0.06 * Math.sin(5 * x + 3 * y);
  return r;
}

// ── samples: a refined point cloud or a grid ──
function wallDist(x, y) {
  let d = Infinity;
  for (const [ax, ay] of AIRFOIL) d = Math.min(d, (x - ax) ** 2 + (y - ay) ** 2);
  return Math.sqrt(d);
}
export function samplePoints(kind, n = 12000, seed = 7) {
  const P = [];
  if (kind === 'grid') {
    for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) {
      const x = -1 + (i + 0.5) / 64, y = -1 + (j + 0.5) / 64;
      if (!inAirfoil(x, y)) P.push([x, y, rho(x, y)]);
    }
    return P;
  }
  const R = rng(seed);
  while (P.length < n) {
    const x = R() * 2 - 1, y = R() * 2 - 1;
    if (inAirfoil(x, y)) continue;
    const d = 0.12 + Math.exp(-wallDist(x, y) / 0.035) + 0.9 * Math.exp(-Math.abs(x - shockX(y)) / 0.02) + 0.3 * Math.exp(-Math.abs(y) / 0.03) * (x > 0.45 ? 1 : 0);
    if (R() * 2.2 < d) P.push([x, y, rho(x, y)]);
  }
  return P;
}

// ── patches: quadtree leaves (grid: uniform depth 5, 4 x 4 cells) ──
export function buildTree(P, nmax, uniformDepth = 0) {
  const leaves = [];
  let nodes = 0, internal = 0;
  const make = (cx, cy, h, idx, depth) => {
    nodes++;
    const node = { c: [cx, cy], h, kids: null, pid: -1 };
    const split = uniformDepth ? depth < uniformDepth : idx.length > nmax && depth < 12;
    if (split) {
      internal++;
      const q = [[], [], [], []];
      for (const i of idx) q[(P[i][0] >= cx ? 1 : 0) + (P[i][1] >= cy ? 2 : 0)].push(i);
      const k = h / 2;
      node.kids = [make(cx - k, cy - k, k, q[0], depth + 1), make(cx + k, cy - k, k, q[1], depth + 1), make(cx - k, cy + k, k, q[2], depth + 1), make(cx + k, cy + k, k, q[3], depth + 1)];
    } else if (idx.length) {
      node.pid = leaves.length;
      leaves.push({ c: node.c, h, idx });
    }
    return node;
  };
  const root = make(0, 0, 1, P.map((_, i) => i), 0);
  // 12 nearest patches by centre distance (the inter-patch graph)
  leaves.forEach((L, i) => {
    const d = [];
    for (let j = 0; j < leaves.length; j++) if (j !== i) d.push([(leaves[j].c[0] - L.c[0]) ** 2 + (leaves[j].c[1] - L.c[1]) ** 2, j]);
    d.sort((a, b) => a[0] - b[0]);
    L.nbr = d.slice(0, NBR).map(e => e[1]);
  });
  return { root, leaves, nodes, internal };
}
export function locate(tree, x, y) {
  let n = tree.root;
  if (Math.abs(x) > 1 || Math.abs(y) > 1) return -1;
  while (n.kids) n = n.kids[(x >= n.c[0] ? 1 : 0) + (y >= n.c[1] ? 2 : 0)];
  return n.pid;
}

// ── the codebook: 256 hand-made shapes, normalized on a 9 x 9 reference grid ──
export const SHAPES = (() => {
  const S = [];
  for (let i = 0; i < 64; i++) { const a = 2 * Math.PI * i / 64; S.push({ t: 'ramp', n: [Math.cos(a), Math.sin(a)] }); }
  for (let i = 0; i < 16; i++) for (const o of [-0.5, -0.15, 0.15, 0.5]) for (const w of [0.06, 0.25]) { const a = 2 * Math.PI * i / 16; S.push({ t: 'front', n: [Math.cos(a), Math.sin(a)], o, w }); }
  for (let i = 0; i < 16; i++) for (const k of [-0.6, 0.6]) { const a = 2 * Math.PI * i / 16; S.push({ t: 'curve', n: [Math.cos(a), Math.sin(a)], o: 0, w: 0.1, k }); }
  for (const qx of [-0.75, -0.25, 0.25, 0.75]) for (const qy of [-0.75, -0.25, 0.25, 0.75]) S.push({ t: 'bump', q: [qx, qy] });
  for (let i = 0; i < 8; i++) for (const k of [-0.35, 0.35]) { const a = 2 * Math.PI * i / 8; S.push({ t: 'bowl', n: [Math.cos(a), Math.sin(a)], k }); }
  for (const s of S) {
    s.mean = 0; s.inv = 1;
    let m = 0, v = 0;
    for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) m += raw(s, -1 + i / 4, -1 + j / 4);
    m /= 81;
    for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) v += (raw(s, -1 + i / 4, -1 + j / 4) - m) ** 2;
    s.mean = m; s.inv = 1 / Math.sqrt(v / 81 || 1);
  }
  return S;
})();
function raw(s, u, v) {
  switch (s.t) {
    case 'ramp': return s.n[0] * u + s.n[1] * v;
    case 'front': return Math.tanh((s.n[0] * u + s.n[1] * v - s.o) / s.w);
    case 'curve': { const a = s.n[0] * u + s.n[1] * v, b = -s.n[1] * u + s.n[0] * v; return Math.tanh((a - s.o - s.k * b * b) / s.w); }
    case 'bump': return Math.exp(-((u - s.q[0]) ** 2 + (v - s.q[1]) ** 2) / 0.25);
    case 'bowl': { const a = s.n[0] * u + s.n[1] * v, b = -s.n[1] * u + s.n[0] * v; return a + s.k * b * b; }
  }
  return 0;
}
export const shapeAt = (k, u, v) => { const s = SHAPES[k]; return (raw(s, u, v) - s.mean) * s.inv; };

// ── encoder: Eq. 1, nearest code by cosine, least-squares level and scale ──
export function quantizer(lo, hi) {
  const R = hi - lo, a = lo - 0.5 * R, b = hi + 0.5 * R, smin = 1e-4 * R, smax = 2 * R;
  return {
    lo: a, hi: b, smin, smax,
    qm: m => Math.max(0, Math.min(LEVELS - 1, Math.round((m - a) / (b - a) * (LEVELS - 1)))),
    dm: q => a + (b - a) * q / (LEVELS - 1),
    qs: s => Math.max(0, Math.min(SCALES - 1, Math.round(Math.log(Math.max(s, smin) / smin) / Math.log(smax / smin) * (SCALES - 1)))),
    ds: q => smin * Math.exp(Math.log(smax / smin) * q / (SCALES - 1)),
  };
}
export function patchStats(Y) {
  const n = Y.length;
  let mu = 0; for (const y of Y) mu += y; mu /= n;
  let v = 0; for (const y of Y) v += (y - mu) ** 2;
  const sig = Math.sqrt(v / n + 1e-12);
  return { mu, sig, r: Y.map(y => (y - mu) / sig) };
}
export function fitCode(k, U, Y, W) {
  const n = Y.length, g = U.map(([u, v]) => shapeAt(k, u, v));
  let gm = 0, ym = 0, ws = 0;
  for (let j = 0; j < n; j++) { const w = W ? W[j] : 1; gm += w * g[j]; ym += w * Y[j]; ws += w; }
  gm /= ws; ym /= ws;
  let sgg = 0, sgy = 0, syy = 0;
  for (let j = 0; j < n; j++) { const w = W ? W[j] : 1, a = g[j] - gm, b = Y[j] - ym; sgg += w * a * a; sgy += w * a * b; syy += w * b * b; }
  const cos = sgg > 1e-12 && syy > 1e-20 ? sgy / Math.sqrt(sgg * syy) : 0;
  const s = sgg > 1e-12 ? Math.max(0, sgy / sgg) : 0;
  return { cos, s, m: ym - s * gm };
}
// encode one patch: returns its token and the top codes by cosine
export function encodePatch(U, Y, Q, W = null, top = 8) {
  const all = [];
  for (let k = 0; k < SHAPE_N; k++) all.push([fitCode(k, U, Y, W).cos, k]);
  all.sort((a, b) => b[0] - a[0]);
  const k = all[0][1], f = fitCode(k, U, Y, W);
  return { k, qs: Q.qs(f.s), qm: Q.qm(f.m), cos: all[0][0], top: all.slice(0, top).map(e => e[1]) };
}
export const tokenBits = t => t.qm.toString(2).padStart(10, '0') + ' ' + t.k.toString(2).padStart(8, '0') + t.qs.toString(2).padStart(5, '0');

// local coordinates of a point in a patch
export const local = (L, x, y) => [(x - L.c[0]) / L.h, (y - L.c[1]) / L.h];
export const bump = t => { const a = 1 - t * t; return a > 0 ? a * a : 0; };
export const weight = (u, v) => bump(u / SUPPORT) * bump(v / SUPPORT);
export function patchField(T, Q, u, v) { return Q.dm(T.qm) + Q.ds(T.qs) * shapeAt(T.k, u, v); }

// encode a whole sample. With wide = true each patch is fitted, bump-weighted,
// on every point of its 1.5 support (the toy's stand-in for the inter-patch
// encoder, which lets a patch read its neighbours); else on its own points.
export function patchPoints(tree, cov) {
  const by = tree.leaves.map(() => []);
  cov.forEach((c, i) => c.forEach((e, j) => by[e[0]].push([i, j])));
  return by;
}
export function encode(P, tree, Q, cov, wide = true) {
  const by = wide ? patchPoints(tree, cov) : null;
  return tree.leaves.map((L, pid) => {
    if (!wide) return encodePatch(L.idx.map(i => local(L, P[i][0], P[i][1])), L.idx.map(i => P[i][2]), Q);
    const pts = by[pid];
    return encodePatch(pts.map(([i, j]) => [cov[i][j][2], cov[i][j][3]]), pts.map(([i]) => P[i][2]), Q, pts.map(([i, j]) => cov[i][j][1]));
  });
}

// coverage: for each point, the patches whose support holds it, and weights
export function coverage(P, tree) {
  const cov = P.map(() => []);
  tree.leaves.forEach((L, pid) => {
    for (const i of L.idx) for (const q of [pid, ...L.nbr]) {
      const M = tree.leaves[q], [u, v] = local(M, P[i][0], P[i][1]);
      if (Math.abs(u) < SUPPORT && Math.abs(v) < SUPPORT && !cov[i].some(e => e[0] === q)) cov[i].push([q, weight(u, v), u, v]);
    }
  });
  return cov;
}
// value at a point: blended (Eq. 2) or the own patch alone ("hard tiles")
export function decodeAt(tree, toks, Q, x, y, blend = true, own = -1) {
  const pid = own >= 0 ? own : locate(tree, x, y);
  if (pid < 0) return NaN;
  const L = tree.leaves[pid];
  if (!blend) { const [u, v] = local(L, x, y); return patchField(toks[pid], Q, u, v); }
  let N = 0, D = 0;
  for (const q of [pid, ...L.nbr]) {
    const M = tree.leaves[q], [u, v] = local(M, x, y);
    if (Math.abs(u) >= SUPPORT || Math.abs(v) >= SUPPORT) continue;
    const w = weight(u, v); N += w * patchField(toks[q], Q, u, v); D += w;
  }
  return N / D;
}
export function reconstruct(P, tree, toks, Q, cov, blend = true) {
  if (!blend) {
    const out = new Float64Array(P.length);
    tree.leaves.forEach((L, pid) => { for (const i of L.idx) { const [u, v] = local(L, P[i][0], P[i][1]); out[i] = patchField(toks[pid], Q, u, v); } });
    return out;
  }
  return Float64Array.from(cov, c => { let N = 0, D = 0; for (const [q, w, u, v] of c) { N += w * patchField(toks[q], Q, u, v); D += w; } return N / D; });
}
export function relL1(P, Yhat) {
  let a = 0, b = 0;
  for (let i = 0; i < P.length; i++) { a += Math.abs(Yhat[i] - P[i][2]); b += Math.abs(P[i][2]); }
  return 100 * a / b;
}

// ── optimized tokens: one discrete sweep through the frozen decoder ──
// For each patch try its top codes and neighbouring scale and level steps;
// keep a change only if the blended error on the points it covers drops.
export function optimizeSweep(P, tree, toks, Q, cov) {
  const byPatch = patchPoints(tree, cov);
  const num = new Float64Array(P.length), den = new Float64Array(P.length);
  cov.forEach((c, i) => { for (const [q, w, u, v] of c) { num[i] += w * patchField(toks[q], Q, u, v); den[i] += w; } });
  let changed = 0;
  toks.forEach((T, pid) => {
    const pts = byPatch[pid];
    const errWith = C => {
      let e = 0;
      for (const [i, j] of pts) {
        const [, w, u, v] = cov[i][j];
        const n = num[i] - w * patchField(T, Q, u, v) + w * patchField(C, Q, u, v);
        e += Math.abs(n / den[i] - P[i][2]);
      }
      return e;
    };
    let best = T, bestE = errWith(T);
    const tries = [];
    for (const k of T.top) for (const ds of [-1, 0, 1]) tries.push({ ...T, k, qs: T.qs + ds });
    for (const dm of [-3, -1, 1, 3]) tries.push({ ...T, qm: T.qm + dm });
    for (const C of tries) {
      if (C.qs < 0 || C.qs >= SCALES || C.qm < 0 || C.qm >= LEVELS) continue;
      const e = errWith(C);
      if (e < bestE - 1e-12) { bestE = e; best = C; }
    }
    if (best !== T) {
      for (const [i, j] of pts) { const [, w, u, v] = cov[i][j]; num[i] += w * (patchField(best, Q, u, v) - patchField(T, Q, u, v)); }
      toks[pid] = best; changed++;
    }
  });
  return changed;
}

// ── one call: sample, patches, tokens, coverage ──
export function tokenize(kind, nmax, seed = 7, wide = true, P = null) {
  P = P || samplePoints(kind, 12000, seed);
  let lo = Infinity, hi = -Infinity; for (const p of P) { lo = Math.min(lo, p[2]); hi = Math.max(hi, p[2]); }
  const Q = quantizer(lo, hi), tree = buildTree(P, nmax, kind === 'grid' ? 5 : 0);
  const cov = coverage(P, tree), toks = encode(P, tree, Q, cov, wide);
  return { kind, nmax, P, Q, tree, toks, cov, lo, hi, wide };
}
