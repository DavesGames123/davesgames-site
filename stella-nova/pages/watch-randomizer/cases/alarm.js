// ============================================================================
//  TIMEPIECE RANDOMIZER  ·  cases/alarm.js — twin-bell alarm clock cases
// ────────────────────────────────────────────────────────────────────────────
//  build(B, spec, cal, dims, zF, zB) adds the case parts to the movement's
//  builder and returns { PARTS, toggles, pose(p, S, dt, now), has }. zF is
//  the dial face plane, zB the back of the movement (movement frame: mm, y
//  to 12, z out of the back, the dial faces -z; seen from the dial +x is 9).
// ============================================================================
import * as THREE from 'three';
import * as G from '../../watch-movement/geom.js';
import { circ, hole } from '../../watch-movement/kit.js';
import { sweep, turned, dome, crown } from './parts.js';
import { METALS, PAINTS, WOODS, LEATHERS } from '../palettes.js';
const { TAU, D, pol } = G;

// ── twin-bell alarm clock ───────────────────────────────────────────────────
export function build(B, spec, cal, dims, zF, zB) {
  const c = spec.case, Rb = c.diameter / 2, Rd = dims.dialR, unit = 9;
  const k = v => v * Rb / unit;
  B.layer('caseFront', -k(0.42)); B.layer('caseMid', 0); B.layer('caseBack', k(0.4)); B.layer('bells', k(0.12));
  const zLip = zF - 5, zRear = zB + 6, zM = (zLip + zRear) / 2;
  const bodyMat = c.body === 'painted' ? 'paint' : 'polished';
  const body = B.part('case', 'caseMid', [0, 0], { label: 'Drum case', labelAt: [-Rb, -Rb * 0.3], labelZ: zM });
  // a barrel between two rolled, chamfered rims; a brushed back face
  B.add(body, ...sweep(B, Rb, [[Rd + 1, zF + 1], [Rb - 2.5, zLip + 1], [Rb - 0.6, zLip + 1.6], [Rb + 0.7, zLip + 3], [Rb + 0.7, zLip + 4.6], [Rb - 0.2, zLip + 5.4],
    [Rb - 0.2, zRear - 5.4], [Rb + 0.7, zRear - 4.6], [Rb + 0.7, zRear - 3], [Rb - 0.6, zRear - 1.6], [Rb - 2.5, zRear], [Rd - 4, zRear]]
    .map(([r, z], i) => ({ d: r - Rb, z, mat: i > 9 ? 'satin' : bodyMat }))));
  const dial = B.part('dial', 'caseMid', [0, 0], { label: 'Dial', labelAt: [0, -Rd * 0.6], labelZ: zF });
  const dh = [hole(1.6, 24)];
  B.add(dial, B.slab(circ(Rd + 0.5, 160), dh, zF + 0.25, zF + 1.0, 'brass', 0.2), B.dialFace(Rd, zF, dh, dims.paint));
  // alarm hand: thin, with an arrow, set to the alarm time on the hour scale
  const ah = B.part('alarmHand', 'caseMid', [0, 0], { label: 'Alarm hand', labelAt: [0, Rd * 0.45], labelZ: zF - 0.3 });
  const L = Rd * 0.62, w = Rd * 0.012;
  B.add(ah, B.slab([[-w, -L * 0.12], [w, -L * 0.12], [w, L * 0.82], [w * 3.2, L * 0.82], [0, L], [-w * 3.2, L * 0.82], [-w, L * 0.82]], [], zF - 0.2, zF - 0.12, 'paint', 0));
  ah.root.rotation.z = (c.alarmAt / 720) * TAU;
  // bezel and domed glass
  const bz = B.part('bezel', 'caseFront', [0, 0], { label: 'Bezel and glass', labelAt: [Rd * 0.7, -Rd * 0.7], labelZ: zLip });
  B.add(bz, ...sweep(B, Rd, [[0, -0.8], [1.6, -2.4], [Rb - Rd - 4, -2.4, 'satin'], [Rb - Rd - 2, -1.9], [Rb - Rd - 0.7, -1.1], [Rb - Rd - 0.2, 0], [Rb - Rd - 0.9, 0.9], [0, 0.9]]
    .map(([d, z, mat]) => ({ d, z: zLip + z, mat }))));
  const cry = B.part('crystal', 'caseFront', [0, 0], {});
  B.add(cry, dome(B, Rd + 0.4, Rd * 0.16, zLip - 0.4));
  // the bells, their posts, the hammer and the handle
  const bellMat = c.bells === 'brass' ? 'brass' : 'steel';
  const bells = B.part('bells', 'bells', [0, 0], { label: 'Bells', labelAt: [Rb * 0.9, Rb * 1.25], labelZ: zM });
  const rB = Rb * 0.42, bellAt = a => pol(Rb + rB * 0.55, Math.PI / 2 + a);
  // a bell cup about +y: beaded lip, dome, a stud on the crown
  const shell = [[rB - 2.2, -1.2], [rB - 0.3, -1.6], [rB + 0.6, -0.6], [rB + 0.2, 0.6]], top = 0.6 + rB * 0.82, ang = i => i / 14 * Math.PI * 0.47;
  for (let i = 1; i <= 14; i++) shell.push([rB * Math.cos(ang(i)), 0.6 + rB * 0.82 * Math.sin(ang(i))]);
  shell.push([0.01, top]);
  for (let i = 13; i >= 0; i--) shell.push([(rB - 1.4) * Math.cos(ang(i)), 0.2 + (rB * 0.82 - 1.4) * Math.sin(ang(i))]);
  shell.push([rB - 2.2, -1.2]);
  const bellG = [];
  for (const sg of [1, -1]) {
    const at = bellAt(sg * 0.62), g = new THREE.Group();
    g.position.set(at[0], at[1], zM); g.rotation.z = Math.atan2(at[1], at[0]) - Math.PI / 2;
    const mesh = turned(B, shell, bellMat, 0, 0, 0, 64);
    const stud = turned(B, [[0, 0], [3.2, 0], [3.2, 0.7], [2.2, 1.3], [1.2, 1.8], [2.1, 2.9], [1.8, 4.1], [0, 4.6]], 'satin', 0, top - 0.3, 0, 24);
    B.add(bells, mesh, stud); g.add(mesh, stud);
    const post = B.cyl(1.0, 0, rB * 0.9, 'steel', 12); post.geometry.rotateX(-Math.PI / 2); post.geometry.translate(0, -rB * 0.9, 0);
    B.add(bells, post); g.add(post);
    bells.root.add(g); bellG.push(g);
  }
  const hm = B.part('hammer', 'bells', [0, 0], { label: 'Hammer', labelAt: [0, Rb + rB * 1.3], labelZ: zM });
  const hammer = new THREE.Group(); hammer.position.set(0, Rb - 4, zM); hm.root.add(hammer);
  const rod = B.cyl(0.7, 0, rB * 1.35 + 4, 'steel', 12); rod.geometry.rotateX(-Math.PI / 2);
  const head = turned(B, [[0, -4], [1.7, -4], [2.5, -3.2], [1.6, -2], [1.4, 0], [1.6, 2], [2.5, 3.2], [1.7, 4], [0, 4]], 'steel', 0, rB * 1.35 + 4, 0, 24);
  head.rotation.z = Math.PI / 2;
  B.add(hm, rod, head); hammer.add(rod, head);
  const handle = new THREE.TorusGeometry(Rb * 0.95, 1.7, 12, 64, Math.PI * 0.62); handle.rotateZ(Math.PI * 0.19); handle.translate(0, Rb * 0.32, zRear - 3);
  B.add(bells, B.mesh(handle, bellMat));
  for (const a of [Math.PI * 0.19, Math.PI * 0.81]) {          // collars at the handle ends
    const col = turned(B, [[0, -2], [2.4, -2], [3.1, -1], [3.1, 1], [2.4, 2], [0, 2]], bellMat, Math.cos(a) * Rb * 0.95, Math.sin(a) * Rb * 0.95 + Rb * 0.32, zRear - 3, 24);
    col.rotation.z = a; B.add(bells, col);
  }
  // feet: a turned collar and stem to a ball, or a tapered splayed leg
  const feet = B.part('feet', 'caseMid', [0, 0], { label: 'Feet', labelAt: [Rb * 0.9, -Rb * 1.15], labelZ: zM });
  for (const sg of [1, -1]) {
    const a = -Math.PI / 2 + sg * 0.62, lean = a + (c.feet === 'ball' ? 0 : sg * 0.18), at = pol(Rb - 0.4, a);
    const leg = turned(B, c.feet === 'ball'
      ? [[0, 0], [5, 0], [5, 1.2], [3.6, 2.2], [2.2, 3], [2.2, 4.4], [3.4, 5], [5.2, 6.6], [5.6, 8.6], [4.6, 10.8], [2.4, 12.2], [0, 12.5]]
      : [[0, 0], [5, 0], [5, 1.4], [3.8, 2.4], [2.2, 12], [3, 13], [3.4, 14.6], [2.4, 16], [0, 16.4]], bellMat, at[0], at[1], zM, 32);
    leg.rotation.z = lean - Math.PI / 2;
    B.add(feet, leg);
  }
  // the back with two winding keys (time and alarm)
  const back = B.part('caseback', 'caseBack', [0, 0], { label: 'Back and keys', labelAt: [-Rb * 0.6, Rb * 0.5], labelZ: zRear + 4 });
  B.add(back, ...sweep(B, Rb - 2.8, [[3 - Rb, 0.05], [0, 0.05], [0, 0.7], [-0.8, 1.5], [-4, 1.5, 'satin'], [-5, 1.2], [3 - Rb, 1.2]].map(([d, z, mat]) => ({ d, z: zRear + z, mat: mat || bodyMat }))));
  for (let i = 0; i < 4; i++) B.screw(back, pol(Rb - 5, Math.PI / 4 + i * Math.PI / 2), zRear + 1.5, 1.2);
  const knob = crown(B, 'knurled', 3.2, 3.6);                       // hand-set knob
  for (const m of knob) m.geometry.translate(0, Rb * 0.3, zRear + 1.2);
  B.add(back, ...knob);
  const keys = [];
  for (const sx of [1, -1]) {
    const kg = new THREE.Group(); kg.position.set(sx * Rb * 0.38, -Rb * 0.18, zRear + 1.2); back.root.add(kg);
    const st = B.cyl(1.1, 0, 5.7, 'brass', 20);
    const wing = B.slab([[-5.5, -1.2], [-1, -1.2], [-0.6, -0.3], [0.6, -0.3], [1, -1.2], [5.5, -1.2], [5.8, 1.2], [-5.8, 1.2]], [], -0.5, 0.5, 'brass', 0.2);
    wing.geometry.rotateX(Math.PI / 2); wing.geometry.translate(0, 0, 6.5);
    B.add(back, st, wing); kg.add(st, wing); keys.push(kg);
  }
  const PARTS = {
    case: { name: 'Drum case', group: 'Case', role: 'A pressed drum that holds a small lever movement, the alarm train and two mainsprings.', specs: [['Diameter', `${c.diameter} mm`], ['Finish', c.body === 'painted' ? `${c.paint} enamel paint` : c.body]] },
    dial: { name: 'Dial', group: 'Display', role: 'Bold numerals, read across a dark bedroom.', specs: [['Diameter', `${(Rd * 2).toFixed(0)} mm`], ['Numerals', spec.face.numerals]] },
    alarmHand: { name: 'Alarm hand', group: 'Alarm', role: 'Set with the small knob on the back. When the hour hand reaches it, the alarm train is released and the hammer beats the bells.', specs: [['Set for', `${Math.floor(c.alarmAt / 60) || 12}:${String(c.alarmAt % 60).padStart(2, '0')}`]] },
    bezel: { name: 'Bezel and glass', group: 'Case', role: 'A chrome ring holding a deep domed glass.', specs: [] },
    bells: { name: 'Twin bells', group: 'Alarm', role: 'Two steel cups. The hammer swings between them about fifteen times a second.', specs: [['Metal', c.bells]] },
    hammer: { name: 'Hammer', group: 'Alarm', role: 'Driven by a small escapement of its own in the alarm train; it strikes each bell in turn.', specs: [['Rate', 'about 15 strikes a second']] },
    feet: { name: 'Feet', group: 'Case', role: 'They lift the clock off the nightstand so the bells ring clear.', specs: [['Style', c.feet]] },
    caseback: { name: 'Back and keys', group: 'Case', role: 'Two winding keys: one for the time, one for the alarm. The time key turns as you wind.', specs: [] },
  };
  PARTS.crystal = PARTS.bezel;
  return {
    PARTS, palette: { paint: { color: PAINTS[c.paint] }, polished: { color: c.body === 'brass' ? METALS.brass.color : '#e9ebf0', roughness: 0.1 } },
    toggles: ['case', 'bezel', 'crystal', 'caseback', 'dial', 'alarmHand', 'bells', 'hammer', 'feet'],
    pose(p, S, dt, now) {
      const ringing = S.ringing;
      hammer.rotation.z = ringing ? 0.32 * Math.sin(now / 1000 * TAU * 7.5) : hammer.rotation.z * 0.9;
      const j = ringing ? 0.012 : 0;
      bellG.forEach((g, i) => { g.scale.setScalar(1 + j * Math.sin(now / 9 + i)); });
      keys[0].rotation.z = -(p.ratchet || 0);
    },
    has: { ring: true },
  };
}
