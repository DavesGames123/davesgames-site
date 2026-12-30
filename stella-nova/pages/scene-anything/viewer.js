// ============================================================================
//  SceneAnything  ·  viewer.js: the filmed shot, frame by frame
// ----------------------------------------------------------------------------
//  Loads one frame of img/ (v = footage, r = our render, m = element ids)
//  on demand and paints it on a canvas with an "object-fit: cover" fit.
//  Figure 3 wipes between footage and reconstruction. Figure 6 tints the
//  ids with the levels of lod.js. The saver uses Figure 3's canvas.
//
//  grep -n: "function image"  "function ids"  "function paint"
//           "export function idAt"  "export function preload"
// ============================================================================
import { SEQ } from './lod-data.js';
export { SEQ };
const cache = new Map(), nn = i => String(i).padStart(2, '0');

export function image(kind, i) {
  const src = `img/${kind}${nn(i)}.webp`;
  if (!cache.has(src)) cache.set(src, new Promise((ok, no) => { const m = new Image(); m.onload = () => ok(m); m.onerror = () => { cache.delete(src); no(new Error('no image ' + src)); }; m.src = src; }));
  return cache.get(src);
}
export function preload(kinds) { return Promise.allSettled(SEQ.flatMap(i => kinds.map(k => image(k, i)))); }

const idCache = new Map();
async function ids(i) {
  if (idCache.has(i)) return idCache.get(i);
  const m = await image('m', i), c = document.createElement('canvas'); c.width = m.naturalWidth; c.height = m.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(m, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data, n = c.width * c.height, b = new Uint8Array(n), p = new Uint16Array(n);
  for (let k = 0; k < n; k++) { p[k] = d[4 * k] | d[4 * k + 1] << 8; b[k] = d[4 * k + 2]; }
  const out = { w: c.width, h: c.height, b, p }; idCache.set(i, out); return out;
}
// colour(buildingId, partId) -> [r, g, b, a] or null. A colour function with
// fixed = true never changes, so its overlays stay in a cache.
const fixedCache = new Map();
async function overlay(i, colour) {
  if (colour.fixed && fixedCache.has(i)) return fixedCache.get(i);
  const q = await ids(i), c = document.createElement('canvas'); c.width = q.w; c.height = q.h;
  const g = c.getContext('2d'), I = g.createImageData(q.w, q.h), lut = new Map();
  for (let k = 0; k < q.b.length; k++) {
    if (!q.b[k]) continue;
    const key = q.b[k] << 16 | q.p[k]; let v = lut.get(key); if (v === undefined) { v = colour(q.b[k], q.p[k]); lut.set(key, v); }
    if (v) { I.data[4 * k] = v[0]; I.data[4 * k + 1] = v[1]; I.data[4 * k + 2] = v[2]; I.data[4 * k + 3] = v[3]; }
  }
  g.putImageData(I, 0, 0); if (colour.fixed) fixedCache.set(i, c); return c;
}
function fit(cv) {
  const r = cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1), w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const k = Math.max(w / 960, h / 540); return { w, h, k, ox: (w - 960 * k) / 2, oy: (h - 540 * k) / 2, d };
}
// left and right: { kind: 'v' | 'r', grey, tint }. wipe: 0 to 1 of the width.
// Returns false when a newer paint of the same canvas took over.
const turn = new WeakMap();
export async function paint(cv, i, left, right, wipe) {
  const my = (turn.get(cv) || 0) + 1; turn.set(cv, my);
  const side = async s => s && { im: await image(s.kind, i), ov: s.tint && await overlay(i, s.tint), grey: s.grey };
  const [L, R] = await Promise.all([side(left), side(right)]);
  if (turn.get(cv) !== my) return false;
  const g = cv.getContext('2d'), F = fit(cv), draw = (s, x0, x1) => {
    if (!s || x1 <= x0) return;
    g.save(); g.beginPath(); g.rect(x0, 0, x1 - x0, F.h); g.clip();
    g.drawImage(s.im, F.ox, F.oy, 960 * F.k, 540 * F.k);
    if (s.grey) { g.globalCompositeOperation = 'saturation'; g.fillStyle = '#888'; g.fillRect(0, 0, F.w, F.h); g.globalCompositeOperation = 'source-over'; }
    if (s.ov) { g.imageSmoothingEnabled = false; g.drawImage(s.ov, F.ox, F.oy, 960 * F.k, 540 * F.k); g.imageSmoothingEnabled = true; }
    g.restore();
  };
  const x = Math.round(wipe * F.w); draw(L, 0, x); draw(R, x, F.w);
  if (L && x > 0 && x < F.w) { g.fillStyle = '#fff'; g.fillRect(x - F.d, 0, 2 * F.d, F.h); g.beginPath(); g.arc(x, F.h / 2, 11 * F.d, 0, 6.2832); g.fill(); g.fillStyle = '#333'; g.font = `${13 * F.d}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('↔', x, F.h / 2); }
  return true;
}
export async function idAt(cv, i, ev) {
  const F = fit(cv), r = cv.getBoundingClientRect(), q = await ids(i);
  const x = Math.floor(((ev.clientX - r.left) * F.d - F.ox) / F.k / 960 * q.w), y = Math.floor(((ev.clientY - r.top) * F.d - F.oy) / F.k / 540 * q.h);
  if (x < 0 || y < 0 || x >= q.w || y >= q.h) return [0, 0];
  return [q.b[y * q.w + x], q.p[y * q.w + x]];
}
