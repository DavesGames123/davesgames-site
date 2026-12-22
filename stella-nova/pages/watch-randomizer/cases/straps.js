// ============================================================================
//  TIMEPIECE RANDOMIZER  ·  cases/straps.js — leather, bracelet and mesh
// ────────────────────────────────────────────────────────────────────────────
//  addStraps(B, part, o) builds the two halves of a wrist strap on curves
//  that leave the lugs and wrap round the wrist (+z, behind the case).
//  o: { kind, W (lug width), yTop, zc, outline (case plan polygon) }
//    leather   two padded tapered pieces, each with a rolled end round the
//              spring bar; edge stitching; holes and a pointed tip on the
//              tail; two keeper loops and a pin buckle
//    bracelet  solid end links cut to the case flank; three rows of links,
//              the centre row half a pitch out of step; joint pins; a
//              folding clasp with a cover, blade and push buttons
//    mesh      a woven Milanese band (the kit's weave finish) and a
//              sliding clasp
//  Every end piece is LUG_GAP narrower than the lugs on each side. Meshes
//  that meet the lugs carry userData.strapEnd = +1 or -1 (the half).
//
//  GREP MAP
//    function curveFor ........ the wrist curve of one half
//    function bandGeometry .... the padded, tapered band with round ends
//    function keeperGeometry .. a loop round the band's cross-section
//    function endLink ......... a bracelet end link, cut to the case
//    function addStraps ....... the three kinds
// ============================================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const X = new THREE.Vector3(1, 0, 0);

// one half of the strap: from the lug bar, up, and round the wrist
export function curveFor(sy, yTop, zc, Rw = 25, sweep = 1.75) {
  const pts = [new THREE.Vector3(0, sy * (yTop + 1.2), zc), new THREE.Vector3(0, sy * (yTop + 3.0), zc + 0.1)];
  for (let i = 1; i <= 18; i++) { const ph = i / 18 * sweep; pts.push(new THREE.Vector3(0, sy * (yTop + 4.0 + Rw * Math.sin(ph)), zc + Rw - Rw * Math.cos(ph))); }
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
}
// the frame at t: tangent T, width axis A, and N, the band's outer normal
// (away from the wrist). The wrist is at +z, so N is -z at the lugs. The
// stitches, the padded dome and the tail holes go on the +N face.
// (A, T, N) is right-handed on both halves: A = -sy X, so A x T = N. The
// halves run in opposite y directions, so their width axes are opposite.
// One width axis for both halves is a mirror on one half and turns its
// band inside out.
function frame(curve, t, sy) {
  const T = curve.getTangentAt(t).normalize();
  const A = X.clone().multiplyScalar(-sy);
  const N = new THREE.Vector3().crossVectors(A, T).normalize();
  return { P: curve.getPointAt(t), T, N, A };
}
export const LUG_GAP = 0.05;
const BAR = 2.2;                 // the spring bar, past yTop (cases/wrist.js)
const START = 1.2;               // where curveFor begins, past yTop
// the cross-section at angle a: a squared oval, domed on the outer face
function section(a, W, H, pad) {
  const c = Math.cos(a), s = Math.sin(a);
  const x = W / 2 * Math.sign(c) * Math.pow(Math.abs(c), 0.32);
  let y = H / 2 * Math.sign(s) * Math.pow(Math.abs(s), 0.32);
  if (y > 0) y *= 1 + pad * (1 - Math.pow(2 * x / W, 2));
  return [x, y];
}
// A padded band from arc length s0 to s1: w(s), th(s) and pad(s) shape the
// section. Both ends close in a half round, so the band is one solid and the
// first end rolls round the spring bar.
export function bandGeometry(curve, sy, s0, s1, w, th, pad = () => 0, n = 120, m = 32) {
  const pos = [], uv = [], idx = [], L = curve.getLength(), K = 6;
  const rows = [];
  for (let k = K; k > 0; k--) rows.push([s0, -k / K]);
  for (let i = 0; i <= n; i++) rows.push([s0 + (s1 - s0) * i / n, 0]);
  for (let k = 1; k <= K; k++) rows.push([s1, k / K]);
  for (const [s, e] of rows) {
    const { P, T, N, A } = frame(curve, s / L, sy), W = w(s), H = th(s);
    const round = Math.cos(e * Math.PI / 2), out = Math.sin(e * Math.PI / 2) * H / 2;
    for (let j = 0; j <= m; j++) {
      const [x, y] = section(j / m * Math.PI * 2, W, H, pad(s));
      const p = P.clone().addScaledVector(A, x).addScaledVector(N, y * round).addScaledVector(T, out);
      pos.push(p.x, p.y, p.z); uv.push(s, A.x * x);
    }
  }
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < m; j++) {
    const a = i * (m + 1) + j, b = a + m + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// a loop of leather round the band's cross-section, len long, in the frame
// (x across, y along, z out)
function keeperGeometry(W, H, pad, len, m = 48) {
  const loop = (grow, y) => Array.from({ length: m }, (_, j) => {
    const [x, z] = section(j / m * Math.PI * 2, W, H, pad), [cx, cz] = section(j / m * Math.PI * 2, 1, 1, 0), l = Math.hypot(cx, cz);
    return [x + grow * cx / l, y, z + grow * cz / l];
  });
  const rings = [loop(0.22, -len / 2), loop(0.62, -len / 2), loop(0.85, -len / 2 + 0.35), loop(0.85, len / 2 - 0.35), loop(0.62, len / 2), loop(0.22, len / 2)];
  const pos = [];
  for (let k = 0; k < rings.length; k++) for (let j = 0; j < m; j++) {
    const a = rings[k][j], b = rings[k][(j + 1) % m], c = rings[(k + 1) % rings.length][j], d = rings[(k + 1) % rings.length][(j + 1) % m];
    pos.push(...a, ...c, ...b, ...b, ...c, ...d);   // faces outward
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(pos.filter((_, i) => i % 3 < 2), 2));
  g.computeVertexNormals();
  return toCreasedNormals(g, 40 * Math.PI / 180);
}
// the case plan edge on the +y side (sy = 1) or -y side at x
export function flankY(outline, x, sy) {
  let best = 0;
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i], [x1, y1] = outline[(i + 1) % outline.length];
    if (x0 === x1 || (x - x0) * (x - x1) > 0) continue;
    best = Math.max(best, sy * (y0 + (y1 - y0) * (x - x0) / (x1 - x0)));
  }
  return best;
}
// a solid end link from the case flank out to |y| = far, x0..x1 wide; its
// inner edge follows the case, FLANK clear of the middle's swell
const FLANK = 0.18 + 0.15;
function endLink(B, outline, sy, x0, x1, far, zc, h, mat) {
  // lofted across x, so the chamfered faces cannot fold (see cases/mantel.js)
  const c = 0.35, z0 = zc - h / 2, z1 = zc + h / 2;
  const xs = [x0, ...Array.from({ length: 13 }, (_, i) => x0 + c + (x1 - x0 - 2 * c) * i / 12), x1];
  const rings = xs.map((x, i) => {
    const e = i === 0 || i === xs.length - 1 ? c : 0, near = flankY(outline, x, sy) + FLANK + e, out = far - e;
    return [[near + c, z0 + e], [out - c, z0 + e], [out, z0 + c], [out, z1 - c], [out - c, z1 - e], [near + c, z1 - e], [near, z1 - c], [near, z0 + c]].map(([y, z]) => [x, sy * y, z]);
  });
  const tris = [], m = 8;
  for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < m; j++) {
    const a = rings[k][j], b = rings[k][(j + 1) % m], d = rings[k + 1][j], e = rings[k + 1][(j + 1) % m];
    tris.push([a, b, d], [b, e, d]);
  }
  for (let j = 1; j < m - 1; j++) tris.push([rings[0][0], rings[0][j + 1], rings[0][j]], [rings.at(-1)[0], rings.at(-1)[j], rings.at(-1)[j + 1]]);
  let vol = 0;
  for (const [a, b, d] of tris) vol += a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0]);
  if (vol < 0) for (const t of tris) [t[1], t[2]] = [t[2], t[1]];
  const pos = tris.flat(2), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(pos.filter((_, i) => i % 3 < 2), 2));
  g.computeVertexNormals();
  return B.mesh(toCreasedNormals(g, 32 * Math.PI / 180), mat);
}
// place copies of one geometry along a curve
function instances(B, geo, mat, count, place) {
  const im = new THREE.InstancedMesh(geo, null, count);
  im.userData.matName = mat;
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < count; i++) { const { p, rot } = place(i); q.setFromRotationMatrix(rot); M.compose(p, q, s); im.setMatrixAt(i, M); }
  im.instanceMatrix.needsUpdate = true;
  B.mesh(geo, mat);              // the builder owns (and disposes) the geometry
  return im;
}
// the rotation of a frame: local x to A, y to T, z to N (always proper)
const basis = f => new THREE.Matrix4().makeBasis(f.A, f.T, f.N);

export function addStraps(B, part, o) {
  const { kind, W, yTop, zc, outline } = o;
  const fit = W - 2 * LUG_GAP;                 // the width between the lugs
  const bar = BAR - START;                     // arc length at the spring bar
  const end = (m, sy) => { m.userData.strapEnd = sy; return m; };
  for (const sy of [1, -1]) {
    const curve = curveFor(sy, yTop, zc, 25, sy === 1 ? 1.62 : 1.9), L = curve.getLength();
    const at = s => frame(curve, s / L, sy);
    // put a mesh at arc length s, lifted by h along the outer normal
    const seat = (mesh, s, h = 0, x = 0) => { const f = at(s); mesh.position.copy(f.P).addScaledVector(f.N, h).addScaledVector(f.A, x); mesh.quaternion.setFromRotationMatrix(basis(f)); B.add(part, mesh); return mesh; };
    if (kind === 'leather') {
      const tail = sy === -1, u = s => (s - bar) / (L - bar);
      const tip = s => tail ? Math.max(0, (u(s) - 0.9) / 0.1) : 0;
      const w = s => fit * (1 - 0.18 * u(s)) * (1 - 0.55 * tip(s) ** 2), th = s => 3.1 - 0.7 * u(s);
      const pad = s => 0.35 * Math.min(1, Math.max(0, (s - bar) / 6));
      B.add(part, end(B.mesh(bandGeometry(curve, sy, bar, L, w, th, pad), 'leather'), sy));
      // edge stitching on the outer face, both sides, every 1.3 mm
      const stitch = new THREE.CapsuleGeometry(0.16, 0.65, 3, 6);   // its axis is local y, along T
      const from = bar + 2.5, n = Math.floor((L - from - 1) / 1.3);
      B.add(part, instances(B, stitch, 'thread', n * 2, i => {
        const s = from + (Math.floor(i / 2) + 0.5) * 1.3, f = at(s), x = (i % 2 ? 1 : -1) * (w(s) / 2 - 1.1);
        const y = section(Math.PI / 2, 1, th(s), 0)[1] * (1 + pad(s) * (1 - Math.pow(2 * x / w(s), 2))) + 0.02;
        return { p: f.P.clone().addScaledVector(f.A, x).addScaledVector(f.N, y), rot: basis(f) };
      }));
      if (tail) {                                    // holes in the tail
        const hole = new THREE.CylinderGeometry(0.85, 0.85, 0.08, 20);
        B.add(part, instances(B, hole, 'slot', 6, i => {
          const s = bar + (L - bar) * (0.5 + i * 0.07), f = at(s);
          return { p: f.P.clone().addScaledVector(f.N, th(s) / 2 * (1 + pad(s)) + 0.01), rot: new THREE.Matrix4().makeBasis(f.A, f.N, f.T.clone().negate()) };
        }));
      } else {                                       // two keepers and the buckle
        for (const k of [0.7, 0.84]) { const s = bar + (L - bar) * k; seat(B.mesh(keeperGeometry(w(s), th(s), pad(s), 3.2), 'leather'), s); }
        const bw = w(L) + 2.4, bd = 9, f = at(L);
        const path = new THREE.CatmullRomCurve3([[-bw / 2, 0], [bw / 2, 0], [bw / 2 + 0.6, bd * 0.6], [bw / 2 - 0.4, bd], [-bw / 2 + 0.4, bd], [-bw / 2 - 0.6, bd * 0.6]].map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'centripetal');
        seat(B.mesh(new THREE.TubeGeometry(path, 80, 0.75, 12, true), 'polished'), L);
        const pin = B.mesh(new RoundedBoxGeometry(1.0, bd + 0.9, 0.7, 2, 0.3), 'polished');
        seat(pin, L).position.addScaledVector(f.T, bd / 2 - 0.05).addScaledVector(f.N, 1.1);
      }
    } else if (kind === 'bracelet') {
      const len = 5.2, gap = 0.25, midW = W * 0.36, outW = (fit - midW) / 2 - gap, side = midW / 2 + gap + outW / 2;
      const s0 = 4.2 - START + 0.15;           // the end links stop 4.2 past yTop
      const claspLen = sy === -1 ? 14 : 6, n = Math.floor((L - claspLen - s0 - len / 2) / len);
      for (const [x0, x1, far, mat] of [[-fit / 2, -midW / 2 - gap, 4.2, 'satin'], [midW / 2 + gap, fit / 2, 4.2, 'satin'], [-midW / 2, midW / 2, 4.2 + len / 2, 'polished']])
        B.add(part, end(endLink(B, outline, sy, x0, x1, yTop + far, zc, mat === 'satin' ? 2.4 : 2.7, mat), sy));
      const outer = new RoundedBoxGeometry(outW, len - 0.3, 2.4, 3, 0.55), centre = new RoundedBoxGeometry(midW, len - 0.3, 2.7, 3, 0.7);
      const link = (s, x) => { const f = at(s); return { p: f.P.clone().addScaledVector(f.A, x), rot: basis(f) }; };
      B.add(part, instances(B, outer, 'satin', n * 2, i => link(s0 + ((i >> 1) + 0.5) * len, i & 1 ? side : -side)));
      B.add(part, instances(B, centre, 'polished', n, i => link(s0 + (i + 1) * len, 0)));
      // joint pins across all three rows, one at each half pitch
      const pinG = new THREE.CylinderGeometry(0.45, 0.45, fit - 0.3, 10).rotateZ(Math.PI / 2);
      B.add(part, instances(B, pinG, 'steel', 2 * n, i => link(s0 + (i + 1) * len / 2, 0)));
      const last = s0 + n * len + len / 2;     // the end of the last centre link
      if (sy === -1) {
        // a folding clasp: a curved cover, the blade under it, two buttons
        const c0 = last + 1.5, c1 = last + 13.5;
        B.add(part, B.mesh(bandGeometry(curve, sy, c0, c1, () => W + 0.3, () => 2.9, () => 0.12, 24), 'polished'));
                seat(B.mesh(new RoundedBoxGeometry(W * 0.62, 9, 0.7, 2, 0.3), 'satin'), (c0 + c1) / 2, 1.8);
        for (const x of [-1, 1]) seat(B.mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.2, 20).rotateZ(Math.PI / 2), 'polished'), (c0 + c1) / 2, 0, x * (W / 2 + 0.6));
      } else {
        // the end that the clasp takes: a tongue with a catch bar
        seat(B.mesh(new RoundedBoxGeometry(W * 0.6, 5, 1.4, 2, 0.5), 'satin'), last + 2.2);
        seat(B.mesh(new THREE.CylinderGeometry(0.8, 0.8, W * 0.8, 16).rotateZ(Math.PI / 2), 'polished'), last + 4.6);
      }
    } else {
      B.add(part, end(B.mesh(bandGeometry(curve, sy, bar, L, () => fit, () => 1.7, () => 0.05, 120, 24), 'mesh'), sy));
      if (sy === 1) seat(B.mesh(new RoundedBoxGeometry(W + 0.6, 10, 2.6, 3, 0.7), 'polished'), L - 4);
    }
  }
}
