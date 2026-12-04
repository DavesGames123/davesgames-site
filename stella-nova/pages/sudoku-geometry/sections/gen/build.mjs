// Generator for sections/gurth-puzzles.js and .html. Run from anywhere (paths come from import.meta.url):
//   node build.mjs    (writes data.json next to this file; uses engine.js and gen.mjs)
//   node mkhtml.mjs   (reads data.json and module.tpl.js; writes ../gurth-puzzles.html and ../gurth-puzzles.js)
// No node_modules needed (node built-ins only).
import * as E from '../../engine.js';
import { singles, gurthData, ringData, rcData, rc, mset, mkSigma } from './gen.mjs';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const HERE = fileURLToPath(new URL('.', import.meta.url));
const str = g => g.join('');
const rcT = i => `(${Math.floor(i/9)+1},${i%9+1})`;
const PC = ['m1', 'm2', 'm4', 'm6'];
const cyc = (fixed, pairs) => pairs.map((p, k) => `\\class{${PC[k]}}{(${p[0]}\\,${p[1]})}`).join('') + `\\,\\class{m5}{(${fixed})}`;
const box5 = [30, 31, 32, 39, 40, 41, 48, 49, 50];
const P = {};
function gurthEntry(id, seed, target, mirror, title) {
  const a = gurthData(id, seed, target, 1, mirror);
  const [fixed, pairs] = target;
  const sigma = mkSigma(fixed, pairs);
  const centre = 40;
  const T = cyc(fixed, pairs);
  // example given pair
  const gp = [...Array(40).keys()].filter(i => a.Q[i]).sort((x, y) => x - y)[3];
  const ex = `P${rcT(gp)}=${a.Q[gp]}\\ \\Rightarrow\\ P${rcT(80 - gp)}=\\sigma(${a.Q[gp]})=${sigma[a.Q[gp]]}`;
  const chain = [[40, a.fixed, "c", -1], ...a.w.order.map(([c, d, k, s]) => [c, d, k, s ?? -1])];
  const steps = [];
  steps.push({ text: `The clues, coloured by the pair of the digit. σ pairs ${pairs.map(p => p.join(' with ')).join(', ')} and fixes ${fixed}. The ${a.Q.filter(Boolean).length} clues are half-turn symmetric under σ, and the centre is blank.`, tex: `\\sigma=${T}`, hl: [] });
  steps.push({ text: `One mirror pair of clues: r${Math.floor(gp / 9) + 1}c${gp % 9 + 1} holds ${a.Q[gp]}, so its half-turn partner r${Math.floor((80 - gp) / 9) + 1}c${(80 - gp) % 9 + 1} holds ${sigma[a.Q[gp]]}, the partner of ${a.Q[gp]} in σ. The same holds for every clue.`, tex: `P(\\rho c)=\\sigma(P(c)),\\qquad ${ex}`, hl: [{ k: 'm6', label: 'one mirror pair of clues', cells: [gp, 80 - gp] }] });
  steps.push({ text: `Box 5: the digit ${fixed} is the only digit σ fixes, so it sits in the centre. Its cell c in box 5 and ρ(c) both hold ${fixed} and both lie in box 5, so ρ(c) = c.`, tex: `\\sigma(${fixed})=${fixed}\\ \\Rightarrow\\ \\rho(c)=c\\ \\Rightarrow\\ \\class{m5}{x(5,5)=${fixed}}`, hl: [{ k: 'm5', label: 'centre cell r5c5', cells: [40] }], put: [[40, fixed]] });
  return { a, sigma, T, chain, steps, gp, fixed, pairs };
}
// Group A
for (const [id, seed, target, title] of [
  ['A1', 100, [5, [[1, 9], [2, 8], [3, 7], [4, 6]]]],
  ['A2', 200, [2, [[1, 8], [3, 6], [4, 9], [5, 7]]]],
]) {
  const g = gurthEntry(id, seed, target, true);
  const mir = g.chain.filter(c => c[2] === 'm');
  const first = mir[0];
  const chainPuts = g.chain.filter(c => c[0] !== 40).map(c => [c[0], c[1]]);
  const nS = g.chain.filter(c => c[2] === 's').length, nM = mir.length;
  g.steps.push({ text: `Mirror rule in use. Each time ordinary logic places a digit, its half-turn partner is filled at once with the σ-partner digit. First case: r${Math.floor(first[3] / 9) + 1}c${first[3] % 9 + 1} = ${g.a.sol[first[3]]} gives r${Math.floor(first[0] / 9) + 1}c${first[0] % 9 + 1} = ${first[1]}. With the centre, singles and the mirror rule fill the other ${chainPuts.length} blank cells (${nS} by singles, ${nM} by the mirror rule).`, tex: `x(\\rho c)=\\sigma(x(c)):\\quad x${rcT(first[3])}=${g.a.sol[first[3]]}\\ \\Rightarrow\\ x${rcT(first[0])}=\\sigma(${g.a.sol[first[3]]})=${first[1]}`, hl: [{ k: 'm6', label: 'first mirror pair', cells: [first[3], first[0]] }], put: chainPuts });
  P[id] = { id, kind: 'gurth', puzzle: str(g.a.Q), solution: str(g.a.sol), sigma: g.sigma.slice(1), fixed: g.fixed, centre: 40, steps: g.steps, chain: g.chain, stats: { seed: g.a.seed, stallEmptiesNoCentre: g.a.base, emptiesWithCentreAndMirror: g.a.w.empties } };
}
// B3 Gurth (stepper w/o mirror: singles after centre)
{
  const g = gurthEntry('B3', 300, [7, [[1, 4], [2, 9], [3, 5], [6, 8]]], false);
  const rest = g.a.w.order.map(c => [c[0], c[1]]).filter(c => c[0] !== 40);
  g.steps.push({ text: `With the centre known, plain singles (no symmetry) solve the remaining ${rest.length} cells. Without the centre they stall with ${g.a.base} cells empty.`, tex: `x(5,5)=${g.fixed}\\ \\Longrightarrow\\ \\text{singles reach the full grid}`, hl: [], put: rest });
  P.B3 = { id: 'B3', kind: 'gurth', puzzle: str(g.a.Q), solution: str(g.a.sol), sigma: g.sigma.slice(1), fixed: g.fixed, centre: 40, steps: g.steps, stats: { seed: g.a.seed, stallEmpties: g.a.base, emptiesWithCentre: g.a.w.empties } };
}
const cells = a => a.map(rc).join(', ');
// B1 ring
{
  const b = ringData(1);
  const ring = E.REGIONS.ring, cor = E.REGIONS.corners, rs = b.rs, d = b.sol[rs];
  const known = ring.filter(i => i !== rs), kd = known.map(i => b.sol[i]), cd = cor.map(i => b.sol[i]);
  const R = '\\class{m3}{\\mathcal{R}}', K = '\\class{m2}{\\mathcal{K}}';
  const steps = [
    { text: 'The ring R (green) is the 5 by 5 square around the centre without box 5. The corners K (orange) are the four 2 by 2 corner blocks. Phistomefel: R and K hold the same digits in every solved grid.', tex: `${R}\\equiv${K}`, hl: [{ k: 'm3', label: 'ring R, 16 cells', cells: ring }, { k: 'm2', label: 'corners K, 16 cells', cells: cor }] },
    { text: `All 16 corner cells are clues. Their digits, sorted, are ${cd.slice().sort((x, y) => x - y).join(' ')}.`, tex: `${K}=${mset(cd)}`, hl: [{ k: 'm2', label: 'corners K, 16 clues', cells: cor }] },
    { text: `The ring has 15 clues and one blank, ${rc(rs)} (yellow). The 15 clue digits, sorted, are ${kd.slice().sort((x, y) => x - y).join(' ')}.`, tex: `${R}\\setminus\\{(${Math.floor(rs / 9) + 1},${rs % 9 + 1})\\}=${mset(kd)}`, hl: [{ k: 'm3', label: 'ring R, 15 clues', cells: known }, { k: 'm5', label: `blank ring cell ${rc(rs)}`, cells: [rs] }] },
    { text: `Because R and K are the same multiset, take the 15 known ring digits away from the corner digits. One digit is left, and it belongs to ${rc(rs)}.`, tex: `${K}\\setminus(${R}\\setminus\\{c\\})=\\{${d}\\}`, hl: [{ k: 'm3', label: 'ring R, 15 clues', cells: known }, { k: 'm2', label: 'corners K', cells: cor }, { k: 'm5', label: `blank ring cell ${rc(rs)}`, cells: [rs] }] },
    { text: `So ${rc(rs)} = ${d}. Singles-only logic was stuck before this; now it finishes the grid.`, tex: `\\class{m5}{x(${Math.floor(rs / 9) + 1},${rs % 9 + 1})=${d}}`, hl: [{ k: 'm5', label: `deduced cell ${rc(rs)}`, cells: [rs] }], put: [[rs, d]] },
  ];
  P.B1 = { id: 'B1', kind: 'ring', puzzle: str(b.P), solution: str(b.sol), target: rs, value: d, I: null, sets: { plus: ring, minus: cor }, steps, stats: { seed: b.s, stallEmpties: b.base, emptiesWithStep: b.w } };
}
// B2 rows vs columns
{
  const I = [2, 5, 9], J = [1, 4, 6];
  const b = rcData(1, I, J);
  const rs = b.rs, d = b.sol[rs], knownA = b.A.filter(i => i !== rs);
  const A = '\\class{m3}{A}', B = '\\class{m2}{B}', T = '\\class{m6}{T}';
  const rn = (i) => `(${Math.floor(i / 9) + 1},${i % 9 + 1})`;
  const steps = [
    { text: 'Rows 2, 5, 9 and columns 1, 4, 6: three rows against three columns. A (green) is those rows outside those columns, B (orange) is those columns outside those rows. A and B hold the same digits.', tex: `I=\\{2,5,9\\},\\ J=\\{1,4,6\\}:\\qquad ${A}=I\\times J^{c}\\ \\equiv\\ ${B}=I^{c}\\times J`, hl: [{ k: 'm3', label: 'A = I × Jᶜ, 18 cells', cells: b.A }, { k: 'm2', label: 'B = Iᶜ × J, 18 cells', cells: b.B }] },
    { text: 'The three rows together are A plus the crossing T (violet, 9 cells). Each digit appears 3 times in three rows.', tex: `\\biguplus_{i\\in I}\\class{m1}{R_i}=${A}\\sqcup${T}\\ \\Rightarrow\\ 3=\\mu_{${A}}(d)+\\mu_{${T}}(d)`, hl: [{ k: 'm3', label: 'A', cells: b.A }, { k: 'm6', label: 'T = I × J, 9 cells', cells: b.T }] },
    { text: 'The three columns together are B plus the same T. Each digit appears 3 times in three columns.', tex: `\\biguplus_{j\\in J}\\class{m4}{C_j}=${B}\\sqcup${T}\\ \\Rightarrow\\ 3=\\mu_{${B}}(d)+\\mu_{${T}}(d)`, hl: [{ k: 'm2', label: 'B', cells: b.B }, { k: 'm6', label: 'T', cells: b.T }] },
    { text: 'Subtract: T drops out. A and B hold every digit equally often.', tex: `\\mu_{${A}}(d)=3-\\mu_{${T}}(d)=\\mu_{${B}}(d)\\quad\\text{for all }d`, hl: [{ k: 'm3', label: 'A', cells: b.A }, { k: 'm2', label: 'B', cells: b.B }] },
    { text: `All 18 cells of B are clues. Their digits, sorted, are ${b.B.map(i => b.sol[i]).sort((x, y) => x - y).join(' ')}.`, tex: `${B}=${mset(b.B.map(i => b.sol[i]))}`, hl: [{ k: 'm2', label: 'B, 18 clues', cells: b.B }] },
    { text: `A has 17 clues and one blank, ${rc(rs)} (yellow). Take the 17 known digits of A away from B. One digit is left.`, tex: `${B}\\setminus(${A}\\setminus\\{${rn(rs)}\\})=\\{${d}\\}`, hl: [{ k: 'm3', label: 'A, 17 clues', cells: knownA }, { k: 'm2', label: 'B', cells: b.B }, { k: 'm5', label: `blank cell ${rc(rs)}`, cells: [rs] }] },
    { text: `So ${rc(rs)} = ${d}. Singles-only logic was stuck before this; now it finishes the grid.`, tex: `\\class{m5}{x${rn(rs)}=${d}}`, hl: [{ k: 'm5', label: `deduced cell ${rc(rs)}`, cells: [rs] }], put: [[rs, d]] },
  ];
  P.B2 = { id: 'B2', kind: 'rowcol', puzzle: str(b.P), solution: str(b.sol), target: rs, value: d, I, J, sets: { plus: b.A, minus: b.B, cross: b.T }, steps, stats: { seed: b.s, stallEmpties: b.base, emptiesWithStep: b.w } };
}
{ const O = {}; for (const k of ["A1","A2","B1","B2","B3"]) O[k] = P[k]; for (const k in P) delete P[k]; Object.assign(P, O); }
fs.writeFileSync(HERE + "data.json", JSON.stringify(P));
for (const k in P) console.log(k, P[k].puzzle, P[k].solution, JSON.stringify(P[k].stats), P[k].sigma || '', P[k].steps.length);
