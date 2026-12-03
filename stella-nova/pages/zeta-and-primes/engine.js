// ============================================================================
//  ZETA AND PRIMES  ·  engine.js  (no DOM; imported by the page, the worker,
//  the saver and tests.mjs)
// ----------------------------------------------------------------------------
//  ζ, θ and Hardy's Z come from ../riemann-zeta/engine.js (tested there).
//  This file adds what the chain from ζ to the primes needs:
//    segSieve        segmented sieve of Eratosthenes, primes up to n
//    piCount         π(x) from a primes array;   mertensSum  Σ_{p<=x} 1/p
//    lambdaTable     Λ(n) and ψ(x) tables;       mobiusTable  μ(n)
//    psi0            ψ_0(x), the staircase with the midpoint at a jump
//    li, Li, Rgram   logarithmic integral, offset form, Riemann's R (Gram series)
//    Jfun            Riemann's J(x) = Σ π(x^{1/n})/n
//    wave, psiRecon  the explicit formula, term by term, with zeros from zeros-data.js
//    reverseSum      −Σ cos(γ u): peaks at ln of the prime powers
//    perronKernel    (1/2πi) ∫_{c−iT}^{c+iT} y^s/s ds, the step that Perron's formula uses
//    tripleLog       ln |ζ(σ)³ ζ(σ+it)⁴ ζ(σ+2it)|
//    eulerPartial, sieveTiles, remainingFactor   the sieve proof of the Euler product
//  GREP MAP   grep -n '^export'
// ============================================================================
import * as Z from '../riemann-zeta/engine.js';
export { ZEROS100 } from './zeros-data.js';
import { ZEROS100 } from './zeros-data.js';
export const TAU = 2 * Math.PI;
export const EULER_GAMMA = 0.5772156649015329;
export const MERTENS_M = 0.2614972128476428;          // Meissel–Mertens constant
export const LI2 = 1.0451637801174927;                // li(2)
export const zetaRe = (s, t = 0) => Z.zeta(s, t)[0];
export const zetaC = (s, t = 0) => Z.zeta(s, t);
export const rng = Z.rng;
export const hardyZ = Z.hardyZ;
export const theta = Z.theta;

// ---- primes ------------------------------------------------------------------
export function segSieve(n, seg = 1 << 15) {
  if (n < 2) return new Int32Array(0);
  const r = Math.floor(Math.sqrt(n)), base = [];
  const small = new Uint8Array(r + 1);
  for (let p = 2; p <= r; p++) { if (small[p]) continue; base.push(p); for (let q = p * p; q <= r; q += p) small[q] = 1; }
  let out = new Int32Array(Math.max(16, Math.ceil(1.3 * n / Math.log(Math.max(n, 3))) + 20)), c = 0;
  const flags = new Uint8Array(seg);
  for (let lo = 2; lo <= n; lo += seg) {
    const hi = Math.min(n, lo + seg - 1);
    flags.fill(0, 0, hi - lo + 1);
    for (const p of base) {
      if (p * p > hi) break;
      for (let q = Math.max(p * p, Math.ceil(lo / p) * p); q <= hi; q += p) flags[q - lo] = 1;
    }
    for (let i = 0; i <= hi - lo; i++) if (!flags[i]) { if (c >= out.length) { const o2 = new Int32Array(out.length * 2); o2.set(out); out = o2; } out[c++] = lo + i; }
  }
  return out.slice(0, c);
}
// number of primes <= x (primes sorted)
export function piCount(primes, x) {
  let lo = 0, hi = primes.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (primes[m] <= x) lo = m + 1; else hi = m; }
  return lo;
}
export function mertensSum(primes, x) { let s = 0; for (let i = 0; i < primes.length && primes[i] <= x; i++) s += 1 / primes[i]; return s; }
// smallest prime factor table to N
function spfTable(N) { const s = new Int32Array(N + 1); for (let i = 2; i <= N; i++) if (!s[i]) for (let j = i; j <= N; j += i) if (!s[j]) s[j] = i; return s; }
// Λ(n) for n <= N
export function lambdaTable(N) {
  const s = spfTable(N), L = new Float64Array(N + 1);
  for (let n = 2; n <= N; n++) { const p = s[n]; let m = n; while (m % p === 0) m /= p; if (m === 1) L[n] = Math.log(p); }
  return L;
}
// ψ(x) at integers: Σ_{n<=x} Λ(n)
export function psiTable(N) { const L = lambdaTable(N), P = new Float64Array(N + 1); for (let n = 1; n <= N; n++) P[n] = P[n - 1] + L[n]; return P; }
// ψ_0(x): the midpoint at a jump. L and P from lambdaTable and psiTable.
export function psi0(x, L, P) {
  if (x < 2) return 0;
  const n = Math.floor(x);
  return P[n] - (x === n ? 0.5 * L[n] : 0);
}
export function mobiusTable(N) {
  const s = spfTable(N), mu = new Int8Array(N + 1); mu[1] = 1;
  for (let n = 2; n <= N; n++) { const p = s[n], m = n / p; mu[n] = m % p === 0 ? 0 : -mu[m]; }
  return mu;
}
// J(x) = Σ_{n>=1} π(x^{1/n})/n
export function Jfun(primes, x) { let s = 0; for (let n = 1; Math.pow(x, 1 / n) >= 2; n++) s += piCount(primes, Math.pow(x, 1 / n) + 1e-9) / n; return s; }

// ---- li, Li, R ---------------------------------------------------------------
export function li(x) {
  const L = Math.log(x); let s = 0, t = 1;
  for (let n = 1; n < 400; n++) { t *= L / n; const d = t / n; s += d; if (d < 1e-17 * Math.abs(s) && n > L) break; }
  return EULER_GAMMA + Math.log(L) + s;
}
export const Li = x => li(x) - LI2;
const ZK = {};
function zk(k) { if (ZK[k] === undefined) ZK[k] = Z.zeta(k + 1, 0)[0]; return ZK[k]; }
// Riemann's R(x) = 1 + Σ_{k>=1} (ln x)^k / (k ζ(k+1) k!)
export function Rgram(x) {
  const L = Math.log(x); let s = 1, t = 1;
  for (let k = 1; k < 300; k++) { t *= L / k; const d = t / (k * zk(k)); s += d; if (d < 1e-17 * s && k > L) break; }
  return s;
}
// R(x) = Σ μ(n)/n li(x^{1/n}), the form that follows from Möbius inversion of J (terms while x^{1/n} > 1.6)
export function Rmobius(x, mu) { let s = 0; for (let n = 1; Math.pow(x, 1 / n) > 1.6; n++) s += mu[n] / n * li(Math.pow(x, 1 / n)); return s; }

// ---- the explicit formula ----------------------------------------------------
// 2 Re(x^ρ/ρ) = 2 √x /|ρ| · cos(γ ln x − arg ρ),  ρ = 1/2 + iγ
export function wave(x, g) { return 2 * Math.sqrt(x) / Math.hypot(0.5, g) * Math.cos(g * Math.log(x) - Math.atan2(g, 0.5)); }
export const trivialTerm = x => -0.5 * Math.log(1 - 1 / (x * x));
// ψ_0(x) ≈ x − Σ_{k<N} 2Re(x^ρk/ρk) − ln 2π − ½ ln(1 − x^{-2})
export function psiRecon(x, N, zs = ZEROS100) {
  let s = 0; for (let k = 0; k < Math.ceil(N) && k < zs.length; k++) s += Math.min(1, N - k) * wave(x, zs[k]);   // a fractional N fades the last wave in
  return x - s - Math.log(TAU) + trivialTerm(x);
}
// −Σ_{k<N} cos(γ_k u): peaks at u = ln n for prime powers n
export function reverseSum(u, N, zs = ZEROS100) { let s = 0; for (let k = 0; k < N && k < zs.length; k++) s -= Math.cos(zs[k] * u); return s; }

// ---- Perron's kernel -----------------------------------------------------------
// (1/2πi) ∫_{c−iT}^{c+iT} y^s/s ds  =  (y^c/π) ∫_0^T (c cos(t ln y) + t sin(t ln y)) /(c² + t²) dt
export function perronKernel(y, c, T) {
  const u = Math.log(y), M = Math.max(200, Math.min(4000, Math.ceil(T * (2 * Math.abs(u) + 8)))), h = T / M;
  const f = t => (c * Math.cos(t * u) + t * Math.sin(t * u)) / (c * c + t * t);
  let s = f(0) + f(T);
  for (let i = 1; i < M; i++) s += (i & 1 ? 4 : 2) * f(i * h);
  return Math.exp(c * u) / Math.PI * s * h / 3;
}

// the height of the first ripple above 1, searched between u = 0.2π/T and 2.5π/T (it sits near u = π/T)
export function kernelPeak(T, c = 1) { let m = 0; for (let i = 0; i <= 40; i++) m = Math.max(m, perronKernel(Math.exp(Math.PI / T * (0.2 + 2.3 * i / 40)), c, T)); return m; }

// ---- 3-4-1 ---------------------------------------------------------------------
export function tripleLog(sigma, t) {
  const a = Z.zeta(sigma, 0)[0], b = Z.zeta(sigma, t), c = Z.zeta(sigma, 2 * t);
  return 3 * Math.log(Math.abs(a)) + 4 * Math.log(Math.hypot(b[0], b[1])) + Math.log(Math.hypot(c[0], c[1]));
}

// ---- the sieve proof of the Euler product -------------------------------------------
// removed[n] = 1 when n has a prime factor among the first k primes; n = 1 is kept
export function sieveTiles(N, k, primes) {
  const out = new Uint8Array(N + 1);
  for (let j = 0; j < k; j++) { const p = primes[j]; for (let n = p; n <= N; n += p) out[n] = 1; }
  return out;
}
export function eulerPartial(s, k, primes) { let v = 1; for (let j = 0; j < k; j++) v /= 1 - Math.pow(primes[j], -s); return v; }
// ζ(s) Π_{j<=k} (1 − p_j^{-s}) = Σ over n with no prime factor among the first k primes of n^{-s}
export function remainingFactor(s, k, primes) { let v = zetaRe(s); for (let j = 0; j < k; j++) v *= 1 - Math.pow(primes[j], -s); return v; }
// −ζ'/ζ(s) by a central difference (real s > 1)
export function negLogDeriv(s, h = 1e-5) { return -(zetaRe(s + h) - zetaRe(s - h)) / (2 * h) / zetaRe(s); }

// ---- π(x) − li(x) against Schoenfeld's bound ------------------------------------------
// Walks the primes from x0 on, keeping li(x) by Simpson steps between primes (a gap is short, so the
// step is exact to 1e-12). At each prime p the extremes of π − li on [p−1, p] are π(p) − li(p) and
// π(p) − 1 − li(p). Returns about `keep` log-spaced samples and the largest ratio |π − li| / bound.
export const schoenfeldBound = x => Math.sqrt(x) * Math.log(x) / (8 * Math.PI);
export function schoenfeldTable(primes, x0 = 2657, keep = 500) {
  let i = piCount(primes, x0 - 1), prev = x0, cur = li(x0);
  const n = primes.length, xs = [], dev = [], mx = [];
  let runMax = 0, maxRatio = 0, maxAt = 0, nextKeep = x0;
  const g = t => 1 / Math.log(t);
  for (; i < n; i++) {
    const p = primes[i], h = (p - prev) / 2;
    cur += (p - prev) / 6 * (g(prev) + 4 * g(prev + h) + g(p)); prev = p;
    const up = i + 1 - cur, dn = i - cur, b = schoenfeldBound(p), a = p > x0 ? Math.max(Math.abs(up), Math.abs(dn)) : Math.abs(up);   // x < x0 is outside the theorem
    if (a > runMax) runMax = a;
    if (a / b > maxRatio) { maxRatio = a / b; maxAt = p; }
    if (p >= nextKeep) { xs.push(p); dev.push(up); mx.push(runMax); nextKeep = p * Math.pow(primes[n - 1] / x0, 1 / keep); }
  }
  return { x: Float64Array.from(xs), dev: Float64Array.from(dev), max: Float64Array.from(mx), maxRatio, maxAt };
}

// ---- the residues collected by a contour at Re s = c --------------------------------------
// The poles of −ζ'/ζ(s) x^s/s to the right of c, each with its residue (section 4).
export function collected(c, x, zs = ZEROS100) {
  let s = 0;
  if (c < 1) s += x;
  if (c < 0.5) for (let k = 0; k < zs.length; k++) s -= wave(x, zs[k]);
  if (c < 0) s -= Math.log(TAU);
  for (let k = 1; -2 * k > c; k++) s += Math.pow(x, -2 * k) / (2 * k);
  return s;
}
