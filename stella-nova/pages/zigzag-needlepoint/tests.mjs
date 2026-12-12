// ============================================================================
//  ZIGZAG NEEDLEPOINT  ·  tests.mjs — node checks (exit 1 on failure)
// ----------------------------------------------------------------------------
//  Usage: node stella-nova/pages/zigzag-needlepoint/tests.mjs
//  No vendored code: this page is an independent implementation, so there
//  are no sha256 pins; part 7 checks that no vendor folder was added.
//
//  GREP MAP
//    1 colour reduction   2 resample + grid size   3 finished size
//    4 chart layout + key + SVG   5 stitches + shapes + render
//    6 samples   7 page files and rules   8 3D threads, progress, world
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as Q from './quantize.js';
import * as S from './stitch.js';
import * as R from './render.js';
import * as C from './chart.js';
import { SAMPLES } from './samples.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) passes++; else { fails++; console.log('FAIL ' + m); } };
const eq = (a, b, m) => ok(a === b, `${m}: got ${a}, want ${b}`);
const near = (a, b, e, m) => ok(Math.abs(a - b) <= e, `${m}: got ${a}, want ${b}`);

// 1 colour reduction ---------------------------------------------------------
{
  const img = SAMPLES[0].make(120, 80);
  const gw = 60, gh = 40;
  const rgb = Q.boxResample(img.data, img.w, img.h, gw, gh);
  for (const method of ['median', 'kmeans']) for (const dither of ['none', 'floyd']) for (const n of [2, 6, 12, 24]) {
    const r = Q.reduce(rgb, gw, gh, { colors: n, method, dither });
    const tag = `${method}/${dither}/${n}`;
    ok(r.palette.length <= n && r.palette.length >= 1, `${tag}: palette size ${r.palette.length} <= ${n}`);
    eq(r.counts.reduce((a, b) => a + b, 0), gw * gh, `${tag}: counts sum to grid`);
    eq(r.index.length, gw * gh, `${tag}: index length`);
    ok(r.index.every(v => v < r.palette.length), `${tag}: indices in range`);
    ok(r.counts.every((c, i) => c > 0 && (i === 0 || c <= r.counts[i - 1])), `${tag}: counts > 0 and sorted desc`);
    if (dither === 'none') eq(r.palette.length, n, `${tag}: exactly N colours with no dither on a rich picture`);
  }
  const a = Q.reduce(rgb, gw, gh, { colors: 8, method: 'kmeans' }), b = Q.reduce(rgb, gw, gh, { colors: 8, method: 'kmeans' });
  ok(JSON.stringify(a.palette) === JSON.stringify(b.palette), 'kmeans is deterministic');
  const flat = new Uint8ClampedArray(10 * 10 * 3).fill(100);
  eq(Q.reduce(flat, 10, 10, { colors: 5 }).palette.length, 1, 'flat picture gives one colour');
  eq(Q.nearest([[0, 0, 0], [255, 255, 255]], 250, 250, 250), 1, 'nearest picks white');
  ok(Q.reduce(rgb, gw, gh, { colors: 3, dither: 'floyd' }).palette.length >= 2, 'dither keeps colours');
}
// 2 resample + grid size -----------------------------------------------------
{
  const px = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < 16; i++) { px[i * 4] = (i % 4 < 2) ? 0 : 200; px[i * 4 + 1] = 50; px[i * 4 + 2] = 50; px[i * 4 + 3] = 255; }
  const o = Q.boxResample(px, 4, 4, 2, 2);
  eq(o.length, 12, 'resample length'); eq(o[0], 0, 'left block red 0'); eq(o[3], 200, 'right block red 200');
  const t = new Uint8ClampedArray([0, 0, 0, 0]);
  eq(Q.boxResample(t, 1, 1, 1, 1)[0], 255, 'transparent pixel becomes white');
  const g = Q.gridSizeFor(300, 200, 90);
  eq(g.w, 90, 'grid w'); eq(g.h, 60, 'grid h');
  eq(Q.gridSizeFor(100, 300, 40).h, 120, 'tall grid h');
  eq(Q.gridSizeFor(1000, 1, 50).h, 1, 'grid h min 1');
}
// 3 finished size ------------------------------------------------------------
{
  const s = Q.finishedSize(140, 98, 14);
  near(s.wIn, 10, 1e-9, '140 st at 14 mesh = 10 in'); near(s.hIn, 7, 1e-9, '98 st at 14 mesh = 7 in');
  near(s.wCm, 25.4, 1e-9, '10 in = 25.4 cm'); near(s.hCm, 17.78, 1e-9, '7 in = 17.78 cm');
  near(Q.finishedSize(90, 90, 18).wIn, 5, 1e-9, '90 st at 18 mesh = 5 in');
  near(Q.finishedSize(100, 50, 10).wCm, 25.4, 1e-9, '100 st at 10 mesh = 25.4 cm');
  const c = Q.canvasSize(140, 98, 14, 2);
  near(c.wIn, 14, 1e-9, 'canvas w with 2 in margins'); near(c.hCm, 11 * 2.54, 1e-9, 'canvas h cm');
  ok(Q.MESH_COUNTS.includes(14) && Q.MESH_COUNTS.includes(18), 'common mesh counts offered');
}
// 4 chart layout, key, svg ---------------------------------------------------
{
  const L = Q.chartLayout(40, 30, 14);
  eq(L.width, 8 * 2 + 28 + 40 * 14, 'chart width'); eq(L.height, 8 * 2 + 28 + 30 * 14, 'chart height');
  eq(L.gridX, 36, 'grid x'); eq(L.gridY, 36, 'grid y');
  ok(new Set(C.SYMBOLS).size === C.SYMBOLS.length && C.SYMBOLS.length >= 60, 'symbols are distinct, 60+');
  const img = SAMPLES[1].make(100, 100), rgb = Q.boxResample(img.data, 100, 100, 30, 30);
  const r = Q.reduce(rgb, 30, 30, { colors: 10, method: 'median' });
  const key = C.buildKey(r.palette, r.counts);
  eq(key.length, r.palette.length, 'key rows'); eq(new Set(key.map(k => k.name)).size, key.length, 'key names unique');
  eq(Math.round(key.reduce((a, k) => a + k.pct, 0)), 100, 'key percentages sum to 100');
  eq(key.reduce((a, k) => a + k.count, 0), 900, 'key counts sum to 900');
  eq(C.colorName([250, 250, 248]), 'White', 'white named'); eq(C.colorName([20, 20, 30]), 'Black', 'black named');
  const svg = C.chartSvg(r.index, 30, 30, r.palette, key, 16);
  ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), 'svg wraps');
  eq((svg.match(/<text /g) || []).length, 900 + 2 * 3, 'one symbol per square plus ruler labels (3 per side)');
  ok(svg.includes(`width="${Q.chartLayout(30, 30, 16).width}"`), 'svg width matches layout');
  ok(!/DMC|Anchor/i.test(JSON.stringify(key)), 'no thread brand names in key');
}
// 5 stitches, shapes, render --------------------------------------------------
{
  const params = { w: 40, h: 40, shape: 'heart', pattern: 'tartan', palette: 'heritage', angle: 0, scale: 1, plaid: true, fade: 0 };
  const g = S.buildGrid(params);
  const filled = g.cells.filter(v => v >= 0).length;
  ok(filled > 400 && filled < 1400, `heart fills part of the grid (${filled})`);
  eq(g.palette.length, 6, 'palette colours');
  eq(S.buildGrid({ ...params, shape: 'full' }).cells.filter(v => v >= 0).length, 1600, 'full canvas fills all');
  const fa = S.buildGrid({ ...params, shape: 'full', fade: 100 }).cells.filter(v => v >= 0).length;
  ok(fa < 1600 * 0.6 && fa > 100, `fade removes stitches (${fa})`);
  for (const s of S.SHAPES) ok(S.buildGrid({ ...params, shape: s.id }).cells.some(v => v >= 0), `shape ${s.id} not empty`);
  for (const p of S.PATTERNS) {
    const gg = S.buildGrid({ ...params, pattern: p.id, shape: 'full' });
    ok(gg.cells.every(v => v >= 0 && v < 6), `pattern ${p.id} indices valid`);
  }
  const sett = S.tartanSett(6, 1);
  const w = sett.reduce((a, s) => a + s.w, 0);
  eq(S.tartanIndex(sett, 0), S.tartanIndex(sett, w), 'tartan repeats');
  for (let t = -10; t < 20; t++) if (S.tartanIndex(sett, t) !== S.tartanIndex(sett, 5 - t)) { ok(false, `tartan sett is mirrored about the first stripe (t=${t})`); break; }
  const n = filled;
  eq(S.layoutStitches(g, { type: 'tent' }).length, n, 'tent: one stitch per cell');
  eq(S.layoutStitches(g, { type: 'cross' }).length, 2 * n, 'cross: two per cell');
  eq(S.layoutStitches(g, { type: 'upcross' }).length, 2 * n, 'upright cross: two per cell');
  const gob = S.layoutStitches(g, { type: 'gobelin' });
  ok(gob.length < n && gob.length > n / 3, `gobelin stitches span cells (${gob.length})`);
  const tentF = S.layoutStitches(g, { type: 'tent', slant: '/' })[0], tentB = S.layoutStitches(g, { type: 'tent', slant: '\\' })[0];
  ok(tentF.y1 > tentF.y2, '/ rises to the right'); ok(tentB.y1 < tentB.y2, '\\ falls to the right');
  ok(S.layoutStitches(g, { type: 'tent', thickness: 1 })[0].w > S.layoutStitches(g, { type: 'tent', thickness: 0.4 })[0].w, 'thickness changes width');
  ok(S.layoutStitches(g, { type: 'half' })[0].w < S.layoutStitches(g, { type: 'tent' })[0].w, 'half-cross is thinner');
  ok(S.layoutStitches(g, { type: 'tent' }).every(s => s.c >= 0 && s.c < 6), 'stitch colours valid');
  near(S.threadLengthCells([{ x1: 0, y1: 0, x2: 3, y2: 4 }]), 5, 1e-9, 'thread length');
  eq(S.shade('#808080', 1), '#ffffff', 'shade to white'); eq(S.shade('#808080', -1), '#000000', 'shade to black');
  // render with a recording mock
  const calls = {};
  const ctx = new Proxy({}, { get: (t, k) => (...a) => { calls[k] = (calls[k] || 0) + 1; }, set: () => true });
  const st = S.layoutStitches(g, { type: 'tent' });
  R.drawFabric(ctx, g.w, g.h, 10, 0, 0, S.CANVAS_COLORS[0], true);
  R.drawStitches(ctx, st, g.palette, 10, 0, 0);
  ok(calls.stroke >= 4 * st.length, `drawStitches strokes each stitch ${calls.stroke}`);
  const svg = R.stitchesToSvg(st, g.palette, g.w, g.h, 10, S.CANVAS_COLORS[0], true);
  ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), 'stitch svg wraps');
  eq((svg.match(/stroke-width/g) || []).length > st.length * 3, true, 'svg has 3 paths per stitch');
}
// 6 samples ------------------------------------------------------------------
{
  eq(SAMPLES.length, 3, 'three samples');
  for (const s of SAMPLES) {
    const im = s.make();
    eq(im.data.length, im.w * im.h * 4, `${s.id} data size`);
    const cols = new Set(); for (let i = 0; i < im.data.length; i += 4 * 7) cols.add((im.data[i] >> 4) * 256 + (im.data[i + 1] >> 4) * 16 + (im.data[i + 2] >> 4));
    ok(cols.size >= 4, `${s.id} has several colours (${cols.size})`);
    ok(im.data.every((v, i) => i % 4 !== 3 || v === 255), `${s.id} opaque`);
  }
}
// 7 page files and rules -----------------------------------------------------
{
  const html = fs.readFileSync(path.join(here, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(here, 'style.css'), 'utf8');
  const a = html.indexOf('../../lib/gpu-guard.js'), b = html.indexOf('../../lib/wishlist.js'), c = html.indexOf('../../lib/stats-beacon.js'), v = html.indexOf('name="viewport"');
  ok(a > 0 && a < b && b < c && c < v, 'head script order then viewport');
  ok(html.includes('viewport-fit=cover') && html.includes('name="description"'), 'viewport-fit and description');
  ok(html.includes("window!==window.top") && html.includes('in-frame'), 'in-frame script');
  ok(css.includes('[hidden]{display:none!important}'), 'hidden rule');
  ok(!/\bbody\s*\{[^}]*overflow-x/.test(css), 'no overflow-x on body');
  ok(/html\s*\{[^}]*overflow-x/.test(css), 'overflow-x on html');
  ok(!/Playfair|Cormorant|JetBrains/i.test(css + html), 'no banned fonts');
  ok(/#0a0c12/i.test(css), 'dark chrome colour');
  ok(/zigzag/i.test(html) && html.includes('github.com/simpsoka/zigzag') && html.includes('Apache'), 'credit, link and licence line');
  ok(/independent implementation/i.test(html), 'says independent implementation');
  ok(/nothing is uploaded/i.test(html), 'says nothing is uploaded');
  ok(!fs.existsSync(path.join(here, 'vendor')), 'no vendor folder in the page');
  for (const f of ['index.html', 'style.css', 'main.js', 'quantize.js', 'stitch.js', 'render.js', 'chart.js', 'samples.js', 'saver.js', 'tests.mjs', 'thread3d.js', 'view3d.js']) {
    const t = fs.readFileSync(path.join(here, f), 'utf8');
    ok(/GREP MAP|grep -n/i.test(t.slice(0, 2500)), `${f} has a header with a grep map`);
  }
}

// 9 screensaver (saver.js) ----------------------------------------------------
{
  const V = await import('./saver.js');
  const before = passes;
  const sig = p => p.map(s => s.key + '/' + s.order + '/' + s.dur).join('|');
  const plan = V.planShots(4242, 0.7);
  ok(plan.length === 9, `plan has ${plan.length} shots (6 live, 3 pictures)`);
  eq(sig(plan), sig(V.planShots(4242, 0.7)), 'same seed gives the same plan');
  ok(sig(plan) !== sig(V.planShots(777, 0.7)), 'a different seed gives a different plan');
  ok(new Set(plan.map(s => s.key)).size === plan.length, 'no shot key is used twice in a plan');
  const orders = new Set(); for (let s = 1; s <= 12; s++) orders.add(V.planShots(s * 31, 0.5).map(x => x.key).join());
  ok(orders.size >= 10, `12 seeds give ${orders.size} different shot orders`);
  const fieldsSeen = new Set(), typesSeen = new Set(), samplesSeen = new Set();
  for (let sd = 1; sd <= 30; sd++) {
    for (const calm of [0, 0.7, 1]) {
      const p = V.planShots(sd, calm, 'live:tent:tartan:heritage');
      ok(p.every(s => s.dur >= 5000 && s.dur <= 12000), `seed ${sd} calm ${calm}: every shot lasts 5 to 12 s`);
      ok(p.every((s, i) => i === 0 ? s.key !== 'live:tent:tartan:heritage' : s.key !== p[i - 1].key), `seed ${sd}: no shot repeats back to back`);
    }
    for (const s of V.planShots(sd)) { if (s.kind === 'live') { fieldsSeen.add(s.field); typesSeen.add(s.type); } else samplesSeen.add(s.sample); }
  }
  ok(fieldsSeen.size === 4 && typesSeen.size === S.STITCH_TYPES.length && samplesSeen.size === SAMPLES.length, 'tour covers every field, stitch type and sample picture');
  // stitch order and piece: every stitch once, count equals the layout count
  let pieces = 0;
  for (const spec of V.planShots(99).concat(V.planShots(100))) for (const order of ['rows', 'colours']) {
    const piece = V.buildPiece({ ...spec, order }), n = piece.stitches.length;
    const direct = S.layoutStitches(piece.grid, { type: spec.type, slant: spec.slant || '/', thickness: 0.95 });
    eq(n, direct.length, `${spec.key}/${order}: stitch count equals the layout`);
    eq(piece.order.length, n, `${spec.key}/${order}: order has one entry per stitch`);
    eq(new Set(piece.order).size, n, `${spec.key}/${order}: each stitch appears once`);
    ok(piece.order.every(i => Number.isInteger(i) && i >= 0 && i < n), `${spec.key}/${order}: order indices in range`);
    if (order === 'colours') { let ok2 = true; for (let i = 1; i < n; i++) if (piece.stitches[piece.order[i]].c < piece.stitches[piece.order[i - 1]].c) ok2 = false; ok(ok2, `${spec.key}: colour order never goes back to an earlier colour`); }
    else { let ok2 = true; const row = s => Math.floor(Math.min(s.y1, s.y2) + 0.5); for (let i = 1; i < n; i++) if (row(piece.stitches[piece.order[i]]) < row(piece.stitches[piece.order[i - 1]])) ok2 = false; ok(ok2, `${spec.key}: row order never goes up`); }
    ok(n > 20 && n < 1800, `${spec.key}: ${n} stitches is a size that finishes in 12 s`);
    pieces++;
  }
  // framing for 1280x800 and 720x1280, with and without a plate band
  const frames = [[1280, 800, { t: 230, b: 300, w: 1280 }], [720, 1280, { t: 330, b: 420, w: 720 }], [1280, 800, null], [720, 1280, null], [1280, 800, { t: 300, b: 300, w: 450 }]];
  let bad = '', checked = 0;
  for (const [W, H, band] of frames) {
    const R = V.clearRegion(W, H, band), cw = band ? Math.min(W, band.w) : W, t = band ? band.t : H * 0.18, b = band ? band.b : H * 0.18;
    ok(R.x >= (W - cw) / 2 && R.x + R.w <= (W + cw) / 2 + 1e-6 && R.y >= t && R.y + R.h <= H - b + 1e-6 && Math.abs(R.cx - W / 2) < 1e-6, `region inside the clear band for ${W}x${H}`);
    const inR = (q, m = 1e-6) => q.x >= R.x - m && q.x <= R.x + R.w + m && q.y >= R.y - m && q.y <= R.y + R.h + m;
    for (const spec of V.planShots(5)) {
      const piece = V.buildPiece(spec), g = piece.grid;
      for (let u = 0; u <= 1.0001; u += 0.02) {
        const c = V.camera(piece, Math.min(1, u), R), tp = V.project(c, R, c.tx, c.ty);
        // the zoom, close or pulled back, keeps thread large and the newest stitches in the band
        if (c.cell < (u <= 0.6 ? 14 : 6)) bad += ` thin ${spec.key} ${W}x${H} u=${u.toFixed(2)}`;
        if (u <= 0.6 && !(Math.abs(tp.x - R.cx) < R.w * 0.2 && Math.abs(tp.y - R.cy) < R.h * 0.2) ) bad += ` follow ${spec.key} ${W}x${H} u=${u.toFixed(2)}`;
        checked++;
      }
      // finished piece (mesh and all) fully inside the region
      const c1 = V.camera(piece, 1, R), a = V.project(c1, R, -0.6, -0.6), z = V.project(c1, R, g.w + 0.6, g.h + 0.6);
      if (!(inR(a) && inR(z))) bad += ` finished ${spec.key} ${W}x${H}`;
      // close shot: thread is a good size, over 20 px per cell, and the region holds several rows
      const c0 = V.camera(piece, 0.3, R);
      if (c0.close < 20 || c0.close * 7 > R.h + 1e-6) bad += ` close ${spec.key} ${W}x${H}`;
    }
  }
  ok(!bad, `framing holds in ${frames.length} frames over ${checked} camera samples${bad.slice(0, 200)}`);
  // each frame draws with only finite numbers on a recording context
  const mk = () => { let nan = 0, calls = 0; const st = {}; return new Proxy(st, { get(t, k) { if (k === '__nan') return nan; if (k === '__calls') return calls; if (k in t) return t[k]; return (...a) => { calls++; for (const x of a) if (typeof x === 'number' && !Number.isFinite(x)) nan++; }; }, set(t, k, v) { t[k] = v; return true; } }); };
  let frames2 = 0, nan = 0;
  for (const [W, H, band] of frames.slice(0, 2)) for (const spec of V.planShots(8).slice(0, 5)) { const piece = V.buildPiece(spec), R = V.clearRegion(W, H, band); for (let u = 0; u <= 1; u += 0.1) { const g = mk(); V.drawShot(g, piece, u, R); nan += g.__nan + (g.__calls > 5 ? 0 : 1); frames2++; } }
  eq(nan, 0, `${frames2} frames drawn on a recording context: no NaN`);
  const sp = V.planShots(3)[0], pc = V.buildPiece(sp);
  ok(V.plateFor(pc).title.length > 3 && V.plateFor(pc).params.length === 2, 'plate text names the stitch and gives two numbers');
  ok(/import '\.\/saver\.js'/.test(fs.readFileSync(path.join(here, 'main.js'), 'utf8')), 'main.js imports saver.js');
  console.log(`saver: ${passes - before} checks, ${pieces} pieces built, ${checked} camera samples`);
}
// 8 3D threads, progress, world ---------------------------------------------
{
  const before = passes;
  const T3 = await import('./thread3d.js');
  const V3 = await import('./view3d.js');
  // paths: ends in the holes below the canvas, the arc clears the canvas threads
  let bad = '';
  for (const type of S.STITCH_TYPES.map(t => t.id)) for (const slant of ['/', '\\', 'alt']) {
    const g = S.buildGrid({ w: 14, h: 14, shape: 'full', pattern: 'tartan', palette: 'heritage', angle: 0, scale: 1, plaid: true, fade: 0 });
    const st = S.layoutStitches(g, { type, slant, thickness: 0.9 });
    for (const s of st) {
      const p = T3.threadPath(s, 0), e = T3.snapEnds(s);
      if (p[0][2] >= 0 || p[p.length - 1][2] >= 0) bad += ` ends-above ${type}`;
      if (p[0][0] !== e.x1 || p[0][1] !== e.y1 || p[p.length - 1][0] !== e.x2) bad += ` ends-off ${type}`;
      const mid = p[Math.floor(p.length / 2)][2];
      if (mid < T3.CANVAS_R + s.w * T3.FLAT / 2 - 1e-9) bad += ` sinks ${type}`;
      if (!p.every(q => q.every(Number.isFinite))) bad += ` nan ${type}`;
      // the cells a stitch covers are stitched cells of the grid
      const r = T3.stitchCells(s);
      if (r.x0 > r.x1 || r.y0 > r.y1) bad += ` cells-empty ${type}`;
      for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) if (!(x >= 0 && y >= 0 && x < g.w && y < g.h && g.cells[y * g.w + x] >= 0)) bad += ` cells-off ${type}`;
      if (['tent', 'half', 'cross', 'upcross'].includes(type) && (r.x0 !== r.x1 || r.y0 !== r.y1)) bad += ` cells-many ${type}`;
    }
    // tent snaps both ends onto holes
    if (type === 'tent') ok(st.every(s => { const e = T3.snapEnds(s); return [e.x1, e.y1, e.x2, e.y2].every(Number.isInteger); }), `tent ${slant}: both ends on holes`);
  }
  ok(!bad, `paths and cells for every stitch type${bad.slice(0, 200)}`);
  // the needle: nothing laid at f=0, the whole path laid and tight at f=1
  const s0 = { x1: 2, y1: 5, x2: 3, y2: 4, w: 0.64, c: 0 };
  const a0 = T3.needleState(s0, 0), a1 = T3.needleState(s0, 1), am = T3.needleState(s0, 0.5);
  ok(a0.thread.length === 0 && a0.show && a0.lift === 1, 'needle at f=0: no thread laid, needle shown, slack');
  ok(a1.thread.length >= a1.path.length && !a1.show && a1.lift === 0, 'needle at f=1: thread laid, needle gone, tight');
  let mid = false; for (let f = 0.05; f < 0.78; f += 0.01) { const n = T3.needleState(s0, f); if (n.thread.length >= 2 && n.thread.length < a1.thread.length && n.tip[2] > 0) mid = true; }
  ok(mid && am.thread.length >= 2, 'needle mid-stitch: part of the thread laid while the tip is over the canvas');
  let nn = 0; for (let f = 0; f <= 1.0001; f += 0.01) { const n = T3.needleState(s0, f); if (![...n.tip, ...n.dir].every(Number.isFinite)) nn++; }
  eq(nn, 0, 'needle tip and direction finite over f');
  // a slack thread stands higher than a tight one
  ok(T3.arcHeight(0.6, 0.5, 1) > T3.arcHeight(0.6, 0.5, 0), 'slack arc is higher');
  // progress: palette change keeps all done; one painted cell is re-queued first
  const gp = { w: 20, h: 20, shape: 'heart', pattern: 'tartan', palette: 'heritage', angle: 0, scale: 1, plaid: true, fade: 0 };
  const g0 = S.buildGrid(gp), l0 = S.layoutStitches(g0, { type: 'tent', slant: '/', thickness: 0.9 });
  const m0 = T3.mergeProgress(null, l0);
  eq(m0.k, 0, 'first layout: nothing done'); eq(m0.list.length, l0.length, 'first layout: every stitch queued');
  const order = T3.rowOrder(l0); ok(order.length === l0.length && new Set(order).size === l0.length, 'row order is a permutation');
  const full = { list: m0.list, k: m0.list.length };
  const m1 = T3.mergeProgress(full, S.layoutStitches(S.buildGrid({ ...gp, palette: 'ocean' }), { type: 'tent', slant: '/', thickness: 0.5 }));
  eq(m1.k, l0.length, 'palette and thickness change keeps every stitch done');
  const ci = g0.cells.findIndex(c => c >= 0), cx = ci % 20, cy = Math.floor(ci / 20);
  const newC = (g0.cells[ci] + 1) % g0.palette.length;
  const g1 = T3.applyPaint(g0, new Map([[`${cx},${cy}`, newC], ['99,99', 1], ['-1,3', 1]]));
  eq(g1.cells[ci], newC, 'paint sets the cell'); eq([...g1.cells].filter((c, i) => c !== g0.cells[i]).length, 1, 'paint outside the grid is ignored');
  const l1 = S.layoutStitches(g1, { type: 'tent', slant: '/', thickness: 0.9 });
  const m2 = T3.mergeProgress(full, l1, new Set([ci]), 20);
  eq(m2.k, l0.length - 1, 'repainted cell: its old stitch is no longer done');
  eq(m2.fresh, 1, 'repainted cell: one fresh stitch');
  ok(m2.list[m2.k].c === newC && T3.stitchCells(m2.list[m2.k]).x0 === cx, 'repainted cell: the needle goes there next');
  const g2 = T3.applyPaint(g0, new Map([[`${cx},${cy}`, -1]]));
  const m3 = T3.mergeProgress(full, S.layoutStitches(g2, { type: 'tent', slant: '/', thickness: 0.9 }), new Set([ci]), 20);
  ok(m3.k === l0.length - 1 && m3.list.length === l0.length - 1 && m3.fresh === 0, 'unpick: the stitch is gone, nothing queued');
  // back threads: same colour, short gaps only
  const bt = T3.backThreads(m0.list, m0.list.length);
  ok(bt.length > 0 && bt.every(b => m0.list[b.i].c === b.c && m0.list[b.i - 1].c === b.c && Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]) <= 2.3), `back threads: ${bt.length}, same colour, gap <= 2.3`);
  near(T3.speedOf(0), 0.5, 1e-9, 'speed at 0'); near(T3.speedOf(100), 512, 1e-9, 'speed at 100');
  // the three.js world, built from the vendored r185 in node
  const THREE = await import('../../vendor/three@0.185.1/build/three.module.js');
  const W = V3.createWorld(THREE);
  let worldBad = '';
  for (const type of S.STITCH_TYPES.map(t => t.id)) {
    const g = S.buildGrid({ ...gp, w: 24, h: 18 }), l = T3.mergeProgress(null, S.layoutStitches(g, { type, slant: 'alt', thickness: 0.9 })).list;
    W.setPiece({ grid: g, list: l, ground: S.CANVAS_COLORS[0], palette: g.palette });
    const inf = W.info();
    if (inf.instances !== l.length) worldBad += ` instances ${type} ${inf.instances}/${l.length}`;
    for (const k of [0, 1.5, l.length / 2 + 0.3, l.length - 0.2, l.length]) {
      W.setProgress(k, true);
      const i2 = W.info();
      if (i2.shown !== Math.min(l.length, Math.floor(k))) worldBad += ` shown ${type} k=${k} ${i2.shown}`;
      if (i2.backShown > i2.shown) worldBad += ` back ${type}`;
    }
    W.setProgress(l.length / 2 + 0.4, true);
    let nan = 0;
    W.scene.traverse(o => {
      if (o.isInstancedMesh) { const a = o.instanceMatrix.array; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) nan++; }
      if (o.isMesh && o.geometry.attributes.position) { const a = o.geometry.attributes.position.array; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) nan++; }
    });
    if (nan) worldBad += ` nan ${type} ${nan}`;
    if (!(W.activeThread.visible && W.needle.visible)) worldBad += ` needle ${type}`;
    // pick round trip: a cell centre in the world maps back to the cell
    for (const [x, y] of [[0, 0], [23, 17], [7, 11]]) { const w3 = W.toWorld(x + 0.5, y + 0.5); const c = W.cellAt(w3[0], w3[1]); if (!c || c.x !== x || c.y !== y) worldBad += ` pick ${x},${y}`; }
    if (W.cellAt(-50, 0) !== null) worldBad += ' pick-outside';
  }
  ok(!worldBad, `3D world for every stitch type${worldBad.slice(0, 200)}`);
  // page wiring: importmap file exists, main imports the 3D modules
  const html = fs.readFileSync(path.join(here, 'index.html'), 'utf8'), mainSrc = fs.readFileSync(path.join(here, 'main.js'), 'utf8');
  const imp = html.match(/"three":\s*"([^"]+)"/);
  ok(imp && fs.existsSync(path.join(here, imp[1])), 'importmap three points at a vendored file');
  ok(fs.existsSync(path.join(here, '../../vendor/three@0.185.1/examples/jsm/controls/OrbitControls.js')), 'OrbitControls is vendored');
  ok(/from '\.\/thread3d\.js'/.test(mainSrc) && /from '\.\/view3d\.js'/.test(mainSrc), 'main.js imports thread3d.js and view3d.js');
  for (const id of ['lv-3d', 'lv-canvas', 'lv-play', 'lv-prog', 'lv-speed', 'lv-flip', 'lv-t-paint', 'lv-t-unpick', 'lv-swatches', 'lv-stats']) ok(html.includes(`id="${id}"`), `index.html has #${id}`);
  for (const m of mainSrc.matchAll(/\$\('([a-z0-9-]+)'\)/g)) ok(html.includes(`id="${m[1]}"`), `main.js id #${m[1]} exists in index.html`);
  console.log(`3d: ${passes - before} checks`);
}
console.log(`${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
