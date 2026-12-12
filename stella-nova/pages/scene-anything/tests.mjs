// ============================================================================
//  SceneAnything  ·  tests.mjs — node tests
// ----------------------------------------------------------------------------
//  Run:  node stella-nova/pages/scene-anything/tests.mjs
//    1  sign test: known two-sided p values
//    2  Eq. 4 on hand-made records: every branch, and the fall-back of an
//       L2 candidate that fails F
//    3  the city world (seed 7) at the paper defaults: landmarks part by
//       part, houses fitted, most far houses recipe, some never seen
//    4  the Figure 2 note: at a0 = 0.3 %, w0 = 6 px, near houses reach L2
//       and every L2 candidate that fails F is terraced (sep < 0.5)
//    5  rule off: no L2, and L1 = the elements that pass S1
//    6  judges: at delta 0 and beta -0.5 the naive rule keeps most
//       candidates and the blind rule almost none; the blind rule is flat
//       in beta at delta 0.5
//    7  data.js: every decimal number in index.html is in data.js; the
//       "best" claims in the text hold in the tables
//    8  drawList gives finite primitives; pick() finds a landmark
//    9  module link: main.js links (lod-lab, world, judge, data) without
//       running
// ============================================================================
import fs from 'fs';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { makeWorld, measure, classify, drawList, pick, camera, project } from './world.js';
import { signTest, acceptCurve } from './judge.js';
import * as D from './data.js';

let fails = 0;
function check(name, ok, info) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!ok) fails++; }
const here = new URL('.', import.meta.url);
const THR = { ...D.LOD_DEFAULTS, a2: 0, m0: 0 };

// 1
{
  const a = signTest(9, 1), b = signTest(8, 0), c = signTest(5, 5), d = signTest(0, 0);
  check('1 sign test', Math.abs(a - 0.021484375) < 1e-12 && Math.abs(b - 0.0078125) < 1e-12 && c === 1 && d === 1, `9:1 ${a.toFixed(5)}, 8:0 ${b.toFixed(5)}, 5:5 ${c}`);
}
// 2
{
  const rec = (n, a, parts, iou) => ({ frames: Array.from({ length: n }, (_, i) => i), a: Array(n).fill(a), parts, iou: Array(n).fill(iou) });
  const world = { els: Array.from({ length: 5 }, () => ({ kind: 'house' })) };
  const M = [
    rec(5, 0.02, Array(20).fill(20), 0.8),   // L2
    rec(5, 0.02, Array(20).fill(20), 0.4),   // S1 S2, F fails -> L1
    rec(5, 0.005, Array(20).fill(5), 0.9),   // S1 only -> L1
    rec(1, 0.02, Array(20).fill(20), 0.9),   // |T| < n1 -> L0
    rec(0, 0, [], 0),                         // never seen -> L0, unseen
  ];
  const c = classify(world, M, THR);
  const lv = c.rows.map(r => r.level).join(''), pr = c.rows.map(r => r.proposed).join('');
  check('2 Eq. 4 branches', lv === '21100' && pr === '22100' && c.fellBack === 1 && c.unseen === 1, `levels ${lv}, proposed ${pr}, fell back ${c.fellBack}, unseen ${c.unseen}`);
}
// 3
const city = makeWorld('city', 7), CM = measure(city), C0 = classify(city, CM, THR);
{
  const by = k => C0.rows.filter((r, i) => city.els[i].kind === k);
  const lm2 = by('landmark').filter(r => r.level === 2).length, h1 = by('house').filter(r => r.level === 1).length, h0 = by('house').filter(r => r.level === 0).length;
  check('3 city at the defaults', lm2 >= 2 && h1 > 50 && h0 > h1 * 5 && C0.unseen > 100, `landmarks L2 ${lm2}/4, houses L1 ${h1}, L0 ${h0}, never seen ${C0.unseen}, counts ${C0.count}`);
}
// 4
{
  const c = classify(city, CM, { ...THR, a0: 0.3, w0: 6 });
  const hs = c.rows.map((r, i) => [r, city.els[i]]).filter(([, e]) => e.kind === 'house');
  const l2 = hs.filter(([r]) => r.level === 2).length, fell = c.rows.map((r, i) => [r, city.els[i]]).filter(([r]) => r.proposed === 2 && r.level === 1);
  check('4 Figure 2 note holds', l2 > 5 && fell.length > 0 && fell.every(([, e]) => e.sep < 0.5), `houses L2 ${l2}, fell back ${fell.length}, all terraced ${fell.every(([, e]) => e.sep < 0.5)}`);
}
// 5
{
  const c = classify(city, CM, THR, false);
  const s1 = c.rows.filter(r => r.S1).length;
  check('5 rule off', c.count[2] === 0 && c.count[1] === s1, `L2 ${c.count[2]}, L1 ${c.count[1]}, S1 ${s1}`);
}
// 6
{
  const [p0] = acceptCurve(-0.5, 35, [0], 400, 3);
  const [q0] = acceptCurve(0, 35, [0.5], 400, 4), [q1] = acceptCurve(-0.5, 35, [0.5], 400, 4), [q2] = acceptCurve(0.5, 35, [0.5], 400, 4);
  const flat = Math.max(q0[1], q1[1], q2[1]) - Math.min(q0[1], q1[1], q2[1]);
  check('6 judges: naive fooled, blind flat', p0[2] > 0.5 && p0[1] < 0.05 && flat < 0.12, `delta 0: naive ${p0[2].toFixed(2)}, blind ${p0[1].toFixed(2)}; blind at delta 0.5 over beta: ${[q0, q1, q2].map(q => q[1].toFixed(2)).join('/')}`);
}
// 7
{
  const html = fs.readFileSync(new URL('index.html', here), 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/<script[\s\S]*?<\/script>/g, '');
  const text = html.replace(/data-tex="[^"]*"/g, '').replace(/<[^>]+>/g, ' ');
  const tex = (html.match(/data-tex="[^"]*"/g) || []).join(' ');
  const src = fs.readFileSync(new URL('data.js', here), 'utf8');
  const have = new Set((src.match(/\d+\.\d+/g) || []).map(Number));
  const names = ['5.5', '3.1', '2.1', '4.1', '3.5', '6.1'];   // model versions in names
  const missing = [...new Set((text + ' ' + tex).match(/\b\d+\.\d+\b/g) || [])].filter(s => !have.has(Number(s)) && !names.includes(s) && !['0.3'].includes(s));
  const ours = r => r[0] === 'SceneAnything';
  const t1 = D.T1.rows.find(ours)[1], others = D.T1.rows.filter(r => !ours(r));
  const lpipsBest = others.every(r => r[1][0] > t1[0]), dinoTie = t1[1] === Math.max(...others.map(r => r[1][1])), novel = others.every(r => r[1][2] <= 0.38) && t1[2] === 0.53;
  const t2 = D.T2.rows[1][1].every((v, j) => v < D.T2.rows[0][1][j]);
  const dir = D.DIRECT.rows.find(ours)[1], dirBest = D.DIRECT.rows.filter(r => !ours(r)).every(r => r[1][0] > dir[0] && r[1][1] < dir[1]);
  check('7 numbers in the text are in data.js; claims hold', !missing.length && lpipsBest && dinoTie && novel && t2 && dirBest,
    `missing [${missing.join(', ')}]; T1 LPIPS best ${lpipsBest}, DINO tie ${dinoTie}, novel ${novel}; T2 ${t2}; direct ${dirBest}`);
}
// 8
{
  let ok = true, n = 0;
  for (const mode of ['render', 'levels']) for (const t of [0, 23, 47]) for (const p of drawList(city, C0, t, mode)) {
    n++;
    const nums = p.t === 'poly' ? p.p : p.t === 'grad' ? [p.y0, p.y1] : [p.x, p.y, p.w ?? p.rx, p.h ?? p.ry];
    if (!nums.every(Number.isFinite)) ok = false;
  }
  const lm = city.els.find(e => e.kind === 'landmark'), C = camera(city, 0), q = project(C, lm.x, lm.h * 0.5, lm.z);
  const id = pick(city, 0, q[0], q[1]);
  check('8 draw list finite; pick finds a landmark', ok && city.els[id] && city.els[id].kind === 'landmark', `${n} primitives; picked #${id} ${city.els[id] && city.els[id].kind}`);
}
// 9
{
  const code = `
    import vm from 'vm'; import fs from 'fs'; import path from 'path';
    const cache = new Map();
    async function load(file) {
      if (cache.has(file)) return cache.get(file);
      const m = new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { identifier: file, initializeImportMeta(meta) { meta.url = 'file://' + file; } });
      cache.set(file, m); return m;
    }
    const linker = async (spec, ref) => load(path.resolve(path.dirname(ref.identifier), spec));
    for (const f of process.argv.slice(1)) { const m = await load(f); if (m.status === 'unlinked') await m.link(linker); }
    console.log('linked', cache.size, 'modules');`;
  const files = ['main.js', 'equations.js'].map(f => fileURLToPath(new URL(f, here)));
  const r = spawnSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', '--input-type=module', '-e', code, ...files], { encoding: 'utf8' });
  check('9 modules link', r.status === 0, (r.stdout + r.stderr).trim().split('\n').filter(l => /linked|Error|error/.test(l)).slice(0, 3).join(' | '));
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
