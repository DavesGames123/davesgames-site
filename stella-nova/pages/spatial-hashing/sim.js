/*
Copyright 2022 Matthias Müller - Ten Minute Physics

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
*/
// ============================================================================
//  SPATIAL HASHING  ·  pages/spatial-hashing/sim.js — balls and the hash
// ----------------------------------------------------------------------------
//  UPSTREAM. Ten Minute Physics #11, 11-hashing.html by Matthias Müller
//  (MIT, notice above). The Hash class is the upstream code, unchanged
//  (only the export is ours). It now serves the probe query and the "hash
//  bucket" colours. stepBalls() follows the upstream Balls.simulate loop:
//  integrate, walls, then neighbour contacts (separate the pair, swap the
//  normal velocities).
//
//  OUR ADDITIONS (davesgames.io, not upstream): the Grid class that finds
//  contacts in cell order and checks each pair once, restitution, a
//  gravity vector, a box of any size, a kinematic stirrer sphere the
//  pointer drags through the balls, pair and contact counters (to compare
//  the hash with all pairs), a probe ball whose query is shown, start
//  shapes (gas, burst, twin, rain, slosh, vortex, layers) and the seeded
//  scene builder.
//
//  grep -n targets: "export class Hash", "export class Grid",
//  "export function stepBalls",
//  "export function buildScene", "export function queryProbe"
// ============================================================================

export class Hash {
    constructor(spacing, maxNumObjects) 
    {
        this.spacing = spacing;
        this.tableSize = 2 * maxNumObjects;
        this.cellStart = new Int32Array(this.tableSize + 1);
        this.cellEntries = new Int32Array(maxNumObjects);
        this.queryIds = new Int32Array(maxNumObjects);
        this.querySize = 0;
    }

    hashCoords(xi, yi, zi) {
        var h = (xi * 92837111) ^ (yi * 689287499) ^ (zi * 283923481);    // fantasy function
        return Math.abs(h) % this.tableSize; 
    }

    intCoord(coord) {
        return Math.floor(coord / this.spacing);
    }

    hashPos(pos, nr) {
        return this.hashCoords(
            this.intCoord(pos[3 * nr]), 
            this.intCoord(pos[3 * nr + 1]),
            this.intCoord(pos[3 * nr + 2]));
    }

    create(pos) {
        var numObjects = Math.min(pos.length / 3, this.cellEntries.length);

        // determine cell sizes

        this.cellStart.fill(0);
        this.cellEntries.fill(0);

        for (var i = 0; i < numObjects; i++) {
            var h = this.hashPos(pos, i);
            this.cellStart[h]++;
        }

        // determine cells starts

        var start = 0;
        for (var i = 0; i < this.tableSize; i++) {
            start += this.cellStart[i];
            this.cellStart[i] = start;
        }
        this.cellStart[this.tableSize] = start;    // guard

        // fill in objects ids

        for (var i = 0; i < numObjects; i++) {
            var h = this.hashPos(pos, i);
            this.cellStart[h]--;
            this.cellEntries[this.cellStart[h]] = i;
        }
    }

    query(pos, nr, maxDist) {
        var x0 = this.intCoord(pos[3 * nr] - maxDist);
        var y0 = this.intCoord(pos[3 * nr + 1] - maxDist);
        var z0 = this.intCoord(pos[3 * nr + 2] - maxDist);

        var x1 = this.intCoord(pos[3 * nr] + maxDist);
        var y1 = this.intCoord(pos[3 * nr + 1] + maxDist);
        var z1 = this.intCoord(pos[3 * nr + 2] + maxDist);

        this.querySize = 0;

        for (var xi = x0; xi <= x1; xi++) {
            for (var yi = y0; yi <= y1; yi++) {
                for (var zi = z0; zi <= z1; zi++) {
                    var h = this.hashCoords(xi, yi, zi);
                    var start = this.cellStart[h];
                    var end = this.cellStart[h + 1];

                    for (var i = start; i < end; i++) {
                        this.queryIds[this.querySize] = this.cellEntries[i];
                        this.querySize++;
                    }
                }
            }
        }
    }
}

// ----- math on vector arrays (upstream) --------------------------------------------
function vecDistSquared(a,anr, b,bnr) {
    anr *= 3; bnr *= 3;
    let a0 = a[anr] - b[bnr], a1 = a[anr + 1] - b[bnr + 1], a2 = a[anr + 2] - b[bnr + 2];
    return a0 * a0 + a1 * a1 + a2 * a2;
}    

// ---- our sim ----------------------------------------------------------------------

export const START = ['gas', 'burst', 'twin', 'rain', 'slosh', 'vortex', 'layers'];

export function createSim() {
  const S = {
    P: { g: 0, tiltX: 0, tiltZ: 0, e: 1, eWall: 1, w: 2, h: 2, d: 2, stir: true, stirR: 0.18 },
    n: 0, radius: 0.025, pos: null, vel: null, hit: null, origin: null, hash: null, grid: null,
    bounds: [-1, 0, -1, 1, 2, 1],
    stirrer: { on: false, x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, r: 0.18, held: false, auto: false, t: 0 },
    probe: -1, probeIds: null, probeN: 0, probeHits: 0,
    stats: { pairs: 0, contacts: 0, walls: 0, ms: 0 }, t: 0, frame: 0,
  };
  S.step = dt => stepBalls(S, dt);
  return S;
}

export function gravityVec(P) {
  const ax = P.tiltX * Math.PI / 180, az = P.tiltZ * Math.PI / 180;
  return [P.g * Math.sin(az), -P.g * Math.cos(az) * Math.cos(ax), -P.g * Math.sin(ax)];
}

// ---- the contact grid (ours) ---------------------------------------------------
// The same idea as the upstream Hash (count, prefix sum, fill into typed
// arrays), tuned for speed. The table key is the linear cell index in the
// box, so the three cells of one x row sit side by side in the sorted
// list. Balls are copied into cell order, and each ball reads only itself
// forward: its own cell, the next cell in x and four rows of three cells
// (14 of the 27 cells), so each pair is checked once. All arrays are made
// once per scene. A table smaller than the box wraps; a far ball that
// shares a bucket fails the distance test.
export class Grid {
  constructor(n, cell, bounds) {
    const b = bounds, dim = k => Math.ceil((b[k + 3] - b[k]) / cell) + 3;
    this.n = n; this.cell = cell; this.x0 = b[0]; this.y0 = b[1]; this.z0 = b[2];
    this.nx = dim(0); this.ny = dim(1); this.nz = dim(2);
    const row = this.nx, slab = this.nx * this.ny;
    const want = Math.max(4 * (slab + row + 2), Math.min(this.nx * this.ny * this.nz, 1 << 17));
    let size = 64; while (size < want) size *= 2;
    this.size = size; this.mask = size - 1;
    this.rows = Int32Array.of(row, slab - row, slab, slab + row);
    this.start = new Int32Array(size + 1);
    this.key = new Int32Array(n); this.sortedKey = new Int32Array(n); this.id = new Int32Array(n);
    this.p = new Float64Array(3 * n); this.v = new Float64Array(3 * n);
    this.span = new Int32Array(20);
  }
  // sort the balls into cell order: p, v and id hold the sorted copy
  build(pos, vel) {
    const { n, cell, nx, ny, nz, mask, start, key, sortedKey, id, p, v, size } = this;
    const inv = 1 / cell;
    start.fill(0);
    for (let i = 0; i < n; i++) {
      // a ball outside the box (stirrer push) counts in the edge cell
      let x = ((pos[3 * i] - this.x0) * inv + 1) | 0, y = ((pos[3 * i + 1] - this.y0) * inv + 1) | 0, z = ((pos[3 * i + 2] - this.z0) * inv + 1) | 0;
      x = x < 1 ? 1 : x > nx - 2 ? nx - 2 : x; y = y < 1 ? 1 : y > ny - 2 ? ny - 2 : y; z = z < 1 ? 1 : z > nz - 2 ? nz - 2 : z;
      const k = x + nx * (y + ny * z);
      key[i] = k; start[k & mask]++;
    }
    let sum = 0;
    for (let h = 0; h < size; h++) { sum += start[h]; start[h] = sum; }
    start[size] = sum;
    for (let i = n - 1; i >= 0; i--) {
      const k = key[i], s = --start[k & mask];
      id[s] = i; sortedKey[s] = k;
      p[3 * s] = pos[3 * i]; p[3 * s + 1] = pos[3 * i + 1]; p[3 * s + 2] = pos[3 * i + 2];
      v[3 * s] = vel[3 * i]; v[3 * s + 1] = vel[3 * i + 1]; v[3 * s + 2] = vel[3 * i + 2];
    }
  }
  // the sorted ranges that sorted ball s must check: span holds from/to
  // pairs; the return value is the used length
  ranges(s) {
    const { start, span, mask, size, rows } = this, k = this.sortedKey[s];
    let m = 0;
    const own = k & mask;
    span[m++] = s + 1;
    if (own + 1 < size) span[m++] = start[own + 2];
    else { span[m++] = start[size]; span[m++] = start[0]; span[m++] = start[1]; }
    for (let q = 0; q < 4; q++) {
      const lo = (k + rows[q] - 1) & mask;
      if (lo + 3 <= size) { span[m++] = start[lo]; span[m++] = start[lo + 3]; }
      else { span[m++] = start[lo]; span[m++] = start[size]; span[m++] = start[0]; span[m++] = start[lo + 3 - size]; }
    }
    return m;
  }
}

// The upstream loop (integrate, walls, neighbour contacts) with restitution
// e (e = 1 is the upstream velocity swap) and the stirrer. The contacts run
// through the Grid above; the response per pair is the upstream one.
export function stepBalls(S, dt) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const P = S.P, n = S.n, r = S.radius, minDist = 2 * r, min2 = minDist * minDist, pos = S.pos, vel = S.vel, b = S.bounds;
  const g = gravityVec(P);
  // the stirrer moves on its own path when it is not held
  const st = S.stirrer;
  if (st.on && st.auto && !st.held) {
    st.t += dt;
    const cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2, ax = 0.32 * (b[3] - b[0]), az = 0.32 * (b[5] - b[2]);
    const x = cx + ax * Math.sin(0.9 * st.t), z = cz + az * Math.sin(1.3 * st.t + 1), y = b[1] + (b[4] - b[1]) * (0.35 + 0.15 * Math.sin(0.7 * st.t));
    st.vx = (x - st.x) / dt; st.vy = (y - st.y) / dt; st.vz = (z - st.z) / dt; st.x = x; st.y = y; st.z = z;
  }
  const hit = S.hit, gx = g[0] * dt, gy = g[1] * dt, gz = g[2] * dt, eW = P.eWall;
  const lx = b[0] + r, ly = b[1] + r, lz = b[2] + r, hx = b[3] - r, hy = b[4] - r, hz = b[5] - r;
  let pairs = 0, contacts = 0, walls = 0;
  for (let i = 0; i < n; i++) {
    const a = 3 * i;
    vel[a] += gx; vel[a + 1] += gy; vel[a + 2] += gz;
    pos[a] += vel[a] * dt; pos[a + 1] += vel[a + 1] * dt; pos[a + 2] += vel[a + 2] * dt;
    hit[i] *= 0.85;
    // world collision
    if (pos[a] < lx) { pos[a] = lx; vel[a] = -vel[a] * eW; hit[i] = 1; walls++; } else if (pos[a] > hx) { pos[a] = hx; vel[a] = -vel[a] * eW; hit[i] = 1; walls++; }
    if (pos[a + 1] < ly) { pos[a + 1] = ly; vel[a + 1] = -vel[a + 1] * eW; hit[i] = 1; walls++; } else if (pos[a + 1] > hy) { pos[a + 1] = hy; vel[a + 1] = -vel[a + 1] * eW; hit[i] = 1; walls++; }
    if (pos[a + 2] < lz) { pos[a + 2] = lz; vel[a + 2] = -vel[a + 2] * eW; hit[i] = 1; walls++; } else if (pos[a + 2] > hz) { pos[a + 2] = hz; vel[a + 2] = -vel[a + 2] * eW; hit[i] = 1; walls++; }
    // the stirrer: a moving sphere; the ball takes its velocity on contact
    if (st.on) {
      const dx = pos[a] - st.x, dy = pos[a + 1] - st.y, dz = pos[a + 2] - st.z, rr = st.r + r, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < rr * rr && d2 > 0) {
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d;
        pos[a] = st.x + nx * rr; pos[a + 1] = st.y + ny * rr; pos[a + 2] = st.z + nz * rr;
        const vn = (vel[a] - st.vx) * nx + (vel[a + 1] - st.vy) * ny + (vel[a + 2] - st.vz) * nz;
        if (vn < 0) { const k = (1 + P.e) * vn; vel[a] -= k * nx; vel[a + 1] -= k * ny; vel[a + 2] -= k * nz; }
        hit[i] = 1;
      }
    }
  }
  // interball collision: each close pair once
  const G = S.grid;
  G.build(pos, vel);
  const p = G.p, v = G.v, id = G.id, span = G.span, ep = 0.5 * (1 + P.e), em = 0.5 * (1 - P.e);
  for (let s = 0; s < n; s++) {
    const a = 3 * s, m = G.ranges(s);
    let x = p[a], y = p[a + 1], z = p[a + 2], vx = v[a], vy = v[a + 1], vz = v[a + 2], touched = false;
    for (let q = 0; q < m; q += 2) {
      const from = span[q], to = span[q + 1];
      if (to <= from) continue;
      pairs += to - from;
      for (let t = from, c = 3 * from; t < to; t++, c += 3) {
        let nx = x - p[c], ny = y - p[c + 1], nz = z - p[c + 2];
        const d2 = nx * nx + ny * ny + nz * nz;
        if (d2 >= min2 || d2 === 0) continue;
        const d = Math.sqrt(d2), inv = 1 / d, corr = (minDist - d) * 0.5;
        nx *= inv; ny *= inv; nz *= inv;
        x += nx * corr; y += ny * corr; z += nz * corr;
        p[c] -= nx * corr; p[c + 1] -= ny * corr; p[c + 2] -= nz * corr;
        const vi = vx * nx + vy * ny + vz * nz, vj = v[c] * nx + v[c + 1] * ny + v[c + 2] * nz;
        // e = 1: the upstream swap of the normal velocities
        const ci = ep * vj + em * vi - vi, cj = ep * vi + em * vj - vj;
        vx += nx * ci; vy += ny * ci; vz += nz * ci;
        v[c] += nx * cj; v[c + 1] += ny * cj; v[c + 2] += nz * cj;
        touched = true; hit[id[t]] = 1; contacts++;
      }
    }
    p[a] = x; p[a + 1] = y; p[a + 2] = z; v[a] = vx; v[a + 1] = vy; v[a + 2] = vz;
    if (touched) hit[id[s]] = 1;
  }
  // back to ball order; a contact push can cross a wall, so clamp into the
  // box (our addition; upstream leaves it to the next step)
  for (let s = 0; s < n; s++) {
    const a = 3 * s, i = 3 * id[s];
    const x = p[a], y = p[a + 1], z = p[a + 2];
    pos[i] = x < lx ? lx : x > hx ? hx : x;
    pos[i + 1] = y < ly ? ly : y > hy ? hy : y;
    pos[i + 2] = z < lz ? lz : z > hz ? hz : z;
    vel[i] = v[a]; vel[i + 1] = v[a + 1]; vel[i + 2] = v[a + 2];
  }
  S.stats.pairs = pairs; S.stats.contacts = contacts; S.stats.walls = walls;
  S.stats.ms = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  S.t += dt; S.frame++;
}

// The probe ball: the ids the upstream hash query returns, and how many
// touch it. It builds the upstream table, so call it only when the query
// is on screen.
export function queryProbe(S) {
  const i = S.probe, r = S.radius;
  S.hash.create(S.pos);
  S.hash.query(S.pos, i, 2 * r);
  const m = S.hash.querySize;
  if (!S.probeIds || S.probeIds.length < m) S.probeIds = new Int32Array(Math.max(m, S.n));
  S.probeIds.set(S.hash.queryIds.subarray(0, m));
  S.probeN = m;
  let h = 0;
  for (let k = 0; k < m; k++) { const j = S.probeIds[k]; if (j !== i && vecDistSquared(S.pos, i, S.pos, j) < 4.4 * r * r) h++; }
  S.probeHits = h;
}

// The hash bucket of ball i (for the "hash cell" colour mode).
export const bucketOf = (S, i) => S.hash.hashPos(S.pos, i);

// ---- scenes -------------------------------------------------------------------------
// cfg: { start, radius, count, speed, w, h, d }. The count is a target; the
// balls sit on a grid with a gap of 3 r (as upstream) inside the start shape.
export function buildScene(S, cfg, rnd) {
  const r = cfg.radius, w = cfg.w, h = cfg.h, d = cfg.d;
  S.radius = r; S.bounds = [-w / 2, 0, -d / 2, w / 2, h, d / 2];
  const sp = 3 * r, v = cfg.speed;
  const pts = [], vels = [], orig = [];
  const b = S.bounds;
  const grid = (x0, y0, z0, x1, y1, z1, max) => {
    const out = [];
    for (let x = x0 + sp; x <= x1 - sp + 1e-9; x += sp) for (let y = y0 + sp; y <= y1 - sp + 1e-9; y += sp) for (let z = z0 + sp; z <= z1 - sp + 1e-9; z += sp) out.push([x, y, z]);
    // keep at most max, spread evenly
    if (out.length <= max) return out;
    const k = out.length / max, sel = [];
    for (let i = 0; i < max; i++) sel.push(out[Math.floor(i * k)]);
    return sel;
  };
  const rv = () => v * (2 * rnd() - 1);
  const N = Math.max(8, cfg.count | 0);
  switch (cfg.start) {
    case 'burst': {
      const n = Math.max(2, Math.round(Math.cbrt(N))), s2 = 2.15 * r, hh = 0.5 * (n - 1) * s2, cy = h / 2;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
        const x = -hh + i * s2, y = cy - hh + j * s2, z = -hh + k * s2, L = Math.hypot(x, y - cy, z) || 1;
        pts.push([x, y, z]); vels.push([x / L * v * 2 + 0.1 * rv(), (y - cy) / L * v * 2 + 0.1 * rv(), z / L * v * 2 + 0.1 * rv()]); orig.push(x < 0 ? 0 : 1);
      }
      break;
    }
    case 'twin': {
      const half = grid(b[0], b[1], b[2], b[3], b[4], b[5], N).filter(p => Math.abs(p[0]) > w * 0.12);
      for (const p of half) { const s = p[0] < 0 ? 1 : -1; pts.push(p); vels.push([s * v * 1.5 + 0.2 * rv(), 0.2 * rv(), 0.2 * rv()]); orig.push(p[0] < 0 ? 0 : 1); }
      break;
    }
    case 'rain': {
      for (const p of grid(b[0], b[1] + h * 0.4, b[2], b[3], b[4], b[5], N)) { pts.push(p); vels.push([0.2 * rv(), -0.3 * Math.abs(rv()), 0.2 * rv()]); orig.push(p[1] > h * 0.7 ? 0 : 1); }
      break;
    }
    case 'slosh': {
      for (const p of grid(b[0], b[1], b[2], b[0] + w * 0.45, b[4] * 0.8, b[5], N)) { pts.push(p); vels.push([0.3 * rv(), 0, 0.3 * rv()]); orig.push(p[2] < 0 ? 0 : 1); }
      break;
    }
    case 'vortex': {
      for (const p of grid(b[0], b[1], b[2], b[3], b[4], b[5], N)) { const R = Math.hypot(p[0], p[2]) || 1; pts.push(p); vels.push([-p[2] / R * v * 1.5, 0.2 * rv(), p[0] / R * v * 1.5]); orig.push(p[1] > h / 2 ? 0 : 1); }
      break;
    }
    case 'layers': {
      for (const p of grid(b[0], b[1], b[2], b[3], b[4], b[5], N)) { pts.push(p); vels.push([rv(), rv(), rv()]); orig.push(p[1] > h / 2 ? 0 : 1); }
      break;
    }
    case 'gas': default: {
      for (const p of grid(b[0], b[1], b[2], b[3], b[4], b[5], N)) { pts.push(p); vels.push([rv(), rv(), rv()]); orig.push(p[0] < 0 ? 0 : 1); }
    }
  }
  const n = pts.length;
  S.n = n; S.pos = new Float32Array(3 * n); S.vel = new Float32Array(3 * n); S.hit = new Float32Array(n); S.origin = new Uint8Array(n);
  for (let i = 0; i < n; i++) { S.pos.set(pts[i], 3 * i); S.vel.set(vels[i], 3 * i); S.origin[i] = orig[i]; }
  S.hash = new Hash(2 * r, n);
  S.grid = new Grid(n, 2 * r, S.bounds);
  S.probe = n ? Math.floor(rnd() * n) : -1; S.probeN = 0; S.probeHits = 0;
  const st = S.stirrer; st.x = 0; st.y = h * 0.5; st.z = 0; st.vx = st.vy = st.vz = 0; st.t = 0; st.held = false;
  S.t = 0; S.frame = 0;
  return S;
}

// Kinetic energy (per unit mass): the upstream gas keeps it with e = 1.
export function energy(S) {
  let E = 0;
  for (let i = 0; i < 3 * S.n; i++) E += 0.5 * S.vel[i] * S.vel[i];
  return E;
}
