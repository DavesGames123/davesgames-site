// ============================================================================
//  SUDOKU GEOMETRY  ·  tests-weights-symmetry.mjs
// ----------------------------------------------------------------------------
//  node pages/sudoku-geometry/tests-weights-symmetry.mjs   (no DOM needed)
//  Tests sections/weights-symmetry.{js,html,css}. The MathJax check runs when
//  mathjax-full is on NODE_PATH, otherwise it prints a skip.
//    linear algebra   rank 21 and nullity 6 of the 27 house vectors, exactly
//    relations        a basis of the kernel; the six named relations
//    weightings       every gallery weighting, numerically and via M
//    group            order by formula, by Schreier-Sims and by enumeration
//    orbits           orbit x stabiliser = |G|; every image is an identity
//    fragment         numbers and hooks in the html, css classes, TeX
// ============================================================================
import * as W from './sections/weights-symmetry.js';
import * as E from './engine.js';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = s => console.log('\n' + s);
const nf = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const findReq = mod => {
  for (const d of (process.env.NODE_PATH || '').split(':').filter(Boolean)) {
    try { const req = createRequire(path.join(d, 'x.js')); req.resolve(mod); return req; } catch (e) { /* next */ }
  }
  return null;
};
const r = E.rng(2026);
const grids = Array.from({ length: 300 }, () => E.randomGrid(r));
const sum = a => a.reduce((x, y) => x + y, 0);
const ident = () => [...Array(81).keys()];

// ---- linear algebra ----------------------------------------------------------
section('linear algebra (exact, BigInt)');
ok(W.rankExact([[1, 2], [2, 4]]) === 1 && W.rankExact([[1, 0, 0], [0, 1, 0], [0, 0, 1]]) === 3 && W.rankExact([[2, 4, 6], [1, 2, 3], [0, 0, 1]]) === 2, 'eliminator: three small known ranks');
const M = W.houseMatrix(), V = W.houseVectors();
ok(M.length === 81 && M[0].length === 27 && V.length === 27 && V.every(v => sum(v) === 9), 'M is 81 x 27; each of the 27 house vectors has nine 1s');
const rank = W.rankExact(M), rankT = W.rankExact(V);
const kernel = W.nullspaceExact(M), nullity = 27 - rank;
ok(rank === 21, `rank of the 27 house vectors in R^81 = ${rank}`);
ok(rankT === rank, `rank of the 27 x 81 matrix (rows = house vectors) = ${rankT}, same as the 81 x 27 matrix`);
ok(nullity === 6, `nullity = 27 - rank = ${nullity}: dim of { lambda in R^27 : M lambda = 0 }, the relations among the 27 vectors`);
ok(kernel.length === nullity, `the exact kernel computation returns ${kernel.length} basis vectors = nullity`);
ok(kernel.every(b => b.length === 27 && W.applyM(b, M).every(v => v === 0)), 'every kernel basis vector b satisfies M b = 0 (is a relation)');
ok(W.rankExact(kernel) === 6, 'the kernel basis vectors are linearly independent (rank 6)');

section('relations');
const basis = W.RELATIONS.filter(x => x.basis), derived = W.RELATIONS.filter(x => !x.basis);
ok(basis.length === 6 && basis.every(b => W.applyM(W.relationLambda(b), M).every(v => v === 0)), 'the six band/stack relations are relations: M lambda = 0');
ok(W.rankExact(basis.map(W.relationLambda)) === 6, 'the six named relations are independent (rank 6)');
ok(W.rankExact([...kernel, ...basis.map(W.relationLambda)]) === 6, 'they span exactly the kernel (adding them to the computed kernel basis keeps rank 6)');
ok(basis.length === nullity, 'count of the basis relations equals the nullity');
ok(W.RELATIONS.every(x => sum(W.relationLambda(x)) === 0), 'every relation has coefficient sum 0 (so s is a function of w)');
ok(derived.length === 3 && derived.every(d => {
  const l = W.relationLambda(d), c = basis.reduce((acc, b, k) => acc.map((v, h) => v + d.combo[k] * W.relationLambda(b)[h]), new Array(27).fill(0));
  return l.every((v, h) => v === c[h]) && W.applyM(l, M).every(v => v === 0);
}), 'sum rows = sum boxes, sum columns = sum boxes, sum rows = sum columns are integer combinations of the basis (coefficients as in the figure)');
{
  const rows = new Array(81).fill(0), cols = rows.slice(), boxes = rows.slice();
  for (let h = 0; h < 27; h++) for (let i = 0; i < 81; i++) (h < 9 ? rows : h < 18 ? cols : boxes)[i] += V[h][i];
  ok([rows, cols, boxes].every(v => v.every(x => x === 1)), 'sum of rows = sum of columns = sum of boxes = all-ones vector');
}
{
  const keep = [...Array(27).keys()].filter(h => !W.DROPPED.includes(h));
  ok(keep.length === 21 && W.rankExact(keep.map(h => V[h])) === 21, 'dropping R1 R4 R7 C1 C4 C7 leaves 21 independent house vectors');
  ok(W.rankExact([...keep.map(h => V[h]), ...W.DROPPED.map(h => V[h])]) === 21, '... which span the same space as all 27 (rank stays 21)');
}

// ---- weightings --------------------------------------------------------------
section('weightings (numeric on 300 grids, symbolic via incidence vectors)');
{
  let prem = true;
  for (const g of grids) for (let d = 1; d <= 9; d++) { const e = g.map(x => (x === d ? 1 : 0)); if (!V.every(v => sum(v.map((a, i) => a * e[i])) === 1)) prem = false; }
  ok(prem, '<1_H, e_d> = 1 for every house, digit and grid (300 grids): the rule of sudoku');
}
for (const g of W.GALLERY) {
  const l = g.lambda, w = W.applyM(l, M), s = sum(l);
  const c = E.check(grids[0], l);
  const plusCells = w.filter(v => v > 0).length, minusCells = w.filter(v => v < 0).length;
  const sym = grids.every(x => { for (let d = 1; d <= 9; d++) { const e = x.map(y => (y === d ? 1 : 0)); const t = sum(w.map((a, i) => a * e[i])); const t2 = sum(l.map((lh, h) => lh * sum(V[h].map((a, i) => a * e[i])))); if (t !== s || t2 !== s) return false; } return true; });
  const num = grids.every(x => E.check(x, l).holds);
  const inSpan = W.rankExact(M.map((row, i) => [...row, w[i]])) === rank;
  ok(w.join() === E.weights(l).join() && sum(w) === 9 * s, `${g.name}: M lambda = engine weights, sum w = 9s = ${9 * s}`);
  ok(num && sym && inSpan, `${g.name}: identity holds on 300 grids (tally = s = ${s}), via <w,e_d> and via sum lambda <1_H,e_d>; w is in the span (rank stays ${rank})`);
  ok(s === g.expect.s && plusCells === g.expect.plusCells && minusCells === g.expect.minusCells && (!g.expect.mult || (c.plus.length === g.expect.mult && c.minus.length === g.expect.mult)),
    `${g.name}: s = ${s}, ${plusCells} cells w>0, ${minusCells} cells w<0` + (g.expect.mult ? `, multiplicity ${c.plus.length}/${c.minus.length}` : ''));
}
ok(W.GALLERY.filter(g => g.lambda.some(v => v < 0)).length >= 6 && W.GALLERY.some(g => Math.min(...E.weights(g.lambda)) <= -3) && W.GALLERY.some(g => sum(g.lambda) < 0), 'gallery uses negative coefficients, a negative sum s, and a cell weight of -3');
{
  const bad = grids[0].slice(); [bad[36], bad[40]] = [bad[40], bad[36]];   // r5c1 (w=3) and r5c5 (w=0) trade digits
  ok(!E.isValid(bad) && !E.check(bad, W.GALLERY[3].lambda).holds, 'sanity: a grid broken at r5c1/r5c5 (weights 3 and 0) fails the coefficient weighting');
}

// ---- group ------------------------------------------------------------------
section('group order');
const gens = W.allGens(), cg = W.cellGens();
ok(2n * 6n ** 8n === 3359232n && W.GROUP_GEO === 3359232n, 'formula: |G_geo| = 2 * 6^8 = 3359232');
ok(2n * (6n * 6n ** 3n) ** 2n === 3359232n && 6n * 6n ** 3n === 1296n, 'formula: 2 * (3! * (3!)^3)^2 = 2 * 1296^2 = 3359232');
ok(3359232n * 362880n === 1218998108160n && W.GROUP_FULL === E.GROUP_ORDER, '|G| = 9! * |G_geo| = 1218998108160 (matches engine GROUP_ORDER)');
ok(gens.length === 23 && cg.rows.length === 9 && cg.cols.length === 9 && cg.bands.length === 2 && cg.stacks.length === 2 && cg.transpose.length === 1, 'generators: 9 row swaps, 9 column swaps, 2 band swaps, 2 stack swaps, transpose = 23');
ok(gens.every(p => { try { W.housePerm(p); return true; } catch (e) { return false; } }), 'every generator sends each of the 27 houses to a house');
ok(gens.every(p => grids.slice(0, 50).every(g => E.isValid(W.actVec(p, g)))), 'every generator keeps 50 random grids valid');
{
  const s9 = W.schreierSims([[1, 0, 2, 3, 4, 5, 6, 7, 8], [1, 2, 3, 4, 5, 6, 7, 8, 0]], 9);
  const d = W.schreierSims([[1, 2, 3, 4, 5, 6, 7, 0], [0, 7, 6, 5, 4, 3, 2, 1]], 8);
  ok(s9.order === 362880n && d.order === 16n, 'Schreier-Sims self-check: S_9 gives 362880, dihedral group of the octagon gives 16');
}
const ss = W.schreierSims(gens, 81);
ok(ss.order === 3359232n, `Schreier-Sims on 81 cells (23 generators): |G_geo| = ${ss.order}, base length ${ss.base.length}, orbit sizes ${ss.orbits.join('*')}`);
ok(ss.order === W.GROUP_GEO, 'independent order equals the formula');
{
  let inG = true;
  for (let t = 0; t < 300; t++) { let p = ident(); for (let k = 0; k < 12; k++) p = W.compose(gens[Math.floor(r() * gens.length)], p); if (!ss.contains(p)) inG = false; }
  const two = ident(); [two[0], two[1]] = [two[1], two[0]];                    // swaps two cells only
  const cross = ident(); for (let c = 0; c < 9; c++) { cross[c] = 27 + c; cross[27 + c] = c; }   // row 1 <-> row 4 alone
  ok(inG && !ss.contains(two) && !ss.contains(cross), 'membership: products of generators sift to the identity; swapping two cells, or rows 1 and 4 alone, is not in G');
}
{
  const Wr = W.rowGroup();
  ok(Wr.length === 1296 && new Set(Wr.map(x => x.join())).size === 1296, 'rowGroup: 1296 distinct row permutations (bands together)');
  let agree = true;
  for (let t = 0; t < 300; t++) {
    const s = Wr[Math.floor(r() * 1296)], u = Wr[Math.floor(r() * 1296)], tt = r() < 0.5 ? 1 : 0, p = W.cellPerm(s, u, tt);
    const a = W.housePerm(p), b = W.housePermST(s, u, tt, new Array(27));
    if (a.join() !== b.join() || !ss.contains(p)) agree = false;
  }
  ok(agree, 'for 300 random (sigma, tau, t): the cell permutation is in the Schreier-Sims group and its house permutation matches the closed formula');
  ok(2 * 1296 * 1296 === 3359232, 'enumeration size: 2 transpose flags * 1296 * 1296 = 3359232 (the stabiliser counts below run over all of them)');
}

section('orbits and stabilisers');
const GEO = Number(W.GROUP_GEO);
const wRing = E.weights(E.PRESETS[0].lambda);
const table = {};
for (const p of E.PRESETS) {
  const w = E.weights(p.lambda), orb = W.wOrbit(w), stab = W.stabiliserCount(w);
  table[p.id] = [orb.length, stab];
  ok(orb.length * stab === GEO, `${p.name}: orbit ${orb.length} * stabiliser ${stab} = ${orb.length * stab} = |G_geo| (stabiliser by full enumeration)`);
  const lo = W.lambdaOrbit(p.lambda), ls = W.stabiliserCount(p.lambda, 'houses');
  ok(lo.length * ls === GEO && lo.every(l => sum(l) === sum(p.lambda)), `${p.name}: orbit of lambda ${lo.length} * stabiliser ${ls} = |G_geo|, s unchanged`);
  if (p.id === 'ring') table.ringLambda = [lo.length, ls];
}
{
  const wo = W.wOrbit(wRing), lo = W.lambdaOrbit(E.PRESETS[0].lambda), keys = new Set(wo.map(v => v.join()));
  ok(wo.length === 729 && table.ring[1] === 4608 && 2 * 48 * 48 === 4608, 'ring: orbit 729, stabiliser 4608 = 2 * 48 * 48');
  ok(lo.length === 1458 && table.ringLambda[1] === 2304 && new Set(lo.map(l => W.applyM(l, M).join())).size === 729 && lo.every(l => keys.has(W.applyM(l, M).join())),
    'ring lambda: orbit 1458 (two weightings per weight vector), their M-images are exactly the 729 weight vectors');
  let allId = true, cells = true, span = true;
  for (const l of lo) for (const x of grids.slice(0, 4)) { const c = E.check(x, l); if (!c.holds || c.s !== 0 || c.plus.join() !== c.minus.join()) allId = false; }
  for (const w of wo) if (!(sum(w) === 0 && w.filter(v => v === 1).length === 16 && w.filter(v => v === -1).length === 16 && w.every(v => Math.abs(v) <= 1))) cells = false;
  for (const w of wo.slice(0, 60)) if (W.rankExact(M.map((row, i) => [...row, w[i]])) !== 21) span = false;
  ok(allId, "every one of the 1458 images lambda' is an identity: tally 0 for all digits and equal digit lists X+ = X- (4 grids each)");
  ok(span, "a sample of 60 image vectors w' stays in the span: rank [M | w'] = 21");
  ok(cells, 'every one of the 729 images has 16 cells at +1 and 16 cells at -1 and weight 0 elsewhere');
  let mv = true;
  for (let t = 0; t < 200; t++) { const p = W.randomElement(r), l = W.moveLambda(p, E.PRESETS[0].lambda); if (W.applyM(l, M).join() !== W.actVec(p, wRing).join() || !ss.contains(p) || !grids.slice(0, 3).every(x => E.check(x, l).holds)) mv = false; }
  ok(mv, '200 random group elements p: w of (p.lambda) = p.w, p is in G, and the image identity holds');
  ok(729n * (4608n * 362880n) === W.GROUP_FULL, 'full group: orbit 729 * stabiliser (9! * 4608) = 1218998108160');
  let rel = true;
  for (const x of grids.slice(0, 100)) { const y = E.transform(x, 'relabel', r), c = E.check(y, E.PRESETS[0].lambda); if (!c.holds || c.plus.join() !== c.minus.join()) rel = false; }
  ok(rel, 'relabelling keeps the ring identity (100 grids); relabelling does not touch cell weights, so the orbit stays 729');
}

// ---- fragment -----------------------------------------------------------------
section('fragment');
const html = readFileSync(path.join(HERE, 'sections/weights-symmetry.html'), 'utf8');
const css = readFileSync(path.join(HERE, 'sections/weights-symmetry.css'), 'utf8');
const js = readFileSync(path.join(HERE, 'sections/weights-symmetry.js'), 'utf8');
{
  const secs = [...html.matchAll(/<section\b([^>]*)>/g)].map(m => m[1]);
  const ids = secs.map(s => /id="([\w-]+)"/.exec(s)[1]);
  ok(secs.length === 5 && secs.every(s => /data-mathjax-lazy/.test(s)) && new Set(ids).size === 5, `5 sections, each with data-mathjax-lazy: ${ids.join(', ')}`);
  ok(typeof W.mount === 'function', 'mount(rootEl) is exported');
  const used = new Set([...js.matchAll(/\bq\('([\w-]+)'\)/g)].map(m => m[1])), have = new Set([...html.matchAll(/data-ws="([\w-]+)"/g)].map(m => m[1]));
  const miss = [...used].filter(k => !have.has(k));
  ok(!miss.length && used.size >= 20, `${used.size} data-ws hooks used by mount exist in the html` + (miss.length ? ': missing ' + miss.join(', ') : ''));
  const cls = new Set([...html.matchAll(/class="([^"]+)"/g)].flatMap(m => m[1].split(/\s+/)).filter(c => c.startsWith('ws-')));
  const gen = new Set([...js.matchAll(/ws-[a-z0-9]+/g)].map(m => m[0]));
  const undef = [...new Set([...cls, ...gen])].filter(c => !css.includes('.' + c));
  ok(!undef.length, 'every ws- class used in html or js has a rule in the css' + (undef.length ? ': ' + undef.join(', ') : ''));
  const sels = css.split('\n').filter(l => /^\.[\w]/.test(l) && !l.startsWith('.ws'));
  ok(!sels.length, 'css selectors are scoped (.ws-...)' + (sels.length ? ': ' + sels[0] : ''));
  ok(!/\bid="(?!ws-)/.test(html), 'no ids except the five ws- section ids (no clash with the host page)');
}
{
  ok(html.includes('3\\,359\\,232') && html.includes('1\\,218\\,998\\,108\\,160') && html.includes('=2\\cdot 6^{8}=3\\,359\\,232'), 'page states |G_geo| = 3 359 232 and |G| = 1 218 998 108 160');
  ok(html.includes(`\\operatorname{rank}M=${rank}`) && html.includes(`\\dim\\mathcal N=27-\\operatorname{rank}M=${nullity}`) && html.includes(`\\dim\\mathcal V=\\operatorname{rank}M=${rank}`), `page states rank ${rank} and nullity 27 - ${rank} = ${nullity}`);
  ok(html.includes('2\\cdot 48\\cdot 48=4\\,608') && html.includes('=729') && html.includes(nf(table.ringLambda[0])) && html.includes(nf(table.ringLambda[1])) && html.includes(`${gens.length} generators`), `page states stabiliser 4608 = 2*48*48, orbit 729, lambda orbit ${nf(table.ringLambda[0])}, stabiliser ${nf(table.ringLambda[1])}, ${gens.length} generators`);
  const rows = Object.fromEntries([...html.matchAll(/<tr data-orbit="(\w+)"><td>[^<]*<\/td><td>([^<]+)<\/td><td>([^<]+)<\/td>/g)].map(m => [m[1], [m[2], m[3]]]));
  ok(E.PRESETS.every(p => rows[p.id] && rows[p.id][0] === nf(table[p.id][0]) && rows[p.id][1] === nf(table[p.id][1])), 'orbit table in the page equals the computed orbits and stabilisers: ' + E.PRESETS.map(p => `${p.id} ${table[p.id][0]}/${table[p.id][1]}`).join(', '));
}
{
  const texs = new Set([...html.matchAll(/data-tex="([^"]*)"/g)].map(m => m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"')));
  for (const g of W.GALLERY) texs.add(W.lambdaTex(g.lambda));
  for (const x of W.RELATIONS) texs.add(W.relationTex(x));
  texs.add(W.permTex([0, 2, 3, 1, 4, 5, 6, 7, 9, 8])); texs.add(W.permTex([...Array(10).keys()]));
  texs.add('g\\cdot\\lambda:\\ ' + W.lambdaTex(W.moveLambda(W.randomElement(r), E.PRESETS[0].lambda)));
  const mreq = findReq('mathjax-full/js/mathjax.js');
  if (!mreq) console.log('  skip mathjax-full not on NODE_PATH');
  else {
    const { mathjax } = mreq('mathjax-full/js/mathjax.js'), { TeX } = mreq('mathjax-full/js/input/tex.js'), { SVG } = mreq('mathjax-full/js/output/svg.js');
    const { liteAdaptor } = mreq('mathjax-full/js/adaptors/liteAdaptor.js'), { RegisterHTMLHandler } = mreq('mathjax-full/js/handlers/html.js');
    RegisterHTMLHandler(liteAdaptor()); mreq('mathjax-full/js/input/tex/AllPackages.js');
    const mdoc = mathjax.document('', { InputJax: new TeX({ packages: ['base', 'ams', 'html', 'color', 'noundefined'], formatError: (j, err) => { throw err; } }), OutputJax: new SVG({ fontCache: 'none' }) });
    const bad = [];
    for (const t of texs) { try { mdoc.convert(t, { display: true }); } catch (e) { bad.push(t.slice(0, 60) + ' -> ' + e.message); } }
    ok(!bad.length, `${texs.size} TeX strings (static and generated) typeset with MathJax` + (bad.length ? ':\n       ' + bad.join('\n       ') : ''));
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
