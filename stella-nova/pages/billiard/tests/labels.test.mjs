// ============================================================================
//  POOL PHYSICS  ·  tests/labels.test.mjs — the maths labels do not collide
// ----------------------------------------------------------------------------
//  The user: "too much of the latex things and math descriptions overlap and
//  it's difficult to read which angles are defined by which vectors".
//  pure layout .... layoutLabels() (view/diagram.js) on made-up numbers: two
//                   labels with one anchor part; a label leaves a vector and a
//                   ball; a label with no room is dropped, never stacked
//  geometries ..... real shots (straight, thin cut, bank, kick, combination)
//                   drawn by the diagram on a recording context, on a phone
//                   and a desktop layout, with no quantity in focus and with
//                   each in turn: no label box meets another label, a
//                   vector, an arc, a ball or the inset; every vector tip has
//                   its label; labels stay inside the view
//  angle colours .. each angle symbol has the colour of the vector it is
//                   measured from; both rays' vectors give the two halves
//                   of the arc, and a one-colour pair gives one colour
// ============================================================================
import { ok, done } from './util.mjs';
import { newGame } from '../core/rules.js';
import { autoTurn, plan } from '../core/ai.js';
import { predict, mathsOf, contactOf } from '../core/shot.js';
import { shotGeometry } from '../core/geometry.js';
import { createDiagram, layoutLabels, pairColours, FOCUS, labelKey, MC } from '../view/diagram.js';
import { fake2d } from './harness.mjs';

// ── the pure function ────────────────────────────────────────────────────────
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
{
  const B = { x: 0, y: 0, w: 300, h: 200 };
  const two = layoutLabels([{ id: 'a', w: 40, h: 16, ax: 150, ay: 100, dx: 1, dy: 0 }, { id: 'b', w: 40, h: 16, ax: 150, ay: 100, dx: 1, dy: 0 }], {}, B);
  ok(two.every(r => r.placed) && !hit(two[0], two[1]), 'pure: two labels with one anchor are placed apart', JSON.stringify(two.map(r => [r.x | 0, r.y | 0])));
  const obs = { segs: [{ x0: 150, y0: 100, x1: 260, y1: 100 }], circles: [{ x: 200, y: 80, r: 14 }] };
  const [r] = layoutLabels([{ id: 'v', w: 20, h: 16, ax: 260, ay: 100, dx: 1, dy: 0 }], obs, B);
  const onSeg = (() => { for (let t = 0; t <= 1; t += 0.01) { const x = 150 + 110 * t, y = 100; if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return true; } return false; })();
  ok(r.placed && !onSeg && r.x >= 0 && r.x + r.w <= 300, 'pure: a tip label clears its own vector and stays in bounds', `box ${r.x.toFixed(0)},${r.y.toFixed(0)}`);
  const jam = layoutLabels([{ id: 'x', w: 80, h: 30, ax: 20, ay: 20, dx: 1, dy: 0 }], {}, { x: 0, y: 0, w: 50, h: 40 });
  ok(!jam[0].placed, 'pure: a label that fits nowhere is dropped, not stacked', JSON.stringify(jam[0].placed));
  const far = layoutLabels([{ id: 'f', w: 30, h: 14, ax: 50, ay: 50, dx: 1, dy: 0 }], { rects: [{ x: 10, y: 10, w: 100, h: 80 }] }, B);
  ok(far[0].placed && far[0].leader && Math.hypot(far[0].leader.x1 - 50, far[0].leader.y1 - 50) > 3, 'pure: a label pushed far from its anchor gets a leader line', JSON.stringify(far[0].leader));
}

// ── real shots ───────────────────────────────────────────────────────────────
const shots = { straight: null, thin: null, bank: null, kick: null, combo: null };
for (let seed = 1; seed <= 30; seed++) {
  const G = newGame({ seed: seed * 7 });
  for (let k = 0; k < 6 && G.phase !== 'over'; k++) {
    const pl = plan(G, { flair: 0.5 });
    if (!pl.place) {
      const geo = pl.chosen || (pl.n > 0 && pl.pocket >= 0 ? shotGeometry(G.S, G.T, pl.n, G.T.pockets[pl.pocket]) : null);
      const pred = predict(G.S, pl), ct = contactOf(pred), th = ct ? ct.theta * 180 / Math.PI : -1;
      const rec = () => ({ G, S: G.S, pl, pred, ct, steps: mathsOf(G.T, G.S, pl, pred, geo), th });
      if (pl.kind === 'pot' && ct && th < 6 && !shots.straight) shots.straight = rec();
      else if (pl.kind === 'pot' && ct && th > 62 && !shots.thin) shots.thin = rec();
      else if (pl.kind === 'bank' && !shots.bank) shots.bank = rec();
      else if (pl.kind === 'kickpot' && !shots.kick) shots.kick = rec();
      else if (pl.kind === 'combo' && !shots.combo) shots.combo = rec();
    }
    autoTurn(G, { flair: 0.5 });
  }
}
ok(Object.values(shots).every(Boolean), 'geometries: a straight, a thin cut, a bank, a kick and a combination were found', Object.entries(shots).map(([k, v]) => `${k}${v ? ' ' + (v.th | 0) + '°' : ' none'}`).join(', '));

const layouts = [{ name: 'phone', w: 360, h: 440, rot: true, dpr: 2 }, { name: 'desktop', w: 900, h: 520, rot: false, dpr: 1 }];
const vecLike = it => it.kind === 'line' || it.kind === 'arrow';
let boxes = 0, pairs = 0, hidden = 0, vecLabels = 0, vecMissing = 0, angleCount = 0, bad = [];
let colourOk = 0, colourBad = [];
const sampleSeg = (s, f) => { const n = Math.max(2, Math.ceil(Math.hypot(s.x1 - s.x0, s.y1 - s.y0))); for (let i = 0; i <= n; i++) { const t = i / n; if (f(s.x0 + (s.x1 - s.x0) * t, s.y0 + (s.y1 - s.y0) * t)) return true; } return false; };
const inBox = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

function audit(name, c, bounds, balls, lens) {
  if (!c) return;
  const L = c.labels, R = c.result;
  for (let i = 0; i < L.length; i++) {
    const r = R[i];
    if (L[i].vec && !r.off) { vecLabels++; if (!r.placed) { vecMissing++; bad.push(`${name}: vector label "${L[i].text}" not placed`); } }
    if (!r.placed) { if (!r.off) hidden++; continue; }
    boxes++;
    if (r.x < bounds.x - 0.01 || r.y < bounds.y - 0.01 || r.x + r.w > bounds.x + bounds.w + 0.01 || r.y + r.h > bounds.y + bounds.h + 0.01) bad.push(`${name}: "${L[i].text}" outside the view`);
    for (let j = 0; j < i; j++) if (R[j].placed) { pairs++; if (hit(r, R[j])) bad.push(`${name}: "${L[i].text}" overlaps "${L[j].text}"`); }
    for (const s of c.segs) if (sampleSeg(s, (x, y) => inBox(r, x, y))) { bad.push(`${name}: "${L[i].text}" on a line/arc`); break; }
    for (const b of c.circles) if (b.r > 0 && (() => { const nx = Math.max(r.x, Math.min(b.x, r.x + r.w)), ny = Math.max(r.y, Math.min(b.y, r.y + r.h)); return Math.hypot(b.x - nx, b.y - ny) < b.r - 0.5; })()) { bad.push(`${name}: "${L[i].text}" on a ball`); break; }
    for (const q of c.rects) if (hit(r, q)) { bad.push(`${name}: "${L[i].text}" on the inset`); break; }
  }
}

for (const [sname, sh] of Object.entries(shots)) {
  if (!sh) continue;
  const T = sh.G.T, S = sh.S;
  const items = sh.steps.flatMap(st => (st.draw || []).map(it => ({ it, p: 1, alpha: 1 })));
  const balls = []; for (let n = 0; n < 16; n++) if (S.on[n]) balls.push({ n, x: S.x[n], y: S.y[n] });
  const keys = [null, ...new Set(items.map(x => labelKey(x.it)).filter(Boolean))];
  for (const lay of layouts) {
    const D = createDiagram(T);
    D.layout(lay.w * lay.dpr, lay.h * lay.dpr, lay.rot, 8 * lay.dpr);
    const lens = sh.ct ? { x: sh.ct.cx, y: sh.ct.cy, alpha: 1, balls: balls.map(b => ({ ...b })) } : null;
    const live = sh.ct ? [{ i: 0, x: sh.ct.cx, y: sh.ct.cy, vx: sh.ct.vc[0], vy: sh.ct.vc[1], ax: 0, ay: 0, frame: { nx: sh.ct.nx, ny: sh.ct.ny, tx: sh.ct.tx, ty: sh.ct.ty } }] : [];
    for (const key of keys) {
      FOCUS.key = key;
      const ctx = fake2d('t');
      D.draw(ctx, { dpr: lay.dpr, style: 'felt', balls, items, lens, live, trails: [], paths: [], cue: null });
      const nm = `${sname}/${lay.name}/${key || 'no focus'}`;
      audit(nm, D.lastMain, { x: 2 * lay.dpr, y: 2 * lay.dpr, w: D.w - 4 * lay.dpr, h: D.h - 4 * lay.dpr }, balls);
      audit(nm + '/zoom', D.lastLens, { x: D.inset.x + 2 * lay.dpr, y: D.inset.y + 14 * lay.dpr, w: D.inset.size - 4 * lay.dpr, h: D.inset.size - 28 * lay.dpr }, balls, true);
      if (key === null) for (const c of [D.lastMain, D.lastLens]) {
        if (!c) continue;
        for (const an of c.angles) {
          angleCount++;
          const it = an.item;
          // the vectors of the same step, found here by their own rule (same point, same direction)
          const rays = [it.a, it.b].map(ang => items.map(x => x.it).filter(v => vecLike(v) && v.m && (() => {
            const to = v.vec ? [v.from[0] + v.vec[0], v.from[1] + v.vec[1]] : v.to, dx = to[0] - v.from[0], dy = to[1] - v.from[1], l = Math.hypot(dx, dy) || 1;
            return Math.abs((dx * Math.cos(ang) + dy * Math.sin(ang)) / l) > 0.9998 && Math.abs((it.at[0] - v.from[0]) * dy / l - (it.at[1] - v.from[1]) * dx / l) < 0.01;
          })()).map(v => MC[v.m]));
          const cols = rays.flat(), live2 = it.ca != null;
          const good = (live2 || it.kind === 'stroke' || it.aim != null || cols.length === 0 || cols.includes(an.color)) && an.color === L_color(c, an) && [an.ca, an.cb].includes(an.color)
            && (rays[0].length === 0 || rays[0].includes(an.ca)) && (rays[1].length === 0 || rays[1].includes(an.cb));
          if (good) colourOk++; else colourBad.push(`${nm}: ${an.label} ${an.ca}/${an.cb}/${an.color} vs ${JSON.stringify(rays)}`);
        }
      }
    }
    FOCUS.key = null;
  }
}
function L_color(c, an) { return c.labels[an.id].color; }

ok(boxes > 100 && pairs > 500, 'geometries: a lot of label boxes were checked', `${boxes} boxes, ${pairs} label pairs, ${hidden} left to the legend`);
ok(bad.length === 0, 'geometries: no label overlaps another label, a vector, an arc, a ball or the inset, and all stay in view', bad.slice(0, 6).join(' | ') || `${boxes} boxes clean`);
ok(vecLabels > 40 && vecMissing === 0, 'geometries: every vector tip has its label', `${vecLabels} vector labels, ${vecMissing} missing`);
ok(angleCount > 10 && colourBad.length === 0, 'angles: every angle symbol has the colour of its vectors (arc halves = the two rays\' vectors)', colourBad.slice(0, 4).join(' | ') || `${colourOk} of ${angleCount} angles`);
{
  const same = pairColours({ kind: 'angle', at: [0, 0], a: 0, b: Math.PI / 2, m: 'm5' }, [
    { kind: 'arrow', from: [0, 0], vec: [1, 0], m: 'm1' }, { kind: 'arrow', from: [0, 0], vec: [0, 1], m: 'm1' }]);
  const two = pairColours({ kind: 'angle', at: [0, 0], a: 0, b: Math.PI / 2, m: 'm5' }, [
    { kind: 'line', from: [-1, 0], to: [2, 0], m: 'm3', dash: true }, { kind: 'arrow', from: [0, 0], vec: [0, 1], m: 'm2' }]);
  ok(same.ca === MC.m1 && same.cb === MC.m1 && same.color === MC.m1, 'angles: two vectors of one colour give that colour', JSON.stringify([same.ca, same.cb, same.color]));
  ok(two.ca === MC.m3 && two.cb === MC.m2 && two.color === MC.m2, 'angles: two colours give two arc halves and the symbol takes the true vector\'s colour', JSON.stringify([two.ca, two.cb, two.color]));
}
done();
