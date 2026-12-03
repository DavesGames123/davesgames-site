// ============================================================================
//  RIEMANN ZETA  ·  engine.js  (no DOM, ES module)
// ----------------------------------------------------------------------------
//  The numerics under the page. A complex number is a pair [re, im]. Most
//  functions also take (re, im) as two numbers, which is faster in the
//  loops that draw the domain colouring.
//
//    zeta(re, im)        ζ(s) for every s ≠ 1, about 1e-12 relative for |Im s| ≤ 250.
//                        Re s ≥ 0: Euler–Maclaurin summation. Re s < 0: the
//                        functional equation. The trivial zeros return exact 0.
//    zetaEta(re, im, n)  Borwein's algorithm for the alternating series η(s),
//                        ζ = η / (1 − 2^(1−s)). Re s ≥ 1/2. A second method,
//                        used to cross-check zeta().
//    lnGamma(re, im)     ln Γ(z), Stirling series after a shift. The branch
//                        of Im is continuous for Re z > 0 (θ(t) needs that).
//    theta(t), hardyZ(t) the Riemann–Siegel θ and Hardy's Z, real for real t.
//    hardyZRS(t, K)      Z by the Riemann–Siegel formula with K correction
//                        terms (K ≤ 3), for t of 50 and more.
//    zeros(count)        the first `count` zeros on the critical line, by
//                        sign changes of Z and Illinois refinement.
//    gram(n)             the Gram point g_n, θ(g_n) = nπ, n ≥ −1.
//    countN(T), riemannN(T)  zeros counted up to T, and θ(T)/π + 1.
//    psi(x), psiExplicit(x, zeros, K)  Chebyshev ψ and Riemann's formula.
//    bernoulli(n)        exact [num, den] as BigInt.
//    domainColor(re, im, o)  [r, g, b] of one w-plane value.
//    renderRows(p)       generator of one tile of the domain colouring.
//
//  GREP MAP  (grep -n '<anchor>' engine.js)
//    "// COMPLEX"  "// BERNOULLI"  "// GAMMA"  "// ZETA"  "// HARDY"
//    "// RIEMANN-SIEGEL"  "// ZEROS"  "// PRIMES"  "// COLOUR"
// ============================================================================
export const TAU = 2 * Math.PI;
const LN2 = Math.LN2, LNPI = Math.log(Math.PI);

// ---- COMPLEX ---------------------------------------------------------------
export const cadd = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const csub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
export const cdiv = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
export const cabs = a => Math.hypot(a[0], a[1]);
export const carg = a => Math.atan2(a[1], a[0]);
export const cexp = a => { const e = Math.exp(a[0]); return [e * Math.cos(a[1]), e * Math.sin(a[1])]; };
export const clog = a => [Math.log(Math.hypot(a[0], a[1])), Math.atan2(a[1], a[0])];
export const cscale = (a, k) => [a[0] * k, a[1] * k];
export const cpow = (a, b) => cexp(cmul(b, clog(a)));
export const csin = a => [Math.sin(a[0]) * Math.cosh(a[1]), Math.cos(a[0]) * Math.sinh(a[1])];
export const ccos = a => [Math.cos(a[0]) * Math.cosh(a[1]), -Math.sin(a[0]) * Math.sinh(a[1])];

// ---- BERNOULLI -------------------------------------------------------------
const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
const BCACHE = [[1n, 1n]];
// B_n as an exact fraction [num, den], B_1 = -1/2. From sum_{j<=m} C(m+1,j) B_j = 0.
export function bernoulli(n) {
  while (BCACHE.length <= n) {
    const m = BCACHE.length;
    let num = 0n, den = 1n, c = 1n;                       // c = C(m+1, j)
    for (let j = 0; j < m; j++) {
      const [bn, bd] = BCACHE[j];
      num = num * bd + c * bn * den; den = den * bd;
      const g = gcd(num, den) || 1n; num /= g; den /= g;
      c = c * BigInt(m + 1 - j) / BigInt(j + 1);
    }
    let rn = -num, rd = den * BigInt(m + 1);
    const g = gcd(rn, rd) || 1n; rn /= g; rd /= g;
    if (rd < 0n) { rn = -rn; rd = -rd; }
    BCACHE.push([rn, rd]);
  }
  return BCACHE[n];
}
export function bernoulliTex(n) {
  const [a, b] = bernoulli(n);
  return b === 1n ? String(a) : (a < 0n ? '-' : '') + `\\frac{${a < 0n ? -a : a}}{${b}}`;
}
// c_k = B_2k / (2k)!  as doubles, for Euler–Maclaurin
const EM_M = 14;
const EMC = [0];
for (let k = 1; k <= EM_M; k++) {
  const [a, b] = bernoulli(2 * k); let f = 1n; for (let i = 2n; i <= BigInt(2 * k); i++) f *= i;
  EMC.push(Number(a) / Number(b) / Number(f));
}
const LNN = new Float64Array(1024); for (let i = 1; i < 1024; i++) LNN[i] = Math.log(i);

// ---- GAMMA -----------------------------------------------------------------
const STIRLING = [1 / 12, -1 / 360, 1 / 1260, -1 / 1680, 1 / 1188, -691 / 360360, 1 / 156, -3617 / 122400];
// ln Γ(re + i im). For Re z > 0 the shift loop adds ln of each factor,
// every one with Re > 0, so Im ln Γ is the continuous branch.
export function lnGamma(re, im) {
  if (re <= 0) {   // reflection: Γ(z) Γ(1-z) = π / sin(πz)
    const a = lnGamma(1 - re, -im), s = lnSin(Math.PI * re, Math.PI * im);
    return [LNPI - s[0] - a[0], -s[1] - a[1]];
  }
  let sr = 0, si = 0, x = re;
  while (x < 15) {   // lnΓ(z) = lnΓ(z+1) - ln z
    sr += 0.5 * Math.log(x * x + im * im); si += Math.atan2(im, x); x += 1;
  }
  const d = x * x + im * im, ir = x / d, ii = -im / d;       // 1/z
  const lr = 0.5 * Math.log(d), li = Math.atan2(im, x);
  let rr = (x - 0.5) * lr - im * li - x + 0.5 * Math.log(TAU);
  let ri = (x - 0.5) * li + im * lr - im;
  const zr = ir * ir - ii * ii, zi = 2 * ir * ii;              // 1/z^2
  let pr = ir, pi = ii;
  for (let k = 0; k < STIRLING.length; k++) {
    rr += STIRLING[k] * pr; ri += STIRLING[k] * pi;
    const t = pr * zr - pi * zi; pi = pr * zi + pi * zr; pr = t;
  }
  return [rr - sr, ri - si];
}
// ln sin(a + ib), any branch; stable for large |b|
function lnSin(a, b) {
  if (Math.abs(b) < 20) return clog([Math.sin(a) * Math.cosh(b), Math.cos(a) * Math.sinh(b)]);
  // sin z = ∓ e^{∓iz} / (2i) · (1 − e^{±2iz}), the larger exponential first
  const sg = b > 0 ? 1 : -1;
  const e2 = cexp([-2 * Math.abs(b), 2 * sg * a]);
  const l1 = clog([1 - e2[0], -e2[1]]);
  return [Math.abs(b) - LN2 + l1[0], sg * (Math.PI / 2 - a) + l1[1]];
}

// ---- ZETA ------------------------------------------------------------------
// Euler–Maclaurin: ζ(s) = Σ_{n<N} n^-s + N^{1-s}/(s-1) + N^-s/2 + Σ c_k (s)_{2k-1} N^{-s-2k+1}
function zetaEM(re, im) {
  const N = Math.max(12, Math.ceil(Math.hypot(re, im) / 2) + 12);
  let sr = 0, si = 0;
  for (let n = 1; n < N; n++) {
    const l = n < 1024 ? LNN[n] : Math.log(n), m = Math.exp(-re * l), a = -im * l;
    sr += m * Math.cos(a); si += m * Math.sin(a);
  }
  const lN = Math.log(N), mN = Math.exp(-re * lN), aN = -im * lN;
  const nr = mN * Math.cos(aN), ni = mN * Math.sin(aN);            // N^-s
  const dd = (re - 1) * (re - 1) + im * im;                        // N^{1-s}/(s-1) = N N^-s/(s-1)
  const qr = ((nr * N) * (re - 1) + (ni * N) * im) / dd, qi = ((ni * N) * (re - 1) - (nr * N) * im) / dd;
  sr += qr + 0.5 * nr; si += qi + 0.5 * ni;
  let pr = re, pi = im, fr = nr / N, fi = ni / N;
  const iN2 = 1 / (N * N);
  for (let k = 1; k <= EM_M; k++) {
    if (k > 1) {
      const a1 = re + 2 * k - 3, a2 = re + 2 * k - 2;
      let t = pr * a1 - pi * im; pi = pr * im + pi * a1; pr = t;
      t = pr * a2 - pi * im; pi = pr * im + pi * a2; pr = t;
      fr *= iN2; fi *= iN2;
    }
    sr += EMC[k] * (pr * fr - pi * fi); si += EMC[k] * (pr * fi + pi * fr);
  }
  return [sr, si];
}
// χ(s) = 2^s π^{s-1} sin(πs/2) Γ(1-s), as exp of a sum of logs. ζ(s) = χ(s) ζ(1-s)
function chiLog(re, im) {
  const g = lnGamma(1 - re, -im), s = lnSin(Math.PI * re / 2, Math.PI * im / 2);
  return [re * LN2 + (re - 1) * LNPI + s[0] + g[0], im * LN2 + im * LNPI + s[1] + g[1]];
}
export function chi(re, im = 0) { return cexp(chiLog(re, im)); }

export function zeta(re, im = 0) {
  if (Array.isArray(re)) [re, im] = re;
  if (re === 1 && im === 0) return [Infinity, 0];
  if (re < 0) {
    if (im === 0 && re === Math.round(re)) {
      if (re % 2 === 0) return [0, 0];                                 // trivial zeros
      const n = -re, [a, b] = bernoulli(n + 1);                        // ζ(-n) = -B_{n+1}/(n+1)
      return [-(Number(a) / Number(b)) / (n + 1), 0];
    }
    return cmul(cexp(chiLog(re, im)), zetaEM(1 - re, -im));
  }
  return zetaEM(re, im);
}
// Borwein (2000), algorithm 2. Re s >= 1/2.
export function zetaEta(re, im = 0, n = 0) {
  if (!n) n = Math.ceil(0.9 * Math.abs(im)) + 30;
  const d = new Float64Array(n + 1);
  let t = 1 / n, acc = t; d[0] = n * acc;                          // d_k = n Σ_{i<=k} (n+i-1)! 4^i / ((n-i)! (2i)!)
  for (let i = 1; i <= n; i++) {
    t *= (n + i - 1) * (n - i + 1) * 4 / ((2 * i) * (2 * i - 1));
    acc += t; d[i] = n * acc;
  }
  let sr = 0, si = 0;
  for (let k = 0; k < n; k++) {
    const l = Math.log(k + 1), m = Math.exp(-re * l) * (((k & 1) ? -1 : 1) * (d[k] - d[n]) / d[n]), a = -im * l;
    sr += m * Math.cos(a); si += m * Math.sin(a);
  }
  return cdiv([-sr, -si], csub([1, 0], cexp([(1 - re) * LN2, -im * LN2])));
}
// η(s) = (1 - 2^{1-s}) ζ(s)
export function eta(re, im = 0) {
  return cmul(csub([1, 0], cexp([(1 - re) * LN2, -im * LN2])), zeta(re, im));
}

// ---- HARDY -----------------------------------------------------------------
export function theta(t) { return lnGamma(0.25, t / 2)[1] - t / 2 * LNPI; }
// Z(t) = e^{iθ} ζ(1/2 + it), real
export function hardyZ(t) {
  const z = zetaEM(0.5, t), th = theta(t);
  return z[0] * Math.cos(th) - z[1] * Math.sin(th);
}
// Gram point g_n: θ(g_n) = nπ on the rising branch (t >= 7), n >= -1
export function gram(n) {
  const target = n * Math.PI;
  let lo = 7, hi = 20;
  while (theta(hi) < target) hi *= 1.5;
  for (let i = 0; i < 100; i++) { const m = 0.5 * (lo + hi); if (theta(m) < target) lo = m; else hi = m; }
  return 0.5 * (lo + hi);
}

// ---- RIEMANN-SIEGEL --------------------------------------------------------
// Taylor jets of Ψ(p) = cos(2π(p²-p-1/16)) / cos(2πp), at a complex centre.
// Ψ is entire (the zeros of the denominator cancel), the jets stay finite at p = 1/4, 3/4.
const J = 40;
function jetCosSin(u0, u1, u2) {   // u(h) = u0 + u1 h + u2 h^2, complex; cos u and sin u as jets
  const c = new Array(J), s = new Array(J), u = [u0, u1, u2];
  c[0] = ccos(u0); s[0] = csin(u0);
  for (let n = 1; n < J; n++) {
    let cr = [0, 0], sr = [0, 0];
    for (let k = 1; k <= Math.min(n, 2); k++) {
      const uk = cscale(u[k], k);
      cr = csub(cr, cmul(uk, s[n - k])); sr = cadd(sr, cmul(uk, c[n - k]));
    }
    c[n] = cscale(cr, 1 / n); s[n] = cscale(sr, 1 / n);
  }
  return [c, s];
}
// Ψ^{(m)}(p), m = 0..9, at real p: jets at p + iε, then re-expanded to the real axis
export function psiDerivs(p) {
  const eps = 0.3, p0 = [p, eps];
  const num0 = cscale(csub(csub(cmul(p0, p0), p0), [1 / 16, 0]), TAU);
  const [nc] = jetCosSin(num0, cscale(csub(cscale(p0, 2), [1, 0]), TAU), [TAU, 0]);
  const [dc] = jetCosSin(cscale(p0, TAU), [TAU, 0], [0, 0]);
  const q = new Array(J);
  for (let n = 0; n < J; n++) {
    let acc = nc[n];
    for (let k = 1; k <= n; k++) acc = csub(acc, cmul(dc[k], q[n - k]));
    q[n] = cdiv(acc, dc[0]);
  }
  const out = [];
  for (let m = 0; m <= 9; m++) {          // Ψ^{(m)}(p) = Σ_{j>=m} j!/(j-m)! q_j (-iε)^{j-m}
    let sum = 0, f = 1;
    for (let i = 0; i < m; i++) f *= (m - i);
    for (let j = m, e = 0; j < J; j++, e++) {
      if (j > m) f = f * j / (j - m);
      const mag = Math.pow(eps, e), ph = e & 3, qr = q[j][0], qi = q[j][1];
      sum += f * mag * (ph === 0 ? qr : ph === 1 ? qi : ph === 2 ? -qr : -qi);
    }
    out.push(sum);
  }
  return out;
}
function ckOf(p) {
  const d = psiDerivs(p), p2 = Math.PI ** 2, p4 = p2 * p2, p6 = p4 * p2;
  return [d[0], -d[3] / (96 * p2), d[6] / (18432 * p4) + d[2] / (64 * p2),
    -d[9] / (5308416 * p6) - d[5] / (3840 * p4) - d[1] / (64 * p2)];
}
// Chebyshev tables of C_0..C_3 on p in [0,1], built on first use
const CHEB_N = 48; let CHEB = null;
function chebInit() {
  const vals = [[], [], [], []];
  for (let k = 0; k < CHEB_N; k++) {
    const p = 0.5 * (Math.cos(Math.PI * (k + 0.5) / CHEB_N) + 1), c = ckOf(p);
    for (let q = 0; q < 4; q++) vals[q].push(c[q]);
  }
  CHEB = vals.map(v => {
    const a = [];
    for (let j = 0; j < CHEB_N; j++) { let s = 0; for (let k = 0; k < CHEB_N; k++) s += v[k] * Math.cos(Math.PI * j * (k + 0.5) / CHEB_N); a.push(s * 2 / CHEB_N); }
    a[0] /= 2; return a;
  });
}
export function riemannSiegelC(p) {
  if (!CHEB) chebInit();
  const x = 2 * p - 1;
  return CHEB.map(a => {
    let b1 = 0, b2 = 0;
    for (let j = a.length - 1; j >= 1; j--) { const t = 2 * x * b1 - b2 + a[j]; b2 = b1; b1 = t; }
    return x * b1 - b2 + a[0];
  });
}
export const riemannSiegelCExact = ckOf;
// Z(t) = 2 Σ_{n<=N} cos(θ - t ln n)/√n + (-1)^{N-1} (2π/t)^{1/4} Σ_k C_k(p) (2π/t)^{k/2}
export function hardyZRS(t, K = 2) {
  const a = Math.sqrt(t / TAU), N = Math.floor(a), p = a - N, th = theta(t);
  let s = 0;
  for (let n = 1; n <= N; n++) s += Math.cos(th - t * (n < 1024 ? LNN[n] : Math.log(n))) / Math.sqrt(n);
  const C = riemannSiegelC(p), r = Math.sqrt(TAU / t);
  let rem = 0, f = 1;
  for (let k = 0; k <= Math.min(K, 3); k++) { rem += C[k] * f; f *= r; }
  return 2 * s + ((N & 1) ? 1 : -1) * Math.sqrt(r) * rem;
}

// ---- ZEROS -----------------------------------------------------------------
// Illinois (regula falsi) on a sign change of f in [a, b]
function illinois(f, a, b, fa, fb, tol = 1e-12) {
  let side = 0;
  for (let i = 0; i < 80 && b - a > tol; i++) {
    const c = (fa * b - fb * a) / (fa - fb), fc = f(c);
    if (fc === 0) return c;
    if (fc * fb > 0) { b = c; fb = fc; if (side === -1) fa *= 0.5; side = -1; }
    else { a = c; fa = fc; if (side === 1) fb *= 0.5; side = 1; }
  }
  return 0.5 * (a + b);
}
// Zeros of Z in (t0, t1]: sample on a grid of about `step`, find sign changes, refine.
export function zerosBetween(t0, t1, step = 0.04, Zf = hardyZ) {
  const out = [], n = Math.max(1, Math.ceil((t1 - t0) / step)), h = (t1 - t0) / n;
  let ta = t0, fa = Zf(ta);
  for (let i = 1; i <= n; i++) {
    const tb = t0 + i * h, fb = Zf(tb);
    if (fb === 0) out.push(tb);
    else if (fa * fb < 0) out.push(illinois(Zf, ta, tb, fa, fb));
    ta = tb; fa = fb;
  }
  return out;
}
const ZC = { zeros: [], upto: 1 };
export function zeros(count) {
  while (ZC.zeros.length < count) {
    const t0 = ZC.upto, t1 = t0 + 40;
    for (const z of zerosBetween(t0, t1)) ZC.zeros.push(z);
    ZC.upto = t1;
  }
  return ZC.zeros.slice(0, count);
}
// number of zeros 0 < γ <= T, counted from the sign changes of Z
export function countN(T) { return zeros(Math.ceil(T / 2) + 5).filter(z => z <= T).length; }
// Riemann–von Mangoldt: N(T) = θ(T)/π + 1 + S(T), |S| small. And the smooth form.
export const riemannN = T => theta(T) / Math.PI + 1;
export const smoothN = T => T / TAU * Math.log(T / TAU) - T / TAU + 7 / 8;

// ---- PRIMES ----------------------------------------------------------------
export function primesUpTo(n) {
  const s = new Uint8Array(n + 1), out = [];
  for (let p = 2; p <= n; p++) { if (s[p]) continue; out.push(p); for (let q = p * p; q <= n; q += p) s[q] = 1; }
  return out;
}
// Chebyshev ψ(x) = Σ_{p^k <= x} ln p. At a jump it takes the midpoint.
export function psi(x) {
  if (x < 2) return 0;
  const n = Math.floor(x); let s = 0, last = 0;
  for (const p of primesUpTo(n)) { for (let pk = p; pk <= n; pk *= p) { s += Math.log(p); if (pk === x) last = Math.log(p); } }
  return s - 0.5 * last;
}
// ψ(x) ≈ x − Σ_{k<=K} 2 Re(x^ρ/ρ) − ln 2π − ½ ln(1 − x^-2), ρ = 1/2 + iγ
export function psiExplicit(x, gammas, K = gammas.length) {
  let sum = 0; const lx = Math.log(x), sx = Math.sqrt(x);
  for (let k = 0; k < K && k < gammas.length; k++) {
    const g = gammas[k], d = 0.25 + g * g;            // x^ρ/ρ = √x e^{iγ ln x} (1/2 - iγ) / (1/4 + γ²)
    sum += 2 * sx * (Math.cos(g * lx) * 0.5 + Math.sin(g * lx) * g) / d;
  }
  return x - sum - Math.log(TAU) - 0.5 * Math.log(1 - 1 / (x * x));
}
// Euler product partial: Π_{p<=P} (1 - p^-s)^-1
export function eulerProduct(re, im, P) {
  let r = [1, 0];
  for (const p of primesUpTo(P)) {
    const l = Math.log(p), m = Math.exp(-re * l), a = -im * l;
    r = cdiv(r, [1 - m * Math.cos(a), -m * Math.sin(a)]);
  }
  return r;
}
// Partial sums of the Dirichlet series Σ n^-s (sign = 1) or of η(s) (sign = -1)
export function walkSums(re, im, N, alt = false) {
  const out = []; let sr = 0, si = 0;
  for (let n = 1; n <= N; n++) {
    const l = Math.log(n), m = Math.exp(-re * l) * (alt && !(n & 1) ? -1 : 1), a = -im * l;
    sr += m * Math.cos(a); si += m * Math.sin(a); out.push([sr, si]);
  }
  return out;
}

// ---- COLOUR ----------------------------------------------------------------
// HSV with h in turns. Returns [r, g, b] 0..255.
export function hsv(h, s, v) {
  h = h - Math.floor(h); const i = Math.floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const c = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
  return [c[0] * 255, c[1] * 255, c[2] * 255];
}
// Domain colouring of w = re + i im. Hue is the argument (red on the positive
// real axis). Brightness rises with |w| and steps at every power of 2 (a
// contour of ln|w|). o.grid draws thin dark lines at multiples of 1/12 turn
// of the argument and at the powers of 2.
export function domainColor(re, im, o = {}) {
  if (!isFinite(re) || !isFinite(im)) return [255, 255, 255];
  const m = Math.hypot(re, im), arg = Math.atan2(im, re) / TAU;
  const lg = Math.log2(m + 1e-300), fr = lg - Math.floor(lg);
  const b = Math.pow(m, 0.35) / (1 + Math.pow(m, 0.35));
  let v = (0.16 + 0.84 * b) * (o.contours === false ? 1 : 0.82 + 0.18 * fr);
  const s = 0.82 - 0.5 * b * b * b;
  if (o.grid) {
    const a = Math.abs(arg * 12 - Math.round(arg * 12)), q = Math.min(fr, 1 - fr);
    if (a < 0.035 || q < 0.02) v *= 0.55;
  }
  return hsv(arg, s, Math.min(1, v));
}
// A tile of the domain colouring of ζ, a band of rows at a time.
//   p = { cx, cy, scale (s-plane units per pixel), w, h, stride, rows, grid }
// Each output pixel is one sample of ζ at the centre of its block. A
// generator: each step yields { y0, y1, data }, the RGBA bytes of those rows.
export function* renderRows(p) {
  const { cx, cy, w, h, rows = 8 } = p, u = p.scale * (p.stride || 1);
  for (let y0 = 0; y0 < h; y0 += rows) {
    const y1 = Math.min(h, y0 + rows), data = new Uint8ClampedArray((y1 - y0) * w * 4);
    for (let y = y0; y < y1; y++) {
      const im = cy - (y + 0.5 - h / 2) * u;
      for (let x = 0; x < w; x++) {
        const z = zeta(cx + (x + 0.5 - w / 2) * u, im), c = domainColor(z[0], z[1], p), o = ((y - y0) * w + x) * 4;
        data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255;
      }
    }
    yield { y0, y1, data };
  }
}
// A seeded generator for the saver and for tests
export function rng(a) {
  a = (a >>> 0) || 0x9e3779b9;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---- XI --------------------------------------------------------------------
// ξ(s) = ½ s (s−1) π^{−s/2} Γ(s/2) ζ(s), entire, ξ(s) = ξ(1−s)
export function xi(re, im = 0) {
  if (Math.abs(re - 1) < 1e-9 && Math.abs(im) < 1e-9) return [0.5, 0];
  if (Math.abs(re) < 1e-9 && Math.abs(im) < 1e-9) return [0.5, 0];
  const g = lnGamma(re / 2, im / 2), l = [-re / 2 * LNPI + g[0], -im / 2 * LNPI + g[1]];
  const f = cmul(cscale(cmul([re, im], [re - 1, im]), 0.5), cexp(l));
  return cmul(f, zeta(re, im));
}

// ζ(2k) = (a/b) π^{2k}, exact: |B_2k| 2^{2k-1} / (2k)!  as [a, b] BigInt
export function zetaEvenExact(k) {
  let [bn, bd] = bernoulli(2 * k); if (bn < 0n) bn = -bn;
  let f = 1n; for (let i = 2n; i <= BigInt(2 * k); i++) f *= i;
  let a = bn * (1n << BigInt(2 * k - 1)), b = bd * f;
  const g = gcd(a, b); return [a / g, b / g];
}
