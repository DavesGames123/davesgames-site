// ============================================================================
//  SUDOKU GEOMETRY  ·  tests-set-identities.mjs
// ----------------------------------------------------------------------------
//  node tests-set-identities.mjs      (plain node ESM, no packages needed)
//  One PASS line per identity of sections/set-identities.html. Each identity is
//  proved two ways:
//    (a) house incidence, in exact arithmetic: the weights lambda reproduce
//        1A - 1B cell by cell (a combination of the house vectors), or, for a
//        claim that fails, 1A - 1B is shown NOT to be in the rational span of
//        the house vectors (exact rational nullspace of the incidence matrix,
//        plus a small signed pattern y orthogonal to every house);
//    (b) multisets on solved grids (seeded random grids, or a hard-coded grid
//        for counter-examples).
//  Every data-claim in the HTML fragment has a check here, and the other way.
// ============================================================================
import * as E from './engine.js';
import * as S from './sections/set-identities.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(HERE, 'sections/set-identities.html'), 'utf8');
const css = readFileSync(path.join(HERE, 'sections/set-identities.css'), 'utf8');
const jsSrc = readFileSync(path.join(HERE, 'sections/set-identities.js'), 'utf8');

// ---- exact rational linear algebra ----------------------------------------------
const gcd = (a, b) => { if (a < 0n) a = -a; if (b < 0n) b = -b; while (b) [a, b] = [b, a % b]; return a; };
class Q {
  constructor(n, d = 1n) { if (d < 0n) { n = -n; d = -d; } const g = gcd(n, d) || 1n; this.n = n / g; this.d = d / g; }
  add(o) { return new Q(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o) { return new Q(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o) { return new Q(this.n * o.n, this.d * o.d); }
  div(o) { return new Q(this.n * o.d, this.d * o.n); }
  zero() { return this.n === 0n; }
}
// Integer basis of { y : sum_{i in H} y_i = 0 for every house H }.
function nullBasis(houses) {
  const M = houses.map(h => { const row = Array.from({ length: 81 }, () => new Q(0n)); for (const i of h) row[i] = new Q(1n); return row; });
  const piv = []; let r = 0;
  for (let c = 0; c < 81 && r < M.length; c++) {
    let p = -1; for (let i = r; i < M.length; i++) if (!M[i][c].zero()) { p = i; break; }
    if (p < 0) continue;
    [M[r], M[p]] = [M[p], M[r]];
    const iv = M[r][c]; M[r] = M[r].map(x => x.div(iv));
    for (let i = 0; i < M.length; i++) if (i !== r && !M[i][c].zero()) { const t = M[i][c]; M[i] = M[i].map((x, k) => x.sub(t.mul(M[r][k]))); }
    piv.push(c); r++;
  }
  const basis = [];
  for (let f = 0; f < 81; f++) {
    if (piv.includes(f)) continue;
    const y = Array.from({ length: 81 }, () => new Q(0n)); y[f] = new Q(1n);
    piv.forEach((pc, row) => { y[pc] = new Q(0n).sub(M[row][f]); });
    let l = 1n; for (const q of y) l = l / gcd(l, q.d) * q.d;
    basis.push(y.map(q => q.n * (l / q.d)));
  }
  return { rank: piv.length, basis };
}
const dotBig = (y, f) => y.reduce((a, v, i) => a + v * BigInt(f[i]), 0n);
const STD = nullBasis(E.HOUSES);
const LINES = nullBasis(E.HOUSES.slice(0, 18));
const inSpan = (f, nb = STD) => nb.basis.every(y => dotBig(y, f) === 0n);
const ind = (A, B) => { const f = new Array(81).fill(0); for (const i of A) f[i]++; for (const i of B) f[i]--; return f; };
const weightsOf = (lambda, houses) => { const w = new Array(81).fill(0); lambda.forEach((v, h) => { if (v) for (const i of houses[h]) w[i] += v; }); return w; };
const sameVec = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

// ---- harness -------------------------------------------------------------------------
let nFail = 0; const tested = new Set(); const lines = [];
function claim(id, fn) {
  tested.add(id);
  try {
    const r = fn();
    if (r.ok) { lines.push(`PASS ${id}: ${r.msg}`); console.log(`PASS ${id}: ${r.msg}`); }
    else { nFail++; console.log(`FAIL ${id}: ${r.msg}`); }
  } catch (e) { nFail++; console.log(`FAIL ${id}: threw ${e && e.stack || e}`); }
}
const rnd = E.rng(20261203);
const GRIDS = Array.from({ length: 300 }, () => E.randomGrid(rnd));
const D = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const pick = (a, k) => E.shuffle(a.slice(), rnd).slice(0, k).sort((x, y) => x - y);

// (a) for a holding case: lambda reproduces the indicator difference exactly, s = sum lambda, in the span too.
function aHolds(c, houses = E.HOUSES, nb = STD) {
  const w = weightsOf(c.lambda, houses), f = ind(c.A, c.B);
  if (!sameVec(w, f)) return 'weights differ from 1A - 1B';
  if (S.sumL(c.lambda) !== c.s) return `sum lambda ${S.sumL(c.lambda)} != s ${c.s}`;
  if (f.reduce((a, b) => a + b, 0) !== 9 * c.s) return 'cell count does not match 9s';
  if (!inSpan(f, nb)) return 'not in rational span';
  return null;
}
// (b) multisets on many grids
const bHolds = (c, grids = GRIDS) => grids.every(g => S.caseHolds(g, c));

// ============================================================================
// 1. corner / box
claim('id1-corner-box', () => {
  const [c] = S.IDENTITIES['id1-corner-box'].cases();
  const a = aHolds(c); const b = bHolds(c);
  return { ok: !a && b && c.A.length === 18 && c.B.length === 18, msg: `(a) lambda = R1+R2+R3-C1-C2-C3 reproduces 1A-1B exactly (18 cells each), in span; (b) equal multisets on ${GRIDS.length} grids${a ? ' ' + a : ''}` };
});
claim('id1-twice', () => {
  const cs = S.IDENTITIES['id1-twice'].cases();
  const a = cs.map(c => aHolds(c)).find(Boolean); const b = cs.every(c => bHolds(c));
  const direct = GRIDS.every(g => D.every(d => S.countsOf(g, cs[0].A)[d] === 2 && S.countsOf(g, cs[1].A)[d] === 2));
  return { ok: !a && b && direct, msg: `(a) lambda = R1+R2+R3-B1 (and C1+C2+C3-B1), s = 2, exact; (b) every digit exactly twice on each side, ${GRIDS.length} grids` };
});

// 2. k rows vs k columns
const maskCells = m => S.maskSet(m);
const pc = m => { let n = 0; for (; m; m &= m - 1) n++; return n; };
claim('id2-k-rows-cols', () => {
  let n = 0, bad = 0;
  for (let mi = 0; mi < 512; mi++) for (let mj = 0; mj < 512; mj++) {
    if (pc(mi) !== pc(mj)) continue;
    const I = maskCells(mi), J = maskCells(mj), c = S.rowsCols(I, J);
    if (c.s !== 0 || !sameVec(weightsOf(c.lambda, E.HOUSES), ind(c.A, c.B))) bad++;
    n++;
  }
  const reps = S.IDENTITIES['id2-k-rows-cols'].cases();
  const spanOk = reps.every(c => inSpan(ind(c.A, c.B)));
  let gridOk = true, checks = 0;
  for (const g of GRIDS.slice(0, 60)) for (let t = 0; t < 40; t++) { const k = 1 + Math.floor(rnd() * 8); const c = S.rowsCols(pick(D, k), pick(D, k)); checks++; if (!S.caseHolds(g, c)) gridOk = false; }
  return { ok: bad === 0 && spanOk && gridOk && n === 48620, msg: `(a) all ${n} pairs (I,J), |I|=|J|, k=0..9: lambda = sum R_I - sum C_J reproduces 1A-1B exactly (${bad} bad), ${reps.length} reps in rational span; (b) ${checks} random (I,J) x grids, all equal; unaligned and non-contiguous sets included` };
});
claim('id2-band-stack', () => {
  let n = 0, bad = 0, boxesOk = true;
  for (let p = 0; p < 8; p++) for (let q = 0; q < 8; q++) {
    if (pc(p) !== pc(q)) continue;
    const I = [...Array(3).keys()].filter(b => p & (1 << b)).flatMap(b => [3 * b + 1, 3 * b + 2, 3 * b + 3]);
    const J = [...Array(3).keys()].filter(b => q & (1 << b)).flatMap(b => [3 * b + 1, 3 * b + 2, 3 * b + 3]);
    const c = S.rowsCols(I, J); n++;
    if (!sameVec(weightsOf(c.lambda, E.HOUSES), ind(c.A, c.B)) || c.s !== 0) bad++;
    const cr = S.cross(I, J), boxes = E.HOUSES.slice(18).filter(h => h.every(i => cr.includes(i)));
    if (boxes.length !== pc(p) * pc(q) || boxes.flat().length !== cr.length) boxesOk = false;
  }
  const reps = S.IDENTITIES['id2-band-stack'].cases();
  const ok2 = reps.every(c => inSpan(ind(c.A, c.B)) && bHolds(c));
  return { ok: bad === 0 && boxesOk && ok2, msg: `(a) all ${n} (bands, stacks) pairs of equal size: exact weights, and I x J is a union of whole boxes; spans checked; (b) ${GRIDS.length} grids on 3 reps` };
});
claim('id2-unequal-fails', () => {
  let n = 0, bad = 0;
  for (let mi = 0; mi < 512; mi++) for (let mj = 0; mj < 512; mj++) {
    if (pc(mi) === pc(mj)) continue;
    const I = maskCells(mi), J = maskCells(mj), c = S.rowsCols(I, J); n++;
    if (c.A.length - c.B.length !== 9 * (I.length - J.length) || c.A.length === c.B.length) bad++;
  }
  const g = GRIDS[0], c = S.rowsCols([1, 2], [1, 2, 3]);
  const differ = !S.caseHolds(g, { A: c.A, B: c.B, s: 0 });
  return { ok: bad === 0 && differ && n === 262144 - 48620, msg: `(a) all ${n} pairs with |I|!=|J|: |A|-|B| = 9(|I|-|J|) != 0 (${bad} bad); (b) e.g. I={1,2}, J={1,2,3}: ${c.A.length} vs ${c.B.length} cells, multisets differ` };
});
claim('id2-unequal-offset', () => {
  let n = 0, bad = 0;
  for (let mi = 0; mi < 512; mi++) for (let mj = 0; mj < 512; mj++) {
    if (pc(mi) === pc(mj)) continue;
    const I = maskCells(mi), J = maskCells(mj), c = S.rowsCols(I, J); n++;
    if (c.s !== I.length - J.length || !sameVec(weightsOf(c.lambda, E.HOUSES), ind(c.A, c.B))) bad++;
  }
  // A + |J| D = B + |I| D  <=>  A = B + (|I|-|J|) D ; check by direct counts on grids (both sides built with D copies)
  let ok = true, checks = 0;
  for (const g of GRIDS.slice(0, 60)) for (let t = 0; t < 40; t++) {
    const I = pick(D, 1 + Math.floor(rnd() * 8)), J = pick(D, 1 + Math.floor(rnd() * 8)); if (I.length === J.length) continue;
    const c = S.rowsCols(I, J), a = S.countsOf(g, c.A), b = S.countsOf(g, c.B); checks++;
    for (const d of D) if (a[d] + J.length !== b[d] + I.length) ok = false;
  }
  const reps = S.IDENTITIES['id2-unequal-offset'].cases().every(c => inSpan(ind(c.A, c.B)));
  return { ok: bad === 0 && ok && reps, msg: `(a) all ${n} pairs: lambda = sum R_I - sum C_J gives 1A-1B exactly with s = |I|-|J| (${bad} bad); (b) mu_A + |J| = mu_B + |I| for every digit on ${checks} random (I,J,grid)` };
});

// 3. offset rings, two rings
claim('id3-offset-ring', () => {
  const hasBand = P => [1, 4, 7].some(b => [0, 1, 2].every(k => P.includes(b + k)));
  const Ps = S.subsets(9, 5).filter(hasBand);
  let n = 0, bad = 0, sample = [];
  for (const P of Ps) for (const J of Ps) for (const q of S.boxAt(P, J)) {
    const c = S.offsetRing(P, J, q); n++;
    if (c.A.length !== 16 || c.B.length !== 16 || c.s !== 0 || !sameVec(weightsOf(c.lambda, E.HOUSES), ind(c.A, c.B))) bad++;
    if (rnd() < 0.002) sample.push(c);
  }
  const reps = S.IDENTITIES['id3-offset-ring'].cases();
  const spanOk = reps.every(c => inSpan(ind(c.A, c.B)));
  const gridOk = reps.concat(sample).every(c => GRIDS.slice(0, 100).every(g => S.caseHolds(g, c)));
  // no box means no identity of this shape: 5 rows without a band never contain a box
  const noBox = S.subsets(9, 5).filter(P => !hasBand(P)).every(P => S.boxAt(P, [1, 2, 3, 4, 5]).length === 0);
  return { ok: bad === 0 && spanOk && gridOk && noBox && n > 100, msg: `(a) all ${n} (P, J, box) combinations: lambda = sum C_J - sum R_(P^c) - B_Q reproduces 1A-1B (16 cells each) exactly (${bad} bad); ${reps.length} reps in span; (b) ${reps.length + sample.length} ring variants x 100 grids equal` };
});
claim('id3-two-ring', () => {
  const [c] = S.IDENTITIES['id3-two-ring'].cases();
  const a = aHolds(c), b = bHolds(c);
  const inside = E.HOUSES.slice(18).map((h, i) => [i + 1, h.every(x => S.rect(2, 8, 2, 8).includes(x))]).filter(x => x[1]).map(x => x[0]);
  return { ok: !a && b && c.A.length === 40 && c.B.length === 4 && c.s === 4 && inside.join() === '5', msg: `(a) lambda = sum C_2..8 - R1 - R9 - B5, sum = 4, exact (40 cells vs 4 corners + 4D), box 5 is the only box inside [2,8]^2; (b) ${GRIDS.length} grids${a ? ' ' + a : ''}` };
});
claim('id3-two-ring-d', () => {
  const [c] = S.IDENTITIES['id3-two-ring-d'].cases();
  const a = aHolds(c), b = bHolds(c);
  const g = GRIDS[3];
  return { ok: !a && b && c.A.length === 36 && S.SETS.RING2.length === 24 && c.s === 4, msg: `(a) lambda(two-ring) + lambda(ring), s = 4, 24 + 12 = 36 cells, exact; (b) every digit exactly 4 times on ${GRIDS.length} grids (grid 3: ${S.countsOf(g, c.A).slice(1).join('')})${a ? ' ' + a : ''}` };
});

// 4. corner vs edge
claim('id4-corner-edge-boxes', () => {
  const [c] = S.IDENTITIES['id4-corner-edge-boxes'].cases();
  const a = aHolds(c), b = bHolds(c);
  const four = GRIDS.every(g => D.every(d => S.countsOf(g, c.A)[d] === 4));
  return { ok: !a && b && four, msg: `(a) lambda = B1+B3+B7+B9-B2-B4-B6-B8, s = 0, exact; (b) both sides = 4 of every digit on ${GRIDS.length} grids${a ? ' ' + a : ''}` };
});
claim('id4-bars', () => {
  const [c] = S.IDENTITIES['id4-bars'].cases();
  const a = aHolds(c), b = bHolds(c);
  const K = S.cross([1, 2, 8, 9], [1, 2, 8, 9]);
  const rowsAre = sameVec(ind([1, 2, 8, 9].flatMap(r => S.rect(r, r, 1, 9)), c.A.concat(K)).map(Math.abs), new Array(81).fill(0));
  return { ok: !a && b && c.A.length === 20 && rowsAre, msg: `(a) lambda = R1+R2+R8+R9-C1-C2-C8-C9, exact (20 cells each; rows = bars + K); (b) ${GRIDS.length} grids${a ? ' ' + a : ''}` };
});

// 5. X-wing, swordfish
function fish(k, id) {
  let bad = 0, n = 0;
  for (const I of S.subsets(9, k)) for (const J of S.subsets(9, k)) {
    const c = S.rowsCols(I, J); n++;
    const lam = new Array(27).fill(0); I.forEach(r => lam[r - 1]++); J.forEach(c2 => lam[8 + c2]--);
    if (!sameVec(weightsOf(lam, E.HOUSES), ind(c.A, c.B)) || !inSpan(ind(c.A, c.B)) && n < 40) bad++;
  }
  let premise = 0, concl = 0, uniq = true, nontriv = 0;
  for (const g of GRIDS.slice(0, 120)) for (const d of D) {
    const Sd = g.map((v, i) => v === d ? i : -1).filter(i => i >= 0);
    for (const I of S.subsets(9, k)) {
      const cols = [...new Set(Sd.filter(i => I.includes(Math.floor(i / 9) + 1)).map(i => (i % 9) + 1))].sort((a, b) => a - b);
      if (cols.length !== k) { bad++; continue; }
      const c = S.rowsCols(I, cols); premise++;
      if (Sd.some(i => c.A.includes(i))) { bad++; continue; }
      if (Sd.some(i => c.B.includes(i))) bad++; else concl++;
      if (nontriv < 5 && cols.some((cc, t) => cc !== I[t])) nontriv++;
      // the premise holds for a column set J' of size k only for J' = cols
      if (rnd() < 0.02) { const J2 = pick(D, k); const c2 = S.rowsCols(I, J2); const prem = !Sd.some(i => c2.A.includes(i)); if (prem !== (J2.join() === cols.join())) uniq = false; }
    }
  }
  return { ok: bad === 0 && uniq && premise === concl && premise > 0, msg: `(a) all ${n} (I,J) with |I|=|J|=${k}: lambda = sum R_I - sum C_J reproduces 1A-1B exactly (${bad} bad); (b) ${premise} (grid, digit, rows I) cases: premise S in I x J^c empty always has J = the digit's columns, and S in I^c x J is empty in all ${concl}; premise only for that J` };
}
claim('id5-xwing', () => fish(2, 'id5-xwing'));
claim('id5-swordfish', () => fish(3, 'id5-swordfish'));

// 6. jigsaw
const gridsOn = (key, n, seed0) => Array.from({ length: n }, (_, t) => S.solveJigsaw(S.JIG[key], E.rng(seed0 + t))).filter(Boolean);
const JG = { S: GRIDS.slice(0, 60), A: gridsOn('A', 60, 700), B: gridsOn('B', 60, 900) };
const layoutsOk = ['S', 'A', 'B'].every(k => S.validateJigsaw(S.JIG[k]));
const regen = ['A', 'B'].every(k => { const o = S.JIG_SEEDS[k]; return S.genJigsaw(o.seed, o.steps, o.freezeCentre).join() === S.JIG[k].join(); });
claim('id6-latin-square', () => {
  const [c] = S.IDENTITIES['id6-latin-square'].cases();
  const a = aHolds(c, E.HOUSES.slice(0, 18), LINES);
  const all = ['S', 'A', 'B'].every(k => JG[k].length >= 30 && JG[k].every(g => S.caseHolds(g, c)));
  return { ok: !a && all , msg: `(a) lambda = C3..C7 - R1,R2,R8,R9 over the 18 rows and columns alone, s = 1, exact, in their rational span; (b) [3,7]^2 = K + D on ${JG.S.length}+${JG.A.length}+${JG.B.length} grids of three layouts${a ? ' ' + a : ''}` };
});
claim('id6-iff-centre', () => {
  let yes = 0, no = 0, bad = 0;
  for (const k of ['S', 'A', 'B']) for (const g of JG[k]) {
    const R = S.countsOf(g, S.SETS.RING), K = S.countsOf(g, S.SETS.K16), M = S.countsOf(g, S.CENTRE);
    for (const d of D) if (R[d] - K[d] !== 1 - M[d]) bad++;
    const eq = D.every(d => R[d] === K[d]), once = D.every(d => M[d] === 1);
    if (eq !== once) bad++; eq ? yes++ : no++;
  }
  const f = ind(S.SETS.RING, S.SETS.K16), sq = ind(S.rect(3, 7, 3, 7), S.SETS.K16);
  const lin = f.every((v, i) => v === sq[i] - (S.CENTRE.includes(i) ? 1 : 0));
  return { ok: bad === 0 && yes > 0 && no > 0 && lin, msg: `(a) 1R - 1K = (1 [3,7]^2 - 1K) - 1M cell by cell; (b) mu_R-mu_K = 1-mu_M for every digit, and R=K iff M is a permutation, on ${yes + no} grids (${yes} equal, ${no} not)` };
});
claim('id6-centre-region', () => {
  const lay = S.JIG.A, houses = S.jigsawHouses(lay), nb = nullBasis(houses);
  const k = lay[S.rc(5, 5)], centreIsRegion = houses[18 + k].slice().sort((a, b) => a - b).join() === S.CENTRE.slice().sort((a, b) => a - b).join();
  const lamb = S.centreRegionLambda(lay), f = ind(S.SETS.RING, S.SETS.K16);
  const exact = sameVec(weightsOf(lamb, houses), f) && S.sumL(lamb) === 0 && inSpan(f, nb);
  const valid = JG.A.length >= 30 && JG.A.every(g => S.isValidJigsaw(g, lay));
  const hold = JG.A.every(g => S.caseHolds(g, { A: S.SETS.RING, B: S.SETS.K16, s: 0 }));
  const notBoxes = lay.join() !== S.JIG.S.join();
  return { ok: layoutsOk && regen && centreIsRegion && exact && valid && hold && notBoxes, msg: `(a) layout A valid (9 connected regions of 9, regenerated from seed ${S.JIG_SEEDS.A.seed}), centre square is region ${k + 1}, lambda = C3..C7 - R1,R2,R8,R9 - Z, exact, in span of its 27 houses (rank ${nb.rank}); (b) ring = corners on ${JG.A.length} solved jigsaw grids` };
});
claim('id6-centre-broken', () => {
  const lay = S.JIG.B, houses = S.jigsawHouses(lay), nb = nullBasis(houses), f = ind(S.SETS.RING, S.SETS.K16);
  const notSpan = !inSpan(f, nb);
  const { grid, cert } = S.JIG_COUNTER;
  const y = new Array(81).fill(0); for (const [r, c, v] of cert) y[S.rc(r, c)] = v;
  const certOk = houses.every(h => h.reduce((a, i) => a + y[i], 0) === 0) && y.reduce((a, v, i) => a + v * f[i], 0) !== 0;
  const gridOk = S.isValidJigsaw(grid, lay) && !S.caseHolds(grid, { A: S.SETS.RING, B: S.SETS.K16, s: 0 });
  const breaks = JG.B.filter(g => !S.caseHolds(g, { A: S.SETS.RING, B: S.SETS.K16, s: 0 })).length;
  const centreNotRegion = !houses.slice(18).some(h => h.slice().sort((a, b) => a - b).join() === S.CENTRE.slice().sort((a, b) => a - b).join());
  return { ok: layoutsOk && regen && notSpan && certOk && gridOk && breaks > 0 && centreNotRegion, msg: `(a) layout B valid (regenerated from seed ${S.JIG_SEEDS.B.seed}); 1R-1K is NOT in the rational span of its 27 houses (rank ${nb.rank}); pattern y sums to 0 on all 27, y.f = ${y.reduce((a, v, i) => a + v * f[i], 0)}; (b) hard-coded valid jigsaw grid breaks it, and ${breaks}/${JG.B.length} random B grids do` };
});

// 7. counter-examples
for (const id of ['id7-rows12-box', 'id7-shifted-hole', 'id7-lattice-corner-edge']) claim(id, () => {
  const [c] = S.IDENTITIES[id].cases(), f = ind(c.A, c.B);
  const notSpan = !inSpan(f);
  const y = new Array(81).fill(0); for (const [r, cc, v] of c.cert) y[S.rc(r, cc)] = v;
  const dot = y.reduce((a, v, i) => a + v * f[i], 0);
  const certOk = E.HOUSES.every(h => h.reduce((a, i) => a + y[i], 0) === 0) && dot !== 0;
  const valid = E.isValid(c.grid), breaks = !S.caseHolds(c.grid, { A: c.A, B: c.B, s: 0 });
  const sizes = c.A.length === c.B.length;
  const rand = GRIDS.filter(g => !S.caseHolds(g, { A: c.A, B: c.B, s: 0 })).length;
  return { ok: notSpan && certOk && valid && breaks && sizes && rand > 0, msg: `(a) 1A-1B not in the rational span of the 27 houses (rank ${STD.rank}); y has zero sum on every house, y.f = ${dot}; (b) hard-coded grid is a valid sudoku and the multisets differ (${c.A.length} cells each); ${rand}/${GRIDS.length} random grids also break it` };
});

// ---- the fragment: claims and witnesses -------------------------------------------------
const claimsInHtml = [...html.matchAll(/data-claim="([^"]+)"/g)].map(m => m[1]);
const dupe = claimsInHtml.filter((c, i) => claimsInHtml.indexOf(c) !== i);
const missingTest = claimsInHtml.filter(c => !tested.has(c)), missingHtml = [...tested].filter(c => !claimsInHtml.includes(c));
const sections = [...html.matchAll(/<section\b([^>]*)>/g)].map(m => m[1]);
const figs = [...html.matchAll(/data-fig="([^"]+)"/g)].map(m => m[1]);
const braces = [...html.matchAll(/data-tex="([^"]*)"/g)].map(m => m[1]).every(t => { let d = 0; for (const ch of t) { if (ch === '{') d++; if (ch === '}') d--; if (d < 0) return false; } return d === 0; });
claim('fragment-claims', () => ({
  ok: !missingTest.length && !missingHtml.length && !dupe.length && claimsInHtml.length >= 15,
  msg: `${claimsInHtml.length} data-claim ids in the HTML, each checked; ${missingTest.length ? 'untested: ' + missingTest : 'none untested'}; ${missingHtml.length ? 'not in HTML: ' + missingHtml : 'none missing from the HTML'}; ${dupe.length ? 'duplicates: ' + dupe : 'no duplicates'}`,
}));
claim('fragment-witnesses', () => {
  const ws = [...html.matchAll(/data-witness="([^"]+)"/g)].map(m => m[1].split(':'));
  let bad = [];
  for (const [id, d, a, b, dot] of ws) {
    let A, B, grid, cert;
    if (id === 'id6-centre-broken') { A = S.SETS.RING; B = S.SETS.K16; grid = S.JIG_COUNTER.grid; cert = S.JIG_COUNTER.cert; }
    else { const c = S.IDENTITIES[id].cases()[0]; A = c.A; B = c.B; grid = c.grid; cert = c.cert; }
    const y = new Array(81).fill(0); for (const [r, c, v] of cert) y[S.rc(r, c)] = v;
    const got = [S.countsOf(grid, A)[+d], S.countsOf(grid, B)[+d], y.reduce((s, v, i) => s + v * ind(A, B)[i], 0)];
    if (got.join() !== [a, b, dot].map(Number).join()) bad.push(`${id}: quoted ${[a, b, dot]} actual ${got}`);
  }
  return { ok: ws.length === 4 && !bad.length, msg: `${ws.length} numbers quoted in the prose (digit counts in each set, y.f) match the grids${bad.length ? ': ' + bad : ''}` };
});
claim('fragment-structure', () => ({
  ok: sections.length === 7 && sections.every(a => a.includes('data-mathjax-lazy') && /id="sid-/.test(a)) && figs.length === 7 && braces && figs.every(f => new RegExp(`'?${f}'?\\(host`).test(jsSrc)) && !/katex/i.test(html + jsSrc),
  msg: `7 sections (ids ${sections.map(a => a.match(/id="([^"]+)"/)[1].replace('sid-', '')).join(', ')}) each data-mathjax-lazy; figures ${figs.join(', ')} all have a builder; TeX braces balanced; no KaTeX`,
}));
claim('colours-legend', () => {
  const css1 = k => css.match(new RegExp(`--sid-${k}:(#[0-9a-f]{6})`))[1], css2 = k => css.match(new RegExp(`--sid-${k}-fill:([^;]+);`))[1];
  const ok = ['a', 'b', 'x', 'hole'].every(k => css1(k) === S.TXT[k] && css2(k) === S.FILL[k]);
  const cls = { a: 'm3', b: 'm2', x: 'm6', hole: 'm5' };
  const texOk = Object.entries(cls).every(([k, m]) => html.includes(`\\class{${m}}`)) && S.TXT.a === '#86dc7c' && S.TXT.b === '#ff9a62' && S.TXT.x === '#a8a4ff' && S.TXT.hole === '#ffd666';
  return { ok: ok && texOk, msg: 'CSS swatch colours equal the figure fills; fills are the TeX classes m3 (A), m2 (B), m6 (crossing), m5 (removed box) at alpha 0.42' };
});
claim('module-import', () => ({ ok: typeof S.mount === 'function' && typeof document === 'undefined', msg: 'sections/set-identities.js imports in node with no DOM; mount is exported (browser only)' }));

const total = lines.length + nFail;
console.log(`\nSUMMARY ${lines.length}/${total} passed, ${nFail} failed`);
if (nFail) process.exit(1);
