// ============================================================================
//  HOW BERKELEY HUMANOID LITE WORKS  ·  tests.mjs — node checks, no browser
// ----------------------------------------------------------------------------
//  Run: node stella-nova/pages/bhl-explained/tests.mjs
//    1  every decimal number in index.html text is in data.js
//    2  cost rows sum to the totals (4312, 3236); text claims about them hold
//    3  cycloid: N pins -> N-1 lobes -> ratio N-1; the outline touches the pins
//       and never crosses them over a full input turn
//    4  observation layout: 45 = 3+3+3+12+12+12, 75 = 3+3+3+22+22+22
//    5  robot.js loads in node: 22 joints, 16.33 kg, poses apply and move links
//    6  clocks: 25 / 250 / 2000 Hz tick counts, 10 CAN rounds per decision
//    7  index.html: gpu-guard then wishlist; CC BY-SA 4.0; ids main.js binds exist
//    8  saver: plan is a seeded bag; every shot draws on a recording context
//    9  modules link against three r160 (named imports exist), without running
// ============================================================================
import fs from 'fs';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import * as D from './data.js';
import * as Lg from './logic.js';

let fails = 0;
const check = (name, ok, info) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!ok) fails++; };
const here = new URL('./', import.meta.url);
const raw = fs.readFileSync(new URL('index.html', here), 'utf8');

// 1
{
  const html = raw.replace(/<!--[\s\S]*?-->/g, '').replace(/<script[\s\S]*?<\/script>/g, '');
  const text = html.replace(/<[^>]+>/g, ' ');
  const have = new Set((fs.readFileSync(new URL('data.js', here), 'utf8').match(/\d+\.\d+/g) || []).map(Number));
  const miss = [...new Set(text.match(/\b\d+\.\d+\b/g) || [])].filter(s => !have.has(Number(s)));
  check('1 decimals in the text are in data.js', !miss.length, `missing [${miss.join(', ')}]`);
}
// 2
{
  const s = i => D.COST.rows.reduce((a, r) => a + r[i], 0), us = s(1), cn = s(2);
  const act = D.COST.rows.filter(r => /actuators/.test(r[0])).reduce((a, r) => a + r[1], 0) / us;
  check('2 cost rows sum to the totals', us === 4312 && cn === 3236 && D.COST.total[0] === 4312 && D.COST.total[1] === 3236 && act > 0.8 && act < 0.82 && us < 5000,
    `US ${us}, China ${cn}, actuators ${(act * 100).toFixed(1)} % of US`);
}
// 3
{
  let ok = true, worst = [1e9, -1e9], lob = [];
  for (const N of [5, 8, 16, 24]) {
    const g = Lg.geom(N), P = Lg.discProfile(g, 300 * N);
    ok = ok && Lg.ratio(N) === N - 1 && Lg.lobes(N) === N - 1;
    // radial maxima of the outline = lobes
    const r = P.map(([x, y]) => Math.hypot(x, y)), n = r.length; let peaks = 0;
    const sm = r.map((_, i) => (r[i] + r[(i + 1) % n] + r[(i + n - 1) % n]) / 3);
    for (let i = 0; i < n; i++) if (sm[i] > sm[(i + n - 1) % n] && sm[i] >= sm[(i + 1) % n] && sm[i] > Math.max(...sm) * 0.0 + (Math.min(...sm) + Math.max(...sm)) / 2) peaks++;
    lob.push(`${N}:${peaks}`); ok = ok && peaks === N - 1;
    for (const th of [0, 0.7, 2.1, 3.3, 5, 6.2]) {
      const m = Math.min(...Lg.pinCentres(g).map(p => Lg.distToPoly(p, Lg.placed(g, P, th))));
      worst = [Math.min(worst[0], m / g.rp), Math.max(worst[1], m / g.rp)];
    }
  }
  check('3 cycloid ratio, lobes, pin contact', ok && worst[0] > 0.999 && worst[1] < 1.01 && Lg.ratio(16) === Math.abs(-15) && D.ACT.gearRatio.v === Lg.ratio(16),
    `lobes (N:count) ${lob.join(' ')}; nearest pin / pin radius ${worst.map(v => v.toFixed(4)).join(' to ')}`);
}
// 4
{
  const b = Lg.obsLayout(12), h = Lg.obsLayout(22);
  check('4 observation layout', JSON.stringify(b.map(s => s.n)) === '[3,3,3,12,12,12]' && JSON.stringify(h.map(s => s.n)) === '[3,3,3,22,22,22]' &&
    Lg.obsTotal(12) === 45 && Lg.obsTotal(22) === 75 && D.OBS.variants.biped.obs === 45 && D.OBS.variants.humanoid.obs === 75 && h[5].start + h[5].n === 75, `${Lg.obsTotal(12)} and ${Lg.obsTotal(22)}`);
}
// 5
{
  const { loadMuJoCo } = await import('../mujoco-lab/core/engine.js');
  const { loadBHL, unpack } = await import('../bhl-playground/robot.js');
  const R = await import('./robot3d.js');
  const get = async (p, kind) => { const b = await readFile(new URL(p, here)); if (kind === 'buf') return new Uint8Array(b.buffer, b.byteOffset, b.byteLength); const t = b.toString('utf8'); return kind === 'json' ? JSON.parse(t) : t; };
  const mj = await loadMuJoCo();
  const visual = unpack(await get('../../vendor/berkeley-humanoid-lite/derived/visual.bin', 'buf'));
  const S = await loadBHL(mj, 'humanoid', get, { visual });
  const mass = S.mass(), groups = new Set(S.joints.map(Lg.groupOf));
  const knee = S.joints.findIndex(n => n === 'leg_left_knee_pitch_joint'), kb = S.m.jnt_bodyid[S.jointNames.indexOf('leg_left_knee_pitch_joint')];
  const xyz = b => [S.d.xpos[3 * b], S.d.xpos[3 * b + 1], S.d.xpos[3 * b + 2]];
  const foot = S.bodyNames.indexOf('leg_left_ankle_roll'), p0 = xyz(foot).slice();
  R.applyPose(mj, S, R.anglesFor(S, { joint: { [knee]: 1 } }));
  const p1 = xyz(foot).slice(), q = S.d.qpos[7 + knee], hi = S.jointRange[knee][1];
  const all = R.anglesFor(S, { group: { leg_left: -1, leg_right: 1, arm_left: 1, arm_right: -1 } });
  const inRange = all.every((a, i) => a >= S.jointRange[i][0] - 1e-9 && a <= S.jointRange[i][1] + 1e-9);
  const w = R.waveSliders(S, 0.7), wa = R.anglesFor(S, w), wInRange = wa.every((a, i) => a >= S.jointRange[i][0] - 1e-9 && a <= S.jointRange[i][1] + 1e-9);
  check('5 robot: 22 joints, mass, poses', S.joints.length === 22 && groups.size === 4 && Math.abs(mass - D.KEY.massModel.v) < 0.01 && Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) > 0.05 && Math.abs(q - hi) < 1e-12 && kb > 0 && inRange && wInRange,
    `${S.joints.length} joints, ${mass.toFixed(2)} kg, knee to its limit ${q.toFixed(3)} rad moved the foot ${Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).toFixed(3)} m; poses in range ${inRange && wInRange}`);
  const kr = S.jointRange[knee];
  check('5b joint ranges read from the MJCF', Lg.deg(kr[1]) === 140 && /leg_left_knee_pitch/.test(S.joints[knee]) && Lg.prettyJoint(S.joints[knee]) === 'left knee pitch', `${Lg.prettyJoint(S.joints[knee])} ${Lg.deg(kr[0])} to ${Lg.deg(kr[1])} deg`);
}
// 6
{
  const c = [D.ELEC.policyHz.v, D.ELEC.commHz.v, D.ELEC.physicsHz.v].map(h => Lg.countIn(h, 0, 1));
  const z = Lg.countIn(2000, 0, 0.004), pol = Lg.ticks(25, 0, 0.1);
  check('6 clock tick counts', c.join() === '25,250,2000' && c[1] / c[0] === 10 && z === 8 && pol.length === 3 && Math.abs(pol[1] - 0.04) < 1e-12, `per second ${c.join(' / ')}; 4 ms holds ${z} physics steps`);
}
// 7
{
  const gi = raw.indexOf('gpu-guard.js'), wi = raw.indexOf('wishlist.js');
  const ids = new Set([...raw.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
  const used = new Set();
  for (const f of ['main.js', 'robot3d.js']) for (const m of fs.readFileSync(new URL(f, here), 'utf8').matchAll(/\$\('([A-Za-z]+)'\)/g)) used.add(m[1]);
  const lost = [...used].filter(i => !ids.has(i));
  const good = gi > 0 && wi > gi && /CC BY-SA 4\.0/.test(raw) && /MIT/.test(raw) && /bhl-playground/.test(raw) && !/<img|<video|src="https?:/.test(raw);
  check('7 index.html load order, credits, ids, no hot-linked media', good && !lost.length, `ids used ${used.size}, missing [${lost.join(', ')}]`);
}
// 8
{
  const S = await import('./saver.js'), plan = S.makePlan(7, 40), plan2 = S.makePlan(7, 40);
  let rep = 0; for (let i = 1; i < plan.length; i++) if (plan[i].kind === plan[i - 1].kind) rep++;
  const kinds = new Set(plan.slice(0, 8).map(p => p.kind));
  const calls = { n: 0 }, g = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (...a) => { calls.n++; return undefined; }), set: (t, k, v) => { t[k] = v; return true; } });
  let threw = null;
  for (const kind of S.KIND_NAMES) for (const u of [0, 0.3, 0.7, 1]) { try { S.drawShot(g, { kind, dur: 8, seed: 3 }, u, u * 8, S.bandRect(1200, 800, { t: 120, b: 160, w: 900 })); } catch (e) { threw = kind + ': ' + e.message; } }
  const r = S.bandRect(1200, 800, { t: 120, b: 160 });
  check('8 saver plan and shots', !rep && kinds.size === 4 && JSON.stringify(plan) === JSON.stringify(plan2) && !threw && calls.n > 400 && r.y >= 120 && r.y + r.h <= 800 - 160 + 1 && S.plateOf(plan[0]).title.length > 0,
    `repeats ${rep}, first 8 hold ${kinds.size} kinds, ${calls.n} draw calls, ${threw || 'no throw'}`);
}
// 9
{
  const vendor = fileURLToPath(new URL('../../vendor/three@0.160.0/', here));
  const code = `
    import vm from 'vm'; import fs from 'fs'; import path from 'path';
    const V = ${JSON.stringify(vendor)}, cache = new Map();
    function resolve(spec, from) {
      if (spec === 'three') return V + 'build/three.module.js';
      if (spec.startsWith('three/addons/')) return V + 'examples/jsm/' + spec.slice(13);
      return path.resolve(path.dirname(from), spec);
    }
    async function load(file) {
      if (cache.has(file)) return cache.get(file);
      const m = new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { identifier: file, initializeImportMeta(meta) { meta.url = 'file://' + file; } });
      cache.set(file, m); return m;
    }
    const linker = async (spec, ref) => load(resolve(spec, ref.identifier));
    for (const f of process.argv.slice(1)) { const m = await load(f); if (m.status === 'unlinked') await m.link(linker); }
    console.log('linked', cache.size, 'modules');`;
  const files = ['main.js', 'robot3d.js', 'saver.js', '../mujoco-lab/render/renderer.js'].map(f => fileURLToPath(new URL(f, here)));
  const r = spawnSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', '--input-type=module', '-e', code, ...files], { encoding: 'utf8' });
  check('9 modules link (three r160 named imports)', r.status === 0, (r.stdout + r.stderr).trim().split('\n').filter(l => /linked|Error|error/.test(l)).slice(0, 3).join(' | '));
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
