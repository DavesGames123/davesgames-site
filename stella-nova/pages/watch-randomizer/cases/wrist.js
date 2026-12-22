// ============================================================================
//  TIMEPIECE RANDOMIZER  ·  cases/wrist.js — wristwatch cases and straps
// ────────────────────────────────────────────────────────────────────────────
//  build(B, spec, cal, dims, zF, zB) adds the case parts to the movement's
//  builder and returns { PARTS, toggles, pose(p, S, dt, now), has }. zF is
//  the dial face plane, zB the back of the movement (movement frame: mm, y
//  to 12, z out of the back, the dial faces -z; seen from the dial +x is 9).
// ============================================================================
import * as THREE from 'three';
import * as G from '../../watch-movement/geom.js';
import { circ, hole } from '../../watch-movement/kit.js';
import { dialRadius } from './common.js';
import { loft, crown, dome, flutes, teeth } from './parts.js';
import { addStraps } from './straps.js';
import { METALS, PAINTS, WOODS, LEATHERS } from '../palettes.js';
const { TAU, D, pol } = G;

// ── wristwatch ──────────────────────────────────────────────────────────────
export function caseOutline(shape, Ro) {
  const out = [], n = 160;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a);
    if (shape === 'cushion') { const k = 4, r = Ro / Math.pow(Math.pow(Math.abs(c), k) + Math.pow(Math.abs(s), k), 1 / k) * 0.94; out.push([c * r, s * r]); }
    else if (shape === 'square') { const k = 7, r = Ro / Math.pow(Math.pow(Math.abs(c), k) + Math.pow(Math.abs(s), k), 1 / k) * 0.93; out.push([c * r, s * r]); }
    else if (shape === 'tonneau') { const k = 3.2, rx = Ro * 0.95, ry = Ro * 1.16, r = 1 / Math.pow(Math.pow(Math.abs(c) / rx, k) + Math.pow(Math.abs(s) / ry, k), 1 / k); out.push([c * r * (1 - 0.06 * s * s), s * r]); }
    else out.push([c * Ro, s * Ro]);
  }
  return out;
}
export function build(B, spec, cal, dims, zF, zB) {
  const c = spec.case, calId = spec.movement.calibre, Ri = dialRadius(cal) + 0.4, Ro = Ri + 3.0, zM = (zF + zB) / 2;
  B.layer('caseFront', -3.0); B.layer('caseMid', 0); B.layer('caseBack', 4.0); B.layer('strap', 0);
  B.root.userData.caseR = Ro;
  const out = caseOutline(c.shape, Ro), yTop = Math.max(...out.map(p => p[1]));
  const band = B.part('case', 'caseMid', [0, 0], { label: 'Case', labelAt: [-Ro - 2, -Ro * 0.5], labelZ: zM });
  // case middle: brushed top, polished chamfers, brushed flank
  B.add(band, ...loft(B, out, [
    { r: Ri, z: zF - 0.4, mat: 'satin' }, { d: -0.6, z: zF - 0.4 }, { d: 0.05, z: zF + 0.25, mat: 'satin' }, { d: 0.18, z: zM },
    { d: 0, z: zB - 0.8 }, { d: -0.8, z: zB, mat: 'satin' }, { r: Ri, z: zB }]));
  // lugs: a side profile that curves down to the wrist, chamfered; spring bars
  const W = Math.min(24, Math.max(16, Ri * 1.05)), lx = W / 2 + 1.15, zc = zM + 0.4;
  const side = [[yTop - 3, zF + 0.1], [yTop + 1.2, zF + 0.35], [yTop + 3.4, zF + 1.3], [yTop + 4.7, zc - 0.1], [yTop + 4.5, zc + 1.2], [yTop + 3.0, zc + 1.6], [yTop - 3, zB - 0.5]];
  for (const sy of [1, -1]) for (const sx of [1, -1]) {
    const sh = new THREE.Shape(side.map(([y, z]) => new THREE.Vector2(y * sy, z)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: 1.5, bevelEnabled: true, bevelThickness: 0.4, bevelSize: 0.35, bevelOffset: -0.35, bevelSegments: 1 });
    // shape (y, z) and extrude along x: a proper rotation, so no inside-out faces
    g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));
    g.translate(sx * lx - 0.75, 0, 0);
    const lug = B.mesh(g, 'polished'); lug.userData.lug = sy;
    B.add(band, lug);
  }
  for (const sy of [1, -1]) { const bar = B.cyl(0.45, -W / 2 - 0.3, W / 2 + 0.3, 'steel', 12); bar.geometry.rotateY(Math.PI / 2); bar.geometry.translate(0, sy * (yTop + 2.2), zc); B.add(band, bar); }
  // bezel: fluted, coin or diver knurl on the edge, a brushed face between chamfers
  const bz = B.part('bezel', 'caseFront', [0, 0], { label: c.bezel === 'diver' ? 'Diver\'s bezel' : 'Bezel', labelAt: [Ro * 0.75, Ro * 0.75], labelZ: zF - 1 });
  const nf = Math.round(Ro * 3.4), nc = c.bezel === 'diver' ? Math.round(Ro * 5) : Math.round(Ro * 9);
  const mod = c.bezel === 'fluted' ? flutes(nf, 0.55) : c.bezel === 'coin' || c.bezel === 'diver' ? teeth(nc, c.bezel === 'diver' ? 0.45 : 0.2) : null;
  const face = c.bezel === 'smooth' || c.bezel === 'fluted' ? 'polished' : 'satin';
  B.add(bz, ...loft(B, c.shape === 'round' ? Ro - 0.15 : out, [
    { r: Ri - 0.6, z: zF - 0.35 }, { d: -0.25, z: zF - 0.35 }, { d: 0, z: zF - 0.6, m: 1 }, { d: 0, z: zF - 1.1, m: 1 },
    { d: -0.75, z: zF - 1.6, m: c.bezel === 'fluted' ? 1 : 0, mat: face }, { r: Ri - 0.2, z: zF - 1.6 }, { r: Ri - 0.6, z: zF - 1.3 }],
    mod ? { mod, seg: (c.bezel === 'fluted' ? nf * 8 : nc * 4) } : {}));
  if (c.bezel === 'diver') {
    B.add(bz, B.ring(Ri - 0.1, Ro - 1.2, zF - 1.75, zF - 1.55, 'black'));
    for (let i = 0; i < 60; i += 5) {
      const a = Math.PI / 2 - i / 60 * TAU, p0 = pol(Ri + 0.3, a), p1 = pol(Ro - 1.6, a);
      if (i === 0) { B.add(bz, B.slab([pol(Ri + 0.2, a - 0.05), pol(Ri + 0.2, a + 0.05), pol(Ro - 1.5, a)].reverse(), [], zF - 1.9, zF - 1.75, 'lume', 0)); continue; }
      B.add(bz, B.slab(G.capsule(p0, p1, i % 15 ? 0.25 : 0.45), [], zF - 1.9, zF - 1.75, 'polished', 0.05));
    }
  }
  const cry = B.part('crystal', 'caseFront', [0, 0], {});
  B.add(cry, dome(B, Ri - 0.45, 0.8, zF - 1.35));
  // crown at 3 o'clock (-x): stem tube and a knurled or onion head
  const cr = B.part('crown', 'caseMid', [0, 0], { label: 'Crown', labelAt: [-Ro - 6, 0], labelZ: zM });
  const xr = -Math.max(...out.map(p => -p[0]));
  const stemG = B.cyl(0.9, 0, 1.7, 'satin', 20); stemG.geometry.rotateY(-Math.PI / 2); stemG.geometry.translate(xr + 0.1, 0, zM);
  const head = crown(B, c.crown, c.crown === 'onion' ? 2.3 : 2.1, c.crown === 'onion' ? 3.0 : 2.6);
  for (const m of head) { m.geometry.rotateY(-Math.PI / 2); m.geometry.translate(xr - 1.45, 0, zM); }
  B.add(cr, stemG, ...head);
  // display back: a notched screw-down ring round a sapphire window
  const back = B.part('caseback', 'caseBack', [0, 0], { label: 'Caseback', labelAt: [-Ro * 0.7, -Ro * 0.7], labelZ: zB + 1 });
  B.add(back, ...loft(B, Ro - 1.0, [
    { r: Ri - 2.0, z: zB + 0.05 }, { d: 0, z: zB + 0.05, m: 1 }, { d: 0, z: zB + 0.6, m: 1 }, { d: -0.5, z: zB + 1.0, mat: 'satin' },
    { r: Ri - 1.4, z: zB + 1.0 }, { r: Ri - 2.0, z: zB + 0.6 }], { mod: a => Math.cos(a * 6) > 0.93 ? -0.7 : 0, seg: 360 }));
  const g2 = B.slab(circ(Ri - 1.8, 96), [], zB + 0.2, zB + 0.6, 'glass', 0.1); g2.userData.noShadow = true;
  B.add(back, g2);
  // straps: from the lugs up and round the wrist (+z)
  const strap = B.part('strap', 'strap', [0, 0], { label: c.strap === 'leather' ? 'Strap' : c.strap === 'bracelet' ? 'Bracelet' : 'Mesh strap', labelAt: [0, yTop + 18], labelZ: zM + 8 });
  addStraps(B, strap, { kind: c.strap, W, yTop, zc, outline: out });
  const m = METALS[c.metal];
  const PARTS = {
    case: { name: 'Case', group: 'Case', role: 'The middle of the case with its four lugs, which hold the strap on spring bars.', specs: [['Metal', c.metal], ['Shape', c.shape], ['Size', `${(Ro * 2).toFixed(1)} mm`], ['Lug width', `${W.toFixed(0)} mm`]] },
    bezel: { name: c.bezel === 'diver' ? 'Diver\'s bezel' : 'Bezel', group: 'Case', role: c.bezel === 'diver' ? 'A one-way rotating ring: a diver sets the triangle at the minute hand to time a dive.' : 'The ring that holds the crystal over the dial.', specs: [['Style', c.bezel], ['Crystal', 'domed sapphire']] },
    crown: { name: 'Crown', group: 'Case', role: 'At 3 o\'clock. It winds the mainspring by hand and, pulled out, sets the hands.', specs: [['Style', c.crown]] },
    caseback: { name: 'Display back', group: 'Case', role: 'A sapphire window over the movement and its rotor.', specs: [] },
    strap: c.strap === 'leather' ? { name: 'Leather strap', group: 'Strap', role: 'Two padded pieces rolled round the spring bars, stitched along both edges, with two keeper loops and a pin buckle.', specs: [['Leather', c.leather], ['Width', `${W.toFixed(0)} to ${(W * 0.82).toFixed(0)} mm`], ['Thickness', '3.1 to 2.4 mm']] }
      : c.strap === 'bracelet' ? { name: 'Bracelet', group: 'Strap', role: 'Solid end links fit the case. Three rows of pinned links follow the wrist, the polished centre row half a link out of step, closed by a folding clasp.', specs: [['Metal', c.metal], ['Width', `${W.toFixed(0)} mm`], ['Links', '5.2 mm']] }
      : { name: 'Mesh strap', group: 'Strap', role: 'A Milanese mesh of fine interlaced wires, soft on the wrist, with a sliding clasp.', specs: [['Metal', c.metal], ['Width', `${W.toFixed(0)} mm`]] },
  };
  PARTS.crystal = PARTS.bezel;
  return {
    PARTS, palette: { polished: { color: m.color, roughness: m.roughness }, satin: { color: m.color, roughness: 0.32 }, leather: { color: LEATHERS[c.leather] } },
    toggles: ['case', 'bezel', 'crystal', 'crown', 'caseback', 'strap'], pose() {}, has: {},
  };
}

