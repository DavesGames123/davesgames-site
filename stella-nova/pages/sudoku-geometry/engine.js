// ============================================================================
//  SUDOKU GEOMETRY  ·  engine  (ES module, no DOM)
// ----------------------------------------------------------------------------
//  Cells are numbered 0..80 in reading order: i = 9 r + c, with r and c
//  from 0 to 8. The page shows them 1-based (r1c1 is cell 0). A house is
//  one of 27 sets of nine cells: rows are houses 0..8, columns 9..17,
//  boxes 18..26 (box b holds rows 3 floor(b/3).. and columns 3 (b mod 3)..).
//
//  A weighting lambda gives each house an integer. The weight of a cell is
//  the sum of lambda over its three houses. For every solved grid and every
//  digit d, the cells of digit d, counted with their weights, sum to
//  sum(lambda). The page calls this the weighted house theorem; the
//  Phistomefel ring is one case of it. check() tests it on a grid.
//
//  EXPORTS   (jump with grep -n "<anchor>" engine.js)
//      rng ............. "export function rng"          seeded mulberry32
//      houses .......... "export const HOUSES"          27 lists of cells
//      houseName ....... "export function houseName"    R1, C4, B5
//      randomGrid ...... "export function randomGrid"   a random solved grid
//      isValid ......... "export function isValid"      every house = 1..9
//      countSolutions .. "export function countSolutions"  up to a limit
//      weights ......... "export function weights"      lambda -> cell weights
//      check ........... "export function check"        theorem on one grid
//      PRESETS ......... "export const PRESETS"         named weightings
//      REGIONS ......... "export const REGIONS"         ring, corners
//      transform ....... "export function transform"    one symmetry move
//      symmetricGrid ... "export function symmetricGrid"  180 degree grid
//      gurthPuzzle ..... "export function gurthPuzzle"  symmetric puzzle
//      peers ........... "export function peers"        the 20 neighbours
//      GROUP_ORDER, GRIDS, ESSENTIAL  BigInt constants for the counts
// ============================================================================

export function rng(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(a, r) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const boxOf = i => 3 * Math.floor(Math.floor(i / 9) / 3) + Math.floor((i % 9) / 3);

export const HOUSES = (() => {
  const h = [];
  for (let r = 0; r < 9; r++) h.push(Array.from({ length: 9 }, (_, c) => 9 * r + c));
  for (let c = 0; c < 9; c++) h.push(Array.from({ length: 9 }, (_, r) => 9 * r + c));
  for (let b = 0; b < 9; b++) {
    const r0 = 3 * Math.floor(b / 3), c0 = 3 * (b % 3), cells = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push(9 * (r0 + r) + c0 + c);
    h.push(cells);
  }
  return h;
})();

// The three houses of cell i: row, column, box.
export const cellHouses = i => [Math.floor(i / 9), 9 + (i % 9), 18 + boxOf(i)];

export function houseName(h) {
  return (h < 9 ? 'R' : h < 18 ? 'C' : 'B') + ((h % 9) + 1);
}

// ---- grids -----------------------------------------------------------------

// Random solved grid: backtracking fill with random digit order. An empty
// grid never needs deep backtracking, so this takes well under a millisecond.
export function randomGrid(r = Math.random) {
  const g = new Array(81).fill(0);
  const row = new Array(9).fill(0), col = new Array(9).fill(0), box = new Array(9).fill(0);
  const order = Array.from({ length: 81 }, () => shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], r));
  const fill = i => {
    if (i === 81) return true;
    const rr = Math.floor(i / 9), cc = i % 9, bb = boxOf(i);
    for (const d of order[i]) {
      const m = 1 << d;
      if ((row[rr] | col[cc] | box[bb]) & m) continue;
      row[rr] |= m; col[cc] |= m; box[bb] |= m; g[i] = d;
      if (fill(i + 1)) return true;
      row[rr] &= ~m; col[cc] &= ~m; box[bb] &= ~m; g[i] = 0;
    }
    return false;
  };
  fill(0);
  return g;
}

export function isValid(g) {
  return HOUSES.every(h => {
    let m = 0;
    for (const i of h) { if (g[i] < 1 || g[i] > 9) return false; m |= 1 << g[i]; }
    return m === 0x3fe;
  });
}

// Number of solutions of a puzzle (0 = empty cell), stopping at limit.
// Depth-first with the most constrained cell first.
export function countSolutions(puzzle, limit = 2) {
  const g = puzzle.slice();
  const row = new Array(9).fill(0), col = new Array(9).fill(0), box = new Array(9).fill(0);
  for (let i = 0; i < 81; i++) {
    const d = g[i]; if (!d) continue;
    const m = 1 << d, rr = Math.floor(i / 9), cc = i % 9, bb = boxOf(i);
    if ((row[rr] | col[cc] | box[bb]) & m) return 0;
    row[rr] |= m; col[cc] |= m; box[bb] |= m;
  }
  let count = 0;
  const go = () => {
    let best = -1, bestMask = 0, bestN = 10;
    for (let i = 0; i < 81; i++) {
      if (g[i]) continue;
      const mask = ~(row[Math.floor(i / 9)] | col[i % 9] | box[boxOf(i)]) & 0x3fe;
      let n = 0; for (let x = mask; x; x &= x - 1) n++;
      if (n < bestN) { best = i; bestMask = mask; bestN = n; if (n <= 1) break; }
    }
    if (best < 0) { count++; return count >= limit; }
    if (bestN === 0) return false;
    const rr = Math.floor(best / 9), cc = best % 9, bb = boxOf(best);
    for (let d = 1; d <= 9; d++) {
      const m = 1 << d; if (!(bestMask & m)) continue;
      g[best] = d; row[rr] |= m; col[cc] |= m; box[bb] |= m;
      const stop = go();
      g[best] = 0; row[rr] &= ~m; col[cc] &= ~m; box[bb] &= ~m;
      if (stop) return true;
    }
    return false;
  };
  go();
  return count;
}

export function solve(puzzle) {
  const g = puzzle.slice();
  const row = new Array(9).fill(0), col = new Array(9).fill(0), box = new Array(9).fill(0);
  for (let i = 0; i < 81; i++) if (g[i]) { const m = 1 << g[i]; row[Math.floor(i / 9)] |= m; col[i % 9] |= m; box[boxOf(i)] |= m; }
  const go = () => {
    let best = -1, bestMask = 0, bestN = 10;
    for (let i = 0; i < 81; i++) {
      if (g[i]) continue;
      const mask = ~(row[Math.floor(i / 9)] | col[i % 9] | box[boxOf(i)]) & 0x3fe;
      let n = 0; for (let x = mask; x; x &= x - 1) n++;
      if (n < bestN) { best = i; bestMask = mask; bestN = n; }
    }
    if (best < 0) return true;
    const rr = Math.floor(best / 9), cc = best % 9, bb = boxOf(best);
    for (let d = 1; d <= 9; d++) {
      const m = 1 << d; if (!(bestMask & m)) continue;
      g[best] = d; row[rr] |= m; col[cc] |= m; box[bb] |= m;
      if (go()) return true;
      g[best] = 0; row[rr] &= ~m; col[cc] &= ~m; box[bb] &= ~m;
    }
    return false;
  };
  return go() ? g : null;
}

// ---- weighted house theorem ------------------------------------------------

// lambda: array of 27 integers -> weight of each of the 81 cells.
export function weights(lambda) {
  const w = new Array(81).fill(0);
  for (let h = 0; h < 27; h++) if (lambda[h]) for (const i of HOUSES[h]) w[i] += lambda[h];
  return w;
}

// Test the theorem on grid g. For each digit d, tally[d] is the sum of the
// weights of the cells that hold d. The theorem says tally[d] = sum(lambda)
// for every d. plus/minus are the two sides as sorted digit lists, each
// digit repeated by |weight|.
export function check(g, lambda) {
  const w = weights(lambda);
  const s = lambda.reduce((a, b) => a + b, 0);
  const tally = new Array(10).fill(0);
  const plus = [], minus = [];
  for (let i = 0; i < 81; i++) {
    tally[g[i]] += w[i];
    for (let k = 0; k < Math.abs(w[i]); k++) (w[i] > 0 ? plus : minus).push(g[i]);
  }
  plus.sort((a, b) => a - b); minus.sort((a, b) => a - b);
  const holds = tally.slice(1).every(t => t === s);
  return { w, s, tally, plus, minus, holds };
}

const L = () => new Array(27).fill(0);
const set = (l, hs, v) => { for (const h of hs) l[h] += v; return l; };
const R = n => n - 1, C = n => 8 + n, B = n => 17 + n;

export const REGIONS = {
  ring: (() => { const out = []; for (let r = 2; r <= 6; r++) for (let c = 2; c <= 6; c++) if (!(r >= 3 && r <= 5 && c >= 3 && c <= 5)) out.push(9 * r + c); return out; })(),
  corners: (() => { const k = [0, 1, 7, 8], out = []; for (const r of k) for (const c of k) out.push(9 * r + c); return out; })(),
};

export const PRESETS = [
  { id: 'ring', name: 'Phistomefel ring',
    lambda: set(set(set(L(), [C(3), C(4), C(5), C(6), C(7)], 1), [R(1), R(2), R(8), R(9)], -1), [B(5)], -1),
    note: 'Five columns in, four rows and the centre box out. The ring is left with +1, the 16 corner cells with −1, and the sum of λ is 0.' },
  { id: 'bars', name: 'Bars',
    lambda: set(set(L(), [R(1), R(2), R(8), R(9)], 1), [C(1), C(2), C(8), C(9)], -1),
    note: 'Four rows against four columns. The corners cancel, so the top and bottom bars hold the same digits as the left and right bars.' },
  { id: 'rowbox', name: 'Row meets box',
    lambda: set(set(L(), [R(1)], 1), [B(1)], -1),
    note: 'One row against one box. The six row cells outside the box match the six box cells outside the row. Solvers call the one-digit case pointing and claiming.' },
  { id: 'rect', name: 'Rows against columns',
    lambda: set(set(L(), [R(2), R(5), R(9)], 1), [C(1), C(4), C(6)], -1),
    note: 'Any k rows against any k columns: the row cells off the columns match the column cells off the rows.' },
  { id: 'cross', name: 'Cross',
    lambda: set(set(set(L(), [R(4), R(5), R(6)], 1), [C(4), C(5), C(6)], 1), [B(5)], -2),
    note: 'The middle band and stack, with the centre box taken out twice. The sum of λ is 4, so the 36 arm cells hold each digit exactly four times.' },
];

// ---- symmetry group --------------------------------------------------------

// Size of the group of moves that keep a grid valid: 2 (transpose),
// (3!)^8 (rows in bands, bands, columns in stacks, stacks), 9! (relabel).
export const GROUP_POS = 2n * 6n ** 8n;
export const GROUP_ORDER = GROUP_POS * 362880n;
export const GRIDS = 6670903752021072936960n;        // Felgenhauer and Jarvis 2005
export const ESSENTIAL = 5472730538n;                // Russell and Jarvis 2006

const permRows = (g, p) => { const o = new Array(81); for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) o[9 * r + c] = g[9 * p[r] + c]; return o; };
const permCols = (g, p) => { const o = new Array(81); for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) o[9 * r + c] = g[9 * r + p[c]]; return o; };

// One random move of a kind: 'rows', 'bands', 'cols', 'stacks', 'transpose',
// 'relabel', 'rotate'. Returns the new grid; g is not changed.
export function transform(g, kind, r = Math.random) {
  const id = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  if (kind === 'rows' || kind === 'cols') {
    const band = Math.floor(r() * 3), t = shuffle([0, 1, 2], r);
    if (t[0] === 0 && t[1] === 1) [t[0], t[1]] = [t[1], t[0]];
    const p = id.slice(); for (let k = 0; k < 3; k++) p[3 * band + k] = 3 * band + t[k];
    return kind === 'rows' ? permRows(g, p) : permCols(g, p);
  }
  if (kind === 'bands' || kind === 'stacks') {
    const t = shuffle([0, 1, 2], r);
    if (t[0] === 0 && t[1] === 1) [t[0], t[1]] = [t[1], t[0]];
    const p = id.map(x => 3 * t[Math.floor(x / 3)] + (x % 3));
    return kind === 'bands' ? permRows(g, p) : permCols(g, p);
  }
  if (kind === 'transpose') { const o = new Array(81); for (let i = 0; i < 81; i++) o[i] = g[9 * (i % 9) + Math.floor(i / 9)]; return o; }
  if (kind === 'rotate') { const o = new Array(81); for (let i = 0; i < 81; i++) { const rr = Math.floor(i / 9), cc = i % 9; o[i] = g[9 * (8 - cc) + rr]; } return o; }
  if (kind === 'relabel') { const s = [0, ...shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], r)]; return g.map(d => s[d]); }
  return g.slice();
}

// ---- Gurth's symmetry ------------------------------------------------------

// A solved grid with x(80 - i) = sigma(x(i)): a half turn maps the grid to
// itself after the digit swap sigma. Built from the pattern grid
// x(r, c) = (3 (r mod 3) + floor(r / 3) + c) mod 9 + 1, which has
// sigma(d) = 9 - d (d < 9), sigma(9) = 9. Moves that commute with the half
// turn then mix it: band 1 <-> band 3, a row pair with its mirror pair,
// rows 4 <-> 6, the same for columns, transpose, and relabelling.
export function symmetricGrid(r = Math.random) {
  let g = new Array(81);
  for (let rr = 0; rr < 9; rr++) for (let cc = 0; cc < 9; cc++) g[9 * rr + cc] = ((3 * (rr % 3) + Math.floor(rr / 3) + cc) % 9) + 1;
  let sigma = [0, 8, 7, 6, 5, 4, 3, 2, 1, 9];
  const moves = [
    [6, 7, 8, 3, 4, 5, 0, 1, 2],
    [1, 0, 2, 3, 4, 5, 6, 8, 7],
    [0, 2, 1, 3, 4, 5, 7, 6, 8],
    [2, 1, 0, 3, 4, 5, 8, 7, 6],
    [0, 1, 2, 5, 4, 3, 6, 7, 8],
  ];
  for (let n = 0; n < 24; n++) {
    const k = Math.floor(r() * 12);
    if (k < 5) g = permRows(g, moves[k]);
    else if (k < 10) g = permCols(g, moves[k - 5]);
    else if (k === 10) g = transform(g, 'transpose');
  }
  const p = [0, ...shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], r)];
  g = g.map(d => p[d]);
  const s2 = new Array(10).fill(0);
  for (let d = 1; d <= 9; d++) s2[p[d]] = p[sigma[d]];
  sigma = s2;
  return { grid: g, sigma };
}

// Remove symmetric pairs of givens while the solution stays unique. The
// givens are kept invariant under (half turn, sigma), which is what Gurth's
// theorem needs.
export function gurthPuzzle(r = Math.random) {
  const { grid, sigma } = symmetricGrid(r);
  const puzzle = grid.slice();
  const pairs = shuffle(Array.from({ length: 41 }, (_, i) => i), r);
  for (const i of pairs) {
    const a = puzzle[i], b = puzzle[80 - i];
    puzzle[i] = 0; puzzle[80 - i] = 0;
    if (countSolutions(puzzle, 2) !== 1) { puzzle[i] = a; puzzle[80 - i] = b; }
  }
  return { puzzle, solution: grid, sigma };
}

// The 20 cells that share a house with cell i: its edges in the sudoku graph.
export function peers(i) {
  const s = new Set();
  for (const h of cellHouses(i)) for (const j of HOUSES[h]) if (j !== i) s.add(j);
  return [...s].sort((a, b) => a - b);
}
