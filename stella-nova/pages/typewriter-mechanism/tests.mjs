// ============================================================================
//  TYPEWRITER MECHANISM  ·  tests.mjs — node checks of mechanism.js
// ----------------------------------------------------------------------------
//  Run: node stella-nova/pages/typewriter-mechanism/tests.mjs   (exit 1 on a failure)
//  Covers: key map and typebars, shift characters, stroke order (key lever,
//  typebar, print, escapement), carriage column after Space / Backspace /
//  Enter, the margin lock, the margin bell column, the jam rule, the
//  keyboard event mapping.
//
//  GREP MAP
//    keymap ....... "key map"
//    order ........ "stroke order"
//    carriage ..... "carriage column"
//    bell ......... "margin bell"
//    jam .......... "jam rule"
// ============================================================================
import { KEYS, KEY_BY_CODE, EXTRA, NBARS, Machine, T, MAXCOL, BELL_COL, PITCH, charFor, keyFromEvent, strokeAt,
  carriageX, GEO, typebarAngle, timeToP, KIND } from './mechanism.js';

let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL ' + msg); } };
const eq = (a, b, msg) => ok(a === b, `${msg}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

// run the machine for sec seconds in small steps
const run = (m, sec, dt = 0.004) => { const end = m.mt + sec; while (m.mt < end - 1e-9) m.step(m.mt + dt); };
const tap = (m, code, gap = 0.3) => { m.keyDown(code, m.mt); run(m, gap); m.keyUp(code); };
const typeStr = (m, s) => { for (const ch of s) { const code = ch === ' ' ? 'Space' : KEYS.find(k => k.lo === ch || k.hi === ch).code; tap(m, code); } };

// ── key map
eq(KEYS.length, 43, 'character key count');
eq(NBARS, 43, 'typebar count');
ok(new Set(KEYS.map(k => k.code)).size === 43, 'key codes are unique');
ok(new Set(KEYS.map(k => k.idx)).size === 43, 'every key has its own typebar index');
ok(KEYS.every(k => k.idx >= 0 && k.idx < 43), 'typebar index in range');
ok(KEYS.every(k => typeof k.lo === 'string' && k.lo.length === 1 && k.hi.length === 1), 'every key has a lower and an upper slug character');
ok(KEYS.every(k => k.hi !== k.lo), 'upper differs from lower');
const phis = KEYS.slice().sort((a, b) => a.idx - b.idx).map(k => k.phi);
ok(phis.every((p, i) => i === 0 || p > phis[i - 1]), 'typebars fan out in order across the basket');
ok(Math.abs(phis[0] + phis[42]) < 1e-9 && phis[42] > 1.3, 'basket spans about 160 degrees, symmetric');
for (const c of ['KeyA', 'Digit1', 'Semicolon', 'Quote', 'Slash', 'Comma', 'Period', 'Minus', 'Equal']) ok(!!KEY_BY_CODE[c], 'mapped ' + c);
for (const c of ['Space', 'ShiftLeft', 'ShiftRight', 'Backspace', 'Enter']) ok(!!EXTRA[c], 'extra key ' + c);
// shift gives the upper character
eq(charFor('KeyA', false), 'a', 'KeyA lower');
eq(charFor('KeyA', true), 'A', 'KeyA shifted');
eq(charFor('Digit1', true), '!', 'Digit1 shifted');
eq(charFor('Slash', true), '?', 'Slash shifted');
eq(charFor('Quote', true), '"', 'Quote shifted');
eq(charFor('Space', false), ' ', 'Space char');
eq(charFor('Enter', false), null, 'Enter prints no slug');
// event mapping
eq(keyFromEvent({ code: 'KeyQ', key: 'q' }), 'KeyQ', 'event.code wins');
eq(keyFromEvent({ code: '', key: 'Q' }), 'KeyQ', 'event.key fallback');
eq(keyFromEvent({ code: 'NumpadEnter', key: 'Enter' }), 'Enter', 'numpad enter');
eq(keyFromEvent({ code: 'F5', key: 'F5' }), null, 'F5 is not ours');
eq(KIND('KeyA'), 'char', 'kind char'); eq(KIND('Space'), 'space', 'kind space'); eq(KIND('F1'), null, 'kind none');

// linkage geometry: the slug tip meets the printing point at p = 1
{
  const th = typebarAngle(1), tip = [GEO.PIV[0] + GEO.L * Math.cos(th), GEO.PIV[1] + GEO.L * Math.sin(th)];
  ok(Math.hypot(tip[0], tip[1]) < 1e-6, 'the slug tip reaches the printing point at p = 1');
  const r = typebarAngle(0), tr = GEO.PIV[0] + GEO.L * Math.cos(r);
  ok(Math.abs(tr - 35) < 1e-6, 'at rest the slug tip waits 35 mm out from the guide');
}

// ── stroke order: key lever -> typebar -> ribbon -> print -> escapement -> return
{
  const m = new Machine();
  const st = m.keyDown('KeyG', 0);
  ok(st && st.kind === 'char', 'KeyG makes a char stroke');
  const first = (f, lim = 0.4) => { for (let t = 0; t <= lim; t += 0.001) if (f(t)) return t; return Infinity; };
  const tKey = first(t => strokeAt(st, t).lev > 0.02);
  const tBar = first(t => strokeAt(st, t).p > 0.5);
  const tRib = first(t => strokeAt(st, t).vib > 0.5);
  const tPrint = first(t => strokeAt(st, t).p >= 0.999);
  ok(tKey < tBar && tBar < tPrint, 'order: key lever moves, then the bar is half way, then it prints');
  ok(tRib > tKey && tRib < tPrint, 'the ribbon is lifted before the slug prints');
  ok(Math.abs(tPrint - T.TP) < 0.003, 'print time matches T.TP');
  m.step(0.001);
  let printAt = null, esc1 = null, esc2 = null;
  const times = [];
  for (let t = 0.002; t < 0.3; t += 0.002) { m.step(t); for (const e of m.drain()) { times.push([e.type, e.t]); if (e.type === 'print') printAt = e.t; if (e.type === 'escape' && e.half === 1) esc1 = e.t; if (e.type === 'escape' && e.half === 2) esc2 = e.t; } }
  ok(printAt !== null && esc1 !== null && esc2 !== null, 'print and both escapement steps fired');
  ok(esc1 >= printAt, 'escapement half step 1 comes at or after the print');
  ok(esc2 > esc1, 'half step 2 comes after half step 1');
  // after the stroke every part is back at rest
  const v = strokeAt(st, 0.3);
  ok(v.p === 0 && v.lev === 0 && v.vib === 0, 'the springs return lever, bar and ribbon vibrator to rest');
  ok(Math.abs(m.pos(0.3) - 1) < 1e-9, 'the carriage moved exactly one pitch');
  eq(m.text.length, 1, 'one character printed');
  eq(m.text[0].ch, 'g', 'printed g');
}

// ── carriage column
{
  const m = new Machine();
  typeStr(m, 'ab c');
  eq(m.col, 4, 'col after "ab c"');
  run(m, 0.3);
  ok(Math.abs(m.pos() - 4) < 1e-9, 'carriage at column 4');
  ok(Math.abs(carriageX(m.pos()) - (carriageX(0) - 4 * PITCH)) < 1e-9, 'carriage moved left 4 pitches');
  eq(m.text.map(t => t.ch).join(''), 'abc', 'text printed (the space prints nothing but advances)');
}
{
  const m = new Machine();
  typeStr(m, 'ab c');
  // the space advances without printing: 3 printed characters
  eq(m.text.length, 3, 'space is escapement only: 3 slugs printed in "ab c"');
  eq(m.text[2].col, 3, 'c sits at column 3 after the space');
  tap(m, 'Backspace');
  eq(m.col, 3, 'Backspace moves back one pitch');
  run(m, 0.3);
  ok(Math.abs(m.pos() - 3) < 1e-9, 'carriage is at column 3 after backspace');
  tap(m, 'KeyX'); // overstrikes column 3
  eq(m.text[3].col, 3, 'next character lands on the same column (overstrike)');
  tap(m, 'Enter', 0.1); run(m, 1.2);
  eq(m.col, 0, 'Enter returns to column 0');
  eq(m.line, 1, 'Enter feeds one line');
  ok(Math.abs(m.pos()) < 1e-9, 'carriage position is 0 after the return');
  ok(Math.abs(m.feedPos() - 1) < 1e-9, 'the platen turned one line');
  tap(m, 'KeyY'); eq(m.text[m.text.length - 1].line, 1, 'next character is on line 1'); eq(m.text[m.text.length - 1].col, 0, '... at column 0');
}
{
  const m = new Machine();
  tap(m, 'Backspace'); eq(m.col, 0, 'Backspace at column 0 stays at 0');
  m.keyDown('ShiftLeft', m.mt); run(m, 0.2);
  ok(m.shiftPos > 0.95, 'shift raises the segment');
  tap(m, 'KeyA');
  eq(m.text[0].ch, 'A', 'shifted a prints A');
  m.keyUp('ShiftLeft'); run(m, 0.3);
  ok(m.shiftPos < 0.05, 'releasing shift lowers the segment');
  tap(m, 'KeyA');
  eq(m.text[1].ch, 'a', 'then a again');
  m.tapShift(); tap(m, 'Digit1'); tap(m, 'Digit1');
  eq(m.text[2].ch + m.text[3].ch, '!1', 'a tapped shift is one-shot');
}

// ── margin bell and margin lock
{
  const m = new Machine();
  const bells = [];
  for (let i = 0; i < BELL_COL - 1; i++) tap(m, 'KeyM', 0.2);
  for (const e of m.drain()) if (e.type === 'bell') bells.push(e);
  eq(bells.length, 0, 'no bell before column ' + BELL_COL);
  tap(m, 'KeyM', 0.2);
  for (const e of m.drain()) if (e.type === 'bell') bells.push(e);
  eq(bells.length, 1, 'bell rings once when the carriage reaches column ' + BELL_COL);
  eq(bells[0] && bells[0].col, BELL_COL, 'bell event column');
  tap(m, 'KeyM', 0.2);
  for (const e of m.drain()) if (e.type === 'bell') bells.push(e);
  eq(bells.length, 1, 'the bell does not ring again on column ' + (BELL_COL + 1));
  while (m.col < MAXCOL) tap(m, 'KeyM', 0.2);
  eq(m.col, MAXCOL, 'carriage stops at the margin stop, column ' + MAXCOL);
  const before = m.text.length;
  tap(m, 'KeyM', 0.3);
  eq(m.text.length, before, 'the margin lock blocks the typebar: nothing printed');
  eq(m.col, MAXCOL, 'column stays at the margin');
  tap(m, 'Space', 0.3); eq(m.col, MAXCOL, 'space is locked at the margin too');
  tap(m, 'Backspace'); eq(m.col, MAXCOL - 1, 'backspace works at the margin');
  tap(m, 'Enter', 0.1); run(m, 1.2);
  tap(m, 'KeyM', 0.2); eq(m.col, 1, 'after the return the machine types again');
}

// ── jam rule
{
  // two neighbours in the basket, 10 ms apart: they meet at the guide
  const a = KEYS.find(k => k.idx === 20), b = KEYS.find(k => k.idx === 21);
  ok(Math.abs(a.idx - b.idx) <= T.JAM_IDX, 'bars 20 and 21 are within the jam distance in the basket');
  const m = new Machine();
  m.keyDown(a.code, 0); m.keyDown(b.code, 0.01);
  run(m, 0.35);
  ok(m.jams === 1, 'neighbouring bars pressed together jam');
  eq(m.text.length, 0, 'a jam prints nothing');
  const ev = m.drain(); ok(ev.some(e => e.type === 'jam'), 'a jam event is raised');
  // it clears
  run(m, 1.2);
  eq(m.strokes.length, 0, 'the jam clears and the strokes end');
  tap(m, a.code, 0.3); eq(m.text.length, 1, 'after the jam clears the typewriter prints again');
  // far apart in the basket: both bars print, nothing jams
  const q = KEY_BY_CODE.KeyQ, p = KEY_BY_CODE.KeyP;
  ok(Math.abs(q.idx - p.idx) > T.JAM_IDX, 'Q and P are far apart');
  const m2 = new Machine();
  m2.keyDown('KeyQ', 0); m2.keyDown('KeyP', 0.01);
  run(m2, 0.4);
  eq(m2.jams, 0, 'far apart bars do not jam');
  eq(m2.text.map(t => t.ch).join(''), 'qp', 'both keys printed, in order');
  eq(m2.text[1].col, 1, 'second char at column 1');
  // pressed far enough apart in time: no jam even when neighbours
  const m3 = new Machine();
  m3.keyDown(a.code, 0); m3.keyDown(b.code, T.JAM_DT + 0.02);
  run(m3, 0.4);
  eq(m3.jams, 0, 'neighbours pressed apart in time do not jam');
  eq(m3.text.length, 2, 'both printed');
  // two keys close together both animate
  const m4 = new Machine(); m4.keyDown('KeyA', 0); m4.keyDown('KeyL', 0.02); m4.step(0.05);
  ok(m4.snapshot().strokes.length === 2 && m4.snapshot().strokes.every(s => s.lev > 0), 'two keys pressed together both move');
}

console.log(fails ? `${fails} of ${n} checks FAILED` : `all ${n} checks passed`);
process.exit(fails ? 1 : 0);
