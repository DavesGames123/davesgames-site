// ============================================================================
//  LINKAGES  ·  layers.js — the depth stack of each linkage and its clash check
// ----------------------------------------------------------------------------
//  No DOM and no THREE: tests.mjs runs this file in Node, and scene.js
//  builds its bars, pins and frame from the same stack. Units are mm.
//  z is the depth along the pin axis: the backboard face is z = 0, and +z
//  comes toward the viewer.
//
//  WHY LAYERS. A real planar linkage keeps its links apart in depth. Two
//  links that sweep across each other must sit in different layers. A pin
//  spans only the layers of the links that it joins, with a washer in each
//  gap and a thin cap at each end. A link that passes near a pin must sit
//  outside the span of that pin.
//
//  STACK. Layer n is z = Z0 + n PITCH .. + THICK. The gap between two
//  layers is PITCH - THICK = 2 mm. A cap is CAP = 1.2 mm, so 0.8 mm stays
//  clear of the next layer.
//    backboard ........ z -12 .. 0
//    hub, frame ....... z 0 .. 3, flat on the backboard
//    ground pin ....... a cast boss (r 8) from z 0 up to its lowest link
//    input pin ........ a sleeve (r 5.5) from z 0 up to its lowest link
//    moving pin ....... a cap (r 5.5) below its lowest link
//    every pin ........ r 3.5 in each link hole, r 5.5 washers or sleeves
//                       between its links, a cap (r 5.5) on top
//
//  CLASH CHECK. Each solid is a capsule (a segment with a radius) swept
//  over a z range. Two solids clash at an input angle when they are less
//  than CLR apart in z and less than CLR apart in the plane. These pairs
//  may touch by design: two fixed solids, a pin and a link that it joins,
//  the hub and its input link or input pin, the hub and the backboard.
//
//  GREP MAP
//    export const LAYERS ........ the layer of each link, per linkage
//    export function makeStack .. links, pins and fixed solids from a table
//    function pinSegs ........... the (r, z0, z1) runs of one pin
//    export function solidsAt ... every solid at one input angle
//    export function clashes .... the clashing pairs over a full turn
//    export function pinReach ... pins that miss a layer of a link they join
// ============================================================================
import { TAU } from './mech.js';

export const THICK = 6, PITCH = 8, Z0 = 5, CAP = 1.2, CLR = 0.5, BEVEL = 0.6;
export const PIN_R = 3.5, SLEEVE_R = 5.5, BOSS_R = 8;
// the hub annulus is r 22; the spoke reaches r 25
export const HUB = { r: 25, z0: 0, z1: 3 };
export const WIDTH = { fourbar: 16, peaucellier: 16, jansen: 12, watt: 16, chebyshev: 16, hoeckens: 16, slidercrank: 16 };
export const INPUT = { fourbar: 'O2', peaucellier: 'O1', jansen: 'O', watt: 'O2', chebyshev: 'O2', hoeckens: 'O2', slidercrank: 'O' };
// the Jansen frame: a flat bar on the backboard from Z toward O. It stops
// before the hub, so the hub turns clear of it.
export const FRAME = { w: 18, z0: 0, z1: 3 };
export const RAIL_END = 10, RAIL_W = 1.6;     // the straight-line rail of the Peaucellier linkage
export const GUIDE = { y: 13, r: 2 };           // the guide rails of the slider-crank: centre lines at y = +-GUIDE.y
export const GROUND_EXTRA = 40, TOP_TRIM = 18, SIDE_TRIM = 18;   // Jansen: the board edge goes GROUND_EXTRA lower (the ground strip is in front of the legs and shifts down in perspective); the top and sides are trimmed so the board is no bigger overall
export const BOARD_M = 30;                     // backboard margin round the motion envelope
export const FOV = 30;                         // vertical field of view of stage.js, deg
export const MOUNT = { r: { fourbar: 22, peaucellier: 19, jansen: 30, watt: 22, chebyshev: 22, hoeckens: 22, slidercrank: 22 }, rIn: 30, z0: -3, z1: 1.5 };  // hatched mount under a ground pivot

// The layer of each link. A search over all tables found these: the fewest
// layers with no clash over a full turn, then the shortest pins, then the
// input link nearest the backboard. The four-bar coupler passes over pin
// O2, so it sits in front of the crank. In the Jansen leg, links j and kk
// pass over the input pin O, so the crank sits in layer 1 and j and kk in
// front of it.
// Added units: watt, hoeckens and slidercrank pass the same check with the four-bar table. Chebyshev's
// crank (the input rocker) and its rocker are 100 mm bars with ground pivots 80 apart, so they
// sweep through each other: the rocker goes to layer 2 (a search of all 27 tables found
// this and its mirror only). In the slider-crank the slider block is in layer 0 between two guide
// rails of the same height, and the rod passes over the rails in layer 1.
// One Jansen leg uses 4 layers. Leg 0 is the outermost (nearest the viewer) and leg n (n = 1, 2) is 4.5 n layers nearer the backboard, so
// no two legs share a z range (the half layer leaves room for the pin caps), and its ids carry the number n + 1 (crank2 ...).
export const LEG_LAYERS = 4.5;
function legLayers(nLegs) {
  const one = { crank: 1, j: 2, kk: 3, b: 0, c: 1, d: 2, e: 1, f: 0, g: 2, h: 1, i: 0 }, t = {};
  for (let n = 0; n < nLegs; n++) for (const [id, v] of Object.entries(one)) t[id + (n ? n + 1 : '')] = v + LEG_LAYERS * (nLegs - 1 - n);
  return t;
}
export const LAYERS = {
  fourbar: { crank: 0, coupler: 1, rocker: 0 },
  peaucellier: { arm: 0, longA: 2, longB: 3, rhCA: 1, rhCB: 2, rhAP: 0, rhBP: 1 },
  jansen: legLayers(3),
  watt: { crank: 0, coupler: 1, rocker: 0 },
  chebyshev: { crank: 0, coupler: 1, rocker: 2 },
  hoeckens: { crank: 0, coupler: 1, rocker: 0 },
  slidercrank: { crank: 0, rod: 1, slide: 0 },
};

// the (r, z0, z1) runs of one pin, from the bottom up. ls: its links
// sorted by z0. base: 'boss' (ground), 'sleeve' (input) or 'cap'.
function pinSegs(ls, base) {
  const s = [], lo = ls[0].z0;
  if (base === 'boss') s.push({ r: BOSS_R, z0: 0, z1: lo, part: 'boss' });
  else if (base === 'sleeve') s.push({ r: SLEEVE_R, z0: 0, z1: lo });
  else s.push({ r: SLEEVE_R, z0: lo - CAP, z1: lo });
  ls.forEach((l, k) => {
    s.push({ r: PIN_R, z0: l.z0, z1: l.z1, hole: l.id });
    if (k + 1 < ls.length && ls[k + 1].z0 > l.z1) s.push({ r: SLEEVE_R, z0: l.z1, z1: ls[k + 1].z0 });
  });
  const hi = ls[ls.length - 1].z1;
  s.push({ r: SLEEVE_R, z0: hi, z1: hi + CAP });
  return s;
}

// L: makeLinkage(unit). table: { link id: layer }.
// -> { id, links, pins, fixed, hub, depth }
export function makeStack(id, L, table = LAYERS[id]) {
  const r = WIDTH[id] / 2 + BEVEL;
  const links = L.links.map(l => {
    const n = table[l.id], z0 = Z0 + n * PITCH;
    return { id: l.id, from: l.from, to: l.to, via: l.via || [], at: l.at || [], len: l.len, layer: n, r, z0, z1: z0 + THICK };
  });
  const joints = [...new Set(L.links.flatMap(l => [l.from, l.to, ...(l.via || [])]))];   // via: a pin on the bar between its ends
  // the input pin has the sleeve down to the backboard; in the Jansen walker it
  // is the pin of the crank nearest the backboard (the other cranks' pins float)
  const cranks = links.filter(l => l.from === INPUT[id] || (id === 'jansen' && /^O[0-9]*$/.test(l.from)));
  const inJoint = cranks.sort((p, q) => p.z0 - q.z0)[0].from;
  const pins = joints.map(j => {
    const ls = links.filter(l => l.from === j || l.to === j || l.via.includes(j)).sort((a, b) => a.z0 - b.z0);
    const ground = L.ground.includes(j), input = j === inJoint;
    return { joint: j, fixed: ground, sleeve: input, links: ls.map(l => l.id), segs: pinSegs(ls, input ? 'sleeve' : ground && !(id === 'jansen' && j === 'O') ? 'boss' : 'cap') };
  });
  const fixed = [];
  const Q0 = L.pose(0); L.reset();
  if (id === 'jansen') {
    const O = Q0.J.O, Z = Q0.J.Z, dl = Math.hypot(O[0] - Z[0], O[1] - Z[1]);
    const fr = FRAME.w / 2 + BEVEL, len = dl - (HUB.r + fr + 1.5);
    const ux = (O[0] - Z[0]) / dl, uy = (O[1] - Z[1]) / dl;
    fixed.push({ name: 'frame', a: Z, b: [Z[0] + ux * len, Z[1] + uy * len], r: fr, z0: FRAME.z0, z1: FRAME.z1, len, ang: Math.atan2(uy, ux) });
  }
  if (id === 'peaucellier') {
    let y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 720; i++) { const y = L.pose(i / 720 * TAU).J.P[1]; y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    L.reset();
    // one thin line from 10 mm below to 10 mm above the travel of P
    fixed.push({ name: 'rail', a: [L.line, y0 - RAIL_END], b: [L.line, y1 + RAIL_END], r: RAIL_W / 2, z0: 0, z1: 1.2 });
  }
  if (id === 'slidercrank') {
    // two thin guide rails beside the slider, from z 0 to the top of its layer, a little
    // past the stroke at each end
    const sl = links.find(l => l.id === 'slide'), x0 = L.pose(Math.PI).J.S[0], x1 = L.pose(0).J.S[0], e = sl.r + 6;
    for (const sg of [1, -1]) fixed.push({ name: sg > 0 ? 'guide up' : 'guide down', a: [x0 - e, sg * GUIDE.y], b: [x1 + e, sg * GUIDE.y], r: GUIDE.r, z0: 0, z1: sl.z1 });
    L.reset();
  }
  const depth = Math.max(...links.map(l => l.z1)) + CAP;
  return { id, links, pins, fixed, hub: { joint: inJoint, ...HUB }, depth };
}

// Every solid at input angle th: { name, body, a, b, r, z0, z1 }.
// body: a link id, 'pin:J', 'hub', 'ground' (the backboard and the
// frame). fixed marks the solids that never move.
export function solidsAt(st, L, th) {
  const Q = L.pose(th), J = Q.J, out = [];
  for (const l of st.links) out.push({ name: l.id, body: l.id, a: J[l.from], b: J[l.to], r: l.r, z0: l.z0, z1: l.z1 });
  for (const p of st.pins) p.segs.forEach((s, k) => out.push({ name: `pin ${p.joint}`, body: 'pin:' + p.joint, joins: p.links, fixed: p.fixed || p.sleeve, a: J[p.joint], b: J[p.joint], r: s.r, z0: s.z0, z1: s.z1, k }));
  for (const f of st.fixed) out.push({ name: f.name, body: 'ground', fixed: true, a: f.a, b: f.b, r: f.r, z0: f.z0, z1: f.z1 });
  out.push({ name: 'backboard', body: 'ground', fixed: true, board: true, z0: -12, z1: 0 });
  const h = J[st.hub.joint];
  out.push({ name: 'hub', body: 'hub', a: h, b: h, r: st.hub.r, z0: st.hub.z0, z1: st.hub.z1, input: st.hub.joint });
  return out;
}

// the distance between two segments in the plane
function segDist(p, q, s, t) {
  const d1 = [q[0] - p[0], q[1] - p[1]], d2 = [t[0] - s[0], t[1] - s[1]], r = [p[0] - s[0], p[1] - s[1]];
  const a = d1[0] * d1[0] + d1[1] * d1[1], e = d2[0] * d2[0] + d2[1] * d2[1], f = d2[0] * r[0] + d2[1] * r[1];
  let u, v;
  if (a < 1e-12 && e < 1e-12) { u = v = 0; }
  else if (a < 1e-12) { u = 0; v = Math.min(1, Math.max(0, f / e)); }
  else {
    const c = d1[0] * r[0] + d1[1] * r[1];
    if (e < 1e-12) { v = 0; u = Math.min(1, Math.max(0, -c / a)); }
    else {
      const b = d1[0] * d2[0] + d1[1] * d2[1], den = a * e - b * b;
      u = den > 1e-12 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
      v = (b * u + f) / e;
      if (v < 0) { v = 0; u = Math.min(1, Math.max(0, -c / a)); }
      else if (v > 1) { v = 1; u = Math.min(1, Math.max(0, (b - c) / a)); }
    }
  }
  const x = p[0] + d1[0] * u - s[0] - d2[0] * v, y = p[1] + d1[1] * u - s[1] - d2[1] * v;
  return Math.hypot(x, y);
}

// may solids x and y touch by design?
function allowed(x, y, inputLink) {
  if (x.body === y.body) return true;
  if (x.fixed && y.fixed) return true;
  for (const [p, q] of [[x, y], [y, x]]) {
    if (p.joins && p.joins.includes(q.body)) return true;
    if (p.body === 'hub' && (q.body === inputLink || q.body === 'pin:' + p.input || q.board)) return true;
  }
  return false;
}

// The clashing pairs over N input angles: [{ pair, gap, th }], gap the
// worst plane clearance (mm, < 0 is overlap) while the z ranges are
// closer than clr (for the backboard, the z clearance). An empty list is
// a clean stack.
export function clashes(st, L, N = 720, clr = CLR) {
  const inputLink = st.links.find(l => l.from === st.hub.joint || l.to === st.hub.joint).id;
  const worst = new Map();
  L.reset();
  for (let i = 0; i < N; i++) {
    const th = TAU * i / N, S = solidsAt(st, L, th);
    for (let m = 0; m < S.length; m++) for (let n = m + 1; n < S.length; n++) {
      const x = S[m], y = S[n];
      if (allowed(x, y, inputLink)) continue;
      const zg = Math.max(x.z0 - y.z1, y.z0 - x.z1);
      if (zg >= clr) continue;
      // the backboard fills the plane: its clearance is the z clearance
      const g = x.board || y.board ? zg : segDist(x.a, x.b, y.a, y.b) - x.r - y.r;
      if (g >= clr) continue;
      const key = [x.name, y.name].sort().join(' / ');
      const w = worst.get(key);
      if (!w || g < w.gap) worst.set(key, { pair: key, gap: g, th });
    }
  }
  L.reset();
  return [...worst.values()].sort((p, q) => p.pair.localeCompare(q.pair));
}

// Pins that miss part of a link they join: [{ joint, link }]. A pin must
// be one solid with no gap in z, pass through the full z range of each of
// its links, and end in a cap above its top link.
export function pinReach(st) {
  const miss = [];
  for (const p of st.pins) {
    const s = p.segs.slice().sort((a, b) => a.z0 - b.z0);
    for (let k = 1; k < s.length; k++) if (Math.abs(s[k].z0 - s[k - 1].z1) > 1e-9) miss.push({ joint: p.joint, link: 'gap at z ' + s[k - 1].z1 });
    for (const id of p.links) {
      const l = st.links.find(q => q.id === id), top = Math.max(...p.links.map(q => st.links.find(m => m.id === q).z1));
      if (!(s[0].z0 <= l.z0 && s[s.length - 1].z1 >= top + CAP - 1e-9)) miss.push({ joint: p.joint, link: id });
    }
  }
  return miss;
}

// ── camera framing (no DOM; scene.js, main.js and tests.mjs share it) ──────
// The joint envelope over a full input turn, grown by the link half-width.
export function envelope(id, L, n = 720) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { const Q = L.pose(i / n * TAU); for (const k in Q.J) { const [x, y] = Q.J[k]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
  L.reset();
  const g = WIDTH[id] / 2 + BEVEL;
  return { x0, x1, y0, y1, g };
}
// The backboard rectangle and the numbers the camera needs.
export function camBox(id, L, depth) {
  const e = envelope(id, L), j = id === 'jansen', x0 = e.x0 - BOARD_M + (j ? SIDE_TRIM : 0), x1 = e.x1 + BOARD_M - (j ? SIDE_TRIM : 0), y0 = e.y0 - BOARD_M - (j ? GROUND_EXTRA + 10 : 0), y1 = e.y1 + BOARD_M - (j ? TOP_TRIM : 0);   // the board rectangle (scene.js)
  return { x0, x1, y0, y1, c: [(x0 + x1) / 2, (y0 + y1) / 2, depth / 2], hw: (x1 - x0) / 2, hh: (y1 - y0) / 2, R: 0.62 * Math.hypot(x1 - x0, y1 - y0) };
}
// stage.js resize(): the zoom with no panel in the way
export function viewZoom(aspect) {
  const gain = 1 + 0.35 * Math.max(0, Math.min(1, (0.9 - aspect) / 0.4));
  return Math.min(1, Math.max(0.3, Math.min(aspect * gain, 1)));
}
// The orbit distance that puts the whole backboard in view at this aspect:
// the half height or half width of the board, with SLACK for the tilt of the
// view, over the half extent of the view at distance 1.
export const SLACK = 1.22;
export function fitDist(box, aspect, k = 1) {
  const need = Math.max(box.hh, box.hw / aspect) * SLACK;
  return need * viewZoom(aspect) / Math.tan(FOV / 2 * Math.PI / 180) * k;
}
