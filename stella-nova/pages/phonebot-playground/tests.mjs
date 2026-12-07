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
  // hidden vs display rule: ids that carry [hidden]
  const hid = [...html.matchAll(/id="([^"]+)"[^>]*\bhidden\b/g)].map(m => m[1]);
  ok(hid.every(id => !new RegExp('#' + id + '\\s*\\{[^}]*display').test(css)), 'no display rule on hidden elements');
  for (const f of ['model.js', 'terrain.js', 'controller.js', 'sim.js', 'main.js', 'tests.mjs']) {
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
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
