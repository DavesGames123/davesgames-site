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
export const PUZZLES = {
  A1: {"id":"A1","kind":"gurth","puzzle":"010500000006070183000000640000200010800406002090008000064000000729030400000005090","solution":"318564729456972183972183645645297318831456972297318564564729831729831456183645297","sigma":[9,8,7,6,5,4,3,2,1],"fixed":5,"centre":40,"steps":[{"text":"The clues, coloured by the pair of the digit. σ pairs 1 with 9, 2 with 8, 3 with 7, 4 with 6 and fixes 5. The 26 clues are half-turn symmetric under σ, and the centre is blank.","tex":"\\sigma=\\class{m1}{(1\\,9)}\\class{m2}{(2\\,8)}\\class{m4}{(3\\,7)}\\class{m6}{(4\\,6)}\\,\\class{m5}{(5)}","hl":[]},{"text":"One mirror pair of clues: r2c5 holds 7, so its half-turn partner r8c5 holds 3, the partner of 7 in σ. The same holds for every clue.","tex":"P(\\rho c)=\\sigma(P(c)),\\qquad P(2,5)=7\\ \\Rightarrow\\ P(8,5)=\\sigma(7)=3","hl":[{"k":"m6","label":"one mirror pair of clues","cells":[13,67]}]},{"text":"Box 5: the digit 5 is the only digit σ fixes, so it sits in the centre. Its cell c in box 5 and ρ(c) both hold 5 and both lie in box 5, so ρ(c) = c.","tex":"\\sigma(5)=5\\ \\Rightarrow\\ \\rho(c)=c\\ \\Rightarrow\\ \\class{m5}{x(5,5)=5}","hl":[{"k":"m5","label":"centre cell r5c5","cells":[40]}],"put":[[40,5]]},{"text":"Mirror rule in use. Each time ordinary logic places a digit, its half-turn partner is filled at once with the σ-partner digit. First case: r2c4 = 9 gives r8c6 = 1. With the centre, singles and the mirror rule fill the other 54 blank cells (27 by singles, 27 by the mirror rule).","tex":"x(\\rho c)=\\sigma(x(c)):\\quad x(2,4)=9\\ \\Rightarrow\\ x(8,6)=\\sigma(9)=1","hl":[{"k":"m6","label":"first mirror pair","cells":[12,68]}],"put":[[12,9],[68,1],[31,9],[49,1],[4,6],[76,4],[2,8],[78,2],[21,1],[59,9],[22,8],[58,2],[38,1],[42,9],[6,7],[74,3],[7,2],[73,8],[8,9],[72,1],[26,5],[54,5],[10,5],[70,5],[18,9],[62,1],[28,4],[52,6],[27,6],[53,4],[48,3],[32,7],[29,5],[51,5],[35,8],[45,2],[9,4],[71,6],[0,3],[80,7],[5,4],[75,6],[14,2],[66,8],[19,7],[61,3],[20,2],[60,8],[23,3],[57,7],[33,3],[47,7],[37,3],[43,7]]}],"chain":[[40,5,"c",-1],[12,9,"s",-1],[68,1,"m",12],[31,9,"s",-1],[49,1,"m",31],[4,6,"s",-1],[76,4,"m",4],[2,8,"s",-1],[78,2,"m",2],[21,1,"s",-1],[59,9,"m",21],[22,8,"s",-1],[58,2,"m",22],[38,1,"s",-1],[42,9,"m",38],[6,7,"s",-1],[74,3,"m",6],[7,2,"s",-1],[73,8,"m",7],[8,9,"s",-1],[72,1,"m",8],[26,5,"s",-1],[54,5,"m",26],[10,5,"s",-1],[70,5,"m",10],[18,9,"s",-1],[62,1,"m",18],[28,4,"s",-1],[52,6,"m",28],[27,6,"s",-1],[53,4,"m",27],[48,3,"s",-1],[32,7,"m",48],[29,5,"s",-1],[51,5,"m",29],[35,8,"s",-1],[45,2,"m",35],[9,4,"s",-1],[71,6,"m",9],[0,3,"s",-1],[80,7,"m",0],[5,4,"s",-1],[75,6,"m",5],[14,2,"s",-1],[66,8,"m",14],[19,7,"s",-1],[61,3,"m",19],[20,2,"s",-1],[60,8,"m",20],[23,3,"s",-1],[57,7,"m",23],[33,3,"s",-1],[47,7,"m",33],[37,3,"s",-1],[43,7,"m",37]],"stats":{"seed":111,"stallEmptiesNoCentre":37,"emptiesWithCentreAndMirror":0}},
  A2: {"id":"A2","kind":"gurth","puzzle":"007008000400000005109500000080906200001000800002304010000007408700000009000100500","solution":"257438691438691725169572384384916257691725843572384916916257438725843169843169572","sigma":[8,2,6,9,7,3,5,1,4],"fixed":2,"centre":40,"steps":[{"text":"The clues, coloured by the pair of the digit. σ pairs 1 with 8, 3 with 6, 4 with 9, 5 with 7 and fixes 2. The 24 clues are half-turn symmetric under σ, and the centre is blank.","tex":"\\sigma=\\class{m1}{(1\\,8)}\\class{m2}{(3\\,6)}\\class{m4}{(4\\,9)}\\class{m6}{(5\\,7)}\\,\\class{m5}{(2)}","hl":[]},{"text":"One mirror pair of clues: r2c9 holds 5, so its half-turn partner r8c1 holds 7, the partner of 5 in σ. The same holds for every clue.","tex":"P(\\rho c)=\\sigma(P(c)),\\qquad P(2,9)=5\\ \\Rightarrow\\ P(8,1)=\\sigma(5)=7","hl":[{"k":"m6","label":"one mirror pair of clues","cells":[17,63]}]},{"text":"Box 5: the digit 2 is the only digit σ fixes, so it sits in the centre. Its cell c in box 5 and ρ(c) both hold 2 and both lie in box 5, so ρ(c) = c.","tex":"\\sigma(2)=2\\ \\Rightarrow\\ \\rho(c)=c\\ \\Rightarrow\\ \\class{m5}{x(5,5)=2}","hl":[{"k":"m5","label":"centre cell r5c5","cells":[40]}],"put":[[40,2]]},{"text":"Mirror rule in use. Each time ordinary logic places a digit, its half-turn partner is filled at once with the σ-partner digit. First case: r5c4 = 7 gives r5c6 = 5. With the centre, singles and the mirror rule fill the other 56 blank cells (28 by singles, 28 by the mirror rule).","tex":"x(\\rho c)=\\sigma(x(c)):\\quad x(5,4)=7\\ \\Rightarrow\\ x(5,6)=\\sigma(7)=5","hl":[{"k":"m6","label":"first mirror pair","cells":[39,41]}],"put":[[39,7],[41,5],[31,1],[49,8],[25,8],[55,1],[11,8],[69,1],[8,1],[72,8],[14,1],[66,8],[46,7],[34,5],[27,3],[53,6],[29,4],[51,9],[35,7],[45,5],[1,5],[79,7],[3,4],[77,9],[26,4],[54,9],[36,6],[44,3],[0,2],[80,2],[37,9],[43,4],[23,2],[57,2],[12,6],[68,3],[10,3],[70,6],[15,7],[65,5],[13,9],[67,4],[4,3],[76,6],[6,6],[74,3],[7,9],[73,4],[16,2],[64,2],[19,6],[61,3],[22,7],[58,5],[24,3],[56,6]]}],"chain":[[40,2,"c",-1],[39,7,"s",-1],[41,5,"m",39],[31,1,"s",-1],[49,8,"m",31],[25,8,"s",-1],[55,1,"m",25],[11,8,"s",-1],[69,1,"m",11],[8,1,"s",-1],[72,8,"m",8],[14,1,"s",-1],[66,8,"m",14],[46,7,"s",-1],[34,5,"m",46],[27,3,"s",-1],[53,6,"m",27],[29,4,"s",-1],[51,9,"m",29],[35,7,"s",-1],[45,5,"m",35],[1,5,"s",-1],[79,7,"m",1],[3,4,"s",-1],[77,9,"m",3],[26,4,"s",-1],[54,9,"m",26],[36,6,"s",-1],[44,3,"m",36],[0,2,"s",-1],[80,2,"m",0],[37,9,"s",-1],[43,4,"m",37],[23,2,"s",-1],[57,2,"m",23],[12,6,"s",-1],[68,3,"m",12],[10,3,"s",-1],[70,6,"m",10],[15,7,"s",-1],[65,5,"m",15],[13,9,"s",-1],[67,4,"m",13],[4,3,"s",-1],[76,6,"m",4],[6,6,"s",-1],[74,3,"m",6],[7,9,"s",-1],[73,4,"m",7],[16,2,"s",-1],[64,2,"m",16],[19,6,"s",-1],[61,3,"m",19],[22,7,"s",-1],[58,5,"m",22],[24,3,"s",-1],[56,6,"m",24]],"stats":{"seed":216,"stallEmptiesNoCentre":21,"emptiesWithCentreAndMirror":0}},
  B1: {"id":"B1","kind":"ring","puzzle":"410300079370000026006407500007000905509000200003000710001795300750030098930100057","solution":"415362879378519426296487531167243985549871263823956714681795342752634198934128657","target":22,"value":8,"I":null,"sets":{"plus":[20,21,22,23,24,29,33,38,42,47,51,56,57,58,59,60],"minus":[0,1,7,8,9,10,16,17,63,64,70,71,72,73,79,80]},"steps":[{"text":"The ring R (green) is the 5 by 5 square around the centre without box 5. The corners K (orange) are the four 2 by 2 corner blocks. Phistomefel: R and K hold the same digits in every solved grid.","tex":"\\class{m3}{\\mathcal{R}}\\equiv\\class{m2}{\\mathcal{K}}","hl":[{"k":"m3","label":"ring R, 16 cells","cells":[20,21,22,23,24,29,33,38,42,47,51,56,57,58,59,60]},{"k":"m2","label":"corners K, 16 cells","cells":[0,1,7,8,9,10,16,17,63,64,70,71,72,73,79,80]}]},{"text":"All 16 corner cells are clues. Their digits, sorted, are 1 2 3 3 4 5 5 6 7 7 7 7 8 9 9 9.","tex":"\\class{m2}{\\mathcal{K}}=\\{1,2,3,3,4,5,5,6,7,7,7,7,8,9,9,9\\}","hl":[{"k":"m2","label":"corners K, 16 clues","cells":[0,1,7,8,9,10,16,17,63,64,70,71,72,73,79,80]}]},{"text":"The ring has 15 clues and one blank, r3c5 (yellow). The 15 clue digits, sorted, are 1 2 3 3 4 5 5 6 7 7 7 7 9 9 9.","tex":"\\class{m3}{\\mathcal{R}}\\setminus\\{(3,5)\\}=\\{1,2,3,3,4,5,5,6,7,7,7,7,9,9,9\\}","hl":[{"k":"m3","label":"ring R, 15 clues","cells":[20,21,23,24,29,33,38,42,47,51,56,57,58,59,60]},{"k":"m5","label":"blank ring cell r3c5","cells":[22]}]},{"text":"Because R and K are the same multiset, take the 15 known ring digits away from the corner digits. One digit is left, and it belongs to r3c5.","tex":"\\class{m2}{\\mathcal{K}}\\setminus(\\class{m3}{\\mathcal{R}}\\setminus\\{c\\})=\\{8\\}","hl":[{"k":"m3","label":"ring R, 15 clues","cells":[20,21,23,24,29,33,38,42,47,51,56,57,58,59,60]},{"k":"m2","label":"corners K","cells":[0,1,7,8,9,10,16,17,63,64,70,71,72,73,79,80]},{"k":"m5","label":"blank ring cell r3c5","cells":[22]}]},{"text":"So r3c5 = 8. Singles-only logic was stuck before this; now it finishes the grid.","tex":"\\class{m5}{x(3,5)=8}","hl":[{"k":"m5","label":"deduced cell r3c5","cells":[22]}],"put":[[22,8]]}],"stats":{"seed":6988,"stallEmpties":26,"emptiesWithStep":0}},
  B2: {"id":"B2","kind":"rowcol","puzzle":"500301400024050713100204000300602004041030625700105000400708000200503000075010230","solution":"586371492924856713137294856359682174841937625762145389493728561218563947675419238","target":80,"value":8,"I":[2,5,9],"J":[1,4,6],"sets":{"plus":[10,11,13,15,16,17,37,38,40,42,43,44,73,74,76,78,79,80],"minus":[0,3,5,18,21,23,27,30,32,45,48,50,54,57,59,63,66,68],"cross":[9,12,14,36,39,41,72,75,77]},"steps":[{"text":"Rows 2, 5, 9 and columns 1, 4, 6: three rows against three columns. A (green) is those rows outside those columns, B (orange) is those columns outside those rows. A and B hold the same digits.","tex":"I=\\{2,5,9\\},\\ J=\\{1,4,6\\}:\\qquad \\class{m3}{A}=I\\times J^{c}\\ \\equiv\\ \\class{m2}{B}=I^{c}\\times J","hl":[{"k":"m3","label":"A = I × Jᶜ, 18 cells","cells":[10,11,13,15,16,17,37,38,40,42,43,44,73,74,76,78,79,80]},{"k":"m2","label":"B = Iᶜ × J, 18 cells","cells":[0,3,5,18,21,23,27,30,32,45,48,50,54,57,59,63,66,68]}]},{"text":"The three rows together are A plus the crossing T (violet, 9 cells). Each digit appears 3 times in three rows.","tex":"\\biguplus_{i\\in I}\\class{m1}{R_i}=\\class{m3}{A}\\sqcup\\class{m6}{T}\\ \\Rightarrow\\ 3=\\mu_{\\class{m3}{A}}(d)+\\mu_{\\class{m6}{T}}(d)","hl":[{"k":"m3","label":"A","cells":[10,11,13,15,16,17,37,38,40,42,43,44,73,74,76,78,79,80]},{"k":"m6","label":"T = I × J, 9 cells","cells":[9,12,14,36,39,41,72,75,77]}]},{"text":"The three columns together are B plus the same T. Each digit appears 3 times in three columns.","tex":"\\biguplus_{j\\in J}\\class{m4}{C_j}=\\class{m2}{B}\\sqcup\\class{m6}{T}\\ \\Rightarrow\\ 3=\\mu_{\\class{m2}{B}}(d)+\\mu_{\\class{m6}{T}}(d)","hl":[{"k":"m2","label":"B","cells":[0,3,5,18,21,23,27,30,32,45,48,50,54,57,59,63,66,68]},{"k":"m6","label":"T","cells":[9,12,14,36,39,41,72,75,77]}]},{"text":"Subtract: T drops out. A and B hold every digit equally often.","tex":"\\mu_{\\class{m3}{A}}(d)=3-\\mu_{\\class{m6}{T}}(d)=\\mu_{\\class{m2}{B}}(d)\\quad\\text{for all }d","hl":[{"k":"m3","label":"A","cells":[10,11,13,15,16,17,37,38,40,42,43,44,73,74,76,78,79,80]},{"k":"m2","label":"B","cells":[0,3,5,18,21,23,27,30,32,45,48,50,54,57,59,63,66,68]}]},{"text":"All 18 cells of B are clues. Their digits, sorted, are 1 1 1 2 2 2 3 3 3 4 4 5 5 5 6 7 7 8.","tex":"\\class{m2}{B}=\\{1,1,1,2,2,2,3,3,3,4,4,5,5,5,6,7,7,8\\}","hl":[{"k":"m2","label":"B, 18 clues","cells":[0,3,5,18,21,23,27,30,32,45,48,50,54,57,59,63,66,68]}]},{"text":"A has 17 clues and one blank, r9c9 (yellow). Take the 17 known digits of A away from B. One digit is left.","tex":"\\class{m2}{B}\\setminus(\\class{m3}{A}\\setminus\\{(9,9)\\})=\\{8\\}","hl":[{"k":"m3","label":"A, 17 clues","cells":[10,11,13,15,16,17,37,38,40,42,43,44,73,74,76,78,79]},{"k":"m2","label":"B","cells":[0,3,5,18,21,23,27,30,32,45,48,50,54,57,59,63,66,68]},{"k":"m5","label":"blank cell r9c9","cells":[80]}]},{"text":"So r9c9 = 8. Singles-only logic was stuck before this; now it finishes the grid.","tex":"\\class{m5}{x(9,9)=8}","hl":[{"k":"m5","label":"deduced cell r9c9","cells":[80]}],"put":[[80,8]]}],"stats":{"seed":153510,"stallEmpties":29,"emptiesWithStep":0}},
  B3: {"id":"B3","kind":"gurth","puzzle":"050000700000910003004008900076090002400000001900020870002600100500042000007000030","solution":"159234768768915423234768915876591342423876591915423876342687159591342687687159234","sigma":[4,9,5,1,3,8,7,6,2],"fixed":7,"centre":40,"steps":[{"text":"The clues, coloured by the pair of the digit. σ pairs 1 with 4, 2 with 9, 3 with 5, 6 with 8 and fixes 7. The 26 clues are half-turn symmetric under σ, and the centre is blank.","tex":"\\sigma=\\class{m1}{(1\\,4)}\\class{m2}{(2\\,9)}\\class{m4}{(3\\,5)}\\class{m6}{(6\\,8)}\\,\\class{m5}{(7)}","hl":[]},{"text":"One mirror pair of clues: r2c5 holds 1, so its half-turn partner r8c5 holds 4, the partner of 1 in σ. The same holds for every clue.","tex":"P(\\rho c)=\\sigma(P(c)),\\qquad P(2,5)=1\\ \\Rightarrow\\ P(8,5)=\\sigma(1)=4","hl":[{"k":"m6","label":"one mirror pair of clues","cells":[13,67]}]},{"text":"Box 5: the digit 7 is the only digit σ fixes, so it sits in the centre. Its cell c in box 5 and ρ(c) both hold 7 and both lie in box 5, so ρ(c) = c.","tex":"\\sigma(7)=7\\ \\Rightarrow\\ \\rho(c)=c\\ \\Rightarrow\\ \\class{m5}{x(5,5)=7}","hl":[{"k":"m5","label":"centre cell r5c5","cells":[40]}],"put":[[40,7]]},{"text":"With the centre known, plain singles (no symmetry) solve the remaining 54 cells. Without the centre they stall with 29 cells empty.","tex":"x(5,5)=7\\ \\Longrightarrow\\ \\text{singles reach the full grid}","hl":[],"put":[[11,8],[69,6],[2,9],[37,2],[10,6],[39,8],[27,8],[54,3],[65,1],[72,6],[43,9],[70,8],[64,9],[71,7],[66,3],[8,8],[41,6],[53,6],[26,5],[14,5],[9,7],[21,7],[59,7],[62,9],[80,4],[61,5],[34,4],[16,2],[15,4],[58,8],[55,4],[73,8],[76,5],[75,1],[30,5],[33,3],[32,1],[42,5],[38,3],[46,1],[19,3],[22,6],[4,3],[5,4],[3,2],[0,1],[7,6],[18,2],[25,1],[47,5],[48,4],[50,3],[77,9],[78,2]]}],"stats":{"seed":302,"stallEmpties":29,"emptiesWithCentre":0}}
};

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
