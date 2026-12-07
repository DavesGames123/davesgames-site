// ============================================================================
//  ZIGZAG NEEDLEPOINT  ·  stitch.js — stitch geometry and the live-demo fields
// ----------------------------------------------------------------------------
//  Pure logic, no DOM. Our own code, an independent implementation of ideas
//  seen in zigzag (github.com/simpsoka/zigzag, Apache-2.0): fills in shapes,
//  cross-stitch on a cell grid, tartan stripes with a mirrored sett, a fade
//  to bare cloth. Nothing here is copied from that Rust code.
//
//  Coordinates are in cells (1 cell = the gap between two canvas holes).
//  A stitch is {x1,y1,x2,y2,w,c} : thread from hole to hole, width w in
//  cells, c = palette index. y runs down.
//
//  GREP MAP
//    grep -n 'STITCH_TYPES'   the stitches the live demo offers
//    grep -n 'SHAPES'         shapes and shapeMask
//    grep -n 'PATTERNS'       colour fields (tartan, stripes, argyle...)
//    grep -n 'PALETTES'       generic named colour sets (no thread brands)
//    grep -n 'tartanIndex'    mirrored sett -> stripe index
//    grep -n 'buildGrid'      live parameters -> cell grid
//    grep -n 'layoutStitches' grid -> stitch list
//    grep -n 'shade'          lighten / darken a hex colour
// ============================================================================

export const FULL_WIDTH = Math.SQRT1_2; // thread width (cells) that exactly fills a diagonal row

export const STITCH_TYPES = [
  { id: 'tent', label: 'Tent (one diagonal)', hint: 'The classic needlepoint stitch: one slanted stitch over one mesh crossing.' },
  { id: 'half', label: 'Half-cross (thin)', hint: 'Looks like tent on the front but uses less thread, so the canvas shows through.' },
  { id: 'cross', label: 'Cross stitch', hint: 'Two diagonals, an X in every cell.' },
  { id: 'upcross', label: 'Upright cross', hint: 'A plus sign: one straight stitch across, one up and down.' },
  { id: 'gobelin', label: 'Gobelin (straight, over 2)', hint: 'Vertical stitches two cells tall, side by side.' },
  { id: 'bargello', label: 'Bargello (straight, over 4, stepped)', hint: 'Tall vertical stitches that step up and down by one, the flame pattern.' },
];

export const SLANTS = [
  { id: '/', label: 'Slant /' },
  { id: '\\', label: 'Slant \\' },
  { id: 'alt', label: 'Alternate rows' },
];

export const SHAPES = [
  { id: 'heart', label: 'Heart' },
  { id: 'circle', label: 'Circle' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'star', label: 'Star' },
  { id: 'rect', label: 'Rounded square' },
  { id: 'full', label: 'Whole canvas' },
];

export const PATTERNS = [
  { id: 'tartan', label: 'Tartan (mirrored sett)' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'argyle', label: 'Argyle diamonds' },
  { id: 'gradient', label: 'Gradient bands' },
  { id: 'solid', label: 'One colour' },
];

// Generic named colours. These are plain colour names, not a thread-brand chart.
export const PALETTES = [
  { id: 'heritage', label: 'Heritage', colors: [['Navy', '#1f2f5c'], ['Crimson', '#b3202f'], ['Forest green', '#2b6a46'], ['Gold', '#e0b030'], ['Ivory', '#f1ead6'], ['Charcoal', '#33343a']] },
  { id: 'sunset', label: 'Sunset', colors: [['Plum', '#5a2a6b'], ['Rose', '#d6456c'], ['Orange', '#f08a2c'], ['Amber', '#f7c948'], ['Cream', '#fbefcf'], ['Wine', '#7d1f3a']] },
  { id: 'ocean', label: 'Ocean', colors: [['Deep blue', '#0e3b6e'], ['Teal', '#1c8c9a'], ['Aqua', '#6fd0c7'], ['Sand', '#eadbb0'], ['Coral', '#ef6f5e'], ['White', '#f6f8f8']] },
  { id: 'meadow', label: 'Meadow', colors: [['Moss', '#4a6a2a'], ['Leaf green', '#7fb23a'], ['Butter', '#f2dc6b'], ['Lilac', '#9b7bc9'], ['Sky', '#8cc7ea'], ['Bark', '#5a4030']] },
  { id: 'mono', label: 'Black and white', colors: [['Black', '#15151a'], ['Dark grey', '#5a5c66'], ['Silver', '#aeb0ba'], ['White', '#f4f4f2'], ['Grey', '#80828c'], ['Pale grey', '#d6d7dc']] },
];

export const CANVAS_COLORS = [
  { id: 'ecru', label: 'Ecru', bg: '#e9dfc4', line: '#cdbf9b' },
  { id: 'white', label: 'White', bg: '#f4f4f0', line: '#d4d4cc' },
  { id: 'black', label: 'Black', bg: '#1b1b20', line: '#34343c' },
  { id: 'navy', label: 'Navy', bg: '#1d2748', line: '#31406e' },
];

// ---- colour helpers --------------------------------------------------------
export function parseHex(h) {
  const s = h.replace('#', '');
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}
// f in -1..1 : negative darkens toward black, positive lightens toward white.
export function shade(hex, f) {
  const c = parseHex(hex);
  const t = f < 0 ? 0 : 255, k = Math.abs(f);
  return '#' + c.map(v => Math.round(v + (t - v) * k).toString(16).padStart(2, '0')).join('');
}

// ---- shapes ----------------------------------------------------------------
// Is the cell centre (x+.5, y+.5) inside the shape drawn in a gw x gh grid?
export function shapeMask(shape, x, y, gw, gh) {
  const u = ((x + 0.5) / gw) * 2 - 1, v = ((y + 0.5) / gh) * 2 - 1; // -1..1
  switch (shape) {
    case 'full': return true;
    case 'circle': return u * u + v * v <= 0.92;
    case 'diamond': return Math.abs(u) + Math.abs(v) <= 0.95;
    case 'rect': {
      const a = Math.abs(u), b = Math.abs(v), r = 0.3;
      if (a <= 0.92 - r || b <= 0.92 - r) return a <= 0.92 && b <= 0.92;
      return (a - (0.92 - r)) ** 2 + (b - (0.92 - r)) ** 2 <= r * r;
    }
    case 'star': {
      const ang = Math.atan2(v, u) + Math.PI / 2, rad = Math.hypot(u, v);
      const k = 5, m = (ang * k / (2 * Math.PI)) % 1;
      const t = Math.abs((m < 0 ? m + 1 : m) - 0.5) * 2; // 0 at a point, 1 at a notch
      return rad <= 0.95 * (1 - 0.58 * t);
    }
    case 'heart': {
      const X = u * 1.25, Y = -v * 1.25 + 0.25;
      const q = X * X + Y * Y - 1;
      return q * q * q - X * X * Y * Y * Y <= 0;
    }
    default: return true;
  }
}

// ---- colour fields ---------------------------------------------------------
// Sett: widths (in stitches) per palette colour, mirrored to be symmetric.
export function tartanSett(nColors, scale) {
  const base = [6, 2, 5, 1, 3, 2].slice(0, Math.max(2, Math.min(nColors, 6)));
  const out = [];
  for (let i = 0; i < base.length; i++) out.push({ c: i % nColors, w: Math.max(1, Math.round(base[i] * scale)) });
  const mirror = out.slice(1, -1).reverse();
  return out.concat(mirror);
}
export function tartanIndex(sett, t) {
  let period = 0;
  for (const s of sett) period += s.w;
  let m = ((t % period) + period) % period;
  for (const s of sett) { if (m < s.w) return s.c; m -= s.w; }
  return sett[0].c;
}

// Pattern colour index for a cell. p: {angle (deg), scale, plaid}
export function fieldColor(pattern, x, y, gw, gh, nColors, p) {
  const sc = p.scale || 1;
  switch (pattern) {
    case 'solid': return 0;
    case 'stripes': {
      const a = (p.angle || 0) * Math.PI / 180;
      const t = x * Math.cos(a) + y * Math.sin(a);
      return ((Math.floor(t / (3 * sc)) % nColors) + nColors) % nColors;
    }
    case 'gradient': {
      const a = (p.angle || 0) * Math.PI / 180;
      const t = (x / gw) * Math.cos(a) + (y / gh) * Math.sin(a);
      const band = Math.floor(((t + 1) * nColors) / (2 * sc));
      return ((band % nColors) + nColors) % nColors;
    }
    case 'argyle': {
      const s = Math.max(2, Math.round(6 * sc));
      const cx = ((x % (2 * s)) + 2 * s) % (2 * s), cy = ((y % (2 * s)) + 2 * s) % (2 * s);
      const inD = Math.abs(cx - s) + Math.abs(cy - s) <= s;
      const cell = (Math.floor(x / s) + Math.floor(y / s));
      return inD ? 1 % nColors : ((cell % 2 + 2) % 2 ? 2 % nColors : 0);
    }
    case 'tartan':
    default: {
      const sett = tartanSett(nColors, sc);
      const a = (p.angle || 0) * Math.PI / 180;
      const warp = x * Math.cos(a) + y * Math.sin(a);
      const weft = -x * Math.sin(a) + y * Math.cos(a);
      if (p.plaid === false) return tartanIndex(sett, Math.round(warp));
      const twill = ((Math.round(x) + Math.round(y)) % 2 + 2) % 2;
      return tartanIndex(sett, Math.round(twill ? warp : weft));
    }
  }
}

// 4x4 Bayer matrix, values 0..15
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// Live parameters -> grid {w,h,cells:Int16Array (-1 bare), palette:[hex...]}.
// params: {w,h,shape,pattern,palette,angle,scale,plaid,fade}
export function buildGrid(params) {
  const w = Math.max(4, Math.round(params.w)), h = Math.max(4, Math.round(params.h));
  const pal = PALETTES.find(p => p.id === params.palette) || PALETTES[0];
  const palette = pal.colors.map(c => c[1]);
  const cells = new Int16Array(w * h).fill(-1);
  const fade = Math.max(0, Math.min(100, params.fade || 0)) / 100;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!shapeMask(params.shape, x, y, w, h)) continue;
    if (fade > 0) {
      // rows open up toward the right, to bare cloth at 100
      const keep = 1 - fade * (x / (w - 1));
      if ((BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 > keep) continue;
    }
    cells[y * w + x] = fieldColor(params.pattern, x, y, w, h, palette.length, params);
  }
  return { w, h, cells, palette };
}

// ---- stitches --------------------------------------------------------------
// grid: {w,h,cells,palette} ; opts: {type, slant, thickness 0.3..1}
export function layoutStitches(grid, opts) {
  const { w, h, cells } = grid;
  const t = Math.max(0.2, Math.min(1.1, opts.thickness || 0.9));
  const type = opts.type || 'tent', slant = opts.slant || '/';
  const out = [];
  const diag = (x, y, c, wd, fwd, ov) => {
    // fwd true: "/" from bottom-left to top-right
    const o = ov;
    if (fwd) out.push({ x1: x - o, y1: y + 1 + o, x2: x + 1 + o, y2: y - o, w: wd, c });
    else out.push({ x1: x - o, y1: y - o, x2: x + 1 + o, y2: y + 1 + o, w: wd, c });
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = cells[y * w + x];
    if (c < 0) continue;
    const fwd = slant === '/' ? true : slant === '\\' ? false : (y % 2 === 0);
    if (type === 'tent') diag(x, y, c, FULL_WIDTH * t, fwd, 0.1);
    else if (type === 'half') diag(x, y, c, FULL_WIDTH * t * 0.55, fwd, 0);
    else if (type === 'cross') {
      diag(x, y, c, FULL_WIDTH * t * 0.7, false, 0.06);
      diag(x, y, c, FULL_WIDTH * t * 0.7, true, 0.06);
    } else if (type === 'upcross') {
      out.push({ x1: x + 0.5, y1: y - 0.12, x2: x + 0.5, y2: y + 1.12, w: t * 0.5, c });
      out.push({ x1: x - 0.12, y1: y + 0.5, x2: x + 1.12, y2: y + 0.5, w: t * 0.5, c });
    } else if (type === 'gobelin' || type === 'bargello') {
      const L = type === 'gobelin' ? 2 : 4;
      const phase = type === 'gobelin' ? 0 : (x % L);
      const startsRun = y === 0 || cells[(y - 1) * w + x] < 0;
      if (!startsRun && (y + phase) % L !== 0) continue;
      let run = 1;
      while (y + run < h && cells[(y + run) * w + x] >= 0 && (y + run + phase) % L !== 0) run++;
      out.push({ x1: x + 0.5, y1: y + 0.08, x2: x + 0.5, y2: y + run - 0.08, w: Math.min(1, t * 1.05), c });
    }
  }
  return out;
}

// Total thread length on the front, in cells.
export function threadLengthCells(stitches) {
  let s = 0;
  for (const k of stitches) s += Math.hypot(k.x2 - k.x1, k.y2 - k.y1);
  return s;
}
