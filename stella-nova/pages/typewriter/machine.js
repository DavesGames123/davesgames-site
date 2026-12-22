// ============================================================================
//  pages/typewriter/machine.js — the typewriter's carriage and paper (pure, no DOM)
// ----------------------------------------------------------------------------
//  Typewriter rules, not text-editor rules. Columns are 1/10 inch (10 pitch).
//  Rows are 1/12 inch, so one line at spacing 1 is 2 rows (6 lines an inch),
//  1.5 is 3 rows, 2 is 4 rows. A strike is permanent. Backspace only moves the
//  carriage back; a second strike on the same cell is stored on top (overstrike).
//
//  GREP MAP
//    grep -n 'PAPERS'          sheet sizes in columns and rows
//    grep -n 'createMachine'   the state and the keys
//    grep -n 'type(ch'         a printing key: strike, bell, lock
//    grep -n 'backspace'       move back, no erase, stops at the left margin
//    grep -n 'tab()'           next tab stop
//    grep -n 'carriageReturn'  return plus line feed, page feed
//    grep -n 'marginRelease'   free the lock
//    grep -n 'isLocked'        keys lock at the right margin
//    grep -n 'shiftChar'       US shift map, shift lock, the key of a character
// ============================================================================
export const PAPERS = {
  letter: { name: 'US Letter', cols: 85, rows: 132 },   // 8.5 x 11 in
  a4:     { name: 'A4',        cols: 82, rows: 140 },   // 8.27 x 11.69 in
};
export const BELL_BEFORE = 8;        // columns before the right margin
export const TAB_EVERY = 5;
export const SHIFT_MAP = {
  '1': '!', '2': '@', '3': '#', '4': '$', '5': '%', '6': '^', '7': '&', '8': '*', '9': '(', '0': ')',
  '-': '_', '=': '+', '[': '{', ']': '}', '\\': '|', ';': ':', "'": '"', ',': '<', '.': '>', '/': '?', '`': '~',
};
export const UNSHIFT_MAP = Object.fromEntries(Object.entries(SHIFT_MAP).map(([a, b]) => [b, a]));
// Shift on the drawn keys.
export function shiftChar(ch) { return SHIFT_MAP[ch] || (/[a-z]/.test(ch) ? ch.toUpperCase() : ch); }
// Shift lock holds the whole basket down, so it shifts every key, not letters only.
export function applyCaps(ch, caps) { return caps ? shiftChar(ch) : ch; }
// The key that carries a character, and whether it needs shift.
export const baseKey = (ch) => UNSHIFT_MAP[ch] || ch.toLowerCase();
export const isShifted = (ch) => ch !== baseKey(ch);
// Curly quotes, dashes and so on become the nearest key on this machine.
export function normalizeChar(ch) {
  const m = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', ' ': ' ' };
  return m[ch] || ch;
}

export function createMachine(opts = {}) {
  const paper = PAPERS[opts.paper] || PAPERS.letter;
  const m = {
    paperKey: opts.paper in PAPERS ? opts.paper : 'letter',
    cols: paper.cols, rows: paper.rows,
    leftMargin: opts.leftMargin ?? 10,
    rightMargin: opts.rightMargin ?? paper.cols - 10,
    topRow: opts.topRow ?? 12,
    bottomRow: opts.bottomRow ?? paper.rows - 12,
    spacing: opts.spacing ?? 1,
    col: 0, row: 0,
    released: false,
    caps: false,
    pageNo: 1,
    totalStrikes: 0,
    pages: [],
    tabs: [],
  };
  m.bellCol = m.rightMargin - BELL_BEFORE;
  m.col = m.leftMargin; m.row = m.topRow;
  m.pages.push({ cells: new Map(), strikes: 0 });
  for (let c = m.leftMargin + TAB_EVERY; c < m.rightMargin; c += TAB_EVERY) m.tabs.push(c);

  const page = () => m.pages[m.pages.length - 1];
  const hardEnd = () => m.cols;                              // no cell at or beyond this
  const key = (row, col) => row * 1000 + col;
  const lineRows = () => ({ 1: 2, 1.5: 3, 2: 4 }[m.spacing] || 2);

  m.isLocked = () => m.col >= (m.released ? hardEnd() : m.rightMargin);
  m.currentPage = page;
  m.cellAt = (col, row = m.row, pg = page()) => pg.cells.get(key(row, col)) || [];
  m.lineStep = lineRows;

  function passBell(prev) { return prev < m.bellCol && m.col >= m.bellCol; }

  // A printing key. Returns { type: 'strike' | 'blocked', ... }
  m.type = (ch) => {
    if (m.isLocked()) return { type: 'blocked', col: m.col, row: m.row };
    const prev = m.col, pg = page(), k = key(m.row, m.col);
    let list = pg.cells.get(k);
    const over = !!(list && list.length);
    if (!list) { list = []; pg.cells.set(k, list); }
    list.push(ch);
    pg.strikes++; m.totalStrikes++;
    const ev = { type: 'strike', ch, col: m.col, row: m.row, page: m.pageNo, overstrike: over, count: list.length, bell: false, locked: false };
    m.col++;
    ev.bell = passBell(prev);
    ev.locked = m.isLocked();
    return ev;
  };
  // Space moves one pitch and prints nothing. It is a key, so it locks too.
  m.space = () => {
    if (m.isLocked()) return { type: 'blocked', col: m.col, row: m.row };
    const prev = m.col; m.col++;
    return { type: 'space', col: m.col, bell: passBell(prev), locked: m.isLocked() };
  };
  // Backspace: back one pitch, nothing is erased. The left margin stop holds the
  // carriage there until margin release.
  m.backspace = () => {
    if (m.col === m.leftMargin && !m.released) return { type: 'blocked', col: m.col, row: m.row };
    if (m.col <= 0) return { type: 'move', col: m.col };
    m.col--;
    return { type: 'move', col: m.col };
  };
  m.tab = () => {
    if (m.isLocked()) return { type: 'blocked', col: m.col, row: m.row };
    const prev = m.col, limit = m.released ? hardEnd() : m.rightMargin;
    const next = m.tabs.find(t => t > m.col);
    m.col = Math.min(next === undefined ? limit : next, limit);
    return { type: 'tab', from: prev, col: m.col, bell: passBell(prev), locked: m.isLocked() };
  };
  m.setTab = (c) => { if (!m.tabs.includes(c)) { m.tabs.push(c); m.tabs.sort((a, b) => a - b); } };
  m.clearTab = (c) => { m.tabs = m.tabs.filter(t => t !== c); };
  // Carriage return and line feed. Page feed when the next line is below the bottom margin.
  m.carriageReturn = () => {
    const from = m.col, fromRow = m.row;
    m.col = m.leftMargin; m.released = false;
    m.row += lineRows();
    let feed = false;
    if (m.row > m.bottomRow) {
      feed = true; m.pageNo++; m.pages.push({ cells: new Map(), strikes: 0 }); m.row = m.topRow;
    }
    return { type: 'cr', fromCol: from, fromRow, col: m.col, row: m.row, feed, page: m.pageNo };
  };
  // Line feed alone (platen knob), no carriage move.
  m.lineFeed = () => {
    const fromRow = m.row; m.row += lineRows(); let feed = false;
    if (m.row > m.bottomRow) { feed = true; m.pageNo++; m.pages.push({ cells: new Map(), strikes: 0 }); m.row = m.topRow; }
    return { type: 'lf', fromRow, row: m.row, feed, page: m.pageNo };
  };
  // Margin release: lets the carriage go past the margin until it returns.
  m.marginRelease = () => { m.released = true; return { type: 'release', locked: m.isLocked() }; };
  m.setSpacing = (s) => { if ([1, 1.5, 2].includes(s)) m.spacing = s; };
  m.setCaps = (on) => { m.caps = !!on; };
  // New sheet by hand: a fresh page, carriage at the left margin, top margin.
  m.newSheet = () => {
    m.pageNo++; m.pages.push({ cells: new Map(), strikes: 0 });
    m.col = m.leftMargin; m.row = m.topRow; m.released = false;
    return { type: 'sheet', page: m.pageNo };
  };
  // Readout: single-spaced line number on this page, and how many fit.
  m.lineNo = () => Math.floor((m.row - m.topRow) / 2) + 1;
  m.linesPerPage = () => Math.floor((m.bottomRow - m.topRow) / 2) + 1;
  m.column = () => m.col - m.leftMargin + 1;
  return m;
}
