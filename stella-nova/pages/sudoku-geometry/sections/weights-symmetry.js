// ============================================================================
//  SUDOKU GEOMETRY  ·  sections/weights-symmetry.js
// ----------------------------------------------------------------------------
//  Two groups of figures for weights-symmetry.html:
//    A  the weighted house theorem as linear algebra: weightings with negative
//       weights, the 27 house vectors in R^81, their rank (21) and their six
//       relations (nullity 27 - 21 = 6)
//    B  the symmetry group of sudoku: 2 * 6^8 = 3 359 232 position moves,
//       times 9! relabellings; how it acts on identities (orbit, stabiliser)
//
//  EXPORTS
//    mount(rootEl)   fill and wire the figures inside rootEl (the fragment)
//    the rest is pure logic with no DOM, used by tests-weights-symmetry.mjs:
//      houseVectors, rankExact, nullspaceExact, GALLERY, RELATIONS,
//      cellGens, schreierSims, rowGroup, orbitOf, stabiliserCount, ...
//
//  MathJax: each <section data-mathjax-lazy> typesets its TeX when it first
//  scrolls near the screen (IntersectionObserver; without it, at mount).
//
//  GREP MAP
//    grep -n 'LINEAR ALGEBRA'  exact rank and kernel (BigInt)
//    grep -n 'GALLERY'         the weightings of figure A1
//    grep -n 'RELATIONS'       the relations of figure A2
//    grep -n 'GROUP'           generators, Schreier-Sims, orbits, stabilisers
//    grep -n 'export function mount'  the figures
// ============================================================================
import * as E from '../engine.js';
import { GridView, COL } from '../grid.js';
import { typeset } from '../../../lib/sci-math.js';

// ---- LINEAR ALGEBRA (exact, BigInt) -----------------------------------------

// The 27 incidence vectors 1_H in {0,1}^81 (rows, columns, boxes).
export const houseVectors = () => E.HOUSES.map(cells => { const v = new Array(81).fill(0); for (const i of cells) v[i] = 1; return v; });

const bgcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };

// Reduced row echelon form over the rationals, integer rows only: a row is
// scaled instead of divided. rows: array of arrays of numbers/BigInt.
// Returns { rows (BigInt), pivots (column of each non-zero row) }.
function rref(matrix) {
  const A = matrix.map(r => r.map(BigInt)), m = A.length, n = m ? A[0].length : 0, pivots = [];
  let r = 0;
  for (let c = 0; c < n && r < m; c++) {
    let p = -1; for (let i = r; i < m; i++) if (A[i][c] !== 0n) { p = i; break; }
    if (p < 0) continue;
    [A[r], A[p]] = [A[p], A[r]];
    for (let i = 0; i < m; i++) {
      if (i === r || A[i][c] === 0n) continue;
      const a = A[r][c], b = A[i][c];
      A[i] = A[i].map((v, j) => v * a - A[r][j] * b);
      let g = 0n; for (const v of A[i]) g = bgcd(g, v);
      if (g > 1n) A[i] = A[i].map(v => v / g);
    }
    pivots.push(c); r++;
  }
  return { rows: A.slice(0, r), pivots };
}

// Rank of a matrix given as an array of rows.
export const rankExact = matrix => rref(matrix).pivots.length;

// Basis of { x : A x = 0 } as integer vectors (Numbers), one per free column.
export function nullspaceExact(matrix) {
  const n = matrix[0].length, { rows, pivots } = rref(matrix), free = [];
  for (let c = 0; c < n; c++) if (!pivots.includes(c)) free.push(c);
  return free.map(f => {
    let L = 1n; for (let i = 0; i < rows.length; i++) { const P = rows[i][pivots[i]]; L = L * (P < 0n ? -P : P) / bgcd(L, P); }
    const x = new Array(n).fill(0n); x[f] = L;
    for (let i = 0; i < rows.length; i++) x[pivots[i]] = -rows[i][f] * L / rows[i][pivots[i]];
    let g = 0n; for (const v of x) g = bgcd(g, v);
    return x.map(v => Number(v / g));
  });
}

// M as 81 rows (cells) x 27 columns (houses); M lambda = w_lambda.
export function houseMatrix() {
  const V = houseVectors();
  return Array.from({ length: 81 }, (_, i) => V.map(v => v[i]));
}
export const applyM = (lambda, M = houseMatrix()) => M.map(row => row.reduce((s, a, h) => s + a * lambda[h], 0));

// ---- weightings --------------------------------------------------------------

const Z = () => new Array(27).fill(0);
const lam = (pos, neg, mult = {}) => { const l = Z(); for (const h of pos) l[h] += 1; for (const h of neg) l[h] -= 1; for (const [h, v] of Object.entries(mult)) l[h] += v; return l; };
const Rr = n => n - 1, Cc = n => 8 + n, Bb = n => 17 + n;
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k);

// GALLERY: expect = { s, plusCells, minusCells } for the test; the figure
// text quotes the computed values, never these.
export const GALLERY = [
  { id: 'band', name: 'Band = its boxes', lambda: lam([Rr(1), Rr(2), Rr(3)], [Bb(1), Bb(2), Bb(3)]),
    expect: { s: 0, plusCells: 0, minusCells: 0 },
    note: 'Three rows against the three boxes that cover the same 27 cells. Every cell has weight 0, so nothing is said about digits: this is a relation among the vectors (next figure).' },
  { id: 'boxes', name: 'Boxes against boxes', lambda: lam([Bb(1), Bb(5), Bb(9)], [Rr(1), Rr(2), Rr(3)]),
    expect: { s: 0, plusCells: 18, minusCells: 18 },
    note: 'Box 1 cancels against its three rows. What is left: boxes 5 and 9 hold the digits of boxes 2 and 3.' },
  { id: 'double', name: 'Double box', lambda: lam([], [Rr(4), Rr(5), Rr(6)], { [Bb(5)]: 2 }),
    expect: { s: -1, plusCells: 9, minusCells: 18 },
    note: 'Weight 2 on box 5 and −1 on the three rows of its band. The sum of λ is −1: the 18 cells of the band outside the box hold every digit once more than the box does.' },
  { id: 'coef', name: 'Weights 3, −2, −1', lambda: lam([], [], { [Rr(5)]: 3, [Cc(5)]: -2, [Bb(5)]: -1 }),
    expect: { s: 0, plusCells: 8, minusCells: 12, mult: 22 },
    note: 'Row 5 with weight 3, column 5 with −2, box 5 with −1. Cells carry weights 3, 2, −1, −2 and −3 (the badges). The sum of λ is 0: counted with multiplicity both sides hold every digit equally often.' },
  { id: 'checker', name: 'Checker', lambda: (() => { const l = Z(); for (let k = 0; k < 9; k++) { l[k] = k % 2 ? -1 : 1; l[9 + k] = k % 2 ? 1 : -1; } return l; })(),
    expect: { s: 0, plusCells: 20, minusCells: 20 },
    note: 'Odd rows +1, even rows −1, odd columns −1, even columns +1. A cell weighs ε(row) − ε(column): 0, +2 or −2. Odd rows × even columns against even rows × odd columns.' },
  { id: 'cross', name: 'Cross', lambda: E.PRESETS[4].lambda.slice(),
    expect: { s: 4, plusCells: 36, minusCells: 0 },
    note: 'Middle band and middle stack, box 5 taken out twice. The sum of λ is 4: every digit sits four times in the 36 arm cells.' },
  { id: 'ring', name: 'Phistomefel ring', lambda: E.PRESETS[0].lambda.slice(),
    expect: { s: 0, plusCells: 16, minusCells: 16 },
    note: 'The ring against the corners, as on the page above.' },
];

// ---- RELATIONS ----------------------------------------------------------------
// Each relation says: the houses in `left` and the houses in `right` have the
// same sum of incidence vectors. As coefficient vectors, lambda = left - right
// lies in the kernel of M. basis: true for the six that form a basis.
export const RELATIONS = [
  ...[0, 1, 2].map(p => ({ id: `band${p + 1}`, basis: true, name: `Band ${p + 1}`,
    left: range(3 * p, 3 * p + 2), right: range(18 + 3 * p, 20 + 3 * p) })),
  ...[0, 1, 2].map(q => ({ id: `stack${q + 1}`, basis: true, name: `Stack ${q + 1}`,
    left: range(9 + 3 * q, 11 + 3 * q), right: [18 + q, 21 + q, 24 + q] })),
  { id: 'RB', basis: false, name: 'Σ rows = Σ boxes', left: range(0, 8), right: range(18, 26), combo: [1, 1, 1, 0, 0, 0] },
  { id: 'CB', basis: false, name: 'Σ columns = Σ boxes', left: range(9, 17), right: range(18, 26), combo: [0, 0, 0, 1, 1, 1] },
  { id: 'RC', basis: false, name: 'Σ rows = Σ columns', left: range(0, 8), right: range(9, 17), combo: [1, 1, 1, -1, -1, -1] },
];
export const relationLambda = r => { const l = Z(); for (const h of r.left) l[h] += 1; for (const h of r.right) l[h] -= 1; return l; };
// Eleven houses ... : dropping these six leaves 21 independent vectors.
export const DROPPED = [Rr(1), Rr(4), Rr(7), Cc(1), Cc(4), Cc(7)];

// ---- TeX ------------------------------------------------------------------------

const HCLS = h => (h < 9 ? 'm1' : h < 18 ? 'm4' : 'm5');
const HTEX = h => `\\class{${HCLS(h)}}{${'RCB'[Math.floor(h / 9)]}_{${(h % 9) + 1}}}`;
export function lambdaTex(lambda, { withS = true } = {}) {
  const parts = [];
  for (let h = 0; h < 27; h++) {
    const v = lambda[h]; if (!v) continue;
    const coef = Math.abs(v) === 1 ? '' : String(Math.abs(v));
    parts.push((v < 0 ? '-' : parts.length ? '+' : '') + coef + HTEX(h));
  }
  const s = lambda.reduce((a, b) => a + b, 0);
  if (!parts.length) return '\\lambda=0';
  return `\\lambda=${parts.join('')}` + (withS ? `,\\quad s=${s}` : '');
}
const sumTex = hs => hs.length > 4 ? `${HTEX(hs[0])}+\\dots+${HTEX(hs[hs.length - 1])}` : hs.map(HTEX).join('+');
export const relationTex = r => `${r.left.length === 3 ? r.left.map(HTEX).join('+') : sumTex(r.left)}=${r.right.length === 3 ? r.right.map(HTEX).join('+') : sumTex(r.right)}`;
export const permTex = pi => {
  const seen = new Set(), cyc = [];
  for (let d = 1; d <= 9; d++) { if (seen.has(d) || pi[d] === d) continue; const c = []; for (let x = d; !seen.has(x); x = pi[x]) { seen.add(x); c.push(x); } cyc.push(`(${c.join('\\,')})`); }
  return `\\pi=${cyc.join('') || '\\mathrm{id}'}`;
};

// ---- GROUP: position moves as permutations of the 81 cells -------------------------
// A cell permutation p sends cell i to cell p[i]. It acts on a weight vector
// by (p.w)[p[i]] = w[i], on a grid in the same way, and on houses by
// H -> p(H) (houseImage), so w_{p.lambda} = p.w_lambda.

const idPerm = n => Array.from({ length: n }, (_, i) => i);
export const compose = (a, b) => b.map(x => a[x]);                 // a after b
export const invert = p => { const q = new Array(p.length); p.forEach((x, i) => { q[x] = i; }); return q; };
const swapRows = (a, b) => { const p = idPerm(81); for (let c = 0; c < 9; c++) { p[9 * a + c] = 9 * b + c; p[9 * b + c] = 9 * a + c; } return p; };
const swapCols = (a, b) => { const p = idPerm(81); for (let r = 0; r < 9; r++) { p[9 * r + a] = 9 * r + b; p[9 * r + b] = 9 * r + a; } return p; };
const swapBands = (a, b) => { let p = idPerm(81); for (let k = 0; k < 3; k++) p = compose(swapRows(3 * a + k, 3 * b + k), p); return p; };
const swapStacks = (a, b) => { let p = idPerm(81); for (let k = 0; k < 3; k++) p = compose(swapCols(3 * a + k, 3 * b + k), p); return p; };
export const transposeP = () => { const p = idPerm(81); for (let i = 0; i < 81; i++) p[i] = 9 * (i % 9) + Math.floor(i / 9); return p; };

// Generators by kind. 'rows': the three transpositions inside each band
// (9 in all); 'bands': (1 2), (2 3); same for columns and stacks.
export function cellGens() {
  const g = { rows: [], cols: [], bands: [swapBands(0, 1), swapBands(1, 2)], stacks: [swapStacks(0, 1), swapStacks(1, 2)], transpose: [transposeP()] };
  for (let b = 0; b < 3; b++) for (const [x, y] of [[0, 1], [1, 2], [0, 2]]) { g.rows.push(swapRows(3 * b + x, 3 * b + y)); g.cols.push(swapCols(3 * b + x, 3 * b + y)); }
  return g;
}
export const allGens = () => Object.values(cellGens()).flat();

const HKEY = new Map(E.HOUSES.map((cells, h) => [cells.slice().sort((a, b) => a - b).join(','), h]));
// house index h' with p(H_h) = H_h' (throws if p does not map houses to houses)
export function housePerm(p) {
  return E.HOUSES.map(cells => {
    const k = HKEY.get(cells.map(i => p[i]).sort((a, b) => a - b).join(','));
    if (k === undefined) throw new Error('not a house');
    return k;
  });
}
export const actVec = (p, w) => { const o = new Array(w.length); for (let i = 0; i < w.length; i++) o[p[i]] = w[i]; return o; };

// Schreier-Sims (deterministic) on the points 0..n-1. Returns the group
// order as a BigInt, the base, the orbit sizes along it, and contains(p).
export function schreierSims(gens, n) {
  const id = idPerm(n), levels = [];
  const isId = p => p.every((x, i) => x === i);
  const orbit = lv => {
    lv.orb = new Map([[lv.b, id]]);
    const queue = [lv.b];
    while (queue.length) {
      const x = queue.shift(), ux = lv.orb.get(x);
      for (const s of lv.gens) { const y = s[x]; if (!lv.orb.has(y)) { lv.orb.set(y, compose(s, ux)); queue.push(y); } }
    }
  };
  const sift = (p, from) => {
    for (let i = from; i < levels.length; i++) {
      const u = levels[i].orb.get(p[levels[i].b]);
      if (!u) return [p, i];
      p = compose(invert(u), p);
    }
    return [p, levels.length];
  };
  const insert = g => {
    let i = 0; while (i < levels.length && g[levels[i].b] === levels[i].b) i++;
    if (i === levels.length) { const b = g.findIndex((x, k) => x !== k); levels.push({ b, gens: [], orb: null }); }
    for (let j = 0; j <= i; j++) { levels[j].gens.push(g); orbit(levels[j]); }
    return i;
  };
  for (const g of gens) if (!isId(g)) { const [h] = sift(g, 0); if (!isId(h)) insert(h); }
  for (let i = levels.length - 1; i >= 0;) {
    let again = false;
    outer: for (const [beta, u] of levels[i].orb) for (const s of levels[i].gens) {
      const sg = compose(invert(levels[i].orb.get(s[beta])), compose(s, u));
      const [h, j] = sift(sg, i + 1);
      if (!isId(h)) { i = insert(h); again = true; break outer; }
    }
    if (!again) i--;
  }
  let order = 1n; for (const lv of levels) order *= BigInt(lv.orb.size);
  return { order, base: levels.map(l => l.b), orbits: levels.map(l => l.orb.size), contains: p => isId(sift(p, 0)[0]) };
}

// The group as triples (sigma, tau, t): sigma and tau are the 1296 row and
// column permutations that keep bands (resp. stacks) together; the cell
// (r, c) goes to (sigma r, tau c), then to its transpose when t = 1.
export function rowGroup() {
  const S3 = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]], out = [];
  for (const bp of S3) for (const a of S3) for (const b of S3) for (const c of S3) {
    const ip = [a, b, c], s = new Array(9);
    for (let band = 0; band < 3; band++) for (let k = 0; k < 3; k++) s[3 * band + k] = 3 * bp[band] + ip[band][k];
    out.push(s);
  }
  return out;
}
export function cellPerm(s, u, t) {
  const p = new Array(81);
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) p[9 * r + c] = t ? 9 * u[c] + s[r] : 9 * s[r] + u[c];
  return p;
}
// house permutation of (s, u, t) without building the cell permutation
export function housePermST(s, u, t, out) {
  for (let r = 0; r < 9; r++) { out[r] = t ? 9 + s[r] : s[r]; out[9 + r] = t ? u[r] : 9 + u[r]; }
  for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++)
    out[18 + 3 * p + q] = 18 + (t ? 3 * Math.floor(u[3 * q] / 3) + Math.floor(s[3 * p] / 3) : 3 * Math.floor(s[3 * p] / 3) + Math.floor(u[3 * q] / 3));
  return out;
}
export const GROUP_GEO = 2n * 6n ** 8n;     // 3 359 232
export const GROUP_FULL = GROUP_GEO * 362880n;

// Stabiliser order by enumerating all 2 * 1296^2 elements. kind 'cells':
// vec has 81 entries, p.w = w. kind 'houses': vec has 27 entries.
export function stabiliserCount(vec, kind = 'cells') {
  const W = rowGroup(), hp = new Array(27);
  let count = 0;
  for (let t = 0; t < 2; t++) for (const s of W) for (const u of W) {
    let fix = true;
    if (kind === 'cells') {
      for (let r = 0; r < 9 && fix; r++) for (let c = 0; c < 9; c++) {
        const img = t ? 9 * u[c] + s[r] : 9 * s[r] + u[c];
        if (vec[img] !== vec[9 * r + c]) { fix = false; break; }
      }
    } else {
      housePermST(s, u, t, hp);
      for (let h = 0; h < 27; h++) if (vec[hp[h]] !== vec[h]) { fix = false; break; }
    }
    if (fix) count++;
  }
  return count;
}

// Orbit of a vector under the generators, by breadth-first search. Returns
// the list of vectors. act(p, v) moves a vector by a generator.
export function orbitOf(vec, gens, act) {
  const key = v => String.fromCharCode(...v.map(x => x + 64));
  const seen = new Map([[key(vec), vec]]), queue = [vec];
  while (queue.length) {
    const v = queue.pop();
    for (const g of gens) { const w = act(g, v), k = key(w); if (!seen.has(k)) { seen.set(k, w); queue.push(w); } }
  }
  return [...seen.values()];
}
export const wOrbit = (w, gens = allGens()) => orbitOf(w, gens, actVec);
export const lambdaOrbit = (l, gens = allGens()) => {
  const hps = gens.map(housePerm);
  return orbitOf(l, hps, (hp, v) => actVec(hp, v));
};
// The lambda that gives the moved weight vector: (p.lambda)[hp[h]] = lambda[h].
export const moveLambda = (p, l) => actVec(housePerm(p), l);

// A random element of G_geo as a cell permutation.
export function randomElement(r) {
  const W = rowGroup();
  return cellPerm(W[Math.floor(r() * W.length)], W[Math.floor(r() * W.length)], r() < 0.5 ? 1 : 0);
}

// ---- figures ---------------------------------------------------------------------------

const BAND_TINT = ['rgba(98,196,255,0.30)', 'rgba(255,214,102,0.30)', 'rgba(232,137,220,0.30)'];

export function mount(rootEl) {
  const q = k => rootEl.querySelector(`[data-ws="${k}"]`);
  const R = E.rng((Date.now() & 0xffffff) + 7);
  const fmt = v => (v > 0 ? '+' : '−') + Math.abs(v);

  // lazy MathJax: a section typesets when it first comes near the screen
  const pending = new Map();                       // section -> [[el, tex, opts]]
  const ready = new Set();
  const T = (el, tex, opts) => {
    const sec = el.closest('section');
    if (!sec || ready.has(sec)) { typeset(el, tex, opts); return; }
    if (!pending.has(sec)) pending.set(sec, []);
    const list = pending.get(sec), hit = list.find(x => x[0] === el);
    if (hit) { hit[1] = tex; hit[2] = opts; } else list.push([el, tex, opts]);
  };
  const wake = sec => {
    if (ready.has(sec)) return;
    ready.add(sec);
    for (const el of sec.querySelectorAll('[data-tex]:not([data-dyn])')) typeset(el, el.dataset.tex, { display: !('inline' in el.dataset) });
    for (const [el, tex, opts] of pending.get(sec) || []) typeset(el, tex, opts);
    pending.delete(sec);
  };
  const secs = [...rootEl.querySelectorAll('section[data-mathjax-lazy]')];
  let io = null;
  if (typeof IntersectionObserver === 'function') {
    io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { wake(e.target); io.unobserve(e.target); } }, { rootMargin: '600px 0px' });
    secs.forEach(s => io.observe(s));
  } else secs.forEach(wake);

  const pick = (seg, f) => seg.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    for (const x of seg.children) x.classList.toggle('on', x === b);
    f(b);
  });
  const lists = (rows, ok) => rows.map(([lab, cls, d]) => `<div class="ws-row"><span class="ws-lab ${cls}">${lab} (${d.length})</span><span class="ws-digs ${cls}">${d.join('') || '∅'}</span></div>`).join('') +
    `<div class="ws-row"><span class="${ok.good ? 'ws-ok' : 'ws-bad'}">${ok.text}</span></div>`;

  // ---- A1: weightings -------------------------------------------------------------
  if (q('gal-cv')) {
    let grid = E.randomGrid(R), cur = GALLERY[0];
    const view = new GridView(q('gal-cv'), { labels: true });
    q('gal-seg').innerHTML = GALLERY.map((g, k) => `<button data-k="${k}"${k ? '' : ' class="on"'}>${g.name}</button>`).join('');
    const render = () => {
      const l = cur.lambda, c = E.check(grid, l), cellsPlus = c.w.filter(v => v > 0).length, cellsMinus = c.w.filter(v => v < 0).length;
      view.set({
        digits: grid, w: c.w,
        badge: c.w.map(v => (Math.abs(v) > 1 ? fmt(v) : '')),
        rowLab: [...Array(9)].map((_, k) => l[k] ? { text: fmt(l[k]), color: COL.m1 } : null),
        colLab: [...Array(9)].map((_, k) => l[9 + k] ? { text: fmt(l[9 + k]), color: COL.m4 } : null),
        boxLab: [...Array(9)].map((_, k) => l[18 + k] ? { text: `B${k + 1} ${fmt(l[18 + k])}`, color: COL.m5 } : null),
      });
      T(q('gal-tex'), lambdaTex(l), { display: true });
      const sumW = c.w.reduce((a, b) => a + b, 0);
      T(q('gal-id'), `\\sum_c w(c)=${sumW}=9\\cdot${c.s},\\qquad \\sum_{c}w(c)[x(c)=d]=${c.s}\\ \\ (d=1,\\dots,9)`, { display: true });
      q('gal-note').textContent = `${cur.note} Here ${cellsPlus} cells have w > 0 and ${cellsMinus} have w < 0.`;
      q('gal-lists').innerHTML = lists([['X⁺ with multiplicity', 'm3', c.plus], ['X⁻ with multiplicity', 'm2', c.minus]],
        { good: c.holds, text: c.holds ? `Every digit: tally = ${c.s}. Holds on this grid.` : 'Fails on this grid.' });
    };
    pick(q('gal-seg'), b => { cur = GALLERY[+b.dataset.k]; render(); });
    q('gal-new').onclick = () => { grid = E.randomGrid(R); render(); };
    render();
  }

  // ---- A2: relations -----------------------------------------------------------------
  if (q('rel-cv')) {
    let cur = RELATIONS[0];
    const view = new GridView(q('rel-cv'), { labels: true });
    q('rel-seg').innerHTML = RELATIONS.map((r, k) => `<button data-k="${k}"${k ? '' : ' class="on"'}>${r.basis ? r.name : r.name}</button>`).join('');
    const render = () => {
      const side = (hs, sign) => hs.map(h => [h, sign]);
      const lab = new Array(27).fill(null);
      for (const [h, s] of [...side(cur.left, 1), ...side(cur.right, -1)]) lab[h] = { text: fmt(s), color: [COL.m1, COL.m4, COL.m5][Math.floor(h / 9)] };
      const w = E.weights(cur.left.reduce((l, h) => { l[h] = 1; return l; }, Z()));
      view.set({ w, labels: true,
        rowLab: lab.slice(0, 9), colLab: lab.slice(9, 18),
        boxLab: lab.slice(18).map((l, k) => l && { text: `B${k + 1} ${l.text}`, color: l.color }) });
      T(q('rel-tex'), relationTex(cur) + (cur.basis ? '' : ''), { display: true });
      T(q('rel-tex2'), `\\sum_{H}\\lambda(H)\\,\\mathbf 1_H=0,\\qquad \\sum_H\\lambda(H)=${relationLambda(cur).reduce((a, b) => a + b, 0)}`, { display: true });
      q('rel-note').textContent = cur.basis
        ? `One of the six basis relations. Both sides cover the green cells once each, so the difference of their vectors is 0.`
        : `Not a new relation: it is an integer combination of the six (basis coefficients ${cur.combo.map(fmt0).join(', ')}).`;
    };
    pick(q('rel-seg'), b => { cur = RELATIONS[+b.dataset.k]; render(); });
    render();
  }

  // ---- B1: generators -------------------------------------------------------------------
  const G = cellGens();
  const rndGen = kind => G[kind][Math.floor(R() * G[kind].length)];
  if (q('grp-cv')) {
    let grid = E.randomGrid(R), P = idPerm(81), n = 0;
    const view = new GridView(q('grp-cv'));
    const render = () => {
      const fill = new Array(81); for (let i = 0; i < 81; i++) fill[P[i]] = BAND_TINT[Math.floor(i / 27)];
      view.set({ digits: grid, fill });
      q('grp-info').textContent = `${n} generator${n === 1 ? '' : 's'} applied. All 27 houses still hold 1 to 9: ${E.isValid(grid) ? 'yes' : 'NO'}.`;
    };
    q('grp-moves').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k === 'reset') { grid = E.randomGrid(R); P = idPerm(81); n = 0; } else {
        const g = rndGen(b.dataset.k); grid = actVec(g, grid); P = compose(g, P); n++;
      }
      render();
    });
    render();
  }

  // ---- B2: the ring under the group -----------------------------------------------------
  if (q('orb-cv')) {
    const w0 = E.weights(E.PRESETS[0].lambda), lam0 = E.PRESETS[0].lambda;
    let grid = E.randomGrid(R), P = idPerm(81);
    const seen = new Set([w0.join()]);
    const view = new GridView(q('orb-cv'));
    const total = wOrbit(w0).length;
    const render = () => {
      const w = actVec(P, w0), l = moveLambda(P, lam0), c = E.check(grid, l);
      view.set({ digits: grid, w, badge: null });
      T(q('orb-tex'), `g\\cdot\\lambda:\\ ${lambdaTex(l)}`, { display: true });
      q('orb-lists').innerHTML = lists([['g(𝓡)', 'm3', c.plus], ['g(𝓚)', 'm2', c.minus]],
        { good: c.holds, text: c.holds ? 'g(𝓡) and g(𝓚) hold the same digits on this grid.' : 'Fails on this grid.' });
      q('orb-seen').textContent = `Distinct images met: ${seen.size} of ${total}.`;
    };
    q('orb-moves').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k === 'reset') { P = idPerm(81); seen.clear(); seen.add(w0.join()); }
      else if (b.dataset.k === 'any') P = compose(randomElement(R), P);
      else P = compose(rndGen(b.dataset.k), P);
      seen.add(actVec(P, w0).join());
      render();
    });
    q('orb-new').onclick = () => { grid = E.randomGrid(R); render(); };
    render();
  }

  // ---- B3: relabelling ----------------------------------------------------------------------
  if (q('lab-cv')) {
    const w0 = E.weights(E.PRESETS[0].lambda);
    let grid = E.randomGrid(R), pi = idPerm(10);
    const view = new GridView(q('lab-cv'));
    const render = () => {
      const c = E.check(grid, E.PRESETS[0].lambda);
      view.set({ digits: grid, w: w0 });
      T(q('lab-tex'), permTex(pi), { display: true });
      q('lab-lists').innerHTML = lists([['𝓡', 'm3', c.plus], ['𝓚', 'm2', c.minus]],
        { good: c.holds, text: c.holds ? '𝓡 and 𝓚 hold the same digits.' : 'Fails.' });
    };
    q('lab-go').onclick = () => { const p = [0, ...E.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], R)]; grid = grid.map(d => p[d]); pi = pi.map(d => p[d]); render(); };
    q('lab-new').onclick = () => { grid = E.randomGrid(R); pi = idPerm(10); render(); };
    render();
  }

  return { dispose() { if (io) io.disconnect(); } };
}
const fmt0 = v => (v > 0 ? '+' : '−') + Math.abs(v);
