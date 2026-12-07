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
//  GREP MAP
//    export const KEYS ............ the 43 character keys
//    export const GEO ............. linkage geometry numbers (mm, rad)
//    export const T ............... stroke timing (s)
//    export function typebarAngle . bar angle from progress p (0..1)
//    export function strokeAt ..... lever / bar / ribbon values at a time
//    export class Machine ......... press, release, step, snapshot, drain
//    Machine.keyDown .............. new stroke, jam rule, block rule
//    Machine.step ................. print, escapement, return, bell events
//    export function keyFromEvent . event.code / event.key -> key code
// ============================================================================

export const PITCH = 3.2;       // one escapement step (mm), exaggerated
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
export const ROW_Z = [228, 248, 268, 288];   // button z per row (front is +z)
export const SPACE_Z = 312;

// the typebars sit in the basket in order of the key x position, left to right
export const KEYS = [];
ROWS.forEach((R, r) => R.codes.forEach((code, c) => {
  KEYS.push({ code, lo: R.lo[c], hi: R.hi[c], row: r, x: (c + R.off - 5.5) * KEY_PITCH, z: ROW_Z[r], idx: 0, phi: 0 });
}));
{
  const order = KEYS.slice().sort((a, b) => a.x - b.x || a.row - b.row);
  order.forEach((k, i) => { k.idx = i; k.phi = (-80 + 160 * i / (order.length - 1)) * Math.PI / 180; });
}
export const KEY_BY_CODE = Object.fromEntries(KEYS.map(k => [k.code, k]));
export const NBARS = KEYS.length;

// keys that are not character keys
export const EXTRA = {
  Space:      { code: 'Space',      kind: 'space', x: 2.4,   z: SPACE_Z, label: 'space' },
  ShiftLeft:  { code: 'ShiftLeft',  kind: 'shift', x: -123, z: ROW_Z[3], label: 'shift' },
  ShiftRight: { code: 'ShiftRight', kind: 'shift', x: 128,  z: ROW_Z[3], label: 'shift' },
  Backspace:  { code: 'Backspace',  kind: 'back',  x: 136,  z: ROW_Z[0], label: 'back' },
  Enter:      { code: 'Enter',      kind: 'enter', x: 144,  z: ROW_Z[2], label: 'return' },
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

// ── linkage geometry (mm). The typebar plane of key i is a vertical plane
//    through the printing point; u is the distance out along it, y is up.
const D = Math.PI / 180;
const L = 165;                      // typebar length, pivot to slug tip
const TH_F = 194 * D;               // bar angle at the platen
const U_REST = 35;                  // slug tip distance from the axis at rest
export const GEO = {
  L, TH_F,
  PIV: [-L * Math.cos(TH_F), -L * Math.sin(TH_F)],             // typebar pivot (u, y): 160.1, 39.9
  TH_R: 2 * Math.PI - Math.acos((U_REST - (-L * Math.cos(TH_F))) / L),   // bar angle at rest
  HEEL: 11,                         // heel hook distance behind the pivot
  CRANK: [160, -35],                // bell crank pivot (u, y)
  A2: 22, A2_ANG: 110 * D,          // crank arm to the heel link
  A1: 22, A1_ANG: 200 * D,          // crank arm to the key link
  CRANK_SWING: 0, // set below
  PRINT_Y: 0,
  SEG_R: 160, SEG_Y: 40,
  PLATEN_R: 28, PLATEN_Z: -11.9, PLATEN_Y: 25.8,   // platen axis; the printing point is (0, 0, 0)
  LEVER_PIV: [-70, 200],            // key lever pivot (y, z)
  LEVER_TRAVEL: 12,                 // key button travel (mm)
  SHIFT_DY: 10,                     // the segment rises this far when shifted
};
GEO.CRANK_SWING = GEO.TH_R - GEO.TH_F;   // crank turns by 0.5 of the bar swing, see tune notes in scene.js
export const typebarAngle = p => GEO.TH_R + (GEO.TH_F - GEO.TH_R) * p;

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
  ZONE_P: 0.72,              // a bar beyond this progress is inside the type guide
  JAM_DT: 0.045,             // two presses closer than this meet at the guide
  JAM_IDX: 2,                // ... when their bars are this near in the basket
  JAM_P: 0.74,               // a jammed bar stops here
  JAM_HOLD: 0.5,             // and stays stuck this long, then is freed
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
    if (st.state === 'jam' || st.state === 'jamfree') {
      if (mt < st.jamEnd) p = Math.min(p, T.JAM_P);
      else p = T.JAM_P * (1 - smooth((mt - st.jamEnd) / T.JAM_FREE));
    }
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

  pending() { return this.strokes.filter(s => s.state === 'run' && (s.kind === 'char' || s.kind === 'space') && !s.done1).length; }

  keyDown(code, mt = this.mt) {
    const kind = KIND(code);
    if (!kind) return null;
    if (kind === 'shift') { this.shiftHeld.add(code); this.latch = false; return null; }
    const again = this.strokes.find(s => s.code === code && mt - s.t0 < 0.06);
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
    if (kind === 'char' && st.state === 'run') {
      for (const a of this.strokes) {
        if (a.kind === 'char' && a.state === 'run' && !a.done1 && Math.abs(a.t0 - mt) < T.JAM_DT && Math.abs(a.idx - st.idx) <= T.JAM_IDX) {
          const hit = Math.max(a.t0, mt) + timeToP(T.JAM_P);
          for (const x of [a, st]) { x.state = 'jam'; x.jamStart = hit; x.jamEnd = hit + T.JAM_HOLD; }
          this.jams++;
          this.emit('jam', hit, { a: a.code, b: code });
          break;
        }
      }
    }
    this.strokes.push(st);
    this.emit('press', mt, { code, kind, state: st.state });
    return st;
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
    for (const st of this.strokes) {
      const t0 = st.t0;
      if (st.state === 'run') {
        if (st.kind === 'char' && !st.done1 && mt >= t0 + T.TP) {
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
      const life = st.kind === 'char' ? (st.state === 'jam' || st.state === 'jamfree' ? st.jamEnd + T.JAM_FREE : t0 + T.DONE)
        : st.kind === 'space' ? t0 + T.SPACE_DONE : st.kind === 'back' ? t0 + T.BACK_DONE : t0 + 0.14;
      if (st.state === 'jam' && mt >= st.jamEnd) st.state = 'jamfree';
      if (mt < life) pending.push(st); else this.keys.delete(st.code);
    }
    this.strokes = pending;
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
    const f = cpos - Math.floor(cpos + 1e-9);
    let ret = 0, leverSwing = 0;
    for (const r of this.returns) {
      if (mt < r.tc0) leverSwing = Math.max(leverSwing, smooth((mt - r.t0) / T.RET_LEVER));
      else if (mt < r.tc1) leverSwing = 1;
      else leverSwing = Math.max(leverSwing, 1 - smooth((mt - r.tc1) / T.RET_TAIL));
      if (mt >= r.t0 && mt < r.tc1) ret = 1;
    }
    // escapement: dog A holds on whole columns, dog B on half columns
    const near = (x, c, w) => 1 - smooth((Math.abs(x - c) - w) / w);
    const fr = ((f % 1) + 1) % 1;
    let eA = Math.max(near(fr, 0, 0.04), near(fr, 1, 0.04)), eB = near(fr, 0.5, 0.04);
    if (ret) { eA = 0; eB = 0; }
    // bell hammer: damped swing after the last bell
    return {
      mt, cpos, carriageX: carriageX(cpos), shift: this.shiftPos, shifted: this.isShifted(), latch: this.latch,
      strokes, uni, eA, eB, feed: this.feedPos(mt), leverSwing, returning: !!ret,
      jammed: this.strokes.some(s => s.state === 'jam'), col: this.col, line: this.line,
    };
  }
}
