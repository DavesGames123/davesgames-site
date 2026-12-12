// ============================================================================
//  SceneAnything  ·  tools/thumb.mjs — the home thumbnail, no browser
// ----------------------------------------------------------------------------
//  node stella-nova/pages/scene-anything/tools/thumb.mjs [out.jpg]
//  Runs the Figure 2 code in node: the city world (seed 7, a0 = 0.3 %,
//  w0 = 6 px) at frame 20. The left half is the scene view, the right half
//  the level view. A scanline rasteriser fills the draw list (rects,
//  polygons, ellipses as 40-gons, vertical gradients) with alpha, 2x
//  supersampled; a PNG goes through node:zlib and `magick` writes the
//  640 x 400 JPEG at quality 84.
//  Default output: stella-nova/pages/home/thumbs/scene-anything.jpg
//
//  grep -n: "function fillPoly"  "function paint"  "function png"
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeWorld, measure, classify, drawList, W as WW, H as WH } from '../world.js';
import { LOD_DEFAULTS } from '../data.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] || path.resolve(here, '../../home/thumbs/scene-anything.jpg');
const SS = 2, W = 640 * SS, H = 400 * SS;
const img = new Float32Array(W * H * 3);

function blend(x, y, c) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const k = (y * W + x) * 3, a = c[3] ?? 1;
  img[k] += (c[0] - img[k]) * a; img[k + 1] += (c[1] - img[k + 1]) * a; img[k + 2] += (c[2] - img[k + 2]) * a;
}
// even-odd scanline fill at pixel centres, clipped to [cx0, cx1)
function fillPoly(p, c, cx0, cx1) {
  let y0 = Infinity, y1 = -Infinity;
  for (let i = 1; i < p.length; i += 2) { y0 = Math.min(y0, p[i]); y1 = Math.max(y1, p[i]); }
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, Math.ceil(y1)); y++) {
    const sy = y + 0.5, xs = [];
    for (let i = 0, n = p.length / 2; i < n; i++) {
      const ax = p[2 * i], ay = p[2 * i + 1], bx = p[(2 * i + 2) % p.length], by = p[(2 * i + 3) % p.length];
      if ((ay <= sy) !== (by <= sy)) xs.push(ax + (sy - ay) / (by - ay) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let j = 0; j + 1 < xs.length; j += 2)
      for (let x = Math.max(cx0, Math.ceil(xs[j] - 0.5)); x < Math.min(cx1, Math.ceil(xs[j + 1] - 0.5)); x++) blend(x, y, c);
  }
}
function paint(prims, cx0, cx1) {
  const k = Math.max(W / WW, H / WH), ox = (W - WW * k) / 2, oy = (H - WH * k) / 2;
  const X = x => ox + x * k, Y = y => oy + y * k;
  for (const p of prims) {
    if (p.t === 'grad') {
      for (let y = Math.max(0, Math.floor(Y(p.y0))); y < Math.min(H, Math.ceil(Y(p.y1))); y++) {
        const u = (y - Y(p.y0)) / Math.max(1, Y(p.y1) - Y(p.y0)), c = p.c0.map((v, i) => v + (p.c1[i] - v) * u);
        for (let x = cx0; x < cx1; x++) blend(x, y, c);
      }
    } else if (p.t === 'rect') fillPoly([X(p.x), Y(p.y), X(p.x + p.w), Y(p.y), X(p.x + p.w), Y(p.y + p.h), X(p.x), Y(p.y + p.h)], p.c, cx0, cx1);
    else if (p.t === 'poly') fillPoly(p.p.map((v, i) => i % 2 ? Y(v) : X(v)), p.c, cx0, cx1);
    else { const q = []; for (let i = 0; i < 40; i++) { const a = i / 40 * 6.2832; q.push(X(p.x + Math.cos(a) * p.rx), Y(p.y + Math.sin(a) * p.ry)); } fillPoly(q, p.c, cx0, cx1); }
  }
}
function png(w, h, rgb) {
  const crc = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return b => { let c = ~0; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (~c) >>> 0; }; })();
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w * 3; x++) raw[y * (w * 3 + 1) + 1 + x] = rgb[y * w * 3 + x]; }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const world = makeWorld('city', 7), M = measure(world);
const cls = classify(world, M, { ...LOD_DEFAULTS, a2: 0, m0: 0, a0: 0.3, w0: 6 });
paint(drawList(world, cls, 20, 'render'), 0, W / 2);
paint(drawList(world, cls, 20, 'levels'), W / 2, W);
for (let y = 0; y < H; y++) for (let x = W / 2 - SS; x < W / 2 + SS; x++) blend(x, y, [255, 255, 255, 0.85]);
const out = new Uint8Array(W * H * 3);
for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(255, Math.round(img[i])));
const tmp = OUT.replace(/\.jpg$/, '.tmp.png');
fs.writeFileSync(tmp, png(W, H, out));
execFileSync('magick', [tmp, '-resize', '640x400', '-quality', '84', OUT]);
fs.unlinkSync(tmp);
console.log('wrote', OUT);
