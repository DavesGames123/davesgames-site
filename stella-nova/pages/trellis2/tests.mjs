// ============================================================================
//  TRELLIS.2  ·  tests.mjs — node tests
// ----------------------------------------------------------------------------
//  Run:  node stella-nova/pages/trellis2/tests.mjs
//    1  closestOnTri and solveQEF on known cases
//    2  round trip: every shape at N = 48 comes back within 0.06 voxel
//       both ways (chamfer)
//    3  enclosed parts: the field foil loses the ring and bead in the
//       bottle (source -> field > 1 voxel), O-Voxel keeps them
//    4  open surfaces: the rebuilt leaves keep open edges, and the
//       boundary term does not make the rim worse
//    5  non-manifold: the rebuilt book has edges with 3 or more triangles
//    6  materials: the bottle has glass voxels (alpha < 0.3) and metal
//       voxels; every rebuilt vertex channel is in [0, 1]
//    7  data.js: every decimal number in index.html is in data.js; the
//       "best" claims in the text hold in the tables
//    8  module link: main.js (with lab3d.js) and viewer.js link against the
//       vendored three r160 (named imports exist), without running
// ============================================================================
import fs from 'fs';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { SHAPES } from './shapes.js';
import { toOVoxel, fromOVoxel, fieldMesh, chamfer, scaleMesh, closestOnTri, solveQEF } from './ovoxel.js';
import * as D from './data.js';

let fails = 0;
function check(name, ok, info) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!ok) fails++; }
const here = new URL('.', import.meta.url);
const N = 48;
const edgeUse = M => { const c = new Map(); for (let t = 0; t < M.idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = M.idx[t + e], b = M.idx[t + (e + 1) % 3], k = Math.min(a, b) + ',' + Math.max(a, b); c.set(k, (c.get(k) || 0) + 1); } return c; };

// 1
{
  const q = closestOnTri([0.2, 0.2, 5], [0, 0, 0], [1, 0, 0], [0, 1, 0]);
  const q2 = closestOnTri([2, -1, 0], [0, 0, 0], [1, 0, 0], [0, 1, 0]);
  const x = solveQEF([2, 0, 0, 3, 0, 4], [2, 6, 8]);
  check('1 closest point and QEF solve', Math.hypot(q[0] - 0.2, q[1] - 0.2, q[2]) < 1e-9 && Math.hypot(q2[0] - 1, q2[1], q2[2]) < 1e-9 && Math.hypot(x[0] - 1, x[1] - 2, x[2] - 2) < 1e-9,
    `face ${q.map(v => v.toFixed(2))}, vertex ${q2.map(v => v.toFixed(2))}, solve ${x.map(v => v.toFixed(2))}`);
}
// 2
const RT = {};
{
  let ok = true, info = [];
  for (const k of Object.keys(SHAPES)) {
    const O = toOVoxel(SHAPES[k], N), R = fromOVoxel(O), c = chamfer(scaleMesh(SHAPES[k], N), R, 2000);
    RT[k] = { O, R, c };
    if (!(c.ab < 0.06 && c.ba < 0.06)) ok = false;
    info.push(`${k} ${c.ab.toFixed(3)}/${c.ba.toFixed(3)}`);
  }
  check('2 round trip within 0.06 voxel', ok, info.join(', '));
}
// 3
{
  const F = fieldMesh(SHAPES.bottle, N), c = chamfer(scaleMesh(SHAPES.bottle, N), F, 2000);
  check('3 field foil loses the enclosed parts', c.ab > 1 && RT.bottle.c.ab < 0.05, `field source->result ${c.ab.toFixed(2)} voxel, O-Voxel ${RT.bottle.c.ab.toFixed(3)}`);
}
// 4
{
  const open = [...edgeUse(RT.leaves.R).values()].filter(n => n === 1).length;
  const O2 = toOVoxel(SHAPES.leaves, N, { boundary: false }), R2 = fromOVoxel(O2), c2 = chamfer(scaleMesh(SHAPES.leaves, N), R2, 2000);
  check('4 open surfaces keep open edges; boundary term helps', open > 50 && RT.leaves.c.mean <= c2.mean + 1e-9,
    `${open} open edges; mean chamfer with ${RT.leaves.c.mean.toFixed(4)}, without ${c2.mean.toFixed(4)}`);
}
// 5
{
  const nm = [...edgeUse(RT.book.R).values()].filter(n => n >= 3).length;
  check('5 non-manifold edges survive in the book', nm > 10, `${nm} edges with 3+ triangles`);
}
// 6
{
  const O = RT.bottle.O;
  let glass = 0, metal = 0;
  for (let n = 0; n < O.count; n++) { if (O.mat[6 * n + 5] < 0.3) glass++; if (O.mat[6 * n + 3] > 0.9) metal++; }
  let inRange = true;
  for (const k of Object.keys(RT)) for (const v of RT[k].R.attr) if (!(v >= -1e-6 && v <= 1 + 1e-6)) inRange = false;
  check('6 materials: glass and metal voxels, channels in range', glass > 100 && metal > 50 && inRange, `${glass} glass, ${metal} metal voxels of ${O.count}; in range ${inRange}`);
}
// 7
{
  const html = fs.readFileSync(new URL('index.html', here), 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/data-tex="[^"]*"/g, '').replace(/<script[\s\S]*?<\/script>/g, '');
  const text = html.replace(/<[^>]+>/g, ' ');
  const src = fs.readFileSync(new URL('data.js', here), 'utf8');
  const have = new Set((src.match(/\d+\.\d+/g) || []).map(Number));
  const missing = [...new Set(text.match(/\b\d+\.\d+\b/g) || [])].filter(s => !have.has(Number(s)) && !['3.1', '3.2', '0.75', '0.5', '0.05'].includes(s));
  const t2 = D.T2.rows.find(r => r[0] === 'TRELLIS.2')[1];
  const bestT2 = D.T2.cols.every((c, j) => D.T2.rows.every(r => r[1][j] == null || r[1][j] <= t2[j]));
  const ours = D.T1.rows.find(r => r[0] === 'TRELLIS.2 1024');
  const bestT1 = D.T1.rows.every(r => r[9] <= ours[9] && r[5] >= ours[5]);
  const nextMD = Math.min(...D.T1.rows.filter(r => !r[0].startsWith('TRELLIS.2')).map(r => r[5]));
  const t3 = D.T3.rows;
  const ratio16 = t3[1][1][2] / t3[0][1][2], ratio32 = t3[4][1][2] / t3[3][1][2];
  check('7 numbers in the text are in data.js; claims hold', !missing.length && bestT2 && bestT1 && nextMD === 0.3132 && Math.round((ratio16 - 1) * 100) === 69 && Math.abs(ratio32 - 5.26) < 0.01,
    `missing [${missing.join(', ')}]; T2 best ${bestT2}; T1 best ${bestT1}; next MD ${nextMD}; MD x${ratio16.toFixed(2)} / x${ratio32.toFixed(2)}`);
}
// 8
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
  const files = ['main.js', 'viewer.js'].map(f => fileURLToPath(new URL(f, here)));
  const r = spawnSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', '--input-type=module', '-e', code, ...files], { encoding: 'utf8' });
  check('8 modules link against three r160', r.status === 0, (r.stdout + r.stderr).trim().split('\n').filter(l => /linked|Error|error/.test(l)).slice(0, 3).join(' | '));
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
