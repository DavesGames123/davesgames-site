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
//  Usage: node stella-nova/pages/pengpt-explained/tests.mjs    Exit 1 on failure.
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { walk, merge, expand, tables, trace, special, DOWN, UP, N_BASE } from './tokens.js';
import { MODEL, DATA, ABLATIONS } from './data.js';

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

console.log((fails ? 'FAILED' : 'ok') + '  pengpt-explained tests: ' + passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
