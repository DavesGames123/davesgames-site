// ============================================================================
//  GRH proof explorer  ·  tests.mjs — node tests
// ----------------------------------------------------------------------------
//  Run:  node stella-nova/pages/grh-explorer/tests.mjs
//    1  math.js: zeta(2) = pi^2/6 to 1e-12, zeta(1/2) = -1.4603545088
//    2  math.js: the first zeta zeros 14.1347, 21.0220, 25.0109 (1e-3)
//    3  math.js: the first zeros of L(s, chi_-4): 6.0209, 10.2438 (1e-3)
//    4  data/manifest.json lists 796 files in the groups of groups.json
//    5  every data/code/*.json chunk parses and holds every manifest path
//    6  decls.json is an array of arrays that names a manifest module
//    7  node --check on main.js and math.js
//    8  files: LICENSE and NOTICE exist; index.html has no artifact meta
// ============================================================================
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const rd = f => fs.readFileSync(path.join(here, f), 'utf8');
let fails = 0;
function check(name, ok, info) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!ok) fails++; }

await import('./math.js');
const LF = globalThis.LF;

{ // 1
  const z2 = LF.L(2, 0, [[1, 0]], 30)[0], zh = LF.L(0.5, 0, [[1, 0]], 30)[0];
  check('1 zeta values', Math.abs(z2 - Math.PI ** 2 / 6) < 1e-12 && Math.abs(zh + 1.4603545088) < 1e-9,
    `zeta(2)-pi^2/6 = ${(z2 - Math.PI ** 2 / 6).toExponential(2)}, zeta(1/2) = ${zh.toFixed(10)}`);
}
{ // 2
  const z = LF.zeros([[1, 0]], 26), want = [14.1347, 21.0220, 25.0109];
  check('2 zeta zeros', want.every((w, i) => z[i] !== undefined && Math.abs(z[i] - w) < 1e-3), z.map(v => v.toFixed(4)).join(' '));
}
{ // 3
  const chi = LF.characters(4)[1], z = LF.zeros(chi, 11), want = [6.0209, 10.2438];
  check('3 L(s,chi_-4) zeros', z.length >= 2 && want.every((w, i) => Math.abs(z[i] - w) < 1e-3), z.map(v => v.toFixed(4)).join(' '));
}
const MAN = JSON.parse(rd('data/manifest.json')), GR = JSON.parse(rd('data/groups.json'));
{ // 4
  const groups = new Set(MAN.map(f => f.g)), listed = Object.keys(GR);
  check('4 manifest', MAN.length === 796 && listed.every(g => groups.has(g)) && groups.size === listed.length,
    `${MAN.length} files, ${groups.size} groups`);
}
{ // 5
  const files = fs.readdirSync(path.join(here, 'data/code')).filter(f => f.endsWith('.json'));
  const have = new Set(); let bad = 0;
  for (const f of files) {
    try { const arr = JSON.parse(rd('data/code/' + f)); for (const [p, t] of arr) { if (typeof t !== 'string') bad++; have.add(p); } } catch { bad++; }
  }
  const missing = MAN.filter(f => !have.has(f.p)).map(f => f.p);
  check('5 code chunks', files.length === 38 && bad === 0 && missing.length === 0 && have.size === MAN.length,
    `${files.length} chunks, ${have.size} paths, missing ${missing.length}, bad ${bad}`);
}
{ // 6
  const D = JSON.parse(rd('data/decls.json'));
  check('6 decls', Array.isArray(D) && D.length > 1000 && D.every(d => Array.isArray(d) && typeof d[0] === 'string'), `${D.length} declarations`);
}
{ // 7
  const r = ['main.js', 'math.js'].map(f => spawnSync(process.execPath, ['--check', path.join(here, f)]).status);
  check('7 node --check', r.every(s => s === 0), 'main.js math.js');
}
{ // 8
  const h = rd('index.html');
  check('8 files', fs.existsSync(path.join(here, 'LICENSE')) && fs.existsSync(path.join(here, 'NOTICE')) && !/claude:search/.test(h) && /<title>GRH proof explorer — Stella Nova · davesgames\.io<\/title>/.test(h));
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
