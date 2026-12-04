// ============================================================================
//  SUDOKU GEOMETRY  ·  tests-gurth-puzzles.mjs
// ----------------------------------------------------------------------------
//  node pages/sudoku-geometry/tests-gurth-puzzles.mjs
//  With jsdom@24.1.3 and mathjax-full@3.2.2 on NODE_PATH the mount and TeX
//  groups run; without them they print a skip.
//
//    a  every puzzle has exactly one solution (engine.countSolutions, and
//       solve), equal to the stored one
//    b  Gurth puzzles: clues symmetric under half turn + involution sigma,
//       the solution respects sigma, the centre is blank and sigma-fixed
//    c  geometry puzzles: the identity holds on the solution, the step
//       values equal the solution, a singles-only solver stalls without the
//       step and finishes (or gets further) with it
//    d  mount() in jsdom: sections, legend = sigma, stepper, colours match,
//       TeX has no KaTeX-only macro and typesets with MathJax; css prefix
// ============================================================================
import * as E from './engine.js';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS ' + m); } else { fail++; console.log('FAIL ' + m); } };
const section = s => console.log('\n' + s);
const findReq = mod => {
  for (const d of (process.env.NODE_PATH || '').split(':').filter(Boolean)) {
    try { const req = createRequire(path.join(d, 'x.js')); req.resolve(mod); return req; } catch (e) { /* next */ }
  }
  return null;
};
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const sorted = a => a.slice().sort((x, y) => x - y);
const digits = s => [...s].map(Number);

// Singles-only solver: naked singles and hidden singles, nothing else.
// mirror = sigma (index d-1) adds the half-turn rule: a placed digit d at
// cell c puts sigma(d) at cell 80 - c.
function singles(g0, mirror = null) {
  const g = g0.slice();
  const cand = i => { let m = 0x3fe; for (const h of E.cellHouses(i)) for (const j of E.HOUSES[h]) if (g[j]) m &= ~(1 << g[j]); return m; };
  const mir = i => { const j = 80 - i; if (mirror && !g[j]) { g[j] = mirror[g[i] - 1]; mir(j); } };
  for (;;) {
    let done = false;
    for (let i = 0; i < 81 && !done; i++) if (!g[i]) { const m = cand(i); if (m && !(m & (m - 1))) { g[i] = 31 - Math.clz32(m); mir(i); done = true; } }
    if (!done) for (const h of E.HOUSES) {
      for (let d = 1; d <= 9 && !done; d++) {
        if (h.some(j => g[j] === d)) continue;
        const c = h.filter(j => !g[j] && (cand(j) & (1 << d)));
        if (c.length === 1) { g[c[0]] = d; mir(c[0]); done = true; }
      }
      if (done) break;
    }
    if (!done) break;
  }
  return { g, empties: g.filter(x => !x).length };
}

const mod = await import('./sections/gurth-puzzles.js');
const { PUZZLES } = mod;
const IDS = Object.keys(PUZZLES);
const GURTH = IDS.filter(k => PUZZLES[k].kind === 'gurth');
const GEO = ['B1', 'B2', 'B3'];

// ---- a: unique solutions ------------------------------------------------------
section('a  unique solutions');
ok(same(IDS, ['A1', 'A2', 'B1', 'B2', 'B3']), `puzzles ${IDS.join(' ')}`);
const seenP = new Set();
for (const id of IDS) {
  const D = PUZZLES[id], P = digits(D.puzzle), S = digits(D.solution);
  ok(D.puzzle.length === 81 && D.solution.length === 81 && /^[0-9]{81}$/.test(D.puzzle) && /^[1-9]{81}$/.test(D.solution), `${id} strings have 81 digits`);
  ok(E.countSolutions(P, 2) === 1, `${id} has exactly 1 solution (${P.filter(Boolean).length} clues)`);
  const s = E.solve(P);
  ok(s && same(s, S) && E.isValid(S), `${id} solver result equals the stored solution, a valid grid`);
  ok(P.every((d, i) => !d || d === S[i]), `${id} clues agree with the solution`);
  seenP.add(D.solution);
}
ok(seenP.size === IDS.length, 'the five solution grids are all different');

// ---- b: Gurth -----------------------------------------------------------------
section('b  Gurth symmetry');
const sigmaOf = D => [0, ...D.sigma];
for (const id of GURTH) {
  const D = PUZZLES[id], P = digits(D.puzzle), S = digits(D.solution), sg = sigmaOf(D);
  ok(sg.length === 10 && sorted(D.sigma).join('') === '123456789', `${id} sigma is a permutation of 1..9`);
  ok(D.sigma.every((e, i) => D.sigma[e - 1] === i + 1), `${id} sigma^2 = id`);
  const fixedD = D.sigma.map((e, i) => (e === i + 1 ? i + 1 : 0)).filter(Boolean);
  ok(fixedD.length === 1 && fixedD[0] === D.fixed, `${id} sigma has one fixed digit: ${D.fixed} (${(D.sigma.length - 1) / 2 | 0} pairs plus ${fixedD.length} fixed)`);
  let sym = true, blanks = true, nclue = 0;
  for (let i = 0; i < 81; i++) {
    if (P[i]) { nclue++; if (P[80 - i] !== sg[P[i]]) sym = false; } else if (P[80 - i]) blanks = false;
  }
  ok(sym, `${id} clue d at p gives clue sigma(d) at 80-p, for all ${nclue} clues`);
  ok(blanks, `${id} blanks map to blanks under the half turn`);
  ok(S.every((d, i) => S[80 - i] === sg[d]), `${id} the solution respects sigma: x(80-p) = sigma(x(p)) for all 81 cells`);
  ok(P[40] === 0 && S[40] === D.fixed && sg[S[40]] === S[40], `${id} centre is blank, and holds the sigma-fixed digit ${D.fixed}`);
  ok(D.steps.some(s => (s.put || []).some(([c, d]) => c === 40 && d === D.fixed)), `${id} a step puts ${D.fixed} at the centre`);
}
for (const id of ['A1', 'A2']) {
  const D = PUZZLES[id], S = digits(D.solution);
  ok(D.chain.every(([c, d]) => S[c] === d) && D.chain[0][0] === 40 && D.chain.length === 81 - digits(D.puzzle).filter(Boolean).length,
    `${id} chain: ${D.chain.length} cells, centre first, every value equals the solution, covers all blanks`);
  ok(D.chain.filter(c => c[2] === 'm').every(([c, d, k, src]) => c === 80 - src && d === D.sigma[S[src] - 1]), `${id} each mirror step is (80-p, sigma(x(p)))`);
}
const differentSigma = new Set(GURTH.map(id => PUZZLES[id].sigma.join('')));
ok(differentSigma.size === GURTH.length && new Set(GURTH.map(id => PUZZLES[id].fixed)).size === GURTH.length, 'the three Gurth puzzles use different sigmas and different fixed digits');

// ---- c: geometry ----------------------------------------------------------------
section('c  identities and singles-only solving');
{
  const D = PUZZLES.B1, S = digits(D.solution), P = digits(D.puzzle);
  const ring = [], cor = [];
  for (let r = 1; r <= 9; r++) for (let c = 1; c <= 9; c++) {
    if (r >= 3 && r <= 7 && c >= 3 && c <= 7 && !(r >= 4 && r <= 6 && c >= 4 && c <= 6)) ring.push(9 * (r - 1) + c - 1);
    if ([1, 2, 8, 9].includes(r) && [1, 2, 8, 9].includes(c)) cor.push(9 * (r - 1) + c - 1);
  }
  ok(ring.length === 16 && cor.length === 16, 'B1 ring [3,7]^2 minus [4,6]^2 and corners {1,2,8,9}^2 have 16 cells each');
  ok(same(sorted(D.sets.plus), ring) && same(sorted(D.sets.minus), cor) && same(sorted(E.REGIONS.ring), ring), 'B1 stored sets equal the TeX sets');
  ok(same(sorted(ring.map(i => S[i])), sorted(cor.map(i => S[i]))), `B1 identity R = K on the solution: both sides ${sorted(cor.map(i => S[i])).join('')}`);
  const t = D.target, known = ring.filter(i => i !== t);
  ok(P[t] === 0 && known.every(i => P[i]) && cor.every(i => P[i]), `B1 the only blank among ring and corners is r${Math.floor(t / 9) + 1}c${t % 9 + 1}`);
  const rem = sorted(cor.map(i => P[i])); for (const i of known) rem.splice(rem.indexOf(P[i]), 1);
  ok(rem.length === 1 && rem[0] === D.value && S[t] === D.value, `B1 multiset K minus (R without c) = {${rem}} = stored value ${D.value} = solution`);
}
{
  const D = PUZZLES.B2, S = digits(D.solution), P = digits(D.puzzle), I = D.I, J = D.J;
  const A = [], B = [], T = [];
  for (let i = 0; i < 81; i++) { const ri = I.includes(Math.floor(i / 9) + 1), cj = J.includes(i % 9 + 1); if (ri && !cj) A.push(i); else if (!ri && cj) B.push(i); else if (ri && cj) T.push(i); }
  ok(I.length === J.length && A.length === 18 && B.length === 18 && T.length === 9, 'B2 |I| = |J| = 3, |A| = |B| = 18, |T| = 9');
  ok(same(sorted(D.sets.plus), A) && same(sorted(D.sets.minus), B) && same(sorted(D.sets.cross), T), 'B2 stored sets equal I x J^c, I^c x J, I x J');
  ok(same(sorted(A.map(i => S[i])), sorted(B.map(i => S[i]))), `B2 identity A = B on the solution: both sides ${sorted(B.map(i => S[i])).join('')}`);
  const t = D.target, known = A.filter(i => i !== t);
  ok(P[t] === 0 && known.every(i => P[i]) && B.every(i => P[i]), `B2 the only blank among A and B is r${Math.floor(t / 9) + 1}c${t % 9 + 1}`);
  const rem = sorted(B.map(i => P[i])); for (const i of known) rem.splice(rem.indexOf(P[i]), 1);
  ok(rem.length === 1 && rem[0] === D.value && S[t] === D.value, `B2 multiset B minus (A without c) = {${rem}} = stored value ${D.value} = solution`);
}
for (const id of IDS) {
  const D = PUZZLES[id], S = digits(D.solution), P = digits(D.puzzle);
  const puts = D.steps.flatMap(s => s.put || []);
  ok(puts.length > 0 && puts.every(([c, d]) => P[c] === 0 && S[c] === d), `${id} every step value equals the solution (${puts.length} cells, all blank in the puzzle)`);
  ok(D.steps.every(s => s.hl.every(h => h.cells.every(c => c >= 0 && c < 81) && /^m[1-6]$/.test(h.k) && h.label)), `${id} every highlight has cells 0..80, a colour key and a label`);
}
for (const id of GEO) {
  const D = PUZZLES[id], P = digits(D.puzzle), S = digits(D.solution);
  const before = singles(P);
  let withStep;
  if (D.kind === 'gurth') { const q = P.slice(); q[40] = D.fixed; withStep = singles(q); }
  else { const q = P.slice(); q[D.target] = D.value; withStep = singles(q); }
  const blanks = P.filter(x => !x).length;
  ok(before.empties > 0 && before.g.every((d, i) => !d || d === S[i]), `${id} singles-only stalls with ${before.empties} of ${blanks} blanks left (no wrong digit)`);
  ok(D.kind === 'gurth' ? before.g[40] === 0 : before.g[D.target] === 0, `${id} the step cell is still blank in the stalled state`);
  ok(withStep.empties === 0 && same(withStep.g, S), `${id} with the step cell filled singles-only reaches ${withStep.empties} empty (solved)`);
  ok(D.stats.stallEmpties === before.empties && (D.stats.emptiesWithStep ?? D.stats.emptiesWithCentre) === withStep.empties, `${id} stored stats (${D.stats.stallEmpties} -> ${withStep.empties}) match`);
}
for (const id of ['A1', 'A2']) {
  const D = PUZZLES[id], P = digits(D.puzzle), S = digits(D.solution);
  const noMir = singles(P), mirNo = singles(P, D.sigma);
  ok(noMir.empties > 0 && mirNo.empties > 0, `${id} without the centre: singles stall with ${noMir.empties} empty, singles + mirror rule with ${mirNo.empties} empty`);
  const q = P.slice(); q[40] = D.fixed;
  const withC = singles(q, D.sigma), withCplain = singles(q);
  ok(withC.empties === 0 && same(withC.g, S), `${id} centre + singles + mirror rule: ${withC.empties} empty (solved); plain singles with the centre: ${withCplain.empties} empty`);
  ok(D.stats.stallEmptiesNoCentre === mirNo.empties && D.stats.emptiesWithCentreAndMirror === 0, `${id} stored stats match (${D.stats.stallEmptiesNoCentre} -> ${D.stats.emptiesWithCentreAndMirror})`);
}

// ---- d: mount in jsdom -------------------------------------------------------------
section('d  mount, stepper, TeX, css');
const frag = readFileSync(path.join(HERE, 'sections/gurth-puzzles.html'), 'utf8');
const css = readFileSync(path.join(HERE, 'sections/gurth-puzzles.css'), 'utf8');
{
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const sels = [];
  body.replace(/(^|[}{;])\s*([^{}@;]+)\{/g, (m, a, s) => { sels.push(s); return m; });
  const classes = sels.flatMap(s => [...s.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)].map(m => m[1]));
  const bad = [...new Set(classes.filter(c => !c.startsWith('gp-')))];
  ok(classes.length > 20 && !bad.length, `css: ${classes.length} class references in ${sels.length} selectors, none outside gp-${bad.length ? ' (' + bad.join(' ') + ')' : ''}`);
  const fc = [...frag.matchAll(/class="([^"]+)"/g)].flatMap(m => m[1].split(/\s+/));
  ok(fc.every(c => c.startsWith('gp-')), `fragment: all ${fc.length} class names start with gp-`);
  ok(!/<script|<link|<style/i.test(frag), 'fragment has no script, link or style tag');
  const ids = [...frag.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  ok(ids.every(i => i.startsWith('gp-')) && new Set(ids).size === ids.length, `fragment ids are unique and gp- prefixed: ${ids.join(' ')}`);
}
const jreq = findReq('jsdom');
const texSeen = new Set();
if (!jreq) console.log('SKIP jsdom not on NODE_PATH');
else {
  const { JSDOM } = jreq('jsdom');
  const dom = new JSDOM('<!DOCTYPE html><body><div id="root"></div></body>', { url: 'http://localhost/stella-nova/pages/sudoku-geometry/index.html', pretendToBeVisual: true });
  const w = dom.window;
  let texts = 0, errors = [];
  const ctx = new Proxy({}, { get(t, k) { if (k === 'measureText') return s => ({ width: String(s).length * 6 }); if (k === 'fillText') return () => { texts++; }; if (k in t) return t[k]; return () => {}; }, set(t, k, v) { t[k] = v; return true; } });
  w.HTMLCanvasElement.prototype.getContext = () => ctx;
  w.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 400, right: 400, bottom: 400 });
  w.ResizeObserver = class { constructor(f) { this.f = f; } observe() { Promise.resolve().then(() => this.f([])); } disconnect() {} };
  w.MathJax = { tex2svgPromise: async tex => { texSeen.add(tex); const c = w.document.createElement('mjx-container'); c.innerHTML = '<svg></svg>'; return c; } };
  for (const k of ['window', 'document', 'ResizeObserver', 'HTMLElement', 'Event', 'MouseEvent', 'devicePixelRatio'])
    Object.defineProperty(globalThis, k, { value: k === 'window' ? w : w[k] ?? globalThis[k], configurable: true, writable: true });
  w.addEventListener('error', e => errors.push(e.message));
  const doc = w.document, root = doc.getElementById('root');
  root.innerHTML = frag;
  const M = await import('./sections/gurth-puzzles.js');
  let h;
  try { h = M.mount(root); await h.ready; await new Promise(r => setTimeout(r, 30)); } catch (e) { errors.push(String(e && e.stack || e)); }
  ok(!errors.length && h, 'mount(root) runs without error' + (errors.length ? ': ' + errors.join('; ') : ''));
  const secs = [...root.querySelectorAll('section')];
  ok(secs.length === 5 && secs.every(s => s.hasAttribute('data-mathjax-lazy')), `fragment has ${secs.length} sections, each with data-mathjax-lazy`);
  ok(h.sections.length === 5 && h.figures.length === 5 && same(secs.map(s => s.dataset.puzzle), IDS), 'mount found 5 sections and built 5 figures: ' + secs.map(s => s.id).join(' '));
  ok(secs.every(s => s.querySelector('.gp-tex[data-tex]') && s.querySelector('.gp-proof .gp-tex[data-tex]') && s.querySelector('canvas.gp-cv')), 'every section has a canvas, a TeX statement and a proof with TeX');
  ok(texts > 81 * 3, `grids drew digits (${texts} fillText calls)`);
  const colHex = k => M.fillOf(k);
  const rgbaHex = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const rgbOf = s => { s = String(s).trim(); if (s[0] === '#') return rgbaHex(s); return (s.match(/[\d.]+/g) || []).map(Number); };
  for (const f of h.figures) {
    const sec = f.section, D = f.data, id = f.id;
    const prev = sec.querySelector('.gp-prev'), next = sec.querySelector('.gp-next'), text = sec.querySelector('.gp-text');
    ok(prev.tagName === 'BUTTON' && next.tagName === 'BUTTON' && prev.type === 'button' && /Previous/.test(prev.textContent) && /Next/.test(next.textContent), `${id} Previous and Next are button elements`);
    ok(text.getAttribute('aria-live') === 'polite', `${id} step text has aria-live=polite`);
    ok(prev.disabled && !next.disabled && text.textContent === D.steps[0].text, `${id} starts at step 1 of ${D.steps.length}: Previous disabled, text is step 1`);
    const cv = sec.querySelector('.gp-cv');
    const seenText = new Set([text.textContent]), seenHl = new Set([cv.dataset.hl]);
    let moved = true;
    for (let k = 1; k < D.steps.length; k++) {
      const before = text.textContent;
      next.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
      moved = moved && text.textContent === D.steps[k].text && text.textContent !== before && f.step === k;
      seenText.add(text.textContent); seenHl.add(cv.dataset.hl);
      // highlight colours and the legend agree, cell by cell
      const spec = f.view.spec, S = D.steps[k];
      const wantFill = new Array(81).fill(null); for (const hh of S.hl) for (const c of hh.cells) wantFill[c] = colHex(hh.k);
      const legend = [...sec.querySelectorAll('.gp-sets .gp-set')];
      const legOk = legend.length === S.hl.length && S.hl.every((hh, n) => legend[n].dataset.col === colHex(hh.k) && legend[n].textContent.trim() === hh.label &&
        same(rgbOf(legend[n].querySelector('.gp-sw').style.background), rgbOf(colHex(hh.k))));
      if (!(same(spec.fill, wantFill) && legOk && cv.dataset.hl === S.hl.flatMap(hh => hh.cells.map(c => `${c}:${hh.k}`)).join(','))) moved = false;
    }
    ok(moved, `${id} Next walks all ${D.steps.length} steps: text, highlighted cells, legend swatches equal the step data`);
    ok(next.disabled && !prev.disabled && seenText.size === D.steps.length && seenHl.size >= 2, `${id} last step: Next disabled; ${seenText.size} different texts, ${seenHl.size} different highlight sets`);
    const spec = f.view.spec;
    const sol = digits(D.solution);
    const filledOk = D.kind === 'gurth' ? spec.digits[40] === D.fixed && spec.mark[40] === 2 : spec.digits[D.target] === D.value && spec.mark[D.target] === 2;
    ok(filledOk, `${id} last step shows the deduced ${D.kind === 'gurth' ? 'centre digit ' + D.fixed : 'cell value ' + D.value} on the grid, ringed`);
    ok(spec.digits.every((d, i) => !d || d === sol[i]) && !spec.badge, `${id} every digit drawn equals the solution; no badges, so no labels overlap the digits`);
    prev.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    ok(f.step === D.steps.length - 2 && text.textContent === D.steps[D.steps.length - 2].text, `${id} Previous goes back one step`);
    // sigma legend and ink
    if (D.kind === 'gurth') {
      const lis = [...sec.querySelectorAll('.gp-pairs .gp-pair')];
      const map = new Array(10).fill(0);
      for (const li of lis) { const a = +li.dataset.a, b = +li.dataset.b; map[a] = b; map[b] = a; }
      ok(lis.length === 5 && same(map.slice(1), D.sigma), `${id} displayed pair map (${lis.map(l => l.textContent.trim()).join(', ')}) equals sigma`);
      const cols = lis.map(l => l.dataset.col);
      const hexes = Object.values({ m1: '#62c4ff', m2: '#ff9a62', m4: '#e889dc', m5: '#ffd666', m6: '#a8a4ff' });
      ok(new Set(cols).size === 5 && same(cols.slice().sort(), hexes.slice().sort()) && lis.every(l => same(rgbOf(l.querySelector('.gp-sw').style.background), rgbaHex(l.dataset.col))),
        `${id} five distinct legend colours; each swatch has the same colour value as the grid digits it names`);
      // the digit colours on the grid equal the legend colour of that digit's pair
      let inkOk = true;
      spec.digits.forEach((d, i) => { if (!d) return; const li = lis.find(l => +l.dataset.a === d || +l.dataset.b === d); if (spec.ink[i] !== li.dataset.col) inkOk = false; });
      ok(inkOk, `${id} every digit in the grid is drawn in the colour of its legend pair`);
      const tex0 = D.steps[0].tex;
      const fx = (tex0.match(/\\class\{m(\d)\}\{\((\d)\\,(\d)\)\}/g) || []).map(s => s.match(/\d/g).map(Number));
      ok(fx.length === 4 && fx.every(([m, a, b], n) => 'm' + m === M.PAIR_KEYS[n] && D.sigma[a - 1] === b && lis[n].dataset.key === 'm' + m && +lis[n].dataset.a === a), `${id} step-1 TeX colours ${fx.map(x => `m${x[0]}(${x[1]} ${x[2]})`).join(' ')} match the legend order and colours`);
      const dc = sec.querySelector('.gp-d-centre');
      ok(dc ? dc.textContent.includes(`r5c5 = ${D.fixed}`) : /stall/.test(sec.querySelector('.gp-d-mirror').textContent), `${id} ${dc ? 'deduction line states the centre = ' + D.fixed : 'note states the singles-only stall'}`);
    } else {
      ok(sec.querySelector('.gp-d-after').textContent.includes(`${D.stats.stallEmpties} cells empty`), `${id} note states the singles-only stall (${D.stats.stallEmpties} empty)`);
    }
  }
  // TeX: static and step strings
  for (const e of root.querySelectorAll('[data-tex]')) texSeen.add(e.dataset.tex);
  for (const id of IDS) for (const s of PUZZLES[id].steps) texSeen.add(s.tex);
  const KATEX = /\\(htmlClass|htmlId|htmlStyle|htmlData|gdef|mathclap|mathllap|mathrlap|cancel|tag\*|operatorname\*|href|url|includegraphics|Bbb)\b/;
  const badK = [...texSeen].filter(t => KATEX.test(t));
  ok(texSeen.size > 30 && !badK.length, `${texSeen.size} TeX strings, none uses a KaTeX-only macro${badK.length ? ': ' + badK[0] : ''}`);
  ok(![...texSeen].some(t => /\\(textcolor|color)\b/.test(t)) && [...texSeen].some(t => /\\class\{m[1-6]\}/.test(t)), 'TeX colours sets with \\class{m1..m6} only, as the page does')
  const mreq = findReq('mathjax-full/js/mathjax.js');
  if (!mreq) console.log('SKIP mathjax-full not on NODE_PATH');
  else {
    const { mathjax } = mreq('mathjax-full/js/mathjax.js');
    const { TeX } = mreq('mathjax-full/js/input/tex.js');
    const { SVG } = mreq('mathjax-full/js/output/svg.js');
    const { liteAdaptor } = mreq('mathjax-full/js/adaptors/liteAdaptor.js');
    const { RegisterHTMLHandler } = mreq('mathjax-full/js/handlers/html.js');
    RegisterHTMLHandler(liteAdaptor());
    mreq('mathjax-full/js/input/tex/AllPackages.js');
    const mdoc = mathjax.document('', { InputJax: new TeX({ packages: ['base', 'ams', 'html', 'color'], formatError: (j, err) => { throw err; } }), OutputJax: new SVG({ fontCache: 'none' }) });
    const bad = [];
    for (const t of texSeen) { try { mdoc.convert(t, { display: true }); } catch (e) { bad.push(t.slice(0, 70) + ' -> ' + e.message); } }
    ok(!bad.length, `all ${texSeen.size} TeX strings typeset with MathJax 3.2.2 (undefined macros are errors)` + (bad.length ? ':\n       ' + bad.join('\n       ') : ''));
  }
  const typesetSeen = h.figures.length && w.MathJax;
  ok(root.querySelectorAll('mjx-container').length > 20, `sci-math typeset ${root.querySelectorAll('mjx-container').length} boxes in the fragment (mock MathJax)`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
