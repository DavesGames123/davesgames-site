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
//    9  saver hook: shots last 5 to 12 s, the plot stays in the plate band,
//       enter/exit leave no canvas or class behind (stub 2D context, no pixels)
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
{ // 9
  const src = rd('main.js'), i = src.indexOf('/* ---------- screensaver hook');
  const code = src.slice(i, src.lastIndexOf('}')).replace(/import\('\.\.\/\.\.\/lib\/saver-clear\.js'\)/, 'PLATE');
  const W = 1280, H = 800, T = 0.2 * H, B = 0.2 * H;
  const calls = { y: [], x: [], strokes: 0, coral: 0 };
  const g2 = { addColorStop() {} };
  const ctx2d = new Proxy({}, { get: (t, k) => {
    if (k === 'moveTo' || k === 'lineTo') return (x, y) => { calls.x.push(x); calls.y.push(y); };
    if (k === 'stroke') return () => { calls.strokes++; };
    if (k === 'createRadialGradient') return () => g2;
    if (k in t) return t[k]; return () => {};
  }, set: (t, k, v) => { t[k] = v; if (k === 'strokeStyle' && /255,106,77/.test(v)) calls.coral++; return true; } });
  const body = []; const classes = new Set();
  const cv = { id: '', width: 0, height: 0, getContext: () => ctx2d, remove() { body.splice(body.indexOf(cv), 1); } };
  const sandbox = {
    LF, Math, Number, Object, Array, Promise, performance: { now: () => 0 }, innerWidth: W, innerHeight: H, devicePixelRatio: 1,
    document: { documentElement: { classList: { add: c => classes.add(c), remove: c => classes.delete(c) } }, createElement: () => cv, body: { appendChild: c => body.push(c) } },
    addEventListener() {}, removeEventListener() {}, requestAnimationFrame: f => { sandbox._raf = f; return 1; }, cancelAnimationFrame() {},
    setTimeout, clearTimeout, window: {}, PLATE: Promise.resolve({ plateBand: () => ({ t: T, b: B, w: W }) }),
  };
  const vm = await import('node:vm');
  vm.createContext(sandbox);
  const api = vm.runInContext(`(function(){${code}\n;return { snSaver: window.snSaver, ghMakeShot, ghRng };})()`, sandbox);
  await Promise.resolve(); await Promise.resolve();
  const r = api.ghRng(42), durs = [], zeros = [];
  for (let k = 0; k < 20; k++) { const s = api.ghMakeShot(r); durs.push(s.dur); zeros.push(s.zeros.length); }
  const okDur = durs.every(d => d >= 5000 && d <= 12000);
  const ret = api.snSaver.enter({ seed: 7, calm: 0.5 });
  let t = 0; const err = [];
  try { for (let f = 0; f < 400; f++) { t += 25; const fn = sandbox._raf; fn(t); } } catch (e) { err.push(e.message); }
  const curveY = calls.y.slice(); // all moveTo/lineTo points, plot and axes
  const within = curveY.length > 1000 && curveY.every(y => y >= T - 7 && y <= H - B + 7);
  const entered = body.length === 1 && classes.has('gh-saver') && ret.canvas === cv;
  api.snSaver.exit();
  check('9 saver hook', okDur && !err.length && within && entered && calls.strokes > 0 && calls.coral > 0 && body.length === 0 && !classes.size && zeros.some(z => z > 3),
    `20 shots ${Math.min(...durs).toFixed(0)}-${Math.max(...durs).toFixed(0)} ms, zeros per shot ${Math.min(...zeros)}-${Math.max(...zeros)}, ${calls.strokes} strokes, coral rings ${calls.coral}, y in [${curveY.reduce((a, b) => Math.min(a, b), 1e9).toFixed(0)}, ${curveY.reduce((a, b) => Math.max(a, b), -1e9).toFixed(0)}] of band [${T}, ${H - B}], errors [${err}]`);
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
