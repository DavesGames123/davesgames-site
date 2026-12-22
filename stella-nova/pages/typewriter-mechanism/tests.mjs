// ============================================================================
//  TYPEWRITER MECHANISM  ·  tests.mjs — node checks of mechanism.js
// ----------------------------------------------------------------------------
//  Run: node stella-nova/pages/typewriter-mechanism/tests.mjs   (exit 1 on a failure)
//  Covers: key map and typebars, shift characters, stroke order (key lever,
//  typebar, print, escapement), carriage column after Space / Backspace /
//  Enter, the margin lock, the margin bell column, the jam rule, the
//  keyboard event mapping, and the screensaver (saver.js): the seeded shot
//  plan, the typing schedule, the framing in 1280x800 and 720x1280, and a
//  full run of the director on the real Machine.
//
//  GREP MAP
//    keymap ....... "key map"
//    linkage ...... "linkage"
//    escapement ... "escapement"
//    order ........ "stroke order"
//    carriage ..... "carriage column"
//    bell ......... "margin bell"
//    jam .......... "jam rule"
//    saver ........ "saver"
// ============================================================================
import { KEYS, KEY_BY_CODE, EXTRA, NBARS, Machine, T, MAXCOL, BELL_COL, PITCH, charFor, keyFromEvent, strokeAt,
  carriageX, GEO, KIND,
  linkFor, solveLinkage, shiftLink, slugFace, leverY, barGap, dist, vec, ESC, PLATEN_AXIS } from './mechanism.js';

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
ok(Math.abs(phis[0] + phis[42]) < 1e-9 && phis[42] > 1.3, 'basket spans about 150 degrees, symmetric');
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

// ── linkage: the faults a viewer can see, as numbers
{
  const { sub, dot } = vec;
  let link = 0, rod = 0, crankArm = 0, face = 0, faceUp = 0, mono = true, dipLo = 1e9, dipHi = 0, shiftLever = 0, offPlane = 0, pen = 1e9, a1Lo = 99, a1Hi = 0;
  const radial = q => { const d = sub(q, PLATEN_AXIS); return Math.hypot(d[1], d[2]); };
  for (const k of KEYS) {
    const K = linkFor(k); a1Lo = Math.min(a1Lo, K.a1); a1Hi = Math.max(a1Hi, K.a1);
    for (const shift of [0, 0.5, 1]) {
      let prev = -1e9;
      for (let i = 0; i <= 40; i++) {
        const p = i / 40, J = solveLinkage(k, p, shift);
        link = Math.max(link, Math.abs(dist(J.heel, J.pin2) - K.link));
        rod = Math.max(rod, Math.abs(dist(J.pin1, J.att) - K.rodLen));
        crankArm = Math.max(crankArm, Math.abs(dist(J.crank, J.pin1) - K.a1), Math.abs(dist(J.crank, J.pin2) - GEO.HEEL), Math.abs(dist(J.pivot, J.heel) - GEO.HEEL));
        offPlane = Math.max(offPlane, Math.abs(dot(sub(J.pin1, K.C), K.B.q)));
        if (J.delta < prev - 1e-9) mono = false; prev = J.delta;
        shiftLever = Math.max(shiftLever, Math.abs(J.delta - solveLinkage(k, p, 0).delta) * (k.z - GEO.FUL_Z));
        // the slug face and the bar tip stay outside the rubber and the paper
        pen = Math.min(pen, radial(slugFace(k, p, shift)) - (GEO.PLATEN_R + GEO.PAPER_T), radial(slugFace(k, p, shift, true)) - (GEO.PLATEN_R + GEO.PAPER_T));
      }
    }
    face = Math.max(face, Math.hypot(...slugFace(k, 1, 0)));
    faceUp = Math.max(faceUp, Math.hypot(...slugFace(k, 1, 1, true)));
    const a = leverY(solveLinkage(k, 0).delta, k.z, k.y - GEO.LEVER_Y)[0], b = leverY(solveLinkage(k, 1).delta, k.z, k.y - GEO.LEVER_Y)[0];
    dipLo = Math.min(dipLo, a - b); dipHi = Math.max(dipHi, a - b);
  }
  console.log(`linkage: heel link error ${link.toExponential(1)} mm, key rod error ${rod.toExponential(1)} mm, slug face to print point ${face.toExponential(1)} mm (upper, shifted ${faceUp.toExponential(1)}), key dip ${dipLo.toFixed(2)}..${dipHi.toFixed(2)} mm, sublever arm ${a1Lo.toFixed(1)}..${a1Hi.toFixed(1)} mm, shift moves a key by ${shiftLever.toFixed(2)} mm at most, platen clearance ${pen.toFixed(2)} mm`);
  ok(link < 1e-6, 'the heel link keeps its length through every stroke, shifted or not');
  ok(rod < 1e-6, 'the key rod keeps its length through every stroke');
  ok(crankArm < 1e-6, 'every pin stays at its arm length from its pivot');
  ok(offPlane < 1e-9, 'each sublever turns in its own bar plane');
  ok(face < 1e-6, 'every lower-case slug face lands on the printing point');
  ok(faceUp < 1e-6, 'shifted, every upper-case face lands on the printing point');
  ok(mono, 'each key lever moves one way through the stroke');
  ok(dipHi - dipLo < 0.05 && Math.abs(dipHi - GEO.KEY_DIP) < 0.05, 'every key has the same dip');
  ok(a1Lo > 2 && a1Hi < 30, 'sublever arms have a buildable length');
  ok(shiftLever < 1.0, 'shift hardly moves the keys');
  ok(pen > -1e-6, 'no slug passes into the platen');
}

{
  for (const code of ['ShiftLeft', 'ShiftRight']) {
    const K = shiftLink(code), e = EXTRA[code];
    let err = 0;
    for (let i = 0; i <= 20; i++) { const J = K.solve(i / 20); err = Math.max(err, Math.abs(dist(J.lug, J.att) - K.len)); }
    const dip = leverY(K.solve(0).delta, e.z, e.y - GEO.LEVER_Y)[0] - leverY(K.solve(1).delta, e.z, e.y - GEO.LEVER_Y)[0];
    ok(err < 1e-6 && Math.abs(dip - GEO.KEY_DIP) < 0.05, `${code}: a rigid rod joins the lever to the segment, dip ${dip.toFixed(2)} mm`);
  }
}

// ── escapement: the dogs never pass through a rack tooth, and hold the carriage
{
  const overlap = (dogX, cpos) => { let m = 0; for (let n = -5; n < 80; n++) { const x = (n - cpos) * PITCH; m = Math.max(m, (ESC.TOOTH_W + ESC.DOG_W) / 2 - Math.abs(x - dogX)); } return m; };
  for (const code of ['KeyG', 'Space']) {
    const mc = new Machine(); mc.keyDown(code, 0);
    let worst = 0;
    for (let t = 0.0005; t < 0.25; t += 0.0005) {
      mc.step(t); const S = mc.snapshot(t);
      if (S.rock < 0.45) worst = Math.max(worst, overlap(ESC.A_X, S.cpos));
      if (S.rock > 0.55) worst = Math.max(worst, overlap(ESC.B_X, S.cpos));
    }
    ok(worst < 1e-6, `${code}: the engaged dog never overlaps a rack tooth (worst ${worst.toFixed(3)} mm)`);
  }
  const touch = (dogX, cpos) => { let m = 1e9; for (let n = -5; n < 80; n++) m = Math.min(m, Math.abs((n - cpos) * PITCH - dogX - (ESC.TOOTH_W + ESC.DOG_W) / 2)); return m; };
  ok(touch(ESC.A_X, 0) < 1e-9 && touch(ESC.A_X, 7) < 1e-9, 'at rest a tooth bears on dog A');
  ok(touch(ESC.B_X, 0.5) < 1e-9 && touch(ESC.B_X, 7.5) < 1e-9, 'at the half step a tooth bears on dog B');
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

// ── clearance: no heel link or pull rod of one train comes near another train's,
//    at rest and with either of the two keys at any point of its stroke
{
  const { sub, dot } = vec, cl = x => x < 0 ? 0 : x > 1 ? 1 : x;
  const segDist = (p1, q1, p2, q2) => {
    const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r), c = dot(d1, r), b = dot(d1, d2), den = a * e - b * b;
    let s = den > 1e-9 ? cl((b * f - c * e) / den) : 0, t = (b * s + f) / e;
    if (t < 0) { t = 0; s = cl(-c / a); } else if (t > 1) { t = 1; s = cl((b - c) / a); }
    return Math.hypot(r[0] + d1[0] * s - d2[0] * t, r[1] + d1[1] * s - d2[1] * t, r[2] + d1[2] * s - d2[2] * t);
  };
  const pose = KEYS.map(k => Array.from({ length: 21 }, (_, i) => { const J = solveLinkage(k, i / 20); return [[J.heel, J.pin2], [J.pin1, J.att]]; }));
  let min = 99, who = '';
  for (let i = 0; i < KEYS.length; i++) for (let j = i + 1; j < KEYS.length; j++) for (let p = 0; p < 21; p++)
    for (const [A, B] of [[pose[i][p], pose[j][0]], [pose[i][0], pose[j][p]]]) for (const a of A) for (const b of B) {
      const d = segDist(a[0], a[1], b[0], b[1]);
      if (d < min) { min = d; who = KEYS[i].code + '/' + KEYS[j].code; }
    }
  ok(min >= 1.8, `every key train keeps its own lane: nearest rods ${min.toFixed(3)} mm between centres (${who})`);
  console.log(`clearance: ${min.toFixed(3)} mm (${who})`);
}

// ── jam rule: any two bars that meet stop short of each other
{
  const solid = 2 * GEO.BAR_HALF;
  const by = KEYS.slice().sort((a, b) => a.idx - b.idx), pairs = by.slice(1).map((b, i) => [by[i], b]);
  let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) % 43;
  while (pairs.length < 42 + 100) { const a = by[rnd()], b = by[rnd()]; if (a !== b) pairs.push([a, b]); }
  let min = 99, jams = 0, stuck = 0, late = 0;
  for (const [a, b] of pairs) for (const gap of [0, 0.01, 0.03, 0.06]) {
    const m = new Machine(), prog = k => m.snapshot().strokes.find(s => s.code === k.code)?.p ?? 0;
    const watch = sec => { const end = m.mt + sec; while (m.mt < end - 1e-9) { m.step(m.mt + 0.0005); min = Math.min(min, barGap(a, prog(a), b, prog(b))); } };
    m.keyDown(a.code, 0); watch(gap); m.keyDown(b.code, m.mt); watch(0.8);
    jams += m.jams > 0 ? 1 : 0;
    m.keyUp(a.code); m.keyUp(b.code); watch(0.4); stuck += m.strokes.length;
  }
  ok(min >= solid, `two typebars never pass through each other: smallest gap ${min.toFixed(3)} mm, solid below ${solid}`);
  ok(jams > 0 && stuck === 0, `jams occur (${jams}) and all clear after the keys are released`);
  for (const [a, b] of pairs) for (const gap of [0.12, 0.2]) {
    const m = new Machine(); m.keyDown(a.code, 0); run(m, gap, 0.001); m.keyDown(b.code, m.mt); run(m, 0.4);
    if (m.jams || m.text.length !== 2) late++;
  }
  eq(late, 0, 'keys 120 ms or more apart never jam and both print');
  console.log(`jam: ${pairs.length} pairs at 0, 10, 30, 60 ms: smallest gap ${min.toFixed(3)} mm, ${jams} of ${pairs.length * 4} runs jam`);
  // bursts of up to four keys: a third bar can meet one that is due to stop later
  let burst = 99;
  for (let i = 0; i < 100; i++) {
    const ks = [...new Set([by[rnd()], by[rnd()], by[rnd()], by[rnd()]])], m = new Machine();
    const watch = sec => { const end = m.mt + sec; while (m.mt < end - 1e-9) { m.step(m.mt + 0.001); const s = m.snapshot().strokes; for (let x = 0; x < s.length; x++) for (let y = x + 1; y < s.length; y++) burst = Math.min(burst, barGap(KEY_BY_CODE[s[x].code], s[x].p, KEY_BY_CODE[s[y].code], s[y].p)); } };
    for (const k of ks) { m.keyDown(k.code, m.mt); watch([0, 0.02, 0.05, 0.09, 0.15][rnd() % 5]); }
    watch(0.7); for (const k of ks) m.keyUp(k.code); watch(0.5);
  }
  ok(burst >= solid, `bursts of keys: smallest gap ${burst.toFixed(3)} mm, solid below ${solid}`);
  // bars stay stuck while both keys are held
  const [a, b] = pairs[20], m = new Machine();
  m.keyDown(a.code, 0); m.keyDown(b.code, 0); run(m, 2);
  ok(m.jams === 1 && m.snapshot().jammed, 'held keys keep the bars jammed');
  eq(m.text.length, 0, 'a jam prints nothing');
  ok(m.drain().some(e => e.type === 'jam'), 'a jam event is raised');
  m.keyUp(a.code); run(m, 0.4);
  eq(m.strokes.length, 0, 'releasing a key clears the jam');
  m.keyUp(b.code); tap(m, a.code, 0.3); eq(m.text.length, 1, 'after the jam clears the typewriter prints again');
  // two keys close together both animate
  const m4 = new Machine(); m4.keyDown('KeyA', 0); m4.keyDown('KeyL', 0.02); m4.step(0.05);
  ok(m4.snapshot().strokes.length === 2 && m4.snapshot().strokes.every(s => s.lev > 0), 'two keys pressed together both move');
}

// ── saver: plan, typing schedule, framing, director on the real Machine
{
  const S = await import('./saver.js');
  const p1 = S.makePlan(1234, 60), p2 = S.makePlan(1234, 60), p3 = S.makePlan(99, 60);
  ok(JSON.stringify(p1) === JSON.stringify(p2), 'saver: the same seed gives the same plan');
  ok(JSON.stringify(p1.map(x => x.kind)) !== JSON.stringify(p3.map(x => x.kind)), 'saver: a different seed gives a different order');
  ok(new Set([1, 2, 3, 4, 5, 6, 7, 8].map(sd => S.makePlan(sd, 6).map(x => x.kind).join())).size > 4, 'saver: eight seeds give several different first rounds');
  ok(p1.every(x => x.dur >= 5 && x.dur <= 12), 'saver: each shot lasts 5 to 12 s');
  ok(p1.every((x, i) => i === 0 || x.kind !== p1[i - 1].kind), 'saver: no shot repeats back to back');
  ok(S.KINDS.every(k => p1.slice(0, 6).some(x => x.kind === k)), 'saver: the first round shows all six kinds');
  // typing schedule
  let incr = true, gapsOk = true, fits = true, mapped = true, endsOk = true;
  for (const sd of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) for (const x of S.makePlan(sd, 30)) {
    if (!x.keys.length) { fits = false; continue; }
    for (let i = 1; i < x.keys.length; i++) {
      const g = x.keys[i].t - x.keys[i - 1].t;
      if (!(g > 0)) incr = false;
      if (g < S.GAP[0] - 1e-9 || g > S.GAP[1] + 1e-9) gapsOk = false;
    }
    if (x.keys[0].t < 0.2) gapsOk = false;
    const last = x.keys[x.keys.length - 1].t;
    if ((last + 0.4) / x.speed > x.dur + 1e-9) fits = false;                  // the last key and its stroke finish inside the shot
    if (x.kind === 'return' && x.keys[x.keys.length - 1].code !== 'Enter') endsOk = false;
    if (x.kind === 'bar' && x.keys.length > 5) endsOk = false;                // one typebar at a time, in slow motion
    if (x.keys.some(k => !(KEY_BY_CODE[k.code] || EXTRA[k.code]))) mapped = false;
  }
  ok(incr, 'saver: key times are increasing');
  ok(gapsOk, 'saver: key gaps are 0.11 to 0.8 s, the first key comes after the lead');
  ok(fits, 'saver: the text of a shot fits its duration (machine time / speed)');
  ok(mapped && endsOk, 'saver: every key exists; the return shot ends with Enter; the bar shot is short');
  ok(S.PHRASES.every(t => [...t].every(c => S.charKey(c))), 'saver: every phrase character is on the machine');
  ok(S.makePlan(5, 12).filter(x => x.kind === 'bar').every(x => x.speed < 0.3 && x.iso), 'saver: the bar shot is slow motion with one typebar');
  // framing: project a sphere through the pose for two frames
  const fovT = Math.tan(S.FOV * Math.PI / 360);
  for (const [w, h, name] of [[1280, 800, '16:9'], [720, 1280, '9:16']]) {
    const band = { t: h * 0.2, b: h * 0.26 };   // a plate: text on top and bottom
    const bf = S.bandFrame(h, band);
    ok(Math.abs(bf.dy - (band.b - band.t) / 2) < 1e-9 && bf.clear >= h * 0.3, `saver ${name}: the band frame`);
    let inside = true, worst = 0;
    for (const kind of S.KINDS) for (const live of [{ carX: 95, keyX: 0, u: 0 }, { carX: -60, keyX: 120, u: 1 }, { carX: 20, keyX: -110, u: 0.5 }]) {
      const aim = S.aimOf(kind, live), d = S.fitDistance(aim.r, S.FOV, w, h, bf.clear);
      for (const az of [-80, 0, 40, 180]) for (const el of [10, 30, 50]) {
        const pos = S.cameraPose(aim, az, el, d);
        const f = [aim.c.x - pos.x, aim.c.y - pos.y, aim.c.z - pos.z], fl = Math.hypot(...f);
        for (let i = 0; i < 90; i++) {
          // sphere surface points
          const th = i * 2.399, ph = Math.acos(1 - 2 * (i + 0.5) / 90), q = [aim.c.x + aim.r * Math.sin(ph) * Math.cos(th), aim.c.y + aim.r * Math.cos(ph), aim.c.z + aim.r * Math.sin(ph) * Math.sin(th)];
          const v = [q[0] - pos.x, q[1] - pos.y, q[2] - pos.z];
          const fz = (v[0] * f[0] + v[1] * f[1] + v[2] * f[2]) / fl;            // depth along the view axis
          const up0 = [0, 1, 0], rx = [f[1] * up0[2] - f[2] * up0[1], f[2] * up0[0] - f[0] * up0[2], f[0] * up0[1] - f[1] * up0[0]], rl = Math.hypot(...rx);
          const R = rx.map(c => c / rl), U = [R[1] * f[2] / fl - R[2] * f[1] / fl, R[2] * f[0] / fl - R[0] * f[2] / fl, R[0] * f[1] / fl - R[1] * f[0] / fl];
          const sx = (v[0] * R[0] + v[1] * R[1] + v[2] * R[2]) / fz / fovT * (h / 2) + w / 2;
          const sy = h / 2 - (v[0] * U[0] + v[1] * U[1] + v[2] * U[2]) / fz / fovT * (h / 2) - bf.dy;
          if (sx < 0 || sx > w || sy < band.t * 0.99 || sy > h - band.b * 1.01) inside = false;
          worst = Math.max(worst, Math.max(Math.abs(sx - w / 2) / (w / 2), Math.abs(sy - (h / 2 - bf.dy)) / (bf.clear / 2)));
        }
      }
    }
    ok(inside, `saver ${name}: every shot's subject sphere sits inside the clear band and the width (worst ${worst.toFixed(2)})`);
  }
  // the director on the real Machine, no browser: a fake env
  {
    let M = new Machine(), cleared = 0, iso = null, ghost = null, sp = 1, cams = 0, camOk = true;
    const env = { machine: () => M, setMachine: m => { M = m; }, clearPaper: () => { cleared++; }, setIsolate: c => { iso = c; }, setGhost: g => { ghost = g; }, setSpeed: v => { sp = v; },
      carriageX: () => carriageX(M.pos()), size: () => ({ w: 1280, h: 800 }), setCamera: c => { cams++; if (![c.pos.x, c.pos.y, c.pos.z, c.dy].every(Number.isFinite)) camOk = false; } };
    const run = S.startSaver(env, { seed: 77 });
    const plan = S.makePlan(77, 90), kinds = [], printed = [], want = [];
    let nShots = 0, lastShot = null, shotT = 0, durs = [];
    for (let i = 0; i < 60 * 150; i++) {
      const dt = 1 / 60;
      run.tick(dt); M.step(M.mt + dt * sp);
      if (run.shot !== lastShot) { if (lastShot) durs.push(shotT); lastShot = run.shot; shotT = 0; kinds.push(run.shot.kind); }
      shotT += dt;
      for (const e of M.drain()) if (e.type === 'print') printed.push(e.ch);
    }
    ok(kinds.length >= 12, `saver: the director cut ${kinds.length} shots in 150 s`);
    ok(kinds.every((k, i) => k === plan[i % plan.length].kind), 'saver: the director follows the plan order');
    ok(durs.every((d, i) => d >= 5.9 && d <= 12.1), 'saver: real shot lengths are 6 to 12 s (' + durs.slice(0, 5).map(d => d.toFixed(1)) + ')');
    ok(M.jams === 0, 'saver: no typebar jam while typing');
    ok(printed.length > 150, `saver: the machine printed ${printed.length} characters`);
    ok(cleared >= 2 && run.resets() >= 2, `saver: the paper was cleared when full (${run.resets()} times)`);
    ok(M.line <= 26 && M.col < MAXCOL, 'saver: the carriage stays inside the margin stop');
    ok(camOk && cams > 1000, 'saver: the camera is finite every frame');
    run.dispose();
  }
}

console.log(fails ? `${fails} of ${n} checks FAILED` : `all ${n} checks passed`);
process.exit(fails ? 1 : 0);
