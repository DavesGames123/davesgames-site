// ============================================================================
//  GRH proof explorer  ·  tools/thumb.mjs — the home thumbnail, no browser
// ----------------------------------------------------------------------------
//  node stella-nova/pages/grh-explorer/tools/thumb.mjs [out.jpg]
//  Draws the path of zeta(1/2 + it) for t = 0..60 in the complex plane
//  (LF.L from math.js, 30 Euler-Maclaurin terms), teal #5cc8b8 on the page
//  ground #0d1417. A short bright head sits at t = 60. The origin is a coral
//  ring. Below the plot a coral strip marks the zeros on the critical line
//  (LF.zeros): one tick for each t where the path crosses the origin.
//  Drawing is done at 2x with a distance-to-segment brush and averaged down.
//  A PNG goes through node:zlib and `magick` writes the 640 x 400 JPEG at
//  quality 84.
//  Default output: stella-nova/pages/home/thumbs/grh-explorer.jpg
//
//  grep -n: "function seg"  "function png"
// ============================================================================
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
await import('../math.js');
const LF = globalThis.LF;
const OUT = process.argv[2] || path.resolve(here, '../../home/thumbs/grh-explorer.jpg');
const W = 640, H = 400, S = 2, w = W * S, h = H * S;
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const BG = hex('#0d1417'), TEAL = hex('#5cc8b8'), CORAL = hex('#ff6a4d');
const img = new Float32Array(w * h * 3);
for (let i = 0; i < w * h; i++) img.set(BG, i * 3);

// brush: blend colour c over each pixel within r of the segment, soft edge
function seg(x0, y0, x1, y1, r, c, a) {
  const minx = Math.max(0, Math.floor(Math.min(x0, x1) - r - 1)), maxx = Math.min(w - 1, Math.ceil(Math.max(x0, x1) + r + 1));
  const miny = Math.max(0, Math.floor(Math.min(y0, y1) - r - 1)), maxy = Math.min(h - 1, Math.ceil(Math.max(y0, y1) + r + 1));
  const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1;
  for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
    let t = ((x + .5 - x0) * dx + (y + .5 - y0) * dy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const d = Math.hypot(x + .5 - (x0 + t * dx), y + .5 - (y0 + t * dy));
    const k = Math.max(0, Math.min(1, r + .5 - d)) * a; if (!k) continue;
    const o = (y * w + x) * 3;
    for (let j = 0; j < 3; j++) img[o + j] += (c[j] - img[o + j]) * k;
  }
}
function ring(cx, cy, R, r, c, a) { const n = 96; for (let i = 0; i < n; i++) { const a0 = i / n * 2 * Math.PI, a1 = (i + 1) / n * 2 * Math.PI; seg(cx + R * Math.cos(a0), cy + R * Math.sin(a0), cx + R * Math.cos(a1), cy + R * Math.sin(a1), r, c, a); } }

// the path
const T = 60, N = 3000, pts = [];
for (let i = 0; i <= N; i++) { const t = i / N * T, v = LF.L(0.5, t, [[1, 0]], 30); pts.push([v[0], v[1], t]); }
const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
const px0 = 40 * S, px1 = (W - 40) * S, py0 = 30 * S, py1 = (H - 78) * S;
const sc = Math.min((px1 - px0) / (x1 - x0), (py1 - py0) / (y1 - y0));
const cxm = (px0 + px1) / 2 - sc * (x0 + x1) / 2, cym = (py0 + py1) / 2 + sc * (y0 + y1) / 2;
const X = re => cxm + sc * re, Y = im => cym - sc * im;     // im up

// faint axes through the origin
seg(px0 - 10, Y(0), px1 + 10, Y(0), .6 * S, [36, 53, 58], 1);
seg(X(0), py0 - 10, X(0), py1 + 10, .6 * S, [36, 53, 58], 1);
// the trail fades in with t
for (let i = 1; i < pts.length; i++) {
  const f = i / pts.length;
  seg(X(pts[i - 1][0]), Y(pts[i - 1][1]), X(pts[i][0]), Y(pts[i][1]), 0.9 * S, TEAL, .35 + .5 * f);
}
// the head: last 60 samples, brighter and thicker
for (let i = pts.length - 60; i < pts.length; i++) {
  const f = (i - (pts.length - 60)) / 60;
  seg(X(pts[i - 1][0]), Y(pts[i - 1][1]), X(pts[i][0]), Y(pts[i][1]), (1.2 + 1.6 * f) * S, [200, 255, 244], .35 + .65 * f);
}
const hd = pts[pts.length - 1];
ring(X(hd[0]), Y(hd[1]), 5 * S, 1.2 * S, [235, 255, 250], 1);
// the origin
ring(X(0), Y(0), 7 * S, 1.6 * S, CORAL, 1);
seg(X(0) - 2 * S, Y(0), X(0) + 2 * S, Y(0), 1.6 * S, CORAL, 1);
seg(X(0), Y(0) - 2 * S, X(0), Y(0) + 2 * S, 1.6 * S, CORAL, 1);

// the zeros strip: t axis 0..60 under the plot
const zs = LF.zeros([[1, 0]], T, 0.05);
const sx0 = 40 * S, sx1 = (W - 40) * S, sy = (H - 38) * S;
seg(sx0, sy, sx1, sy, .8 * S, [36, 53, 58], 1);
for (const z of zs) { const x = sx0 + z / T * (sx1 - sx0); seg(x, sy - 14 * S, x, sy + 14 * S, 1.3 * S, CORAL, 1); }
for (let t = 0; t <= T; t += 10) { const x = sx0 + t / T * (sx1 - sx0); seg(x, sy + 18 * S, x, sy + 24 * S, .7 * S, [97, 120, 125], 1); }

// downsample, encode
const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) {
  raw[y * (W * 3 + 1)] = 0;
  for (let x = 0; x < W; x++) for (let j = 0; j < 3; j++) {
    let s = 0; for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) s += img[((y * S + b) * w + x * S + a) * 3 + j];
    raw[y * (W * 3 + 1) + 1 + x * 3 + j] = Math.max(0, Math.min(255, Math.round(s / (S * S))));
  }
}
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = ~0; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
function chunk(type, data) { const t = Buffer.from(type), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(data.length); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([l, t, data, c]); }
function png() {
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const tmp = path.join(os.tmpdir(), `grh-thumb-${process.pid}.png`);
fs.writeFileSync(tmp, png());
fs.mkdirSync(path.dirname(OUT), { recursive: true });
execFileSync('magick', [tmp, '-quality', '84', OUT]);
fs.unlinkSync(tmp);
console.log(`wrote ${path.relative(process.cwd(), OUT)} (${W}x${H}, ${Math.round(fs.statSync(OUT).size / 1024)} KB), ${zs.length} zeros marked`);
