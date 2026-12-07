// ============================================================================
//  ZIGZAG NEEDLEPOINT  ·  quantize.js — colour reduction and chart arithmetic
// ----------------------------------------------------------------------------
//  Pure logic, no DOM. Our own code (an independent implementation).
//  Turns RGBA pixels into a stitch grid with a limited thread palette.
//
//  GREP MAP
//    grep -n 'boxResample'   pixels -> stitch grid (box average, alpha on white)
//    grep -n 'medianCut'     palette by median cut
//    grep -n 'kmeans'        palette by k-means (seeded, k-means++ start)
//    grep -n 'nearest'       nearest palette colour (weighted RGB)
//    grep -n 'mapToPalette'  grid -> palette indices, with optional dithering
//    grep -n 'reduce'        the whole pipeline: grid + options -> {palette,index,counts}
//    grep -n 'gridSizeFor'   stitch grid height from width and image aspect
//    grep -n 'finishedSize'  stitches + mesh count -> cm and inches
//    grep -n 'chartLayout'   pixel size of a chart image
// ============================================================================

export const CM_PER_INCH = 2.54;
export const MESH_COUNTS = [10, 12, 13, 14, 16, 18];

export function hexOf(rgb) {
  return '#' + rgb.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

// Stitch grid height for a given width, keeping the picture's shape.
export function gridSizeFor(srcW, srcH, gridW) {
  const w = Math.max(1, Math.round(gridW));
  const h = Math.max(1, Math.round(w * srcH / srcW));
  return { w, h };
}

// Box-average RGBA source (w x h) down (or up) to gw x gh. Alpha is composited
// on white. Returns Uint8ClampedArray of gw*gh*3.
export function boxResample(rgba, w, h, gw, gh) {
  const out = new Uint8ClampedArray(gw * gh * 3);
  const sx = w / gw, sy = h / gh;
  for (let gy = 0; gy < gh; gy++) {
    const y0 = gy * sy, y1 = (gy + 1) * sy;
    for (let gx = 0; gx < gw; gx++) {
      const x0 = gx * sx, x1 = (gx + 1) * sx;
      let r = 0, g = 0, b = 0, wt = 0;
      const ya = Math.floor(y0), yb = Math.min(h - 1, Math.ceil(y1) - 1);
      const xa = Math.floor(x0), xb = Math.min(w - 1, Math.ceil(x1) - 1);
      for (let y = ya; y <= yb; y++) {
        const wy = Math.min(y + 1, y1) - Math.max(y, y0);
        if (wy <= 0) continue;
        for (let x = xa; x <= xb; x++) {
          const wx = Math.min(x + 1, x1) - Math.max(x, x0);
          if (wx <= 0) continue;
          const k = wx * wy, p = (y * w + x) * 4, a = rgba[p + 3] / 255;
          r += k * (rgba[p] * a + 255 * (1 - a));
          g += k * (rgba[p + 1] * a + 255 * (1 - a));
          b += k * (rgba[p + 2] * a + 255 * (1 - a));
          wt += k;
        }
      }
      const o = (gy * gw + gx) * 3;
      if (wt > 0) { out[o] = r / wt; out[o + 1] = g / wt; out[o + 2] = b / wt; }
      else { out[o] = out[o + 1] = out[o + 2] = 255; }
    }
  }
  return out;
}

// Squared distance, "redmean" weighted, a cheap stand-in for perceptual distance.
function dist2(r1, g1, b1, r2, g2, b2) {
  const rm = (r1 + r2) / 2, dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
  return (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
}

export function nearest(palette, r, g, b) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const p = palette[i], d = dist2(r, g, b, p[0], p[1], p[2]);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

// Median cut. rgb is a flat array of n*3. Returns up to `colors` [r,g,b] entries.
export function medianCut(rgb, colors) {
  const n = rgb.length / 3;
  const all = new Array(n);
  for (let i = 0; i < n; i++) all[i] = i;
  const rangeOf = idx => {
    let lo = [255, 255, 255], hi = [0, 0, 0];
    for (const i of idx) for (let c = 0; c < 3; c++) {
      const v = rgb[i * 3 + c];
      if (v < lo[c]) lo[c] = v;
      if (v > hi[c]) hi[c] = v;
    }
    let ch = 0, best = -1;
    for (let c = 0; c < 3; c++) if (hi[c] - lo[c] > best) { best = hi[c] - lo[c]; ch = c; }
    return { ch, range: best };
  };
  let boxes = [{ idx: all, ...rangeOf(all) }];
  while (boxes.length < colors) {
    let bi = -1, bs = 0;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.idx.length < 2 || b.range <= 0) continue;
      const score = b.range * Math.sqrt(b.idx.length);
      if (score > bs) { bs = score; bi = i; }
    }
    if (bi < 0) break;
    const b = boxes[bi], ch = b.ch;
    const sorted = b.idx.slice().sort((p, q) => rgb[p * 3 + ch] - rgb[q * 3 + ch]);
    const mid = sorted.length >> 1;
    const A = sorted.slice(0, mid), B = sorted.slice(mid);
    boxes.splice(bi, 1, { idx: A, ...rangeOf(A) }, { idx: B, ...rangeOf(B) });
  }
  const assign = new Uint16Array(n);
  boxes.forEach((b, bi) => { for (const i of b.idx) assign[i] = bi; });
  const pal = boxes.map(b => {
    let r = 0, g = 0, bl = 0;
    for (const i of b.idx) { r += rgb[i * 3]; g += rgb[i * 3 + 1]; bl += rgb[i * 3 + 2]; }
    const m = b.idx.length;
    return [Math.round(r / m), Math.round(g / m), Math.round(bl / m)];
  });
  pal.assign = assign; // which box each pixel fell in (every box is non-empty)
  return pal;
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// k-means with k-means++ seeding. Deterministic for a given seed.
export function kmeans(rgb, colors, iterations = 12, seed = 7) {
  const n = rgb.length / 3, rnd = mulberry32(seed);
  const k = Math.min(colors, n);
  const cent = [];
  const first = Math.floor(rnd() * n);
  cent.push([rgb[first * 3], rgb[first * 3 + 1], rgb[first * 3 + 2]]);
  const d = new Float64Array(n).fill(Infinity);
  while (cent.length < k) {
    const c = cent[cent.length - 1];
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const v = dist2(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2], c[0], c[1], c[2]);
      if (v < d[i]) d[i] = v;
      sum += d[i];
    }
    if (sum <= 0) break;
    let t = rnd() * sum, pick = n - 1;
    for (let i = 0; i < n; i++) { t -= d[i]; if (t <= 0) { pick = i; break; } }
    cent.push([rgb[pick * 3], rgb[pick * 3 + 1], rgb[pick * 3 + 2]]);
  }
  const assign = new Int32Array(n);
  for (let it = 0; it < iterations; it++) {
    const sum = cent.map(() => [0, 0, 0, 0]);
    let moved = 0;
    for (let i = 0; i < n; i++) {
      const j = nearest(cent, rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
      if (assign[i] !== j) { assign[i] = j; moved++; }
      const s = sum[j];
      s[0] += rgb[i * 3]; s[1] += rgb[i * 3 + 1]; s[2] += rgb[i * 3 + 2]; s[3]++;
    }
    for (let j = 0; j < cent.length; j++) {
      const s = sum[j];
      if (s[3] > 0) cent[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
    }
    if (!moved && it > 0) break;
  }
  return cent.map(c => c.map(Math.round));
}

// Map a gw x gh RGB grid onto a palette. dither: 'none' or 'floyd'. Returns Uint16Array.
export function mapToPalette(rgb, gw, gh, palette, dither = 'none') {
  const idx = new Uint16Array(gw * gh);
  if (dither !== 'floyd') {
    for (let i = 0; i < gw * gh; i++) idx[i] = nearest(palette, rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
    return idx;
  }
  const buf = new Float32Array(rgb.length);
  for (let i = 0; i < rgb.length; i++) buf[i] = rgb[i];
  const spread = (x, y, er, eg, eb, f) => {
    if (x < 0 || x >= gw || y >= gh) return;
    const o = (y * gw + x) * 3;
    buf[o] += er * f; buf[o + 1] += eg * f; buf[o + 2] += eb * f;
  };
  for (let y = 0; y < gh; y++) {
    const ltr = y % 2 === 0, dx = ltr ? 1 : -1;
    for (let s = 0; s < gw; s++) {
      const x = ltr ? s : gw - 1 - s, o = (y * gw + x) * 3;
      const r = Math.max(0, Math.min(255, buf[o])), g = Math.max(0, Math.min(255, buf[o + 1])), b = Math.max(0, Math.min(255, buf[o + 2]));
      const j = nearest(palette, r, g, b);
      idx[y * gw + x] = j;
      const p = palette[j], er = r - p[0], eg = g - p[1], eb = b - p[2];
      spread(x + dx, y, er, eg, eb, 7 / 16);
      spread(x - dx, y + 1, er, eg, eb, 3 / 16);
      spread(x, y + 1, er, eg, eb, 5 / 16);
      spread(x + dx, y + 1, er, eg, eb, 1 / 16);
    }
  }
  return idx;
}

// Whole pipeline. opts: {colors, method:'median'|'kmeans', dither:'none'|'floyd'}.
// Returns {w,h,palette:[[r,g,b]...] by count desc, index:Uint16Array, counts:[...]}.
export function reduce(rgb, gw, gh, opts = {}) {
  const colors = Math.max(1, Math.min(64, Math.round(opts.colors || 12)));
  let pal = opts.method === 'kmeans' ? kmeans(rgb, colors) : medianCut(rgb, colors);
  let index = (opts.method !== 'kmeans' && opts.dither !== 'floyd' && pal.assign)
    ? Uint16Array.from(pal.assign)
    : mapToPalette(rgb, gw, gh, pal, opts.dither || 'none');
  const counts0 = new Array(pal.length).fill(0);
  for (const v of index) counts0[v]++;
  const order = counts0.map((c, i) => i).filter(i => counts0[i] > 0).sort((a, b) => counts0[b] - counts0[a]);
  const remap = new Array(pal.length).fill(-1);
  order.forEach((old, ni) => { remap[old] = ni; });
  const palette = order.map(i => pal[i]);
  for (let i = 0; i < index.length; i++) index[i] = remap[index[i]];
  return { w: gw, h: gh, palette, index, counts: order.map(i => counts0[i]) };
}

// Finished size of the stitched area (no margin) at `mesh` holes per inch.
export function finishedSize(stitchW, stitchH, mesh) {
  const wIn = stitchW / mesh, hIn = stitchH / mesh;
  return { wIn, hIn, wCm: wIn * CM_PER_INCH, hCm: hIn * CM_PER_INCH };
}

// Canvas to buy: the stitched area plus a margin on each side (inches).
export function canvasSize(stitchW, stitchH, mesh, marginIn = 2) {
  const s = finishedSize(stitchW, stitchH, mesh);
  return { wIn: s.wIn + 2 * marginIn, hIn: s.hIn + 2 * marginIn, wCm: (s.wIn + 2 * marginIn) * CM_PER_INCH, hCm: (s.hIn + 2 * marginIn) * CM_PER_INCH };
}

// Pixel size of a chart image: cell px, a left/top ruler band, and a margin.
export function chartLayout(gw, gh, cell, ruler = 28, pad = 8) {
  return { cell, ruler, pad, gridX: pad + ruler, gridY: pad + ruler, width: pad * 2 + ruler + gw * cell, height: pad * 2 + ruler + gh * cell };
}
