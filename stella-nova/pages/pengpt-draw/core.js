// ============================================================================
//  PENGPT SKETCHPAD CORE  ·  pages/pengpt-draw/core.js — pure helpers, no DOM
// ----------------------------------------------------------------------------
//  Shared by main.js, saver.js, worker.js and tests.mjs. It does not import
//  pen.js: that file runs the upstream page when it is loaded on a page with a
//  `document`, so only the worker may load it.
//
//  Points from the model are a Float32Array [x, y, down, x, y, down, ...]. A
//  drawing is scaled so that its longer side is about 1; the sheet is the box
//  from -0.62 to 0.62 on both axes (the same view box as the upstream page).
//
//  grep -n targets
//    known file sizes ..... "export const SIZES"
//    progress maths ....... "export function progressOf"
//    strokes from points .. "export function strokesOf"
//    SVG file ............. "export function svgFile"
//    surprise-me prompts .. "export const IDEAS"
// ============================================================================

// The two files of the draw side, in bytes (vendor/pengpt@1f53c20e/VENDOR.md).
export const SIZES = { sketch: 49845522, words: 25875536 };
export const TOTAL_BYTES = SIZES.sketch + SIZES.words;
export const SHEET = { min: -0.62, size: 1.24 };
export const NIB = 0.011;
export const INK = '#1a237e';
export const PAPER = '#fdfcf8';

// Everyday objects and a few playful mixes. Nothing here is suggestive or violent.
export const IDEAS = [
  'a cat', 'a rabbit', 'a castle', 'a bicycle', 'a sunflower', 'a tennis racket', 'a teapot with a face', 'a snail on wheels',
  'an elephant with wings', 'a mushroom house', 'a pumpkin with cat ears', 'an owl wearing glasses', 'a whale on wheels',
  'a lighthouse', 'a sailboat', 'a pickup truck', 'a cactus with legs', 'a snowman with antlers',
  'a turtle with a castle on its back', 'a duck wearing a top hat', 'a rocket', 'a giraffe', 'a windmill', 'a robot',
];

export const mb = (bytes) => (bytes / 1e6).toFixed(1);

// The bar and the words while the files come in. got is the sum of the bytes
// read from both streams. The total is the known size, never a header; if more
// bytes arrive than were expected, the bar stops at 100 %.
export function progressOf(got) {
  got = Math.max(0, +got || 0);
  const total = Math.max(TOTAL_BYTES, got), fraction = Math.min(1, got / total);
  return { got, total, fraction, percent: Math.round(fraction * 100), text: `${mb(got)} of ${mb(total)} MB` };
}

// The label of the load button: the true total, in MB, rounded.
export const loadLabel = () => `Load the drawing model (${Math.round(TOTAL_BYTES / 1e6)} MB)`;

// The pen strokes of a point array: [[x, y], ...] for each stretch with down = 1.
export function strokesOf(p) {
  const out = [];
  let cur = null;
  for (let i = 0; i < p.length; i += 3) {
    if (p[i + 2] === 1) { if (!cur) out.push(cur = []); cur.push([p[i], p[i + 1]]); } else cur = null;
  }
  return out;
}

export const countPoints = (strokes) => strokes.reduce((n, s) => n + s.length, 0);

// The first n points of the strokes, in order: whole strokes, then part of one.
export function firstPoints(strokes, n) {
  const out = [];
  for (const s of strokes) {
    if (n <= 0) break;
    out.push(n >= s.length ? s : s.slice(0, n));
    n -= s.length;
  }
  return out;
}

export function pathD(points) {
  if (!points.length) return '';
  return 'M' + points.map(([u, v]) => `${u.toFixed(3)} ${v.toFixed(3)}`).join(' L') + (points.length === 1 ? ' l0.001 0' : '');
}

// Pen speed: points a second for the stretch of data that is waiting. A short
// backlog is drawn slowly and a long one catches up (as the upstream page does).
export function penBudget(ms, waiting) {
  return Math.ceil(Math.min(ms, 100) * Math.max(0.19, waiting / 1430));
}

// The bounding box of the strokes, or null.
export function boxOf(strokes) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of strokes) for (const [x, y] of s) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}

// A standalone SVG file of one drawing on the paper. px is the width of the file.
export function svgFile(strokes, { ink = INK, paper = PAPER, px = 1000, nib = 1 } = {}) {
  const { min, size } = SHEET;
  const body = strokes.map((s) => `<path d="${pathD(s)}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${min} ${min} ${size} ${size}" width="${px}" height="${px}">` +
    `<rect x="${min}" y="${min}" width="${size}" height="${size}" fill="${paper}"/>` +
    `<g fill="none" stroke="${ink}" stroke-width="${(NIB * nib).toFixed(4)}" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;
}
