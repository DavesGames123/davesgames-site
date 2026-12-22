// ============================================================================
//  TYPEWRITER MECHANISM  ·  mechanism.js — the machine as pure logic
// ----------------------------------------------------------------------------
//  A generic, unbranded manual front-strike typewriter. No DOM, no three.js:
//  main.js and scene.js read it, tests.mjs runs it in node.
//
//  What lives here
//    - the key map: 43 character keys (digits, letters, - = ; ' , . /), each
//      with a lower and an upper character and its own typebar in the basket
//    - the geometry numbers of the linkage (mm), shared with scene.js
//    - the timing of one stroke: key lever -> link and bell crank -> typebar
//      swing -> ribbon lifts -> print -> escapement half step 1 -> springs
//      return everything -> escapement half step 2
//    - the Machine: a clock (machine time, in seconds), the strokes in flight,
//      the carriage column, line, paper text, shift, jams, margin and bell
//
//  The clock is machine time. main.js advances it by dt * speed, so slow
//  motion only changes the speed and every ordering stays the same.
//
//  THE LINKAGE (rigid: no part changes length)
//    All 43 bar planes contain one axis: the platen normal at the printing
//    point (AX). At the strike every bar lies in the plane tangent to the
//    platen, so every slug meets the paper flat. The bar pivots sit on a half
//    circle of radius L in that plane (the segment). Behind each pivot a heel
//    arm drives, through a link, a sublever (bell crank) of the same arm
//    length. The other sublever arm pulls a rod down to the key lever. The
//    sublever angle and the lever angle are solved from the fixed lengths.
//    The heel arm points in toward the basket axis, so every heel link is
//    inside all the pull rods. Alternate trains (even, odd bar) are staggered:
//    TIER_LINK and TIER_ATT keep neighbouring rods apart.
//
//  GREP MAP
//    export const KEYS ............ the 43 character keys
//    export const GEO ............. linkage geometry numbers (mm, rad)
//    export const T ............... stroke timing (s)
//    export function typebarAngle . bar angle from progress p (0..1)
//    export function linkFor ...... fixed data of one key's linkage
//    export function solveLinkage . every joint position at p and shift
//    export function slugFace ..... where a slug face is (world mm)
//    export function barGap ....... distance between two typebars
//    export function shiftLink .... shift lever, rod and segment lug
//    export const ESC ............. escapement rack and dog geometry
//    export function rockAt ....... rocker state of one stroke
//    export function strokeAt ..... lever / bar / ribbon values at a time
//    export class Machine ......... press, release, step, snapshot, drain
//    Machine.keyDown .............. new stroke, block rule
//    Machine.resolveJams .......... stop any two bars that would meet
//    Machine.step ................. print, escapement, return, bell events
//    Machine.snapshot ............. the values scene.js poses from
//    export function keyFromEvent . event.code / event.key -> key code
// ============================================================================

export const PITCH = 3.2;       // one escapement step (mm)
export const MAXCOL = 60;       // the right margin stop: columns 0..59 print
export const BELL_COL = 54;     // the bell rings when the carriage reaches this column
export const LINE = 8;          // line space (mm)
export const MAXLINE = 26;      // last line on the sheet

const ROWS = [
  { off: 0,    lo: '1234567890-=', hi: '!@#$%^&*()_+', codes: ['Digit1','Digit2','Digit3','Digit4','Digit5','Digit6','Digit7','Digit8','Digit9','Digit0','Minus','Equal'] },
  { off: 0.5,  lo: 'qwertyuiop',   hi: 'QWERTYUIOP',   codes: ['KeyQ','KeyW','KeyE','KeyR','KeyT','KeyY','KeyU','KeyI','KeyO','KeyP'] },
  { off: 0.75, lo: "asdfghjkl;'",  hi: 'ASDFGHJKL:"',  codes: ['KeyA','KeyS','KeyD','KeyF','KeyG','KeyH','KeyJ','KeyK','KeyL','Semicolon','Quote'] },
  { off: 1.25, lo: 'zxcvbnm,./',   hi: 'ZXCVBNM<>?',   codes: ['KeyZ','KeyX','KeyC','KeyV','KeyB','KeyN','KeyM','Comma','Period','Slash'] },
];
export const KEY_PITCH = 19;
export const ROW_Z = [122, 141, 160, 179];       // key button z per row (front is +z)
export const ROW_Y = [-100, -110, -120, -130];   // key top height per row (back row highest)
export const SPACE_Z = 200;

// the typebars sit in the basket in order of the key x position, left to right.
// The half angle is 75 deg: beyond 75.6 an end heel link enters the platen.
export const KEYS = [];
ROWS.forEach((R, r) => R.codes.forEach((code, c) => {
  KEYS.push({ code, lo: R.lo[c], hi: R.hi[c], row: r, x: (c + R.off - 5.5) * KEY_PITCH, y: ROW_Y[r], z: ROW_Z[r], idx: 0, phi: 0 });
}));
{
  const order = KEYS.slice().sort((a, b) => a.x - b.x || a.row - b.row);
  order.forEach((k, i) => { k.idx = i; k.phi = (-75 + 150 * i / (order.length - 1)) * Math.PI / 180; });
}
export const KEY_BY_CODE = Object.fromEntries(KEYS.map(k => [k.code, k]));
export const NBARS = KEYS.length;

// keys that are not character keys
export const EXTRA = {
  Space:      { code: 'Space',      kind: 'space', x: 2.4,   y: -138, z: SPACE_Z, label: 'space' },
  ShiftLeft:  { code: 'ShiftLeft',  kind: 'shift', x: -123, y: ROW_Y[3], z: ROW_Z[3], label: 'shift' },
  ShiftRight: { code: 'ShiftRight', kind: 'shift', x: 128,  y: ROW_Y[3], z: ROW_Z[3], label: 'shift' },
  Backspace:  { code: 'Backspace',  kind: 'back',  x: 136,  y: ROW_Y[0], z: ROW_Z[0], label: 'back' },
  Enter:      { code: 'Enter',      kind: 'enter', x: 144,  y: ROW_Y[2], z: ROW_Z[2], label: 'return' },
};
export const KIND = code => KEY_BY_CODE[code] ? 'char' : EXTRA[code] ? EXTRA[code].kind : null;

export function charFor(code, shifted) {
  const k = KEY_BY_CODE[code];
  if (k) return shifted ? k.hi : k.lo;
  if (code === 'Space') return ' ';
  return null;
}

const CHAR_TO_KEY = {};
KEYS.forEach(k => { CHAR_TO_KEY[k.lo] = k.code; CHAR_TO_KEY[k.hi] = k.code; });
// an event-like object { code, key } -> a key code of this machine, or null
export function keyFromEvent(e) {
  const code = e.code;
  if (code && (KEY_BY_CODE[code] || EXTRA[code])) return code;
  if (code === 'NumpadEnter') return 'Enter';
  const ch = e.key;
  if (ch === ' ') return 'Space';
  if (ch === 'Enter') return 'Enter';
  if (ch === 'Backspace') return 'Backspace';
  if (ch === 'Shift') return code === 'ShiftRight' ? 'ShiftRight' : 'ShiftLeft';
  if (ch && ch.length === 1 && CHAR_TO_KEY[ch]) return CHAR_TO_KEY[ch];
  return null;
}
// keys whose default action would scroll the page, open quick find or go back
export const PREVENT_DEFAULT = new Set(['Space', 'Backspace', 'Quote', 'Slash', 'Enter', 'Tab']);

// ── linkage geometry (mm)
const D = Math.PI / 180;
export const PSI = -15 * D;                             // the printing point is 15 deg below the platen axis
export const AX = [0, Math.sin(PSI), Math.cos(PSI)];    // platen normal at the print point, out toward the typist
export const DN = [0, -Math.cos(PSI), Math.sin(PSI)];   // down the tangent plane (at right angles to AX)
export const GEO = {
  L: 110,                     // typebar: pivot to slug, and the segment radius
  H0: 4.5,                    // bar centre line stands this far off the paper at the strike
  TH_REST: [75 * D, 68 * D],  // bar angle from the strike position at rest (even, odd bar: a stepped rest)
  BAR_HALF: 0.8,              // half thickness of a typebar (its thickest, at the pivot)
  CAP: 4.5,                   // upper-case face above the lower-case face on the slug
  SHIFT: 4.5,                 // the segment drops this far when shifted (= CAP)
  HEEL: 13,                   // heel arm, and the matching sublever arm
  GAM: 220 * D,               // heel arm angle: GAM - bar angle (the arm points in, toward the basket axis)
  LINK: 36,                   // heel link length (= pivot to sublever pivot)
  PLATEN_R: 24,               // rubber radius; the print point is PAPER_T outside it
  PAPER_T: 0.6,
  KEY_DIP: 13,                // every character key drops this far
  LEVER_Y: -172, FUL_Z: -150, // key lever height at rest, fulcrum rod
  LANE: 0,                      // lever lane: 0 = under the sublever, 1 = straight back from the key
  ATT_Z: -60,                 // z where the sublever rod meets the lever
  TIER_ATT: [0, -20],         // alternate levers: the rod meets them this much further back (even, odd bar)
  TIER_LINK: [0, 6],          // alternate sublevers: this much deeper, so the heel link is this much longer
  UNI_Z: -80,                 // universal bar under the levers
};
const PR = GEO.PLATEN_R + GEO.PAPER_T;
export const PLATEN_AXIS = [0, -PR * AX[1], -PR * AX[2]];   // [x, y, z] of the platen axis

const add = (...v) => v.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const vec = { add, mul, sub, dot };

// solve a cos(x) + b sin(x) = c, the root nearest to guess
function solveTrig(a, b, c, guess) {
  const r = Math.hypot(a, b), base = Math.atan2(b, a), d = Math.acos(Math.max(-1, Math.min(1, c / r)));
  const wrap = x => guess + Math.atan2(Math.sin(x - guess), Math.cos(x - guess));
  const u = wrap(base + d), v = wrap(base - d);
  return Math.abs(u - guess) < Math.abs(v - guess) ? u : v;
}

export const typebarAngle = (p, rest = GEO.TH_REST[0]) => rest * (1 - p);
export const restAngle = k => GEO.TH_REST[k.idx % 2];

// the point at (r: out from the axis, w: along AX, q: sideways) in the bar plane at phi
export function planeBasis(phi) {
  const s = Math.sin(phi), c = Math.cos(phi);
  const r = add([s, 0, 0], mul(DN, c)), q = add([c, 0, 0], mul(DN, -s));
  return { r, w: AX, q, at: (u, w, t = 0) => add(mul(r, u), mul(AX, w), mul(q, t)) };
}
export const leverY = (delta, z, y = 0) => [GEO.LEVER_Y + y * Math.cos(delta) - (z - GEO.FUL_Z) * Math.sin(delta),
  GEO.FUL_Z + y * Math.sin(delta) + (z - GEO.FUL_Z) * Math.cos(delta)];   // [y, z] of a lever point
// lever angle (positive = front goes down) that drops the lever surface at (y above the lever, z) by dip
export const leverAngleForDip = (dip, y, z) => { const dz = z - GEO.FUL_Z; return solveTrig(y, -dz, y - dip, 0); };

const LINKS = new Map();
export function linkFor(k) {
  let K = LINKS.get(k.code);
  if (K) return K;
  const B = planeBasis(k.phi), { L, H0, HEEL, GAM } = GEO;
  const LINK = GEO.LINK + GEO.TIER_LINK[k.idx % 2], attZ = GEO.ATT_Z + GEO.TIER_ATT[k.idx % 2];
  const rest = restAngle(k), beta0 = GAM - rest, beta1 = GAM;
  const C = B.at(L, H0 - LINK);
  // the key arm points so that its pin moves as nearly straight down as this plane allows
  const kap = Math.atan2(-AX[1], -DN[1] * Math.cos(k.phi));
  const alpha0 = kap - Math.PI / 2 - (beta1 - beta0) / 2;
  const att = attZ - GEO.FUL_Z, keyUp = k.y - GEO.LEVER_Y;
  const dmax = leverAngleForDip(GEO.KEY_DIP, keyUp, k.z);
  const pinAt = (a1, beta) => { const al = alpha0 + (beta - beta0); return add(C, mul(B.r, a1 * Math.cos(al)), mul(AX, a1 * Math.sin(al))); };
  // The lever runs in its own lane under its sublever, so that the rods do not
  // cross. A bent stem at the front takes the lane to the key.
  let lane = C[0], a1 = 6, attAt, angleAt;
  for (let pass = 0; pass < 3; pass++) {
    const F = [lane, GEO.LEVER_Y, GEO.FUL_Z];
    attAt = d => [F[0], GEO.LEVER_Y - att * Math.sin(d), GEO.FUL_Z + att * Math.cos(d)];
    angleAt = (pin, len) => { const E = sub(F, pin); return solveTrig(E[2] * att, -E[1] * att, (len * len - dot(E, E) - att * att) / 2, 0); };
    // the key arm length that gives every key the same dip
    let lo = 1, hi = 40;
    for (let i = 0; i < 50; i++) {
      a1 = (lo + hi) / 2;
      const len = dist(attAt(0), pinAt(a1, beta0)), d = angleAt(pinAt(a1, beta1), len);
      if (d > dmax) hi = a1; else lo = a1;
    }
    a1 = (lo + hi) / 2;
    if (pass < 2) lane = GEO.LANE * k.x + (1 - GEO.LANE) * pinAt(a1, (beta0 + beta1) / 2)[0];
  }
  K = { k, B, C, lane, link: LINK, attZ, rest, beta0, a1, alpha0, rodLen: dist(attAt(0), pinAt(a1, beta0)), dmax, pinAt, attAt, angleAt };
  LINKS.set(k.code, K);
  return K;
}

// every joint of one key's linkage at bar progress p (0 rest .. 1 strike) and shift (0..1)
export function solveLinkage(k, p = 0, shift = 0) {
  const K = linkFor(k), B = K.B, LINK = K.link, { L, H0, HEEL, GAM } = GEO;
  const th = typebarAngle(p, K.rest), S = mul(DN, shift * GEO.SHIFT);
  const P = add(B.at(L, H0), S);
  const heel = add(P, mul(B.r, HEEL * Math.cos(GAM - th)), mul(AX, HEEL * Math.sin(GAM - th)));
  const E = sub(K.C, heel);
  const beta = solveTrig(dot(E, B.r), dot(E, AX), (LINK * LINK - dot(E, E) - HEEL * HEEL) / (2 * HEEL), GAM - th);
  const pin2 = add(K.C, mul(B.r, HEEL * Math.cos(beta)), mul(AX, HEEL * Math.sin(beta)));
  const pin1 = K.pinAt(K.a1, beta);
  const delta = K.angleAt(pin1, K.rodLen);
  return { th, beta, pivot: P, heel, pin2, pin1, crank: K.C, delta, att: K.attAt(delta) };
}

// world position of a slug face: upper false = lower-case, true = the face CAP above it
export function slugFace(k, p, shift = 0, upper = false) {
  const B = planeBasis(k.phi), { L, H0, CAP } = GEO, th = typebarAngle(p, restAngle(k));
  const c = Math.cos(th), s = Math.sin(th);
  const eL = add(mul(B.r, -c), mul(AX, s)), eN = add(mul(B.r, -s), mul(AX, -c));
  let q = add(B.at(L, H0), mul(DN, shift * GEO.SHIFT), mul(eL, L), mul(eN, H0));
  if (upper) q = add(q, mul(eL, CAP * Math.cos(k.phi)), mul(B.q, CAP * Math.sin(k.phi)));
  return q;
}

// ── bar contact: a typebar is a capsule about its centre line, pivot to slug.
//    Every bar passes through the one guide, so any two can meet there.
const barLine = (k, p) => {
  const B = planeBasis(k.phi), th = typebarAngle(p, restAngle(k)), P = B.at(GEO.L, GEO.H0);
  return [P, add(P, mul(B.r, -GEO.L * Math.cos(th)), mul(AX, GEO.L * Math.sin(th)))];
};
const unit = x => x < 0 ? 0 : x > 1 ? 1 : x;
// distance between the centre lines of the bars of keys a and b at progress pa and pb
export function barGap(a, pa, b, pb) {
  const [p1, q1] = barLine(a, pa), [p2, q2] = barLine(b, pb);
  const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), l1 = dot(d1, d1), l2 = dot(d2, d2), f = dot(d2, r), c = dot(d1, r), m = dot(d1, d2), den = l1 * l2 - m * m;
  let s = den > 1e-9 ? unit((m * f - c * l2) / den) : 0, t = (m * s + f) / l2;
  if (t < 0) { t = 0; s = unit(-c / l1); } else if (t > 1) { t = 1; s = unit((m - c) / l1); }
  return dist(add(p1, mul(d1, s)), add(p2, mul(d2, t)));
}

// ── shift: each shift key lever is joined to the segment by a rod of fixed
//    length, so the lever angle follows the segment height
export const SHIFT_LUG = { ShiftLeft: -1, ShiftRight: 1 };
const SHIFTS = new Map();
export function shiftLink(code) {
  let K = SHIFTS.get(code);
  if (K) return K;
  const e = EXTRA[code], side = SHIFT_LUG[code];
  const lug0 = [side * 122, -8, 2];                     // the lug on the end of the segment
  const lugAt = s => add(lug0, mul(DN, s * GEO.SHIFT));
  const dmax = leverAngleForDip(GEO.KEY_DIP, e.y - GEO.LEVER_Y, e.z);
  const F = [e.x, GEO.LEVER_Y, GEO.FUL_Z];
  const attAt = (att, d) => [F[0], F[1] - att * Math.sin(d), F[2] + att * Math.cos(d)];
  const angleAt = (att, s, len) => { const E = sub(F, lugAt(s)); return solveTrig(E[2] * att, -E[1] * att, (len * len - dot(E, E) - att * att) / 2, 0); };
  let lo = 40, hi = 260;
  for (let i = 0; i < 50; i++) { const att = (lo + hi) / 2, len = dist(attAt(att, 0), lug0); if (angleAt(att, 1, len) > dmax) lo = att; else hi = att; }
  const att = (lo + hi) / 2, len = dist(attAt(att, 0), lug0);
  K = { att, len, solve: s => { const delta = angleAt(att, s, len); return { delta, lug: lugAt(s), att: attAt(att, delta) }; } };
  SHIFTS.set(code, K);
  return K;
}

// ── escapement: the rack hangs from the carriage, two dogs rock on the frame.
//    Dog A stops a tooth on whole columns, dog B on half columns. Rack tooth n
//    is at world x = (n - carriage columns) * PITCH.
export const ESC = { TOOTH_W: 0.8, DOG_W: 0.6 };
ESC.A_X = -(ESC.TOOTH_W + ESC.DOG_W) / 2;
ESC.B_X = ESC.A_X + 2.5 * PITCH;
// rocker state of a stroke s seconds old: 0 = dog A in the rack, 1 = dog B in the rack
export function rockAt(kind, s) {
  const W = kind === 'space' ? [0.025, 0.04, 0.078, 0.09] : [0.070, 0.085, 0.118, 0.130];
  return smooth((s - W[0]) / (W[1] - W[0])) * (1 - smooth((s - W[2]) / (W[3] - W[2])));
}

// carriage x (mm) for a column position; the print point stays at world x = 0
export const X0 = 95.2;
export const carriageX = col => X0 - col * PITCH;
// where a printed character sits on the sheet (mm from the sheet's left and top edge)
export const PAPER = { W: 210, H: 250, MARGIN_L: 9, MARGIN_T: 24 };
export const paperPos = (col, line) => ({ x: PAPER.MARGIN_L + (col + 0.5) * PITCH, y: PAPER.MARGIN_T + line * LINE });

// ── timing of one stroke (seconds of machine time)
export const T = {
  TP: 0.085,                 // the slug meets the platen
  BACK: 0.075,               // the bar returns in this long after the print
  ESC1: [0.085, 0.115],      // escapement half step 1 (rack moves 1/2 pitch)
  ESC2: [0.130, 0.160],      // escapement half step 2 (the other 1/2 pitch)
  DONE: 0.17,
  JAM_GAP: 0.5,              // bars stop this far short of touching (mm), so no step jumps through
  JAM_STEP: 0.0002,          // time step of the contact search
  JAM_HOLD: 0.5,             // jammed bars stick at least this long, then until a key is released
  JAM_FREE: 0.15,
  SPACE_KEY: 0.05, SPACE_ESC1: [0.04, 0.07], SPACE_ESC2: [0.09, 0.12], SPACE_DONE: 0.14,
  BACK_KEY: 0.05, BACK_MOVE: [0.04, 0.12], BACK_DONE: 0.18,
  RET_LEVER: 0.10, RET_FEED: [0.04, 0.10], RET_TAIL: 0.15,
};
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
export const smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
// bar progress for a free stroke: accelerates up to the print, then the spring and gravity return it
export function freeP(s) {
  if (s <= 0) return 0;
  if (s < T.TP) return Math.pow(s / T.TP, 1.7);
  return 1 - smooth((s - T.TP) / T.BACK);
}
// ribbon vibrator lift (0..1) from bar progress: it rises before the slug arrives
export const vibratorLift = p => smooth((p - 0.30) / 0.55);
// time for the bar to reach progress p on the way up
export const timeToP = p => T.TP * Math.pow(p, 1 / 1.7);

// lever progress of a key that has no typebar (space bar, backspace, return)
function flatKey(s, down, hold, up) {
  if (s <= 0) return 0;
  if (s < down) return smooth(s / down);
  if (s < hold) return 1;
  return 1 - smooth((s - hold) / (up - hold));
}

// values of one stroke at machine time mt: { lev, p, vib, state }
export function strokeAt(st, mt) {
  const s = mt - st.t0;
  let lev = 0, p = 0, state = st.state;
  if (st.kind === 'char') {
    p = freeP(s);
    if (st.state === 'blocked') p = Math.min(p, 0.25);
    if (st.stopAt !== undefined && mt >= st.stopAt) p = freeP(st.stopAt - st.t0);
    // freed bars run the motion that led to the contact backwards: it is clear
    if (st.state === 'jamfree') p = freeP(Math.min(st.stopAt, st.rew - (mt - st.jamEnd) * st.rate) - st.t0);
    lev = p;
  } else if (st.kind === 'space') {
    lev = st.state === 'blocked' ? 0.25 * flatKey(s, 0.05, 0.07, 0.12) : flatKey(s, T.SPACE_KEY, 0.07, 0.12);
  } else if (st.kind === 'back') {
    lev = st.state === 'blocked' ? 0.25 * flatKey(s, 0.05, 0.11, 0.17) : flatKey(s, T.BACK_KEY, 0.11, 0.17);
  } else if (st.kind === 'enter') {
    lev = flatKey(s, 0.05, 0.08, 0.14);
  }
  return { lev, p, vib: st.kind === 'char' ? vibratorLift(p) : 0, state };
}

const cmp = (a, b) => a.t - b.t;
export class Machine {
  constructor() { this.reset(); }
  reset() {
    this.mt = 0;
    this.col = 0; this.line = 0;
    this.text = [];                 // { ch, col, line }
    this.strokes = [];              // in flight
    this.moves = [];                // { t0, t1, d, kind }: carriage motion in columns
    this.base = 0;                  // carriage position folded from finished moves (columns)
    this.feeds = []; this.feedBase = 0;
    this.returns = [];              // { t0, tc0, tc1, t3 }
    this.returnUntil = 0;
    this.shiftHeld = new Set(); this.latch = false; this.shiftPos = 0;
    this.events = [];
    this.bellArmed = true; this.bells = 0;
    this.keys = new Set();          // codes currently held down (for the key caps)
    this.nStroke = 0; this.jams = 0;
  }
  isShifted() { return this.shiftHeld.size > 0 || this.latch; }
  emit(type, t, o) { this.events.push({ type, t, ...o }); }
  drain() { const e = this.events; this.events = []; return e; }

  // a touch screen has no held shift: tapping it toggles a one-shot shift
  tapShift() { this.latch = !this.latch; return this.latch; }

  keyUp(code) { this.shiftHeld.delete(code); this.keys.delete(code); }

  pending() { return this.strokes.filter(s => s.state === 'run' && (s.kind === 'char' || s.kind === 'space') && !s.done1 && !(s.stopAt <= s.t0 + T.TP)).length; }

  keyDown(code, mt = this.mt) {
    const kind = KIND(code);
    if (!kind) return null;
    if (kind === 'shift') { this.shiftHeld.add(code); this.latch = false; return null; }
    const again = this.strokes.find(s => s.code === code && (mt - s.t0 < 0.06 || s.stopAt !== undefined));   // a stuck bar cannot be struck again
    if (again) return null;
    this.nStroke++;
    const k = KEY_BY_CODE[code];
    const st = { id: this.nStroke, code, kind, idx: k ? k.idx : -1, t0: mt, state: 'run', done1: false, done2: false, ch: null, col: null, line: null, shifted: false };
    this.keys.add(code);
    const locked = mt < this.returnUntil;
    if (locked && kind !== 'enter') { st.state = 'blocked'; st.why = 'return'; this.emit('blocked', mt, { code, why: 'return' }); }
    else if ((kind === 'char' || kind === 'space') && this.col + this.pending() >= MAXCOL) { st.state = 'blocked'; st.why = 'margin'; this.emit('blocked', mt, { code, why: 'margin' }); }
    else if (kind === 'back' && this.col + this.pending() <= 0) { st.state = 'blocked'; st.why = 'left'; }
    else if (kind === 'enter' && locked) { st.state = 'blocked'; st.why = 'return'; }
    this.strokes.push(st);
    if (kind === 'char' && st.state === 'run') this.resolveJams(mt);
    this.emit('press', mt, { code, kind, state: st.state });
    return st;
  }

  // Find the first time from mt on that two bars meet, stop them there, and
  // look again until no planned motion passes through another bar.
  resolveJams(mt) {
    const bars = this.strokes.filter(s => s.kind === 'char' && s.state !== 'blocked');
    const stop = s => s.stopAt ?? Infinity;   // when a bar stops; a planned stop may move earlier
    for (;;) {
      let at = Infinity, a = null, b = null;
      for (let i = 0; i < bars.length; i++) for (let j = i + 1; j < bars.length; j++) {
        const x = bars[i], y = bars[j];
        if (x.state === 'jamfree' && y.state === 'jamfree') continue;
        // search while at least one of the two still moves
        for (let t = Math.max(mt, x.t0, y.t0); t < Math.min(at, Math.max(stop(x), stop(y)), Math.max(x.t0, y.t0) + T.DONE); t += T.JAM_STEP) {
          const n = t + T.JAM_STEP, px = strokeAt(x, n).p, py = strokeAt(y, n).p;
          if (px < 0.2 || py < 0.2) continue;
          if (barGap(KEY_BY_CODE[x.code], px, KEY_BY_CODE[y.code], py) < 2 * GEO.BAR_HALF + T.JAM_GAP) { at = t; a = x; b = y; break; }
        }
      }
      if (!a) return;
      for (const s of [a, b]) if (s.state !== 'jamfree' && stop(s) > at) s.stopAt = at;
      this.jams++;
      this.emit('jam', at, { a: a.code, b: b.code });
    }
  }

  // visual carriage position, in columns, at time mt
  pos(mt = this.mt) {
    let x = this.base;
    for (const m of this.moves) {
      if (mt >= m.t1) x += m.d;
      else if (mt > m.t0) x += m.d * smooth((mt - m.t0) / (m.t1 - m.t0));
    }
    return x;
  }
  feedPos(mt = this.mt) {
    let x = this.feedBase;
    for (const f of this.feeds) { if (mt >= f.t1) x += 1; else if (mt > f.t0) x += smooth((mt - f.t0) / (f.t1 - f.t0)); }
    return x;
  }
  // columns the carriage will have once every queued move is done
  finalPos() { return this.base + this.moves.reduce((a, m) => a + m.d, 0); }

  step(mt) {
    const dt = Math.max(0, mt - this.mt);
    this.mt = mt;
    this.shiftPos += ((this.isShifted() ? 1 : 0) - this.shiftPos) * (1 - Math.exp(-dt / 0.035));
    const pending = [];
    // a released key frees the stuck bars, once they have stuck for JAM_HOLD
    const stuck = this.strokes.filter(s => s.state === 'jam');
    const freed = stuck.some(s => !this.keys.has(s.code)) && stuck.every(s => mt >= s.stopAt + T.JAM_HOLD);
    if (freed) {
      // one clock for the group, so the bars keep the clearance they had
      const rew = Math.max(...stuck.map(s => s.stopAt)), rate = (rew - Math.min(...stuck.map(s => s.t0))) / T.JAM_FREE;
      for (const s of stuck) Object.assign(s, { state: 'jamfree', jamEnd: mt, rew, rate });
    }
    for (const st of this.strokes) {
      const t0 = st.t0;
      if (st.state === 'run') {
        if (st.kind === 'char' && !st.done1 && mt >= t0 + T.TP && !(st.stopAt <= t0 + T.TP)) {
          st.done1 = true;
          st.shifted = this.isShifted();
          st.ch = charFor(st.code, st.shifted); st.col = this.col; st.line = this.line;
          this.text.push({ ch: st.ch, col: st.col, line: st.line });
          this.col++;
          if (this.latch) this.latch = false;
          this.emit('print', t0 + T.TP, { ch: st.ch, col: st.col, line: st.line, code: st.code });
          this.moves.push({ t0: t0 + T.ESC1[0], t1: t0 + T.ESC1[1], d: 0.5 }, { t0: t0 + T.ESC2[0], t1: t0 + T.ESC2[1], d: 0.5 });
          this.emit('escape', t0 + T.ESC1[0], { half: 1 });
          this.emit('escape', t0 + T.ESC2[0], { half: 2 });
        } else if (st.kind === 'space' && !st.done1 && mt >= t0 + T.SPACE_ESC1[0]) {
          st.done1 = true; st.col = this.col; this.col++;
          this.moves.push({ t0: t0 + T.SPACE_ESC1[0], t1: t0 + T.SPACE_ESC1[1], d: 0.5 }, { t0: t0 + T.SPACE_ESC2[0], t1: t0 + T.SPACE_ESC2[1], d: 0.5 });
          this.emit('escape', t0 + T.SPACE_ESC1[0], { half: 1 });
        } else if (st.kind === 'back' && !st.done1 && mt >= t0 + T.BACK_MOVE[0]) {
          st.done1 = true;
          if (this.col > 0) { this.col--; this.moves.push({ t0: t0 + T.BACK_MOVE[0], t1: t0 + T.BACK_MOVE[1], d: -1 }); this.emit('back', t0 + T.BACK_MOVE[0], {}); }
        } else if (st.kind === 'enter' && !st.done1 && mt >= t0 + T.RET_FEED[0]) {
          st.done1 = true;
          if (this.line < MAXLINE) { this.line++; this.feeds.push({ t0: t0 + T.RET_FEED[0], t1: t0 + T.RET_FEED[1] }); }
          const d = -(this.finalPos());
          const tc0 = t0 + T.RET_LEVER, dur = 0.25 + 0.006 * Math.max(0, this.col);
          this.moves.push({ t0: tc0, t1: tc0 + dur, d, kind: 'return' });
          this.returns.push({ t0, tc0, tc1: tc0 + dur, t3: tc0 + dur + T.RET_TAIL });
          this.returnUntil = tc0 + dur + 0.05;
          this.col = 0; this.bellArmed = true;
          this.emit('return', t0, { line: this.line });
        }
      }
      if (st.state === 'run' && st.stopAt <= mt) st.state = 'jam';
      const life = st.kind === 'char' ? (st.state === 'jamfree' ? st.jamEnd + T.JAM_FREE : st.stopAt !== undefined ? Infinity : t0 + T.DONE)
        : st.kind === 'space' ? t0 + T.SPACE_DONE : st.kind === 'back' ? t0 + T.BACK_DONE : t0 + 0.14;
      if (mt < life) pending.push(st); else this.keys.delete(st.code);
    }
    this.strokes = pending;
    if (freed) this.resolveJams(mt);
    // fold finished moves and feeds
    const keep = [];
    for (const m of this.moves) { if (mt >= m.t1) this.base += m.d; else keep.push(m); }
    this.moves = keep;
    const fk = [];
    for (const f of this.feeds) { if (mt >= f.t1) this.feedBase += 1; else fk.push(f); }
    this.feeds = fk;
    this.returns = this.returns.filter(r => mt < r.t3);
    // the bell
    const c = this.pos(mt);
    if (this.bellArmed && c >= BELL_COL - 1e-9 && this.finalPos() >= BELL_COL - 1e-9) { this.bellArmed = false; this.bells++; this.emit('bell', mt, { col: Math.round(c) }); }
    if (!this.bellArmed && c < BELL_COL - 1.5) this.bellArmed = true;
  }

  // everything scene.js needs to pose the machine at the current time
  snapshot(mt = this.mt) {
    const strokes = this.strokes.map(st => ({ code: st.code, kind: st.kind, idx: st.idx, ...strokeAt(st, mt) }));
    let uni = 0;
    for (const s of strokes) uni = Math.max(uni, s.lev);
    const cpos = this.pos(mt);
    let ret = 0, leverSwing = 0;
    for (const r of this.returns) {
      if (mt < r.tc0) leverSwing = Math.max(leverSwing, smooth((mt - r.t0) / T.RET_LEVER));
      else if (mt < r.tc1) leverSwing = 1;
      else leverSwing = Math.max(leverSwing, 1 - smooth((mt - r.tc1) / T.RET_TAIL));
      if (mt >= r.t0 && mt < r.tc1) ret = 1;
    }
    // escapement: the universal bar trips the rocker at the end of a stroke
    let rock = 0, release = ret;
    for (const st of this.strokes) {
      const s = mt - st.t0;
      if (st.state !== 'run') continue;
      if (st.kind === 'char' || st.kind === 'space') rock = Math.max(rock, rockAt(st.kind, s));
      if (st.kind === 'back') release = Math.max(release, smooth((s - 0.025) / 0.012) * (1 - smooth((s - 0.125) / 0.02)));
    }
    // bell hammer: damped swing after the last bell
    return {
      mt, cpos, carriageX: carriageX(cpos), shift: this.shiftPos, shifted: this.isShifted(), latch: this.latch,
      strokes, uni, rock, release, feed: this.feedPos(mt), leverSwing, returning: !!ret,
      jammed: this.strokes.some(s => s.state === 'jam'), col: this.col, line: this.line,
    };
  }
}
