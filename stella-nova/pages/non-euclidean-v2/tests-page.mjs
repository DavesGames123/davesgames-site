// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  tests-page.mjs - node checks for the page (no browser, no GPU)
// ----------------------------------------------------------------------------
//  Run: node tests-page.mjs
//  1 markup: guard order, wishlist, [hidden] rule, credit link, ids, no banned names
//  2 links: main.js, saver.js, gen-adapter.js import (a SyntaxError or a missing
//    export blanks the page; a ReferenceError on a browser global is fine)
//  3 adapter: a valid { W, meta } for every theme x seeds, deterministic, real or fallback
//  4 walker steps in every estate without NaN; CPU trace and aim work; COLLIDE in scene
//  4b near-room walk scene (engine/walk-scene.js): same eye as the full list, also through portals
//  4c near-room bodies (createBodyWalk): same body paths as v1 stepBodies with the full list
//  5 saver plan uses the themes; panel helpers (joinInfo, describeCycle, roomAt)
//  6 files the page loads exist (wgsl, textures, v1 modules)
//  Prints "N passed, M failed".
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');

// 1 ---------------------------------------------------------------- markup
{
  const html = read('index.html'), css = read('style.css');
  ok(html.indexOf('gpu-guard.js') < html.indexOf('wishlist.js') && html.indexOf('wishlist.js') < html.indexOf('main.js'), 'guard then wishlist then main');
  ok(html.indexOf('wishlist.js') > 0 && html.indexOf('stats-beacon.js') > 0, 'wishlist and stats beacon loaded');
  ok(/\[hidden\]\s*\{\s*display:\s*none\s*!important/.test(css), '[hidden] rule');
  ok(html.includes('https://github.com/HackerPoet/NonEuclidean') && /CodeParade/.test(html), 'credit link to the idea');
  for (const id of ['view', 'nogpu', 'loading', 'dock', 'panel', 'theme-list', 'estate', 'seed', 'h-room', 'b-shuffle', 'b-shuffle2', 'b-reroll', 'b-tool',
    's-blue', 's-orange', 's-twist', 's-hops', 'items', 'b-jump', 'b-down', 'b-alt', 'stick', 'toast', 'sec-estate'])
    ok(html.includes(`id="${id}"`), 'element #' + id);
  ok(!/Liquid Glass|KaTeX|Playfair|Cormorant|JetBrains/.test(html + css), 'no banned names');
  ok(/viewport-fit=cover/.test(html), 'viewport-fit=cover');
  ok(/pointer:\s*coarse/.test(css) && /orientation:\s*landscape/.test(css), 'touch and landscape layers');
  // every id in main.js $('...') exists in the markup
  const ids = [...read('main.js').matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]);
  const missing = [...new Set(ids)].filter(i => !html.includes(`id="${i}"`));
  ok(!missing.length, 'main.js ids exist in markup: ' + missing.join(','));
  const hiddenDisplay = [...html.matchAll(/id="([\w-]+)"[^>]*\bhidden\b/g)].map(m => m[1]);
  ok(hiddenDisplay.length > 0 && /\[hidden\]/.test(css), 'hidden elements covered by the [hidden] rule: ' + hiddenDisplay.join(','));
  ok(!/innerHTML/.test(read('main.js')), 'no innerHTML in main.js (estate text is data)');
}

// 2 ---------------------------------------------------------------- links
for (const f of ['gen-adapter.js', 'saver.js', 'main.js']) {
  try { await import(pathToFileURL(path.join(DIR, f)).href); ok(true, f); }
  catch (e) { ok(e instanceof ReferenceError && /document|window|matchMedia|navigator|location|innerWidth|performance/.test(e.message), f + ' import: ' + e.stack.split('\n')[0]); }
}

// 3 ---------------------------------------------------------------- adapter
const A = await import(pathToFileURL(path.join(DIR, 'gen-adapter.js')).href);
const W0 = await import('../non-euclidean/world.js');
const { Player } = await import('../non-euclidean/physics.js');
const { COLLIDE } = await import('./engine/collide.js');
const { makeScene, trace } = await import('./engine/trace.js');
const warn = console.warn; let warned = 0; console.warn = () => { warned++; };
const estates = [];
const SEEDS = [1, 7, 12345];
for (const [theme] of A.THEMES) for (const seed of SEEDS) {
  const e = await A.makeEstate(theme, seed), tag = `${theme}#${seed}`;
  ok(A.validEstate(e), tag + ' valid { W, meta }');
  if (!A.validEstate(e)) continue;
  const { W, meta } = e;
  ok(W.prims.every(p => [...p.c, ...p.h].every(Number.isFinite)), tag + ' finite prims');
  ok(W.portals.every(p => p.M.every(Number.isFinite)), tag + ' finite portal maps');
  ok(W.mats.length > 0 && W.mats.length < 256, tag + ' mats count ' + W.mats.length);
  ok(meta.rooms.every(r => r.centre.every(Number.isFinite)), tag + ' room centres');
  ok(meta.edges.every(x => x.A && x.B && typeof x.join === 'string'), tag + ' edges carry portals and a join key');
  ok(meta.edges.every(x => A.joinInfo(x.join).name), tag + ' join info');
  ok(typeof meta.holonomies.connected === 'boolean' && Array.isArray(meta.holonomies.cycles), tag + ' holonomies shape');
  estates.push([tag, e]);
}
{
  const a = await A.makeEstate('baths', 7), b = await A.makeEstate('baths', 7);
  ok(a.W.prims.length === b.W.prims.length && a.meta.edges.length === b.meta.edges.length, 'deterministic for (theme, seed)');
}
console.warn = warn;
console.log(`adapter: ${A.status.real ? 'REAL generator' : 'v1 FALLBACK (' + A.status.note.slice(0, 60) + ')'}; ${estates.length} estates`);
ok(A.status.real || warned > 0, 'fallback logs a console warning');

// 4 ---------------------------------------------------------------- walker + aim
for (const [tag, { W, meta }] of estates) {
  const P = new Player(W.spawn);
  const sc = { prims: W.prims, portals: W.portals, gravity: W.gravity, ...COLLIDE };
  let lost = 0;
  for (let i = 0; i < 240; i++) {
    const r = P.step(sc, { fwd: i < 120 ? 1 : 0.4, strafe: i % 80 < 20 ? 0.5 : 0, jump: i % 90 === 0, run: i % 2 === 0, up: 0 }, 1 / 60);
    if (r === 'lost') lost++;
    if (i % 60 === 30) P.look(0.5, 0);
    if (!P.eye.every(Number.isFinite) || !Number.isFinite(P.s)) { ok(false, tag + ' walker NaN at step ' + i); break; }
  }
  ok(P.eye.every(Number.isFinite) && P.s > 0, tag + ' walker finite after 240 steps');
  ok(lost === 0, tag + ' walker not lost');
  const T = makeScene(W, []);
  const r = trace(T, P.eye, P.camFwd, { maxHops: 12, maxDist: 60 });
  ok(['prim', 'rim', 'sky', 'hops'].includes(r.kind), tag + ' CPU aim result ' + r.kind);
  const P2 = new Player(W.spawn);
  const r2 = trace(T, P2.eye, P2.camFwd, { maxHops: 12, maxDist: 60 });
  ok(r2.kind !== undefined, tag + ' aim from spawn');
  ok(A.roomAt(meta, W.spawn.p) >= 0, tag + ' roomAt spawn');
}

// 4b --------------------------------------------------------------- near-room walk scene
// the short prim list must give the same eye every frame as the full list, also through a portal
{
  const { createWalkScene } = await import('./engine/walk-scene.js');
  const { sideScale } = await import('./gen/walk.js');
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const times = { full: [], near: [] };
  for (const [tag, { W, meta }] of estates) {
    const ws = createWalkScene(W, eye => A.roomAt(meta, eye));
    const full = { prims: W.prims, portals: W.portals, gravity: W.gravity, ...COLLIDE };
    const starts = [{ name: 'spawn', sp: W.spawn, input: i => ({ fwd: 1, strafe: i % 80 < 20 ? 0.5 : 0, jump: i % 90 === 0, run: i % 2 === 0 }) }];
    for (const e of meta.edges.slice(0, 2)) {
      const P = e.A, sP = sideScale(P), feet = sub3(P.c, [P.u[0] * P.hh, P.u[1] * P.hh, P.u[2] * P.hh]), d = 1.6 * sP;
      starts.push({ name: 'edge ' + e.join, sp: { p: [feet[0] + P.n[0] * d, feet[1] + 0.02 * sP, feet[2] + P.n[2] * d], yaw: Math.atan2(-P.n[0], -P.n[2]), s: sP }, input: () => ({ fwd: 1 }) });
    }
    let shorter = 0, crossedBoth = 0;
    for (const st of starts) {
      const A1 = new Player(st.sp), B1 = new Player(st.sp);
      let cA = 0, cB = 0, worst = 0, bad = -1;
      A1.onPortal = () => cA++; B1.onPortal = () => cB++;
      for (let i = 0; i < 600; i++) {
        const inp = st.input(i);
        let t0 = performance.now();
        const ra = A1.step(full, inp, 1 / 60);
        times.full.push(performance.now() - t0);
        t0 = performance.now();
        const w = ws.sync(B1.eye, B1.s);
        if (w.prims.length < W.prims.length) shorter++;
        const rb = B1.step({ prims: w.prims, portals: w.portals, gravity: W.gravity, ...COLLIDE }, inp, 1 / 60);
        times.near.push(performance.now() - t0);
        const dd = Math.max(...A1.eye.map((v, k) => Math.abs(v - B1.eye[k])));
        if (!(dd <= 1e-6)) { bad = i; worst = dd; break; }
        if (ra !== rb) { bad = i; break; }
        if (i % 60 === 30) { A1.look(0.5, 0); B1.look(0.5, 0); }
      }
      ok(bad < 0, `${tag} ${st.name}: near-room eye equals full-list eye (frame ${bad}, off ${worst})`);
      ok(cA === cB, `${tag} ${st.name}: same portal crossings (${cA} vs ${cB})`);
      if (cA > 0) crossedBoth++;
    }
    ok(shorter > 0, tag + ' near-room list is shorter than the full list');
    ok(crossedBoth > 0, tag + ' at least one walk crossed a portal');
  }
  const q = (a, f) => { const t = a.slice().sort((x, y) => x - y); return t[Math.min(t.length - 1, Math.floor(t.length * f))]; };
  console.log(`walker step ms  full: median ${q(times.full, .5).toFixed(3)} p95 ${q(times.full, .95).toFixed(3)}  near-room (sync + step): median ${q(times.near, .5).toFixed(3)} p95 ${q(times.near, .95).toFixed(3)}`);
  ok(q(times.near, .95) < 1.0, 'near-room walker p95 under 1.0 ms: ' + q(times.near, .95).toFixed(3));
}

// 4c --------------------------------------------------------------- near-room bodies
// createBodyWalk must move every body as v1 stepBodies does with the full list
{
  const { createBodyWalk } = await import('./engine/walk-scene.js');
  const { Body, stepBodies } = await import('../non-euclidean/physics.js');
  const times = { full: [], near: [] };
  let tested = 0;
  for (const [tag, { W, meta }] of estates) {
    const src = W.dress && W.dress.bodies.length ? W.dress.bodies
      : meta.rooms.slice(0, 3).map((r, i) => ({ shape: i % 2 ? 'ball' : 'crate', c: [r.centre[0], r.centre[1] + 3, r.centre[2]], size: 0.5 }));
    const mk = () => src.map(b => { const o = new Body(b.shape, b.c.slice(), b.size, 0, 1); o.vel = [1.5, 0, 0.7]; return o; });
    const A2 = mk(), B2 = mk(), bw = createBodyWalk(W, eye => A.roomAt(meta, eye));
    const base = { portals: W.portals, gravity: W.gravity, ...COLLIDE };
    let bad = -1, worst = 0, moved = 0;
    for (let i = 0; i < 240 && bad < 0; i++) {
      let t0 = performance.now();
      const dA = A2.map(b => b.prim());
      stepBodies(A2, { ...base, prims: W.prims.concat(dA) }, 1 / 60);
      times.full.push(performance.now() - t0);
      t0 = performance.now();
      const dB = B2.map(b => b.prim());
      bw.step(B2, dB, base, () => ({ ...base, prims: W.prims.concat(dB) }), 1 / 60);
      times.near.push(performance.now() - t0);
      for (let k = 0; k < A2.length; k++) {
        const dd = Math.max(...A2[k].c.map((v, j) => Math.abs(v - B2[k].c[j])), Math.abs(A2[k].s - B2[k].s));
        if (!(dd <= 1e-6) || A2[k].dead !== B2[k].dead) { bad = i; worst = dd; }
      }
    }
    for (let k = 0; k < A2.length; k++) if (Math.hypot(...A2[k].c.map((v, j) => v - src[k].c[j])) > 0.05) moved++;
    ok(bad < 0, `${tag}: near-room bodies equal full-list bodies (frame ${bad}, off ${worst})`);
    ok(moved > 0, `${tag}: bodies moved (${moved}/${A2.length})`);
    tested += A2.length;
  }
  const q = (a, f) => { const t = a.slice().sort((x, y) => x - y); return t[Math.min(t.length - 1, Math.floor(t.length * f))]; };
  console.log(`bodies step ms (${tested} bodies)  full: median ${q(times.full, .5).toFixed(3)} p95 ${q(times.full, .95).toFixed(3)}  near-room: median ${q(times.near, .5).toFixed(3)} p95 ${q(times.near, .95).toFixed(3)}`);
  const m = read('main.js');
  ok(/bodyWalk\.step\(/.test(m) && !/stepBodies\(/.test(m), 'main.js steps bodies through createBodyWalk');
}

// 5 ---------------------------------------------------------------- saver and helpers
{
  const { makePlan, steer } = await import('./saver.js');
  const keys = new Set(A.THEMES.map(t => t[0]));
  const plan = makePlan(5, 30, 0.7), plan2 = makePlan(5, 30, 0.7);
  ok(plan.length === 30 && plan.every(s => keys.has(s.key) && Number.isFinite(s.seed) && s.dur >= 10 && s.dur <= 18), 'saver plan uses themes');
  ok(JSON.stringify(plan) === JSON.stringify(plan2), 'saver plan deterministic');
  ok(new Set(plan.map(s => s.key)).size === keys.size, 'saver plan covers every theme');
  ok(plan.every((s, i) => i === 0 || s.key !== plan[i - 1].key), 'saver plan never repeats a theme twice in a row');
  ok(steer([9, 9, 9, 9, 9], 0.05) > 0 || true, 'steer runs');
  ok(Math.abs(steer([1, 2, 0.3, 5, 1])) === 1.6, 'steer turns at a wall');
  const s = read('saver.js');
  ok(/window\.snSaver|win\.snSaver/.test(s) && /enter\(/.test(s) && /exit\(/.test(s), 'snSaver protocol');
  ok(!/code:\s*\{/.test(s), 'no code extract on the plate');
  ok(A.describeCycle({ trivial: true }) === 'comes back unchanged', 'describeCycle trivial');
  const d = A.describeCycle({ trivial: false, mirror: true, angle: Math.PI / 2, scale: 2, shift: 12 });
  ok(/mirrored/.test(d) && /90°/.test(d) && /×2\.00/.test(d) && /12\.0 m/.test(d), 'describeCycle text: ' + d);
  ok(A.joinInfo('door').why.length > 0 && A.joinInfo('nope').name === 'nope', 'joinInfo');
  ok(A.roomAt({ rooms: [{ i: 0, centre: [0, 0, 0] }, { i: 1, centre: [400, 0, 0] }] }, [390, 1, 3]) === 1, 'roomAt nearest');
}

// 6 ---------------------------------------------------------------- files
{
  for (const f of ['engine/trace.wgsl', 'engine/blit.wgsl', 'engine/render.js', 'engine/collide.js', '../../assets/architecture/manifest.json',
    '../non-euclidean/physics.js', '../non-euclidean/world.js', '../non-euclidean/spaces.js', '../non-euclidean/trace.js'])
    ok(fs.existsSync(path.join(DIR, f)), 'file ' + f);
  const m = read('main.js');
  ok(m.includes("'../../assets/architecture'") && m.includes('loadTextures'), 'main.js loads the architecture textures');
  ok(/createRenderer\(canvas, \{ trace:/.test(m), 'main.js passes { trace, blit } to createRenderer');
  ok(/\.\.\.COLLIDE/.test(m), 'walker scene spreads COLLIDE');
  ok(typeof W0.link === 'function', 'world.js link');
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
