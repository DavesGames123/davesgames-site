// ============================================================================
//  RIGID BODIES TESTS  ·  node stella-nova/pages/rigid-bodies/tests.mjs
// ----------------------------------------------------------------------------
//  upstream      the upstream chain (4 boxes, mass doubling, compliance
//                0.001, damping 5) settles with the top thread force near
//                the weight of the chain, 150 N, as its labels show
//  mobile        the upstream crib mobile hangs in balance: every bar
//                stays level within 3 degrees after it settles
//  pendulums     the pendulum wave threads give periods T / (N0 + k)
//  labels        force labels are sprites: no geometry builds, at most one
//                redraw per 100 ms
//  batch         the instanced meshes follow the bodies and threads; the
//                hidden upstream meshes still take the pointer ray
//  physics       positions match golden values from before the speed work
//  loop          the step budget drops late time and never catches up
//  random scenes N seeds of the randomizer (scenes.js with its guard) run
//                600 steps each: no NaN, no body below the floor or far
//                off. N = 40 (RB_FULL=1: 200).
//  drag          the upstream drag constraint pulls a body to the pointer
//  determinism   one seed, one scene, one result
//  hash          every control round-trips through the share link
//  saver         the saver plan: no back-to-back repeats, 6-12 s cuts
//  page          main.js boots under the DOM stub (no WebGL), autoplays,
//                rebuilds on a new scene, and the saver cuts with TeX
// ============================================================================
import vm from 'node:vm';
import fs from 'node:fs';
import { installDom } from '../../widgets/sim-kit/test/stubs.mjs';

let pass = 0, fail = 0;
const ok = (c, name, info = '') => { if (c) pass++; else fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); };
installDom({ w: 1280, h: 800 });
vm.runInThisContext(fs.readFileSync(new URL('../../vendor/three@0.139.2/build/three.min.js', import.meta.url), 'utf8'));
const SC = await import('./scenes.js');
const { createBatch } = await import('./batch.js');
const { SHOTS } = await import('./saver.js');
const K = await import('../../widgets/sim-kit/core.js');
const SCHEMA = SC.makeSchema(false);
const sceneOf = (seed, over = {}) => Object.assign(K.randomize(SCHEMA, seed, K.defaults(SCHEMA), { guard: SC.guard }).state, over);
const build = (st, seed) => SC.buildScene(new THREE.Group(), SC.sceneConfig(SC.guard(st)), SC.sceneRng(seed));
const finite = sim => sim.rigidBodies.every(b => Number.isFinite(b.pos.x + b.pos.y + b.pos.z + b.rot.x + b.rot.w) && b.pos.y > -0.2 && Math.abs(b.pos.x) < 6 && Math.abs(b.pos.z) < 6);

{
  const st = Object.assign(K.defaults(SCHEMA), { scene: 'chain', links: 4, growth: 2, density: 1000, compliance: 0.001, damping: 5, labels: false, g: 10, dt: '0.02' });
  const sim = build(st, 1);
  for (let i = 0; i < 600; i++) sim.simulate();
  const c = sim.distanceConstraints[0];
  c.body0.localToWorld(c.localPos0, c.worldPos0);
  const stretch = c.worldPos0.distanceTo(c.worldPos1) - c.distance, mass = sim.rigidBodies.reduce((a, b) => a + 1 / b.invMass, 0), F = stretch / 0.001;
  ok(Math.abs(F - mass * 10) / (mass * 10) < 0.05, 'upstream: the mass chain top thread holds the chain weight (labels: 150 N, 0.15 m)', `${mass.toFixed(1)} kg, stretch ${stretch.toFixed(3)} m, force ${F.toFixed(0)} N`);
}
{
  const st = Object.assign(K.defaults(SCHEMA), { scene: 'mobile', levels: 5, spin: 0, labels: false });
  const sim = build(st, 1);
  for (let i = 0; i < 900; i++) sim.simulate();
  const tilt = sim.rigidBodies.filter(b => b.type === 'box').map(b => { const x = new THREE.Vector3(1, 0, 0).applyQuaternion(b.rot); return Math.asin(Math.min(1, Math.abs(x.y))) * 180 / Math.PI; });
  ok(tilt.every(a => a < 3), 'mobile: the upstream crib mobile hangs in balance (bars level within 3°)', tilt.map(a => a.toFixed(2)).join(' '));
}
{
  const st = Object.assign(K.defaults(SCHEMA), { scene: 'pendulums', count: 8, g: 10, angle: 5, density: 1000 });
  const sim = build(st, 1);
  const L = sim.distanceConstraints.map(c => c.distance), want = L.map((_, k) => 30 / (18 + k)), T = L.map(l => 2 * Math.PI * Math.sqrt(l / 10));
  ok(T.every((t, k) => Math.abs(t - want[k]) < 1e-9), 'pendulums: thread k has the period T / (N0 + k)', T.map(t => t.toFixed(3)).join(' '));
}
{
  const st = Object.assign(K.defaults(SCHEMA), { scene: 'chain', links: 4, labels: true }), sim = build(st, 1);
  const L = sim.distanceConstraints.map(c => c.textRenderer), ids = L.map(l => l.textMesh.geometry.uuid);
  const real = performance.now; let clock = 1000; performance.now = () => clock;   // one step = 1/60 s
  let draws = 0; const seen = L.map(l => l.text);
  for (let i = 0; i < 600; i++) { clock += 1000 / 60; sim.simulate(); L.forEach((l, k) => { if (l.text !== seen[k]) { seen[k] = l.text; draws++; } }); }
  performance.now = real;
  // 10 s of sim: at most 10 redraws a second for each of the 4 labels
  ok(L.length === 4 && L.every((l, k) => l.textMesh.isSprite && l.textMesh.geometry.uuid === ids[k] && / N, {2}.* m$/.test(l.text)) && draws >= 4 && draws <= 400 && /^ {3}1[45]\d N/.test(L[0].text), 'labels: one canvas sprite per force label, no new geometry, redraws rate-limited', `${draws} redraws in 600 steps, "${L[0].text.trim()}"`);
  sim.dispose();
}
{
  const st = Object.assign(K.defaults(SCHEMA), { scene: 'net', count: 12 }), root = new THREE.Group();
  const sim = SC.buildScene(root, SC.sceneConfig(SC.guard(st)), SC.sceneRng(1));
  const batch = createBatch(root, sim, { material: new THREE.MeshStandardMaterial() });
  const b = sim.rigidBodies[100];
  sim.startDrag(b, b.pos.clone()); sim.drag(b.pos.clone().add(new THREE.Vector3(0, 0, 0.2)));
  for (let i = 0; i < 30; i++) sim.simulate();
  batch.update(); root.updateMatrixWorld(true);
  const drawn = root.children.filter(o => o.visible), m = new THREE.Matrix4(), p = new THREE.Vector3();
  const threads = drawn[drawn.length - 1];
  let off = 0;
  for (const mesh of drawn.slice(0, -1)) for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); p.setFromMatrixPosition(m); off = Math.max(off, Math.min(...sim.rigidBodies.map(x => x.pos.distanceTo(p)))); }
  threads.getMatrixAt(threads.count - 1, m); p.setFromMatrixPosition(m);
  const ray = new THREE.Raycaster(new THREE.Vector3(b.pos.x, b.pos.y, 5), new THREE.Vector3(0, 0, -1)); ray.layers.set(1);
  const hit = ray.intersectObjects(root.children, true).find(h => h.object.body);
  ok(drawn.length === 3 && off < 1e-6 && threads.count === sim.distanceConstraints.length + 1 && p.distanceTo(sim.dragConstraint.cylinder.position) < 1e-6 && hit && hit.object.body === b,
    'batch: a 12 x 12 net draws as 3 instanced meshes that follow the bodies, and a ray still picks a body', `${drawn.length} draws, max offset ${off.toExponential(1)}`);
  batch.dispose(); sim.dispose();
  ok(root.children.length === 0, 'batch: dispose leaves no mesh in the scene');
}
{
  // Body positions from the code before the site's speed changes (2026-12),
  // 300 steps with wind and a drag on the last body. The maths must not move.
  const GOLD = {"mobile":[0.0119906461,2.4970837963,-0.0008654431,0.4331373356,2.1658616531,0.0812122113,-0.3780666813,2.1272496556,-0.0894407935,-0.0438086315,1.8155178684,0.0727295706,-0.7169178844,1.7673798806,-0.2554645916,-0.3131678477,1.4988568029,-0.1025657835,-1.0733717178,1.3849653216,-0.3815878406,-0.7011274433,1.0505801355,-0.3520726421,-1.4424353868,1.0936423997,-0.3501075696,-1.8204672503,0.6864918514,-0.3527690543,-1.0407583692,0.8758614082,-0.225536699],"chain":[0.0433878705,2.0535366055,0.0041383182,0.0564222839,1.5757236861,0.0258998823,0.1590800733,1.0992589571,0.0312492287,0.188975507,0.6087586635,0.1212717622],"pendulums":[-0.6832955243,1.8487488378,-0.2394413328,-0.341116101,1.8733424187,0.0512765236,0.0082942486,1.9886285978,0.2515006744,0.4277399166,2.003286176,0.1404913353,0.6858033923,2.064553433,-0.1385759121],"chandelier":[0.0521505755,2.0552134601,0.0445110928,-0.123367815,1.8484734008,0.3223643487,-0.0822841353,1.6594060978,0.3358021626,-0.250383831,1.8529212898,-0.0845889161,-0.2403897665,1.7178984628,-0.0904846064,0.1068253944,1.8760334427,-0.2982092296,0.1348360501,1.7442816332,-0.3029327054,0.3860973495,1.9934342183,-0.0337102932,0.3884260756,1.9163650752,-0.0281985331,0.3905202542,1.8464469521,-0.0232036241,0.23638781,1.9600128994,0.3492020124,0.2393816341,1.8299381723,0.3653670253,0.2421776915,1.7019288911,0.3812628319],"bridge":[-0.5894955221,1.8552932806,0.0571472756,-0.3063270187,1.6288980977,0.0584452984,0.020236893,1.5038874057,0.0430998543,0.3641366933,1.5701651425,0.0118605474,0.6596043093,1.7681518048,-0.0061968955],"net":[-0.6123004093,2.4005877976,-0.0049692763,-0.2909411997,2.4011742422,0.0163960953,0.0043525875,2.4063621815,-0.0430026987,0.3133035297,2.4008448628,-0.0087040872,0.6399398761,2.4056093767,0.0074936117,-0.6000143758,2.117958862,-0.0433043567,-0.2891137764,2.1167826639,0.0412038593,-0.0138480527,2.1240720255,-0.0812223662,0.2940867272,2.117692694,-0.0382059438,0.6166674511,2.1212975594,0.0161421885,-0.5838161179,1.8343889507,-0.0689373272,-0.2932608855,1.8331141573,0.0702777599,-0.0192640603,1.8401429853,-0.0549823527,0.2822375768,1.8390967735,0.0212259867,0.6062091725,1.8408534156,0.0666601325,-0.5680022276,1.5516322766,-0.0359584826,-0.2751532442,1.5499785671,0.098401807,0.0018127851,1.5579340049,-0.0202030422,0.3128429556,1.5590643795,-0.0224102179,0.6190787028,1.5572560186,0.0927045797,-0.5446429287,1.290126148,0.0750195253,-0.2786781138,1.312201732,0.2555417998,-0.0257932449,1.2974870981,0.0922898192,0.2478724075,1.2834444587,-0.0547805134,0.5500984191,1.2815999432,0.0704522557],"wrecking":[0.1093378863,2.3004133369,0.0449478347,0.2190318978,2.1010914359,0.0900312056,0.3290138822,1.901989624,0.1352233186,0.4392118012,1.7030603364,0.1804961981,0.5495504319,1.5042536555,0.2258209475,0.6567039366,1.3113651094,0.2698338456]};
  let worst = 0, where = '';
  for (const scene of SC.SCENES.map(s => s.id)) {
    const st = SC.guard(Object.assign(K.defaults(SCHEMA), { scene, labels: scene === 'chain', count: 5, gust: 0 }));
    const sim = SC.buildScene(new THREE.Group(), SC.sceneConfig(st), SC.sceneRng(3));
    const b = sim.rigidBodies[sim.rigidBodies.length - 1];
    sim.startDrag(b, b.pos.clone()); const to = b.pos.clone().add(new THREE.Vector3(0.2, 0.1, 0.15));
    for (let i = 0; i < 300; i++) { if (i < 60) sim.drag(to); if (i === 60) sim.endDrag(); sim.gravity.set(1, -st.g, 0.5); sim.simulate(); }
    const got = sim.rigidBodies.flatMap(x => [x.pos.x, x.pos.y, x.pos.z]);
    const d = got.length === GOLD[scene].length ? Math.max(...got.map((v, i) => Math.abs(v - GOLD[scene][i]))) : Infinity;
    if (!(d <= worst)) { worst = d; where = scene; }
  }
  ok(worst < 1e-9, 'physics: body positions match the earlier code in all 7 scenes (1e-9)', `worst ${worst.toExponential(1)} ${where}`);
}
{
  let t = 0, n = 0;
  const run = (acc, cost) => { n = 0; const left = SC.runSteps(acc, () => { n++; t += cost; }, () => t); return [n, left]; };
  const fast = run(2.5 * SC.STEP, 1), slow = run(6 * SC.STEP, 20), many = run(6 * SC.STEP, 1);
  ok(fast[0] === 2 && Math.abs(fast[1] - 0.5 * SC.STEP) < 1e-12 && slow[0] === 1 && slow[1] === 0 && many[0] === 3 && many[1] === 0,
    'loop: a slow step ends the frame after one step, and late time is dropped', `fast ${fast[0]}, slow ${slow[0]}, late ${many[0]} steps`);
}
{
  const N = process.env.RB_FULL ? 200 : 40, bad = [];
  for (let s = 1; s <= N; s++) { const st = sceneOf(s, { labels: false }); const sim = build(st, s); for (let i = 0; i < 600; i++) { sim.gravity.set(st.windX, -st.g, st.windZ); sim.simulate(); } if (!finite(sim)) bad.push(s + ':' + st.scene); }
  ok(!bad.length, `random scenes: ${N} seeds x 600 steps stay finite, above the floor and near`, bad.slice(0, 6).join(' '));
}
{
  const st = Object.assign(K.defaults(SCHEMA), { scene: 'pendulums', count: 5, angle: 0, labels: false });
  const sim = build(st, 1), b = sim.rigidBodies[2], target = b.pos.clone().add(new THREE.Vector3(0.2, 0.1, 0.1));
  sim.startDrag(b, b.pos.clone());
  for (let i = 0; i < 120; i++) { sim.drag(target.clone()); sim.simulate(); }
  sim.endDrag();
  ok(b.pos.distanceTo(target) < 0.05, 'drag: the upstream drag constraint pulls a body to the pointer', `${b.pos.distanceTo(target).toFixed(3)} m off`);
}
{
  const st = sceneOf(77, { labels: false }), a = build(st, 77), b = build(st, 77);
  for (let i = 0; i < 300; i++) { a.simulate(); b.simulate(); }
  ok(a.rigidBodies.every((x, i) => x.pos.x === b.rigidBodies[i].pos.x && x.rot.w === b.rigidBodies[i].rot.w), 'determinism: one seed gives one result');
}
{
  let bad = [];
  for (let s = 1; s <= 30; s++) { const st = sceneOf(s), d = K.decodeHash(SCHEMA, K.encodeHash(SCHEMA, st, s)); for (const k of Object.keys(st)) if (JSON.stringify(d.state[k]) !== JSON.stringify(st[k])) bad.push(k); }
  ok(!bad.length, 'hash: every control round-trips through the share link', bad.slice(0, 5).join(' '));
}
{
  const plan = K.planShots(SHOTS, 5, 200);
  ok(SHOTS.length >= 6 && plan.every((p, i) => !i || p.key !== plan[i - 1].key) && plan.every(p => p.sec >= 6 && p.sec <= 12) && SHOTS.every(s => s.tex && !s.code), `saver plan: ${SHOTS.length} shots, no repeats, 6-12 s cuts, TeX and no code`);
}
{
  globalThis.TMP = { page() {}, creditLines: () => ['Rigid Bodies by Matthias Müller'] };
  await import('./main.js');
  const P = window.__rb;
  runRaf(30);
  ok(P.kit.playing && P.sim && P.sim.rigidBodies.length > 0 && !P.stage.gl, 'page: boots without WebGL, builds a random scene and autoplays', `${P.kit.state.scene}, ${P.sim.rigidBodies.length} bodies`);
  const s0 = P.sim; P.kit.newScene(); runRaf(3);
  ok(P.sim !== s0, 'page: a new scene rebuilds the sim');
  const labels = [];
  await window.snSaver.enter({ seed: 9, label: L => labels.push(L) });
  for (let k = 0; k < 10; k++) { window.snSaver.cut(); runRaf(30); }
  const hist = window.snSaver.debug().hist; let rep = 0; for (let i = 1; i < hist.length; i++) if (hist[i].shot === hist[i - 1].shot) rep++;
  const cam = P.stage.camera.position;
  ok(hist.length === 11 && rep === 0 && finite(P.sim) && Number.isFinite(cam.x + cam.y + cam.z) && labels.every(L => L.tex && !L.code), 'page saver: 11 cuts, no repeats, finite sim and camera, TeX plates, no code', hist.map(x => x.shot).join(' '));
  window.snSaver.exit();
  ok(!document.documentElement.classList.contains('sk-saver') && !P.stage.cam.auto, 'page saver: exit restores the page');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
