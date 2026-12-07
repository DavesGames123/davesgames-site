// ============================================================================
//  BLAST SCALING  ·  tests.mjs
// ----------------------------------------------------------------------------
//  node stella-nova/pages/blast-scaling/tests.mjs   (exit 1 on any failure)
//  Groups: exponents, formula, Taylor data, fit, numbers quoted on the page,
//  page files (head order, [hidden] rule, ids bound by main.js).
//  grep -n "section(" tests.mjs   to list the groups
// ============================================================================
import * as P from './physics.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const HERE = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, rel) => Math.abs(a - b) <= rel * Math.abs(b);
const section = s => console.log('\n' + s);

section('exponents');
const sol = P.solveExponents();
ok(P.fracStr(sol.a) === '1/5' && P.fracStr(sol.b) === '-1/5' && P.fracStr(sol.c) === '2/5', `solver gives a=${P.fracStr(sol.a)} b=${P.fracStr(sol.b)} c=${P.fracStr(sol.c)}`);
ok(P.unitsCancel(4, -4, 8), 'units cancel at (1/5, -1/5, 2/5) in twentieths');
ok(!P.unitsCancel(4, -4, 7) && !P.unitsCancel(5, -4, 8) && !P.unitsCancel(0, 0, 0), 'near misses and zero do not cancel');
ok(JSON.stringify(P.residual(0, 0, 0)) === '[0,-20,0]', 'residual at 0,0,0 is a missing length (L: -1)');
let locks = 0;
for (let a = -20; a <= 20; a++) for (let b = -20; b <= 20; b++) for (let c = -20; c <= 20; c++) if (P.unitsCancel(a, b, c)) locks++;
ok(locks === 1, 'exactly one grid point of the sliders locks');
// scaling check: E^a rho^b t^c has units of length
{ const E = 3, rho = 0.7, t = 5; ok(near(P.blastRadius(E, rho, t), Math.pow(E, .2) * Math.pow(rho, -.2) * Math.pow(t, .4), 1e-12), 'blastRadius equals E^(1/5) rho^(-1/5) t^(2/5)'); }

section('formula');
ok(near(P.blastEnergy(1, 1, 1), 1, 1e-12), 'E = rho R^5 / t^2 for unit inputs');
ok(near(P.blastEnergy(2, 3, 5), 2 * 243 / 25, 1e-12), 'E(2,3,5) = 2*243/25');
{ const E = 7.3e13, rho = 1.25, t = 0.02; const R = P.blastRadius(E, rho, t, 1.033); ok(near(P.blastEnergy(rho, R, t, 1.033), E, 1e-9), 'blastEnergy inverts blastRadius, S = 1.033'); }
ok(near(P.blastEnergy(1, 1, 1, 1.033), Math.pow(1.033, -5), 1e-12), 'S enters as S^-5');
ok(near(P.blastRadius(32, 1, 1), 2, 1e-12), 'R(E=32) = 2 (fifth root)');
ok(near(P.blastRadius(1, 1, 32) / P.blastRadius(1, 1, 1), 4, 1e-12), 'doubling t five times multiplies R by 4 (t^(2/5))');
ok(near(P.shockSpeed(100, 0.02), 2000, 1e-12), 'shock speed 0.4 R / t');

section('Taylor data');
ok(P.TAYLOR_TABLE.length === 25, 'Table 1 has 25 rows');
ok(P.TAYLOR_TABLE.every((r, i, a) => i === 0 || (r[0] > a[i - 1][0] && r[1] > a[i - 1][1])), 'rows rise in t and in R');
ok(P.TAYLOR_TABLE[0][0] === 0.10 && P.TAYLOR_TABLE[0][1] === 11.1 && P.TAYLOR_TABLE[24][0] === 62 && P.TAYLOR_TABLE[24][1] === 185, 'first row 0.10 ms, 11.1 m; last row 62 ms, 185 m');
// the log columns of the scan: row 15 ms -> log10 R(cm)=4.027, row 1.08 ms -> 3.590
ok(near(Math.log10(106.5 * 100), 4.027, 1e-3) && near(Math.log10(38.9 * 100), 3.590, 1e-3), 'log10 R(cm) matches the scanned log column (4.027, 3.590)');

section('fit');
const pts = P.points();
const fit = P.fitLine(pts);
ok(fit.c > 11.7 && fit.c < 12.1, `fitted line constant c = ${fit.c.toFixed(3)} (Taylor: 11.915)`);
ok(near(fit.r5t2_cgs, P.TAYLOR_R5T2_CGS, 0.06), `R^5/t^2 from the fit = ${fit.r5t2_cgs.toExponential(3)} cgs (Taylor 6.67e23)`);
ok(fit.rms < 0.1, `rms scatter about the 45 degree line = ${fit.rms.toFixed(3)} (in 5/2 log R)`);
const sl = P.freeSlope(pts);
ok(sl > 0.37 && sl < 0.43, `free log-log slope = ${sl.toFixed(3)} (theory 0.4)`);
ok(near(Math.pow(10, 2 * P.TAYLOR_LINE_C), 6.7e23, 0.01), 'Taylor eq (1): 10^(2*11.915) = 6.7e23 (his eq 2 is 6.67e23)');
const bl = P.bestLog10E(pts);
ok(P.rmsLogR(pts, bl) < P.rmsLogR(pts, bl + 0.2) && P.rmsLogR(pts, bl) < P.rmsLogR(pts, bl - 0.2), 'best log10 E minimises the miss');
ok(P.rmsLogR(pts, bl) < 0.04, `best rms miss in log10 R = ${P.rmsLogR(pts, bl).toFixed(4)}`);
ok(bl > 13.7 && bl < 14.1, `best E with S = 1: 10^${bl.toFixed(2)} J`);

section('numbers quoted on the page');
{ // Taylor constants
  const E_erg = P.K_TAYLOR * P.TAYLOR_RHO_CGS * P.TAYLOR_R5T2_CGS;
  ok(near(E_erg, 7.14e20, 0.01), `K rho R^5/t^2 = ${E_erg.toExponential(3)} erg (Table 3: 7.14e20)`);
  ok(near(E_erg / 4.25e16, 16800, 0.01), `divided by 4.25e16 erg/ton: ${(E_erg / 4.25e16).toFixed(0)} tons (16,800)`);
  ok(near(Math.pow(P.K_TAYLOR, -0.2), 1.0315, 1e-3), `S = K^(-1/5) = ${Math.pow(P.K_TAYLOR, -0.2).toFixed(4)}, about 1.03`);
  ok(near(P.S_AIR, 1.033, 1e-9) && near(Math.pow(P.S_AIR, -5), 0.850, 5e-3), `S^-5 = ${Math.pow(P.S_AIR, -5).toFixed(3)} (the page says about 0.85)`);
  ok(near(Math.pow(P.S_AIR, 5), 1.177, 0.003), `S^5 = ${Math.pow(P.S_AIR, 5).toFixed(3)} (page: 1.17, about 15 percent)`);
  ok(near(1.0 - Math.pow(P.S_AIR, -5), 0.15, 0.02), 'S=1 overstates E by 15 percent of the S-corrected value (1 - S^-5)');
  ok(near(P.fitLine(P.points()).r5t2_cgs / 6.67e23, 0.963, 0.01), 'fit within 4 percent of Taylor 6.67e23');
  const Eq = P.blastEnergy(1.25, 106.5, 0.015);
  ok(near(Eq, 7.6e13, 0.01), `15 ms row: rho R^5/t^2 = ${Eq.toExponential(3)} J (page: 7.6e13)`);
  ok(near(P.toKilotons(Eq * Math.pow(P.S_AIR, -5)), 15.4, 0.02), `15 ms row with S: ${P.toKilotons(Eq * Math.pow(P.S_AIR, -5)).toFixed(2)} kt TNT (page: about 15)`);
  const v = P.shockSpeed(185, 0.062);
  ok(near(v, 1194, 0.01) && near(P.mach(185, 0.062, 343), 3.48, 0.01), `last row: shock speed ${v.toFixed(0)} m/s, Mach ${P.mach(185, 0.062, 343).toFixed(2)}`);
  ok(near(P.shockSpeed(11.1, 1e-4), 4.44e4, 0.01), 'first row: shock speed 44 km/s');
}
{ // presets
  const L = P.PRESETS.laser, S = P.PRESETS.snr, T = P.PRESETS.taylor;
  const eL = P.blastEnergy(L.rho, L.R, L.t), eS = P.blastEnergy(S.rho, S.R, S.t);
  ok(near(eL, 0.0907, 0.01), `laser spark E = ${eL.toFixed(4)} J (page: about 0.09 J)`);
  ok(near(P.mach(L.R, L.t, L.c0), 4.2, 0.02), `laser spark Mach ${P.mach(L.R, L.t, L.c0).toFixed(2)} (page: 4)`);
  ok(near(eS, 1.27e44, 0.02), `supernova remnant E = ${eS.toExponential(3)} J (page: 1.3e44)`);
  ok(near(eS * 1e7, 1.27e51, 0.02), 'that is 1.3e51 erg (the page says about 10^51 erg)');
  ok(near(P.shockSpeed(S.R, S.t), 1.9e6, 0.02), `SNR shock speed ${P.shockSpeed(S.R, S.t).toExponential(2)} m/s (page: 1900 km/s)`);
  ok(near(S.R / 3.0857e16, 4.86, 0.01), 'SNR radius 1.5e17 m = 4.9 parsec');
  ok(near(S.t / 3.15576e7, 1000, 0.001), 'SNR time 3.156e10 s = 1000 years');
  ok(T.R === 106.5 && T.t === 0.015, 'taylor preset is the 15 ms row');
  const R2 = P.blastRadius(eS * Math.pow(P.S_AIR, -5), S.rho, S.t, P.S_AIR);
  ok(near(R2, S.R, 1e-9), 'S round trip on the supernova preset');
}
ok(P.parseNum('1.5e17') === 1.5e17 && Number.isNaN(P.parseNum('abc')), 'parseNum: e-notation ok, text is NaN');
ok(near(P.frontRadius(0.5) / P.frontRadius(1), Math.pow(0.5, 0.4), 1e-12), 'frontRadius t^(2/5)');

section('page files');
const html = readFileSync(path.join(HERE, 'index.html'), 'utf8');
const css = readFileSync(path.join(HERE, 'style.css'), 'utf8');
const js = readFileSync(path.join(HERE, 'main.js'), 'utf8');
const iG = html.indexOf('gpu-guard.js'), iW = html.indexOf('wishlist.js'), iS = html.indexOf('stats-beacon.js'), iV = html.indexOf('name="viewport"');
ok(iG > 0 && iG < iW && iW < iS && iS < iV, 'head order: gpu-guard, wishlist, stats-beacon, viewport');
ok(/<script src="\.\.\/\.\.\/lib\/gpu-guard\.js"><\/script>/.test(html.slice(0, 600)) , 'gpu-guard first in head');
ok(/viewport-fit=cover/.test(html) && /name="description"/.test(html), 'viewport-fit=cover and a meta description');
ok(css.includes('[hidden]{display:none!important}'), 'style.css has the [hidden] rule exactly');
ok(html.indexOf('style.css') < html.indexOf('sci.css'), 'sci.css loads after style.css');
ok(html.includes("window!==window.top)document.documentElement.classList.add('in-frame')"), 'in-frame script present');
ok(!/body\s*\{[^}]*overflow-x/.test(css) && /html\s*\{[^}]*overflow-x:hidden/.test(css), 'overflow-x on html only');
ok(!/Playfair|Cormorant|JetBrains|katex/i.test(html + css + js), 'no banned fonts or KaTeX');
ok(/#0a0c12/i.test(css), 'background #0a0c12');
{ const ids = [...js.matchAll(/\$\('([A-Za-z0-9_-]+)'\)/g)].map(m => m[1]); const missing = [...new Set(ids)].filter(i => !html.includes(`id="${i}"`));
  ok(missing.length === 0, 'every $(id) in main.js exists in index.html' + (missing.length ? ': ' + missing.join(',') : '')); }
{ const text = html.replace(/<[^>]+>/g, ' ');
  ok(text.includes('16,800'), 'page quotes 16,800 tons');
  ok(text.includes('1.033') && text.includes('0.856'), 'page quotes S = 1.033 and K = 0.856');
  ok(text.includes('6.67') , 'page quotes 6.67e23');
  ok(!/crater|casualt|fallout|mushroom|blast radius of|damage/i.test(text), 'no damage, casualty, fallout or mushroom wording'); }
for (const m of html.matchAll(/href="(https?:[^"]+)"/g)) { /* links are listed for the report */ }
ok([...html.matchAll(/href="https?:[^"]+"/g)].length >= 6, 'at least 6 source links');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
