// ============================================================================
//  Anneal  ·  tools/thumb.mjs — the home thumbnail, no browser
// ----------------------------------------------------------------------------
//  node stella-nova/pages/anneal/tools/thumb.mjs [out.jpg]
//  Left: Figure 1 for unchecked_div_exact under its exact precondition
//  `rhs != 0 && self % rhs == 0`, cells 0..99 of
//  self and rhs at 4 px a cell (classifyOp from mir.js, CELL_RGB colours
//  copied from main.js). Right: the six verify stages as blocks in their
//  trust-zone colours (data.js STAGES), with a green receipt bar at the
//  bottom. A PNG goes through node:zlib and `magick` writes the 640 x 400
//  JPEG at quality 84.
//  Default output: stella-nova/pages/home/thumbs/anneal.jpg
//
//  grep -n: "function rect"  "function png"
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { OPS, classifyOp } from '../mir.js';
import { STAGES } from '../data.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] || path.resolve(here, '../../home/thumbs/anneal.jpg');
const W = 640, H = 400;
const img = new Uint8Array(W * H * 3);
const CELL_RGB = [[78, 201, 140], [255, 84, 84], [58, 74, 104], [16, 20, 27], [240, 176, 74]];   // main.js
const ZONE = { trusted: [255, 157, 92], untrusted: [127, 178, 255], human: [215, 166, 255] };

function rect(x0, y0, w, h, c, a = 1) {
  for (let y = Math.max(0, y0); y < Math.min(H, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) {
    const k = (y * W + x) * 3;
    for (let i = 0; i < 3; i++) img[k + i] = Math.round(img[k + i] + (c[i] - img[k + i]) * a);
  }
}

rect(0, 0, W, H, [6, 8, 11]);
const op = OPS.find(o => o.id === 'div_exact'), res = classifyOp(op, 2);
for (let b = 0; b < 100; b++) for (let a = 0; a < 100; a++) {
  const c = CELL_RGB[res.cells[b * 256 + a]];
  rect(a * 4, b * 4, 4, 4, c);
  if ((a + b) % 2) rect(a * 4, b * 4, 4, 4, [0, 0, 0], 0.08);
}
// the six stages, then the receipt
STAGES.forEach((s, i) => {
  const y = 22 + i * 52, c = ZONE[s.zone];
  rect(424, y, 194, 40, [13, 17, 23]);
  rect(424, y, 194, 4, c);
  rect(436, y + 14, 60 + ((i * 37) % 90), 6, [200, 208, 218], 0.55);
  rect(436, y + 26, 40 + ((i * 53) % 70), 5, c, 0.6);
  if (i < 5) rect(519, y + 40, 2, 12, [90, 100, 112]);
});
rect(424, 340, 194, 40, [24, 60, 44]);
rect(424, 340, 6, 40, [78, 201, 140]);
rect(442, 356, 120, 8, [191, 240, 214], 0.8);

function png(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1); }
  const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const tmp = OUT.replace(/\.jpg$/, '') + '.tmp.png';
fs.writeFileSync(tmp, png(W, H, img));
execFileSync('magick', [tmp, '-quality', '84', OUT]);
fs.unlinkSync(tmp);
console.log('wrote', path.relative(process.cwd(), OUT));
