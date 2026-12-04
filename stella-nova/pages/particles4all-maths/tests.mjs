// ============================================================================
//  PARTICLES4ALL MATHS  ·  tests.mjs
//  NODE_PATH=<scratch>/node_modules node tests.mjs   (jsdom@24.1.3, mathjax-full@3.2.2)
//    toys     kernels, grid, density constraint, XSPH step, shape matching
//    pointers every <code class="ptr">file symbol:line</code> names a file under pages/particles4all/
//             and a symbol grep finds there, within 3 lines of the cited line
//    page     credits, wishlist, no KaTeX, honesty statements, mobile CSS
//    boot     main.js in jsdom, every control; main.js link check
//    mathjax  every TeX string typesets
// ============================================================================
import * as T from './toys.js';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SANDBOX = path.join(HERE, '..', 'particles4all');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const section = s => console.log('\n' + s);
const findReq = mod => {
  for (const d of (process.env.NODE_PATH || '').split(':').filter(Boolean)) {
    try { const req = createRequire(path.join(d, 'x.js')); req.resolve(mod); return req; } catch (e) { /* next */ }
  }
  return null;
};
const html = readFileSync(path.join(HERE, 'index.html'), 'utf8');
const main = readFileSync(path.join(HERE, 'main.js'), 'utf8');
const css = readFileSync(path.join(HERE, 'style.css'), 'utf8');

// ---- toys ---------------------------------------------------------------------------
section('toys');
{
  const K = T.kernels(0.04);
  // 2D poly6 integrates to 1 over the disc; spiky gradient is the derivative of an integral-1 kernel (10/(pi h^5))(h-r)^3
  let I = 0; const n = 20000;
  for (let i = 0; i < n; i++) { const r = (i + 0.5) / n * K.h; I += T.poly6(K, r * r) * 2 * Math.PI * r * (K.h / n); }
  ok(near(I, 1, 1e-6), '2D poly6 integrates to 1: ' + I.toFixed(8));
  const W = r => 10 / (Math.PI * K.h ** 5) * (K.h - r) ** 3, r0 = 0.015, e = 1e-6;
  ok(near((W(r0 + e) - W(r0 - e)) / (2 * e), K.spiky * (K.h - r0) ** 2, 1e-3 * Math.abs(K.spiky * (K.h - r0) ** 2)), 'spiky gradient constant is -30/(pi h^5)');
  const S = T.makeFluid();
  ok(S.n === 168 && S.nb > 50 && S.denomRest > 0 && S.mass > 0, `fluid block: ${S.n} particles, ${S.nb} wall particles, mass ${S.mass.toFixed(4)}`);
  const g = T.sortGrid(S.G, S.x, S.y, S.n);
  ok(g.start[S.G.nx * S.G.ny] === S.n && [...g.order].sort((a, b) => a - b).every((v, i) => v === i), 'counting sort: starts end at n, order is a permutation');
  let sorted = true;
  for (let c = 0; c < S.G.nx * S.G.ny; c++) for (let s = g.start[c]; s < g.start[c + 1]; s++) { const i = g.order[s]; if (Math.min(S.G.ny - 1, Math.floor(S.y[i] / S.h)) * S.G.nx + Math.min(S.G.nx - 1, Math.floor(S.x[i] / S.h)) !== c) sorted = false; }
  ok(sorted, 'every particle lies in the cell whose range holds it');
  // calibration: the densest particle has density rho0
  const st0 = T.densityStats((() => { const c = T.cloneFluid(S); c.grid = null; return c; })(), {});
  ok(near(st0.maxC, 0, 0.05), 'at rest spacing the block has max C+ near 0: ' + st0.maxC.toFixed(4));
  // determinism
  const a = T.cloneFluid(S), b = T.cloneFluid(S);
  for (let i = 0; i < 40; i++) { T.substep(a, {}); T.substep(b, {}); }
  ok(a.x.every((v, i) => v === b.x[i]) && a.y.every((v, i) => v === b.y[i]), 'the step is deterministic (40 substeps, bit-identical)');
  // density constraint error falls with iterations
  const C = T.cloneFluid(S); T.compress(C, 0.85);
  const cu = T.relaxCurve(C, 12, { sCorrK: 0.1, iterations: 4 }), cu2 = T.relaxCurve(C, 12, { sCorrK: 0, iterations: 4 });
  console.log('       max C+ by k (sCorr on): ' + cu.map(q => q.maxC.toFixed(2)).join(' '));
  ok(cu[0].maxC > 0.3 && cu[12].maxC < 0.5 * cu[0].maxC, `max C+ falls from ${cu[0].maxC.toFixed(3)} (k=0) to ${cu[12].maxC.toFixed(3)} (k=12)`);
  ok(cu[12].meanC < cu[4].meanC && cu[4].meanC < cu[0].meanC, `mean C+ falls: k=0 ${cu[0].meanC.toFixed(3)}, k=4 ${cu[4].meanC.toFixed(3)}, k=12 ${cu[12].meanC.toFixed(3)}`);
  ok(cu2[12].maxC < 0.5 * cu2[0].maxC, 'the same without the tensile term');
  const l0 = T.cloneFluid(C); l0.px.set(l0.x); l0.py.set(l0.y); l0.grid = T.sortGrid(l0.G, l0.px, l0.py, l0.n); T.lambdaPass(l0, T.DEFAULTS);
  ok(l0.lam.every(v => v <= 0) && l0.lam.some(v => v < 0), 'lambda is never positive (one-sided constraint) and is negative in the compressed block');
  const loose = T.cloneFluid(S); loose.px.set(loose.x); loose.py.set(loose.y); loose.grid = T.sortGrid(loose.G, loose.px, loose.py, loose.n); T.lambdaPass(loose, T.DEFAULTS);
  ok(loose.lam.some(v => v === 0), 'lambda is exactly 0 where the particle is below rest density (edge particles)');
  // fluid falls and settles inside the box
  const W2 = T.makeFluid(); for (let f = 0; f < 120; f++) for (let s = 0; s < 4; s++) T.substep(W2, { dt: 1 / 240 });
  const inBox = W2.x.every(v => v >= 0 && v <= W2.box[0]) && W2.y.every(v => v >= 0 && v <= W2.box[1]);
  const st1 = T.densityStats(W2, {});
  ok(inBox && Number.isFinite(st1.meanRatio) && st1.meanRatio > 0.8 && st1.meanRatio < 1.1 && st1.maxC < 0.15, `water after 2 s: inside box, mean rho/rho0 ${st1.meanRatio.toFixed(3)}, max C+ ${st1.maxC.toFixed(3)}`);
  const lo = T.makeFluid(), hi = T.makeFluid();
  for (let f = 0; f < 60; f++) for (let s = 0; s < 4; s++) { T.substep(lo, { dt: 1 / 240, iterations: 1 }); T.substep(hi, { dt: 1 / 240, iterations: 8 }); }
  ok(T.densityStats(hi, {}).maxC <= T.densityStats(lo, {}).maxC, `8 iterations keep max C+ <= 1 iteration (${T.densityStats(hi, {}).maxC.toFixed(3)} vs ${T.densityStats(lo, {}).maxC.toFixed(3)})`);
}
section('shape matching');
{
  const Q = T.lShape(), rot = a => [Math.cos(a), -Math.sin(a), Math.sin(a), Math.cos(a)];
  const mk = (a, c) => { const R = rot(a); return Q.map(q => [c[0] + R[0] * q[0] + R[1] * q[1], c[1] + R[2] * q[0] + R[3] * q[1]]); };
  let worst = 0, worstC = 0;
  for (const a of [0, 0.3, 1, 2, 3, 3.1, -2]) {
    const m = T.shapeMatch(mk(a, [2, -1]), Q, 8), R = rot(a);
    worst = Math.max(worst, ...m.R.map((v, i) => Math.abs(v - R[i]))); worstC = Math.max(worstC, Math.abs(m.c[0] - 2), Math.abs(m.c[1] + 1));
  }
  ok(worst < 1e-12 && worstC < 1e-12, `a rigidly rotated set gives back its rotation (error ${worst.toExponential(1)}) and centre`);
  ok(T.polarNewton(rot(1.2), 8).iters <= 1, 'an orthogonal matrix is a fixed point of the Newton step (1 step at most)');
  const th = 1.1, sh = 0.8, R = rot(th);
  const P = Q.map((q, i) => { const x = q[0] + sh * q[1] + 0.05 * Math.sin(i * 7), y = q[1] + 0.05 * Math.cos(i * 3); return [R[0] * x + R[1] * y + 3, R[2] * x + R[3] * y + 1]; });
  const ex = T.shapeMatch(P, Q, 60), cf = T.exactRotation(ex.A);
  ok(Math.max(...ex.R.map((v, i) => Math.abs(v - cf[i]))) < 1e-10, 'Newton limit equals the closed-form 2D rotation atan2(A21 - A12, A11 + A22)');
  const errs = []; for (let k = 0; k <= 8; k++) { const m = T.shapeMatch(P, Q, k); errs.push(Math.hypot(...m.R.map((v, i) => v - ex.R[i]))); }
  console.log('       |R_k - R*| for k = 0..8: ' + errs.map(e => e.toExponential(1)).join(' '));
  ok(errs.every((e, i) => i === 0 || e <= errs[i - 1] + 1e-15) && errs[4] < 1e-9, 'Newton error falls every step and is below 1e-9 by k = 4 (quadratic)');
  const m8 = T.shapeMatch(P, Q, 8), m0 = T.shapeMatch(P, Q, 0);
  const d8 = T.rmsDeform(P, m8.c, m8.R, Q);
  let better = true; for (const a of [th, th + 0.1, th - 0.1, 0, 2]) if (T.rmsDeform(P, m8.c, rot(a), Q) < d8 - 1e-12) better = false;
  ok(better, 'the matched rotation has the smallest deformation among nearby and far rotations (least-squares fit): ' + d8.toFixed(4));
  const proj = T.projectShape(m8.c, m8.R, Q); let rigid = true;
  for (let i = 1; i < Q.length; i++) if (!near(Math.hypot(proj[i][0] - proj[0][0], proj[i][1] - proj[0][1]), Math.hypot(Q[i][0] - Q[0][0], Q[i][1] - Q[0][1]), 1e-12)) rigid = false;
  ok(rigid && T.rmsDeform(proj, m8.c, m8.R, Q) < 1e-12, 'projection gives a perfectly rigid copy: deformation 0, pair distances kept');
  ok(T.rmsDeform(P, m8.c, m8.R, Q) < T.rmsDeform(P, m0.c, m0.R, Q), 'deformation after 8 Newton steps is below that of the unrotated scaled A (k=0)');
  const refl = T.polarNewton([1, 0, 0, -1], 8);
  ok(near(refl.R[0] * refl.R[3] - refl.R[1] * refl.R[2], -1, 1e-9), 'a reflection is not repaired: det R = -1, as in the WGSL (no sign flip)');
  ok(T.polarNewton([0, 0, 0, 0], 8).R.join() === '1,0,0,1', 'a singular A falls back to the identity, as the WGSL does');
}

// ---- pointers ---------------------------------------------------------------------------
section('pointers');
{
  const unesc = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
  const ptrs = [...html.matchAll(/<code class="ptr">([^<]+)<\/code>/g)].map(m => unesc(m[1]));
  const bad = []; let exact = 0; const cache = {};
  for (const p of ptrs) {
    const m = /^(\S+)\s+(.+):(\d+)$/.exec(p);
    if (!m) { bad.push('unparsable: ' + p); continue; }
    const [, file, sym, ln] = m, fp = path.join(HERE, '..', 'particles4all', file), line = +ln;
    if (!existsSync(fp)) { bad.push('no file ' + file); continue; }
    const lines = (cache[fp] ||= readFileSync(fp, 'utf8').split('\n'));
    const hits = []; lines.forEach((t, i) => { if (t.includes(sym)) hits.push(i + 1); });
    if (!hits.length) { bad.push(`symbol not found: ${file} "${sym}"`); continue; }
    const best = Math.min(...hits.map(h => Math.abs(h - line)));
    if (best === 0) exact++; else if (best > 3) bad.push(`${file} "${sym}":${line} nearest occurrence at ${hits.join(',')}`);
  }
  ok(!bad.length && ptrs.length >= 60, `${ptrs.length} code pointers: all files exist, symbols found, lines within 3 (${exact} exact)` + (bad.length ? '\n       ' + bad.join('\n       ') : ''));
  ok(exact >= ptrs.length * 0.8, `at least 80 % of pointers cite the exact line (${exact}/${ptrs.length})`);
  for (const f of ['README.md', 'src/sim.js', 'src/wgsl.js', 'src/scene.js', 'src/solids.js', 'src/solid_wgsl.js']) ok(existsSync(path.join(SANDBOX, 'vendor', f)), 'vendor/' + f + ' exists');
  const v = readFileSync(path.join(SANDBOX, 'vendor/src/wgsl.js'), 'utf8') + readFileSync(path.join(SANDBOX, 'vendor/src/sim.js'), 'utf8') + readFileSync(path.join(SANDBOX, 'vendor/src/scene.js'), 'utf8');
  ok(!/vorticity|curl|vort/i.test(v), 'honesty: no "vorticity", "curl" or "vort" anywhere in the solver files, so the page says there is none');
  ok(!/xpbd|compliance/i.test(v) && !/lambda\[i\]\s*\+=/.test(v), 'honesty: no XPBD, no compliance, lambda is assigned not accumulated');
  ok(/lambda\[i\] = -C \/ \(dot\(gradSum, gradSum\) \+ sumGrad2 \+ P\.cfmEps/.test(v), 'lambda formula in the code matches the page (no dt in the denominator)');
  ok(/for \(var it = 0; it < 8; it\+\+\)/.test(v) && /\(R \+ inv\) \* 0\.5/.test(v) && /transpose\(mat3x3fInverse\(R\)\)/.test(v) && /pow\(abs\(det\), 1\.0 \/ 3\.0\)/.test(v), 'rotation extraction in the code: Newton (R + R^-T)/2, 8 iterations, det^(1/3) scaling');
  ok(/F\[15\] = 315 \/ \(64 \* Math\.PI \* Math\.pow\(h, 9\)\)/.test(v) && /F\[19\] = -45 \/ \(Math\.PI \* Math\.pow\(h, 6\)\)/.test(v) && /F\[40\] = 32 \/ \(Math\.PI/.test(v), 'kernel constants 315/(64 pi h^9), -45/(pi h^6), 32/(pi h^9) are in sim.js');
}

// ---- page ----------------------------------------------------------------------------------------
section('page');
{
  ok(html.includes('href="https://github.com/matsuoka-601/Particles4All"') && html.includes('href="https://particles4all.netlify.app"') && html.includes('href="../particles4all/"'), 'credit links: repo, demo and ../particles4all/');
  ok(html.includes('Ryo Matsuoka') && html.indexOf('Ryo Matsuoka') < 2500 + html.indexOf('<header'), 'Ryo Matsuoka is credited in the header');
  const head = html.slice(html.indexOf('<head>'), html.indexOf('<meta charset'));
  const order = [...head.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  ok(order.join() === '../../lib/gpu-guard.js,../../lib/wishlist.js,../../lib/stats-beacon.js', 'wishlist.js is loaded directly after gpu-guard.js');
  ok(!/katex/i.test(html + main + css), 'no KaTeX');
  ok(!/text-transform\s*:\s*uppercase/.test(css) && !/letter-spacing/.test(css), 'no uppercase or letter-spaced labels');
  ok(/@media \(pointer:coarse\)\{[^@]*min-height:44px/.test(css) && /@media \(max-width:760px\)/.test(css) && /html\{[^}]*overflow-x:hidden/.test(css), '44 px touch targets, 760 px phone layout');
  ok(html.indexOf('style.css') < html.indexOf('sci.css') && /<meta name="viewport"/.test(html), 'stylesheet order and viewport meta');
  ok(/No vorticity confinement/.test(html) && /No XPBD/.test(html) && /constraint force mixing/.test(html), 'the page states: no vorticity confinement, not XPBD, PBF with CFM');
  ok(/does <em>not<\/em> use A A<sub>qq/.test(html) && /Newton iteration for the polar factor/.test(html), 'the page states how the rotation is extracted');
  const ids = [...main.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]);
  const missing = [...new Set(ids)].filter(id => !html.includes(`id="${id}"`));
  ok(!missing.length && ids.length > 10, `${new Set(ids).size} ids used by main.js exist` + (missing.length ? ': missing ' + missing.join(', ') : ''));
  const hrefs = [...html.matchAll(/href="#([\w-]+)"/g)].map(m => m[1]);
  ok(hrefs.length === 10 && hrefs.every(h => html.includes(`id="${h}"`)), 'the 10 contents links point at sections');
  ok(/IntersectionObserver/.test(main) && /pagehide/.test(main) && /visibilitychange/.test(main), 'figures pause off screen, on hidden tab and on pagehide');
  for (const n of ['Position based dynamics', 'Position based fluids', 'shape matching', 'XPBD', 'Unified particle physics', 'Versatile surface tension']) ok(new RegExp(n, 'i').test(html), 'cites ' + n);
  const files = readdirSync(HERE).sort().join();
  ok(files === 'index.html,main.js,style.css,tests.mjs,toys.js', 'folder holds exactly the page files: ' + files);
  ok(!/document|window|requestAnimationFrame/.test(readFileSync(path.join(HERE, 'toys.js'), 'utf8').replace(/\/\/.*$/gm, '')), 'toys.js has no DOM references');
}

// ---- boot and mathjax -------------------------------------------------------------------------------
const jreq = findReq('jsdom');
const texSeen = new Set([...html.matchAll(/data-tex="([^"]*)"/g)].map(m => m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')));
section('boot');
if (!jreq) { fail++; console.log('  FAIL jsdom not on NODE_PATH'); }
else {
  const { JSDOM } = jreq('jsdom');
  const dom = new JSDOM(html, { url: 'http://localhost/stella-nova/pages/particles4all-maths/index.html', pretendToBeVisual: true });
  const w = dom.window; let strokes = 0, arcs = 0; const errors = [];
  const ctx = new Proxy({}, { get(t, k) { if (k === 'measureText') return s => ({ width: String(s).length * 6 }); if (k === 'arc') return (...a) => { arcs++; for (const v of a) if (!Number.isFinite(v)) errors.push('NaN arc'); }; if (k === 'stroke') return () => { strokes++; }; if (k in t) return t[k]; return () => {}; }, set(t, k, v) { t[k] = v; return true; } });
  w.HTMLCanvasElement.prototype.getContext = () => ctx;
  w.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 300, right: 360, bottom: 300 });
  w.ResizeObserver = class { constructor(f) { this.f = f; } observe() {} disconnect() { this.d = (this.d || 0) + 1; } };
  let ioCount = 0, ioDisc = 0; w.IntersectionObserver = class { constructor(f) { ioCount++; this.f = f; } observe() { this.f([{ isIntersecting: true }]); } disconnect() { ioDisc++; } };
  w.MathJax = { tex2svgPromise: async tex => { texSeen.add(tex); const c = w.document.createElement('mjx-container'); c.innerHTML = '<svg></svg>'; return c; } };
  const raf = []; w.requestAnimationFrame = f => { raf.push(f); return raf.length; }; w.cancelAnimationFrame = () => { raf.length = 0; };
  for (const k of ['window', 'document', 'ResizeObserver', 'IntersectionObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'HTMLElement', 'Event', 'MouseEvent', 'innerWidth', 'innerHeight', 'devicePixelRatio', 'addEventListener'])
    Object.defineProperty(globalThis, k, { value: k === 'window' ? w : (typeof w[k] === 'function' && !/^[A-Z]/.test(k) && !['requestAnimationFrame', 'cancelAnimationFrame'].includes(k)) ? w[k].bind(w) : w[k] ?? globalThis[k], configurable: true, writable: true });
  try { await import('./main.js'); } catch (e) { errors.push(String(e)); }
  await new Promise(r => setTimeout(r, 60));
  ok(!errors.length, 'main.js boots in jsdom' + (errors.length ? ': ' + errors.join('; ') : ''));
  const doc = w.document, slide = (id, v) => { const el = doc.getElementById(id); el.value = String(v); el.dispatchEvent(new w.Event('input', { bubbles: true })); };
  const pump = n => { for (let k = 0; k < n && raf.length; k++) raf.shift()(performance.now() + k * 20); };
  try {
    pump(30);
    ok(arcs > 1000 && strokes > 10, `figures drew ${arcs} particles and ${strokes} strokes`);
    for (const [id, vals] of Object.entries({ aK: [0, 5, 12], bIt: [1, 8], bSub: [1, 4], cTh: [0, 90, 180], cSh: [0, 120], cJ: [0, 30], cK: [0, 3, 8] })) for (const v of vals) { slide(id, v); pump(3); }
    for (const id of ['aS', 'bS', 'cP']) { const el = doc.getElementById(id); el.checked = !el.checked; el.dispatchEvent(new w.Event('change', { bubbles: true })); pump(2); }
    doc.getElementById('bPlay').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    ok(doc.getElementById('bPlay').textContent === 'Play', 'Pause button turns into Play');
    doc.getElementById('bPlay').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    doc.getElementById('bReset').dispatchEvent(new w.MouseEvent('click', { bubbles: true })); pump(3);
    ok(!errors.length, 'every slider, toggle and button runs' + (errors.length ? ': ' + errors.join('; ') : ''));
    ok(/max C\+/.test(doc.getElementById('aOut').textContent), 'figure A readout names max C+');
    const before = raf.length; w.dispatchEvent(new w.Event('pagehide')); pump(5);
    ok(ioDisc >= 1 && ioCount >= 1, `pagehide disconnects the observers (${ioDisc} of ${ioCount})`);
    void before;
  } catch (e) { fail++; console.log('  FAIL boot threw ' + e.stack); }
}

section('mathjax');
const mreq = findReq('mathjax-full/js/mathjax.js');
if (!mreq) { fail++; console.log('  FAIL mathjax-full not on NODE_PATH'); }
else {
  const { mathjax } = mreq('mathjax-full/js/mathjax.js'), { TeX } = mreq('mathjax-full/js/input/tex.js'), { SVG } = mreq('mathjax-full/js/output/svg.js');
  const { liteAdaptor } = mreq('mathjax-full/js/adaptors/liteAdaptor.js'), { RegisterHTMLHandler } = mreq('mathjax-full/js/handlers/html.js');
  RegisterHTMLHandler(liteAdaptor()); mreq('mathjax-full/js/input/tex/AllPackages.js');
  const mdoc = mathjax.document('', { InputJax: new TeX({ packages: ['base', 'ams', 'html', 'color', 'noundefined'], formatError: (j, err) => { throw err; } }), OutputJax: new SVG({ fontCache: 'none' }) });
  const bad = [];
  for (const t of texSeen) { try { const s = mdoc.adaptor.outerHTML(mdoc.convert(t, { display: true })); if (/data-mjx-error|merror|fill="red"/.test(s)) throw new Error('error node'); } catch (e) { bad.push(t.slice(0, 70) + ' -> ' + e.message); } }
  ok(!bad.length && texSeen.size >= 20, `${texSeen.size} TeX blocks typeset with MathJax 3.2.2, no error` + (bad.length ? ':\n       ' + bad.join('\n       ') : ''));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
