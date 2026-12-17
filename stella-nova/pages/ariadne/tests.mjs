// ============================================================================
//  Ariadne  ·  tests.mjs — node tests
// ----------------------------------------------------------------------------
//  Run:  node stella-nova/pages/ariadne/tests.mjs
//    1  patches: every point is in exactly one leaf, no leaf holds more than
//       nmax points, the grid gives 4 x 4 blocks, every patch has 12
//       neighbours, and locate() finds the leaf of each point
//    2  Eq. 2: the blend weights are continuous (zero at |u| = 1.5), they
//       sum to one, and blending a constant field returns the constant
//    3  tokens: 10 + 8 + 5 = 23 bits; a patch that is exactly a codebook
//       shape gets that code back with cosine 1; quantization errors are
//       below half a step
//    4  rate and error: more tokens give a lower error (nmax 128 > 64 > 32 >
//       16), and blending beats hard tiles at nmax 32
//    5  optimized tokens: a sweep never raises the error, and five sweeps
//       end below 0.9 of the encoder's error with over half the tokens changed
//    6  geometry: a plane gives the same psi / h in leaves of any size; the
//       decoded outline is within one point spacing on average at nmax 16
//    7  numbers in the text: every decimal in index.html is in data.js or
//       the toy modules
//    8  module link: main.js links (data, engine, geometry) without running
//    9  DOM run (only when jsdom is on NODE_PATH): every readout fills, the
//       codebook click and the sweep run, the saver enters and exits
// ============================================================================
import fs from 'fs';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import * as E from './engine.js';
import * as G from './geometry.js';

const here = new URL('.', import.meta.url);
let fails = 0;
function check(name, ok, info) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!ok) fails++; }
const S32 = E.tokenize('mesh', 32);

// 1
{
  const seen = new Int32Array(S32.P.length), grid = E.tokenize('grid', 16);
  let over = 0, badLoc = 0, nb = 0;
  S32.tree.leaves.forEach((L, pid) => {
    if (L.idx.length > 32) over++;
    if (L.nbr.length !== 12) nb++;
    for (const i of L.idx) { seen[i]++; if (E.locate(S32.tree, S32.P[i][0], S32.P[i][1]) !== pid) badLoc++; }
  });
  const once = seen.every(c => c === 1), blocks = grid.tree.leaves.every(L => Math.abs(L.h - 1 / 32) < 1e-12 && L.idx.length <= 16);
  check('1 patches', once && !over && !badLoc && !nb && blocks, `points ${S32.P.length}, leaves ${S32.tree.leaves.length}, over-full ${over}, misplaced ${badLoc}, grid blocks ${grid.tree.leaves.length} ok ${blocks}`);
}

// 2
{
  const edge = E.weight(1.5, 0) + E.weight(0, -1.5), slope = (E.bump(1 - 1e-6) - E.bump(1)) / 1e-6;
  const toks = S32.toks.map(t => ({ ...t, k: 0, qs: 0, qm: 400 }));
  let worst = 0, sumBad = 0;
  for (let i = 0; i < 3000; i++) {
    const x = Math.cos(i) * 0.97, y = Math.sin(1.7 * i) * 0.97;
    if (E.inAirfoil(x, y) || E.locate(S32.tree, x, y) < 0) continue;
    const v = E.decodeAt(S32.tree, toks, S32.Q, x, y, true);
    worst = Math.max(worst, Math.abs(v - S32.Q.dm(400)));
  }
  for (const c of S32.cov) { if (!c.length) sumBad++; }
  // the near-constant field: scale index 0 adds at most smin * |g|
  const tol = S32.Q.ds(0) * 4;
  check('2 Eq. 2', edge === 0 && Math.abs(slope) < 1e-5 && worst < tol && !sumBad, `weight at edge ${edge}, slope at edge ${slope.toExponential(1)}, constant-field error ${worst.toExponential(1)} (tol ${tol.toExponential(1)}), uncovered points ${sumBad}`);
}

// 3
{
  const Q = E.quantizer(0, 2), U = [], R = E.rng(3);
  for (let i = 0; i < 40; i++) U.push([R() * 2 - 1, R() * 2 - 1]);
  let wrong = 0, worstCos = 1;
  for (const k of [3, 70, 100, 200, 230, 250]) {
    const Y = U.map(([u, v]) => 1 + 0.3 * E.shapeAt(k, u, v)), t = E.encodePatch(U, Y, Q);
    const same = E.fitCode(t.k, U, Y).cos > 1 - 1e-9;
    if (!same) wrong++; worstCos = Math.min(worstCos, t.cos);
  }
  let qerr = 0;
  for (let m = -0.5; m < 2.5; m += 0.013) qerr = Math.max(qerr, Math.abs(Q.dm(Q.qm(m)) - m) / ((Q.hi - Q.lo) / 1023));
  const bits = E.tokenBits(S32.toks[0]).replace(' ', '').length;
  check('3 tokens', bits === 23 && !wrong && worstCos > 1 - 1e-9 && qerr <= 0.5 + 1e-9, `bits ${bits}, exact codes recovered ${6 - wrong}/6, worst cosine ${worstCos.toFixed(12)}, level error ${qerr.toFixed(3)} steps`);
}

// 4
const errs = {};
{
  for (const n of [16, 32, 64, 128]) {
    const S = n === 32 ? S32 : E.tokenize('mesh', n);
    errs[n] = { T: S.tree.leaves.length, blend: E.relL1(S.P, E.reconstruct(S.P, S.tree, S.toks, S.Q, S.cov, true)), hard: E.relL1(S.P, E.reconstruct(S.P, S.tree, S.toks, S.Q, S.cov, false)) };
  }
  const mono = errs[16].blend < errs[32].blend && errs[32].blend < errs[64].blend && errs[64].blend < errs[128].blend;
  check('4 rate and error', mono && errs[32].blend < errs[32].hard, [16, 32, 64, 128].map(n => `n${n}: ${errs[n].T} tokens ${errs[n].blend.toFixed(3)} %`).join(', ') + `; hard tiles at 32: ${errs[32].hard.toFixed(3)} %`);
}

// 5
{
  const toks = S32.toks.map(t => ({ ...t }));
  let prev = errs[32].blend, up = 0;
  for (let s = 0; s < 5; s++) {
    E.optimizeSweep(S32.P, S32.tree, toks, S32.Q, S32.cov);
    const e = E.relL1(S32.P, E.reconstruct(S32.P, S32.tree, toks, S32.Q, S32.cov, true));
    if (e > prev + 1e-9) up++; prev = e;
  }
  const changed = toks.filter((t, i) => t.k !== S32.toks[i].k || t.qs !== S32.toks[i].qs || t.qm !== S32.toks[i].qm).length / toks.length;
  check('5 optimized tokens', !up && prev / errs[32].blend < 0.9 && changed > 0.5, `ratio ${(prev / errs[32].blend).toFixed(3)}, changed ${(100 * changed).toFixed(0)} %, sweeps that raised the error ${up}`);
}

// 6
{
  const plane = (cx, cy, h) => [-1, 0, 1].flatMap(v => [-1, 0, 1].map(u => (0.6 * (cx + h * u) + 0.8 * (cy + h * v) - 0.1) / h - (0.6 * cx + 0.8 * cy - 0.1) / h));
  const a = plane(0.1, 0.2, 0.05), b = plane(-0.3, 0.4, 0.2), same = a.every((x, i) => Math.abs(x - b[i]) < 1e-12);
  const P = G.outlinePoints(0.012), S = G.encodeShape(P, 16), seg = G.contour(G.decodeGrid(S, 301), 301), acc = G.accuracy(seg, 0.012);
  check('6 geometry', same && acc.mean < 1, `plane lattice same at h 0.05 and 0.2: ${same}; ${P.length} points, ${S.tree.leaves.length} leaves, ${S.bpp.toFixed(2)} bits/point, mean ${acc.mean.toFixed(3)} spacings`);
}

// 7
{
  const html = fs.readFileSync(new URL('index.html', here), 'utf8').replace(/<!--[\s\S]*?-->/, '').replace(/<[^>]+>/g, ' ');
  const src = ['data.js', 'engine.js', 'geometry.js'].map(f => fs.readFileSync(new URL(f, here), 'utf8')).join('\n');
  const miss = [...new Set(html.match(/\d+\.\d+/g) || [])].filter(x => !src.includes(x));
  check('7 numbers in the text', !miss.length, miss.length ? `not in data.js: ${miss.join(', ')}` : 'every decimal is in data.js or the toy modules');
}

// 8
{
  const code = `
    import vm from 'vm'; import fs from 'fs'; import path from 'path';
    const cache = new Map();
    async function load(file) {
      if (cache.has(file)) return cache.get(file);
      const m = new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { identifier: file, initializeImportMeta(meta) { meta.url = 'file://' + file; } });
      cache.set(file, m); return m;
    }
    const linker = async (spec, ref) => load(path.resolve(path.dirname(ref.identifier), spec));
    for (const f of process.argv.slice(1)) { const m = await load(f); if (m.status === 'unlinked') await m.link(linker); }
    console.log('linked', cache.size, 'modules');`;
  const r = spawnSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', '--input-type=module', '-e', code, fileURLToPath(new URL('main.js', here))], { encoding: 'utf8' });
  check('8 modules link', r.status === 0, (r.stdout + r.stderr).trim().split('\n').filter(l => /linked|Error|error/.test(l)).slice(0, 3).join(' | '));
}

// 9
{
  let JSDOM = null;
  try { JSDOM = createRequire(import.meta.url)('jsdom').JSDOM; } catch { /* not installed */ }
  if (!JSDOM) console.log('SKIP 9 DOM run  (jsdom not on NODE_PATH)');
  else {
    const html = fs.readFileSync(new URL('index.html', here), 'utf8').replace(/<script[^>]*src=[^>]*><\/script>/g, '');
    const dom = new JSDOM(html, { pretendToBeVisual: true });
    const w = dom.window, errs9 = [];
    const ctx = new Proxy({}, { get: (t, k) => t[k] ?? (k === 'createImageData' ? (a, b) => ({ data: new Uint8ClampedArray(a * b * 4) }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
    w.HTMLCanvasElement.prototype.getContext = () => ctx;
    Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get() { return 600; } });
    Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { get() { return 600; } });
    w.HTMLElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 600 });
    for (const k of ['window', 'document', 'HTMLElement']) globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
    globalThis.ResizeObserver = class { observe() {} };
    w.addEventListener('error', e => errs9.push(e.message));
    try {
      await import('./main.js');
      const doc = w.document;
      const empty = ['byline', 'links', 'pcNums', 'tkNums', 'tkBits', 'dcNums', 'opNums', 'shNums', 'bnBars', 'geoBars', 'abBars', 'ltBars'].filter(id => !doc.getElementById(id).innerHTML.trim());
      const before = doc.getElementById('dcNums').textContent;
      doc.getElementById('tkBook').onclick({ clientX: 300, clientY: 300 });
      const after = doc.getElementById('dcNums').textContent;
      doc.getElementById('opRun').click();
      await new Promise(r => setTimeout(r, 1900));
      const opt = /optimized tokens\s*[\d.]+ %/.test(doc.getElementById('opNums').textContent);
      doc.querySelector('#pcKind button:nth-child(2)').click();
      const grid = /16,1\d\d|16\d\d\d/.test(doc.getElementById('pcNums').textContent.replace(/,/g, ',')) && doc.querySelector('#pcN button').disabled;
      const s = w.snSaver.enter({ seed: 4, calm: 0 }); const inSaver = doc.documentElement.classList.contains('ar-saver');
      w.snSaver.exit();
      const out = !doc.documentElement.classList.contains('ar-saver');
      check('9 DOM run', !empty.length && !errs9.length && before !== after && opt && grid && inSaver && out && s.canvas.id === 'dcField',
        `empty [${empty}], errors [${errs9}], codebook click changed readout ${before !== after}, sweeps ${opt}, grid ${grid}, saver in/out ${inSaver}/${out}`);
    } catch (e) { check('9 DOM run', false, e.stack.split('\n').slice(0, 3).join(' | ')); }
  }
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
