// ============================================================================
//  POOL PHYSICS  ·  tests/layout.test.mjs — nothing shares pixels
// ----------------------------------------------------------------------------
//  No browser. A model of the page boxes in plain JS: it reads style.css
//  (tools/css-viewport.mjs) and index.html to learn where each overlay goes
//  (absolute over the pane, or its own grid cell or strip), sizes the panes
//  as the grid does, gets the table and the contact inset from the real
//  D.layout, and reports each pair of boxes that intersect. Then it draws the
//  seed 14177 scene (think, aim, plan) on a tracking context and counts the
//  canvas texts that meet a text or a ball, or leave their box.
//  The model does NOT see: real font metrics (text boxes are estimates), line
//  wrap inside an element, scroll positions other than the top on a phone,
//  the open panel sheet (it covers the page on purpose), browser chrome and
//  safe areas, lines and vectors crossing under text in the pane strips.
//  LIST=1 node tests/layout.test.mjs prints every pair.
// ============================================================================
import fs from 'node:fs';
import { ok, done } from './util.mjs';
import { parseCss, styleOf } from '../../../../tools/css-viewport.mjs';
import { buildTable } from '../core/table.js';
import { newGame } from '../core/rules.js';
import { think, plan } from '../core/ai.js';
import { predict, mathsOf, contactOf } from '../core/shot.js';
import { shotGeometry } from '../core/geometry.js';
import { cuePose } from '../core/cue.js';
import { createDiagram, textWidth } from '../view/diagram.js';

const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const css = parseCss(read('../style.css')), html = read('../index.html');
const cardInMaths = html.indexOf('id="strikeCard"') > html.indexOf('id="maths"');

// a stand-in element for styleOf: tag, id, classes and a parent chain
function el(sel, parent = null) {
  const id = (sel.match(/#([\w-]+)/) || [])[1] || '', cls = [...sel.matchAll(/\.([\w-]+)/g)].map(m => m[1]), tag = (sel.match(/^[a-z]+/) || ['div'])[0];
  const has = s => s.startsWith('#') ? s.slice(1) === id : s.startsWith('.') ? cls.includes(s.slice(1)) : s === tag;
  return { id, tagName: tag.toUpperCase(), parentElement: parent, matches: q => q.split(',').some(one => {
    const chain = one.trim().split(/\s*>\s*|\s+/);
    const fits = (e, c) => (c.match(/[#.]?[\w-]+/g) || ['?']).every(p => e.has(p)) && !/[\[:]/.test(c);
    const me = { has };
    if (!fits(me, chain.pop())) return false;
    let p = parent;
    while (chain.length) { const c = chain.pop(); while (p && !fits(p, c)) p = p.parentElement; if (!p) return false; p = p.parentElement; }
    return true;
  }), has };
}
function styles(vp, body) {
  const root = el('html'), b = el('body' + body, root), app = el('div#app', b), views = el('main#views', app), maths = el('section#maths', app);
  const pane = el('section#pane2d.pane', views);
  const st = e => styleOf(e, css, vp);
  return { banner: st(el('div#banner.banner', views)), card: st(el('div#strikeCard.snp-card', cardInMaths ? maths : views)), legend: st(el('div.mlegend', pane)), canvas: st(el('canvas', pane)), pane: st(pane), views: st(views), root: st(el('html', null)) };
}

const hit = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
const T = buildTable();
const BANNER = 'You have the table. Tap a ball, then a pocket, or drag to aim. Set the tip and the speed, then shoot.';
const ONLINE = 'Waiting for the shot of Player 2. The game waits; you can close the page. Offline: connecting.';

// the boxes of one page state; returns { boxes, panes }
function page({ w, h, coarse }, { state, panel, maths = true }) {
  const phone = w <= 768 || (h <= 500 && coarse), land = h <= 500 && w > h && coarse;
  const planning = state === 'plan', closed = phone || !panel;
  const vp = { w, h, coarse };
  const S = styles(vp, (planning ? '.planning' : '') + (closed ? '.panel-closed' : '') + (maths ? '' : '.no-maths'));
  const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
  const rootVars = styleOf(el('html'), parseCss(':root{}'), vp) && null;
  const all = read('../style.css');
  const cssVar = (name, dflt) => { const m = [...all.matchAll(new RegExp(name + ':\\s*(\\d+)px', 'g'))]; if (!m.length) return dflt; return +(coarse && m.length > 1 ? m[1][1] : m[0][1]); };
  const cap = cssVar('--cap-h', 0), banH = cssVar('--ban-h', 0);
  const bannerFloat = /absolute|fixed/.test(S.banner.position || '');
  const msg = state === 'online' ? ONLINE : BANNER;
  const boxes = [], panes = {};
  const add = (name, x, y, ww, hh, in_) => boxes.push({ name, x, y, w: ww, h: hh, in: in_ });
  const bannerBox = (maxW) => {
    const btn = planning && !phone ? 170 : 0, fs = phone ? 11.5 : 12.5;
    const tw = textWidth(msg, fs), bw = Math.min(maxW, tw + btn + 24);
    return { w: bw, h: Math.max(planning && !phone ? 42 : 0, Math.ceil(tw / Math.max(60, bw - btn - 24)) * fs * 1.45 + 14) };
  };
  const cardW = 276, cardH = 150;
  const chips = (coarse ? 56 : 44) * 6, chipH = coarse ? 48 : 32;
  const paneParts = (key, px, py, pw, ph) => {
    const ch = ph - cap;
    panes[key] = { x: px, y: py, w: pw, h: ph, cw: pw, ch };
    add(key + ':canvas', px, py, pw, ch, key);
    if (key === 'pane2d') {
      const D = createDiagram(T);
      D.layout(pw, ch, ch > pw * 1.15, 10, 0, 0, { min: 92, max: 250 });
      const xs = [D.X(-D.outer.x, -D.outer.y), D.X(D.outer.x, D.outer.y)], ys = [D.Y(-D.outer.x, -D.outer.y), D.Y(D.outer.x, D.outer.y)];
      add('table', px + Math.min(...xs), py + Math.min(...ys), Math.abs(xs[1] - xs[0]), Math.abs(ys[1] - ys[0]), key);
      if (D.inset) add('inset', px + D.inset.x, py + D.inset.y, D.inset.size, D.inset.size, key);
      if (cap) {
        add('ptag2d', px + 8, py + ph - cap + (cap - 16) / 2, 88, 16, key);
        add('legend', px + 104, py + ph - cap + (cap - chipH) / 2, Math.min(chips, pw - 110), chipH, key);
      } else {
        add('ptag2d', px + 10, py + 8, 88, 16, key);
        const lw = Math.min(chips, pw - 12);
        add('legend', px + 6, py + ph - 6 - chipH, lw, chipH, key);
      }
    } else {
      add('ptag3d', px + 10, cap ? py + ph - cap + (cap - 16) / 2 : py + 8, 70, 16, key);
      add('hdButton', px + pw - 52, cap ? py + ph - cap + (cap - 44) / 2 : py + ph - 52, 44, cap ? Math.min(44, cap) : 44, key);
    }
  };
  if (!phone) {
    const left = panel ? 300 : 0, x0 = left + 10, W = w - left - 20, top = 44, topH = (w < 1100 && /--top-h:\s*58px/.test(all.split('PHONE')[0].split('NARROW')[1] || '') ) ? 58 : 44;
    const vh = /32vh/.test(all) ? 0.32 : num((all.match(/minmax\(150px,(\d+)vh\)/) || [])[1], 32) / 100;
    const mh = maths ? Math.max(150, h * vh) : (planning && cardInMaths ? 150 : 0);
    const y0 = top + 8 + topH + 6, viewsH = h - y0 - 6 - mh - 6 - 52;
    const paneH = viewsH - (bannerFloat ? 0 : banH + 6), pw = (W - 8) / 2;
    if (!closed) add('panel', 0, top, 300, h - top, 'chrome'); else add('gear', 12, 56, 40, 40, 'chrome');
    add('header', x0 + (closed ? 48 : 0), top + 8, W - (closed ? 48 : 0), topH, 'app');
    paneParts('pane2d', x0, y0, pw, paneH); paneParts('pane3d', x0 + pw + 8, y0, pw, paneH);
    const b = bannerBox(Math.min(bannerFloat ? 0.92 * W : W, bannerFloat ? 640 : W));
    add('banner', x0 + (W - b.w) / 2, bannerFloat ? (planning ? y0 + 10 : y0 + viewsH - 10 - b.h) : y0 + paneH + 6, b.w, bannerFloat ? b.h : banH, 'views');
    const my = y0 + viewsH + 6;
    if (cardInMaths) {
      const mw = planning ? W - cardW - 8 : W;
      if (maths) add('steps+readout', x0, my, mw, mh, 'maths');
      if (planning) add('strikeCard', x0 + W - cardW, my, cardW, Math.min(cardH, mh), 'maths');
    } else {
      if (maths) add('steps+readout', x0, my, W, mh, 'maths');
      if (planning) add('strikeCard', x0 + W - 10 - cardW, y0 + viewsH - 10 - cardH, cardW, cardH, 'views');
    }
    add('bar', x0, h - 52, W, 52, 'app');
  } else if (land) {
    const top = 44, y0 = top + 6 + 58 + 6, availH = h - y0 - 64 - 16;
    const side = planning && cardInMaths ? cardW + 6 : 0, W = w - 16 - side, pw = (W - 6) / 2;
    const paneH = availH - (bannerFloat ? 0 : banH + 6);
    add('header', 8, top + 6, w - 16, 58, 'app');
    paneParts('pane2d', 8, y0, pw, paneH); paneParts('pane3d', 8 + pw + 6, y0, pw, paneH);
    const b = bannerBox(0.92 * W);
    add('banner', 8 + (W - b.w) / 2, bannerFloat ? h - 72 - b.h : y0 + paneH + 6, b.w, bannerFloat ? b.h : banH, 'views');
    if (planning) { if (side) add('strikeCard', w - 8 - cardW, y0, cardW, Math.min(cardH, availH), 'maths'); else add('strikeCard', 6, h - 64 - 56 - cardH, w - 12, cardH, 'fixed'); }
    add('dock', 0, h - 64, Math.min(460, 0.58 * w), 64, 'chrome');
  } else {
    let y = 44 + 6;
    const W = w - 16, flow = (name, hh, in_) => { add(name, 8, y, W, hh, in_); y += hh + 6; };
    flow('header', 58, 'app');
    if (!bannerFloat) flow('banner', banH, 'app');
    const ph = (w - 16) * 0.56 + 110;
    paneParts('pane2d', 8, y, W, ph); y += ph + 6;
    if (planning && cardInMaths) flow('strikeCard', cardH, 'maths');
    if (maths) flow('steps', 200, 'maths');
    paneParts('pane3d', 8, y, W, Math.min(0.72 * h, 560));
    if (bannerFloat) { const b = bannerBox(0.92 * w); add('banner', (w - b.w) / 2, h - 72 - b.h, b.w, b.h, 'fixed'); }
    if (planning && !cardInMaths) add('strikeCard', 6, h - 64 - 56 - cardH, w - 12, cardH, 'fixed');
    add('dock', 0, h - 64, w, 64, 'chrome');
  }
  return { boxes, phone };
}

const pairs = (p, h) => {
  const out = [];
  // on a phone the column scrolls: only what shows above the dock can meet
  const vis = p.boxes.map(b => (p.phone && b.name !== 'dock' && b.in !== 'fixed' ? { ...b, h: Math.max(0, Math.min(b.y + b.h, h - 64) - b.y) } : b)).filter(b => b.w > 0 && b.h > 0);
  for (let i = 0; i < vis.length; i++) for (let j = 0; j < i; j++) {
    const a = vis[i], b = vis[j], n = [a.name, b.name];
    if (n.some(s => s.endsWith(':canvas'))) continue;   // the canvas is judged by its table and inset
    if (hit(a, b)) out.push(n.sort().join(' x '));
  }
  // a box that runs out of its pane counts too
  for (const b of vis) if (b.name === 'inset' || b.name === 'table') { const c = vis.find(q => q.name === b.in + ':canvas'); if (c && (b.x < c.x - 0.5 || b.y < c.y - 0.5 || b.x + b.w > c.x + c.w + 0.5 || b.y + b.h > c.y + c.h + 0.5) && !p.phone) out.push(b.name + ' outside canvas'); }
  return out;
};

const VPS = [[1440, 900], [1280, 720], [1024, 768], [820, 1180], [390, 844, true], [844, 390, true]];
const STATES = ['think', 'aim', 'roll', 'plan', 'online'];
let total = 0, cases = 0;
const where = new Map();
for (const [w, h, coarse = false] of VPS) for (const state of STATES) for (const panel of [true, false]) for (const maths of [true, false]) {
  const p = page({ w, h, coarse }, { state, panel, maths });
  cases++;
  for (const k of pairs(p, h)) { total++; const e = where.get(k) || new Set(); e.add(`${w}x${h}/${state}`); where.set(k, e); }
}
for (const [k, v] of [...where].sort()) console.log(`  overlap  ${k}: ${v.size} viewport/state, e.g. ${[...v].slice(0, process.env.LIST ? 99 : 3).join(' ')}`);
ok(total === 0, 'boxes: no two overlays share pixels', `${total} intersecting pairs in ${cases} cases`);

// ── canvas texts, seed 14177 ────────────────────────────────────────────────
function tracker() {
  const texts = [], stack = [];
  let m = [1, 0, 0, 1, 0, 0], st = { font: '10px x', textAlign: 'start', textBaseline: 'alphabetic', globalAlpha: 1 };
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const fns = {
    save: () => stack.push([m, { ...st }]), restore: () => { const s = stack.pop(); if (s) [m, st] = s; },
    translate: (x, y) => { m = mul(m, [1, 0, 0, 1, x, y]); }, scale: (x, y) => { m = mul(m, [x, 0, 0, y, 0, 0]); },
    transform: (...a) => { m = mul(m, a); }, setTransform: (...a) => { m = a; },
    createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }),
    fillText: (s, x, y) => {
      if (/bold/.test(st.font)) return;   // the ball numbers
      const px = parseFloat(st.font.match(/([\d.]+)px/)[1]), k = Math.hypot(m[0], m[1]), W = textWidth(String(s), px) * k, H = px * 1.1 * k;
      const X = m[0] * x + m[2] * y + m[4], Y = m[1] * x + m[3] * y + m[5];
      texts.push({ s: String(s), x: X - (st.textAlign === 'center' ? W / 2 : 0), y: Y - (st.textBaseline === 'middle' ? H / 2 : H * 0.8), w: W, h: H });
    },
  };
  return { texts, ctx: new Proxy({}, { get: (_, p) => (p in fns ? fns[p] : p in st ? st[p] : () => {}), set: (_, p, v) => { st[p] = v; return true; } }) };
}
{
  const G = newGame({ type: '8', seed: 14177, T }), S = G.S;
  const balls = []; for (let n = 0; n < 16; n++) if (S.on[n]) balls.push({ n, x: S.x[n], y: S.y[n] });
  const scenes = [];
  // two shots into the rack, so the scene has open balls and candidate lines
  for (let turn = 0; turn < 3; turn++) {
    let pl; const it = think(G, { skill: 'perfect', flair: 0.4 });
    let cands = [], s; while (!(s = it.next()).done) if (s.value && s.value.candidates) cands = s.value.candidates;
    pl = s.value;
    const now = []; for (let n = 0; n < 16; n++) if (S.on[n]) now.push({ n, x: S.x[n], y: S.y[n] });
    const geo = pl.chosen || (pl.n > 0 && pl.pocket >= 0 ? shotGeometry(S, T, pl.n, T.pockets[pl.pocket]) : null);
    const pred = predict(S, pl), ct = contactOf(pred), steps = mathsOf(T, S, pl, pred, geo);
    const items = steps.flatMap(st => (st.draw || []).map(it => ({ it, p: 1, alpha: 1 })));
    const lens = ct ? { x: ct.cx, y: ct.cy, alpha: 1, balls: [{ n: 0, x: ct.cx, y: ct.cy, ghost: true, tag: 'observed' }, { n: 0, x: ct.cx + 0.001, y: ct.cy, aimed: true }, { n: ct.o, x: ct.ox, y: ct.oy }] } : null;
    const cue = { x: S.x[0], y: S.y[0], phi: pl.phi, back: 0.05 }; cue.pose = cuePose(T, S, { ...cue, a: pl.a, b: pl.b });
    scenes.push({ name: `turn ${turn} think`, balls: now, items: [], cands: cands.slice(0, 4).map((c, j) => ({ ...c, alpha: 0.8, best: !j, text: j ? '' : `${Math.round(c.chance * 100)} %` })) });
    scenes.push({ name: `turn ${turn} aim`, balls: now, items, lens, cue, paths: Object.entries(pred.paths || {}).filter(([, p]) => p && p.length > 6).map(([n, p]) => ({ n: +n, pts: p, alpha: 0.8 })) });
    const { strike, beginShot, simulate, settle } = await import('../core/physics.js');
    const { judge, apply } = await import('../core/rules.js');
    if (pl.place) { S.x[0] = pl.place.x; S.y[0] = pl.place.y; S.on[0] = 1; }
    beginShot(S, { log: true }); strike(S, 0, pl); simulate(S, { maxT: 60 }); settle(S); apply(G, judge(G, { ball: pl.n, pocket: pl.pocket }));
  }
  let n = 0, tt = 0, tb = 0, out = 0; const bad = [];
  for (const [w, h, coarse = false] of VPS) for (const sc of scenes) {
    const pane = page({ w, h, coarse }, { state: 'aim', panel: true }).boxes.find(b => b.name === 'pane2d:canvas');
    const dpr = coarse ? 2 : 1, D = createDiagram(T), rot = pane.h > pane.w * 1.15;
    D.layout(pane.w * dpr, pane.h * dpr, rot, 10 * dpr, 0, 0, { min: 92 * dpr, max: 250 * dpr });
    const tr = tracker();
    D.draw(tr.ctx, { dpr, style: 'felt', live: [], trails: [], paths: [], cands: null, ...sc });
    const I = D.inset, R = T.R * D.s;
    const tx = tr.texts;
    n += tx.length;
    for (let i = 0; i < tx.length; i++) {
      const a = tx[i], inZoom = I && a.x + a.w / 2 > I.x && a.x + a.w / 2 < I.x + I.size && a.y + a.h / 2 > I.y && a.y + a.h / 2 < I.y + I.size;
      for (let j = 0; j < i; j++) if (hit(a, tx[j])) { tt++; bad.push(`${w}x${h} ${sc.name}: "${a.s}" x "${tx[j].s}"`); }
      if (!inZoom) for (const b of sc.balls) { const X = D.X(b.x, b.y), Y = D.Y(b.x, b.y); if (Math.hypot(X - Math.max(a.x, Math.min(X, a.x + a.w)), Y - Math.max(a.y, Math.min(Y, a.y + a.h))) < R - 1) { tb++; bad.push(`${w}x${h} ${sc.name}: "${a.s}" on ball ${b.n}`); break; } }
      if (a.x < -1 || a.x + a.w > D.w + 1 || (inZoom && (a.x < I.x - 1 || a.x + a.w > I.x + I.size + 1))) { out++; bad.push(`${w}x${h} ${sc.name}: "${a.s}" leaves its box`); }
    }
  }
  for (const b of bad.slice(0, process.env.LIST ? 999 : 6)) console.log('  text     ' + b);
  ok(tt + tb + out === 0, 'canvas texts (seed 14177): no text meets a text or a ball, or leaves its box', `${tt} text-text, ${tb} text-ball, ${out} out of box, of ${n} texts in ${scenes.length * VPS.length} frames`);
}
done();
