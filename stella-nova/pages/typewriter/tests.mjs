#!/usr/bin/env node
// ============================================================================
//  pages/typewriter/tests.mjs — node tests of the typewriter page
// ----------------------------------------------------------------------------
//    1. machine.js: carriage column after Space, Backspace, Tab, Enter; the bell
//       column; the margin lock and release; the page feed; overstrike storage
//    2. ink.js: same seed -> same strike; harder strike -> more coverage;
//       wear lowers coverage; overstrike never lowers darkness; the red shadow
//    3. glyphs.js: every printable ASCII character but space has a glyph
//    4. the page: site scripts in order, hidden rule, ids that main.js reads
//    7. keys.js: a drawn and a hit rectangle for every key, no hit overlap at
//       960 and 390 px, action keys, hardware key codes, press travel timing
//  Usage: node stella-nova/pages/typewriter/tests.mjs      Exit 1 on any failure.
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMachine, shiftChar, applyCaps, BELL_BEFORE } from './machine.js';
import { INK, strikeParams, pressureFromInterval, wearFactor, renderStrike, strikeTiles, applyTiles, tileCoverage, makePaper, darknessSum, hash32, fingerWeakness, hasCounter } from './ink.js';
import { glyphSegments } from './glyphs.js';

import { applyCaps as lock, baseKey, isShifted } from './machine.js';
import { SWING_MS, STRIKE_MS, strikeLevel, ribbonLevel, keyLevel, returnPlan, returnState, approach, canRepeat } from './motion.js';
import { ROWS, WIDE, layoutKeys, keyAt, actionFor, keyIdForEvent } from './keys.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let fails = 0, passes = 0;
const ok = (c, name) => { if (c) passes++; else { fails++; console.log('FAIL  ' + name); } };
const eq = (a, b, name) => ok(a === b, `${name} (got ${a}, want ${b})`);

// ---- 1. machine ------------------------------------------------------------
{
  const m = createMachine();
  eq(m.col, 10, 'starts at the left margin (col 10 = 1 inch)');
  eq(m.rightMargin, 75, 'letter right margin');
  eq(m.bellCol, 75 - BELL_BEFORE, 'bell is 8 columns before the right margin');
  m.type('a'); m.type('b'); eq(m.col, 12, 'two letters');
  m.space(); eq(m.col, 13, 'space moves one pitch');
  eq(m.currentPage().cells.size, 2, 'space prints nothing');
  m.backspace(); eq(m.col, 12, 'backspace moves back one');
  m.backspace(); m.backspace(); eq(m.col, 10, 'backspace to margin');
  eq(m.currentPage().cells.size, 2, 'backspace erased nothing');
  eq(m.cellAt(10).join(''), 'a', 'cell still holds a');
  const e = m.type('X');
  ok(e.overstrike && e.count === 2, 'second strike on the cell is an overstrike');
  eq(m.cellAt(10).join(''), 'aX', 'overstrike stored in order');
  eq(m.currentPage().cells.size, 2, 'overstrike shares the cell');
  m.tab(); eq(m.col, 15, 'tab from col 11 goes to the stop at 15');
  m.tab(); eq(m.col, 20, 'next tab stop');
  const cr = m.carriageReturn();
  eq(m.col, 10, 'enter returns to the left margin'); eq(m.row, 12 + 2, 'enter feeds one line (2 rows)');
  ok(!cr.feed, 'no page feed on a short page');
  m.setSpacing(1.5); m.carriageReturn(); eq(m.row, 12 + 2 + 3, 'spacing 1.5 is 3 rows');
  m.setSpacing(2); m.carriageReturn(); eq(m.row, 12 + 2 + 3 + 4, 'spacing 2 is 4 rows');
  eq(m.backspace().type, 'blocked', 'the left margin stop holds backspace'); eq(m.col, 10, 'carriage stays at the margin');
  m.marginRelease(); m.backspace(); m.backspace(); m.backspace(); eq(m.col, 7, 'margin release lets backspace pass the left margin');
}
{
  // bell and lock
  const m = createMachine(); let bells = 0, last;
  for (let i = 0; i < 65; i++) { last = m.type('x'); if (last.bell) { bells++; eq(m.col, m.bellCol, 'bell fires when the carriage reaches the bell column'); } }
  eq(bells, 1, 'bell rang once on the line');
  eq(m.col, 75, 'carriage at the right margin after 65 chars');
  ok(last.locked && m.isLocked(), 'keys lock at the margin');
  const b = m.type('y'); eq(b.type, 'blocked', 'a locked key does not strike');
  eq(m.col, 75, 'locked carriage does not move'); eq(m.space().type, 'blocked', 'space is locked too');
  m.marginRelease(); ok(!m.isLocked(), 'margin release frees the keys');
  eq(m.type('z').type, 'strike', 'strike after release'); eq(m.col, 76, 'carriage past the margin');
  m.backspace(); m.backspace(); ok(!m.isLocked(), 'backspace inside the margin unlocks');
  const m2 = createMachine(); for (let i = 0; i < 65; i++) m2.type('x'); m2.carriageReturn();
  ok(!m2.isLocked() && !m2.released, 'return clears the lock');
  const m3 = createMachine(); for (let i = 0; i < 65; i++) m3.type('x'); m3.backspace();
  ok(!m3.isLocked(), 'backspace from the margin unlocks');
  const m4 = createMachine(); m4.marginRelease(); for (let i = 0; i < 80; i++) m4.type('x');
  eq(m4.col, 85, 'released carriage stops at the paper edge'); ok(m4.isLocked(), 'locked at the paper edge');
  const m5 = createMachine(); for (let i = 0; i < 70; i++) m5.tab();
  eq(m5.col, 75, 'tab stops at the right margin'); ok(m5.isLocked(), 'tab can lock');
}
{
  // page feed
  const m = createMachine(); let feeds = 0, lines = 0;
  while (feeds === 0 && lines < 200) { const e = m.carriageReturn(); lines++; if (e.feed) feeds++; }
  eq(feeds, 1, 'page feed happens');
  eq(m.pageNo, 2, 'page number is 2'); eq(m.row, m.topRow, 'new sheet at the top margin'); eq(m.pages.length, 2, 'both pages kept in memory');
  eq(lines, Math.floor((m.bottomRow - m.topRow) / 2) + 1, 'single-spaced lines per page: 55 + the feed');
  eq(m.linesPerPage(), 55, '55 lines per page (9 inches at 6 per inch)');
  const m2 = createMachine({ paper: 'a4' }); eq(m2.cols, 82, 'a4 columns'); eq(m2.rightMargin, 72, 'a4 right margin');
  const s = m.newSheet(); eq(s.page, 3, 'new sheet by hand'); eq(m.col, m.leftMargin, 'new sheet carriage at margin');
}
{
  eq(shiftChar('1'), '!', 'shift 1'); eq(shiftChar('a'), 'A', 'shift a'); eq(applyCaps('a', true), 'A', 'caps a'); eq(applyCaps('1', true), '!', 'shift lock shifts digits too');
}

// ---- 2. ink ----------------------------------------------------------------
const PPI = 192;
{
  const a = strikeParams(42, 'e', 5, 0.8, 100), b = strikeParams(42, 'e', 5, 0.8, 100);
  eq(JSON.stringify(a), JSON.stringify(b), 'same seed gives the same strike parameters');
  const c = strikeParams(43, 'e', 5, 0.8, 100);
  ok(JSON.stringify(a) !== JSON.stringify(c), 'another seed gives other parameters');
  const d = strikeParams(42, 'e', 6, 0.8, 100);
  eq(a.rot - d.rot < 0.011 && a.dy !== d.dy, true, 'a later strike of the same letter jitters');
  // per-letter offset is constant: dy differences between strikes are only jitter
  const dys = []; for (let i = 0; i < 30; i++) dys.push(strikeParams(42, 'q', i, 0.7, 0).dy);
  const mean = dys.reduce((x, y) => x + y) / dys.length;
  const other = []; for (let i = 0; i < 30; i++) other.push(strikeParams(42, 'w', i, 0.7, 0).dy);
  const mean2 = other.reduce((x, y) => x + y) / other.length;
  ok(Math.max(...dys) - Math.min(...dys) < 2 * INK.jitterPos + 1e-9, 'a letter sits at its own height, jitter only on top');
  ok(Math.abs(mean - mean2) > 0 , 'letters differ in height');
  const tile = (sp, ch = 'e') => renderStrike(ch, sp, PPI, 100, 100);
  const t1 = tileCoverage(tile(strikeParams(7, 'e', 1, 0.45, 0))), t2 = tileCoverage(tile(strikeParams(7, 'e', 1, 1.0, 0)));
  ok(t2 > t1 * 1.15, `a harder strike covers more (${t1.toFixed(1)} -> ${t2.toFixed(1)})`);
  ok(pressureFromInterval(40) > pressureFromInterval(300) && pressureFromInterval(300) > pressureFromInterval(2000), 'a faster key is a harder strike');
  const hardP = pressureFromInterval(60), softP = pressureFromInterval(1500);
  ok(hardP <= 1 && softP >= 0.3, 'pressure stays in range');
  let prev = Infinity, mono = true; const covs = [];
  for (const n of [0, 500, 1000, 2000, 4000, 8000, 20000]) {
    const cv = tileCoverage(tile(strikeParams(7, 'e', 1, 0.8, n))); covs.push(cv.toFixed(1));
    if (cv > prev + 1e-6) mono = false; prev = cv;
  }
  ok(mono, 'ribbon wear lowers coverage monotonically (' + covs.join(' ') + ')');
  ok(prev < tileCoverage(tile(strikeParams(7, 'e', 1, 0.8, 0))) * 0.8, 'a worn ribbon is clearly lighter');
  let w0 = 2, wm = true; for (let n = 0; n < 30000; n += 250) { const w = wearFactor(n); if (w > w0) wm = false; w0 = w; }
  ok(wm && wearFactor(0) === 1 && wearFactor(1e9) >= INK.wearFloor - 1e-9, 'wearFactor falls from 1 to the floor');
  // tile is not a solid fill: the woven ribbon leaves gaps and the edge is darker than the centre
  const tl = tile(strikeParams(7, 'H', 1, 0.9, 0), 'H');
  let mid = 0, lo = 0, solid = 0;
  for (const v of tl.cov) { if (v > 0.05) { mid++; if (v < 0.6) lo++; if (v > 0.97) solid++; } }
  ok(lo > mid * 0.1, 'ink is not solid: the ribbon texture leaves light spots');
  // overstrike never lowers darkness
  const buf = makePaper(160, 130, 9), sp1 = strikeParams(9, 'o', 1, 0.8, 0), sp2 = strikeParams(9, 'o', 2, 0.5, 0);
  const l1 = strikeTiles('o', sp1, 'black', PPI, 60, 90), l2 = strikeTiles('o', sp2, 'black', PPI, 60, 90), l3 = strikeTiles('x', sp2, 'red', PPI, 60, 90);
  const d0 = darknessSum(buf); applyTiles(buf, l1); const d1 = darknessSum(buf); applyTiles(buf, l2); const d2 = darknessSum(buf); applyTiles(buf, l3); const d3 = darknessSum(buf);
  ok(d1 > d0 && d2 >= d1 && d3 >= d2, `overstrike never lowers darkness (${d0.toFixed(0)} ${d1.toFixed(0)} ${d2.toFixed(0)} ${d3.toFixed(0)})`);
  // pixelwise: no pixel gets lighter
  const b2 = makePaper(160, 130, 9), snap = Uint8ClampedArray.from(b2.data);
  applyTiles(b2, l1); const snap2 = Uint8ClampedArray.from(b2.data); applyTiles(b2, l2);
  let lighter = 0; for (let i = 0; i < snap.length; i++) { if (snap2[i] > snap[i]) lighter++; if (b2.data[i] > snap2[i]) lighter++; }
  eq(lighter, 0, 'no pixel gets lighter');
  // red shadow under a black capital, none under a lower-case letter
  eq(strikeTiles('A', sp1, 'black', PPI, 60, 90).filter(t => t.kind === 'ink').length, 2, 'black capital has a red shadow');
  eq(strikeTiles('a', sp1, 'black', PPI, 60, 90).filter(t => t.kind === 'ink').length, 1, 'black lower-case has none');
  eq(strikeTiles('A', sp1, 'stencil', PPI, 60, 90).filter(t => t.kind === 'ink').length, 0, 'stencil has no ink');
  const st = strikeTiles('A', sp1, 'stencil', PPI, 60, 90); ok(st.length === 1 && st[0].tile.dent.some(v => v > 0.02), 'stencil leaves a dent');
  // repeatable pixels
  const r1 = renderStrike('g', strikeParams(1, 'g', 3, 0.7, 0), PPI, 50, 80), r2 = renderStrike('g', strikeParams(1, 'g', 3, 0.7, 0), PPI, 50, 80);
  ok(r1.cov.every((v, i) => v === r2.cov[i]), 'the same seed gives the same pixels');
  ok(hash32(1, 2, 3) === hash32(1, 2, 3) && hash32(1, 2, 3) !== hash32(1, 2, 4), 'hash is stable');
}

// ---- 2b. the ink parameters added from the typewriter-forensics reading ---------
{
  const covOf = (ch, sp, P, ppi = PPI) => renderStrike(ch, sp, ppi, 100, 100, P);
  const mean = (t) => tileCoverage(t);
  const off = { ...INK, fibreFeather: 0, faceFlat: 0, clogChance: 0, wornFlip: 0 };
  // every parameter exists and is a number or a pair
  for (const k of ['wornFlip', 'faceFlat', 'fibreFeather', 'clogChance', 'clogDensity', 'fingerForce']) ok(typeof INK[k] === 'number' && INK[k] >= 0, `INK.${k} exists`);
  // fingerForce: the little finger strikes softer than the index finger, same request
  {
    const pa = strikeParams(3, 'a', 1, 0.8, 0).pressure, pj = strikeParams(3, 'j', 1, 0.8, 0).pressure;
    ok(fingerWeakness('a') === 1 && fingerWeakness('s') === 0.6 && fingerWeakness('j') === 0, 'finger table: a little, s ring, j index');
    ok(pa < pj * 0.95, `fingerForce: a (${pa.toFixed(3)}) is softer than j (${pj.toFixed(3)})`);
    const z = { ...INK, fingerForce: 0, pressureJitter: 0 };
    eq(strikeParams(3, 'a', 1, 0.8, 0, z).pressure, strikeParams(3, 'j', 1, 0.8, 0, z).pressure, 'fingerForce 0 treats all fingers alike');
    ok(['q', 'P', 'Z', '1'].every(c => strikeParams(3, c, 1, 1, 0).pressure >= 0.2 && strikeParams(3, c, 1, 1, 0).pressure <= 1), 'pressure stays in range with fingerForce');
  }
  // faceFlat: a patchy type face lowers the coverage
  {
    const sp = strikeParams(7, 'H', 1, 0.9, 0);
    const c0 = mean(covOf('H', sp, { ...off, faceFlat: 0 })), c1 = mean(covOf('H', sp, { ...off, faceFlat: 0.3 })), c2 = mean(covOf('H', sp, { ...off, faceFlat: 0.6 }));
    ok(c0 > c1 && c1 > c2, `faceFlat: more patchiness lowers ink (${c0.toFixed(1)} ${c1.toFixed(1)} ${c2.toFixed(1)})`);
    const a = strikeParams(7, 'H', 1, 0.9, 0), b = strikeParams(7, 'H', 9, 0.9, 0);
    eq(a.faceSeed, b.faceSeed, 'faceFlat: the same letter keeps the same type face');
    ok(a.faceSeed !== strikeParams(7, 'W', 1, 0.9, 0).faceSeed, 'faceFlat: other letters have another face');
  }
  // fibreFeather: a ragged edge (more edge variation along the stroke, more pixels in the fringe)
  {
    const sp = strikeParams(7, 'l', 1, 0.9, 0), rough = (t) => { let r = 0; for (let j = 0; j < t.h; j++) for (let i = 1; i < t.w; i++) r += Math.abs(t.cov[j * t.w + i] - t.cov[j * t.w + i - 1]); return r; };
    const t0 = covOf('l', sp, { ...off, fibreFeather: 0, noiseAmount: 0, threadGap: 0 }, 600), t1 = covOf('l', sp, { ...off, fibreFeather: 0.3, noiseAmount: 0, threadGap: 0 }, 600);
    const fringe = (t) => { let n = 0; for (const v of t.cov) if (v > 0.02 && v < 0.5) n++; return n; };
    ok(fringe(t1) > fringe(t0), `fibreFeather: a wider ragged fringe (${fringe(t0)} -> ${fringe(t1)} pixels)`);
    ok(rough(t1) !== rough(t0), 'fibreFeather changes the edge');
  }
  // clog: a dirty slug packs the counter of o; a letter with no counter is untouched
  {
    const dirty = { ...off, clogChance: 1, clogDensity: 0.7 }, clean = { ...off, clogChance: 0 };
    const so = strikeParams(7, 'o', 1, 0.9, 0, dirty), sl = strikeParams(7, 'l', 1, 0.9, 0, dirty);
    ok(hasCounter('o') && hasCounter('e') && hasCounter('a') && !hasCounter('l') && !hasCounter('i'), 'counters: o e a have one, l i do not');
    ok(so.clog > 0 && sl.clog === 0, 'clog: o can be dirty, l cannot');
    const co = mean(covOf('o', so, dirty)), co0 = mean(covOf('o', strikeParams(7, 'o', 1, 0.9, 0, clean), clean));
    ok(co > co0 * 1.15, `clog: a dirty o holds more ink (${co0.toFixed(1)} -> ${co.toFixed(1)})`);
    eq(mean(covOf('l', sl, dirty)).toFixed(3), mean(covOf('l', strikeParams(7, 'l', 1, 0.9, 0, clean), clean)).toFixed(3), 'clog: l is the same dirty or clean');
    // the centre of the o is empty when clean, inked when dirty
    const tc = covOf('o', strikeParams(7, 'o', 1, 0.9, 0, clean), clean, 600), td = covOf('o', so, dirty, 600);
    const cx = Math.round(100 + 5 * 6 - tc.x0), cy = Math.round(100 - 3 * 6 - tc.y0);
    ok(td.cov[cy * td.w + cx] > tc.cov[cy * tc.w + cx] + 0.2, `clog: the counter of o is filled (${tc.cov[cy * tc.w + cx].toFixed(2)} -> ${td.cov[cy * td.w + cx].toFixed(2)})`);
    let chosen = 0; for (let sd = 0; sd < 400; sd++) if (strikeParams(sd, 'e', 1, 0.8, 0).clog > 0) chosen++;
    ok(chosen > 400 * INK.clogChance * 0.5 && chosen < 400 * INK.clogChance * 1.6, `clog: about clogChance of the seeds have a dirty e (${chosen}/400)`);
  }
  // wornFlip: fresh ribbon = heavy rim, worn ribbon = heavy centre. Read a vertical profile through a hyphen at high ppi.
  {
    const P = { ...off, noiseAmount: 0, threadGap: 0, bleed: 0, wornFlip: 0.9, haloStrength: 0 };
    const prof = (n) => {
      const sp = strikeParams(7, '-', 1, 0.45, n, { ...P, pressureJitter: 0 });
      const t = covOf('-', sp, P, 1400); let bestI = 0, bestS = -1;
      for (let i = 0; i < t.w; i++) { let sum = 0; for (let j = 0; j < t.h; j++) sum += t.cov[j * t.w + i]; if (sum > bestS) { bestS = sum; bestI = i; } }
      let mx = 0, sy = 0, sw = 0; for (let j = 0; j < t.h; j++) { const v = t.cov[j * t.w + bestI]; if (v > mx) mx = v; sy += j * v; sw += v; }
      const cj = Math.round(sy / sw); return t.cov[cj * t.w + bestI] / mx;
    };
    const fr = prof(0), wr = prof(30000);
    ok(fr < 0.97 && wr > fr + 0.03, `wornFlip: centre/max is ${fr.toFixed(3)} when fresh and ${wr.toFixed(3)} when worn (heavy rim, then heavy centre)`);
    const z = { ...P, wornFlip: 0 };
    const f0 = (() => { const sp = strikeParams(7, '-', 1, 1, 30000, z); return mean(covOf('-', sp, z, 600)); })(), f1 = mean(covOf('-', strikeParams(7, '-', 1, 1, 30000, P), P, 600));
    ok(Number.isFinite(f0) && Number.isFinite(f1), 'wornFlip: finite coverage');
  }
  // range and repeatability with every effect on
  {
    let inRange = true, same = true;
    for (const ch of 'aeoQ8&gHx,') for (const n of [0, 3000, 30000]) {
      const sp = strikeParams(99, ch, 4, 1, n), a = covOf(ch, sp, INK), b = covOf(ch, strikeParams(99, ch, 4, 1, n), INK);
      for (let i = 0; i < a.cov.length; i++) { if (!(a.cov[i] >= 0 && a.cov[i] <= 1) || !(a.dent[i] >= 0 && a.dent[i] <= 1)) inRange = false; if (a.cov[i] !== b.cov[i]) same = false; }
    }
    ok(inRange, 'every coverage and dent value is in 0..1 with all effects on');
    ok(same, 'the same seed gives the same pixels with all effects on');
    const d1 = makePaper(80, 60, 3), d2 = makePaper(80, 60, 3); applyTiles(d1, strikeTiles('e', strikeParams(3, 'e', 1, 0.9, 0), 'black', PPI, 20, 40)); applyTiles(d2, strikeTiles('e', strikeParams(3, 'e', 1, 0.9, 0), 'black', PPI, 20, 40));
    ok(d1.data.every((v, i) => v === d2.data[i]), 'composited page pixels repeat for a seed');
  }
}

// ---- 3. glyphs -------------------------------------------------------------
{
  let miss = '';
  for (let c = 33; c < 127; c++) if (!glyphSegments(String.fromCharCode(c))) miss += String.fromCharCode(c);
  eq(miss, '', 'every printable ASCII character has a glyph');
}

// ---- 4. the page -----------------------------------------------------------
{
  const html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8'), css = fs.readFileSync(path.join(HERE, 'style.css'), 'utf8'), js = fs.readFileSync(path.join(HERE, 'main.js'), 'utf8');
  const g = html.indexOf('lib/gpu-guard.js'), w = html.indexOf('lib/wishlist.js'), s = html.indexOf('lib/stats-beacon.js'), v = html.indexOf('name="viewport"');
  ok(g > 0 && g < w && w < s && s < v, 'site scripts in order, then the viewport');
  ok(css.includes('[hidden]{display:none!important}'), 'hidden rule');
  ok(html.includes('../typewriter-mechanism/index.html') && html.includes('See how the mechanism works'), 'link to the mechanism page');
  ok(/classList\.add\('in-frame'\)/.test(html), 'in-frame class');
  const ids = new Set([...js.matchAll(/\$\('([A-Za-z]+)'\)/g)].map(m => m[1]));
  const missing = [...ids].filter(id => !html.includes(`id="${id}"`));
  eq(missing.join(','), '', 'each id that main.js reads is in index.html');
  ok(!/body\s*\{[^}]*overflow-x/.test(css), 'overflow-x is not on body');
  ok(!/Playfair|Cormorant|JetBrains/.test(css + html), 'no banned fonts');
}

// ---- 5. screensaver (saver.js)
{
  const S = await import('./saver.js');
  const p1 = S.makePlan(1234, 60), p2 = S.makePlan(1234, 60), p3 = S.makePlan(99, 60);
  ok(JSON.stringify(p1) === JSON.stringify(p2), 'saver: the same seed gives the same plan');
  ok(JSON.stringify(p1.map(x => x.kind)) !== JSON.stringify(p3.map(x => x.kind)), 'saver: a different seed gives a different order');
  ok(p1.every(x => x.dur >= 5 && x.dur <= 12), 'saver: each shot lasts 5 to 12 s');
  ok(p1.every((x, i) => i === 0 || x.kind !== p1[i - 1].kind), 'saver: no shot repeats back to back');
  ok(S.KINDS.every(k => p1.slice(0, 4).some(x => x.kind === k)), 'saver: the first round has all four kinds');
  // typing schedule: replay on the real machine
  let incr = true, gaps = true, bells = 0, mistakes = 0, textOk = true, pr = new Set();
  for (const [i, text] of S.PASSAGES.entries()) {
    const ev = S.typeScript(text, S.rng(i + 5), { mistake: 0.06 }), m = createMachine({ paper: 'letter' });
    let prev = 0;
    for (const e of ev) {
      if (!(e.t > prev)) incr = false;
      if (e.t - prev < S.GAP[0] - 1e-9 && prev > 0) gaps = false;
      if (e.kind === 'cr' ? false : e.t - prev > S.GAP[1] + 1e-9) gaps = false;
      prev = e.t; pr.add(e.pressure);
      if (e.kind === 'char') { const r = m.type(e.ch); if (r.bell) bells++; if (r.type === 'blocked') textOk = false; }
      else if (e.kind === 'space') m.space(); else if (e.kind === 'back') { m.backspace(); mistakes++; } else m.carriageReturn();
    }
    // the final text of each row (cells with an X-out removed) joined equals the passage
    const rows = new Map();
    for (const [k, list] of m.currentPage().cells) { const row = Math.floor(k / 1000), col = k % 1000; const f = list.length > 1 ? null : list[0]; (rows.get(row) || rows.set(row, []).get(row)).push([col, f, list.length]); }
    let got = '';
    for (const row of [...rows.keys()].sort((a, b) => a - b)) { const cells = rows.get(row).sort((a, b) => a[0] - b[0]); let c = cells[0][0], line = ''; for (const [col, f, n] of cells) { while (c < col) { line += ' '; c++; } line += n > 1 ? '' : f; c++; } got += line.trim() + ' '; }
    if (got.replace(/\s+/g, ' ').trim() !== text) textOk = false;
  }
  ok(incr, 'saver: key times are increasing');
  ok(gaps, 'saver: key gaps are 0.07 to 1.6 s');
  ok(textOk, 'saver: typing the script on the real machine gives the passage, wrapped at the bell, X-outs removed');
  ok(bells >= S.PASSAGES.length / 2, `saver: the bell rings (${bells}) and mistakes are backspaced (${mistakes})`);
  ok(pr.size > 40, 'saver: strike pressure varies');
  ok(S.levelFor(100) === 144 && S.levelFor(96) === 96 && S.levelFor(9999) === 2500 && S.levelFor(1600) === 1650, 'saver: ppi level is at or above the need');
  // the ink is drawn at the needed pixel size, not upscaled
  const sp = strikeParams(1, 'g', 3, 0.7, 0), a = S.strikeBuffer({ ch: 'g', col: 20, row: 30, sp }, 216), b = S.strikeBuffer({ ch: 'g', col: 20, row: 30, sp }, 1650);
  ok(b.px.w > a.px.w * 6 && Math.abs(a.w - b.w) < 0.03 && Math.abs(a.x - b.x) < 0.03, `saver: a strike at 1650 ppi has ${b.px.w}x${b.px.h} px (216 ppi: ${a.px.w}x${a.px.h}), the same size in inches`);
  let dark = 0; for (let i = 0; i < b.data.length; i += 4) if (b.data[i] < 128) dark++;
  ok(dark > 100 && b.data[0] === 255 && b.data[3] === 255, 'saver: the strike buffer is white where nothing was struck and dark in the stroke');
  // framing for 16:9 and 9:16
  for (const [w, h, name] of [[1280, 800, '16:9'], [720, 1280, '9:16']]) {
    const band = { t: h * 0.2, b: h * 0.26 }, bf = S.bandFrame(h, band);
    ok(Math.abs(bf.mid - (band.t + (h - band.t - band.b) / 2)) < 1e-9, `saver ${name}: the band centre`);
    let inside = true;
    for (const kind of S.KINDS) for (const u of [0, 0.5, 1]) for (const px of [1.2, 4, 7]) {
      const st = { px, py: 3, line: { y: 2.5, x0: 1, x1: 7.4 } }, v = S.viewFor(kind, st, w, h, band, u, 0.88);
      const box = kind === 'page' ? [PW(), 5.0] : S.SUBJECT[kind], cx = kind === 'push' ? v.cx : kind === 'page' ? v.cx : px - box[0] * 0.36 + 0;
      // the subject box must fit the band and the width
      const bw = (kind === 'page' ? 7.9 : box[0]) * v.S, bh = (kind === 'page' ? 5.0 : box[1]) * v.S;
      if (bw > w + 1e-6 || bh > bf.clear + 1e-6) inside = false;
      if (!Number.isFinite(v.cx + v.cy + v.S)) inside = false;
    }
    ok(inside, `saver ${name}: every shot's subject box fits the clear band and the width`);
  }
  // the director for 200 s on the real machine and ink
  {
    const env = { size: () => ({ w: 1280, h: 800 }), band: () => ({ t: 160, b: 200 }) };
    const d = S.createDirector(env, { seed: 5 }), kinds = [], durs = []; let ls = null, st0 = 0, finite = true, maxStrikes = 0;
    for (let i = 0; i < 60 * 200; i++) {
      d.tick(1 / 60);
      if (d.shot !== ls) { if (ls) durs.push(d.t - st0); ls = d.shot; st0 = d.t; kinds.push(d.shot.kind); }
      const v = d.view; if (![v.cx, v.cy, v.S, v.mid].every(Number.isFinite) || v.S <= 0) finite = false;
      maxStrikes = Math.max(maxStrikes, d.strikes.length);
    }
    ok(kinds.length >= 16 && kinds.every((k, i) => i === 0 || k !== kinds[i - 1]), `saver: the director cut ${kinds.length} shots in 200 s, none repeated`);
    ok(durs.every(x => x >= 5.9 && x <= 12.1), 'saver: real shot lengths are 6 to 12 s');
    ok(finite, 'saver: the camera is finite every frame');
    ok(d.strikes.length > 0 && maxStrikes > 300 && d.machine.pageNo >= 1, `saver: the sheet fills (${maxStrikes} strikes, sheet ${d.sheetId + 1})`);
  }
}
function PW() { return 7.9; }

// ---- 5. rules of the moving parts -------------------------------------------
{
  eq(lock('1', true), '!', 'shift lock shifts digits'); eq(lock('a', true), 'A', 'shift lock shifts letters'); eq(lock('1', false), '1', 'no lock, no shift');
  eq(baseKey('!'), '1', '! is on the 1 key'); eq(baseKey('Q'), 'q', 'Q is on the q key'); ok(isShifted('?') && !isShifted('/'), 'shifted characters are known');
  eq(strikeLevel(0), 0, 'bar at rest'); eq(strikeLevel(SWING_MS), 1, 'bar on the paper when the ink lands'); eq(strikeLevel(STRIKE_MS), 0, 'bar home');
  ok(strikeLevel(SWING_MS - 5) < 1, 'ink lands no earlier than the bar');
  ok(ribbonLevel(SWING_MS * 0.8) === 1 && strikeLevel(SWING_MS * 0.8) < 1, 'ribbon is up before the slug arrives'); eq(ribbonLevel(STRIKE_MS), 0, 'ribbon drops');
  const p = returnPlan(60, 10), a = returnState(p, p.feedMs), b = returnState(p, p.feedMs + p.sweepMs / 2), z = returnState(p, p.dur);
  ok(a.col === 60 && a.feed === 1, 'the line feeds before the carriage moves'); ok(b.col < 60 && b.col > 10, 'the carriage sweeps'); ok(z.done && z.col === 10, 'it ends at the margin');
  ok(returnState(p, p.feedMs + p.sweepMs + 40).col > 10, 'rebound off the margin stop'); ok(returnPlan(10, 10).dur === p.feedMs, 'at the margin only the line feeds');
  ok(Math.abs(approach(approach(0, 1, 8, 28), 1, 8, 28) - approach(0, 1, 16, 28)) < 1e-9, 'easing does not depend on the frame rate');
  ok(canRepeat('space') && canRepeat('back') && !canRepeat('char') && !canRepeat('cr'), 'type keys do not repeat');
}

// ---- 6. the page buffer that ink.js writes -----------------------------------
{
  const main = fs.readFileSync(path.join(HERE, 'main.js'), 'utf8');
  ok(/applyTiles\(pageBuf,/.test(main) && /pageBuf = paper;/.test(main), 'main.js inks the { w, h, data } paper, not an ImageData (which has no w or h)');
}

// ---- 7. the drawn keyboard ----------------------------------------------------
{
  const ids = [...ROWS.join(''), 'space', 'back', 'tab', 'rel', 'cr', 'lock', 'shiftL', 'shiftR'];
  const within = (a, b) => a.x >= b.x - 1e-6 && a.y >= b.y - 1e-6 && a.x + a.w <= b.x + b.w + 1e-6 && a.y + a.h <= b.y + b.h + 1e-6;
  const crosses = (a, b) => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;
  for (const width of [960, 390]) {
    const L = layoutKeys(width), board = { x: 0, y: 0, w: width, h: L.height };
    ok(ids.every((id) => L.keys.filter((k) => k.id === id).length === 1) && L.keys.length === ids.length, `${width}: one drawn key for every key of the layout`);
    ok(L.keys.every((k) => k.drawn.w > 0 && k.drawn.h > 0 && within(k.drawn, k.hit)), `${width}: each hit rectangle contains its drawn key`);
    ok(L.keys.every((k) => within(k.hit, board)), `${width}: no key is clipped`);
    const bad = L.keys.flatMap((a, i) => L.keys.slice(i + 1).filter((b) => crosses(a.hit, b.hit)).map((b) => a.id + '/' + b.id));
    eq(bad.join(' '), '', `${width}: no two hit rectangles intersect`);
    ok(L.keys.every((k) => keyAt(L, k.x, k.y) === k), `${width}: a tap on a cap finds that key`);
    ok(L.keys.every((k) => k.hit.h >= 36 && k.hit.w >= (width < WIDE ? 30 : 36)), `${width}: hit areas are large enough`);
    for (const code of ['Space', 'Backspace', 'Tab', 'Enter', 'NumpadEnter', 'CapsLock', 'ShiftLeft', 'ShiftRight', 'KeyA', 'KeyZ', 'Digit0', 'Digit9', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Semicolon', 'Quote', 'Comma', 'Period', 'Slash']) {
      eq(L.keys.filter((k) => k.id === keyIdForEvent({ code })).length, 1, `${width}: ${code} maps to one drawn key`);
    }
  }
  let sweep = true;
  for (let w = 300; w <= 1000; w++) { const L = layoutKeys(w); sweep = sweep && L.keys.every((a, i) => within(a.drawn, a.hit) && a.hit.x >= -1e-6 && a.hit.x + a.hit.w <= w + 1e-6 && L.keys.every((b, j) => j <= i || !crosses(a.hit, b.hit))); }
  ok(sweep, 'every width from 300 to 1000 px keeps the keys apart and on the board');
  for (const [id, kind] of [['space', 'space'], ['back', 'back'], ['tab', 'tab'], ['rel', 'release'], ['cr', 'cr'], ['lock', 'lock'], ['shiftL', 'shift'], ['shiftR', 'shift']]) eq(actionFor(id).kind, kind, `the ${id} key does ${kind}`);
  ok(actionFor('q').kind === 'char' && actionFor('q').ch === 'q', 'a type key strikes its character');
  eq(keyIdForEvent({ key: '!', code: 'Digit1' }), '1', 'a shifted character moves its base key');
  eq(keyIdForEvent({ key: 'a', code: 'KeyQ' }), 'a', 'another layout moves the key with that legend');
  eq(keyIdForEvent({ key: 'Shift', code: 'ShiftRight' }), 'shiftR', 'right shift moves the right shift key');
  eq(keyLevel(0), 0, 'key at rest'); eq(keyLevel(SWING_MS), 1, 'key is down when the slug lands'); eq(keyLevel(STRIKE_MS), 0, 'key is back up');
  const main = fs.readFileSync(path.join(HERE, 'main.js'), 'utf8');
  ok(/keyLevel\(now - t\)/.test(main) && /actionFor\(k\.id\)/.test(main), 'main.js animates and taps the keys of keys.js');
}

console.log(`${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
