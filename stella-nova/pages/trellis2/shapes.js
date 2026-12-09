// ============================================================================
//  TRELLIS.2  ·  shapes.js — four test meshes for the O-Voxel lab
// ----------------------------------------------------------------------------
//  Each shape tests one claim of section 3.1.1 that a field (SDF) cannot
//  easily meet. All meshes are ours, built from formulas.
//     bottle   a closed glass shell with a brass ring and a red bead inside:
//              enclosed parts and opacity (alpha 0.22)
//     leaves   two thin open leaves on a stem: open surfaces with boundary
//     book     seven pages and two covers that share one spine edge:
//              non-manifold edges (nine triangles on one edge)
//     gear     a closed gear with square teeth and a hub: sharp features,
//              metal and roughness
//  A mesh is {name, pos (unit cube, Float32Array), idx, part (per
//  triangle), material(x, y, z, part) -> [r, g, b, metal, rough, alpha]}.
//
//  grep -n: "export const SHAPES"  "function grid"  "function finish"
// ============================================================================

const TAU = Math.PI * 2;

function builder() {
  const pos = [], idx = [], part = [];
  return {
    pos, idx, part,
    v(x, y, z) { pos.push(x, y, z); return pos.length / 3 - 1; },
    tri(a, b, c, p) { idx.push(a, b, c); part.push(p); },
    quad(a, b, c, d, p) { idx.push(a, b, c, a, c, d); part.push(p, p); },
  };
}

// A parametric patch. f(u, v) -> [x, y, z] for u, v in [0, 1].
// wrapU / wrapV join the last column / row to the first. col0 gives the
// vertex ids for u = 0 (a shared spine).
function grid(B, f, nu, nv, p, o = {}) {
  const cu = o.wrapU ? nu : nu + 1, cv = o.wrapV ? nv : nv + 1, id = [];
  for (let i = 0; i < cu; i++) {
    id.push([]);
    for (let j = 0; j < cv; j++) {
      if (i === 0 && o.col0) { id[i].push(o.col0[j]); continue; }
      id[i].push(B.v(...f(i / nu, j / nv)));
    }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const i1 = (i + 1) % cu, j1 = (j + 1) % cv;
    B.quad(id[i][j], id[i1][j], id[i1][j1], id[i][j1], p);
  }
  return id;
}

function sphere(B, c, r, nu, nv, p, squash = 1) {
  const top = B.v(c[0], c[1] + r * squash, c[2]), bot = B.v(c[0], c[1] - r * squash, c[2]), ring = [];
  for (let j = 1; j < nv; j++) {
    ring.push([]);
    const th = Math.PI * j / nv;
    for (let i = 0; i < nu; i++) {
      const ph = TAU * i / nu;
      ring[j - 1].push(B.v(c[0] + r * Math.sin(th) * Math.cos(ph), c[1] + r * squash * Math.cos(th), c[2] + r * Math.sin(th) * Math.sin(ph)));
    }
  }
  for (let i = 0; i < nu; i++) {
    const i1 = (i + 1) % nu;
    B.tri(top, ring[0][i1], ring[0][i], p);
    for (let j = 0; j < nv - 2; j++) B.quad(ring[j][i], ring[j][i1], ring[j + 1][i1], ring[j + 1][i], p);
    B.tri(bot, ring[nv - 2][i], ring[nv - 2][i1], p);
  }
}

// Fit into [0.08, 0.92]^3 with a small offset so no vertex sits on a lattice plane.
function finish(name, B, material, note) {
  const P = B.pos, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
  const s = 0.84 / Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const pos = new Float32Array(P.length);
  for (let i = 0; i < P.length; i++) {
    const a = i % 3, mid = (lo[a] + hi[a]) / 2;
    pos[i] = 0.5 + (P[i] - mid) * s + 1.37e-4 * (a + 1.618);
  }
  return { name, note, pos, idx: Uint32Array.from(B.idx), part: Uint8Array.from(B.part), material };
}

function bottle() {
  const B = builder();
  sphere(B, [0, 0, 0], 1, 56, 36, 0, 0.92);
  // brass ring (torus) and a red bead, both fully inside the glass
  grid(B, (u, v) => {
    const a = TAU * u, b = TAU * v, R = 0.5, r = 0.12;
    return [(R + r * Math.cos(b)) * Math.cos(a), r * Math.sin(b) - 0.15 + 0.18 * Math.cos(a), (R + r * Math.cos(b)) * Math.sin(a)];
  }, 48, 16, 1, { wrapU: true, wrapV: true });
  sphere(B, [0.05, 0.18, 0.0], 0.24, 28, 18, 2);
  return finish('bottle', B, (x, y, z, p) =>
    p === 0 ? [0.62, 0.86, 0.82, 0.0, 0.05, 0.22]
    : p === 1 ? [0.93, 0.72, 0.36, 1.0, 0.28 + 0.2 * (0.5 + 0.5 * Math.sin(40 * x)), 1]
    : [0.86, 0.16, 0.14, 0.0, 0.55, 1],
  'A closed glass shell with a ring and a bead inside. Enclosed parts and opacity.');
}

function leaves() {
  const B = builder();
  // stem: a thin tube open at both ends
  grid(B, (u, v) => {
    const a = TAU * u, y = -1 + 1.9 * v, r = 0.045 * (1 - 0.4 * v);
    const cx = 0.12 * Math.sin(2.2 * v);
    return [cx + r * Math.cos(a), y, r * Math.sin(a)];
  }, 12, 24, 0, { wrapU: true });
  const leaf = (base, dir, tilt, len, wid) => grid(B, (u, v) => {
    // u along the leaf, v across it; width shape sin(pi u), a curl across, a droop along
    const s = (v - 0.5) * 2, w = wid * Math.sin(Math.PI * Math.pow(u, 0.8)) * s;
    const along = len * u, lift = 0.25 * len * u * (1 - 0.8 * u) - 0.18 * len * u * u, curl = 0.18 * Math.abs(s) * wid * Math.sin(Math.PI * u);
    const c = Math.cos(dir), sn = Math.sin(dir);
    const x = along * c - w * sn * Math.cos(tilt), z = along * sn + w * c * Math.cos(tilt);
    return [base[0] + x, base[1] + lift + curl + w * Math.sin(tilt), base[2] + z];
  }, 40, 14, 1);
  leaf([0.1, 0.05, 0], 0.3, 0.35, 1.15, 0.42);
  leaf([0.2, 0.62, 0], 2.7, -0.3, 0.95, 0.36);
  return finish('leaves', B, (x, y, z, p) => {
    if (p === 0) return [0.36, 0.24, 0.12, 0, 0.8, 1];
    const vein = Math.exp(-Math.pow(((x * 37 + z * 23) % 1 + 1) % 1 - 0.5, 2) * 200);
    return [0.18 + 0.25 * vein, 0.52 + 0.2 * vein, 0.16 + 0.1 * vein, 0, 0.55 - 0.2 * vein, 1];
  }, 'Two thin leaves on a stem. Open surfaces with a boundary: no inside, no outside.');
}

function book() {
  const B = builder();
  const nv = 16, spine = [];
  for (let j = 0; j <= nv; j++) spine.push(B.v(0, -0.7 + 1.4 * j / nv, 0));
  const sheets = 9;
  for (let s = 0; s < sheets; s++) {
    const isCover = s === 0 || s === sheets - 1;
    const ang = -1.25 + 2.5 * s / (sheets - 1), lift = isCover ? 0 : 0.35 * Math.sin(Math.PI * s / (sheets - 1));
    grid(B, (u, v) => {
      const r = 1.0 * u, bend = lift * Math.sin(Math.PI * u * 0.8);
      const a = ang + bend * (1 - u);
      return [r * Math.sin(a), -0.7 + 1.4 * v, r * Math.cos(a) * 0.9 - 0.25 * u * u];
    }, 18, nv, isCover ? 0 : 1, { col0: spine });
  }
  return finish('book', B, (x, y, z, p) => {
    if (p === 0) return [0.45, 0.08, 0.1, 0, 0.45, 1];
    const line = (Math.floor(y * 64) % 2 === 0) && Math.abs(x - 0.5) > 0.06 ? 0.5 : 0;
    return [0.93 - line * 0.6, 0.9 - line * 0.6, 0.82 - line * 0.55, 0, 0.88, 1];
  }, 'Seven pages and two covers on one spine edge. Nine triangles meet there: non-manifold.');
}

function gear() {
  const B = builder();
  const teeth = 14, per = 16, n = teeth * per, ri = 0.32, h = 0.22;
  const rOut = k => {
    const f = (k % per) / per;   // square teeth: top 0.12..0.5, root elsewhere
    return f >= 0.12 && f < 0.5 ? 1.0 : 0.82;
  };
  const ring = (r, y) => { const a = []; for (let k = 0; k < n; k++) { const t = TAU * k / n, R = typeof r === 'function' ? r(k) : r; a.push(B.v(R * Math.cos(t), y, R * Math.sin(t))); } return a; };
  const oT = ring(rOut, h), oB = ring(rOut, -h), iT = ring(ri, h), iB = ring(ri, -h);
  for (let k = 0; k < n; k++) {
    const k1 = (k + 1) % n;
    B.quad(oT[k], oT[k1], iT[k1], iT[k], 0);   // top cap
    B.quad(iB[k], iB[k1], oB[k1], oB[k], 0);   // bottom cap
    B.quad(oB[k], oB[k1], oT[k1], oT[k], 0);   // outer wall
    B.quad(iT[k], iT[k1], iB[k1], iB[k], 1);   // bore
  }
  return finish('gear', B, (x, y, z, p) => {
    const r = Math.hypot(x - 0.5, z - 0.5);
    if (p === 1 || r < 0.2) return [0.95, 0.74, 0.38, 1, 0.3, 1];
    const brushed = 0.25 + 0.15 * (0.5 + 0.5 * Math.sin(220 * r));
    return [0.78, 0.8, 0.83, 1, brushed, 1];
  }, 'A closed gear with square teeth and a brass hub. Sharp edges, metal and roughness.');
}

export const SHAPES = { bottle: bottle(), leaves: leaves(), book: book(), gear: gear() };
export const SHAPE_LABELS = { bottle: 'Glass bottle', leaves: 'Leaves', book: 'Book', gear: 'Gear' };
