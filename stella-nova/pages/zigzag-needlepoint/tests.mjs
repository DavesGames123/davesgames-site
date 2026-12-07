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
//    6 samples   7 page files and rules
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
  for (const f of ['index.html', 'style.css', 'main.js', 'quantize.js', 'stitch.js', 'render.js', 'chart.js', 'samples.js', 'tests.mjs']) {
    const t = fs.readFileSync(path.join(here, f), 'utf8');
    ok(/GREP MAP|grep -n/i.test(t.slice(0, 2500)), `${f} has a header with a grep map`);
  }
}
console.log(`${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
