// ============================================================================
//  PINBALL TESTS  ·  node stella-nova/pages/pinball/tests.mjs
// ----------------------------------------------------------------------------
//  random scenes  200 seeds (with the guard) x 900 frames: finite, every
//                 ball in the table (closed tables)
//  look           a random scene keeps theme, style, palette and colours
//  bumper         upstream rule: after a hit the normal speed equals the push
//  flipper        a ball resting on a raised flipper goes up when it flips
//  autopilot      with an open drain, the autopilot loses fewer balls than
//                 still flippers over 60 s, and it scores
//  renderer       every layout and both styles on a recording 2D context:
//                 finite calls, no gradient and no new canvas per frame
//  guard, hash, saver plan, page boot with saver cuts (sim kit DOM stub)
// ============================================================================
import * as SM from './sim.js';
import * as K from '../../widgets/sim-kit/core.js';
import { createRenderer } from './render.js';
import { installDom, fakeCtx } from '../../widgets/sim-kit/test/stubs.mjs';

let pass = 0, fail = 0;
const ok = (c, name, info = '') => { if (c) pass++; else fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); };
const SCHEMA = SM.makeSchema(false);
const sceneOf = (seed, over = {}) => Object.assign(K.randomize(SCHEMA, seed, K.defaults(SCHEMA), { guard: SM.guard }).state, over);
const make = (st, seed) => { const S = SM.createSim(); SM.buildScene(S, st, SM.sceneRng(seed)); return S; };

{
  const bad = []; let balls = 0;
  for (let s = 1; s <= 200; s++) { const st = sceneOf(s * 37, { drain: false }); const S = make(st, s); for (let f = 0; f < 900; f++) SM.step(S, 1 / 60); const h = SM.health(S); balls += S.balls.length; if (h.bad || h.out) bad.push(`seed ${s} ${st.layout}: bad ${h.bad} out ${h.out}`); }
  ok(!bad.length, 'random scenes: 200 seeds x 900 frames, finite, every ball in the table', bad.length ? bad.slice(0, 3).join('; ') : `${balls} balls`);
}
{
  const LOOK = ['theme', 'style', 'palette', 'colorBy', 'cmap'], D = K.defaults(SCHEMA), moved = new Set(); let layouts = new Set();
  for (let s = 1; s <= 200; s++) { const st = sceneOf(s); layouts.add(st.layout); for (const k of LOOK) if (st[k] !== D[k]) moved.add(k); }
  ok(!moved.size && D.theme === 'night' && layouts.size === 5, 'look: 200 random scenes keep the default theme, style and palette', moved.size ? 'changed: ' + [...moved].join(' ') : `theme ${D.theme}, style ${D.style}, ${layouts.size} layouts drawn`);
}
{
  const st = Object.assign(K.defaults(SCHEMA), { layout: 'upstream', balls: 1, auto: false, push: 2, g: 3, sub: 4 });
  const S = make(st, 1), o = S.obstacles[0], b = S.balls[0];
  b.x = o.x; b.y = o.y + o.r + b.r + 0.05; b.vx = 0; b.vy = -1.5;
  let after = null;
  for (let f = 0; f < 60 && !after; f++) { SM.step(S, 1 / 60); if (o.hit) { const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy); after = (b.vx * dx + b.vy * dy) / d; } }
  ok(after !== null && Math.abs(after - 2) < 0.15, 'bumper: after a hit the normal speed is the push velocity', `normal speed ${after && after.toFixed(3)} m/s (push 2)`);
}
{
  const st = Object.assign(K.defaults(SCHEMA), { layout: 'upstream', balls: 1, auto: false, g: 3, flipW: 10, sub: 4 });
  const S = make(st, 1), f = S.flippers[0], b = S.balls[0];
  const [tx, ty] = SM.flipperTip(f);
  b.x = f.x + 0.6 * (tx - f.x); b.y = f.y + 0.6 * (ty - f.y) + f.r + b.r + 0.002; b.vx = 0; b.vy = 0;
  for (let k = 0; k < 10; k++) SM.step(S, 1 / 60);
  S.keys[0] = true; S.manualT = 4;
  let top = b.y; for (let k = 0; k < 40; k++) { SM.step(S, 1 / 60); top = Math.max(top, b.y); }
  ok(top > f.y + 0.4, 'flipper: a ball on the flipper goes up the table when it flips', `rose to ${top.toFixed(2)} m (pivot ${f.y} m)`);
}
{
  const lostOf = auto => { let lost = 0, score = 0; for (let s = 1; s <= 6; s++) { const S = make(Object.assign(K.defaults(SCHEMA), { layout: 'upstream', balls: 2, auto, drain: true, sub: 4 }), s); for (let f = 0; f < 3600; f++) SM.step(S, 1 / 60); lost += S.lost; score += S.score; } return [lost, score]; };
  const [la, sa] = lostOf(true), [ln] = lostOf(false);
  ok(la < ln && sa > 0, 'autopilot: with an open drain it loses fewer balls than still flippers, and scores', `lost ${la} vs ${ln} in 6 x 60 s, score ${sa}`);
}
{
  let bad = 0; for (let s = 1; s <= 300; s++) { const st = sceneOf(s); if ((st.push > 2.8 && st.g < 2.6) || (st.balls > 5 && st.layout === 'pachinko')) bad++; }
  ok(bad === 0, 'guard: no strong push in a flat table; pachinko keeps five balls at most');
  let hb = 0; for (let s = 1; s <= 200; s++) { const st = sceneOf(s); const d = K.decodeHash(SCHEMA, K.encodeHash(SCHEMA, st, s)); if (d.seed !== s || JSON.stringify(d.state) !== JSON.stringify(st)) hb++; }
  ok(hb === 0, 'hash: 200 random scenes round-trip through the share link', `${hb} bad`);
  const plan = K.planShots(Array.from({ length: 6 }, (_, i) => ({ key: 's' + i })), 5, 200);
  ok(plan.every((p, i) => !i || p.key !== plan[i - 1].key) && plan.every(p => p.sec >= 6 && p.sec <= 12), 'saver plan: 6 shots, no repeats, 6-12 s cuts');
}
{
  let grads = 0, canvases = 0;
  const counting = (w, h) => { const c = fakeCtx(w, h); for (const k of ['createLinearGradient', 'createRadialGradient']) { const f = c[k]; c[k] = (...a) => { grads++; return f(...a); }; } return c; };
  const ctxs = [], R = createRenderer({ canvas: (w, h) => { canvases++; const ctx = counting(w, h); ctxs.push(ctx); return { width: w, height: h, getContext: () => ctx }; } });
  const lut = new Uint8Array(768).fill(128), rows = [];
  let worstG = 0, worstC = 0, bad = 0, err = '';
  for (const layout of ['upstream', 'random', 'triangle', 'pachinko', 'ring']) for (const style of ['table', 'flat']) for (const drain of [false, true]) {
    const st = Object.assign(K.defaults(SCHEMA), { layout, style, drain, balls: 6, sub: 4, colorBy: drain ? 'speed' : 'palette' });
    const S = make(st, 5), main = counting(1280, 800), v = { s: 420, X: x => 430 + x * 420, Y: y => 760 - y * 420 };
    const F = { S, v, st, dpr: 1, w: 1280, h: 800, lut: st.colorBy === 'speed' ? lut : null, veil: 0.5 };
    try {
      let hits = 0;
      R.draw(main, F);
      // warm up: every flat speed step draws its sprite once
      if (F.lut && style === 'flat') for (let k = 0; k < 8; k++) { for (const b of S.balls) { b.vx = (k + 0.5) / 1.6; b.vy = 0; } R.draw(main, F); }
      const g0 = grads, c0 = canvases;
      for (let f = 0; f < 240; f++) { SM.step(S, 1 / 60); F.veil = 0; if (S.obstacles.some(o => o.hit)) hits++; R.draw(main, F); }
      worstG = Math.max(worstG, grads - g0); worstC = Math.max(worstC, canvases - c0); rows.push(hits);
    } catch (e) { err = `${layout} ${style} drain ${drain}: ${e.message}`; }
    bad += main.bad;
  }
  bad += ctxs.reduce((n, c) => n + c.bad, 0);
  ok(!err && !bad && rows.length === 20, 'renderer: 5 layouts x 2 styles x drain draw with finite calls', err || `${rows.length} scenes, ${bad} bad numbers, ${rows.reduce((a, b) => a + b, 0)} lit frames`);
  ok(worstG === 0 && worstC === 0, 'renderer: no gradient and no canvas per frame after the first', `most in 240 frames: ${worstG} gradients, ${worstC} canvases`);
  const b0 = R.stats.builds, st = K.defaults(SCHEMA), S = make(st, 2), ctx = counting(1280, 800);
  const F = { S, st, dpr: 1, w: 1280, h: 800, lut: null, veil: 0, v: null };
  for (let f = 0; f < 100; f++) { const s = 420 * (1 + 0.001 * f); F.v = { s, X: x => f + x * s, Y: y => 760 - y * s }; R.draw(ctx, F); }
  ok(R.stats.builds - b0 === 1, 'renderer: a camera pan and a small zoom use the same static layer', `${R.stats.builds - b0} build in 100 moving frames`);
}
{
  installDom({ w: 1280, h: 800 });
  globalThis.TMP = { page() {}, creditLines: () => ['Pinball by Matthias Müller'] };
  const view = document.createElement('canvas'); view.id = 'view'; view.width = 1280; view.height = 800; document.body.appendChild(view);
  view.getContext = () => view._c || (view._c = fakeCtx(1280, 800));
  await import('./main.js');
  const C = window.__pin;
  runRaf(30);
  ok(C.kit.playing && C.S.balls.length > 0 && C.S.t > 0.3, 'page: boots, builds a random table and autoplays', `${C.S.balls.length} balls, ${C.kit.state.layout}, seed ${C.kit.seed}`);
  const seed0 = C.kit.seed; C.kit.newScene(); runRaf(2);
  ok(C.kit.seed !== seed0 && C.S.t < 0.1, 'page: a new scene rebuilds the table');
  ok(view._c.bad === 0 && view._c.calls > 100, 'page: finite canvas calls while running', `${view._c.calls} calls`);
  const labels = [];
  await window.snSaver.enter({ seed: 9, label: L => labels.push(L) });
  for (let k = 0; k < 12; k++) { window.snSaver.cut(); runRaf(10); }
  const hist = window.snSaver.debug().hist; let rep = 0; for (let i = 1; i < hist.length; i++) if (hist[i].shot === hist[i - 1].shot) rep++;
  ok(hist.length === 13 && rep === 0 && !SM.health(C.S).bad && labels.every(L => L.tex && !('code' in L)), 'page saver: 13 cuts, no repeats, finite sim, TeX plates, no code', hist.map(x => x.shot).join(' '));
  window.snSaver.exit();
  ok(!document.documentElement.classList.contains('sk-saver') && view._c.bad === 0, 'page saver: exit restores the page');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
