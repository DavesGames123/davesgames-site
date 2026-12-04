// ============================================================================
//  PARTICLES4ALL MATHS  ·  toys.js — pure CPU step functions, no DOM
// ----------------------------------------------------------------------------
//  Small 2D versions of the solver steps that the page explains, written to
//  follow the vendored WGSL line by line (stella-nova/pages/particles4all/
//  vendor/src/). They are teaching toys, not the solver: the solver is 3D and
//  runs on the GPU. Where the 2D toy has to differ, the comment says so.
//
//  WHAT IS COPIED FROM THE VENDORED CODE
//    - h = 2 d, particle mass calibrated so the densest particle has rho0
//      (scene.js buildScene), denomRest from the interior particles
//    - the counting-sort grid and the 3-cell-wide row ranges (wgsl.js)
//    - lambda: one-sided C, denominator |sum g|^2 + sum |g|^2 + eps (lambdaWGSL)
//    - delta: (lambda_i + lambda_j + sCorr) grad W, boundary particles, omega,
//      clamp, Jacobi (read pred, write the other buffer)   (deltaWGSL)
//    - velocity from positions, then XSPH, then finalize
//    - shape matching: A = sum p q^T, divide by |det|^(1/n), Newton iteration
//      R <- (R + R^-T)/2, at most 8 times, stop when the squared change is
//      below 1e-12                                          (bodyResolveWGSL)
//
//  WHAT DIFFERS
//    - 2D kernel constants (the code's are 3D: 315/(64 pi h^9) and
//      -45/(pi h^6)). The 2D ones below are the unit-integral constants,
//      worked out for this page and tested numerically: tests.mjs.
//    - no surface tension, no rigid-body / fluid coupling in these toys
//
//  EXPORTS   grep -n "^export" toys.js
//    kernels poly6 makeGrid sortGrid makeFluid cloneFluid compress
//    lambdaPass deltaPass substep relaxCurve densityStats
//    polarNewton exactRotation shapeMatch projectShape rmsDeform lShape
// ============================================================================

export const PI = Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---- kernels (2D constants) ---------------------------------------------------
// poly6 value:  W(r) = 4/(pi h^8) (h^2 - r^2)^3
// spiky gradient: grad W = -30/(pi h^5) (h - r)^2 r_hat   (the code uses only the gradient)
export function kernels(h) {
  return { h, h2: h * h, poly6: 4 / (PI * h ** 8), spiky: -30 / (PI * h ** 5) };
}
export function poly6(K, r2) {
  if (r2 >= K.h2) return 0;
  const t = K.h2 - r2;
  return K.poly6 * t * t * t;
}

// ---- grid: cell size h, counting sort (count, exclusive scan, scatter) -------------
export function makeGrid(box, h) {
  return { h, nx: Math.max(1, Math.floor(box[0] / h)), ny: Math.max(1, Math.floor(box[1] / h)) };
}
function cellX(G, x) { return clamp(Math.floor(x / G.h), 0, G.nx - 1); }
function cellY(G, y) { return clamp(Math.floor(y / G.h), 0, G.ny - 1); }
// returns { start, order }: particles of cell c are order[start[c] .. start[c+1])
export function sortGrid(G, xs, ys, n) {
  const nCells = G.nx * G.ny;
  const start = new Int32Array(nCells + 1), cell = new Int32Array(n), order = new Int32Array(n);
  for (let i = 0; i < n; i++) { cell[i] = cellY(G, ys[i]) * G.nx + cellX(G, xs[i]); start[cell[i] + 1]++; }   // count
  for (let c = 0; c < nCells; c++) start[c + 1] += start[c];                                                   // scan (start[c] = sum of counts before c)
  const cursor = new Int32Array(nCells);
  for (let i = 0; i < n; i++) order[start[cell[i]] + cursor[cell[i]]++] = i;                                   // scatter
  return { start, order };
}

// ---- fluid state -------------------------------------------------------------------
// box = [width, height] in metres, d = particle spacing, h = 2 d, rho0 = 1000 (scene.js defaults)
export function makeFluid({ nx = 12, ny = 14, d = 0.02, box = [0.56, 0.4], origin = [0.04, 0.04], rho0 = 1000 } = {}) {
  const h = 2 * d, K = kernels(h), G = makeGrid(box, h);
  const n = nx * ny;
  const x = new Float64Array(n), y = new Float64Array(n);
  let seed = 12345;                                         // scene.js fluidBlock: same tiny jitter
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed / 0x7fffffff - 0.5) * 0.002 * d; };
  let k = 0;
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) { x[k] = origin[0] + (ix + 0.5) * d + rnd(); y[k] = origin[1] + (iy + 0.5) * d + rnd(); k++; }

  // boundary particles on the box outline, spacing about d; psi = rho0 / sum W   (scene.js boundaryParticles)
  const nbx = Math.max(2, Math.ceil(box[0] / d) + 1), nby = Math.max(2, Math.ceil(box[1] / d) + 1);
  const sx = box[0] / (nbx - 1), sy = box[1] / (nby - 1), bp = [];
  for (let ix = 0; ix < nbx; ix++) for (let iy = 0; iy < nby; iy++)
    if (ix === 0 || ix === nbx - 1 || iy === 0 || iy === nby - 1) bp.push(ix * sx, iy * sy);
  const nb = bp.length / 2, bx0 = new Float64Array(nb), by0 = new Float64Array(nb), psi0 = new Float64Array(nb);
  for (let i = 0; i < nb; i++) { bx0[i] = bp[2 * i]; by0[i] = bp[2 * i + 1]; }
  for (let i = 0; i < nb; i++) {
    let s = 0;
    for (let j = 0; j < nb; j++) s += poly6(K, (bx0[i] - bx0[j]) ** 2 + (by0[i] - by0[j]) ** 2);
    psi0[i] = s > 0 ? rho0 / s : 0;                         // includes the particle itself, as in the code
  }
  const bg = sortGrid(G, bx0, by0, nb);
  const bx = new Float64Array(nb), by = new Float64Array(nb), psi = new Float64Array(nb);
  for (let s = 0; s < nb; s++) { const i = bg.order[s]; bx[s] = bx0[i]; by[s] = by0[i]; psi[s] = psi0[i]; }

  // mass: m = rho0 d^2, then scaled so the densest particle has exactly rho0 (scene.js 277-283)
  const S = {
    n, nb, h, d, K, G, box, rho0, mass: rho0 * d * d, V: d * d,
    clampMin: [0.5 * d, 0.5 * d], clampMax: [box[0] - 0.5 * d, box[1] - 0.5 * d],
    x, y, vx: new Float64Array(n), vy: new Float64Array(n),
    px: new Float64Array(x), py: new Float64Array(y), qx: new Float64Array(n), qy: new Float64Array(n),
    lam: new Float64Array(n), rho: new Float64Array(n), cx: new Float64Array(n), cy: new Float64Array(n),
    bx, by, psi, bstart: bg.start, denomRest: 0, grid: null,
  };
  const fluidOnlyDensity = () => {
    const g = sortGrid(G, x, y, n), out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let rho = S.mass * poly6(K, 0);
      eachFluid(S, g, i, x, y, (j, dx, dy, r2) => { rho += S.mass * poly6(K, r2); });
      out[i] = rho;
    }
    return out;
  };
  let maxRho = 0; for (const r of fluidOnlyDensity()) maxRho = Math.max(maxRho, r);
  if (maxRho > 0.5 * rho0) S.mass *= rho0 / maxRho;
  S.V = S.mass / rho0;
  // denomRest: the largest |sum g|^2 + sum |g|^2 over interior particles (scene.js 289-310)
  {
    const g = sortGrid(G, x, y, n), dens = fluidOnlyDensity();
    let best = 0;
    for (let i = 0; i < n; i++) {
      if (dens[i] < 0.99 * rho0) continue;
      let gx = 0, gy = 0, s2 = 0;
      eachFluid(S, g, i, x, y, (j, dx, dy, r2) => {
        if (r2 < 1e-12) return;
        const r = Math.sqrt(r2), hr = K.h - r, s = S.V * K.spiky * hr * hr / r;
        gx += s * dx; gy += s * dy; s2 += s * s * r2;
      });
      best = Math.max(best, gx * gx + gy * gy + s2);
    }
    S.denomRest = best;
  }
  return S;
}

// visit every other fluid particle j of i inside radius h; fn(j, dx, dy, r2) with d = p_i - p_j
function eachFluid(S, g, i, xs, ys, fn) {
  const G = S.G, xi = xs[i], yi = ys[i], cx = cellX(G, xi), cy = cellY(G, yi);
  const x0 = Math.max(cx - 1, 0), x1 = Math.min(cx + 1, G.nx - 1);
  for (let dy = -1; dy <= 1; dy++) {
    const yy = cy + dy; if (yy < 0 || yy >= G.ny) continue;
    const row = yy * G.nx, b = g.start[row + x0], e = g.start[row + x1 + 1];     // one contiguous range per row of cells
    for (let s = b; s < e; s++) {
      const j = g.order[s]; if (j === i) continue;
      const ddx = xi - xs[j], ddy = yi - ys[j], r2 = ddx * ddx + ddy * ddy;
      if (r2 >= S.K.h2) continue;
      fn(j, ddx, ddy, r2);
    }
  }
}
function eachBoundary(S, xi, yi, fn) {
  const G = S.G, cx = cellX(G, xi), cy = cellY(G, yi);
  const x0 = Math.max(cx - 1, 0), x1 = Math.min(cx + 1, G.nx - 1);
  for (let dy = -1; dy <= 1; dy++) {
    const yy = cy + dy; if (yy < 0 || yy >= G.ny) continue;
    const row = yy * G.nx, b = S.bstart[row + x0], e = S.bstart[row + x1 + 1];
    for (let k = b; k < e; k++) {
      const ddx = xi - S.bx[k], ddy = yi - S.by[k], r2 = ddx * ddx + ddy * ddy;
      if (r2 >= S.K.h2 || r2 < 1e-12) continue;
      fn(k, ddx, ddy, r2);
    }
  }
}

export function cloneFluid(S) {
  const c = Object.assign({}, S);
  for (const k of ['x', 'y', 'vx', 'vy', 'px', 'py', 'qx', 'qy', 'lam', 'rho', 'cx', 'cy']) c[k] = new Float64Array(S[k]);
  c.grid = null;
  return c;
}
// scale the block about its centre (f < 1 packs it denser than rest)
export function compress(S, f) {
  let mx = 0, my = 0;
  for (let i = 0; i < S.n; i++) { mx += S.x[i]; my += S.y[i]; }
  mx /= S.n; my /= S.n;
  for (let i = 0; i < S.n; i++) {
    S.x[i] = mx + (S.x[i] - mx) * f; S.y[i] = my + (S.y[i] - my) * f; S.px[i] = S.x[i]; S.py[i] = S.y[i];
  }
}

// ---- lambda (lambdaWGSL) -----------------------------------------------------------
//  rho_i = m W(0) + sum_j m W + sum_k psi_k W      C_i = rho_i / rho0 - 1
//  lambda_i = -C_i / (|sum g|^2 + sum |g|^2 + eps + 1e-12)   if C_i > 0, else 0
//  g_ij = V gradW_spiky(r_ij);  boundary particles add to the sum, not to sum |g|^2
export function lambdaPass(S, P) {
  const { K, V, mass, rho0 } = S, eps = Math.max(1e-9, P.cfmRel * S.denomRest);
  for (let i = 0; i < S.n; i++) {
    let rho = mass * poly6(K, 0), gx = 0, gy = 0, s2 = 0;
    eachFluid(S, S.grid, i, S.px, S.py, (j, dx, dy, r2) => {
      rho += mass * poly6(K, r2);
      if (r2 > 1e-12) {
        const r = Math.sqrt(r2), hr = K.h - r, s = V * K.spiky * hr * hr / r;
        gx += s * dx; gy += s * dy; s2 += s * s * r2;
      }
    });
    eachBoundary(S, S.px[i], S.py[i], (k, dx, dy, r2) => {
      rho += S.psi[k] * poly6(K, r2);
      const r = Math.sqrt(r2), hr = K.h - r, s = (S.psi[k] / rho0) * K.spiky * hr * hr / r;
      gx += s * dx; gy += s * dy;
    });
    S.rho[i] = rho;
    const C = rho / rho0 - 1;
    S.lam[i] = C > 0 ? -C / (gx * gx + gy * gy + s2 + eps + 1e-12) : 0;
  }
}

// ---- delta (deltaWGSL) -------------------------------------------------------------
//  dp_i = V sum_j (lambda_i + lambda_j + s_corr) gradW_spiky(r_ij) + (1/rho0) sum_k lambda_i psi_k gradW(r_ik)
//  s_corr = -k' (W(r)/W(dq))^4,  k' = sCorrK / (denomRest max(1, iterations)),  dq = sCorrDq h
//  p_i <- clamp(p_i + omega dp_i)   (or omega / n_c if sorAverage); reads p, writes q (Jacobi)
export function deltaPass(S, P) {
  const { K, V, rho0 } = S;
  const kS = P.sCorrK / (S.denomRest * Math.max(1, P.iterations));
  const rq = P.sCorrDq * K.h, tq = K.h2 - rq * rq, wq = K.poly6 * tq * tq * tq, invWq = wq > 0 ? 1 / wq : 0;
  for (let i = 0; i < S.n; i++) {
    const li = S.lam[i];
    let dx = 0, dy = 0, bx = 0, by = 0, nc = 1;
    eachFluid(S, S.grid, i, S.px, S.py, (j, ddx, ddy, r2) => {
      if (r2 < 1e-12) return;
      const r = Math.sqrt(r2), hr = K.h - r, s = K.spiky * hr * hr / r;
      const t = K.h2 - r2, ratio = K.poly6 * t * t * t * invWq, r2r = ratio * ratio;
      const sc = -kS * r2r * r2r;
      const f = (li + S.lam[j] + sc) * s;
      dx += f * ddx; dy += f * ddy; nc += 1;
    });
    eachBoundary(S, S.px[i], S.py[i], (k, ddx, ddy, r2) => {
      const r = Math.sqrt(r2), hr = K.h - r, f = li * S.psi[k] * (K.spiky * hr * hr / r);
      bx += f * ddx; by += f * ddy;
    });
    dx = dx * V + bx / rho0; dy = dy * V + by / rho0;
    const scale = P.sorAverage ? P.omega / Math.max(nc, 1) : P.omega;
    S.qx[i] = clamp(S.px[i] + dx * scale, S.clampMin[0], S.clampMax[0]);
    S.qy[i] = clamp(S.py[i] + dy * scale, S.clampMin[1], S.clampMax[1]);
  }
}
function swapPred(S) {
  let t = S.px; S.px = S.qx; S.qx = t;
  t = S.py; S.py = S.qy; S.qy = t;
}

// ---- one substep (sim.js step: predict, grid, iterations, velocity, XSPH, finalize) --------
export const DEFAULTS = { dt: 1 / 240, gravity: 9.81, iterations: 4, omega: 1, sCorrK: 0.1, sCorrDq: 0.3, xsphC: 0.05, cfmRel: 0.01, sorAverage: false };
export function substep(S, Pin) {
  const P = Object.assign({}, DEFAULTS, Pin), { dt, K } = Object.assign({ K: S.K }, P);
  for (let i = 0; i < S.n; i++) {                              // predictWGSL: v += dt g; p = x + dt v
    S.vy[i] -= dt * P.gravity;
    S.px[i] = S.x[i] + dt * S.vx[i]; S.py[i] = S.y[i] + dt * S.vy[i];
  }
  S.grid = sortGrid(S.G, S.px, S.py, S.n);                     // once per substep, from the predicted positions
  const iters = Math.max(1, P.iterations | 0);
  for (let it = 0; it < iters; it++) { lambdaPass(S, P); deltaPass(S, P); swapPred(S); }
  for (let i = 0; i < S.n; i++) { S.vx[i] = (S.px[i] - S.x[i]) / dt; S.vy[i] = (S.py[i] - S.y[i]) / dt; }   // velFromPosWGSL
  for (let i = 0; i < S.n; i++) {                              // xsphWGSL: c sum m W / max(rho_j, rho0/2) (v_j - v_i)
    let ax = 0, ay = 0;
    eachFluid(S, S.grid, i, S.px, S.py, (j, dx, dy, r2) => {
      const f = S.mass * poly6(K, r2) / Math.max(S.rho[j], 0.5 * S.rho0);
      ax += f * (S.vx[j] - S.vx[i]); ay += f * (S.vy[j] - S.vy[i]);
    });
    S.cx[i] = P.xsphC * ax; S.cy[i] = P.xsphC * ay;
  }
  for (let i = 0; i < S.n; i++) {                              // finalizeWGSL: v += corr; x = p
    S.vx[i] += S.cx[i]; S.vy[i] += S.cy[i]; S.x[i] = S.px[i]; S.y[i] = S.py[i];
  }
}

// mean and max of C+ = max(rho/rho0 - 1, 0) at the current predicted positions
export function densityStats(S, Pin) {
  const P = Object.assign({}, DEFAULTS, Pin);
  if (!S.grid) S.grid = sortGrid(S.G, S.px, S.py, S.n);
  lambdaPass(S, P);
  let sum = 0, mx = 0, mean = 0;
  for (let i = 0; i < S.n; i++) { const c = Math.max(S.rho[i] / S.rho0 - 1, 0); sum += c; if (c > mx) mx = c; mean += S.rho[i] / S.rho0; }
  return { meanC: sum / S.n, maxC: mx, meanRatio: mean / S.n };
}

// The density constraint alone: starting from S0 (positions x), k = 0..maxIters Jacobi
// iterations of lambda + delta with no gravity and no velocity update. Returns one
// entry per k: { k, maxC, meanC, px, py }  (the grid is built once, as in the code).
export function relaxCurve(S0, maxIters, Pin) {
  const S = cloneFluid(S0), P = Object.assign({}, DEFAULTS, Pin);
  S.px.set(S.x); S.py.set(S.y);
  S.grid = sortGrid(S.G, S.px, S.py, S.n);
  const out = [];
  for (let k = 0; k <= maxIters; k++) {
    const st = densityStats(S, P);
    out.push({ k, maxC: st.maxC, meanC: st.meanC, px: new Float64Array(S.px), py: new Float64Array(S.py), rho: new Float64Array(S.rho) });
    if (k < maxIters) { deltaPass(S, P); swapPred(S); }
  }
  return out;
}

// ======================================================================================
//  shape matching, 2D version of bodyCov / bodyResolve / bodyProject
// ======================================================================================
// A = [a11, a12, a21, a22], row-major.
// bodyResolveWGSL:  det = det A;  if |det| < 1e-12 then A = I;  A /= |det|^(1/n) (n = 3 there, 2 here);
//   R = A;  repeat at most 8 times:  next = (R + R^-T) / 2;  stop if |next - R|_F^2 < 1e-12
// maxIter = 0 returns the scaled A itself (not yet a rotation).
export function polarNewton(A, maxIter = 8) {
  let [a, b, c, d] = A;
  let det = a * d - b * c;
  if (Math.abs(det) < 1e-12) { a = 1; b = 0; c = 0; d = 1; det = 1; }
  const s = Math.sqrt(Math.abs(det));
  if (s > 1e-6) { a /= s; b /= s; c /= s; d /= s; }
  let used = 0;
  for (let it = 0; it < maxIter; it++) {
    const dt = a * d - b * c, inv = Math.abs(dt) > 1e-20 ? 1 / dt : 0;
    // R^-T for [[a,b],[c,d]] is (1/det) [[d,-c],[-b,a]]
    const na = 0.5 * (a + d * inv), nb = 0.5 * (b - c * inv), nc = 0.5 * (c - b * inv), nd = 0.5 * (d + a * inv);
    const sq = (na - a) ** 2 + (nb - b) ** 2 + (nc - c) ** 2 + (nd - d) ** 2;
    a = na; b = nb; c = nc; d = nd; used++;
    if (sq < 1e-12) break;
  }
  return { R: [a, b, c, d], iters: used, det };
}
// closed-form rotation maximising tr(R^T A): the polar factor when det A > 0
export function exactRotation(A) {
  const th = Math.atan2(A[2] - A[1], A[0] + A[3]);
  return [Math.cos(th), -Math.sin(th), Math.sin(th), Math.cos(th)];
}
// P: positions, Q: rest offsets (mean zero), both [[x, y], ...]. A = sum (p - c) q^T.
export function shapeMatch(P, Q, maxIter = 8) {
  const n = P.length; let cx = 0, cy = 0;
  for (const p of P) { cx += p[0]; cy += p[1]; }
  cx /= n; cy /= n;
  let a = 0, b = 0, c = 0, d = 0;
  for (let i = 0; i < n; i++) {
    const px = P[i][0] - cx, py = P[i][1] - cy, qx = Q[i][0], qy = Q[i][1];
    a += px * qx; b += px * qy; c += py * qx; d += py * qy;     // A[r][col] = sum p_r q_col
  }
  const A = [a, b, c, d], r = polarNewton(A, maxIter);
  return { c: [cx, cy], A, R: r.R, iters: r.iters, det: r.det };
}
// bodyProjectWGSL: p_i = c + R q_i  (stiffness 1: the particle is moved all the way)
export function projectShape(c, R, Q) {
  return Q.map(q => [c[0] + R[0] * q[0] + R[1] * q[1], c[1] + R[2] * q[0] + R[3] * q[1]]);
}
export function rmsDeform(P, c, R, Q) {
  const T = projectShape(c, R, Q); let s = 0;
  for (let i = 0; i < P.length; i++) s += (P[i][0] - T[i][0]) ** 2 + (P[i][1] - T[i][1]) ** 2;
  return Math.sqrt(s / P.length);
}
// an L-shaped lattice of rest offsets, centred (asymmetric, so the rotation is unique)
export function lShape(step = 0.2) {
  const pts = [];
  for (let j = 0; j < 2; j++) for (let i = 0; i < 9; i++) pts.push([i * step, j * step]);
  for (let j = 2; j < 7; j++) for (let i = 0; i < 2; i++) pts.push([i * step, j * step]);
  let mx = 0, my = 0; for (const p of pts) { mx += p[0]; my += p[1]; }
  mx /= pts.length; my /= pts.length;
  return pts.map(p => [p[0] - mx, p[1] - my]);
}
