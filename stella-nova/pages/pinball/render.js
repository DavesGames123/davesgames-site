// ============================================================================
//  PINBALL  ·  pages/pinball/render.js — the table renderer (Canvas 2D)
// ----------------------------------------------------------------------------
//  OUR ADDITIONS (davesgames.io, not upstream). No simulation here.
//
//  Two styles. 'table' (default) is a real table: dark printed playfield,
//  steel rails outside the collision border, rubber slings on the two
//  slopes, pop bumpers, rubber posts, flippers and steel balls, all lit
//  from the upper left. 'flat' is a plain drawing of the collision shapes
//  in the theme and palette colours.
//
//  SPEED. The table that does not move (playfield, rails, bumpers at rest)
//  is one offscreen layer. The ball, the flipper, the shadows and the lit
//  bumpers are sprites. All are drawn again only when the scene, the theme,
//  the style or the scale changes. A frame creates no gradient and no
//  canvas. The layer is in world coordinates, so a camera pan costs nothing.
//
//  createRenderer({ canvas(w, h) }) -> { draw(ctx, F), stats }
//    F = { S, v, st, dpr, w, h, lut, veil }   (v: the page2d view)
//    stats.builds   how often the static layer was drawn
//
//  grep -n targets: "export function createRenderer", "function paintLayer",
//  "function rails", "function bumper", "function flipperSprite",
//  "function ballSprite", "function display", "function draw"
// ============================================================================
import * as SM from './sim.js';
import * as K from '../../widgets/sim-kit/core.js';

const M = 0.03;                 // cabinet margin around the world box, in table widths
const TAU = 2 * Math.PI;
const LAMP = '255,196,120';     // the warm lamp under a bumper or a post

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return '#' + p.map((c, i) => Math.round(c + (q[i] - c) * t).toString(16).padStart(2, '0')).join(''); };
const rgba = (hex, a) => `rgba(${rgb(hex).join(',')},${a})`;

function radial(g, x, y, r0, x1, y1, r1, stops) { const gr = g.createRadialGradient(x, y, r0, x1, y1, r1); for (const [o, c] of stops) gr.addColorStop(o, c); return gr; }
function linear(g, x0, y0, x1, y1, stops) { const gr = g.createLinearGradient(x0, y0, x1, y1); for (const [o, c] of stops) gr.addColorStop(o, c); return gr; }
function disc(g, x, y, r, fill) { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
function ring(g, x, y, r, w, col) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); }
// a soft round shadow (or light) that fades to nothing at r
function soft(g, x, y, r, col, a, core = 0.45) { disc(g, x, y, r, radial(g, x, y, 0, x, y, r, [[0, `rgba(${col},${a})`], [core, `rgba(${col},${a * 0.8})`], [1, `rgba(${col},0)`]])); }
// a polished steel stud (screw head, post cap, pivot)
function stud(g, x, y, r) {
  disc(g, x, y, r, radial(g, x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r, [[0, '#f4f7fa'], [0.45, '#a3adba'], [1, '#3b424d']]));
  ring(g, x, y, r, Math.max(1, r * 0.12), 'rgba(0,0,0,0.55)');
}

export function createRenderer({ canvas }) {
  const R = { stats: { builds: 0 } };
  let C = null;                                 // the cache of the current scene and scale
  let bg = null, bgKey = '', bgCtx = null;
  const trailLut = new Map();                   // lut -> 16 colour strings

  const sprite = (w, h, paint) => { const c = canvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h))); paint(c.getContext('2d'), c.width, c.height); return c; };

  // ---- static parts ----------------------------------------------------------
  function path(g, pts, closed) { g.beginPath(); for (let i = 0; i < pts.length; i++) i ? g.lineTo(pts[i][0], pts[i][1]) : g.moveTo(pts[i][0], pts[i][1]); if (closed) g.closePath(); }

  function playfield(g, c) {
    const { t, X, Y, s } = c;
    g.fillStyle = linear(g, 0, Y(SM.H), 0, Y(0), [[0, mix(t.bg2, t.accent, 0.07)], [0.55, t.bg2], [1, mix(t.bg2, t.bg, 0.7)]]);
    g.fillRect(0, 0, c.w, c.h);
    // the print: fine diagonal pinstripes, then rings around the bumper field
    g.strokeStyle = rgba(t.ink, 0.028); g.lineWidth = Math.max(1, 0.002 * s); g.beginPath();
    for (let k = -SM.H; k < 1; k += 0.045) { g.moveTo(X(k), Y(0)); g.lineTo(X(k + SM.H), Y(SM.H)); }
    g.stroke();
    for (const [r, a, w] of [[0.16, 0.10, 0.004], [0.33, 0.16, 0.007], [0.355, 0.08, 0.002], [0.56, 0.07, 0.003]]) ring(g, X(0.5), Y(1.02), r * s, w * s, rgba(t.accent, a));
    g.strokeStyle = rgba(t.ink, 0.07); g.lineWidth = 0.003 * s; g.beginPath();
    for (let k = 0; k < 24; k++) { const a = TAU * k / 24, r0 = 0.37, r1 = k % 2 ? 0.39 : 0.42; g.moveTo(X(0.5 + r0 * Math.cos(a)), Y(1.02 + r0 * Math.sin(a))); g.lineTo(X(0.5 + r1 * Math.cos(a)), Y(1.02 + r1 * Math.sin(a))); }
    g.stroke();
    // inlays: three lane arrows above the flippers and a row of round inserts
    const insert = () => { g.fillStyle = rgba(t.accent, 0.2); g.fill(); g.strokeStyle = rgba(t.ink, 0.28); g.lineWidth = Math.max(1, 0.003 * s); g.stroke(); };
    for (const [x, y, k] of [[0.5, 0.52, 1], [0.39, 0.47, 0.8], [0.61, 0.47, 0.8]]) { path(g, [[X(x), Y(y + 0.05 * k)], [X(x + 0.028 * k), Y(y - 0.02 * k)], [X(x), Y(y - 0.004 * k)], [X(x - 0.028 * k), Y(y - 0.02 * k)]], true); insert(); }
    for (let k = -2; k <= 2; k++) { g.beginPath(); g.arc(X(0.5 + k * 0.085), Y(1.47 - 0.012 * k * k), 0.016 * s, 0, TAU); insert(); }
    // launch spots, where a new ball appears
    for (const x of [0.08, 0.92]) ring(g, X(x), Y(0.5), 0.034 * s, 0.004 * s, rgba(t.ink, 0.16));
    // one lamp above the upper left corner
    g.fillStyle = radial(g, X(0.18), Y(SM.H - 0.2), 0, X(0.18), Y(SM.H - 0.2), 1.5 * s, [[0, 'rgba(255,240,220,0.07)'], [0.5, 'rgba(255,240,220,0.015)'], [1, 'rgba(0,0,0,0.28)']]);
    g.fillRect(0, 0, c.w, c.h);
  }

  // Steel rails lie outside the collision line, so a ball touches the rail.
  function rails(g, c) {
    const { X, Y, s, B, S } = c, W = 0.02 * s;
    const open = S.drain ? [B.slice(0, 7), [B[7], B[0]]] : [B];
    g.save(); g.beginPath(); g.rect(0, 0, c.w, c.h); B.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.clip('evenodd');
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (const run of open) for (const [w, col, dx] of [[2.6, 'rgba(0,0,0,0.4)', 0.3], [2, '#2b313b', 0], [1.5, '#737d8b', 0], [1.05, '#e4eaf1', 0], [0.7, '#8d97a5', 0]]) {
      g.save(); g.translate(dx * W, dx * W); path(g, run, S.drain ? false : true); g.strokeStyle = col; g.lineWidth = w * W; g.stroke(); g.restore();
    }
    g.restore();
    // shadow that the rails cast on the playfield, inside the border
    g.save(); path(g, B, true); g.clip(); g.translate(0.008 * s, 0.01 * s); g.lineJoin = 'round';
    for (const run of open) { path(g, run, !S.drain); g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 0.014 * s; g.stroke(); }
    g.restore();
    // rubber slings on the two slopes, stretched between steel posts
    for (const [a, b] of [[B[4], B[5]], [B[0], B[1]]]) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len, o = 0.011 * s * (ny > 0 ? 1 : -1);
      g.lineCap = 'round';
      for (const [w, col, k] of [[0.022, '#6d1f27', 1], [0.008, '#b4535a', 0.7]]) { path(g, [[a[0] + nx * o * k, a[1] + ny * o * k], [b[0] + nx * o * k, b[1] + ny * o * k]]); g.strokeStyle = col; g.lineWidth = w * s; g.stroke(); }
    }
    for (const i of [0, 1, 4, 5]) stud(g, B[i][0] + (i === 0 || i === 5 ? 0 : i === 1 ? 0.006 * s : -0.006 * s), B[i][1] + 0.01 * s, 0.017 * s);
  }

  // The cabinet and the two apron plates in the dead corners below the slings.
  function cabinet(g, c) {
    const { t, X, Y, s } = c;
    g.fillStyle = linear(g, X(-M), Y(SM.H + M), X(1 + M), Y(-M), [[0, mix(t.bg2, '#8b939e', 0.3)], [0.5, mix(t.bg, '#8b939e', 0.12)], [1, t.bg]]);
    g.beginPath(); g.roundRect(X(-M), Y(SM.H + M), (1 + 2 * M) * s, (SM.H + 2 * M) * s, 0.06 * s); g.fill();
    g.strokeStyle = rgba(t.ink, 0.16); g.lineWidth = Math.max(1, 0.003 * s); g.stroke();
  }
  function aprons(g, c) {
    const { t, X, Y, s } = c;
    for (const [pts, sx] of [[[[0, 0.37], [0.245, 0.215], [0.245, 0], [0, 0]], 0.05], [[[1, 0.37], [0.755, 0.215], [0.755, 0], [1, 0]], 0.95]]) {
      path(g, pts.map(p => [X(p[0]), Y(p[1])]), true);
      g.fillStyle = linear(g, 0, Y(0.37), 0, Y(0), [[0, mix(t.bg, '#9aa3b0', 0.22)], [1, mix(t.bg, '#9aa3b0', 0.07)]]); g.fill();
      g.strokeStyle = rgba(t.ink, 0.18); g.lineWidth = Math.max(1, 0.003 * s); g.stroke();
      stud(g, X(sx), Y(0.04), 0.011 * s); stud(g, X(sx), Y(0.29), 0.011 * s);
    }
    // below the flippers: the open drain, or a steel floor bar
    if (c.S.drain) { g.fillStyle = linear(g, 0, Y(0.1), 0, Y(-M), [[0, 'rgba(0,0,0,0)'], [1, `rgba(0,0,0,${t.dark ? 0.85 : 0.3})`]]); g.fillRect(X(0.27), Y(0.1), 0.46 * s, (0.1 + M) * s); }
  }

  // ---- pop bumper and post ----------------------------------------------------
  // lit = the lamp under the part is on. r is the collision radius in px.
  function bumper(g, x, y, r, c, lit, col) {
    const { t } = c;
    if (lit) soft(g, x, y, r * 1.9, LAMP, 0.42, 0.4);
    else soft(g, x + r * 0.22, y + r * 0.28, r * 1.35, '0,0,0', 0.6, 0.6);
    // skirt
    disc(g, x, y, r, radial(g, x - r * 0.4, y - r * 0.5, r * 0.1, x, y, r * 1.1, [[0, '#eef2f6'], [0.55, '#8c96a4'], [1, '#363d48']]));
    // lamp ring in the body
    disc(g, x, y, r * 0.82, lit ? radial(g, x, y, r * 0.5, x, y, r * 0.82, [[0, '#fff4dc'], [1, '#ffab52']]) : mix(t.bg, '#c9d2de', 0.3));
    // chrome collar and enamel cap
    disc(g, x, y, r * 0.66, linear(g, x - r * 0.5, y - r * 0.55, x + r * 0.5, y + r * 0.55, [[0, '#f8fafc'], [0.45, '#7b8592'], [0.7, '#c3ccd6'], [1, '#444c58']]));
    const cap = mix(t.accent, t.bg, lit ? 0.3 : 0.62);
    disc(g, x, y, r * 0.54, radial(g, x - r * 0.2, y - r * 0.24, r * 0.03, x, y, r * 0.56, [[0, mix(cap, '#ffffff', 0.45)], [0.45, cap], [1, mix(cap, '#000000', 0.55)]]));
    ring(g, x, y, r * 0.36, r * 0.035, rgba('#ffffff', 0.22));
    stud(g, x, y, r * 0.11);
  }
  function post(g, x, y, r, c, lit) {
    if (lit) soft(g, x, y, r * 3, LAMP, 0.45, 0.3);
    else soft(g, x + r * 0.35, y + r * 0.45, r * 1.6, '0,0,0', 0.55, 0.6);
    disc(g, x, y, r, radial(g, x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r, [[0, lit ? '#ffd9a8' : '#8b929d'], [0.6, lit ? '#c97a3a' : '#2e333c'], [1, '#14171c']]));
    stud(g, x, y, r * 0.48);
  }
  function flatPart(g, x, y, r, c, lit, col) {
    if (lit) soft(g, x, y, r * 1.7, LAMP, 0.35, 0.5);
    disc(g, x, y, r, lit ? mix(col, '#ffffff', 0.45) : mix(c.t.bg, col, 0.75));
    ring(g, x, y, r - Math.max(1, r * 0.08), Math.max(1, r * 0.12), col);
  }

  // ---- moving parts -------------------------------------------------------------
  // A flipper along +x with the pivot at (pad, pad). Its light is a ridge on
  // the axis, so it stays right at every angle.
  function flipperSprite(c, L, r) {
    const pad = Math.ceil(r + 2), w = L + 2 * pad, h = 2 * pad;
    const stroke = (g, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.beginPath(); g.moveTo(pad, pad); g.lineTo(pad + L, pad); g.stroke(); };
    const body = sprite(w, h, g => {
      if (c.flat) { stroke(g, c.t.wall, 2 * r); disc(g, pad, pad, r * 0.4, c.t.bg); return; }
      stroke(g, '#5c1a22', 2 * r); stroke(g, '#a8444c', 1.72 * r);
      stroke(g, linear(g, 0, pad - r * 0.7, 0, pad + r * 0.7, [[0, '#8d867a'], [0.5, '#f3eee2'], [1, '#8d867a']]), 1.36 * r);
      stud(g, pad, pad, r * 0.55);
    });
    const shadow = sprite(w, h, g => { if (c.flat) return; for (const [k, a] of [[2.3, 0.14], [2, 0.16], [1.7, 0.2]]) stroke(g, `rgba(0,0,0,${a})`, k * r); });
    return { body, shadow, pad };
  }
  // A polished steel ball: sky above, table below, one highlight upper left.
  function ballSprite(c, r, col) {
    const d = Math.ceil(r) * 2 + 2, m = d / 2;
    return sprite(d, d, g => {
      if (c.flat) { disc(g, m, m, r, col); ring(g, m, m, r - 0.5, 1, rgba('#000000', 0.4)); return; }
      disc(g, m, m, r, linear(g, 0, m - r, 0, m + r, [[0, '#dbe4ee'], [0.42, '#8b96a5'], [0.56, '#333a45'], [0.82, '#59616e'], [1, '#aeb7c3']]));
      disc(g, m, m, r, radial(g, m, m, r * 0.55, m, m, r, [[0, 'rgba(8,10,14,0)'], [1, 'rgba(8,10,14,0.55)']]));
      soft(g, m - r * 0.36, m - r * 0.42, r * 0.42, '255,255,255', 1, 0.35);
      disc(g, m + r * 0.3, m + r * 0.5, r * 0.09, 'rgba(255,255,255,0.45)');
    });
  }

  // ---- the layer and the sprites of one scene -------------------------------------
  function paintLayer(g, c) {
    const { t, X, Y, s, S, B } = c;
    if (c.flat) {
      path(g, B, true); g.fillStyle = t.bg2; g.fill();
      g.strokeStyle = t.wall; g.lineWidth = Math.max(1, 0.008 * s); g.lineJoin = 'round';
      for (const run of S.drain ? [B.slice(0, 7), [B[7], B[0]]] : [B]) { path(g, run, !S.drain); g.stroke(); }
    } else {
      cabinet(g, c);
      g.save(); path(g, B, true); g.clip(); playfield(g, c); g.restore();
      aprons(g, c);
      rails(g, c);
    }
    display(g, c);
    for (let i = 0; i < S.obstacles.length; i++) { const o = S.obstacles[i]; (c.flat ? flatPart : o.post ? post : bumper)(g, X(o.x), Y(o.y), o.r * s, c, false, c.colOf(o, i)); }
  }
  // The score window, styled as the site's readouts. The digits are drawn each frame.
  function display(g, c) {
    const { t, X, Y, s } = c, w = 0.36 * s, h = 0.095 * s;
    g.beginPath(); g.roundRect(X(0.5) - w / 2, Y(SM.H - 0.03), w, h, 0.022 * s);
    g.fillStyle = rgba(t.bg, 0.82); g.fill();
    g.strokeStyle = rgba(t.ink, 0.14); g.lineWidth = Math.max(1, 0.003 * s); g.stroke();
  }

  function build(F, key) {
    const { S, v, st } = F, t = K.themeById(st.theme), s = Math.min(v.s, 3600 / (SM.H + 2 * M));
    const X = x => (x + M) * s, Y = y => (SM.H + M - y) * s;
    const pal = K.paletteColors(st.palette), flat = st.style === 'flat';
    const c = { S, t, s, X, Y, flat, key, obstacles: S.obstacles, pal, w: Math.ceil((1 + 2 * M) * s), h: Math.ceil((SM.H + 2 * M) * s),
      colOf: (o, i) => (o.post ? t.wall : pal[(i + 2) % pal.length]),
      B: S.border.map(p => [X(p[0]), Y(p[1])]), lit: [], balls: new Map(), flippers: new Map(), score: -1, text: '',
      font: `600 ${Math.round(0.052 * s)}px ui-monospace, 'SF Mono', Menlo, monospace`, small: `${Math.max(9, Math.round(0.028 * s))}px Inter, system-ui, sans-serif`,
      combo: Array.from({ length: 10 }, (_, i) => 'combo ×' + i) };
    c.layer = sprite(c.w, c.h, g => paintLayer(g, c));
    const lamps = new Map();
    c.lit = S.obstacles.map((o, i) => {
      const col = c.colOf(o, i), k = `${o.r} ${o.post ? 1 : 0} ${flat ? col : ''}`;
      if (!lamps.has(k)) { const r = o.r * s, half = Math.ceil(r * (o.post ? 3 : 1.9)) + 1; lamps.set(k, sprite(2 * half, 2 * half, g => (flat ? flatPart : o.post ? post : bumper)(g, half, half, r, c, true, col))); }
      return lamps.get(k);
    });
    c.shadow = sprite(64, 64, g => soft(g, 32, 32, 32, '0,0,0', 0.6, 0.5));
    c.glint = sprite(64, 64, g => soft(g, 32, 32, 32, LAMP, 0.95, 0.25));
    R.stats.builds++;
    return c;
  }

  // ---- one frame ----------------------------------------------------------------
  function trails(ctx, F) {
    const { S, v, st, lut } = F, t = K.themeById(st.theme);
    let cols = null;
    if (st.colorBy === 'speed' && lut) { cols = trailLut.get(lut); if (!cols) { cols = []; for (let i = 0; i < 16; i++) { const k = Math.round(38 + i * 14.4) * 3; cols.push(`rgb(${lut[k]},${lut[k + 1]},${lut[k + 2]})`); } trailLut.set(lut, cols); } }
    ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
    for (let i = 0; i < S.balls.length; i++) {
      const b = S.balls[i], N = Math.min(b.tN, S.TL);
      if (st.trail < 2 || N < 2) continue;
      ctx.strokeStyle = cols ? cols[Math.min(15, (Math.hypot(b.vx, b.vy) * 3) | 0)] : C.flat ? C.pal[b.c % C.pal.length] : t.ink;
      // two strokes: the whole trail faint, the newer half again
      for (let half = 0; half < 2; half++) {
        const from = half ? N >> 1 : 0; let px = 0, py = 0;
        ctx.globalAlpha = cols ? 0.28 : 0.09; ctx.lineWidth = Math.max(1, b.r * v.s * (half ? 0.7 : 0.35)); ctx.beginPath();
        for (let k = from; k < N; k++) {
          const j = (b.tN - N + k) % S.TL, x = b.tx[j], y = b.ty[j];
          if (k === from || Math.abs(y - py) > 0.3 || Math.abs(x - px) > 0.3) ctx.moveTo(v.X(x), v.Y(y)); else ctx.lineTo(v.X(x), v.Y(y));
          px = x; py = y;
        }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function flippers(ctx, F) {
    const { S, v } = F, k = v.s / C.s;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < S.flippers.length; i++) {
      const f = S.flippers[i];
      let sp = C.flippers.get(f.L);
      if (!sp) { sp = flipperSprite(C, f.L * C.s, f.r * C.s); C.flippers.set(f.L, sp); }
      const img = pass ? sp.body : sp.shadow, off = pass ? 0 : 0.016 * v.s;
      ctx.save(); ctx.translate(v.X(f.x) + off * 0.8, v.Y(f.y) + off); ctx.rotate(-(f.restAngle + f.sign * f.rotation));
      ctx.drawImage(img, -sp.pad * k, -sp.pad * k, img.width * k, img.height * k);
      ctx.restore();
    }
  }

  function balls(ctx, F) {
    const { S, v, st, lut } = F;
    for (let i = 0; i < S.balls.length; i++) {
      const b = S.balls[i], X = v.X(b.x), Y = v.Y(b.y), r = Math.max(2, b.r * v.s);
      if (!C.flat) ctx.drawImage(C.shadow, X - r * 1.05, Y - r * 0.9, r * 2.7, r * 2.7);
      let col = '';
      if (C.flat) col = st.colorBy === 'speed' && lut ? speedCol(lut, b) : C.pal[b.c % C.pal.length];
      const key = Math.round(b.r * C.s) + col;
      let sp = C.balls.get(key);
      if (!sp) { sp = ballSprite(C, b.r * C.s, col); C.balls.set(key, sp); }
      const d = sp.width * r / (b.r * C.s);
      ctx.drawImage(sp, X - d / 2, Y - d / 2, d, d);
      if (C.flat) continue;
      // the steel mirrors the nearest lit lamp, on the side that faces it
      let lamp = null, near = 0;
      for (let j = 0; j < S.obstacles.length; j++) { const o = S.obstacles[j]; if (!o.hit) continue; const a = o.hit / (1 + 8 * Math.hypot(o.x - b.x, o.y - b.y)); if (a > near) { near = a; lamp = o; } }
      if (!lamp) continue;
      const dx = lamp.x - b.x, dy = b.y - lamp.y, n = Math.hypot(dx, dy) || 1;
      ctx.globalAlpha = Math.min(1, near * 1.6);
      ctx.drawImage(C.glint, X + dx / n * r * 0.55 - r * 0.45, Y + dy / n * r * 0.55 - r * 0.45, r * 0.9, r * 0.9);
      ctx.globalAlpha = 1;
    }
  }
  // flat style, colour by speed: 8 steps, so at most 8 ball sprites
  const speedCols = new Map();
  function speedCol(lut, b) {
    let cols = speedCols.get(lut);
    if (!cols) { cols = []; for (let i = 0; i < 8; i++) { const k = Math.round(40 + i * 30) * 3; cols.push(`rgb(${lut[k]},${lut[k + 1]},${lut[k + 2]})`); } speedCols.set(lut, cols); }
    return cols[Math.min(7, (Math.hypot(b.vx, b.vy) * 1.6) | 0)];
  }

  function draw(ctx, F) {
    const { S, v, st, w, h } = F, t = K.themeById(st.theme);
    const key = `${st.theme} ${st.style} ${st.palette}`;
    if (!C || C.obstacles !== S.obstacles || C.key !== key || v.s > C.s * 1.15 || v.s < C.s * 0.85) C = build(F, key);
    if (bgCtx !== ctx || bgKey !== `${st.theme} ${h}`) { bg = linear(ctx, 0, 0, 0, h, [[0, t.bg2], [1, t.bg]]); bgKey = `${st.theme} ${h}`; bgCtx = ctx; }
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const k = v.s / C.s;
    ctx.drawImage(C.layer, v.X(-M), v.Y(SM.H + M), C.w * k, C.h * k);
    // lamps on
    for (let i = 0; i < S.obstacles.length; i++) {
      const o = S.obstacles[i]; if (!o.hit) continue;
      const sp = C.lit[i], d = sp.width * k;
      ctx.globalAlpha = o.hit; ctx.drawImage(sp, v.X(o.x) - d / 2, v.Y(o.y) - d / 2, d, d);
    }
    ctx.globalAlpha = 1;
    // score and combo
    if (C.score !== S.score) { C.score = S.score; C.text = String(S.score).padStart(6, '0'); }
    ctx.save(); ctx.translate(v.X(0.5), v.Y(SM.H - 0.062)); ctx.scale(k, k); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = C.font; ctx.fillStyle = t.ink; ctx.fillText(C.text, 0, 0);
    if (S.combo > 1) { ctx.font = C.small; ctx.fillStyle = t.accent; ctx.fillText(C.combo[S.combo], 0, 0.04 * C.s); }
    ctx.restore();
    trails(ctx, F);
    flippers(ctx, F);
    balls(ctx, F);
    if (F.veil > 0) { ctx.fillStyle = t.bg; ctx.globalAlpha = F.veil; ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; }
  }
  R.draw = draw;
  return R;
}
