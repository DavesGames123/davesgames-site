// ============================================================================
//  PHONEBOT PLAYGROUND  ·  tests.mjs — node checks, no browser
// ----------------------------------------------------------------------------
//  Run:  node stella-nova/pages/phonebot-playground/tests.mjs   (exit 1 on failure)
//  GREP MAP
//    section('servo') ... torque falls with speed, limits hold, sliders
//    section('gait') .... IK, target layout, ranges, turn sign, delay line
//    section('keys') .... key map, form-control guard
//    section('model') ... XML parses, actuators name joints, ranges finite, mass
//    section('terrain') . floors compile text, ramp height
//    section('head') .... site head rules, [hidden], overflow, fonts, no CDN
//    section('physics') . MuJoCo wasm: compile, 2 s under the controller, stays up
//    section('visuals') . parts sit on real bodies and near the physics geoms, the dressed scene runs
//    section('saver') ... seeded plan, camera framing 16:9 and 9:16, push and slope shots stay up (saver.js)
// ============================================================================
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { modelXML, JOINTS, ACT_NAMES, DIMS } from './model.js';
import { terrainXML, TERRAINS, rampTopZ, FLOOR_PREFIXES } from './terrain.js';
import * as C from './controller.js';

const here = new URL('./', import.meta.url);
let fails = 0, passes = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('  FAIL', msg); } };
const section = n => console.log(`── ${n}`);

section('servo');
{
  const p = C.servoParams();
  const t0 = C.servoTorque(p, 0, 0, 0, 1), tFast = C.servoTorque(p, 0, 4, 0, 5);
  ok(Math.abs(t0 - p.tauMax) < 1e-9, 'big error at rest gives the torque limit');
  ok(tFast < t0 && tFast > 0, 'torque available falls as the joint speeds up');
  ok(C.torqueLimitAt(p, 0) > C.torqueLimitAt(p, 3) && C.torqueLimitAt(p, 3) > C.torqueLimitAt(p, 5.5), 'torque limit is monotone down with speed');
  ok(C.torqueLimitAt(p, 7) === 0, 'no torque past the no-load speed');
  let worst = 0;
  for (let q = -3; q <= 3; q += 0.37) for (let qd = -8; qd <= 8; qd += 0.7) for (const a of [-1, 1]) worst = Math.max(worst, Math.abs(C.servoTorque(p, q, qd, a, 1.2)));
  ok(worst <= p.tauBrake + 1e-9, `|torque| never above the braking limit (${worst.toFixed(3)})`);
  const half = C.servoParams({ torque: 0.5 });
  ok(Math.abs(C.servoTorque(half, 0, 0, 0, 1) - 0.5 * p.tauMax) < 1e-9, 'torque slider scales the limit');
  ok(C.servoParams({ droop: 0.5 }).vMax < p.vMax, 'droop slider lowers the speed where torque dies');
  ok(C.servoParams({ gain: 2 }).kp === 2 * p.kp && C.servoParams({ delay: 4 }).delaySteps === 4, 'gain and delay sliders');
  ok(C.servoTorque(p, 0, 0, 1, 0.05) < C.servoTorque(p, 0, 0, -1, 0.05), 'back-driven joint gets the stiffer gain');
  ok(C.CONTROL_HZ === 50, 'control rate 50 Hz');
}

section('gait');
{
  const ik = C.legIK(0, 0, 0.2285);
  ok(Math.abs(ik.hip - 0.3) < 0.02 && Math.abs(ik.knee - 0.6) < 0.04 && Math.abs(ik.ankle - (ik.hip - ik.knee)) < 1e-9, 'stand IK is near the stand pose (hip 0.3, knee 0.6)');
  ok(C.N_JOINTS === 13 && JOINTS.length === 13, '13 joints');
  const g = new C.Gait(); let out;
  for (let i = 0; i < 200; i++) out = g.step(C.CONTROL_DT, { fwd: 1, turn: 0 }, {});
  ok(out.length === 13 && [...out].every(Number.isFinite), 'targets are 13 finite numbers');
  ok(out.every((v, i) => v >= JOINTS[i].range[0] - 1e-9 && v <= JOINTS[i].range[1] + 1e-9), 'targets inside the joint ranges');
  let lo = 9, hi = -9;
  for (let i = 0; i < 100; i++) { const o = g.step(C.CONTROL_DT, { fwd: 1 }, {}); lo = Math.min(lo, o[4]); hi = Math.max(hi, o[4]); }
  ok(hi - lo > 0.3, `the knees swing while walking (${(hi - lo).toFixed(2)} rad)`);
  const g2 = new C.Gait(); let y = 0;
  for (let i = 0; i < 60; i++) y = Math.max(y, Math.abs(g2.step(C.CONTROL_DT, { turn: 1 }, {})[1]));
  ok(y > 0.05, 'turn command swings the hip yaw');
  const g0 = new C.Gait(), o0 = g0.step(C.CONTROL_DT, {}, {});
  ok(Math.abs(o0[3] - 0.3) < 0.02, 'no command: stand pose');
  const dl = new C.DelayLine(); dl.push([1], 2); dl.push([2], 2); const d3 = dl.push([3], 2);
  ok(d3[0] === 1 && dl.push([4], 2)[0] === 2, 'delay line: 2 steps late');
  const t = C.tiltFromQuat([Math.cos(0.1), 0, Math.sin(0.1), 0]);
  ok(Math.abs(t.pitch - 0.2) < 1e-6 && Math.abs(t.roll) < 1e-9, 'tilt: rotation of 0.2 rad about +y is a forward lean of 0.2');
  ok(C.fellOver({ height: 0.05, tilt: 0 }) && C.fellOver({ height: 0.3, tilt: 1.5 }) && !C.fellOver({ height: 0.29, tilt: 0.1 }), 'fall test');
  ok(C.poseTargets({ 1: 9 })[1] === JOINTS[1].range[1] && C.poseTargets({})[3] === JOINTS[3].stand, 'pose targets clamp, default to stand');
}

section('keys');
{
  ok(C.KEYMAP.ArrowUp === 'fwd' && C.KEYMAP.w === 'fwd' && C.KEYMAP.ArrowDown === 'back' && C.KEYMAP.s === 'back' && C.KEYMAP.a === 'left' && C.KEYMAP.ArrowRight === 'right', 'arrows and WASD');
  ok(C.keyName('W') === 'w' && C.keyName('ArrowUp') === 'ArrowUp', 'keyName');
  ok(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].every(k => C.PREVENT_KEYS.includes(k)), 'arrows and Space are prevented');
  const c = C.commandFromKeys(new Set(['fwd', 'left']));
  ok(c.fwd === 1 && c.turn === 1 && C.commandFromKeys(new Set(['fwd', 'back'])).fwd === 0 && C.commandFromKeys([]).turn === 0, 'commandFromKeys');
  ok(C.isFormTag('INPUT') && C.isFormTag('select') && !C.isFormTag('CANVAS'), 'keys ignored while a form control has focus');
}

section('model');
const xml = modelXML();
{
  // well-formed: tag stack
  const stack = []; let bad = '';
  for (const m of xml.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(\/?)([a-zA-Z_]+)([^>]*?)(\/?)>/g)) {
    if (m[4] === '/') continue;
    if (m[1]) { if (stack.pop() !== m[2]) bad = m[2]; } else stack.push(m[2]);
  }
  ok(!bad && stack.length === 0, 'XML tags balance');
  const joints = [...xml.matchAll(/<joint name="([^"]+)"/g)].map(m => m[1]);
  const acts = [...xml.matchAll(/<motor name="([^"]+)" joint="([^"]+)"/g)];
  ok(acts.length === 13 && acts.every(a => joints.includes(a[2])), 'each of 13 actuators names a joint that exists');
  ok(ACT_NAMES.every((n, i) => acts[i][1] === n && acts[i][2] === JOINTS[i].name), 'actuator order = JOINTS order');
  ok(JOINTS.every(j => j.range.every(Number.isFinite) && j.range[1] > j.range[0] && j.stand >= j.range[0] && j.stand <= j.range[1]), 'joint ranges finite, stand inside');
  const ranges = [...xml.matchAll(/range="(-?[\d.]+) (-?[\d.]+)" limited/g)];
  ok(ranges.length === 13 && ranges.every(r => Number.isFinite(+r[1]) && Number.isFinite(+r[2])), '13 limited ranges in the MJCF');
  const mass = [...xml.matchAll(/mass="([\d.]+)"/g)].reduce((s, m) => s + +m[1], 0);
  ok(Math.abs(mass - DIMS.massTarget) < 0.1, `total mass ${mass.toFixed(2)} kg is near 1.8 kg`);
  ok(/name="phone"/.test(xml) && /<freejoint/.test(xml) && /name="stand"/.test(xml), 'phone box, free joint, stand key');
  const gap = DIMS.pelvisZ; ok(gap > 0.28 && gap < 0.33, 'pelvis start height');
}

section('terrain');
{
  ok(TERRAINS.map(t => t.id).join() === 'flat,slope,rough', 'three floors');
  ok(terrainXML('flat').includes('name="floor"') && terrainXML('slope').includes('name="ramp"') && (terrainXML('rough').match(/name="rough\d+"/g) || []).length > 100, 'floor geoms');
  ok(terrainXML('rough') === terrainXML('rough'), 'rough floor is seeded');
  ok(rampTopZ(0.4) === 0 && Math.abs(rampTopZ(1.5) - Math.tan(6 * Math.PI / 180)) < 1e-9, 'ramp height');
  let threw = false; try { terrainXML('lava'); } catch (e) { threw = true; } ok(threw, 'unknown floor throws');
  ok(FLOOR_PREFIXES.includes('floor'), 'floor prefixes');
}

section('head');
{
  const html = await readFile(new URL('index.html', here), 'utf8'), css = await readFile(new URL('style.css', here), 'utf8');
  const a = html.indexOf('../../lib/gpu-guard.js'), b = html.indexOf('../../lib/wishlist.js'), c = html.indexOf('../../lib/stats-beacon.js'), v = html.indexOf('name="viewport"');
  ok(a > 0 && a < b && b < c && c < v, 'head order: gpu-guard, wishlist, stats-beacon, viewport');
  ok(html.includes('width=device-width, initial-scale=1.0, viewport-fit=cover') && /<meta name="description"/.test(html), 'viewport and description');
  ok(html.includes("<script>if(window!==window.top)document.documentElement.classList.add('in-frame')</script>"), 'in-frame script');
  ok(css.split('\n').some(l => l === '[hidden]{display:none!important}'), 'style.css has the hidden rule');
  ok(!/body\s*\{[^}]*overflow-x/.test(css) && /html\s*\{[^}]*overflow-x/.test(css), 'overflow-x on html only');
  ok(css.includes('#0a0c12') || css.includes('--bg:#0a0c12'), 'dark page #0a0c12');
  const all = html + css + (await readFile(new URL('main.js', here), 'utf8'));
  ok(!/Playfair|Cormorant|JetBrains/i.test(all), 'no banned fonts');
  ok(!/https?:\/\/(cdn|unpkg|cdnjs|fonts\.)/i.test(all) && !/<script[^>]+src="https?:/.test(html), 'nothing from a CDN');
  ok(html.includes('href="../phonebot-explained/index.html"') && html.includes('How PhoneBot works'), 'link to the research page');
  ok(/hand-written gait, not the learned controller/i.test(html) && /own approximation/i.test(html), 'page says: hand-written gait, own approximation');
  const ids = [...(await readFile(new URL('main.js', here), 'utf8')).matchAll(/\$\('([A-Za-z]+)'\)/g)].map(m => m[1]);
  ok(ids.length > 20 && ids.every(id => id === 'view' || html.includes(`id="${id}"`)), `every id that main.js uses is in index.html (${[...new Set(ids)].filter(id => id !== 'view' && !html.includes(`id="${id}"`)).join(' ')})`);
  // hidden vs display rule: ids that carry [hidden]
  const hid = [...html.matchAll(/id="([^"]+)"[^>]*\bhidden\b/g)].map(m => m[1]);
  ok(hid.every(id => !new RegExp('#' + id + '\\s*\\{[^}]*display').test(css)), 'no display rule on hidden elements');
  for (const f of ['model.js', 'terrain.js', 'controller.js', 'sim.js', 'main.js', 'saver.js', 'parts.js', 'signals.js', 'screen.js', 'robot.js', 'stage.js', 'show.js', 'ground.js', 'scenery.js', 'fx.js', 'motion.js', 'tests.mjs']) {
    const t = await readFile(new URL(f, here), 'utf8');
    ok(/^\/\/ =+\n\/\/\s+PHONEBOT PLAYGROUND/.test(t) && /GREP MAP/.test(t.slice(0, 3000)), `${f}: header comment and grep map`);
    const chk = spawnSync(process.execPath, ['--check', new URL(f, here).pathname]); ok(chk.status === 0, `node --check ${f}`);
  }
  const imp = spawnSync(process.execPath, ['--input-type=module', '-e', `await import('${new URL('main.js', here).href}')`], { encoding: 'utf8' });
  ok(/ReferenceError: (matchMedia|document|window)/.test(imp.stderr) && !/SyntaxError|does not provide an export/.test(imp.stderr), 'main.js imports: a ReferenceError on a browser global only');
}

section('physics');
let physics = 'not run';
try {
  const { loadMuJoCo } = await import('../mujoco-lab/core/engine.js');
  const { loadRobot } = await import('./sim.js');
  const mj = await loadMuJoCo();
  const R = loadRobot(mj, { terrain: 'flat' });
  ok(R.S.nu === 13 && R.S.jointNames.length === 14, 'MuJoCo compiles the model: 13 actuators, 14 joints');
  ok(R.S.geomNames.length >= 15, 'geoms (floor, pelvis, torso, phone, 2 legs)');
  let minH = 9, maxT = 0;
  for (let i = 0; i < 1000; i++) { R.substep(); if (i % 50 === 0) { const s = R.stats(); minH = Math.min(minH, s.height); maxT = Math.max(maxT, s.tilt); } }
  const st = R.stats();
  ok(!st.fell && st.height > 0.28 && maxT < 0.2, `stands for 2 s (height ${st.height.toFixed(3)} m, max tilt ${maxT.toFixed(3)} rad)`);
  R.reset(); R.cmd = { fwd: 1, turn: 0 };
  for (let i = 0; i < 1000; i++) { R.cmd = { fwd: 1, turn: 0 }; R.substep(); }
  const w = R.stats();
  ok(!w.fell && w.height > 0.27 && w.x > 0.05, `walks 2 s and stays up (x ${w.x.toFixed(3)} m, height ${w.height.toFixed(3)} m, tilt ${w.tilt.toFixed(2)})`);
  // the servo limit matters: with a quarter of the torque the same 2 s gets less far
  R.reset(); R.setServo({ torque: 0.25 }); R.cmd = { fwd: 1, turn: 0 };
  for (let i = 0; i < 1000; i++) R.substep();
  ok(R.stats().x < w.x, `a quarter of the torque limit walks less far (${R.stats().x.toFixed(3)} < ${w.x.toFixed(3)})`);
  R.reset(); R.setServo({ torque: 1 }); R.setFriction(0.3);
  ok(R.floors.length >= 1 && Math.abs(R.m.geom_friction[3 * R.floors[0]] - 0.3) < 1e-6, 'floor friction can be set at run time');
  R.reset(); R.doPush([1, 0], 0.4);
  for (let i = 0; i < 500; i++) R.substep();
  ok(!R.stats().fell, 'a 0.4 N s push at the torso does not topple the standing robot');
  R.reset(); R.doPush([1, 0], 2.5);
  for (let i = 0; i < 750; i++) R.substep();
  ok(R.stats().fell, 'a 2.5 N s push topples it (the fall flag works)');
  const t0 = Date.now(); R.reset(); R.advance(0.08, { maxSteps: 40, budgetMs: 10 });
  ok(R.lastSteps <= 40, 'advance() obeys the step cap');
  physics = `stands 2 s: height ${st.height.toFixed(3)} m; walks 2 s: x ${w.x.toFixed(3)} m, ${w.fell ? 'FELL' : 'stays up'}`;
  R.dispose(); void t0;
} catch (e) { fails++; console.log('  FAIL physics threw', e && e.stack || e); }
console.log(`physics: ${physics}`);

section('visuals');
{
  const { buildParts, slabGeometry, partBounds, ringSpecs } = await import('./parts.js');
  const Sig = await import('./signals.js');
  const { drawFace, FACES } = await import('./screen.js');
  const THREE = await import('../../vendor/three@0.160.0/build/three.module.js');
  const { createMjRenderer } = await import('../mujoco-lab/render/renderer.js');
  const { createShow } = await import('./show.js');
  const { loadMuJoCo } = await import('../mujoco-lab/core/engine.js');
  const { loadRobot } = await import('./sim.js');
  const R = loadRobot(await loadMuJoCo(), {});
  const parts = buildParts(), m = R.m, names = R.S.bodyNames;
  ok(parts.every(p => names.indexOf(p.body) > 0) && ringSpecs().every(r => names.indexOf(r.body) > 0), 'every part and ring names a robot body');
  // physics box of each body (body frame); ankle/foot and hip_roll/thigh share an origin
  const box = {};
  for (let g = 0; g < m.ngeom; g++) {
    const b = m.geom_bodyid[g]; if (!b) continue;
    const [sx, sy, sz] = [0, 1, 2].map(k => m.geom_size[3 * g + k]), p = [0, 1, 2].map(k => m.geom_pos[3 * g + k]);
    const half = m.geom_type[g] === 3 ? [sx, sx, sy + sx] : [sx, sy, sz];      // 3 = capsule
    const B = box[names[b]] || (box[names[b]] = { min: [9, 9, 9], max: [-9, -9, -9] });
    for (let k = 0; k < 3; k++) { B.min[k] = Math.min(B.min[k], p[k] - half[k]); B.max[k] = Math.max(B.max[k], p[k] + half[k]); }
  }
  const pair = { foot: 'ankle', ankle: 'foot', thigh: 'hip_roll', hip_roll: 'thigh' };
  const MARGIN = 0.015;
  const far = parts.filter(p => {
    const B = partBounds(p), a = box[p.body], mate = box[p.body.replace(/(foot|ankle|thigh|hip_roll)$/, x => pair[x])] || a;
    return [0, 1, 2].some(k => B.min[k] < Math.min(a.min[k], mate.min[k]) - MARGIN || B.max[k] > Math.max(a.max[k], mate.max[k]) + MARGIN);
  });
  ok(far.length === 0, `every part is within ${MARGIN * 1000} mm of its physics geoms (${far.map(p => p.body + ':' + p.mat)})`);
  const soleZ = box.l_foot.min[2], footMin = Math.min(...parts.filter(p => p.body.endsWith('_foot')).map(p => partBounds(p).min[2]));
  ok(Math.abs(footMin - soleZ) < 1e-6, `drawn sole ends on the physics sole (${footMin.toFixed(4)} m)`);
  let badGeo = 0;
  for (const p of parts) {
    const G = slabGeometry(p), B = partBounds(p);
    for (let i = 0; i < G.position.length; i += 9) {
      const v = [0, 3, 6].map(o => G.position.slice(i + o, i + o + 3)), e = [1, 2].map(j => v[j].map((x, k) => x - v[0][k]));
      const f = [e[0][1] * e[1][2] - e[0][2] * e[1][1], e[0][2] * e[1][0] - e[0][0] * e[1][2], e[0][0] * e[1][1] - e[0][1] * e[1][0]];
      const dot = f[0] * G.normal[i] + f[1] * G.normal[i + 1] + f[2] * G.normal[i + 2];
      if (Math.hypot(...f) > 1e-12 && dot < 0) badGeo++;
      if (v.some(q => q.some((x, k) => !(x >= B.min[k] - 1e-9 && x <= B.max[k] + 1e-9)))) badGeo++;
    }
  }
  ok(badGeo === 0, `triangles face outward and stay in their part box (${badGeo} bad)`);
  ok(Sig.faceState(R) === 'idle' && Sig.faceState({ fell: true }) === 'fallen' && Sig.faceState({ pushLeft: 0.1 }) === 'pushed', 'face states');
  ok(Sig.loadOf(-2, 1) === 1 && Sig.loadRGB(1)[0] === 1 && Sig.loadRGB(0)[1] > Sig.loadRGB(0)[0], 'load colour runs teal to red');
  const sn = Sig.snapToTexel([0.1234, 0.15, 0.05], [0.9, 2, 0.7], 0.001);
  ok(Math.hypot(sn[0] - 0.1234, sn[1] - 0.15, sn[2] - 0.05) < 0.001, 'shadow snap moves less than a texel');
  const calls = [], g2 = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (...a) => calls.push(k)), set: (o, k, v) => { o[k] = v; return true; } });
  g2.createLinearGradient = g2.createRadialGradient = () => ({ addColorStop() {} });
  for (const state of Object.keys(FACES)) drawFace(g2, { state, t: 1, speed: 0.1, load: 0.5 });
  ok(calls.filter(c => c === 'fillText').length === 3 * Object.keys(FACES).length, 'every face draws');
  // the real renderer (no GL) dressed by show.js, on the real sim
  const view = createMjRenderer(null, R.S, { THREE, renderer: null }), show = createShow(view, { THREE, makeCanvas: () => ({ width: 256, height: 482, getContext: () => g2 }) });
  for (let i = 0; i < 100; i++) R.substep();
  show.frame(R, 1 / 60); view.update(); view.scene.updateMatrixWorld(true);
  ok(view.meshes.filter(x => x.userData.body > 0).every(x => !x.visible), 'physics geom meshes of the robot are hidden');
  const sole = show.robot.group.getObjectByName('l_foot|rubber'), b = names.indexOf('l_foot');
  ok(Math.abs(sole.matrixWorld.elements[13] - R.d.xpos[3 * b + 2]) < 1e-9, 'drawn foot is at the physics foot');
  ok(view.scene.children.filter(o => o.isLight && o.visible && o.castShadow).length === 1, 'one shadow light');
  show.dispose(); view.dispose(); R.dispose();
}

section('saver');
{
  const S = await import('./saver.js');
  const kinds = p => p.slice(0, 24).map(s => s.kind).join();
  const a = S.makePlan(11, 60), b = S.makePlan(11, 60), c = S.makePlan(12, 60), d = S.makePlan(13, 60);
  ok(JSON.stringify(a) === JSON.stringify(b), 'saver: the same seed gives the same plan');
  ok(kinds(a) !== kinds(c) && kinds(a) !== kinds(d) && kinds(c) !== kinds(d), 'saver: a different seed gives a different order');
  ok(a.every(s => s.dur >= 5 && s.dur <= 12), 'saver: every shot lasts 5 to 12 s');
  let rep = 0; for (const p of [a, c, d]) for (let i = 1; i < p.length; i++) if (p[i].kind === p[i - 1].kind) rep++;
  ok(rep === 0, 'saver: no shot repeats back to back');
  ok(new Set(a.slice(0, 6).map(s => s.kind)).size === 6 && S.KIND_NAMES.length === 6, 'saver: six kinds, each once per bag');
  ok(a.filter(s => s.kind === 'pose').every(s => s.poses.length === 4 && new Set(s.poses).size === 4 && s.poses.every(n => S.POSES[n])), 'saver: pose shots have four distinct known poses');
  ok(Object.values(S.POSES).every(v => v.length === 13 && v.every((x, i) => x >= JOINTS[i].range[0] && x <= JOINTS[i].range[1])), 'saver: poses are inside the joint ranges');
  // the spring has no jump and settles
  const sp = { x: 0, v: 0 }; let prev = 0, jump = 0;
  for (let i = 0; i < 300; i++) { S.spring(sp, 1, 1 / 60, 2.2); jump = Math.max(jump, Math.abs(sp.x - prev)); prev = sp.x; }
  ok(Math.abs(sp.x - 1) < 1e-3 && jump < 0.04, `saver: camera spring settles without a snap (max step ${jump.toFixed(3)})`);
  // framing: the subject fits the clear band in 16:9 and 9:16, with and without a plate
  let fitFail = 0, worst = 9;
  for (const fr of [{ aspect: 16 / 9, clear: 0.45 }, { aspect: 9 / 16, clear: 0.4 }, { aspect: 9 / 16, clear: 0.3 }, { aspect: 16 / 9, clear: 1 }]) for (const sh of a.slice(0, 12)) for (const u of [0, 0.5, 1]) {
    const cam = S.shotCamera(sh, u, { pos: [0, 0, 0.3], yaw: 0, feet: [0, 0, 0.03] }, fr, 0.7);
    if (!S.fits(cam.dist, S.KINDS[sh.kind].need, fr.aspect, fr.clear)) fitFail++;
    ok(cam.az > -400 && cam.el < -2 && cam.el > -20 && cam.look.every(Number.isFinite), `saver camera ${sh.kind} u=${u}: finite, looks down a little`);
    worst = Math.min(worst, cam.dist);
  }
  ok(fitFail === 0 && worst > 0.15, `saver: every shot fits 16:9 and 9:16 in the clear band (smallest distance ${worst.toFixed(2)} m)`);
  // plate text and director with no browser (the real wasm below)
  const { loadMuJoCo } = await import('../mujoco-lab/core/engine.js');
  const { loadRobot } = await import('./sim.js');
  const mj = await loadMuJoCo();
  const shotOf = (kind, over = {}) => ({ ...S.makePlan(5, 40).find(s => s.kind === kind), ...over });
  // run a whole shot at the fixed 2 ms step, scenario applied each step
  const play = (terrain, shot) => {
    const R = loadRobot(mj, { terrain }); R.reset(); const st = { done: new Set() }; let tilt = 0, minH = 9;
    const steps = Math.round(shot.dur / R.dt);
    for (let i = 0; i < steps; i++) { S.applyScenario(R, shot, R.d.time, st); R.substep(); if (i % 25 === 0) { const s = R.stats(); tilt = Math.max(tilt, s.tilt); minH = Math.min(minH, s.height); } }
    const out = { fell: R.fell, tilt, minH, x: R.stats().x, pushes: st.done.size, height: R.stats().height }; R.dispose(); return out;
  };
  for (const sign of [-1, 1]) {
    const sh = shotOf('push', { pushSign: sign, dur: 9 }), r = play('flat', sh);
    ok(!r.fell && r.tilt < S.FALL_TILT && r.pushes === 2, `saver push shot (sign ${sign}, 9 s, two ${S.PUSH_IMPULSE} N s pushes) keeps it up (max tilt ${r.tilt.toFixed(2)})`);
  }
  const sl = play('slope', shotOf('slope', { dur: 11 }));
  ok(!sl.fell && sl.tilt < S.FALL_TILT && sl.height > 0.3 && sl.x > 1, `saver slope shot (11 s) keeps it up and climbs (x ${sl.x.toFixed(2)} m, height ${sl.height.toFixed(3)} m, max tilt ${sl.tilt.toFixed(2)})`);
  for (const kind of ['walkSide', 'turnFront', 'feet']) { const r = play('flat', shotOf(kind, { dur: KINDS_MAX(S, kind) })); ok(!r.fell && r.tilt < S.FALL_TILT, `saver ${kind} shot keeps it up (max tilt ${r.tilt.toFixed(2)})`); }
  const pr = play('flat', shotOf('pose', { dur: 12 }));
  ok(!pr.fell && pr.tilt < S.FALL_TILT, `saver pose shot (12 s) keeps it up (max tilt ${pr.tilt.toFixed(2)})`);
  // the director itself: frames of 1/60 s, two cuts, wasm freed
  const made = [];
  const env = { robot: t => { const R = loadRobot(mj, { terrain: t }); made.push(R); return R; }, view: null, canvas: null };
  const sv = S.startSaver(env, { seed: 3, fadeMs: 0, band: null });
  const first = sv.shot.kind; let cuts = 0, lastKind = first, maxSteps = 0;
  for (let i = 0; i < 60 * 20 && cuts < 2; i++) { sv.tick(1 / 60); const R = sv.robot; if (R) maxSteps = Math.max(maxSteps, R.lastSteps); if (sv.shot.kind !== lastKind) { cuts++; lastKind = sv.shot.kind; } }
  ok(cuts === 2 && first === S.makePlan(3, 10)[0].kind, `saver director: cuts every shot in turn (${first} then ${sv.plan.slice(1, 3).map(s => s.kind).join(' then ')})`);
  ok(maxSteps <= S.STEP_CAP && sv.plate() && sv.plate().title, 'saver director: step cap kept, plate has a title');
  sv.dispose();
  ok(made.every(R => R.S.disposed) && made.length >= 1, `saver director: dispose frees every robot (${made.length} made)`);
  // a fall: a huge push after each reset must cut to the next shot within 0.5 s, not show a robot on the floor
  {
    const env2 = { robot: t => { const R = loadRobot(mj, { terrain: t }), r0 = R.reset; R.reset = () => { r0(); R.doPush([1, 0], 3); return R; }; return R; }, view: null, canvas: null };
    const sv2 = S.startSaver(env2, { seed: 3, fadeMs: 0 }); let n0 = sv2.debug().n, frames = 0;
    while (sv2.debug().n === n0 && frames < 120) { sv2.tick(1 / 60); frames++; }
    ok(sv2.debug().n === n0 + 1 && frames < 30, `saver director: a fallen robot is reset and the shot is cut after ${frames} frames`);
    sv2.dispose();
  }
}

section('ground');
{
  const { loadMuJoCo } = await import('../mujoco-lab/core/engine.js');
  const { loadRobot } = await import('./sim.js');
  const { floorBoxes, topZ } = await import('./ground.js');
  const { boxesGeometry, createScenery } = await import('./scenery.js');
  const THREE = await import('../../vendor/three@0.160.0/build/three.module.js');
  const mj = await loadMuJoCo();
  const at = t => { const R = loadRobot(mj, { terrain: t }), b = floorBoxes(R); R.dispose(); return b; };
  const flat = at('flat'), slope = at('slope'), rough = at('rough');
  ok([[-3, 0], [0, 0], [2, 0.5]].every(([x, y]) => topZ(flat, x, y) === 0), 'flat floor height is 0');
  ok([-1, 0.2, 0.5, 1, 2, 4, 6].every(x => Math.abs(topZ(slope, x, 0.3) - rampTopZ(x)) < 2e-4), 'slope floor height equals rampTopZ');
  // the drawn ramp: every top vertex is on the physics ramp surface
  const P = boxesGeometry(THREE, slope.filter(b => b.name === 'ramp')).attributes.position, N = boxesGeometry(THREE, slope.filter(b => b.name === 'ramp')).attributes.normal;
  let worst = 0, n = 0;
  for (let i = 0; i < P.count; i++) if (N.getZ(i) > 0.9) { n++; worst = Math.max(worst, Math.abs(P.getZ(i) - rampTopZ(P.getX(i)))); }
  ok(n === 4 && worst < 2e-4, `drawn ramp top equals terrain height (worst ${worst.toExponential(1)} m)`);
  // the drawn stones: the centre of each drawn top face is the physics height there
  const stones = rough.filter(b => b.name.startsWith('rough')), G = boxesGeometry(THREE, stones).attributes;
  let bad = 0;
  for (let k = 0; k < stones.length; k++) {
    const v = [0, 1, 2].map(() => 0);
    for (let i = k * 24 + 16; i < k * 24 + 20; i++) { v[0] += G.position.getX(i) / 4; v[1] += G.position.getY(i) / 4; v[2] += G.position.getZ(i) / 4; }
    const z = topZ([stones[k]], v[0], v[1]);
    if (v[2] > 0 && Math.abs(z - v[2]) > 2e-5) bad++;
  }
  ok(bad === 0 && stones.length === 176, `drawn stone tops equal the physics stones (${stones.length})`);
  const scene = new THREE.Scene(), root = new THREE.Group(), camera = new THREE.PerspectiveCamera(); scene.add(root);
  const sc = createScenery({ scene, root, camera }, THREE, { makeCanvas: () => null });
  for (const t of ['flat', 'slope', 'rough', 'flat']) { const R = loadRobot(mj, { terrain: t }); sc.bind(R); sc.frame(R); R.dispose(); }
  ok(sc.group.children.length === 1 && scene.fog === sc.fog && sc.fog.far > sc.fog.near, 'scenery: rebinding frees the old floor, fog is set');
  sc.dispose();
}

section('landings and effects');
{
  const { loadMuJoCo } = await import('../mujoco-lab/core/engine.js');
  const { loadRobot } = await import('./sim.js');
  const { floorBoxes } = await import('./ground.js');
  const { createFootWatch, createPool, createFollow } = await import('./motion.js');
  const { createFx } = await import('./fx.js');
  const THREE = await import('../../vendor/three@0.160.0/build/three.module.js');
  const mj = await loadMuJoCo();
  const pool = createPool(4, 1), age = pool.age;
  for (let i = 0; i < 100; i++) pool.spawn();
  ok(pool.age === age && age.length === 4 && pool.spawn() < 4, 'the mark pool never grows');
  pool.step(2); ok([0, 1, 2, 3].every(i => pool.left(i) === 0), 'pool slots die after their life');
  for (const terrain of ['flat', 'slope']) {
    const R = loadRobot(mj, { terrain }), w = createFootWatch(R, floorBoxes(R));
    const times = [[], []];
    for (let i = 0; i < 4000; i++) { R.cmd = { fwd: 1, turn: 0 }; R.substep(); if (i % 8 === 7) { const hit = w.update(); for (const k of [0, 1]) if (hit & (1 << k)) times[k].push(R.d.time); } }
    // 8 s at 1.5 cycles a second: one landing of each foot in each cycle
    const gaps = times.map(t => t.slice(2).map((v, i) => v - t[i + 1]));
    ok(times.every(t => t.length >= 10 && t.length <= 12) && gaps.every(g => g.every(v => Math.abs(v - 1 / 1.5) < 0.08)), `${terrain}: a landing fires once per step (${times.map(t => t.length)} landings)`);
    R.dispose();
  }
  const fo = createFollow([0, 0, 0]);
  fo.step(1, 0, 0, 1 / 60); const first = fo.x[0];
  for (let i = 0; i < 240; i++) fo.step(1, 0, 0, 1 / 60);
  ok(first > 0 && first < 0.02 && Math.abs(fo.x[0] - 1) < 1e-4, 'camera follow eases in and arrives');
  for (const coarse of [false, true]) {
    const root = new THREE.Group(), R = loadRobot(mj, { terrain: 'flat' }), fx = createFx({ root }, THREE, { coarse, makeCanvas: () => null });
    fx.bind(R);
    const count = fx.group.children.length;
    R.doPush([1, 0], 0.5);
    for (let i = 0; i < 300; i++) { R.cmd = { fwd: 1, turn: 0 }; R.advance(1 / 60, { budgetMs: 0 }); fx.frame(R, 1 / 60); }
    ok(fx.landings >= 8 && fx.group.children.length === count, `effects (${coarse ? 'coarse' : 'full'}): ${fx.landings} landings, ${count} objects, none added`);
    ok(fx.group.children.some(o => o.isPoints) === !coarse, `effects: dust only on the full tier (${coarse ? 'coarse' : 'full'})`);
    R.reset(); fx.frame(R, 1 / 60);
    ok(fx.group.children.every(o => o.isPoints || !o.visible), 'effects: reset clears the marks');
    fx.dispose(); R.dispose();
  }
}
function KINDS_MAX(S, kind) { return S.KINDS[kind].dur[1]; }

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
