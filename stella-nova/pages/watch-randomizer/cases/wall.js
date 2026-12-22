// ============================================================================
//  TIMEPIECE RANDOMIZER  ·  cases/wall.js — wall clock cases
// ────────────────────────────────────────────────────────────────────────────
//  build(B, spec, cal, dims, zF, zB) adds the case parts to the movement's
//  builder and returns { PARTS, toggles, pose(p, S, dt, now), has }. zF is
//  the dial face plane, zB the back of the movement (movement frame: mm, y
//  to 12, z out of the back, the dial faces -z; seen from the dial +x is 9).
// ============================================================================
import * as THREE from 'three';
import * as G from '../../watch-movement/geom.js';
import { circ, hole } from '../../watch-movement/kit.js';
import { sweep, turned, dome } from './parts.js';
import { METALS, PAINTS, WOODS, LEATHERS } from '../palettes.js';
const { TAU, D, pol } = G;

// ── wall clock ──────────────────────────────────────────────────────────────
export function build(B, spec, cal, dims, zF, zB) {
  const c = spec.case, Rc = c.diameter / 2, Rd = dims.dialR, unit = 9;
  const k = v => v * Rc / unit;                 // explode offsets in case sizes
  B.layer('caseFront', -k(0.32)); B.layer('caseMid', 0); B.layer('caseBack', k(0.28));
  const zLip = zF - Rc * 0.1, zRear = zB + Rc * 0.18;
  const rimMat = c.style === 'schoolhouse' ? 'wood' : c.style === 'kitchen' ? 'paint' : c.style === 'station' ? 'black' : 'polished';
  const band = B.part('case', 'caseMid', [0, 0], { label: 'Case', labelAt: [-Rc, 0], labelZ: (zLip + zRear) / 2 });
  // [radius, z, material from here on], front to back
  const prof = c.style === 'schoolhouse'                                   // ogee wood surround, a brass bead
    ? [[Rd + 1, zF + 2, 'wood'], [Rd + 3, zLip + 0.5, 'polished'], [Rd + 7.2, zLip - 1.2], [Rd + 8.6, zLip + 0.5, 'wood'], [Rd + 11, zLip - 1.5], [Rc - 9, zLip - 3], [Rc - 6, zLip - 1.6], [Rc - 4.5, zLip + 2], [Rc - 2, zLip + 4], [Rc, zLip + 8], [Rc, zRear - 7], [Rc - 3, zRear], [Rd + 2, zRear]]
    : c.style === 'station'                                                 // deep lacquer drum, chamfered
    ? [[Rd + 1, zLip + 1, 'black'], [Rc - 7, zLip, 'satin'], [Rc - 5, zLip - 0.8, 'black'], [Rc - 1.6, zLip - 0.8, 'polished'], [Rc, zLip + 0.8, 'black'], [Rc, zRear - 2], [Rc - 2, zRear], [Rd + 2, zRear]]
    : c.style === 'porthole'                                                // thick ring with a brushed face
    ? [[Rd + 1, zF, 'polished'], [Rd + 3, zLip + 0.6], [Rd + 5, zLip - 1, 'satin'], [Rc - 3, zLip - 1, 'polished'], [Rc, zLip + 2], [Rc, zLip + 7], [Rc - 1.6, zLip + 8.6], [Rc - 1.6, zRear - 4], [Rc - 3, zRear], [Rd + 2, zRear]]
    : [[Rd + 1, zF, 'paint'], [Rd + 7, zLip + 1], [Rd + 7.5, zLip - 0.8], [Rc - 7, zLip - 1], [Rc - 3, zLip + 0.5], [Rc - 0.8, zLip + 3], [Rc, zLip + 7], [Rc - 1, zRear - 3], [Rc - 6, zRear], [Rd + 2, zRear]];
  let cur = rimMat;
  B.add(band, ...sweep(B, Rc, prof.map(([r, z, mat]) => ({ d: r - Rc, z, mat: cur = mat || cur })), { seg: 180 }));
  if (c.style === 'porthole') for (let i = 0; i < 8; i++) {                // washer and hex bolt head
    const at = pol((Rd + Rc) / 2 + 1, i / 8 * TAU + 0.2);
    B.add(band, B.cyl(4.2, zLip - 1.6, zLip - 0.9, 'satin', 28).translateX(at[0]).translateY(at[1]), B.cyl(2.8, zLip - 3.4, zLip - 1.6, 'polished', 6).translateX(at[0]).translateY(at[1]));
  }
  // the large dial and its back plate
  const dial = B.part('dial', 'caseMid', [0, 0], { label: 'Dial', labelAt: [0, -Rd * 0.6], labelZ: zF });
  const dh = [hole(2.6, 24)];
  B.add(dial, B.slab(circ(Rd + 0.5, 180), dh, zF + 0.4, zF + 1.6, 'brass', 0.3), B.dialFace(Rd, zF, dh, dims.paint));
  // bezel ring and crystal
  const bz = B.part('bezel', 'caseFront', [0, 0], { label: 'Bezel and glass', labelAt: [Rd * 0.75, Rd * 0.75], labelZ: zLip });
  const bzm = c.style === 'station' ? 'black' : 'polished';
  B.add(bz, ...sweep(B, Rd, [[-1, -1.6], [1.5, -3.2], [3.4, -3.2, 'satin'], [5.4, -2.9], [6.8, -2.2], [7.2, -1.4], [-1, -1.4]].map(([d, z, mat]) => ({ d, z: zLip + z, mat: mat || bzm }))));
  const hinge = B.cyl(1.6, -9, 9, 'polished', 20); hinge.rotation.x = Math.PI / 2; hinge.position.set(Rd + 7.6, 0, zLip - 1.9);   // 9 o'clock
  B.add(bz, hinge, turned(B, [[0, 0], [2.4, 0], [2.4, 1], [1.2, 1.6], [2, 3], [0, 3.8]], 'polished', -(Rd + 7.6), 0, zLip - 2.2, 24));
  const cry = B.part('crystal', 'caseFront', [0, 0], {});
  B.add(cry, dome(B, Rd - 0.6, Rd * 0.07, zLip - 1.4));
  // the back: a plate with a window to the movement, and a hanger
  const back = B.part('caseback', 'caseBack', [0, 0], { label: 'Back and hanger', labelAt: [0, Rc * 0.9], labelZ: zRear });
  B.add(back, B.slab(circ(Rc - 3, 160), [hole(cal.plateR + 8, 96)], zRear, zRear + 2.5, rimMat === 'wood' ? 'wood' : 'black', 0.4));
  const hanger = new THREE.TorusGeometry(6, 1.1, 12, 40); hanger.translate(0, Rc * 0.84 + 10, zRear + 3.4);
  B.add(back, B.mesh(hanger, 'polished'), B.slab([[-9, Rc * 0.84 - 9], [9, Rc * 0.84 - 9], [6, Rc * 0.84 + 2], [-6, Rc * 0.84 + 2]], [], zRear + 2.5, zRear + 4.2, 'satin', 0.5));
  for (const x of [-4.5, 4.5]) B.screw(back, [x, Rc * 0.84 - 5], zRear + 4.2, 1.4);
  const m = METALS[c.metal];
  const PARTS = {
    case: { name: c.style === 'schoolhouse' ? 'Schoolhouse case' : c.style === 'station' ? 'Station clock case' : c.style === 'porthole' ? 'Porthole case' : 'Kitchen clock case', group: 'Case',
      role: c.style === 'schoolhouse' ? 'A turned wooden surround, as on the clocks of classrooms and railway offices.' : c.style === 'station' ? 'A heavy black ring, made to be read from across a platform.' : c.style === 'porthole' ? 'A ship\'s bulkhead case: a thick brass ring bolted round the glass.' : 'A painted surround with a soft, rounded profile.',
      specs: [['Diameter', `${c.diameter} mm`], ['Material', c.style === 'schoolhouse' ? `${c.wood} wood` : c.style === 'kitchen' ? `${c.paint} enamel paint` : c.style === 'station' ? 'black lacquer' : c.metal]] },
    dial: { name: 'Dial', group: 'Display', role: 'A large dial on a brass plate. The movement is small and sits behind it; its centre arbor carries the long hands.', specs: [['Diameter', `${(Rd * 2).toFixed(0)} mm`], ['Base', spec.face.base.replace('-', ' ')], ['Numerals', spec.face.numerals]] },
    bezel: { name: 'Bezel and glass', group: 'Case', role: 'A ring that clamps the domed glass over the dial; it hinges open to set the hands.', specs: [['Glass', 'domed']] },
    caseback: { name: 'Back and hanger', group: 'Case', role: 'The back plate, with a window here to show the movement, and the ring the clock hangs from.', specs: [] },
  };
  PARTS.crystal = PARTS.bezel;
  return {
    PARTS, palette: { polished: { color: m.color, roughness: m.roughness }, wood: { color: WOODS[c.wood] }, paint: { color: PAINTS[c.paint] } },
    toggles: ['case', 'bezel', 'crystal', 'caseback', 'dial'], pose() {}, has: {},
  };
}

