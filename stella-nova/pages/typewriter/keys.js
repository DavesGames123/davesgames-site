// ============================================================================
//  pages/typewriter/keys.js — the keyboard: layout, hit test, drawing (no DOM)
// ----------------------------------------------------------------------------
//  Four stepped rows of round glass-topped keys on stems that rise from the
//  green enamel front, plus the space bar. Same materials and light (upper
//  left) as scene.js. Units are css pixels; the origin is the top left corner
//  of the board. The layout depends only on the width. Under WIDE css pixels
//  the machine keys move to their own row so that the type keys stay wide.
//
//  A key: { id, x, y (middle of the raised cap), w, h (cap), round, legend,
//  drawn (rectangle of cap, travel and stem), hit (rectangle for taps) }.
//  The id of a type key is its unshifted character. The other ids are
//  space, back, tab, rel, cr, lock, shiftL and shiftR.
//
//  GREP MAP
//    grep -n 'layoutKeys'     rows, sizes, drawn and hit rectangles
//    grep -n 'keyAt'          the hit test
//    grep -n 'actionFor'      what a tap on a key does
//    grep -n 'keyIdForEvent'  the drawn key of a hardware key event
//    grep -n 'drawBoard'      static enamel deck and stem slots
//    grep -n 'drawCap'        one cap: chrome ring, paper legend, glass
//    grep -n 'drawKeys'       one frame from the cached layers
// ============================================================================
import { shiftChar, baseKey } from './machine.js';
import { glyphSegments } from './glyphs.js';
import { chrome, lin, fill, rr, dot, textured } from './scene.js';

export const ROWS = ['1234567890-=', 'qwertyuiop[]', "asdfghjkl;'", 'zxcvbnm,./'];
export const WIDE = 540;          // css px: at this width all keys fit in the four rows
export const TRAVEL = 4;          // how far a cap goes down
const STEM = 7;                   // stem that shows under a raised cap
const TAU = Math.PI * 2;

export function layoutKeys(width) {
  const wide = width >= WIDE, keys = [], top = 12;
  const u = wide ? Math.min(width / 15.45, 52) : (width - 4) / 12.25;
  const py = wide ? Math.max(44, Math.min(u + 1, 50)) : 48;
  const d = Math.min(u - 3, py - STEM - TRAVEL - 2, 40);
  const x0 = (width - (wide ? 15.25 : 12.25) * u) / 2;
  // hx, hy, hw, hh: the hit cell. The cap sits in it.
  const add = (id, hx, hy, hw, hh, o = {}) => {
    const round = !!o.round, w = o.capW ?? (round ? d : hw - 5), h = o.capH ?? (round ? d : Math.min(d - 3, 32));
    const x = hx + hw / 2, y = hy + 1 + h / 2 + (hh - h - STEM - 2) / 2;
    keys.push({ id, x, y, w, h, round, legend: o.legend ?? id, stems: o.stems ?? 1,
      drawn: { x: x - w / 2, y: y - h / 2, w, h: h + STEM + 1 }, hit: { x: hx, y: hy, w: hw, h: hh } });
  };
  const utility = [['rel', wide ? 'MARGIN' : 'MARGIN REL'], ['tab', 'TAB'], ['back', wide ? 'BACK' : 'BACK SPACE'], ['cr', 'RETURN']];
  let y = top;
  if (!wide) {
    const w = (width - 4) / 4;
    utility.forEach(([id, legend], i) => add(id, 2 + i * w, y, w, 42, { legend, capH: 27 }));
    y += 44;
  }
  const chars = (row, at) => [...row].forEach((ch, i) => add(ch, x0 + (at + i) * u, y, u, py, { round: true }));
  const act = (id, at, units, legend) => add(id, x0 + at * u, y, units * u, py, { legend });
  if (wide) {
    act('rel', 0, 1.5, 'MARGIN'); chars(ROWS[0], 1.5); act('back', 13.5, 1.75, 'BACK'); y += py;
    act('tab', 0, 1.9, 'TAB'); chars(ROWS[1], 1.9); y += py;
    act('lock', 0, 2.3, 'LOCK'); chars(ROWS[2], 2.3); act('cr', 13.3, 1.95, 'RETURN'); y += py;
    act('shiftL', 0, 2.7, 'SHIFT'); chars(ROWS[3], 2.7); act('shiftR', 12.7, 2.2, 'SHIFT'); y += py;
    add('space', x0 + 4.2 * u, y, 7.6 * u, 36, { capH: 17, stems: 2, legend: '' });
    y += 36;
  } else {
    chars(ROWS[0], 0); y += py;
    chars(ROWS[1], 0.25); y += py;
    chars(ROWS[2], 0.5); y += py;
    act('shiftL', 0, 1.1, 'UP'); chars(ROWS[3], 1.1); act('shiftR', 11.1, 1.1, 'UP'); y += py;
    add('lock', x0, y, 2.6 * u, 44, { legend: 'LOCK', capH: 28 });
    add('space', x0 + 2.8 * u, y, 8 * u, 44, { capH: 22, stems: 2, legend: '' });
    y += 44;
  }
  return { width, height: Math.ceil(y + 8), wide, keys };
}

const inside = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
export function keyAt(layout, x, y) { return layout.keys.find((k) => inside(k.hit, x, y)) || null; }

// What a tap or click on a key does.
export function actionFor(id) {
  if (id === 'shiftL' || id === 'shiftR') return { kind: 'shift' };
  if (id === 'lock') return { kind: 'lock' };
  if (id === 'rel') return { kind: 'release' };
  if (id === 'space' || id === 'back' || id === 'tab' || id === 'cr') return { kind: id };
  return { kind: 'char', ch: id };
}

const CODES = {
  Space: 'space', Backspace: 'back', Tab: 'tab', Enter: 'cr', NumpadEnter: 'cr', CapsLock: 'lock',
  ShiftLeft: 'shiftL', ShiftRight: 'shiftR', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
  Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
};
const DRAWN_CHARS = new Set(ROWS.join(''));
// The drawn key for a hardware key event, or null. A printing key goes by its
// character, so that other keyboard layouts move the key with that legend.
export function keyIdForEvent(e) {
  const k = e.key;
  if (k && k.length === 1 && k !== ' ') { const b = baseKey(k); return DRAWN_CHARS.has(b) ? b : null; }
  const code = e.code || '';
  if (CODES[code]) return CODES[code];
  const m = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(code);
  return m ? (m[1] ? m[1].toLowerCase() : m[2]) : null;
}

// ---- drawing ----------------------------------------------------------------
// The deck: chrome lip under the machine, enamel, and a slot for every stem.
export function drawBoard(c, env, layout) {
  const { width: w, height: h } = layout;
  fill(c, lin(c, 0, 0, 0, h, [[0, '#17392f'], [0.5, '#12302a'], [1, '#0a1d19']]), 0, 0, w, h);
  textured(c, env, 'grain', 0, 0, w, h);
  fill(c, lin(c, 0, 0, w, 0, [[0, 'rgba(190,255,230,.09)'], [0.35, 'rgba(190,255,230,0)'], [1, 'rgba(0,0,0,.3)']]), 0, 0, w, h);
  fill(c, chrome(c, 0, 6), 0, 0, w, 6);
  fill(c, lin(c, 0, 6, 0, 16, [[0, 'rgba(0,0,0,.6)'], [1, 'rgba(0,0,0,0)']]), 0, 6, w, 10);
  for (const k of layout.keys) {
    const y = k.y + k.h / 2 + STEM - 1;
    for (const x of stemsOf(k)) {
      const sw = k.round ? 11 : 13;
      rr(c, x - sw / 2, y - 3, sw, 6, 3); c.fillStyle = '#030605'; c.fill();
      fill(c, 'rgba(200,255,235,.22)', x - sw / 2 + 2, y + 3, sw - 4, 1);
    }
  }
}
const stemsOf = (k) => k.stems === 2 ? [k.x - k.w * 0.32, k.x + k.w * 0.32] : [k.x];

// Legends use the typeface of the page (glyphs.js), so no font file is needed.
function word(c, text, cx, cy, cap, maxW, color, weight = 1.15) {
  const n = text.length, s = Math.min(cap / 9, maxW / (n * 9));
  c.strokeStyle = color; c.lineWidth = weight * s; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath();
  for (let i = 0; i < n; i++) {
    const g = glyphSegments(text[i]); if (!g) continue;
    const ox = cx + (i - n / 2) * 9 * s - 0.5 * s;
    for (let j = 0; j < g.length; j += 4) { c.moveTo(ox + g[j] * s, cy + (4.5 - g[j + 1]) * s); c.lineTo(ox + g[j + 2] * s, cy + (4.5 - g[j + 3]) * s); }
  }
  c.stroke();
}
function legend(c, k, shifted) {
  const ink = '#231d17';
  if (k.legend === 'UP') {                                   // narrow shift key: an arrow
    c.strokeStyle = ink; c.lineWidth = 1.5; c.lineJoin = 'round'; c.beginPath();
    for (const [i, [x, y]] of [[0, -7], [6, -1], [3, -1], [3, 6], [-3, 6], [-3, -1], [-6, -1]].entries()) c[i ? 'lineTo' : 'moveTo'](x, y);
    c.closePath(); c.stroke(); return;
  }
  if (!k.round) { word(c, k.legend, 0, 0, Math.min(9, k.h * 0.32), k.w - 10, ink, 1.35); return; }
  const up = shiftChar(k.id), r = k.w / 2;
  if (/[a-z]/.test(k.id)) word(c, k.id.toUpperCase(), 0, 0, r * 0.82, r * 1.3, ink, 1.3);
  else if (shifted) word(c, up, 0, 0, r * 0.82, r * 1.3, ink, 1.4);
  else { word(c, up, 0, -r * 0.3, r * 0.48, r, '#3a3127', 1.7); word(c, k.id, 0, r * 0.3, r * 0.52, r, ink, 1.5); }
}
// One cap centred on (0, 0).
export function drawCap(c, k, shifted) {
  const w = k.w, h = k.h, x = -w / 2, y = -h / 2, R = h / 2;
  const shape = (inset) => { if (k.round) { c.beginPath(); c.arc(0, 0, R - inset, 0, TAU); } else rr(c, x + inset, y + inset, w - inset * 2, h - inset * 2, Math.max(2, R - inset)); };
  // the skirt under the cap gives it thickness
  c.save(); c.translate(0, 2); shape(0); c.fillStyle = '#23262d'; c.fill(); c.restore();
  shape(0); c.fillStyle = chrome(c, y, y + h); c.fill();
  shape(0.5); c.strokeStyle = 'rgba(12,14,18,.6)'; c.lineWidth = 1; c.stroke();
  const rim = k.id === 'space' ? 2.6 : Math.max(2.2, h * 0.09);
  shape(rim); c.fillStyle = '#15161a'; c.fill();
  if (k.id === 'space') {                                    // lacquered wood bar with chrome ends
    shape(rim); c.fillStyle = lin(c, 0, y, 0, -y, [[0, '#4a4d55'], [0.3, '#202228'], [1, '#08090b']]); c.fill();
    fill(c, 'rgba(255,255,255,.4)', x + h * 0.6, y + rim + 1, w - h * 1.2, 1.2);
    for (const d of [-1, 1]) fill(c, chrome(c, y, y + h), d * (w / 2 - h * 0.9) - 2, y + 0.5, 4, h - 1);
    return;
  }
  // cream paper disc, warmer and darker towards the lower right
  const p = rim + 1.1;
  shape(p); const g = c.createLinearGradient(x, y, -x * 0.6, -y); g.addColorStop(0, '#fbf3dc'); g.addColorStop(0.6, '#ecdfbd'); g.addColorStop(1, '#c6b48d'); c.fillStyle = g; c.fill();
  legend(c, k, shifted);
  // the glass: dark under the rim, a soft specular spot and a thin reflected arc
  c.save(); shape(rim); c.clip();
  const edge = c.createRadialGradient(0, 0, R * 0.55, 0, 0, Math.max(R * 1.05, w / 2));
  edge.addColorStop(0, 'rgba(20,24,30,0)'); edge.addColorStop(1, 'rgba(20,24,30,.30)'); fill(c, edge, x, y, w, h);
  const sx = x + Math.min(w, h * 1.6) * 0.32, sy = y + h * 0.26;
  const spot = c.createRadialGradient(sx, sy, 0, sx, sy, h * 0.36); spot.addColorStop(0, 'rgba(255,255,255,.75)'); spot.addColorStop(1, 'rgba(255,255,255,0)'); fill(c, spot, x, y, w, h);
  fill(c, lin(c, 0, y, 0, 0, [[0, 'rgba(255,255,255,.20)'], [1, 'rgba(255,255,255,0)']]), x, y, w, h / 2);
  c.restore();
  c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 0.8; c.beginPath(); c.arc(k.round ? 0 : -x - R, 0, R - rim - 0.8, 0.12 * Math.PI, 0.42 * Math.PI); c.stroke();
}

// s: { dpr, levels: Map(id -> 0..1), shifted, lamp (shift lock is on) }
// cache: an object the caller keeps; the static layers live in it.
export function drawKeys(c, env, layout, s, cache) {
  const dpr = s.dpr || 1, stamp = `${layout.width}x${layout.height}x${dpr}`;
  if (cache.stamp !== stamp) { cache.stamp = stamp; cache.board = null; cache.caps = new Map(); }
  const sprite = (w, h, draw) => {
    const cv = env.canvas(Math.ceil(w * dpr), Math.ceil(h * dpr)), g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); draw(g); return cv;
  };
  if (!cache.board) cache.board = sprite(layout.width, layout.height, (g) => drawBoard(g, env, layout));
  if (!cache.shadow) cache.shadow = env.canvas(64, 64);
  if (!cache.shadowDone) {
    const g = cache.shadow.getContext('2d'), r = g.createRadialGradient(32, 32, 14, 32, 32, 32);
    r.addColorStop(0, 'rgba(0,0,0,.62)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); cache.shadowDone = true;
  }
  c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(cache.board, 0, 0); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const k of layout.keys) {
    const level = s.levels.get(k.id) || 0, dy = level * TRAVEL, lift = 1 - level;
    // contact shadow: down and to the right of a raised key, tight under a struck one
    const grow = 3 + lift * 6, off = 2 + lift * 6;
    c.globalAlpha = 0.95 - lift * 0.2;
    c.drawImage(cache.shadow, k.x - k.w / 2 - grow / 2 + off * 0.6, k.y - k.h / 2 + off + dy - grow / 2 + 1, k.w + grow, k.h + grow);
    c.globalAlpha = 1;
    for (const x of stemsOf(k)) {
      const y0 = k.y + dy, y1 = k.y + k.h / 2 + STEM - 1, sw = k.round ? 5 : 6;
      fill(c, lin(c, x - sw / 2, 0, x + sw / 2, 0, [[0, '#dfe4ec'], [0.35, '#9aa2af'], [1, '#2c3038']]), x - sw / 2, y0, sw, y1 - y0);
    }
    const shifted = s.shifted && k.round && !/[a-z]/.test(k.id), key = `${k.id}${shifted ? '^' : ''}`;
    let cap = cache.caps.get(key);
    if (!cap) cache.caps.set(key, cap = sprite(k.w + 4, k.h + 6, (g) => { g.translate(k.w / 2 + 2, k.h / 2 + 2); drawCap(g, k, shifted); }));
    c.drawImage(cap, k.x - k.w / 2 - 2, k.y - k.h / 2 - 2 + dy, cap.width / dpr, cap.height / dpr);
    if (level > 0) { c.fillStyle = `rgba(0,0,0,${0.16 * level})`; rr(c, k.x - k.w / 2, k.y - k.h / 2 + dy, k.w, k.h, k.h / 2); c.fill(); }
    if (k.id === 'lock') dot(c, k.x + k.w / 2 - 8, k.y - k.h / 2 + dy + 8, 2.6, s.lamp ? '#e0442f' : '#4a1d18');
  }
}
