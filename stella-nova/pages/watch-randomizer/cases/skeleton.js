// ============================================================================
//  TIMEPIECE RANDOMIZER  ·  cases/skeleton.js — skeleton clocks under a dome
// ────────────────────────────────────────────────────────────────────────────
//  build(B, spec, cal, dims, zF, zB) adds the case parts to the movement's
//  builder and returns { PARTS, toggles, pose(p, S, dt, now), has }. zF is
//  the dial face plane, zB the back of the movement (movement frame: mm, y
//  to 12, z out of the back, the dial faces -z; seen from the dial +x is 9).
//
//  Two pierced brass frames (front, behind the chapter ring; back, behind
//  the movement) joined by four turned pillars. The frame outline is a
//  gothic arch, a lancet, or a round-topped scroll; its piercings are
//  circles and teardrops placed from spec.case.pattern, mirrored about the
//  centre line, each kept clear of the edge, the centre opening, the
//  pillars and each other. A chapter ring replaces the dial, so the motion
//  works and the plate show through. A turned oval base and a glass dome.
//
//  GREP MAP
//    function frameOutline ..... the arch silhouette
//    function piercings ........ the hole layout (seeded, symmetric)
//    function build ............ frames, pillars, chapter ring, base, dome
// ============================================================================
import * as THREE from 'three';
import * as G from '../../watch-movement/geom.js';
import { circ, hole } from '../../watch-movement/kit.js';
import { dialRadius } from './common.js';
import { sweep, turned } from './parts.js';
import { layout } from '../types/skeleton.js';
const { TAU } = G;

// the silhouette: straight sides from yb up to y = 0, then the arch
function frameOutline(kind, Lt) {
  const W = kind === 'lancet' ? Lt.Wf * 0.86 : Lt.Wf, yb = Lt.yb, pts = [[-W / 2, yb], [W / 2, yb]];
  if (kind === 'scroll') {
    for (let i = 0; i <= 64; i++) { const a = Math.PI * i / 64; pts.push([W / 2 * Math.cos(a), W / 2 * Math.sin(a) * 1.08]); }
  } else {
    const rho = kind === 'lancet' ? W * 1.15 : W * 0.9, cx = rho - W / 2, top = Math.sqrt(rho * rho - cx * cx);
    const aR = Math.atan2(top, cx);                  // right arch: centred at (-cx, 0), from angle 0 up to the apex
    for (let i = 0; i <= 40; i++) { const a = aR * i / 40; pts.push([-cx + rho * Math.cos(a), rho * Math.sin(a)]); }
    for (let i = 39; i >= 0; i--) { const a = aR * i / 40; pts.push([cx - rho * Math.cos(a), rho * Math.sin(a)]); }
  }
  return pts;
}
const teardrop = (c, ang, w, len) => {
  const out = [];
  for (let i = 0; i <= 16; i++) { const a = ang + Math.PI / 2 + Math.PI * i / 16; out.push([c[0] + w / 2 * Math.cos(a), c[1] + w / 2 * Math.sin(a)]); }
  out.push([c[0] + len * Math.cos(ang), c[1] + len * Math.sin(ang)]);
  return out;
};
function segDist(p, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / (ab[0] ** 2 + ab[1] ** 2 || 1)));
  return Math.hypot(p[0] - a[0] - t * ab[0], p[1] - a[1] - t * ab[1]);
}
const edgeDist = (p, poly) => { let d = Infinity; for (let i = 0; i < poly.length; i++) d = Math.min(d, segDist(p, poly[i], poly[(i + 1) % poly.length])); return d; };

// circles and teardrops, seeded, mirrored about x = 0
function piercings(outline, Lt, hc, keep, seed) {
  let s = (seed >>> 0) || 1;
  const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x6d2b79f5 >>> 0) / 4294967296);
  const step = Lt.Wf / 8.5, m = step * 0.16, placed = [...keep], holes = [];
  const fits = (pts, c, br) => pts.every(p => G.inPoly(p, outline) && edgeDist(p, outline) > m) &&
    Math.hypot(c[0], c[1]) - br > hc + m && placed.every(q => Math.hypot(q[0] - c[0], q[1] - c[1]) > q[2] + br + m);
  for (let y = Lt.yb + step * 0.7; y < Lt.archTop + step; y += step * 0.82) {
    for (let x = 0; x < Lt.Wf / 2; x += step * 0.9) {
      const c = [x + (rnd() - 0.5) * step * 0.3, y + (rnd() - 0.5) * step * 0.3];
      const onAxis = c[0] < step * 0.4;
      if (onAxis) c[0] = 0;
      const tear = !onAxis && rnd() < 0.55, r = step * (0.18 + rnd() * 0.14);
      let shape, br;
      if (tear) { const ang = Math.atan2(c[1], c[0]) + (rnd() - 0.5) * 1.2, len = step * (0.55 + rnd() * 0.25), w = step * 0.36; shape = teardrop(c, ang, w, len); br = len; }
      else { shape = circ(r, 28, c); br = r; }
      if (!fits(shape, c, br)) continue;
      if (!onAxis && shape.some(p => p[0] < m / 2)) continue;    // it would cross its own mirror image
      placed.push([c[0], c[1], br]); holes.push(shape.slice().reverse());
      if (!onAxis) { placed.push([-c[0], c[1], br]); holes.push(shape.map(([px, py]) => [-px, py])); }
    }
  }
  return holes;
}
// sweep a closed [d, z] bead round an outline or radius
const bead = (B, outline, prof, mat = 'polished') => sweep(B, outline, prof.map(([d, z]) => ({ d, z, mat })), { seg: 180 });

export function build(B, spec, cal, dims, zF, zB) {
  const c = spec.case, own = dialRadius(cal), pend = cal.pendulum || null, Lt = layout(spec, own, pend);
  const { dialR, yb, rx } = Lt, baseMat = c.base.endsWith('marble') ? 'paint' : 'wood';
  const tF = Math.max(1.4, own * 0.06), zFf = zF + 1.5, zBf = Math.max(zB + 2, pend ? pend.pivot[2] + 6 : -1e9);
  const zc = (zF + zBf + tF) / 2, rz = (zBf + tF - zF) / 2 + Math.max(10, own * 0.4);
  const k = v => v * Lt.Wf / 9;
  B.layer('caseFront', -k(0.3)); B.layer('caseMid', 0); B.layer('caseBack', k(0.3)); B.layer('dome', -k(0.6));
  B.root.position.y = -(Lt.top + Lt.bottom) / 2;

  // ── frames ──
  const outline = frameOutline(c.frame, Lt), hc = own + 3;
  const pil = [[hc + Lt.Wf * 0.08, hc * 0.25], [-(hc + Lt.Wf * 0.08), hc * 0.25], [Lt.Wf * 0.36, yb + Lt.Wf * 0.12], [-Lt.Wf * 0.36, yb + Lt.Wf * 0.12]]
    .map(([x, y]) => [Math.sign(x) * Math.min(Math.abs(x), (c.frame === 'lancet' ? Lt.Wf * 0.86 : Lt.Wf) / 2 - 6), y]);
  const holes = [hole(hc, 128), ...piercings(outline, Lt, hc, pil.map(([x, y]) => [x, y, 5]), c.pattern)];
  const front = B.part('frameFront', 'caseFront', [0, 0], { label: 'Front frame', labelAt: [Lt.Wf * 0.35, Lt.archTop * 0.6], labelZ: zFf, info: 'frames' });
  const back = B.part('frameBack', 'caseBack', [0, 0], { label: 'Back frame', labelAt: [-Lt.Wf * 0.35, Lt.archTop * 0.6], labelZ: zBf, info: 'frames' });
  // flat plates with raised beads round the edge and the centre
  // opening (an extrude bevel folds round so many piercings)
  const bw = Lt.Wf / 8.5 * 0.13;
  for (const [part, z0, face, n] of [[front, zFf, zFf, -1], [back, zBf, zBf + tF, 1]]) {
    const zr = face - n * 0.2, zt = face + n * 0.55;
    B.add(part, B.slab(outline, holes, z0, z0 + tF, 'polished', 0),
      ...bead(B, outline, [[-bw, zr], [-bw * 0.7, zt], [-bw * 0.3, zt], [-0.04, zr]]),
      ...bead(B, hc, [[0.04, zr], [bw * 0.3, zt], [bw * 0.7, zt], [bw, zr]]));
  }
  // ── pillars, front to back ──
  const pp = B.part('pillars', 'caseMid', [0, 0], { label: 'Pillars', labelAt: pil[2], labelZ: zc });
  const len = zBf - (zFf + tF), pr = Math.max(1.6, own * 0.07);
  const L2 = len + 0.3;
  const baluster = [[0, 0], [1.5, 0], [1.5, 0.05], [1.15, 0.065], [1.35, 0.09], [0.8, 0.13], [0.9, 0.2], [1.3, 0.34], [1.05, 0.44], [0.8, 0.47], [1.2, 0.5], [0.8, 0.53], [1.05, 0.56], [1.3, 0.66], [0.9, 0.8], [0.8, 0.87], [1.35, 0.91], [1.15, 0.935], [1.5, 0.95], [1.5, 1], [0, 1]].map(([r, h]) => [r * pr, h * L2]);
  for (const [x, y] of pil) {
    const m = turned(B, baluster, 'polished', x, y, zFf + tF - 0.15); m.rotation.x = Math.PI / 2;
    B.add(pp, m);
    for (const [z, n] of [[zFf, -1], [zBf + tF, 1]]) {                    // hex nut and a domed pin end
      const nut = turned(B, [[0, 0], [pr * 1.6, 0], [pr * 1.6, 0.7], [pr * 1.35, 1], [0, 1]], 'polished', x, y, z - n * 0.1, 6);
      const tip = turned(B, [[0, 0], [pr * 0.7, 0], [pr * 0.55, 0.5], [pr * 0.25, 0.8], [0, 0.9]], 'steel', x, y, z + n * 0.8, 24);
      nut.rotation.x = tip.rotation.x = n * Math.PI / 2;
      B.add(pp, nut, tip);
    }
  }
  // ── chapter ring ──
  const dial = B.part('dial', 'caseMid', [0, 0], { label: 'Chapter ring', labelAt: [0, -dialR * 0.9], labelZ: zF });
  const ringIn = own + 1.5, dh = [hole(ringIn, 160)];
  B.add(dial, B.slab(circ(dialR + 0.5, 180), dh, zF + 0.3, zF + 1.2, 'polished', 0), B.dialFace(dialR, zF, dh, dims.paint),
    ...bead(B, dialR, [[0.1, zF + 0.6], [0.5, zF - 0.6], [1.2, zF - 0.7], [1.6, zF + 0.6]]),
    ...bead(B, ringIn, [[-1.2, zF + 0.6], [-0.8, zF - 0.4], [-0.2, zF - 0.4], [0.15, zF + 0.6]]));
  // ── base and feet ──
  const base = B.part('base', 'caseMid', [0, 0], { label: 'Base', labelAt: [rx, yb - Lt.baseH / 2], labelZ: zc });
  const bh = Lt.baseH, br = rx + 6;
  const ogee = [[0, 0], [br + 3, 0], [br + 4.5, bh * 0.05], [br + 4.5, bh * 0.16], [br + 3.4, bh * 0.2], [br + 1.6, bh * 0.24], [br + 0.6, bh * 0.34], [br + 0.6, bh * 0.56], [br + 1.6, bh * 0.66], [br + 1, bh * 0.72], [br - 0.4, bh * 0.76], [br - 0.4, bh * 0.9], [br - 1.4, bh * 0.96], [br - 3, bh], [0, bh]];
  const bm = turned(B, ogee, baseMat, 0, yb - bh, zc, 128);
  bm.scale.z = (rz + 8) / br;
  const fillet = turned(B, [[br + 0.3, 0], [br + 1.2, 0], [br + 1.5, bh * 0.04], [br + 1.2, bh * 0.08], [br + 0.3, bh * 0.08]], 'polished', 0, yb - bh * 0.6, zc, 128);
  fillet.scale.z = (rz + 8) / br;
  const pad = turned(B, [[0, 0], [br - 4, 0], [br - 4.4, 0.6], [0, 0.6]], 'black', 0, yb - 0.3, zc, 128);    // velvet
  pad.scale.z = (rz + 5.5) / br;
  B.add(base, bm, fillet, pad);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2;
    B.add(base, turned(B, [[0, 0], [2.4, 0], [4.2, 1.2], [4.6, 2.4], [3.6, 3.6], [2.4, 4], [3.4, 4.6], [3.4, 5.2], [0, 5.2]], 'polished', Math.cos(a) * (br - 3), yb - bh - 5.2, zc + Math.sin(a) * (rz + 4), 32));
  }
  const rim = turned(B, [[br - 3.5, 0], [br - 1.6, 0], [br - 1.6, 1.6], [br - 2.1, 2.2], [br - 3, 2.2], [br - 3.5, 1.6], [br - 3.5, 0]], 'polished', 0, yb - 0.2, zc, 128);
  rim.scale.z = (rz + 6) / br;
  B.add(base, rim);
  // ── the glass dome ──
  const dm = B.part('dome', 'dome', [0, 0], { label: 'Glass dome', labelAt: [-rx, Lt.archTop * 0.4], labelZ: zc - rz });
  const H = Lt.top - 2 - yb, hc0 = Math.max(H - rx * 0.85, H * 0.4), prof = [[rx, 0], [rx, hc0]];
  for (let i = 1; i <= 24; i++) { const a = i / 24 * Math.PI / 2; prof.push([rx * Math.cos(a), hc0 + (H - hc0) * Math.sin(a)]); }
  const dg = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(Math.max(0.01, r), h)), 128);
  const dmesh = B.mesh(dg, 'glass'); dmesh.position.set(0, yb + 1.8, zc); dmesh.scale.z = rz / rx; dmesh.userData.noShadow = true;
  const knob = turned(B, [[0, 0], [rx * 0.07, 0], [rx * 0.035, rx * 0.03], [rx * 0.08, rx * 0.09], [rx * 0.06, rx * 0.13], [0, rx * 0.14]], 'glass', 0, yb + 1.8 + H - 0.3, zc, 48);
  knob.userData.noShadow = true;
  B.add(dm, dmesh, knob);

  const PARTS = {
    frames: { name: c.frame === 'gothic' ? 'Gothic frames' : c.frame === 'lancet' ? 'Lancet frames' : 'Scroll frames', group: 'Case',
      role: 'Two brass plates sawn and filed into open scrollwork, so almost nothing hides the wheels. Skeleton clocks were made to show a fine train, and stood under glass to keep the dust off.',
      specs: [['Metal', c.metal], ['Height', `${(Lt.archTop - yb).toFixed(0)} mm`], ['Piercings', String(holes.length - 1)]] },
    pillars: { name: 'Pillars', group: 'Case', role: 'Four turned pillars hold the two frames apart, pinned with nuts.', specs: [['Count', '4']] },
    dial: { name: 'Chapter ring', group: 'Display', role: 'A ring of hours in place of a dial, so the motion works and the plates show through the middle.', specs: [['Diameter', `${(dialR * 2).toFixed(0)} mm`], ['Numerals', spec.face.numerals]] },
    base: { name: 'Base', group: 'Case', role: 'A moulded oval base on four turned feet, with a velvet top and a brass ring for the dome.', specs: [['Material', c.base]] },
    dome: { name: 'Glass dome', group: 'Case', role: 'A blown glass shade over the whole clock.', specs: [['Height', `${H.toFixed(0)} mm`]] },
  };
  return { PARTS, toggles: ['frameFront', 'frameBack', 'pillars', 'base', 'dome'], pose() {}, has: {} };
}
