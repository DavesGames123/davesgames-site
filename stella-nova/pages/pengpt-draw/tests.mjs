#!/usr/bin/env node
// ============================================================================
//  pages/pengpt-draw/tests.mjs — node tests of the PenGPT Sketchpad
// ----------------------------------------------------------------------------
//    1. vendor: sha256 pins and byte sizes of sketch.npz and words.npz (and of
//       hand.npz, the upstream page and the licence); each file under 95 MB;
//       VENDOR.md lists the files and states the training data
//    2. core.js: the file sizes, the progress maths (the total is the known
//       size, never a header), strokes, the SVG file
//    3. the page: each id that main.js reads is in index.html; the head rules;
//       the style rules; the sibling links and the credit; nothing is fetched
//       when the page opens
//    4. strokes.js: ten recorded drawings, under 300 KB, inside the sheet
//    5. saver.js: the seeded shot plan, the camera maths, one frame on a stub
//       2D context
//    6. the model (node runs pen.js with the two files): ONE drawing of
//       "a cat" from seed 100 gives finite points inside the sheet, and it
//       is the first drawing of strokes.js again. About 30 s.
//  Usage: node stella-nova/pages/pengpt-draw/tests.mjs      Exit 1 on any failure.
//  grep -n '^// ── ' tests.mjs   lists the six sections.
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SIZES, TOTAL_BYTES, SHEET, IDEAS, progressOf, loadLabel, strokesOf, firstPoints, countPoints, pathD, penBudget, boxOf, svgFile } from './core.js';
import { DRAWINGS, PROMPTS, strokesOf as recorded } from './strokes.js';
import { RECORDED, SAVER_PROMPTS, makePlan, planShots, shotSeconds, rng, layoutShot, inkProgress, viewOf, project, fitScale, followTarget, fitTarget, springStep, newCam, drawSheet } from './saver.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VENDOR = path.resolve(HERE, '../../vendor/pengpt@1f53c20e');
let fails = 0, passes = 0;
const ok = (c, name) => { if (c) passes++; else { fails++; console.log('FAIL  ' + name); } };
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const read = (f) => fs.readFileSync(path.join(HERE, f), 'utf8');

// ── 1. vendor ────────────────────────────────────────────────────────────
const PINS = {
  'sketch.npz': ['096c56ab634897bd500ed67aa80692e4edcf9fed697ed9beb1beebfb0fa5ce2a', 49845522],
  'words.npz': ['f2264f7431bd3c617c2b79bb42ec06e680820607650097c98feb8485e22ec77c', 25875536],
  'hand.npz': ['4470544dc428d1da41a7c5c6096652556b1dc6afc4c87d1ccd1ee62716153514', 5800624],
  'web/index.html': ['f135e76602c9d65e94c8dea1d0a81f555b5b112becd62d4ba35650506102e635', 44990],
  'LICENSE': ['cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30', 11358],
};
for (const f in PINS) {
  const file = path.join(VENDOR, f);
  ok(sha(file) === PINS[f][0], 'vendor sha256 ' + f);
  ok(fs.statSync(file).size === PINS[f][1], 'vendor size ' + f);
  ok(fs.statSync(file).size < 95 * 1024 * 1024, 'vendor under 95 MB ' + f);
}
ok(SIZES.sketch === PINS['sketch.npz'][1] && SIZES.words === PINS['words.npz'][1], 'core.js SIZES are the file sizes');
{
  const v = fs.readFileSync(path.join(VENDOR, 'VENDOR.md'), 'utf8');
  ok(v.includes(PINS['sketch.npz'][0]) && v.includes(PINS['words.npz'][0]), 'VENDOR.md lists the sha256 of both files');
  ok(v.includes('49,845,522') && v.includes('25,875,536'), 'VENDOR.md lists the sizes');
  ok(!/Not hosted here: the drawing model/.test(v), 'VENDOR.md no longer says the drawing model is not hosted');
  ok(/Quick, Draw!/.test(v) && /TU-Berlin/.test(v) && /COCO/.test(v) && /no licence/.test(v), 'VENDOR.md states the training data and that no licence is named');
  const pen = fs.readFileSync(path.join(VENDOR, 'pen.js'), 'utf8');
  ok(/export class Words/.test(pen) && /async \*draw\(/.test(pen), 'pen.js has Words and Pen.draw');
}

// ── 2. core.js ───────────────────────────────────────────────────────────
ok(TOTAL_BYTES === 75721058, 'total bytes of both files');
ok(loadLabel() === 'Load the drawing model (76 MB)', 'the button label: ' + loadLabel());
ok(progressOf(0).percent === 0 && progressOf(0).total === TOTAL_BYTES, 'progress: start');
ok(progressOf(TOTAL_BYTES / 2).percent === 50, 'progress: half of the known total');
ok(progressOf(TOTAL_BYTES).percent === 100 && progressOf(TOTAL_BYTES).fraction === 1, 'progress: the end');
ok(progressOf(TOTAL_BYTES * 1.2).percent === 100 && progressOf(TOTAL_BYTES * 1.2).total === TOTAL_BYTES * 1.2, 'progress: more bytes than expected stay at 100 %');
ok(progressOf(-5).got === 0 && progressOf(NaN).got === 0 && progressOf(undefined).percent === 0, 'progress: bad input');
ok(progressOf(TOTAL_BYTES / 2).text === '37.9 of 75.7 MB', 'progress text: ' + progressOf(TOTAL_BYTES / 2).text);
{
  const bars = [0, 1e6, 2e7, 5e7, 7e7, TOTAL_BYTES].map((g) => progressOf(g).fraction);
  ok(bars.every((b, i) => !i || b >= bars[i - 1]), 'progress never goes back');
  const p = Float32Array.from([0, 0, 1, 1, 0, 1, 1, 1, 0, 2, 2, 1, 3, 3, 1, 3, 3, 0]);
  const st = strokesOf(p);
  ok(st.length === 2 && st[0].length === 2 && st[1].length === 2, 'strokesOf: two strokes');
  ok(countPoints(st) === 4 && firstPoints(st, 3).length === 2 && firstPoints(st, 3)[1].length === 1 && firstPoints(st, 0).length === 0, 'firstPoints');
  ok(pathD([[0, 0]]).includes('l0.001 0') && pathD([[0, 0], [1, 2]]) === 'M0.000 0.000 L1.000 2.000' && pathD([]) === '', 'pathD');
  ok(penBudget(16, 0) === 4 && penBudget(500, 0) === 19 && penBudget(16, 14300) === 160, 'pen budget: slow for a short backlog, quick for a long one');
  const svg = svgFile(st);
  ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-0.62 -0.62 1.24 1.24"') && svg.includes('<rect') && (svg.match(/<path /g) || []).length === 2, 'svgFile: sheet, rect, two paths');
  ok(boxOf([]) === null && boxOf(st).x1 === 3, 'boxOf');
  ok(IDEAS.length >= 20 && IDEAS.every((t) => /^[a-z ]+$/.test(t)), 'ideas: plain lower-case phrases');
  const bad = /\b(gun|knife|blood|kill|dead|naked|nude|sex|bomb|weapon|murder|violent)\b/i;
  ok(IDEAS.every((t) => !bad.test(t)) && SAVER_PROMPTS.every((t) => !bad.test(t)) && !bad.test(read('index.html')), 'no suggestive or violent prompts');
}

// ── 3. the page ──────────────────────────────────────────────────────────
{
  const html = read('index.html'), main = read('main.js'), css = read('style.css');
  const ids = new Set([...main.matchAll(/\$\('([A-Za-z]+)'\)/g)].map((m) => m[1]));
  ok(ids.size >= 18, 'main.js reads ' + ids.size + ' ids');
  for (const id of ids) ok(new RegExp(`id="${id}"`).test(html), 'index.html has #' + id);
  ok((html.match(/class="sheet"/g) || []).length === 4, 'four sheets');
  const head = html.slice(0, html.indexOf('</head>'));
  const i1 = head.indexOf('<script src="../../lib/gpu-guard.js"></script>'), i2 = head.indexOf('<script src="../../lib/wishlist.js"></script>'), i3 = head.indexOf('<script src="../../lib/stats-beacon.js"></script>');
  const iv = head.indexOf('<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">'), id = head.indexOf('<meta name="description"');
  ok(i1 > 0 && i1 < i2 && i2 < i3 && i3 < iv && iv < id, 'head: site scripts in order, then viewport, then description');
  ok(head.indexOf('<meta charset') > i3, 'head: charset meta after the three scripts (as the sibling pages)');
  ok(html.includes("<script>if(window!==window.top)document.documentElement.classList.add('in-frame')</script>"), 'in-frame script');
  ok(/<title>PenGPT Sketchpad/.test(html), 'title');
  ok(css.includes('[hidden]{display:none!important}'), 'style.css has the hidden rule');
  ok(!/body\s*\{[^}]*overflow-x/.test(css) && /html\{[^}]*overflow-x:hidden/.test(css), 'overflow-x on html only');
  ok(!/Playfair|Cormorant|JetBrains/i.test(css + html + main), 'no banned fonts');
  ok(/#0a0c12/.test(css), 'dark page colour');
  ok(/href="\.\.\/pengpt\/index\.html"/.test(html) && /href="\.\.\/pengpt-explained\/index\.html"/.test(html), 'links to the two sibling pages');
  ok(/Page Writer/.test(html) && /How PenGPT Writes/.test(html), 'sibling link names');
  ok(/github\.com\/greydanus\/pengpt/.test(html) && /Sam Greydanus/.test(html) && /apache\.org\/licenses\/LICENSE-2\.0/.test(html) && /Apache License 2\.0/.test(html), 'credit: author, link and licence');
  ok(/Quick, Draw!/.test(html) && /Sketchy/.test(html) && /TU-Berlin/.test(html) && /COCO/.test(html) && /TinyCLIP/.test(html) && /SigLIP 2/.test(html), 'training data named');
  ok(/Load the drawing model \(76 MB\)/.test(html) && /id="load"/.test(html), 'the load button says 76 MB');
  ok(/role="progressbar"/.test(html) && /id="stopLoad"/.test(html), 'progress bar and stop button');
  ok(!/<[^>]*id="drawBtn"[^>]*disabled/.test(html), 'Draw is not disabled by the markup');
  // The controls are at least 40 px high.
  ok(/button\{[^}]*min-height:40px/.test(css) && /input\[type=text\],input\[type=number\]\{[^}]*min-height:40px/.test(css) && /input\[type=range\]\{[^}]*min-height:40px/.test(css), 'controls at least 40 px');
  ok(/grid-template-columns:minmax\(0,1fr\)/.test(css) && /max-width:900px/.test(css), 'phone layout');
  // Nothing big is fetched at load: main.js has no fetch and sends {load: true} only from the button.
  ok(!/fetch\(/.test(main) && !/\.npz/.test(main), 'main.js fetches nothing');
  const sends = [...main.matchAll(/postMessage\(\{ load: true \}\)/g)];
  ok(sends.length === 1 && /function startLoad/.test(main.slice(0, main.indexOf(sends[0][0]))), 'the one load message is in startLoad');
  ok(/el\.load\.addEventListener\('click', startLoad\)/.test(main) && !/\bstartLoad\(\);?\s*$/m.test(main.replace(/function startLoad[\s\S]*?\n}\n/, '')), 'startLoad runs from the button only');
  const w = read('worker.js');
  ok(!/^(await |fetch\()/m.test(w) && /if \(m\.load\)/.test(w), 'worker fetches only on {load}');
  ok(/signal: ctl\.signal/.test(w) && /m\.abort/.test(w), 'worker: the download can be stopped');
  ok(!/content-length/i.test(w.replace(/\/\/.*$/gm, '')) && !/content-length/i.test(main.replace(/\/\/.*$/gm, '')), 'no content-length in the code');
  ok(/Math\.max\(TOTAL_BYTES, got\)/.test(w), 'worker progress uses the known total');
  ok(/pen\.draw\(m\.text, '', /.test(w), 'worker calls pen.draw as upstream does');
  for (const f of ['index.html', 'style.css', 'main.js', 'worker.js', 'saver.js', 'core.js', 'strokes.js', 'tests.mjs']) {
    const text = read(f), top = text.slice(0, 3200);
    ok(/^(<!DOCTYPE html>[\s\S]{0,1500}<!--|\/\*|\/\/|#!)/.test(text) && /grep/i.test(top), 'header comment with a grep map: ' + f);
  }
}

// ── 4. strokes.js ────────────────────────────────────────────────────────
{
  const bytes = fs.statSync(path.join(HERE, 'strokes.js')).size;
  ok(bytes < 300 * 1024, 'strokes.js under 300 KB (' + bytes + ')');
  ok(DRAWINGS.length === 10 && PROMPTS.length === 10 && new Set(PROMPTS).size === 10, 'ten different recorded prompts');
  let inside = true, finite = true, many = true;
  for (const d of DRAWINGS) {
    const s = recorded(d);
    many = many && s.length >= 1 && countPoints(s) >= 100;
    for (const st of s) for (const [x, y] of st) { finite = finite && Number.isFinite(x) && Number.isFinite(y); inside = inside && x > SHEET.min && x < SHEET.min + SHEET.size && y > SHEET.min && y < SHEET.min + SHEET.size; }
  }
  ok(finite && inside && many, 'recorded points are finite, inside the sheet, and not empty');
  ok(RECORDED.every((p) => SAVER_PROMPTS.includes(p)) && SAVER_PROMPTS.length === 16 && new Set(SAVER_PROMPTS).size === 16, 'the saver list has 16 prompts, ten of them recorded');
}

// ── 5. saver.js ──────────────────────────────────────────────────────────
{
  const a = planShots(42, 40), b = planShots(42, 40), c = planShots(43, 40);
  ok(JSON.stringify(a) === JSON.stringify(b), 'plan: the same seed gives the same shots');
  ok(JSON.stringify(a) !== JSON.stringify(c), 'plan: another seed gives other shots');
  ok(a.every((s) => s.seconds >= 5 && s.seconds <= 12), 'plan: each shot is 5 to 12 s (' + Math.min(...a.map((s) => s.seconds)) + ' to ' + Math.max(...a.map((s) => s.seconds)) + ')');
  ok(a.every((s, i) => !i || s.prompt !== a[i - 1].prompt), 'plan: no prompt twice in a row');
  ok(planShots(7, 400).every((s, i, all) => !i || s.prompt !== all[i - 1].prompt), 'plan: no repeat in 400 shots, across the reshuffles');
  ok(new Set(a.map((s) => s.prompt)).size >= 12, 'plan: 40 shots use most of the 16 prompts');
  const rec = planShots(9, 60, RECORDED);
  ok(rec.every((s) => s.recorded >= 0 && RECORDED.includes(s.prompt)), 'plan: with no model only recorded prompts come');
  ok(rec.every((s, i) => !i || s.prompt !== rec[i - 1].prompt), 'plan: no repeat among the recorded prompts');
  ok(a.every((s) => s.zoom >= 1.9 && s.zoom <= 2.8 && s.draw >= 0.6 && s.draw <= 0.7), 'plan: zoom and drawing share');
  const calmSlow = Array.from({ length: 200 }, (_, i) => shotSeconds(i % 2, rng(i + 1)));
  ok(calmSlow.every((s) => s >= 5 && s <= 12), 'shotSeconds stays 5 to 12 for calm 0 and 1');
  // a plan that switches pool in the middle (the model is loaded while it plays)
  const p = makePlan(5);
  const mix = [p.next(RECORDED), p.next(RECORDED), p.next(SAVER_PROMPTS), p.next(SAVER_PROMPTS), p.next(RECORDED)];
  ok(mix.every((s, i) => !i || s.prompt !== mix[i - 1].prompt) && mix[4].recorded >= 0, 'plan: a change of pool keeps the rules');

  for (const [W, H] of [[1600, 900], [900, 1600]]) {
    const v = viewOf(W, H, { t: H * 0.2, b: H * 0.2 }), full = fitTarget(v);
    const sheet = SHEET.size * full.s;
    ok(sheet <= Math.min(W, v.bh) + 1e-6 && sheet > 0.85 * Math.min(W, v.bh), `camera ${W}x${H}: the sheet fits the band`);
    const s0 = recorded(DRAWINGS[0]), L = layoutShot(s0), pr = inkProgress(L, L.total / 2);
    const tg = followTarget(pr.tip, v, 2.2), cam = newCam(fullAt(v));
    let steps = 0, prev = cam.s, jump = 0;
    for (; steps < 600 && (Math.abs(cam.x - tg.x) > 1e-3 || Math.abs(cam.s / tg.s - 1) > 1e-3); steps++) { springStep(cam, tg, 1 / 60); jump = Math.max(jump, Math.abs(cam.s - prev) / prev); prev = cam.s; }
    ok(steps < 600 && jump < 0.1, `camera ${W}x${H}: the spring settles on the pen in ${steps} frames, with no jump`);
    const [sx, sy] = project(cam, v, tg.x, tg.y);
    ok(Math.abs(sx - W / 2) < 2 && Math.abs(sy - v.mid) < 2, `camera ${W}x${H}: the tip is at the middle of the band`);
    ok(followTarget([0, 0], v, 2.2).s > fitScale(v) * 1.9, `camera ${W}x${H}: the close view is larger than the whole sheet`);
  }
  function fullAt(v) { return fitTarget(v); }
  // One frame on a stub context, with the ink of recorded drawing 0.
  const calls = { stroke: 0, lineTo: 0, fillRect: 0, fill: 0 };
  const g = new Proxy({}, { get: (t, k) => (k in calls ? () => { calls[k]++; } : typeof k === 'string' ? (() => {}) : undefined), set: () => true });
  const L = layoutShot(recorded(DRAWINGS[0])), v = viewOf(1600, 900, { t: 180, b: 180 });
  const shot = { layout: L, paper: '#fdfcf8', ink: '#1a237e' };
  drawSheet(g, shot, newCam(fitTarget(v)), v, 0);
  const none = calls.lineTo;
  drawSheet(g, shot, newCam(fitTarget(v)), v, L.total / 2);
  const half = calls.lineTo - none;
  drawSheet(g, shot, newCam(fitTarget(v)), v, L.total);
  const all = calls.lineTo - none - half;
  ok(calls.fillRect >= 3 && none <= 3 && half > 100 && all > half, `drawSheet: paper, then ink grows (${none}, ${half}, ${all} lines)`);
  ok(inkProgress(L, 0).full === 0 && inkProgress(L, L.total).full === L.strokes.length && inkProgress(L, 1e9).full === L.strokes.length, 'inkProgress: start and end');
}

// ── 6. the model ─────────────────────────────────────────────────────────
{
  const t0 = Date.now();
  const { Pen, Words, npz, mulberry, spans } = await import(pathToFileURL(path.join(VENDOR, 'pen.js')).href);
  const ab = (f) => { const b = fs.readFileSync(path.join(VENDOR, f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  const pen = new Pen(await npz(ab('sketch.npz'))), words = new Words(await npz(ab('words.npz')));
  pen.encoder = (t) => words.encode(t);
  ok(pen.label_drop > 0 && pen.vector === 1152 && pen.grid === 0.0125, 'model: the drawing model is told a 1152 vector, with guidance');
  const vec = words.encode('a cat');
  ok(vec.length === 1152 && Array.from(vec).every(Number.isFinite), 'words: "a cat" gives 1152 finite numbers');
  let last, parts = 0;
  for await (const pts of pen.draw('a cat', '', 0.6, null, mulberry(100), null, null, null, { guidance: 2, ink: null })) { last = pts; parts++; }
  ok(parts > 3, 'model: the drawing comes in parts (' + parts + ')');
  const st = strokesOf(last);
  let finite = true, inside = true;
  for (const s of st) for (const [x, y] of s) { finite = finite && Number.isFinite(x) && Number.isFinite(y); inside = inside && x > SHEET.min && x < SHEET.min + SHEET.size && y > SHEET.min && y < SHEET.min + SHEET.size; }
  ok(st.length === spans(last).length && st.length >= 3 && countPoints(st) > 100, 'model: ' + st.length + ' strokes, ' + countPoints(st) + ' points');
  ok(finite && inside, 'model: the points are finite and inside the sheet');
  const rec0 = recorded(DRAWINGS[0]);
  let maxd = Infinity;
  if (rec0.length === st.length && countPoints(rec0) === countPoints(st)) { maxd = 0; rec0.forEach((s, i) => s.forEach((q, j) => { maxd = Math.max(maxd, Math.abs(q[0] - st[i][j][0]), Math.abs(q[1] - st[i][j][1])); })); }
  ok(DRAWINGS[0].prompt === 'a cat' && DRAWINGS[0].seed === 100 && maxd < 0.005, 'model: seed 100 gives the first drawing of strokes.js again (max difference ' + maxd + ')');
  console.log('model run: ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
}

console.log(`${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
