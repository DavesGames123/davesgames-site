// ============================================================================
//  TRELLIS.2  ·  tools/thumb.mjs — the home thumbnail, no browser
// ----------------------------------------------------------------------------
//  node stella-nova/pages/trellis2/tools/thumb.mjs [out.jpg]
//  Runs the lab code in node: the bottle as O-Voxel boxes, cut open at the
//  middle so the ring and bead inside show, next to the book rebuilt from
//  its O-Voxel. A CPU rasteriser draws them (z-buffer, one key and one fill
//  light, Blinn specular), 2x supersampled; a PNG goes through node:zlib and
//  `magick` writes the 640 x 400 JPEG at quality 84.
//  Default output: stella-nova/pages/home/thumbs/trellis2.jpg
//
//  grep -n: "function boxes"  "function shade"  "function tri"  "function png"
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SHAPES } from '../shapes.js';
import { toOVoxel, fromOVoxel } from '../ovoxel.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] || path.resolve(here, '../../home/thumbs/trellis2.jpg');
const SS = 2, W = 640 * SS, H = 400 * SS;
const srgb = x => Math.pow(Math.max(0, Math.min(1, x)), 1 / 2.2);

// triangle soup: [ax,ay,az, bx,by,bz, cx,cy,cz, r,g,b, metal, rough]
const tris = [];
// visible faces of the active voxels; only voxels with z below the cut
function boxes(O, off, scale, cutZ) {
  const N = O.N, have = new Set();
  for (let n = 0; n < O.count; n++) if (O.keys[3 * n + 2] < cutZ) have.add(O.keys[3 * n] + ',' + O.keys[3 * n + 1] + ',' + O.keys[3 * n + 2]);
  const F = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
  for (let n = 0; n < O.count; n++) {
    const i = O.keys[3 * n], j = O.keys[3 * n + 1], k = O.keys[3 * n + 2];
    if (k >= cutZ) continue;
    const c = [O.mat[6 * n], O.mat[6 * n + 1], O.mat[6 * n + 2]];
    if (O.mat[6 * n + 5] < 0.5) { c[0] = c[0] * 0.6 + 0.1; c[1] = c[1] * 0.6 + 0.12; c[2] = c[2] * 0.6 + 0.14; }
    for (const f of F) {
      if (have.has((i + f[0]) + ',' + (j + f[1]) + ',' + (k + f[2]))) continue;
      const a = f.findIndex(x => x !== 0), s = f[a], u = (a + 1) % 3, w = (a + 2) % 3, g = 0.46;
      const ctr = [i + 0.5, j + 0.5, k + 0.5], q = [];
      for (const [du, dw] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = ctr.slice(); p[a] += s * g; p[u] += du * g; p[w] += dw * g * s;
        q.push(p.map((x, d) => (x / N - 0.5) * scale + off[d]));
      }
      tris.push([...q[0], ...q[1], ...q[2], ...c, O.mat[6 * n + 3], O.mat[6 * n + 4]]);
      tris.push([...q[0], ...q[2], ...q[3], ...c, O.mat[6 * n + 3], O.mat[6 * n + 4]]);
    }
  }
}
function mesh(R, N, off, scale) {
  const P = v => [0, 1, 2].map(d => (R.pos[3 * v + d] / N - 0.5) * scale + off[d]);
  for (let t = 0; t < R.idx.length; t += 3) {
    const v = [R.idx[t], R.idx[t + 1], R.idx[t + 2]], A = v.map(x => R.attr.subarray(6 * x, 6 * x + 6));
    const m = d => (A[0][d] + A[1][d] + A[2][d]) / 3;
    tris.push([...P(v[0]), ...P(v[1]), ...P(v[2]), m(0), m(1), m(2), m(3), m(4)]);
  }
}
const NB = 56, OB = toOVoxel(SHAPES.bottle, NB);
boxes(OB, [-0.62, 0, 0], 1.15, NB * 0.52);
const NK = 72, OK = toOVoxel(SHAPES.book, NK);
mesh(fromOVoxel(OK), NK, [0.62, 0.02, 0], 1.2);

// camera
const eye = [0.25, 0.85, 2.6], at = [0, 0, 0], up = [0, 1, 0], fov = 34 * Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
const fw = nrm(sub(at, eye)), rt = nrm(crs(fw, up)), uu = crs(rt, fw), fl = H / 2 / Math.tan(fov / 2);
const proj = p => { const d = sub(p, eye), z = dot(d, fw); return [W / 2 + dot(d, rt) / z * fl, H / 2 - dot(d, uu) / z * fl, z]; };

const zb = new Float32Array(W * H).fill(Infinity), img = new Float32Array(W * H * 3);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const t = y / H; const o = 3 * (y * W + x); img[o] = 0.004 + 0.004 * t; img[o + 1] = 0.006 + 0.005 * t; img[o + 2] = 0.01 + 0.008 * t; }
const key = nrm([0.5, 0.9, 0.7]), fill = nrm([-0.7, 0.2, 0.4]);
function shade(n, c, metal, rough, pos) {
  const v = nrm(sub(eye, pos));
  if (dot(n, v) < 0) n = n.map(x => -x);
  const h = nrm(key.map((x, i) => x + v[i])), sp = Math.pow(Math.max(0, dot(n, h)), 8 + 120 * (1 - rough)) * (0.25 + 0.75 * metal);
  const dif = 0.18 + 0.72 * Math.max(0, dot(n, key)) + 0.22 * Math.max(0, dot(n, fill));
  const env = metal * (0.35 + 0.4 * Math.max(0, n[1]));
  return c.map(x => x * (dif * (1 - 0.6 * metal) + env) + sp);
}
function tri(T) {
  const A = T.slice(0, 3), B = T.slice(3, 6), C = T.slice(6, 9), n = nrm(crs(sub(B, A), sub(C, A)));
  const ctr = [0, 1, 2].map(d => (A[d] + B[d] + C[d]) / 3), col = shade(n, T.slice(9, 12), T[12], T[13], ctr);
  const a = proj(A), b = proj(B), c = proj(C);
  const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
  if (!den) return;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5, py = y + 0.5;
    const l1 = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / den, l2 = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / den, l3 = 1 - l1 - l2;
    if (l1 < 0 || l2 < 0 || l3 < 0) continue;
    const z = l1 * a[2] + l2 * b[2] + l3 * c[2], o = y * W + x;
    if (z >= zb[o]) continue;
    zb[o] = z; img[3 * o] = col[0]; img[3 * o + 1] = col[1]; img[3 * o + 2] = col[2];
  }
}
for (const T of tris) tri(T);

function png(file, w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w * 3; x++) raw[y * (w * 3 + 1) + 1 + x] = Math.round(255 * srgb(rgb[y * w * 3 + x])); }
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = b => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
const tmp = OUT.replace(/\.jpg$/, '.tmp.png');
png(tmp, W, H, img);
execFileSync('magick', [tmp, '-resize', '640x400', '-quality', '84', OUT]);
fs.unlinkSync(tmp);
console.log('wrote', OUT, tris.length, 'triangles');
