// ============================================================================
//  Proxima-1 page  ·  physics2d.js — our own small 2D rigid-body engine
// ----------------------------------------------------------------------------
//  Convex polygons, compound bodies (several convex pieces per body), SAT
//  collision with edge clipping, sequential impulses (20 iterations),
//  Coulomb friction, restitution, a little sleeping, a mouse spring and an
//  "inertial frame" acceleration used to shake the room. y points up, units
//  are metres, kilograms and seconds. No dependencies, no DOM.
//
//  grep -n: "function collide"  "class World"  "function makeBody"
//           "function settleCheck"  "function energy"
// ============================================================================

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

// ── geometry ────────────────────────────────────────────────────────────────
export function rect(w, h, cx = 0, cy = 0) {
  return [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
}
export function ngon(r, n = 14, a0 = 0) {
  return Array.from({ length: n }, (_, i) => [r * Math.cos(a0 + 2 * Math.PI * i / n), r * Math.sin(a0 + 2 * Math.PI * i / n)]);
}
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
export function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 1e-12) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 1e-12) up.pop(); up.push(q); }
  lo.pop(); up.pop();
  return lo.concat(up);
}
export function polyArea(v) { let s = 0; for (let i = 0; i < v.length; i++) { const a = v[i], b = v[(i + 1) % v.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
export function polyCentroid(v) {
  let cx = 0, cy = 0, A = 0;
  for (let i = 0; i < v.length; i++) { const a = v[i], b = v[(i + 1) % v.length], c = a[0] * b[1] - b[0] * a[1]; A += c; cx += (a[0] + b[0]) * c; cy += (a[1] + b[1]) * c; }
  return [cx / (3 * A), cy / (3 * A)];
}
// second moment of area about the coordinate origin (per unit density and depth)
export function polyInertiaO(v) {
  let s = 0;
  for (let i = 0; i < v.length; i++) { const a = v[i], b = v[(i + 1) % v.length]; s += (a[0] * b[1] - b[0] * a[1]) * (a[0] * a[0] + a[1] * a[1] + a[0] * b[0] + a[1] * b[1] + b[0] * b[0] + b[1] * b[1]); }
  return s / 12;
}

// ── bodies ──────────────────────────────────────────────────────────────────
// shapes: convex CCW polygons in the body's drawing frame; x, y, a place that
// frame's origin in the world. The body's own origin moves to the centre of
// mass (body.com0 keeps the shift, for exports and drawing of the original).
export function makeBody({ x = 0, y = 0, a = 0, shapes, density = 1, depth = 1, mu = 0.5, e = 0.1, isStatic = false, name = '' }) {
  let A = 0, cx = 0, cy = 0;
  for (const s of shapes) { const ar = polyArea(s), c = polyCentroid(s); A += ar; cx += ar * c[0]; cy += ar * c[1]; }
  cx /= A; cy /= A;
  const local = shapes.map(s => s.map(p => [p[0] - cx, p[1] - cy]));
  let I = 0; for (const s of local) I += polyInertiaO(s);
  const m = density * depth * A, Iz = density * depth * I;
  const ca = Math.cos(a), sa = Math.sin(a);
  const b = {
    name, x: x + ca * cx - sa * cy, y: y + sa * cx + ca * cy, a, vx: 0, vy: 0, w: 0,
    m, I: Iz, im: isStatic ? 0 : 1 / m, iI: isStatic ? 0 : 1 / Iz, isStatic, mu, e, depth, density, area: A,
    local, com0: [cx, cy], wv: [], box: [0, 0, 0, 0], asleep: false, sleepT: 0,
  };
  refresh(b);
  return b;
}
export function setStatic(b, flag) {
  b.isStatic = flag; b.im = flag ? 0 : 1 / b.m; b.iI = flag ? 0 : 1 / b.I;
  if (flag) { b.vx = b.vy = b.w = 0; }
  b.asleep = false; b.sleepT = 0;
}
export function refresh(b) {
  const c = Math.cos(b.a), s = Math.sin(b.a);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  b.wv = b.local.map(sh => sh.map(p => {
    const X = b.x + c * p[0] - s * p[1], Y = b.y + s * p[0] + c * p[1];
    if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
    return [X, Y];
  }));
  b.box = [x0, y0, x1, y1];
}

// ── collision: SAT, then clip the incident edge to the reference face ──────
function faceSep(A, B) {
  let best = -Infinity, bi = 0;
  for (let i = 0; i < A.length; i++) {
    const a = A[i], b = A[(i + 1) % A.length];
    const ex = b[0] - a[0], ey = b[1] - a[1], L = Math.hypot(ex, ey), nx = ey / L, ny = -ex / L;
    let s = Infinity;
    for (const q of B) { const d = (q[0] - a[0]) * nx + (q[1] - a[1]) * ny; if (d < s) s = d; }
    if (s > best) { best = s; bi = i; }
  }
  return [best, bi];
}
export function collide(A, B) {
  const [sa, ia] = faceSep(A, B); if (sa > 0) return null;
  const [sb, ib] = faceSep(B, A); if (sb > 0) return null;
  let R = A, I = B, ri = ia, flip = false;
  if (sb > sa + 0.0005) { R = B; I = A; ri = ib; flip = true; }
  const r0 = R[ri], r1 = R[(ri + 1) % R.length];
  const L = Math.hypot(r1[0] - r0[0], r1[1] - r0[1]), tx = (r1[0] - r0[0]) / L, ty = (r1[1] - r0[1]) / L, nx = ty, ny = -tx;
  let k = 0, mn = Infinity;
  for (let j = 0; j < I.length; j++) {
    const a = I[j], b = I[(j + 1) % I.length], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey);
    const d = (ey / l) * nx + (-ex / l) * ny; if (d < mn) { mn = d; k = j; }
  }
  let p0 = I[k], p1 = I[(k + 1) % I.length];
  const along = p => (p[0] - r0[0]) * tx + (p[1] - r0[1]) * ty;
  let d0 = along(p0), d1 = along(p1);
  if (d0 < 0 && d1 < 0) return null;
  if (d0 < 0) { const t = (0 - d0) / (d1 - d0); p0 = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]; d0 = 0; }
  else if (d1 < 0) { const t = (0 - d1) / (d0 - d1); p1 = [p1[0] + (p0[0] - p1[0]) * t, p1[1] + (p0[1] - p1[1]) * t]; d1 = 0; }
  if (d0 > L && d1 > L) return null;
  if (d0 > L) { const t = (L - d1) / (d0 - d1); p0 = [p1[0] + (p0[0] - p1[0]) * t, p1[1] + (p0[1] - p1[1]) * t]; }
  else if (d1 > L) { const t = (L - d0) / (d1 - d0); p1 = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]; }
  const pts = [];
  for (const p of [p0, p1]) { const sep = (p[0] - r0[0]) * nx + (p[1] - r0[1]) * ny; if (sep <= 0.002) pts.push([p[0], p[1], -sep]); }
  if (!pts.length) return null;
  return { n: flip ? [-nx, -ny] : [nx, ny], pts };
}

// ── the world ───────────────────────────────────────────────────────────────
export class World {
  constructor(o = {}) {
    this.g = o.g ?? 9.81; this.iters = o.iters ?? 20; this.sleepOn = o.sleep ?? true;
    this.bodies = []; this.frame = [0, 0]; this.drag = null; this.t = 0; this.contacts = [];
    this.beta = 0.12; this.slop = 0.01;
  }
  add(b) { this.bodies.push(b); return b; }
  remove(b) { const i = this.bodies.indexOf(b); if (i >= 0) this.bodies.splice(i, 1); }
  wake(b) { if (!b.isStatic) { b.asleep = false; b.sleepT = 0; } }
  clone() { const w = new World({ g: this.g, iters: this.iters, sleep: this.sleepOn }); w.bodies = structuredClone(this.bodies); w.frame = [...this.frame]; w.t = this.t; return w; }
  step(dt) {
    const bs = this.bodies, gx = -this.frame[0], gy = -this.g - this.frame[1];
    // mouse spring (a soft pull of one point of a body towards the cursor)
    if (this.drag) {
      const d = this.drag, b = d.body, c = Math.cos(b.a), s = Math.sin(b.a);
      if (!b.isStatic) {
        this.wake(b);
        const rx = c * d.lx - s * d.ly, ry = s * d.lx + c * d.ly;
        const px = b.x + rx, py = b.y + ry, vx = b.vx - b.w * ry, vy = b.vy + b.w * rx;
        const fx = 60 * (d.tx - px) - 12 * vx, fy = 60 * (d.ty - py) - 12 * vy;
        b.vx += fx * dt; b.vy += fy * dt; b.w += (rx * fy - ry * fx) * dt * b.im * b.m / b.I * 0.5;
        b.w *= 0.98;
      }
    }
    for (const b of bs) { if (b.isStatic || b.asleep) continue; b.vx += gx * dt; b.vy += gy * dt; }
    // contacts
    const cs = [];
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const A = bs[i], B = bs[j];
      if ((A.isStatic || A.asleep) && (B.isStatic || B.asleep)) continue;
      if (A.box[0] > B.box[2] || B.box[0] > A.box[2] || A.box[1] > B.box[3] || B.box[1] > A.box[3]) continue;
      for (const sa of A.wv) for (const sb of B.wv) {
        const m = collide(sa, sb); if (!m) continue;
        for (const p of m.pts) cs.push({ A, B, n: m.n, x: p[0], y: p[1], depth: p[2], accN: 0, accT: 0 });
      }
    }
    for (const c of cs) {
      const { A, B } = c;
      if (A.asleep && !B.isStatic && !B.asleep && (B.vx * B.vx + B.vy * B.vy) > 0.04) this.wake(A);
      if (B.asleep && !A.isStatic && !A.asleep && (A.vx * A.vx + A.vy * A.vy) > 0.04) this.wake(B);
    }
    this.contacts = cs;
    // solver set-up
    for (const c of cs) {
      const { A, B, n } = c, tx = -n[1], ty = n[0];
      c.rax = c.x - A.x; c.ray = c.y - A.y; c.rbx = c.x - B.x; c.rby = c.y - B.y;
      const rna = c.rax * n[1] - c.ray * n[0], rnb = c.rbx * n[1] - c.rby * n[0];
      const rta = c.rax * ty - c.ray * tx, rtb = c.rbx * ty - c.rby * tx;
      c.kn = A.im + B.im + A.iI * rna * rna + B.iI * rnb * rnb;
      c.kt = A.im + B.im + A.iI * rta * rta + B.iI * rtb * rtb;
      c.mu = Math.sqrt(A.mu * B.mu); c.t = [tx, ty];
      const vn = (B.vx - B.w * c.rby - A.vx + A.w * c.ray) * n[0] + (B.vy + B.w * c.rbx - A.vy - A.w * c.rax) * n[1];
      c.target = Math.min(2, this.beta / dt * Math.max(0, c.depth - this.slop));
      const e = Math.min(A.e, B.e);
      if (vn < -1) c.target = Math.max(c.target, -e * vn);
    }
    for (let it = 0; it < this.iters; it++) for (const c of cs) {
      const { A, B, n, t } = c;
      let rvx = B.vx - B.w * c.rby - A.vx + A.w * c.ray, rvy = B.vy + B.w * c.rbx - A.vy - A.w * c.rax;
      let dl = (c.target - (rvx * n[0] + rvy * n[1])) / c.kn;
      let acc = Math.max(c.accN + dl, 0); dl = acc - c.accN; c.accN = acc;
      apply(A, B, c, n[0] * dl, n[1] * dl);
      rvx = B.vx - B.w * c.rby - A.vx + A.w * c.ray; rvy = B.vy + B.w * c.rbx - A.vy - A.w * c.rax;
      let dt2 = -(rvx * t[0] + rvy * t[1]) / c.kt;
      const lim = c.mu * c.accN, accT = Math.max(-lim, Math.min(lim, c.accT + dt2)); dt2 = accT - c.accT; c.accT = accT;
      apply(A, B, c, t[0] * dt2, t[1] * dt2);
    }
    for (const b of bs) {
      if (b.asleep) { b.vx = b.vy = b.w = 0; continue; }
      if (b.isStatic) continue;
      b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.w * dt;
      const sp = b.vx * b.vx + b.vy * b.vy, wq = b.w * b.w;
      if (this.sleepOn && sp < 0.0036 && wq < 0.01) { b.sleepT += dt; if (b.sleepT > 0.5) { b.asleep = true; b.vx = b.vy = b.w = 0; } } else b.sleepT = 0;
      refresh(b);
    }
    this.t += dt;
  }
}
function apply(A, B, c, px, py) {
  A.vx -= A.im * px; A.vy -= A.im * py; A.w -= A.iI * (c.rax * py - c.ray * px);
  B.vx += B.im * px; B.vy += B.im * py; B.w += B.iI * (c.rbx * py - c.rby * px);
}

// ── readouts and checks ─────────────────────────────────────────────────────
export function energy(w) {
  let ke = 0, pe = 0;
  for (const b of w.bodies) if (!b.isStatic) { ke += 0.5 * b.m * (b.vx * b.vx + b.vy * b.vy) + 0.5 * b.I * b.w * b.w; pe += b.m * w.g * b.y; }
  return { ke, pe, total: ke + pe };
}
export function momentum(w) { let px = 0, py = 0; for (const b of w.bodies) if (!b.isStatic) { px += b.m * b.vx; py += b.m * b.vy; } return [px, py]; }
export function allFinite(w) { return w.bodies.every(b => [b.x, b.y, b.a, b.vx, b.vy, b.w].every(Number.isFinite)); }

// Our version of the 5-second headless check: run a copy of the world, report
// whether every free body is at rest and how far each one moved.
export function settleCheck(w, seconds = 5, dt = 1 / 60) {
  const c = w.clone(); c.frame = [0, 0]; c.drag = null;
  const mov = c.bodies.filter(b => !b.isStatic), x0 = mov.map(b => [b.x, b.y]);
  const n = Math.round(seconds / dt);
  let restedAt = null;
  for (let i = 0; i < n; i++) {
    c.step(dt);
    if (restedAt === null && mov.every(b => b.asleep || (b.vx * b.vx + b.vy * b.vy < 0.0025 && b.w * b.w < 0.01))) restedAt = (i + 1) * dt;
  }
  const maxSpeed = Math.max(0, ...mov.map(b => Math.hypot(b.vx, b.vy)));
  const moved = Math.max(0, ...mov.map((b, i) => Math.hypot(b.x - x0[i][0], b.y - x0[i][1])));
  const fell = mov.filter(b => b.y < -0.5).length;
  return { settled: allFinite(c) && maxSpeed < 0.05 && fell === 0, maxSpeed, moved, restedAt, fell, bodies: mov.length };
}
