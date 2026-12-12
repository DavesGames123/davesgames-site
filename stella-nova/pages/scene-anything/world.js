// ============================================================================
//  SceneAnything  ·  world.js — a toy world for the level-of-detail rule
// ----------------------------------------------------------------------------
//  Our own model, written from Sec. 3.5 and supplement S3 of the paper. It
//  is not the authors' code. A seeded world of elements (houses, landmarks,
//  trees or garden plants) stands on flat ground. A camera flies a short
//  path and "films" it at 1280 x 720. For every frame a z-buffer at 320 x 180
//  gives each element its visible mask area, and each part (window, column,
//  leaf) a mask when it is visible and at least 4 px wide. From those masks
//  the rule of Eqs. 1-4 sets a level per element:
//    L2 part by part    S1 and S2 and F
//    L1 fitted instance S1 only (or S1 and S2 with F failed)
//    L0 recipe          the rest (also every element that never had a mask)
//  F needs a fit. A real author fits a generator; here the median IoU of a
//  fitted silhouette is a made-up function of mask size and separability
//  (fitIoU). Separability is the thing the visibility tests cannot see.
//
//  Exports:  makeWorld  measure  classify  drawList  project  PRESETS  LEVEL
//  grep -n: "function makeWorld"  "function measure"  "function classify"
//           "function drawList"  "function fitIoU"  "function inShape"
// ============================================================================

export const W = 1280, H = 720, BW = 320, BH = 180, BS = W / BW;
export const LEVEL = { RECIPE: 0, FITTED: 1, PARTS: 2 };

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export { median };

// ── presets ──
// cam: height (m), pitch (deg, down), hfov (deg); path: x0, x1, z0, z1 (m)
export const PRESETS = {
  city: { label: 'City from a hill', cam: { h: 55, pitch: 9, hfov: 50 }, path: [-40, 40, 0, 30], frames: 48, sky: [[86, 120, 160], [196, 206, 214]], ground: [[150, 156, 152], [66, 72, 62]] },
  garden: { label: 'Garden bed', cam: { h: 1.45, pitch: 33, hfov: 66 }, path: [-1.1, 1.1, 0, 0.5], frames: 48, sky: [[150, 160, 150], [190, 196, 182]], ground: [[92, 72, 52], [66, 50, 36]] },
};

// ── world ──
export function makeWorld(preset = 'city', seed = 7) {
  const P = PRESETS[preset], R = rng(seed * 9973 + (preset === 'city' ? 1 : 2));
  const els = [];
  const add = e => { e.id = els.length; els.push(e); };
  if (preset === 'city') {
    // landmarks near the front: wide, with a column row and window rows
    for (let i = 0; i < 4; i++) {
      const z = 70 + i * 24 + R() * 10, x = (i - 1.5) * 52 + (R() - 0.5) * 20, w = 42 + R() * 24, h = 22 + R() * 12;
      const parts = [], nc = Math.round(w / 4.6);
      for (let k = 0; k < nc; k++) parts.push({ x: (k + 0.5) / nc, y: 0.3, s: 1.3, kind: 'col' });
      for (let r = 0; r < 2; r++) for (let k = 0; k < nc - 1; k++) parts.push({ x: (k + 1) / nc, y: 0.62 + r * 0.18, s: 1.4, kind: 'win' });
      add({ kind: 'landmark', x, z, w, h, sep: 0.85 + R() * 0.15, parts, col: [222, 214, 196] });
    }
    // rows of houses; blocks are terraced (low separability) or detached
    for (let z = 125; z <= 760; z += 19) {
      const half = z * 0.62, terr = [];
      for (let x = -half; x < half;) {
        const block = Math.floor((x + 5000) / 90);
        if (terr[block] === undefined) terr[block] = R() < 0.45;
        const t = terr[block], w = t ? 7 + R() * 3 : 8 + R() * 5;
        if (R() < (t ? 0.04 : 0.16)) { // a tree in the gap
          add({ kind: 'tree', x: x + 3, z: z + 6 + R() * 6, w: 6 + R() * 4, h: 8 + R() * 6, sep: 0.5 + R() * 0.4, parts: blobs(R, 5, 2.2), col: [70 + R() * 20, 98 + R() * 20, 62] });
          x += 8; continue;
        }
        const h = 6 + R() * 6, floors = Math.max(1, Math.round(h / 3.2)), nw = Math.max(1, Math.round(w / 3.4)), parts = [];
        for (let f = 0; f < floors; f++) for (let k = 0; k < nw; k++) parts.push({ x: (k + 0.5) / nw, y: (f + 0.45) / floors * 0.72, s: 1.0, kind: 'win' });
        const hue = R();
        add({ kind: 'house', x: x + w / 2, z: z + R() * 3, w, h, sep: t ? 0.18 + R() * 0.25 : 0.7 + R() * 0.3, parts,
          col: hue < 0.4 ? [206, 190, 160] : hue < 0.7 ? [196, 168, 140] : [178, 182, 178], roof: R() < 0.6 ? [150, 78, 58] : [92, 96, 104] });
        x += w + (t ? 0 : 2 + R() * 4);
      }
    }
  } else {
    // a garden bed: plants of four kinds, leaves as parts
    const kinds = [
      ['fern', 0.5, 0.4, [14, 24], 0.08, [74, 120, 60]],
      ['shrub', 0.6, 0.55, [22, 34], 0.05, [58, 96, 52]],
      ['lily', 0.4, 0.5, [8, 14], 0.04, [96, 138, 70]],
      ['weed', 0.16, 0.18, [4, 7], 0.03, [118, 140, 72]],
    ];
    for (let i = 0; i < 150; i++) {
      const z = 1.4 + Math.pow(R(), 0.8) * 3.6, x = (R() - 0.5) * 2 * z * 0.66, k = kinds[R() < 0.2 ? 0 : R() < 0.3 ? 1 : R() < 0.5 ? 2 : 3];
      const s = 0.7 + R() * 0.6, n = Math.round(k[3][0] + R() * (k[3][1] - k[3][0]));
      const dense = Math.abs(x) < 0.6 && z > 2.6;
      add({ kind: 'plant', sub: k[0], x, z, w: k[1] * s, h: k[2] * s, sep: dense ? 0.2 + R() * 0.35 : 0.55 + R() * 0.45, parts: blobs(R, n, k[4]), col: k[5].map(c => c + (R() - 0.5) * 24) });
    }
  }
  return { preset, P, els, T: P.frames, seed };
}
function blobs(R, n, s) {
  const p = [];
  for (let i = 0; i < n; i++) { const a = R() * Math.PI * 2, r = Math.sqrt(R()) * 0.42; p.push({ x: 0.5 + Math.cos(a) * r, y: 0.55 + Math.sin(a) * r * 0.85, s: s * (0.8 + R() * 0.4), kind: 'leaf' }); }
  return p;
}

// ── camera ──
export function camera(world, t) {
  const { cam, path } = world.P, u = world.T > 1 ? t / (world.T - 1) : 0;
  const ph = cam.pitch * Math.PI / 180, f = (W / 2) / Math.tan(cam.hfov * Math.PI / 360);
  return { x: path[0] + (path[1] - path[0]) * u, y: cam.h, z: path[2] + (path[3] - path[2]) * u, s: Math.sin(ph), c: Math.cos(ph), f };
}
export function project(C, X, Y, Z) {
  const dx = X - C.x, dy = Y - C.y, dz = Z - C.z;
  const zc = dz * C.c - dy * C.s, yc = dy * C.c + dz * C.s;
  return [W / 2 + C.f * dx / zc, H / 2 - C.f * yc / zc, zc];
}
// screen box of an element: [u0, u1, vTop, vBot, zc]
function box(C, e) {
  const a = project(C, e.x - e.w / 2, 0, e.z), b = project(C, e.x + e.w / 2, e.h, e.z);
  return [a[0], b[0], b[1], a[1], a[2]];
}
// fx across 0..1, fy from the base 0..1
export function inShape(e, fx, fy) {
  if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return false;
  if (e.kind === 'house') return fy < 0.72 || Math.abs(fx - 0.5) < (1 - fy) / 0.28 * 0.5;
  if (e.kind === 'tree') return ((fx - 0.5) / 0.5) ** 2 + ((fy - 0.62) / 0.38) ** 2 < 1 || (Math.abs(fx - 0.5) < 0.06 && fy < 0.3);
  if (e.kind === 'plant') return ((fx - 0.5) / 0.5) ** 2 + ((fy - 0.5) / 0.5) ** 2 < 1;
  return true;
}
const AREA = { house: 0.86, tree: 0.63, plant: Math.PI / 4, landmark: 1 };

// Toy fit: the median IoU a generator reaches against an element's masks.
// Small masks fit worse (edge pixels), merged outlines fit worse (sep).
export function fitIoU(areaPx, sep, noise) {
  return Math.max(0, Math.min(1, (1 - 2.2 / Math.sqrt(Math.max(1, areaPx))) * (1 - 0.6 * (1 - sep)) + noise));
}

// ── measurements: masks per frame, part masks, fit ──
export function measure(world) {
  const els = world.els, n = els.length;
  const M = els.map(() => ({ a: [], iou: [], parts: [], frames: [] }));
  const owner = new Int32Array(BW * BH), R = rng(world.seed * 31 + 5);
  const fp = new Int32Array(n), own = new Int32Array(n), boxes = new Array(n);
  for (let t = 0; t < world.T; t++) {
    const C = camera(world, t);
    owner.fill(-1); fp.fill(0); own.fill(0);
    const order = [];
    for (let i = 0; i < n; i++) { const b = box(C, els[i]); boxes[i] = b; if (b[4] > 0.3 && b[1] > 0 && b[0] < W && b[3] > 0 && b[2] < H) order.push(i); }
    order.sort((i, j) => boxes[i][4] - boxes[j][4]);   // near first: the first writer owns a pixel
    for (const i of order) {
      const [u0, u1, v0, v1] = boxes[i], e = els[i];
      const x0 = Math.max(0, Math.floor(u0 / BS)), x1 = Math.min(BW - 1, Math.floor(u1 / BS)), y0 = Math.max(0, Math.floor(v0 / BS)), y1 = Math.min(BH - 1, Math.floor(v1 / BS));
      let any = 0;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const cx = (x + 0.5) * BS, cy = (y + 0.5) * BS;
        if (!inShape(e, (cx - u0) / (u1 - u0), (v1 - cy) / (v1 - v0))) continue;
        any++; fp[i]++;
        const k = y * BW + x; if (owner[k] < 0) { owner[k] = i; own[i]++; }
      }
      if (!any) { // smaller than a buffer pixel: its centre pixel decides
        const cx = Math.min(BW - 1, Math.max(0, Math.floor((u0 + u1) / 2 / BS))), cy = Math.min(BH - 1, Math.max(0, Math.floor((v0 + v1) * 0.5 / BS)));
        fp[i] = 1; const k = cy * BW + cx; if (owner[k] < 0) { owner[k] = i; own[i] = 1; }
      }
    }
    for (const i of order) {
      const [u0, u1, v0, v1, zc] = boxes[i], e = els[i];
      const vis = own[i] / Math.max(1, fp[i]);
      const cu0 = Math.max(0, u0), cu1 = Math.min(W, u1), cv0 = Math.max(0, v0), cv1 = Math.min(H, v1);
      const clip = Math.max(0, cu1 - cu0) * Math.max(0, cv1 - cv0) / Math.max(1e-9, (u1 - u0) * (v1 - v0));
      const area = (u1 - u0) * (v1 - v0) * AREA[e.kind] * clip * vis;
      if (area < 25 || vis < 0.15) continue;
      const m = M[i];
      m.frames.push(t); m.a.push(area / (W * H));
      m.iou.push(fitIoU(area, e.sep, (R() - 0.5) * 0.06));
      for (const p of e.parts) {
        const pu = u0 + p.x * (u1 - u0), pv = v1 - p.y * (v1 - v0);
        if (pu < 0 || pu >= W || pv < 0 || pv >= H) continue;
        if (owner[Math.floor(pv / BS) * BW + Math.floor(pu / BS)] !== i) continue;
        const d = C.f * p.s / zc;
        if (d >= 4) m.parts.push(d);
      }
    }
  }
  return M;
}

// ── the rule, Eqs. 1-4 ──
// thr: { n1, a1 (% of frame), a2 (%), a0 (%), n2, w0 (px), m0, tau }
export function classify(world, M, thr, ruleOn = true) {
  const out = M.map(m => {
    const Tn = m.frames.length, med = median(m.a) * 100, nA0 = m.a.filter(a => a * 100 >= thr.a0).length;
    const w = median(m.parts), mm = m.parts.length, F = median(m.iou);
    const S1 = Tn >= thr.n1 && med >= thr.a1;
    const S2 = med >= (thr.a2 || 0) && nA0 >= thr.n2 && w >= thr.w0 && mm >= (thr.m0 || 0);
    const Fp = F >= thr.tau;
    let level = S1 && S2 && Fp ? 2 : S1 ? 1 : 0;
    if (!ruleOn) level = S1 ? 1 : 0;
    return { Tn, med, nA0, w, m: mm, F, S1, S2, Fp, proposed: S1 && S2 ? 2 : S1 ? 1 : 0, level, unseen: Tn === 0 };
  });
  const count = [0, 0, 0], fellBack = out.filter(r => r.proposed === 2 && r.level === 1).length;
  let pxAll = 0, px2 = 0;
  out.forEach((r, i) => {
    count[r.level]++;
    const e = world.els[i];
    if (e.kind === 'house' || e.kind === 'landmark' || e.kind === 'plant') {
      const s = M[i].a.reduce((x, y) => x + y, 0); pxAll += s; if (r.level === 2) px2 += s;
    }
  });
  return { rows: out, count, unseen: out.filter(r => r.unseen).length, fellBack, share2: pxAll ? px2 / pxAll : 0 };
}

// ── draw list for one frame ──
// prims: {t:'grad', y0, y1, c0, c1} {t:'rect', x, y, w, h, c} {t:'poly', p:[x,y,...], c} {t:'ell', x, y, rx, ry, c}
// c = [r, g, b, a]. Coordinates are in 1280 x 720 units; the caller scales.
export const LV_COL = [[134, 220, 124], [98, 196, 255], [255, 154, 98]];
export const UNSEEN_COL = [120, 128, 140];
export function drawList(world, cls, t, mode = 'render') {
  const C = camera(world, t), P = world.P, out = [];
  const hz = project(C, C.x, 0, C.z + 1e6)[1];
  out.push({ t: 'grad', y0: 0, y1: Math.max(0, hz), c0: [...P.sky[0], 1], c1: [...P.sky[1], 1] });
  out.push({ t: 'grad', y0: Math.max(0, hz), y1: H, c0: [...P.ground[0], 1], c1: [...P.ground[1], 1] });
  const idx = [];
  world.els.forEach((e, i) => { const b = box(C, e); if (b[4] > 0.3 && b[1] > -50 && b[0] < W + 50 && b[3] > -50 && b[2] < H + 50) idx.push([i, b]); });
  idx.sort((p, q) => q[1][4] - p[1][4]);   // far first
  const R = rng(world.seed + 101);
  const jit = world.els.map(() => R());
  for (const [i, [u0, u1, v0, v1]] of idx) {
    const e = world.els[i], r = cls.rows[i], L = r.level, w = u1 - u0, h = v1 - v0;
    const tint = mode === 'levels';
    const base = tint ? (r.unseen ? UNSEEN_COL : LV_COL[L]) : L === 0 ? e.col.map(c => c * (0.92 + jit[i] * 0.16)) : e.col;
    const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k, 1];
    if (e.kind === 'house') {
      const roof = tint ? shade(base, 0.7) : [...(L === 0 ? e.roof.map(c => c * (0.9 + jit[i] * 0.2)) : e.roof), 1];
      out.push({ t: 'rect', x: u0, y: v1 - h * 0.72, w, h: h * 0.72, c: shade(base, 1) });
      out.push({ t: 'poly', p: [u0, v1 - h * 0.72, u1, v1 - h * 0.72, (u0 + u1) / 2, v0], c: roof });
      if (w > 4) windows(out, e, L, u0, v1, w, h, tint);
    } else if (e.kind === 'landmark') {
      out.push({ t: 'rect', x: u0, y: v0, w, h, c: shade(base, 1) });
      out.push({ t: 'rect', x: u0, y: v0, w, h: h * 0.08, c: shade(base, 0.78) });
      if (w > 4) windows(out, e, L, u0, v1, w, h, tint);
    } else {
      const tree = e.kind === 'tree';
      if (tree) out.push({ t: 'rect', x: (u0 + u1) / 2 - w * 0.05, y: v1 - h * 0.3, w: w * 0.1, h: h * 0.3, c: tint ? shade(base, 0.6) : [86, 64, 44, 1] });
      const cy = tree ? v1 - h * 0.62 : v1 - h * 0.5, ry = tree ? h * 0.38 : h * 0.5;
      out.push({ t: 'ell', x: (u0 + u1) / 2, y: cy, rx: w / 2, ry, c: shade(base, 0.82) });
      if (w > 6) leaves(out, e, L, u0, v1, w, h, base, i);
    }
  }
  return out;
}
function windows(out, e, L, u0, v1, w, h, tint) {
  const dark = tint ? [20, 26, 34, 0.55] : [44, 52, 64, 1];
  if (L === 0) return;   // a recipe: wall colour only, at this distance
  const parts = e.parts;
  for (let k = 0; k < parts.length; k++) {
    const p = parts[k];
    // L2 uses the measured part positions, L1 the generator's even grid
    const px = L === 2 ? p.x : (k % 4 + 0.5) / 4 * 0.9 + 0.05, py = L === 2 ? p.y : p.y;
    const s = p.s / e.w * w * (p.kind === 'col' ? 0.8 : 0.6);
    if (p.kind === 'col') out.push({ t: 'rect', x: u0 + px * w - s / 2, y: v1 - h * 0.6, w: s, h: h * 0.52, c: tint ? [255, 255, 255, 0.35] : [240, 236, 226, 1] });
    else out.push({ t: 'rect', x: u0 + px * w - s / 2, y: v1 - py * h - s * 0.7, w: s, h: s * 1.4, c: dark });
  }
}
function leaves(out, e, L, u0, v1, w, h, base, i) {
  if (L === 0) return;
  const n = L === 2 ? e.parts.length : 6;
  for (let k = 0; k < n; k++) {
    const p = L === 2 ? e.parts[k] : { x: 0.5 + 0.3 * Math.cos(k / n * 6.283 + i), y: 0.55 + 0.25 * Math.sin(k / n * 6.283 + i), s: e.parts[0] ? e.parts[0].s : 0.05 };
    const r = Math.max(1, p.s / e.w * w * 0.7);
    const k2 = 0.95 + 0.25 * ((k * 37 + i * 11) % 7) / 7;
    out.push({ t: 'ell', x: u0 + p.x * w, y: v1 - p.y * h, rx: r, ry: r * 0.7, c: [base[0] * k2, base[1] * k2, base[2] * k2, 1] });
  }
}

// top-down map data: element x, z and the camera path
export function mapData(world) {
  return { els: world.els.map(e => [e.x, e.z, e.w]), path: world.P.path };
}

// the element under a screen point (1280 x 720 units) at frame t, or -1
export function pick(world, t, x, y) {
  const C = camera(world, t);
  let best = -1, bz = Infinity;
  world.els.forEach((e, i) => {
    const [u0, u1, v0, v1, zc] = box(C, e);
    if (zc < 0.3 || zc >= bz || x < u0 || x > u1 || y < v0 || y > v1) return;
    if (inShape(e, (x - u0) / (u1 - u0), (v1 - y) / (v1 - v0))) { best = i; bz = zc; }
  });
  return best;
}
