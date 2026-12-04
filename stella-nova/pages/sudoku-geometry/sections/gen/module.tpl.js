// ============================================================================
//  SUDOKU GEOMETRY  ·  sections/gurth-puzzles.js
// ----------------------------------------------------------------------------
//  Five worked puzzles for the Sudoku geometry page. Each is a <section> of
//  sections/gurth-puzzles.html (an HTML fragment) with a grid, a stepper,
//  the TeX statement and the proof.
//
//    A1, A2   Gurth's symmetry theorem: a half-turn symmetric puzzle and the
//             digit involution sigma; the centre is forced to the one digit
//             sigma fixes, and the mirror rule then fills pairs of cells.
//    B1       Phistomefel ring: ring R = corners K gives the one blank ring cell.
//    B2       Rows against columns: A = I x J^c equals B = I^c x J as multisets.
//    B3       Gurth again, as a step by step deduction.
//
//  Every puzzle has one solution and, as the tests check, a singles-only
//  solver (naked and hidden singles) is stuck on it until the cell(s) the
//  geometric step gives are filled.
//
//  USE   inject the fragment, then  mount(rootEl)
//    mount(rootEl) finds every <section data-puzzle> in rootEl, draws the
//    grids (grid.js), wires the Previous and Next buttons, and typesets the
//    TeX through lib/sci-math.js when a section nears the screen (at once
//    when IntersectionObserver or sci-math.js is missing).
//    Returns { sections, figures, ready }; ready resolves when the first
//    typeset pass is done.
//
//  GREP MAP
//    grep -n 'export const PUZZLES'   the data (puzzle, solution, sigma, steps)
//    grep -n 'export function mount'  the entry point
//    grep -n 'function figure'        one grid with its stepper
// ============================================================================
import { GridView, COL } from '../grid.js';

// PUZZLES.<id>:  id, kind ('gurth' | 'ring' | 'rowcol'), puzzle and solution
// (81 digits, row by row, 0 = blank), steps, stats.
//   gurth:  sigma (sigma[d-1] = partner of d), fixed, centre (cell 40);
//           A1 and A2 also hold chain = [cell, digit, 's' single | 'm' mirror | 'c' centre, source].
//   ring, rowcol:  target (the blank cell the identity fills), value, sets.
//   step:   { text, tex, hl: [{ k: colour key, label, cells }], put: [[cell, digit]] }
export const PUZZLES = /*DATA*/;

export const PAIR_KEYS = ['m1', 'm2', 'm4', 'm6'];   // colours of the four pairs
export const FIXED_KEY = 'm5';                        // colour of the fixed digit

// sigma array -> { fixed, pairs: [[a, b], ...] }, pairs ordered by smaller digit
export function pairsOf(sigma) {
  const pairs = []; let fixed = 0;
  for (let d = 1; d <= 9; d++) {
    const e = sigma[d - 1];
    if (e === d) fixed = d; else if (e > d) pairs.push([d, e]);
  }
  return { fixed, pairs };
}
// digit colour key for a sigma
export function keyOfDigit(sigma, d) {
  const { fixed, pairs } = pairsOf(sigma);
  if (d === fixed) return FIXED_KEY;
  const k = pairs.findIndex(p => p[0] === d || p[1] === d);
  return PAIR_KEYS[k];
}
const hexToRgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
// the fill of a highlighted set; the legend swatch uses the same string
export const fillOf = k => hexToRgba(COL[k], k === 'm5' ? 0.42 : 0.30);

const SCI = import('../../../lib/sci-math.js').catch(() => null);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

function figure(sec, active) {
  const id = sec.dataset.puzzle, D = PUZZLES[id];
  const $ = s => sec.querySelector(s);
  const cv = $('.gp-cv'), prev = $('.gp-prev'), next = $('.gp-next'), text = $('.gp-text'), count = $('.gp-count');
  const stepTex = $('.gp-steptex'), legPairs = $('.gp-pairs'), legSets = $('.gp-sets');
  const given = [...D.puzzle].map(Number), sol = [...D.solution].map(Number);
  const isG = D.kind === 'gurth', last = D.steps.length - 1;
  let k = 0;
  const hasRO = typeof ResizeObserver !== 'undefined';
  const view = hasRO ? new GridView(cv) : { spec: null, set(s) { this.spec = s; } };

  if (isG && legPairs) {
    const { fixed, pairs } = pairsOf(D.sigma);
    legPairs.replaceChildren();
    pairs.forEach((p, n) => {
      const li = el('li', 'gp-pair'); li.dataset.a = p[0]; li.dataset.b = p[1]; li.dataset.key = PAIR_KEYS[n]; li.dataset.col = COL[PAIR_KEYS[n]];
      const sw = el('span', 'gp-sw'); sw.style.background = COL[PAIR_KEYS[n]];
      li.append(sw, el('span', 'gp-pair-t', `${p[0]} ↔ ${p[1]}`));
      legPairs.append(li);
    });
    const li = el('li', 'gp-pair gp-fixed'); li.dataset.a = fixed; li.dataset.b = fixed; li.dataset.key = FIXED_KEY; li.dataset.col = COL[FIXED_KEY];
    const sw = el('span', 'gp-sw'); sw.style.background = COL[FIXED_KEY];
    li.append(sw, el('span', 'gp-pair-t', `${fixed} fixed`));
    legPairs.append(li);
  }
  const fill = (sel, v) => { const n = $(sel); if (n) n.textContent = v; };
  const st = D.stats;
  if (isG) {
    fill('.gp-d-centre', `r5c5 = ${D.fixed}, the one digit sigma fixes`);
    fill('.gp-d-clues', `${given.filter(Boolean).length} clues, ${81 - given.filter(Boolean).length} blanks`);
    if (D.chain) fill('.gp-d-mirror', `With the centre filled, singles and the mirror rule fill the other ${D.chain.length - 1} blanks. Without the centre they stall with ${st.stallEmptiesNoCentre} cells empty.`);
    else fill('.gp-d-mirror', `With the centre filled, plain singles solve the rest. Without it a singles-only solver stalls with ${st.stallEmpties} cells empty.`);
  } else {
    fill('.gp-d-after', `A singles-only solver stalls on this puzzle with ${st.stallEmpties} cells empty. Fill ${'r' + (Math.floor(D.target / 9) + 1) + 'c' + (D.target % 9 + 1)} = ${D.value} and it reaches ${st.emptiesWithStep} empty.`);
  }

  const tx = (node, tex, inline) => {
    if (!node) return Promise.resolve();
    if (!active.on) { node.dataset.tex = tex; return Promise.resolve(); }
    return SCI.then(m => (m ? m.typeset(node, tex, { display: !inline }) : (node.dataset.tex = tex)));
  };

  function render() {
    const S = D.steps[k], put = new Map();
    for (let j = 0; j <= k; j++) for (const [c, d] of D.steps[j].put || []) put.set(c, d);
    const digits = given.slice(), ink = new Array(81).fill(null), fl = new Array(81).fill(null), mark = new Array(81).fill(0), hl = [];
    for (const [c, d] of put) digits[c] = d;
    for (let c = 0; c < 81; c++) {
      if (!digits[c]) continue;
      if (isG) ink[c] = COL[keyOfDigit(D.sigma, digits[c])];
      else if (put.has(c)) ink[c] = COL.m5;
    }
    for (const h of S.hl) for (const c of h.cells) { fl[c] = fillOf(h.k); if (h.k === 'm5') mark[c] = 2; hl.push(`${c}:${h.k}`); }
    if (isG && put.has(D.centre)) mark[D.centre] = 2;   // the forced centre stays ringed
    view.set({ digits, given: given.map(Boolean), ink, fill: fl, mark });
    cv.dataset.hl = hl.join(',');
    cv.dataset.step = k;
    cv.setAttribute('aria-label', `Sudoku grid, ${id}, step ${k + 1} of ${last + 1}`);
    text.textContent = S.text;
    if (count) count.textContent = `Step ${k + 1} of ${last + 1}`;
    prev.disabled = k === 0; next.disabled = k === last;
    legSets.replaceChildren();
    for (const h of S.hl) {
      const li = el('li', 'gp-set'); li.dataset.key = h.k; li.dataset.col = fillOf(h.k);
      const sw = el('span', 'gp-sw'); sw.style.background = fillOf(h.k); sw.style.borderColor = COL[h.k];
      li.append(sw, el('span', 'gp-set-t', h.label));
      legSets.append(li);
    }
    return tx(stepTex, S.tex);
  }
  prev.addEventListener('click', () => { if (k > 0) { k--; render(); } });
  next.addEventListener('click', () => { if (k < last) { k++; render(); } });
  cv.setAttribute('role', 'img');
  render();
  return { id, data: D, view, canvas: cv, section: sec, get step() { return k; }, render, solution: sol };
}

export function mount(rootEl) {
  const sections = [...rootEl.querySelectorAll('section[data-puzzle]')].filter(s => PUZZLES[s.dataset.puzzle]);
  const flags = new Map(sections.map(s => [s, { on: false }]));
  const figures = sections.map(s => figure(s, flags.get(s)));
  const pending = [];
  const activate = async sec => {
    const f = flags.get(sec); if (f.on) return;
    f.on = true;
    const m = await SCI;
    if (!m) return;
    // the step TeX was stored in data-tex while the section was off screen
    await m.typesetAll(sec);
  };
  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); activate(e.target); } }, { rootMargin: '600px 0px' });
    sections.forEach(s => io.observe(s));
  } else sections.forEach(s => pending.push(activate(s)));
  return { sections, figures, ready: Promise.all(pending), activate };
}
