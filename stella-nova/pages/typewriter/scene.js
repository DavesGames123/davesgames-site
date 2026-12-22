// ============================================================================
//  pages/typewriter/scene.js — the machine from the typist's seat (no DOM)
// ----------------------------------------------------------------------------
//  All drawing takes a 2D context. Units are css pixels at 96 an inch and the
//  origin is the print point (x = 0, y = the baseline). The caller sets the
//  transform, so main.js draws at size 1 and saver.js draws at any zoom.
//  The light comes from the upper left.
//
//  Order of one frame:
//    drawRoom    backdrop                          (static, can be cached)
//    drawPlaten  paper table, platen, knobs, lever (moves with the carriage)
//    the sheet   the caller draws it, clipped above G.tuck
//    drawPaperShade  the curve of the paper round the platen
//    drawBody    enamel front and type basket      (static, can be cached)
//    drawCarriage    bail, scale, front rail, margin stops
//    drawWorks   spools, ribbon, card guide, typebar
//
//  A view v = { x0, x1, y0, y1 } is the visible area in these units.
//  A state s: see the comment of each function.
//  env.canvas(w, h) makes an offscreen canvas for the noise tiles.
//
//  GREP MAP
//    grep -n 'export const G'       the fixed geometry
//    grep -n 'export function'      the draw calls above
//    grep -n 'barPose'              where a typebar is at a swing level
//    grep -n 'ribbonTop'            height of the ribbon for each setting
// ============================================================================
export const G = {
  pitch: 9.6,          // one column
  platen: [-38, 36],   // top and bottom of the platen front
  tuck: 36,            // the sheet goes under the card holder here
  bail: -74,           // centre of the paper bail
  rail: [38, 58],      // carriage front rail
  body: 58,            // top of the enamel front
  slugY: -4.3,         // middle of a capital above the baseline
  below: 176,          // room the machine needs under the baseline
};
const TAU = Math.PI * 2;
export const lin = (c, x0, y0, x1, y1, stops) => { const g = c.createLinearGradient(x0, y0, x1, y1); for (const [o, col] of stops) g.addColorStop(o, col); return g; };
export const fill = (c, style, x, y, w, h) => { c.fillStyle = style; c.fillRect(x, y, w, h); };
export const rr = (c, x, y, w, h, r) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); };
export const dot = (c, x, y, r, style) => { c.fillStyle = style; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
// chrome and nickel: a bright sky band, a dark horizon, a warm bounce at the bottom
export const chrome = (c, y0, y1) => lin(c, 0, y0, 0, y1, [[0, '#6d7480'], [0.18, '#f7f9fc'], [0.42, '#b9c0cb'], [0.55, '#4b515c'], [0.78, '#8d949f'], [0.92, '#d9d4c8'], [1, '#5c6069']]);

// ---- noise tiles ------------------------------------------------------------
const tiles = new WeakMap();
function pattern(c, env, name) {
  let t = tiles.get(c); if (!t) tiles.set(c, t = {});
  if (t[name] !== undefined) return t[name];
  let s = name.length * 7919;
  const r = () => (s = (Math.imul(s, 48271) + 12345) >>> 0) / 4294967296;
  const n = name === 'weave' ? 4 : 96, cv = env && env.canvas(n, n), g = cv && cv.getContext('2d');
  if (!g) return (t[name] = null);
  if (name === 'weave') {                                    // warp over weft, two threads each way
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const over = ((i >> 1) + (j >> 1)) % 2;
      g.fillStyle = over ? (i % 2 ? 'rgba(255,255,255,.20)' : 'rgba(255,255,255,.05)') : (j % 2 ? 'rgba(0,0,0,.45)' : 'rgba(255,255,255,.08)');
      g.fillRect(i, j, 1, 1);
    }
  } else {                                                   // speckle: rubber wear, enamel grain, dry ribbon
    const count = name === 'dry' ? 260 : 900;
    for (let i = 0; i < count; i++) {
      const light = r() < 0.5, a = name === 'dry' ? 0.5 : name === 'wear' ? 0.10 : 0.06;
      g.fillStyle = light || name === 'dry' ? `rgba(215,215,225,${a * r()})` : `rgba(0,0,0,${a * 2 * r()})`;
      const w = name === 'wear' ? 1 + r() * 7 : name === 'dry' ? 2 + r() * 8 : 1;
      g.fillRect(r() * n, r() * n, w, 1 + (name === 'dry' ? r() * 2 : 0));
    }
  }
  return (t[name] = c.createPattern(cv, 'repeat'));
}
export function textured(c, env, name, x, y, w, h) { const p = pattern(c, env, name); if (p) fill(c, p, x, y, w, h); }

// ---- static layers ----------------------------------------------------------
export function drawRoom(c, v) {
  fill(c, lin(c, 0, v.y0, 0, v.y1, [[0, '#0b0e15'], [0.6, '#151a26'], [1, '#0a0c12']]), v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
  const g = c.createRadialGradient(v.x0 + (v.x1 - v.x0) * 0.22, v.y0, 10, v.x0 + (v.x1 - v.x0) * 0.22, v.y0, (v.x1 - v.x0) * 0.8);
  g.addColorStop(0, 'rgba(255,226,180,.13)'); g.addColorStop(1, 'rgba(255,226,180,0)');
  fill(c, g, v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
}
export const basketRadius = (v) => Math.max(92, Math.min(170, (v.x1 - v.x0) * 0.3));
// The enamel front with the half-round opening of the type basket. s: { shift 0..1 }
export function drawBody(c, env, v, s = {}) {
  const w = v.x1 - v.x0, y = G.body, R = basketRadius(v), drop = (s.shift || 0) * 7;
  c.save();
  c.beginPath(); c.rect(v.x0, y, w, Math.max(0, v.y1 - y)); c.clip();
  fill(c, lin(c, 0, y, 0, y + 130, [[0, '#2f6a5c'], [0.1, '#1f4d43'], [0.55, '#153a33'], [1, '#0a201c']]), v.x0, y, w, v.y1 - y);
  textured(c, env, 'grain', v.x0, y, w, v.y1 - y);
  fill(c, lin(c, v.x0, 0, v.x1, 0, [[0, 'rgba(190,255,230,.10)'], [0.35, 'rgba(190,255,230,0)'], [1, 'rgba(0,0,0,.34)']]), v.x0, y, w, v.y1 - y);
  // clearcoat: a sharp highlight on the rounded shoulder and a soft window reflection
  fill(c, lin(c, 0, y, 0, y + 9, [[0, 'rgba(255,255,255,0)'], [0.3, 'rgba(235,255,248,.55)'], [1, 'rgba(255,255,255,0)']]), v.x0, y, w, 9);
  c.fillStyle = 'rgba(220,250,240,.07)'; c.beginPath(); c.moveTo(v.x0 + w * 0.05, y + 10); c.lineTo(v.x0 + w * 0.2, y + 10); c.lineTo(v.x0 + w * 0.11, v.y1); c.lineTo(v.x0 - w * 0.02, v.y1); c.fill();
  // basket opening with its chrome lip
  c.fillStyle = '#050607'; c.beginPath(); c.ellipse(0, y - 1, R, R * 0.68, 0, 0, Math.PI); c.fill();
  c.lineWidth = 4; c.strokeStyle = chrome(c, y, y + R * 0.68); c.beginPath(); c.ellipse(0, y - 1, R + 1.5, R * 0.68 + 1.5, 0, 0, Math.PI); c.stroke();
  // the segment and the resting typebars
  c.lineCap = 'round';
  for (let i = 0; i < 43; i++) {
    const p = barPose(v, (i / 42 - 0.5), 0, drop);
    c.strokeStyle = i % 2 ? '#59616d' : '#8b939f'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(p.px, p.py); c.lineTo(p.x, p.y); c.stroke();
    dot(c, p.x, p.y, 1.7, '#aab1bc');
  }
  c.strokeStyle = chrome(c, y + R * 0.3, y + R * 0.64); c.lineWidth = 5; c.beginPath(); c.ellipse(0, y + drop, R * 0.8, R * 0.54, 0, 0.12, Math.PI - 0.12); c.stroke();
  fill(c, lin(c, 0, y, 0, y + 22, [[0, 'rgba(0,0,0,.75)'], [1, 'rgba(0,0,0,0)']]), -R, y, R * 2, 22);
  c.restore();
}

// ---- carriage: behind the sheet ---------------------------------------------
// s: { left, right (paper edges), row, lever 0..1 }
export function drawPlaten(c, env, v, s) {
  const [t, b] = G.platen, h = b - t, a = s.left - 20, e = s.right + 20;
  // paper table behind the sheet
  rr(c, s.left - 6, -150, s.right - s.left + 12, 150 + t, 8); c.fillStyle = lin(c, 0, -150, 0, t, [[0, 'rgba(70,82,96,0)'], [0.55, '#2a323d'], [1, '#12161c']]); c.fill();
  fill(c, lin(c, 0, b, 0, b + 16, [[0, 'rgba(0,0,0,.55)'], [1, 'rgba(0,0,0,0)']]), a, b, e - a, 16);
  rr(c, a, t, e - a, h, 5);
  c.fillStyle = lin(c, 0, t, 0, b, [[0, '#101013'], [0.13, '#35353b'], [0.25, '#6a6a73'], [0.34, '#34343a'], [0.66, '#18181c'], [0.9, '#08080a'], [1, '#1d1a18']]); c.fill();
  textured(c, env, 'wear', a, t + 2, e - a, h - 4);
  for (const [x, dir] of [[a, -1], [e, 1]]) {
    if (x + dir * 46 < v.x0 || x + dir * -2 > v.x1) continue;
    // chrome end collar, spindle and the knurled knob
    const cx = dir < 0 ? x - 9 : x;
    fill(c, chrome(c, t - 3, b + 3), cx, t - 3, 9, h + 6);
    const kx = dir < 0 ? x - 37 : x + 15, kw = 22;
    fill(c, chrome(c, -9, 9), dir < 0 ? x - 16 : x + 9, -9, 7, 18);
    rr(c, kx, -28, kw, 56, 7); c.fillStyle = lin(c, 0, -28, 0, 28, [[0, '#141418'], [0.22, '#55555e'], [0.45, '#27272d'], [1, '#08080a']]); c.fill();
    const turn = ((s.row || 0) * 0.9) % 1;                     // the knurls roll as the line feeds
    for (let i = -6; i <= 6; i++) {
      const ang = (i + turn) / 13 * Math.PI; if (Math.abs(ang) >= Math.PI / 2) continue;
      const yy = Math.sin(ang) * 26, shade = Math.cos(ang);
      fill(c, `rgba(255,255,255,${0.20 * shade * (yy < 0 ? 1 : 0.35)})`, kx + 2, yy, kw - 4, 1.2 * shade);
      fill(c, 'rgba(0,0,0,.55)', kx + 2, yy + 1.4 * shade, kw - 4, shade);
    }
    fill(c, chrome(c, -10, 10), dir < 0 ? kx - 4 : kx + kw, -10, 4, 20);
  }
  // carriage return lever on the left end; it swings as the line feeds
  const lx = a - 14, sw = (s.lever || 0) * 20;
  c.lineCap = 'round'; c.lineJoin = 'round';
  const path = () => { c.beginPath(); c.moveTo(lx, -30); c.quadraticCurveTo(lx - 14, -66, lx - 46 + sw, -82 + sw * 0.2); };
  c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 9; c.save(); c.translate(4, 6); path(); c.stroke(); c.restore();
  c.strokeStyle = '#6c737f'; c.lineWidth = 8; path(); c.stroke(); c.strokeStyle = '#dfe3ea'; c.lineWidth = 3; c.save(); c.translate(-1, -1.5); path(); c.stroke(); c.restore();
  c.save(); c.translate(lx - 46 + sw, -82 + sw * 0.2); c.rotate(-0.5);
  rr(c, -16, -8, 24, 15, 7); c.fillStyle = lin(c, 0, -8, 0, 7, [[0, '#f4ead2'], [0.6, '#cbbd9b'], [1, '#877a5c']]); c.fill(); c.restore();
}

// ---- the sheet round the platen ---------------------------------------------
// s: { left, right }. Call it after the sheet is drawn.
export function drawPaperShade(c, v, s) {
  const [t] = G.platen, x = s.left, w = s.right - s.left;
  c.save(); c.beginPath(); c.rect(x, v.y0, w, G.tuck - v.y0); c.clip();
  c.globalCompositeOperation = 'multiply';
  // the crease of light where the flat sheet meets the roller, then the turn under
  fill(c, lin(c, 0, t - 22, 0, t + 6, [[0, '#ffffff'], [0.75, '#dcd8ce'], [1, '#ffffff']]), x, t - 22, w, 28);
  fill(c, lin(c, 0, 0, 0, G.tuck, [[0, '#ffffff'], [0.55, '#dedbd3'], [1, '#85837f']]), x, 0, w, G.tuck);
  fill(c, lin(c, x, 0, x + w, 0, [[0, '#f0eeea'], [0.06, '#ffffff'], [0.72, '#ffffff'], [1, '#d2cec6']]), x, v.y0, w, G.tuck - v.y0);
  fill(c, lin(c, 0, v.y0, 0, v.y0 + 90, [[0, '#6d7078'], [1, '#ffffff']]), x, v.y0, w, 90);
  c.globalCompositeOperation = 'source-over';
  fill(c, lin(c, 0, -30, 0, -6, [[0, 'rgba(255,255,255,0)'], [0.5, 'rgba(255,253,244,.30)'], [1, 'rgba(255,255,255,0)']]), x, -30, w, 24);
  fill(c, 'rgba(255,255,255,.55)', x, v.y0, 1, G.tuck - v.y0);                // cut edges of the sheet
  fill(c, 'rgba(0,0,0,.22)', x + w - 1, v.y0, 1, G.tuck - v.y0);
  c.restore();
}

// ---- carriage: in front of the sheet ----------------------------------------
// s: { left, right, col, cols, leftMargin, rightMargin, bellCol }
export function drawCarriage(c, env, v, s) {
  const P = G.pitch, X = (col) => (col - s.col) * P, by = G.bail;
  const c0 = Math.max(0, Math.floor(s.col + v.x0 / P) - 1), c1 = Math.min(s.cols, Math.ceil(s.col + v.x1 / P) + 1);
  // paper bail: a shadow on the sheet, the rod with the engraved scale, two rollers, the arms
  fill(c, lin(c, 0, by + 8, 0, by + 24, [[0, 'rgba(30,26,20,.30)'], [1, 'rgba(30,26,20,0)']]), s.left, by + 8, s.right - s.left, 16);
  const a = s.left - 16, e = s.right + 16;
  fill(c, chrome(c, by - 8, by + 8), a, by - 8, e - a, 16);
  c.strokeStyle = '#23262c'; c.lineWidth = 0.8; c.beginPath();
  for (let col = c0; col <= c1; col++) { c.moveTo(X(col), by - 6); c.lineTo(X(col), by - (col % 10 === 0 ? 0 : col % 5 === 0 ? 1.5 : 3.5)); }
  c.stroke();
  c.fillStyle = '#17191e'; c.font = '600 7px Inter,system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let col = Math.ceil(c0 / 10) * 10; col <= c1; col += 10) c.fillText(String(col), X(col), by + 3.5);
  for (const f of [0.22, 0.78]) {
    const x = s.left + (s.right - s.left) * f;
    rr(c, x - 24, by - 10, 48, 20, 6); c.fillStyle = lin(c, 0, by - 10, 0, by + 10, [[0, '#17171a'], [0.3, '#56565f'], [0.55, '#222228'], [1, '#050506']]); c.fill();
    fill(c, chrome(c, by - 10, by + 10), x - 27, by - 10, 3, 20); fill(c, chrome(c, by - 10, by + 10), x + 24, by - 10, 3, 20);
  }
  c.lineCap = 'round';
  for (const [x, d] of [[a, -1], [e, 1]]) {
    c.strokeStyle = '#7b828e'; c.lineWidth = 6; c.beginPath(); c.moveTo(x, by); c.quadraticCurveTo(x + d * 14, by + 30, x + d * 2, G.platen[0] + 4); c.stroke();
    c.strokeStyle = '#e4e8ee'; c.lineWidth = 1.6; c.stroke();
    dot(c, x, by, 7, chrome(c, by - 7, by + 7)); dot(c, x, by, 2, '#2a2d33');
  }
  // front rail with the rack, margin stops and bell stop
  const [rt, rb] = G.rail, ra = s.left - 34, re = s.right + 34;
  fill(c, lin(c, 0, rb, 0, rb + 12, [[0, 'rgba(0,0,0,.5)'], [1, 'rgba(0,0,0,0)']]), ra, rb, re - ra, 12);
  fill(c, lin(c, 0, rt, 0, rb, [[0, '#c9ced7'], [0.12, '#6e7682'], [0.6, '#343a44'], [1, '#171a20']]), ra, rt, re - ra, rb - rt);
  for (let col = c0; col <= c1; col++) { fill(c, 'rgba(0,0,0,.6)', X(col) - 2, rb - 6, 4, 6); fill(c, 'rgba(255,255,255,.22)', X(col) - 2, rb - 7, 4, 1); }
  const stop = (col, face) => {
    const x = X(col); if (x < v.x0 - 12 || x > v.x1 + 12) return;
    rr(c, x - 5, rt + 1, 10, 13, 2); c.fillStyle = lin(c, x - 5, 0, x + 5, 0, face); c.fill();
    fill(c, 'rgba(0,0,0,.45)', x - 0.6, rt + 3, 1.2, 9);
  };
  stop(s.bellCol, [[0, '#ffe7a6'], [0.5, '#c99a2e'], [1, '#6e5214']]);
  for (const col of [s.leftMargin, s.rightMargin]) stop(col, [[0, '#ff9c8d'], [0.5, '#c0392b'], [1, '#5e170f']]);
}

// ---- ribbon, card guide, typebar (fixed at the print point) -----------------
// Where the typebar for key position k (-0.5..0.5) is at swing level p (0..1).
export function barPose(v, k, p, drop = 0) {
  const R = basketRadius(v), th = k * 2.5;
  const px = Math.sin(th) * R * 0.8, py = G.body + Math.cos(th) * R * 0.54 + drop;
  const rx = px * 0.66, ry = G.body + (py - G.body) * 0.55 + drop * 0.5;
  return { px, py, x: rx * (1 - p), y: ry + (G.slugY - ry) * p, tilt: Math.atan2(-px, py - G.slugY) * -(1 - p) };
}
// Top edge of the ribbon. The upper half is black and the lower half is red, so
// red rises higher than black. Stencil leaves the ribbon down.
export function ribbonTop(ribbon, lift) {
  if (ribbon === 'stencil') return 22;
  const rest = 8, up = ribbon === 'red' ? -21.5 : -10.5;
  return rest + (up - rest) * lift;
}
const RIB = 11;       // height of one colour
// s: { ribbon, lift 0..1, wear 0..1, spin, bars: [{ k, p, ch, alpha }], shift 0..1 }
export function drawWorks(c, env, v, s) {
  const R = basketRadius(v), sx = R + 46, sy = G.body + 36, top = ribbonTop(s.ribbon, s.lift || 0);
  // ribbon from the spools to the vibrator
  for (const d of [-1, 1]) {
    c.fillStyle = lin(c, 0, top, 0, sy, [[0, '#1c1c22'], [1, '#09090c']]);
    c.beginPath(); c.moveTo(d * 30, top); c.lineTo(d * sx, sy - 9); c.lineTo(d * sx, sy + 3); c.lineTo(d * 30, top + RIB * 2); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(190,40,40,.65)'; c.lineWidth = 3; c.beginPath(); c.moveTo(d * 30, top + RIB * 2 - 2); c.lineTo(d * sx, sy + 1.5); c.stroke();
    // spool
    c.save(); c.translate(d * sx, sy);
    dot(c, 3, 5, 26, 'rgba(0,0,0,.45)');
    dot(c, 0, 0, 25, chrome(c, -25, 25)); dot(c, 0, 0, 21, '#16171c'); dot(c, 0, 0, 16, s.ribbon === 'red' ? '#4a1414' : '#1f1f27');
    c.rotate((s.spin || 0) * 0.22 * d);
    c.strokeStyle = '#c6ccd6'; c.lineWidth = 3.5; c.beginPath(); for (let i = 0; i < 3; i++) { c.moveTo(0, 0); c.lineTo(Math.cos(i * TAU / 3) * 19, Math.sin(i * TAU / 3) * 19); } c.stroke();
    dot(c, 0, 0, 5.5, chrome(c, -6, 6)); dot(c, 0, 0, 1.8, '#23262c'); c.restore();
  }
  // vibrator posts, then the woven ribbon across it
  for (const x of [-33, 27]) fill(c, chrome(c, top, G.body), x + 0.5, top - 3, 5, G.body - top + 8);
  c.save();
  if (s.ribbon === 'stencil') c.globalAlpha = 0.55;
  fill(c, 'rgba(0,0,0,.28)', -28, top + 3, 62, RIB * 2);
  fill(c, '#17171d', -31, top, 62, RIB);
  fill(c, s.ribbon === 'red' ? '#a12a22' : '#8c241f', -31, top + RIB, 62, RIB);
  textured(c, env, 'weave', -31, top, 62, RIB * 2);
  if (s.wear > 0.02) { const al = c.globalAlpha; c.globalAlpha = al * Math.min(0.8, s.wear * 1.4); textured(c, env, 'dry', -31, s.ribbon === 'red' ? top + RIB : top, 62, RIB); c.globalAlpha = al; }
  fill(c, 'rgba(255,255,255,.22)', -31, top, 62, 0.8); fill(c, 'rgba(0,0,0,.5)', -31, top + RIB * 2 - 1, 62, 1);
  for (const x of [-34, 28]) fill(c, chrome(c, top - 2, top + RIB * 2 + 2), x, top - 2, 6, RIB * 2 + 4);
  c.restore();
  // card guide: two nickel wings below the writing line with engraved ticks
  for (const d of [-1, 1]) {
    c.save(); c.scale(d, 1);
    c.beginPath(); c.moveTo(7, 3); c.quadraticCurveTo(9, 1, 13, 2); c.lineTo(52, 8); c.lineTo(54, 16); c.lineTo(14, 26); c.lineTo(9, 40); c.lineTo(7, 40); c.closePath();
    c.fillStyle = lin(c, 0, 0, 0, 30, [[0, 'rgba(244,247,250,.94)'], [0.4, 'rgba(176,184,196,.62)'], [1, 'rgba(96,104,118,.8)']]); c.fill();
    c.strokeStyle = 'rgba(30,34,42,.8)'; c.lineWidth = 0.7; c.stroke();
    c.beginPath(); for (let i = 1; i <= 4; i++) { const x = G.pitch * i + 4.8; c.moveTo(x, 3 + i * 0.9); c.lineTo(x, (i % 2 ? 8 : 10) + i * 0.9); } c.stroke();
    dot(c, 45, 13, 2.4, '#4a505b'); fill(c, '#d8dde5', 43.6, 12.6, 2.8, 0.8);
    c.restore();
  }
  fill(c, '#d9372b', -7.5, 1.5, 1.4, 9); fill(c, '#d9372b', 6.1, 1.5, 1.4, 9);   // the two marks of the print point
  // typebars in flight, oldest first
  c.lineCap = 'round';
  for (const b of s.bars || []) {
    const q = barPose(v, b.k, b.p, (s.shift || 0) * 7), al = b.alpha ?? 1;
    c.save(); c.globalAlpha = al;
    const dx = q.x - q.px, dy = q.y - q.py, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    if (al === 1) { c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.moveTo(q.px + 8, q.py + 8); c.lineTo(q.x + 9 * b.p + 2, q.y + 11 * b.p); c.lineTo(q.x + 13 * b.p + 2, q.y + 11 * b.p); c.lineTo(q.px + 14, q.py + 8); c.fill(); }
    c.fillStyle = lin(c, q.px - nx * 4, q.py - ny * 4, q.px + nx * 4, q.py + ny * 4, [[0, '#eef1f6'], [0.45, '#9aa3b1'], [1, '#3f4652']]);
    c.beginPath(); c.moveTo(q.px + nx * 3.6, q.py + ny * 3.6); c.lineTo(q.x + nx * 1.8, q.y + ny * 1.8); c.lineTo(q.x - nx * 1.8, q.y - ny * 1.8); c.lineTo(q.px - nx * 3.6, q.py - ny * 3.6); c.closePath(); c.fill();
    dot(c, q.px, q.py, 3.4, '#6b727e');
    c.translate(q.x, q.y); c.rotate(q.tilt);
    rr(c, -5.5, -9, 11, 19, 2); c.fillStyle = lin(c, -5.5, -9, 5.5, 10, [[0, '#f2f4f8'], [0.4, '#a4adba'], [1, '#454c58']]); c.fill();
    c.strokeStyle = 'rgba(20,23,29,.8)'; c.lineWidth = 0.6; c.stroke();
    fill(c, 'rgba(20,23,29,.5)', -4, 0, 8, 0.8);
    c.restore();
  }
}
