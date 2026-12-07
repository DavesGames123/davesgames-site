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
//  Usage: node stella-nova/pages/typewriter/tests.mjs      Exit 1 on any failure.
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMachine, shiftChar, applyCaps, BELL_BEFORE } from './machine.js';
import { INK, strikeParams, pressureFromInterval, wearFactor, renderStrike, strikeTiles, applyTiles, tileCoverage, makePaper, darknessSum, hash32 } from './ink.js';
import { glyphSegments } from './glyphs.js';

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
  m.backspace(); m.backspace(); m.backspace(); eq(m.col, 7, 'backspace goes left of the margin');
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
  eq(shiftChar('1'), '!', 'shift 1'); eq(shiftChar('a'), 'A', 'shift a'); eq(applyCaps('a', true), 'A', 'caps a'); eq(applyCaps('1', true), '1', 'caps keeps digits');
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

console.log(`${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
