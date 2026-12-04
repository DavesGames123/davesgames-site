// Generator for sections/gurth-puzzles.js and .html. Run from anywhere (paths come from import.meta.url):
//   node build.mjs    (writes data.json next to this file; uses engine.js and gen.mjs)
//   node mkhtml.mjs   (reads data.json and module.tpl.js; writes ../gurth-puzzles.html and ../gurth-puzzles.js)
// No node_modules needed (node built-ins only).
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const HERE = fileURLToPath(new URL('.', import.meta.url));
const P = JSON.parse(fs.readFileSync(HERE + 'data.json'));
const SD = HERE + '../';
const PC = ['m1', 'm2', 'm4', 'm6'];
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const tex = (t, cls = 'gp-tex') => `<div class="${cls}" data-tex="${esc(t)}"></div>`;
const cyc = s => { const pairs = []; let fixed = 0; for (let d = 1; d <= 9; d++) { const e = s[d - 1]; if (e === d) fixed = d; else if (e > d) pairs.push([d, e]); } return { pairs, fixed, tex: pairs.map((p, k) => `\\class{${PC[k]}}{(${p[0]}\\,${p[1]})}`).join('') + `\\,\\class{m5}{(${fixed})}` }; };
const fig = (id, label, extraLegend) => `
  <figure class="gp-fig">
    <div class="gp-board"><canvas class="gp-cv" aria-label="${label}"></canvas></div>
    <div class="gp-side">${extraLegend ? `
      <ul class="gp-legend gp-pairs" aria-label="Digit pairs of sigma, same colours as the digits in the grid"></ul>` : ''}
      <div class="gp-ctrl" role="group" aria-label="Steps">
        <button type="button" class="gp-btn gp-prev">Previous</button>
        <span class="gp-count"></span>
        <button type="button" class="gp-btn gp-next">Next</button>
      </div>
      <p class="gp-text" aria-live="polite"></p>
      <div class="gp-tex gp-steptex"></div>
      <ul class="gp-legend gp-sets" aria-label="Highlighted cells in this step"></ul>
    </div>
  </figure>`;
const gurthStatement = (c, n) => [
  tex(`\\textbf{Gurth.}\\quad P(\\rho c)=\\sigma(P(c))\\ \\text{for all clues, one solution }x\\ \\Longrightarrow\\ x(\\rho c)=\\sigma(x(c))\\ \\text{for every cell },\\qquad \\rho(r,c)=(10-r,10-c)`),
  tex(`\\text{Here }\\sigma=${c.tex},\\qquad \\sigma^{2}=\\mathrm{id},\\qquad \\text{so}\\quad x(5,5)=${c.fixed}`)].join('\n  ');
const gurthProof = c => `<div class="gp-proof">
    <p><i>Proof.</i> Put <i>y</i>(<i>c</i>) = σ<sup>−1</sup>(<i>x</i>(ρ(<i>c</i>))). The half turn ρ maps houses to houses and σ<sup>−1</sup> is a bijection of the digits, so <i>y</i> is a solved grid.</p>
    ${tex('y(c)=\\sigma^{-1}\\bigl(x(\\rho(c))\\bigr)=\\sigma^{-1}\\bigl(P(\\rho(c))\\bigr)=\\sigma^{-1}\\bigl(\\sigma(P(c))\\bigr)=P(c)\\quad\\text{on every clue }c')}
    <p>So <i>y</i> solves the puzzle, and uniqueness gives <i>y</i> = <i>x</i>, that is <i>x</i>(ρ(<i>c</i>)) = σ(<i>x</i>(<i>c</i>)). Now let σ(<i>f</i>) = <i>f</i> and let <i>c</i> be the cell of box 5 that holds <i>f</i>. Then ρ(<i>c</i>) is in box 5 and holds σ(<i>f</i>) = <i>f</i>, so it is the same cell:</p>
    ${tex(`x(c)=${c.fixed},\\quad c\\in B_5\\ \\Longrightarrow\\ x(\\rho(c))=\\sigma(${c.fixed})=${c.fixed},\\ \\rho(c)\\in B_5\\ \\Longrightarrow\\ \\rho(c)=c=(5,5)\\qquad\\blacksquare`)}
    <p>A half turn fixes only the centre, so σ can fix only one digit; an involution of nine digits fixes an odd number of them. Hence σ fixes exactly one digit, and the centre holds it.</p>
  </div>`;
function gsec(id, num, head, h2) {
  const D = P[id], c = cyc(D.sigma);
  const n = [...D.puzzle].filter(x => x !== '0').length;
  return `<section class="gp-sec" id="gp-${id.toLowerCase()}" data-puzzle="${id}" data-mathjax-lazy>${h2 ? `
  <h2 class="gp-h2">${h2}</h2>` : ''}
  <h3 class="gp-h3">${head}</h3>
  <p class="gp-p">A puzzle with ${n} clues and one solution. The clues are symmetric under a half turn and the digit involution σ below: a clue <i>d</i> at a cell has the clue σ(<i>d</i>) at the opposite cell. The centre is blank.</p>
  ${gurthStatement(c)}
  ${fig(id, `Half-turn symmetric sudoku puzzle ${id}`, true)}
  <ul class="gp-deduce" aria-label="Deductions">
    <li class="gp-d-clues"></li>
    <li class="gp-d-centre"></li>
    <li class="gp-d-mirror"></li>
  </ul>
  ${gurthProof(c)}
</section>`;
}
const A1 = gsec('A1', 1, 'Gurth example 1: σ fixes 5', 'Gurth’s symmetry theorem: puzzles');
const A2 = gsec('A2', 2, 'Gurth example 2: σ fixes 2', null);
const B3 = (() => {
  const D = P.B3, c = cyc(D.sigma);
  const n = [...D.puzzle].filter(x => x !== '0').length;
  return `<section class="gp-sec" id="gp-b3" data-puzzle="B3" data-mathjax-lazy>
  <h3 class="gp-h3">Geometry puzzle 3: Gurth’s theorem as the key step</h3>
  <p class="gp-p">${n} clues, one solution, symmetric under the half turn and σ. A singles-only solver (naked and hidden singles) stalls at once. Step through the theorem, then watch singles finish the grid.</p>
  ${gurthStatement(c)}
  ${fig('B3', 'Half-turn symmetric sudoku puzzle B3', true)}
  <p class="gp-p gp-after"><span class="gp-d-mirror"></span></p>
  ${gurthProof(c)}
</section>`;
})();
const B1 = (() => {
  const D = P.B1, n = [...D.puzzle].filter(x => x !== '0').length;
  return `<section class="gp-sec" id="gp-b1" data-puzzle="B1" data-mathjax-lazy>
  <h2 class="gp-h2">Geometry as the key step: puzzles</h2>
  <h3 class="gp-h3">Geometry puzzle 1: the Phistomefel ring</h3>
  <p class="gp-p">${n} clues, one solution. All 16 corner cells and 15 of the 16 ring cells are clues. A singles-only solver gets stuck; the ring identity gives the last ring cell.</p>
  ${tex('\\textbf{Phistomefel.}\\quad \\class{m3}{\\mathcal{R}}=[3,7]^{2}\\setminus[4,6]^{2}\\ \\equiv\\ \\class{m2}{\\mathcal{K}}=\\{1,2,8,9\\}^{2}\\quad\\text{in every solved grid}')}
  ${fig('B1', 'Sudoku puzzle B1 with the ring and the corners')}
  <p class="gp-p gp-d-after"></p>
  <div class="gp-proof">
    <p><i>Proof.</i> Let <span class="gp-m6">𝓣</span> = {1, 2, 8, 9} × [3, 7] be where the four outer rows cross the five middle columns.</p>
    ${tex('\\biguplus_{j=3}^{7}C_j=\\class{m3}{\\mathcal{R}}\\sqcup B_5\\sqcup\\class{m6}{\\mathcal{T}},\\qquad \\biguplus_{i\\in\\{1,2,8,9\\}}R_i=\\class{m6}{\\mathcal{T}}\\sqcup\\class{m2}{\\mathcal{K}}')}
    <p>Each house holds every digit once, so for every digit <i>d</i>:</p>
    ${tex('5=\\mu_{\\class{m3}{\\mathcal{R}}}(d)+1+\\mu_{\\class{m6}{\\mathcal{T}}}(d),\\qquad 4=\\mu_{\\class{m6}{\\mathcal{T}}}(d)+\\mu_{\\class{m2}{\\mathcal{K}}}(d)\\ \\Longrightarrow\\ \\mu_{\\class{m3}{\\mathcal{R}}}(d)=\\mu_{\\class{m2}{\\mathcal{K}}}(d)\\qquad\\blacksquare')}
  </div>
</section>`;
})();
const B2 = (() => {
  const D = P.B2, n = [...D.puzzle].filter(x => x !== '0').length;
  return `<section class="gp-sec" id="gp-b2" data-puzzle="B2" data-mathjax-lazy>
  <h3 class="gp-h3">Geometry puzzle 2: three rows against three columns</h3>
  <p class="gp-p">${n} clues, one solution. All 18 cells of <i>B</i> and 17 of the 18 cells of <i>A</i> are clues. A singles-only solver gets stuck; the set equivalence gives the last cell of <i>A</i>.</p>
  ${tex('\\textbf{Rows against columns.}\\quad I=\\{2,5,9\\},\\ J=\\{1,4,6\\}:\\qquad \\class{m3}{A}=I\\times J^{c}\\ \\equiv\\ \\class{m2}{B}=I^{c}\\times J,\\qquad |I|=|J|')}
  ${fig('B2', 'Sudoku puzzle B2 with the sets A, B and T')}
  <p class="gp-p gp-d-after"></p>
  <div class="gp-proof">
    <p><i>Proof.</i> Let <span class="gp-m6"><i>T</i></span> = <i>I</i> × <i>J</i>. The three rows are <i>A</i> and <i>T</i> side by side, and the three columns are <i>B</i> and <i>T</i>:</p>
    ${tex('\\biguplus_{i\\in I}R_i=\\class{m3}{A}\\sqcup\\class{m6}{T},\\qquad \\biguplus_{j\\in J}C_j=\\class{m2}{B}\\sqcup\\class{m6}{T}')}
    <p>Each house holds every digit once, so for every digit <i>d</i>:</p>
    ${tex('3=\\mu_{\\class{m3}{A}}(d)+\\mu_{\\class{m6}{T}}(d),\\qquad 3=\\mu_{\\class{m2}{B}}(d)+\\mu_{\\class{m6}{T}}(d)\\ \\Longrightarrow\\ \\mu_{\\class{m3}{A}}(d)=\\mu_{\\class{m2}{B}}(d)\\qquad\\blacksquare')}
  </div>
</section>`;
})();
const out = `<!-- Sudoku geometry: worked puzzles. Inject into index.html, then call mount(rootEl) from sections/gurth-puzzles.js. Every class is gp- prefixed (sections/gurth-puzzles.css). -->
<div class="gp-root">
${[A1, A2, B1, B2, B3].join('\n\n')}
</div>
`;
fs.writeFileSync(SD + 'gurth-puzzles.html', out);
const data = '{\n' + Object.entries(P).map(([k, v]) => `  ${k}: ${JSON.stringify(v)}`).join(',\n') + '\n}';
fs.writeFileSync(SD + 'gurth-puzzles.js', fs.readFileSync(HERE + 'module.tpl.js', 'utf8').replace('/*DATA*/', () => data));
console.log('written');
