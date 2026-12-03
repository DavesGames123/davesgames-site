// ============================================================================
//  SUDOKU GEOMETRY  ·  tests.mjs
// ----------------------------------------------------------------------------
//  node pages/sudoku-geometry/tests.mjs
//  With the scratch packages on NODE_PATH (jsdom@24.1.3, mathjax-full@3.2.2)
//  the boot and mathjax groups also run; without them they print a skip.
//
//    engine    grids, the theorem on presets and random weightings, a broken
//              grid that fails, moves, shapes moved by moves, Gurth puzzles,
//              the sudoku graph, the BigInt counts
//    page      ids that main.js binds exist, [hidden] rule, script order,
//              numbers quoted in the text
//    boot      main.js in jsdom with a mock 2D canvas: widgets draw, every
//              button and a tap work, the saver enters, draws and exits
//    mathjax   every static and every generated TeX string typesets
// ============================================================================
import * as E from './engine.js';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = s => console.log('\n' + s);
const findReq = mod => {
  for (const d of (process.env.NODE_PATH || '').split(':').filter(Boolean)) {
    try { const req = createRequire(path.join(d, 'x.js')); req.resolve(mod); return req; } catch (e) { /* next */ }
  }
  return null;
};

// ---- engine ----------------------------------------------------------------
section('engine');
const r = E.rng(12345);
const grids = Array.from({ length: 200 }, () => E.randomGrid(r));
ok(grids.every(E.isValid), '200 random grids are valid');
ok(new Set(grids.map(g => g.join(''))).size === 200, '200 random grids are all different');
for (const p of E.PRESETS) ok(grids.every(g => E.check(g, p.lambda).holds), `preset ${p.id} holds on 200 grids`);
{
  const w = E.weights(E.PRESETS[0].lambda);
  const ring = new Set(E.REGIONS.ring), cor = new Set(E.REGIONS.corners);
  ok(w.every((v, i) => v === (ring.has(i) ? 1 : cor.has(i) ? -1 : 0)), 'ring preset: weight +1 on the ring, -1 on the corners, 0 elsewhere');
  ok(E.REGIONS.ring.length === 16 && E.REGIONS.corners.length === 16, 'ring and corners have 16 cells');
  ok(grids.every(g => E.REGIONS.ring.map(i => g[i]).sort().join() === E.REGIONS.corners.map(i => g[i]).sort().join()), 'ring and corners hold the same multiset on 200 grids (direct count)');
}
{
  let all = true;
  for (let t = 0; t < 500; t++) {
    const lam = Array.from({ length: 27 }, () => (r() < 0.3 ? Math.floor(r() * 7) - 3 : 0));
    if (!E.check(grids[t % 200], lam).holds) all = false;
  }
  ok(all, '500 random weightings with coefficients -3..3 hold');
}
{
  const g = grids[0].slice(); [g[0], g[1]] = [g[1], g[0]];      // breaks columns 1 and 2
  const lam = new Array(27).fill(0); lam[9] = 1;
  ok(!E.isValid(g) && !E.check(g, lam).holds, 'a broken grid fails the theorem (column 1 weighting)');
}
for (const k of ['rows', 'cols', 'bands', 'stacks', 'transpose', 'rotate', 'relabel']) {
  ok(grids.slice(0, 50).every(g => E.isValid(E.transform(g, k, r))), `move ${k} keeps 50 grids valid`);
}
ok(['rows', 'cols', 'bands', 'stacks'].every(k => Array.from({ length: 30 }, () => E.transform([...Array(81).keys()], k, r)).every(m => m.some((v, i) => v !== i))), 'swap moves are never the identity');
{
  // a shape moved by a cell move: w'(i) = w(M[i]) still has a constant tally
  const w0 = E.weights(E.PRESETS[0].lambda);
  let all = true;
  for (let t = 0; t < 200; t++) {
    let M = [...Array(81).keys()];
    for (let k = 0; k < 4; k++) M = E.transform(M, ['rows', 'cols', 'bands', 'stacks', 'transpose'][Math.floor(r() * 5)], r);
    const g = grids[t], tally = new Array(10).fill(0);
    for (let i = 0; i < 81; i++) tally[g[i]] += w0[M[i]];
    if (!tally.slice(1).every(v => v === 0)) all = false;
  }
  ok(all, 'ring shape moved by 4 random cell moves still balances on 200 grids');
}
{
  let uniq = true, sym = true, solx = true, invol = true, centre = true, clues = [];
  for (let t = 0; t < 25; t++) {
    const P = E.gurthPuzzle(E.rng(1000 + t));
    clues.push(P.puzzle.filter(Boolean).length);
    if (E.countSolutions(P.puzzle, 2) !== 1) uniq = false;
    if (!E.isValid(P.solution)) solx = false;
    for (let i = 0; i < 81; i++) {
      if (!!P.puzzle[i] !== !!P.puzzle[80 - i] || (P.puzzle[i] && P.puzzle[80 - i] !== P.sigma[P.puzzle[i]])) sym = false;
      if (P.solution[80 - i] !== P.sigma[P.solution[i]]) solx = false;
    }
    const fixed = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => P.sigma[d] === d);
    if (![1, 2, 3, 4, 5, 6, 7, 8, 9].every(d => P.sigma[P.sigma[d]] === d) || fixed.length !== 1) invol = false;
    if (P.solution[40] !== fixed[0]) centre = false;
    if (JSON.stringify(E.solve(P.puzzle)) !== JSON.stringify(P.solution)) uniq = false;
  }
  ok(uniq, '25 Gurth puzzles have exactly one solution, and solve() finds it');
  ok(sym, '25 Gurth puzzles: clues symmetric under (half turn, sigma)');
  ok(solx, '25 Gurth solutions are valid and satisfy x(rho c) = sigma(x c)');
  ok(invol, 'sigma is an involution with exactly one fixed point');
  ok(centre, 'the centre cell holds the fixed digit of sigma');
  console.log(`       clues: ${Math.min(...clues)} to ${Math.max(...clues)}`);
}
{
  const deg = [...Array(81).keys()].map(i => E.peers(i).length);
  ok(deg.every(d => d === 20), 'every cell has 20 peers');
  ok(deg.reduce((a, b) => a + b, 0) / 2 === 810, 'the sudoku graph has 810 edges');
}
ok(E.GROUP_ORDER === 1218998108160n, '|G| = 2 * 6^8 * 9! = 1 218 998 108 160');
ok(362880n * 72n ** 2n * 128n * 27704267971n === E.GRIDS, 'N = 9! * 72^2 * 2^7 * 27 704 267 971');
ok(E.GRIDS / E.GROUP_ORDER === 5472447994n, 'N / |G| rounds down to 5 472 447 994');
ok(E.countSolutions(new Array(81).fill(0), 2) === 2, 'the empty grid has more than one solution');

// ---- page ------------------------------------------------------------------
section('page');
const html = readFileSync(path.join(HERE, 'index.html'), 'utf8');
const main = readFileSync(path.join(HERE, 'main.js'), 'utf8');
const css = readFileSync(path.join(HERE, 'style.css'), 'utf8');
{
  const ids = [...main.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]);
  const missing = [...new Set(ids)].filter(id => !html.includes(`id="${id}"`));
  ok(!missing.length, `${new Set(ids).size} ids bound by main.js exist` + (missing.length ? ': missing ' + missing.join(', ') : ''));
}
ok(/\[hidden\]\{display:none!important\}/.test(css), '[hidden] rule in style.css');
ok(html.indexOf('gpu-guard.js') < html.indexOf('wishlist.js') && html.indexOf('wishlist.js') > 0, 'wishlist.js follows gpu-guard.js');
for (const s of ['1\\,218\\,998\\,108\\,160', '6\\,670\\,903\\,752\\,021\\,072\\,936\\,960', '27\\,704\\,267\\,971', '5\\,472\\,730\\,538', '5 472 447 994'])
  ok(html.includes(s), `page quotes ${s.replace(/\\,/g, ' ')}`);

// ---- boot and mathjax --------------------------------------------------------
const jreq = findReq('jsdom');
const texSeen = new Set([...html.matchAll(/data-tex="([^"]*)"/g)].map(m => m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"')));
section('boot');
if (!jreq) console.log('  skip jsdom not on NODE_PATH');
else {
  const { JSDOM } = jreq('jsdom');
  const dom = new JSDOM(html, { url: 'http://localhost/stella-nova/pages/sudoku-geometry/index.html', pretendToBeVisual: true });
  const w = dom.window;
  let texts = 0, errors = [];
  const ctx = new Proxy({}, { get(t, k) { if (k === 'measureText') return s => ({ width: String(s).length * 6 }); if (k === 'fillText') return () => { texts++; }; if (k in t) return t[k]; return () => {}; }, set(t, k, v) { t[k] = v; return true; } });
  w.HTMLCanvasElement.prototype.getContext = () => ctx;
  w.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 400, right: 400, bottom: 400 });
  const ros = [];
  w.ResizeObserver = class { constructor(f) { this.f = f; ros.push(this); } observe() { Promise.resolve().then(() => this.f([])); } disconnect() {} };
  w.MathJax = { tex2svgPromise: async tex => { texSeen.add(tex); const c = w.document.createElement('mjx-container'); c.innerHTML = '<svg></svg>'; return c; } };
  const raf = [];
  w.requestAnimationFrame = f => { raf.push(f); return raf.length; };
  w.cancelAnimationFrame = () => {};
  for (const k of ['window', 'document', 'ResizeObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'HTMLElement', 'Event', 'MouseEvent', 'innerWidth', 'innerHeight', 'devicePixelRatio'])
    Object.defineProperty(globalThis, k, { value: k === 'window' ? w : w[k] ?? globalThis[k], configurable: true, writable: true });
  w.addEventListener('error', e => errors.push(e.message));
  try { await import('./main.js'); } catch (e) { errors.push(String(e)); }
  await new Promise(res => setTimeout(res, 50));
  ok(!errors.length, 'main.js boots' + (errors.length ? ': ' + errors.join('; ') : ''));
  ok(texts > 81 * 3, `widgets drew digits (${texts} fillText calls)`);
  const doc = w.document;
  const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  try {
    for (const b of doc.querySelectorAll('#ringStep button, #ringMoves button, #setPreset button, #setSign button, #gurthStep button')) click(b);
    for (const id of ['ringNew', 'setNew', 'gurthNew', 'setClear']) doc.getElementById(id).click();
    const pe = (id, x, y) => { const e = new w.Event('pointerup'); e.clientX = x; e.clientY = y; doc.getElementById(id).dispatchEvent(e); };
    pe('setCv', 10, 200); pe('setCv', 200, 10); pe('setCv', 200, 200); pe('peerCv', 30, 30);
    await new Promise(res => setTimeout(res, 20));
    ok(!errors.length, 'every button, preset and tap runs' + (errors.length ? ': ' + errors.join('; ') : ''));
    ok(/B5|B\d/.test(doc.getElementById('setTex').dataset.tex || '') || /R_|C_/.test(doc.getElementById('setTex').dataset.tex || ''), 'taps on the builder add houses to lambda');
    ok(/N\(r1c1\)/.test(doc.getElementById('peerTex').dataset.tex || ''), 'a tap on the peer grid selects r1c1');
  } catch (e) { ok(false, 'buttons: ' + e); }
  try {
    const labels = [];
    const res = w.snSaver.enter({ seed: 7, calm: 0.5, label: l => labels.push(l) });
    ok(res && res.canvas && doc.getElementById('sgSaver') === res.canvas, 'saver enter returns its canvas, in the document');
    let t0 = performance.now();
    for (let k = 0; k < 400 && raf.length; k++) { const f = raf.shift(); f(t0 + k * 100); }
    const d = w.snSaver.debug();
    ok(labels.filter(Boolean).length >= 3 && labels.filter(Boolean).length <= 9 && d, `saver cut ${labels.filter(Boolean).length} shots in 40 s of frames (${d && d.order})`);
    for (const l of labels) if (l && l.tex) l.tex.forEach(t => texSeen.add(t));
    w.snSaver.exit();
    ok(!doc.getElementById('sgSaver'), 'saver exit removes its canvas');
  } catch (e) { ok(false, 'saver: ' + e); }
}

section('mathjax');
const mreq = findReq('mathjax-full/js/mathjax.js');
if (!mreq) console.log('  skip mathjax-full not on NODE_PATH');
else {
  const { mathjax } = mreq('mathjax-full/js/mathjax.js');
  const { TeX } = mreq('mathjax-full/js/input/tex.js');
  const { SVG } = mreq('mathjax-full/js/output/svg.js');
  const { liteAdaptor } = mreq('mathjax-full/js/adaptors/liteAdaptor.js');
  const { RegisterHTMLHandler } = mreq('mathjax-full/js/handlers/html.js');
  RegisterHTMLHandler(liteAdaptor());
  mreq('mathjax-full/js/input/tex/AllPackages.js');
  const mdoc = mathjax.document('', { InputJax: new TeX({ packages: ['base', 'ams', 'html', 'color', 'noundefined'], formatError: (j, err) => { throw err; } }), OutputJax: new SVG({ fontCache: 'none' }) });
  const bad = [];
  for (const t of texSeen) { try { mdoc.convert(t, { display: true }); } catch (e) { bad.push(t.slice(0, 60) + ' -> ' + e.message); } }
  ok(!bad.length && texSeen.size > 30, `${texSeen.size} TeX strings (static and generated) typeset with MathJax 3.2.2` + (bad.length ? ':\n       ' + bad.join('\n       ') : ''));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
