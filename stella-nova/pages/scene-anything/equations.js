// ============================================================================
//  SceneAnything  ·  equations.js — TeX in the article
// ----------------------------------------------------------------------------
//  Typesets each .sci-eq box as MathJax SVG through lib/sci-math.js. The
//  colours are set in the TeX with \class{mN}{...}: m3 recipe (L0),
//  m1 fitted instance (L1), m2 part by part (L2), m5 fit test, m6 camera
//  model. If MathJax does not load, the TeX stays with class "raw".
// ============================================================================
import { typeset } from '../../lib/sci-math.js';

const boxes = [...document.querySelectorAll('.sci-eq[data-tex]')];
Promise.all(boxes.map(el => typeset(el, el.dataset.tex, { rules: [] }))).catch(err => console.error('[math]', err));
