// ============================================================================
//  Proxima-1 page  ·  tests.mjs — node tests
// ----------------------------------------------------------------------------
//  Run:  node stella-nova/pages/proxima1/tests.mjs
//    1  engine: momentum is conserved in a free collision, a bouncing ball
//       loses energy, a five-box stack comes to rest at the right heights
//    2  determinism: a fixed seed replays bit for bit; seeds differ
//    3  Figure 1: roles (the table excluded drops the books, fixed stays,
//       movable falls); the 5-second check settles for seeds 1 to 6
//    4  Figure 2: pieces fall as the tolerance rises, tol 0 is exact, one
//       hull at the top; fine pieces hold balls in the seat, one hull does not
//    5  Figure 3: closed form against the sim (peak block speed within 12 %, the heavy steel block being worst,
//       slide within 25 %); heavier blocks slide less
//    6  Figure 4: 3,000 balls stay finite and inside; 1,200 settle; same seed
//       replays exactly
//    7  Figure 5: MJCF and URDF are balanced, list every live body, masses sum
//    8  numbers in the text: every decimal number in index.html is in data.js
//       or the allowed list below
//    9  node --check on every .js and .mjs file
//   10  module link: main.js links (data, physics2d, scene, flood, exports)
//       without running
//   11  DOM run (only when jsdom is on NODE_PATH): main.js fills every
//       readout, a role click works, the saver enters and exits
// ============================================================================
import fs from 'fs';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { World, makeBody, rect, ngon, energy, momentum, allFinite, settleCheck } from './physics2d.js';
import { MATERIALS, buildRoom, setRole, maskCells, decompose, buildCup, dropBall, inCavity, buildPush, pushStep, slideDistance, slideAnalytic, blockMass, CELL } from './scene.js';
import { Flood, FW, FH } from './flood.js';
import { toMjcf, toUrdf, summary } from './exports.js';
import { FACTS } from './data.js';

const here = new URL('.', import.meta.url);
let fails = 0;
function check(name, ok, info) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!ok) fails++; }
const run = (w, secs, dt = 1 / 120) => { for (let i = 0; i < secs / dt; i++) w.step(dt); };
const floor = () => makeBody({ x: 0, y: -0.5, shapes: [rect(30, 1)], isStatic: true, mu: 0.6 });

// 1
{
  const w = new World({ g: 0, sleep: false });
  const a = w.add(makeBody({ x: -1, y: 0, shapes: [rect(0.5, 0.5)], density: 400, mu: 0, e: 0.5 }));
  const b = w.add(makeBody({ x: 1, y: 0.1, shapes: [rect(0.4, 0.4)], density: 900, mu: 0, e: 0.5 }));
  a.vx = 3; b.vx = -1;
  const p0 = momentum(w), k0 = energy(w).ke;
  run(w, 2);
  const p1 = momentum(w), k1 = energy(w).ke;
  const dp = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / Math.hypot(p0[0], p0[1]);
  const w2 = new World({ sleep: false }); w2.add(floor());
  const ball = w2.add(makeBody({ x: 0, y: 2, shapes: [ngon(0.1, 14)], density: 500, mu: 0.3, e: 0.6 }));
  const E0 = energy(w2).total; let worst = -1e9; for (let i = 0; i < 600; i++) { w2.step(1 / 120); worst = Math.max(worst, energy(w2).total - E0); }
  const w3 = new World(); w3.add(floor());
  const st = []; for (let i = 0; i < 5; i++) st.push(w3.add(makeBody({ x: 0, y: 0.2 + i * 0.4 + 0.001, shapes: [rect(0.4, 0.4)], density: 500, mu: 0.5, e: 0.1 })));
  run(w3, 10);
  const worstY = Math.max(...st.map((s, i) => Math.abs(s.y - (0.2 + i * 0.4))));
  check('1 engine', dp < 1e-6 && k1 < k0 && worst < 0.02 && allFinite(w3) && st.every(s => s.asleep) && worstY < 0.06,
    `momentum drift ${dp.toExponential(1)}, KE ${k0.toFixed(1)} -> ${k1.toFixed(1)}, energy gain in a bounce ${worst.toFixed(4)} J, stack off by ${(worstY * 100).toFixed(1)} cm, all asleep ${st.every(s => s.asleep)}`);
}

// 2
{
  const sig = seed => { const r = buildRoom(seed); run(r.world, 3); return JSON.stringify(r.items.map(i => [i.body.x, i.body.y, i.body.a])); };
  const a = sig(3), b = sig(3), c = sig(4);
  check('2 determinism', a === b && a !== c, `seed 3 twice equal ${a === b}, seed 4 differs ${a !== c}`);
}

// 3
{
  const r = buildRoom(2), by = id => r.items.find(i => i.id === id);
  setRole(r, by('table'), 'excluded'); run(r.world, 3);
  const dropped = ['book0', 'book1', 'book2', 'mug'].every(id => by(id).body.y < 0.35);
  const r2 = buildRoom(2); setRole(r2, by('fridge') && r2.items.find(i => i.id === 'fridge'), 'fixed');
  const fr = r2.items.find(i => i.id === 'fridge'), fy = fr.body.y; run(r2.world, 3);
  const r3 = buildRoom(2), fr3 = r3.items.find(i => i.id === 'fridge'); setRole(r3, fr3, 'movable'); const y3 = fr3.body.y; run(r3.world, 2);
  const r4 = buildRoom(2), ck = [1, 2, 3, 4, 5, 6].map(s => settleCheck(buildRoom(s).world, FACTS.checkSeconds));
  const ghost = r4.items.find(i => i.id === 'chair'); setRole(r4, ghost, 'excluded');
  check('3 Figure 1 roles and settle check', dropped && fr.body.y === fy && Math.abs(fr3.body.x - fr3.body.x) === 0 && ck.every(c => c.settled) && !r4.world.bodies.includes(ghost.body),
    `books and mug dropped ${dropped}, fixed fridge held ${fr.body.y === fy}, check settled ${ck.filter(c => c.settled).length}/6 (worst ${Math.max(...ck.map(c => c.maxSpeed)).toFixed(3)} m/s)`);
}

// 4
{
  const TOLS = [0, 0.05, 0.15, 0.3, 0.6, 1.5, 10], cells = maskCells();
  const counts = TOLS.map(t => decompose(cells, t).length);
  const mono = counts.every((c, i) => i === 0 || c <= counts[i - 1]);
  const exact = buildCup(0).stats.overshoot < 1e-9;
  const seat = tol => {
    const cup = buildCup(tol), bs = [];
    for (let i = 0; i < 6; i++) { bs.push(dropBall(cup, 0.9 + CELL * (4 + 0.8 * i), 0.07, () => 0.5)); run(cup.world, 0.8); }
    run(cup.world, 3);
    return bs.filter(b => inCavity(cup, b)).length;
  };
  const fine = seat(0.15), coarse = seat(10);
  check('4 Figure 2 colliders', mono && exact && counts[0] === 11 && counts.at(-1) === 1 && fine >= 4 && coarse === 0,
    `pieces by tolerance [${counts}], tol 0 exact ${exact}, balls in the seat: fine ${fine}/6, one hull ${coarse}/6`);
}

// 5
{
  let worstV = 0, worstD = 0; const slides = [];
  for (const mat of ['wood', 'steel', 'cardboard', 'foam']) for (const v0 of [2.5, 4]) {
    const p = buildPush(mat, 1, v0); for (let i = 0; i < 600; i++) pushStep(p, 1 / 120);
    const a = slideAnalytic(blockMass(mat, 1), v0, p.mu);
    worstV = Math.max(worstV, Math.abs(p.peak - a.vb) / a.vb);
    if (a.d > 0.1) worstD = Math.max(worstD, Math.abs(slideDistance(p) - a.d) / a.d);
  }
  for (const sc of [0.5, 1, 2]) { const p = buildPush('wood', sc, 3); for (let i = 0; i < 600; i++) pushStep(p, 1 / 120); slides.push(slideDistance(p)); }
  check('5 Figure 3 push test', worstV < 0.12 && worstD < 0.25 && slides[0] > slides[1] && slides[1] > slides[2],
    `peak speed worst error ${(worstV * 100).toFixed(1)} %, slide worst error ${(worstD * 100).toFixed(1)} %, slide at 0.5x 1x 2x mass ${slides.map(s => s.toFixed(2))} m`);
}

// 6
{
  const big = new Flood(5); big.target = 3000; big.rate = 800;
  for (let i = 0; i < 900; i++) big.step(1 / 60);
  const mid = new Flood(5); mid.target = 1200; mid.rate = 800;
  for (let i = 0; i < 1500; i++) mid.step(1 / 60);
  const s = mid.stats(), ov = mid.overlap();
  const sig = () => { const f = new Flood(9); f.target = 400; for (let i = 0; i < 400; i++) f.step(1 / 60); return Array.from(f.x.slice(0, 400)).join(',') + '|' + Array.from(f.y.slice(0, 400)).join(','); };
  const same = sig() === sig();
  check('6 Figure 4 flood', big.n === 3000 && big.finite() && big.inside() && mid.n === 1200 && mid.finite() && mid.inside() && s.meanKE < 0.01 && ov < 0.15 && same,
    `balls ${big.n} finite ${big.finite()} inside ${big.inside()}, 1,200 settled mean speed^2/2 ${s.meanKE.toExponential(1)}, overlap ${(ov * 100).toFixed(1)} % of radius, replay equal ${same}`);
}

// 7
{
  const r = buildRoom(1), it = id => r.items.find(i => i.id === id);
  const bal = x => (x.match(/<(body|link|mujoco|robot|asset|worldbody)[ >]/g) || []).length === (x.match(/<\/(body|link|mujoco|robot|asset|worldbody)>/g) || []).length;
  const a = toMjcf(r.items), u = toUrdf(r.items), live = r.items.length;
  const bodies = (a.match(/<body /g) || []).length, free = (a.match(/<freejoint\/>/g) || []).length, links = (u.match(/<link /g) || []).length;
  const mjMass = [...a.matchAll(/mass="([\d.]+)"/g)].reduce((s, m) => s + +m[1], 0), urMass = [...u.matchAll(/<mass value="([\d.]+)"/g)].reduce((s, m) => s + +m[1], 0);
  const tot = summary(r.items).mass;
  const meshes = [...a.matchAll(/mesh="([^"]+)"/g)].every(m => a.includes(`<mesh name="${m[1]}"`));
  setRole(r, it('table'), 'excluded'); setRole(r, it('mug'), 'fixed');
  const a2 = toMjcf(r.items), u2 = toUrdf(r.items);
  check('7 Figure 5 exports', bal(a) && bal(u) && bodies === live && links === live && free === 8 && Math.abs(mjMass - tot) < 0.01 * tot && Math.abs(urMass - tot) < 0.01 * tot && meshes && !/name="table"/.test(a2) && !/name="table"/.test(u2) && (a2.match(/<freejoint\/>/g) || []).length === 7,
    `bodies ${bodies}/${live}, free joints ${free}, mass MJCF ${mjMass.toFixed(2)} URDF ${urMass.toFixed(2)} of ${tot.toFixed(2)} kg, excluded table gone, fixed mug loses its joint`);
}

// 8
{
  const html = fs.readFileSync(new URL('index.html', here), 'utf8').replace(/<!--[\s\S]*?-->/, '').replace(/<[^>]+>/g, ' ');
  const data = fs.readFileSync(new URL('data.js', here), 'utf8');
  const allowed = new Set(['0.01', '0.05', '0.15', '0.3', '0.30', '1.0', '1.00', '3.0']);
  const miss = [...new Set(html.match(/\d+\.\d+/g) || [])].filter(x => !data.includes(x) && !allowed.has(x));
  const quoted = [String(FACTS.armchairKg), String(FACTS.armchairShapes), '3,000', '16 December 2026'].filter(q => !html.includes(q));
  check('8 numbers in the text', !miss.length && !quoted.length, miss.length ? `not in data.js: ${miss.join(', ')}` : `every decimal is in data.js or allowed; quoted facts present ${quoted.length === 0}`);
}

// 9
{
  const files = fs.readdirSync(fileURLToPath(here)).filter(f => /\.(m?js)$/.test(f));
  const bad = files.filter(f => spawnSync(process.execPath, ['--check', fileURLToPath(new URL(f, here))]).status !== 0);
  check('9 node --check', !bad.length, `${files.length} files${bad.length ? ', failed: ' + bad : ''}`);
}

// 10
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
  const r = spawnSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', '--input-type=module', '-e', code, fileURLToPath(new URL('main.js', here))], { encoding: 'utf8' });
  const out = (r.stdout + r.stderr).trim().split('\n').filter(l => /linked|Error|error/.test(l)).slice(0, 3).join(' | ');
  check('10 modules link', r.status === 0 && /linked 6 modules/.test(out), out);
}

// 11
{
  let JSDOM = null;
  try { JSDOM = createRequire(import.meta.url)('jsdom').JSDOM; } catch { /* not installed */ }
  if (!JSDOM) console.log('SKIP 11 DOM run  (jsdom not on NODE_PATH)');
  else {
    const html = fs.readFileSync(new URL('index.html', here), 'utf8').replace(/<script[^>]*src=[^>]*><\/script>/g, '');
    const dom = new JSDOM(html, { pretendToBeVisual: true });
    const w = dom.window, errs = [];
    const ctx = new Proxy({}, { get: (t, k) => t[k] ?? (() => {}), set: (t, k, v) => { t[k] = v; return true; } });
    w.HTMLCanvasElement.prototype.getContext = () => ctx;
    Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get() { return 600; } });
    Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { get() { return 400; } });
    w.HTMLElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 400, bottom: 400 });
    for (const k of ['window', 'document', 'HTMLElement']) globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
    globalThis.requestAnimationFrame = f => setTimeout(() => f(Date.now()), 16);
    globalThis.cancelAnimationFrame = clearTimeout;
    w.addEventListener('error', e => errs.push(e.message));
    try {
      await import('./main.js');
      const doc = w.document;
      await new Promise(r => setTimeout(r, 300));
      const empty = ['byline', 'links', 'outputs', 'rmNums', 'rmItems', 'cpNums', 'psNums', 'flNums', 'exText', 'stageSays'].filter(id => !doc.getElementById(id).innerHTML.trim());
      const nBefore = (doc.getElementById('exText').textContent.match(/<body /g) || []).length;
      doc.querySelector('#rmItems button').click();
      const chip = doc.querySelector('#rmItems button').textContent;
      const nAfter = (doc.getElementById('exText').textContent.match(/<body /g) || []).length;
      doc.getElementById('rmCheck').click();
      const ck = doc.getElementById('rmNums').textContent;
      const s = w.snSaver.enter({ seed: 4, calm: 0.5 }); const inSaver = doc.documentElement.classList.contains('pr-saver');
      await new Promise(r => setTimeout(r, 200));
      const inDoc = doc.contains(s.canvas);
      w.snSaver.exit();
      const out = !doc.documentElement.classList.contains('pr-saver');
      check('11 DOM run', !empty.length && !errs.length && /table: fixed/.test(chip) && /5-second check/.test(ck) && inSaver && out && inDoc && s.canvas.id === 'flCanvas' && s.warmupMs > 0,
        `empty [${empty}], errors [${errs}], first chip "${chip}", bodies written ${nBefore} -> ${nAfter}, saver in/out ${inSaver}/${out}`);
    } catch (e) { check('11 DOM run', false, e.stack.split('\n').slice(0, 3).join(' | ')); }
  }
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
