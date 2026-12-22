// ============================================================================
//  CANNONBALL 2D TESTS  ·  node stella-nova/pages/cannonball-2d/tests.mjs
// ----------------------------------------------------------------------------
//  random scenes  200 seeds of the page randomizer (with its guard) run
//                 900 frames each: no NaN, nothing leaves the box
//  grid           the collision grid finds every contact the all-pairs test
//                 finds, on seeded scenes
//  fluid          the air stays finite, projection lowers the divergence, a
//                 moving ball drags the air its way, still air slows a ball
//  upstream       one ball, e = 1, no drag: the energy error of the
//                 upstream step stays bounded (below 10 %, no growth)
//  muzzle         a shot starts at the muzzle and moves along the barrel
//  bounce         e < 1: each bounce apex is about e² of the last
//  guard          an arc never goes over the box when there is no ceiling
//  determinism    one seed, one scene, one result
//  hash           every control round-trips through the share link
//  theme          200 random scenes from the default state keep the dark
//                 theme
//  backdrop       the static layer is painted once while nothing changes
//  saver plan     shots, no back-to-back repeats, 6-12 s cuts
//  page           main.js boots under the DOM stub, autoplays, rebuilds on
//                 a new scene, and runs saver cuts with TeX and no code
// ============================================================================
import * as SM from './sim.js';
import { createFluid } from './fluid.js';
import { makeRenderer } from './render.js';
import * as K from '../../widgets/sim-kit/core.js';
import { installDom, fakeCtx } from '../../widgets/sim-kit/test/stubs.mjs';

let pass = 0, fail = 0;
const ok = (c, name, info = '') => { if (c) pass++; else fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); };
const SCHEMA = SM.makeSchema(false);
const sceneOf = (seed, over = {}) => Object.assign(K.randomize(SCHEMA, seed, K.defaults(SCHEMA), { guard: SM.guard }).state, over);
function run(st, seed, frames) { const S = SM.createSim(160); SM.buildScene(S, st, SM.sceneRng(seed)); for (let f = 0; f < frames; f++) SM.step(S, 1 / 60); return S; }

{
  const bad = []; let balls = 0;
  for (let s = 1; s <= 200; s++) { const st = sceneOf(s * 104729); const S = run(st, s, 900); const h = SM.health(S); balls += S.n; if (h.bad || h.out) bad.push(`seed ${s}: bad ${h.bad} out ${h.out}`); }
  ok(!bad.length, 'random scenes: 200 seeds x 900 frames, no NaN, nothing leaves the box', bad.length ? bad.slice(0, 3).join('; ') : `${balls} balls`);
}
{
  let total = 0, missed = 0, extra = 0;
  for (let s = 1; s <= 60; s++) {
    const rn = K.rng(s), S = SM.createSim(160); S.keep = 160; S.P = { e: 0.8 };
    const rad = 0.08 + 0.4 * rn();
    for (let i = 0; i < 160; i++) SM.addBall(S, SM.W * rn(), SM.H * (s % 3 ? rn() : 1.6 * rn()), 0, 0, rad * (0.3 + 1.2 * rn()));
    const hit = (i, j) => (S.x[i] - S.x[j]) ** 2 + (S.y[i] - S.y[j]) ** 2 < (S.r[i] + S.r[j]) ** 2;
    const brute = new Set(); for (let i = 0; i < S.n; i++) for (let j = i + 1; j < S.n; j++) if (hit(i, j)) brute.add(i + '-' + j);
    const grid = new Set(); let dup = 0; SM.forPairs(S, (_, i, j) => { if (hit(i, j)) { if (grid.has(i + '-' + j)) dup++; grid.add(i + '-' + j); } });
    total += brute.size; for (const k of brute) if (!grid.has(k)) missed++; extra += grid.size - [...grid].filter(k => brute.has(k)).length + dup;
  }
  ok(total > 500 && !missed && !extra, 'grid: the same contacts as the all-pairs test on 60 seeded scenes', `${total} contacts, ${missed} missed, ${extra} extra`);
}
{
  const F = createFluid(SM.W, SM.H, 96), rn = K.rng(5);
  for (let k = 0; k < F.N; k++) { F.u[k] = 8 * (rn() - 0.5); F.v[k] = 8 * (rn() - 0.5); }
  F.project(0); const d0 = F.divergence(); F.project(40); const d1 = F.divergence();
  ok(d1 < 0.1 * d0, 'fluid: projection lowers the divergence', `rms ${d0.toFixed(2)} -> ${d1.toFixed(3)} 1/s`);
}
{
  const bad = [];
  for (let s = 1; s <= 8; s++) {
    const st = sceneOf(s * 7919, { rate: 6, visc: s % 2 ? 0.2 : 0 }), S = SM.createSim(160); S.fluid = createFluid(SM.W, SM.H, 64);
    SM.buildScene(S, st, SM.sceneRng(s)); for (let f = 0; f < 400; f++) SM.step(S, 1 / 60);
    let mx = 0, nf = 0; for (const a of [S.fluid.u, S.fluid.v, S.fluid.d, S.fluid.heat]) for (const x of a) { if (!Number.isFinite(x)) nf++; else mx = Math.max(mx, Math.abs(x)); }
    const h = SM.health(S); if (nf || mx > 40 || h.bad || h.out) bad.push(`seed ${s}: nonfinite ${nf} max ${mx.toFixed(1)} bad ${h.bad} out ${h.out}`);
  }
  ok(!bad.length, 'fluid: 8 random scenes with coupling x 400 frames stay finite and bounded', bad.join('; '));
}
{
  const F = createFluid(SM.W, SM.H, 96), S = SM.createSim(4);
  S.keep = 4; S.P = { g: 0, stir: 0, buoy: 0 }; SM.addBall(S, 5, 5, 8, -3, 0.3);
  F.couple(S, 1 / 60); F.sample(5, 5);
  ok(F.su > 0.5 && F.sv < -0.1, 'fluid: a moving ball pushes the air its own way', `air (${F.su.toFixed(2)}, ${F.sv.toFixed(2)}) for ball (8, -3)`);
  F.reset(); S.P.stir = 1; S.vx[0] = 8; S.vy[0] = 0;
  F.couple(S, 1 / 60);
  ok(S.vx[0] < 8 && S.vx[0] > 7, 'fluid: still air slows a ball', `vx 8 -> ${S.vx[0].toFixed(3)}`);
}
{
  const st = Object.assign(K.defaults(SCHEMA), { rate: 0, e: 1, drag: 0, wind: 0, mu: 0, pegs: 'none', collide: false, sub: 1 });
  const S = SM.createSim(4); SM.buildScene(S, st, SM.sceneRng(1));
  SM.addBall(S, 3, 6, 0, 0, 0.2);
  const E = () => 0.5 * (S.vx[0] ** 2 + S.vy[0] ** 2) + st.g * S.y[0];
  const E0 = E(); let mx = 0, early = 0, late = 0;
  for (let f = 0; f < 3600; f++) { SM.step(S, 1 / 60); const d = Math.abs(E() - E0) / E0; mx = Math.max(mx, d); if (f < 600) early = Math.max(early, d); if (f >= 3000) late = Math.max(late, d); }
  ok(mx < 0.1 && late < early + 0.02, 'upstream: one ball with e = 1: the Euler step keeps the energy bounded, no growth over 60 s', `max ${(mx * 100).toFixed(2)} %, first 10 s ${(early * 100).toFixed(2)} %, last 10 s ${(late * 100).toFixed(2)} %`);
}
{
  const st = Object.assign(K.defaults(SCHEMA), { rate: 0, spread: 0, side: 'both', angle: 40 });
  const S = SM.createSim(8); SM.buildScene(S, st, SM.sceneRng(1)); SM.fire(S);
  const good = S.cannons.every((c, i) => { const [mx, my] = SM.muzzleAt(c); return Math.abs(S.x[i] - mx) < 1e-9 && Math.abs(S.y[i] - my) < 1e-9 && Math.abs(Math.atan2(S.vy[i], c.dir * S.vx[i]) - 40 * Math.PI / 180) < 1e-9 && c.recoil === 1; });
  ok(S.n === 2 && good, 'muzzle: both cannons fire from the muzzle along the barrel axis, then recoil');
}
{
  const st = Object.assign(K.defaults(SCHEMA), { rate: 0, e: 0.8, drag: 0, wind: 0, mu: 0, pegs: 'none', collide: false, sub: 4 });
  const S = SM.createSim(4); SM.buildScene(S, st, SM.sceneRng(1));
  SM.addBall(S, 3, 8, 0, 0, 0.2);
  const apex = []; let up = false, top = 0;
  for (let f = 0; f < 1500; f++) { SM.step(S, 1 / 240); if (S.vy[0] > 0) { up = true; top = Math.max(top, S.y[0]); } else if (up) { apex.push(top - 0.2); up = false; top = 0; } }
  const ratios = apex.slice(0, 3).map((a, i) => (i ? a / apex[i - 1] : (a / 7.8)));
  ok(apex.length >= 3 && ratios.every(q => Math.abs(q - 0.64) < 0.06), 'bounce: each apex is about e² = 0.64 of the last', ratios.map(q => q.toFixed(3)).join(' '));
}
{
  let over = 0;
  for (let s = 1; s <= 500; s++) { const st = sceneOf(s); if (st.ceiling) continue; const vy = st.speed * Math.sin(st.angle * Math.PI / 180); if (SM.CAN.y + SM.CAN.muzzle * Math.sin(st.angle * Math.PI / 180) + vy * vy / (2 * st.g) > SM.H) over++; }
  ok(over === 0, 'guard: with no ceiling, no random arc rises over the box', `${over} over`);
}
{
  const st = sceneOf(4242), a = run(st, 7, 300), b = run(st, 7, 300);
  let same = a.n === b.n; for (let i = 0; i < a.n && same; i++) if (a.x[i] !== b.x[i] || a.y[i] !== b.y[i]) same = false;
  ok(same, 'determinism: one seed gives the same balls after 300 frames', `${a.n} balls`);
}
{
  let bad = 0;
  for (let s = 1; s <= 200; s++) { const st = sceneOf(s); const d = K.decodeHash(SCHEMA, K.encodeHash(SCHEMA, st, s)); if (d.seed !== s || JSON.stringify(d.state) !== JSON.stringify(st)) bad++; }
  ok(bad === 0, 'hash: 200 random scenes round-trip through the share link');
}
{
  let other = 0;
  for (let s = 1; s <= 200; s++) if (sceneOf(s).theme !== 'night') other++;
  ok(other === 0, 'theme: 200 random scenes from the default state keep theme night', `${other} changed`);
}
{
  const R = makeRenderer((w, h) => { const c = { width: w, height: h }; const g = fakeCtx(w, h); c.getContext = () => g; return c; });
  const st = sceneOf(9, { pegs: 'galton', colorBy: 'iron' }), S = SM.createSim(160); SM.buildScene(S, st, SM.sceneRng(9));
  const ctx = fakeCtx(1280, 800), v = { s: 70, ox: 80, oy: 750, X: x => 80 + x * 70, Y: y => 750 - y * 70 };
  const draw = () => R.frame(ctx, v, st, S, { cw: 1280, ch: 800, veil: 0, aim: { x0: 3, y0: 3, x1: 2, y1: 2 }, lut: null });
  for (let f = 0; f < 60; f++) { SM.step(S, 1 / 60); draw(); }
  ok(R.backPaints === 1 && ctx.bad === 0 && S.n > 0, 'backdrop: painted once over 60 frames, finite calls', `${R.backPaints} paints, ${S.n} balls`);
}
{
  const plan = K.planShots(Array.from({ length: 7 }, (_, i) => ({ key: 's' + i })), 5, 200);
  ok(plan.every((p, i) => !i || p.key !== plan[i - 1].key) && plan.every(p => p.sec >= 6 && p.sec <= 12), 'saver plan: 7 shots, no repeats, 6-12 s cuts');
}
{
  installDom({ w: 1280, h: 800 });
  globalThis.TMP = { page() {}, creditLines: () => ['Cannonball 2D by Matthias Müller'] };
  const view = document.createElement('canvas'); view.id = 'view'; view.width = 1280; view.height = 800; document.body.appendChild(view);
  view.getContext = () => view._c || (view._c = fakeCtx(1280, 800));
  await import('./main.js');
  const C = window.__cb2;
  runRaf(40);
  ok(C.kit.playing && C.S.n > 0 && C.S.t > 0.3, 'page: boots, builds a random scene and autoplays', `${C.S.n} balls, t ${C.S.t.toFixed(2)} s, seed ${C.kit.seed}`);
  const seed0 = C.kit.seed; C.kit.newScene(); runRaf(3);
  ok(C.kit.seed !== seed0 && C.S.t < 0.2, 'page: a new scene rebuilds the sim');
  ok(view._c.bad === 0 && view._c.calls > 100, 'page: finite canvas calls while running', `${view._c.calls} calls`);
  const labels = [];
  await window.snSaver.enter({ seed: 9, label: L => labels.push(L) });
  for (let k = 0; k < 12; k++) { window.snSaver.cut(); runRaf(20); }
  const hist = window.snSaver.debug().hist; let rep = 0; for (let i = 1; i < hist.length; i++) if (hist[i].shot === hist[i - 1].shot) rep++;
  const h = SM.health(C.S);
  ok(hist.length === 13 && rep === 0 && !h.bad && labels.every(L => L.tex && !('code' in L)), 'page saver: 13 cuts, no repeats, finite sim, TeX plates, no code', hist.map(x => x.shot).join(' '));
  window.snSaver.exit();
  ok(!document.documentElement.classList.contains('sk-saver') && view._c.bad === 0, 'page saver: exit restores the page');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
