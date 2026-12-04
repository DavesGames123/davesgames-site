// ============================================================================
//  LINKAGES  ·  scene.js — the parts of each linkage and their pose
// ----------------------------------------------------------------------------
//  build(B, id) makes one linkage with kit.js and returns sc: { pose(theta),
//  box, keys }. The joints come from mech.js, so the bars that main.js
//  moves are the ones the tests check.
//
//  LAYOUT. Parts are made in the linkage plane: the mech.js point (X, Y)
//  is (X, h, -Y) in the B.root frame, h the depth z of layers.js. B.root
//  turns +90 deg about x, so the linkage stands upright on a backboard: Y
//  is up and the layers come toward the viewer (+z).
//    backboard ........ h -12 .. 0, with a cast boss at each ground pivot
//    hub, frame ....... h 0 .. 3, flat on the backboard
//    links ............ in the layers of layers.js LAYERS, 6 mm thick;
//                       links that sweep past each other are in different
//                       layers, so no part goes through another
//    pins ............. one turned solid per joint: r 3.5 in each hole,
//                       washers between its links, a cap at each end
//    trace ............ a tube along the traced path, in front
//    rail ............. Peaucellier: the straight line, a red tube on the path of P
//
//  GREP MAP
//    function bar ............. a link: a slot-ended bar with its holes
//    function pinGeom ......... the turned profile of one pin from its runs
//    function build ........... backboard, links, pins, trace, pose
// ============================================================================
import * as THREE from 'three';
import { slab, rod, poly, lathe, circle } from './kit.js';
import { unit, makeLinkage, traceCurve } from './mech.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeStack, THICK, FRAME, WIDTH, BOARD_M, GROUND_EXTRA, TOP_TRIM, SIDE_TRIM, MOUNT, RAIL_W, GUIDE, BEVEL, INPUT, envelope, camBox } from './layers.js';

// One colour per role: input, output, coupler (the links between), ground.
// The same four colours tint the group names in parts.js GROUP_COLOR.
const MAT = {
  crank: 'pIn', arm: 'pIn',
  coupler: 'pCoupler', rocker: 'pOut', rod: 'pCoupler', slide: 'pOut',
  longA: 'pCoupler', longB: 'pCoupler', rhCA: 'pOut', rhCB: 'pOut', rhAP: 'pOut', rhBP: 'pOut',
  // Jansen: one colour per rigid group. crank orange (input), upper triangle
  // violet (j b d e), knee yellow (kk c f g), foot teal (h i); ground green,
  // the foot tip is the red pen.
  j: 'pCoupler', b: 'pCoupler', d: 'pCoupler', e: 'pCoupler', kk: 'pKnee', c: 'pKnee', f: 'pKnee', g: 'pKnee', h: 'pOut', i: 'pOut',
};
// the legs of the Jansen walker add their number to the ids (crank2, j3)
const base = id => id.replace(/[0-9]+$/, '');

// A hatched mount: a dark disc of radius r with 45-degree bars, flat on the
// backboard, so a ground pivot looks bolted down (the drawing-office
// symbol for a fixed support). Bars are clipped to the disc.
// top: the height of its top face; the wider input mount is 1 mm lower, so
// where it overlaps a neighbour no two top faces are coplanar.
function mountGeoms(r, top = MOUNT.z1) {
  const disc = new THREE.CylinderGeometry(r, r, top - MOUNT.z0, 40); disc.translate(0, (MOUNT.z0 + top) / 2, 0);
  const bars = [], pitch = 6, w = 2.8;
  for (let d = -r + pitch / 2; d < r - 1; d += pitch) {
    const len = 2 * Math.sqrt(Math.max(0, r * r - (Math.abs(d) + w) ** 2)); if (len < 3) continue;
    const g = new THREE.BoxGeometry(len, 0.9, w); g.translate(0, top + 0.25, d); g.rotateY(Math.PI / 4); bars.push(g);
  }
  return { disc, bars: mergeGeometries(bars) };
}
// faint dots on a 10 mm grid over the rectangle, 0.4 mm tall
function dotField(x0, x1, y0, y1, pitch = 10) {
  const gs = [];
  for (let x = Math.ceil(x0 / pitch) * pitch; x <= x1; x += pitch) for (let y = Math.ceil(y0 / pitch) * pitch; y <= y1; y += pitch) {
    const g = new THREE.CylinderGeometry(0.8, 0.8, 0.6, 8); g.translate(x, 0.1, -y); gs.push(g);
  }
  return mergeGeometries(gs);
}
const NAME = {
  fourbar: { crank: 'Crank', coupler: 'Coupler', rocker: 'Rocker' },
  peaucellier: { arm: 'Input arm', longA: 'Long link', longB: 'Long link', rhCA: 'Rhombus link', rhCB: 'Rhombus link', rhAP: 'Rhombus link', rhBP: 'Rhombus link' },
  watt: { crank: 'Input rocker', coupler: 'Coupler', rocker: 'Rocker' },
  chebyshev: { crank: 'Input rocker', coupler: 'Coupler', rocker: 'Rocker' },
  hoeckens: { crank: 'Crank', coupler: 'Coupler', rocker: 'Rocker' },
  slidercrank: { crank: 'Crank', rod: 'Connecting rod', slide: 'Slider' },
  jansen: { crank: 'Crank', j: 'Upper crank link', kk: 'Lower crank link', b: 'Top rocker', c: 'Lower rocker', d: 'Back link', e: 'Upper triangle link', f: 'Knee link', g: 'Knee link', h: 'Foot link', i: 'Shin' },
};
const INFO = { fourbar: id => id, watt: id => id, chebyshev: id => id, hoeckens: id => id, slidercrank: id => id, peaucellier: id => (id.startsWith('rh') ? 'rhombus' : id.startsWith('long') ? 'long' : id), jansen: id => ({ crank: 'crank', j: 'upper', b: 'upper', d: 'upper', e: 'upper', kk: 'knee', c: 'knee', f: 'knee', g: 'knee', h: 'foot', i: 'foot' }[base(id)]) };

// a bar of length len along local +x from (0, 0), width w, thickness t,
// a hole at each x of holes
function bar(len, w, h0, t = THICK, holes = [0, len]) {
  const r = w / 2, s = new THREE.Shape();
  s.moveTo(0, -r); s.lineTo(len, -r); s.absarc(len, 0, r, -Math.PI / 2, Math.PI / 2, false); s.lineTo(0, r); s.absarc(0, 0, r, Math.PI / 2, 3 * Math.PI / 2, false);
  for (const x of holes) s.holes.push(circle(3.6, x, 0));
  return slab(s, h0, t, 0.6);
}

// the slider block: a square of side w with the hole of its pin
function block(w, h0) {
  const r = w / 2, s = new THREE.Shape([[-r, -r], [r, -r], [r, r], [-r, r]].map(q => new THREE.Vector2(...q)));
  s.holes.push(circle(3.6, 0, 0));
  return slab(s, h0, THICK, 0.6);
}

// One turned solid from the (r, z0, z1) runs of a pin, bottom up: no faces
// inside it, so no two of its faces can fight.
function pinGeom(segs) {
  const pts = [];
  for (const g of segs) for (const q of [[g.r, g.z0], [g.r, g.z1]]) {
    const l = pts[pts.length - 1];
    if (!l || l[0] !== q[0] || l[1] !== q[1]) pts.push(q);
  }
  pts.push([0, segs[segs.length - 1].z1], [0, segs[0].z0]);
  return poly(pts, 24);
}

const inPivotOf = id => INPUT[id];

export function build(B, id) {
  const u = unit(id), L = makeLinkage(u), curve = traceCurve(u, 360);
  B.root.rotation.x = Math.PI / 2;
  // bounds of every joint over a full turn
  const { x0, x1, y0, y1 } = envelope(id, L);
  const st = makeStack(id, L), m = BOARD_M, w = WIDTH[id], depth = st.depth;
  const nLay = Math.ceil(1 + Math.max(...st.links.map(l => l.layer))), exStep = nLay > 4 ? 48 / nLay : 12;   // the explode step shrinks with the layers, so the walker stays in frame

  // backboard and ground bosses
  const board = B.part('base', { info: 'base', label: 'Backboard', labelAt: [x1 + m - 30, 0, -(y0 - m + 20)], explode: [0, -50, 0], st: 0, en: 0.5 });
  const J3 = id === 'jansen', yb = y0 - m - (J3 ? GROUND_EXTRA : 0), yt = y1 + m - (J3 ? TOP_TRIM : 0), xl = x0 - m + (J3 ? SIDE_TRIM : 0), xr = x1 + m - (J3 ? SIDE_TRIM : 0);   // the board edges
  const bs = new THREE.Shape([[xl, yb], [xr, yb], [xr, yt], [xl, yt]].map(p => new THREE.Vector2(...p)));
  B.mesh(board, slab(bs, -12, 12, 1.2), 'board');
  B.mesh(board, dotField(xl + 5, xr - 5, yb + 5, yt - 5), 'dot', { pick: false, shadow: false });
  const Q0 = L.pose(0);
  // a cast boss under each ground pin, from the board up to its lowest link
  for (const p of st.pins) for (const g of p.segs) if (g.part === 'boss') {
    const [gx, gy] = Q0.J[p.joint], t = rod(g.r, g.z0, g.z1, 32); t.translate(gx, 0, -gy); B.mesh(board, t, 'pGround');
  }
  // the hatched mount under every ground pivot; the input pivot has the hub
  // on top, so its ring is wider and shows round the hub
  for (const p of st.pins) if (p.fixed) {
    const [gx, gy] = Q0.J[p.joint], mg = (p.joint === inPivotOf(id) ? mountGeoms(MOUNT.rIn, MOUNT.z1 - 1) : mountGeoms(MOUNT.r[id]));
    mg.disc.translate(gx, 0, -gy); mg.bars.translate(gx, 0, -gy);
    B.mesh(board, mg.disc, 'mount'); B.mesh(board, mg.bars, 'pGround');
  }
  const fx = st.fixed.find(f => f.name === 'frame');
  if (fx) {
    // the fixed frame link from the pivot Z toward the crank centre; it
    // stops short of the hub, so the hub turns clear of it
    const fr = B.part('frame', { info: 'frame', label: 'Frame', labelAt: [0, 0, 0], at: [fx.a[0], 0, -fx.a[1]], explode: [0, -20, 0], st: 0, en: 0.5 });
    B.mesh(fr, bar(fx.len, FRAME.w, FRAME.z0, FRAME.z1 - FRAME.z0, [0]), 'pGround');
    fr.spin(fx.ang);
  }
  // slider-crank: two fixed guide rails beside the slider (green, ground)
  st.fixed.filter(f => f.name.startsWith('guide')).forEach((f, n) => {
    const gp = B.part('guide' + n, { info: 'guide', label: n ? null : 'Guide', labelAt: [(f.a[0] + f.b[0]) / 2, f.z1, -f.a[1]], at: [f.a[0], 0, -f.a[1]], explode: [0, -20, 0], st: 0, en: 0.5 });
    B.mesh(gp, bar(f.b[0] - f.a[0], 2 * (f.r - BEVEL), f.z0, f.z1 - f.z0, []), 'pGround');
  });
  if (id === 'peaucellier') {
    const rail = B.part('rail', { info: 'rail', label: 'Straight line', labelAt: [L.line, depth + 6, -(st.fixed.find(f => f.name === 'rail').b[1] + 4)], explode: [0, 20 + nLay * exStep, 0], st: 0.4, en: 1 });
    // one thin line, 10 mm past the travel of P at each end (layers.js)
    // ONE line: the rail is the path of P itself. It is a red tube at the pen
    // height (depth + 6), on x = L.line exactly, 10 mm past P's travel at
    // each end, so the pen rides on it and no second line shows.
    const ra = st.fixed.find(f => f.name === 'rail');
    const lc = new THREE.LineCurve3(new THREE.Vector3(ra.a[0], depth + 6, -ra.a[1]), new THREE.Vector3(ra.b[0], depth + 6, -ra.b[1]));
    B.mesh(rail, new THREE.TubeGeometry(lc, 2, 1.4, 6, false), 'red', { shadow: false });
  }
  // input hub behind the crank (or the arm)
  const inPivot = inPivotOf(id);
  const hub = B.part('hub', { info: 'hub', label: 'Input hub', labelAt: [0, 0, 0], at: [Q0.J[inPivot][0], 0, -Q0.J[inPivot][1]], explode: [0, -25, 0], st: 0, en: 0.5 });
  B.mesh(hub, lathe([[[22, 0], [22, 3], [10, 3], [10, 0]]], 48), 'pIn');
  const spoke = new THREE.BoxGeometry(5, 3.2, 11); spoke.translate(0, 2, 16);
  B.mesh(hub, spoke, 'red');   // a red index bar on the ring, clear of the arm

  // links
  // links: each in its layer; the explode lifts a whole layer at once, so
  // the links of one layer never pass through each other
  const parts = L.links.map((l, i) => {
    const s = st.links[i], nm = NAME[id][base(l.id)];
    const p = B.part('L_' + l.id, { info: INFO[id](l.id), label: i < 3 || id !== 'jansen' ? nm : null, labelAt: [l.len / 2, s.z1, 0], explode: [0, 14 + s.layer * exStep, 0], st: 0.08 * s.layer * 12 / exStep, en: Math.min(1, 0.5 + 0.08 * s.layer * 12 / exStep) });
    B.mesh(p, l.id === 'slide' ? block(w, s.z0) : bar(l.len, w, s.z0, THICK, [0, l.len, ...(l.at || [])]), (MAT[base(l.id)] || 'pCoupler') + (/[0-9]$/.test(l.id) ? 'D' : ''));   // legs 2 and 3 are dimmed
    return { l, p };
  });
  // pins at the moving joints and the ground joints; the boss of a ground
  // pin is on the backboard
  const pins = st.pins.map(q => {
    const p = B.part('pin_' + q.joint, { info: 'pin', explode: [0, 14 + nLay * exStep, 0], st: 0.4, en: 1 });
    B.mesh(p, pinGeom(q.segs.filter(g => g.part !== 'boss')), id === 'jansen' && /[0-9]$/.test(q.joint) ? 'pinD' : 'pin');
    return { nm: q.joint, p };
  });
  // trace and pen
  const tr = B.part('trace', { info: 'trace', label: id === 'peaucellier' ? 'Path of P' : id === 'jansen' ? 'Foot path' : id === 'slidercrank' ? 'Slider path' : 'Coupler curve', labelAt: [curve[0][0], depth + 6, -curve[0][1]], explode: [0, 20 + nLay * exStep, 0], st: 0.4, en: 1 });
  // Peaucellier: the arm swings, so P runs up and back down the same line.
  // Tube only the up run (th -90 .. 90 deg); a full turn makes two tubes on
  // one path, and their faces z-fight.
  // Watt and Chebyshev: the input rocks, so P goes up and back on one path: tube the up run only.
  const rocks = id === 'watt' || id === 'chebyshev';
  const run = id === 'peaucellier' || rocks ? [...curve.slice(270), ...curve.slice(0, 91)] : curve;
  if (id === 'slidercrank') {   // the slider runs on y = 0: one straight tube, 10 mm past the stroke at each end
    const lc = new THREE.LineCurve3(new THREE.Vector3(L.pose(Math.PI).J.S[0] - 10, depth + 6, 0), new THREE.Vector3(L.pose(0).J.S[0] + 10, depth + 6, 0));
    B.mesh(tr, new THREE.TubeGeometry(lc, 2, 1.4, 6, false), 'red', { shadow: false, pick: true });
  } else if (id !== 'peaucellier') {   // Peaucellier: the rail above is the path
  const cp = new THREE.CatmullRomCurve3(run.map(([x, y]) => new THREE.Vector3(x, depth + 6, -y)), !rocks, 'centripetal');
  B.mesh(tr, new THREE.TubeGeometry(cp, 360, 1.4, 6, !rocks), 'red', { shadow: false, pick: true });
  }
  // one red pen on each leg's foot (the other legs' feet run on the same path)
  const pens = (L.traces || [L.trace]).map((tj, n) => {
    const pen = B.part(n ? 'pen' + (n + 1) : 'pen', { info: 'trace', explode: [0, 20 + nLay * exStep, 0], st: 0.4, en: 1 });
    B.mesh(pen, new THREE.SphereGeometry(5, 20, 12), 'red');
    return { tj, pen };
  });
  // Jansen: the ground, a flat green strip along the bottom of the foot path.
  // Its top face is the pen's lowest point, so each foot stands on it. It is
  // in front of the legs, at the height of the pen, and 20 mm past the stride.
  if (id === 'jansen') {
    const gy = Math.min(...curve.map(q => q[1])), gx0 = Math.min(...curve.map(q => q[0])) - 20, gx1 = Math.max(...curve.map(q => q[0])) + 20;
    const gr = B.part('ground', { info: 'ground', label: 'Ground', labelAt: [gx1 - 30, depth + 6, -(gy - 14)], explode: [0, 20 + nLay * exStep, 0], st: 0.4, en: 1 });
    const bx = new THREE.BoxGeometry(gx1 - gx0, 5, 8); bx.translate((gx0 + gx1) / 2, depth + 6, -(gy - 5 + 0.4 - 4));
    B.mesh(gr, bx, 'pGround', { shadow: false });
  }

  const hX = Q0.J[inPivot];
  return {
    pose(th) {
      const Q = L.pose(th);
      for (const { l, p } of parts) {
        const a = Q.J[l.from], b = Q.J[l.to];
        p.root.position.set(a[0], 0, -a[1]);
        p.spin(Math.atan2(b[1] - a[1], b[0] - a[0]));
      }
      for (const { nm, p } of pins) p.root.position.set(Q.J[nm][0], 0, -Q.J[nm][1]);
      for (const { tj, pen } of pens) { const T = Q.J[tj]; pen.root.position.set(T[0], depth + 6, -T[1]); }
      hub.root.position.set(hX[0], 0, -hX[1]); hub.spin(Q.input);
      return Q;
    },
    // world: (X, Y, h) after the turn of B.root
    box: camBox(id, L, depth),
    keys: { input: [hX[0], hX[1], depth], trace: [curve[0][0], curve[0][1], depth] },
    L, curve, depth, stack: st,
    // the foot is on the ground below this height (3% of the stride)
    stanceY: Math.min(...curve.map(q => q[1])) + 0.03 * (Math.max(...curve.map(q => q[0])) - Math.min(...curve.map(q => q[0]))),
  };
}
