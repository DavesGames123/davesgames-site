// ============================================================================
//  QAPT  ·  tracer.js — our toy path tracer and the sample allocation (no DOM)
// ----------------------------------------------------------------------------
//  A small CPU path tracer for Figure 3. It is our own code. It is not the
//  renderer of the paper (a modified Blender Cycles CUDA kernel), and the two
//  trained networks of the paper are replaced by the stand-ins below.
//
//  From the paper (Fan and Nießner, arXiv:2612.06237), used as written:
//    Eq. 2   R = { b | sigma_bc > 0.1 max sigma }        the relevant region
//    Eq. 3   r_b = 1 - prod_c (1 - sigma_bc)             the relevance score
//    Eq. 4   p_bc = sigma_bc / sum_c sigma_bc            the lobe probability
//    Eq. 9   kappa_b = kappa r_b / sum_b r_b             samples for a block
//    Eq. 10  q_bc = min(1, d_bc sqrt(T))                 roulette survival
//  Blocks are 4 x 4 pixels. Blocks outside R get no samples.
//
//  Our stand-ins:
//    U (relevance module)  relevance(): sigma comes from the object ids of the
//        G-buffer and a table for each question, then a blur. It also covers
//        the shadow of each object on the table, diffuse only. The paper's
//        first-pass labels add a band below each object for the same reason.
//    D (budget module)     the difficulty d_b is the relative spread of the
//        probe samples near the block, held in [D_MIN, 1].
//    Phi (overall budget)  not modelled. The caller gives the total.
//
//  Light: one lamp, sampled directly at each diffuse hit. The lamp counts on
//  a path only while all bounces from the camera were specular, so caustic
//  paths (diffuse, then specular, then the lamp) are left out, as with the
//  caustics switch of a production renderer.
//
//  The scene is a table top with pairs of balls that differ in one cue only,
//  as in the paper's dataset: clear and green glass (transmission), matte and
//  polished red (glossy), resting and floating blue (contact shadow).
//
//  grep -n: "export const QUESTIONS"  "function hit"  "function trace"
//           "export function gbuffer"  "export function relevance"
//           "export function allocate"  "export function renderUniform"
//           "export function renderQapt"  "export function makeReference"
//           "export function toDisplay"  "export function rmse"
// ============================================================================

export const W = 240, H = 176, BLOCK = 4, BW = W / BLOCK, BH = H / BLOCK;
export const PATCH = 8, PW = W / PATCH, PH = H / PATCH, TOKENS = PW * PH;   // 30 x 22 = 660
export const PROBES = 2;          // probe samples for each block of R
export const D_MIN = 0.25;        // floor of the difficulty stand-in
export const REGION_CUT = 0.1;    // Eq. 2
export const EXPOSURE = 2.4, GAMMA = 2.2;
const MAX_DEPTH = 8, EPS = 1e-4;

// ── scene ───────────────────────────────────────────────────────────────────
// type: 0 diffuse (with an optional clear coat f0), 1 metal, 2 glass, 3 lamp
const M = {
  table:  { type: 0, kd: [0.52, 0.40, 0.28], f0: 0 },
  wall:   { type: 0, kd: [0.46, 0.44, 0.42], f0: 0 },
  redM:   { type: 0, kd: [0.62, 0.09, 0.07], f0: 0 },
  redP:   { type: 0, kd: [0.62, 0.09, 0.07], f0: 0.09, rough: 0.03 },
  blue:   { type: 0, kd: [0.10, 0.24, 0.66], f0: 0.04, rough: 0.12 },
  white:  { type: 0, kd: [0.70, 0.69, 0.66], f0: 0 },
  lemon:  { type: 0, kd: [0.82, 0.70, 0.10], f0: 0 },
  plum:   { type: 0, kd: [0.50, 0.14, 0.52], f0: 0 },
  chrome: { type: 1, gc: [0.90, 0.90, 0.93], rough: 0.02 },
  glass:  { type: 2, ior: 1.5, tc: [1, 1, 1] },
  green:  { type: 2, ior: 1.5, tc: [0.50, 0.92, 0.60] },
  lamp:   { type: 3 },
};
export const OBJECTS = [
  { name: 'clear glass ball', c: [-2.2, 0.85, -0.2], r: 0.85, m: M.glass },
  { name: 'green glass ball', c: [2.5, 0.85, -0.9], r: 0.85, m: M.green },
  { name: 'matte red ball', c: [-0.9, 0.6, 1.7], r: 0.6, m: M.redM },
  { name: 'polished red ball', c: [0.9, 0.6, 1.9], r: 0.6, m: M.redP },
  { name: 'resting blue ball', c: [-0.5, 0.5, -1.6], r: 0.5, m: M.blue },
  { name: 'floating blue ball', c: [0.9, 0.78, -1.8], r: 0.5, m: M.blue },
  { name: 'chrome ball', c: [3.3, 0.45, 1.2], r: 0.45, m: M.chrome },
  { name: 'white ball', c: [-3.4, 0.5, 1.3], r: 0.5, m: M.white },
  { name: 'lemon', c: [-2.6, 0.4, -2.0], r: 0.4, m: M.lemon },
  { name: 'plum', c: [2.95, 0.4, -2.7], r: 0.4, m: M.plum },
  { name: 'lamp', c: [-5.5, 6.5, 4.0], r: 1.3, m: M.lamp },
];
export const ID = { glass: 0, green: 1, redM: 2, redP: 3, blueRest: 4, blueFloat: 5, chrome: 6, white: 7, lemon: 8, plum: 9, lamp: 10, table: 11, wall: 12 };
const NS = OBJECTS.length, LAMP = ID.lamp, TABLE = ID.table, WALL = ID.wall, WALL_Z = -4.5;
const SX = new Float64Array(NS), SY = new Float64Array(NS), SZ = new Float64Array(NS), SR = new Float64Array(NS);
OBJECTS.forEach((o, i) => { SX[i] = o.c[0]; SY[i] = o.c[1]; SZ[i] = o.c[2]; SR[i] = o.r; });
const MATS = OBJECTS.map(o => o.m).concat([M.table, M.wall]);
const EMIT = [26, 24, 20], ENV = [0.035, 0.040, 0.055];

/** The questions of Figure 3. sigma is the stand-in output of U for the target objects. */
export const QUESTIONS = [
  { key: 'glass', text: 'What is behind the clear glass ball?', comp: 2, targets: [ID.glass, ID.green], sigma: [0.10, 0.16, 0.92],
    why: 'Both glass balls are candidates, so both light up, mostly in transmission: the answer is what you see through the clear one.' },
  { key: 'polish', text: 'Which red ball is polished?', comp: 1, targets: [ID.redM, ID.redP], sigma: [0.22, 0.92, 0.03],
    why: 'The two red balls differ only in a highlight, so the glossy component gets the samples.' },
  { key: 'float', text: 'Which blue ball floats above the table?', comp: 0, targets: [ID.blueRest, ID.blueFloat], sigma: [0.92, 0.10, 0.03],
    why: 'The cue is the gap between a ball and its shadow, so the diffuse component and the band below each ball get the samples.' },
];

// ── random numbers ──────────────────────────────────────────────────────────
export function rng32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── camera ──────────────────────────────────────────────────────────────────
const CAM = (() => {
  const eye = [0, 4.6, 9.2], at = [0, 0.5, -0.4], fov = 36 * Math.PI / 180;
  let fx = at[0] - eye[0], fy = at[1] - eye[1], fz = at[2] - eye[2];
  const fl = Math.hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
  let rx = -fz, rz = fx; const rl = Math.hypot(rx, rz); rx /= rl; rz /= rl;          // right = f x up, up = (0,1,0)
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;                          // up = r x f
  const th = Math.tan(fov / 2), tw = th * W / H;
  return { eye, fx, fy, fz, rx, rz, ux, uy, uz, th, tw };
})();
let RDX = 0, RDY = 0, RDZ = 0;
/** The camera ray through the image point (px, py), in pixels. Writes RDX, RDY, RDZ. */
function primary(px, py) {
  const sx = (2 * px / W - 1) * CAM.tw, sy = (1 - 2 * py / H) * CAM.th;
  const x = CAM.fx + sx * CAM.rx + sy * CAM.ux, y = CAM.fy + sy * CAM.uy, z = CAM.fz + sx * CAM.rz + sy * CAM.uz;
  const l = Math.hypot(x, y, z);
  RDX = x / l; RDY = y / l; RDZ = z / l;
}

// ── intersection ────────────────────────────────────────────────────────────
let T_HIT = 0;
/** The nearest surface on the ray: its id, or -1. Writes T_HIT. */
function hit(ox, oy, oz, dx, dy, dz) {
  let t = 1e30, id = -1;
  if (dy < -1e-9) { const tt = -oy / dy; if (tt > EPS && tt < t) { t = tt; id = TABLE; } }
  if (dz < -1e-9) { const tt = (WALL_Z - oz) / dz; if (tt > EPS && tt < t) { t = tt; id = WALL; } }
  for (let i = 0; i < NS; i++) {
    const cx = ox - SX[i], cy = oy - SY[i], cz = oz - SZ[i];
    const b = cx * dx + cy * dy + cz * dz, disc = b * b - (cx * cx + cy * cy + cz * cz - SR[i] * SR[i]);
    if (disc <= 0) continue;
    const s = Math.sqrt(disc);
    let tt = -b - s; if (tt <= EPS) tt = -b + s;
    if (tt > EPS && tt < t) { t = tt; id = i; }
  }
  T_HIT = t;
  return id;
}

// ── one path ────────────────────────────────────────────────────────────────
const OUT = new Float64Array(3);
let LOBE = -1, SEGS = 0;
/**
 * Trace one path. Writes the radiance to OUT, the lobe of the first hit to
 * LOBE (0 diffuse, 1 glossy, 2 transmission, -1 none) and the segment count
 * to SEGS. pD, pG, pT: the lobe probabilities of Eq. 4 for the first hit, or
 * pD < 0 for the usual choice in proportion to lobe energy. d: the difficulty
 * of Eq. 10 (1 for a plain path tracer).
 */
function trace(ox, oy, oz, dx, dy, dz, rng, pD, pG, pT, d) {
  let tr = 1, tg = 1, tb = 1, lr = 0, lg = 0, lb = 0, emit = true;
  LOBE = -1; SEGS = 0;
  for (let depth = 0; depth < MAX_DEPTH; depth++) {
    const id = hit(ox, oy, oz, dx, dy, dz);
    SEGS++;
    if (id < 0) { lr += tr * ENV[0]; lg += tg * ENV[1]; lb += tb * ENV[2]; break; }
    if (id === LAMP) { if (emit) { lr += tr * EMIT[0]; lg += tg * EMIT[1]; lb += tb * EMIT[2]; } break; }
    const t = T_HIT, px = ox + dx * t, py = oy + dy * t, pz = oz + dz * t;
    let nx, ny, nz;
    if (id === TABLE) { nx = 0; ny = 1; nz = 0; }
    else if (id === WALL) { nx = 0; ny = 0; nz = 1; }
    else { const ir = 1 / SR[id]; nx = (px - SX[id]) * ir; ny = (py - SY[id]) * ir; nz = (pz - SZ[id]) * ir; }
    const m = MATS[id];
    let cos = -(dx * nx + dy * ny + dz * nz), inside = false;
    if (cos < 0) { inside = true; nx = -nx; ny = -ny; nz = -nz; cos = -cos; }

    // lobe energies
    let eD = 0, eG = 0, eT = 0, eta = 1, cosT = 0;
    if (m.type === 2) {
      eta = inside ? m.ior : 1 / m.ior;
      const sin2 = eta * eta * (1 - cos * cos);
      if (sin2 >= 1) eG = 1;
      else {
        cosT = Math.sqrt(1 - sin2);
        const r0 = ((1 - m.ior) / (1 + m.ior)) ** 2, x = 1 - (inside ? cosT : cos);
        eG = r0 + (1 - r0) * x * x * x * x * x; eT = 1 - eG;
      }
    } else if (m.type === 1) eG = 1;
    else if (m.f0 > 0) { const x = 1 - cos; eG = m.f0 + (1 - m.f0) * x * x * x * x * x; eD = 1 - eG; }
    else eD = 1;

    // lobe choice: Eq. 4 at the first hit, lobe energy after that
    let qD = eD, qG = eG, qT = eT;
    if (depth === 0 && pD >= 0) { qD = eD > 0 ? pD : 0; qG = eG > 0 ? pG : 0; qT = eT > 0 ? pT : 0; }
    const s = qD + qG + qT;
    if (s <= 0) break;
    const u = rng() * s, lobe = u < qD ? 0 : u < qD + qG ? 1 : 2;
    if (depth === 0) LOBE = lobe;

    if (lobe === 0) {
      const w = eD * s / qD;
      tr *= m.kd[0] * w; tg *= m.kd[1] * w; tb *= m.kd[2] * w;
      // direct light: one direction inside the cone that the lamp fills
      const lx = SX[LAMP] - px, ly = SY[LAMP] - py, lz = SZ[LAMP] - pz, d2 = lx * lx + ly * ly + lz * lz, dl = Math.sqrt(d2);
      const cosMax = Math.sqrt(Math.max(0, 1 - SR[LAMP] * SR[LAMP] / d2));
      const wx = lx / dl, wy = ly / dl, wz = lz / dl;
      const ct = 1 - rng() * (1 - cosMax), st = Math.sqrt(Math.max(0, 1 - ct * ct)), ph = 6.283185307179586 * rng();
      let ax, ay, az;                                               // a = any unit vector at a right angle to w
      if (Math.abs(wx) < 0.8) { const l = Math.hypot(wz, wy); ax = 0; ay = -wz / l; az = wy / l; }
      else { const l = Math.hypot(wz, wx); ax = wz / l; ay = 0; az = -wx / l; }
      const bx = wy * az - wz * ay, by = wz * ax - wx * az, bz = wx * ay - wy * ax;
      const cp = Math.cos(ph) * st, sp = Math.sin(ph) * st;
      const sx = wx * ct + ax * cp + bx * sp, sy = wy * ct + ay * cp + by * sp, sz = wz * ct + az * cp + bz * sp;
      const nl = nx * sx + ny * sy + nz * sz;
      if (nl > 0 && hit(px + nx * EPS, py + ny * EPS, pz + nz * EPS, sx, sy, sz) === LAMP) {
        const g = nl * 2 * (1 - cosMax);
        lr += tr * EMIT[0] * g; lg += tg * EMIT[1] * g; lb += tb * EMIT[2] * g;
      }
      // next direction: cosine weighted
      const z = 1 - 2 * rng(), rr = Math.sqrt(Math.max(0, 1 - z * z)), p2 = 6.283185307179586 * rng();
      dx = nx + rr * Math.cos(p2); dy = ny + rr * Math.sin(p2); dz = nz + z;
      const l = Math.hypot(dx, dy, dz);
      if (l < 1e-6) break;
      dx /= l; dy /= l; dz /= l;
      ox = px + nx * EPS; oy = py + ny * EPS; oz = pz + nz * EPS;
      emit = false;
    } else if (lobe === 1) {
      const w = eG * s / qG;
      if (m.type === 1) { tr *= m.gc[0] * w; tg *= m.gc[1] * w; tb *= m.gc[2] * w; } else { tr *= w; tg *= w; tb *= w; }
      dx += 2 * cos * nx; dy += 2 * cos * ny; dz += 2 * cos * nz;
      const rough = m.rough || 0;
      if (rough > 0) {
        const z = 1 - 2 * rng(), rr = Math.sqrt(Math.max(0, 1 - z * z)), p2 = 6.283185307179586 * rng();
        dx += rough * rr * Math.cos(p2); dy += rough * rr * Math.sin(p2); dz += rough * z;
        const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
        if (dx * nx + dy * ny + dz * nz <= 0) break;
      }
      ox = px + nx * EPS; oy = py + ny * EPS; oz = pz + nz * EPS;
    } else {
      const w = eT * s / qT;
      if (!inside) { tr *= m.tc[0] * w; tg *= m.tc[1] * w; tb *= m.tc[2] * w; } else { tr *= w; tg *= w; tb *= w; }
      const k = eta * cos - cosT;
      dx = eta * dx + k * nx; dy = eta * dy + k * ny; dz = eta * dz + k * nz;
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      ox = px - nx * EPS; oy = py - ny * EPS; oz = pz - nz * EPS;
    }

    // Eq. 10: roulette from the second bounce
    if (depth >= 1) {
      const T = Math.max(tr, tg, tb), q = Math.min(1, d * Math.sqrt(T));
      if (rng() >= q) break;
      tr /= q; tg /= q; tb /= q;
    }
  }
  OUT[0] = lr; OUT[1] = lg; OUT[2] = lb;
}

// ── G-buffer ────────────────────────────────────────────────────────────────
let GB = null;
/**
 * The G-buffer of the fixed view, made once: the object id of each pixel
 * centre, the hit point (tx, tz), and a grey shade (albedo and a simple light
 * term) that the relevance and budget views draw under their colours.
 */
export function gbuffer() {
  if (GB) return GB;
  const id = new Int8Array(W * H), shade = new Float32Array(W * H), tx = new Float32Array(W * H), tz = new Float32Array(W * H);
  const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    primary(x + 0.5, y + 0.5);
    const k = hit(CAM.eye[0], CAM.eye[1], CAM.eye[2], RDX, RDY, RDZ), i = y * W + x;
    id[i] = k;
    if (k < 0) continue;
    const px = CAM.eye[0] + RDX * T_HIT, py = CAM.eye[1] + RDY * T_HIT, pz = CAM.eye[2] + RDZ * T_HIT;
    tx[i] = px; tz[i] = pz;
    let nx = 0, ny = 1, nz = 0;
    if (k === WALL) { ny = 0; nz = 1; } else if (k !== TABLE) { nx = (px - SX[k]) / SR[k]; ny = (py - SY[k]) / SR[k]; nz = (pz - SZ[k]) / SR[k]; }
    const lx = SX[LAMP] - px, ly = SY[LAMP] - py, lz = SZ[LAMP] - pz, ll = Math.hypot(lx, ly, lz);
    const m = MATS[k], a = m.type === 0 ? lum(m.kd) : m.type === 1 ? 0.6 : 0.5;
    shade[i] = (0.25 + 0.75 * a) * (0.35 + 0.65 * Math.max(0, (nx * lx + ny * ly + nz * lz) / ll));
  }
  GB = { id, shade, tx, tz };
  return GB;
}

// ── stand-in for U: the relevance map ───────────────────────────────────────
/**
 * sigma for each block and component (BW * BH * 3 values in (0, 1)).
 * q: an entry of QUESTIONS, or { pointer: [bx, by] } in block units, which
 * puts a round spot of equal relevance in all three components there.
 */
export function relevance(q) {
  const g = gbuffer(), raw = new Float32Array(BW * BH * 3);
  if (q.pointer) {
    const [cx, cy] = q.pointer, s2 = 2 * 4.5 * 4.5;
    for (let by = 0; by < BH; by++) for (let bx = 0; bx < BW; bx++) {
      const v = 0.9 * Math.exp(-((bx + 0.5 - cx) ** 2 + (by + 0.5 - cy) ** 2) / s2), o = (by * BW + bx) * 3;
      raw[o] = raw[o + 1] = raw[o + 2] = v;
    }
    return raw;
  }
  const cover = new Float32Array(BW * BH);
  // for each target: the centre and radius of its shadow on the table, and of the place under it
  const spots = q.targets.map(i => {
    const t = SY[i] / (SY[LAMP] - SY[i]);
    return [SX[i] + (SX[i] - SX[LAMP]) * t, SZ[i] + (SZ[i] - SZ[LAMP]) * t, 1.2 * SR[i], SX[i], SZ[i], 1.05 * SR[i]];
  });
  for (let by = 0; by < BH; by++) for (let bx = 0; bx < BW; bx++) {
    let n = 0;
    for (let j = 0; j < BLOCK; j++) for (let i = 0; i < BLOCK; i++) if (q.targets.includes(g.id[(by * BLOCK + j) * W + bx * BLOCK + i])) n++;
    cover[by * BW + bx] = Math.min(1, 2 * n / (BLOCK * BLOCK));
  }
  for (let by = 0; by < BH; by++) for (let bx = 0; bx < BW; bx++) {
    const b = by * BW + bx, o = b * 3, c = cover[b];
    if (c > 0) { raw[o] = q.sigma[0] * c; raw[o + 1] = q.sigma[1] * c; raw[o + 2] = q.sigma[2] * c; continue; }
    // the shadow of a target on the table, and the table where it rests: diffuse only
    let n = 0;
    for (let j = 0; j < BLOCK; j++) for (let i = 0; i < BLOCK; i++) {
      const k = (by * BLOCK + j) * W + bx * BLOCK + i;
      if (g.id[k] !== TABLE) continue;
      for (const [sx, sz, sr, cx, cz, cr] of spots) if ((g.tx[k] - sx) ** 2 + (g.tz[k] - sz) ** 2 < sr * sr || (g.tx[k] - cx) ** 2 + (g.tz[k] - cz) ** 2 < cr * cr) { n++; break; }
    }
    if (n) raw[o] = 0.32 * Math.min(1, 2 * n / (BLOCK * BLOCK));
  }
  // a 1-2-1 blur in x and y, so the edges are soft as a network's output is
  const tmp = new Float32Array(raw.length), out = new Float32Array(raw.length);
  for (let by = 0; by < BH; by++) for (let bx = 0; bx < BW; bx++) for (let c = 0; c < 3; c++) {
    const l = Math.max(0, bx - 1), r = Math.min(BW - 1, bx + 1);
    tmp[(by * BW + bx) * 3 + c] = 0.25 * raw[(by * BW + l) * 3 + c] + 0.5 * raw[(by * BW + bx) * 3 + c] + 0.25 * raw[(by * BW + r) * 3 + c];
  }
  for (let by = 0; by < BH; by++) for (let bx = 0; bx < BW; bx++) for (let c = 0; c < 3; c++) {
    const u = Math.max(0, by - 1), d = Math.min(BH - 1, by + 1);
    out[(by * BW + bx) * 3 + c] = Math.max(0.004, 0.25 * tmp[(u * BW + bx) * 3 + c] + 0.5 * tmp[(by * BW + bx) * 3 + c] + 0.25 * tmp[(d * BW + bx) * 3 + c]);
  }
  return out;
}

// ── Eqs. 2, 3, 4, 9: region, score, lobe probabilities, samples ─────────────
/**
 * Turn sigma and a total into a plan. spp is the mean samples per pixel over
 * the whole frame. The probe samples come out of the same total.
 * Returns { R, nR, r, p, kappa, probes, total, patch, tokens }.
 */
export function allocate(sigma, spp) {
  const nb = BW * BH, R = new Uint8Array(nb), r = new Float32Array(nb), p = new Float32Array(nb * 3), kappa = new Float32Array(nb);
  let max = 0;
  for (let i = 0; i < sigma.length; i++) if (sigma[i] > max) max = sigma[i];
  let nR = 0, sumR = 0;
  for (let b = 0; b < nb; b++) {
    const s0 = sigma[b * 3], s1 = sigma[b * 3 + 1], s2 = sigma[b * 3 + 2], s = s0 + s1 + s2;
    p[b * 3] = s0 / s; p[b * 3 + 1] = s1 / s; p[b * 3 + 2] = s2 / s;                 // Eq. 4
    if (Math.max(s0, s1, s2) > REGION_CUT * max) {                                   // Eq. 2
      R[b] = 1; nR++;
      r[b] = 1 - (1 - s0) * (1 - s1) * (1 - s2);                                     // Eq. 3
      sumR += r[b];
    }
  }
  const total = Math.round(spp * W * H), probes = Math.min(total, PROBES * nR), main = total - probes;
  for (let b = 0; b < nb; b++) if (R[b]) kappa[b] = main * r[b] / sumR;              // Eq. 9
  const patch = new Uint8Array(TOKENS);
  let tokens = 0;
  for (let b = 0; b < nb; b++) if (R[b]) {
    const k = ((b / BW | 0) >> 1) * PW + ((b % BW) >> 1);
    if (!patch[k]) { patch[k] = 1; tokens++; }
  }
  return { R, nR, r, p, kappa, probes, total, patch, tokens };
}

// ── frames ──────────────────────────────────────────────────────────────────
function newFrame() { return { sum: new Float32Array(W * H * 3), cnt: new Uint16Array(W * H), paths: 0, segs: 0, lobes: [0, 0, 0] }; }
function shoot(f, x, y, rng, pD, pG, pT, d) {
  primary(x + rng(), y + rng());
  trace(CAM.eye[0], CAM.eye[1], CAM.eye[2], RDX, RDY, RDZ, rng, pD, pG, pT, d);
  const i = y * W + x;
  f.sum[i * 3] += OUT[0]; f.sum[i * 3 + 1] += OUT[1]; f.sum[i * 3 + 2] += OUT[2];
  f.cnt[i]++; f.paths++; f.segs += SEGS;
  if (LOBE >= 0) f.lobes[LOBE]++;
  return 0.2126 * OUT[0] + 0.7152 * OUT[1] + 0.0722 * OUT[2];
}

/** A plain path tracer: the same expected count for each pixel, lobes by energy. */
export function renderUniform(spp, seed) {
  const f = newFrame(), rng = rng32(seed), whole = Math.floor(spp), frac = spp - whole;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = whole + (rng() < frac ? 1 : 0);
    for (let k = 0; k < n; k++) shoot(f, x, y, rng, -1, 0, 0, 1);
  }
  return f;
}

/**
 * The question-aware frame for a plan of allocate(): probe samples in R, the
 * difficulty stand-in from their spread, then kappa_b samples for each block
 * with the lobe probabilities of Eq. 4 and the roulette of Eq. 10.
 * Adds .d (difficulty for each block) and .probes to the frame.
 */
export function renderQapt(plan, seed) {
  const f = newFrame(), rng = rng32(seed), nb = BW * BH;
  const s1 = new Float32Array(nb), s2 = new Float32Array(nb), sn = new Uint16Array(nb), d = new Float32Array(nb);
  const each = plan.probes >= PROBES * plan.nR ? PROBES : 0;
  for (let b = 0; b < nb && each; b++) if (plan.R[b]) {
    const bx = (b % BW) * BLOCK, by = (b / BW | 0) * BLOCK;
    for (let k = 0; k < each; k++) {
      const l = Math.min(4, shoot(f, bx + (rng() * BLOCK | 0), by + (rng() * BLOCK | 0), rng, plan.p[b * 3], plan.p[b * 3 + 1], plan.p[b * 3 + 2], 1));
      s1[b] += l; s2[b] += l * l; sn[b]++;
    }
  }
  f.probes = f.paths;
  for (let b = 0; b < nb; b++) if (plan.R[b]) {
    const bx = b % BW, by = b / BW | 0;
    let a = 0, q = 0, n = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const x = bx + i, y = by + j;
      if (x < 0 || y < 0 || x >= BW || y >= BH) continue;
      const k = y * BW + x; a += s1[k]; q += s2[k]; n += sn[k];
    }
    if (n < 2) { d[b] = 1; continue; }
    const mean = a / n, sd = Math.sqrt(Math.max(0, q / n - mean * mean));
    d[b] = Math.min(1, Math.max(D_MIN, sd / (mean + 0.02)));
  }
  for (let b = 0; b < nb; b++) if (plan.R[b]) {
    const bx = (b % BW) * BLOCK, by = (b / BW | 0) * BLOCK, k = plan.kappa[b];
    const n = Math.floor(k) + (rng() < k - Math.floor(k) ? 1 : 0);
    for (let j = 0; j < n; j++) shoot(f, bx + (rng() * BLOCK | 0), by + (rng() * BLOCK | 0), rng, plan.p[b * 3], plan.p[b * 3 + 1], plan.p[b * 3 + 2], d[b]);
  }
  f.d = d;
  return f;
}

/** A reference that grows: step(paths) adds samples, one pixel after the next. */
export function makeReference(seed = 7) {
  const f = newFrame(), rng = rng32(seed);
  let cursor = 0;
  f.passes = 0;
  f.step = paths => {
    for (let k = 0; k < paths; k++) {
      shoot(f, cursor % W, cursor / W | 0, rng, -1, 0, 0, 1);
      if (++cursor === W * H) { cursor = 0; f.passes++; }
    }
    return f.passes;
  };
  return f;
}

// ── display and error ───────────────────────────────────────────────────────
const tone = v => Math.pow(Math.min(1, v * EXPOSURE), 1 / GAMMA);
/** Display values in [0, 1] (W * H * 3). A pixel with no sample is black. */
export function toDisplay(f, out = new Float32Array(W * H * 3)) {
  for (let i = 0; i < W * H; i++) {
    const n = f.cnt[i];
    if (!n) { out[i * 3] = out[i * 3 + 1] = out[i * 3 + 2] = 0; continue; }
    out[i * 3] = tone(f.sum[i * 3] / n); out[i * 3 + 1] = tone(f.sum[i * 3 + 1] / n); out[i * 3 + 2] = tone(f.sum[i * 3 + 2] / n);
  }
  return out;
}
/** Root mean square error of two display images over the pixels of the blocks in R. */
export function rmse(a, b, R) {
  let se = 0, n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (R && !R[(y >> 2) * BW + (x >> 2)]) continue;
    const i = (y * W + x) * 3;
    se += (a[i] - b[i]) ** 2 + (a[i + 1] - b[i + 1]) ** 2 + (a[i + 2] - b[i + 2]) ** 2; n += 3;
  }
  return n ? Math.sqrt(se / n) : 0;
}
/** Mean samples per pixel inside R, and the share of the frame that R covers. */
export function regionStats(f, R) {
  let s = 0, n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (R[(y >> 2) * BW + (x >> 2)]) { s += f.cnt[y * W + x]; n++; }
  return { spp: n ? s / n : 0, share: n / (W * H) };
}
