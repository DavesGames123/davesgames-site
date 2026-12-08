// ============================================================================
//  pages/typewriter/ink.js — how one typewriter strike looks (pure, no DOM)
// ----------------------------------------------------------------------------
//  Each strike is built per pixel from the stroke glyph (glyphs.js):
//    mask  = distance to the strokes, one pixel of anti-alias, darker rim,
//            and a faint halo of squeezed ink just outside the slug edge
//    x     woven ribbon texture (warp and weft threads, small gaps)
//    x     low-frequency noise (ink load of the ribbon)
//    x     pressure, uneven impression (top or bottom of the slug), ribbon wear
//    x     a patch of the type face that prints light, ragged edges along the paper
//          fibres, heavy rim on a fresh ribbon and heavy centre on a worn one
//    x     dirty type: some letters have packed counters (e, a, o ...)
//    then  a little bleed into the paper fibres (blur, soft threshold)
//  Per-finger strike force lowers the pressure of weak fingers in strikeParams.
//  A strike is a tile of coverage 0..1. compositeTile() multiplies it into the
//  page pixels (never lighter). Paper is made by makePaper().
//  Everything is seeded: the same seed gives the same page.
//
//  GREP MAP
//    grep -n 'export const INK'    the named, tunable parameters
//    grep -n 'strikeParams'        pressure, per-letter offset, jitter, tilt
//    grep -n 'pressureFromInterval' time between keys -> pressure
//    grep -n 'wearFactor'          ribbon wear
//    grep -n 'renderStrike'        the per-pixel strike
//    grep -n 'strikeTiles'         ink tile, red shadow, dent for one key
//    grep -n 'compositeTile'       multiply ink into page pixels
//    grep -n 'makePaper'           off-white paper with fibres
//    grep -n 'tileCoverage'        sum of a tile (used by the tests)
// ============================================================================
import { glyphSegments } from './glyphs.js';

// ---- THE TUNABLE PARAMETERS (units: 1 unit = 0.01 inch; ppi = pixels/inch) ----
export const INK = {
  strokeHalfWidth: 0.62,   // units; half the stroke width at pressure 0.75
  pressureWidth: 0.35,     // how much a hard strike widens the stroke (fraction)
  baseDark: 1.0,          // ink density of a fresh ribbon at full pressure
  pressureDarkMin: 0.5,    // density factor at zero pressure (1 at full pressure)
  rimCentre: 0.82,         // density at the stroke centre of a FRESH ribbon; the rim is 1.0 (edge squeeze)
  haloStrength: 0.34,      // squeezed-ink halo density just outside the edge (fabric edges look fuzzy)
  // -- effects added from the typewriter-forensics reading (see the page notes) --
  wornFlip: 0.9,           // 0..1 on a worn ribbon the rim thins and the centre takes the ink (little ink is left to squeeze out)
  faceFlat: 0.30,          // 0..1 the type face is never quite flat: a fixed light patch per letter where it meets the paper late
  fibreFeather: 0.22,      // units: ink creeps along the paper fibres, so the edge is ragged and streaky, not a clean blur
  clogChance: 0.14,        // chance a letter's slug is dirty (fixed per letter): ink and paper dust pack its counters
  clogDensity: 0.62,       // ink density in a packed counter (e, a, o, 6, 8, 9, 0, B, D...)
  fingerForce: 0.16,       // weak fingers strike softer: the little finger loses this fraction of pressure, the ring 0.6 of it
  haloWidth: 0.42,         // units, how far the halo reaches
  threadPitch: 0.017,      // inches between ribbon threads
  threadGap: 0.38,         // 0..1 depth of the gaps where threads cross
  threadAngle: 0.07,       // radians, tilt of the weave
  noiseAmount: 0.22,       // 0..1 low-frequency ink load noise
  noiseScale: 0.05,        // inches per noise cell
  letterDy: 0.55,          // units: each letter sits high or low by up to this (constant per letter)
  letterRot: 0.014,        // radians: each letter leans by up to this (constant per letter)
  jitterPos: 0.13,         // units: random position jitter of every strike
  jitterRot: 0.005,        // radians: random lean jitter of every strike
  tiltAmount: 0.22,        // uneven impression: top or bottom heavier, up to this
  bleed: 0.34,             // 0..1 blur into the paper fibres
  wearFloor: 0.55,         // density of a worn-out ribbon (fraction of fresh)
  wearLength: 4000,        // characters until the wear is 63% done
  redBleed: 0.11,          // faint red shadow under a black capital or digit
  redShadowDy: -0.28,      // units, the shadow sits slightly lower
  embossInk: 0.035,        // dent depth under a heavy strike (with ink)
  embossStencil: 0.20,     // dent depth for the stencil setting
  embossHeavyFrom: 0.8,    // pressure above which an inked strike dents the paper
  pressureJitter: 0.07,    // random +- on the measured pressure
  fastMs: 70,              // key interval at which pressure is near 1
  paperRGB: [247, 243, 232],
  fibreDensity: 1 / 1400,  // fibres per pixel
  paperGrain: 2.4,         // +- grey levels of fine grain
  paperMottle: 2.2,        // +- grey levels of cloudy mottle
};
export const RIBBON_COLOURS = { black: [0.06, 0.06, 0.085], red: [0.74, 0.10, 0.10] };

// ---- seeded random ----------------------------------------------------------
export function hash32(a, b = 0, c = 0, d = 0) {
  let h = (a | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (b | 0), 0x85ebca6b); h ^= h >>> 13;
  h = Math.imul(h ^ (c | 0), 0xc2b2ae35); h ^= h >>> 16;
  h = Math.imul(h ^ (d | 0), 0x27d4eb2f); h ^= h >>> 15;
  return h >>> 0;
}
export const hashUnit = (a, b, c, d) => hash32(a, b, c, d) / 4294967296;
export function mulberry32(s) {
  let a = s >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function valueNoise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const h00 = hashUnit(seed, xi, yi, 7), h10 = hashUnit(seed, xi + 1, yi, 7), h01 = hashUnit(seed, xi, yi + 1, 7), h11 = hashUnit(seed, xi + 1, yi + 1, 7);
  return (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v;
}

// ---- pressure and wear ------------------------------------------------------
// Fast keys hit harder. dt = ms since the last key (Infinity for the first).
export function pressureFromInterval(dt, P = INK) {
  if (!isFinite(dt) || dt < 0) return 0.62;
  const x = Math.max(0, dt - P.fastMs * 0.25);
  return clamp(0.42 + 0.58 * Math.exp(-x / 240), 0.3, 1);
}
// Density of the ribbon after n characters (1 = fresh). Never rises with n.
export function wearFactor(n, P = INK) {
  return P.wearFloor + (1 - P.wearFloor) * Math.exp(-Math.max(0, n) / P.wearLength);
}

// Finger strength: 1 little finger, 0.6 ring, 0.3 middle, 0 index and thumb (touch typing).
const FINGER = {};
for (const [keys, w] of [['qaz1p;/0-\'[]"?:', 1], ['wsx2ol.9', 0.6], ['edc3ik,8', 0.3]]) for (const k of keys) FINGER[k] = w;
export const fingerWeakness = (ch) => FINGER[ch.toLowerCase()] || 0;
// Letters whose counters a dirty slug can fill.
const COUNTERS = new Set('aeobdgpq0468,9ABDOPQR@&%'.split('').concat([...'ARQ#']));
export const hasCounter = (ch) => COUNTERS.has(ch);

// ---- strike parameters ------------------------------------------------------
// seed: page seed. ch: the character. strikeIndex: 0,1,2... pressure 0..1.
// wearCount: characters struck on this ribbon so far. Pure and repeatable.
export function strikeParams(seed, ch, strikeIndex, pressure, wearCount = 0, P = INK) {
  const code = ch.charCodeAt(0);
  const L = (k) => hashUnit(seed, code, k, 11) * 2 - 1;          // constant per letter
  const rnd = mulberry32(hash32(seed, strikeIndex, code, 3));    // different each strike
  const r = () => rnd() * 2 - 1;
  const p = clamp(pressure * (1 + P.pressureJitter * r()) * (1 - P.fingerForce * fingerWeakness(ch)), 0.2, 1);
  const wear = wearFactor(wearCount, P);
  return {
    pressure: p,
    wear,
    dx: r() * P.jitterPos,
    dy: L(1) * P.letterDy + r() * P.jitterPos,
    rot: L(2) * P.letterRot + r() * P.jitterRot,
    tilt: r() * P.tiltAmount,
    tiltX: r() * P.tiltAmount * 0.5,
    hw: P.strokeHalfWidth * (1 - P.pressureWidth * 0.5 + P.pressureWidth * p),
    darkness: P.baseDark * (P.pressureDarkMin + (1 - P.pressureDarkMin) * p) * wear,
    ribOx: rnd() * 10, ribOy: rnd() * 10,
    noiseSeed: hash32(seed, strikeIndex, 99),
    faceSeed: hash32(seed, code, 55),                           // the type face of this letter (fixed)
    clog: hasCounter(ch) && hashUnit(seed, code, 77, 11) < P.clogChance ? 0.6 + 0.4 * hashUnit(seed, code, 78, 11) : 0,
    fibreAng: hashUnit(seed, 4242, 1, 11) * 3.1416,             // the paper fibres lie one way on a sheet
  };
}

// ---- one strike -> a tile ---------------------------------------------------
// px, py: page pixel of the cell's left edge on the baseline. Returns
// { x0, y0, w, h, cov: Float32Array, dent: Float32Array } or null (no glyph).
export function renderStrike(ch, sp, ppi, px, py, P = INK, o = {}) {
  const segs = glyphSegments(ch);
  if (!segs) return null;
  const s = ppi / 100;
  const x0 = Math.floor(px - 2.2 * s), y0 = Math.floor(py - 11.5 * s);
  const w = Math.ceil(px + 12.2 * s) - x0, h = Math.ceil(py + 5 * s) - y0;
  const cov = new Float32Array(w * h);
  const hw = sp.hw, halo = P.haloWidth, reach = hw + halo + P.fibreFeather + 1.5 / s;
  const cr = Math.cos(-sp.rot), sr = Math.sin(-sp.rot);
  const ca = Math.cos(P.threadAngle), sa = Math.sin(P.threadAngle);
  const pitch = P.threadPitch, nScale = 1 / (P.noiseScale * ppi);
  const dark = o.darkness != null ? o.darkness : sp.darkness;
  // fresh ribbon: heavy rim, lighter centre. Worn ribbon: the opposite (wornFlip).
  const fresh = clamp((sp.wear - P.wearFloor) / (1 - P.wearFloor), 0, 1), flip = P.wornFlip * (1 - fresh) * (1 - P.rimCentre);
  const centreD = P.rimCentre + flip, rimD = 1 - flip;
  const dyOff = o.dy || 0;
  const fa = Math.cos(sp.fibreAng), fb = Math.sin(sp.fibreAng), fibSeed = hash32(sp.fibreAng * 1000 | 0, 6);
  const feather = P.fibreFeather, clogOn = sp.clog > 0 && P.clogDensity > 0;
  const shape = clogOn ? new Float32Array(w * h) : null;
  const ns = sp.noiseSeed;
  for (let j = 0; j < h; j++) {
    const Y = y0 + j + 0.5;
    for (let i = 0; i < w; i++) {
      const X = x0 + i + 0.5;
      const lx = (X - px) / s - sp.dx - 5, ly = (py - Y) / s - sp.dy - dyOff - 3;
      const ux = lx * cr - ly * sr + 5, uy = lx * sr + ly * cr + 3;
      let d2 = 1e9;
      for (let k = 0; k < segs.length; k += 4) {
        const ax = segs[k], ay = segs[k + 1], bx = segs[k + 2], by = segs[k + 3];
        const vx = bx - ax, vy = by - ay, wx = ux - ax, wy = uy - ay;
        const L2 = vx * vx + vy * vy;
        let t = L2 > 0 ? (wx * vx + wy * vy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = wx - t * vx, ey = wy - t * vy, dd = ex * ex + ey * ey;
        if (dd < d2) d2 = dd;
      }
      let d = Math.sqrt(d2);
      if (d > reach) continue;
      // fibre feathering: the edge moves in and out along streaks (long in the fibre direction)
      let fn = 0.5;
      if (feather > 0) {
        const fu = (X * fa + Y * fb) / (ppi * 0.045), fv = (-X * fb + Y * fa) / (ppi * 0.006);
        fn = valueNoise(fu, fv, fibSeed);
        d -= feather * (fn - 0.5) * 2;
        if (d > reach) continue;
      }
      const edge = clamp((hw - d) * s + 0.5, 0, 1);
      const depth = clamp((hw - d) / hw, 0, 1);
      const prof = centreD + (rimD - centreD) * (1 - depth * depth);
      let hl = 0;
      if (d > hw) { const q = clamp(1 - (d - hw) / halo, 0, 1); hl = P.haloStrength * q * q * (0.5 + fn); }
      let v = edge * prof + (1 - edge) * hl;
      if (shape) shape[j * w + i] = v;
      // type face meets the paper late in one patch (fixed for the letter, a little different each strike)
      if (P.faceFlat > 0 && v > 0.01) v *= 1 - P.faceFlat * smooth(0.5, 0.8, valueNoise(ux * 0.45 + 3.1, uy * 0.45, sp.faceSeed));
      // ribbon: woven threads and ink-load noise, seen in page coordinates
      const xi = X / ppi + sp.ribOx, yi = Y / ppi + sp.ribOy;
      const wu = (xi * ca + yi * sa) / pitch, wv = (-xi * sa + yi * ca) / pitch;
      const warp = 0.5 + 0.5 * Math.cos(6.2832 * wu), weft = 0.5 + 0.5 * Math.cos(6.2832 * wv);
      const hole = (1 - warp) * (1 - weft);
      const tex = 1 - P.threadGap * Math.sqrt(hole) * (0.8 + 0.4 * valueNoise(wu * 0.31, wv * 0.31, ns));
      const nz = 1 - P.noiseAmount * (0.65 * valueNoise(X * nScale, Y * nScale, ns) + 0.35 * valueNoise(X * nScale * 2.7, Y * nScale * 2.7, ns + 1));
      const tilt = clamp(1 + sp.tilt * (uy - 4.5) / 4.5 + sp.tiltX * (ux - 5) / 5, 0.5, 1.4);
      cov[j * w + i] = clamp(v * tex * nz * tilt * dark, 0, 1);
    }
  }
  if (shape) packCounters(cov, shape, w, h, 3.0 * s + 1, P.clogDensity * sp.clog * dark, ns);
  const out = bleedAndSoften(cov, w, h, P.bleed);
  // dent: blurred mask, lit from the top left (only darkens, never lightens)
  const stencil = !!o.stencil;
  const depthAmt = stencil ? P.embossStencil : P.embossInk * smooth(P.embossHeavyFrom, 1, sp.pressure);
  const dent = new Float32Array(w * h);
  if (depthAmt > 0) {
    const m = o.maskOnly || out;
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      const b = m[j * w + i], g = m[(j + 1) * w + i + 1] - m[(j - 1) * w + i - 1];
      dent[j * w + i] = depthAmt * (0.35 * b + Math.max(0, -g) * 0.9 + Math.max(0, g) * 0.25);
    }
  }
  return { x0, y0, w, h, cov: out, dent };
}

// Dirty type: an empty pixel with ink on all four sides within `R` pixels is inside a counter. Fill it.
function packCounters(cov, shape, w, h, R, amount, seed) {
  const L = new Int16Array(w * h), Rt = new Int16Array(w * h), U = new Int16Array(w * h), D = new Int16Array(w * h), BIG = 999;
  for (let j = 0; j < h; j++) {
    let last = -BIG; for (let i = 0; i < w; i++) { if (shape[j * w + i] > 0.5) last = i; L[j * w + i] = i - last; }
    last = BIG * 2; for (let i = w - 1; i >= 0; i--) { if (shape[j * w + i] > 0.5) last = i; Rt[j * w + i] = last - i; }
  }
  for (let i = 0; i < w; i++) {
    let last = -BIG; for (let j = 0; j < h; j++) { if (shape[j * w + i] > 0.5) last = j; U[j * w + i] = j - last; }
    last = BIG * 2; for (let j = h - 1; j >= 0; j--) { if (shape[j * w + i] > 0.5) last = j; D[j * w + i] = last - j; }
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i;
    if (shape[k] > 0.5 || L[k] > R || Rt[k] > R || U[k] > R * 1.3 || D[k] > R * 1.3) continue;
    const v = amount * (0.8 + 0.4 * valueNoise(i * 0.35, j * 0.35, seed + 5));
    if (v > cov[k]) cov[k] = clamp(v, 0, 1);
  }
}

// 3x3 blur by `bleed`, then a soft threshold. Monotonic in the input.
function bleedAndSoften(c, w, h, bleed) {
  const o = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let sum = 0, n = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const jj = j + dj, ii = i + di;
      if (jj < 0 || ii < 0 || jj >= h || ii >= w) continue;
      sum += c[jj * w + ii]; n++;
    }
    const v = (1 - bleed) * c[j * w + i] + bleed * (n ? sum / n : 0);
    o[j * w + i] = clamp(v * (0.62 + 0.38 * smooth(0.02, 0.35, v)) * 1.3, 0, 1);
  }
  return o;
}

// All tiles for one key. ribbon: 'black' | 'red' | 'stencil'.
// Returns [{tile, color: [r,g,b] multipliers, kind: 'ink'|'dent'}] in order.
export function strikeTiles(ch, sp, ribbon, ppi, px, py, P = INK) {
  const list = [];
  const stencil = ribbon === 'stencil';
  if (!stencil) {
    const capital = /[A-Z0-9]/.test(ch);
    if (ribbon === 'black' && capital && P.redBleed > 0) {
      const t = renderStrike(ch, sp, ppi, px, py, P, { darkness: sp.darkness * P.redBleed / P.baseDark * 0.93, dy: P.redShadowDy });
      if (t) list.push({ tile: t, color: RIBBON_COLOURS.red, kind: 'ink' });
    }
    const t = renderStrike(ch, sp, ppi, px, py, P);
    if (!t) return list;
    list.push({ tile: t, color: RIBBON_COLOURS[ribbon] || RIBBON_COLOURS.black, kind: 'ink' });
    list.push({ tile: t, color: null, kind: 'dent' });
  } else {
    const t = renderStrike(ch, sp, ppi, px, py, P, { stencil: true, darkness: 0.9 });
    if (t) list.push({ tile: t, color: null, kind: 'dent' });
  }
  return list;
}

// ---- compositing ------------------------------------------------------------
// buf: { w, h, data: Uint8ClampedArray RGBA }. Every factor is <= 1: darkness only grows.
export function compositeTile(buf, tile, color) {
  const { w: bw, h: bh, data } = buf;
  for (let j = 0; j < tile.h; j++) {
    const y = tile.y0 + j; if (y < 0 || y >= bh) continue;
    for (let i = 0; i < tile.w; i++) {
      const c = tile.cov[j * tile.w + i]; if (c < 0.004) continue;
      const x = tile.x0 + i; if (x < 0 || x >= bw) continue;
      const k = (y * bw + x) * 4;
      data[k] = Math.floor(data[k] * (1 - c * (1 - color[0])));
      data[k + 1] = Math.floor(data[k + 1] * (1 - c * (1 - color[1])));
      data[k + 2] = Math.floor(data[k + 2] * (1 - c * (1 - color[2])));
    }
  }
}
export function compositeDent(buf, tile) {
  const { w: bw, h: bh, data } = buf;
  for (let j = 0; j < tile.h; j++) {
    const y = tile.y0 + j; if (y < 0 || y >= bh) continue;
    for (let i = 0; i < tile.w; i++) {
      const d = tile.dent[j * tile.w + i]; if (d < 0.004) continue;
      const x = tile.x0 + i; if (x < 0 || x >= bw) continue;
      const k = (y * bw + x) * 4, f = 1 - d;
      data[k] = Math.floor(data[k] * f); data[k + 1] = Math.floor(data[k + 1] * f); data[k + 2] = Math.floor(data[k + 2] * f);
    }
  }
}
export function applyTiles(buf, list) {
  for (const t of list) { if (t.kind === 'dent') compositeDent(buf, t.tile); else compositeTile(buf, t.tile, t.color); }
}
export function tileBounds(list) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const t of list) { x0 = Math.min(x0, t.tile.x0); y0 = Math.min(y0, t.tile.y0); x1 = Math.max(x1, t.tile.x0 + t.tile.w); y1 = Math.max(y1, t.tile.y0 + t.tile.h); }
  return { x0, y0, x1, y1 };
}
export function tileCoverage(tile) { let s = 0; for (let i = 0; i < tile.cov.length; i++) s += tile.cov[i]; return s; }
export function darknessSum(buf) {   // sum of (255 - luminance) over the buffer
  let s = 0; const d = buf.data;
  for (let k = 0; k < d.length; k += 4) s += 255 - (0.3 * d[k] + 0.59 * d[k + 1] + 0.11 * d[k + 2]);
  return s;
}

// ---- paper ------------------------------------------------------------------
export function makePaper(w, h, seed, P = INK) {
  const data = new Uint8ClampedArray(w * h * 4);
  const [pr, pg, pb] = P.paperRGB, rnd = mulberry32(hash32(seed, 5, 5));
  // cloudy mottle on a coarse grid (8 px), bilinear; fine grain from a cheap xorshift
  const S = 8, gw = Math.ceil(w / S) + 2, gh = Math.ceil(h / S) + 2, mot = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    mot[j * gw + i] = (valueNoise(i * S / 90, j * S / 90, seed) - 0.5) * 2 * P.paperMottle + (valueNoise(i * S / 23, j * S / 23, seed + 3) - 0.5) * P.paperMottle;
  }
  let xs = (hash32(seed, 77) | 1) >>> 0;
  for (let y = 0; y < h; y++) {
    const gj = (y / S) | 0, fy = (y % S) / S;
    for (let x = 0; x < w; x++) {
      xs ^= xs << 13; xs >>>= 0; xs ^= xs >>> 17; xs ^= xs << 5; xs >>>= 0;
      const gi = (x / S) | 0, fx = (x % S) / S, o = gj * gw + gi;
      const m = (mot[o] * (1 - fx) + mot[o + 1] * fx) * (1 - fy) + (mot[o + gw] * (1 - fx) + mot[o + gw + 1] * fx) * fy;
      const a = (xs / 4294967296 - 0.5) * 2 * P.paperGrain + m, k = (y * w + x) * 4;
      data[k] = pr + a; data[k + 1] = pg + a; data[k + 2] = pb + a * 1.1; data[k + 3] = 255;
    }
  }
  const n = Math.floor(w * h * P.fibreDensity);
  for (let f = 0; f < n; f++) {
    let x = rnd() * w, y = rnd() * h; const ang = rnd() * 6.283, len = 5 + rnd() * 16;
    const dv = (rnd() < 0.7 ? -1 : 1) * (2 + rnd() * 5), cu = (rnd() - 0.5) * 0.12;
    let a = ang;
    for (let t = 0; t < len; t++) {
      const xi = x | 0, yi = y | 0;
      if (xi >= 0 && yi >= 0 && xi < w && yi < h) { const k = (yi * w + xi) * 4; data[k] += dv; data[k + 1] += dv; data[k + 2] += dv * 0.9; }
      x += Math.cos(a); y += Math.sin(a); a += cu;
    }
  }
  return { w, h, data };
}
