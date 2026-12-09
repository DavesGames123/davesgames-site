// ============================================================================
//  TRELLIS.2  ·  equations.js — TeX in the article
// ----------------------------------------------------------------------------
//  Typesets each .sci-eq box as MathJax SVG through lib/sci-math.js. The
//  colours are set in the TeX with \class{mN}{...}: m1 dual vertex,
//  m2 boundary term, m3 regulariser, m5 material, m6 latent. If MathJax
//  does not load, the TeX stays with class "raw".
// ============================================================================
import { typeset } from '../../lib/sci-math.js';

const boxes = [...document.querySelectorAll('.sci-eq[data-tex]')];
Promise.all(boxes.map(el => typeset(el, el.dataset.tex, { rules: [] }))).catch(err => console.error('[math]', err));
