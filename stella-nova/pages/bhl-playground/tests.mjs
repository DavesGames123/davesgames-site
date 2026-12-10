// ============================================================================
//  BERKELEY HUMANOID LITE PLAYGROUND  ·  tests.mjs — node checks, no browser
// ----------------------------------------------------------------------------
//  Run: node stella-nova/pages/bhl-playground/tests.mjs
//    1  MLP in JS = onnxruntime outputs on 24 fixed inputs (convert.py)
//    2  both variants compile; 12 / 22 actuators, sensor layout as upstream
//    3  rollout 'walk', 'turn', 'stand': the Python MuJoCo path for 1 s,
//       the same distance at 6 s (the walk is chaotic after that)
//    4  walk command 0.4 m/s: body speed within 25 % after 3 s, upright
//    5  knobs: limp falls, hold stands, payload and friction write the model
//    6  cost of one control period (reported, not a gate)
//    7  page files: index.html loads gpu-guard then wishlist; credits name
//       CC BY-SA 4.0 and MIT
// ============================================================================
import { readFile } from 'node:fs/promises';
import { loadMuJoCo } from '../mujoco-lab/core/engine.js';
import { loadBHL, createMLP, f32, unpack, VARIANTS } from './robot.js';

const HERE = new URL('./', import.meta.url);
const get = async (p, kind) => {
  const b = await readFile(new URL(p, HERE));
  if (kind === 'buf') return new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
  const t = b.toString('utf8');
  return kind === 'json' ? JSON.parse(t) : t;
};
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

const mj = await loadMuJoCo();
const visual = unpack(await get('../../vendor/berkeley-humanoid-lite/derived/visual.bin', 'buf'));
const html = await readFile(new URL('index.html', HERE), 'utf8').catch(() => '');

for (const key of Object.keys(VARIANTS)) {
  const P = await get(`../../vendor/berkeley-humanoid-lite/derived/${VARIANTS[key].policy}.json`, 'json');
  // 1
  const net = createMLP(P), X = f32(P.ref.x), Y = f32(P.ref.y), ni = net.nin, no = net.nout;
  let err = 0;
  for (let r = 0; r < P.ref.n; r++) {
    const y = net.run(X.subarray(r * ni, (r + 1) * ni));
    for (let k = 0; k < no; k++) err = Math.max(err, Math.abs(y[k] - Y[r * no + k]));
  }
  ok(err < 2e-4, `${key}: MLP matches onnxruntime, max error ${err.toExponential(2)}`);
  // 2
  const S = await loadBHL(mj, key, get, { visual });
  ok(S.m.nu === S.N && S.N === (key === 'humanoid' ? 22 : 12), `${key}: ${S.m.nu} actuators`);
  ok(S.sensorNames[3 * S.N] === 'imu_quat' && S.sensorNames[3 * S.N + 1] === 'imu_gyro', `${key}: IMU sensors after 3N joint sensors`);
  // 3
  for (const tag of ['walk', 'turn', 'stand']) {
    const R = P.rollout[tag];
    S.resetRobot({ upstream: true }); S.cmd.set(R.cmd);
    let worst = 0, k = 0, early = 0;
    const per = Math.round(R.path[0][0] / S.policyCfg.policy_dt);   // python round(12.5) = 12
    for (let i = 0; k < R.path.length; i++) {
      S.control();
      if ((i + 1) % per === 0) {
        const p = R.path[k++], dx = Math.hypot(S.d.qpos[0] - p[1], S.d.qpos[1] - p[2]);
        worst = Math.max(worst, dx); if (p[0] <= 1.01) early = Math.max(early, dx);
      }
    }
    // float32 sums differ from onnxruntime by ~1e-5; the walk is chaotic, so
    // the paths agree to ~1e-6 m for about a second and then drift apart
    const p = R.path[R.path.length - 1], dist = Math.hypot(p[1], p[2]), mine = Math.hypot(S.d.qpos[0], S.d.qpos[1]);
    ok(early < 1e-3 && Math.abs(mine - dist) < 0.25 + 0.15 * dist, `${key} ${tag}: vs Python MuJoCo, first 1 s ${early.toExponential(1)} m; 6 s distance ${mine.toFixed(2)} vs ${dist.toFixed(2)} m (worst gap ${worst.toFixed(2)} m)`);
  }
  // 4
  S.resetRobot(); S.setCmd(0.4, 0, 0);
  for (let i = 0; i < 3 / S.policyCfg.policy_dt; i++) S.control();
  let vs = 0; const T = Math.round(2 / S.policyCfg.policy_dt);
  for (let i = 0; i < T; i++) { S.control(); vs += S.bodyVel()[0] / T; }
  ok(Math.abs(vs - 0.4) < 0.1 && !S.fallen, `${key}: tracks 0.4 m/s, mean ${vs.toFixed(3)} m/s`);
  // 5
  S.resetRobot(); S.mode = 'limp'; for (let i = 0; i < 2 / S.policyCfg.policy_dt; i++) S.control();
  ok(S.fallen, `${key}: limp robot falls`);
  S.resetRobot(); S.mode = 'hold'; let tHold = 0;
  for (let i = 0; i < 4 / S.policyCfg.policy_dt && !S.fallen; i++) { S.control(); tHold += S.policyCfg.policy_dt; }
  ok(tHold > 0.3, `${key}: hold (PD to the stand pose, no balance) stays up ${tHold.toFixed(2)} s`);
  S.mode = 'policy'; S.setPayload(2); const m2 = S.m.body_mass[S.bodyNames.indexOf('base')]; S.setPayload(0);
  ok(m2 - S.m.body_mass[S.bodyNames.indexOf('base')] === 2, `${key}: payload writes base mass (model ${S.mass().toFixed(2)} kg)`);
  // 6
  S.resetRobot(); S.setCmd(0.4, 0, 0);
  const t0 = performance.now(), np = 50; for (let i = 0; i < np; i++) S.control();
  const ms = (performance.now() - t0) / np;
  console.log(`info  ${key}: ${ms.toFixed(2)} ms per control period (${S.sub} physics steps), ${(ms / S.policyCfg.policy_dt / 10).toFixed(1)} % of real time`);
  S.dispose();
}
// 7
if (html) {
  const gi = html.indexOf('gpu-guard.js'), wi = html.indexOf('wishlist.js');
  ok(gi > 0 && wi > gi, 'index.html: wishlist.js after gpu-guard.js');
  ok(/CC BY-SA 4\.0/.test(html) && /MIT/.test(html), 'index.html: credits name CC BY-SA 4.0 and MIT');
} else console.log('skip  index.html not written yet');
// 8  drive.js: command mixing, bars, torque rows, pushes, ring, odometer
{
  const D = await import('./drive.js');
  const R = VARIANTS.humanoid.range, B = VARIANTS.biped.range;
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  let c = D.mixCmd({ cruise: [0.2, 0, 0], keys: new Set(['w']), pad: null, range: R });
  ok(near(c[0], 0.8 * R.vx[1]) && c[1] === 0, `mixCmd: W overrides vx with 80 % of the range (${c[0]})`);
  c = D.mixCmd({ cruise: [0, 0, 0], keys: new Set(['s', 'd', 'e']), pad: null, range: B });
  ok(near(c[0], 0.8 * B.vx[0]) && near(c[2], 0.8 * B.wz[0]) && near(c[1], 0.8 * B.vy[0]), `mixCmd: S, D, E give the negative ends of the biped range (${c.map(x => x.toFixed(2))})`);
  c = D.mixCmd({ cruise: [0, 0, 0], keys: null, pad: [1, -1], range: R });
  ok(near(c[0], R.vx[0]) && near(c[2], R.wz[0]), 'mixCmd: pad right and down = back and turn right, scaled to the lower ends');
  c = D.mixCmd({ cruise: [0, 0, 0], keys: null, pad: [-1, 1], strafe: true, range: R });
  ok(near(c[0], R.vx[1]) && near(c[1], R.vy[1]) && c[2] === 0, 'mixCmd: strafe pad uses vy and leaves yaw');
  c = D.mixCmd({ cruise: [9, -9, 9], keys: null, pad: null, range: B });
  ok(c[0] === B.vx[1] && c[1] === B.vy[0] && c[2] === B.wz[1], 'mixCmd: cruise values are clamped to the training range');
  for (const key of Object.keys(VARIANTS)) {
    const N = key === 'humanoid' ? 22 : 12, L = D.obsLayout(N), tot = L.reduce((a, g) => a + g.count, 0);
    const bars = D.obsBars(new Float32Array(tot).fill(1e6), N);
    ok(tot === 9 + 3 * N && bars.length === tot && bars.every(b => b.v === 1) && L.map(g => g.id).join() === 'cmd,gyro,grav,q,dq,act', `${key}: observation groups cover ${tot} values, bars clip to 1`);
  }
  const S = await loadBHL(mj, 'humanoid', get, { visual });
  S.setCmd(0.5, 0, 0); S.torqueScale = 0.2; for (let i = 0; i < 40; i++) S.control();
  const rows = D.torqueRows(S);
  ok(rows.length === 22 && rows.every(r => Math.abs(r.tau) <= r.lim + 1e-9) && rows.some(r => r.clipped), `torqueRows at scale 0.2: ${rows.filter(r => r.clipped).length} of 22 joints clipped, none above the limit`);
  ok(D.limitLabel(S, 1) === '×1.00 · 6 / 4 N m' && D.shortJoint('leg_left_knee_pitch_joint') === 'L knee pitch', `limitLabel "${D.limitLabel(S, 1)}"`);
  S.dispose();
  const pv = D.pushVec('forward', Math.PI / 2, 0.5), pl = D.pushVec('left', 0, 0.5);
  ok(Math.abs(pv[0]) < 1e-9 && near(pv[1], 0.5) && near(pl[1], 0.5) && near(Math.hypot(...D.pushVec('back', 1.2, 0.5)), 0.5), 'pushVec: forward at yaw 90 deg goes along +y, size 0.5 m/s');
  const rg = new D.Ring(4, 2); for (let i = 0; i < 6; i++) rg.push(i, -i);
  ok(rg.len === 4 && rg.at(0, 0) === 2 && rg.at(3, 1) === -5, 'Ring keeps the newest 4 samples, oldest first');
  const od = new D.Odometer(); od.add(0, 0); od.add(3, 4); od.add(3, 5);
  ok(near(od.d, 6), 'Odometer: path length 5 + 1');
  ok(D.latencyMs(2, 0.04) === 80, 'latencyMs: 2 steps of 25 Hz = 80 ms');
}
// 9  the screensaver plan and director
{
  const D = await import('./drive.js'), SV = await import('./saver.js');
  let bad = 0, seeds = 0, varis = new Set(), pushes = 0, shots = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const a = D.makePlan(seed, 40), b = D.makePlan(seed, 40);
    if (JSON.stringify(a) !== JSON.stringify(b)) bad++;
    seeds++;
    for (const sh of a) {
      shots++; varis.add(sh.variant);
      if (sh.push) pushes++;
      const R = VARIANTS[sh.variant].range;
      if (!(sh.dur >= 5 && sh.dur <= 12) || (sh.push && !(sh.push.at > 2 && sh.push.at < sh.dur - 0.4))) bad++;
      for (let t = 0; t <= sh.dur; t += 0.25) {
        const c = D.cmdAt(sh, t, R);
        if (!(c[0] >= R.vx[0] - 1e-9 && c[0] <= R.vx[1] + 1e-9 && c[1] >= R.vy[0] - 1e-9 && c[1] <= R.vy[1] + 1e-9 && c[2] >= R.wz[0] - 1e-9 && c[2] <= R.wz[1] + 1e-9)) bad++;
        const cam = D.camAt(sh, t, 9 / 16);
        if (![cam.azimuth, cam.elevation, cam.distance].every(Number.isFinite) || cam.elevation > -3 || cam.distance < 2.5) bad++;
      }
    }
    if (a[0].cam.look === a[1].cam.look) bad++;
  }
  ok(bad === 0 && D.makePlan(1, 20).map(x => x.cam.az0).join() !== D.makePlan(2, 20).map(x => x.cam.az0).join(), `saver plan: ${seeds} seeds, ${shots} shots, deterministic, cuts 5-12 s, commands in range, pushes ${pushes}, variants ${[...varis]}`);
  ok(D.frameDist(3, 9 / 16) > 3.2 * 1 && D.frameDist(3, 16 / 9) === 3 && D.bandFrame(800, { t: 200, b: 300 }).k > 1 && D.bandFrame(800, null).k === 1, 'framing: 9:16 steps back, wide stays, the plate band zooms');
  // the director with the real sim and no view
  const cache = {}, loads = [], labels = [];
  const env = { canvas: null, view: null, load: async key => { loads.push(key); return loadBHL(mj, key, get, { visual }); } };
  const sv = SV.startSaver(env, { seed: 5, calm: 0.7, phone: false, fadeMs: 0, band: null, label: l => labels.push(l) });
  let cuts = 0, simT = 0, fell = 0, nonFinite = 0, prevShot = null;
  for (let i = 0; i < 6000; i++) {
    await new Promise(r => setImmediate(r));
    sv.tick(0.05); simT += 0.05;
    if (sv.shot !== prevShot) { if (prevShot) cuts++; prevShot = sv.shot; }
    const S = sv.sim; if (S) { if (S.fallen) fell++; if (!Number.isFinite(S.d.qpos[0])) nonFinite++; }
    if (cuts >= 5) break;
  }
  ok(cuts >= 5 && nonFinite === 0 && labels.length >= 5 && labels[0].title === 'Berkeley Humanoid Lite' && labels.every(l => l.tex.length && l.params.length && /CC BY-SA 4\.0/.test(l.lines.join(' '))), `saver director: ${cuts} cuts in ${simT.toFixed(0)} s, loads ${loads.join(',')}, ${labels.length} plates, fall frames ${fell}`);
  sv.dispose();
  ok(sv.sim === null, 'saver dispose frees the sim');
}
// 10  main.js booted in node with DOM stand-ins
{
  const { boot } = await import('./stub-boot.mjs');
  const r = await boot({ frames: 180 });
  const G = r.G, B = r.win.__bhl;
  console.log(`  variant ${G.key}  policy steps ${G.S.policySteps}  meshes ${G.R.stats().meshes}  renders ${G.R.renderer && G.R.renderer.renders}  errors ${r.errors.length}`);
  ok(r.errors.length === 0, 'boot errors: ' + r.errors.slice(0, 3).join(' | '));
  ok(G.key === 'humanoid' && G.S.policySteps >= 70 && B.S === G.S && B.R === G.R, `page booted: humanoid, ${G.S.policySteps} policy steps in 180 frames, __bhl exposes S and R`);
  ok(/Humanoid/.test(r.get('read').innerHTML) && /clipped/.test(r.get('read').innerHTML) && /\d+ numbers/.test(r.get('obsN').textContent), 'readout and observation label filled');
  const st = B.selfTest(); ok(st.ok, `__bhl.selfTest walks ${st.moved && st.moved.toFixed(2)} m at 0.5 m/s`);
  B.setMode('limp'); ok(G.S.mode === 'limp', 'mode knob reaches the sim');
  B.setMode('policy'); G.knobs.torque = 0.5; G.knobs.latency = 2; G.knobs.payload = 1.5; G.knobs.friction = 0.6; G.knobs.noise = true;
  const old = G.S; await B.setVariant('biped'); await r.step(60);
  ok(G.key === 'biped' && G.S !== old && old.disposed && G.S.N === 12 && G.S.torqueScale === 0.5 && G.S.latency === 2 && G.S.payload === 1.5 && G.S.friction === 0.6 && G.S.noise, 'variant swap: old sim disposed, knobs carried over to the biped');
  Object.assign(G.knobs, { torque: 1, latency: 0, payload: 0, friction: 1, noise: false }); Object.assign(G.S, { torqueScale: 1, latency: 0, noise: false }); B.resetSim();
  const before = G.S.d.qvel[1]; B.push('left'); ok(Math.abs(G.S.d.qvel[1] - before) > 0.4, `push button adds 0.5 m/s (dvy ${(G.S.d.qvel[1] - before).toFixed(2)})`);
  B.setMode('limp'); G.S.resetRobot(); for (let i = 0; i < 100; i++) G.S.control(); await r.step(5);
  ok(G.S.fallen && r.get('fallen').hidden === false, 'a limp robot falls and the banner shows');
  B.resetSim(); await r.step(3); ok(!G.S.fallen && r.get('fallen').hidden === true, 'reset clears the fall and the banner');
  r.win.dispatchEvent && r.win.dispatchEvent({ type: 'x' });
  const html = await readFile(new URL('index.html', HERE), 'utf8'), js = await readFile(new URL('main.js', HERE), 'utf8');
  const ids = new Set([...js.matchAll(/\$\('([A-Za-z0-9_]+)'\)/g)].map(m => m[1]));
  const missing = [...ids].filter(id => !new RegExp(`id="${id}"`).test(html) && !/engLede/.test(id));
  ok(missing.length === 0, `every $('id') of main.js is in index.html (${ids.size} ids)` + (missing.length ? ' missing: ' + missing.join(',') : ''));
  ok(/src="saver\.js"/.test(html) && /id="fallReset"/.test(html), 'index.html loads saver.js and has the fall reset button');
}
console.log(`${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
