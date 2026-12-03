// ============================================================================
//  THE BASEL PROBLEM  ·  tests.mjs
// ----------------------------------------------------------------------------
//  node pages/basel-problem/tests.mjs
//  With the scratch packages on NODE_PATH (jsdom@24.1.3, mathjax-full@3.2.2)
//  the boot and mathjax groups also run; without them they print a skip.
//
//    sums        S_N, the bracket 1/(N+1) < tail < 1/N, Euler–Maclaurin digits
//    bernoulli   B_n and zeta(2k) as exact fractions, against direct sums
//    sine        the product, its zeros, the x^2 and x^4 coefficients
//    fourier     the coefficients by quadrature, Parseval, Leibniz, Gibbs
//    integral    the double integral, the rotation, the two pieces
//    cauchy      the cot^2 and csc^2 sums for many m, the roots, the squeeze
//    lighthouse  inverse Pythagoras, merges keep the light, the arc claim,
//                the sum over the integers, pi^2/8
//    coprime     Moebius count against brute force, error bound, Monte Carlo
//    page        ids, script order, [hidden], links, numbers quoted in text
//    boot        main.js in jsdom with a mock 2D canvas: every control, the saver
//    mathjax     every static and every generated TeX string typesets
// ============================================================================
import * as E from './engine.js';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const section = s => console.log('\n' + s);
const findReq = mod => {
  for (const d of (process.env.NODE_PATH || '').split(':').filter(Boolean)) {
    try { const req = createRequire(path.join(d, 'x.js')); req.resolve(mod); return req; } catch (e) { /* next */ }
  }
  return null;
};
const PI = Math.PI;

// ---- sums --------------------------------------------------------------------
section('sums');
ok(near(E.Z2, 1.6449340668482264, 1e-15), 'pi^2/6 = 1.6449340668482264');
ok(near(E.partial(10), 1.5497677311665408, 1e-14), 'S_10 = 1.5497677311665408');
ok(near(E.partial(1000), 1.6439345666815615, 1e-12), 'S_1000 = 1.64393456668156');
{
  let all = true, mono = true, prev = 0;
  for (let N = 1; N <= 3000; N += (N < 200 ? 1 : 37)) {
    const t = E.Z2 - E.partial(N);
    if (!(t > E.tailLo(N) && t < E.tailHi(N))) all = false;
    if (E.partial(N) <= prev) mono = false; prev = E.partial(N);
  }
  ok(all, '1/(N+1) < pi^2/6 - S_N < 1/N for N = 1 to 3000 (sampled above 200)');
  ok(mono, 'S_N increases');
}
{
  const err = N => Math.abs(E.Z2 - E.partial(N)) * N;
  ok(near(err(100), 1, 0.01) && near(err(10000), 1, 1e-3), 'N times the error tends to 1 (error ~ 1/N)');
}
{
  const d = [0, 1, 2, 3, 4, 5].map(t => E.digits(E.emSum(10, t)));
  console.log('       digits at N = 10 for 0..5 correction levels: ' + d.map(v => v.toFixed(2)).join(' '));
  ok(E.digits(E.partial(10)) < 1.1, 'S_10 alone has about 1 correct digit');
  ok(d.every((v, i) => i === 0 || v > d[i - 1]), 'each Euler–Maclaurin term gains digits at N = 10');
  ok(near(E.emSum(10, 2), E.Z2, 3e-4) && d[2] > 3.5, 'S_N + 1/N - 1/2N^2 + 1/6N^3 at N = 10: ' + d[2].toFixed(1) + ' digits');
  ok(d[3] > 8 && d[4] > 10, 'four corrections at N = 10 give ' + d[3].toFixed(1) + ' digits, five give ' + d[4].toFixed(1));
  ok(d[3] - d[0] > 6 && (d[3] - d[0]) / 3 > 1.5, 'about two digits gained per added term (' + ((d[3] - d[0]) / 3).toFixed(2) + ' per term)');
  ok(E.digits(E.emSum(100, 5)) >= 15, 'at N = 100 six terms reach double precision');
  ok(Math.abs(E.emSum(100, 1) - E.Z2) < 1 / (6 * 100 ** 3) * 1.01, 'the error after -1/2N^2 is below 1/6N^3');
}

// ---- Bernoulli -------------------------------------------------------------
section('bernoulli');
{
  const want = { 0: '1/1', 1: '-1/2', 2: '1/6', 3: '0/1', 4: '-1/30', 6: '1/42', 8: '-1/30', 10: '5/66', 12: '-691/2730', 14: '7/6', 16: '-3617/510', 20: '-174611/330' };
  ok(Object.entries(want).every(([n, s]) => E.bernoulli(+n).join('/') === s), 'B_n for n = 0..20 match the known table');
  const r = E.zeta2kRatio;
  ok(r(1).join('/') === '1/6' && r(2).join('/') === '1/90' && r(3).join('/') === '1/945' && r(4).join('/') === '1/9450' && r(5).join('/') === '1/93555' && r(6).join('/') === '691/638512875', 'zeta(2k)/pi^2k = 1/6, 1/90, 1/945, 1/9450, 1/93555, 691/638512875');
  let all = true;
  for (let k = 1; k <= 10; k++) {
    const p = 2 * k, N = 2000, em = E.partial(N, p) + N ** (1 - p) / (p - 1) - N ** -p / 2 + p * N ** (-p - 1) / 12;
    if (!near(E.zeta2k(k) / em, 1, 1e-11)) all = false;
  }
  ok(all, 'zeta(2k) from Bernoulli equals the direct sum with an Euler–Maclaurin tail, k = 1..10');
  ok(E.zeta2k(1) === E.Z2 || near(E.zeta2k(1), E.Z2, 1e-15), 'k = 1 gives pi^2/6');
}

// ---- sine ----------------------------------------------------------------------------
section('sine');
{
  ok(near(E.prodN(0.5, 20000), E.sinc(0.5), 1e-4) && near(E.prodN(1.7, 20000), E.sinc(1.7), 1e-4), 'the product converges to sin(pi x)/(pi x)');
  ok([1, 2, 3, 4].every(n => Math.abs(E.prodN(n, 10)) < 1e-12), 'the product has a zero at each integer n once N >= n');
  ok(E.prodN(5, 4) !== 0, '... and not before: the factor n = 5 is missing from N = 4');
  const c = E.polyCoeffs(20000, 3);
  ok(near(c[1], -E.partial(20000), 1e-12), 'the x^2 coefficient of the N-th product is -S_N');
  ok(near(c[1], E.sincCoeff(1), 1e-4), 'x^2: -S_N -> -pi^2/6 = coefficient of the sine series');
  ok(near(c[2], PI ** 4 / 120, 1e-3) && near(E.sincCoeff(2), PI ** 4 / 120, 1e-14), 'x^4: e_2 -> pi^4/120');
  ok(near(PI ** 4 / 36 - 2 * PI ** 4 / 120, PI ** 4 / 90, 1e-12), 'zeta(4) = pi^4/36 - pi^4/60 = pi^4/90');
  ok(near(E.partial(20000, 4), PI ** 4 / 90, 1e-12), 'the direct sum of fourth powers is pi^4/90');
  ok(near(c[3], E.sincCoeff(3), 1e-2), 'x^6 coefficient also matches (-pi^6/5040)');
}

// ---- Fourier -----------------------------------------------------------------------------
section('fourier');
{
  let all = true;
  for (let n = 1; n <= 30; n++) if (!near(E.gl(x => x * Math.sin(n * x), -PI, PI, 40, 4) / PI, E.fb(n), 1e-11)) all = false;
  ok(all, 'b_n = (1/pi) int x sin(nx) dx = 2(-1)^(n+1)/n by quadrature, n = 1..30');
  ok(near(E.gl(x => x * x, -PI, PI, 8) / PI, 2 * PI * PI / 3, 1e-12), '(1/pi) int x^2 dx = 2 pi^2/3');
  ok(near(E.energy(50000), 2 * PI * PI / 3, 1e-3) && near(E.energy(100) / 4, E.partial(100), 1e-13), 'sum b_n^2 = 4 S_N, and tends to 2 pi^2/3');
  ok(near(E.fsum(PI / 2, 20001), PI / 2, 2e-4), 'S_N(pi/2) -> pi/2 (Leibniz series)');
  ok(near(E.fsum(1, 4000), 1, 2e-3) && near(E.fsum(-2, 4000), -2, 2e-3), 'the series equals x inside (-pi, pi)');
  const G = E.GIBBS();
  ok(near(G, 1.17897974447, 1e-9), 'Gibbs ratio 2 Si(pi)/pi = ' + G.toFixed(8));
  ok(near(E.fpeak(2000).v / PI, G, 1.5e-3) && near(E.fpeak(400).v / PI, G, 6e-3), 'the peak of S_N over pi is within 6e-3 of it at N = 400, 1.5e-3 at N = 2000');
  ok(near((G - 1) / 2, 0.0895, 1e-4), 'the overshoot is 8.95 per cent of the jump 2 pi ("about 9%")');
  const pk = [40, 160, 640].map(N => E.fpeak(N).v / PI);
  ok(pk.every((v, i) => v > 1.15 && (!i || v >= pk[i - 1] - 1e-9)), 'the overshoot does not shrink as N grows: ' + pk.map(v => v.toFixed(4)).join(', '));
}

// ---- the double integral -----------------------------------------------------------------------------
section('integral');
{
  ok(near(E.squareIntegral(), E.Z2, 1e-9), 'int int 1/(1-xy) over the unit square = pi^2/6 by quadrature: ' + E.squareIntegral().toFixed(12));
  ok(near(E.pieceA(), PI ** 2 / 18, 1e-12), 'piece A = pi^2/18');
  ok(near(E.pieceB(), PI ** 2 / 9, 1e-9), 'piece B = pi^2/9');
  ok(near(E.pieceA() + E.pieceB(), E.Z2, 1e-9), 'A + B = pi^2/6');
  let all = true; const r = E.rng(5);
  for (let i = 0; i < 200; i++) { const x = r(), y = r(), u = (x + y) / 2, v = (y - x) / 2; if (!near(1 - x * y, 1 - u * u + v * v, 1e-14) || !near(x, u - v, 1e-14) || !near(y, u + v, 1e-14)) all = false; }
  ok(all, 'x = u - v, y = u + v and 1 - xy = 1 - u^2 + v^2');
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => [(x + y) / 2, (y - x) / 2].join());
  ok(corners.join(' ') === '0,0 0.5,-0.5 1,0 0.5,0.5', 'the square becomes the diamond (0,0) (1/2,-1/2) (1,0) (1/2,1/2)');
  ok(near(E.innerV(0.3, 0.2), E.gl(v => 1 / (1 - 0.09 + v * v), -0.2, 0.2, 20), 1e-13), 'the inner integral over v is the arctangent');
  all = true;
  for (let t = 0; t <= 100; t++) { const th = PI / 6 + (PI / 2 - PI / 6) * t / 100 * 0.999, a = (1 - Math.sin(th)) / Math.cos(th); if (!near(Math.atan(a), PI / 4 - th / 2, 1e-12)) all = false; }
  ok(all, 'arctan((1 - sin t)/cos t) = pi/4 - t/2 on (pi/6, pi/2)');
  ok(near(4 * (PI / 6) ** 2 / 2, PI ** 2 / 18, 1e-14) && near(4 * ((PI / 4) * (PI / 2 - PI / 6) - ((PI / 2) ** 2 - (PI / 6) ** 2) / 4), PI ** 2 / 9, 1e-13), 'the two theta integrals are pi^2/18 and pi^2/9');
  all = true;
  for (let K = 1; K <= 20; K++) if (!near(E.gl(x => E.gl(y => E.kernelK(x, y, K), 0, 1, 16), 0, 1, 16), E.partial(K), 1e-12)) all = false;
  ok(all, 'the integral of the first K terms of the integrand is S_K, K = 1..20');
  ok(E.kernelK(0.5, 0.5, 8) < E.kernel(0.5, 0.5) && near(E.kernelK(0.2, 0.3, 200), E.kernel(0.2, 0.3), 1e-12), 'the partial integrand rises to 1/(1-xy)');
}

// ---- Cauchy ---------------------------------------------------------------------------------------------
section('cauchy');
{
  let a = true, b = true, c = true, d = true;
  for (let m = 1; m <= 400; m++) {
    if (!near(E.cot2sum(m) / E.cot2closed(m), 1, 1e-9)) a = false;
    if (!near(E.csc2sum(m) / E.csc2closed(m), 1, 1e-9)) b = false;
    if (!near(E.csc2sum(m) - E.cot2sum(m), m, 1e-6 * m)) c = false;
    const S = E.partial(m); if (!(E.cauchyLo(m) < S && S < E.cauchyHi(m))) d = false;
  }
  ok(a, 'sum cot^2(k pi/(2m+1)) = m(2m-1)/3 for m = 1..400');
  ok(b, 'sum csc^2(k pi/(2m+1)) = 2m(m+1)/3 for m = 1..400');
  ok(c, 'csc^2 = 1 + cot^2, summed: the difference is m');
  ok(d, 'lower < S_m < upper for m = 1..400');
  ok(near(E.cot2sum(5000) / E.cot2closed(5000), 1, 1e-8), 'the identity holds at m = 5000');
  ok([100, 1000, 10000].every(m => near(E.cauchyHi(m) - E.cauchyLo(m), PI ** 2 * m / (2 * m + 1) ** 2, 1e-12)), 'upper - lower = pi^2 m / (2m+1)^2 -> 0');
  ok(near(E.cauchyLo(1e6), E.Z2, 1e-5) && near(E.cauchyHi(1e6), E.Z2, 1e-5), 'both bounds tend to pi^2/6');
  let roots = true;
  for (let m = 1; m <= 6; m++) for (let k = 1; k <= m; k++) { const t = 1 / Math.tan(k * PI / (2 * m + 1)) ** 2; if (Math.abs(E.cauchyPoly(m, t)) > 1e-9 * (2 * m + 1) * Math.max(1, t) ** m) roots = false; }
  ok(roots, 'the numbers cot^2(k pi/(2m+1)) are roots of P_m (m = 1..6)');
  ok(E.cauchyPoly(3, 0.5) !== 0, 'and P_m is not zero elsewhere');
  let sq = true; for (let i = 1; i < 1500; i++) { const x = i / 1000; if (!(1 / Math.tan(x) ** 2 < 1 / (x * x) && 1 / (x * x) < 1 / Math.sin(x) ** 2)) sq = false; }
  ok(sq, 'cot^2 x < 1/x^2 < csc^2 x on (0, pi/2), 1499 points');
}

// ---- lighthouses ------------------------------------------------------------------------------------------------
section('lighthouse');
{
  const r = E.rng(11); let all = true;
  for (let i = 0; i < 500; i++) {
    const a = 0.3 + 3 * r(), b = 0.3 + 3 * r(), c = Math.hypot(a, b), h = a * b / c;
    if (!near(1 / (h * h), 1 / (a * a) + 1 / (b * b), 1e-12)) all = false;
  }
  ok(all, 'inverse Pythagoras 1/h^2 = 1/a^2 + 1/b^2 on 500 random right triangles');
  let keep = true, circ = true, right = true, arc = true, last = true;
  for (const N of [2, 4, 8, 16, 32, 64]) for (const x of [0.05, 0.2, 0.35, 0.5, 0.77]) {
    const R = E.rounds(N, x), want = E.lightClosed(x);
    R.forEach((q, i) => {
      if (!near(E.light(q.pts, q.P) / want, 1, 1e-9)) keep = false;
      if (i) {
        const M = q.centre; for (const h of q.pts) if (!near(Math.hypot(h[0] - M[0], h[1] - M[1]), q.rad, 1e-9)) circ = false;
        // the arc from P to the k-th foot on the new circle is (k - x) or (x - k), mod N/2^i
        const per = N / 2 ** i, a0 = Math.atan2(q.P[1] - M[1], q.P[0] - M[0]);
        const sg = [1, -1].map(s => q.pts.every((h, k) => { const th = (Math.atan2(h[1] - M[1], h[0] - M[0]) - a0) * q.rad; const d = (((th - s * (x - k)) % per) + per) % per; return Math.min(d, per - d) < 1e-7; }));
        if (!(sg[0] || sg[1])) arc = false;
      }
    });
    const R0 = R[0], h = N / 2;
    for (let k = 0; k < h; k++) { const A = R0.pts[k], B = R0.pts[k + h]; if (!near((A[0] - R0.P[0]) * (B[0] - R0.P[0]) + (A[1] - R0.P[1]) * (B[1] - R0.P[1]), 0, 1e-9 * N * N)) right = false; }
    if (R[R.length - 1].pts.length !== 1 || R.length !== Math.log2(N) + 1) last = false;
  }
  ok(keep, 'every merge keeps the light at P: f_N = f_(N/2) = ... = (pi/sin pi x)^2, N = 2..64');
  ok(circ, 'each foot lies on the circle with diameter OP (half size)');
  ok(arc, 'the arc from P to the k-th foot on the new circle is again x - k (spacing 1, same x)');
  ok(right, 'opposite lamps are seen from P at a right angle (Thales)');
  ok(last, 'log2(N) merges leave one lamp');
  ok(near(E.rounds(1, 0.3)[0].pts.length, 1, 0) && near(E.light(E.rounds(1, 0.3)[0].pts, E.rounds(1, 0.3)[0].P), (PI / Math.sin(0.3 * PI)) ** 2, 1e-9), 'one lamp on a circle of circumference 1: light (pi/sin pi x)^2');
  let dom = true;
  const N = 64, R = N / (2 * PI);
  for (const x of [0.1, 0.5, -0.3]) for (let n = -N / 2 + 1; n <= N / 2; n++) {
    if (Math.abs(n - x) > N / 2) continue;
    const chord = (N / PI) * Math.sin(PI * Math.abs(n - x) / N), lim = 1 / (n - x) ** 2;
    if (!(1 / chord ** 2 <= PI * PI / 4 * lim * (1 + 1e-12) && 1 / chord ** 2 >= lim * (1 - 1e-12))) dom = false;
  }
  void R;
  ok(dom, 'each term lies between 1/(n-x)^2 and (pi^2/4)/(n-x)^2 (the dominating bound)');
  ok([0.1, 0.25, 0.5, 0.9].every(x => near(E.lattSum(x, 200000) / E.lightClosed(x), 1, 3e-5)), 'sum over n in Z of 1/(n-x)^2 = (pi/sin pi x)^2');
  ok(near(E.lattSum(0.5, 200000), PI * PI, 3e-5), 'x = 1/2: the sum is pi^2');
  let odd = 0; for (let m = 1; m < 4000001; m += 2) odd += 1 / (m * m);
  ok(near(odd, PI * PI / 8, 2e-7), 'sum over odd m of 1/m^2 = pi^2/8: ' + odd.toFixed(9));
  ok(near(odd * 4 / 3, E.Z2, 3e-7) && near(E.partial(4000000) - odd, E.partial(2000000) / 4, 1e-10), 'zeta(2) = (4/3)(pi^2/8), and the even terms are a quarter');
  let cs = true; for (let i = 1; i <= 1570; i++) { const x = i / 1000, v = 1 / Math.sin(x) ** 2 - 1 / (x * x); if (!(v > 0 && v < 1)) cs = false; }
  ok(cs, '0 < csc^2 x - 1/x^2 < 1 on (0, pi/2], and sin t >= 2t/pi');
}

// ---- coprime ----------------------------------------------------------------------------------------------------------
section('coprime');
{
  let all = true;
  for (let N = 1; N <= 60; N++) if (E.coprimeCount(N) !== E.coprimeBrute(N)) all = false;
  ok(all, 'the Moebius count equals the brute force count for N = 1..60');
  ok(E.coprimeCount(300) === E.coprimeBrute(300) && E.coprimeCount(1000) === E.coprimeBrute(1000), '... and for N = 300 and 1000');
  const mu = E.mobius(30);
  ok([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 30].map(n => mu[n]).join() === '1,-1,-1,0,-1,1,-1,0,0,1,-1', 'mu(1..10) and mu(30) are right');
  ok([100, 1000, 5000, 20000].every(N => Math.abs(E.coprimeCount(N) - N * N * E.COPRIME) <= E.coprimeErrBound(N)), 'the error is below 2N(1+ln N) + N for N = 100 .. 20000');
  ok(near(E.coprimeCount(20000) / 2e4 ** 2, E.COPRIME, 2e-3), 'the density at N = 20000 is ' + (E.coprimeCount(20000) / 2e4 ** 2).toFixed(5));
  ok(near(E.eulerProduct(200000), E.COPRIME, 1e-5), 'the Euler product over primes below 200000 is 6/pi^2');
  const mu2 = E.mobius(200000); let s = 0; for (let d = 1; d <= 200000; d++) s += mu2[d] / (d * d);
  ok(near(s, E.COPRIME, 1e-5), 'sum mu(d)/d^2 = 1/zeta(2) = 6/pi^2');
  ok(near(E.partial(1e6) * E.eulerProduct(1e6), 1, 1e-5), 'zeta(2) times the Euler product is 1');
  const p1 = E.mc(2024, 200000, 1e6), p2 = E.mc(2024, 200000, 1e6);
  ok(p1 === p2, 'the seeded Monte Carlo run repeats exactly');
  const sd = Math.sqrt(E.COPRIME * (1 - E.COPRIME) / 200000);
  ok(near(p1, E.COPRIME, 4 * sd), `Monte Carlo, 200000 pairs: ${p1.toFixed(5)} within 4 sigma (${(4 * sd).toFixed(4)}) of ${E.COPRIME.toFixed(5)}`);
  ok([1, 2, 3, 4, 5].every(sd2 => near(E.mc(sd2, 100000, 1e6), E.COPRIME, 5 * Math.sqrt(E.COPRIME * (1 - E.COPRIME) / 100000))), '5 more seeds, 100000 pairs each, are all within 5 sigma');
  ok(E.smallestPrime(91) === 7 && E.smallestPrime(97) === 97 && E.smallestPrime(36) === 2, 'smallestPrime');
  const sieve = k => { const q = E.primesTo(47)[k - 1]; let c = 0; for (let a = 1; a <= 40; a++) for (let b = 1; b <= 40; b++) { const g = E.gcd(a, b); if (!(g > 1 && E.smallestPrime(g) <= q)) c++; } return c / 1600; };
  ok(near(sieve(1), 0.75 + 0, 0.01) || near(sieve(1), 1 - 400 / 1600, 0.0001), 'sieving the prime 2 removes the 400 of 1600 points with both coordinates even');
  ok(near(sieve(15), E.coprimeCount(40) / 1600, 1e-12), 'sieving every prime below 47 leaves exactly the visible points');
}

// ---- page -----------------------------------------------------------------------------------------------------------------
section('page');
const html = readFileSync(path.join(HERE, 'index.html'), 'utf8');
const main = readFileSync(path.join(HERE, 'main.js'), 'utf8');
const css = readFileSync(path.join(HERE, 'style.css'), 'utf8');
{
  const ids = [...main.matchAll(/(?:\$|bindRange|seg|V|setRange)\('([\w-]+)'/g)].map(m => m[1]);
  const missing = [...new Set(ids)].filter(id => !html.includes(`id="${id}"`));
  ok(!missing.length && ids.length > 40, `${new Set(ids).size} ids bound by main.js exist` + (missing.length ? ': missing ' + missing.join(', ') : ''));
  const hrefs = [...html.matchAll(/href="#([\w-]+)"/g)].map(m => m[1]);
  ok(hrefs.length === 8 && hrefs.every(h => html.includes(`id="${h}"`)), 'the 8 contents links point at sections');
}
ok(/\[hidden\]\{display:none!important\}/.test(css), '[hidden] rule in style.css');
{
  const head = html.slice(html.indexOf('<head>'), html.indexOf('<meta charset'));
  const order = [...head.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  ok(order.join() === '../../lib/gpu-guard.js,../../lib/wishlist.js,../../lib/stats-beacon.js', 'head starts with gpu-guard, wishlist, stats-beacon in that order');
  ok(/<meta name="description" content="[^"]{60,}"/.test(html), 'meta description');
  ok(/window!==window\.top\)document\.documentElement\.classList\.add\('in-frame'\)/.test(html), 'in-frame script');
  ok(html.indexOf('style.css') < html.indexOf('sci.css'), 'sci.css loads after the page stylesheet');
}
ok(!/katex/i.test(html + main + css), 'no KaTeX');
ok(!/text-transform\s*:\s*uppercase/.test(css) && !/letter-spacing/.test(css), 'no uppercase or letter-spaced labels');
ok(!/body\s*\{[^}]*overflow-x/.test(css) && /html\{[^}]*overflow-x:hidden/.test(css), 'overflow-x only on html');
ok(/@media \(pointer:coarse\)\{[^@]*min-height:44px/.test(css) && /@media \(max-width:760px\)/.test(css), '44 px touch targets and the 760 px phone layout');
ok(html.includes('href="../riemann-zeta/"'), 'link to the riemann-zeta page');
ok(/href="https:\/\/www\.math\.chalmers\.se\/~wastlund\/Cosmic\.pdf"/.test(html) && html.includes('Wästlund'), 'Wästlund is credited with the checked link');
for (const s of ['Euler', 'E41', 'E61', 'Kalman', 'Aigner', 'Beukers', 'Apostol', 'Digital Library of Mathematical Functions', 'Hardy', 'Apéry']) ok(html.includes(s), `sources mention ${s}`);
ok(html.includes('1.6449340668') && E.Z2.toFixed(10) === '1.6449340668', 'the hero value 1.6449340668 is pi^2/6');
ok(html.includes('0.6079') && E.COPRIME.toFixed(4) === '0.6079', 'the page quotes 6/pi^2 = 0.6079');
ok(html.includes('1.17898') && E.GIBBS().toFixed(5) === '1.17898', 'the page quotes the Gibbs ratio 1.17898');
ok(html.includes('\\frac{\\pi^{2}}{18}') && html.includes('\\frac{\\pi^{2}}{9}') && html.includes('Σ <i>x</i>²/<i>n</i>²'), 'the page quotes the two triangle values');
{
  const files = readdirSync(HERE).filter(n => n.endsWith('.js') || n.endsWith('.mjs'));
  ok(files.sort().join() === 'charts.js,engine.js,main.js,tests.mjs', 'the folder holds only the page files: ' + files.join(' '));
}


// ---- figures: no NaN or infinite coordinate reaches the canvas ------------------------------------------------------
section('figures');
{
  const G = await import('./charts.js');
  let bad = [], calls = 0, curName = '';
  const mk = () => new Proxy({}, { get(t, k) {
    if (k === 'measureText') return s => ({ width: String(s).length * 6 });
    if (k in t) return t[k];
    return (...a) => { calls++; if (['moveTo', 'lineTo', 'arc', 'fillRect', 'strokeRect', 'rect', 'drawImage', 'translate', 'fillText'].includes(k)) for (const v of a) if (typeof v === 'number' && !Number.isFinite(v)) bad.push(curName + ' ' + k + ' ' + a.join(',').slice(0, 60)); };
  }, set(t, k, v) { t[k] = v; return true; } });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => mk() }) };
  const sizes = [[320, 320], [480, 360], [900, 520], [360, 460]];
  const cases = {
    drawSine: [{ N: 1 }, { N: 7 }, { N: 40 }], drawFourier: [{ N: 1 }, { N: 12 }, { N: 80 }],
    drawSquare: [{ rot: 0, K: 0 }, { rot: 0.5, K: 5 }, { rot: 1, K: 0 }, { rot: 0, K: 3, mode: 'height' }, { rot: 0, K: 0, mode: 'height' }],
    drawCauchy: [{ m: 1 }, { m: 6 }, { m: 40 }], drawLight: [], drawConverge: [{ N: 1, terms: 0 }, { N: 10, terms: 3 }, { N: 1000, terms: 5 }],
    drawZetaK: [{ k: 1 }, { k: 10 }], drawLattice: [{ sieve: 0, M: 40 }, { sieve: 4, M: 40 }, { sieve: 15, M: 40, mc: { n: 5, h: 3, dots: [[0.2, 0.4, true]], hist: [[10, 0.6], [100, 0.61]] }, maxN: 1e5 }],
  };
  for (const N of [4, 8, 16, 32]) for (let r = 0; r <= Math.log2(N); r++) for (const u of [0, 0.5, 1]) for (const x of [0.05, 0.5, 0.9]) cases.drawLight.push({ N, x, round: r, u });
  for (const [name, list] of Object.entries(cases)) for (const [w, h] of sizes) for (const p of list) { curName = `${name} ${w}x${h} ${JSON.stringify(p).slice(0, 50)}`; G[name](mk(), w, h, p); }
  ok(!bad.length && calls > 20000, `${Object.keys(cases).length} painters, ${sizes.length} sizes, ${Object.values(cases).reduce((a, l) => a + l.length, 0)} parameter sets: ${calls} canvas calls, none with NaN or infinite coordinates` + (bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''));
}

// ---- boot and mathjax -------------------------------------------------------------------------------------------------------
const jreq = findReq('jsdom');
const texSeen = new Set([...html.matchAll(/data-tex="([^"]*)"/g)].map(m => m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"')));
section('boot');
if (!jreq) console.log('  skip jsdom not on NODE_PATH');
else {
  const { JSDOM } = jreq('jsdom');
  const dom = new JSDOM(html, { url: 'http://localhost/stella-nova/pages/basel-problem/index.html', pretendToBeVisual: true });
  const w = dom.window;
  let texts = 0, strokes = 0, errors = [];
  const ctx = new Proxy({}, { get(t, k) { if (k === 'measureText') return s => ({ width: String(s).length * 6 }); if (k === 'fillText') return () => { texts++; }; if (k === 'stroke') return () => { strokes++; }; if (k in t) return t[k]; return () => {}; }, set(t, k, v) { t[k] = v; return true; } });
  w.HTMLCanvasElement.prototype.getContext = () => ctx;
  w.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 480, height: 360, right: 480, bottom: 360 });
  w.ResizeObserver = class { constructor(f) { this.f = f; } observe() { Promise.resolve().then(() => this.f([])); } disconnect() {} };
  w.MathJax = { tex2svgPromise: async tex => { texSeen.add(tex); const c = w.document.createElement('mjx-container'); c.innerHTML = '<svg></svg>'; return c; } };
  const raf = [];
  w.requestAnimationFrame = f => { raf.push(f); return raf.length; };
  w.cancelAnimationFrame = () => {};
  w.Worker = class { postMessage() {} terminate() {} };
  for (const k of ['window', 'document', 'ResizeObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'HTMLElement', 'Event', 'MouseEvent', 'innerWidth', 'innerHeight', 'devicePixelRatio'])
    Object.defineProperty(globalThis, k, { value: k === 'window' ? w : w[k] ?? globalThis[k], configurable: true, writable: true });
  w.addEventListener('error', e => errors.push(e.message));
  const wait = ms => new Promise(res => setTimeout(res, ms));
  const pump = (n, t0 = performance.now(), dt = 40) => { for (let k = 0; k < n && raf.length; k++) { const f = raf.shift(); f(t0 + k * dt); } };
  try { await import('./main.js'); } catch (e) { errors.push(String(e)); }
  await wait(60);
  ok(!errors.length, 'main.js boots' + (errors.length ? ': ' + errors.join('; ') : ''));
  pump(50);
  ok(texts > 100 && strokes > 100, `figures drew labels and strokes (${texts} texts, ${strokes} strokes)`);
  const doc = w.document;
  const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const slide = (id, v) => { const el = doc.getElementById(id); el.value = String(v); el.dispatchEvent(new w.Event('input', { bubbles: true })); };
  try {
    // every slider at its ends and a middle value, a readout after each
    const sl = { sineN: [1, 12, 40], fouN: [1, 30, 80], sqRot: [0, 50, 100], sqK: [1, 7, 41], cauM: [1, 9, 40], lhX: [5, 50, 95], coSieve: [0, 1, 15], cvN: [0, 100, 300], zkK: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] };
    for (const [id, vals] of Object.entries(sl)) for (const v of vals) { slide(id, v); pump(5); await wait(95); }
    ok(!errors.length, 'every slider runs at both ends' + (errors.length ? ': ' + errors.join('; ') : ''));
    for (const b of doc.querySelectorAll('.seg button')) { click(b); pump(3); if (b.closest('#cvTerms')) await wait(95); }
    for (const id of ['sqMode', 'lhN', 'cvTerms']) ok(doc.querySelectorAll(`#${id} button.on`).length === 1, `${id} keeps exactly one button on`);
    for (const n of [4, 8, 16, 32]) {
      click(doc.querySelector(`#lhN button[data-v="${n}"]`));
      const total = Math.log2(n);
      for (let r = 0; r < total; r++) { click(doc.querySelector('#lhStep [data-k=next]')); for (let k = 0; k < 40 && raf.length; k++) { raf.shift()(performance.now() + 100000 + k * 1000); } await wait(2); }
      await wait(95);
      ok(doc.getElementById('lhCap').textContent.startsWith('One lamp'), `lamps ${n}: ${total} merges reach one lamp`);
      click(doc.querySelector('#lhStep [data-k=back]')); click(doc.querySelector('#lhStep [data-k=reset]'));
    }
    for (const id of ['sinePlay', 'fouPlay', 'sqPlay', 'cauPlay', 'coRun']) { const b = doc.getElementById(id); click(b); pump(30, performance.now() + 500, 300); click(b); }
    click(doc.getElementById('coReset'));
    await wait(100);
    ok(!errors.length, 'every button and Play loop runs' + (errors.length ? ': ' + errors.join('; ') : ''));
    ok(doc.getElementById('sinePlay').textContent === 'Play' && doc.getElementById('sqPlay').textContent === 'Turn it', 'Play buttons return to their label after Pause');
    slide('sineN', 3); slide('zkK', 2); await wait(100);
    ok(/P_\{3\}/.test(doc.getElementById('sineTex').dataset.tex || ''), 'the sine readout follows N');
    ok(/\\zeta\(4\)/.test(doc.getElementById('zkTex').dataset.tex || '') && /\\frac\{\\pi\^\{4\}\}\{90\}/.test(doc.getElementById('zkTex').dataset.tex || ''), 'the zeta readout at k = 2 is pi^4/90');
    ok(/S_\{10\}/.test(doc.getElementById('cvTex').dataset.tex || '') || /S_\{/.test(doc.getElementById('cvTex').dataset.tex || ''), 'the convergence readout names S_N');
    ok(/digits/.test(doc.getElementById('cvTable').textContent), 'the digits table is filled');
    // the Monte Carlo run
    click(doc.getElementById('coRun')); pump(8, performance.now() + 1000, 50); click(doc.getElementById('coRun'));
    await wait(100);
    ok(/pairs/.test(doc.getElementById('coMcTex').dataset.tex || ''), 'the Monte Carlo readout names the pairs');
    // Sample runs to MC_MAX: final readout shown, player stops; a slider stops Play
    click(doc.getElementById('coReset'));
    click(doc.getElementById('coRun')); pump(2000, performance.now() + 1000, 50);
    await wait(100);
    ok(/after \}100000\\text/.test(doc.getElementById('coMcTex').dataset.tex || ''), 'the Monte Carlo readout shows the final count 100000');
    ok(doc.getElementById('coRun').textContent === 'Sample', 'Sample stops itself at the cap (button label Sample)');
    click(doc.getElementById('sinePlay')); pump(3, performance.now() + 500, 300);
    slide('sineN', 20); pump(3, performance.now() + 900, 300);
    ok(doc.getElementById('sinePlay').textContent === 'Play' && doc.getElementById('sineN').value === '20', 'moving a slider stops its Play loop');
    ok(/\d+ primes|none/.test(doc.getElementById('coSieveV').textContent) && !/≤/.test(doc.getElementById('coSieveV').textContent), 'the sieve value reads as a count of primes');
  } catch (e) { ok(false, 'controls: ' + e + (e.stack ? ' ' + e.stack.split('\n')[1] : '')); }
  try {
    const run = seedv => {
      const labels = [], dur = [];
      const res = w.snSaver.enter({ seed: seedv, calm: 0.5, label: l => { labels.push(l); const d = w.snSaver.debug(); if (l && d) dur.push(d.dur); } });
      ok(res && res.canvas && doc.getElementById('blSaver') === res.canvas && res.warmupMs >= 0, `saver enter returns its canvas, in the document (seed ${seedv})`);
      const t0 = performance.now(); let order = null;
      for (let k = 0; k < 1800 && raf.length; k++) { const f = raf.shift(); f(t0 + k * 100); if (!order && w.snSaver.debug()) order = w.snSaver.debug().order; }
      const shots = labels.filter(l => l && l.title);
      const titles = [...new Set(shots.map(l => l.title))];
      for (const l of labels) if (l && l.tex) l.tex.forEach(t => texSeen.add(t));
      w.snSaver.exit();
      return { labels, shots, titles, order, dur };
    };
    const a = run(7);
    ok(a.titles.length >= 5 && a.titles.length <= 12, `saver cut ${a.titles.length} different shots in 180 s of frames`);
    ok(a.dur.length > 0 && a.dur.every(d => d >= 5000 && d <= 12000), `shot lengths are 5 to 12 s (${Math.min(...a.dur)} to ${Math.max(...a.dur)} ms)`);
    ok(a.shots.every(l => Array.isArray(l.tex) && l.tex.length >= 1 && l.title && l.sub && Array.isArray(l.params) && !('code' in l)), 'every label has a title, a sub, TeX and params, and no code');
    ok(a.labels[a.labels.length - 1] === null, 'saver exit clears the label');
    ok(!doc.getElementById('blSaver'), 'saver exit removes its canvas');
    const b = run(8), a2 = run(7);
    ok(a2.order === a.order && b.order !== a.order, 'the shuffle repeats for one seed and differs for another');
    const first = new Set([9, 10, 11, 12].map(s => run(s).order.split(' ')[0]).concat(a.order.split(' ')[0], b.order.split(' ')[0]));
    ok(first.size >= 2, 'the first shot varies with the seed');
  } catch (e) { ok(false, 'saver: ' + e + (e.stack ? ' ' + e.stack.split('\n')[1] : '')); }
}

section('mathjax');
const mreq = findReq('mathjax-full/js/mathjax.js');
if (!mreq) console.log('  skip mathjax-full not on NODE_PATH');
else {
  const { mathjax } = mreq('mathjax-full/js/mathjax.js');
  const { TeX } = mreq('mathjax-full/js/input/tex.js');
  const { SVG } = mreq('mathjax-full/js/output/svg.js');
  const { liteAdaptor } = mreq('mathjax-full/js/adaptors/liteAdaptor.js');
  const { RegisterHTMLHandler } = mreq('mathjax-full/js/handlers/html.js');
  RegisterHTMLHandler(liteAdaptor());
  mreq('mathjax-full/js/input/tex/AllPackages.js');
  const mdoc = mathjax.document('', { InputJax: new TeX({ packages: ['base', 'ams', 'html', 'color', 'noundefined'], formatError: (j, err) => { throw err; } }), OutputJax: new SVG({ fontCache: 'none' }) });
  const bad = [];
  for (const t of texSeen) {
    try {
      const out = mdoc.convert(t, { display: true });
      const s = mdoc.adaptor.outerHTML(out);
      if (/data-mjx-error|merror|fill="red"/.test(s)) throw new Error('error node');
    } catch (e) { bad.push(t.slice(0, 70) + ' -> ' + e.message); }
  }
  ok(!bad.length && texSeen.size > 60, `${texSeen.size} TeX strings (static and generated) typeset with MathJax 3.2.2` + (bad.length ? ':\n       ' + bad.join('\n       ') : ''));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
