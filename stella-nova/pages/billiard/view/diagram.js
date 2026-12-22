// ============================================================================
//  POOL PHYSICS  ·  view/diagram.js — the 2D top-down diagram (canvas 2D)
// ----------------------------------------------------------------------------
//  A flat, Manim-like drawing of the table from above: the felt, the rails
//  with their diamonds, the pockets, the balls, then the maths on top: the
//  construction items of the current shot (lines that draw themselves,
//  angle arcs that sweep, labels that fade in), the live velocity and
//  acceleration arrows, and the components of v on the line of centres.
//  It uses only the plain canvas 2D API (no filters; the felt image is an
//  option), so a recording context in node can draw the home thumbnail.
//
//  createDiagram(T) -> D
//    D.layout(w, h, rot, pad, ox, oy, opt)  fit the table into w x h px;
//                               rot: the long axis up the screen; D.inset:
//                               the contact zoom box, fixed bottom right
//    D.X(x, y), D.Y(x, y)       table metres to px; D.toWorld(px, py)
//    D.draw(ctx, F)             one frame. F: see "function draw"
//    D.drawInset(ctx, F)        the contact zoom alone (the saver)
//    D.decal(n, q)              ball n's decal directions for orientation q
//    D.setFelt(img)             the felt scan as a pattern on the cloth
//  The balls roll: the numbers, the stripe band and the cue ball dots turn
//  with the physics orientation (core/physics.js S.q, the same decal as
//  the 3D balls). The cue (F.cue.pose, core/cue.js) casts a shadow offset
//  by its height, so a lifted butt reads as lifted.
//  Item kinds of the construction: line, arrow, circle, ring, angle, right,
//  overlap, tip, mark, dot, stroke (aimed vs observed; core/shot.js makes
//  them).
//
//  grep -n targets: "export const MC", "D.layout = ", "function table",
//  "function baseDir", "function capPath", "function ball", "function item",
//  "case 'stroke'", "function live", "function draw", "function lens"
// ============================================================================
import { diamonds, ballColor, isStripe, cushionPolys } from '../core/table.js';

export const MC = { m1: '#62c4ff', m2: '#ff9a62', m3: '#86dc7c', m4: '#e889dc', m5: '#ffd666', m6: '#a8a4ff' };
export const STYLES = {
  felt: { bg: '#0b1712', cloth: '#14603f', clothLine: 'rgba(255,255,255,0.10)', cushion: '#0f5235', rail: '#3a2416', railEdge: '#5a3a22', pocket: '#050807', ink: '#eef3ee', dim: 'rgba(238,243,238,0.55)', diamond: '#e9e2cf', string: 'rgba(255,255,255,0.22)' },
  chalk: { bg: '#101418', cloth: '#131a20', clothLine: 'rgba(255,255,255,0.18)', cushion: '#161f27', rail: '#101418', railEdge: 'rgba(255,255,255,0.28)', pocket: '#000000', ink: '#f1f4f7', dim: 'rgba(241,244,247,0.55)', diamond: 'rgba(255,255,255,0.7)', string: 'rgba(255,255,255,0.22)' },
};
const ease = p => (p <= 0 ? 0 : p >= 1 ? 1 : p * p * (3 - 2 * p));   // Manim "smooth"

// ── the label layout (pure: numbers in, numbers out; tests/labels.test.mjs) ──
// Which quantity is in focus: a key "m1:v cos θ" (colour key and full label).
// The legend in view/maths.js sets it (tap or hover); the diagram reads it.
// Only the quantity in focus gets its full text; the others keep a short symbol.
export const FOCUS = { key: null, hover: null };
export const focusKey = () => FOCUS.hover || FOCUS.key;
export const labelKey = it => (it && it.label ? `${it.m}:${it.label}` : null);
// the short symbol at a vector tip; the long form shows only in focus
const SHORT = { 'v cos θ': 'vₙ', 'v sin θ': 'vₜ', bank: 'b', kick: 'k', rolls: '•', throw: 'δ' };
export const shortLabel = s => (SHORT[s] || s);
const marks = s => String(s).replace(/[̀-ͯ]/g, '');
// the text width of a label in px (an estimate: no canvas needed, so node can test it)
export function textWidth(s, px) {
  let w = 0;
  for (const ch of marks(s)) w += /[il.,′·|t' ]/.test(ch) ? 0.3 : /[mwMW]/.test(ch) ? 0.82 : /[A-Z0-9%=×]/.test(ch) ? 0.64 : /[ₙₜ₂₁]/.test(ch) ? 0.45 : 0.54;
  return w * px + 4;
}
const hexMC = m => MC[m] || null;
// The two colours of an angle: the colour of the vector that lies along each
// of its two rays (a line or an arrow of the same step, through the angle's
// vertex, parallel to the ray). One colour on both rays: that colour. Two
// colours: the arc is drawn in two halves, each in the colour of its own ray,
// and the angle symbol takes the colour of the true vector (an arrow before a
// reference line; the second ray when both alike). A ray with no vector
// takes the colour of the other ray. Returns { ca, cb, color }.
export function pairColours(it, sibs = []) {
  const find = ang => {
    let best = null, bs = Infinity;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    for (const s of sibs) {
      if (!s || s === it || (s.kind !== 'line' && s.kind !== 'arrow') || !s.m || !s.from) continue;
      const to = s.vec ? [s.from[0] + s.vec[0], s.from[1] + s.vec[1]] : s.to;
      if (!to) continue;
      const dx = to[0] - s.from[0], dy = to[1] - s.from[1], L = Math.hypot(dx, dy);
      if (L < 1e-9) continue;
      const ux = dx / L, uy = dy / L;
      if (Math.abs(ux * ca + uy * sa) < 0.9998) continue;
      const dist = Math.abs((it.at[0] - s.from[0]) * uy - (it.at[1] - s.from[1]) * ux);
      if (dist > 0.01) continue;
      const sc = (s.kind === 'arrow' ? 0 : 1) + dist * 10;
      if (sc < bs) { bs = sc; best = s; }
    }
    return best;
  };
  if (it.ca || it.cb) { const ca = it.ca || it.cb, cb = it.cb || it.ca; return { ca, cb, color: cb, ra: null, rb: null }; }
  const ra = find(it.a), rb = find(it.b);
  const own = hexMC(it.m) || '#fff';
  let ca = ra ? hexMC(ra.m) : null, cb = rb ? hexMC(rb.m) : null;
  if (!ca && !cb) { ca = cb = own; } else if (!ca) ca = cb; else if (!cb) cb = ca;
  let color = cb;
  if (ra && ra.kind === 'arrow' && !(rb && rb.kind === 'arrow')) color = ca;
  return { ca, cb, color, ra, rb };
}

const boxHit = (a, b, pad) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
function segHitsBox(s, b, pad) {
  // the segment against the box grown by pad (slab test)
  const x0 = b.x - pad, y0 = b.y - pad, x1 = b.x + b.w + pad, y1 = b.y + b.h + pad;
  let t0 = 0, t1 = 1;
  const dx = s.x1 - s.x0, dy = s.y1 - s.y0;
  for (const [p, q] of [[-dx, s.x0 - x0], [dx, x1 - s.x0], [-dy, s.y0 - y0], [dy, y1 - s.y0]]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return t0 <= t1;
}
const circleHitsBox = (c, b, pad) => {
  const nx = Math.max(b.x, Math.min(c.x, b.x + b.w)), ny = Math.max(b.y, Math.min(c.y, b.y + b.h));
  return Math.hypot(c.x - nx, c.y - ny) < c.r + pad;
};

// layoutLabels(labels, obs, bounds, opt) -> [{ id, placed, x, y, w, h, leader }]
//   labels: [{ id, w, h, ax, ay, dx, dy, prio }] the anchor (ax, ay) is where
//     the label belongs (a vector tip, an arc); (dx, dy) the side it prefers.
//   obs: { segs: [{x0,y0,x1,y1}], circles: [{x,y,r}], rects: [{x,y,w,h}] }
//   bounds: { x, y, w, h } the labels stay inside.
// Each label (in prio order, lowest first) takes the free spot nearest to its
// anchor: rings of growing radius, angles fanning out from the preferred
// side. A spot is free when its box touches no earlier label, no segment
// (vector, line, arc, leader), no ball and no rect. A label with no free spot
// within opt.maxR is not placed (placed false); the legend still lists it.
// A label that had to move far from its anchor gets a leader line.
export function layoutLabels(labels, obs = {}, bounds = { x: 0, y: 0, w: 1e9, h: 1e9 }, opt = {}) {
  const pad = opt.pad ?? 2, gap = opt.gap ?? 4, maxR = opt.maxR ?? 220;
  const segs = (obs.segs || []).slice(), circles = (obs.circles || []).slice(), rects = obs.rects || [];
  const order = labels.map((l, i) => i).sort((i, j) => (labels[i].prio ?? 0) - (labels[j].prio ?? 0) || i - j);
  const out = new Array(labels.length), placed = [];
  const free = bx => {
    if (bx.x < bounds.x || bx.y < bounds.y || bx.x + bx.w > bounds.x + bounds.w || bx.y + bx.h > bounds.y + bounds.h) return false;
    for (const p of placed) if (boxHit(bx, p, pad)) return false;
    for (const r of rects) if (boxHit(bx, r, 0)) return false;
    for (const s of segs) if (segHitsBox(s, bx, pad)) return false;
    for (const c of circles) if (circleHitsBox(c, bx, pad)) return false;
    return true;
  };
  for (const i of order) {
    const L = labels[i];
    // an anchor outside the view (a line cut off by the zoom box): nothing to label
    if (L.ax < bounds.x || L.ax > bounds.x + bounds.w || L.ay < bounds.y || L.ay > bounds.y + bounds.h) { out[i] = { id: L.id, placed: false, off: true, x: L.ax, y: L.ay, w: L.w, h: L.h, leader: null }; continue; }
    const dl = Math.hypot(L.dx || 0, L.dy || 0), a0 = dl > 1e-9 ? Math.atan2(L.dy, L.dx) : -Math.PI / 2;
    let hit = null, used = null;
    // the full text first; the short form (L.alt) when the full one fits nowhere
    for (const V of L.alt ? [L, L.alt] : [L]) {
      const step = Math.max(3, V.h * 0.5);
      for (let r = gap; r <= maxR && !hit; r += step) {
        for (let k = 0; k < 24 && !hit; k++) {
          const dev = Math.ceil(k / 2) * (Math.PI / 12) * (k % 2 ? 1 : -1);
          const a = a0 + dev, ux = Math.cos(a), uy = Math.sin(a);
          const sup = Math.abs(ux) * V.w / 2 + Math.abs(uy) * V.h / 2;
          const cx = L.ax + ux * (r + sup), cy = L.ay + uy * (r + sup);
          const bx = { x: cx - V.w / 2, y: cy - V.h / 2, w: V.w, h: V.h };
          if (free(bx)) { hit = { bx, r }; used = V; }
        }
      }
      if (hit) break;
    }
    // the rays found nothing: scan the view on a grid for the free box nearest the anchor
    if (!hit) {
      const gs = Math.max(2, gap * 0.6);
      for (const V of L.alt ? [L, L.alt] : [L]) {
        let bestD = Infinity;
        for (let y = bounds.y; y + V.h <= bounds.y + bounds.h; y += gs) for (let x = bounds.x; x + V.w <= bounds.x + bounds.w; x += gs) {
          const dd = Math.hypot(x + V.w / 2 - L.ax, y + V.h / 2 - L.ay);
          if (dd >= bestD) continue;
          const bx = { x, y, w: V.w, h: V.h };
          if (free(bx)) { bestD = dd; hit = { bx, r: dd }; used = V; }
        }
        if (hit) break;
      }
    }
    if (!hit) { out[i] = { id: L.id, placed: false, x: L.ax, y: L.ay, w: L.w, h: L.h, leader: null }; continue; }
    const { bx, r } = hit;
    let leader = null;
    if (r > gap + used.h * 0.9) {
      const nx = Math.max(bx.x, Math.min(L.ax, bx.x + bx.w)), ny = Math.max(bx.y, Math.min(L.ay, bx.y + bx.h));
      leader = { x0: L.ax, y0: L.ay, x1: nx, y1: ny };
      segs.push(leader);
    }
    placed.push(bx);
    circles.push({ x: L.ax, y: L.ay, r: 2.5 });
    out[i] = { id: L.id, placed: true, x: bx.x, y: bx.y, w: bx.w, h: bx.h, leader, text: used === L ? undefined : used.text };
  }
  return out;
}

export function createDiagram(T) {
  const D = { T, s: 1, cx: 0, cy: 0, rot: false, w: 1, h: 1 };
  const outerX = T.hx + T.spec.cushionW + T.spec.railW, outerY = T.hy + T.spec.cushionW + T.spec.railW;
  const polys = cushionPolys(T), dia = diamonds(T);
  // The table fit, and the fixed contact inset in the bottom-right corner
  // (the user: "put the ball visualization to see overlap in the bottom
  // right corner ... and make sure it stays in one place"). The table moves
  // up (or left) to leave the inset free when that costs less than 28 % of
  // its size; else the inset first shrinks. It never lies on the table.
  // opt: { inset: false } for no inset; { min, max } its size range in px;
  // { insetBox: { x, y, size } } an inset outside the table region (saver).
  D.layout = (w, h, rot = false, pad = 8, ox = 0, oy = 0, opt = {}) => {
    D.w = w; D.h = h; D.rot = rot; D.x0 = ox; D.y0 = oy;
    const ex = rot ? 2 * outerY : 2 * outerX, ey = rot ? 2 * outerX : 2 * outerY;
    const fit = (W, H) => Math.max(1e-3, Math.min((W - 2 * pad) / ex, (H - 2 * pad) / ey));
    const base = fit(w, h);
    D.s = base; D.cx = ox + w / 2; D.cy = oy + h / 2; D.inset = null;
    if (opt.insetBox) { D.inset = Object.assign({ where: 'outside' }, opt.insetBox); return; }
    if (opt.inset === false) return;
    let sz = Math.round(Math.max(opt.min || 96, Math.min(opt.max || 260, Math.min(w, h) * 0.36)));
    // a costly inset shrinks (to 70 % of the smallest size); it never covers the table
    const floor = Math.round((opt.min || 96) * 0.7);
    while (sz > floor && Math.max(fit(w, h - sz - pad), fit(w - sz - pad, h)) < base * 0.72) sz = Math.max(floor, sz - 4);
    const below = fit(w, h - sz - pad), right = fit(w - sz - pad, h);
    const where = below >= right ? 'below' : 'right';
    D.s = Math.max(below, right);
    if (where === 'below') D.cy = oy + (h - sz - pad) / 2;
    else if (where === 'right') D.cx = ox + (w - sz - pad) / 2;
    D.inset = { x: ox + w - sz - pad, y: oy + h - sz - pad, size: sz, where };
  };
  D.X = (x, y) => (D.rot ? D.cx - y * D.s : D.cx + x * D.s);
  D.Y = (x, y) => (D.rot ? D.cy - x * D.s : D.cy - y * D.s);
  D.toWorld = (px, py) => (D.rot ? [(D.cy - py) / D.s, (D.cx - px) / D.s] : [(px - D.cx) / D.s, (D.cy - py) / D.s]);
  D.ang = a => (D.rot ? -a - Math.PI / 2 : -a);   // a table angle to a screen angle
  D.outer = { x: outerX, y: outerY };

  function poly(ctx, pts) {
    ctx.beginPath();
    pts.forEach(([x, y], k) => (k ? ctx.lineTo(D.X(x, y), D.Y(x, y)) : ctx.moveTo(D.X(x, y), D.Y(x, y))));
    ctx.closePath();
  }
  function rect(ctx, x0, y0, x1, y1) { poly(ctx, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]); }
  let feltPat = null, feltCtx = null;
  D.setFelt = img => { D.feltImg = img; feltPat = null; };

  function table(ctx, F, st) {
    const d = F.dpr || 1;
    ctx.fillStyle = st.rail; rect(ctx, -outerX, -outerY, outerX, outerY); ctx.fill();
    ctx.strokeStyle = st.railEdge; ctx.lineWidth = 1.2 * d; ctx.stroke();
    ctx.fillStyle = st.cloth; rect(ctx, -T.hx - T.spec.cushionW, -T.hy - T.spec.cushionW, T.hx + T.spec.cushionW, T.hy + T.spec.cushionW); ctx.fill();
    // the felt scan (artwork/felt-color.jpg) over the cloth, when the page gave it
    if (F.style !== 'chalk' && D.feltImg) {
      try {
        if (!feltPat || feltCtx !== ctx) { feltPat = ctx.createPattern(D.feltImg, 'repeat'); feltCtx = ctx; }
        if (feltPat) {
          const k = 0.3 * D.s / (D.feltImg.width || 512);
          if (feltPat.setTransform && typeof DOMMatrix !== 'undefined') feltPat.setTransform(new DOMMatrix([k, 0, 0, k, D.cx, D.cy]));
          ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.5; ctx.fillStyle = feltPat;
          rect(ctx, -T.hx - T.spec.cushionW, -T.hy - T.spec.cushionW, T.hx + T.spec.cushionW, T.hy + T.spec.cushionW); ctx.fill(); ctx.restore();
        }
      } catch (e) { feltPat = null; }
    }
    for (const p of T.pockets) { ctx.fillStyle = st.pocket; ctx.beginPath(); ctx.arc(D.X(p.hx, p.hy), D.Y(p.hx, p.hy), p.r * D.s, 0, 2 * Math.PI); ctx.fill(); }
    ctx.fillStyle = st.cushion;
    for (const q of polys) { poly(ctx, q); ctx.fill(); }
    // the nose lines and the jaws
    ctx.strokeStyle = st.clothLine; ctx.lineWidth = 1 * d; ctx.beginPath();
    for (const s of T.segs) { ctx.moveTo(D.X(s.ax, s.ay), D.Y(s.ax, s.ay)); ctx.lineTo(D.X(s.bx, s.by), D.Y(s.bx, s.by)); }
    ctx.stroke();
    // diamonds
    ctx.fillStyle = st.diamond;
    const k = 0.012 * D.s;
    for (const q of dia) {
      const X = D.X(q.x, q.y), Y = D.Y(q.x, q.y);
      ctx.beginPath(); ctx.moveTo(X, Y - k); ctx.lineTo(X + k * 0.6, Y); ctx.lineTo(X, Y + k); ctx.lineTo(X - k * 0.6, Y); ctx.closePath(); ctx.fill();
    }
    // head string, foot spot, the kitchen when the cue ball is in hand there
    if (F.kitchen) { ctx.fillStyle = 'rgba(255,255,255,0.05)'; rect(ctx, -T.hx, -T.hy, T.headX, T.hy); ctx.fill(); }
    ctx.strokeStyle = st.string; ctx.lineWidth = 1 * d; ctx.setLineDash([4 * d, 5 * d]);
    ctx.beginPath(); ctx.moveTo(D.X(T.headX, -T.hy), D.Y(T.headX, -T.hy)); ctx.lineTo(D.X(T.headX, T.hy), D.Y(T.headX, T.hy)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = st.string;
    for (const x of [T.footX, T.headX]) { ctx.beginPath(); ctx.arc(D.X(x, 0), D.Y(x, 0), 2 * d, 0, 2 * Math.PI); ctx.fill(); }
  }

  // Small text stays crisp on Android: draw it large and scale it down.
  function text(ctx, s, X, Y, px, color, { italic = true, align = 'center', base = 'middle', alpha = 1 } = {}) {
    if (!s) return;
    const big = 40, k = px / big;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(X, Y); ctx.scale(k, k);
    ctx.font = `${italic ? 'italic ' : ''}${big}px 'STIX Two Text', 'Times New Roman', serif`;
    ctx.textAlign = align; ctx.textBaseline = base;
    ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.strokeText(s, 0, 0);
    ctx.fillStyle = color; ctx.fillText(s, 0, 0);
    ctx.restore();
  }
  D.text = text;

  // ── the ball decal, turned by the ball's orientation ──────────────────────
  // The 3D decal (view/scene3d.js ballTexture) in the table frame: two
  // number spots, the stripe band round the pole axis, the red dots of the
  // cue ball. A rest orientation qBase (number up, turned by n x 2.4 rad
  // about the vertical), then the physics orientation q (core/physics.js
  // integrates w: rolling, sliding and spin all turn it). The top view drops
  // z: a point of the upper half shows at the centre + R (x, y).
  const TAU = 2 * Math.PI;
  function baseDir(n, lx, ly, lz) {
    const be = (n * 2.39996) % TAU, cb = Math.cos(be), sb = Math.sin(be);
    const x = lx, y = lz, z = -ly;                      // Rx(-90 deg)
    const X = x * cb + z * sb, Z = -x * sb + z * cb;     // Ry(be)
    return [X, -Z, y];                                   // three -> table
  }
  const sph = (u, v) => { const ph = u * TAU, th = v * Math.PI; return [-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th)]; };
  const DECAL = [];
  for (let n = 0; n < 16; n++) {
    const d = { spots: [], dots: [] };
    if (n > 0) {
      // the spots at u = 0.25 and 0.75 of the decal: right is +u, up is the pole (local y)
      d.spots.push({ c: baseDir(n, 0, 0, 1), right: baseDir(n, 1, 0, 0), up: baseDir(n, 0, 1, 0) });
      d.spots.push({ c: baseDir(n, 0, 0, -1), right: baseDir(n, -1, 0, 0), up: baseDir(n, 0, 1, 0) });
    } else for (const [u, v] of [[64, 128], [192, 128], [320, 128], [448, 128], [128, 40], [384, 216], [0, 0]]) d.dots.push(baseDir(0, ...sph(u / 512, v / 256)));
    d.pole = baseDir(n, 0, 1, 0);
    DECAL.push(d);
  }
  // v rotated by the unit quaternion q = [w, x, y, z] (table frame)
  function rot(q, v) {
    if (!q) return v;
    const [w, x, y, z] = q, [a, b, c] = v;
    const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
    return [a + w * tx + (y * tz - z * ty), b + w * ty + (z * tx - x * tz), c + w * tz + (x * ty - y * tx)];
  }
  // the decal directions of ball n with orientation q (tests: decal rotation)
  D.decal = (n, q) => {
    const d = DECAL[n];
    return { spots: d.spots.map(s => ({ c: rot(q, s.c), right: rot(q, s.right), up: rot(q, s.up) })), dots: d.dots.map(v => rot(q, v)), pole: rot(q, d.pole) };
  };
  // the visible part of the cap {p . a > s} on the upper half, as a screen polygon
  function capPath(ctx, X, Y, r, a, s, k = 36) {
    const rho = Math.sqrt(Math.max(0, 1 - s * s));
    // a basis of the plane normal to a
    const t = Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let e1 = [a[1] * t[2] - a[2] * t[1], a[2] * t[0] - a[0] * t[2], a[0] * t[1] - a[1] * t[0]];
    const l1 = Math.hypot(...e1); e1 = e1.map(v => v / l1);
    const e2 = [a[1] * e1[2] - a[2] * e1[1], a[2] * e1[0] - a[0] * e1[2], a[0] * e1[1] - a[1] * e1[0]];
    let vis = 0;
    const pts = [];
    for (let i = 0; i < k; i++) {
      const c = Math.cos(i / k * TAU), sn = Math.sin(i / k * TAU);
      let px = s * a[0] + rho * (c * e1[0] + sn * e2[0]), py = s * a[1] + rho * (c * e1[1] + sn * e2[1]);
      const pz = s * a[2] + rho * (c * e1[2] + sn * e2[2]);
      if (pz < 0) { const l = Math.hypot(px, py) || 1; px /= l; py /= l; } else vis++;
      pts.push([px, py]);
    }
    ctx.beginPath();
    if (!vis) {
      // the whole circle is behind: the cap covers the upper half or nothing
      if (a[2] > s) { ctx.arc(X, Y, r, 0, TAU); return true; }
      return false;
    }
    pts.forEach(([px, py], i) => { const sx = X + (D.X(px, py) - D.X(0, 0)) * r / D.s, sy = Y + (D.Y(px, py) - D.Y(0, 0)) * r / D.s; i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); });
    ctx.closePath();
    return true;
  }
  const STRIPE_S = Math.sin(0.203 * Math.PI), SPOT_S = Math.cos(30 / 512 * TAU);
  function ball(ctx, n, x, y, F, alpha = 1, q = null) {
    const X = D.X(x, y), Y = D.Y(x, y), r = T.R * D.s, d = F.dpr || 1;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(X + r * 0.12, Y + r * 0.16, r, 0, TAU); ctx.fill();
    const col = ballColor(n), dec = D.decal(n, q);
    ctx.beginPath(); ctx.arc(X, Y, r, 0, TAU);
    ctx.fillStyle = isStripe(n) ? col : n === 0 ? '#f4f1e8' : col; ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(X, Y, r, 0, TAU); ctx.clip();
    if (isStripe(n)) {
      // the two white caps beyond the stripe band
      ctx.fillStyle = '#f4f1e8';
      for (const sg of [1, -1]) if (capPath(ctx, X, Y, r, dec.pole.map(v => v * sg), STRIPE_S, 30)) ctx.fill();
    }
    if (n > 0 && r > 3 * d) for (const sp of dec.spots) {
      if (sp.c[2] < -0.37) continue;
      ctx.fillStyle = '#f7f4ea';
      if (capPath(ctx, X, Y, r, sp.c, SPOT_S, 18)) ctx.fill();
      if (sp.c[2] > 0.2 && r > 5 * d) {
        // the number in the tangent plane of the spot, projected (it turns and squashes as the ball rolls)
        const g = 0.36 * r, sc = (vx, vy) => [(D.X(vx, vy) - D.X(0, 0)) / D.s * g, (D.Y(vx, vy) - D.Y(0, 0)) / D.s * g];
        const [rx, ry] = sc(sp.right[0], sp.right[1]), [ux, uy] = sc(-sp.up[0], -sp.up[1]);
        const [cx, cy] = sc(sp.c[0] / 0.36, sp.c[1] / 0.36);
        ctx.save();
        ctx.transform(rx / 20, ry / 20, ux / 20, uy / 20, X + cx, Y + cy);
        ctx.fillStyle = '#111'; ctx.font = `bold ${n > 9 ? 22 : 26}px Inter, Helvetica, Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(n), 0, 1.5);
        if (n === 6 || n === 9) ctx.fillRect(-6, 14, 12, 2.2);
        ctx.restore();
      }
    }
    if (n === 0) {
      ctx.fillStyle = '#c0392b';
      for (const v of dec.dots) if (v[2] > 0) { ctx.beginPath(); ctx.arc(X + (D.X(v[0], v[1]) - D.X(0, 0)) * r / D.s, Y + (D.Y(v[0], v[1]) - D.Y(0, 0)) * r / D.s, Math.max(0.8 * d, r * 0.085 * Math.sqrt(v[2])), 0, TAU); ctx.fill(); }
    }
    // a soft highlight of the lamp
    const hg = ctx.createRadialGradient(X - r * 0.35, Y - r * 0.4, 0, X - r * 0.35, Y - r * 0.4, r * 0.9);
    hg.addColorStop(0, 'rgba(255,255,255,0.32)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg; ctx.fillRect(X - r, Y - r, 2 * r, 2 * r);
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 0.8 * d; ctx.beginPath(); ctx.arc(X, Y, r, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  D.ball = ball;

  function arrowHead(ctx, X1, Y1, ux, uy, size) {
    ctx.beginPath(); ctx.moveTo(X1, Y1);
    ctx.lineTo(X1 - ux * size - uy * size * 0.45, Y1 - uy * size + ux * size * 0.45);
    ctx.lineTo(X1 - ux * size + uy * size * 0.45, Y1 - uy * size - ux * size * 0.45);
    ctx.closePath(); ctx.fill();
  }
  // a line from table point a to b, partly drawn (p), with an arrow head
  function seg(ctx, a, b, p, color, { width = 2, dash = false, head = false, alpha = 1, d = 1 } = {}) {
    const X0 = D.X(a[0], a[1]), Y0 = D.Y(a[0], a[1]), X1 = D.X(b[0], b[1]), Y1 = D.Y(b[0], b[1]);
    const L = Math.hypot(X1 - X0, Y1 - Y0);
    if (L < 0.5 || p <= 0) return;
    const Xe = X0 + (X1 - X0) * p, Ye = Y0 + (Y1 - Y0) * p, ux = (X1 - X0) / L, uy = (Y1 - Y0) / L;
    if (col && color !== '#000') col.segs.push({ x0: X0, y0: Y0, x1: Xe, y1: Ye, w: width * d });
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width * d; ctx.lineCap = 'round';
    if (dash) ctx.setLineDash([6 * d, 5 * d]);
    const hs = Math.min(11 * d, L * 0.4);
    ctx.beginPath(); ctx.moveTo(X0, Y0); ctx.lineTo(head && p > 0.85 ? Xe - ux * hs * 0.8 : Xe, head && p > 0.85 ? Ye - uy * hs * 0.8 : Ye); ctx.stroke();
    ctx.setLineDash([]);
    if (head && p > 0.85) arrowHead(ctx, Xe, Ye, ux, uy, hs);
    ctx.restore();
    return { X: Xe, Y: Ye, ux, uy };
  }
  D.seg = seg;

  // The labels of the frame are collected while the items draw, then laid out
  // together (layoutLabels) and drawn last, so none lies on another label, a
  // vector or a ball. `col` is that collection; null draws a label at once.
  let fontK = 1, col = null;
  const begin = () => { col = { labels: [], segs: [], circles: [], rects: [], angles: [] }; };
  // one label request: the text at an anchor, preferring the side (dx, dy)
  function want(ctx, o, d) {
    const px = (o.px || 15) * d * fontK, w = textWidth(o.text, px), h = px * 1.15;
    const L = Object.assign({ w, h, alpha: ctx.globalAlpha, prio: 1, italic: true, px, ax: 0, ay: 0, dx: 0, dy: -1 }, o, { w, h, px });
    L.alpha = (o.alpha ?? 1) * ctx.globalAlpha;
    if (o.alt) L.alt = { text: o.alt, w: textWidth(o.alt, px), h };
    if (col) { L.id = col.labels.length; col.labels.push(L); return; }
    const n = Math.hypot(L.dx, L.dy) || 1;
    text(ctx, L.text, L.ax + L.dx / n * (6 * d + w / 2), L.ay + L.dy / n * (6 * d + h / 2), px, L.color, { alpha: o.alpha ?? 1, italic: L.italic });
  }
  // the text of a vector label: the short symbol, the full text in focus
  const vecText = it => (focusKey() === labelKey(it) ? it.label : shortLabel(it.label));
  const vecAlt = it => (focusKey() === labelKey(it) && shortLabel(it.label) !== it.label ? shortLabel(it.label) : null);
  function flush(ctx, bounds, d) {
    if (!col) return;
    const c = col; col = null;
    const res = layoutLabels(c.labels, { segs: c.segs, circles: c.circles, rects: c.rects }, bounds, { pad: 2 * d, gap: 4 * d, maxR: 240 * d });
    c.result = res;
    D.last = c;
    ctx.save(); ctx.globalAlpha = 1;
    res.forEach((r, i) => {
      const L = c.labels[i];
      if (!r.placed) return;
      if (r.leader) {
        ctx.save(); ctx.globalAlpha = 0.7 * L.alpha; ctx.strokeStyle = L.color; ctx.lineWidth = 1 * d;
        ctx.beginPath(); ctx.moveTo(r.leader.x0, r.leader.y0); ctx.lineTo(r.leader.x1, r.leader.y1); ctx.stroke(); ctx.restore();
      }
      text(ctx, r.text || L.text, r.x + r.w / 2, r.y + r.h / 2, L.px, L.color, { alpha: L.alpha, italic: L.italic });
    });
    ctx.restore();
    return c;
  }
  D.collect = { begin: () => begin(), flush };

  function arcBetween(a, b) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }

  // an arc of sweep s from angle a, the first half in colour ca, the second in cb
  function arc2(ctx, X, Y, r, a, s, ca, cb) {
    const neg = s < 0;
    if (ca === cb) { ctx.strokeStyle = ca; ctx.beginPath(); ctx.arc(X, Y, r, a, a + s, neg); ctx.stroke(); return; }
    ctx.strokeStyle = ca; ctx.beginPath(); ctx.arc(X, Y, r, a, a + s / 2, neg); ctx.stroke();
    ctx.strokeStyle = cb; ctx.beginPath(); ctx.arc(X, Y, r, a + s / 2, a + s, neg); ctx.stroke();
  }
  // the arc as short chords (for the label layout: a label stays off the arc)
  function arcSegs(X, Y, r, a, s) {
    const n = Math.max(2, Math.ceil(Math.abs(s) / 0.3)), out = [];
    for (let k = 0; k < n; k++) { const t0 = a + s * k / n, t1 = a + s * (k + 1) / n; out.push({ x0: X + Math.cos(t0) * r, y0: Y + Math.sin(t0) * r, x1: X + Math.cos(t1) * r, y1: Y + Math.sin(t1) * r }); }
    return out;
  }

  function item(ctx, it, p, alpha, F) {
    const d = F.dpr || 1, color = MC[it.m] || '#fff';
    const fk = focusKey(), me = labelKey(it), foc = !!fk && me === fk;
    ctx.save();
    ctx.globalAlpha *= alpha;
    if (fk && me && !foc) ctx.globalAlpha *= 0.4;   // the quantity in focus stands out, the rest steps back
    switch (it.kind) {
      case 'line': case 'arrow': {
        const k = F._k || F.kv || 0.11;
        const to = it.vec ? [it.from[0] + it.vec[0] * k, it.from[1] + it.vec[1] * k] : it.to;
        const e = seg(ctx, it.from, to, ease(p), color, { width: (it.thin ? 1.5 : 2.2) * (foc ? 1.5 : 1), dash: it.dash, head: it.kind === 'arrow', d });
        if (e && it.label && p >= 0.55) {
          // the short symbol at the tip (at the middle of a "mid" line, beside it), in the vector's colour
          const a = ease((p - 0.55) / 0.45), mx = (D.X(it.from[0], it.from[1]) + e.X) / 2, my = (D.Y(it.from[0], it.from[1]) + e.Y) / 2;
          if (it.mid) { if (foc) want(ctx, { text: it.label, color, ax: mx, ay: my, dx: -e.uy, dy: e.ux, alpha: a, prio: 2 }, d); }   // a length: its label shows in focus
          else want(ctx, { vec: true, text: vecText(it), alt: vecAlt(it), color, ax: e.X, ay: e.Y, dx: e.ux, dy: e.uy, alpha: a, prio: foc ? 0 : 1 }, d);
        }
        break;
      }
      case 'circle': {
        const X = D.X(it.at[0], it.at[1]), Y = D.Y(it.at[0], it.at[1]), r = it.r * D.s;
        ctx.strokeStyle = color; ctx.lineWidth = 1.8 * d; if (it.dash) ctx.setLineDash([5 * d, 4 * d]);
        ctx.beginPath(); ctx.arc(X, Y, r, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * ease(p)); ctx.stroke(); ctx.setLineDash([]);
        if (it.label && p > 0.5) want(ctx, { text: it.label, color, ax: X + r * 0.71, ay: Y - r * 0.71, dx: 0.71, dy: -0.71, alpha: ease((p - 0.5) * 2), prio: 3 }, d);
        if (col) col.circles.push({ x: X, y: Y, r: 0 });
        break;
      }
      case 'ring': {
        const X = D.X(it.at[0], it.at[1]), Y = D.Y(it.at[0], it.at[1]), r = it.r * D.s * (1 + 0.25 * (1 - ease(p)));
        ctx.strokeStyle = color; ctx.lineWidth = 2 * d; ctx.globalAlpha *= ease(p);
        ctx.beginPath(); ctx.arc(X, Y, r, 0, 2 * Math.PI); ctx.stroke();
        break;
      }
      case 'angle': {
        // The arc takes the colours of the two vectors that bound it (pairColours),
        // the symbol sits outside the arc in the colour of the main vector,
        // with a thin leader line when it had to move away.
        const X = D.X(it.at[0], it.at[1]), Y = D.Y(it.at[0], it.at[1]), r = (F._lens && it.rl ? it.rl : it.r) * D.s;
        const a = D.ang(it.a), sweep = arcBetween(a, D.ang(it.b));
        const pc = pairColours(it, (F.items || []).map(x => x.it));
        ctx.lineWidth = (foc ? 3 : 2) * d;
        arc2(ctx, X, Y, r, a, sweep * ease(p), pc.ca, pc.cb);
        if (col) col.segs.push(...arcSegs(X, Y, r, a, sweep));
        const m = a + sweep / 2;
        if (it.label && p > 0.4) {
          const deg = Math.abs(sweep) * 180 / Math.PI;
          const txt = foc ? `${it.label} = ${deg.toFixed(deg < 10 ? 2 : 1)}°` : shortLabel(it.label);
          want(ctx, { text: txt, color: pc.color, ax: X + Math.cos(m) * r, ay: Y + Math.sin(m) * r, dx: Math.cos(m), dy: Math.sin(m), alpha: ease((p - 0.4) / 0.6), prio: foc ? 0 : 1 }, d);
          if (col) col.angles.push({ id: col.labels.length - 1, label: it.label, ca: pc.ca, cb: pc.cb, color: pc.color, item: it });
        }
        break;
      }
      case 'right': {
        const X = D.X(it.at[0], it.at[1]), Y = D.Y(it.at[0], it.at[1]), k = 9 * d * ease(p);
        const a = D.ang(it.a), b = D.ang(it.b);
        ctx.strokeStyle = color; ctx.lineWidth = 1.3 * d;
        ctx.beginPath(); ctx.moveTo(X + Math.cos(a) * k, Y + Math.sin(a) * k);
        ctx.lineTo(X + Math.cos(a) * k + Math.cos(b) * k, Y + Math.sin(a) * k + Math.sin(b) * k);
        ctx.lineTo(X + Math.cos(b) * k, Y + Math.sin(b) * k); ctx.stroke();
        break;
      }
      case 'overlap': {
        // the cue ball corridor along d (width 2R): the part of the object ball inside it
        const [cx, cy] = it.c, [ox, oy] = it.o, [dx, dy] = it.d, R = it.r;
        const L = Math.hypot(ox - cx, oy - cy) + 3 * R, nx = -dy, ny = dx;
        const q = [[cx + nx * R - dx * 2 * R, cy + ny * R - dy * 2 * R], [cx + nx * R + dx * L, cy + ny * R + dy * L], [cx - nx * R + dx * L, cy - ny * R + dy * L], [cx - nx * R - dx * 2 * R, cy - ny * R - dy * 2 * R]];
        ctx.save();
        poly(ctx, q); ctx.clip();
        ctx.fillStyle = color; ctx.globalAlpha *= 0.42 * ease(p);
        ctx.beginPath(); ctx.arc(D.X(ox, oy), D.Y(ox, oy), R * D.s, 0, 2 * Math.PI); ctx.fill();
        ctx.restore();
        ctx.strokeStyle = color; ctx.lineWidth = 1.1 * d; ctx.setLineDash([3 * d, 4 * d]); ctx.globalAlpha *= 0.7 * ease(p);
        ctx.beginPath(); ctx.moveTo(D.X(q[0][0], q[0][1]), D.Y(q[0][0], q[0][1])); ctx.lineTo(D.X(q[1][0], q[1][1]), D.Y(q[1][0], q[1][1]));
        ctx.moveTo(D.X(q[3][0], q[3][1]), D.Y(q[3][0], q[3][1])); ctx.lineTo(D.X(q[2][0], q[2][1]), D.Y(q[2][0], q[2][1])); ctx.stroke();
        ctx.setLineDash([]);
        if (it.label && foc) want(ctx, { text: it.label, color, ax: D.X(ox, oy) + R * D.s * 0.71, ay: D.Y(ox, oy) + R * D.s * 0.71, dx: 0.71, dy: 0.71, alpha: ease(p), italic: false, px: 13, prio: 2 }, d);
        break;
      }
      case 'tip': {
        // the cue ball face (shooter's view) beside the ball: where the tip hits
        const r = Math.max(14 * d, 2.2 * T.R * D.s), X = D.X(it.at[0], it.at[1]) - 3.2 * r, Y = D.Y(it.at[0], it.at[1]) - 1.6 * r;
        ctx.globalAlpha *= ease(p);
        ctx.fillStyle = 'rgba(244,241,232,0.95)'; ctx.beginPath(); ctx.arc(X, Y, r, 0, 2 * Math.PI); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1 * d; ctx.setLineDash([2 * d, 3 * d]);
        ctx.beginPath(); ctx.arc(X, Y, r * 0.5, 0, 2 * Math.PI); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(X - r, Y); ctx.lineTo(X + r, Y); ctx.moveTo(X, Y - r); ctx.lineTo(X, Y + r); ctx.stroke();
        ctx.fillStyle = MC.m1; ctx.beginPath(); ctx.arc(X + it.a * r, Y - it.b * r, 3.2 * d, 0, 2 * Math.PI); ctx.fill();
        if (col) col.circles.push({ x: X, y: Y, r });
        want(ctx, { text: 'tip', color: MC.m1, ax: X, ay: Y + r, dx: 0, dy: 1, italic: false, px: 12, prio: 3 }, d);
        break;
      }
      case 'stroke': {
        // aimed (dashed) vs observed (solid) from the cue ball, and the
        // angle delta phi between them drawn wide (x k) so it can be seen
        const [cx, cy] = it.at, X = D.X(cx, cy), Y = D.Y(cx, cy);
        seg(ctx, it.at, it.aimEnd, ease(p), MC.m1, { width: 1.6, dash: true, d, alpha: 0.9 });
        const e = seg(ctx, it.at, it.obsEnd, ease(p), color, { width: 1.8, d });
        if (e && p > 0.6) want(ctx, { text: 'aimed', color: MC.m1, ax: D.X(it.aimEnd[0], it.aimEnd[1]), ay: D.Y(it.aimEnd[0], it.aimEnd[1]), dx: 0.7, dy: -0.7, italic: false, px: 12, alpha: ease((p - 0.6) / 0.4), prio: 1 }, d);
        const dp = it.obs - it.aim, k = Math.max(1, Math.min(400, Math.round(0.14 / Math.max(1e-6, Math.abs(dp)))));
        const r = 0.15 * D.s, a0 = D.ang(it.aim), a1 = D.ang(it.aim + dp * k);
        ctx.lineWidth = 2 * d; ctx.globalAlpha *= ease(p);
        arc2(ctx, X, Y, r, a0, a1 - a0, MC.m1, color);
        if (col) col.segs.push(...arcSegs(X, Y, r, a0, a1 - a0));
        ctx.strokeStyle = color;
        ctx.setLineDash([2 * d, 3 * d]); ctx.lineWidth = 1 * d;
        ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + Math.cos(a1) * r * 1.15, Y + Math.sin(a1) * r * 1.15); ctx.stroke(); ctx.setLineDash([]);
        const m = (a0 + a1) / 2;
        want(ctx, { text: `${it.label}${k > 1 ? ` (arc ×${k})` : ''}`, color, ax: X + Math.cos(m) * r, ay: Y + Math.sin(m) * r, dx: Math.cos(m), dy: Math.sin(m), italic: false, px: 13, prio: 1 }, d);
        if (col) col.angles.push({ id: col.labels.length - 1, label: it.label, ca: MC.m1, cb: color, color, item: it });
        break;
      }
      case 'mark': {
        const X = D.X(it.at[0], it.at[1]), Y = D.Y(it.at[0], it.at[1]), k = 5 * d * ease(p);
        ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(X, Y - k); ctx.lineTo(X + k, Y); ctx.lineTo(X, Y + k); ctx.lineTo(X - k, Y); ctx.closePath(); ctx.fill();
        if (it.label && foc) want(ctx, { text: it.label, color, ax: X, ay: Y, dx: 0.7, dy: -0.7, alpha: ease(p), italic: false, px: 12, prio: 2 }, d);
        break;
      }
      case 'dot': {
        ctx.fillStyle = color; ctx.beginPath(); ctx.arc(D.X(it.at[0], it.at[1]), D.Y(it.at[0], it.at[1]), 3.2 * d * ease(p), 0, 2 * Math.PI); ctx.fill();
        break;
      }
    }
    ctx.restore();
  }
  D.item = item;

  // live vectors of one ball: v, a, and v on (n, t) with theta
  function live(ctx, L, F) {
    const d = F.dpr || 1, kv = F.kv || 0.11, ka = F.ka || 0.04;
    const c = L.i === 0 ? MC.m1 : MC.m2;
    const v = Math.hypot(L.vx, L.vy);
    if (v > 0.02) {
      const tip = [L.x + L.vx * kv, L.y + L.vy * kv];
      const e = seg(ctx, [L.x, L.y], tip, 1, c, { width: 2.4, head: true, d });
      if (F.labels !== false && e) want(ctx, { vec: true, text: 'v', color: c, ax: e.X, ay: e.Y, dx: e.ux, dy: e.uy, px: 14, prio: 1 }, d);
      if (L.frame && F.components !== false) {
        const { nx, ny, tx, ty } = L.frame, vn = L.vx * nx + L.vy * ny, vt = L.vx * tx + L.vy * ty;
        const en = seg(ctx, [L.x, L.y], [L.x + nx * vn * kv, L.y + ny * vn * kv], 1, MC.m3, { width: 1.4, dash: true, head: true, d, alpha: 0.9 });
        const et = seg(ctx, [L.x, L.y], [L.x + tx * vt * kv, L.y + ty * vt * kv], 1, MC.m4, { width: 1.4, dash: true, head: true, d, alpha: 0.9 });
        // each component gets its short symbol at its tip, when it is long enough to read
        if (F.labels !== false && en && Math.abs(vn) * kv * D.s > 22 * d) want(ctx, { vec: true, text: 'vₙ', color: MC.m3, ax: en.X, ay: en.Y, dx: en.ux, dy: en.uy, px: 13, prio: 2 }, d);
        if (F.labels !== false && et && Math.abs(vt) * kv * D.s > 22 * d) want(ctx, { vec: true, text: 'vₜ', color: MC.m4, ax: et.X, ay: et.Y, dx: et.ux, dy: et.uy, px: 13, prio: 2 }, d);
        // the projections, thin
        ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1 * d; ctx.setLineDash([2 * d, 3 * d]); ctx.beginPath();
        ctx.moveTo(D.X(tip[0], tip[1]), D.Y(tip[0], tip[1])); ctx.lineTo(D.X(L.x + nx * vn * kv, L.y + ny * vn * kv), D.Y(L.x + nx * vn * kv, L.y + ny * vn * kv));
        ctx.moveTo(D.X(tip[0], tip[1]), D.Y(tip[0], tip[1])); ctx.lineTo(D.X(L.x + tx * vt * kv, L.y + ty * vt * kv), D.Y(L.x + tx * vt * kv, L.y + ty * vt * kv));
        ctx.stroke(); ctx.restore();
        if (F.labels !== false && v * kv * D.s > 30 * d) {
          const r = Math.min(0.6, v * kv) * 0.45;
          item(ctx, { kind: 'angle', at: [L.x, L.y], a: Math.atan2(ny * Math.sign(vn || 1), nx * Math.sign(vn || 1)), b: Math.atan2(L.vy, L.vx), r, m: 'm5', label: 'θ', ca: MC.m3, cb: c }, 1, 0.9, F);
        }
      }
    }
    const a = Math.hypot(L.ax, L.ay);
    if (a > 0.02 && F.accel !== false) {
      const e = seg(ctx, [L.x, L.y], [L.x + L.ax * ka, L.y + L.ay * ka], 1, MC.m6, { width: 2, head: true, d });
      if (F.labels !== false && e && a * ka * D.s > 14 * d) want(ctx, { vec: true, text: 'a', color: MC.m6, ax: e.X, ay: e.Y, dx: e.ux, dy: e.uy, px: 13, prio: 1 }, d);
    }
  }

  // F: { dpr, style, balls: [{ n, x, y, alpha }], trails: [{ n, pts }], paths:
  //   [{ n, pts, alpha }] (predicted), items: [{ it, p, alpha }], live: [...],
  //   pick: { legal: [n], sel: n, pocket: id }, kitchen, cueLine }
  function draw(ctx, F) {
    const st = STYLES[F.style] || STYLES.felt, d = F.dpr || 1;
    if (F.clear !== false) { ctx.fillStyle = st.bg; ctx.fillRect(F.x0 || 0, F.y0 || 0, D.w, D.h); }
    table(ctx, F, st);
    begin();
    for (const b of F.balls || []) col.circles.push({ x: D.X(b.x, b.y), y: D.Y(b.x, b.y), r: T.R * D.s });
    if (D.inset && F.inset !== false) col.rects.push({ x: D.inset.x, y: D.inset.y, w: D.inset.size, h: D.inset.size });
    // trails of this shot
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const tr of F.trails || []) {
      if (tr.pts.length < 4) continue;
      ctx.strokeStyle = tr.n === 0 ? MC.m1 : ballColor(tr.n) === '#121212' ? '#9aa' : ballColor(tr.n);
      ctx.globalAlpha = 0.38 * (tr.alpha ?? 1); ctx.lineWidth = 1.6 * d;
      ctx.beginPath();
      for (let k = 0; k < tr.pts.length; k += 2) { const X = D.X(tr.pts[k], tr.pts[k + 1]), Y = D.Y(tr.pts[k], tr.pts[k + 1]); k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // predicted paths (the planner and the AI's chosen shot), dashed
    for (const pa of F.paths || []) {
      if (pa.pts.length < 4) continue;
      ctx.strokeStyle = pa.n === 0 ? MC.m1 : MC.m2; ctx.globalAlpha = 0.8 * (pa.alpha ?? 1); ctx.lineWidth = 1.6 * d; ctx.setLineDash([5 * d, 5 * d]);
      ctx.beginPath();
      for (let k = 0; k < pa.pts.length; k += 3) { const X = D.X(pa.pts[k], pa.pts[k + 1]), Y = D.Y(pa.pts[k], pa.pts[k + 1]); k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.stroke(); ctx.setLineDash([]);
      // the labels keep off the predicted paths too
      for (let k = 0; k + 6 < pa.pts.length; k += 6) col.segs.push({ x0: D.X(pa.pts[k], pa.pts[k + 1]), y0: D.Y(pa.pts[k], pa.pts[k + 1]), x1: D.X(pa.pts[k + 6], pa.pts[k + 7]), y1: D.Y(pa.pts[k + 6], pa.pts[k + 7]) });
      if (pa.end) { const X = D.X(pa.end[0], pa.end[1]), Y = D.Y(pa.end[0], pa.end[1]); ctx.beginPath(); ctx.arc(X, Y, T.R * D.s, 0, 2 * Math.PI); ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
    // candidate lines while the AI thinks
    for (const c of F.cands || []) {
      ctx.globalAlpha = c.alpha;
      const wd = c.best ? 2 : 1.2;
      if (c.kind === 'bank') { seg(ctx, [c.ox, c.oy], [c.bank.bx, c.bank.by], 1, MC.m2, { width: wd, dash: true, d }); seg(ctx, [c.bank.bx, c.bank.by], [c.aimX, c.aimY], 1, MC.m2, { width: wd, dash: true, d }); }
      else if (c.kind === 'combo') { seg(ctx, [c.ox, c.oy], [c.combo.gBx, c.combo.gBy], 1, MC.m2, { width: wd, dash: true, d }); seg(ctx, [c.combo.bx, c.combo.by], [c.aimX, c.aimY], 1, MC.m2, { width: wd, dash: true, d }); }
      else seg(ctx, [c.ox, c.oy], [c.aimX, c.aimY], 1, MC.m2, { width: wd, dash: true, d });
      if (c.kind === 'kick') { seg(ctx, [c.cx, c.cy], [c.bank.bx, c.bank.by], 1, MC.m1, { width: wd, dash: !c.best, d }); seg(ctx, [c.bank.bx, c.bank.by], [c.gx, c.gy], 1, MC.m1, { width: wd, dash: !c.best, d }); }
      else seg(ctx, [c.cx, c.cy], [c.gx, c.gy], 1, MC.m1, { width: wd, dash: !c.best, d });
      ctx.strokeStyle = MC.m1; ctx.lineWidth = 1.2 * d; ctx.setLineDash([3 * d, 3 * d]);
      ctx.beginPath(); ctx.arc(D.X(c.gx, c.gy), D.Y(c.gx, c.gy), T.R * D.s, 0, 2 * Math.PI); ctx.stroke(); ctx.setLineDash([]);
      if (c.text) want(ctx, { text: c.text, color: MC.m5, ax: D.X(c.ox, c.oy), ay: D.Y(c.ox, c.oy) - T.R * D.s, dx: 0, dy: -1, px: 12, italic: false, prio: 1 }, d);
    }
    ctx.globalAlpha = 1;
    // pick marks for the planner
    if (F.pick) {
      for (const n of F.pick.legal || []) { const b = (F.balls || []).find(q => q.n === n); if (!b) continue; ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.2 * d; ctx.beginPath(); ctx.arc(D.X(b.x, b.y), D.Y(b.x, b.y), T.R * D.s + 4 * d, 0, 2 * Math.PI); ctx.stroke(); }
      if (F.pick.pocket != null && F.pick.pocket >= 0) { const p = T.pockets[F.pick.pocket]; ctx.strokeStyle = MC.m2; ctx.lineWidth = 2 * d; ctx.beginPath(); ctx.arc(D.X(p.hx, p.hy), D.Y(p.hx, p.hy), p.r * D.s + 3 * d, 0, 2 * Math.PI); ctx.stroke(); }
    }
    for (const b of F.balls || []) ball(ctx, b.n, b.x, b.y, F, b.alpha ?? 1, b.q || null);
    if (F.pick && F.pick.sel > 0) { const b = (F.balls || []).find(q => q.n === F.pick.sel); if (b) { ctx.strokeStyle = MC.m2; ctx.lineWidth = 2 * d; ctx.beginPath(); ctx.arc(D.X(b.x, b.y), D.Y(b.x, b.y), T.R * D.s + 5 * d, 0, 2 * Math.PI); ctx.stroke(); } }
    // the cue stick (core/cue.js pose): its shadow on the cloth falls off by
    // its height, so a lifted butt reads as lifted; the bridge under it
    if (F.cue) {
      const { x, y, phi, back = 0.06, alpha = 1, pose } = F.cue, dx = Math.cos(phi), dy = Math.sin(phi);
      ctx.save(); ctx.globalAlpha = alpha;
      if (pose) {
        const L = 1.48, e = pose.elev, tip = pose.tip, u = pose.u;
        const at = s => [tip[0] + u[0] * s, tip[1] + u[1] * s, tip[2] + u[2] * s];
        const sh = s => { const p = at(s); return [p[0] + p[2] * 0.35, p[1] - p[2] * 0.5]; };
        ctx.globalAlpha = alpha * 0.28;
        seg(ctx, sh(0), sh(L), 1, '#000', { width: 6, d });
        ctx.globalAlpha = alpha;
        const a = at(0), b = at(L), j = at(0.75);
        seg(ctx, [j[0], j[1]], [b[0], b[1]], 1, '#3a2a20', { width: 7, d });
        seg(ctx, [a[0], a[1]], [j[0], j[1]], 1, '#d8c39a', { width: 5, d });
        seg(ctx, [a[0], a[1]], at(0.012).slice(0, 2), 1, '#3b6fb6', { width: 5, d });
        const B = pose.bridge;
        if (B) {
          const X = D.X(B.x, B.y), Y = D.Y(B.x, B.y);
          ctx.strokeStyle = 'rgba(230,230,230,0.8)'; ctx.lineWidth = 1.4 * d;
          ctx.beginPath(); ctx.arc(X, Y, 4.5 * d, 0, 2 * Math.PI); ctx.stroke();
        }
        if (e > 6 * Math.PI / 180) {
          const m = at(0.35);
          want(ctx, { text: `cue lifted α = ${(e * 180 / Math.PI).toFixed(0)}°`, color: '#e8dcc0', ax: D.X(m[0], m[1]), ay: D.Y(m[0], m[1]), dx: 0, dy: -1, px: 12, italic: false, prio: 3 }, d);
        }
      } else {
        const off = T.R + back;
        seg(ctx, [x - dx * off, y - dy * off], [x - dx * (off + 0.9), y - dy * (off + 0.9)], 1, '#d8c39a', { width: 5, d });
        seg(ctx, [x - dx * off, y - dy * off], [x - dx * (off + 0.02), y - dy * (off + 0.02)], 1, '#3b6fb6', { width: 5, d });
      }
      ctx.restore();
    }
    for (const x of F.items || []) if (x.it.lens !== 'only') item(ctx, x.it, x.p, x.alpha, F);
    for (const L of F.live || []) live(ctx, L, F);
    ctx.globalAlpha = 1;
    flush(ctx, { x: (F.x0 || D.x0 || 0) + 2 * d, y: (F.y0 || D.y0 || 0) + 2 * d, w: D.w - 4 * d, h: D.h - 4 * d }, d);
    D.lastMain = D.last;
    if (F.inset !== false) lens(ctx, F, st);
  }
  D.draw = draw;
  // the contact inset alone (the saver draws it outside the diagram clip)
  D.drawInset = (ctx, F) => lens(ctx, F, STYLES[F.style] || STYLES.felt);

  // the longest of the forms that fits the width w
  // (the font goes down first, to 70 %; then a shorter form)
  const fitText = (forms, px, w) => {
    for (const s of forms) { const p = Math.min(px, px * w / textWidth(s, px)); if (p >= 0.7 * px) return [s, p]; }
    return [forms[forms.length - 1], 0.7 * px];
  };

  // The contact inset (Manim's zoomed camera): the contact geometry at about
  // 4-6x in the fixed box D.inset (bottom right), a ring on the table and a
  // line to the box. The box frame stays when there is no contact, so
  // nothing jumps. The aimed ghost ball (dashed) and the observed cue ball
  // at the contact show the stroke error at the ball.
  function lens(ctx, F, st) {
    const d = F.dpr || 1, B = D.inset;
    if (!B) return;
    const L = F.lens, a = L ? L.alpha : 0, size = B.size, bx = B.x, by = B.y;
    ctx.save();
    ctx.fillStyle = st.bg; ctx.globalAlpha = 0.92; ctx.fillRect(bx, by, size, size);
    ctx.globalAlpha = 1; ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1 * d; ctx.strokeRect(bx, by, size, size);
    text(ctx, a > 0.01 ? '' : 'contact zoom', bx + size / 2, by + size / 2, 11 * d, 'rgba(255,255,255,0.35)', { italic: false });
    ctx.restore();
    if (!L || a <= 0.01) return;
    const Xc = D.X(L.x, L.y), Yc = D.Y(L.x, L.y), ringR = 5.6 * T.R * D.s;
    const saved = [D.s, D.cx, D.cy];
    // the ring on the table and the line to the box
    ctx.save(); ctx.globalAlpha = a * 0.8; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1 * d;
    ctx.beginPath(); ctx.arc(Xc, Yc, ringR, 0, 2 * Math.PI); ctx.stroke();
    const ex = Math.max(bx, Math.min(bx + size, Xc)), ey = Math.max(by, Math.min(by + size, Yc));
    const ux = ex - Xc, uy = ey - Yc, ul = Math.hypot(ux, uy) || 1;
    if (ul > ringR) { ctx.beginPath(); ctx.moveTo(Xc + ux / ul * ringR, Yc + uy / ul * ringR); ctx.lineTo(ex, ey); ctx.stroke(); }
    ctx.restore();
    ctx.save(); ctx.globalAlpha = a;
    ctx.beginPath(); ctx.rect(bx, by, size, size); ctx.fillStyle = st.cloth; ctx.fill();
    ctx.clip();
    const s2 = size / (7 * T.R);
    D.s = s2;
    if (D.rot) { D.cx = bx + size / 2 + L.y * s2; D.cy = by + size / 2 + L.x * s2; } else { D.cx = bx + size / 2 - L.x * s2; D.cy = by + size / 2 + L.y * s2; }
    // a faint 1 cm grid, like graph paper under the construction
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1 * d; ctx.beginPath();
    for (let k = -8; k <= 8; k++) { const gx = Math.round(L.x * 100) / 100 + k * 0.01, gy = Math.round(L.y * 100) / 100 + k * 0.01;
      ctx.moveTo(D.X(gx, L.y - 0.1), D.Y(gx, L.y - 0.1)); ctx.lineTo(D.X(gx, L.y + 0.1), D.Y(gx, L.y + 0.1));
      ctx.moveTo(D.X(L.x - 0.1, gy), D.Y(L.x - 0.1, gy)); ctx.lineTo(D.X(L.x + 0.1, gy), D.Y(L.x + 0.1, gy)); }
    ctx.stroke();
    // a still of the contact: the object ball where it was hit, the cue ball at the contact, the aimed ghost
    for (const b of L.balls || []) {
      if (Math.hypot(b.x - L.x, b.y - L.y) > 9 * T.R) continue;
      if (b.aimed) {
        ctx.save(); ctx.strokeStyle = MC.m1; ctx.lineWidth = 1.4 * d; ctx.setLineDash([4 * d, 3 * d]);
        ctx.beginPath(); ctx.arc(D.X(b.x, b.y), D.Y(b.x, b.y), T.R * D.s, 0, 2 * Math.PI); ctx.stroke(); ctx.restore();
      } else ball(ctx, b.n, b.x, b.y, F, b.ghost ? 0.62 : 0.92, null);
    }
    let vmax = 0;
    for (const x of F.items || []) if (x.it.vec) vmax = Math.max(vmax, Math.hypot(x.it.vec[0], x.it.vec[1]));
    const F2 = Object.assign({}, F, { _lens: true, _k: vmax > 0 ? 2.4 * T.R / vmax : 0.05 });
    fontK = 1.05;
    begin();
    for (const b of L.balls || []) col.circles.push({ x: D.X(b.x, b.y), y: D.Y(b.x, b.y), r: T.R * D.s });
    for (const x of F.items || []) if (x.it.lens === 'only' || ['circle', 'angle', 'dot'].includes(x.it.kind) || (x.it.kind === 'line' && x.it.dash)) item(ctx, x.it, x.p, x.alpha, F2);
    flush(ctx, { x: bx + 2 * d, y: by + 20 * d, w: size - 4 * d, h: size - 40 * d }, d);
    D.lastLens = D.last;
    fontK = 1;
    // the tags of the aimed and the observed cue ball
    const aimB = (L.balls || []).find(b => b.aimed), obsB = (L.balls || []).find(b => b.tag === 'observed');
    if (aimB && obsB) {
      const gap = Math.hypot(aimB.x - obsB.x, aimB.y - obsB.y);
      const mm = `${(gap * 1000).toFixed(1)} mm`;
      const [tag, tpx] = fitText([`aimed vs observed: ${mm}`, `aim error ${mm}`, mm], 11 * d, size - 8 * d);
      text(ctx, tag, bx + size / 2, by + size - 12 * d, tpx, MC.m1, { italic: false });
    }
    ctx.restore();
    [D.s, D.cx, D.cy] = saved;
    ctx.save(); ctx.globalAlpha = a;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.2 * d; ctx.beginPath(); ctx.rect(bx, by, size, size); ctx.stroke();
    const z = `×${(s2 / D.s).toFixed(1)}`;
    const [title, zpx] = fitText([`zoom ${z} · contact`, `zoom ${z}`, z], 11 * d, size - 12 * d);
    text(ctx, title, bx + 8 * d, by + 12 * d, zpx, 'rgba(255,255,255,0.75)', { italic: false, align: 'left' });
    ctx.restore();
  }
  return D;
}
