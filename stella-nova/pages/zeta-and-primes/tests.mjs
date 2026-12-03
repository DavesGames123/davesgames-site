// ============================================================================
//  ZETA AND PRIMES  ·  tests.mjs
// ----------------------------------------------------------------------------
//  node pages/zeta-and-primes/tests.mjs
//  With the scratch packages on NODE_PATH (jsdom@24.1.3, mathjax-full@3.2.2)
//  the boot and mathjax groups also run; without them they print a skip.
//
//    engine    zeros against published values, the sieve and π, ψ(100) by lcm,
//              Λ, μ, li, Li, R, J and the Möbius inversion, the Euler product
//              and the sieve proof, log ζ and −ζ'/ζ from the primes, the
//              explicit formula (waves, residues, measured error), Perron's
//              kernel, the reverse sum, 3-4-1, Schoenfeld
//    compute   the worker fallback settles every request
//    page      ids that main.js binds exist, script order, [hidden] rule,
//              styles, every number quoted in the text, the status wording
//    boot      main.js in jsdom with a mock 2D canvas and a stub Worker: every
//              button and slider runs, Play stops on a drag and at its end; the
//              saver enters, draws every kind of shot and exits
//    mathjax   every static and every generated TeX string typesets
// ============================================================================
import * as E from './engine.js';
import * as Z from '../riemann-zeta/engine.js';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = s => console.log('\n' + s);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const findReq = mod => {
  for (const d of (process.env.NODE_PATH || '').split(':').filter(Boolean)) {
    try { const req = createRequire(path.join(d, 'x.js')); req.resolve(mod); return req; } catch (e) { /* next */ }
  }
  return null;
};

// ---- engine ----------------------------------------------------------------
section('engine');
const PRIMES = E.segSieve(1e6);
const L1 = E.lambdaTable(1000), P1 = E.psiTable(1000);
{
  const pub = [14.134725141734693, 21.022039638771555, 25.010857580145688, 30.424876125859513, 32.935061587739189, 37.586178158825671, 40.918719012147495, 43.327073280914999, 48.005150881167159, 49.773832477672302];
  ok(pub.every((v, i) => near(E.ZEROS100[i], v, 1e-9)), 'the first ten zeros in zeros-data.js match the published values to 1e-9');
  ok(near(E.ZEROS100[99], 236.524229665816205, 1e-9) && E.ZEROS100.length === 100, 'the hundredth zero is 236.524229665816205 and there are 100');
  const z = Z.zeros(100);
  ok(z.every((v, i) => near(v, E.ZEROS100[i], 1e-9)), 'zeros-data.js equals the Riemann–Siegel zeros of ../riemann-zeta/engine.js, all 100 (1e-9)');
  ok(E.ZEROS100.every((v, i) => i === 0 || v > E.ZEROS100[i - 1]), 'the zeros are increasing');
}
{
  ok(E.piCount(PRIMES, 1e4) === 1229 && E.piCount(PRIMES, 1e5) === 9592 && E.piCount(PRIMES, 1e6) === 78498, 'π(10^4) = 1229, π(10^5) = 9592, π(10^6) = 78498 from the segmented sieve');
  const plain = n => { const s = new Uint8Array(n + 1), o = []; for (let p = 2; p <= n; p++) { if (s[p]) continue; o.push(p); for (let q = p * p; q <= n; q += p) s[q] = 1; } return o; };
  const a = E.segSieve(5000, 64), b = plain(5000);
  ok(a.length === b.length && b.every((v, i) => a[i] === v), 'a segmented sieve with 64-wide segments equals a plain sieve to 5000');
  ok(E.segSieve(1).length === 0 && E.segSieve(2).length === 1 && E.segSieve(3).length === 2, 'segSieve at n = 1, 2, 3');
  let lcm = 1n; const gcd = (x, y) => y ? gcd(y, x % y) : x; for (let n = 2n; n <= 100n; n++) lcm = lcm / gcd(lcm, n) * n;
  const lnLcm = (() => { const s = lcm.toString(); return Math.log(Number(s.slice(0, 15))) + Math.log(10) * (s.length - 15); })();
  ok(near(P1[100], lnLcm, 1e-9) && near(P1[100], 94.0453112293574, 1e-9), `ψ(100) = ln lcm(1..100) = ${lnLcm.toFixed(10)} (Λ table: ${P1[100].toFixed(10)})`);
  let ind = 0; for (let p = 2; p <= 100; p++) { let q = true; for (let d = 2; d * d <= p; d++) if (p % d === 0) q = false; if (q) for (let m = p; m <= 100; m *= p) ind += Math.log(p); }
  ok(near(ind, P1[100], 1e-12), 'ψ(100) summed over prime powers by trial division equals the table');
  ok(near(L1[8], Math.log(2), 1e-15) && L1[6] === 0 && L1[1] === 0 && near(L1[9], Math.log(3), 1e-15) && near(L1[997], Math.log(997), 1e-12), 'Λ(8) = ln 2, Λ(9) = ln 3, Λ(6) = Λ(1) = 0, Λ(997) = ln 997');
  ok(E.psi0(8, L1, P1) === P1[8] - 0.5 * Math.log(2) && E.psi0(8.5, L1, P1) === P1[8], 'ψ_0 takes the midpoint at a prime power and the plain value between');
  const mu = E.mobiusTable(100); let M = 0; for (let n = 1; n <= 100; n++) M += mu[n];
  ok(mu[30] === -1 && mu[12] === 0 && mu[1] === 1 && mu[2] === -1 && M === 1, 'μ(30) = −1, μ(12) = 0, and the Mertens function M(100) = 1');
}
{
  ok(near(E.li(1e6), 78627.5491594622, 1e-6), `li(10^6) = ${E.li(1e6).toFixed(7)} (78627.5491594622)`);
  ok(near(E.Li(1e6), 78627.5491594622 - E.LI2, 1e-6) && near(E.LI2, 1.0451637801174927, 1e-15) && near(E.li(2), E.LI2, 1e-12), 'Li = li − li(2), li(2) = 1.04516378');
  ok(near(E.Rgram(1e6), 78527.399, 1e-3), `R(10^6) by the Gram series = ${E.Rgram(1e6).toFixed(4)} (78527.399)`);
  ok(Math.round(1e6 / Math.log(1e6)) === 72382 && Math.round(100 * (78498 - 1e6 / Math.log(1e6)) / 78498) === 8, 'x/ln x at 10^6 is 72382, 8 percent under π(10^6)');
  ok(near(E.Rgram(2), 1.5410090161871322, 1e-12), 'R(2) from the Gram series');
  const mu = E.mobiusTable(64); ok(near(E.Rmobius(1e6, mu), E.Rgram(1e6), 0.01), `R(10^6) from Σ μ(n)/n li(x^{1/n}) agrees with the Gram series to 0.01 (${E.Rmobius(1e6, mu).toFixed(3)})`);
  let mom = 0; for (const p of PRIMES) mom += Math.log1p(-1 / p) + 1 / p;
  ok(near(E.EULER_GAMMA + mom, E.MERTENS_M, 1e-6) && E.MERTENS_M === 0.2614972128476428, `M = γ + Σ_p (ln(1 − 1/p) + 1/p) = ${(E.EULER_GAMMA + mom).toFixed(8)} (0.26149721)`);
  const diff = E.mertensSum(PRIMES, 1e6) - Math.log(Math.log(1e6)) - E.MERTENS_M;
  ok(Math.abs(diff) < 1e-4 && Math.abs(E.mertensSum(PRIMES, 100) - Math.log(Math.log(100)) - E.MERTENS_M) < 0.05, `Σ_{p≤10^6} 1/p − ln ln 10^6 − M = ${diff.toExponential(2)}`);
  ok(near(E.Jfun(PRIMES, 1000), 168 + 11 / 2 + 4 / 3 + 3 / 4 + 2 / 5 + 2 / 6 + 1 / 7 + 1 / 8 + 1 / 9, 1e-9), 'J(1000) = π(1000) + π(√1000)/2 + π(1000^{1/3})/3 + …');
  let J2 = 0; for (let n = 2; n <= 1000; n++) J2 += L1[n] / Math.log(n);
  ok(near(E.Jfun(PRIMES, 1000), J2, 1e-9), 'J(x) = Σ_{n≤x} Λ(n)/ln n');
  const mu2 = E.mobiusTable(64);
  const inv = x => { let s = 0; for (let n = 1; Math.pow(x, 1 / n) >= 2; n++) s += mu2[n] / n * E.Jfun(PRIMES, Math.pow(x, 1 / n)); return s; };
  ok(near(inv(1000), 168, 1e-9) && near(inv(1e6), 78498, 1e-6) && near(inv(12345), E.piCount(PRIMES, 12345), 1e-9), 'Möbius inversion of J returns π: 168 at 1000, 78498 at 10^6, π(12345)');
}
{
  const s = 2, z = E.zetaRe(s);
  ok(near(z, Math.PI * Math.PI / 6, 1e-12), 'ζ(2) = π²/6');
  ok(near(E.eulerPartial(s, 168, PRIMES), z, 3e-4), `Π_{p<1000} (1 − p^{-2})^{-1} = ${E.eulerPartial(s, 168, PRIMES).toFixed(8)} against ζ(2)`);
  const spf = n => { for (let d = 2; d * d <= n; d++) if (n % d === 0) return d; return n; };
  let sum = 0; for (let n = 1; n <= 200000; n++) if (n === 1 || spf(n) > PRIMES[5]) sum += Math.pow(n, -s);
  ok(near(E.remainingFactor(s, 6, PRIMES), sum, 5e-6), `sieve proof: ζ(2)·Π_{p≤13}(1 − p^{-2}) = Σ over n with no prime factor ≤ 13 of n^{-2} (${E.remainingFactor(s, 6, PRIMES).toFixed(6)} vs ${sum.toFixed(6)})`);
  const t = E.sieveTiles(30, 3, PRIMES); const kept = []; for (let n = 1; n <= 30; n++) if (!t[n]) kept.push(n);
  ok(kept.join() === '1,7,11,13,17,19,23,29', 'sieve tiles after 2, 3, 5 keep 1 and the integers coprime to 30');
  ok(E.remainingFactor(s, 25, PRIMES) > 1 && E.remainingFactor(s, 25, PRIMES) < 1.005, 'after 25 primes the leftover factor is just above 1');
  for (const sg of [1.1, 1.5, 2, 3]) ok(E.zetaRe(sg) >= 1 / (sg - 1) - 1e-12, `ζ(${sg}) ≥ 1/(s − 1)`);
  let second = 0; for (const p of PRIMES) second += 1 / (p * (p - 1));
  ok(second / 2 < 0.5 && second > 0.77 && second < 0.78, `½ Σ_p 1/(p(p−1)) = ${(second / 2).toFixed(4)} < ½`);
  for (const sg of [1.5, 2, 3]) {
    let a = 0, b = 0; for (const p of PRIMES) { a -= Math.log1p(-Math.pow(p, -sg)); for (let k = 1; k < 60; k++) { const u = Math.pow(p, -k * sg) / k; b += u; if (u < 1e-18) break; } }
    ok(near(a, Math.log(E.zetaRe(sg)), Math.max(1e-10, 3 * Math.pow(1e6, 1 - sg) / ((sg - 1) * Math.log(1e6)))) && near(b, a, 1e-9), `log ζ(${sg}) = Σ_p Σ_k p^{-ks}/k over p ≤ 10^6 (${b.toFixed(7)} vs ${Math.log(E.zetaRe(sg)).toFixed(7)})`);
  }
  const L5 = E.lambdaTable(100000);
  for (const [sg, tol] of [[3, 1e-8], [2, 5e-4]]) { let sm = 0; for (let n = 2; n <= 100000; n++) sm += L5[n] * Math.pow(n, -sg); ok(near(sm, E.negLogDeriv(sg), tol), `−ζ'/ζ(${sg}) = ${E.negLogDeriv(sg).toFixed(8)} = Σ Λ(n) n^{-s} (${sm.toFixed(8)})`); }
  ok(near(E.negLogDeriv(2), 0.5699609931, 1e-8), 'the central difference gives −ζ′/ζ(2) = 0.5699609931');
  const h = 1e-5; ok(near((E.zetaRe(h) - E.zetaRe(-h)) / (2 * h) / E.zetaRe(0), Math.log(2 * Math.PI), 1e-6) && near(E.zetaRe(0), -0.5, 1e-12), 'ζ(0) = −1/2 and ζ′(0)/ζ(0) = ln 2π (the residue at s = 0)');
  ok(near(E.zetaRe(1 + 1e-6) * 1e-6, 1, 1e-5), 'ζ(s) (s − 1) → 1: the residue at s = 1 is 1');
}
{
  // the explicit formula
  const cplx = (x, g) => { const rho = [0.5, g], xr = Z.cexp(Z.cmul(rho, [Math.log(x), 0])); return Z.cdiv(xr, rho); };
  let worst = 0; for (const x of [3.7, 20.5, 77.1]) for (const g of E.ZEROS100.slice(0, 30)) worst = Math.max(worst, Math.abs(2 * cplx(x, g)[0] - E.wave(x, g)));
  ok(worst < 1e-9, `2 Re(x^ρ/ρ) = 2√x/|ρ| cos(γ ln x − arg ρ) for 90 (x, γ) pairs, worst error ${worst.toExponential(1)}`);
  let tr = 0; for (let k = 1; k < 60; k++) tr += Math.pow(3, -2 * k) / (2 * k);
  ok(near(E.trivialTerm(3), tr, 1e-14), '−½ ln(1 − x^{-2}) = Σ_k x^{-2k}/(2k)');
  const e50 = E.psiRecon(50.5, 100) - E.psi0(50.5, L1, P1), e100 = E.psiRecon(100.5, 100) - E.psi0(100.5, L1, P1);
  console.log(`       measured: psi_0 reconstruction error with 100 zeros: x = 50.5: ${e50.toFixed(4)}, x = 100.5: ${e100.toFixed(4)} (psi = ${E.psi0(50.5, L1, P1).toFixed(4)}, ${E.psi0(100.5, L1, P1).toFixed(4)})`);
  ok(Math.abs(e50) < 0.06 && Math.abs(e100) < 1.2, `with 100 zeros the error at 50.5 is ${Math.abs(e50).toFixed(3)} (< 0.06) and at 100.5 is ${Math.abs(e100).toFixed(3)} (< 1.2)`);
  ok(Math.abs(E.psiRecon(50.5, 100) - E.psi0(50.5, L1, P1)) < Math.abs(E.psiRecon(50.5, 0) - E.psi0(50.5, L1, P1)) / 20, 'at x = 50.5 100 zeros are at least 20 times closer to ψ than none');
  let rms0 = 0, rms100 = 0, cnt = 0; for (let x = 10.5; x < 100; x += 1) { rms0 += Math.pow(E.psiRecon(x, 0) - E.psi0(x, L1, P1), 2); rms100 += Math.pow(E.psiRecon(x, 100) - E.psi0(x, L1, P1), 2); cnt++; }
  ok(Math.sqrt(rms100 / cnt) < Math.sqrt(rms0 / cnt) / 4, `rms error over 10.5..99.5 falls from ${Math.sqrt(rms0 / cnt).toFixed(3)} (no zeros) to ${Math.sqrt(rms100 / cnt).toFixed(3)} (100 zeros)`);
  ok(near(E.psiRecon(30.5, 12.5), E.psiRecon(30.5, 12) - 0.5 * E.wave(30.5, E.ZEROS100[12]), 1e-12), 'a fractional N fades the next wave in');
  for (const x of [30.5, 61.2]) ok(near(E.collected(-5, x), E.psiRecon(x, 100), 1e-6) && near(E.collected(2.2, x), 0, 0) && near(E.collected(0.7, x), x, 0), `collected(c, ${x}): nothing at c = 2.2, x at c = 0.7, the full formula at c = −5`);
}
{
  ok(near(E.perronKernel(1, 1, 50), Math.atan(50) / Math.PI, 1e-7), 'Perron kernel at y = 1 equals arctan(T/c)/π (c = 1)');
  const hi = E.perronKernel(2, 1, 2000), lo = E.perronKernel(0.5, 1, 2000);
  ok(near(hi, 1, 2e-3) && near(lo, 0, 2e-3), `Perron kernel with T = 2000: 1 for y = 2 (${hi.toFixed(5)}), 0 for y = 1/2 (${lo.toFixed(5)})`);
  const mx = T => E.kernelPeak(T, 1);
  const m20 = mx(20), m200 = mx(200);
  console.log(`       measured: kernel maximum T = 20: ${m20.toFixed(4)}, T = 200: ${m200.toFixed(4)}`);
  ok(m20 > 1.02 && m200 > 1.02 && m200 < 1.15, `the ripple's height does not shrink: max k_T = ${m20.toFixed(3)} (T=20), ${m200.toFixed(3)} (T=200)`);
  // the reverse view
  const peaks = n => { const u0 = Math.log(n); let best = -1e9, bu = 0; for (let u = u0 - 0.05; u < u0 + 0.05; u += 0.0005) { const v = E.reverseSum(u, 100); if (v > best) { best = v; bu = u; } } return [bu - u0, best]; };
  const pk = [2, 3, 5, 7, 11].map(peaks);
  ok(pk.every(([d, v]) => Math.abs(d) < 0.002 && v > 12), `−Σ cos(γ ln x) over 100 zeros peaks within 0.002 of ln p for p = 2, 3, 5, 7, 11 (heights ${pk.map(p => p[1].toFixed(1)).join(', ')})`);
  const at = n => E.reverseSum(Math.log(n), 100);
  console.log(`       measured: reverse sum at ln 6 = ${at(6).toFixed(2)}, ln 10 = ${at(10).toFixed(2)}, ln 5 = ${at(5).toFixed(2)}, ln 4 = ${at(4).toFixed(2)}`);
  ok(at(6) < at(5) / 2 && at(10) < at(7) / 2 && at(6) < 5 && at(4) > 8, 'no bump at 6 or 10 (not prime powers), a bump at 4 (a prime power)');
}
{
  let worst = Infinity; for (let s = 1.01; s <= 3; s += 0.07) for (let t = 0; t <= 60; t += 0.37) worst = Math.min(worst, E.tripleLog(s, t));
  ok(worst >= -1e-9, `ln |ζ(σ)³ ζ(σ+it)⁴ ζ(σ+2it)| ≥ 0 on a 29 × 163 grid, minimum ${worst.toExponential(2)}`);
  let idw = 0; for (let th = 0; th < 7; th += 0.1) idw = Math.max(idw, Math.abs(3 + 4 * Math.cos(th) + Math.cos(2 * th) - 2 * Math.pow(1 + Math.cos(th), 2)));
  ok(idw < 1e-12, '3 + 4 cos θ + cos 2θ = 2 (1 + cos θ)²');
  ok(E.tripleLog(1.1, 14.13) > 0.5, `at σ = 1.1, t = 14.13 ln f = ${E.tripleLog(1.1, 14.13).toFixed(3)} (> 0.5)`);
  // the product, with the log series, against the closed form
  let ser = 0; for (const p of PRIMES) for (let k = 1; k < 40; k++) { const u = Math.pow(p, -k * 1.5) / k; ser += u * (3 + 4 * Math.cos(k * 5 * Math.log(p)) + Math.cos(2 * k * 5 * Math.log(p))); if (u < 1e-16) break; }
  ok(near(ser, E.tripleLog(1.5, 5), 3e-3), `the prime series for ln f at σ = 1.5, t = 5 (${ser.toFixed(5)}) matches ζ (${E.tripleLog(1.5, 5).toFixed(5)})`);
}
{
  const T = E.schoenfeldTable(PRIMES);
  ok(T.maxRatio < 1 && T.maxAt === 2659, `|π − li| < √x ln x/(8π) for every x in 2657..10^6: the largest ratio is ${T.maxRatio.toFixed(4)} at x = ${T.maxAt}`);
  let worst = 0, below = true; const all = PRIMES;
  for (let i = 0; i < all.length; i++) {
    const p = all[i], l = E.li(p), b = E.schoenfeldBound(p);
    if (!(i + 1 < l)) below = false;
    if (p >= 2657) { worst = Math.max(worst, Math.abs(i + 1 - l) / b); if (p > 2657) worst = Math.max(worst, Math.abs(i - l) / b); }
  }
  ok(worst < 1 && near(worst, T.maxRatio, 1e-6), `the direct check with li at every prime and just below it gives the same largest ratio (${worst.toFixed(4)})`);
  ok(below, 'π(x) < li(x) at every prime up to 10^6');
  ok(T.x.length >= 400 && near(T.dev[100], E.piCount(PRIMES, T.x[100]) - E.li(T.x[100]), 1e-7) && T.max[T.max.length - 1] > 100, 'the table keeps about 500 samples, equal to the direct π − li');
  ok(E.piCount(PRIMES, 2656) === 2656 - 2656 + E.piCount(PRIMES, 2656) && Math.abs(E.piCount(PRIMES, 2656) - E.li(2656)) > E.schoenfeldBound(2656) , 'just below 2657 the bound fails: 2657 is where it starts to hold');
}

// ---- compute fallback ----------------------------------------------------------
section('compute');
{
  const { makeCompute } = await import('./compute.js');
  const withWorker = async (W, n) => { Object.defineProperty(globalThis, 'Worker', { value: W, configurable: true, writable: true }); const c = makeCompute(); const r = await Promise.race([c.tables(n), new Promise(res => setTimeout(() => res(null), 3000))]); c.close(); return r; };
  const r1 = await withWorker(undefined, 1e5); ok(r1 && r1.primes.length === 9592 && r1.sch.x.length > 50, 'no Worker: the inline path settles with the primes to 10^5');
  const r2 = await withWorker(class { constructor() { setTimeout(() => this.onerror && this.onerror(new Error('boom')), 5); } postMessage() {} terminate() {} }, 1e5); ok(r2 && r2.primes.length === 9592, 'a worker that fails later: the pending request is settled inline');
  const r3 = await withWorker(class { constructor() { throw new Error('no module workers'); } }, 1e5); ok(r3 && r3.primes.length === 9592, 'a Worker constructor that throws falls back inline');
  const r4 = await withWorker(class { constructor() {} postMessage() { throw new Error('clone'); } terminate() {} }, 1e5); ok(r4 && r4.primes.length === 9592, 'a postMessage that throws falls back inline');
  const r5 = await withWorker(class { constructor() { this.t = this; } postMessage(m) { setTimeout(() => this.onmessage({ data: { id: m.id, primes: E.segSieve(m.n), sch: E.schoenfeldTable(E.segSieve(m.n)) } }), 2); } terminate() {} }, 1e5); ok(r5 && r5.primes.length === 9592, 'a working worker answers by id');
  const pr = E.segSieve(1e6), best = f => { let m = 1e9; for (let i = 0; i < 6; i++) { const t0 = performance.now(); f(); m = Math.min(m, performance.now() - t0); } return m; };
  const ms1 = best(() => E.segSieve(1e6)), ms2 = best(() => E.schoenfeldTable(pr));   // best of 6: the machine may be loaded
  ok(ms1 < 100 && ms2 < 100, `each inline step is its own timeout: the sieve to 10^6 takes ${ms1.toFixed(0)} ms and the Schoenfeld table ${ms2.toFixed(0)} ms in node`);
}

// ---- page ------------------------------------------------------------------
section('page');
const html = readFileSync(path.join(HERE, 'index.html'), 'utf8');
const main = readFileSync(path.join(HERE, 'main.js'), 'utf8');
const css = readFileSync(path.join(HERE, 'style.css'), 'utf8');
const saverSrc = readFileSync(path.join(HERE, 'saver.js'), 'utf8');
const strip = s => s.replace(/<script[^]*?<\/script>/g, '').replace(/<!--[^]*?-->/g, '').replace(/<[^>]+>/g, ' ');
{
  const ids = [...main.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]);
  for (const m of main.matchAll(/slider\('(\w+)'/g)) ids.push(m[1], m[1] + 'V');
  for (const m of main.matchAll(/(?:segment|new Stage|player)\('(\w+)'/g)) ids.push(m[1]);
  const missing = [...new Set(ids)].filter(id => !html.includes(`id="${id}"`));
  ok(!missing.length, `${new Set(ids).size} ids bound by main.js exist` + (missing.length ? ': missing ' + missing.join(', ') : ''));
}
ok(/\[hidden\]\{display:none!important\}/.test(css), '[hidden] rule in style.css');
{
  const head = html.slice(html.indexOf('<head>'), html.indexOf('<meta charset'));
  const lines = head.split('\n').map(s => s.trim()).filter(Boolean);
  ok(lines[1] === '<script src="../../lib/gpu-guard.js"></script>' && lines[2] === '<script src="../../lib/wishlist.js"></script>' && lines[3] === '<script src="../../lib/stats-beacon.js"></script>', '<head> starts with gpu-guard, wishlist, stats-beacon in that order');
  ok(/<meta name="description" content="[^"]{60,}"/.test(html) && /classList\.add\('in-frame'\)/.test(html), 'meta description and the in-frame script are present');
  ok(html.indexOf('style.css') < html.indexOf('lib/sci.css') && html.includes('type="module" src="main.js"'), 'style.css, then sci.css, then main.js as a module');
}
ok(!/katex/i.test(html + main + css) && !/text-transform:\s*uppercase|letter-spacing/.test(css), 'no KaTeX, no uppercase or letter-spaced labels');
ok(/html\{[^}]*overflow-x:hidden/.test(css) && !/body\{[^}]*overflow-x/.test(css), 'overflow-x is set on html and not on body');
ok(/@media \(pointer:coarse\)[^]*min-height:44px/.test(css) && /@media \(max-width:760px\)/.test(css) && /\.stage canvas\{[^}]*touch-action:pan-y/.test(css), '44 px touch targets under (pointer:coarse), a stacked layout under 760 px, canvases keep vertical scrolling (touch-action pan-y)');
{
  const txt = strip(html) + ' ' + main + ' ' + saverSrc;
  ok(!/unsolved/i.test(txt) && !/proven/i.test(txt) && !/proved the Riemann/i.test(txt), 'the page text and strings contain neither "unsolved" nor "proven" nor "proved the Riemann"');
  ok(/For the status of the hypothesis, see the <a href="\.\.\/riemann-zeta\/">Riemann zeta function<\/a> page/.test(html), 'the status wording points to the Riemann zeta function page');
  ok(/href="\.\.\/basel-problem\/"/.test(html) && /href="\.\.\/riemann-zeta\/"/.test(html), 'links to both sibling pages');
  ok(!/\bRH\b[^.]*\b(announce|claim)/i.test(txt), 'no paragraph about announcements');
}
{
  const Th = E.schoenfeldTable(PRIMES), zs = E.ZEROS100, txt = strip(html).replace(/\s+/g, ' ');
  ok(txt.includes('2657') && txt.includes('0.98') && Th.maxRatio.toFixed(2) === '0.98' && txt.includes('x = 2659') && Th.maxAt === 2659, 'the text says the largest ratio is 0.98 at x = 2659, as computed');
  ok(txt.includes('0.2614972128476428') && html.includes('1.04516') && E.LI2.toFixed(5) === '1.04516', 'M and li(2) in the text equal the engine values');
  ok(txt.includes('236.5242') && zs[99].toFixed(4) === '236.5242' && txt.includes('first 100 zeros'), 'the text quotes γ₁₀₀ = 236.5242 and 100 zeros');
  ok(txt.includes('14.13') && zs[0].toFixed(2) === '14.13', 'the text quotes the first zero 14.13');
  ok(txt.includes('off by 8 percent') || txt.includes('8 percent at'), 'the 8 percent at 10^6 is in the text and computed above');
  ok(txt.includes('1.04516') , 'li = Li + 1.04516');
  const re = /\$\('psiNote'\)\.textContent = `[^`]*toFixed\(3\)[^`]*toFixed\(3\)/; ok(re.test(main), 'the measured explicit-formula tolerance is written by main.js from computed values (shown only as measured)');
  const sects = ['s-chain', 's-euler', 's-diverge', 's-lambda', 's-perron', 's-explicit', 's-pi', 's-pnt', 's-error', 's-back', 's-src'];
  ok(sects.every(s => html.includes(`id="${s}"`)) && ['#s-euler', '#s-diverge', '#s-lambda', '#s-perron', '#s-explicit', '#s-pi', '#s-pnt', '#s-error'].every(h => html.includes(`href="${h}"`)), 'eleven sections, each of the eight steps linked from the chain');
  ok(!/<h2[^>]*>\s*[A-Z ]{6,}<\/h2>/.test(html), 'headings are sentence case');
  const refs = (html.match(/<ol class="refs">[^]*?<\/ol>/) || [''])[0];
  ok(['Riemann', 'Mangoldt', 'Hadamard', 'Vallée Poussin', 'Koch', 'Littlewood', 'Schoenfeld', 'Edwards', 'Davenport', 'Mertens'].every(n => refs.includes(n)) && /Math\. Comp\.<\/em> 30 \(1976\)/.test(refs), 'the sources list the cited authors, Schoenfeld as Math. Comp. 30 (1976)');
}
for (const f of ['engine.js', 'draw.js', 'compute.js', 'worker.js', 'main.js', 'saver.js', 'zeros-data.js', 'style.css', 'tests.mjs']) ok(readFileSync(path.join(HERE, f), 'utf8').length > 200, `${f} exists`);

// ---- boot and mathjax --------------------------------------------------------
const jreq = findReq('jsdom');
const texSeen = new Set([...html.matchAll(/data-tex="([^"]*)"/g)].map(m => m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')));
section('boot');
if (!jreq) console.log('  skip jsdom not on NODE_PATH');
else {
  const { JSDOM } = jreq('jsdom');
  const dom = new JSDOM(html, { url: 'http://localhost/stella-nova/pages/zeta-and-primes/index.html', pretendToBeVisual: true });
  const w = dom.window;
  let texts = 0, errors = [], nonFinite = 0, calls = 0;
  const ctx = new Proxy({}, { get(t, k) {
    if (k === 'measureText') return s => ({ width: String(s).length * 6 });
    if (k === 'fillText') return () => { texts++; };
    if (k in t) return t[k]; return (...a) => { calls++; if (a.some(v => typeof v === 'number' && !isFinite(v))) nonFinite++; }; }, set(t, k, v) { t[k] = v; return true; } });
  w.HTMLCanvasElement.prototype.getContext = () => ctx;
  w.Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300 });
  w.ResizeObserver = class { constructor(f) { this.f = f; } observe() { Promise.resolve().then(() => this.f([])); } disconnect() {} };
  w.MathJax = { tex2svgPromise: async tex => { texSeen.add(tex); const c = w.document.createElement('mjx-container'); c.innerHTML = '<svg></svg>'; return c; } };
  const raf = [];
  w.requestAnimationFrame = f => { raf.push(f); return raf.length; };
  w.cancelAnimationFrame = () => {};
  let jobs = 0;
  class StubWorker {
    constructor() { this.onmessage = null; }
    postMessage(m) { if (m.op === 'tables') { jobs++; setTimeout(() => { const primes = E.segSieve(m.n); this.onmessage({ data: { id: m.id, primes, sch: E.schoenfeldTable(primes) } }); }, 5); } }
    terminate() {}
  }
  for (const [k, v] of Object.entries({ window: w, document: w.document, ResizeObserver: w.ResizeObserver, requestAnimationFrame: w.requestAnimationFrame, cancelAnimationFrame: w.cancelAnimationFrame, HTMLElement: w.HTMLElement, Event: w.Event, MouseEvent: w.MouseEvent, innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, Worker: StubWorker }))
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  w.addEventListener('error', e => errors.push(e.message));
  try { await import('./main.js'); } catch (e) { errors.push(String(e.stack || e)); }
  const flush = (n = 20, step = 16) => { let now = performance.now(); for (let k = 0; k < n && raf.length; k++) { const f = raf.shift(); try { f(now += step); } catch (e) { errors.push('raf: ' + e.stack); } } };
  await new Promise(res => setTimeout(res, 600));
  flush(300);
  ok(!errors.length, 'main.js boots' + (errors.length ? ': ' + errors.join('; ') : ''));
  const doc = w.document;
  ok(jobs === 1, `the worker was asked once for the primes to 10^6 (${jobs})`);
  ok(texts > 100, `the canvases drew text labels (${texts} fillText)`);
  const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const ptr = (id, type, x, y) => { const e = new w.Event(type, { bubbles: true }); e.clientX = x; e.clientY = y; doc.getElementById(id).dispatchEvent(e); };
  const input = (id, v) => { const el = doc.getElementById(id); el.value = String(v); el.dispatchEvent(new w.Event('input', { bubbles: true })); };
  const g = id => doc.getElementById(id).dataset.tex || '';
  try {
    for (const b of doc.querySelectorAll('.seg button')) { click(b); flush(30); }
    for (const b of doc.querySelectorAll('.seg button:first-child')) { click(b); }
    for (const inp of doc.querySelectorAll('input[type=range]')) for (const f of [0, 1, 0.5]) { input(inp.id, +inp.min + (+inp.max - +inp.min) * f); flush(20); }
    flush(200);
    for (const id of ['piCv', 'schCv', 'sieveCv', 'mertCv', 'lamCv', 'conCv', 'kerCv', 'psiCv', 'triCv', 'revCv']) { for (const x of [60, 200, 380]) { ptr(id, 'pointerdown', x, 100); ptr(id, 'pointermove', x + 10, 120); } ptr(id, 'pointerleave', 0, 0); flush(20); }
    ok(!errors.length, 'every button, slider and pointer move runs' + (errors.length ? ': ' + errors.join('; ') : ''));
    // Play: stops on a drag, stops at its end state
    for (const [btn, sl, label] of [['sievePlay', 'sieveK', 'Sieve step by step'], ['conPlay', 'conC', 'Shift the line left'], ['psiPlay', 'psiN', 'Add the zeros one by one']]) {
      const b = doc.getElementById(btn); input(sl, doc.getElementById(sl).min); flush(10); click(b); flush(20, 150);
      const running = b.textContent !== label; input(sl, doc.getElementById(sl).max); const stopped = b.textContent === label;
      ok(running && stopped, `${btn}: Play runs (label "${running ? b.textContent : label}") and stops when the reader drags ${sl}`);
      input(sl, doc.getElementById(sl).value); if (btn === 'sievePlay') { input('sieveK', 20); }
      click(b); for (let k = 0; k < 900 && b.textContent !== label; k++) flush(4, 150);
      ok(b.textContent === label, `${btn}: Play stops by itself at its end state`);
    }
    ok(+doc.getElementById('psiN').value === 100 || +doc.getElementById('psiN').value >= 99, 'the zero slider reached 100 at the end of its Play');
    ok(/zeta\(s\)/.test(g('sieveTex')) && /\\ln\\ln x/.test(g('mertTex') + 'x') && /Lambda/.test(g('lamTex')) && /psi_0/.test(g('conTex')) && /k_T/.test(g('kerTex')) && /psi_0/.test(g('psiTex')) && /operatorname\{Li\}/.test(g('piTex')) && /ln f/.test(g('triTex')) && /8\\pi/.test(g('schTex')) && /gamma/.test(g('revTex')), 'every readout holds TeX for its view');
    ok(/ratio/.test(g('schTex')) && /mu\(n\)/.test(g('piTex')), 'the readouts for sections 6 and 8 hold the Möbius check and the ratio');
    ok(/off by \d\.\d{3} at x = 50\.5 and by \d\.\d{3} at x = 100\.5/.test(doc.getElementById('psiNote').textContent) && doc.getElementById('psiNote').textContent.includes(Math.abs(E.psiRecon(50.5, 100) - E.psi0(50.5, L1, P1)).toFixed(3)), `the page states the measured tolerance: "${doc.getElementById('psiNote').textContent.slice(0, 80)}…"`);
    ok(nonFinite === 0 && calls > 5000, `no canvas call received NaN or Infinity (${calls} calls)`);
    click(doc.querySelector('#mertMode button[data-v=log]')); ok(doc.getElementById('mertXctl').hidden && !doc.getElementById('mertSctl').hidden, 'the log view hides the x slider and shows the s slider');
  } catch (e) { ok(false, 'controls: ' + e.stack); }
  try {
    const heavy = new Set(['mertens', 'pi', 'schoenfeld']); let firstHeavy = 0, built = '';
    for (let sd = 1; sd <= 40; sd++) { w.snSaver.enter({ seed: sd, label: () => {} }); const q = w.snSaver.debug(); if (heavy.has(q.kind)) firstHeavy++; if (sd === 1) built = q.ready; w.snSaver.exit(); }
    ok(firstHeavy === 0 && built === 'small', `saver enter builds only the small tables, no first shot of 40 seeds needs the 10^6 tables (ready: "${built}")`);
    ok(!/\{\}\^\{\\\\prime\}/.test(saverSrc) && /text\{no \}p_j/.test(saverSrc), 'the saver sieve plate states the sum condition instead of an undefined prime mark');
    ok(/const whenData = f => \{ if \(DATA\.primes\) f\(\); else dataWaiters\.push\(f\);/.test(main), 'whenData queues a callback only while the data is missing');
    const css = readFileSync(path.join(HERE, 'style.css'), 'utf8');
    ok(/section\{[^}]*scroll-margin-top:calc\(var\(--top\)/.test(css) && /pointer:coarse[^]*\.chain a\{min-height:44px/.test(css), 'sections clear the fixed bar on anchor jumps and chain links are 44 px on touch');
    ok(!/it is enough to know that Re/.test(html) && /four things/.test(html) && !/is a zero, but the line/.test(html), 'section 4 and 7 wording and the 3-4-1 hint no longer overclaim');
  } catch (e) { ok(false, 'saver slices: ' + e.stack); }
  try {
    const labels = [], res = w.snSaver.enter({ seed: 7, calm: 0.5, label: l => labels.push(l) });
    ok(res && res.canvas && doc.getElementById('zpSaver') === res.canvas && res.warmupMs > 0, 'saver enter returns its canvas, in the document');
    const t0 = performance.now(); let k = 0;
    for (; k < 2600 && raf.length; k++) { const f = raf.shift(); f(t0 + k * 100); }
    const shots = labels.filter(Boolean), kinds = new Set(shots.map(l => l.title)), d = w.snSaver.debug();
    ok(shots.length >= 20 && kinds.size >= 10 && d, `saver cut ${shots.length} shots, ${kinds.size} kinds (${d && d.order})`);
    ok(shots.every(l => l.title && l.sub && Array.isArray(l.tex) && l.tex.length && l.tex.every(t => typeof t === 'string' && !/function|=>|import /.test(t))), 'every plate label has a title, a sub line and TeX only');
    ok(errors.length === 0 && nonFinite === 0, 'the saver frames run without error or NaN' + (errors.length ? ': ' + errors.join('; ') : ''));
    for (const l of labels) if (l && l.tex) l.tex.forEach(t => texSeen.add(t));
    const first = shots.map(l => l.title).join('|'); w.snSaver.exit();
    ok(!doc.getElementById('zpSaver') && labels[labels.length - 1] === null, 'saver exit removes its canvas and clears the label');
    const l2 = []; w.snSaver.enter({ seed: 99, label: l => l2.push(l) }); for (let j = 0; j < 500 && raf.length; j++) raf.shift()(t0 + 4e6 + j * 100); w.snSaver.exit();
    ok(l2.filter(Boolean).map(l => l.title).join('|') !== first.split('|').slice(0, l2.filter(Boolean).length).join('|'), 'a different seed gives a different shot order');
  } catch (e) { ok(false, 'saver: ' + e.stack); }
}

section('mathjax');
{
  const bad = [...texSeen].filter(t => /=\s*;|;\s*$|\;\s*\;/.test(t) || /=;/.test(t));
  ok(!bad.length && texSeen.size > 40, `no generated TeX has a stray ';' after '=' (${texSeen.size} strings checked)` + (bad.length ? ': ' + bad[0] : ''));
  const raw = [...main.matchAll(/`([^`]*\\[;,][^`]*)`/g)].filter(m => !/\\\\[;,]/.test(m[1]));
  ok(!raw.length, 'no template literal in main.js has a lone backslash before ; or , (JS would eat it)');
}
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
  for (const t of texSeen) { try { const node = mdoc.convert(t, { display: true }); const s = mdoc.adaptor.outerHTML(node); if (/data-mjx-error|merror|fill="red"/.test(s)) throw new Error('error node'); } catch (e) { bad.push(t.slice(0, 70) + ' -> ' + e.message); } }
  ok(!bad.length && texSeen.size > 60, `${texSeen.size} TeX strings (static and generated) typeset with MathJax 3.2.2` + (bad.length ? ':\n       ' + bad.join('\n       ') : ''));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
