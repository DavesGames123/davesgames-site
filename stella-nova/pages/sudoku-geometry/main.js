// ============================================================================
//  SUDOKU GEOMETRY  ·  main.js — widgets, TeX readouts, saver hook
// ----------------------------------------------------------------------------
//  Four widgets, each a GridView (grid.js) over engine.js data:
//    ringWidget    the ring and the corners, the proof as weight steps, and
//                  shape moves: a random cell move g applied to the weights
//                  (w'(i) = w(M[i])) while the digits stay
//    setWidget     the weighted house builder: tap a margin number for a
//                  row or a column, tap a cell for its box
//    gurthWidget   a half-turn symmetric puzzle, sigma, the centre cell
//    peerWidget    the 20 neighbours of a tapped cell
//  The TeX readouts go through lib/sci-math.js (MathJax SVG).
//  Section groups (sections/*.js, HTML is static in index.html) load lazily:
//  see LAZY at the end of the boot. Each module typesets its own
//  [data-mathjax-lazy] sections, so the boot skips them.
//
//  GREP MAP
//    grep -n 'function lambdaTex'    a weighting as TeX
//    grep -n 'function ringWidget'   widget 1
//    grep -n 'function setWidget'    widget 2
//    grep -n 'function gurthWidget'  widget 3
//    grep -n 'function peerWidget'   widget 4
//    grep -n 'LAZY'                  lazy section modules
//    grep -n 'window.snSaver'        the screensaver hook
// ============================================================================
import * as E from './engine.js';
import { GridView, drawGrid, COL } from './grid.js';
import { typeset } from '../../lib/sci-math.js';

const $ = id => document.getElementById(id);
const seed = (Date.now() & 0xffffff) + 1;
const R = E.rng(seed);

// ---- shared ------------------------------------------------------------------

const HCLS = h => (h < 9 ? 'm1' : h < 18 ? 'm4' : 'm5');
const HTEX = h => `\\class{${HCLS(h)}}{${'RCB'[Math.floor(h / 9)]}_{${(h % 9) + 1}}}`;

// A weighting as TeX: lambda = C_3 + C_4 - R_1 - 2B_5, then s.
export function lambdaTex(lambda) {
  const parts = [];
  for (const h of [...Array(27).keys()].sort((a, b) => (Math.floor(b / 9) === 1) - (Math.floor(a / 9) === 1) || a - b)) {
    const v = lambda[h]; if (!v) continue;
    const coef = Math.abs(v) === 1 ? '' : String(Math.abs(v));
    parts.push((v < 0 ? '-' : parts.length ? '+' : '') + coef + HTEX(h));
  }
  const s = lambda.reduce((a, b) => a + b, 0);
  return parts.length ? `\\lambda=${parts.join('')},\\qquad s=\\textstyle\\sum\\lambda=${s}` : '\\lambda=0';
}

function identityTex(c) {
  const big = c.w.some(v => Math.abs(v) > 1);
  if (big) return `\\sum_{c}w(c)\\,[x(c)=d]=${c.s}\\quad\\text{for all }d`;
  if (!c.plus.length && !c.minus.length) return '';
  if (c.s === 0) return '\\class{m3}{X^{+}}\\equiv\\class{m2}{X^{-}}';
  return c.s > 0 ? `\\class{m3}{X^{+}}\\equiv\\class{m2}{X^{-}}\\uplus ${c.s === 1 ? '' : c.s + '\\cdot '}D`
    : `\\class{m3}{X^{+}}\\uplus ${-c.s === 1 ? '' : -c.s + '\\cdot '}D\\equiv\\class{m2}{X^{-}}`;
}

function listsHtml(c, names = ['X⁺', 'X⁻']) {
  const row = (lab, cls, d) => `<div class="row"><span class="lab ${cls}">${lab} (${d.length})</span><span class="digs ${cls}">${d.join('') || '∅'}</span></div>`;
  return row(names[0], 'm3', c.plus) + row(names[1], 'm2', c.minus) +
    `<div class="row"><span class="${c.holds ? 'ok' : 'bad'}">${c.holds ? `Every digit: μ⁺(d) − μ⁻(d) = ${c.s}. Holds.` : 'Fails on this grid.'}</span></div>`;
}

// house -> index, from its sorted cells
const HKEY = new Map(E.HOUSES.map((cells, h) => [cells.slice().sort((a, b) => a - b).join(','), h]));

// ---- widget 1: the ring ----------------------------------------------------------
function ringWidget() {
  const L = () => new Array(27).fill(0);
  const add = (l, hs, v) => { for (const h of hs) l[h] += v; return l; };
  const s1 = add(L(), [11, 12, 13, 14, 15], 1);
  const s2 = add(s1.slice(), [0, 1, 7, 8], -1);
  const s3 = add(s2.slice(), [22], -1);
  const STEPS = [s3, s1, s2, s3];
  const CAPS = [
    'Green: the ring 𝓡. Orange: the corners 𝓚. Below, both sides sorted. Press New grid as often as you like.',
    'Add the five middle columns: 45 cells with weight +1, and s = 5. Each digit appears five times.',
    'Take away rows 1, 2, 8 and 9. Where they cross the columns (𝓣) the weight falls to 0; the corners go to −1. Now s = 1.',
    'Take away box 5. Only the ring (+1) and the corners (−1) are left, and s = 0. So 𝓡 ≡ 𝓚.',
  ];
  let grid = E.randomGrid(R), step = 0, M = [...Array(81).keys()];
  const view = new GridView($('ringCv'));
  const moved = lam => {
    // lambda'(h') = lambda(h) where h' = { i : M[i] in h }
    const out = new Array(27).fill(0);
    for (let h = 0; h < 27; h++) if (lam[h]) {
      const set = new Set(E.HOUSES[h]), img = [];
      for (let i = 0; i < 81; i++) if (set.has(M[i])) img.push(i);
      out[HKEY.get(img.join(','))] += lam[h];
    }
    return out;
  };
  const render = () => {
    const lam = moved(STEPS[step]), c = E.check(grid, lam);
    const badge = step ? c.w.map(v => (v ? (v > 0 ? '+' : '−') + Math.abs(v) : '')) : null;
    view.set({ digits: grid, w: c.w, badge });
    typeset($('ringTex'), step ? `${lambdaTex(lam)}` : '\\class{m3}{\\mathcal{R}}\\equiv\\class{m2}{\\mathcal{K}}');
    $('ringCap').textContent = CAPS[step] + (M.some((v, i) => v !== i) ? ' The shape has been moved by a cell move g.' : '');
    $('ringLists').innerHTML = listsHtml(c, step === 0 || step === 3 ? (M.some((v, i) => v !== i) ? ['g(𝓡)', 'g(𝓚)'] : ['𝓡', '𝓚']) : ['X⁺', 'X⁻']);
  };
  $('ringStep').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    step = +b.dataset.v;
    for (const x of $('ringStep').children) x.classList.toggle('on', x === b);
    render();
  });
  $('ringNew').onclick = () => { grid = E.randomGrid(R); render(); };
  $('ringMoves').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    M = b.dataset.k === 'reset' ? [...Array(81).keys()] : E.transform(M, b.dataset.k, R);
    render();
  });
  render();
}

// ---- widget 2: the builder ---------------------------------------------------------
function setWidget() {
  let grid = E.randomGrid(R), lam = E.PRESETS[0].lambda.slice(), sign = 1, note = E.PRESETS[0].note;
  const view = new GridView($('setCv'), {
    labels: true,
    onTap(t) {
      const h = t.house != null ? t.house : 18 + E.boxOf(t.cell);
      lam[h] = Math.max(-3, Math.min(3, lam[h] + sign));
      note = 'Your own weighting. The theorem holds for any λ.';
      for (const x of $('setPreset').children) x.classList.remove('on');
      render();
    },
  });
  $('setPreset').innerHTML = E.PRESETS.map((p, k) => `<button data-k="${k}"${k ? '' : ' class="on"'}>${p.name}</button>`).join('');
  $('setPreset').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const p = E.PRESETS[+b.dataset.k];
    lam = p.lambda.slice(); note = p.note;
    for (const x of $('setPreset').children) x.classList.toggle('on', x === b);
    render();
  });
  $('setSign').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    sign = +b.dataset.v;
    for (const x of $('setSign').children) x.classList.toggle('on', x === b);
  });
  $('setNew').onclick = () => { grid = E.randomGrid(R); render(); };
  $('setClear').onclick = () => { lam = new Array(27).fill(0); note = 'Tap a row or column number, or a cell for its box.'; for (const x of $('setPreset').children) x.classList.remove('on'); render(); };
  const fmt = v => (v > 0 ? '+' : '−') + Math.abs(v);
  const render = () => {
    const c = E.check(grid, lam);
    view.set({
      digits: grid, w: c.w, labels: true,
      badge: c.w.map(v => (Math.abs(v) > 1 ? fmt(v) : '')),
      rowLab: [...Array(9)].map((_, k) => lam[k] ? { text: fmt(lam[k]), color: COL.m1 } : null),
      colLab: [...Array(9)].map((_, k) => lam[9 + k] ? { text: fmt(lam[9 + k]), color: COL.m4 } : null),
      boxLab: [...Array(9)].map((_, k) => lam[18 + k] ? { text: `B${k + 1} ${fmt(lam[18 + k])}`, color: COL.m5 } : null),
    });
    const id = identityTex(c);
    typeset($('setTex'), lambdaTex(lam) + (id ? `\\qquad ${id}` : ''));
    $('setCap').textContent = note;
    const pos = new Array(10).fill(0), neg = new Array(10).fill(0);
    for (let i = 0; i < 81; i++) (c.w[i] > 0 ? pos : neg)[grid[i]] += Math.abs(c.w[i]);
    const top = Math.max(1, ...pos, ...neg);
    $('setTally').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(d =>
      `<div title="digit ${d}: +${pos[d]} −${neg[d]}"><div style="display:flex;gap:2px;align-items:flex-end;height:46px;width:100%;justify-content:center"><i style="height:${46 * pos[d] / top}px"></i><i class="neg" style="height:${46 * neg[d] / top}px"></i></div><span>${d}</span></div>`).join('');
    $('setLists').innerHTML = listsHtml(c);
  };
  render();
}

// ---- widget 3: Gurth ----------------------------------------------------------------
const PAIR = [COL.m1, COL.m2, COL.m4, COL.m6], PCLS = ['m1', 'm2', 'm4', 'm6'];
function sigmaParts(sigma) {
  const pairs = [], seen = new Set(); let fixed = 0;
  for (let d = 1; d <= 9; d++) {
    if (seen.has(d)) continue;
    if (sigma[d] === d) { fixed = d; continue; }
    pairs.push([d, sigma[d]]); seen.add(d); seen.add(sigma[d]);
  }
  return { pairs, fixed };
}
function gurthWidget() {
  let P = E.gurthPuzzle(R), step = 0;
  const view = new GridView($('gurthCv'));
  const render = () => {
    const { pairs, fixed } = sigmaParts(P.sigma);
    const colOf = new Array(10).fill(COL.m5);
    pairs.forEach((p, k) => { colOf[p[0]] = PAIR[k]; colOf[p[1]] = PAIR[k]; });
    const digits = step === 2 ? P.solution : P.puzzle.map((d, i) => d || (step === 1 && i === 40 ? fixed : 0));
    const given = P.puzzle.map(Boolean);
    const ink = digits.map(d => (d ? colOf[d] : null));
    const mark = new Array(81).fill(0); if (step >= 1) mark[40] = 2;
    view.set({ digits, given, ink, mark, fill: digits.map((d, i) => (i === 40 && step === 1 && !given[i] ? 'rgba(255,214,102,0.16)' : null)) });
    const cyc = pairs.map((p, k) => `\\class{${PCLS[k]}}{(${p[0]}\\,${p[1]})}`).join('');
    typeset($('gurthTex'), `\\sigma=${cyc}\\,\\class{m5}{(${fixed})}` + (step ? `,\\qquad x(5,5)=${fixed}` : ''));
    const n = P.puzzle.filter(Boolean).length;
    let ok = true; for (let i = 0; i < 81; i++) if (P.solution[80 - i] !== P.sigma[P.solution[i]]) ok = false;
    $('gurthCap').textContent = [
      `${n} clues, one solution (checked by the solver). Each clue’s mirror under the half turn holds its σ-partner: the same colour.`,
      `σ fixes only ${fixed}, so the centre is ${fixed} before any other logic. Every other cell is tied to its mirror: once one is found, so is the other.`,
      `The solution. x(ρ(c)) = σ(x(c)) for all 81 cells: ${ok ? 'holds' : 'fails'}.`,
    ][step];
  };
  $('gurthStep').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    step = +b.dataset.v;
    for (const x of $('gurthStep').children) x.classList.toggle('on', x === b);
    render();
  });
  $('gurthNew').onclick = () => { P = E.gurthPuzzle(R); render(); };
  render();
}

// ---- widget 4: peers ---------------------------------------------------------------
function peerWidget() {
  const grid = E.randomGrid(R);
  let sel = 40;
  const view = new GridView($('peerCv'), { onTap(t) { if (t.cell != null) { sel = t.cell; render(); } } });
  const render = () => {
    const mark = new Array(81).fill(0), fill = new Array(81).fill(null);
    for (const j of E.peers(sel)) { mark[j] = 1; fill[j] = 'rgba(98,196,255,0.16)'; }
    mark[sel] = 2; fill[sel] = 'rgba(255,214,102,0.22)';
    view.set({ digits: grid, mark, fill });
    const r = Math.floor(sel / 9) + 1, c = (sel % 9) + 1, b = E.boxOf(sel) + 1;
    typeset($('peerTex'), `N(r${r}c${c})=(\\class{m1}{R_{${r}}}\\cup\\class{m4}{C_{${c}}}\\cup\\class{m5}{B_{${b}}})\\setminus\\{(${r},${c})\\},\\quad |N|=${E.peers(sel).length}`);
  };
  render();
}

// ---- boot ---------------------------------------------------------------------------
// TeX in [data-mathjax-lazy] sections is typeset by the section module.
for (const el of $('doc').querySelectorAll('[data-tex]'))
  if (!el.closest('[data-mathjax-lazy]')) typeset(el, el.dataset.tex, { display: !('inline' in el.dataset) });
ringWidget();
setWidget();
gurthWidget();
peerWidget();

// ---- lazy section modules ---------------------------------------------------------
// LAZY: [root selector, module]. When a root nears the screen (600 px), import
// the module once and call mount(root). Without IntersectionObserver, mount
// after the first paint.
const LAZY = [
  ['.sid-root', './sections/set-identities.js'],
  ['.ws', './sections/weights-symmetry.js'],
  ['.gp-root', './sections/gurth-puzzles.js'],
];
function lazyMount(sel, mod) {
  const root = document.querySelector(sel);
  if (!root) return;
  let done = false;
  const go = async () => {
    if (done) return; done = true;
    try { (await import(mod)).mount(root); } catch (e) { console.warn('sudoku-geometry: section ' + mod + ' failed', e); }
  };
  if (typeof IntersectionObserver !== 'function') { setTimeout(go, 0); return; }
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: '600px 0px' });
  io.observe(root);
}
for (const [sel, mod] of LAZY) lazyMount(sel, mod);

// ---- screensaver ------------------------------------------------------------------
// Shots: each preset of the builder, the houses added one at a time, and a
// Gurth puzzle that resolves to its solution. A shot lasts 6 to 11 s and
// fades through black. The grid fills the clear band of the shell plate.
let S = null;
const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
function buildShots(r) {
  const shots = E.PRESETS.map((p, k) => ({ kind: 'set', k }));
  shots.push({ kind: 'gurth' }, { kind: 'gurth' });
  return E.shuffle(shots, r);
}
function nextShot(now = performance.now()) {
  const base = S.shots[S.i++ % S.shots.length], shot = Object.assign({}, base);
  shot.t0 = now; shot.dur = 1000 * (6 + 5 * S.calm + S.rng() * 1.5);
  if (shot.kind === 'set') {
    const p = E.PRESETS[shot.k];
    shot.grid = E.randomGrid(S.rng); shot.order = [];
    for (let h = 0; h < 27; h++) if (p.lambda[h]) shot.order.push(h);
    S.label({ title: p.name, sub: p.note, tex: [lambdaTex(p.lambda)], params: [{ name: 'houses', value: String(shot.order.length) }] });
  } else {
    shot.P = E.gurthPuzzle(S.rng);
    const { pairs, fixed } = sigmaParts(shot.P.sigma);
    S.label({ title: 'Gurth’s symmetry theorem', sub: 'Clues symmetric under a half turn and a digit swap σ: the solution is too, and the centre is the fixed digit of σ.',
      tex: [`\\sigma=${pairs.map(p => `(${p[0]}\\,${p[1]})`).join('')}(${fixed}),\\quad x(\\rho(c))=\\sigma(x(c))`], params: [{ name: 'clues', value: String(shot.P.puzzle.filter(Boolean).length) }] });
  }
  S.shot = shot;
}
function band() {
  const W = innerWidth, H = innerHeight, b = S.band;
  const t = b ? b.t : H * 0.18, bot = b ? b.b : H * 0.18, cw = b && b.w ? Math.min(W, b.w) : W;
  return { x: (W - cw) / 2 + 16, y: t + 8, w: cw - 32, h: Math.max(140, H - t - bot - 16) };
}
function frame(now) {
  if (!S) return;
  S.raf = requestAnimationFrame(frame);
  if (S.bandFn && now - S.bandAt > 300) { S.bandAt = now; const b = S.bandFn(innerHeight); if (b) S.band = b; }
  const c = S.canvas, dpr = Math.min(2, devicePixelRatio || 1), cw = Math.round(innerWidth * dpr), ch = Math.round(innerHeight * dpr);
  if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
  const g = c.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#07080d'; g.fillRect(0, 0, cw, ch);
  const shot = S.shot, el = now - shot.t0, u = el / shot.dur;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (shot.kind === 'set') {
    const n = Math.min(shot.order.length, Math.floor(shot.order.length * ease(u / 0.6) + 0.999));
    const lam = new Array(27).fill(0), p = E.PRESETS[shot.k].lambda;
    for (let k = 0; k < n; k++) lam[shot.order[k]] = p[shot.order[k]];
    const ck = E.check(shot.grid, lam);
    drawGrid(g, band(), { digits: shot.grid, w: ck.w, badge: ck.w.map(v => (Math.abs(v) > 1 ? (v > 0 ? '+' : '−') + Math.abs(v) : '')) });
  } else {
    const k = u < 0.35 ? 0 : u < 0.6 ? 1 : 2, P = shot.P, { pairs, fixed } = sigmaParts(P.sigma);
    const colOf = new Array(10).fill(COL.m5); pairs.forEach((q, j) => { colOf[q[0]] = PAIR[j]; colOf[q[1]] = PAIR[j]; });
    const digits = k === 2 ? P.solution : P.puzzle.map((d, i) => d || (k === 1 && i === 40 ? fixed : 0));
    const mark = new Array(81).fill(0); if (k) mark[40] = 2;
    drawGrid(g, band(), { digits, given: P.puzzle.map(Boolean), ink: digits.map(d => d ? colOf[d] : null), mark });
  }
  const FADE = 600, a = el < FADE ? 1 - el / FADE : el > shot.dur - FADE ? (el - (shot.dur - FADE)) / FADE : 0;
  if (a > 0) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = Math.min(1, a); g.fillStyle = '#07080d'; g.fillRect(0, 0, cw, ch); g.globalAlpha = 1; }
  if (el >= shot.dur) nextShot(now);
}
window.snSaver = {
  enter(o = {}) {
    if (S) this.exit();
    const st = document.createElement('style');
    st.textContent = '.topbar,#doc{display:none!important}html,body{cursor:none;overflow:hidden}#sgSaver{position:fixed;inset:0;width:100vw;height:100vh;display:block;z-index:100;background:#07080d}';
    document.head.append(st);
    const canvas = document.createElement('canvas'); canvas.id = 'sgSaver'; document.body.append(canvas);
    const rr = E.rng((o.seed >>> 0) || seed);
    S = { calm: Math.max(0, Math.min(1, o.calm ?? 0.7)), rng: rr, shots: buildShots(rr), i: 0, canvas, style: st,
      label: typeof o.label === 'function' ? o.label : () => {}, band: null, bandFn: null, bandAt: 0, shot: null };
    import('../../lib/saver-clear.js').then(m => { if (S) S.bandFn = m.plateBand; }).catch(() => {});
    nextShot();
    S.raf = requestAnimationFrame(frame);
    return { canvas, warmupMs: 300 };
  },
  exit() {
    if (!S) return;
    cancelAnimationFrame(S.raf);
    try { S.label(null); } catch (e) { /* the shell is gone */ }
    S.canvas.remove(); S.style.remove(); S = null;
  },
  debug() { return S && S.shot ? { kind: S.shot.kind, k: S.shot.k, dur: Math.round(S.shot.dur), order: S.shots.map(s => s.kind + (s.k ?? '')).join(' ') } : null; },
};
