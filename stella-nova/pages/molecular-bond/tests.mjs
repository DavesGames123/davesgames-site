// ============================================================================
//  tests.mjs · node checks of the Molecular Bond model (physics.js)
// ----------------------------------------------------------------------------
//  Run:  node stella-nova/pages/molecular-bond/tests.mjs
//  No DOM and no GPU. Each check compares the model to a closed-form value
//  or a measured constant.
//
//      orbitals ........ normalised; CPU and WGSL constants identical
//      overlap ......... Monte Carlo S against the analytic 1s overlap
//      presets ......... every bond preset has S > 0, the antibond S < 0
//      H2+ LCAO ........ minimum at 2.49 a0, De 0.065 Ha
//      measured pairs .. the Morse minimum sits at Re with depth De
//      sampler ......... <r> and <cos^2> of each orbital match theory
// ============================================================================
import { readFileSync } from 'node:fs';
import { EL, ORBS, PRESETS, PAIRS, layoutAtoms, overlapS, overlapRaw, pairOverlap, bondSign, eB1s, pairEnergy, sampleMO } from './physics.js';

let pass = 0, fail = 0;
const ok = (cond, name, info = '') => { if (cond) pass++; else fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); };
const at = (x, ot, el, ph = 1) => ({ x, y: 0, z: 0, ot, el, ph });
function seeded(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s + 0.5) / 4294967296; }; }

// ── orbitals ───────────────────────────────────────────────────────────────
for (const o of ORBS) {
  const n = overlapRaw(at(0, o.id, 6), at(0, o.id, 6));
  ok(Math.abs(n - 1) < 0.03, `orbital ${o.name}: ∫|φ|² dV = 1`, n.toFixed(3));
}
{
  const nums = src => (src.match(/\d*\.\d+/g) || []).map(Number).filter(v => v > 0 && v < 1).join(' ');
  const js = readFileSync(new URL('./physics.js', import.meta.url), 'utf8');
  const wg = readFileSync(new URL('./shaders/compute.wgsl', import.meta.url), 'utf8');
  const jsBody = js.slice(js.indexOf('export function evalAtom'), js.indexOf('export function evalAtomZ'));
  const wgBody = wg.slice(wg.indexOf('fn eo('), wg.indexOf('// Heat colour'));
  ok(nums(jsBody) === nums(wgBody), 'orbital constants: evalAtom (physics.js) = eo() (compute.wgsl)', nums(jsBody));
}

// ── overlap ────────────────────────────────────────────────────────────────
for (const R of [0.5, 1, 2, 3, 5]) {
  const S = overlapRaw(at(0, 0, 0), at(R, 0, 0));
  ok(Math.abs(S - overlapS(R)) < 0.01, `overlap: H 1s at R = ${R} matches e^-R(1 + R + R²/3)`, `${S.toFixed(4)} vs ${overlapS(R).toFixed(4)}`);
}
ok(Math.abs(overlapRaw(at(0, 0, 0), { x: 0, y: 0, z: 0, ot: 3, el: 0 })) < 0.02, 'overlap: 1s and 2pπ on one centre are orthogonal');
ok(bondSign(at(-1, 2, 6), at(1, 3, 6)) === 0, 'overlap: pσ against pπ on a σ axis is nonbonding');

// ── presets ────────────────────────────────────────────────────────────────
for (const [k, P] of Object.entries(PRESETS)) {
  const A = layoutAtoms(P.atoms.map(a => ({ ...a })), P.mode, P.spread);
  const S = pairOverlap(A[0], A[1]);
  if (k === 'anti') ok(S < -0.1, `preset ${k}: antibonding, S < 0`, S.toFixed(3));
  else ok(S > 0.1, `preset ${k}: atoms 1 and 2 bond, S > 0`, S.toFixed(3));
}
// The pσ trap that 0138c0e5 had: equal phases on two facing 2pσ lobes cancel.
ok(pairOverlap(at(-1, 2, 6), at(1, 2, 6)) < 0, 'overlap: two 2pσ with equal phases along x antibond (lobes of opposite sign face)');

// ── H2+ LCAO ───────────────────────────────────────────────────────────────
{
  let best = [0, 1e9];
  for (let R = 0.5; R < 6; R += 0.001) { const E = eB1s(R, 1); if (E < best[1]) best = [R, E]; }
  ok(Math.abs(best[0] - 2.493) < 0.01 && Math.abs(-0.5 - best[1] - 0.0648) < 0.001, 'H2+ LCAO: minimum at 2.49 a0, De = 0.0648 Ha', `R ${best[0].toFixed(3)}, De ${(-0.5 - best[1]).toFixed(4)}`);
  const h = [at(-1, 0, 0), at(1, 0, 0)];
  ok(Math.abs(pairEnergy(40, h[0], h[1])) < 1e-6, 'H2+ LCAO: binding energy is 0 far apart');
  ok(pairEnergy(2.493, h[0], h[1], -1) > 0 && pairEnergy(1.5, h[0], h[1], -1) > pairEnergy(3, h[0], h[1], -1), 'H2+ LCAO: E- is repulsive');
}

// ── measured pairs ─────────────────────────────────────────────────────────
for (const [key, m] of Object.entries(PAIRS)) {
  const [sa, sb] = key.split('-'), A = at(0, 0, EL.findIndex(e => e.s === sa)), B = at(2, 0, EL.findIndex(e => e.s === sb));
  let best = [0, 1e9];
  for (let R = 0.5; R < 8; R += 0.001) { const E = pairEnergy(R, A, B, 1); if (E < best[1]) best = [R, E]; }
  ok(Math.abs(best[0] - m.Re) < 0.002 && Math.abs(-best[1] - m.De) < 1e-4, `Morse ${m.name}: minimum at Re = ${m.Re} a0, depth De = ${m.De} Ha`, `${best[0].toFixed(3)}, ${(-best[1]).toFixed(4)}`);
}

// ── sampler ────────────────────────────────────────────────────────────────
// Hydrogen <r> = (3n² - l(l+1)) / 2Z. <cos²θ> about the σ axis: 1/3 for s,
// 3/5 for pσ, 11/21 for dσ (3x² - r²).
const want = { '1s': [1.5, 1 / 3], '2s': [6, 1 / 3], '2pσ': [5, 0.6], '3s': [13.5, 1 / 3], '3pσ': [12.5, 0.6], '3dσ': [10.5, 11 / 21] };
for (const o of ORBS) {
  if (!want[o.name]) continue;
  const r = sampleMO([{ x: 0, y: 0, z: 0, ot: o.id, ph: 1, el: 0 }], 60000, 1, seeded(7));
  let c2 = 0, rs = 0, n = 0;
  for (let i = 1; i < r.count; i++) {
    const x = r.positions[i * 4] * o.n, y = r.positions[i * 4 + 1] * o.n, z = r.positions[i * 4 + 2] * o.n, r2 = x * x + y * y + z * z;
    if (r2 > 0) { c2 += x * x / r2; rs += Math.sqrt(r2); n++; }
  }
  const [wr, wc] = want[o.name];
  ok(Math.abs(rs / n - wr) / wr < 0.03 && Math.abs(c2 / n - wc) < 0.02, `sampler ${o.name}: <r> = ${wr}, <cos²θ> = ${wc.toFixed(3)}`, `${(rs / n).toFixed(3)}, ${(c2 / n).toFixed(3)}, ${r.count - 1} points`);
}
{
  // a bond piles density between the nuclei, an antibond empties it
  const mid = P => {
    const A = layoutAtoms(PRESETS[P].atoms.map(a => ({ ...a })), 'line', PRESETS[P].spread);
    const r = sampleMO(A, 40000, 1, seeded(11)); let m = 0;
    for (let i = 2; i < r.count; i++) if (Math.abs(r.positions[i * 4]) < 0.2) m++;
    return m / (r.count - 2);
  };
  const b = mid('h2'), a = mid('anti');
  ok(b > 2 * a, 'sampler: H2+ bond has more density at the midplane than the antibond', `${b.toFixed(3)} vs ${a.toFixed(3)}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
