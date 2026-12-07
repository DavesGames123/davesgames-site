// ============================================================================
//  ZIGZAG NEEDLEPOINT  ·  chart.js — symbols, colour names, key, SVG chart
// ----------------------------------------------------------------------------
//  Pure logic, no DOM. Our own code. Colour names are generic words (Red,
//  Sky blue...), not a thread-brand table such as DMC or Anchor.
//
//  GREP MAP
//    grep -n 'SYMBOLS'      64 distinct chart symbols
//    grep -n 'NAMED'        the generic colour names
//    grep -n 'colorName'    nearest generic name for an RGB colour
//    grep -n 'buildKey'     palette + counts -> key rows (symbol, name, count)
//    grep -n 'chartSvg'     the chart as an SVG string
//    grep -n 'tintOf'       light cell tint behind a symbol
// ============================================================================
import { hexOf, nearest } from './quantize.js';

export const SYMBOLS = ['●', '■', '▲', '◆', '★', '✚', '✖', '○', '□', '△', '◇', '☆', '♥', '♣', '♠', '♦',
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
  '2', '3', '4', '5', '6', '7', '8', '9', '#', '%', '&', '@', '$', '+', '=', '?', '!', '/', '\\', '<', '>', '~', '^', '*', 'Q'];

const NAMED = [
  ['Black', 20, 20, 24], ['Charcoal', 60, 62, 70], ['Dark grey', 95, 98, 106], ['Grey', 135, 138, 146], ['Silver', 185, 188, 195], ['White', 245, 245, 242],
  ['Cream', 240, 230, 195], ['Beige', 214, 190, 150], ['Tan', 182, 140, 92], ['Brown', 120, 78, 46], ['Dark brown', 72, 44, 28],
  ['Red', 200, 32, 40], ['Dark red', 130, 24, 36], ['Rose', 225, 100, 130], ['Pink', 244, 176, 196], ['Coral', 240, 112, 96],
  ['Orange', 240, 135, 40], ['Peach', 248, 200, 160], ['Gold', 224, 176, 48], ['Yellow', 246, 220, 60], ['Pale yellow', 250, 240, 160],
  ['Lime', 160, 200, 50], ['Leaf green', 100, 168, 60], ['Green', 50, 130, 70], ['Dark green', 28, 78, 48], ['Olive', 110, 112, 50], ['Mint', 160, 220, 190],
  ['Teal', 28, 138, 146], ['Aqua', 100, 205, 205], ['Sky blue', 130, 190, 232], ['Blue', 44, 100, 200], ['Navy', 28, 44, 92], ['Dark navy', 16, 22, 50],
  ['Lilac', 170, 140, 210], ['Purple', 110, 50, 150], ['Plum', 80, 30, 90], ['Magenta', 190, 40, 140],
];
const NAMED_RGB = NAMED.map(n => [n[1], n[2], n[3]]);

export function colorName(rgb) {
  return NAMED[nearest(NAMED_RGB, rgb[0], rgb[1], rgb[2])][0];
}

// Key rows ordered as the palette is. Duplicate names get a number: "Red 2".
export function buildKey(palette, counts) {
  const total = counts.reduce((a, b) => a + b, 0) || 1;
  const seen = {};
  return palette.map((rgb, i) => {
    const base = colorName(rgb);
    seen[base] = (seen[base] || 0) + 1;
    return { n: i + 1, symbol: SYMBOLS[i % SYMBOLS.length], name: seen[base] > 1 ? `${base} ${seen[base]}` : base, hex: hexOf(rgb), count: counts[i], pct: counts[i] * 100 / total };
  });
}

// Light tint of a colour (mix with white) so the symbol reads on top.
export function tintOf(rgb, k = 0.3) {
  return hexOf(rgb.map(v => 255 + (v - 255) * k));
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Chart as SVG. cell = px per square. Rulers count every 10 squares.
export function chartSvg(index, gw, gh, palette, key, cell = 16) {
  const ruler = 28, pad = 8, gx = pad + ruler, gy = pad + ruler;
  const W = pad * 2 + ruler + gw * cell, H = pad * 2 + ruler + gh * cell;
  const o = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Arial, Helvetica, sans-serif">`);
  o.push(`<rect width="${W}" height="${H}" fill="#fff"/>`);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const i = index[y * gw + x];
    o.push(`<rect x="${gx + x * cell}" y="${gy + y * cell}" width="${cell}" height="${cell}" fill="${tintOf(palette[i])}"/>`);
  }
  let g = '';
  for (let x = 0; x <= gw; x++) g += `M${gx + x * cell} ${gy}V${gy + gh * cell}`;
  for (let y = 0; y <= gh; y++) g += `M${gx} ${gy + y * cell}H${gx + gw * cell}`;
  o.push(`<path d="${g}" stroke="#bbb" stroke-width="0.5" fill="none"/>`);
  let b = '';
  for (let x = 0; x <= gw; x += 10) b += `M${gx + x * cell} ${gy}V${gy + gh * cell}`;
  for (let y = 0; y <= gh; y += 10) b += `M${gx} ${gy + y * cell}H${gx + gw * cell}`;
  b += `M${gx + gw * cell} ${gy}V${gy + gh * cell}M${gx} ${gy + gh * cell}H${gx + gw * cell}`;
  o.push(`<path d="${b}" stroke="#222" stroke-width="1.4" fill="none"/>`);
  for (let x = 10; x <= gw; x += 10) o.push(`<text x="${gx + x * cell}" y="${gy - 6}" font-size="10" text-anchor="middle" fill="#222">${x}</text>`);
  for (let y = 10; y <= gh; y += 10) o.push(`<text x="${gx - 4}" y="${gy + y * cell + 3}" font-size="10" text-anchor="end" fill="#222">${y}</text>`);
  const fs = Math.round(cell * 0.7 * 10) / 10;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const i = index[y * gw + x];
    o.push(`<text x="${gx + x * cell + cell / 2}" y="${gy + y * cell + cell / 2 + fs * 0.35}" font-size="${fs}" text-anchor="middle" fill="#111">${esc(key[i].symbol)}</text>`);
  }
  o.push('</svg>');
  return o.join('\n');
}
