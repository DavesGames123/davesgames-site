// ============================================================================
//  PLANIMETER  ·  planimeter.js — the pure model (no DOM, no three.js)
// ----------------------------------------------------------------------------
//  Everything the page and the tests compute: the two-link inverse kinematics
//  of a polar and of a linear planimeter, the exact wheel integral along a
//  path, the shapes and their true areas, the planimeter's vector field and
//  its curl, the zero circle, the tracer runner of "trace for me", and the
//  swept-area terms of the proof. Units are centimetres; the board is the
//  plane of the mathematics, x to the right, y up (scene.js maps y to -z).
//
//  THE WHEEL.  The tracer arm runs from the elbow E to the tracer T, length
//  L, direction u = (cos phi, sin phi). The wheel touches the board at
//  W = E + s u (s = f L from the elbow). Its axis is parallel to u, so it
//  turns only by the part of W's motion along n = (-sin phi, cos phi):
//      d(roll) = n . dW        d(slip) = u . dW    (the wheel skids along u)
//  The reading is L * roll. Each step uses the arm direction at the middle of
//  the step, so the sum is exact to O(h^2) for a step h.
//
//  The state keeps rollM = sum n.dM (M = arm midpoint) and chordPhi = sum
//  n.du, because roll(s) = rollM + (s - L/2) chordPhi is exactly linear in
//  the wheel position s. That is section 4 of the page: the wheel can move
//  and the reading is always the one the wheel would have made.
//
//  GREP MAP
//    makeInst ........ the instrument: solve, place, reset, moveTo, roll(s)
//    ik .............. the inverse kinematics (polar, linear), clamps to reach
//    SHAPES, makeShape  the shapes and their true areas
//    fromDrawn ....... a drawn closed curve -> a shape
//    makeRunner ...... arc-length runner around a closed polygon
//    replay .......... run a closed loop on a fresh instrument (tests, figs)
//    fieldAt, curlNum, curlFormula   the planimeter's vector field
//    zeroCircle ...... radius and area of the zero circle
//    reachShape ...... can this instrument reach the whole shape?
//    loopStatus ...... winding, closed, expected area, error percent
//    drumReading ..... turns, drum 0..99 and vernier of a roll
// ============================================================================
export const TAU = Math.PI * 2;
export const BOARD = { w: 64, h: 40 };
export const RW = 1.2;                       // wheel radius, exaggerated so it reads

export const POLES = {                        // pole positions (outside the shapes)
  left:  { name: 'left',  pole: [-12, -8], sigma: 1 },
  right: { name: 'right', pole: [12, -8],  sigma: -1 },
  below: { name: 'below', pole: [0, -14],  sigma: 1 },
};
export const DEF = {
  polar:  { mode: 'polar',  pole: [-12, -8], a: 13, L: 10, f: 0.6, sigma: 1, rw: RW },
  linear: { mode: 'linear', y0: -8, L: 15, f: 0.6, sigma: 1, rw: RW },
};
export const sOf = c => c.f * c.L;

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---- inverse kinematics ------------------------------------------------------------
// Pole fixed at P, elbow E on the circle |E-P| = a, |T-E| = L. Two elbow
// branches: sigma = +1 puts E to the left of the line P->T, -1 to the right.
// A target outside the reach is moved to the nearest reachable point and
// limit = true ("the tracer stops at the reach limit").
export function reachLimits(c) {
  return c.mode === 'polar' ? { dmin: Math.abs(c.a - c.L), dmax: c.a + c.L } : { ymin: c.y0 - 0.98 * c.L, ymax: c.y0 + 0.98 * c.L };
}
export function ik(c, T, hint) {
  const L = c.L;
  if (c.mode === 'polar') {
    const P = c.pole, a = c.a;
    let dx = T[0] - P[0], dy = T[1] - P[1], d = Math.hypot(dx, dy);
    const lo = Math.abs(a - L) + 1e-3, hi = a + L - 1e-3;
    let limit = false;
    if (d < 1e-9) { dx = hint ? hint[0] - P[0] : 1; dy = hint ? hint[1] - P[1] : 0; d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d; d = 0; limit = true; }
    else { dx /= d; dy /= d; }
    const dc = Math.min(hi, Math.max(lo, d));
    if (dc !== d) limit = true;
    const x = (dc * dc + a * a - L * L) / (2 * dc), h = Math.sqrt(Math.max(0, a * a - x * x));
    const Tn = [P[0] + dx * dc, P[1] + dy * dc];
    const E = [P[0] + x * dx - c.sigma * h * dy, P[1] + x * dy + c.sigma * h * dx];
    const u = [(Tn[0] - E[0]) / L, (Tn[1] - E[1]) / L];
    return { T: Tn, E, u, limit, d: dc };
  }
  let sn = (T[1] - c.y0) / L, limit = false;
  if (Math.abs(sn) > 0.98) { sn = Math.sign(sn) * 0.98; limit = true; }
  const cs = c.sigma * Math.sqrt(1 - sn * sn), u = [cs, sn];
  const Tn = [T[0], c.y0 + sn * L];
  return { T: Tn, E: [Tn[0] - L * cs, c.y0], u, limit, d: 0 };
}

// ---- the instrument ----------------------------------------------------------------
export function makeInst(cfg0) {
  let c = { ...cfg0 };
  const S = { T: [0, 0], E: [0, 0], u: [1, 0], phi: 0, limit: false, rollM: 0, chordPhi: 0, slipM: 0, slipPhi: 0, dphi: 0, wind: 0, len: 0,
    start: [0, 0], ref: [0, 0], lastRoll: 0, lastSlip: 0 };
  const perp = u => [-u[1], u[0]];
  function load(T) { const r = ik(c, T, S.T); S.T = r.T; S.E = r.E; S.u = r.u; S.limit = r.limit; S.phi = Math.atan2(r.u[1], r.u[0]); }
  const I = {
    S,
    get cfg() { return c; },
    get s() { return sOf(c); },
    setCfg(next) { c = { ...c, ...next }; load(S.T); },
    W(s = sOf(c)) { return [S.E[0] + s * S.u[0], S.E[1] + s * S.u[1]]; },
    M() { return [(S.E[0] + S.T[0]) / 2, (S.E[1] + S.T[1]) / 2]; },
    roll(s = sOf(c)) { return S.rollM + (s - c.L / 2) * S.chordPhi; },
    slip(s = sOf(c)) { return S.slipM + (s - c.L / 2) * S.slipPhi; },
    reading(s) { return c.L * I.roll(s); },
    swept() { return c.L * S.rollM; },                      // signed area swept by the arm
    place(T) { load(T); },                                    // no measuring
    reset(ref) { S.rollM = S.chordPhi = S.slipM = S.slipPhi = S.dphi = S.wind = S.len = 0; S.lastRoll = S.lastSlip = 0; S.start = S.T.slice(); if (ref) S.ref = ref.slice(); },
    // move the tracer along the straight segment to T1, in steps of at most h
    moveTo(T1, h = 0.03) {
      const T0 = S.T, dist = Math.hypot(T1[0] - T0[0], T1[1] - T0[1]), n = Math.max(1, Math.ceil(dist / h));
      let lim = false, dR = 0, dS = 0;
      for (let k = 1; k <= n; k++) {
        const t = k / n, u0 = S.u, E0 = S.E, T0k = S.T, p0 = [T0k[0] - S.ref[0], T0k[1] - S.ref[1]];
        const r = ik(c, [T0[0] + (T1[0] - T0[0]) * t, T0[1] + (T1[1] - T0[1]) * t], S.T);
        const du = [r.u[0] - u0[0], r.u[1] - u0[1]], m = [u0[0] + r.u[0], u0[1] + r.u[1]], ml = Math.hypot(m[0], m[1]) || 1;
        const ub = [m[0] / ml, m[1] / ml], nb = perp(ub);
        const dM = [(r.E[0] + r.T[0] - E0[0] - T0k[0]) / 2, (r.E[1] + r.T[1] - E0[1] - T0k[1]) / 2];
        S.rollM += nb[0] * dM[0] + nb[1] * dM[1]; S.slipM += ub[0] * dM[0] + ub[1] * dM[1];
        S.chordPhi += nb[0] * du[0] + nb[1] * du[1]; S.slipPhi += ub[0] * du[0] + ub[1] * du[1];
        S.dphi += Math.atan2(u0[0] * r.u[1] - u0[1] * r.u[0], u0[0] * r.u[0] + u0[1] * r.u[1]);
        const p1 = [r.T[0] - S.ref[0], r.T[1] - S.ref[1]];
        S.wind += Math.atan2(p0[0] * p1[1] - p0[1] * p1[0], p0[0] * p1[0] + p0[1] * p1[1]);
        S.len += Math.hypot(r.T[0] - T0k[0], r.T[1] - T0k[1]);
        S.T = r.T; S.E = r.E; S.u = r.u; S.phi = Math.atan2(r.u[1], r.u[0]);
        lim = lim || r.limit; S.limit = r.limit;
      }
      const R = I.roll(), Sl = I.slip(); dR = R - S.lastRoll; dS = Sl - S.lastSlip; S.lastRoll = R; S.lastSlip = Sl;
      return { limit: lim, dRoll: dR, dSlip: dS };
    },
  };
  load(S.T);
  return I;
}

// ---- shapes ------------------------------------------------------------------------
export const polyArea = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
export const perimeter = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += Math.hypot(b[0] - a[0], b[1] - a[1]); } return s; };
export function centroid(p) {
  let A = 0, cx = 0, cy = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], k = a[0] * b[1] - b[0] * a[1]; A += k; cx += (a[0] + b[0]) * k; cy += (a[1] + b[1]) * k; }
  return A ? [cx / (3 * A), cy / (3 * A)] : p[0].slice();
}
export function inPoly(p, q) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (((p[i][1] > q[1]) !== (p[j][1] > q[1])) && q[0] < (p[j][0] - p[i][0]) * (q[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; }
function interiorPoint(p) {
  const c = centroid(p); if (inPoly(p, c)) return c;
  const xs = p.map(a => a[0]), ys = p.map(a => a[1]);
  for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.25) for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.25) if (inPoly(p, [x, y])) return [x, y];
  return c;
}
function ellipse(cx, cy, a, b, rot, n) {
  const out = [], cr = Math.cos(rot), sr = Math.sin(rot);
  for (let i = 0; i < n; i++) { const t = TAU * i / n, x = a * Math.cos(t), y = b * Math.sin(t); out.push([cx + x * cr - y * sr, cy + x * sr + y * cr]); }
  return out;
}
function polar(fn, n, cx = 0, cy = 0) { const o = []; for (let i = 0; i < n; i++) { const t = TAU * i / n, r = fn(t); o.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } return o; }
// closed Catmull-Rom through the control points
function spline(ctrl, per = 24) {
  const n = ctrl.length, out = [];
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i + n - 1) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(j => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  return out;
}
const LAKE = [[5.0, 0.5], [4.2, 2.6], [2.4, 2.9], [1.6, 4.8], [-0.8, 5.0], [-1.9, 3.2], [-4.0, 3.6], [-5.2, 1.2], [-3.6, -0.4], [-4.6, -2.5], [-2.2, -3.4], [-0.4, -5.0], [1.8, -3.6], [3.6, -4.2], [4.6, -2.0]];
const BLOB = t => 3.9 + 0.8 * Math.cos(2 * t + 0.5) + 0.5 * Math.cos(3 * t + 1.3) + 0.3 * Math.cos(5 * t + 0.2);
const INSIDE = t => 10 + 1.5 * Math.cos(2 * t + 0.4) + 0.8 * Math.cos(3 * t);

export const SHAPES = [
  { id: 'circle', name: 'Circle', exact: 'pi r^2', make: () => ({ pts: ellipse(0, 0, 4.5, 4.5, 0, 720), area: Math.PI * 4.5 * 4.5 }) },
  { id: 'ellipse', name: 'Ellipse', exact: 'pi a b', make: () => ({ pts: ellipse(0, 0, 5.5, 3.2, 0.35, 720), area: Math.PI * 5.5 * 3.2 }) },
  { id: 'rectangle', name: 'Rectangle', exact: 'shoelace', make: () => { const p = [[-5, -3], [5, -3], [5, 3], [-5, 3]]; return { pts: p, area: 60 }; } },
  { id: 'triangle', name: 'Triangle', exact: 'shoelace', make: () => { const p = [[-5, -3.5], [5.5, -2.5], [-1, 5]]; return { pts: p, area: polyArea(p) }; } },
  { id: 'lshape', name: 'L shape', exact: 'shoelace', make: () => { const p = [[-5, -5], [-1, -5], [-1, 1], [5, 1], [5, 5], [-5, 5]]; return { pts: p, area: polyArea(p) }; } },
  { id: 'blob', name: 'Blob', exact: 'shoelace, 2000 points', make: () => { const p = polar(BLOB, 2000); return { pts: p, area: polyArea(p) }; } },
  { id: 'lake', name: 'Lake', exact: 'shoelace, 360 points', make: () => { const p = spline(LAKE, 24); return { pts: p, area: polyArea(p) }; } },
];
export const INSIDE_SHAPE = { id: 'inside', name: 'Around the pole', exact: 'shoelace, 2000 points', make: () => { const p = polar(INSIDE, 2000); return { pts: p, area: polyArea(p) }; } };
export const INSIDE_CFG = { mode: 'polar', pole: [1.5, -1], a: 14, L: 8, f: 0.5, sigma: 1, rw: RW };
const cache = {};
export function makeShape(id) {
  if (cache[id]) return cache[id];
  const d = id === 'inside' ? INSIDE_SHAPE : SHAPES.find(s => s.id === id);
  const m = d.make();
  return (cache[id] = { id: d.id, name: d.name, exact: d.exact, pts: m.pts, area: m.area, ref: interiorPoint(m.pts), perim: perimeter(m.pts) });
}

// A closed curve drawn by the visitor: resample, close, make it counter-clockwise.
export function fromDrawn(raw, step = 0.18) {
  if (raw.length < 8) return null;
  const pts = raw.slice(); pts.push(raw[0]);
  const out = [pts[0]]; let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    let a = out[out.length - 1];
    let d = Math.hypot(pts[i][0] - a[0], pts[i][1] - a[1]);
    while (d >= step) { const t = step / d; a = [a[0] + (pts[i][0] - a[0]) * t, a[1] + (pts[i][1] - a[1]) * t]; out.push(a); d = Math.hypot(pts[i][0] - a[0], pts[i][1] - a[1]); }
  }
  if (out.length > 3 && Math.hypot(out[out.length - 1][0] - out[0][0], out[out.length - 1][1] - out[0][1]) < step * 0.5) out.pop();
  // a light moving average removes the pointer jitter
  const sm = out.map((p, i) => { const a = out[(i + out.length - 1) % out.length], b = out[(i + 1) % out.length]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
  let A = polyArea(sm); if (Math.abs(A) < 4) return null;
  if (A < 0) { sm.reverse(); A = -A; }
  return { id: 'drawn', name: 'Your curve', exact: 'shoelace', pts: sm, area: A, ref: interiorPoint(sm), perim: perimeter(sm) };
}

// ---- runner: walk a closed polygon at arc length s ----------------------------------
export function makeRunner(pts, { dir = 1, loops = 1 } = {}) {
  const n = pts.length, cum = [0];
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const perim = cum[n];
  const atArc = p => {
    let lo = 0, hi = n - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cum[m] <= p) lo = m; else hi = m - 1; }
    const a = pts[lo], b = pts[(lo + 1) % n], seg = cum[lo + 1] - cum[lo] || 1, t = (p - cum[lo]) / seg;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  return { perim, total: perim * loops, dir, loops,
    at(s) { s = Math.max(0, Math.min(perim * loops, s)); let p = s % perim; if (s > 0 && p === 0) p = perim - 1e-9; if (dir < 0) p = (perim - p) % perim; return atArc(p); } };
}

// Run closed loops of a shape on a fresh instrument: (cfg, shape) -> inst
export function replay(cfg, shape, { loops = 1, dir = 1, h = 0.03 } = {}) {
  const I = makeInst(cfg), R = makeRunner(shape.pts, { dir, loops });
  I.place(R.at(0)); I.reset(shape.ref);
  const step = 0.05, n = Math.ceil(R.total / step);
  for (let k = 1; k <= n; k++) I.moveTo(R.at(Math.min(R.total, k * step)), h);
  return I;
}

// can the instrument reach every point of the outline (and is the pole outside)?
export function reachShape(c, pts) {
  if (c.mode === 'polar') {
    const lim = reachLimits(c); let mn = Infinity, mx = 0;
    for (const p of pts) { const d = Math.hypot(p[0] - c.pole[0], p[1] - c.pole[1]); mn = Math.min(mn, d); mx = Math.max(mx, d); }
    const margin = 0.3;
    return { ok: mn > lim.dmin + margin && mx < lim.dmax - margin, min: mn, max: mx, lim, poleInside: inPoly(pts, c.pole) };
  }
  const lim = reachLimits(c); let mn = Infinity, mx = -Infinity;
  for (const p of pts) { mn = Math.min(mn, p[1]); mx = Math.max(mx, p[1]); }
  return { ok: mn > lim.ymin + 0.2 && mx < lim.ymax - 0.2, min: mn, max: mx, lim, poleInside: false };
}

// ---- the vector field of the planimeter ---------------------------------------------
// F(T) = n(T): the unit vector along which the wheel rolls when the tracer is at T.
export function fieldAt(c, T) {
  const r = ik(c, T);
  if (r.limit && (Math.abs(r.T[0] - T[0]) > 1e-9 || Math.abs(r.T[1] - T[1]) > 1e-9)) return null;
  return { F: [-r.u[1], r.u[0]], phi: Math.atan2(r.u[1], r.u[0]), E: r.E };
}
export function curlNum(c, T, h = 1e-4) {
  const f = (x, y) => fieldAt(c, [x, y]);
  const a = f(T[0] + h, T[1]), b = f(T[0] - h, T[1]), d = f(T[0], T[1] + h), e = f(T[0], T[1] - h);
  if (!a || !b || !d || !e) return NaN;
  return (a.F[1] - b.F[1]) / (2 * h) - (d.F[0] - e.F[0]) / (2 * h);
}
export const curlFormula = c => 1 / c.L;
// the arm angle written in closed form (polar: phi = psi - sigma gamma; linear: asin)
export function phiFormula(c, T) {
  if (c.mode === 'linear') return Math.atan2((T[1] - c.y0) / c.L, c.sigma * Math.sqrt(1 - ((T[1] - c.y0) / c.L) ** 2));
  const dx = T[0] - c.pole[0], dy = T[1] - c.pole[1], d = Math.hypot(dx, dy);
  const g = Math.acos((c.L * c.L + d * d - c.a * c.a) / (2 * c.L * d));
  return Math.atan2(dy, dx) - c.sigma * g;
}

// ---- the zero circle ----------------------------------------------------------------
// With the pole inside the curve: reading = A - A0, A0 = pi (a^2 + L^2 - 2 L s).
export function zeroCircle(c) {
  const s = sOf(c), r2 = c.a * c.a + c.L * c.L - 2 * c.L * s;
  return { r: Math.sqrt(Math.max(0, r2)), area: Math.PI * r2, r2 };
}

// ---- loop bookkeeping ---------------------------------------------------------------
export function loopStatus(I, trueArea, poleInside = false) {
  const S = I.S, turns = S.wind / TAU, k = Math.round(turns);
  const near = Math.hypot(S.T[0] - S.start[0], S.T[1] - S.start[1]) < 0.4;
  const closed = k !== 0 && near && Math.abs(turns - k) < 0.08;
  const a0 = poleInside ? zeroCircle(I.cfg).area : 0;
  const expected = k * (trueArea - a0), reading = I.reading();
  return { turns, k, closed, expected, reading, errPct: closed && Math.abs(expected) > 1e-9 ? 100 * (reading - expected) / Math.abs(expected) : null };
}

// ---- drum and vernier ---------------------------------------------------------------
// One wheel turn = 2 pi rw of rolling = 2 pi rw L of area. The drum has 100
// divisions; the vernier reads a tenth of a division.
export function drumReading(roll, rw = RW) {
  const turns = roll / (TAU * rw), neg = turns < 0, t = Math.abs(turns);
  const whole = Math.floor(t + 1e-12), fr = t - whole, div = Math.floor(fr * 100 + 1e-9), ver = Math.floor((fr * 100 - div) * 10 + 1e-9);
  return { turns, neg, whole, div, ver, counts: (neg ? -1 : 1) * Math.round(t * 1000) };
}
export const areaPerTurn = (L, rw = RW) => TAU * rw * L;
