/*
Copyright 2022 Matthias Müller - Ten Minute Physics,
www.youtube.com/c/TenMinutePhysics
www.matthiasMueller.info/tenMinutePhysics

MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
*/
// ============================================================================
//  CANNONBALL 2D  ·  pages/cannonball-2d/fluid.js — the air in the box
// ----------------------------------------------------------------------------
//  A coarse grid fluid that the cannonballs fire through. The staggered MAC
//  grid and the over-relaxed Gauss-Seidel projection follow Matthias
//  Müller's Ten Minute Physics #17 (MIT, notice above; the full upstream
//  class is in pages/euler-fluid/solver.js). OUR ADDITIONS (davesgames.io):
//  vorticity confinement, viscosity, smoke and heat fields, the two-way
//  coupling with the balls, tracer motes, the pixel painter and the time
//  budget. No DOM: sim.js, render.js and tests.mjs share it.
//
//  World: W x H metres, y up. Cell (i, j) with i in 1..nx, j in 1..ny is at
//  index i + j * sx. u[k] is on the left face of cell k, v[k] on its bottom
//  face. The border cells are solid.
//
//  grep -n targets: "export function createFluid", "function project",
//  "function splat", "function couple", "function blast", "function paint"
// ============================================================================
export const DYES = ['smoke', 'vortex', 'speed'];

export function createFluid(W, H, nx = 96, o = {}) {
  const h = W / nx, ny = Math.round(H / h), sx = nx + 2, sy = ny + 2, N = sx * sy;
  const f = () => new Float32Array(N);
  let u = f(), v = f(), u0 = f(), v0 = f(), d = f(), d0 = f(), q = f(), q0 = f();
  const curl = f(), solid = new Uint8Array(N);
  const NM = o.motes != null ? o.motes : 420, mx = new Float32Array(NM), my = new Float32Array(NM), ml = new Float32Array(NM);
  const maxIters = o.iters || 12;
  let seed = 1;
  const rnd = () => { seed = (Math.imul(seed, 48271) >>> 0) % 2147483647 || 1; return seed / 2147483647; };
  const F = { W, H, nx, ny, h, sx, N, iters: maxIters, visc: 0, vort: 5, budget: o.budget || 0, ms: 0, su: 0, sv: 0, NM, mx, my };
  Object.defineProperties(F, { u: { get: () => u }, v: { get: () => v }, d: { get: () => d }, heat: { get: () => q }, solid: { get: () => solid } });

  function reset(pegs = []) {
    for (const a of [u, v, u0, v0, d, d0, q, q0, curl]) a.fill(0);
    for (let j = 0; j < sy; j++) for (let i = 0; i < sx; i++) solid[i + j * sx] = i === 0 || j === 0 || i === sx - 1 || j === sy - 1 ? 1 : 0;
    for (const p of pegs) {
      const x0 = Math.max(1, Math.floor((p.x - p.r) / h) + 1), x1 = Math.min(nx, Math.ceil((p.x + p.r) / h) + 1);
      const y0 = Math.max(1, Math.floor((p.y - p.r) / h) + 1), y1 = Math.min(ny, Math.ceil((p.y + p.r) / h) + 1);
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) if ((( i - 0.5) * h - p.x) ** 2 + ((j - 0.5) * h - p.y) ** 2 < p.r * p.r) solid[i + j * sx] = 1;
    }
    seed = 7;
    for (let k = 0; k < NM; k++) { mx[k] = rnd() * W; my[k] = rnd() * H; ml[k] = 1 + 5 * rnd(); }
  }

  // bilinear sample of a field whose node (0, 0) is at world (ox, oy)
  function samp(a, x, y, ox, oy) {
    let gx = (x - ox) / h, gy = (y - oy) / h;
    gx = gx > 0 ? (gx < sx - 1.001 ? gx : sx - 1.001) : 0;
    gy = gy > 0 ? (gy < sy - 1.001 ? gy : sy - 1.001) : 0;
    const i = gx | 0, j = gy | 0, tx = gx - i, ty = gy - j, k = i + j * sx;
    const lo = a[k] + (a[k + 1] - a[k]) * tx, hi = a[k + sx] + (a[k + sx + 1] - a[k + sx]) * tx;
    return lo + (hi - lo) * ty;
  }
  // velocity at a world point, into F.su and F.sv
  function sample(x, y) { F.su = samp(u, x, y, -h, -0.5 * h); F.sv = samp(v, x, y, -0.5 * h, -h); }

  function walls() {
    for (let j = 1; j <= ny + 1; j++) for (let i = 1; i <= nx + 1; i++) {
      const k = i + j * sx;
      if (solid[k] || solid[k - 1]) u[k] = 0;
      if (solid[k] || solid[k - sx]) v[k] = 0;
    }
  }
  function project(iters) {
    walls();
    for (let it = 0; it < iters; it++) for (let j = 1; j <= ny; j++) for (let i = 1, k = 1 + j * sx; i <= nx; i++, k++) {
      if (solid[k]) continue;
      const a = 1 - solid[k - 1], b = 1 - solid[k + 1], c = 1 - solid[k - sx], e = 1 - solid[k + sx], s = a + b + c + e;
      if (!s) continue;
      const p = -1.7 * (u[k + 1] - u[k] + v[k + sx] - v[k]) / s;
      if (p < 1e-4 && p > -1e-4) continue;   // no tiny (subnormal) writes
      u[k] -= a * p; u[k + 1] += b * p; v[k] -= c * p; v[k + sx] += e * p;
    }
  }
  // root mean square divergence over the open cells (1/s)
  function divergence() {
    let s = 0, n = 0;
    for (let j = 1; j <= ny; j++) for (let i = 1, k = 1 + j * sx; i <= nx; i++, k++) if (!solid[k]) { const g = (u[k + 1] - u[k] + v[k + sx] - v[k]) / h; s += g * g; n++; }
    return Math.sqrt(s / Math.max(1, n));
  }
  function confine(dt) {
    const i2h = 0.5 / h;
    for (let j = 1; j <= ny; j++) for (let i = 1, k = 1 + j * sx; i <= nx; i++, k++) {
      curl[k] = (v[k + 1] + v[k + 1 + sx] - v[k - 1] - v[k - 1 + sx] - u[k + sx] - u[k + sx + 1] + u[k - sx] + u[k - sx + 1]) * 0.5 * i2h;
    }
    const g = F.vort * dt * h;
    for (let j = 2; j < ny; j++) for (let i = 2, k = 2 + j * sx; i < nx; i++, k++) {
      const gx = Math.abs(curl[k + 1]) - Math.abs(curl[k - 1]), gy = Math.abs(curl[k + sx]) - Math.abs(curl[k - sx]);
      const l = Math.sqrt(gx * gx + gy * gy) + 1e-5, w = curl[k] * g / l;
      const fx = gy * w * 0.5, fy = -gx * w * 0.5;
      u[k] += fx; u[k + 1] += fx; v[k] += fy; v[k + sx] += fy;
    }
  }
  function diffuse(a, out, c) {
    out.set(a);
    for (let j = 1; j <= ny; j++) for (let i = 1, k = 1 + j * sx; i <= nx; i++, k++) out[k] = a[k] + c * (a[k - 1] + a[k + 1] + a[k - sx] + a[k + sx] - 4 * a[k]);
  }
  function advect(dt) {
    const h2 = 0.5 * h;
    u0.set(u); v0.set(v);
    for (let j = 1; j <= ny; j++) for (let i = 1, k = 1 + j * sx; i <= nx; i++, k++) {
      const xl = (i - 1) * h, yc = j * h - h2, xc = i * h - h2, yb = (j - 1) * h;
      // left face
      const vv = 0.25 * (v[k] + v[k - 1] + v[k + sx] + v[k + sx - 1]);
      u0[k] = samp(u, xl - dt * u[k], yc - dt * vv, -h, -h2);
      const uu = 0.25 * (u[k] + u[k + 1] + u[k - sx] + u[k - sx + 1]);
      v0[k] = samp(v, xc - dt * uu, yb - dt * v[k], -h2, -h);
    }
    let t = u; u = u0; u0 = t; t = v; v = v0; v0 = t;
  }
  function advectScalars(dt) {
    const h2 = 0.5 * h, keepD = Math.exp(-0.45 * dt), keepQ = Math.exp(-3 * dt);
    for (let j = 1; j <= ny; j++) for (let i = 1, k = 1 + j * sx; i <= nx; i++, k++) {
      if (solid[k]) { d0[k] = 0; q0[k] = 0; continue; }
      const x = i * h - h2 - dt * 0.5 * (u[k] + u[k + 1]), y = j * h - h2 - dt * 0.5 * (v[k] + v[k + sx]);
      const a = keepD * samp(d, x, y, -h2, -h2), b = keepQ * samp(q, x, y, -h2, -h2);
      d0[k] = a > 2e-3 ? a : 0; q0[k] = b > 2e-3 ? b : 0;
    }
    let t = d; d = d0; d0 = t; t = q; q = q0; q0 = t;
  }
  function moveMotes(dt) {
    for (let k = 0; k < NM; k++) {
      sample(mx[k], my[k]); mx[k] += F.su * dt; my[k] += F.sv * dt; ml[k] -= dt;
      if (ml[k] < 0 || !(mx[k] >= 0 && mx[k] <= W && my[k] >= 0 && my[k] <= H)) { mx[k] = rnd() * W; my[k] = rnd() * H; ml[k] = 2 + 4 * rnd(); }
    }
  }

  function step(dt) {
    const t0 = F.budget ? performance.now() : 0;
    advect(dt);
    // hot powder smoke rises
    for (let j = 1; j < ny; j++) for (let i = 1, k = 1 + j * sx; i <= nx; i++, k++) v[k + sx] += q[k] * 6 * dt;
    if (F.visc > 0) { const c = Math.min(0.24, F.visc * dt / (h * h)); diffuse(u, u0, c); diffuse(v, v0, c); let t = u; u = u0; u0 = t; t = v; v = v0; v0 = t; }
    if (F.vort > 0) confine(dt);
    const fade = Math.exp(-0.25 * dt);
    for (let k = 0; k < N; k++) {
      let a = u[k] * fade, b = v[k] * fade;
      // calm air is exactly zero: subnormal floats are many times slower
      u[k] = a > 1e-3 ? (a < 40 ? a : 40) : a < -1e-3 ? (a > -40 ? a : -40) : 0;
      v[k] = b > 1e-3 ? (b < 40 ? b : 40) : b < -1e-3 ? (b > -40 ? b : -40) : 0;
    }
    project(F.iters);
    advectScalars(dt);
    moveMotes(dt);
    // time budget: fewer pressure iterations on a slow machine
    if (F.budget) {
      F.ms += 0.05 * (performance.now() - t0 - F.ms);
      if (F.ms > F.budget && F.iters > 4) { F.iters--; F.ms *= 0.9; } else if (F.ms < 0.6 * F.budget && F.iters < maxIters) F.iters++;
    }
  }

  // Pull the faces within radius R of (x, y) toward (vx, vy) with strength
  // k at the centre, and add smoke and heat to the cells.
  function splat(x, y, R, vx, vy, k, smoke = 0, hot = 0) {
    R = Math.max(R, 0.9 * h);
    const R2 = R * R;
    const i0 = Math.max(1, Math.floor((x - R) / h)), i1 = Math.min(nx, Math.ceil((x + R) / h) + 1);
    const j0 = Math.max(1, Math.floor((y - R) / h)), j1 = Math.min(ny, Math.ceil((y + R) / h) + 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const c = i + j * sx;
      if (solid[c]) continue;
      let dx = (i - 1) * h - x, dy = (j - 0.5) * h - y, w = 1 - (dx * dx + dy * dy) / R2;
      if (w > 0) u[c] += k * w * (vx - u[c]);
      dx = (i - 0.5) * h - x; dy = (j - 1) * h - y; w = 1 - (dx * dx + dy * dy) / R2;
      if (w > 0) v[c] += k * w * (vy - v[c]);
      dy = (j - 0.5) * h - y; w = 1 - (dx * dx + dy * dy) / R2;
      if (w > 0) { if (smoke) d[c] = Math.min(1.4, d[c] + smoke * w); if (hot) q[c] = Math.min(1, q[c] + hot * w); }
    }
  }
  // the muzzle blast: a jet of hot smoke along the barrel axis (ax, ay)
  function blast(x, y, ax, ay, speed) {
    const sp = Math.min(30, speed * 1.2);
    for (let k = 0; k < 4; k++) splat(x + ax * 0.32 * k, y + ay * 0.32 * k, 0.28 + 0.1 * k, ax * sp * (1 - 0.15 * k), ay * sp * (1 - 0.15 * k), 0.85, 0.9 - 0.12 * k, 0.9 - 0.2 * k);
  }
  // Two-way coupling for one step of length dt. The fluid drags each ball
  // toward the local flow (more for a small ball), with optional buoyancy;
  // then the ball pushes the fluid it occupies and leaves a wake of smoke.
  function couple(S, dt) {
    const P = S.P, stir = 1 - Math.exp(-14 * dt);
    for (let i = 0; i < S.n; i++) {
      const r = S.r[i], x = S.x[i], y = S.y[i];
      if (y > H) continue;
      if (i !== S.grab) {
        sample(x, y);
        const a = 1 - Math.exp(-(P.stir || 0) * 0.2 / r * dt);
        S.vx[i] += (F.su - S.vx[i]) * a; S.vy[i] += (F.sv - S.vy[i]) * a;
        if (P.buoy && y > r + 0.02) S.vy[i] += P.g * P.buoy * dt;
      }
      const sp2 = S.vx[i] * S.vx[i] + S.vy[i] * S.vy[i];
      if (sp2 > 0.25) splat(x, y, 1.25 * r, S.vx[i], S.vy[i], stir, Math.min(1, Math.sqrt(sp2) / 16) * 2.2 * dt, 0);
    }
  }

  // Paint the interior cells into RGBA data of nx x ny pixels (row 0 on top).
  function paint(data, dye, lut) {
    for (let j = 1; j <= ny; j++) {
      let p = (ny - j) * nx * 4;
      for (let i = 1, k = 1 + j * sx; i <= nx; i++, k++, p += 4) {
        let r = 0, g = 0, b = 0, a = 0;
        const sm = d[k] > 1 ? 1 : d[k], hot = q[k];
        if (dye === 'vortex') {
          const w = (v[k + 1] - v[k - 1] - u[k + sx] + u[k - sx]) / (2 * h), m = Math.min(1, Math.abs(w) / 14);
          if (w > 0) { r = 255; g = 150; b = 70; } else { r = 70; g = 180; b = 255; }
          a = 0.8 * m + 0.2 * sm;
        } else if (dye === 'speed') {
          const s = Math.sqrt((u[k] + u[k + 1]) ** 2 + (v[k] + v[k + sx]) ** 2) * 0.5, t = Math.min(1, s / 12);
          if (lut) { const c = ((0.1 + 0.9 * t) * 255 | 0) * 3; r = lut[c]; g = lut[c + 1]; b = lut[c + 2]; } else { r = 60; g = 140 + 100 * t; b = 255; }
          a = Math.min(0.85, s / 5) + 0.25 * sm;
        } else {
          const lit = 0.55 + 0.45 * sm;
          r = 190 * lit; g = 194 * lit; b = 206 * lit; a = 0.7 * sm;
        }
        if (hot > 0.01) { const t = hot > 1 ? 1 : hot; r += (255 - r) * t; g += (110 + 110 * t - g) * t; b += (40 - b) * t; a = Math.max(a, 0.95 * t); }
        if (solid[k]) a = 0;
        data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255 * (a > 1 ? 1 : a);
      }
    }
  }

  reset();
  return Object.assign(F, { reset, sample, step, project, divergence, splat, blast, couple, paint });
}
