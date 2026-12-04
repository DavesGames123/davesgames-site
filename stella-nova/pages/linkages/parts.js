// ============================================================================
//  LINKAGES  ·  parts.js — what each part is called and does
// ----------------------------------------------------------------------------
//  partsFor(id) returns PARTS[info] = { name, group, role, specs, live }.
//  The keys match the info ids of scene.js. live names the rows that
//  cards.js fills each frame through main.js liveValue().
//
//  GREP MAP
//    export function partsFor ... the table, built from the mech.js numbers
//    export const GROUP_COLOR ... the eyebrow colour of each group
// ============================================================================
import { unit } from './mech.js';

export const GROUP_COLOR = { 'Input': '#f08a1e', 'Links': '#9a64e8', 'Output': '#14b8cc', 'Frame': '#42b35c', 'Knee': '#e6c93a', 'Joints': '#e6e9ef' };

export function partsFor(id) {
  const u = unit(id), mm = v => `${v.toFixed(1)} mm`;
  const common = {
    base: { name: 'Backboard', group: 'Frame', role: 'The fixed link (green). Every linkage counts the frame as one of its bars: a four-bar has three moving links and the frame.', specs: [] },
    pin: { name: 'Pin joint', group: 'Joints', role: 'A revolute joint: the two links turn about it but cannot slide. Planar linkages here use only pin joints, so every joint is a circle-circle meeting.', specs: [['Diameter', '7 mm']] },
    hub: { name: 'Input hub', group: 'Input', role: 'The motor drives this hub at a steady speed. Everything else follows from the link lengths.', specs: [], live: ['input'] },
    trace: { name: id === 'peaucellier' ? 'Path of P' : id === 'jansen' ? 'Foot path' : 'Coupler curve', group: 'Output', role: id === 'peaucellier' ? 'The point P runs on an exact straight line, with no slide and no guide. Before 1864 nobody knew that pin joints alone could do this.' : id === 'jansen' ? 'The foot runs flat along the ground for about a third of the turn, then lifts and swings back: a walking step from a steady crank.' : 'The path of one point on the coupler. Different points on the coupler give very different curves; engineers pick one from an atlas of coupler curves.', specs: [], live: ['trace'] },
  };
  if (id === 'fourbar') return { ...common,
    crank: { name: 'Crank', group: 'Input', role: 'The shortest link. This four-bar is a Grashof crank-rocker: Grashof\'s rule (s + l ≤ p + q) lets the crank turn all the way round.', specs: [['Length a', mm(u.a)]], live: ['input'] },
    coupler: { name: 'Coupler', group: 'Links', role: 'The floating link between crank and rocker. A point on it, fixed to the bar, draws the coupler curve.', specs: [['Length b', mm(u.b)], ['Point', `${u.u} along, ${u.v} across`]], live: ['trace'] },
    rocker: { name: 'Rocker', group: 'Output', role: 'It swings back and forth between two limits while the crank turns round. At each limit the crank and coupler are in line.', specs: [['Length c', mm(u.c)], ['Frame d', mm(u.d)]], live: ['out'] },
  };
  if (id === 'peaucellier') return { ...common,
    arm: { name: 'Input arm', group: 'Input', role: 'It rocks about ±75° on the fixed pivot O1 and is not a full crank. The pivot O1 is at distance r from the fixed pivot O, and the arm is r long, so the joint C runs on a circle through O.', specs: [['Length r', mm(u.r)]], live: ['input'] },
    long: { name: 'Long link', group: 'Links', role: 'Two equal links from O hold the rhombus. With the rhombus they make OC · OP = L² − s², an inversion in a circle.', specs: [['Length L', mm(u.L)]] },
    rhombus: { name: 'Rhombus link', group: 'Links', role: 'Four equal links make a rhombus C-A-P-B. P is the corner across from C.', specs: [['Side s', mm(u.s)]], live: ['trace'] },
    rail: { name: 'Straight line', group: 'Output', role: `A reference line at x = (L² − s²)/(2r) = ${((u.L * u.L - u.s * u.s) / (2 * u.r)).toFixed(0)} mm. It is drawn as the one red line, ending 10 mm past the travel of P at each end. The pen P rides on it.`, specs: [] },
  };
  return { ...common,
    frame: { name: 'Frame', group: 'Frame', role: 'The fixed link from the crank centre to the pivot Z. In a Strandbeest it is the spine that every leg shares.', specs: [['a, l', `${u.J.a}, ${u.J.l} (×${u.k})`]] },
    ground: { name: 'Ground', group: 'Frame', role: 'A flat strip along the bottom of the foot path. The three red feet touch it in turn while they are in the stance, and the walker would roll along it.', specs: [] },
    crank: { name: 'Crank', group: 'Input', role: 'The wind (or a motor) turns the crank. Each of the three legs has its own crank on the same shaft, set 120° ahead of the last. One turn makes one step of every leg.', specs: [['m', `${u.J.m} (×${u.k})`], ['Legs', u.legs.map(d => d + '°').join(', ')]], live: ['input'] },
    upper: { name: 'Upper triangle (violet)', group: 'Links', role: 'The links j, b, d and e. Bars b, d and e make a triangle that turns on the pivot Z. Link j pushes its top corner from the crank.', specs: [['j, b', `${u.J.j}, ${u.J.b}`], ['d, e', `${u.J.d}, ${u.J.e}`]] },
    knee: { name: 'Knee (yellow)', group: 'Knee', role: 'The links k, c, f and g. The lower rocker c swings on Z and the crank link k drives it. The knee links f and g join it to the upper triangle.', specs: [['k, c', `${u.J.k}, ${u.J.c}`], ['f, g', `${u.J.f}, ${u.J.g}`]] },
    foot: { name: 'Foot (teal)', group: 'Output', role: 'The foot link h and the shin i meet at the foot. The foot tip is the red pen. Jansen found the link numbers by an evolutionary search for a flat, long stance.', specs: [['h, i', `${u.J.h}, ${u.J.i}`]], live: ['trace'] },
  };
}
