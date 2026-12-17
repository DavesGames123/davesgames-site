// ============================================================================
//  Proxima-1 page  ·  flood.js — thousands of balls, our own solver
// ----------------------------------------------------------------------------
//  Circles in a 2D room with pegs, two ramps, a floor and a cursor paddle.
//  Semi-implicit Euler, a uniform hash grid for neighbours, per pair a
//  position push-out, a normal impulse with bounce and a Coulomb friction
//  impulse; 2 substeps and 3 passes per step. Gravity can be tilted.
//
//  grep -n: "class Flood"  "spawn("  "step("  "stats("  "STATIC"
// ============================================================================
import { makeRng } from './physics2d.js';

export const FW = 12, FH = 5, MAXN = 3000;
// static things: pegs (circles) and ramps (segments) in metres
export const PEGS = [];
for (let row = 0; row < 5; row++) for (let i = 0; i < 7; i++) PEGS.push([4.3 + i * 0.55 + (row % 2) * 0.275, 0.9 + row * 0.5, 0.07]);
export const RAMPS = [[0.0, 4.1, 4.8, 3.3], [12.0, 4.1, 7.2, 3.3]];

export class Flood {
  constructor(seed = 1, cap = MAXN) {
    this.cap = cap; this.n = 0; this.rng = makeRng(seed);
    this.x = new Float32Array(cap); this.y = new Float32Array(cap); this.vx = new Float32Array(cap); this.vy = new Float32Array(cap); this.px = new Float32Array(cap); this.py = new Float32Array(cap); this.r = new Float32Array(cap);
    this.gAngle = 0; this.g = 9.81; this.bounce = 0.3; this.mu = 0.3;
    this.paddle = { x: -9, y: -9, vx: 0, vy: 0, r: 0.35, on: false };
    this.cs = 0.1; this.cols = Math.ceil(FW / this.cs) + 1; this.rows = Math.ceil(FH / this.cs) + 1;
    this.head = new Int32Array(this.cols * this.rows); this.next = new Int32Array(cap);
    this.target = 0; this.rate = 400; this.acc = 0; this.emitX = 6; this.pairs = 0;
  }
  spawn(k) {
    for (let i = 0; i < k && this.n < this.cap; i++) {
      const j = this.n++, r = this.rng;
      this.r[j] = 0.03 + r() * 0.01; this.x[j] = this.emitX + (r() - 0.5) * 0.9; this.y[j] = FH - 0.2 - r() * 0.3;
      this.vx[j] = (r() - 0.5) * 0.6; this.vy[j] = -1 - r();
    }
  }
  clear() { this.n = 0; this.target = 0; this.acc = 0; }
  step(dt) {
    // emitter: pour until the target count is reached
    if (this.n < this.target) { this.acc += this.rate * dt; const k = Math.floor(this.acc); this.acc -= k; this.spawn(Math.min(k, this.target - this.n)); }
    const sub = 2, h = dt / sub, gx = this.g * Math.sin(this.gAngle), gy = -this.g * Math.cos(this.gAngle);
    this.pairs = 0;
    for (let s = 0; s < sub; s++) {
      const { x, y, vx, vy, r, n } = this;
      const { px, py } = this;
      for (let i = 0; i < n; i++) {
        px[i] = x[i]; py[i] = y[i];
        vx[i] += gx * h; vy[i] += gy * h;
        const sp = vx[i] * vx[i] + vy[i] * vy[i]; if (sp > 144) { const k = 12 / Math.sqrt(sp); vx[i] *= k; vy[i] *= k; }
        x[i] += vx[i] * h; y[i] += vy[i] * h;
      }
      for (let pass = 0; pass < 4; pass++) { this.hashGrid(); this.pairsPass(pass === 0); this.statics(); }
      // slow balls take the speed they really moved at (stops a pile carrying a phantom fall speed)
      for (let i = 0; i < n; i++) if (vx[i] * vx[i] + vy[i] * vy[i] < 1) { vx[i] = (x[i] - px[i]) / h; vy[i] = (y[i] - py[i]) / h; }
    }
  }
  hashGrid() {
    const { head, next, x, y, n, cs, cols, rows } = this;
    head.fill(-1);
    for (let i = 0; i < n; i++) {
      const cx = Math.max(0, Math.min(cols - 1, (x[i] / cs) | 0)), cy = Math.max(0, Math.min(rows - 1, (y[i] / cs) | 0));
      const c = cy * cols + cx; next[i] = head[c]; head[c] = i;
    }
  }
  pairsPass(count) {
    const { head, next, x, y, vx, vy, r, n, cs, cols, rows, bounce, mu } = this;
    for (let i = 0; i < n; i++) {
      const cx = Math.max(0, Math.min(cols - 1, (x[i] / cs) | 0)), cy = Math.max(0, Math.min(rows - 1, (y[i] / cs) | 0));
      for (let oy = -1; oy <= 1; oy++) { const yy = cy + oy; if (yy < 0 || yy >= rows) continue;
        for (let ox = -1; ox <= 1; ox++) { const xx = cx + ox; if (xx < 0 || xx >= cols) continue;
          for (let j = head[yy * cols + xx]; j !== -1; j = next[j]) {
            if (j <= i) continue;
            const dx = x[j] - x[i], dy = y[j] - y[i], rr = r[i] + r[j], d2 = dx * dx + dy * dy;
            if (d2 >= rr * rr) continue;
            const d = Math.sqrt(d2) || 1e-6, nx = dx / d, ny = dy / d, pen = rr - d;
            if (count) this.pairs++;
            const push = pen * 0.5 * 0.9;
            x[i] -= nx * push; y[i] -= ny * push; x[j] += nx * push; y[j] += ny * push;
            const rvx = vx[j] - vx[i], rvy = vy[j] - vy[i], vn = rvx * nx + rvy * ny;
            let jn = 0;
            if (vn < 0) { jn = -(1 + (vn < -0.8 ? bounce : 0)) * vn * 0.5; vx[i] -= nx * jn; vy[i] -= ny * jn; vx[j] += nx * jn; vy[j] += ny * jn; }
            const tx = -ny, ty = nx, vt = rvx * tx + rvy * ty, lim = mu * jn;
            const jt = Math.max(-lim, Math.min(lim, -vt * 0.5));
            vx[i] -= tx * jt; vy[i] -= ty * jt; vx[j] += tx * jt; vy[j] += ty * jt;
          }
        }
      }
    }
  }
  statics() {
    const { x, y, vx, vy, r, n, bounce } = this, P = this.paddle;
    const hitC = (i, cx, cy, cr, ux, uy) => {
      const dx = x[i] - cx, dy = y[i] - cy, rr = r[i] + cr, d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) return;
      const d = Math.sqrt(d2) || 1e-6, nx = dx / d, ny = dy / d;
      x[i] = cx + nx * rr; y[i] = cy + ny * rr;
      const vn = (vx[i] - ux) * nx + (vy[i] - uy) * ny;
      if (vn < 0) { const e = vn < -0.8 ? bounce : 0; vx[i] -= (1 + e) * vn * nx; vy[i] -= (1 + e) * vn * ny; }
    };
    for (let i = 0; i < n; i++) {
      const ri = r[i];
      if (x[i] < ri) { x[i] = ri; if (vx[i] < 0) vx[i] = vx[i] < -0.8 ? -vx[i] * bounce : 0; }
      if (x[i] > FW - ri) { x[i] = FW - ri; if (vx[i] > 0) vx[i] = vx[i] > 0.8 ? -vx[i] * bounce : 0; }
      if (y[i] < ri) { y[i] = ri; if (vy[i] < 0) vy[i] = vy[i] < -0.8 ? -vy[i] * bounce : 0; vx[i] *= 0.98; }
      if (y[i] > FH - ri) { y[i] = FH - ri; if (vy[i] > 0) vy[i] *= -0.2; }
      for (const p of PEGS) hitC(i, p[0], p[1], p[2], 0, 0);
      for (const s of RAMPS) {
        const ex = s[2] - s[0], ey = s[3] - s[1], L2 = ex * ex + ey * ey;
        const t = Math.max(0, Math.min(1, ((x[i] - s[0]) * ex + (y[i] - s[1]) * ey) / L2));
        hitC(i, s[0] + ex * t, s[1] + ey * t, 0.03, 0, 0);
      }
      if (P.on) hitC(i, P.x, P.y, P.r, P.vx, P.vy);
    }
  }
  stats() {
    let ke = 0, fast = 0, below = 0;
    for (let i = 0; i < this.n; i++) { const s = Math.hypot(this.vx[i], this.vy[i]); ke += 0.5 * s * s; if (s > fast) fast = s; if (this.y[i] < 1.0) below++; }
    return { n: this.n, ke, fast, meanKE: this.n ? ke / this.n : 0, pairs: this.pairs };
  }
  finite() { for (let i = 0; i < this.n; i++) if (!Number.isFinite(this.x[i] + this.y[i] + this.vx[i] + this.vy[i])) return false; return true; }
  inside() { for (let i = 0; i < this.n; i++) if (this.x[i] < 0 || this.x[i] > FW || this.y[i] < 0 || this.y[i] > FH) return false; return true; }
  // mean overlap of touching pairs as a fraction of the smaller radius (a quality number)
  overlap() {
    let s = 0, k = 0; const { x, y, r, n } = this;
    this.hashGrid();
    for (let i = 0; i < n; i++) { const cx = Math.max(0, Math.min(this.cols - 1, (x[i] / this.cs) | 0)), cy = Math.max(0, Math.min(this.rows - 1, (y[i] / this.cs) | 0));
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const xx = cx + ox, yy = cy + oy; if (xx < 0 || yy < 0 || xx >= this.cols || yy >= this.rows) continue;
        for (let j = this.head[yy * this.cols + xx]; j !== -1; j = this.next[j]) { if (j <= i) continue; const d = Math.hypot(x[j] - x[i], y[j] - y[i]), rr = r[i] + r[j]; if (d < rr) { s += (rr - d) / Math.min(r[i], r[j]); k++; } } } }
    return k ? s / k : 0;
  }
}
