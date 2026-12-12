// ============================================================================
//  ZIGZAG NEEDLEPOINT  ·  thread3d.js — 3D thread paths, needle and progress
// ----------------------------------------------------------------------------
//  Pure logic, no DOM and no three.js, so node can test it. Our own code.
//
//  Coordinates are cells, as in stitch.js: x right, y down, holes at integer
//  points. z is height out of the front of the canvas (z < 0 is the back).
//  The canvas threads lie at half-integer lines with radius CANVAS_R, so a
//  tent stitch crosses one intersection of canvas threads, hole to hole.
//
//  A thread path is a list of [x, y, z] points: up through the first hole
//  from the back, an arc over the canvas threads, down through the second
//  hole. The arc stands higher while the thread is slack (lift 1) and lies
//  on the canvas when it is pulled tight (lift 0).
//
//  Progress is a list of stitches in stitching order plus a count k of the
//  stitches already done. mergeProgress keeps the done stitches when the
//  pattern or the user's paint changes, and puts the new stitches in the
//  queue, painted cells first.
//
//  GREP MAP
//    grep -n 'CANVAS_R'         canvas thread radius and the thread flatness
//    grep -n 'export function snapEnds'    stitch ends onto the holes
//    grep -n 'export function threadPath'  the arc of one stitch
//    grep -n 'export function pathLength'  arc length and pointAt
//    grep -n 'export function needleState' the animated stitch at phase f
//    grep -n 'export function backThreads' threads on the back of the canvas
//    grep -n 'export function stitchCells' the cells a stitch covers
//    grep -n 'export function sig'         identity of a stitch for progress
//    grep -n 'export function mergeProgress' keep done stitches, queue the rest
//    grep -n 'export function rowOrder'    rows, alternate direction
//    grep -n 'export function applyPaint'  user paint over the pattern grid
//    grep -n 'export function speedOf'     slider value -> stitches per second
// ============================================================================

export const CANVAS_R = 0.14;   // canvas thread radius, cells
export const FLAT = 0.55;       // thread height / thread width (a wool ply lies flat)
export const DIVE = 0.45;       // how far a path goes below the canvas at each hole

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, u) => { const t = clamp((u - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Move a stitch end onto the nearest hole when it is near one (layoutStitches
// pushes tent ends 0.1 past the hole so the flat picture has no gaps).
export function snapEnds(s) {
  const sn = v => (Math.abs(v - Math.round(v)) <= 0.16 ? Math.round(v) : v);
  return { x1: sn(s.x1), y1: sn(s.y1), x2: sn(s.x2), y2: sn(s.y2) };
}

// Height of the thread centre over the canvas at t (0..1 along the stitch).
export function arcHeight(w, t, lift = 0) {
  const top = CANVAS_R + (w * FLAT) / 2;
  const e = Math.abs(2 * t - 1);
  return top * (1 - e ** 5) * (1 + 1.4 * lift);
}

// Points of one stitch path. n: samples on the arc.
export function threadPath(s, lift = 0, n = 16) {
  const e = snapEnds(s), pts = [];
  pts.push([e.x1, e.y1, -DIVE]);
  pts.push([e.x1, e.y1, -DIVE * 0.3]);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([e.x1 + (e.x2 - e.x1) * t, e.y1 + (e.y2 - e.y1) * t, arcHeight(s.w, t, lift)]);
  }
  pts.push([e.x2, e.y2, -DIVE * 0.3]);
  pts.push([e.x2, e.y2, -DIVE]);
  return pts;
}

// Cumulative arc length of a point list.
export function pathLength(pts) {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    acc.push(acc[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  return acc;
}
// Point and unit tangent at distance d along the path.
export function pointAt(pts, acc, d) {
  const L = acc[acc.length - 1];
  d = clamp(d, 0, L);
  let i = 1;
  while (i < acc.length - 1 && acc[i] < d) i++;
  const a = pts[i - 1], b = pts[i], seg = acc[i] - acc[i - 1] || 1;
  const u = (d - acc[i - 1]) / seg;
  const tx = (b[0] - a[0]) / seg, ty = (b[1] - a[1]) / seg, tz = (b[2] - a[2]) / seg;
  return { p: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u], t: [tx, ty, tz] };
}

export const NEEDLE_LEN = 1.7; // cells, tip to eye

// The stitch in progress at phase f (0..1).
// f 0..0.78: the needle comes up through the first hole, goes over the arc
// and down through the second hole, the thread follows the eye.
// f 0.78..1: the needle is gone below, the slack thread is pulled tight.
// Returns { thread: points (may be empty), lift, tip, dir, show }.
export function needleState(s, f) {
  f = clamp(f, 0, 1);
  const lift = 1 - smooth(0.72, 1, f);
  const pts = threadPath(s, lift);
  const acc = pathLength(pts), L = acc[acc.length - 1];
  const travel = smooth(0, 0.78, f);            // ease in and out at the holes
  const dTip = travel * (L + NEEDLE_LEN);       // tip runs on past the end, under the canvas
  const dEye = dTip - NEEDLE_LEN;
  // thread: from the start to the eye (all of it after the eye passes the end)
  const thread = [];
  if (dEye > 0) {
    const end = Math.min(L, dEye);
    for (let i = 0; i < pts.length && acc[i] < end; i++) thread.push(pts[i]);
    thread.push(pointAt(pts, acc, end).p);
  }
  // the needle: tip on the path, or past the end, straight down
  let tip, dir;
  if (dTip <= L) { const q = pointAt(pts, acc, dTip); tip = q.p; dir = q.t; }
  else { const last = pts[pts.length - 1]; tip = [last[0], last[1], last[2] - (dTip - L)]; dir = [0, 0, -1]; }
  return { thread: thread.length >= 2 ? thread : [], lift, tip, dir, show: f < 0.8, path: pts };
}

// Threads that run on the back of the canvas, from the end hole of one
// stitch to the start hole of the next, when the colour is the same and the
// gap is short (a stitcher ends the thread and starts again otherwise).
// list: stitches in order; done: how many are done. Returns [{a:[x,y], b:[x,y], c, i}].
export function backThreads(list, done, maxGap = 2.3) {
  const out = [];
  for (let i = 1; i < Math.min(done, list.length); i++) {
    const p = snapEnds(list[i - 1]), q = snapEnds(list[i]);
    if (list[i - 1].c !== list[i].c) continue;
    const g = Math.hypot(q.x1 - p.x2, q.y1 - p.y2);
    if (g < 1e-6 || g > maxGap) continue;
    out.push({ a: [p.x2, p.y2], b: [q.x1, q.y1], c: list[i].c, i });
  }
  return out;
}

// The cells (inclusive ranges) a stitch covers. Works for tent, half-cross,
// cross, upright cross and the straight stitches of stitch.js.
export function stitchCells(s) {
  const mnx = Math.min(s.x1, s.x2), mxx = Math.max(s.x1, s.x2);
  const mny = Math.min(s.y1, s.y2), mxy = Math.max(s.y1, s.y2);
  return { x0: Math.floor(mnx + 0.3), x1: Math.floor(mxx - 0.3), y0: Math.floor(mny + 0.3), y1: Math.floor(mxy - 0.3) };
}

// Identity of a stitch: its ends and colour, not its thickness.
export function sig(s) {
  return `${Math.round(s.x1 * 100)},${Math.round(s.y1 * 100)},${Math.round(s.x2 * 100)},${Math.round(s.y2 * 100)},${s.c}`;
}

// Row order, rows alternate direction (the way a stitcher works a row and
// turns). Returns indices into stitches.
export function rowOrder(stitches) {
  const row = s => Math.floor(Math.min(s.y1, s.y2) + 0.5);
  const mid = s => (s.x1 + s.x2) / 2;
  const keys = stitches.map((s, i) => { const r = row(s); return [r, (r & 1) ? -mid(s) : mid(s), i]; });
  return stitches.map((_, i) => i).sort((a, b) => keys[a][0] - keys[b][0] || keys[a][1] - keys[b][1] || a - b);
}

// prev: { list, k }  (k may be fractional; floor(k) stitches are done)
// stitches: the new layout; focus: Set of cell indices y*w+x painted just now; w: grid width.
// Returns { list, k, fresh } : fresh = new stitches that touch the focus cells,
// placed directly after the done ones so the needle goes there next.
export function mergeProgress(prev, stitches, focus = null, w = 1) {
  const doneN = Math.floor(prev && prev.k ? prev.k : 0);
  const byKey = new Map();
  stitches.forEach((s, i) => { const k = sig(s); if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(i); });
  const used = new Uint8Array(stitches.length), done = [];
  for (let i = 0; i < doneN && prev && i < prev.list.length; i++) {
    const arr = byKey.get(sig(prev.list[i]));
    if (arr && arr.length) { const j = arr.shift(); used[j] = 1; done.push(stitches[j]); }
  }
  const touches = s => {
    if (!focus || !focus.size) return false;
    const r = stitchCells(s);
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) if (focus.has(y * w + x)) return true;
    return false;
  };
  const first = [], rest = [];
  for (const i of rowOrder(stitches)) { if (used[i]) continue; (touches(stitches[i]) ? first : rest).push(stitches[i]); }
  return { list: done.concat(first, rest), k: done.length, fresh: first.length };
}

// Paint over a pattern grid. paint: Map "x,y" -> palette index, or -1 for
// bare canvas. Returns a new grid; cells outside the grid are ignored.
export function applyPaint(grid, paint) {
  const cells = Int16Array.from(grid.cells);
  for (const [key, c] of paint) {
    const [x, y] = key.split(',').map(Number);
    if (x >= 0 && y >= 0 && x < grid.w && y < grid.h && c < grid.palette.length) cells[y * grid.w + x] = c;
  }
  return { ...grid, cells };
}

// Speed slider 0..100 -> stitches per second, 0.5 to 512 (doubles every 10).
export const speedOf = v => 0.5 * 2 ** (clamp(v, 0, 100) / 10);
