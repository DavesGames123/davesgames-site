// ============================================================================
//  ZIGZAG NEEDLEPOINT  ·  samples.js — three procedural sample pictures
// ----------------------------------------------------------------------------
//  Pure logic, no DOM. Original pictures drawn in code (no photos, no files).
//  Each returns {w,h,data} with RGBA bytes, like canvas ImageData.
//
//  GREP MAP
//    grep -n 'SAMPLES'    id, label, function list
//    grep -n 'sunsetHills'  sky gradient, sun, three hills
//    grep -n 'sunflower'    petals around a seeded centre
//    grep -n 'kaleido'      mirrored diamond rug
// ============================================================================

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function make(w, h, fn, ss = 2) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) {
      const c = fn((x + (sx + 0.5) / ss) / w, (y + (sy + 0.5) / ss) / h, w / h);
      r += c[0]; g += c[1]; b += c[2];
    }
    const k = ss * ss, o = (y * w + x) * 4;
    data[o] = r / k; data[o + 1] = g / k; data[o + 2] = b / k; data[o + 3] = 255;
  }
  return { w, h, data };
}

export function sunsetHills(w = 240, h = 160) {
  return make(w, h, (u, v, asp) => {
    let c = mix(mix([40, 24, 90], [226, 70, 110], sm(0.0, 0.55, v)), [252, 190, 80], sm(0.5, 0.85, v));
    const sx = (u - 0.5) * asp, sy = v - 0.58, d = Math.hypot(sx, sy);
    c = mix(c, [255, 236, 170], 1 - sm(0.17, 0.2, d));
    c = mix(c, [255, 200, 120], (1 - sm(0.2, 0.42, d)) * 0.35);
    const hill1 = 0.70 + 0.07 * Math.sin(u * 7 + 1), hill2 = 0.78 + 0.06 * Math.sin(u * 5 + 3), hill3 = 0.88 + 0.04 * Math.sin(u * 9);
    if (v > hill1) c = [120, 52, 96];
    if (v > hill2) c = [70, 34, 80];
    if (v > hill3) c = [34, 20, 56];
    return c;
  });
}

export function sunflower(w = 200, h = 200) {
  return make(w, h, (u, v) => {
    const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y), a = Math.atan2(y, x);
    let c = mix([86, 150, 66], [60, 120, 70], sm(0.2, 0.7, r));
    const petal = 0.30 + 0.09 * Math.pow(Math.abs(Math.cos(a * 6.5)), 0.7);
    if (r < petal) c = mix([245, 178, 24], [252, 220, 70], 1 - sm(0.12, petal, r));
    if (r < petal && r > petal - 0.025) c = [214, 124, 14];
    if (r < 0.17) {
      c = mix([86, 50, 26], [140, 84, 34], 0.5 + 0.5 * Math.sin(a * 21 + r * 90));
      if (r < 0.05) c = [52, 30, 18];
    }
    return c;
  });
}

export function kaleido(w = 180, h = 180) {
  const pal = [[28, 40, 92], [196, 40, 52], [244, 208, 100], [244, 238, 222], [38, 120, 112]];
  return make(w, h, (u, v) => {
    const x = Math.abs(u - 0.5), y = Math.abs(v - 0.5);
    const d = x + y, e = Math.max(x, y);
    let i = Math.floor(d * 16) % 5;
    if (e > 0.43) i = 0;
    else if (Math.abs(x - y) < 0.02 && d < 0.6) i = 3;
    else if ((Math.floor(x * 22) + Math.floor(y * 22)) % 2 === 0 && d > 0.3 && d < 0.4) i = 2;
    return pal[i];
  }, 1);
}

export const SAMPLES = [
  { id: 'sunset', label: 'Sunset hills', make: sunsetHills },
  { id: 'sunflower', label: 'Sunflower', make: sunflower },
  { id: 'rug', label: 'Diamond rug', make: kaleido },
];
