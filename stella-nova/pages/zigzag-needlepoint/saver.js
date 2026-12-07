// ============================================================================
//  ZIGZAG NEEDLEPOINT  ·  saver.js  (ES module, window.snSaver)
// ----------------------------------------------------------------------------
//  The screensaver tour of the page. The shell (lib/screensaver.js) calls
//  snSaver.enter({ calm, seconds, caption, seed, label }) and gets back
//  { canvas, warmupMs }: one full-viewport 2D canvas, drawn here by its own
//  animation loop. snSaver.exit() removes it. The saver never touches the
//  page's controls, its loaded picture or its scroll position (the canvas
//  only covers the page; exit puts the scroll back as a precaution).
//
//  CONTENT. A needlepoint piece stitches itself. Each shot is one piece:
//    live   a stitch type (tent, half-cross, cross, upright cross, gobelin,
//           bargello) over a colour field (tartan, stripes, argyle,
//           gradient), a colour set, a shape and a canvas colour
//    pic    one of the procedural sample pictures, reduced to a chart
//           (quantize.js) and stitched
//  The stitches go in stitching order, row by row (rows alternate direction)
//  or colour by colour. The camera is close on the newest stitches, so the
//  thread and its direction are large, and follows them; then it pulls back
//  to show the finished piece on the mesh.
//
//  TOUR. planShots(seed, calm) is a seeded shuffle of 6 live shots (one for
//  each stitch type, with a random field, colour set, shape and canvas) and
//  3 picture shots. Each shot lasts 5 to 12 s and no shot repeats back to
//  back. The tour re-plans with a new seed when the list is used up.
//
//  DRAWING. stitch.js lays the stitches, render.js draws the mesh and the
//  threads, here at the pixel size of the shot every frame (vectors through
//  the camera, nothing cached and scaled up). Shots are clipped to the clear
//  band of the plate (plateBand, lib/saver-clear.js; clearRegion below).
//
//  GREP MAP
//    grep -n 'export function planShots'   the seeded shot plan
//    grep -n 'export function buildPiece'  a spec -> grid, stitches, order
//    grep -n 'export function stitchOrder' rows or colours
//    grep -n 'export function camera'      close camera, pull back
//    grep -n 'export function clearRegion' the clear band of the plate
//    grep -n 'function drawShot'           one frame
//    grep -n 'window.snSaver'              the hook
// ============================================================================
import * as S from './stitch.js';
import * as Q from './quantize.js';
import { drawFabric, drawStitches } from './render.js';
import { SAMPLES } from './samples.js';

// ---- seeded random ---------------------------------------------------------
export function makeRng(seed) {
  let s = ((seed >>> 0) ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a, r) => a[Math.floor(r() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sm = (u, a, b) => { const t = clamp((u - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- the shot plan -----------------------------------------------------------
export const MIN_MS = 5000, MAX_MS = 12000;
const FIELDS = ['tartan', 'stripes', 'argyle', 'gradient'];
const FIELD_SCALE = { tartan: 0.55, stripes: 1, argyle: 0.7, gradient: 1 };
const PIC_GRID = { sunset: 28, sunflower: 22, rug: 22 };
const PIC_TYPES = ['tent', 'cross', 'half'];

// Shots in a seeded order. Every shot is a spec that buildPiece turns into a
// piece: { key, kind, dur, seed, order, ... }. Keys are all different, so no
// shot repeats; `avoid` is the key that ended the last plan.
export function planShots(seed, calm = 0.7, avoid = null) {
  const r = makeRng(seed), specs = [];
  const off = Math.floor(r() * FIELDS.length), types = shuffle(S.STITCH_TYPES.map(t => t.id), r);
  types.forEach((type, i) => {
    const field = FIELDS[(i + off) % FIELDS.length], pal = pick(S.PALETTES, r), can = pick(S.CANVAS_COLORS, r);
    // dark canvases suit the bright sets, but any pair is a valid piece
    specs.push({ kind: 'live', type, field, palette: pal.id, canvas: can.id, shape: pick(S.SHAPES, r).id, slant: r() < 0.5 ? '/' : 'alt', angle: pick([0, 0, 30, 45, 60], r), key: `live:${type}:${field}:${pal.id}` });
  });
  const samples = shuffle(SAMPLES.map(s => s.id), r);
  for (const id of samples) { const type = pick(PIC_TYPES, r); specs.push({ kind: 'pic', sample: id, type, colors: 8 + Math.floor(r() * 5), canvas: 'ecru', key: `pic:${id}:${type}` }); }
  shuffle(specs, r);
  if (avoid && specs[0].key === avoid && specs.length > 1) [specs[0], specs[1]] = [specs[1], specs[0]];
  for (const s of specs) {
    const u = r() * (1 - 0.5 * calm) + 0.3 * calm;
    s.dur = Math.round(MIN_MS + (MAX_MS - MIN_MS) * clamp(u, 0, 1));
    s.order = r() < 0.5 ? 'rows' : 'colours';
    s.seed = Math.floor(r() * 4294967296) >>> 0;
  }
  return specs;
}

// ---- framing -----------------------------------------------------------------
// The clear region of the frame, in CSS px. band = { t, b, w } from plateBand
// (text above, text below, column width) or null (no shell).
export function clearRegion(W, H, band) {
  const t = band ? band.t : H * 0.18, b = band ? band.b : H * 0.18;
  const cw = band && band.w ? Math.min(W, band.w) : W;
  const pad = Math.round(Math.min(cw, H) * 0.02);
  const x = (W - cw) / 2 + pad, y = t + pad, w = Math.max(1, cw - 2 * pad), h = Math.max(1, H - t - b - 2 * pad);
  return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
}

// ---- the piece ---------------------------------------------------------------
const picCache = new Map();
export function pictureGrid(id) {
  if (picCache.has(id)) return picCache.get(id);
  const smp = SAMPLES.find(s => s.id === id), img = smp.make();
  const { w: gw, h: gh } = Q.gridSizeFor(img.w, img.h, PIC_GRID[id] || 24);
  const rgb = Q.boxResample(img.data, img.w, img.h, gw, gh);
  const res = Q.reduce(rgb, gw, gh, { colors: 10, method: 'median', dither: 'none' });
  const grid = { w: gw, h: gh, cells: Int16Array.from(res.index), palette: res.palette.map(Q.hexOf), label: smp.label };
  picCache.set(id, grid);
  return grid;
}
export function buildGrid(spec) {
  if (spec.kind === 'pic') return pictureGrid(spec.sample);
  const g = S.buildGrid({ w: 22, h: 18, shape: spec.shape, pattern: spec.field, palette: spec.palette, angle: spec.angle, scale: FIELD_SCALE[spec.field], plaid: true, fade: 0 });
  return g;
}

// Order of the stitches (a permutation of 0..n-1). rows: top to bottom, the
// direction alternating each row. colours: one colour after another (by
// palette index), each in the same row order.
export function stitchOrder(stitches, grid, mode) {
  const rowOf = s => Math.floor(Math.min(s.y1, s.y2) + 0.5);
  const mid = s => (s.x1 + s.x2) / 2;
  const idx = stitches.map((_, i) => i);
  const key = (i) => { const s = stitches[i], row = rowOf(s); return [mode === 'colours' ? s.c : 0, row, (row & 1) ? -mid(s) : mid(s), i]; };
  const keys = idx.map(key);
  return idx.sort((a, b) => { for (let k = 0; k < 4; k++) { const d = keys[a][k] - keys[b][k]; if (d) return d; } return 0; });
}

export function buildPiece(spec) {
  const grid = buildGrid(spec);
  const stitches = S.layoutStitches(grid, { type: spec.type, slant: spec.slant || '/', thickness: 0.95 });
  const order = stitchOrder(stitches, grid, spec.order);
  const N = stitches.length, mx = new Float64Array(N + 1), my = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) { const s = stitches[order[i]]; mx[i + 1] = mx[i] + (s.x1 + s.x2) / 2; my[i + 1] = my[i] + (s.y1 + s.y2) / 2; }
  const cells = grid.cells.reduce((a, c) => a + (c >= 0 ? 1 : 0), 0) || 1;
  const used = new Set(stitches.map(s => s.c));
  const can = S.CANVAS_COLORS.find(c => c.id === spec.canvas) || S.CANVAS_COLORS[0];
  return { spec, grid, stitches, order, N, mx, my, win: Math.max(6, Math.round(grid.w * N / cells)), canvasColor: can, colours: used.size };
}

// ---- camera ----------------------------------------------------------------
// Progress of the stitching: a position along the order, 0..N (a gentle ease).
export const stitchPos = (piece, u) => { const q = clamp((u - 0.06) / 0.66, 0, 1); return piece.N * (0.8 * q + 0.2 * sm(q, 0, 1)); };
// Mean position (in cells) of the newest stitches, a window of about one row.
export function newest(piece, p) {
  const b = clamp(Math.floor(p) + 1, 1, piece.N), a = Math.max(0, b - piece.win);
  return { x: (piece.mx[b] - piece.mx[a]) / (b - a), y: (piece.my[b] - piece.my[a]) / (b - a) };
}
// cell: pixels per mesh cell; (camX, camY): the piece point (in cells) that
// lands on the region centre. Close at first, pulled back to the whole piece.
export function camera(piece, u, region) {
  const gw = piece.grid.w, gh = piece.grid.h;
  const close = Math.min(region.w / (Math.min(gw, 18) + 2), region.h / 7);
  const fit = Math.min(region.w / (gw + 3), region.h / (gh + 3));
  const pull = sm(u, 0.66, 0.86);
  const p = stitchPos(piece, u), t = newest(piece, p);
  const cell = Math.exp(Math.log(close) * (1 - pull) + Math.log(Math.min(fit, close)) * pull) * (1 + 0.04 * sm(u, 0.86, 1));
  return { cell, camX: t.x + (gw / 2 - t.x) * pull, camY: t.y + (gh / 2 - t.y) * pull, close, fit, pull, tx: t.x, ty: t.y };
}
export const project = (cam, region, x, y) => ({ x: region.cx + (x - cam.camX) * cam.cell, y: region.cy + (y - cam.camY) * cam.cell });

// ---- plate text ----------------------------------------------------------------
const lab = (list, id) => (list.find(x => x.id === id) || { label: id }).label;
export function plateFor(piece) {
  const sp = piece.spec, how = sp.order === 'rows' ? 'row by row' : 'one colour at a time';
  if (sp.kind === 'pic') {
    return { title: lab(S.STITCH_TYPES, sp.type).split(' (')[0] + ' stitch: ' + piece.grid.label, sub: `A picture drawn in code, reduced to ${piece.colours} thread colours and stitched ${how}.`,
      params: [{ name: 'stitches', value: String(piece.N) }, { name: 'colours', value: String(piece.colours) }], lines: [`${piece.grid.w} by ${piece.grid.h} mesh holes`] };
  }
  return { title: lab(S.STITCH_TYPES, sp.type).split(' (')[0] + ' stitch', sub: `${lab(S.PATTERNS, sp.field)} in the ${lab(S.PALETTES, sp.palette)} colours, stitched ${how}.`,
    params: [{ name: 'stitches', value: String(piece.N) }, { name: 'colours', value: String(piece.colours) }], lines: [`${piece.grid.w} by ${piece.grid.h} mesh holes, ${lab(S.CANVAS_COLORS, sp.canvas)} canvas`] };
}

// ---- drawing -----------------------------------------------------------------------
const BG = '#0a0a0e';
// One frame of a shot, into g (CSS px) clipped to the region.
export function drawShot(g, piece, u, region) {
  const cam = camera(piece, u, region), p = stitchPos(piece, u), full = Math.floor(p), part = p - full;
  const ox = region.cx - cam.camX * cam.cell, oy = region.cy - cam.camY * cam.cell;
  g.save(); g.beginPath(); g.rect(region.x, region.y, region.w, region.h); g.clip();
  drawFabric(g, piece.grid.w, piece.grid.h, cam.cell, ox, oy, piece.canvasColor, true);
  const n = Math.min(piece.N, full), list = new Array(n);
  for (let i = 0; i < n; i++) list[i] = piece.stitches[piece.order[i]];
  if (full < piece.N && p > 0) {
    // the newest stitch is pulled through: it grows from its start
    const s = piece.stitches[piece.order[full]];
    list.push({ x1: s.x1, y1: s.y1, x2: s.x1 + (s.x2 - s.x1) * part, y2: s.y1 + (s.y2 - s.y1) * part, w: s.w, c: s.c });
  }
  drawStitches(g, list, piece.grid.palette, cam.cell, ox, oy);
  g.restore();
}

// ---- the hook ---------------------------------------------------------------------
let ST = null;
function startShot(now) {
  if (ST.i >= ST.plan.length) { const last = ST.plan[ST.plan.length - 1]; ST.cycle++; ST.plan = planShots(ST.seed + ST.cycle * 7919, ST.calm, last ? last.key : null); ST.i = 0; }
  const spec = ST.plan[ST.i++], piece = buildPiece(spec);
  ST.shot = { piece, t0: now, dur: spec.dur };
  try { ST.label(plateFor(piece)); } catch (e) { /* no shell */ }
}
function frame(now) {
  if (!ST) return;
  ST.raf = requestAnimationFrame(frame);
  if (ST.bandFn && now - ST.bandAt > 300) { ST.bandAt = now; const b = ST.bandFn(innerHeight); if (b) ST.band = b; }
  const c = ST.canvas, dpr = Math.min(2, devicePixelRatio || 1), cw = Math.round(innerWidth * dpr), ch = Math.round(innerHeight * dpr);
  if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = BG; g.fillRect(0, 0, innerWidth, innerHeight);
  const shot = ST.shot, el = now - shot.t0, u = clamp(el / shot.dur, 0, 1);
  drawShot(g, shot.piece, u, clearRegion(innerWidth, innerHeight, ST.band));
  const FADE = 600, a = el < FADE ? 1 - el / FADE : el > shot.dur - FADE ? (el - (shot.dur - FADE)) / FADE : 0;
  if (a > 0) { g.globalAlpha = Math.min(1, a); g.fillStyle = BG; g.fillRect(0, 0, innerWidth, innerHeight); g.globalAlpha = 1; }
  if (el >= shot.dur) startShot(now);
}
if (typeof window !== 'undefined') window.snSaver = {
  enter(o = {}) {
    if (ST) this.exit();
    const seed = (o.seed >>> 0) || ((Date.now() & 0xffffff) + 1), calm = clamp(o.calm ?? 0.7, 0, 1);
    const st = document.createElement('style'); st.id = 'zzSaverStyle';
    st.textContent = 'html,body{cursor:none;overflow:hidden}#zzSaver{position:fixed;inset:0;width:100vw;height:100vh;display:block;z-index:100000;background:#0a0a0e}';
    document.head.append(st);
    const canvas = document.createElement('canvas'); canvas.id = 'zzSaver'; document.body.append(canvas);
    ST = { seed, calm, cycle: 0, plan: planShots(seed, calm), i: 0, canvas, style: st, scrollY: window.scrollY, label: typeof o.label === 'function' ? o.label : () => {}, band: null, bandFn: null, bandAt: 0, shot: null };
    import('../../lib/saver-clear.js').then(m => { if (ST) ST.bandFn = m.plateBand; }).catch(() => { /* no shell: the centre band */ });
    startShot(performance.now());
    ST.raf = requestAnimationFrame(frame);
    return { canvas, warmupMs: 400 };
  },
  exit() {
    if (!ST) return;
    cancelAnimationFrame(ST.raf);
    try { ST.label(null); } catch (e) { /* the shell is gone */ }
    const y = ST.scrollY;
    ST.canvas.remove(); ST.style.remove(); ST = null;
    window.scrollTo(0, y);
  },
  debug() { return ST && ST.shot ? { key: ST.shot.piece.spec.key, order: ST.shot.piece.spec.order, n: ST.shot.piece.N, dur: ST.shot.dur } : null; },
};
