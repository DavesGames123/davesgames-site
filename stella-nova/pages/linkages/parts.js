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
  // The named straight-line linkages and the slider-crank. Dimensions are ratios from the sources named in
  // each role text, times the scale k of mech.js. Where a source is only a web page, the text says so;
  // a deviation that is not in a source is marked as computed here (tests.mjs checks each number).
  const OUT_TRACE = (name, role) => ({ name, group: 'Output', role, specs: [], live: ['trace'] });
  if (id === 'watt') return { ...common,
    trace: OUT_TRACE('Path of P', 'P is the midpoint of the coupler. Its path is a figure of eight, and its middle part is almost a straight vertical line. Computed here for these dimensions: within ±20° of the input rocker, P leaves the best-fit line by at most 0.06 mm over a 48 mm stroke (about 1 part in 820); within ±10° it is 0.002 mm. Wikipedia (Parallel motion linkage) gives "about one part in 4000" with no citation, so that figure is not used.'),
    crank: { name: 'Input rocker', group: 'Input', role: 'It swings ±20° about the horizontal on the left ground pivot. It does not turn round, so the input hub rocks with it.', specs: [['Length r', mm(u.r)], ['Swing', '±20°']], live: ['input'] },
    coupler: { name: 'Coupler', group: 'Links', role: 'The short link between the two rocker ends. The pen P is at its midpoint. The ground pivots are 2r apart across and c apart up, with c the coupler length. Geometry as in the Wikipedia article "Watt\'s linkage"; the article cites Reuleaux (1876) and Ferguson (1962), which we did not read.', specs: [['Length c', mm(u.c)], ['Point P', 'midpoint']], live: ['trace'] },
    rocker: { name: 'Rocker', group: 'Output', role: 'The second equal rocker, on the right ground pivot. It swings the other way, so the coupler slides straight up and down between the two arcs.', specs: [['Length r', mm(u.r)], ['Pivots', `${2 * u.r} across, ${u.c} up`]], live: ['out'] },
  };
  if (id === 'chebyshev') return { ...common,
    trace: OUT_TRACE('Path of P', 'P is the midpoint of the coupler. Over the whole rocking range 36.87° to 101.54° the path is not straight: it is 13.9% of the longest link (5 units) off its best-fit line. Computed here, no source states a deviation: in the middle part, for input angles 47.9° to 69.0°, P stays within 1.0% of the longest link (1 mm) of a straight line 29 mm long.'),
    crank: { name: 'Input rocker', group: 'Input', role: 'The left link rocks between 36.87° and 101.54° from the horizontal, that is arccos(4/5) to arccos(−1/5). It is a rocker, not a crank. Ratios and limits as given in the Wikipedia article "Chebyshev linkage" (it points to Piessens, in The Birth of Numerical Analysis, World Scientific, pp. 193-205) and in the UC Davis IEL four-bar page (1995).', specs: [['Length', mm(u.a)], ['Ratio 4:5:2:5', 'ground : rocker : coupler : rocker'], ['Range', '36.87° to 101.54°']], live: ['input'] },
    coupler: { name: 'Coupler', group: 'Links', role: 'The short coupler of 2 units. The pen P is at its midpoint. The two rockers are 5 units and the ground is 4.', specs: [['Length', mm(u.b)], ['Point P', 'midpoint']], live: ['trace'] },
    rocker: { name: 'Rocker', group: 'Output', role: 'The right link, 5 units long like the input rocker. It follows the input rocker through the same range.', specs: [['Length', mm(u.c)], ['Ground', mm(u.d)]], live: ['out'] },
  };
  if (id === 'hoeckens') return { ...common,
    trace: OUT_TRACE('Path of P', 'P is on the line A to B, as far past B as B is from A. Its path is a D: one side is nearly straight. Computed here, no source states a deviation: for 238° of the crank (66% of the turn) P stays within 1.0% of the longest link (5 units, 2 mm) of a straight line 187 mm long. The rest of the turn is the return loop. Wikipedia says that more than half the cycle is near-straight, and this agrees.'),
    crank: { name: 'Crank', group: 'Input', role: 'The shortest link: it turns the full 360°. Ratios 2:1:2.5:2.5 (ground : crank : coupler half : rocker), with P at 5 along the coupler, as given in METU OCW Example 4.9 and in the Wikipedia article "Chebyshev lambda linkage". Wikipedia cites K. Hoecken, Werkstattstechnik, 1926, and we did not read it.', specs: [['Length', mm(u.a)], ['Ground', mm(u.d)]], live: ['input'] },
    coupler: { name: 'Coupler', group: 'Links', role: 'One bar from A past B to P. The rocker is pinned to it at B, the midpoint, so AB = BP. The pen P is at the end.', specs: [['A to B', mm(u.b)], ['A to P', mm(u.u)]], live: ['trace'] },
    rocker: { name: 'Rocker', group: 'Output', role: 'It swings on the right ground pivot and holds B on a circle. It is as long as the half coupler AB.', specs: [['Length', mm(u.c)]], live: ['out'] },
  };
  if (id === 'slidercrank') return { ...common,
    trace: OUT_TRACE('Path of the slider', 'The slider S runs on a straight line, held by the guide. Its stroke is exactly twice the crank: 80 mm for a 40 mm crank (Wikipedia, "Slider-crank linkage"). Computed here: its motion departs from a pure cosine of the crank by at most 3.0 mm, about r²/(4l), because the rod leans.'),
    crank: { name: 'Crank', group: 'Input', role: 'It turns the full 360° at a steady speed. The slider moves to and fro, once for each turn.', specs: [['Length r', mm(u.r)]], live: ['input'] },
    rod: { name: 'Connecting rod', group: 'Links', role: 'The floating link from the crank pin to the slider. Here l = 3.5 r. Wikipedia says the rod should be at least 3 times the crank, and cites Norton (Design of Machinery) and Hartenberg and Denavit (1964), which we did not read. The ratio 3.5 is our choice.', specs: [['Length l', mm(u.l)], ['l / r', (u.l / u.r).toFixed(1)]] },
    slide: { name: 'Slider', group: 'Output', role: 'A block between two fixed rails. Its pin is the only joint that is not a circle-circle meeting: it is a circle-line meeting, the rod circle cut by the guide line.', specs: [['Stroke', mm(2 * u.r)]], live: ['out'] },
    guide: { name: 'Guide', group: 'Frame', role: 'Two fixed rails (green) that hold the slider on the line y = 0, so there is a sliding joint here as well as pins.', specs: [] },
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
