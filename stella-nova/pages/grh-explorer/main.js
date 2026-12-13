new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document,{childList:true,subtree:true})

{
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const W = s => 'https://en.wikipedia.org/wiki/' + s;
const wl = arr => '<div class="wl">' + arr.map(([t, s]) => `<a href="${W(s)}">${esc(t)}</a>`).join('') + '</div>';

/* ---------- colours for canvases ---------- */
let C = {};
function readColors() { const g = c => getComputedStyle(document.querySelector('.probe .' + c)).color; C = { a: g('pa'), s: g('ps'), i: g('pi'), m: g('pm'), l: g('pl') }; }
readColors();
new MutationObserver(() => { readColors(); redrawStatic(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readColors(); redrawStatic(); });

function fit(cv) { const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1; const w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } const x = cv.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); return [x, r.width, r.height]; }
function rgba(c, a) { const m = c.match(/[\d.]+/g); return m ? `rgba(${m[0]},${m[1]},${m[2]},${a})` : c; }

/* ---------- hero: zeta(1/2+it) traced live ---------- */
const TMAX = 60, path = [];
for (let t = 0; t <= TMAX; t += 0.02) { const v = LF.L(0.5, t, [[1, 0]], 30); path.push([t, v[0], v[1]]); }
const zz = LF.zeros([[1, 0]], TMAX, 0.05);
$('#heroCap').textContent = `ζ(½ + it) for 0 ≤ t ≤ 60, computed live on this page. It passes through 0 at ${zz.length} heights, the first ${zz.slice(0, 3).map(z => z.toFixed(4)).join(', ')}: the nontrivial zeros.`;
const hero = $('#heroCv');
function drawHero(time) {
  const [x, w, h] = fit(hero);
  x.clearRect(0, 0, w, h);
  const sw = Math.min(70, w * .14), cx = sw + (w - sw) * .48, cy = h * .5, sc = Math.min((w - sw) * .17, h * .17);
  const frac = RM ? 1 : (time / 16000) % 1.15, upto = Math.min(path.length - 1, Math.floor(frac * path.length));
  // critical strip on the left: t axis upwards
  const y0 = h - 16, y1 = 16, ty = t => y0 - (y0 - y1) * t / TMAX;
  x.fillStyle = '#132024'; x.fillRect(8, y1, sw - 16, y0 - y1);
  x.strokeStyle = '#ff6a4d'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(sw / 2, y1); x.lineTo(sw / 2, y0); x.stroke();
  x.fillStyle = '#97a8ab'; x.font = '12px IBM Plex Sans, sans-serif'; x.textAlign = 'center';
  x.fillText('Re ½', sw / 2, y0 + 13);
  const tNow = path[upto][0];
  for (const z of zz) { const on = z <= tNow; x.fillStyle = on ? '#ff6a4d' : '#3a4f55'; x.beginPath(); x.arc(sw / 2, ty(z), on ? 4 : 2.5, 0, 7); x.fill(); }
  x.strokeStyle = '#5cc8b8'; x.beginPath(); x.moveTo(10, ty(tNow)); x.lineTo(sw - 10, ty(tNow)); x.stroke();
  // axes of the complex plane
  x.strokeStyle = '#24353a'; x.lineWidth = 1; x.beginPath(); x.moveTo(sw + 10, cy); x.lineTo(w - 4, cy); x.moveTo(cx, 8); x.lineTo(cx, h - 8); x.stroke();
  x.fillStyle = '#97a8ab'; x.textAlign = 'left'; x.fillText('0', cx + 5, cy + 14);
  // path
  x.lineWidth = 1.4; x.strokeStyle = 'rgba(92,200,184,.55)'; x.beginPath();
  for (let i = 0; i <= upto; i++) { const p = path[i], X = cx + p[1] * sc, Y = cy - p[2] * sc; i ? x.lineTo(X, Y) : x.moveTo(X, Y); }
  x.stroke();
  const tail = Math.max(0, upto - 120); x.lineWidth = 2.5; x.strokeStyle = '#e8eeec'; x.beginPath();
  for (let i = tail; i <= upto; i++) { const p = path[i], X = cx + p[1] * sc, Y = cy - p[2] * sc; i > tail ? x.lineTo(X, Y) : x.moveTo(X, Y); }
  x.stroke();
  const p = path[upto]; x.fillStyle = '#ff6a4d'; x.beginPath(); x.arc(cx + p[1] * sc, cy - p[2] * sc, 5, 0, 7); x.fill();
  x.beginPath(); x.arc(cx, cy, 3, 0, 7); x.fill();
  x.fillStyle = '#e8eeec'; x.font = '14px JetBrains Mono, monospace'; x.textAlign = 'right';
  x.fillText('t = ' + p[0].toFixed(2), w - 8, 22);
}

/* ---------- theorems ---------- */
const THM = [
  ['riemannHypothesis', 'The Riemann Hypothesis, as Mathlib states it', 'theorem riemannHypothesis : RiemannHypothesis :=\n  New.zeta_zeros_on_line New.grh', [['Riemann hypothesis', 'Riemann_hypothesis']]],
  ['riemannZeta_eq_zero_re', 'Every nontrivial zero of ζ has real part ½', 'def RiemannZetaZerosOnLine : Prop :=\n  ∀ s : ℂ, riemannZeta s = 0 →\n    (¬∃ n : ℕ, s = -2 * ((n : ℂ) + 1)) →\n    s ≠ 1 → s.re = 1 / 2', [['Trivial zeros', 'Riemann_zeta_function#Riemann_functional_equation']]],
  ['LFunction_ne_zero_of_half_lt_re', 'No Dirichlet L-function vanishes right of ½', 'def DirichletLNonvanishingRightOfHalf : Prop :=\n  ∀ (N : ℕ) [NeZero N] (χ : DirichletCharacter ℂ N) (s : ℂ),\n    1 / 2 < s.re → (χ ≠ 1 ∨ s ≠ 1) →\n    DirichletCharacter.LFunction χ s ≠ 0', [['Generalized Riemann hypothesis', 'Generalized_Riemann_hypothesis']]],
  ['LFunction_eq_zero_re', 'Zeros of L(s, χ) in the strip lie on the line', 'def DirichletLZerosOnLine : Prop :=\n  ∀ (N : ℕ) [NeZero N] (χ : DirichletCharacter ℂ N) (s : ℂ),\n    0 < s.re → s.re < 1 →\n    DirichletCharacter.LFunction χ s = 0 → s.re = 1 / 2', [['Critical strip', 'Riemann_zeta_function#Riemann_functional_equation']]],
  ['LFunction_eq_zero_re_of_isPrimitive', 'The same, for primitive characters', 'def PrimitiveDirichletLZerosOnLine : Prop :=\n  ∀ (N : ℕ) [NeZero N] (χ : DirichletCharacter ℂ N), χ.IsPrimitive →\n    ∀ s : ℂ, 0 < s.re → s.re < 1 →\n    DirichletCharacter.LFunction χ s = 0 → s.re = 1 / 2', [['Primitive character', 'Dirichlet_character#Primitive_characters_and_conductor']]]
];

/* ---------- L-function lab ---------- */
const MODS = [1, 3, 4, 5, 7, 11, 13];
let mod = 4, chiI = 1, chars = LF.characters(4), stripJob = 0;
function chiName(N, j) { if (N === 1) return 'ζ(s): the trivial character mod 1'; if (j === 0) return `χ₀ mod ${N}, principal: L = ζ(s)(1 − ${N}^(−s)), with extra zeros on Re s = 0`; const ch = chars[j], real = ch.every(c => Math.abs(c[1]) < 1e-9); return `χ${j} mod ${N}, ${real ? 'real (quadratic)' : 'complex'}, ${N === 4 || ch[N - 1][0] < 0 ? 'odd' : 'even'}`; }
function buildLab() {
  $('#modBtns').innerHTML = MODS.map(n => `<button data-m="${n}" aria-pressed="${n === mod}">${n}</button>`).join('');
  $('#chiBtns').innerHTML = chars.map((_, j) => `<button data-c="${j}" aria-pressed="${j === chiI}">χ${j}</button>`).join('');
  $('#chiNote').textContent = chiName(mod, chiI);
  computeLab();
}
$('#modBtns').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; mod = +b.dataset.m; chars = LF.characters(mod); chiI = chars.length > 1 ? 1 : 0; buildLab(); });
$('#chiBtns').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; chiI = +b.dataset.c; buildLab(); });
const S0 = -0.5, S1 = 1.5, T1 = 50;
let absData = [], labZeros = [];
function hsl(h, s, l) { const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)); return [f(0) * 255, f(8) * 255, f(4) * 255]; }
function computeLab() {
  const job = ++stripJob, ch = chars[chiI];
  const cv = $('#stripCv'), [x, w, h] = fit(cv), d = devicePixelRatio || 1;
  const cols = Math.min(360, Math.round(w)), rows = 64, img = x.createImageData(cols, rows);
  x.clearRect(0, 0, w, h);
  absData = []; labZeros = [];
  $('#zeroList').textContent = 'Computing zeros…';
  for (let i = 0; i <= 500; i++) { const t = 0.05 + i * (T1 - 0.05) / 500; absData.push([t, LF.abs(LF.L(0.5, t, ch, 30))]); }
  drawAbs();
  let c0 = 0;
  const off = document.createElement('canvas'); off.width = cols; off.height = rows;
  const ox = off.getContext('2d');
  function step() {
    if (job !== stripJob) return;
    const end = Math.min(cols, c0 + (RM ? cols : 24));
    for (let c = c0; c < end; c++) {
      const t = 0.05 + (c + .5) * (T1 - 0.05) / cols;
      for (let r = 0; r < rows; r++) {
        const s = S1 - (r + .5) * (S1 - S0) / rows, v = LF.L(s, t, ch, 18), m = LF.abs(v), ph = Math.atan2(v[1], v[0]);
        const lg = Math.log2(m + 1e-12), band = lg - Math.floor(lg);
        const l = Math.max(0.04, Math.min(0.9, (2 / Math.PI) * Math.atan(Math.sqrt(m)) * (0.72 + 0.28 * band)));
        const [R, G, B] = hsl(((ph * 180 / Math.PI) + 360) % 360, 0.75, l), o = (r * cols + c) * 4;
        img.data[o] = R; img.data[o + 1] = G; img.data[o + 2] = B; img.data[o + 3] = 255;
      }
    }
    c0 = end;
    ox.putImageData(img, 0, 0);
    x.imageSmoothingEnabled = true; x.clearRect(0, 0, w, h); x.drawImage(off, 0, 0, w, h);
    // critical line and strip edges
    const sy = s => (S1 - s) / (S1 - S0) * h;
    x.setLineDash([4, 4]); x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = 1;
    for (const s of [0, 1]) { x.beginPath(); x.moveTo(0, sy(s)); x.lineTo(w, sy(s)); x.stroke(); }
    x.setLineDash([]); x.strokeStyle = 'rgba(255,255,255,.95)'; x.beginPath(); x.moveTo(0, sy(.5)); x.lineTo(w, sy(.5)); x.stroke();
    x.fillStyle = '#fff'; x.font = '12px IBM Plex Sans, sans-serif'; x.textAlign = 'left';
    x.fillText('Re s = 1', 6, sy(1) - 4); x.fillText('Re s = ½', 6, sy(.5) - 4); x.fillText('Re s = 0', 6, sy(0) - 4);
    if (c0 < cols) requestAnimationFrame(step);
    else setTimeout(() => { if (job !== stripJob) return; labZeros = LF.zeros(ch, T1, 0.05); drawAbs(); const n = labZeros.length; $('#zeroList').textContent = n ? `${n} zeros on Re s = ½ with 0 < t < ${T1}: t ≈ ${labZeros.map(z => z.toFixed(4)).join(', ')}` : 'No zeros found below t = 50.'; }, 0);
  }
  requestAnimationFrame(step);
  drawChi(0);
}
function drawAbs() {
  const [x, w, h] = fit($('#absCv')); x.clearRect(0, 0, w, h);
  const mx = Math.max(3, ...absData.map(p => p[1])), px = t => (t - 0.05) / (T1 - 0.05) * w, py = v => h - 18 - (h - 28) * v / mx;
  x.strokeStyle = C.l; x.beginPath(); x.moveTo(0, py(0)); x.lineTo(w, py(0)); x.stroke();
  x.strokeStyle = C.s; x.lineWidth = 1.6; x.beginPath(); absData.forEach((p, i) => i ? x.lineTo(px(p[0]), py(p[1])) : x.moveTo(px(p[0]), py(p[1]))); x.stroke();
  x.fillStyle = C.a; for (const z of labZeros) { x.beginPath(); x.arc(px(z), py(0), 3.5, 0, 7); x.fill(); }
  x.fillStyle = C.m; x.font = '12px IBM Plex Sans, sans-serif'; x.textAlign = 'center';
  for (let t = 10; t < T1; t += 10) x.fillText('t = ' + t, px(t), h - 3);
  x.textAlign = 'left'; x.fillText('|L(½ + it, χ)|', 4, 12);
}
function drawChi(time) {
  const cv = $('#chiCv'); if (!cv) return; const [x, w, h] = fit(cv); x.clearRect(0, 0, w, h);
  const N = mod, ch = chars[chiI], cx = w / 2, cy = h / 2, R = w * .36;
  x.strokeStyle = C.l; x.lineWidth = 1; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.stroke();
  x.beginPath(); x.moveTo(cx - R - 10, cy); x.lineTo(cx + R + 10, cy); x.moveTo(cx, cy - R - 10); x.lineTo(cx, cy + R + 10); x.stroke();
  const units = []; for (let a = 1; a <= Math.max(1, N); a++) if (N === 1 || ch[a % N][0] || ch[a % N][1]) units.push(a);
  const k = RM ? -1 : Math.floor(time / 900) % units.length;
  x.font = '13px JetBrains Mono, monospace'; x.textAlign = 'center';
  units.forEach((a, i) => {
    const v = N === 1 ? [1, 0] : ch[a % N], px = cx + v[0] * R, py = cy - v[1] * R, on = i === k;
    if (on) { x.strokeStyle = C.a; x.lineWidth = 2.5; x.beginPath(); x.moveTo(cx, cy); x.lineTo(px, py); x.stroke(); }
    x.fillStyle = on ? C.a : C.s; x.beginPath(); x.arc(px, py, on ? 7 : 5, 0, 7); x.fill();
    if (on) { x.fillStyle = C.i; x.fillText(`χ(${a})`, cx, cy + R + 28 > h ? h - 4 : cy + R + 26); }
  });
  // label the a values at each point (many a can share one value)
  const groups = {}; units.forEach(a => { const v = N === 1 ? [1, 0] : ch[a % N], key = v.map(z => z.toFixed(3)).join(); (groups[key] = groups[key] || [v, []])[1].push(a); });
  x.fillStyle = C.m; x.font = '12px JetBrains Mono, monospace';
  Object.values(groups).forEach(([v, as]) => x.fillText(as.join(','), cx + v[0] * (R + 22), cy - v[1] * (R + 22) + 4));
}

/* ---------- spine ---------- */
const FLOW_IN = [
  ['A', 'Short forms', 'Data.short_forms', 'src/New/Endgame/ShortAndEnough.lean', 138],
  ['B', 'Enough forms', 'Data.enough_forms', 'src/New/Endgame/ShortAndEnough.lean', 173],
  ['C', 'Integral forms are long', 'Data.integral_forms_long', 'src/New/Endgame/LongForms.lean', 63],
  ['θ', 'Fit twists exist', 'exists_isFitFamily', 'src/New/Selmer/FitTwistsExist.lean', 24],
  ['h(1) ≥ 0', 'Product formula', 'HeightLe.nonneg', 'src/New/Heights/Heights.lean', 65]
];
const FLOW = [
  ['(⋆)', 'The main inequality', 'star_inequality', 'src/New/Main.lean', 121, 1],
  ['x^(8ε−½)', 'One-sided bound on the prime error', 'eventually_primeError_le_rpow', 'src/New/Main.lean', 149],
  ['Landau', "Landau's lemma: no zero right of the bound", 'entireL_ne_zero_of_primeError_le', 'src/New/Endgame/OneSidedCriterion.lean', 28],
  ['GRH', 'L(s, χ) ≠ 0 for Re s > ½', 'New.grh', 'src/New/Main.lean', 174, 1],
  ['RH', 'Functional equation: zeros on the line', 'New.zeta_zeros_on_line', 'src/New/Main.lean', 200]
];
const nodeH = ([b, t, n, p, l, key]) => `<button class="node${key ? ' key' : ''}" data-p="${p}" data-l="${l}"><b>${esc(b)}</b>${esc(t)}<br><code>${esc(n)}</code></button>`;
$('#flow').innerHTML = '<div class="inputs">' + FLOW_IN.map(nodeH).join('') + '</div>' + FLOW.map(f => '<div class="arr"></div>' + nodeH(f)).join('');
$('#flow').addEventListener('click', e => { const b = e.target.closest('.node'); if (b) openPath(b.dataset.p, +b.dataset.l); });

const LETTERS = [
  ['N₀, d', '18480 ∣ N₀; d a prime ≡ N₀/2 − 1 mod N₀ (Parameters)'],
  ['E, f', 'E = K(ζ), K = ℚ(√−d); f = φ(N₀)·#tops infinite places, #tops ≈ x¹¹'],
  ['x, x₁, b', 'scales; the error primeError is bounded above at x'],
  ['m', 'number of theta lifts, in [√x, 2√x]'],
  ['k, r, t', 'ranks of columns and rows; r = k + m − 1 ≈ x⁵; t = 5r'],
  ['a', 'least multiple of N₁ that is at least x·b; the prime sum runs up to a'],
  ['N, g', 'levels: the prime N; g = g₀g₁ ≤ b²²'],
  ['ϑ', 'weight-0 character of U(1), tame, conductor prime to gN'],
  ['row, column', 'rows: good forms on an indefinite U(r); columns: algebraic forms on a definite U(k)']
];
$('#letters').innerHTML = LETTERS.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('');

const RULER = [
  ['m, lifts', .5, 1, '√x to 2√x'],
  ['r, k, ranks', 5, 5.2, 'x⁵ to 3x⁵'],
  ['t = 5r', 5.3, 5.5, '5r'],
  ['rd_E, discriminant', 10, 12, 'x¹⁰ to x¹²'],
  ['#tops', 11, 11.4, 'x¹¹ (log b)^⅕'],
  ['x₁', 13, 13, '≥ x^(10⁶)', 1],
  ['b, g, a, N', 13, 13, 'far beyond', 1]
];
$('#ruler').innerHTML = RULER.map(([n, lo, hi, v, off]) => `<div class="rule"><span>${esc(n)}</span><span class="bar"><i style="left:${off ? 96 : lo / 13 * 96}%;width:${off ? 4 : Math.max(1.2, (hi - lo) / 13 * 96)}%;${off ? 'background:var(--acc)' : ''}"></i></span><span class="v">${esc(v)}</span></div>`).join('') + '<div class="rule"><span></span><span class="v" style="display:flex;justify-content:space-between"><span>x⁰</span><span>x⁶</span><span>x¹²</span><span>→</span></span><span></span></div>';

/* ---------- atlas data ---------- */
const FOLD = {
 'New-Data': ['Parameters and data', 'spine', 'The records of the proof: N₀ with 18480 ∣ N₀, a prime d, the fields K = ℚ(√−d) and E = K(ζ), its infinite places, and the scales x, x₁, b. Admissible data exist at every large x.', 'roots', [['Dirichlet character', 'Dirichlet_character'], ['Cyclotomic field', 'Cyclotomic_field'], ['Quadratic field', 'Quadratic_field'], ['Root discriminant', 'Root_discriminant']]],
 'New-Endgame': ['The endgame', 'spine', 'Theorems A, B and C in final form, the choice of the level prime N in a short window, the prime sum primeError written exactly, and Landau\'s one-sided criterion.', 'strip', [['Von Mangoldt function', 'Von_Mangoldt_function'], ['Dirichlet series', 'Dirichlet_series'], ['Prime number theorem', 'Prime_number_theorem']]],
 'New-Curve': ['CM theta series', 'Theorem A', 'Normal form of theta series at non-split primes: rescaled products of CM theta functions are integral; the Galois action on CM theta functions.', 'torus', [['Complex multiplication', 'Complex_multiplication'], ['Theta function', 'Theta_function'], ['Formal group law', 'Formal_group_law']]],
 'New-Columns': ['Columns', 'Theorem A', 'Algebraic forms on a definite U(k). Scaled Hecke operators repair divisibility at inert primes that pair tops; short columns span.', 'matrix', [['Hecke operator', 'Hecke_operator'], ['Unitary group', 'Unitary_group'], ['Hecke algebra', 'Hecke_algebra']]],
 'New-TwistedHecke': ['Twisted Hecke operators', 'Theorem A', 'A Frobenius-twisted Hecke operator has small elementary divisors. Dimension bounds mod p come from counting flags against a cone volume.', 'roots', [['Smith normal form', 'Smith_normal_form'], ['Frobenius endomorphism', 'Frobenius_endomorphism'], ['Flag', 'Flag_(linear_algebra)']]],
 'New-Core': ['Index bookkeeping', 'Theorem A', 'Lemmas on the index of a submodule, and a crude explicit class-number bound for the standard unimodular hermitian lattice.', 'lattice', [['Index of a subgroup', 'Index_of_a_subgroup'], ['Ideal class group', 'Ideal_class_group']]],
 'New-Seesaw': ['Seesaw', 'Theorem A', 'Seesaw dual pairs: abstract lift laws mod N, Gauss sums, and the different and root discriminant of E between x¹⁰ and x¹².', 'disk', [['Theta correspondence', 'Theta_correspondence'], ['Gauss sum', 'Gauss_sum'], ['Different ideal', 'Different_ideal']]],
 'New-Filling': ['Filling', 'Theorem B', 'Phase sums are sharply dominated by local Bessel kernels. Agreeing characters force shared vectors up a flag for Poincaré series.', 'bessel', [['Bessel function', 'Bessel_function'], ['Poincaré series', 'Poincar%C3%A9_series_(modular_form)'], ['Character theory', 'Character_theory']]],
 'New-RealPlace': ['The real places', 'Theorem B', 'The tower method: pairings of equivariant kernels bounded floor by floor, with invariant measure built as a tower of big cells.', 'disk', [['Haar measure', 'Haar_measure'], ['Bruhat decomposition', 'Bruhat_decomposition'], ['Integral transform', 'Integral_transform']]],
 'New-DiscreteSeries': ['Large Bessel functions', 'Theorem B', 'Near 1 a discrete series coefficient of U(p,q) is an explicit phase times a real factor; Laplace\'s method gives explicitly large Bessel functions.', 'bessel', [['Discrete series', 'Discrete_series_representation'], ["Laplace's method", "Laplace%27s_method"], ['Bessel function', 'Bessel_function']]],
 'New-Heights': ['Heights', 'Theorem C', 'Heights of families indexed by ℓ-adic embeddings, the product formula, and the height of one Gram determinant.', 'lattice', [['Height function', 'Height_function'], ['Gram matrix', 'Gram_matrix'], ['Absolute value (algebra)', 'Absolute_value_(algebra)']]],
 'New-Rows': ['Rows', 'Theorem C', 'Cusp forms on an indefinite U(r). Some jet is no more divisible than predicted; the volume of the chain is a constant times the lift volumes.', 'matrix', [['Automorphic form', 'Automorphic_form'], ['Jet', 'Jet_(mathematics)'], ['Theta function', 'Theta_function']]],
 'New-Exchange': ['Exchange', 'Theorem C', 'Crude rows: integral twisted lifts with bounded conjugates, which complete the family to a basis; exchange of theta kernels with determinants.', 'matrix', [['Determinant', 'Determinant'], ['Gram matrix', 'Gram_matrix'], ['Theta correspondence', 'Theta_correspondence']]],
 'New-Trace': ['Good idempotents', 'Theorem C', 'Bad types have small share in the regular representation of a product of groups GL_r(F_q): at most a multiple of 1/q per factor.', 'matrix', [['Regular representation', 'Regular_representation'], ['Idempotent', 'Idempotent_(ring_theory)'], ['Finite field', 'Finite_field']]],
 'New-GaloisRep': ['Unique labels', 'Theorem C', 'Given an injective lift to forms on a definite group, a Hecke eigensystem has at most one primitive label at a chosen prime.', 'galois', [['Galois module', 'Galois_module'], ['Hecke operator', 'Hecke_operator']]],
 'New-Forms': ['The auxiliary pair', 'Theorem C', 'The finite test datum of the auxiliary pair: sums of translates.', 'disk', [['Theta correspondence', 'Theta_correspondence']]],
 'New-SiegelWeil': ['Vanishing periods', 'Theorem C', 'Non-lifts sharing one Hecke root have zero theta periods: climbing the theta tower, bounded descents vanish.', 'disk', [['Theta correspondence', 'Theta_correspondence'], ['Siegel–Weil formula', 'Siegel%E2%80%93Weil_formula']]],
 'New-Weil': ['Fock vectors', 'Theorem C', 'Explicit degree-uniform decay of Heisenberg matrix coefficients of homogeneous Fock vectors.', 'lattice', [['Fock space', 'Fock_space'], ['Heisenberg group', 'Heisenberg_group']]],
 'New-Selmer': ['Selmer and twists', 'Twists', 'Galois cohomology in degrees ≤ 2 (Shapiro, Hilbert 90, Kummer, Herbrand), Selmer bounds, and fit twists θ, one for each ι : ℂ ≃ ℚ̄_ℓ.', 'galois', [['Selmer group', 'Selmer_group'], ['Galois cohomology', 'Galois_cohomology'], ["Hilbert's Theorem 90", "Hilbert%27s_Theorem_90"]]],
 'New-Patching': ['Patching', 'Twists', 'A deformed trace at one deep auxiliary level bounds the denominator, tying tame inertia to Frobenius.', 'tree', [['Hecke algebra', 'Hecke_algebra'], ['Inertia group', 'Inertia_group']]],
 'New-Lift': ['Crystalline lifts', 'Twists', 'Cokernel bounds and vanishing cup products for Kisin modules; rank-free exponents for crystalline classes at large weights.', 'tree', [['p-adic Hodge theory', 'P-adic_Hodge_theory'], ['Selmer group', 'Selmer_group'], ['Cup product', 'Cup_product']]],
 'Lib-Weil': ['The Weil representation', 'Background', 'Schrödinger and mixed models of the Weil representation, the action of parabolic subgroups, and Bessel and Fourier–Jacobi periods under a theta lift.', 'lattice', [['Weil representation', 'Weil_representation'], ['Oscillator representation', 'Oscillator_representation'], ['Stone–von Neumann theorem', 'Stone%E2%80%93von_Neumann_theorem']]],
 'Lib-Shimura': ['Shimura varieties', 'Background', 'Integral Kuga–Sato models for GU(1, n−1), the congruence relation, complex uniformisation of PEL abelian varieties, and transfer of eigensystems.', 'disk', [['Shimura variety', 'Shimura_variety'], ['Abelian variety', 'Abelian_variety'], ['Hecke operator', 'Hecke_operator']]],
 'Lib-General': ['General lemmas', 'Background', 'Algebra, group theory and analysis that Mathlib lacks: unitary groups over star rings, the Heisenberg representation, a Combinatorial Nullstellensatz with multiplicity.', 'matrix', [['Combinatorial Nullstellensatz', 'Combinatorial_Nullstellensatz'], ['Heisenberg group', 'Heisenberg_group'], ['Unitary group', 'Unitary_group']]],
 'Lib-Adelic': ['Adeles', 'Background', 'Adeles of a number field, congruence levels in unitary groups, reduction theory and adelic Minkowski theorems, local densities in Siegel\'s formula.', 'adele', [['Adele ring', 'Adele_ring'], ['Haar measure', 'Haar_measure'], ["Minkowski's theorem", "Minkowski%27s_theorem"]]],
 'Lib-Cohomology': ['Cohomology', 'Background', 'The Kummer sequence, the projective line formula in Leray–Hirsch form, proper base change, and tilting for perfectoid valuation rings.', 'galois', [['Étale cohomology', '%C3%89tale_cohomology'], ['Kummer theory', 'Kummer_theory'], ['Perfectoid space', 'Perfectoid_space']]],
 'Lib-ClassField': ['Class field theory', 'Background', 'Local and global class field theory: Albert–Brauer–Hasse–Noether, reciprocity, existence and norms, and local Tate duality in degree 1.', 'galois', [['Class field theory', 'Class_field_theory'], ['Artin reciprocity', 'Artin_reciprocity_law'], ['Brauer group', 'Brauer_group']]],
 'Lib-DiscreteSeries': ['Discrete series', 'Background', 'Discrete series of U(p,q): isotropic flags, the big Bruhat cell, Haar measure, characters on the compact Cartan, the formal degree, local theta correspondence.', 'disk', [['Discrete series', 'Discrete_series_representation'], ['Harish-Chandra character', 'Harish-Chandra_character'], ['Formal degree', 'Formal_degree']]],
 'Lib-PadicHodge': ['p-adic Hodge theory', 'Background', 'Crystalline and potentially crystalline representations, Hodge–Tate weights, Kisin lattices, and Dwork\'s trick as an integral crystalline comparison.', 'tree', [['p-adic Hodge theory', 'P-adic_Hodge_theory'], ['Crystalline cohomology', 'Crystalline_cohomology'], ['Witt vector', 'Witt_vector']]],
 'Lib-GaloisRep': ['Galois representations', 'Background', 'Galois representations of eigenforms on definite unitary groups: cyclic base change of prime degree, weight congruences, limits of eigensystems.', 'galois', [['Galois module', 'Galois_module'], ['Langlands program', 'Langlands_program'], ['Base change', 'Base_change_lifting']]],
 'Lib-PadicComparison': ['Crystalline comparison', 'Background', 'The congruence relation for the crystalline Frobenius, derived completeness for a principal ideal, Nakayama and completed base change.', 'tree', [['Crystalline cohomology', 'Crystalline_cohomology'], ["Nakayama's lemma", "Nakayama%27s_lemma"], ['Completion', 'Completion_(algebra)']]],
 'Lib-LocalGL': ['Finite GL_n', 'Background', 'Green\'s characters of GL_n(F_q), the parabolic-induction ring, Shintani descent, and the trace formula comparison.', 'matrix', [['Deligne–Lusztig theory', 'Deligne%E2%80%93Lusztig_theory'], ['Arthur–Selberg trace formula', 'Arthur%E2%80%93Selberg_trace_formula'], ['General linear group', 'General_linear_group']]],
 'Lib-SiegelWeil': ['Siegel–Weil', 'Background', 'The Siegel–Weil formula and the Rallis inner product formula by doubling; singular forms governed by unimodular coefficients.', 'lattice', [['Siegel–Weil formula', 'Siegel%E2%80%93Weil_formula'], ['Eisenstein series', 'Eisenstein_series'], ['Theta correspondence', 'Theta_correspondence']]],
 'Lib-CM': ['CM elliptic curves', 'Background', 'Sigma and theta functions of a lattice with addition and doubling formulas, local heights and Tate\'s trick, and the Chowla–Selberg formula.', 'torus', [['Complex multiplication', 'Complex_multiplication'], ['Weierstrass functions', 'Weierstrass_functions'], ['Chowla–Selberg formula', 'Chowla%E2%80%93Selberg_formula']]],
 'Lib-GLn': ['Representations of GL_n', 'Background', 'Branching from GL(n+1) to GL(n) with multiplicity one, as integer matrices with norm bounds; Schur modules.', 'matrix', [['Restricted representation', 'Restricted_representation'], ['Schur functor', 'Schur_functor'], ['Gelfand–Tsetlin pattern', 'Gelfand%E2%80%93Tsetlin_pattern']]],
 'Lib-Cyclotomic': ['Cyclotomic fields', 'Background', 'Stickelberger\'s factorisation of Gauss sums, the Davenport–Hasse relation, and the Kolyvagin–Rubin bound for odd twisted components.', 'roots', [['Cyclotomic field', 'Cyclotomic_field'], ['Gauss sum', 'Gauss_sum'], ["Stickelberger's theorem", "Stickelberger%27s_theorem"]]],
 'Lib-Analytic': ['Analytic number theory', 'Background', 'The theta series of a Dirichlet character and its Mellin transform; zero density for quadratic twists.', 'strip', [['Mellin transform', 'Mellin_transform'], ['Theta function', 'Theta_function'], ['Dirichlet L-function', 'Dirichlet_L-function']]],
 'top': ['Statements and main theorems', 'spine', 'Statements.lean (imports only Mathlib), Main.lean with the five theorems, Challenge.lean for the Comparator tool, and the axiom printer.', 'strip', [['Riemann hypothesis', 'Riemann_hypothesis'], ['Lean', 'Lean_(proof_assistant)']]]
};
const ROLE_ORDER = { spine: 0, 'Theorem A': 1, 'Theorem B': 2, 'Theorem C': 3, Twists: 4, Background: 5 };

/* wiki terms inside docstrings */
const TERMS = [['theta lift', 'Theta_correspondence'], ['theta correspondence', 'Theta_correspondence'], ['theta function', 'Theta_function'], ['theta series', 'Theta_function'], ['Weil representation', 'Weil_representation'], ['Heisenberg', 'Heisenberg_group'], ['Hecke operator', 'Hecke_operator'], ['Galois cohomology', 'Galois_cohomology'], ['Galois representation', 'Galois_module'], ['Selmer', 'Selmer_group'], ['Shimura variet', 'Shimura_variety'], ['abelian variet', 'Abelian_variety'], ['class field theory', 'Class_field_theory'], ['Brauer group', 'Brauer_group'], ['Bessel function', 'Bessel_function'], ['discrete series', 'Discrete_series_representation'], ['Haar measure', 'Haar_measure'], ['adele', 'Adele_ring'], ['Gauss sum', 'Gauss_sum'], ['Stickelberger', "Stickelberger%27s_theorem"], ['cyclotomic', 'Cyclotomic_field'], ['Kummer', 'Kummer_theory'], ['perfectoid', 'Perfectoid_space'], ['crystalline', 'Crystalline_cohomology'], ['Hodge–Tate', 'P-adic_Hodge_theory'], ['Frobenius', 'Frobenius_endomorphism'], ['Dirichlet character', 'Dirichlet_character'], ['Mellin transform', 'Mellin_transform'], ['Siegel–Weil', 'Siegel%E2%80%93Weil_formula'], ["Laplace's method", "Laplace%27s_method"], ['Bruhat', 'Bruhat_decomposition'], ['unitary group', 'Unitary_group'], ['hermitian form', 'Hermitian_form'], ['Nakayama', "Nakayama%27s_lemma"], ['Hilbert 90', "Hilbert%27s_Theorem_90"], ['Herbrand quotient', 'Herbrand_quotient'], ['Shapiro', "Shapiro%27s_lemma"], ['Minkowski', "Minkowski%27s_theorem"], ['class number', 'Class_number_formula'], ['root discriminant', 'Root_discriminant'], ['Poincaré series', 'Poincar%C3%A9_series_(modular_form)'], ['Fock', 'Fock_space'], ['Eisenstein series', 'Eisenstein_series'], ['Nullstellensatz', 'Combinatorial_Nullstellensatz'], ['Leray–Hirsch', 'Leray%E2%80%93Hirsch_theorem'], ['Chern class', 'Chern_class'], ['Tate duality', 'Tate_duality'], ['Stirling', "Stirling%27s_approximation"], ['Chowla–Selberg', 'Chowla%E2%80%93Selberg_formula'], ['Rallis inner product', 'Theta_correspondence'], ['Weil–Deligne', 'Weil_group'], ['Witt', 'Witt_vector'], ['Kisin', 'P-adic_Hodge_theory'], ['product formula', 'Absolute_value_(algebra)'], ['Landau', 'Dirichlet_series'], ['Riemann hypothesis', 'Riemann_hypothesis'], ['Dirichlet L-function', 'Dirichlet_L-function'], ['L-function', 'L-function'], ['Gram determinant', 'Gram_matrix'], ['elementary divisor', 'Smith_normal_form'], ['Schur', 'Schur_functor'], ['Deligne–Lusztig', 'Deligne%E2%80%93Lusztig_theory'], ['Green', 'Deligne%E2%80%93Lusztig_theory'], ['Shintani', 'Base_change_lifting'], ['Kuga–Sato', 'Kuga_fiber_variety'], ['complex multiplication', 'Complex_multiplication'], ['CM', 'Complex_multiplication'], ['seesaw', 'Theta_correspondence'], ['Albert–Brauer–Hasse–Noether', 'Albert%E2%80%93Brauer%E2%80%93Hasse%E2%80%93Noether_theorem'], ['regular representation', 'Regular_representation'], ['Dwork', 'P-adic_Hodge_theory']];
const TERM_RE = new RegExp('(?<![.\\w])(' + TERMS.map(t => t[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|') + ')', 'gi');
const TERM_MAP = new Map(TERMS.map(t => [t[0].toLowerCase(), t[1]]));
function docHtml(d) {
  const used = new Set();
  return esc(d).split('`').map((part, i) => i % 2 ? `<code>${part}</code>` : part.replace(TERM_RE, m => {
    const k = TERM_MAP.get(m.toLowerCase()) ? m.toLowerCase() : [...TERM_MAP.keys()].find(x => m.toLowerCase().startsWith(x));
    const s = TERM_MAP.get(k); if (!s || used.has(s)) return m; used.add(s);
    return `<a href="${W(s)}" title="Wikipedia: ${esc(decodeURIComponent(s).replace(/_/g, ' '))}">${m}</a>`;
  })).join('');
}

/* ---------- small animated pictures ---------- */
const VIS = {
  roots(x, w, h, t) {
    const n = 12, cx = w / 2, cy = h / 2, R = Math.min(w, h) * .38, j = 1 + Math.floor(t / 2500) % 5;
    x.strokeStyle = C.l; x.lineWidth = 1; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.stroke();
    x.strokeStyle = rgba(C.s, .5); x.beginPath();
    for (let k = 0; k <= n; k++) { const a = 2 * Math.PI * (k * j % n) / n; k ? x.lineTo(cx + R * Math.cos(a), cy - R * Math.sin(a)) : x.moveTo(cx + R * Math.cos(a), cy - R * Math.sin(a)); }
    x.stroke();
    const k = Math.floor(t / 300) % n, a = 2 * Math.PI * k / n;
    x.strokeStyle = C.a; x.lineWidth = 2; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + R * Math.cos(a), cy - R * Math.sin(a)); x.stroke();
    for (let i = 0; i < n; i++) { const b = 2 * Math.PI * i / n; x.fillStyle = i === k ? C.a : C.s; x.beginPath(); x.arc(cx + R * Math.cos(b), cy - R * Math.sin(b), i === k ? 5 : 3.2, 0, 7); x.fill(); }
  },
  disk(x, w, h, t) {
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * .44, rot = t / 9000;
    x.fillStyle = rgba(C.s, .08); x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill();
    x.strokeStyle = C.s; x.lineWidth = 1.2; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.stroke();
    for (const n of [3, 6, 12, 24, 48]) for (let k = 0; k < n; k++) {
      const a1 = rot + 2 * Math.PI * k / n, a2 = rot + 2 * Math.PI * (k + 1) / n, d = (a2 - a1) / 2, m = (a1 + a2) / 2;
      const D = R / Math.cos(d), r = R * Math.tan(d), ox = cx + D * Math.cos(m), oy = cy + D * Math.sin(m);
      x.strokeStyle = n === 3 ? C.a : rgba(C.i, .45 - n / 160); x.lineWidth = n === 3 ? 1.8 : 1;
      x.beginPath(); x.arc(ox, oy, r, m + Math.PI - (Math.PI / 2 - d), m + Math.PI + (Math.PI / 2 - d)); x.stroke();
    }
  },
  tree(x, w, h, t) {
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * .46, depth = 6, p = 3;
    const seed = Math.floor(t / 2200), walk = []; let s = seed * 9301 + 49297;
    for (let i = 0; i < depth; i++) { s = (s * 9301 + 49297) % 233280; walk.push(Math.floor(s / 233280 * p)); }
    const prog = (t % 2200) / 2200 * depth;
    function br(xx, yy, ang, spread, lev, onPath, idx) {
      if (lev >= depth) return;
      for (let i = 0; i < p; i++) {
        const a = ang + spread * (i - (p - 1) / 2), L = R / depth, nx = xx + L * Math.cos(a), ny = yy + L * Math.sin(a), on = onPath && walk[lev] === i && lev < prog;
        x.strokeStyle = on ? C.a : rgba(C.i, .25 + .1 * (depth - lev) / depth); x.lineWidth = on ? 2.2 : 1;
        x.beginPath(); x.moveTo(xx, yy); x.lineTo(nx, ny); x.stroke();
        br(nx, ny, a, spread / p * 1.1, lev + 1, on, i);
      }
    }
    br(cx, cy, -Math.PI / 2, 2 * Math.PI / p, 0, true, 0);
    x.fillStyle = C.a; x.beginPath(); x.arc(cx, cy, 3.5, 0, 7); x.fill();
  },
  lattice(x, w, h, t) {
    const cx = w / 2, cy = h / 2, u = Math.min(w, h) / 9, rr = (0.3 + 0.7 * ((t / 4000) % 1)) * Math.min(w, h) * .45;
    const b1 = [u, 0], b2 = [u * .42, u * .86];
    x.strokeStyle = C.a; x.lineWidth = 1.5; x.beginPath(); x.ellipse(cx, cy, rr * 1.15, rr * .8, .35, 0, 7); x.stroke();
    let cnt = 0;
    for (let i = -14; i <= 14; i++) for (let j = -8; j <= 8; j++) {
      const px = cx + i * b1[0] + j * b2[0], py = cy + i * b1[1] + j * b2[1]; if (px < -4 || px > w + 4 || py < -4 || py > h + 4) continue;
      const dx = px - cx, dy = py - cy, c = Math.cos(.35), s = Math.sin(.35), ex = (dx * c + dy * s) / (rr * 1.15), ey = (-dx * s + dy * c) / (rr * .8), inside = ex * ex + ey * ey <= 1;
      if (inside) cnt++;
      x.fillStyle = inside ? C.s : rgba(C.i, .25); x.beginPath(); x.arc(px, py, inside ? 3 : 2, 0, 7); x.fill();
    }
    x.fillStyle = C.m; x.font = '12px JetBrains Mono, monospace'; x.textAlign = 'left'; x.fillText('#{Q(v) ≤ r} = ' + cnt, 6, h - 6);
  },
  strip(x, w, h, t) {
    const n = path.length, win = 700, st = Math.floor((t / 20) % (n - win)), sc = Math.min(w, h) * .2, cx = w / 2, cy = h / 2;
    x.strokeStyle = C.l; x.beginPath(); x.moveTo(0, cy); x.lineTo(w, cy); x.moveTo(cx, 0); x.lineTo(cx, h); x.stroke();
    x.lineWidth = 1.5; x.strokeStyle = C.s; x.beginPath();
    for (let i = st; i < st + win; i++) { const p = path[i], X = cx + p[1] * sc, Y = cy - p[2] * sc; i > st ? x.lineTo(X, Y) : x.moveTo(X, Y); }
    x.stroke(); const p = path[st + win - 1]; x.fillStyle = C.a; x.beginPath(); x.arc(cx + p[1] * sc, cy - p[2] * sc, 4, 0, 7); x.fill();
  },
  galois(x, w, h, t) {
    const lv = [[1], [2], [4], [8]], ph = (t / 3000) % 1, sw = Math.sin(ph * Math.PI * 2);
    const pos = lv.map((l, i) => Array.from({ length: l[0] }, (_, k) => [w * (k + .5) / l[0], h * (.86 - i * .24)]));
    for (let i = 1; i < pos.length; i++) pos[i].forEach((p, k) => { const q = pos[i - 1][k >> 1]; x.strokeStyle = rgba(C.i, .35); x.lineWidth = 1; x.beginPath(); x.moveTo(q[0], q[1]); x.lineTo(p[0], p[1]); x.stroke(); });
    const top = pos[3];
    for (let k = 0; k < 8; k += 2) { const a = top[k], b = top[k + 1], mx = (a[0] + b[0]) / 2, r = (b[0] - a[0]) / 2; x.strokeStyle = C.a; x.lineWidth = 1.4; x.beginPath(); x.arc(mx, a[1], r, Math.PI, Math.PI + Math.PI * Math.abs(sw)); x.stroke(); }
    pos.forEach((l, i) => l.forEach(p => { x.fillStyle = i === 3 ? C.a : C.s; x.beginPath(); x.arc(p[0], p[1], i ? 4 : 5.5, 0, 7); x.fill(); }));
    x.fillStyle = C.m; x.font = '12px IBM Plex Sans, sans-serif'; x.textAlign = 'left'; x.fillText('ℚ', 6, h * .86 + 4);
  },
  matrix(x, w, h, t) {
    const n = 9, s = Math.min(w, h) * .86 / n, ox = (w - s * n) / 2, oy = (h - s * n) / 2, k = Math.floor(t / 260) % (2 * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const tri = j <= i, wave = i + j === k || i + j === k - n, a = tri ? (wave ? 1 : .55) : .12;
      x.fillStyle = wave && tri ? C.a : rgba(tri ? C.s : C.i, a); x.fillRect(ox + j * s + 1, oy + i * s + 1, s - 2, s - 2);
    }
  },
  torus(x, w, h, t) {
    const f = X => X ** 3 - X + 0.6, sx = w / 5, cx = w * .45, cy = h / 2, sy = h / 6;
    const xmin = -1.25; x.strokeStyle = C.l; x.beginPath(); x.moveTo(0, cy); x.lineTo(w, cy); x.stroke();
    x.strokeStyle = C.s; x.lineWidth = 2;
    for (const sg of [1, -1]) { x.beginPath(); let st = false; for (let X = xmin; X < 2.2; X += .005) { const v = f(X); if (v < 0) continue; const Y = sg * Math.sqrt(v); st ? x.lineTo(cx + X * sx, cy - Y * sy) : x.moveTo(cx + X * sx, cy - Y * sy); st = true; } x.stroke(); }
    const x1 = -1 + .15 * Math.sin(t / 1300), x2 = .9 + .5 * Math.sin(t / 1700 + 1), P = [x1, Math.sqrt(Math.max(0, f(x1)))], Q = [x2, -Math.sqrt(Math.max(0, f(x2)))];
    const lam = (Q[1] - P[1]) / (Q[0] - P[0]), x3 = lam * lam - P[0] - Q[0], y3 = P[1] + lam * (x3 - P[0]), Rr = [x3, -y3];
    const X0 = xmin - .3, X1 = Math.max(x3, x2) + .4;
    x.strokeStyle = rgba(C.i, .5); x.lineWidth = 1; x.beginPath(); x.moveTo(cx + X0 * sx, cy - (P[1] + lam * (X0 - P[0])) * sy); x.lineTo(cx + X1 * sx, cy - (P[1] + lam * (X1 - P[0])) * sy); x.stroke();
    x.setLineDash([3, 3]); x.beginPath(); x.moveTo(cx + x3 * sx, cy - y3 * sy); x.lineTo(cx + x3 * sx, cy - Rr[1] * sy); x.stroke(); x.setLineDash([]);
    [[P, C.s, 'P'], [Q, C.s, 'Q'], [Rr, C.a, 'P+Q']].forEach(([p, c, l]) => { x.fillStyle = c; x.beginPath(); x.arc(cx + p[0] * sx, cy - p[1] * sy, 4.5, 0, 7); x.fill(); x.fillStyle = C.i; x.font = '12px IBM Plex Sans, sans-serif'; x.fillText(l, cx + p[0] * sx + 7, cy - p[1] * sy - 6); });
  },
  bessel(x, w, h, t) {
    const sh = (t / 40) % w;
    x.strokeStyle = C.l; x.beginPath(); x.moveTo(0, h / 2); x.lineTo(w, h / 2); x.stroke();
    BES.forEach((arr, n) => { x.strokeStyle = n ? rgba(C.s, 1 - n * .22) : C.a; x.lineWidth = n ? 1.3 : 2; x.beginPath(); arr.forEach((v, i) => { const X = i / (arr.length - 1) * w, Y = h / 2 - v * h * .42; i ? x.lineTo(X, Y) : x.moveTo(X, Y); }); x.stroke(); });
    x.strokeStyle = rgba(C.a, .6); x.beginPath(); x.moveTo(sh, 0); x.lineTo(sh, h); x.stroke();
    x.fillStyle = C.m; x.font = '12px IBM Plex Sans, sans-serif'; x.textAlign = 'left'; x.fillText('J₀ … J₃', 6, 14);
  },
  adele(x, w, h, t) {
    const ps = [2, 3, 5, 7, 11], n = ps.length + 1, cw = w / n, cy = h / 2, r = Math.min(cw, h) * .32;
    x.strokeStyle = C.s; x.lineWidth = 1.5; x.beginPath(); x.moveTo(cw * .15, cy); x.lineTo(cw * .85, cy); x.stroke();
    const rx = cw * .5 + Math.sin(t / 1200) * cw * .3; x.fillStyle = C.a; x.beginPath(); x.arc(rx, cy, 4.5, 0, 7); x.fill();
    x.fillStyle = C.i; x.font = '12px IBM Plex Sans, sans-serif'; x.textAlign = 'center'; x.fillText('ℝ', cw * .5, cy + r + 16);
    ps.forEach((p, i) => {
      const cx = cw * (i + 1.5);
      for (let k = 0; k < 3; k++) { x.strokeStyle = rgba(C.i, .5 - k * .12); x.lineWidth = 1; x.beginPath(); x.arc(cx, cy, r * (1 - k * .3), 0, 7); x.stroke(); }
      const a = t / 900 / p * 4; x.fillStyle = C.a; x.beginPath(); x.arc(cx + r * Math.cos(a), cy + r * Math.sin(a), 4, 0, 7); x.fill();
      x.fillStyle = C.i; x.fillText('ℚ' + String(p).split('').map(d => '₀₁₂₃₄₅₆₇₈₉'[d]).join(''), cx, cy + r + 16);
    });
  }
};
const BES = [0, 1, 2, 3].map(n => Array.from({ length: 200 }, (_, i) => { const X = i / 199 * 20; let s = 0; for (let k = 0; k < 60; k++) { const tau = (k + .5) / 60 * Math.PI; s += Math.cos(n * tau - X * Math.sin(tau)); } return s / 60; }));

/* animation loop: only for canvases on screen */
const live = new Set();
const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? live.add(e.target) : live.delete(e.target)));
function drawVis(cv, time) { const [x, w, h] = fit(cv); x.clearRect(0, 0, w, h); VIS[cv.dataset.vis](x, w, h, time + (+cv.dataset.o || 0)); }
let last = 0;
function loop(time) {
  if (time - last > 33) {
    last = time;
    if (live.has(hero)) drawHero(time);
    if (live.has($('#chiCv'))) drawChi(time);
    for (const cv of live) if (cv.dataset.vis) drawVis(cv, time);
  }
  if (!RM) requestAnimationFrame(loop);
}
function redrawStatic() {
  drawHero(1e9); drawAbs(); drawChi(0);
  document.querySelectorAll('canvas[data-vis]').forEach(cv => drawVis(cv, 4000));
}
io.observe(hero); io.observe($('#chiCv'));
const heroRO = new ResizeObserver(() => drawHero(RM ? 1e9 : performance.now())); heroRO.observe(hero);

/* ---------- data loading ---------- */
const GSTAT = {"Lib-Adelic":[56,7227,930],"Lib-Analytic":[5,707,41],"Lib-CM":[11,1879,191],"Lib-ClassField":[55,6768,665],"Lib-Cohomology":[45,7169,722],"Lib-Cyclotomic":[5,880,36],"Lib-DiscreteSeries":[50,6097,623],"Lib-GLn":[16,1756,187],"Lib-GaloisRep":[32,4353,226],"Lib-General":[82,8464,1143],"Lib-LocalGL":[23,3243,264],"Lib-PadicComparison":[24,3541,280],"Lib-PadicHodge":[37,5904,627],"Lib-Shimura":[52,8541,672],"Lib-SiegelWeil":[13,2325,147],"Lib-Weil":[67,9569,1118],"New-Columns":[7,1383,105],"New-Core":[2,112,11],"New-Curve":[12,1537,89],"New-Data":[7,1240,184],"New-DiscreteSeries":[5,829,35],"New-Endgame":[4,484,29],"New-Exchange":[31,4289,301],"New-Filling":[31,6528,488],"New-Forms":[1,180,15],"New-GaloisRep":[1,60,2],"New-Heights":[2,228,18],"New-Lift":[8,1881,140],"top":[5,265,19],"New-Patching":[2,424,11],"New-RealPlace":[18,3135,238],"New-Rows":[19,3250,215],"New-Seesaw":[21,3164,303],"New-Selmer":[32,4136,203],"New-SiegelWeil":[2,269,8],"New-Trace":[4,485,43],"New-TwistedHecke":[8,1312,74],"New-Weil":[1,36,1]}; // folder: [files, lines, declarations], counted from grh-compact
let MAN = [], DECL = null, SIZES = {}, byPath = new Map(), byGroup = {}, chunk = {}, shortName = new Map(), importedBy = new Map();
async function getJSON(url, onp) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  if (!r.body || !onp) return r.json();
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onp(n); }
  const b = new Uint8Array(n); let o = 0; for (const p of parts) { b.set(p, o); o += p.length; }
  return JSON.parse(new TextDecoder().decode(b));
}
const kb = n => n > 1e6 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB';
async function loadGroup(g, onp) { if (!chunk[g]) { if (!SIZES[g]) throw new Error('the source is not loaded'); const arr = await getJSON('data/code/' + g + '.json', onp); chunk[g] = new Map(arr); } return chunk[g]; }
async function loadDecls() {
  if (DECL) return DECL;
  DECL = await getJSON('data/decls.json');
  DECL.forEach((d, i) => { const s = d[0].split('.').pop(); if (!shortName.has(s)) shortName.set(s, []); shortName.get(s).push(i); });
  return DECL;
}
const modPath = m => m === 'Statements' ? 'src/Statements.lean' : 'src/' + m.replace(/\./g, '/') + '.lean';
const hashOf = p => 'f-' + p.replace(/^src\//, '').replace(/\.lean$/, '').replace(/\//g, '-');

function groupOf(p) { const a = p.split('/'); return a[0] === 'src' && a.length > 3 ? a[1] + '-' + a[2] : 'top'; }
const DECL_RE = /^[ \t]*(?:@\[[^\]\n]*\][ \t]*)?(?:(?:private|protected|noncomputable|nonrec|partial)\s+)*(theorem|lemma|def|abbrev|structure|class|instance|inductive)\s+([^\s:({\[]+)/gm;
function ingest(entries) {
  entries.sort((a, b) => ((a[0].split('/').length < 3) - (b[0].split('/').length < 3)) || (a[0] < b[0] ? -1 : 1));
  MAN = []; DECL = []; chunk = {}; byPath = new Map(); byGroup = {}; shortName = new Map(); importedBy = new Map();
  for (const [p, t] of entries) {
    const g = groupOf(p), m = t.match(/\/-!([\s\S]*?)-\//), f = { p, g, l: t.split('\n').length, d: m ? m[1].replace(/\s+/g, ' ').trim().slice(0, 900) : '', i: [...t.matchAll(/^import\s+(\S+)/gm)].map(x => x[1]), n: 0, idx: MAN.length };
    let line = 1, pos = 0;
    for (const dm of t.matchAll(DECL_RE)) { for (let k = t.indexOf('\n', pos); k >= 0 && k < dm.index; k = t.indexOf('\n', k + 1)) line++; pos = dm.index; DECL.push([dm[2], f.idx, line, dm[1]]); f.n++; }
    MAN.push(f); (chunk[g] = chunk[g] || new Map()).set(p, t);
  }
  afterIndex();
  DECL.forEach((d, i) => { const s = d[0].split('.').pop(); if (!shortName.has(s)) shortName.set(s, []); shortName.get(s).push(i); });
  allLoaded = true;
}
function afterIndex() {
  byPath = new Map(); byGroup = {}; importedBy = new Map();
  MAN.forEach((f, i) => { f.idx = i; byPath.set(f.p, f); (byGroup[f.g] = byGroup[f.g] || []).push(f); });
  MAN.forEach(f => f.i.forEach(m => { const p = modPath(m); if (byPath.has(p)) { if (!importedBy.has(p)) importedBy.set(p, []); importedBy.get(p).push(f.p); } }));
  $('#loadPanel').hidden = true; $('#tree').hidden = false;
  buildTree(); route();
  if (!cur && !location.hash.startsWith('#f-')) openPath('src/New/Main.lean', 0, true, true);
}
/* cache of the source in this browser */
function idb() { return new Promise((ok, no) => { const r = indexedDB.open('grh-src', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
async function cacheGet() { try { const db = await idb(); return await new Promise(ok => { const q = db.transaction('s').objectStore('s').get('compact'); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); }); } catch { return null; } }
async function cachePut(v) { try { const db = await idb(); db.transaction('s', 'readwrite').objectStore('s').put(v, 'compact'); } catch {} }
function rel(path) { const k = path.indexOf('grh-compact/'); return k < 0 ? null : path.slice(k + 12); }
const keep = p => p && p.endsWith('.lean') && !p.startsWith('.lake/') && !p.includes('/.lake/');
async function fromZip(file) {
  const st = $('#loadState'); st.textContent = 'Reading the zip…';
  if (!window.JSZip) await new Promise(res => { const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'; sc.onload = sc.onerror = res; document.head.appendChild(sc); });
  if (!window.JSZip) { st.textContent = 'The zip reader did not load. Choose the unzipped grh-compact folder instead.'; return; }
  const zip = await JSZip.loadAsync(file), names = Object.keys(zip.files).filter(n => keep(rel(n)) && !zip.files[n].dir), out = [];
  if (!names.length) { st.textContent = 'No grh-compact Lean files in that zip. Use grh-lean-main.zip from GitHub.'; return; }
  for (let i = 0; i < names.length; i++) { out.push([rel(names[i]), await zip.files[names[i]].async('string')]); if (i % 40 === 0) st.textContent = `Reading ${i} of ${names.length} files…`; }
  finishLoad(out);
}
async function fromFiles(files) {
  const st = $('#loadState'), list = [...files].map(f => [rel(f.webkitRelativePath || f.relativePath || f.name) ?? (f.webkitRelativePath || '').split('/').slice(1).join('/'), f]).filter(([p]) => keep(p)), out = [];
  if (!list.length) { st.textContent = 'No Lean files found. Choose the grh-compact folder.'; return; }
  for (let i = 0; i < list.length; i++) { out.push([list[i][0], await list[i][1].text()]); if (i % 40 === 0) st.textContent = `Reading ${i} of ${list.length} files…`; }
  finishLoad(out);
}
function finishLoad(out) { ingest(out); cachePut(out); const n = MAN.length; $('#loadState').textContent = `${n} files loaded.`; }
$('#zipIn').addEventListener('change', e => { const f = e.target.files[0]; if (f) fromZip(f).catch(err => $('#loadState').textContent = 'That zip did not open: ' + err.message); });
$('#dirIn').addEventListener('change', e => fromFiles(e.target.files).catch(err => $('#loadState').textContent = 'That folder did not load: ' + err.message));
const drop = $('#drop');
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', async e => {
  e.preventDefault(); drop.classList.remove('over');
  const items = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (items.length === 1 && items[0].isFile && /\.zip$/i.test(items[0].name)) return fromZip(e.dataTransfer.files[0]).catch(err => $('#loadState').textContent = 'That zip did not open: ' + err.message);
  const files = [];
  async function walk(en, pre) { if (en.isFile) { const f = await new Promise((ok, no) => en.file(ok, no)); f.relativePath = pre + en.name; files.push(f); } else { const r = en.createReader(); for (;;) { const b = await new Promise((ok, no) => r.readEntries(ok, no)); if (!b.length) break; for (const c of b) await walk(c, pre + en.name + '/'); } } }
  for (const it of items) await walk(it, '');
  fromFiles(files.map(f => Object.assign(f, { relativePath: f.relativePath.includes('grh-compact/') ? f.relativePath : 'grh-compact/' + f.relativePath.split('/').slice(1).join('/') }))).catch(err => $('#loadState').textContent = 'That folder did not load: ' + err.message);
});

(async () => {
  // a local copy of the page has prebuilt data; the hosted page reads the zip
  try {
    const r = await fetch('data/manifest.json', { method: 'HEAD' });
    if (r.ok) {
      [MAN, SIZES] = await Promise.all([getJSON('data/manifest.json', n => { $('#loadMsg').textContent = 'Loading the file index… ' + kb(n); }), getJSON('data/groups.json')]);
      afterIndex(); loadDecls().then(() => { if (cur) renderFile(cur.f, null); });
      return;
    }
  } catch {}
  const c = await cacheGet();
  if (c && c.length) { ingest(c); return; }
  $('#tree').hidden = true; $('#loadPanel').hidden = false;
  $('#codeView').innerHTML = '<p class="empty">Load the source from GitHub, on the left, to read every file here.</p>';
})();

/* ---------- atlas ---------- */
function buildAtlas() {
  const gs = Object.keys(GSTAT).map(g => ({ g, nf: GSTAT[g][0], lines: GSTAT[g][1], meta: FOLD[g] || [g, 'Background', '', 'matrix', []] }));
  const isNew = g => g.g.startsWith('New') || g.g === 'top';
  gs.sort((a, b) => (isNew(b) - isNew(a)) || (ROLE_ORDER[a.meta[1]] - ROLE_ORDER[b.meta[1]]) || b.lines - a.lines);
  const ov = $('#overview');
  ov.innerHTML = gs.map(g => `<a href="#atlas" data-g="${g.g}" title="${esc(g.meta[0])}: ${g.lines.toLocaleString()} lines" style="flex-grow:${RM ? g.lines : 1};background:${isNew(g) ? 'var(--acc)' : 'var(--sup)'};opacity:${.55 + .45 * ((g.lines % 7) / 7)}"></a>`).join('');
  if (!RM) requestAnimationFrame(() => requestAnimationFrame(() => ov.querySelectorAll('a').forEach((a, i) => a.style.flexGrow = gs[i].lines)));
  ov.addEventListener('click', e => { const a = e.target.closest('a'); if (a) { e.preventDefault(); openCard(a.dataset.g, true); } });
  const card = (g, i) => `<button class="card" data-g="${g.g}" aria-expanded="false"><canvas data-vis="${g.meta[3]}" data-o="${i * 777}"></canvas><span class="in"><span class="role">${esc(g.meta[1] === 'spine' ? 'The spine' : g.meta[1])}</span><b>${esc(g.meta[0])}</b><span class="n">${g.g === 'top' ? 'top level' : esc(g.g.replace('-', '/'))} · ${g.nf} files · ${g.lines.toLocaleString()} lines</span><p>${esc(g.meta[2])}</p></span></button>`;
  $('#cardsNew').innerHTML = gs.filter(isNew).map(card).join('');
  $('#cardsLib').innerHTML = gs.filter(g => !isNew(g)).map((g, i) => card(g, i + 40)).join('');
  document.querySelectorAll('.card canvas').forEach(cv => { io.observe(cv); if (RM) drawVis(cv, 4000); });
  for (const id of ['#cardsNew', '#cardsLib']) $(id).addEventListener('click', e => { if (e.target.closest('.detail')) return; const c = e.target.closest('.card'); if (c) openCard(c.dataset.g); });
  window.GS = gs;
}
function openCard(g, scroll) {
  const old = document.querySelector('.detail'), was = old && old.dataset.g === g;
  if (old) { old.querySelectorAll('canvas').forEach(c => { io.unobserve(c); live.delete(c); }); old.remove(); }
  document.querySelectorAll('.card').forEach(c => c.setAttribute('aria-expanded', 'false'));
  if (was) return;
  const card = document.querySelector(`.card[data-g="${g}"]`); if (!card) return;
  card.setAttribute('aria-expanded', 'true');
  const m = FOLD[g] || [g, '', '', 'matrix', []], files = (byGroup[g] || []).slice().sort((a, b) => a.p.localeCompare(b.p)), mx = Math.max(1, ...files.map(f => f.l)), st = GSTAT[g];
  const d = document.createElement('div'); d.className = 'detail'; d.dataset.g = g;
  d.innerHTML = `<div><canvas data-vis="${m[3]}"></canvas><h3 style="margin-top:14px">${esc(m[0])}</h3><p style="font-size:15px">${esc(m[2])}</p>${wl(m[4])}<p class="mut" style="font-size:14px">${st[0]} files, ${st[1].toLocaleString()} lines, ${st[2].toLocaleString()} declarations.</p></div>
   <div>${files.length ? '' : '<p class="mut">The file list comes from the source. <a href="#code">Load it in the code section</a>, then select this card again.</p>'}<div class="flist">${files.map(f => `<button class="frow" data-p="${esc(f.p)}"><span>${esc(f.p.split('/').slice(3).join('/') || f.p)}</span><i style="width:${Math.max(6, f.l / mx * 72)}px"></i><em>${esc((f.d.match(/This file: ([^.]+\.)/) || [, f.d.split('. ')[0]])[1] || '')}</em></button>`).join('')}</div></div>`;
  // insert after the last card of the row
  const cards = [...card.parentNode.querySelectorAll('.card')], top = card.offsetTop; let lastInRow = card;
  for (const c of cards) if (c.offsetTop === top) lastInRow = c;
  lastInRow.after(d);
  const cv = d.querySelector('canvas'); io.observe(cv); drawVis(cv, 4000);
  d.addEventListener('click', e => { const r = e.target.closest('.frow'); if (r) openPath(r.dataset.p, 0); });
  if (scroll) card.scrollIntoView({ block: 'start' });
}

/* ---------- tree ---------- */
function buildTree() {
  const order = ['top', ...Object.keys(byGroup).filter(g => g.startsWith('New')).sort(), ...Object.keys(byGroup).filter(g => g.startsWith('Lib')).sort()];
  const h = [];
  for (const top of ['top', 'New', 'Lib']) {
    const gs = order.filter(g => top === 'top' ? g === 'top' : g.startsWith(top + '-'));
    if (top === 'top') { h.push(byGroup.top.map(f => `<button data-p="${esc(f.p)}" style="padding-left:12px">${esc(f.p.replace(/^src\//, ''))}</button>`).join('')); continue; }
    h.push(`<details${top === 'New' ? ' open' : ''}><summary>src/${top} <span class="mut">(${gs.reduce((s, g) => s + byGroup[g].length, 0)})</span></summary>`);
    for (const g of gs) h.push(`<details data-g="${g}"><summary>${esc(g.split('-')[1])} <span class="mut">${byGroup[g].length}</span></summary>${byGroup[g].map(f => `<button data-p="${esc(f.p)}" title="${esc(f.p)}">${esc(f.p.split('/').slice(3).join('/'))}</button>`).join('')}</details>`);
    h.push('</details>');
  }
  $('#tree').innerHTML = h.join('');
  $('#tree').addEventListener('click', e => { const b = e.target.closest('button[data-p]'); if (b) openPath(b.dataset.p, 0, true); });
}

/* ---------- Lean highlighting ---------- */
const KW = new Set('theorem lemma def abbrev structure class instance inductive where fun let have show from by import open namespace section end variable variables noncomputable private protected universe if then else match with at calc obtain intro intros exact refine rw rwa simp simpa omega linarith nlinarith positivity norm_num ring field_simp gcongr constructor use exists rcases rintro cases induction apply suffices set mutual deriving extends attribute local scoped termination_by decreasing_by do return for in this fun_prop aesop exact_mod_cast push_cast mod_cast filter_upwards refine\' change convert congr ext funext specialize subst split_ifs by_contra by_cases contrapose push_neg trivial rfl decide nomatch nofun macro syntax notation infixl infixr prefix postfix example opaque axiom Type Sort Prop'.split(' '));
const DEF = new Set(['theorem', 'lemma', 'def', 'abbrev', 'structure', 'class', 'instance', 'inductive', 'opaque', 'axiom']);
const IDR = /[\p{L}_][\p{L}\p{N}_'!?₀-₉ₐ-ₜᵢ-ᵪ.]*/uy, NUM = /\d+(\.\d+)?/y, OPR = /[^\x00-\x7F\p{L}\p{N}\s]+/uy;
function span(c, s) { return s.split('\n').map(p => p ? `<span class="${c}">${esc(p)}</span>` : '').join('\n'); }
function hl(src) {
  let o = '', i = 0, prevKw = '';
  const n = src.length;
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '-') { let depth = 1, j = i + 2; while (j < n && depth) { if (src[j] === '/' && src[j + 1] === '-') { depth++; j += 2; } else if (src[j] === '-' && src[j + 1] === '/') { depth--; j += 2; } else j++; } o += span('c', src.slice(i, j)); i = j; continue; }
    if (c === '-' && d === '-') { let j = src.indexOf('\n', i); if (j < 0) j = n; o += span('c', src.slice(i, j)); i = j; continue; }
    if (c === '"') { let j = i + 1; while (j < n && src[j] !== '"') { if (src[j] === '\\') j++; j++; } o += span('s', src.slice(i, j + 1)); i = j + 1; continue; }
    IDR.lastIndex = i; let m = IDR.exec(src);
    if (m) {
      const w = m[0];
      if (KW.has(w)) { o += `<span class="k">${esc(w)}</span>`; prevKw = w; }
      else if (DEF.has(prevKw)) { o += `<span class="dn">${esc(w)}</span>`; prevKw = ''; }
      else {
        const last = w.split('.').pop();
        if (DECL && shortName.has(last) && (last.length > 3 || last.includes('_'))) o += `<span class="r${/^[A-Z]/.test(last) ? ' t' : ''}" data-r="${esc(last)}">${esc(w)}</span>`;
        else o += /^[A-Z]/.test(w) ? `<span class="t">${esc(w)}</span>` : esc(w);
        prevKw = '';
      }
      i += w.length; continue;
    }
    NUM.lastIndex = i; m = NUM.exec(src); if (m) { o += `<span class="s">${m[0]}</span>`; i += m[0].length; continue; }
    OPR.lastIndex = i; m = OPR.exec(src); if (m) { o += `<span class="o">${esc(m[0])}</span>`; i += m[0].length; continue; }
    if (c !== ' ' && c !== '\n' && c !== '\t' && c !== '@' && c !== '[' && c !== ']') prevKw = prevKw === 'instance' ? prevKw : prevKw;
    o += esc(c); i++;
  }
  return o;
}

/* ---------- viewer ---------- */
let cur = null, quiet = false;
/* In the Stella Nova shell the shell owns the URL (#grh-explorer/f-...). The page then
   rewrites its own hash with replaceState (no hashchange, no frame history entry) and tells
   the shell with parent.snNav, which pushes one entry. Back then reaches route() through the
   shell. Standalone, the page sets location.hash itself. */
function setFileHash(h) {
  let nav = null;
  try { if (window.parent !== window && typeof window.parent.snNav === 'function') nav = window.parent.snNav; } catch (e) { /* other origin */ }
  if (nav) { try { history.replaceState(null, '', '#' + h); nav('#' + h); return; } catch (e) { /* fall through */ } }
  quiet = true; location.hash = h;
}
async function openPath(p, line, noScroll, noHash) {
  const f = byPath.get(p); if (!f) return;
  if (!noScroll) $('#code').scrollIntoView({ block: 'start' });
  $('#codeView').innerHTML = '<p class="empty">Loading ' + esc(f.g) + '…</p>';
  try { await loadGroup(f.g, n => { $('#codeView').firstChild.textContent = `Loading ${f.g}… ${kb(n)} of ${kb(SIZES[f.g] || 0)}`; }); }
  catch (e) { $('#codeView').innerHTML = '<p class="empty">This file did not load: ' + esc(e.message) + '</p>'; return; }
  renderFile(f, line);
  const h = hashOf(p); if (!noHash && location.hash !== '#' + h) setFileHash(h);
}
function renderFile(f, line) {
  cur = { f };
  const src = chunk[f.g].get(f.p) || '';
  document.querySelectorAll('#tree button.on').forEach(b => b.classList.remove('on'));
  const tb = document.querySelector(`#tree button[data-p="${CSS.escape(f.p)}"]`);
  if (tb) { tb.classList.add('on'); let d = tb.closest('details'); while (d) { d.open = true; d = d.parentElement.closest('details'); } const tr = $('#tree'), y = tb.offsetTop - tr.offsetTop; if (y < tr.scrollTop || y > tr.scrollTop + tr.clientHeight - 40) tr.scrollTop = y - 80; }
  const imps = f.i.map(m => byPath.has(modPath(m)) ? `<a data-p="${esc(modPath(m))}">${esc(m)}</a>` : `<a href="https://leanprover-community.github.io/mathlib4_docs/${esc(m.replace(/\./g, '/'))}.html" class="ext">${esc(m)}</a>`).join('');
  const by = (importedBy.get(f.p) || []).map(p => `<a data-p="${esc(p)}">${esc(p.replace(/^src\//, '').replace(/\.lean$/, '').replace(/\//g, '.'))}</a>`).join('');
  const own = DECL ? DECL.filter(d => d[1] === f.idx) : [];
  const meta = FOLD[f.g];
  $('#head').innerHTML = `<div class="crumb"><span>${esc(f.p.replace(/\.lean$/, '')).replace(/[^/]+$/, s => '<b>' + s + '</b>')}.lean <span class="mut">· ${f.l} lines · ${f.n} declarations${meta ? ' · ' + esc(meta[0]) : ''}</span></span><button id="copy">Copy file</button></div>
   ${f.d ? `<p class="doc">${docHtml(f.d)}</p>` : ''}
   ${imps ? `<div class="chips"><span class="lbl">Imports</span>${imps}</div>` : ''}
   ${by ? `<div class="chips"><span class="lbl">Imported by</span>${by}</div>` : ''}
   ${own.length ? `<div class="chips"><span class="lbl">Declarations</span>${own.slice(0, 80).map(d => `<a data-l="${d[2]}">${esc(d[0])}</a>`).join('')}${own.length > 80 ? `<span class="lbl">and ${own.length - 80} more</span>` : ''}</div>` : ''}`;
  $('#copy').onclick = async () => { try { await navigator.clipboard.writeText(src); $('#copy').textContent = 'Copied'; } catch { $('#copy').textContent = 'Copy blocked'; } setTimeout(() => { const b = $('#copy'); if (b) b.textContent = 'Copy file'; }, 1600); };
  const lines = hl(src).split('\n');
  $('#codeView').innerHTML = lines.map((l, i) => `<div id="L${i + 1}"><span class="ln">${i + 1}</span><span>${l || ' '}</span></div>`).join('');
  $('#codeView').scrollTop = 0;
  if (line) goLine(line);
}
function goLine(n) {
  const el = document.getElementById('L' + n); if (!el) return;
  const cv = $('#codeView'); cv.scrollTop = el.offsetTop - cv.offsetTop - 60;
  document.querySelectorAll('.code .flash').forEach(e => e.classList.remove('flash'));
  for (let k = 0; k < 3; k++) { const e = document.getElementById('L' + (n + k)); if (e) e.classList.add('flash'); }
}
$('#head').addEventListener('click', e => { const a = e.target.closest('a[data-p],a[data-l]'); if (!a) return; e.preventDefault(); a.dataset.p ? openPath(a.dataset.p, 0, true) : goLine(+a.dataset.l); });
$('#codeView').addEventListener('click', e => {
  const r = e.target.closest('.r'); if (!r || !DECL) return;
  const ids = shortName.get(r.dataset.r) || []; if (!ids.length) return;
  const here = ids.find(i => DECL[i][1] === cur.f.idx), d = DECL[here !== undefined ? here : ids[0]];
  const f = MAN[d[1]]; f === cur.f ? goLine(d[2]) : openPath(f.p, d[2], true);
});

/* ---------- search ---------- */
let mode = 'decl', allLoaded = false;
$('#mDecl').onclick = () => { mode = 'decl'; $('#mDecl').setAttribute('aria-pressed', 'true'); $('#mText').setAttribute('aria-pressed', 'false'); $('#q').placeholder = 'Search declarations, e.g. star_inequality'; search(); };
$('#mText').onclick = async () => {
  mode = 'text'; $('#mText').setAttribute('aria-pressed', 'true'); $('#mDecl').setAttribute('aria-pressed', 'false'); $('#q').placeholder = 'Search all 7 MB of source';
  if (!allLoaded) {
    const pr = $('#prog'); pr.hidden = false; const tot = Object.values(SIZES).reduce((a, b) => a + b, 0); let done = 0;
    for (const g of Object.keys(SIZES)) { if (!chunk[g]) await loadGroup(g, n => { pr.firstChild.style.width = ((done + n) / tot * 100) + '%'; }); done += SIZES[g]; pr.firstChild.style.width = (done / tot * 100) + '%'; }
    allLoaded = true; setTimeout(() => pr.hidden = true, 400);
  }
  search();
};
let sT = 0;
$('#q').addEventListener('input', () => { clearTimeout(sT); sT = setTimeout(search, 180); });
async function search() {
  const q = $('#q').value.trim(), hits = $('#hits');
  if (q.length < 2) { hits.hidden = true; $('#tree').hidden = false; return; }
  hits.hidden = false; $('#tree').hidden = true;
  let out = [];
  if (mode === 'decl') {
    await loadDecls(); const ql = q.toLowerCase();
    const r = []; for (const d of DECL) { const k = d[0].toLowerCase().indexOf(ql); if (k >= 0) r.push([k === 0 ? 0 : 1, d[0].length, d]); }
    r.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    out = r.slice(0, 200).map(([, , d]) => `<button data-p="${esc(MAN[d[1]].p)}" data-l="${d[2]}">${esc(d[0])}<small>${esc(d[3])} · ${esc(MAN[d[1]].p.replace(/^src\//, ''))}:${d[2]}</small></button>`);
    if (!r.length) out = ['<p class="empty">No declaration matches.</p>'];
    else out.unshift(`<p class="mut" style="padding:6px 12px;margin:0;font-size:13.5px">${r.length} declarations</p>`);
  } else {
    if (!allLoaded) return;
    const ql = q.toLowerCase(); let cnt = 0;
    for (const f of MAN) {
      const src = chunk[f.g].get(f.p); if (!src || src.toLowerCase().indexOf(ql) < 0) continue;
      const ls = src.split('\n');
      for (let i = 0; i < ls.length && out.length < 300; i++) if (ls[i].toLowerCase().includes(ql)) { cnt++; out.push(`<button data-p="${esc(f.p)}" data-l="${i + 1}"><code>${esc(ls[i].trim().slice(0, 140))}</code><small>${esc(f.p.replace(/^src\//, ''))}:${i + 1}</small></button>`); }
    }
    out.unshift(`<p class="mut" style="padding:6px 12px;margin:0;font-size:13.5px">${out.length >= 300 ? 'First 300 lines' : out.length + ' lines'}</p>`);
  }
  hits.innerHTML = out.join('');
}
$('#hits').addEventListener('click', e => { const b = e.target.closest('button[data-p]'); if (b) openPath(b.dataset.p, +b.dataset.l, true); });

/* ---------- routing ---------- */
function route() {
  if (quiet) { quiet = false; return; }
  const h = location.hash.slice(1);
  if (h.startsWith('f-') && MAN.length) { const p = MAN.find(f => hashOf(f.p) === h); if (p) openPath(p.p, 0); }
}
addEventListener('hashchange', route);

/* ---------- start ---------- */
buildAtlas();
$('#thms').innerHTML = THM.map(([n, t, code, links]) => `<div class="thm"><h3>${esc(t)}</h3><code style="color:var(--acc)">${esc(n)}</code>${wl(links)}<pre>${hl(code)}</pre></div>`).join('');
buildLab();
const labRO = new ResizeObserver(() => { drawAbs(); }); labRO.observe($('#absCv'));
if (RM) redrawStatic(); else requestAnimationFrame(loop);
if (!location.hash.startsWith('#f-')) setTimeout(() => { if (!cur && MAN.length) openPath('src/New/Main.lean', 0, true, true); }, 1500);

/* ---------- screensaver hook (window.snSaver) ----------
   The shell calls enter({calm, seconds, caption, seed}) and exit(). The hook adds one
   full-window canvas (#ghSaver) and hides the page (html.gh-saver). It traces the path of
   zeta(1/2+it), or of an L-function for a small character, for a seeded shuffle of shots.
   Each shot lasts 5 to 12 s and has its own window of t. A coral ring pulses at the origin
   each time the head passes a zero. The plot sits in the clear band of the shell label
   plate (plateBand from lib/saver-clear.js). calm: the trace takes the whole shot, so it is
   slower and the head is dimmer. grep -n 'snSaver' */
let ghBand = null;
import('../../lib/saver-clear.js').then(m => { ghBand = m.plateBand; }).catch(() => {});
let ghTimer = 0, ghRaf = 0, ghCv = null, ghOn = false;
function ghRng(seed) { let a = (seed >>> 0) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const GH_SHOTS = [
  { name: 'zeta', ch: () => [[1, 0]], win: r => { const t0 = [0, 0, 30, 60][Math.floor(r() * 4)]; return [t0, t0 + 40 + r() * 20]; } },
  ...[3, 4, 5, 7].map(N => ({ name: 'L mod ' + N, ch: r => { const cs = LF.characters(N).filter(c => c.some(v => v[1] || (v[0] !== 1 && v[0] !== 0))); return cs[Math.floor(r() * cs.length)] || LF.characters(N)[0]; },
    win: r => { const T = 30 + r() * 15; return [-T, T]; } })),
];
function ghMakeShot(r) {
  const k = GH_SHOTS[Math.floor(r() * GH_SHOTS.length)], ch = k.ch(r), [a, b] = k.win(r), n = 2400, pts = [];
  for (let i = 0; i <= n; i++) { const t = a + (b - a) * i / n, v = LF.L(0.5, t, ch, 30); pts.push([v[0], v[1]]); }
  const mag = pts.map(p => Math.hypot(p[0], p[1])), zeros = [];
  for (let i = 1; i < n; i++) if (mag[i] < mag[i - 1] && mag[i] <= mag[i + 1] && mag[i] < 0.09) zeros.push(i);
  let x0 = 0, x1 = 0, y0 = 0, y1 = 0; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  return { pts, zeros, box: [x0, x1, y0, y1], dur: 5000 + r() * 7000, mirror: r() < .5 };
}
function ghFrame(cv, shot, now, t0, calm) {
  const x = cv.getContext('2d'), d = cv.width / (innerWidth || 1), W = innerWidth, H = innerHeight;
  x.setTransform(d, 0, 0, d, 0, 0);
  x.fillStyle = '#0d1417'; x.fillRect(0, 0, W, H);
  const band = ghBand ? ghBand(H) : null, top = band ? band.t : H * .08, bot = band ? band.b : H * .08, pw = band ? Math.min(W, band.w) : W;
  const bx = (W - pw) / 2 + pw * .06, bw = pw * .88, by = top, bh = Math.max(40, H - top - bot);
  const [x0, x1, y0, y1] = shot.box, sc = Math.min(bw / (x1 - x0 || 1), bh / (y1 - y0 || 1));
  const ox = bx + bw / 2 - sc * (x0 + x1) / 2, oy = by + bh / 2 + sc * (y0 + y1) / 2, fl = shot.mirror ? -1 : 1;
  const X = v => W / 2 + fl * (ox + sc * v - W / 2), Y = v => oy - sc * v;
  const el = now - t0, run = shot.dur * (calm ? .95 : .62), frac = Math.min(1, el / run), n = shot.pts.length, head = Math.floor(frac * (n - 1));
  x.lineWidth = 1; x.strokeStyle = '#24353a'; x.beginPath(); x.moveTo(bx - 10, Y(0)); x.lineTo(bx + bw + 10, Y(0)); x.moveTo(X(0), by - 6); x.lineTo(X(0), by + bh + 6); x.stroke();
  x.lineJoin = 'round'; x.lineCap = 'round';
  x.strokeStyle = 'rgba(92,200,184,.42)'; x.lineWidth = 1.4; x.beginPath();
  for (let i = 0; i <= head; i++) { const p = shot.pts[i]; i ? x.lineTo(X(p[0]), Y(p[1])) : x.moveTo(X(p[0]), Y(p[1])); } x.stroke();
  const tail = 360, k = 6;
  for (let j = 0; j < k; j++) {
    const a = Math.max(0, head - tail + Math.floor(tail * j / k)), b = Math.max(0, head - tail + Math.floor(tail * (j + 1) / k));
    if (b <= a) continue;
    x.strokeStyle = `rgba(190,255,242,${((j + 1) / k) * (calm ? .55 : .9)})`; x.lineWidth = 1.4 + 1.6 * (j + 1) / k; x.beginPath();
    for (let i = a; i <= b; i++) { const p = shot.pts[i]; i === a ? x.moveTo(X(p[0]), Y(p[1])) : x.lineTo(X(p[0]), Y(p[1])); } x.stroke();
  }
  const hp = shot.pts[head], hx = X(hp[0]), hy = Y(hp[1]), g = x.createRadialGradient(hx, hy, 0, hx, hy, 18);
  g.addColorStop(0, 'rgba(220,255,248,.95)'); g.addColorStop(1, 'rgba(92,200,184,0)'); x.fillStyle = g; x.beginPath(); x.arc(hx, hy, 18, 0, 7); x.fill();
  x.strokeStyle = '#ff6a4d'; x.lineWidth = 2; x.beginPath(); x.arc(X(0), Y(0), 6, 0, 7); x.stroke();
  const per = shot.dur ? run / n : 1;
  for (const zi of shot.zeros) { if (zi > head) break; const age = (head - zi) * per; if (age < 1100) { const q = age / 1100; x.strokeStyle = `rgba(255,106,77,${1 - q})`; x.lineWidth = 2; x.beginPath(); x.arc(X(0), Y(0), 8 + 46 * q, 0, 7); x.stroke(); } }
  const fade = Math.min(1, el / 500); if (fade < 1) { x.fillStyle = `rgba(13,20,23,${1 - fade})`; x.fillRect(0, 0, W, H); }
  return el < shot.dur;
}
window.snSaver = {
  enter(opts = {}) {
    ghOn = true;
    document.documentElement.classList.add('gh-saver');
    const cv = ghCv = document.createElement('canvas'); cv.id = 'ghSaver'; document.body.appendChild(cv);
    const size = () => { const d = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(innerWidth * d); cv.height = Math.round(innerHeight * d); };
    size(); addEventListener('resize', size);
    cv._gh = size;
    const r = ghRng(Math.abs(Math.floor(opts.seed ?? Math.random() * 1e6))), calm = !!opts.calm && opts.calm !== 0;
    let shot = ghMakeShot(r), t0 = performance.now();
    const tick = now => {
      if (!ghOn) return;
      if (!ghFrame(cv, shot, now, t0, calm)) { shot = ghMakeShot(r); t0 = now; }
      ghRaf = requestAnimationFrame(tick);
    };
    ghRaf = requestAnimationFrame(tick);
    return { canvas: cv, warmupMs: 300 };
  },
  exit() {
    ghOn = false; cancelAnimationFrame(ghRaf); clearTimeout(ghTimer);
    if (ghCv) { removeEventListener('resize', ghCv._gh); ghCv.remove(); ghCv = null; }
    document.documentElement.classList.remove('gh-saver');
  },
};
}
