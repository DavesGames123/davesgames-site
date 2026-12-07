// ============================================================================
//  STROKE TOKENS  ·  pages/pengpt-explained/tokens.js — the PenGPT tokenizer
// ----------------------------------------------------------------------------
//  PenGPT turns pen strokes into tokens in two steps (Greydanus 2026,
//  pengpt.py, class ScribeTokenizer, Apache-2.0):
//    1. walk    each pen point goes to the nearest grid cell. The motion from
//               cell to cell becomes single steps in eight compass directions.
//               DOWN comes after the steps that reach the start of a stroke,
//               and UP comes after the last point of a stroke.
//    2. merge   byte-pair encoding. Each merge (a, b, c) replaces the pair
//               a b with the one token c, in the order that training found
//               them. The released handwriting model has 512 merges.
//  This file is a JavaScript port of those two steps for the figures of the
//  page, plus the reverse direction. No DOM. tests.mjs checks walk() against
//  token lists that the upstream numpy code gave for the same strokes.
//
//  API
//    walk(strokes, grid)        base tokens of one word; strokes are
//                               [[[x, y], ...], ...] in model units
//    merge(tokens, merges, n)   apply the first n merges (default: all)
//    expand(tokens, merges)     back to base tokens
//    tables(merges)             {paths, deltas}: the cells that each token
//                               crosses, and its total step
//    trace(tokens, T)           one record per token: {t, kind, from, cells}
//    special(merges)            {PAD, END, WORD, BOS}
//
//  grep -n targets
//    grid walk ............ "export function walk"
//    BPE .................. "export function merge"
//    token geometry ....... "export function tables"
// ============================================================================
export const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
export const DOWN = 8, UP = 9, N_BASE = 10;
const DIR_OF = {};
DIRS.forEach(([x, y], i) => { DIR_OF[x + ',' + y] = i; });

// Round half to even, as numpy rint does.
function rint(v) {
  const r = Math.round(v);
  return Math.abs(v % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

export function walk(strokes, grid) {
  const out = [];
  let px = 0, py = 0;
  for (const stroke of strokes) {
    stroke.forEach(([x, y], k) => {
      const cx = rint(x / grid), cy = rint(y / grid), dx = cx - px, dy = cy - py;
      const long = Math.max(Math.abs(dx), Math.abs(dy)), short = Math.min(Math.abs(dx), Math.abs(dy));
      const minor = (i) => -Math.floor((long - 2 * i * short) / (2 * long));
      for (let i = 0; i < long; i++) {
        const m = minor(i + 1) - minor(i);
        const ux = Math.sign(dx) * (Math.abs(dx) === long ? 1 : m), uy = Math.sign(dy) * (Math.abs(dy) === long ? 1 : m);
        out.push(DIR_OF[ux + ',' + uy]);
      }
      if (k === 0) out.push(DOWN);
      if (k === stroke.length - 1) out.push(UP);
      px = cx; py = cy;
    });
  }
  return out;
}

export function merge(tokens, merges, n = merges.length / 3) {
  let out = Array.from(tokens);
  for (let m = 0; m < n; m++) {
    const a = merges[3 * m], b = merges[3 * m + 1], c = merges[3 * m + 2], next = [];
    let hit = false;
    for (let i = 0; i < out.length; i++) {
      if (out[i] === a && out[i + 1] === b) { next.push(c); i++; hit = true; } else next.push(out[i]);
    }
    if (hit) out = next;
  }
  return out;
}

export function expand(tokens, merges) {
  const inv = new Map();
  for (let m = 0; m < merges.length; m += 3) inv.set(merges[m + 2], [merges[m], merges[m + 1]]);
  const out = [], stack = Array.from(tokens).reverse();
  while (stack.length) {
    const t = stack.pop(), pair = inv.get(t);
    if (pair) stack.push(pair[1], pair[0]); else out.push(t);
  }
  return out;
}

export function special(merges) {
  const n = N_BASE + merges.length / 3;
  return { PAD: n, END: n + 1, WORD: n + 2, BOS: n + 3, size: n + 4 };
}

// Per token: the base tokens it stands for, the cells its ink can cross
// (relative to its start), and its total step.
export function tables(merges) {
  const n = N_BASE + merges.length / 3, base = Array.from({ length: n + 4 }, (_, i) => (i < N_BASE ? [i] : []));
  for (let m = 0; m < merges.length; m += 3) base[merges[m + 2]] = base[merges[m]].concat(base[merges[m + 1]]);
  const deltas = base.map((b) => { let x = 0, y = 0; for (const t of b) if (t < 8) { x += DIRS[t][0]; y += DIRS[t][1]; } return [x, y]; });
  return { base, deltas, size: n + 4 };
}

// Follow tokens with a pen. Each record has the ink segments of one token:
// segs is a list of polylines in cell units (a token can lift and put down the pen).
export function trace(tokens, T, state = { x: 0, y: 0, down: false }) {
  const out = [];
  let { x, y, down } = state;
  for (const t of tokens) {
    const rec = { t, from: [x, y], segs: [], moves: 0, lifts: 0 };
    let cur = down ? [[x, y]] : null;
    for (const b of (T.base[t] || [])) {
      if (b === DOWN) { down = true; cur = [[x, y]]; rec.segs.push(cur); rec.dot = [x, y]; } else if (b === UP) { if (cur && !rec.segs.includes(cur)) rec.segs.push(cur); down = false; cur = null; rec.lifts++; } else {
        x += DIRS[b][0]; y += DIRS[b][1]; rec.moves++;
        if (down) { if (!rec.segs.includes(cur)) rec.segs.push(cur); cur.push([x, y]); } else { (rec.air = rec.air || [rec.from.slice()]).push([x, y]); }
      }
    }
    rec.to = [x, y];
    rec.down = down;
    out.push(rec);
  }
  return out;
}
