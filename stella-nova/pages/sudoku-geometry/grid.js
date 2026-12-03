// ============================================================================
//  SUDOKU GEOMETRY  ·  grid.js — draw one 9x9 grid on a canvas
// ----------------------------------------------------------------------------
//  drawGrid(g, box, spec) paints a grid into the rectangle box of a 2D
//  context. It is used by the page widgets (GridView) and by the saver.
//  The spec says what each cell shows; every field is optional:
//
//    digits[81]   digit or 0          given[81]   true: a clue (bold)
//    w[81]        weight: green > 0, orange < 0, deeper for |w| > 1
//    fill[81]     a CSS colour that replaces the weight colour
//    ink[81]      a digit colour      badge[81]   small text, top left
//    mark[81]     true: a ring on the cell (peers, the tapped cell)
//    rowLab[9], colLab[9], boxLab[9]  { text, color } house labels
//    labels       true: keep a margin at the left and top for rowLab/colLab
//
//  GridView wraps a canvas: it keeps the backing store at the device pixel
//  ratio, redraws on resize, and maps a tap to { cell } or { house }.
//
//  GREP MAP
//    grep -n 'export function drawGrid'   the painter
//    grep -n 'export function layoutGrid' cell size and margins
//    grep -n 'export class GridView'      the DOM wrapper and taps
// ============================================================================

export const COL = {
  bg: '#0c0f17', cell: '#121622', line: 'rgba(170,180,220,0.16)', thick: 'rgba(200,210,245,0.62)',
  ink: '#e6e9f2', dim: '#7e869a', plus: [134, 220, 124], minus: [255, 154, 98],
  m1: '#62c4ff', m2: '#ff9a62', m3: '#86dc7c', m4: '#e889dc', m5: '#ffd666', m6: '#a8a4ff',
};

const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export function layoutGrid(box, labels) {
  const m = labels ? 0.62 : 0;                 // margin in cells
  const cs = Math.max(4, Math.min(box.w, box.h) / (9 + m));
  const side = cs * (9 + m);
  const x0 = box.x + (box.w - side) / 2 + m * cs, y0 = box.y + (box.h - side) / 2 + m * cs;
  return { cs, x0, y0, m: m * cs };
}

export function drawGrid(g, box, spec = {}) {
  const L = layoutGrid(box, spec.labels), { cs, x0, y0 } = L;
  g.save();
  g.fillStyle = COL.cell; g.fillRect(x0, y0, 9 * cs, 9 * cs);
  for (let i = 0; i < 81; i++) {
    const x = x0 + (i % 9) * cs, y = y0 + Math.floor(i / 9) * cs;
    let f = spec.fill && spec.fill[i];
    const w = spec.w ? spec.w[i] : 0;
    if (!f && w) f = rgba(w > 0 ? COL.plus : COL.minus, Math.min(0.9, 0.34 + 0.2 * (Math.abs(w) - 1)));
    if (f) { g.fillStyle = f; g.fillRect(x, y, cs, cs); }
    if (spec.mark && spec.mark[i]) {
      g.strokeStyle = spec.mark[i] === 2 ? COL.m5 : 'rgba(230,235,255,0.75)'; g.lineWidth = Math.max(1.5, cs * 0.07);
      g.strokeRect(x + cs * 0.1, y + cs * 0.1, cs * 0.8, cs * 0.8);
    }
  }
  // thin lines, then box lines
  g.lineWidth = Math.max(1, cs * 0.025); g.strokeStyle = COL.line; g.beginPath();
  for (let k = 1; k < 9; k++) if (k % 3) {
    g.moveTo(x0 + k * cs, y0); g.lineTo(x0 + k * cs, y0 + 9 * cs);
    g.moveTo(x0, y0 + k * cs); g.lineTo(x0 + 9 * cs, y0 + k * cs);
  }
  g.stroke();
  g.lineWidth = Math.max(1.5, cs * 0.06); g.strokeStyle = COL.thick; g.beginPath();
  for (let k = 0; k <= 9; k += 3) {
    g.moveTo(x0 + k * cs, y0); g.lineTo(x0 + k * cs, y0 + 9 * cs);
    g.moveTo(x0, y0 + k * cs); g.lineTo(x0 + 9 * cs, y0 + k * cs);
  }
  g.stroke();
  // digits and badges
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 81; i++) {
    const x = x0 + (i % 9) * cs, y = y0 + Math.floor(i / 9) * cs;
    const d = spec.digits ? spec.digits[i] : 0;
    if (d) {
      const giv = spec.given && spec.given[i];
      g.font = `${giv ? 600 : 400} ${Math.round(cs * 0.56)}px Inter, system-ui, sans-serif`;
      g.fillStyle = (spec.ink && spec.ink[i]) || (spec.given && !giv ? COL.m1 : COL.ink);
      g.fillText(String(d), x + cs / 2, y + cs * 0.54);
    }
    const b = spec.badge && spec.badge[i];
    if (b) {
      g.font = `600 ${Math.round(cs * 0.26)}px Inter, system-ui, sans-serif`;
      g.textAlign = 'left'; g.fillStyle = 'rgba(240,242,250,0.9)';
      g.fillText(b, x + cs * 0.08, y + cs * 0.18);
      g.textAlign = 'center';
    }
  }
  // house labels
  if (spec.labels) {
    g.font = `600 ${Math.round(cs * 0.34)}px Inter, system-ui, sans-serif`;
    for (let k = 0; k < 9; k++) {
      const rl = spec.rowLab && spec.rowLab[k], cl = spec.colLab && spec.colLab[k];
      g.fillStyle = rl && rl.color || COL.dim; g.fillText(rl ? rl.text : String(k + 1), x0 - L.m / 2, y0 + (k + 0.5) * cs);
      g.fillStyle = cl && cl.color || COL.dim; g.fillText(cl ? cl.text : String(k + 1), x0 + (k + 0.5) * cs, y0 - L.m / 2);
    }
  }
  if (spec.boxLab) {
    g.font = `700 ${Math.round(cs * 0.3)}px Inter, system-ui, sans-serif`;
    for (let b = 0; b < 9; b++) {
      const t = spec.boxLab[b]; if (!t) continue;
      const bx = x0 + (3 * (b % 3) + 3) * cs, by = y0 + 3 * Math.floor(b / 3) * cs;
      const tw = g.measureText(t.text).width + cs * 0.3, th = cs * 0.42;
      g.fillStyle = 'rgba(8,10,16,0.9)'; g.fillRect(bx - tw - cs * 0.06, by + cs * 0.06, tw, th);
      g.strokeStyle = t.color; g.lineWidth = 1; g.strokeRect(bx - tw - cs * 0.06, by + cs * 0.06, tw, th);
      g.fillStyle = t.color; g.fillText(t.text, bx - tw / 2 - cs * 0.06, by + cs * 0.06 + th / 2 + 1);
    }
  }
  g.restore();
  return L;
}

export class GridView {
  constructor(canvas, { labels = false, onTap = null } = {}) {
    this.canvas = canvas; this.labels = labels; this.spec = { labels }; this.onTap = onTap; this.L = null;
    const ro = new ResizeObserver(() => this.draw());
    ro.observe(canvas);
    if (onTap) {
      canvas.style.touchAction = 'manipulation';
      canvas.addEventListener('pointerup', e => {
        const t = this.hit(e.clientX, e.clientY);
        if (t) onTap(t);
      });
      canvas.style.cursor = 'pointer';
    }
  }
  set(spec) { this.spec = Object.assign({ labels: this.labels }, spec); this.draw(); }
  draw() {
    const c = this.canvas, r = c.getBoundingClientRect(), dpr = Math.min(3, devicePixelRatio || 1);
    if (!r.width) return;
    const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, r.width, r.height);
    this.L = drawGrid(g, { x: 2, y: 2, w: r.width - 4, h: r.height - 4 }, this.spec);
  }
  // Screen point -> { cell } inside the grid, { house } in the row or
  // column margin, or null.
  hit(px, py) {
    if (!this.L) return null;
    const r = this.canvas.getBoundingClientRect(), { cs, x0, y0, m } = this.L;
    const u = (px - r.left - x0) / cs, v = (py - r.top - y0) / cs;
    if (u >= 0 && u < 9 && v >= 0 && v < 9) return { cell: 9 * Math.floor(v) + Math.floor(u) };
    if (m && u < 0 && u >= -m / cs - 0.2 && v >= 0 && v < 9) return { house: Math.floor(v) };
    if (m && v < 0 && v >= -m / cs - 0.2 && u >= 0 && u < 9) return { house: 9 + Math.floor(u) };
    return null;
  }
}
