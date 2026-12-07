#!/usr/bin/env node
// ============================================================================
//  pages/pengpt/tests.mjs — node tests of the PenGPT page writer
// ----------------------------------------------------------------------------
//    1. vendor: sha256 pins of the upstream page, the weights and the licence;
//       pen.js is the module script of the upstream page, byte for byte
//    2. layout.js: text cleanup, parse (paragraphs, long words), sheet size,
//       line wrap, page break, a seeded flow is repeatable
//    3. the model (node runs pen.js with hand.npz): a short text gives ink for
//       each word, on the baseline, and the same seed gives the same ink
//    4. the page: each id that main.js reads is in index.html; hidden rule;
//       site scripts in order
//    5. saver.js: the seeded shot plan, the camera maths in 16:9 and 9:16,
//       and one frame drawn with the real ink on a stub 2D context
//  --render FILE.svg writes one written page as SVG (the thumbnail source).
//  Usage: node stella-nova/pages/pengpt/tests.mjs      Exit 1 on any failure.
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { clean, parse, geometry, Flow, bounds, strokesOf, pathD, LINE, LONG_WORD } from './layout.js';
import { TEXTS } from './texts.js';
import { planShots, makePlan, shotSeconds, layoutPassage, viewOf, followScale, followTarget, fitTarget, penRect, rectOnScreen, springStep, newCam, inkProgress, drawSheet, sheetGeo } from './saver.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VENDOR = path.resolve(HERE, '../../vendor/pengpt@1f53c20e');
let fails = 0, passes = 0;
const ok = (c, name) => { if (c) passes++; else { fails++; console.log('FAIL  ' + name); } };
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

// ── 1. vendor ────────────────────────────────────────────────────────────
const PINS = {
  'hand.npz': '4470544dc428d1da41a7c5c6096652556b1dc6afc4c87d1ccd1ee62716153514',
  'web/index.html': 'f135e76602c9d65e94c8dea1d0a81f555b5b112becd62d4ba35650506102e635',
  'LICENSE': 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30',
};
for (const f in PINS) ok(sha(path.join(VENDOR, f)) === PINS[f], 'vendor pin ' + f);
{
  const html = fs.readFileSync(path.join(VENDOR, 'web/index.html'), 'utf8'), open = '<script type="module" id="pen">\n';
  const i = html.indexOf(open) + open.length, j = html.indexOf('</script>', i);
  ok(fs.readFileSync(path.join(VENDOR, 'pen.js'), 'utf8') === html.slice(i, j), 'pen.js is the module script of the upstream page');
  ok(/Apache License/.test(fs.readFileSync(path.join(VENDOR, 'LICENSE'), 'utf8')), 'the licence text is Apache');
}

// ── 2. layout ────────────────────────────────────────────────────────────
ok(clean('“hi” — it’s…') === '"hi" - it\'s...', 'clean: quotes, dash, ellipsis');
{
  const p = parse('one two\nthree\n\n  four   five ');
  ok(p.words.join('|') === 'one|two|three|four|five', 'parse: words');
  ok(p.brk.join('') === '00120', 'parse: line and paragraph breaks (' + p.brk.join('') + ')');
  const long = parse('a ' + 'x'.repeat(LONG_WORD * 2 + 3));
  ok(long.words.length === 4 && long.words[1].endsWith('-') && !long.words[3].endsWith('-'), 'parse: a long word is cut with hyphens');
  ok(long.words.every((w) => new TextEncoder().encode(w).length < 46), 'parse: each piece fits the 50 byte prompt of the model');
  ok(parse('').words.length === 0 && parse(' \n \n').words.length === 0, 'parse: empty text');
}
{
  const a4 = geometry({ lines: 24, size: 'a4' }), us = geometry({ lines: 24, size: 'letter' });
  ok(Math.abs(a4.H / a4.W - 1.4142) < 1e-3 && Math.abs(us.H / us.W - 1.2941) < 1e-3, 'geometry: sheet ratios');
  ok(a4.left + a4.text + a4.right - a4.W < 1e-9 && a4.top + 23 * LINE < a4.H, 'geometry: margins and the last line fit');
  const word = (w) => Float32Array.from([0, 0, 1, w, 0, 1, w, 0, 0]);
  const run = (wander) => { const f = new Flow(a4, { wander, seed: 7 }); return Array.from({ length: 400 }, (_, i) => f.place(word(0.3 + (i % 5) * 0.2), i === 50 ? 2 : 0)); };
  const flat = run(0);
  ok(flat.every((p) => p.dx >= a4.left - 1e-6 && p.line < a4.lines), 'flow: each word is inside the margins and the line count');
  ok(flat.every((p, i) => p.dx + 0.3 + (i % 5) * 0.2 <= a4.W - a4.right + 1e-6), 'flow: no word passes the right margin');
  ok(flat.some((p) => p.page === 1) && flat[0].page === 0 && flat[0].line === 0, 'flow: the text goes on to page 2');
  ok(flat[50].line === (flat[49].line + 2) % a4.lines || flat[50].page > flat[49].page, 'flow: a blank line before a paragraph');
  ok(flat.every((p, i) => !i || p.page > flat[i - 1].page || p.line >= flat[i - 1].line), 'flow: lines go down the page');
  ok(JSON.stringify(run(0.8)) === JSON.stringify(run(0.8)), 'flow: the drift is the same for the same seed');
  ok(JSON.stringify(run(0.8)) !== JSON.stringify(flat), 'flow: the drift moves words');
  ok(new Flow(a4).place(new Float32Array(0), 0) === null, 'flow: a word with no ink takes no room');
  ok(pathD([[0, 0]]).includes('l0.001 0') && pathD([[0, 0], [1, 2]]) === 'M0.000 0.000 L1.000 2.000', 'pathD');
}
ok(TEXTS.every((t) => parse(t.text).words.length > 5) && parse(TEXTS[0].text).words.length > 250, 'texts: the first sample fills a page');

// ── 3. the model ─────────────────────────────────────────────────────────
const { Pen, npz } = await import(pathToFileURL(path.join(VENDOR, 'pen.js')).href);
const buf = fs.readFileSync(path.join(VENDOR, 'hand.npz'));
const pen = new Pen(await npz(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)));
ok(pen.writers.length === 1193 && pen.writers.includes('sam'), 'model: 1,192 hands and the empty hand');
ok(pen.n_layer === 8 && pen.n_head === 4 && pen.block_size === 256 && pen.grid === 0.02 && pen.max_text_length === 50, 'model: 8 layers, 4 heads, 256 tokens, grid 0.02, 50 text bytes');
async function ink(text, writer, t, seed) { const out = []; for await (const p of pen.write(text, writer, t, null, seed)) out.push(p); return out; }
{
  const text = parse('Dear reader,\n\nA small neural network wrote this note.'), a = await ink(text.words.join(' '), 'sam', 0.25, 0);
  ok(a.length === text.words.length && a.every((p) => p.length > 0), 'model: ink for each of ' + text.words.length + ' words');
  ok(a.every((p) => { let lo = 9, hi = -9; for (let i = 1; i < p.length; i += 3) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); } return lo > -0.6 && hi < 0.45; }), 'model: each word is near the baseline');
  const b = await ink(text.words.join(' '), 'sam', 0.25, 0), c = await ink(text.words.join(' '), 'sam', 0.25, 1);
  ok(a.every((p, i) => p.length === b[i].length && p.every((u, k) => u === b[i][k])), 'model: the same seed gives the same ink');
  ok(a.some((p, i) => p.length !== c[i].length || p.some((u, k) => u !== c[i][k])), 'model: a new seed gives new ink');
  const f = new Flow(geometry(), { seed: 7 }), at = a.map((p, i) => f.place(p, text.brk[i]));
  ok(at[2].line === 2 && at[0].line === 0, 'model + flow: the paragraph starts after a blank line');
  ok(strokesOf(a[0]).length >= 1 && strokesOf(a[0]).every((s) => s.length >= 1), 'strokesOf gives pen-down runs');
}

// ── 4. the page ──────────────────────────────────────────────────────────
{
  const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8'), js = fs.readFileSync(path.join(HERE, 'main.js'), 'utf8'), css = fs.readFileSync(path.join(HERE, 'style.css'), 'utf8');
  const ids = [...js.matchAll(/\$\('([a-zA-Z]+)'\)/g)].map((m) => m[1]).concat([...js.matchAll(/for \(const id of \[([^\]]+)\]/g)].flatMap((m) => m[1].match(/[a-zA-Z]+/g)));
  const missing = [...new Set(ids)].filter((id) => !html.includes('id="' + id + '"'));
  ok(missing.length === 0, 'each id that main.js reads is in index.html (' + missing.join(', ') + ')');
  ok(/\[hidden\]\{display:none!important\}/.test(css), 'style.css has the hidden rule');
  ok(/gpu-guard\.js"><\/script>\s*<script src="\.\.\/\.\.\/lib\/wishlist\.js"><\/script>\s*<script src="\.\.\/\.\.\/lib\/stats-beacon\.js">/.test(html), 'site scripts in order');
  ok(fs.existsSync(path.resolve(HERE, '../pengpt-explained/index.html')), 'the "How it works" link has a page');
}

// ── 5. the screensaver ───────────────────────────────────────────────────
{
  const hands = pen.writers.slice(1), A = planShots(1234, 40, hands), B = planShots(1234, 40, hands), C = planShots(98765, 40, hands);
  ok(JSON.stringify(A) === JSON.stringify(B), 'saver: the same seed gives the same plan');
  ok(JSON.stringify(A.map((s) => s.hand + s.start)) !== JSON.stringify(C.map((s) => s.hand + s.start)), 'saver: a different seed gives a different order');
  ok(A.every((s) => s.seconds >= 5 && s.seconds <= 12) && planShots(5, 60, hands, 0).concat(planShots(5, 60, hands, 1)).every((s) => s.seconds >= 5 && s.seconds <= 12), 'saver: each shot lasts 5 to 12 s (calm 0 and 1 too)');
  ok(A.every((s, i) => !i || (s.hand !== A[i - 1].hand && s.textId !== A[i - 1].textId && s.passage !== A[i - 1].passage)), 'saver: no shot repeats the one before (hand, text, passage)');
  ok(new Set(A.map((s) => s.hand)).size >= 20 && new Set(A.map((s) => s.textId)).size === TEXTS.length, 'saver: many hands and every text in 40 shots (' + new Set(A.map((s) => s.hand)).size + ' hands)');
  ok(A.every((s) => { const n = parse(s.passage).words.length; return n >= 7 && n <= 18 && n === s.words; }), 'saver: a passage has 7 to 18 words');
  ok(A.every((s) => TEXTS.find((t) => t.id === s.textId) && parse(TEXTS.find((t) => t.id === s.textId).text).words.join(' ').includes(parse(s.passage).words.join(' '))), 'saver: each passage is a run of words of its public domain text');
  ok(A.some((s) => s.kind === 'pull') && A.some((s) => s.kind === 'follow'), 'saver: both pull-back and follow shots');
  ok(makePlan(1, ['sam']).next().hand === 'sam' && planShots(1, 3, ['sam']).length === 3, 'saver: one hand only still plans');

  // The camera: the pen line and the pulled-back ink stay inside the clear band.
  const pts = (await ink(parse(A[0].passage).words.join(' '), A[0].hand, A[0].temperature, A[0].seed));
  const frames = [[1280, 800, { t: 190, b: 330 }], [720, 1280, { t: 250, b: 380 }], [1280, 800, null], [720, 1280, null], [1920, 1080, { t: 260, b: 400 }]];
  for (const [W, H, band] of frames) {
    const v = viewOf(W, H, band), L = layoutPassage(A[0].passage, pts, W / H, A[0].seed), tag = `${W}x${H}${band ? '' : ' no plate'}`;
    let worst = 0, inband = true;
    for (let n = 0; n <= L.total; n += Math.max(1, Math.floor(L.total / 40))) {
      const tip = inkProgress(L, n).tip, tg = followTarget(tip, v, 1.1), r = rectOnScreen(tg, v, penRect(tip));
      inband = inband && r.y0 >= v.t - 1e-6 && r.y1 <= H - v.b + 1e-6 && Math.abs((r.y0 + r.y1) / 2 - v.mid) < 1e-6;
      worst = Math.max(worst, (r.y1 - r.y0) / v.bh);
    }
    ok(inband && worst <= 0.62, `saver camera ${tag}: the pen line sits in the band (${(worst * 100).toFixed(0)}% of it)`);
    const fit = fitTarget(L.box, v, followScale(v, 1.1)), r = rectOnScreen(fit, v, L.box);
    ok(r.y0 >= v.t - 1e-6 && r.y1 <= H - v.b + 1e-6 && r.x0 >= 0 && r.x1 <= W, `saver camera ${tag}: all the ink sits in the band (y ${r.y0.toFixed(0)} to ${r.y1.toFixed(0)}, band ${v.t.toFixed(0)} to ${(H - v.b).toFixed(0)})`);
    ok(fit.s <= followScale(v, 1.1) + 1e-9 && followScale(v, 1) * 0.55 * 1.1 > 8, `saver camera ${tag}: pull-back is never closer than follow; the text is large enough to read`);
  }
  // The spring: no overshoot, no jump.
  const cam = newCam({ x: 0, y: 0, s: 100 }), tgt = { x: 5, y: 2, s: 150 };
  let maxX = 0, maxStep = 0, px = 0;
  for (let i = 0; i < 400; i++) { springStep(cam, tgt, 1 / 60); maxX = Math.max(maxX, cam.x); maxStep = Math.max(maxStep, Math.abs(cam.x - px)); px = cam.x; }
  ok(maxX <= 5.0001 && Math.abs(cam.x - 5) < 0.01 && Math.abs(cam.s - 150) < 0.5 && maxStep < 0.1, 'saver spring: arrives with no overshoot and no jump');

  // One frame, drawn with the real ink on a stub context.
  const L = layoutPassage(A[0].passage, pts, 1280 / 800, A[0].seed), calls = {};
  const g = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (...a) => { calls[k] = (calls[k] || 0) + 1; }), set: (t, k, v) => { t[k] = v; return true; } });
  const v = viewOf(1280, 800, { t: 190, b: 330 }), cam2 = newCam(followTarget(inkProgress(L, L.total / 2).tip, v, 1));
  const shot = { layout: L, paper: A[0].paper, ink: A[0].ink }, half = drawSheet(g, shot, cam2, v, L.total / 2), moves = calls.moveTo || 0;
  const full = drawSheet(g, shot, cam2, v, L.total);
  ok(L.strokes.length > 5 && L.total > 500 && half.full < full.full && (calls.moveTo || 0) > moves && calls.lineTo > L.total / 3, `saver draw: ${L.strokes.length} strokes, ${L.total} points drawn as vectors; half the ink then all of it`);
  ok(sheetGeo(1.6).W > sheetGeo(0.56).W && L.geo.H > L.geo.top && L.geo.nLines >= 2, 'saver layout: a narrower sheet in a portrait frame; the lines of the passage');
}

// ── render ───────────────────────────────────────────────────────────────
const ri = process.argv.indexOf('--render');
if (ri > 0) {
  const t = TEXTS[0], text = parse(t.text), geo = geometry(), f = new Flow(geo, { wander: 0.5, seed: 7 });
  const words = await ink(text.words.join(' '), process.argv[ri + 2] || 'sam', 0.25, 0);
  let d = '';
  words.forEach((p, i) => { const at = f.place(p, text.brk[i]); if (at && at.page === 0) for (const s of strokesOf(p, at.dx, at.dy)) d += `<path d="${pathD(s)}"/>`; });
  let lines = '';
  for (let k = 0; k < geo.lines; k++) lines += `<line x1="0" x2="${geo.W}" y1="${geo.top + k * LINE}" y2="${geo.top + k * LINE}"/>`;
  fs.writeFileSync(process.argv[ri + 1], `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${geo.W} ${geo.H}" width="${Math.round(geo.W * 120)}" height="${Math.round(geo.H * 120)}"><rect width="100%" height="100%" fill="#fdfcf8"/><g stroke="#bccadb" stroke-width=".008">${lines}<line stroke="#e7a3a3" x1="${geo.left - 0.18}" x2="${geo.left - 0.18}" y1="0" y2="${geo.H}"/></g><g fill="none" stroke="#1a237e" stroke-width=".0135" stroke-linecap="round" stroke-linejoin="round">${d}</g></svg>`);
  console.log('wrote ' + process.argv[ri + 1] + ' (' + words.length + ' words, ' + (f.page + 1) + ' page(s))');
}

console.log((fails ? 'FAILED' : 'ok') + '  pengpt tests: ' + passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
