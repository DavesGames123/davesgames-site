// ============================================================================
//  SceneAnything  ·  tests.mjs — node tests
// ----------------------------------------------------------------------------
//  Run:  node stella-nova/pages/scene-anything/tests.mjs
//    1  sign test: known two-sided p values
//    2  Eq. 4 on hand-made records: every branch, the fall-back of an L2
//       candidate that fails F, and parts that follow their building
//    3  the measured records at the paper defaults: three buildings L2
//    4  the Figure 6 caption: w0 = 7 px lifts the nearest left house, and
//       tau above 0.79 sends the passage back to L1
//    5  rule off: no L2, and L1 = the buildings that pass S1
//    6  judges: at delta 0 and beta -0.5 the naive rule keeps most
//       candidates and the blind rule almost none; the blind rule is flat
//       in beta at delta 0.5
//    7  data.js: every decimal number in index.html is in data.js; the
//       "best" claims in the text hold in the tables
//    8  every image exists and is in use, every id of main.js is in
//       index.html, figures are in order, record counts match data.js
//    9  module link: main.js links (viewer, lod, judge, data) without
//       running
// ============================================================================
import fs from 'fs';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { classify } from './lod.js';
import { ELEMENTS, SEQ } from './lod-data.js';
import { signTest, acceptCurve } from './judge.js';
import * as D from './data.js';

let fails = 0;
function check(name, ok, info) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!ok) fails++; }
const here = new URL('.', import.meta.url);
const THR = { ...D.LOD_DEFAULTS };

// 1
{
  const a = signTest(9, 1), b = signTest(8, 0), c = signTest(5, 5), d = signTest(0, 0);
  check('1 sign test', Math.abs(a - 0.021484375) < 1e-12 && Math.abs(b - 0.0078125) < 1e-12 && c === 1 && d === 1, `9:1 ${a.toFixed(5)}, 8:0 ${b.toFixed(5)}, 5:5 ${c}`);
}
// 2
{
  const rec = (n, a, w, F) => ({ k: 'b', n: '', f: Array.from({ length: n }, (_, i) => i), a: Array(n).fill(a), w, m: 20, F });
  const c = classify([rec(5, 2, 20, 0.8), rec(5, 2, 20, 0.4), rec(5, 0.5, 5, 0.9), rec(1, 2, 20, 0.9), { k: 'window', p: 0, T: 5, s: 0.2 }, { k: 'window', p: 0, T: 5, s: 0.01 }, { k: 'window', p: 1, T: 5, s: 0.2 }], THR);
  const lv = c.rows.map(r => r.level).join(' '), pr = c.rows.slice(0, 4).map(r => r.proposed).join('');
  check('2 Eq. 4 branches, and parts follow their building', lv === '2 1 1 0 1 0 -1' && pr === '2210' && c.fellBack === 1, `levels ${lv}, proposed ${pr}, fell back ${c.fellBack}`);
}
// 3
{
  const c = classify(ELEMENTS, THR), of = l => ELEMENTS.filter((e, i) => e.k === 'b' && c.rows[i].level === l).map(e => e.n).join(', ');
  check('3 the shot at the paper defaults', of(2) === 'Hermitage Theatre, Old Hermitage, passage' && of(0) === '', `L2: ${of(2)}; L1: ${of(1)}`);
}
// 4
{
  const at = (n, t) => classify(ELEMENTS, { ...THR, ...t }).rows[ELEMENTS.findIndex(e => e.n === n)].level;
  const l2 = t => classify(ELEMENTS, { ...THR, ...t }).count[2];
  check('4 Figure 6 caption holds', at('left house A', {}) === 1 && at('left house A', { w0: D.OURS.w0Demo }) === 2 && l2({ w0: D.OURS.w0Demo }) === 4 && at('passage', { tau: 0.79 }) === 2 && at('passage', { tau: 0.8 }) === 1,
    `house A L${at('left house A', {})} -> L${at('left house A', { w0: D.OURS.w0Demo })}; passage L${at('passage', { tau: 0.79 })} -> L${at('passage', { tau: 0.8 })}`);
}
// 5
{
  const c = classify(ELEMENTS, THR, false), s1 = ELEMENTS.filter((e, i) => e.k === 'b' && c.rows[i].S1).length;
  check('5 rule off', c.count[2] === 0 && c.count[1] === s1 && c.parts[0] + c.parts[1] === 0, `L1 ${c.count[1]}, S1 ${s1}`);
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
  const html = fs.readFileSync(new URL('index.html', here), 'utf8').replace(/<!--[\s\S]*?-->/g, ''), js = fs.readFileSync(new URL('main.js', here), 'utf8');
  const imgs = [...html.matchAll(/src="(img\/[^"]+)"/g)].map(m => m[1]).concat(Object.values(D.STAGE_ART).map(a => `img/${a[0]}.webp`), SEQ.flatMap(i => ['v', 'r', 'm'].map(k => `img/${k}${String(i).padStart(2, '0')}.webp`)));
  const lost = [...new Set(imgs)].filter(f => !fs.existsSync(new URL(f, here)));
  const used = new Set([...new Set(imgs)].map(f => f.slice(4))), idle = fs.readdirSync(new URL('img/', here)).filter(f => !used.has(f));
  const htmlIds = new Set([...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]));
  const noId = [...js.matchAll(/\$\('([A-Za-z]+)'\)/g)].map(m => m[1]).filter(i => !htmlIds.has(i));
  const figs = [...html.matchAll(/<figure id="fig(\d+)"[\s\S]*?<b>Figure (\d+)\.<\/b>/g)].every((m, i) => +m[1] === i + 1 && +m[2] === i + 1);
  const O = D.OURS, buildings = ELEMENTS.filter(e => e.k === 'b').length;
  check('8 images, ids, figure numbers, record counts', !lost.length && !idle.length && !noId.length && figs && buildings === O.buildings && ELEMENTS.length - buildings === O.parts && ELEMENTS.every(e => e.k !== 'b' || e.f.length === e.a.length),
    `${new Set(imgs).size} images, lost [${lost}], unused [${idle}], ids missing [${noId}], figures in order ${figs}`);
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
