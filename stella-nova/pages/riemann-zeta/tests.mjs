// ============================================================================
//  RIEMANN ZETA  ·  tests.mjs
// ----------------------------------------------------------------------------
//  node pages/riemann-zeta/tests.mjs
//  With the scratch packages on NODE_PATH (jsdom@24.1.3, mathjax-full@3.2.2)
//  the boot and mathjax groups also run; without them they print a skip.
//
//    engine    known values, the first ten zeros and the 100th, 200 zeros in a
//              row, N(T) against the formula, Euler–Maclaurin against Borwein,
//              the functional equation, Gamma, theta, Gram points and Gram's
//              law, Riemann–Siegel with 0..3 correction terms, Bernoulli,
//              the explicit formula, the Hadamard product, colours
//    page      ids that main.js binds exist, script order, [hidden] rule,
//              styles, every number quoted in the text, the status paragraph
//    boot      main.js in jsdom with a mock 2D canvas and a stub Worker: every
//              button, slider, drag, pinch and wheel runs; the saver enters,
//              draws every kind of shot and exits
//    mathjax   every static and every generated TeX string typesets
// ============================================================================
import * as E from './engine.js';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = s => console.log('\n' + s);
const findReq = mod => {
  for (const d of (process.env.NODE_PATH || '').split(':').filter(Boolean)) {
    try { const req = createRequire(path.join(d, 'x.js')); req.resolve(mod); return req; } catch (e) { /* next */ }
  }
  return null;
};
const rel = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / Math.max(Math.hypot(b[0], b[1]), 1e-300);

// ---- engine ----------------------------------------------------------------
section('engine');
{
  const z = (re, im = 0) => E.zeta(re, im);
  ok(Math.abs(z(2)[0] - Math.PI ** 2 / 6) < 1e-14, 'ζ(2) = π²/6');
  ok(Math.abs(z(4)[0] - Math.PI ** 4 / 90) < 1e-14, 'ζ(4) = π⁴/90');
  ok(z(0)[0] === -0.5 || Math.abs(z(0)[0] + 0.5) < 1e-14, 'ζ(0) = −1/2');
  ok(Math.abs(z(-1)[0] + 1 / 12) < 1e-14, 'ζ(−1) = −1/12');
  ok(z(-2)[0] === 0 && z(-4)[0] === 0 && z(-100)[0] === 0, 'ζ(−2) = ζ(−4) = ζ(−100) = 0 exactly');
  ok(Math.abs(z(3)[0] - 1.2020569031595942) < 1e-15, 'ζ(3) = 1.2020569031595942');
  ok(Math.abs(z(0.5)[0] + 1.4603545088095868) < 1e-14, 'ζ(1/2) = −1.4603545088095868');
  ok(Math.abs(z(-3)[0] - 1 / 120) < 1e-15 && Math.abs(z(-5)[0] + 1 / 252) < 1e-15, 'ζ(−3) = 1/120, ζ(−5) = −1/252');
  ok(Math.abs(z(-3 + 1e-7)[0] - 1 / 120) < 2e-6 && Math.abs(z(-1 + 1e-7)[0] + 1 / 12) < 2e-6, 'the functional equation near −3 and −1 agrees with the Bernoulli values');
  ok(z(1)[0] === Infinity, 'ζ(1) is the pole');
  const h = 1e-5; ok(Math.abs(z(1 + h)[0] - 1 / h - 0.5772156649015329) < 1e-6, 'ζ(1+h) − 1/h → γ (Euler’s constant)');
  let sym = 0; for (const [a, b] of [[0.3, 7], [2, 30], [-1.5, 4], [0.5, 100]]) { const p = z(a, b), q = z(a, -b); sym = Math.max(sym, Math.hypot(p[0] - q[0], p[1] + q[1])); }
  ok(sym < 1e-12, `ζ(s̄) = conj ζ(s) (max difference ${sym.toExponential(1)})`);
  // against Borwein's alternating-series method, an independent algorithm
  let worst = 0;
  for (const [a, b] of [[0.5, 14], [0.5, 50], [0.5, 100], [0.5, 200], [0.6, 150], [1, 3], [1.5, 250], [2, 120], [3, 20], [0.75, 80], [0.5, 0], [5, 5]]) worst = Math.max(worst, rel(z(a, b), E.zetaEta(a, b)));
  ok(worst < 1e-10, `Euler–Maclaurin against Borwein η-series at 12 points to |Im s| = 250: worst relative error ${worst.toExponential(1)}`);
  // functional equation with an independent right side
  worst = 0;
  for (const [a, b] of [[-0.5, 100], [-2.5, 40], [-0.2, 200], [0.2, 60], [0.45, 90], [-5.5, 10], [-30, 3]]) worst = Math.max(worst, rel(z(a, b), E.cmul(E.chi(a, b), E.zetaEta(1 - a, -b))));
  ok(worst < 1e-10, `ζ(s) = χ(s) ζ(1−s) with ζ(1−s) from the η-series, worst ${worst.toExponential(1)}`);
  let seam = 0; for (const t of [0.5, 3, 14.1, 40, 100, 220]) seam = Math.max(seam, rel(z(-1e-9, t), z(1e-9, t)));
  ok(seam < 1e-8, `no seam across Re s = 0, where the method changes: worst jump ${seam.toExponential(1)}`);
  const xs = [[0.3, 5], [0.7, -5]], x1 = E.xi(...xs[0]), x2 = E.xi(...xs[1]);
  ok(rel(x1, x2) < 1e-12 && Math.abs(E.xi(2)[0] - Math.PI / 6) < 1e-14, 'ξ(s) = ξ(1−s) and ξ(2) = π/6');
  const t0 = performance.now(); let acc = 0; for (let k = 0; k < 2000; k++) acc += E.zeta(-3 + 6 * Math.random(), 200 * Math.random())[0];
  ok(performance.now() - t0 < 1500 && isFinite(acc), `2000 evaluations with |Im s| < 200 take ${(performance.now() - t0).toFixed(0)} ms`);
}
{
  const G = E.lnGamma;
  ok(Math.abs(G(1, 0)[0]) < 1e-14 && Math.abs(G(0.5, 0)[0] - Math.log(Math.sqrt(Math.PI))) < 1e-14 && Math.abs(G(5, 0)[0] - Math.log(24)) < 1e-13, 'ln Γ(1) = 0, ln Γ(1/2) = ln √π, ln Γ(5) = ln 24');
  let bad = 0; for (const [a, b] of [[0.25, 3], [1.3, -40], [3, 100], [0.25, 125]]) { const d = E.csub(G(a + 1, b), G(a, b)), l = E.clog([a, b]); if (Math.abs(d[0] - l[0]) > 1e-11 || Math.abs(((d[1] - l[1]) / (2 * Math.PI)) - Math.round((d[1] - l[1]) / (2 * Math.PI))) > 1e-11) bad++; }
  ok(bad === 0, 'ln Γ(z+1) − ln Γ(z) = ln z at four points');
  const refl = E.csub(E.cadd(G(0.3, 2), G(0.7, -2)), [Math.log(Math.PI), 0]), sn = E.clog(E.csin([Math.PI * 0.3, Math.PI * 2]));
  ok(Math.abs(refl[0] + sn[0]) < 1e-12, 'the reflection formula holds for ln Γ at 0.3 + 2i');
}
{
  const asym = t => t / 2 * Math.log(t / (2 * Math.PI)) - t / 2 - Math.PI / 8 + 1 / (48 * t) + 7 / (5760 * t ** 3) + 31 / (80640 * t ** 5);
  ok(Math.abs(E.theta(100) - asym(100)) < 1e-11 && Math.abs(E.theta(250) - asym(250)) < 1e-11, 'θ(t) matches its asymptotic series at t = 100, 250');
  let cont = true; for (let t = 1; t < 60; t += 0.37) if (Math.abs(E.theta(t + 0.001) - E.theta(t)) > 0.01) cont = false;
  ok(cont, 'θ is continuous on 1 < t < 60 (no branch jumps)');
  ok(Math.abs(E.theta(17.8455995405)) < 1e-8, 'θ vanishes at 17.8455995405, the Gram point g₀');
  ok(Math.abs(E.gram(0) - 17.8455995405) < 1e-8 && Math.abs(E.gram(-1) - 9.6669080561) < 1e-8 && Math.abs(E.gram(1) - 23.1702827012) < 1e-8, 'Gram points g₋₁ = 9.66690806, g₀ = 17.84559954, g₁ = 23.17028270');
  let tw = true; for (let n = -1; n < 150; n += 7) if (Math.abs(E.theta(E.gram(n)) - n * Math.PI) > 1e-10) tw = false;
  ok(tw, 'θ(g_n) = nπ for n = −1 … 148');
  let first = null; for (let n = -1; n <= 140 && first === null; n++) if ((n % 2 ? -1 : 1) * E.hardyZ(E.gram(n)) <= 0) first = n;
  ok(first === 126, `Gram's law holds for n = −1 … 125 and first fails at n = ${first}`);
}
{
  const known = [14.134725141734693, 21.022039638771555, 25.010857580145688, 30.424876125859513, 32.935061587739189, 37.586178158825671, 40.918719012147495, 43.327073280914999, 48.005150881167159, 49.773832477672302];
  const t0 = performance.now(), zs = E.zeros(200), dt = performance.now() - t0;
  ok(known.every((k, i) => Math.abs(zs[i] - k) < 1e-9), 'the first ten zeros match the published values to 1e-9: worst ' + Math.max(...known.map((k, i) => Math.abs(zs[i] - k))).toExponential(1));
  ok(Math.abs(zs[99] - 236.524229665816205) < 1e-9, `the 100th zero is ${zs[99].toFixed(9)} (236.524229666)`);
  ok(zs.length === 200 && zs.every((v, i) => i === 0 || v - zs[i - 1] > 0.05), `200 zeros, strictly increasing, closest pair ${Math.min(...zs.slice(1).map((v, i) => v - zs[i])).toFixed(3)} apart; found in ${dt.toFixed(0)} ms`);
  ok(Math.abs(zs[199] - 396.3818542) < 1e-6, `the 200th zero is ${zs[199].toFixed(7)}`);
  ok(zs.every(z => Math.abs(E.hardyZ(z)) < 1e-8), 'Z vanishes at every zero (|Z| < 1e-8)');
  ok(zs.slice(0, 40).every(z => E.cabs(E.zeta(0.5, z)) < 1e-9), '|ζ(1/2 + iγ)| < 1e-9 at the first 40 zeros');
  ok(E.countN(100) === 29 && E.countN(236.6) === 100 && E.countN(14) === 0 && E.countN(14.2) === 1, 'N(14) = 0, N(14.2) = 1, N(100) = 29, N(236.6) = 100');
  let mx = 0; for (let T = 20; T <= 390; T += 2.5) mx = Math.max(mx, Math.abs(E.countN(T) - E.riemannN(T)));
  ok(mx < 1, `|N(T) − (θ(T)/π + 1)| stays below ${mx.toFixed(3)} for 20 ≤ T ≤ 390`);
  ok(Math.abs(E.riemannN(300) - E.smoothN(300)) < 0.02, 'θ(T)/π + 1 matches T/2π ln(T/2πe) + 7/8 at T = 300');
}
{
  let table = true;
  for (const t of [100, 200, 500]) { const ex = E.hardyZ(t), e = [0, 1, 2, 3].map(K => Math.abs(E.hardyZRS(t, K) - ex)); if (!(e[0] > e[1] && e[1] > e[2] && e[2] > e[3] * 0.5)) table = false; }
  ok(table, 'Riemann–Siegel: error falls as correction terms are added (K = 0, 1, 2) at t = 100, 200, 500');
  ok(Math.abs(E.hardyZRS(500, 3) - E.hardyZ(500)) < 1e-7 && Math.abs(E.hardyZRS(1000, 3) - E.hardyZ(1000)) < 1e-8, 'Riemann–Siegel with three corrections: error < 1e-7 at t = 500, < 1e-8 at t = 1000');
  let mx = 0; for (let t = 60; t < 400; t += 1.37) mx = Math.max(mx, Math.abs(E.hardyZRS(t, 2) - E.hardyZ(t)));
  ok(mx < 3e-4, `Riemann–Siegel (K = 2) within ${mx.toExponential(1)} of the full computation for 60 ≤ t ≤ 400`);
  const P = p => Math.cos(2 * Math.PI * (p * p - p - 1 / 16)) / Math.cos(2 * Math.PI * p), d = E.psiDerivs(0.3), h = 1e-4;
  ok(Math.abs(d[0] - P(0.3)) < 1e-13 && Math.abs(d[1] - (P(0.3 + h) - P(0.3 - h)) / (2 * h)) < 1e-6, 'C₀ is cos(2π(p²−p−1/16))/cos(2πp); its derivative matches a difference quotient');
  let ce = 0; for (let k = 0; k < 40; k++) { const p = k / 39, a = E.riemannSiegelC(p), b = E.riemannSiegelCExact(p); for (let j = 0; j < 4; j++) ce = Math.max(ce, Math.abs(a[j] - b[j])); }
  ok(ce < 1e-5 && Math.abs(E.riemannSiegelC(0.25)[0] - 0.5) < 1e-12, `Chebyshev table of C₀…C₃ within ${ce.toExponential(1)} of the exact jets`);
}
{
  const B = (n, a, b) => E.bernoulli(n)[0] === a && E.bernoulli(n)[1] === b;
  ok(B(0, 1n, 1n) && B(1, -1n, 2n) && B(2, 1n, 6n) && B(4, -1n, 30n) && B(6, 1n, 42n) && B(8, -1n, 30n) && B(10, 5n, 66n) && B(12, -691n, 2730n) && B(3, 0n, 1n), 'B₀ … B₁₂ are exact: 1, −1/2, 1/6, 0, −1/30, 0, 1/42, 0, −1/30, 0, 5/66, 0, −691/2730');
  ok(E.bernoulli(20)[0] === -174611n && E.bernoulli(20)[1] === 330n, 'B₂₀ = −174611/330');
  let tot = 0; for (let k = 1; k <= 8; k++) { const [a, b] = E.zetaEvenExact(k); tot = Math.max(tot, Math.abs(Number(a) / Number(b) * Math.PI ** (2 * k) - E.zeta(2 * k)[0]) / E.zeta(2 * k)[0]); }
  ok(tot < 1e-14, 'ζ(2k) = (a/b) π^2k from exact Bernoulli numbers, k = 1 … 8, matches ζ');
  ok(E.zetaEvenExact(1).join() === '1,6' && E.zetaEvenExact(2).join() === '1,90' && E.zetaEvenExact(3).join() === '1,945' && E.zetaEvenExact(4).join() === '1,9450', 'ζ(2) = π²/6, ζ(4) = π⁴/90, ζ(6) = π⁶/945, ζ(8) = π⁸/9450');
}
{
  ok(Math.abs(E.psi(10) - Math.log(2520)) < 1e-12 && Math.abs(E.psi(100) - 94.04531122935739) < 1e-9, 'ψ(10) = ln 2520 and ψ(100) = 94.0453112');
  const zs = E.zeros(200), err = K => { let s = 0, n = 0; for (let x = 10.5; x < 100; x += 1) { const d = E.psiExplicit(x, zs, K) - E.psi(x); s += d * d; n++; } return Math.sqrt(s / n); };
  const e0 = err(0), e20 = err(20), e200 = err(200);
  ok(e200 < e20 && e20 < e0, `explicit formula: rms error falls as zeros are added, ${e0.toFixed(2)} (none), ${e20.toFixed(2)} (20), ${e200.toFixed(2)} (200)`);
  ok(e200 < 1.2, 'with 200 zeros the rms error of ψ on 10 < x < 100 is under 1.2');
  ok(Math.abs(E.eulerProduct(2, 0, 20000)[0] - Math.PI ** 2 / 6) < 2e-5, 'the Euler product over primes ≤ 20000 is π²/6 within 2e-5');
  const w = E.walkSums(2, 0, 2000); ok(Math.abs(w[1999][0] - Math.PI ** 2 / 6) < 1 / 2000, 'the partial sums of Σ n⁻² approach π²/6 at rate 1/N');
  const ew = E.walkSums(0.5, zs[0], 3000, true), eta = E.eta(0.5, zs[0]);
  ok(E.cabs(E.csub(ew[2999], eta)) < 0.01 && E.cabs(eta) < 1e-9, 'at the first zero the alternating series settles to η = 0 (|S₃₀₀₀| error < 0.01)');
  const prod = N => { let p = 0.5; for (let k = 0; k < N; k++) p *= 1 + 2 / (0.25 + zs[k] ** 2); return p; };
  ok(Math.abs(prod(200) - Math.PI / 6) / (Math.PI / 6) < 0.02 && Math.abs(prod(200) - Math.PI / 6) < Math.abs(prod(10) - Math.PI / 6), `Hadamard product for ξ(2) over 200 zeros: ${prod(200).toFixed(6)} (π/6 = ${(Math.PI / 6).toFixed(6)})`);
  const gE = 0.5772156649015329, b = -gE / 2 - 1 + 0.5 * Math.log(4 * Math.PI); let zp = Math.PI * Math.exp(2 * b) / 2;
  for (let k = 0; k < 200; k++) { const q = 0.25 + zs[k] ** 2; zp *= (1 + 2 / q) * Math.exp(2 / q); }
  ok(Math.abs(zp - Math.PI ** 2 / 6) / (Math.PI ** 2 / 6) < 0.03 && Math.abs(b + 0.0230957) < 1e-6, `Hadamard product for ζ(2) over 200 zeros: ${zp.toFixed(5)}; b = ${b.toFixed(7)}`);
}
{
  const c0 = E.domainColor(1, 0), c1 = E.domainColor(0, 1), c2 = E.domainColor(-1, 0), c3 = E.domainColor(0, -1);
  ok(c0[0] > c0[1] && c0[0] > c0[2] && c1[1] > c1[2] && c2[1] > c2[0] && c3[2] > c3[1] - 1, 'domain colouring: +real is red, +imaginary yellow-green, −real cyan, −imaginary blue-violet');
  ok(E.domainColor(Infinity, 0).join() === '255,255,255', 'the pole is white');
  const dark = E.domainColor(1e-9, 0), light = E.domainColor(1e6, 0);
  ok(Math.max(...dark) < 80 && Math.min(...light) > 150, 'a zero is dark and a huge value is light');
  const rows = [...E.renderRows({ cx: 0.5, cy: 14.134725141734693, scale: 0.002, w: 8, h: 6, rows: 4 })];
  ok(rows.length === 2 && rows[0].data.length === 8 * 4 * 4 && rows[1].data.length === 8 * 2 * 4 && rows[0].data[3] === 255, 'renderRows yields RGBA bands that cover the tile');
  ok(Math.max(...rows[0].data.slice(0, 3)) < 120, 'the tile around the first zero is dark at its centre side');
}

// ---- page ------------------------------------------------------------------
section('page');
const html = readFileSync(path.join(HERE, 'index.html'), 'utf8');
const main = readFileSync(path.join(HERE, 'main.js'), 'utf8');
const css = readFileSync(path.join(HERE, 'style.css'), 'utf8');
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
ok(/@media \(pointer:coarse\)[^]*min-height:44px/.test(css) && /@media \(max-width:760px\)/.test(css), '44 px touch targets under (pointer:coarse), a stacked layout under 760 px');
ok(!/unsolved|is proven|was proven|has been proved|is open/i.test(html), 'the page never calls the hypothesis unsolved or proven');
{
  const st = html.slice(html.indexOf('id="rhStatus"'), html.indexOf('</aside>', html.indexOf('id="rhStatus"')));
  ok(/20 November 2026/.test(st) && /claymath\.org/.test(st) && /techcrunch\.com/.test(st) && /current status/.test(st) && !/%|expect/.test(st) && (st.match(/<p>/g) || []).length === 1, 'the status note is one neutral paragraph: the date, a link, a pointer to check status');
  const zmax = +/id="zT0" min="0" max="(\d+)"/.exec(html)[1], win = Math.max(...[...html.slice(html.indexOf('id="zWin"'), html.indexOf('id="zOpts"')).matchAll(/<button data-v="(\d+)"/g)].map(m => +m[1]));
  ok(zmax + win <= E.zeros(200)[199], `Hardy Z window (t0 max ${zmax} + ${win}) stays within the 200 precomputed zeros`);
  const cj = readFileSync(path.join(HERE, 'compute.js'), 'utf8');
  ok(/onerror = \(\) => \{[^]*E\.zeros\(zeroCounts[^]*inlineTile\(lastTile/.test(cj), 'a worker error resolves pending zero jobs inline and reruns the tile');
}
{
  const zs = E.zeros(200), need = ['14.13', '21.02', '25.01', '236.5242', '396.38', '0.5235988', '3·10<sup>12</sup>', '1.2020569'];
  const have = [zs[0].toFixed(2), zs[1].toFixed(2), zs[2].toFixed(2), zs[99].toFixed(4), zs[199].toFixed(2), (Math.PI / 6).toFixed(7)];
  ok(need.slice(0, 6).every((s, i) => s === have[i]) && need.slice(0, 6).every(s => html.includes(s)), 'numbers quoted in the text equal the computed ones: ' + have.join(', '));
  ok(need.slice(6, 7).every(s => html.includes(s)), 'cited numbers present: 3·10¹² (Platt and Trudgian)');
  ok(Math.abs(E.eta(1.0000001, 0)[0] - Math.LN2) < 1e-6, 'η(1) = ln 2 (the text says it is not zero)');
  ok(Math.abs(E.eta(0, 0)[0] - 0.5) < 1e-12, 'η(0) = 1/2, so ζ(0) = −1/2');
  ok(/Euler–Maclaurin summation with 14 Bernoulli terms/.test(html) && /const EM_M = 14/.test(readFileSync(path.join(HERE, 'engine.js'), 'utf8')), 'the text says 14 Bernoulli terms, the engine uses 14');
}
for (const f of ['engine.js', 'draw.js', 'compute.js', 'worker.js', 'main.js', 'saver.js', 'style.css', 'tests.mjs']) ok(readFileSync(path.join(HERE, f), 'utf8').length > 200, `${f} exists`);

// ---- boot and mathjax --------------------------------------------------------
const jreq = findReq('jsdom');
const texSeen = new Set([...html.matchAll(/data-tex="([^"]*)"/g)].map(m => m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"')));
section('boot');
if (!jreq) console.log('  skip jsdom not on NODE_PATH');
else {
  const { JSDOM } = jreq('jsdom');
  const dom = new JSDOM(html, { url: 'http://localhost/stella-nova/pages/riemann-zeta/index.html', pretendToBeVisual: true });
  const w = dom.window;
  let texts = 0, images = 0, puts = 0, errors = [], nonFinite = 0, calls = 0;
  const ctx = new Proxy({}, { get(t, k) {
    if (k === 'measureText') return s => ({ width: String(s).length * 6 });
    if (k === 'fillText') return () => { texts++; };
    if (k === 'drawImage') return () => { images++; };
    if (k === 'putImageData') return () => { puts++; };
    if (k in t) return t[k]; return (...a) => { calls++; if (a.some(v => typeof v === 'number' && !isFinite(v))) nonFinite++; }; }, set(t, k, v) { t[k] = v; return true; } });
  w.HTMLCanvasElement.prototype.getContext = () => ctx;
  w.Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300 });
  w.ResizeObserver = class { constructor(f) { this.f = f; } observe() { Promise.resolve().then(() => this.f([])); } disconnect() {} };
  w.MathJax = { tex2svgPromise: async tex => { texSeen.add(tex); const c = w.document.createElement('mjx-container'); c.innerHTML = '<svg></svg>'; return c; } };
  const raf = [];
  w.requestAnimationFrame = f => { raf.push(f); return raf.length; };
  w.cancelAnimationFrame = () => {};
  class ImageDataStub { constructor(d, wd, ht) { this.data = d; this.width = wd; this.height = ht; } }
  let jobs = { zeros: 0, tile: 0 };
  class StubWorker {
    constructor() { this.onmessage = null; }
    postMessage(m) {
      if (m.op === 'zeros') { jobs.zeros++; setTimeout(() => this.onmessage({ data: { id: m.id, zeros: E.zeros(m.count) } }), 5); }
      else if (m.op === 'tile') {
        jobs.tile++;
        setTimeout(() => {
          for (const stride of [4, 2]) { const wd = Math.ceil(m.w / stride), ht = Math.ceil(m.h / stride);
            for (const b of E.renderRows({ cx: m.cx, cy: m.cy, scale: m.scale, w: wd, h: ht, stride, rows: 30 })) this.onmessage({ data: { id: m.id, stride, y0: b.y0, y1: b.y1, w: wd, h: ht, data: b.data.buffer } }); }
          this.onmessage({ data: { id: m.id, done: true } });
        }, 5);
      }
    }
    terminate() {}
  }
  for (const [k, v] of Object.entries({ window: w, document: w.document, ResizeObserver: w.ResizeObserver, requestAnimationFrame: w.requestAnimationFrame, cancelAnimationFrame: w.cancelAnimationFrame, HTMLElement: w.HTMLElement, Event: w.Event, MouseEvent: w.MouseEvent, innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, ImageData: ImageDataStub, Worker: StubWorker }))
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  w.addEventListener('error', e => errors.push(e.message));
  try { await import('./main.js'); } catch (e) { errors.push(String(e.stack || e)); }
  const flush = (n = 20, step = 16) => { let now = performance.now(); for (let k = 0; k < n && raf.length; k++) { const f = raf.shift(); try { f(now += step); } catch (e) { errors.push('raf: ' + e.stack); } } };
  await new Promise(res => setTimeout(res, 800));
  flush(200);
  ok(!errors.length, 'main.js boots' + (errors.length ? ': ' + errors.join('; ') : ''));
  const doc = w.document;
  ok(jobs.zeros === 1 && jobs.tile >= 1, `the worker was asked for the zeros (${jobs.zeros}) and for map tiles (${jobs.tile})`);
  ok(images > 0 && puts > 0 && texts > 50, `map bands arrived and were drawn (${puts} putImageData, ${images} drawImage, ${texts} fillText)`);
  ok(doc.getElementById('hadEqs').children.length === 3 && doc.getElementById('bernTbl').children.length === 12, 'the Hadamard equations (3) and the Bernoulli table (12 cells) were built');
  const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const ptr = (id, type, x, y, pid) => { const e = new w.Event(type, { bubbles: true }); e.clientX = x; e.clientY = y; if (pid) e.pointerId = pid; doc.getElementById(id).dispatchEvent(e); };
  try {
    for (const b of doc.querySelectorAll('#mapPreset button, #mapOpts button, #walkMode button, #realRange button, #curveMode button, #zWin button, #zOpts button, #psiMode button')) { click(b); flush(30); }
    for (const id of ['mapIn', 'mapOut', 'walkZero', 'curveHalf']) { click(doc.getElementById(id)); flush(30); }
    for (const inp of doc.querySelectorAll('input[type=range]')) for (const f of [0, 1, 0.5]) { inp.value = String(+inp.min + (+inp.max - +inp.min) * f); inp.dispatchEvent(new w.Event('input', { bubbles: true })); }
    { const inp = doc.getElementById('curveSigma'); inp.value = '1'; inp.dispatchEvent(new w.Event('input', { bubbles: true })); const m = doc.querySelector('#curveMode button[data-v=grid]'); click(m); const rr = doc.querySelector('#realRange button[data-v="2"]'); click(rr); ptr('realCv', 'pointerdown', 4, 100); }
    flush(100);
    for (const id of ['mapCv', 'walkCv', 'realCv', 'symCv', 'curveCv', 'zCv', 'countCv', 'psiCv']) { ptr(id, 'pointerdown', 100, 100, 1); ptr(id, 'pointermove', 140, 120, 1); ptr(id, 'pointerup', 140, 120, 1); flush(20); }
    ptr('mapCv', 'pointerdown', 150, 150, 1); ptr('mapCv', 'pointerdown', 250, 150, 2); ptr('mapCv', 'pointermove', 120, 150, 1); ptr('mapCv', 'pointermove', 280, 150, 2); ptr('mapCv', 'pointerup', 120, 150, 1); ptr('mapCv', 'pointerup', 280, 150, 2);
    doc.getElementById('mapCv').dispatchEvent(Object.assign(new w.Event('wheel', { bubbles: true, cancelable: true }), { deltaY: -240, clientX: 200, clientY: 150 }));
    doc.getElementById('mapCv').dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true, clientX: 200, clientY: 150 }));
    ptr('mapCv', 'pointerdown', 200, 100, 1); ptr('mapCv', 'pointerup', 200, 100, 1);
    for (const id of ['walkPlay', 'curvePlay', 'psiPlay']) { click(doc.getElementById(id)); }
    for (let k = 0; k < 80; k++) flush(10, 150);
    await new Promise(res => setTimeout(res, 250));
    flush(100);
    ok(!errors.length, 'every button, slider, drag, pinch, wheel and Play runs' + (errors.length ? ': ' + errors.join('; ') : ''));
    const g = id => doc.getElementById(id).dataset.tex || '';
    ok(/\\zeta\(s\)/.test(g('mapTex')) && /S_N|P_N/.test(g('walkTex')) && /\\zeta\(x\)/.test(g('realTex')) && /\\xi\(s\)/.test(g('symTex3')) && /min/.test(g('curveTex')) && /zeros in view/.test(g('zTex')) && /S\(T\)/.test(g('countTex')) && /hat/.test(g('psiTex')), 'every readout holds TeX for its view');
    ok(nonFinite === 0 && calls > 5000, `no canvas call received NaN or Infinity (${calls} calls)`);
    ok(!/=\s*;|;\s*=/.test(g('symTex2').replace(/\\;/g, '')), 'the symmetry readout has no stray semicolons (TeX spacing keeps its backslash)');
    ok(/\\chi\(s\)/.test(g('symTex2')), 'the symmetry readout compares ζ(s) with χ(s)ζ(1−s)');
  } catch (e) { ok(false, 'controls: ' + e.stack); }
  try {
    const labels = [], res = w.snSaver.enter({ seed: 7, calm: 0.5, label: l => labels.push(l) });
    ok(res && res.canvas && doc.getElementById('rzSaver') === res.canvas && res.warmupMs > 0, 'saver enter returns its canvas, in the document');
    const t0 = performance.now(); let k = 0;
    for (; k < 1600 && raf.length; k++) { const f = raf.shift(); f(t0 + k * 100); }
    const shots = labels.filter(Boolean), kinds = new Set(shots.map(l => l.title)), d = w.snSaver.debug();
    ok(shots.length >= 12 && kinds.size >= 6 && d, `saver cut ${shots.length} shots, ${kinds.size} kinds (${d && d.order})`);
    ok(shots.every(l => l.title && l.sub && Array.isArray(l.tex) && l.tex.length && l.tex.every(t => typeof t === 'string' && !/function|=>|import /.test(t))), 'every plate label has a title, a sub line and TeX only');
    ok(errors.length === 0, 'the saver frames run without error' + (errors.length ? ': ' + errors.join('; ') : ''));
    for (const l of labels) if (l && l.tex) l.tex.forEach(t => texSeen.add(t));
    const first = shots.map(l => l.title).join('|'); w.snSaver.exit();
    ok(!doc.getElementById('rzSaver') && labels[labels.length - 1] === null, 'saver exit removes its canvas and clears the label');
    const l2 = []; w.snSaver.enter({ seed: 99, label: l => l2.push(l) }); for (let j = 0; j < 400 && raf.length; j++) raf.shift()(t0 + 2e6 + j * 100); w.snSaver.exit();
    ok(l2.filter(Boolean).map(l => l.title).join('|') !== first.split('|').slice(0, l2.filter(Boolean).length).join('|'), 'a different seed gives a different shot order');
  } catch (e) { ok(false, 'saver: ' + e.stack); }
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
  for (const t of texSeen) { try { const node = mdoc.convert(t, { display: true }); const s = mdoc.adaptor.outerHTML(node); if (/data-mjx-error|merror|fill="red"/.test(s)) throw new Error('error node'); } catch (e) { bad.push(t.slice(0, 70) + ' -> ' + e.message); } }
  ok(!bad.length && texSeen.size > 50, `${texSeen.size} TeX strings (static and generated) typeset with MathJax 3.2.2` + (bad.length ? ':\n       ' + bad.join('\n       ') : ''));
}

section('minor QA fixes');
{
  let mx = 0; for (let T = 14; T <= 396.3; T += 0.05) mx = Math.max(mx, Math.abs(E.countN(T) - E.riemannN(T)));
  const pg = readFileSync(new URL('./index.html', import.meta.url), 'utf8'), sv = readFileSync(new URL('./saver.js', import.meta.url), 'utf8'), css = readFileSync(new URL('./style.css', import.meta.url), 'utf8');
  ok(mx < 1.01 && /below about 1\.01/.test(pg) && !/within ±1 over/.test(pg), `|S(T)| max ${mx.toFixed(4)} on 14..396.3 is under 1.01 and the page states that bound`);
  const m = /zeros: E\.zeros\((\d+)\)/.exec(sv), zmax = 8 + 120 + 9 * 12 + 40;
  ok(m && E.zeros(+m[1]).at(-1) >= zmax, `saver loads ${m && m[1]} zeros, reaching ${m && E.zeros(+m[1]).at(-1).toFixed(1)}, window top ${zmax}`);
  ok(/removable/.test(pg) && /2πik|2π<i>ik<\/i>/.test(pg), 'the eta paragraph says the other zeros of 1 − 2^(1−s) are removable');
  ok(/pointer:coarse[^}]*min-width:44px/.test(css.replace(/\n/g, '')), 'coarse-pointer buttons get min-width 44px');
  ok(!/>refining</.test(pg) && /id="mapBusy"/.test(pg), 'the map busy cue is a progress line, not a text badge');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
