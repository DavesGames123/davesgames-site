// ============================================================================
//  TIMEPIECE RANDOMIZER  ·  cases/mantel.js — French mantel clock cases
// ────────────────────────────────────────────────────────────────────────────
//  build(B, spec, cal, dims, zF, zB) adds the case parts to the movement's
//  builder and returns { PARTS, toggles, pose(p, S, dt, now), has }. zF is
//  the dial face plane, zB the back of the movement (movement frame: mm, y
//  to 12, z out of the back, the dial faces -z; seen from the dial +x is 9).
//
//  STYLES (spec.case.style)
//    drum ....... a turned drum (tambour) on a saddle, on a stepped plinth
//    napoleon ... the "Napoleon hat": an arched case with flared shoulders,
//                 built as a shell so a pendulum can hang inside
//    portico .... the drum held high in an entablature on four columns, the
//                 pendulum swinging between them
//  A drum whose calibre's pendulum (cal.pendulum) would reach the plinth is
//  built as a portico. The back has a glazed door on a hinge (Open back).
//
//  GREP MAP
//    function moulding ........ a plan moulding round a plinth or cornice
//    function hatOutline ...... the Napoleon hat silhouette
//    function build ........... plinth, body, bezels, columns, back door
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { circ, hole } from '../../watch-movement/kit.js';
import { dialRadius } from './common.js';
import { sweep, turned as turn, dome } from './parts.js';
import { rrect } from './carriage.js';
import { layout } from '../types/mantel.js';

const bar = (B, mat, x0, x1, y0, y1, z0, z1, r = 0.8, bev = 0.35) =>
  B.slab(rrect(x1 - x0, y1 - y0, r, (x0 + x1) / 2, (y0 + y1) / 2), [], z0, z1, mat, Math.min(bev, (x1 - x0) * 0.3, (y1 - y0) * 0.3));
// a moulding in plan round a w x d rectangle, rising in y from [offset,
// height] points; the profile closes just inside the rectangle
function moulding(B, w, d, z, pts, mat) {
  const ms = sweep(B, rrect(w, d, 2.5), [...pts, [-2, pts[pts.length - 1][1]], [-2, pts[0][1]]].map(([o, h]) => ({ d: o, z: h, mat })));
  for (const m of ms) { m.geometry.rotateX(-Math.PI / 2); m.geometry.translate(0, 0, z); }
  return ms;
}
const ring = (B, pts, mat) => sweep(B, pts[0][0], pts.map(([r, z]) => ({ d: r - pts[0][0], z, mat })))[0];

// a plate with a chamfered outline and a round bore. B.slab with a bevel
// triangulates before it offsets, so long triangles fold across the bore.
// Here the flat part is triangulated after the offset, and the chamfers are
// mitred sweeps.
function plate(B, out, r, z0, z1, mat, c) {
  const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  const inset = out.map((b, i) => {
    const a = out[(i + out.length - 1) % out.length], d = out[(i + 1) % out.length];
    const m = unit(b[1] - a[1], a[0] - b[0]), n = unit(d[1] - b[1], b[0] - d[0]), k = c / Math.max(0.3, 1 + m[0] * n[0] + m[1] * n[1]);
    return [b[0] - (m[0] + n[0]) * k, b[1] - (m[1] + n[1]) * k];
  });
  const edge = e => [[e, z0], [0, z0 + c], [0, z1 - c], [e, z1]].map(([d, z]) => ({ d, z, mat }));
  return [B.slab(inset, [hole(r + c, 128)], z0, z1, mat, 0), ...sweep(B, out, edge(-c)), ...sweep(B, r, edge(c), { seg: 128 })];
}

// the Napoleon hat: a straight base band, ogee shoulders, and an arch over
// the dial of radius ra; wb the base width, yb the base line, counterclockwise
export function hatOutline(ra, wb, yb, hb) {
  const a0 = 0.32, pts = [[-wb / 2, yb], [wb / 2, yb], [wb / 2, yb + hb]];
  const s0 = [wb / 2, yb + hb], s1 = [ra * Math.cos(a0), ra * Math.sin(a0)];
  const c0 = [s0[0] - wb * 0.02, s0[1] + (s1[1] - s0[1]) * 0.55], c1 = [s1[0] + ra * 0.6, s1[1] - ra * 0.08];
  const bez = (t, a, b, c, d) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d;
  for (let i = 1; i <= 28; i++) { const t = i / 28; pts.push([bez(t, s0[0], c0[0], c1[0], s1[0]), bez(t, s0[1], c0[1], c1[1], s1[1])]); }
  for (let i = 1; i < 60; i++) { const a = a0 + (Math.PI - 2 * a0) * i / 60; pts.push([ra * Math.cos(a), ra * Math.sin(a)]); }
  for (let i = 0; i <= 28; i++) { const t = 1 - i / 28; pts.push([-bez(t, s0[0], c0[0], c1[0], s1[0]), bez(t, s0[1], c0[1], c1[1], s1[1])]); }
  return pts;
}

export function build(B, spec, cal, dims, zF, zB) {
  const c = spec.case, own = dialRadius(cal), pend = cal.pendulum || null, Lt = layout(spec, own, pend);
  const { dialR, drumR, yP, ph, pw } = Lt, style = Lt.columns && c.style === 'drum' ? 'portico' : c.style;
  const zFr = Math.min(zF - 6, Math.min(...Object.values(cal.CAL.z)) - 3), zBk = Math.max(zB + Math.max(14, drumR * 0.25), pend ? pend.pivot[2] + pend.bobR * 0.4 + 8 : -1e9), zM = (zFr + zBk) / 2;
  const body = { drum: 'polished', portico: 'polished', napoleon: c.plinth.endsWith('marble') ? 'paint' : 'wood' }[style];
  const plinthMat = c.plinth.endsWith('marble') ? 'paint' : 'wood';
  const k = v => v * drumR / 9;
  B.layer('caseFront', -k(0.3)); B.layer('caseMid', 0); B.layer('caseBack', k(0.3));
  B.root.position.y = -(Lt.top + Lt.bottom) / 2;

  // ── the plinth (all styles but the hat, which stands on its own base) ──
  const pl = B.part('plinth', 'caseMid', [0, 0], { label: 'Plinth', labelAt: [pw / 2, (style === 'napoleon' ? Lt.hatBase : yP) - ph / 2], labelZ: zM });
  const yBase = style === 'napoleon' ? Lt.hatBase : yP, pd = zBk - zFr + 18;
  // the plinth: a moulded foot, a plain die, a gilt bead and a stepped cap
  const h0 = yBase - ph;
  B.add(pl, ...moulding(B, pw - 3, pd - 3, zM, [[0, h0], [2.2, h0 + 0.6], [2.2, h0 + ph * 0.14], [0.6, h0 + ph * 0.24], [-0.6, h0 + ph * 0.28]], plinthMat),
    bar(B, plinthMat, -pw / 2 + 2, pw / 2 - 2, h0 + ph * 0.27, yBase - ph * 0.22, zM - pd / 2 + 2, zM + pd / 2 - 2, 2, 0.8),
    ...moulding(B, pw - 3, pd - 3, zM, [[-0.4, yBase - ph * 0.23], [0.8, yBase - ph * 0.2], [1, yBase - ph * 0.15], [-0.4, yBase - ph * 0.12]], 'polished'),
    ...moulding(B, pw - 8, pd - 8, zM, [[1.4, yBase - ph * 0.14], [1.4, yBase - 1.2], [0.2, yBase]], plinthMat),
    bar(B, plinthMat, -pw / 2 + 5.5, pw / 2 - 5.5, yBase - ph * 0.12, yBase - 0.05, zM - pd / 2 + 5.5, zM + pd / 2 - 5.5, 1, 0.1));
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    B.add(pl, turn(B, [[0, 0], [3, 0], [4.6, 1.4], [4.6, 2.6], [3, 3.8], [2.4, 4.4], [3.6, 5], [3.6, 5.8], [0, 5.8]], 'polished', sx * (pw / 2 - 6), h0 - 5.6, zM + sz * (pd / 2 - 6), 36));

  // ── the body ──
  const bodyPart = B.part('case', 'caseMid', [0, 0], { label: style === 'napoleon' ? 'Napoleon hat case' : 'Drum', labelAt: [-drumR, drumR * 0.4], labelZ: zM });
  if (style === 'napoleon') {
    const ra = drumR + 6, wb = drumR * 3.9, hb = drumR * 0.2, wall = Math.max(4, drumR * 0.1);
    const out = hatOutline(ra, wb, Lt.hatBase, hb);
    B.add(bodyPart, ...sweep(B, out, [[0, 4], [-wall, 4], [-wall, zBk - 4 - zFr], [0, zBk - 4 - zFr]].map(([d, z]) => ({ d, z: zFr + z, mat: body }))),
      ...plate(B, out, dialR + 1.5, zFr, zFr + 4, body, 1.2),
      ...plate(B, out, drumR - 1, zBk - 4, zBk, body, 1.2));
    // a moulded gilt band round the front edge
    B.add(bodyPart, ...sweep(B, out, [[-1.8, 0.05], [-1.4, -0.9], [-0.2, -1.3], [0.9, -0.5], [0.9, 0.6], [-1.8, 0.6]].map(([d, z]) => ({ d, z: zFr + z }))));
  } else {
    B.add(bodyPart, ring(B, [[dialR + 1, zFr + 4], [drumR - 2.5, zFr + 2], [drumR, zFr + 5], [drumR, zBk - 5], [drumR - 2.5, zBk - 2], [drumR - 4, zBk - 2], [drumR - 4, zFr + 6], [dialR + 1, zFr + 6]], 'polished'));
    // reeded bands round the drum
    for (const zz of [zFr + 8, zBk - 8]) B.add(bodyPart, ring(B, [[drumR - 0.2, zz - 1.2], [drumR + 0.9, zz - 0.6], [drumR + 0.9, zz + 0.6], [drumR - 0.2, zz + 1.2]], 'polished'));
    if (style === 'drum') {
      // a saddle under the drum, its top cut to the drum's curve
      const sw = drumR * 0.62, sad = [[-sw - 4, yP], [sw + 4, yP]];
      for (let i = 0; i <= 30; i++) { const x = sw - 2 * sw * i / 30; sad.push([x, -Math.sqrt(Math.max(0, drumR * drumR - x * x)) + 0.4]); }
      B.add(bodyPart, B.slab(sad, [], zFr + 5, zBk - 5, 'polished', 0.8));
    } else {
      // portico: an entablature over the drum on four columns
      const cx = drumR + 8, yTop = drumR + 4;
      B.add(bodyPart, bar(B, 'polished', -cx - 6, cx + 6, yTop, yTop + 5, zFr - 2, zBk + 2, 2, 0.8),
        bar(B, plinthMat, -cx - 4, cx + 4, yTop + 5, yTop + 10, zFr, zBk, 2, 0.8),
        ...moulding(B, 2 * cx + 12, zBk - zFr + 4, zM, [[-0.4, yTop - 1.5], [0.6, yTop - 1.1], [1.4, yTop], [0.8, yTop + 1], [-0.4, yTop + 1.4]], 'polished'));
      for (const sx of [-1, 1]) for (const zz of [zFr + 3, zBk - 3]) {
        const h = yTop - 1.5 - yP;
        B.add(bodyPart, turn(B, [[0, 0], [4.6, 0], [4.6, 2], [3.4, 3], [3.0, 5], [2.7, h * 0.5], [2.4, h - 5], [3.2, h - 3], [4.4, h - 1.5], [4.4, h], [0, h]], 'polished', sx * cx, yP, zz, 40));
      }
      for (const sx of [-1, 1]) for (const zz of [zFr + 3, zBk - 3]) B.add(bodyPart,        // square bases and abaci
        bar(B, 'polished', sx * cx - 5.4, sx * cx + 5.4, yP + 0.05, yP + 1.8, zz - 5.4, zz + 5.4, 1, 0.6), bar(B, 'polished', sx * cx - 5.2, sx * cx + 5.2, yTop - 3.4, yTop - 1.55, zz - 5.2, zz + 5.2, 1, 0.5));
      B.add(bodyPart, turn(B, [[0, 0], [5, 0], [5, 1.5], [2.4, 3], [2, 5], [4.2, 8], [3.6, 11], [1.4, 13], [1.8, 14.5], [0, 16]], 'polished', 0, yTop + 9.9, zM));
      // the drum hangs from the entablature on two straps
      for (const sx of [-1, 1]) B.add(bodyPart, bar(B, 'polished', sx * drumR * 0.3 - 2, sx * drumR * 0.3 + 2, drumR - 3, yTop, zM - 3, zM + 3, 0.8, 0.4));
    }
  }

  // ── the dial ──
  // (a calibre with its own face keeps it; the case paints no dial)
  if (!dims.ownFace) {
    const dial = B.part('dial', 'caseMid', [0, 0], { label: 'Dial', labelAt: [0, -dialR * 0.6], labelZ: zF });
    const dh = [hole(1.8, 24)];
    B.add(dial, B.slab(circ(dialR + 0.5, 160), dh, zF + 0.4, zF + 1.6, 'brass', 0.2), B.dialFace(dialR, zF, dh, dims.paint));
  }
  // ── front bezel and glass ──
  const bz = B.part('bezel', 'caseFront', [0, 0], { label: 'Bezel and glass', labelAt: [dialR * 0.7, -dialR * 0.7], labelZ: zFr });
  B.add(bz, ...sweep(B, dialR + 6.5, [[-7, -0.6], [-5, -2.8], [-3.8, -2.8, 'satin'], [-1.8, -2.2], [-0.2, -0.8], [0, 0.6], [-1, 2], [-7, 2]].map(([d, z, mat]) => ({ d, z: zFr + z, mat }))));
  const beads = [], nb = Math.round((dialR + 3.6) * 2 * Math.PI / 2.2);
  for (let i = 0; i < nb; i++) { const a = i / nb * Math.PI * 2, g = new THREE.SphereGeometry(0.85, 8, 6); g.translate(Math.cos(a) * (dialR + 3.6), Math.sin(a) * (dialR + 3.6), zFr - 2.55); beads.push(g); }
  B.add(bz, B.mesh(mergeGeometries(beads), 'polished')); beads.forEach(g => g.dispose());
  const cry = B.part('crystal', 'caseFront', [0, 0], {});
  B.add(cry, dome(B, dialR + 0.4, dialR * 0.14, zFr - 0.6));
  // ── back door: a glazed bezel on a hinge ──
  const bk = B.part('caseback', 'caseBack', [0, 0], { label: 'Back door', labelAt: [-drumR * 0.7, drumR * 0.7], labelZ: zBk });
  const hingeX = -(drumR - 3), doorG = new THREE.Group(); doorG.position.set(hingeX, 0, zBk); bk.root.add(doorG);
  const dR = drumR - 3.2;
  const rim = ring(B, [[dR - 3, -0.4], [dR, -0.4], [dR + 0.6, 1.0], [dR, 2.0], [dR - 3, 2.0]], 'polished', 160);
  rim.geometry.translate(-hingeX, 0, 0);
  const gB = B.slab(circ(dR - 2.6, 128), [], 0.4, 1.0, 'glass', 0.1); gB.geometry.translate(-hingeX, 0, 0); gB.userData.noShadow = true;
  B.add(bk, rim, gB); doorG.add(rim, gB);
  const hinge = B.cyl(1.0, -4, 4, 'polished', 16); hinge.rotation.x = Math.PI / 2; hinge.position.set(hingeX, 0, zBk + 0.8);
  B.add(bk, hinge);
  for (const y of [-6.2, 6.2]) { const kn = B.cyl(1.4, -1.6, 1.6, 'satin', 16); kn.rotation.x = Math.PI / 2; kn.position.set(hingeX, y, zBk + 0.8); B.add(bk, kn); }
  const pull = turn(B, [[0, 0], [1.4, 0], [0.9, 1.2], [2, 2.4], [1.6, 3.4], [0, 3.8]], 'polished', 0, 0, 0, 24);
  pull.geometry.rotateX(Math.PI / 2); pull.geometry.translate(dR - 1.4 - hingeX, 0, 2);
  B.add(bk, pull); doorG.add(pull);

  const PARTS = {
    plinth: { name: 'Plinth', group: 'Case', role: 'The base the clock stands on, with a gilt moulding and four turned feet.', specs: [['Material', c.plinth], ['Width', `${pw.toFixed(0)} mm`]] },
    case: style === 'napoleon'
      ? { name: 'Napoleon hat case', group: 'Case', role: 'A low arched case with flared shoulders, the shape of a bicorne hat. It is a shell: the movement and its pendulum sit inside, behind the dial.', specs: [['Material', c.plinth], ['Width', `${(drumR * 3.9).toFixed(0)} mm`]] }
      : style === 'portico'
        ? { name: 'Portico', group: 'Case', role: 'An entablature on four turned columns. The drum hangs from it, so a pendulum can swing freely between the columns.', specs: [['Mounts', c.mounts], ['Columns', '4']] }
        : { name: 'Drum (tambour)', group: 'Case', role: 'A turned brass drum that holds a round "Paris" movement, set in a saddle on the plinth.', specs: [['Diameter', `${(drumR * 2).toFixed(0)} mm`], ['Mounts', c.mounts]] },
    dial: { name: 'Dial', group: 'Display', role: 'An enamel dial on a brass plate, in front of the movement.', specs: [['Diameter', `${(dialR * 2).toFixed(0)} mm`], ['Base', spec.face.base.replace('-', ' ')], ['Numerals', spec.face.numerals]] },
    bezel: { name: 'Bezel and glass', group: 'Case', role: 'A cast bezel holding a convex glass; it opens to set the hands.', specs: [['Mounts', c.mounts]] },
    caseback: { name: 'Back door', group: 'Case', role: 'A glazed door on a hinge, opened to wind the clock and regulate the pendulum.', specs: [] },
  };
  PARTS.crystal = PARTS.bezel;
  if (dims.ownFace) delete PARTS.dial;
  return {
    PARTS, toggles: ['plinth', 'case', 'bezel', 'crystal', 'caseback'],
    pose(p, S, dt) { S.backA += ((S.backOpen ? 1.9 : 0) - S.backA) * Math.min(1, dt * 4); doorG.rotation.y = -S.backA; },
    has: { back: true },
  };
}
