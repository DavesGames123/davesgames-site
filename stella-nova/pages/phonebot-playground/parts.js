// ============================================================================
//  PHONEBOT PLAYGROUND  ·  parts.js — the visible robot as data and geometry
// ----------------------------------------------------------------------------
//  Pure logic: no DOM, no three, no wasm. The physics model (model.js) stays as
//  it is. This file lists the parts that are DRAWN on each body: shells,
//  servos, horns, screws, leg plates, rubber soles and the phone. Each part is
//  one slab: a rounded rectangle (w by h, corner radius r) with a thickness 2t
//  along an axis and a rounded edge (bevel). A cylinder is a slab with
//  w = h = r. All numbers are metres in the frame of the body (x forward,
//  y left, z up). tests.mjs keeps every part near the physics geoms of its
//  body and keeps the soles on the physics sole.
//
//  GREP MAP
//    export function buildParts ..... the part list [{ body, mat, axis, ... }]
//    export function slabGeometry ... part -> { position, normal, uv } arrays
//    export function partBounds ..... axis aligned box of a part
//    export function ringSpecs ...... where the 13 servo load rings sit
// ============================================================================
import { JOINTS } from './model.js';

// in-plane axes (a, b) for a slab normal axis c: a cyclic order keeps winding
const PERM = { x: [1, 2, 0], y: [2, 0, 1], z: [0, 1, 2] };

export function buildParts() {
  const out = [];
  // w, h: half sizes along the in-plane axes (x: y,z  y: z,x  z: x,y)
  const slab = (body, mat, axis, p, w, h, t, r = 0.003, bevel = 0.0015, tag = '') =>
    out.push({ body, mat, axis, p, w, h, t, r: Math.min(r, w, h), bevel: Math.min(bevel, r, w, h, t), tag });
  const cyl = (body, mat, axis, p, r, t, bevel = 0.0008, tag = '') => slab(body, mat, axis, p, r, r, t, r, bevel, tag);
  const screw = (body, axis, p) => {
    cyl(body, 'steel', axis, p, 0.0022, 0.0011, 0.0006, 'screw');
    const k = PERM[axis][2], q = p.slice(); q[k] += (p[k] < 0 ? -1 : 1) * 0.0009;
    cyl(body, 'dark', axis, q, 0.0009, 0.0004, 0.0002, 'socket');
  };
  // a servo horn: an aluminium disc with a hub and four screws, facing `side`
  const horn = (body, axis, p, side, r) => {
    const [a, b, k] = PERM[axis];
    cyl(body, 'alu', axis, p, r, 0.0018, 0.001, 'horn');
    const hub = p.slice(); hub[k] += side * 0.0018; cyl(body, 'steel', axis, hub, r * 0.3, 0.001, 0.0006);
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = p.slice(); q[a] += i * r * 0.64; q[b] += j * r * 0.64; q[k] += side * 0.0016;
      screw(body, axis, q);
    }
  };

  // ---- torso: electronics shell and the phone --------------------------------------------
  slab('torso', 'shell', 'x', [-0.003, 0, 0.041], 0.05, 0.034, 0.027, 0.016, 0.009);
  for (const z of [0.028, 0.039, 0.05, 0.061]) slab('torso', 'dark', 'x', [-0.0302, 0, z], 0.026, 0.0022, 0.0008, 0.002, 0.0004);
  for (const s of [-1, 1]) {
    slab('torso', 'accent', 'y', [-0.005, s * 0.0505, 0.041], 0.006, 0.02, 0.0012, 0.005, 0.0008);
    for (const z of [0.016, 0.066]) screw('torso', 'y', [0.012, s * 0.0502, z]);
    slab('torso', 'alu', 'x', [0.0305, s * 0.022, 0.027], 0.006, 0.006, 0.0075, 0.002, 0.001);   // phone cradle
  }
  slab('torso', 'led', 'x', [-0.0305, 0.034, 0.066], 0.004, 0.0016, 0.0008, 0.0016, 0.0004);
  cyl('torso', 'alu', 'z', [0, 0, 0.004], 0.026, 0.0045, 0.0015);
  // phone: frame, camera island on the back, bezel, live screen, cover glass
  slab('torso', 'frame', 'x', [0.0298, 0, 0.1], 0.038, 0.07, 0.0052, 0.011, 0.0022, 'phone');
  slab('torso', 'dark', 'x', [0.0238, 0.018, 0.146], 0.012, 0.019, 0.0012, 0.006, 0.001);
  for (const z of [0.137, 0.155]) { cyl('torso', 'steel', 'x', [0.0222, 0.018, z], 0.0062, 0.0008); cyl('torso', 'lens', 'x', [0.0214, 0.018, z], 0.0044, 0.0006); }
  slab('torso', 'bezel', 'x', [0.0354, 0, 0.1], 0.0362, 0.068, 0.0006, 0.0095, 0.0004);
  slab('torso', 'screen', 'x', [0.0362, 0, 0.1], 0.034, 0.064, 0.0003, 0.0075, 0.0001, 'screen');
  slab('torso', 'glass', 'x', [0.037, 0, 0.1], 0.0362, 0.068, 0.0004, 0.0095, 0.0004);
  cyl('torso', 'lens', 'x', [0.0373, 0, 0.1602], 0.0019, 0.0003, 0.0001);
  for (const s of [-1, 1]) slab('torso', 'steel', 'y', [0.03, s * 0.0388, 0.118], 0.012, 0.0018, 0.0006, 0.0015, 0.0004);   // side keys

  // ---- pelvis ----------------------------------------------------------------------------
  slab('pelvis', 'graphite', 'x', [0, 0, 0], 0.053, 0.017, 0.027, 0.009, 0.006);
  slab('pelvis', 'alu', 'z', [0, 0, 0.0182], 0.024, 0.042, 0.002, 0.006, 0.001);
  slab('pelvis', 'accent', 'x', [0.028, 0, 0], 0.022, 0.006, 0.0015, 0.004, 0.001);
  for (const s of [-1, 1]) {
    screw('pelvis', 'x', [0.028, s * 0.04, 0.006]); screw('pelvis', 'x', [0.028, s * 0.04, -0.006]);
    cyl('pelvis', 'alu', 'z', [0, s * 0.045, -0.013], 0.017, 0.005, 0.0012);
  }

  for (const s of ['l', 'r']) {
    const sg = s === 'l' ? 1 : -1, b = n => `${s}_${n}`;
    // hip yaw servo
    slab(b('hip_yaw'), 'servo', 'z', [-0.002, 0, 0], 0.02, 0.019, 0.012, 0.005, 0.0025);
    slab(b('hip_yaw'), 'alu', 'x', [0.019, 0, -0.002], 0.015, 0.007, 0.0015, 0.003, 0.0008);
    screw(b('hip_yaw'), 'x', [0.0208, 0.009, -0.002]); screw(b('hip_yaw'), 'x', [0.0208, -0.009, -0.002]);
    // hip roll servo, axis x
    slab(b('hip_roll'), 'servo', 'x', [-0.001, 0, 0], 0.0165, 0.017, 0.02, 0.004, 0.0025);
    horn(b('hip_roll'), 'x', [0.0208, 0, 0], 1, 0.0125);
    horn(b('hip_roll'), 'x', [-0.0222, 0, 0], -1, 0.0105);
    // thigh: two side plates on the hip pitch and knee horns, braces, a core tube
    for (const y of [1, -1]) {
      slab(b('thigh'), 'anod', 'y', [0, y * 0.0192, -0.058], 0.07, 0.0115, 0.0022, 0.0115, 0.0016, 'plate');
      horn(b('thigh'), 'y', [0, y * 0.022, 0], y, 0.012);
      for (const z of [-0.043, -0.07]) cyl(b('thigh'), 'dark', 'y', [0, y * 0.0213, z], 0.0062, 0.0004, 0.0002);
      screw(b('thigh'), 'y', [0, y * 0.022, -0.112]);
    }
    for (const z of [-0.035, -0.085]) slab(b('thigh'), 'alu', 'z', [-0.004, 0, z], 0.0065, 0.018, 0.003, 0.002, 0.001);
    cyl(b('thigh'), 'carbon', 'z', [0.001, 0, -0.06], 0.0072, 0.046, 0.001);
    cyl(b('thigh'), 'cable', 'z', [-0.0128, sg * 0.008, -0.058], 0.0022, 0.048, 0.001);
    // shank: knee servo, narrower plates, a shin shell
    slab(b('shank'), 'servo', 'y', [0, 0, -0.006], 0.018, 0.0145, 0.0155, 0.004, 0.0025);
    for (const y of [1, -1]) {
      horn(b('shank'), 'y', [0, y * 0.0172, 0], y, 0.0105);
      slab(b('shank'), 'anod', 'y', [0, y * 0.0165, -0.068], 0.056, 0.0085, 0.002, 0.0085, 0.0015, 'plate');
      screw(b('shank'), 'y', [0, y * 0.019, -0.11]);
    }
    cyl(b('shank'), 'carbon', 'z', [-0.002, 0, -0.07], 0.0065, 0.044, 0.001);
    slab(b('shank'), 'shell', 'x', [0.0115, 0, -0.066], 0.0135, 0.034, 0.004, 0.009, 0.0035);
    slab(b('shank'), 'accent', 'x', [0.0158, 0, -0.066], 0.0028, 0.022, 0.0008, 0.0028, 0.0006);
    cyl(b('shank'), 'cable', 'z', [-0.0122, sg * -0.006, -0.064], 0.002, 0.044, 0.001);
    // ankle pitch servo
    slab(b('ankle'), 'servo', 'y', [0, 0, 0], 0.012, 0.018, 0.015, 0.004, 0.0025);
    for (const y of [1, -1]) horn(b('ankle'), 'y', [0, y * 0.0168, 0], y, 0.01);
    // foot: ankle roll servo, bracket, aluminium plate, rubber sole with tread
    slab(b('foot'), 'servo', 'x', [0, 0, -0.008], 0.0135, 0.0095, 0.0165, 0.003, 0.0018);
    horn(b('foot'), 'x', [0.0176, 0, -0.006], 1, 0.008);
    for (const y of [1, -1]) slab(b('foot'), 'alu', 'y', [-0.001, y * 0.0155, -0.013], 0.006, 0.014, 0.0015, 0.003, 0.0008);
    slab(b('foot'), 'alu', 'z', [0.01, 0, -0.0208], 0.057, 0.0325, 0.0024, 0.019, 0.0018);
    slab(b('foot'), 'rubber', 'z', [0.01, 0, -0.0264], 0.06, 0.035, 0.0036, 0.023, 0.003, 'sole');
    slab(b('foot'), 'accent', 'z', [0.052, 0, -0.0178], 0.008, 0.017, 0.0012, 0.006, 0.001);
    for (const x of [-0.033, 0.038]) for (const y of [1, -1]) screw(b('foot'), 'z', [x, y * 0.022, -0.0182]);
  }
  return out;
}

// ---- geometry ------------------------------------------------------------------------------
// outline of the rounded rectangle, counter-clockwise: corner centre + unit normal
function outline(w, h, r, seg) {
  const pts = [], cs = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  cs.forEach(([sx, sy], q) => {
    for (let i = 0; i <= seg; i++) {
      const a = (q + i / seg) * Math.PI / 2;
      pts.push([sx * (w - r), sy * (h - r), Math.cos(a), Math.sin(a)]);
    }
  });
  return pts;
}
export function slabGeometry(part, { seg = 0, bseg = 3 } = {}) {
  const { w, h, t, r, bevel, p } = part;
  const n = seg || (r > 0.012 ? 9 : r > 0.004 ? 5 : 3), O = outline(w, h, r, n), [A, B, C] = PERM[part.axis];
  const pos = [], nor = [], uv = [];
  const vert = (a, b, c, na, nb, nc) => {
    const P = [0, 0, 0], N = [0, 0, 0];
    P[A] = a + p[A]; P[B] = b + p[B]; P[C] = c + p[C]; N[A] = na; N[B] = nb; N[C] = nc;
    pos.push(...P); nor.push(...N); uv.push((a + w) / (2 * w), (b + h) / (2 * h));
  };
  // rings from the back cap (-t) to the front cap (+t)
  const rings = [];
  for (const side of [-1, 1]) for (let k = 0; k <= bseg; k++) {
    const th = (side < 0 ? 1 - k / bseg : k / bseg) * Math.PI / 2;
    rings.push({ inset: bevel * (1 - Math.cos(th)), c: side * (t - bevel + bevel * Math.sin(th)), nr: Math.cos(th), nc: side * Math.sin(th) });
  }
  const at = (ring, [cx, cy, nx, ny]) => vert(cx + nx * (r - ring.inset), cy + ny * (r - ring.inset), ring.c, nx * ring.nr, ny * ring.nr, ring.nc);
  const L = O.length;
  for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < L; i++) {
    const u = O[i], v = O[(i + 1) % L], lo = rings[j], hi = rings[j + 1];
    at(lo, u); at(lo, v); at(hi, v); at(lo, u); at(hi, v); at(hi, u);
  }
  // flat caps: a fan about the centre
  for (const [ring, side] of [[rings[rings.length - 1], 1], [rings[0], -1]]) {
    const q = i => { const [cx, cy, nx, ny] = O[i % L]; return [cx + nx * (r - ring.inset), cy + ny * (r - ring.inset)]; };
    for (let i = 0; i < L; i++) {
      const u = q(side > 0 ? i : i + 1), v = q(side > 0 ? i + 1 : i);
      vert(0, 0, ring.c, 0, 0, side); vert(u[0], u[1], ring.c, 0, 0, side); vert(v[0], v[1], ring.c, 0, 0, side);
    }
  }
  return { position: pos, normal: nor, uv };
}
export function partBounds(part) {
  const [A, B, C] = PERM[part.axis], half = [0, 0, 0];
  half[A] = part.w; half[B] = part.h; half[C] = part.t;
  return { min: part.p.map((v, i) => v - half[i]), max: part.p.map((v, i) => v + half[i]) };
}

// one ring per joint: on the output face of its servo, on the moving body
export function ringSpecs() {
  return JOINTS.map((j, i) => {
    const sg = j.side === 'r' ? -1 : 1, s = j.side;
    const T = {
      yaw: ['torso', 'z', [0, 0, 0.0095], 0.022],
      hip_yaw: [`${s}_hip_yaw`, 'z', [-0.002, 0, -0.0125], 0.0175],
      hip_roll: [`${s}_hip_roll`, 'x', [0.0235, 0, 0], 0.0138],
      hip_pitch: [`${s}_thigh`, 'y', [0, sg * 0.0245, 0], 0.0134],
      knee: [`${s}_shank`, 'y', [0, sg * 0.0196, 0], 0.012],
      ankle_pitch: [`${s}_ankle`, 'y', [0, sg * 0.0192, 0], 0.0114],
      ankle_roll: [`${s}_foot`, 'x', [0.02, 0, -0.006], 0.0092],
    }[j.kind];
    return { joint: i, body: T[0], axis: T[1], p: T[2], r: T[3] };
  });
}
