// ============================================================================
//  SUDOKU GEOMETRY  ·  sections/set-identities.js
// ----------------------------------------------------------------------------
//  Seven worked set identities, each with a live grid figure. The data half
//  (cell sets, house weightings, counter-example grids, jigsaw layouts, the
//  jigsaw solver) has no DOM and is what tests-set-identities.mjs checks.
//  The DOM half is mount(rootEl): it fills every [data-fig] container of
//  set-identities.html with a figure and, unless told not to, typesets the
//  TeX of each [data-mathjax-lazy] section when it scrolls into view.
//
//  EXPORTS
//    mount(rootEl, { typeset = true })      build the figures (browser only)
//    IDENTITIES  { id: { kind, cases() } }  one entry per data-claim id
//    rowsCols, offsetRing, ...              case builders (see CASES)
//    JIG, genJigsaw, validateJigsaw, solveJigsaw, jigsawHouses
//    FILL, TXT                              the colours (figure = legend = TeX)
//
//  A case is { A, B, s, lambda }: cell lists A and B, an integer s and 27
//  house weights lambda, meaning  A = B + s.D  as multisets (D = 1..9), and
//  indicator(A) - indicator(B) = sum lambda_H indicator(H) exactly, with
//  s = sum lambda. A failing case has { A, B, cert, grid } instead: cert is a
//  signed cell pattern y whose sum over every house is 0 but y.(1A - 1B) != 0,
//  so 1A - 1B is no combination of houses, and grid is a filled sudoku on
//  which the multisets differ.
//
//  GREP MAP
//    grep -n 'CASES'      case builders and IDENTITIES
//    grep -n 'JIGSAW'     layouts, generator, solver
//    grep -n 'FIGURES'    one function per [data-fig]
// ============================================================================
import * as E from '../engine.js';
import { COL, layoutGrid, drawGrid, GridView } from '../grid.js';
import { typesetAll } from '../../../lib/sci-math.js';

// ---- colours: one table for the figure, the legend swatches and the TeX ------
// TXT is the colour of the TeX class (m3, m2, m6, m5 in lib/sci.css, the same
// values as COL in grid.js). FILL is the same colour at alpha .42 on a cell.
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const fillOf = hex => { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},0.42)`; };
export const TXT = { a: COL.m3, b: COL.m2, x: COL.m6, hole: COL.m5, row: COL.m1, col: COL.m4 };
export const FILL = { a: fillOf(TXT.a), b: fillOf(TXT.b), x: fillOf(TXT.x), hole: fillOf(TXT.hole) };
const REGION_HUES = ['#62c4ff', '#ff9a62', '#86dc7c', '#e889dc', '#ffd666', '#a8a4ff', '#5fd6c2', '#e8667a', '#b7c26a'];
export const REGION_FILL = REGION_HUES.map(h => fillOf(h).replace('0.42', '0.34'));

// ---- CASES -----------------------------------------------------------------------
export const rc = (r, c) => 9 * (r - 1) + (c - 1);                 // 1-based cell
export const rect = (r1, r2, c1, c2) => { const o = []; for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) o.push(rc(r, c)); return o; };
export const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
export const cross = (I, J) => I.flatMap(r => J.map(c => rc(r, c)));
export const without = (A, B) => A.filter(x => !B.includes(x));
export const comp = I => range(1, 9).filter(x => !I.includes(x));
const Rh = n => n - 1, Ch = n => 8 + n, Bh = n => 17 + n;           // house index
export const lam = (rows = [], cols = [], boxes = [], coef = [1, 1, 1]) => {
  const l = new Array(27).fill(0);
  for (const n of rows) l[Rh(n)] += coef[0]; for (const n of cols) l[Ch(n)] += coef[1]; for (const n of boxes) l[Bh(n)] += coef[2];
  return l;
};
const addL = (a, b, k = 1) => a.map((v, i) => v + k * b[i]);
export const sumL = l => l.reduce((a, b) => a + b, 0);
export const boxCells = b => E.HOUSES[Bh(b)];
export const boxAt = (P, J) => {                                     // the box with 3 rows in P and 3 columns in J, if any
  const out = [];
  for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++)
    if ([1, 2, 3].every(k => P.includes(3 * p + k)) && [1, 2, 3].every(k => J.includes(3 * q + k))) out.push(3 * p + q + 1);
  return out;
};

// Rows I against columns J: A = I x J^c, B = I^c x J, lambda = sum R_i - sum C_j, s = |I| - |J|.
export function rowsCols(I, J) {
  return { A: cross(I, comp(J)), B: cross(comp(I), J), s: I.length - J.length, lambda: lam(I, J, [], [1, -1, 0]) };
}
// Offset ring: 5 rows P holding a band, 5 columns J holding a stack, Q their box.
// A = (P x J) \ Q, B = P^c x J^c, lambda = sum C_J - sum R_{P^c} - B_Q, s = 0.
export function offsetRing(P, J, q) {
  const Q = boxCells(q);
  return { A: without(cross(P, J), Q), B: cross(comp(P), comp(J)), s: 0, lambda: addL(lam([], J, []), addL(lam(comp(P), [], []), lam([], [], [q]), 1), -1) };
}
export const subsets = (n, k) => { const out = []; const go = (s, cur) => { if (cur.length === k) { out.push(cur.slice()); return; } for (let x = s; x <= n; x++) { cur.push(x); go(x + 1, cur); cur.pop(); } }; go(1, []); return out; };
export const maskSet = m => range(1, 9).filter(i => m & (1 << (i - 1)));

const K16 = cross([1, 2, 8, 9], [1, 2, 8, 9]);
const C4 = cross([1, 9], [1, 9]);
const RING = without(rect(3, 7, 3, 7), rect(4, 6, 4, 6));
const RING2 = without(rect(2, 8, 2, 8), rect(3, 7, 3, 7));
const DOUBLE = without(rect(2, 8, 2, 8), rect(4, 6, 4, 6));
export const SETS = { K16, C4, RING, RING2, DOUBLE };

const R123 = [1, 2, 3];
const BOX1 = rect(1, 3, 1, 3);

// Counter-example grids, valid sudokus (the tests check that).
const G1 = '251487963368591742947362158572849316183726594496153827625938471734615289819274635';
const toGrid = s => [...s].map(Number);

export const IDENTITIES = {
  'id1-corner-box': { kind: 'holds', cases: () => [
    { A: rect(1, 3, 4, 9), B: rect(4, 9, 1, 3), s: 0, lambda: lam(R123, R123, [], [1, -1, 0]) }] },
  'id1-twice': { kind: 'holds', cases: () => [
    { A: rect(1, 3, 4, 9), B: [], s: 2, lambda: lam(R123, [], [1], [1, 0, -1]) },
    { A: rect(4, 9, 1, 3), B: [], s: 2, lambda: lam([], R123, [1], [0, 1, -1]) }] },
  'id2-k-rows-cols': { kind: 'holds', family: 'all I, J with |I| = |J|, k = 1..8', cases: () => [
    rowsCols([1, 2, 3], [1, 2, 3]), rowsCols([1, 4, 7], [2, 5, 8]), rowsCols([2, 3], [5, 9]), rowsCols([1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6]), rowsCols([4], [9])] },
  'id2-band-stack': { kind: 'holds', family: 'bands P, stacks Q, |P| = |Q|', cases: () => [
    rowsCols(range(1, 6), range(1, 6)), rowsCols(range(1, 3), range(7, 9)), rowsCols(range(4, 9), [1, 2, 3, 7, 8, 9])] },
  'id2-unequal-fails': { kind: 'holds', family: 'all I, J with |I| != |J|: sizes differ by 9(|I|-|J|)', cases: () => [] },
  'id2-unequal-offset': { kind: 'holds', family: 'all I, J with |I| != |J|', cases: () => [rowsCols([1, 2], [1, 2, 3]), rowsCols([1, 2, 3, 4], [5])] },
  'id3-offset-ring': { kind: 'holds', family: 'P 5 rows holding a band, J 5 columns holding a stack', cases: () => [
    offsetRing(range(3, 7), range(3, 7), 5), offsetRing(range(2, 6), range(3, 7), 5), offsetRing(range(1, 5), range(1, 5), 1), offsetRing([1, 2, 3, 7, 9], [1, 5, 7, 8, 9], 3)] },
  'id3-two-ring': { kind: 'holds', cases: () => [
    { A: DOUBLE, B: C4, s: 4, lambda: lam([1, 9], range(2, 8), [5], [-1, 1, -1]) }] },
  'id3-two-ring-d': { kind: 'holds', cases: () => [
    { A: RING2.concat(without(K16, C4)), B: [], s: 4, lambda: addL(lam([1, 9], range(2, 8), [5], [-1, 1, -1]), lam([1, 2, 8, 9], range(3, 7), [5], [1, -1, 1])) }] },
  'id4-corner-edge-boxes': { kind: 'holds', cases: () => [
    { A: [1, 3, 7, 9].flatMap(boxCells), B: [2, 4, 6, 8].flatMap(boxCells), s: 0, lambda: addL(lam([], [], [1, 3, 7, 9]), lam([], [], [2, 4, 6, 8]), -1) }] },
  'id4-bars': { kind: 'holds', cases: () => [
    { A: cross([1, 2, 8, 9], range(3, 7)), B: cross(range(3, 7), [1, 2, 8, 9]), s: 0, lambda: lam([1, 2, 8, 9], [1, 2, 8, 9], [], [1, -1, 0]) }] },
  'id5-xwing': { kind: 'holds', k: 2, cases: () => [] },
  'id5-swordfish': { kind: 'holds', k: 3, cases: () => [] },
  'id6-latin-square': { kind: 'holds', cases: () => [
    { A: rect(3, 7, 3, 7), B: K16, s: 1, lambda: lam([1, 2, 8, 9], range(3, 7), [], [-1, 1, 0]) }] },
  'id6-iff-centre': { kind: 'holds', cases: () => [] },
  'id6-centre-region': { kind: 'holds', jigsaw: 'A', cases: () => [] },
  'id6-centre-broken': { kind: 'fails', jigsaw: 'B', cases: () => [] },
  'id7-rows12-box': { kind: 'fails', cases: () => [
    { A: without(rect(1, 2, 1, 9), BOX1), B: without(rect(1, 9, 1, 2), BOX1), grid: toGrid(G1), cert: [[1, 1, 1], [3, 4, 1], [1, 4, -1], [3, 1, -1]] }] },
  'id7-shifted-hole': { kind: 'fails', cases: () => [
    { A: without(rect(2, 6, 2, 6), rect(2, 4, 2, 4)), B: cross([1, 7, 8, 9], [1, 7, 8, 9]), grid: toGrid(G1), cert: [[1, 1, 1], [2, 2, 1], [1, 2, -1], [2, 1, -1]] }] },
  'id7-lattice-corner-edge': { kind: 'fails', cases: () => [
    { A: C4, B: [rc(1, 5), rc(5, 1), rc(5, 9), rc(9, 5)], grid: toGrid(G1), cert: [[1, 1, 1], [2, 2, 1], [1, 2, -1], [2, 1, -1]] }] },
};

// multiset helpers shared by figures and tests
export const countsOf = (g, cells) => { const n = new Array(10).fill(0); for (const i of cells) n[g[i]]++; return n; };
export const sortedDigits = (g, cells) => cells.map(i => g[i]).sort((a, b) => a - b);
export const caseHolds = (g, c) => { const a = countsOf(g, c.A), b = countsOf(g, c.B); for (let d = 1; d <= 9; d++) if (a[d] !== b[d] + (c.s || 0)) return false; return true; };

// ---- JIGSAW ----------------------------------------------------------------------
// A layout is 81 region numbers 0..8. Layout 'S' is the usual boxes, 'A' keeps
// the centre box as a region and bends the rest, 'B' bends the centre too.
const strip = rows => [...rows.join('')].map(Number);
export const JIG = {
  S: strip(['000111222', '000111222', '000111222', '333444555', '333444555', '333444555', '666777888', '666777888', '666777888']),
  A: strip(['000011222', '000011222', '011111222', '333444855', '333444855', '633444885', '637777855', '667777855', '666667888']),
  B: strip(['000111222', '000111225', '003111225', '033344255', '334444255', '333444555', '667777778', '667678888', '666678888']),
};
export const JIG_SEEDS = { A: { seed: 1, steps: 40, freezeCentre: true }, B: { seed: 2, steps: 40, freezeCentre: false } };
const nb4 = i => { const r = Math.floor(i / 9), c = i % 9, o = []; if (r > 0) o.push(i - 9); if (r < 8) o.push(i + 9); if (c > 0) o.push(i - 1); if (c < 8) o.push(i + 1); return o; };
const regionConnected = (lay, k) => {
  const cs = []; for (let i = 0; i < 81; i++) if (lay[i] === k) cs.push(i);
  if (!cs.length) return false;
  const seen = new Set([cs[0]]), st = [cs[0]];
  while (st.length) { const x = st.pop(); for (const y of nb4(x)) if (lay[y] === k && !seen.has(y)) { seen.add(y); st.push(y); } }
  return seen.size === cs.length;
};
// 9 regions of 9 cells, each connected through shared edges.
export function validateJigsaw(lay) {
  if (!Array.isArray(lay) || lay.length !== 81) return false;
  for (let k = 0; k < 9; k++) if (lay.filter(v => v === k).length !== 9 || !regionConnected(lay, k)) return false;
  return true;
}
// Start from the boxes; repeat: move one cell a to the neighbouring region Y and one cell c of Y back to X.
export function genJigsaw(seed, steps, freezeCentre = false) {
  const r = E.rng(seed), lay = Array.from({ length: 81 }, (_, i) => E.boxOf(i));
  const frozen = new Set(freezeCentre ? rect(4, 6, 4, 6) : []);
  let done = 0, tries = 0;
  while (done < steps && tries < 200000) {
    tries++;
    const a = Math.floor(r() * 81); if (frozen.has(a)) continue;
    const nbs = nb4(a), b = nbs[Math.floor(r() * nbs.length)];
    if (frozen.has(b) || lay[a] === lay[b]) continue;
    const X = lay[a], Y = lay[b], cand = [];
    for (let c = 0; c < 81; c++) if (c !== a && lay[c] === Y && !frozen.has(c) && nb4(c).some(n => lay[n] === X && n !== a)) cand.push(c);
    if (!cand.length) continue;
    const c = cand[Math.floor(r() * cand.length)];
    lay[a] = Y; lay[c] = X;
    if (regionConnected(lay, X) && regionConnected(lay, Y)) done++; else { lay[a] = X; lay[c] = Y; }
  }
  return lay;
}
// The 27 houses of a layout: 9 rows, 9 columns, 9 regions.
export function jigsawHouses(lay) {
  const h = E.HOUSES.slice(0, 18).map(x => x.slice()), reg = Array.from({ length: 9 }, () => []);
  lay.forEach((k, i) => reg[k].push(i));
  return h.concat(reg);
}
export function isValidJigsaw(g, lay) {
  return jigsawHouses(lay).every(h => { let m = 0; for (const i of h) { if (g[i] < 1 || g[i] > 9) return false; m |= 1 << g[i]; } return m === 0x3fe; });
}
// A random solved grid of a layout (depth-first, fewest candidates first). null when the node limit is hit.
export function solveJigsaw(lay, r = Math.random, limit = 100000) {
  const hs = jigsawHouses(lay), g = new Array(81).fill(0), used = new Array(27).fill(0), ch = Array.from({ length: 81 }, () => []);
  hs.forEach((h, k) => h.forEach(i => ch[i].push(k)));
  const ord = Array.from({ length: 81 }, () => E.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], r));
  let nodes = 0;
  const go = () => {
    if (++nodes > limit) return false;
    let best = -1, bm = 0, bn = 10;
    for (let i = 0; i < 81; i++) {
      if (g[i]) continue;
      let u = 0; for (const k of ch[i]) u |= used[k];
      const m = ~u & 0x3fe; let n = 0; for (let x = m; x; x &= x - 1) n++;
      if (n < bn) { best = i; bm = m; bn = n; if (n <= 1) break; }
    }
    if (best < 0) return true;
    if (!bn) return false;
    for (const d of ord[best]) {
      const m = 1 << d; if (!(bm & m)) continue;
      g[best] = d; for (const k of ch[best]) used[k] |= m;
      if (go()) return true;
      g[best] = 0; for (const k of ch[best]) used[k] &= ~m;
    }
    return false;
  };
  return go() ? g : null;
}
export const CENTRE = rect(4, 6, 4, 6);
export const jigsawCase = key => ({ A: RING, B: K16, s: 0, layout: JIG[key] });
export const centreRegionLambda = lay => {            // C3..C7 - R1,R2,R8,R9 - the region that is the centre square
  const k = lay[rc(5, 5)], l = lam([1, 2, 8, 9], range(3, 7), [], [-1, 1, 0]); l[18 + k] -= 1; return l;
};
// A filled grid of layout B (rows, columns and B's regions all hold 1..9) on which ring and corners differ,
// and a signed pattern y with zero sum on every row, column and region but y.(1ring - 1corners) = 1.
export const JIG_COUNTER = {
  grid: toGrid('365984271941327568273156489826435917187649325759218643498572136634891752512763894'),
  cert: [[4, 3, 1], [7, 4, 1], [4, 4, -1], [7, 3, -1]],
};

// ============================================================================
//  FIGURES (browser only)
// ============================================================================
const el = (tag, attrs = {}, kids = []) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k === 'html') n.innerHTML = v; else n.setAttribute(k, v); }
  for (const c of [].concat(kids)) if (c) n.append(c);
  return n;
};
const swatch = (kind, color) => el('i', { class: 'sid-sw', style: `background:${color || FILL[kind]};border-color:${color ? color : TXT[kind]}` });
const legendItem = (kind, text, color) => el('li', {}, [swatch(kind, color), el('span', { text })]);

// A board: a canvas inside a square, a GridView over it.
function board(onTap, labels = true) {
  const cv = el('canvas', { 'aria-label': 'Sudoku grid' });
  const wrap = el('div', { class: 'sid-board' }, cv);
  const view = new GridView(cv, { labels, onTap });
  return { wrap, view };
}
// One figure shell: board on the left (top on a phone), controls on the right.
function shell(host, { labels = true, onTap = null } = {}) {
  const b = board(onTap, labels);
  const seg = el('div', { class: 'sid-seg' }), legend = el('ul', { class: 'sid-legend' }), lists = el('div', { class: 'sid-lists' }), hint = el('p', { class: 'sid-hint' }), btns = el('div', { class: 'sid-btns' });
  host.replaceChildren(el('div', { class: 'sid-demo' }, [b.wrap, el('div', { class: 'sid-side' }, [seg, legend, lists, hint, btns])]));
  return { view: b.view, seg, legend, lists, hint, btns };
}
const segButtons = (seg, items, on) => {
  seg.replaceChildren(...items.map(([key, label], i) => el('button', { type: 'button', 'data-k': key, class: i ? '' : 'on', text: label })));
  seg.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; for (const x of seg.children) x.classList.toggle('on', x === b); on(b.dataset.k); });
};
const digitsRow = (cls, label, ds) => `<div class="sid-row"><span class="sid-lab ${cls}">${label} (${ds.length})</span><span class="sid-digs ${cls}">${ds.join('') || '∅'}</span></div>`;
// Lists for a case: A, B (+ s copies of D), verdict.
function listsFor(g, c, names = ['A', 'B']) {
  const a = sortedDigits(g, c.A), b = sortedDigits(g, c.B).concat(...Array.from({ length: Math.max(0, c.s || 0) }, () => [1, 2, 3, 4, 5, 6, 7, 8, 9])).sort((x, y) => x - y);
  const a2 = (c.s || 0) < 0 ? a.concat(...Array.from({ length: -c.s }, () => [1, 2, 3, 4, 5, 6, 7, 8, 9])).sort((x, y) => x - y) : a;
  const ok = a2.join('') === b.join('');
  const bl = (c.s || 0) > 0 ? `${names[1]} + ${c.s}·D` : names[1], al = (c.s || 0) < 0 ? `${names[0]} + ${-c.s}·D` : names[0];
  return digitsRow('sid-ta', al, a2) + digitsRow('sid-tb', bl, b) +
    `<div class="sid-row"><span class="${ok ? 'sid-ok' : 'sid-bad'}">${ok ? 'Same digits, same counts.' : 'Different multisets.'}</span></div>`;
}
const layerSpec = (g, layers, extra = {}) => {
  const fill = new Array(81).fill(null);
  for (const [cells, kind] of layers) for (const i of cells) fill[i] = FILL[kind];
  return Object.assign({ digits: g, fill }, extra);
};

const FIGURES = {
  // Example 1
  'corner-box'(host, ctx) {
    const S = shell(host); let g = E.randomGrid(ctx.R);
    const c = IDENTITIES['id1-corner-box'].cases()[0];
    S.legend.append(legendItem('a', '𝒜: rows 1–3 outside box 1'), legendItem('b', 'ℬ: columns 1–3 outside box 1'), legendItem('x', 'Box 1 (in both sums, cancels)'));
    const draw = () => { S.view.set(layerSpec(g, [[BOX1, 'x'], [c.A, 'a'], [c.B, 'b']])); S.lists.innerHTML = listsFor(g, c, ['𝒜', 'ℬ']); };
    S.hint.textContent = 'Each side holds every digit exactly twice.';
    S.btns.append(el('button', { type: 'button', class: 'acc', text: 'New grid' }));
    S.btns.firstChild.onclick = () => { g = E.randomGrid(ctx.R); draw(); };
    draw();
  },
  // Example 2
  'rows-cols'(host, ctx) {
    let g = E.randomGrid(ctx.R), I = new Set([1, 2, 3]), J = new Set([1, 2, 3]);
    const S = shell(host, { onTap(t) { if (t.house == null) return; const s = t.house < 9 ? I : J, n = (t.house % 9) + 1; s.has(n) ? s.delete(n) : s.add(n); draw(); } });
    S.legend.append(legendItem('a', 'A = I × Jᶜ: chosen rows, other columns'), legendItem('b', 'B = Iᶜ × J: other rows, chosen columns'), legendItem('x', 'I × J: in both sums, cancels'));
    const PRE = [['b1', 'Band 1, stack 1'], ['b12', 'Bands 1–2, stacks 1–2'], ['odd', 'Rows 1 4 7, cols 2 5 8'], ['two', 'Rows 2 3, cols 5 9'], ['un', 'Rows 1 2, cols 1 2 3']];
    const sets = { b1: [[1, 2, 3], [1, 2, 3]], b12: [range(1, 6), range(1, 6)], odd: [[1, 4, 7], [2, 5, 8]], two: [[2, 3], [5, 9]], un: [[1, 2], [1, 2, 3]] };
    segButtons(S.seg, PRE, k => { I = new Set(sets[k][0]); J = new Set(sets[k][1]); draw(); });
    const draw = () => {
      const Ia = [...I].sort((a, b) => a - b), Ja = [...J].sort((a, b) => a - b), c = rowsCols(Ia, Ja);
      const rowLab = range(1, 9).map(n => I.has(n) ? { text: String(n), color: TXT.row } : null), colLab = range(1, 9).map(n => J.has(n) ? { text: String(n), color: TXT.col } : null);
      S.view.set(layerSpec(g, [[cross(Ia, Ja), 'x'], [c.A, 'a'], [c.B, 'b']], { rowLab, colLab }));
      S.lists.innerHTML = listsFor(g, c, ['A', 'B']);
      S.hint.textContent = Ia.length === Ja.length ? `|I| = |J| = ${Ia.length}: A and B are equal.` : `|I| = ${Ia.length}, |J| = ${Ja.length}: A has ${c.A.length} cells, B has ${c.B.length}, so they cannot be equal. The counts differ by ${Math.abs(c.s)} of each digit.`;
    };
    S.btns.append(el('button', { type: 'button', class: 'acc', text: 'New grid' }), el('span', { class: 'sid-note', text: 'Tap a row or column number to add or remove it.' }));
    S.btns.firstChild.onclick = () => { g = E.randomGrid(ctx.R); draw(); };
    draw();
  },
  // Example 3
  'rings'(host, ctx) {
    const S = shell(host); let g = E.randomGrid(ctx.R);
    const V = {
      phisto: { label: 'Phistomefel', c: offsetRing(range(3, 7), range(3, 7), 5), hole: boxCells(5), note: 'Rows 3–7 and columns 3–7 hold box 5.' },
      offset: { label: 'Offset', c: offsetRing(range(2, 6), range(3, 7), 5), hole: boxCells(5), note: 'Rows 2–6, columns 3–7: still holds box 5, so it still works.' },
      corner: { label: 'Corner', c: offsetRing(range(1, 5), range(1, 5), 1), hole: boxCells(1), note: 'The 5 × 5 square in the corner minus box 1 equals the 4 × 4 block opposite.' },
      two: { label: 'Two rings', c: IDENTITIES['id3-two-ring'].cases()[0], hole: boxCells(5), note: 'The 7 × 7 square minus box 5: 40 cells = the 4 corner cells plus every digit four times.' },
    };
    let key = 'phisto';
    S.legend.append(legendItem('a', 'A: the ring, 5 × 5 minus a box'), legendItem('b', 'B: the cells outside both the rows and columns'), legendItem('hole', 'The box that is removed'));
    segButtons(S.seg, Object.entries(V).map(([k, v]) => [k, v.label]), k => { key = k; draw(); });
    const draw = () => {
      const v = V[key], c = v.c;
      S.view.set(layerSpec(g, [[v.hole, 'hole'], [c.A, 'a'], [c.B, 'b']]));
      S.lists.innerHTML = listsFor(g, c, ['A', 'B']);
      S.hint.textContent = v.note;
    };
    S.btns.append(el('button', { type: 'button', class: 'acc', text: 'New grid' }));
    S.btns.firstChild.onclick = () => { g = E.randomGrid(ctx.R); draw(); };
    draw();
  },
  // Example 4
  'corner-edge'(host, ctx) {
    const S = shell(host); let g = E.randomGrid(ctx.R);
    const V = {
      boxes: { label: 'Corner and edge boxes', c: IDENTITIES['id4-corner-edge-boxes'].cases()[0], hint: 'Four corner boxes against four edge boxes: each is four of every digit.', la: 'A: boxes 1, 3, 7, 9', lb: 'B: boxes 2, 4, 6, 8' },
      bars: { label: 'Bars', c: IDENTITIES['id4-bars'].cases()[0], hint: 'Top and bottom bars against left and right bars. The 16 corner cells are in both and cancel.', la: 'A: rows 1, 2, 8, 9 between columns 3 and 7', lb: 'B: columns 1, 2, 8, 9 between rows 3 and 7' },
    };
    let key = 'boxes';
    segButtons(S.seg, Object.entries(V).map(([k, v]) => [k, v.label]), k => { key = k; draw(); });
    const draw = () => {
      const v = V[key];
      S.legend.replaceChildren(legendItem('a', v.la), legendItem('b', v.lb));
      S.view.set(layerSpec(g, [[v.c.A, 'a'], [v.c.B, 'b']])); S.lists.innerHTML = listsFor(g, v.c, ['A', 'B']); S.hint.textContent = v.hint;
    };
    S.btns.append(el('button', { type: 'button', class: 'acc', text: 'New grid' }));
    S.btns.firstChild.onclick = () => { g = E.randomGrid(ctx.R); draw(); };
    draw();
  },
  // Example 5
  'fish'(host, ctx) {
    let g = E.randomGrid(ctx.R), k = 2, d = 1, I = [1, 2];
    const S = shell(host, { onTap(t) {
      if (t.house != null && t.house < 9) { const n = t.house + 1; I = I.includes(n) ? I.filter(x => x !== n) : I.concat(n); while (I.length > k) I.shift(); draw(); }
    } });
    S.legend.append(legendItem('a', 'A = I × Jᶜ: chosen rows, outside the digit’s columns'), legendItem('b', 'B = Iᶜ × J: the digit’s columns, outside the chosen rows'), legendItem('x', 'I × J: where the k digits sit'));
    segButtons(S.seg, [['2', 'X-wing (k = 2)'], ['3', 'Swordfish (k = 3)']], v => { k = +v; I = shuffleN(k); draw(); });
    const shuffleN = n => E.shuffle(range(1, 9), ctx.R).slice(0, n).sort((a, b) => a - b);
    const digitBar = el('div', { class: 'sid-seg sid-digits' }, range(1, 9).map(n => el('button', { type: 'button', class: n === 1 ? 'on' : '', 'data-d': n, text: String(n) })));
    digitBar.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; d = +b.dataset.d; for (const x of digitBar.children) x.classList.toggle('on', x === b); draw(); });
    S.seg.after(digitBar);
    const draw = () => {
      I = I.slice().sort((a, b) => a - b); while (I.length < k) I.push(range(1, 9).find(n => !I.includes(n)));
      I.sort((a, b) => a - b);
      const J = [...new Set(I.map(r => (g.indexOf(d, 9 * (r - 1)) % 9) + 1))].sort((a, b) => a - b);
      const c = rowsCols(I, J), S_d = g.map((v, i) => v === d ? i : -1).filter(i => i >= 0);
      const inA = S_d.filter(i => c.A.includes(i)).length, inB = S_d.filter(i => c.B.includes(i)).length;
      const ink = g.map(v => v === d ? COL.m5 : COL.dim), mark = g.map(v => v === d ? 2 : 0), given = g.map(v => v === d);
      S.view.set(layerSpec(g, [[cross(I, J), 'x'], [c.A, 'a'], [c.B, 'b']], { ink, mark, given, rowLab: range(1, 9).map(n => I.includes(n) ? { text: String(n), color: TXT.row } : null), colLab: range(1, 9).map(n => J.includes(n) ? { text: String(n), color: TXT.col } : null) }));
      S.lists.innerHTML = `<div class="sid-row"><span class="sid-lab">Rows I</span><span class="sid-digs">${I.join(' ')}</span></div><div class="sid-row"><span class="sid-lab">Columns J</span><span class="sid-digs">${J.join(' ')}</span></div>` +
        `<div class="sid-row"><span class="sid-lab sid-ta">${d} in A</span><span class="sid-digs sid-ta">${inA}</span></div><div class="sid-row"><span class="sid-lab sid-tb">${d} in B</span><span class="sid-digs sid-tb">${inB}</span></div>` +
        `<div class="sid-row"><span class="${J.length === k && inA === 0 && inB === 0 ? 'sid-ok' : 'sid-bad'}">${J.length === k ? `The ${k} copies of ${d} in rows I fill exactly columns J, so ${d} is nowhere else in those columns.` : 'Pick k different rows.'}</span></div>`;
      S.hint.textContent = 'Tap row numbers to choose the rows, a digit button to choose the digit.';
    };
    S.btns.append(el('button', { type: 'button', class: 'acc', text: 'New grid' }));
    S.btns.firstChild.onclick = () => { g = E.randomGrid(ctx.R); draw(); };
    draw();
  },
  // Example 6
  'jigsaw'(host, ctx) {
    let key = 'A', mode = 'ring', g = null;
    const S = shell(host, { labels: false });
    // a view that draws region borders instead of box lines
    const view = S.view;
    view.draw = function () {
      const c = this.canvas, r = c.getBoundingClientRect(), dpr = Math.min(3, devicePixelRatio || 1);
      if (!r.width) return;
      const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      const gx = c.getContext('2d'); gx.setTransform(dpr, 0, 0, dpr, 0, 0); gx.clearRect(0, 0, r.width, r.height);
      this.L = drawJigsaw(gx, { x: 2, y: 2, w: r.width - 4, h: r.height - 4 }, JIG[key], this.spec);
    };
    segButtons(S.seg, [['S', 'Boxes'], ['A', 'Jigsaw A'], ['B', 'Jigsaw B']], k => { key = k; g = null; draw(); });
    S.seg.children[0].classList.remove('on'); S.seg.children[1].classList.add('on');
    const modeBar = el('div', { class: 'sid-seg' }, [el('button', { type: 'button', class: 'on', 'data-m': 'ring', text: 'Ring and corners' }), el('button', { type: 'button', 'data-m': 'reg', text: 'Regions' })]);
    modeBar.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; mode = b.dataset.m; for (const x of modeBar.children) x.classList.toggle('on', x === b); draw(); });
    S.seg.after(modeBar);
    const draw = () => {
      const lay = JIG[key];
      if (!g) g = key === 'S' ? E.randomGrid(ctx.R) : (solveJigsaw(lay, ctx.R) || E.randomGrid(ctx.R));
      const Mset = CENTRE, cA = { A: RING, B: K16, s: 0 };
      const same = (() => { const a = countsOf(g, RING), b = countsOf(g, K16); return a.every((v, i) => v === b[i]); })();
      const mOnce = countsOf(g, Mset).slice(1).every(v => v === 1);
      if (mode === 'ring') {
        S.legend.replaceChildren(legendItem('a', 'ℛ: the ring (16 cells)'), legendItem('b', '𝒦: the four corner blocks (16 cells)'), legendItem('hole', 'M: the centre 3 × 3 square'));
        S.view.set({ digits: g, fill: layerSpec(g, [[Mset, 'hole'], [RING, 'a'], [K16, 'b']]).fill });
      } else {
        S.legend.replaceChildren(...REGION_FILL.map((f, k) => el('li', {}, [el('i', { class: 'sid-sw', style: `background:${f};border-color:${REGION_HUES[k]}` }), el('span', { text: `Region ${k + 1}` })])));
        S.view.set({ digits: g, fill: JIG[key].map(k => REGION_FILL[k]) });
      }
      S.lists.innerHTML = listsFor(g, cA, ['ℛ', '𝒦']) + `<div class="sid-row"><span class="${mOnce ? 'sid-ok' : 'sid-bad'}">${mOnce ? 'M holds each digit once.' : 'M repeats a digit.'}</span></div>`;
      S.hint.textContent = key === 'S' ? 'The usual boxes.' : key === 'A' ? 'The centre square is a region: the ring equals the corners in every grid.' : 'The centre square is not a region: new grids often break the ring.';
    };
    S.btns.append(el('button', { type: 'button', class: 'acc', text: 'New grid' }), el('button', { type: 'button', text: 'Show a failing grid', 'data-fail': '1' }));
    S.btns.children[0].onclick = () => { g = null; draw(); };
    S.btns.children[1].onclick = () => { key = 'B'; mode = 'ring'; g = JIG_COUNTER.grid; for (const x of S.seg.children) x.classList.toggle('on', x.dataset.k === 'B'); for (const x of modeBar.children) x.classList.toggle('on', x.dataset.m === 'ring'); draw(); };
    draw();
  },
  // Example 7
  'counter'(host, ctx) {
    const S = shell(host);
    const V = {
      'id7-rows12-box': { label: 'Rows vs columns, box removed', la: 'A: rows 1–2 outside box 1', lb: 'B: columns 1–2 outside box 1', hole: BOX1 },
      'id7-shifted-hole': { label: 'Ring, shifted hole', la: 'A: square rows 2–6, cols 2–6, minus rows 2–4, cols 2–4', lb: 'B: the 16 cells in rows and columns 1, 7, 8, 9', hole: rect(2, 4, 2, 4) },
      'id7-lattice-corner-edge': { label: 'Corner and edge cells', la: 'A: the 4 corner cells of the grid', lb: 'B: the 4 edge-middle cells', hole: [] },
    };
    let key = 'id7-rows12-box';
    segButtons(S.seg, Object.entries(V).map(([k, v]) => [k, v.label]), k => { key = k; draw(); });
    const draw = () => {
      const v = V[key], c = IDENTITIES[key].cases()[0], g = c.grid;
      S.legend.replaceChildren(legendItem('a', v.la), legendItem('b', v.lb), ...(v.hole.length ? [legendItem('hole', 'The removed square')] : []));
      S.view.set(layerSpec(g, [[v.hole, 'hole'], [c.A, 'a'], [c.B, 'b']]));
      S.lists.innerHTML = listsFor(g, { A: c.A, B: c.B, s: 0 }, ['A', 'B']);
      S.hint.textContent = 'A valid sudoku on which the two sets hold different digits.';
    };
    draw();
  },
};

// Jigsaw painter: region colours or set colours as fills, a thick line where two cells have different regions.
function drawJigsaw(g, box, lay, spec = {}) {
  const L = layoutGrid(box, false), { cs, x0, y0 } = L;
  g.save();
  g.fillStyle = COL.cell; g.fillRect(x0, y0, 9 * cs, 9 * cs);
  for (let i = 0; i < 81; i++) { const f = spec.fill && spec.fill[i]; if (f) { g.fillStyle = f; g.fillRect(x0 + (i % 9) * cs, y0 + Math.floor(i / 9) * cs, cs, cs); } }
  g.lineWidth = Math.max(1, cs * 0.025); g.strokeStyle = COL.line; g.beginPath();
  for (let k = 1; k < 9; k++) { g.moveTo(x0 + k * cs, y0); g.lineTo(x0 + k * cs, y0 + 9 * cs); g.moveTo(x0, y0 + k * cs); g.lineTo(x0 + 9 * cs, y0 + k * cs); }
  g.stroke();
  g.lineWidth = Math.max(1.5, cs * 0.06); g.strokeStyle = COL.thick; g.beginPath();
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const i = 9 * r + c, x = x0 + c * cs, y = y0 + r * cs;
    if (c === 0) { g.moveTo(x, y); g.lineTo(x, y + cs); }
    if (r === 0) { g.moveTo(x, y); g.lineTo(x + cs, y); }
    if (c === 8 || lay[i] !== lay[i + 1]) { g.moveTo(x + cs, y); g.lineTo(x + cs, y + cs); }
    if (r === 8 || lay[i] !== lay[i + 9]) { g.moveTo(x, y + cs); g.lineTo(x + cs, y + cs); }
  }
  g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = COL.ink;
  g.font = `400 ${Math.round(cs * 0.56)}px Inter, system-ui, sans-serif`;
  for (let i = 0; i < 81; i++) if (spec.digits && spec.digits[i]) g.fillText(String(spec.digits[i]), x0 + (i % 9) * cs + cs / 2, y0 + Math.floor(i / 9) * cs + cs * 0.54);
  g.restore();
  return L;
}

// Build every figure under rootEl; typeset each lazy section when it nears the screen.
export function mount(rootEl, { typeset = true, seed = (Date.now() & 0xffffff) + 7 } = {}) {
  const style = rootEl.style;
  for (const k of ['a', 'b', 'x', 'hole']) style.setProperty(`--sid-${k}-fill`, FILL[k]), style.setProperty(`--sid-${k}`, TXT[k]);
  const ctx = { R: E.rng(seed) };
  for (const host of rootEl.querySelectorAll('[data-fig]')) {
    const f = FIGURES[host.dataset.fig];
    if (f) f(host, ctx);
  }
  if (typeset) {
    const secs = [...rootEl.querySelectorAll('[data-mathjax-lazy]')];
    const run = s => { if (s.dataset.mathjaxDone) return; s.dataset.mathjaxDone = '1'; typesetAll(s); };
    if (typeof IntersectionObserver === 'undefined') secs.forEach(run);
    else {
      const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); run(e.target); } }, { rootMargin: '600px 0px' });
      secs.forEach(s => io.observe(s));
    }
  }
  return { figures: rootEl.querySelectorAll('[data-fig]').length };
}
