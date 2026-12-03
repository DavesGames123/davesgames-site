// ============================================================================
//  THE BASEL PROBLEM  ·  engine.js — the numbers behind every figure (no DOM)
// ----------------------------------------------------------------------------
//  Everything the page shows is computed here and checked in tests.mjs.
//    sums        partial sums, tail bounds, Euler–Maclaurin tails
//    bernoulli   Bernoulli numbers (BigInt fractions), zeta(2k) / pi^2k
//    sine        partial products of sin(pi x)/(pi x), polynomial coefficients
//    fourier     Fourier sums of f(x) = x, coefficients, Gibbs peak
//    quad        Gauss–Legendre panels; the double integral and its rotation
//    cauchy      cot^2 sums and the squeeze bounds
//    lighthouse  Wastlund's stars on a circle: positions, merges, light sums
//    coprime     gcd, Moebius counts, seeded Monte Carlo, Euler product
//
//  GREP MAP
//    grep -n 'export function partial'    S_N
//    grep -n 'export function emTail'     Euler–Maclaurin tail
//    grep -n 'export function bernoulli'  B_n as a fraction
//    grep -n 'export function prodN'      sine partial product
//    grep -n 'export function fsum'       Fourier partial sum
//    grep -n 'export function gl'         Gauss–Legendre
//    grep -n 'export function rounds'     lighthouse merge rounds
//    grep -n 'export function mc'         Monte Carlo coprime estimate
// ============================================================================
export const PI = Math.PI;
export const Z2 = PI * PI / 6;

export function rng(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---- sums ---------------------------------------------------------------------
// S_N, added from the small terms up, with Kahan compensation.
export function partial(N, p = 2) {
  let s = 0, c = 0;
  for (let n = N; n >= 1; n--) { const y = n ** -p - c, t = s + y; c = (t - s) - y; s = t; }
  return s;
}
// 1/(N+1) < zeta(2) - S_N < 1/N
export const tailLo = N => 1 / (N + 1);
export const tailHi = N => 1 / N;
// Euler–Maclaurin: zeta(2) - S_N = 1/N - 1/(2N^2) + sum_k B_2k / N^(2k+1).
// terms = 0: 1/N only; 1: also -1/(2N^2); 2: + 1/(6N^3); 3: - 1/(30N^5); ...
const B2K = [1 / 6, -1 / 30, 1 / 42, -1 / 30, 5 / 66, -691 / 2730];
export function emTail(N, terms) {
  let t = 1 / N;
  if (terms >= 1) t -= 1 / (2 * N * N);
  for (let k = 1; k <= terms - 1 && k <= B2K.length; k++) t += B2K[k - 1] / N ** (2 * k + 1);
  return t;
}
export const emSum = (N, terms) => partial(N) + emTail(N, terms);
// correct decimal digits of an estimate of pi^2/6
export const digits = v => { const e = Math.abs(v - Z2); return e < 1e-16 ? 16 : Math.max(0, -Math.log10(e)); };

// ---- Bernoulli numbers ----------------------------------------------------------
const gcdB = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
const frac = (n, d) => { if (d < 0n) { n = -n; d = -d; } const g = gcdB(n, d) || 1n; return [n / g, d / g]; };
const BN = [[1n, 1n]];
export function bernoulli(n) {
  while (BN.length <= n) {
    const m = BN.length;
    let sn = 0n, sd = 1n, c = 1n;   // sum_{k<m} C(m+1,k) B_k
    for (let k = 0; k < m; k++) {
      const [bn, bd] = BN[k];
      [sn, sd] = frac(sn * bd + c * bn * sd, sd * bd);
      c = c * BigInt(m + 1 - k) / BigInt(k + 1);
    }
    BN.push(frac(-sn, sd * BigInt(m + 1)));
  }
  return BN[n];
}
const fact = n => { let f = 1n; for (let i = 2n; i <= BigInt(n); i++) f *= i; return f; };
// zeta(2k) = r * pi^(2k), r = |B_2k| 2^(2k-1) / (2k)!   -> [num, den]
export function zeta2kRatio(k) {
  const [bn, bd] = bernoulli(2 * k);
  return frac((bn < 0n ? -bn : bn) * 2n ** BigInt(2 * k - 1), bd * fact(2 * k));
}
export const zeta2k = k => { const [n, d] = zeta2kRatio(k); return Number(n) / Number(d) * PI ** (2 * k); };

// ---- the sine product -------------------------------------------------------------
export const sinc = x => (x === 0 ? 1 : Math.sin(PI * x) / (PI * x));
export function prodN(x, N) { let p = 1; for (let n = 1; n <= N; n++) p *= 1 - x * x / (n * n); return p; }
// coefficients of prod_{n<=N} (1 - t/n^2) in t = x^2 : [1, -e1, e2, ...]
export function polyCoeffs(N, deg = 4) {
  const c = new Array(deg + 1).fill(0); c[0] = 1;
  for (let n = 1; n <= N; n++) for (let j = deg; j >= 1; j--) c[j] -= c[j - 1] / (n * n);
  return c;
}
// sin(pi x)/(pi x) = sum (-1)^j pi^(2j) x^(2j) / (2j+1)!  -> coefficient of x^(2j)
export const sincCoeff = j => (j % 2 ? -1 : 1) * PI ** (2 * j) / Number(fact(2 * j + 1));

// ---- Fourier ------------------------------------------------------------------------
export const fb = n => 2 * (n % 2 ? 1 : -1) / n;          // b_n for f(x) = x on (-pi, pi)
export function fsum(x, N) { let s = 0; for (let n = 1; n <= N; n++) s += fb(n) * Math.sin(n * x); return s; }
// highest value of the partial sum near the jump at pi
export function fpeak(N) {
  let best = -1, at = 0;
  for (let i = 0; i <= 600; i++) { const x = PI - 3 * PI / (N + 0.5) * (i / 600); const v = fsum(x, N); if (v > best) { best = v; at = x; } }
  return { v: best, x: at };
}
// Si(pi) by Gauss–Legendre; the Gibbs ratio is 2 Si(pi) / pi
export const GIBBS = () => 2 * gl(t => (t === 0 ? 1 : Math.sin(t) / t), 0, PI, 40, 2) / PI;
// Parseval energy: (1/pi) int x^2 = sum b_n^2
export const energy = N => { let s = 0; for (let n = 1; n <= N; n++) s += fb(n) ** 2; return s; };

// ---- quadrature -------------------------------------------------------------------------
const GLC = new Map();
function glNodes(n) {
  if (GLC.has(n)) return GLC.get(n);
  const x = new Array(n), w = new Array(n);
  for (let i = 0; i < n; i++) {
    let z = Math.cos(PI * (i + 0.75) / (n + 0.5)), pp = 1;
    for (let it = 0; it < 100; it++) {
      let p1 = 1, p2 = 0;
      for (let j = 1; j <= n; j++) { const p3 = p2; p2 = p1; p1 = ((2 * j - 1) * z * p2 - (j - 1) * p3) / j; }
      pp = n * (z * p1 - p2) / (z * z - 1);
      const dz = p1 / pp; z -= dz; if (Math.abs(dz) < 1e-15) break;
    }
    x[i] = z; w[i] = 2 / ((1 - z * z) * pp * pp);
  }
  const r = { x, w }; GLC.set(n, r); return r;
}
// n-point Gauss–Legendre on `panels` equal panels of [a, b]
export function gl(f, a, b, n = 16, panels = 1) {
  const { x, w } = glNodes(n); let s = 0;
  for (let p = 0; p < panels; p++) {
    const lo = a + (b - a) * p / panels, hi = a + (b - a) * (p + 1) / panels, h = (hi - lo) / 2, m = (hi + lo) / 2;
    for (let i = 0; i < n; i++) s += w[i] * h * f(m + h * x[i]);
  }
  return s;
}
// the integrand of the double integral
export const kernel = (x, y) => 1 / (1 - x * y);
// int int over the unit square of 1/(1-xy), with x = 1-e^-s, y = 1-e^-t (smooth, no singularity)
export function squareIntegral(L = 40, panels = 10, n = 16) {
  return gl(s => gl(t => {
    const ex = Math.exp(-s), ey = Math.exp(-t);
    return ex * ey / (ex + ey - ex * ey);
  }, 0, L, n, panels), 0, L, n, panels);
}
// after u = (x+y)/2, v = (y-x)/2 :  2 int int 1/(1-u^2+v^2) du dv over the diamond.
// inner v integral, closed form, and the two outer pieces
export const innerV = (u, a) => 2 / Math.sqrt(1 - u * u) * Math.atan(a / Math.sqrt(1 - u * u));
export const pieceA = () => gl(u => 2 * innerV(u, u), 0, 0.5, 24, 2);                       // pi^2/18
export const pieceB = () => gl(w => 2 * innerV(1 - w * w, w * w) * 2 * w, 0, Math.SQRT1_2, 24, 2); // pi^2/9
// the partial sum of the integrand: sum_{k<K} (xy)^k, and its integral sum_{k<K} 1/(k+1)^2 = S_K
export const kernelK = (x, y, K) => { const q = x * y; return q === 1 ? K : (1 - q ** K) / (1 - q); };

// ---- Cauchy ---------------------------------------------------------------------------------
export const cot2sum = m => { let s = 0; for (let k = 1; k <= m; k++) s += 1 / Math.tan(k * PI / (2 * m + 1)) ** 2; return s; };
export const csc2sum = m => { let s = 0; for (let k = 1; k <= m; k++) s += 1 / Math.sin(k * PI / (2 * m + 1)) ** 2; return s; };
export const cot2closed = m => m * (2 * m - 1) / 3;
export const csc2closed = m => 2 * m * (m + 1) / 3;
// bounds on S_m = sum_{k<=m} 1/k^2 from  cot^2 < 1/x^2 < csc^2
export const cauchyLo = m => PI * PI * m * (2 * m - 1) / (3 * (2 * m + 1) ** 2);
export const cauchyHi = m => PI * PI * 2 * m * (m + 1) / (3 * (2 * m + 1) ** 2);
// P_m(t) = sum_j (-1)^j C(2m+1, 2j+1) t^(m-j); its roots are cot^2(k pi/(2m+1))
export function cauchyPoly(m, t) {
  let s = 0, c = BigInt(2 * m + 1), j = 0;
  const binom = (n, k) => { let r = 1n; for (let i = 1n; i <= BigInt(k); i++) r = r * (BigInt(n) - i + 1n) / i; return r; };
  for (j = 0; j <= m; j++) s += (j % 2 ? -1 : 1) * Number(binom(2 * m + 1, 2 * j + 1)) * t ** (m - j);
  return s;
}

// ---- Wastlund's lighthouses --------------------------------------------------------------------
// N stars (N a power of 2) on a circle of perimeter N (so the neighbour spacing is 1 and the
// diameter is N/pi). The point P sits on the circle at arc distance x from star 0.
// A round gives the points that carry light; round 0 is the N stars. Round r merges each
// pair of opposite points into the foot of the perpendicular from P: 2^r-fold fewer points.
export function rounds(N, x) {
  const R = N / (2 * PI), O = [0, 0];
  const ang = a => [R * Math.cos(a), R * Math.sin(a)];
  const P = ang(2 * PI * x / N);
  let pts = Array.from({ length: N }, (_, k) => ang(2 * PI * k / N));
  const out = [{ pts, P, O, R, centre: O, rad: R }];
  let cen = O, rad = R;
  while (pts.length > 1) {
    const h = pts.length / 2, next = [];
    for (let k = 0; k < h; k++) {
      const a = pts[k], b = pts[k + h];
      const dx = b[0] - a[0], dy = b[1] - a[1], d2 = dx * dx + dy * dy;
      const t = ((P[0] - a[0]) * dx + (P[1] - a[1]) * dy) / d2;
      next.push([a[0] + t * dx, a[1] + t * dy]);
    }
    pts = next; rad /= 2; cen = [(cen[0] + P[0]) / 2, (cen[1] + P[1]) / 2];
    out.push({ pts, P, O, R, centre: cen, rad, from: h * 2 });
  }
  return out;
}
export const light = (pts, P) => pts.reduce((s, q) => s + 1 / ((q[0] - P[0]) ** 2 + (q[1] - P[1]) ** 2), 0);
// Wastlund: light at P from N stars = (pi / sin(pi x))^2 for every N = 2^j
export const lightClosed = x => (PI / Math.sin(PI * x)) ** 2;
// the sum over all integers n of 1/(n - x)^2, cut at |n| <= M (the tail is below 2/M)
export function lattSum(x, M) { let s = 0; for (let n = -M; n <= M; n++) s += 1 / (n - x) ** 2; return s; }

// ---- coprime pairs -------------------------------------------------------------------------------
export const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
export function mobius(n) {
  const mu = new Int8Array(n + 1).fill(1), comp = new Uint8Array(n + 1);
  for (let p = 2; p <= n; p++) if (!comp[p]) {
    for (let k = p; k <= n; k += p) { if (k > p) comp[k] = 1; mu[k] = -mu[k]; }
    for (let k = p * p; k <= n; k += p * p) mu[k] = 0;
  }
  mu[0] = 0; return mu;
}
// number of pairs (a, b) in [1,N]^2 with gcd 1, sum_d mu(d) floor(N/d)^2
export function coprimeCount(N) {
  const mu = mobius(N); let s = 0;
  for (let d = 1; d <= N; d++) if (mu[d]) s += mu[d] * Math.floor(N / d) ** 2;
  return s;
}
// the same by brute force
export function coprimeBrute(N) { let s = 0; for (let a = 1; a <= N; a++) for (let b = 1; b <= N; b++) if (gcd(a, b) === 1) s++; return s; }
export const coprimeErrBound = N => 2 * N * (1 + Math.log(N)) + N;
export const primesTo = n => { const s = new Uint8Array(n + 1), r = []; for (let i = 2; i <= n; i++) if (!s[i]) { r.push(i); for (let j = i * i; j <= n; j += i) s[j] = 1; } return r; };
export const eulerProduct = P => primesTo(P).reduce((p, q) => p * (1 - 1 / (q * q)), 1);
export function smallestPrime(n) { for (let p = 2; p * p <= n; p++) if (n % p === 0) return p; return n; }
// seeded Monte Carlo: n random pairs from [1, M]; the state can be continued
export function mc(seed, n, M) { const r = rng(seed); let h = 0; for (let i = 0; i < n; i++) { const a = 1 + Math.floor(r() * M), b = 1 + Math.floor(r() * M); if (gcd(a, b) === 1) h++; } return h / n; }
export const COPRIME = 6 / (PI * PI);
