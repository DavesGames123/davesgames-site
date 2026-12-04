// ============================================================================
//  LINKAGES  ·  mech.js — joint positions of three planar linkages (no DOM)
// ----------------------------------------------------------------------------
//  No DOM and no THREE: tests.mjs runs this file in Node. Units are mm and
//  rad, in the plane of the linkage (X right, Y up). Every joint comes from
//  circle-circle intersections. Each circle pair has two answers; solve()
//  takes the branch that the unit asks for at the first call, then the
//  answer nearest the last one, so the linkage never flips through a
//  singular pose.
//
//  FOUR-BAR (crank-rocker)
//    Ground O2 = (0, 0), O4 = (d, 0). Crank a, coupler b, rocker c.
//    Grashof: s + l <= p + q, and the shortest link is the crank, so the
//    crank turns fully and the rocker swings. The coupler point P is fixed
//    on the coupler (u along A->B, v across it): it traces the coupler curve.
//
//  PEAUCELLIER-LIPKIN (exact straight line)
//    Fixed pivots O = (0, 0) and O1 = (r, 0). The input arm O1 C has length
//    r, so C runs on a circle through O. Two long links O A = O B = L and a
//    rhombus C A P B of side s. Then OC * OP = L^2 - s^2 (an inversion in a
//    circle), and the inverse of a circle through O is a straight line: P
//    moves on x = (L^2 - s^2) / (2 r) exactly. The arm swings +-SWING.
//
//  JANSEN LEG (Theo Jansen's numbers, scale k)
//    Crank centre O = (0, 0), crank m. Fixed pivot Z = (-a, -l). Links
//    b c d e f g h i j k as in Jansen's drawing. The foot G moves on a flat
//    stance stroke at the bottom and lifts on the way back.
//
//  WATT'S LINKAGE (near-straight line, rocking input)
//    Two equal rockers r on ground pivots O2 = (-r, c/2) and O4 = (r, -c/2),
//    a coupler c between their ends A and B. The input rocker swings +-SWING
//    about the horizontal; P is the coupler midpoint and runs near a vertical line.
//
//  CHEBYSHEV'S LINKAGE (near-straight line, rocking input)
//    Four-bar 4:5:2:5 (ground, input rocker, coupler, output rocker) scaled by k.
//    The input rocker swings between acos(4/5) and acos(-1/5) from the horizontal;
//    P is the coupler midpoint.
//
//  HOECKEN'S LINKAGE (near-straight line, full crank)
//    Four-bar 2:1:2.5:2.5 (ground, crank, coupler to B, rocker) scaled by k. The
//    coupler runs on past B to P, so that A-B and B-P are equal: P is at 5 on
//    the A->B line. B is a pin on the coupler, not its end.
//
//  SLIDER-CRANK
//    Crank r about O, rod l from the crank pin A to the slider S, which runs on
//    the guide y = 0. S comes from a circle-line meeting (circleLine); the stroke is 2r.
//
//  GREP MAP
//    export const UNITS ......... the units and their numbers
//    function solve ............. a circle-circle joint with a branch memory
//    export function makeLinkage  (unit) -> { pose(theta), links, pins }
//    export function circle2 .... both intersections of two circles
//    export function circleLine . the far intersection of a circle and a horizontal line
// ============================================================================

export const TAU = Math.PI * 2;
const D = Math.PI / 180;

export const UNITS = [
  { id: 'fourbar', name: 'Four-bar', kind: 'Crank-rocker · coupler curve', a: 40, b: 120, c: 80, d: 100, u: 70, v: 45 },
  { id: 'peaucellier', name: 'Peaucellier', kind: 'Exact straight line · 1864', r: 50, L: 140, s: 80, SWING: 75 * D },
  { id: 'jansen', name: 'Jansen walker', kind: 'Strandbeest · three legs on one crank', k: 2.6, legs: [0, 120, 240],
    J: { a: 38, b: 41.5, c: 39.3, d: 40.1, e: 55.8, f: 39.4, g: 36.7, h: 65.7, i: 49, j: 50, k: 61.9, l: 7.8, m: 15 } },
];

// Added units: the numbers are the ratios of the sources (see parts.js) times a scale k, in mm.
UNITS.push(
  { id: 'watt', name: "Watt's", kind: 'Near-straight line · rocking input', k: 70, r: 70, c: 70, SWING: 20 * D },
  { id: 'chebyshev', name: "Chebyshev's", kind: 'Near-straight line · 4:5:2:5', k: 20, d: 80, a: 100, b: 40, c: 100, u: 20, v: 0, LO: Math.acos(4 / 5), HI: Math.acos(-1 / 5) },
  { id: 'hoeckens', name: "Hoecken's", kind: 'Near-straight line · full crank', k: 40, d: 80, a: 40, b: 100, c: 100, u: 200, v: 0 },
  { id: 'slidercrank', name: 'Slider-crank', kind: 'Rotation to a straight stroke', r: 40, l: 140 },
);
export const unit = id => UNITS.find(u => u.id === id);

export function circle2(p1, r1, p2, r2) {
  const dx = p2[0] - p1[0], dy = p2[1] - p1[1], d = Math.hypot(dx, dy);
  if (d > r1 + r2 + 1e-9 || d < Math.abs(r1 - r2) - 1e-9 || d === 0) return null;
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const mx = p1[0] + a * dx / d, my = p1[1] + a * dy / d;
  return [[mx + h * dy / d, my - h * dx / d], [mx - h * dy / d, my + h * dx / d]];
}

// The intersection of the circle (centre p, radius r) with the line y = y0 that has the larger x.
export function circleLine(p, r, y0) {
  const h = r * r - (y0 - p[1]) ** 2;
  return h < 0 ? null : [p[0] + Math.sqrt(h), y0];
}

// A joint solver with memory. pick(first two answers) chooses at the first
// call; later calls take the answer nearest the last one.
function solve(pick) {
  let last = null;
  const f = (p1, r1, p2, r2) => {
    const s = circle2(p1, r1, p2, r2);
    if (!s) return last;
    const q = last ? (Math.hypot(s[0][0] - last[0], s[0][1] - last[1]) <= Math.hypot(s[1][0] - last[0], s[1][1] - last[1]) ? s[0] : s[1]) : pick(s);
    last = q;
    return q;
  };
  f.reset = () => { last = null; };
  return f;
}
const hi = s => (s[0][1] >= s[1][1] ? s[0] : s[1]);
const lo = s => (s[0][1] < s[1][1] ? s[0] : s[1]);
const left = s => (s[0][0] < s[1][0] ? s[0] : s[1]);
const ang = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]);

// links: [{ id, from, to, len }] (joint names); pins: joint names;
// pose(theta) -> { J: joints by name, angle: link angles by id, ... }
export function makeLinkage(u) {
  if (u.id === 'fourbar') {
    const B = solve(hi), O2 = [0, 0], O4 = [u.d, 0];
    return {
      links: [{ id: 'crank', from: 'O2', to: 'A', len: u.a }, { id: 'coupler', from: 'A', to: 'B', len: u.b }, { id: 'rocker', from: 'O4', to: 'B', len: u.c }],
      ground: ['O2', 'O4'], trace: 'P',
      pose(th) {
        const A = [u.a * Math.cos(th), u.a * Math.sin(th)];
        const Bp = B(A, u.b, O4, u.c);
        const t = ang(A, Bp), P = [A[0] + u.u * Math.cos(t) - u.v * Math.sin(t), A[1] + u.u * Math.sin(t) + u.v * Math.cos(t)];
        return { J: { O2, O4, A, B: Bp, P }, input: th, out: ang(O4, Bp) };
      },
      reset() { B.reset(); },
    };
  }
  if (u.id === 'peaucellier') {
    const O = [0, 0], O1 = [u.r, 0];
    return {
      links: [{ id: 'arm', from: 'O1', to: 'C', len: u.r }, { id: 'longA', from: 'O', to: 'A', len: u.L }, { id: 'longB', from: 'O', to: 'B', len: u.L },
        { id: 'rhCA', from: 'C', to: 'A', len: u.s }, { id: 'rhCB', from: 'C', to: 'B', len: u.s }, { id: 'rhAP', from: 'A', to: 'P', len: u.s }, { id: 'rhBP', from: 'B', to: 'P', len: u.s }],
      ground: ['O', 'O1'], trace: 'P', line: (u.L * u.L - u.s * u.s) / (2 * u.r),
      pose(th) {
        // the arm swings about O1 between -SWING and +SWING as th turns
        const phi = u.SWING * Math.sin(th);
        const C = [u.r + u.r * Math.cos(phi), u.r * Math.sin(phi)];
        const s = circle2(O, u.L, C, u.s);
        // A on the left of O->C, B on the right, always
        const cx = (p) => (C[0] - O[0]) * (p[1] - O[1]) - (C[1] - O[1]) * (p[0] - O[0]);
        const A = cx(s[0]) > 0 ? s[0] : s[1], Bq = A === s[0] ? s[1] : s[0];
        const P = [A[0] + Bq[0] - C[0], A[1] + Bq[1] - C[1]];
        return { J: { O, O1, C, A, B: Bq, P }, input: phi, out: P[1] };
      },
      reset() {},
    };
  }
  if (u.id === 'watt') {
    const B = solve(lo), O2 = [-u.r, u.c / 2], O4 = [u.r, -u.c / 2];
    return {
      links: [{ id: 'crank', from: 'O2', to: 'A', len: u.r }, { id: 'coupler', from: 'A', to: 'B', len: u.c }, { id: 'rocker', from: 'O4', to: 'B', len: u.r }],
      ground: ['O2', 'O4'], trace: 'P',
      pose(th) {
        const phi = u.SWING * Math.sin(th), A = [O2[0] + u.r * Math.cos(phi), O2[1] + u.r * Math.sin(phi)];
        const Bp = B(A, u.c, O4, u.r), P = [(A[0] + Bp[0]) / 2, (A[1] + Bp[1]) / 2];
        return { J: { O2, O4, A, B: Bp, P }, input: phi, out: ang(O4, Bp) };
      },
      reset() { B.reset(); },
    };
  }
  if (u.id === 'chebyshev' || u.id === 'hoeckens') {
    // a four-bar with the coupler point on the A->B line (v across). Chebyshev: the input
    // rocker swings between LO and HI. Hoecken: the crank turns fully, and the coupler is
    // the bar A-P with the rocker pinned at B on it.
    const cheb = u.id === 'chebyshev', B = solve(cheb ? hi : lo), O2 = [0, 0], O4 = [u.d, 0];
    let lastB = null;
    return {
      links: [{ id: 'crank', from: 'O2', to: 'A', len: u.a },
        cheb ? { id: 'coupler', from: 'A', to: 'B', len: u.b } : { id: 'coupler', from: 'A', to: 'P', len: u.u, via: ['B'], at: [u.b] },
        { id: 'rocker', from: 'O4', to: 'B', len: u.c }],
      ground: ['O2', 'O4'], trace: 'P',
      pose(th) {
        const phi = cheb ? (u.LO + u.HI) / 2 + (u.HI - u.LO) / 2 * Math.sin(th) : th;
        const A = [u.a * Math.cos(phi), u.a * Math.sin(phi)];
        // Chebyshev rocks to dead points where A, B and O4 are in line, and a memory solver may leave one
        // of them in the mirror assembly. So B is chosen by its side: the answer with
        // cross(B - A, O4 - A) < 0, the assembly that the rocker has when it starts at the lower limit.
        let Bp;
        if (cheb) {
          const q = circle2(A, u.b, O4, u.c), cr = p => (p[0] - A[0]) * (O4[1] - A[1]) - (p[1] - A[1]) * (O4[0] - A[0]);
          Bp = q ? (cr(q[0]) <= cr(q[1]) ? q[0] : q[1]) : lastB;
          lastB = Bp;
        } else Bp = B(A, u.b, O4, u.c);
        const t = ang(A, Bp), P = [A[0] + u.u * Math.cos(t) - u.v * Math.sin(t), A[1] + u.u * Math.sin(t) + u.v * Math.cos(t)];
        return { J: { O2, O4, A, B: Bp, P }, input: phi, out: ang(O4, Bp) };
      },
      reset() { B.reset(); lastB = null; },
    };
  }
  if (u.id === 'slidercrank') {
    const O = [0, 0];
    return {
      links: [{ id: 'crank', from: 'O', to: 'A', len: u.r }, { id: 'rod', from: 'A', to: 'S', len: u.l }, { id: 'slide', from: 'S', to: 'S', len: 0 }],
      ground: ['O'], trace: 'S', stroke: 2 * u.r, guideY: 0,
      pose(th) {
        const A = [u.r * Math.cos(th), u.r * Math.sin(th)], S = circleLine(A, u.l, 0);
        return { J: { O, A, S }, input: th, out: S[0] };
      },
      reset() {},
    };
  }
  // Jansen: one leg per phase on ONE crank (the same O and Z). Leg 0 keeps the
  // plain names; the other legs add their number to every moving joint and
  // link (C2, G2, j2 ...).
  const legs = (u.legs || [0]).map((deg, n) => jansenLeg(u, deg * D, n ? String(n + 1) : ''));
  const first = legs[0];
  return {
    links: legs.flatMap(g => g.links), ground: first.ground, trace: 'G', traces: legs.map(g => 'G' + g.sfx), phases: legs.map(g => g.phase), J: first.J,
    pose(th) {
      const Q = first.pose(th), J = { ...Q.J };
      for (const g of legs.slice(1)) Object.assign(J, g.pose(th).J);
      return { J, input: th, out: Q.out };
    },
    reset() { legs.forEach(g => g.reset()); },
  };
}

// One Jansen leg, its crank turned `phase` ahead of the input angle. Phase 0
// is the single leg. sfx is added to the names of the moving joints and links.
function jansenLeg(u, phase, sfx) {
  const k = u.k, J = Object.fromEntries(Object.entries(u.J).map(([n, v]) => [n, v * k]));
  const Z = [-J.a, -J.l], O = [0, 0], s = n => n + sfx;
  const sB = solve(hi), sD = solve(lo), sE = solve(left), sF = solve(left), sG = solve(lo);
  let last = sfx ? 0 : null;   // the crank angle of the last solve; a shifted leg starts from angle 0
  const solveAt = a => {
    const C = [J.m * Math.cos(a), J.m * Math.sin(a)];
    const B = sB(C, J.j, Z, J.b), Dp = sD(C, J.k, Z, J.c), E = sE(B, J.e, Z, J.d), F = sF(E, J.f, Dp, J.g), G = sG(F, J.h, Dp, J.i);
    return { C, B, D: Dp, E, F, G };
  };
  return {
    sfx, phase,
    links: [{ id: s('crank'), from: s('O'), to: s('C'), len: J.m }, { id: s('j'), from: s('C'), to: s('B'), len: J.j }, { id: s('kk'), from: s('C'), to: s('D'), len: J.k },
      { id: s('b'), from: 'Z', to: s('B'), len: J.b }, { id: s('c'), from: 'Z', to: s('D'), len: J.c }, { id: s('d'), from: 'Z', to: s('E'), len: J.d }, { id: s('e'), from: s('B'), to: s('E'), len: J.e },
      { id: s('f'), from: s('E'), to: s('F'), len: J.f }, { id: s('g'), from: s('D'), to: s('F'), len: J.g }, { id: s('h'), from: s('F'), to: s('G'), len: J.h }, { id: s('i'), from: s('D'), to: s('G'), len: J.i }],
    ground: ['O', 'Z'], J,
    pose(th) {
      // A big jump of the input (more than 2 deg) is walked in 1 deg steps, so
      // the branch memory of solve() cannot flip. A shifted leg starts from 0.
      const a1 = th + phase;
      if (last !== null) {
        let d = a1 - last; d -= TAU * Math.round(d / TAU);
        if (Math.abs(d) > 2 * D) { const n = Math.ceil(Math.abs(d) / D); for (let k = 1; k < n; k++) solveAt(last + d * k / n); }
      }
      last = a1;
      const q = solveAt(th + phase);
      return { J: { O, Z, ...(sfx ? { [s('O')]: O } : {}), [s('C')]: q.C, [s('B')]: q.B, [s('D')]: q.D, [s('E')]: q.E, [s('F')]: q.F, [s('G')]: q.G }, input: th, out: q.G[1] };
    },
    reset() { [sB, sD, sE, sF, sG].forEach(f => f.reset()); last = sfx ? 0 : null; },
  };
}

// The trace curve over one input turn: N points of the trace joint.
export function traceCurve(u, N = 360) {
  const L = makeLinkage(u), pts = [];
  for (let i = 0; i < N; i++) pts.push(L.pose(TAU * i / N).J[L.trace]);
  return pts;
}
