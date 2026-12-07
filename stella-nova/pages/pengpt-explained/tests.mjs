#!/usr/bin/env node
// ============================================================================
//  pages/pengpt-explained/tests.mjs — node tests of the PenGPT research page
// ----------------------------------------------------------------------------
//    1. tokens.js walk(): the same base tokens as the upstream numpy code
//       (walk-fixtures.json, made from ScribeTokenizer.encode_bases)
//    2. tokens.js with the merges of the hosted model: merge then expand gives
//       the base tokens again; fewer tokens with more merges; the token
//       geometry is the geometry of the vendored sampler (pen.deltas)
//    3. the model: the tokens of "hello" trace to ink, and the counts that
//       the page text gives are true
//    4. data.js against the meta record of the weights
//    5. the page: ids, hidden rule, script order, links
//    6. saver.js: the seeded shot plan, the cameras of the three shots in
//       16:9 and 9:16, and each shot drawn with the real model on a stub context
//  Usage: node stella-nova/pages/pengpt-explained/tests.mjs    Exit 1 on failure.
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { walk, merge, expand, tables, trace, special, DOWN, UP, N_BASE } from './tokens.js';
import { MODEL, DATA, ABLATIONS } from './data.js';
import { planShots, makePlan, wordData, wordFollow, wordRect, wordScale, boxFit, drawWord, vocabTiles, vocabCols, vocabFollow, vocabRect, vocabBox, drawVocab, handsData, handsFollow, handsRect, handsScale, drawHands, VOCAB_COUNT, KINDS, WORDS, PHRASES } from './saver.js';
import { viewOf, rectOnScreen, springStep, newCam, inkProgress } from '../pengpt/saver.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VENDOR = path.resolve(HERE, '../../vendor/pengpt@1f53c20e');
let fails = 0, passes = 0;
const ok = (c, name) => { if (c) passes++; else { fails++; console.log('FAIL  ' + name); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── 1. walk against upstream ─────────────────────────────────────────────
const fixtures = JSON.parse(fs.readFileSync(path.join(HERE, 'walk-fixtures.json'), 'utf8'));
ok(fixtures.length >= 6, 'fixtures present');
fixtures.forEach((f, i) => ok(eq(walk(f.strokes, 0.02), f.tokens), 'walk: fixture ' + i + ' gives the upstream tokens'));
ok(eq(walk([[[0.04, 0], [0.08, 0.02]]], 0.02), [0, 0, DOWN, 0, 1, UP]), 'walk: travel, pen down, ink, pen up');
ok(eq(walk([[[0, 0]]], 0.02), [DOWN, UP]), 'walk: a dot');

// ── 2. merges of the hosted model ────────────────────────────────────────
const { Pen, npz, mulberry } = await import(pathToFileURL(path.join(VENDOR, 'pen.js')).href);
const buf = fs.readFileSync(path.join(VENDOR, 'hand.npz'));
const z = await npz(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const merges = Int32Array.from(z.merges.data), pen = new Pen(z), T = tables(merges), S = special(merges);
ok(merges.length === 3 * 512, 'the model has 512 merges');
ok(S.size === 526 && S.END === pen.END && S.WORD === pen.WORD && S.BOS === pen.BOS && S.PAD === pen.PAD, 'special tokens match the sampler; 526 tokens');
ok(T.deltas.slice(0, S.PAD).every((d, t) => d[0] === pen.deltas[t][0] && d[1] === pen.deltas[t][1]), 'token steps match pen.deltas');
ok(pen.paths.slice(0, S.PAD).every((p, t) => p.length === T.base[t].filter((b) => b < 8).length), 'token step counts match pen.paths');
for (const f of fixtures) {
  const m = merge(f.tokens, merges);
  ok(eq(expand(m, merges), f.tokens) && m.length <= f.tokens.length, 'merge then expand gives the base tokens (' + f.tokens.length + ' -> ' + m.length + ')');
}
{
  const f = fixtures[3].tokens, counts = [0, 32, 128, 512].map((n) => merge(f, merges, n).length);
  ok(counts[0] === f.length && counts.every((c, i) => !i || c <= counts[i - 1]), 'more merges, not more tokens (' + counts.join(' >= ') + ')');
}

// ── 3. the model ─────────────────────────────────────────────────────────
{
  const words = pen.tokens('hello', 'sam', [], 0, null, mulberry(0));
  ok(words.length === 1 && words[0].length > 5, 'the model writes "hello" as ' + (words[0] || []).length + ' tokens');
  const base = expand(words[0], merges), recs = trace(words[0], T);
  ok(base.length > 100, '"hello" is more than a hundred base symbols (' + base.length + '), as the page says');
  ok(base.every((t) => t < N_BASE), 'expand gives base tokens only');
  const end = recs[recs.length - 1].to, sum = words[0].reduce((a, t) => [a[0] + pen.deltas[t][0], a[1] + pen.deltas[t][1]], [0, 0]);
  ok(end[0] === sum[0] && end[1] === sum[1], 'trace ends where the sampler puts the pen');
  const inkPts = recs.reduce((n, r) => n + r.segs.reduce((k, s) => k + s.length, 0), 0), dec = pen.decode(words[0]);
  let downs = 0; for (let i = 2; i < dec.length; i += 3) downs += dec[i];
  ok(inkPts >= downs && downs > 20, 'trace has ink for each decoded pen-down point (' + inkPts + ' >= ' + downs + ')');
  const again = trace(merge(base, merges, 0), T);
  ok(again.length === base.length && again[again.length - 1].to[0] === end[0], 'the base walk traces to the same end');
}

// ── 4. data.js ───────────────────────────────────────────────────────────
ok(MODEL.layers === pen.n_layer && MODEL.heads === pen.n_head && MODEL.block === pen.block_size && MODEL.grid === pen.grid && MODEL.textBytes === pen.max_text_length, 'MODEL matches the meta record of the weights');
ok(MODEL.hands === pen.writers.length - 1 && MODEL.merges === 512 && MODEL.vocab === S.size && MODEL.widthReleased === pen.C, 'MODEL: hands, merges, vocabulary, width ' + pen.C);
ok(DATA.writers - DATA.heldOutWriters === MODEL.hands, 'DATA: 1,255 writers less 63 held out is 1,192 hands');
ok(Math.abs(fs.statSync(path.join(VENDOR, 'hand.npz')).size / 1e6 - MODEL.fileMB) < 0.05, 'MODEL: file size');
ok(ABLATIONS.filter((r) => r.base).length === 1 && ABLATIONS.every((r) => r.base || Math.abs(r.score - 0.716 - r.delta) < 0.0021), 'ABLATIONS: each delta is the score less the base, within rounding');

// ── 5. the page ──────────────────────────────────────────────────────────
{
  const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8'), js = fs.readFileSync(path.join(HERE, 'main.js'), 'utf8'), css = fs.readFileSync(path.join(HERE, 'style.css'), 'utf8');
  const ids = [...js.matchAll(/\$\('([a-zA-Z]+)'\)/g)].map((m) => m[1]).concat([...js.matchAll(/for \(const id of \[([^\]]+)\]/g)].flatMap((m) => m[1].match(/[a-zA-Z]+/g)));
  const missing = [...new Set(ids)].filter((id) => !html.includes('id="' + id + '"'));
  ok(missing.length === 0, 'each id that main.js reads is in index.html (' + missing.join(', ') + ')');
  ok(/\[hidden\]\{display:none!important\}/.test(css), 'style.css has the hidden rule');
  ok(/gpu-guard\.js"><\/script>\s*<script src="\.\.\/\.\.\/lib\/wishlist\.js"><\/script>\s*<script src="\.\.\/\.\.\/lib\/stats-beacon\.js">/.test(html), 'site scripts in order');
  ok(fs.existsSync(path.resolve(HERE, '../pengpt/index.html')) && fs.existsSync(path.resolve(HERE, '../pengpt/worker.js')) && fs.existsSync(path.resolve(HERE, '../pengpt/layout.js')), 'the showcase page, its worker and its layout exist');
  for (const n of ['495,590', '1,255', '1,192', '5.8 MB', '0.711', '45,000', '526']) ok(html.includes(n), 'the article gives ' + n);
}

// ── 6. the screensaver ───────────────────────────────────────────────────
{
  const hands = pen.writers.slice(1), A = planShots(4321, 45, hands), B = planShots(4321, 45, hands), C = planShots(777, 45, hands);
  const key = (s) => s.kind + (s.word || s.from || s.phrase) + (s.hands || []).join();
  ok(eq(A, B), 'saver: the same seed gives the same plan');
  ok(!eq(A.map(key), C.map(key)), 'saver: a different seed gives a different order');
  ok(A.concat(planShots(3, 60, hands, 0), planShots(3, 60, hands, 1)).every((s) => s.seconds >= 5 && s.seconds <= 12), 'saver: each shot lasts 5 to 12 s (calm 0 and 1 too)');
  ok(A.every((s, i) => !i || (s.kind !== A[i - 1].kind)), 'saver: no shot repeats the kind of the one before');
  ok(KINDS.every((k) => A.filter((s) => s.kind === k).length >= 10), 'saver: all three shots turn up (' + KINDS.map((k) => k + ' ' + A.filter((s) => s.kind === k).length).join(', ') + ')');
  const same = (k, f) => { const l = A.filter((s) => s.kind === k).map(f); return l.every((x, i) => !i || x !== l[i - 1]); };
  ok(same('word', (s) => s.word) && same('vocab', (s) => s.from) && same('hands', (s) => s.phrase), 'saver: a kind never shows the same word, range or phrase twice in a row');
  ok(A.filter((s) => s.kind === 'hands').every((s) => new Set(s.hands).size === 4) && new Set(A.filter((s) => s.kind === 'hands').flatMap((s) => s.hands)).size >= 12, 'saver: each hands shot has four different hands, and many hands over a run');
  ok(A.every((s) => s.kind !== 'word' || WORDS.includes(s.word)) && A.every((s) => s.kind !== 'vocab' || (s.from >= 0 && s.from + VOCAB_COUNT <= 512)) && A.every((s) => s.kind !== 'hands' || PHRASES.includes(s.phrase)), 'saver: words, token ranges and phrases are in range');
  const pl = makePlan(5, ['sam']), f1 = pl.filler();
  ok(f1.kind === 'vocab' && f1.seconds >= 5 && f1.seconds <= 12 && pl.next().n === 0, 'saver: a filler shot does not move the plan');

  // Real data from the model, as the worker would send it.
  const M = { merges, T, grid: pen.grid, writers: hands };
  const toks = pen.tokens('hello', 'sam', [], 0, null, mulberry(0)), W = wordData({ tokens: toks, ink: toks.map((t) => pen.decode(t)) }, M);
  const tiles = vocabTiles(M);
  const rows = ['sam', hands[10], hands[200], hands[900]].map((h, i) => { const w = []; return { label: h, words: pen.tokens('a quick', h, [], 0.2, null, mulberry(0)).map((t) => pen.decode(t)) }; });
  const H = handsData(rows);
  ok(W.recs.length > 8 && W.ink.length >= 1 && W.tips.length === W.recs.length, `saver word: "hello" is ${W.recs.length} tokens with ${W.ink.length} ink strokes`);
  ok(tiles.length === 512 && tiles.every((t) => t.segs.every((sg) => sg.every(([x, y]) => Math.abs(x) <= 0.45 && Math.abs(y) <= 0.45))), 'saver vocab: 512 tiles inside their cells');
  ok(H.strokes.length > 8 && H.total > 300 && H.marks.length === 4 && H.marks.every((m, i) => !i || m.first > H.marks[i - 1].first), `saver hands: four rows, ${H.strokes.length} strokes, ${H.total} points`);

  // Cameras: the subject sits inside the clear band, in 16:9 and 9:16.
  const frames = [[1280, 800, { t: 190, b: 330 }], [720, 1280, { t: 250, b: 380 }], [1280, 800, null], [720, 1280, null], [1920, 1080, { t: 260, b: 400 }]];
  const inside = (r, v, W) => r.y0 >= v.t - 1e-6 && r.y1 <= v.H - v.b + 1e-6 && r.x0 >= -1e-6 && r.x1 <= W + 1e-6;
  for (const [FW, FH, band] of frames) {
    const v = viewOf(FW, FH, band), tag = `${FW}x${FH}${band ? '' : ' no plate'}`;
    let okWord = true, okFit = true, okVocab = true, okHands = true, okVFit = true, okHFit = true;
    for (const tip of W.tips) { const tg = wordFollow(tip, v); okWord = okWord && inside(rectOnScreen(tg, v, wordRect(tip)), v, FW); }
    const wf = boxFit(W.box, v, wordScale(v)); okFit = inside(rectOnScreen(wf, v, W.box), v, FW);
    const cols = vocabCols(FW / FH);
    for (let k = 0; k < 512; k += 7) { const tg = vocabFollow(k, cols, v); okVocab = okVocab && inside(rectOnScreen(tg, v, vocabRect(k, cols)), v, FW); }
    for (const from of [0, 72, 440]) { const head = from + VOCAB_COUNT - 1, bx = vocabBox(from, VOCAB_COUNT, cols), tg = boxFit(bx, v, vocabFollow(head, cols, v).s); okVFit = okVFit && inside(rectOnScreen(tg, v, bx), v, FW) && tg.s <= vocabFollow(head, cols, v).s + 1e-9; }
    for (let n = 0; n <= H.total; n += Math.floor(H.total / 30)) { const tip = inkProgress(H, n).tip, tg = handsFollow(tip, H, v); okHands = okHands && inside(rectOnScreen(tg, v, handsRect(tip)), v, FW); }
    const hf = boxFit(H.box, v, handsScale(v));
    okHFit = inside(rectOnScreen(hf, v, H.box), v, FW) && hf.s * 0.123 >= 5;
    ok(okWord && okFit, `saver camera ${tag}: word follow and pull-back stay in the band`);
    ok(okVocab && okVFit, `saver camera ${tag}: vocab follow and pull-back stay in the band`);
    ok(okHands && okHFit, `saver camera ${tag}: hands follow and pull-back stay in the band (pull-back ${hf.s.toFixed(0)} px a unit)`);
  }

  // Each shot drawn on a stub context, with the real tokens, tiles and ink.
  const calls = {};
  const g = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (...a) => { calls[k] = (calls[k] || 0) + 1; }), set: (t, k, v) => { t[k] = v; return true; } });
  const v = viewOf(1280, 800, { t: 190, b: 330 }), tick = () => { const c = calls.stroke || 0; return c; };
  let c0 = tick();
  const tip = drawWord(g, W, W.recs.length / 2, newCam(wordFollow(W.tips[3], v)), v);
  ok(eq(tip, W.tips[Math.floor(W.recs.length / 2) - 1]) && tick() > c0, 'saver draw: half of the word returns the tip of the newest token');
  const head = drawVocab(g, tiles, 24, 72, VOCAB_COUNT, 30, newCam(vocabFollow(100, 24, v)), v);
  ok(head === 72 + 30 - 1 && calls.rect > 20, 'saver draw: the vocab reveal returns the newest tile (' + head + ')');
  const ht = drawHands(g, H, H.total / 2, newCam(handsFollow([2, 0.8], H, v)), v);
  ok(ht.length === 2 && calls.fillText >= 1, 'saver draw: the hands shot draws the labels of the rows written so far');
  const cam = newCam({ x: 0, y: 0, s: 10 });
  let mx = 0;
  for (let i = 0; i < 300; i++) { springStep(cam, { x: 4, y: 1, s: 14 }, 1 / 60); mx = Math.max(mx, cam.x); }
  ok(mx <= 4.0001 && Math.abs(cam.x - 4) < 0.01, 'saver: the shared spring has no overshoot');
}

console.log((fails ? 'FAILED' : 'ok') + '  pengpt-explained tests: ' + passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
