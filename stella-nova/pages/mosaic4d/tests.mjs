// ============================================================================
//  Mosaic4D  ·  tests.mjs — node tests
// ----------------------------------------------------------------------------
//  Run:  node stella-nova/pages/mosaic4d/tests.mjs
//    1  Eqs. 1 and 2: the box mid-plane fills the crop (half width 0.5 at d),
//       and sliding the box (any scale s) never changes a voxel's pixel
//    2  Figure 2: a box at p* never clips; at the fixed pad 1.2 a frame
//       clips only when p* > 1.2, and always when p* > 1.3 (p* keeps a
//       two-voxel margin, so 1.2 < p* <= 1.3 may or may not clip); p* never goes below 1.07; on the walk the
//       sequence box gets under a third of the ray-anchored cells, on the
//       stay-put clip more than half
//    3  Figure 5: Hadamard rows agree on 8 of 16; the 128 codes overlap 0
//       inside a basis and exactly 4 across bases; beta is 16 / 0 for
//       H-RoPE, 16 everywhere with no code, and falls with |m - n| for T-RoPE
//    4  Eq. S2 and Eq. 4: with no noise, lambda = log s - median exactly and
//       one re-crop lands every pad on max(p*, 1.07); with noise sigma, the
//       rms lambda error is near sigma / 4 (Figure 3 note)
//    5  numbers in the text: every decimal number in index.html is in
//       data.js, the toy constants, or the allowed list below
//    6  module link: main.js links (data, boxes, hrope) without running
//    7  DOM run (only when jsdom is on NODE_PATH): main.js fills every
//       readout and the stage list, and the saver enters and exits
// ============================================================================
import fs from 'fs';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { PATHS, PAD0, PAD_MIN, CAM, sequence, rayBox, toQ, recoverScales, optimizePads, inBox } from './boxes.js';
import { H16, BASES, N, overlap, codes, beta } from './hrope.js';

const here = new URL('.', import.meta.url);
let fails = 0;
function check(name, ok, info) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!ok) fails++; }
const walk = sequence(PATHS[0]), stay = sequence(PATHS[2]);

// 1
{
  let worstFill = 0, moved = 0;
  const F = CAM.F;
  for (const f of walk.frames) {
    const b = rayBox(f.sil, PAD0);
    // mid-plane edge at axial d, lateral 0.5 in box coordinates (s = 1)
    worstFill = Math.max(worstFill, Math.abs(0.5 / b.d - b.tanA));
    for (const [l, a] of [[0.3, b.d - 0.2], [-0.45, b.d + 0.4], [0.1, b.d]]) {
      const pix = s => { const X = [(b.perp[0] * l + b.c[0] * a) / s, (b.perp[1] * l + b.c[1] * a) / s]; return X[0] / X[1] * F; };
      for (const s of [0.2, 0.7, 1.9]) moved = Math.max(moved, Math.abs(pix(s) - pix(1)));
      const X = [(b.perp[0] * l + b.c[0] * a) / 0.5, (b.perp[1] * l + b.c[1] * a) / 0.5], Q = toQ(b, 0.5, X);
      moved = Math.max(moved, Math.abs(Q[0] - l) + Math.abs(Q[1] - a));
    }
  }
  check('1 Eqs. 1-2', worstFill < 1e-12 && moved < 1e-9, `mid-plane fill error ${worstFill.toExponential(1)}, pixel shift under sliding ${moved.toExponential(1)} px`);
}

// 2
{
  let clipAtStar = 0, badFixed = 0, floor = Infinity;
  for (const S of [walk, sequence(PATHS[1]), stay]) for (const f of S.frames) {
    clipAtStar += f.pts.filter(X => !inBox(f.bs, f.ss, X)).length;
    if ((f.clipped > 0 && f.pstar <= PAD0) || (f.pstar > 1.3 && !(f.clipped > 0))) badFixed++;
    floor = Math.min(floor, f.pstar);
  }
  const mean = (S, k) => S.frames.reduce((a, f) => a + f.occ[k], 0) / S.frames.length;
  const rWalk = mean(walk, 'seq') / mean(walk, 'ray'), rStay = mean(stay, 'seq') / mean(stay, 'ray');
  check('2 Figure 2 boxes', clipAtStar === 0 && badFixed === 0 && floor >= PAD_MIN - 1e-12 && rWalk < 1 / 3 && rStay > 0.5,
    `clipped at p* ${clipAtStar}, fixed-pad mismatches ${badFixed}, min p* ${floor.toFixed(4)}, seq/ray cells walk ${rWalk.toFixed(2)} stay ${rStay.toFixed(2)}`);
}

// 3
{
  let agreeBad = 0;
  for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) if (H16[a].filter((x, k) => x === H16[b][k]).length !== 8) agreeBad++;
  let inBad = 0, acrossBad = 0;
  for (let b1 = 0; b1 < BASES.length; b1++) for (let r1 = 0; r1 < N; r1++) for (let b2 = b1; b2 < BASES.length; b2++) for (let r2 = 0; r2 < N; r2++) {
    if (b1 === b2 && r2 <= r1) continue;
    const o = overlap(b1, r1, b2, r2);
    if (b1 === b2 ? Math.abs(o) > 1e-9 : Math.abs(o - 4) > 1e-9) b1 === b2 ? inBad++ : acrossBad++;
  }
  let r = 7; const rand = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  const Bh = beta(codes('H-RoPE', 16, rand)), Bn = beta(codes('none', 9));
  const hOk = Bh.every((row, m) => row.every((v, n) => Math.abs(v - (m === n ? 16 : 0)) < 1e-9));
  const nOk = Bn.every(row => row.every(v => Math.abs(v - 16) < 1e-9));
  const Bt20 = beta(codes('T-RoPE', 20)), tOk = Bt20[0].every((v, n) => n === 0 || v < Bt20[0][n - 1]);
  const B20 = beta(codes('H-RoPE', 20, rand)), off20 = Math.max(...B20.flatMap((row, m) => row.filter((_, n) => n !== m).map(Math.abs)));
  check('3 Figure 5 codes', !agreeBad && !inBad && !acrossBad && hOk && nOk && tOk && off20 <= 4 + 1e-9 && BASES.length * N === 128,
    `row pairs not at 8: ${agreeBad}; overlap faults in/across: ${inBad}/${acrossBad}; H 16/0 ${hOk}, none 16 ${nOk}, T falls ${tOk}, 20 images max |beta| off-diagonal ${off20.toFixed(2)}`);
}

// 4
{
  const logS = walk.frames.map(f => Math.log(f.ss)), s = logS.slice().sort((a, b) => a - b), med = (s[7] + s[8]) / 2;
  const exact = recoverScales(logS, 0).lambda.every((l, t) => Math.abs(l - (logS[t] - med)) < 1e-12);
  const pstar = walk.frames.map(f => f.pstar);
  const one = optimizePads(pstar, 1, 0)[1].every((p, t) => Math.abs(p - Math.max(pstar[t], PAD_MIN)) < 1e-12);
  let se = 0, n = 0;
  const sigma = 0.2;
  for (let seed = 1; seed <= 200; seed++) { const { lambda } = recoverScales(logS, sigma, seed); lambda.forEach((l, t) => { se += (l - (logS[t] - med)) ** 2; n++; }); }
  const rms = Math.sqrt(se / n);
  check('4 Eq. S2 and Eq. 4', exact && one && rms > sigma / 6 && rms < sigma / 3, `exact ${exact}, one re-crop ${one}, rms lambda error ${rms.toFixed(4)} at sigma ${sigma} (sigma/4 = ${sigma / 4})`);
}

// 5
{
  const html = fs.readFileSync(new URL('index.html', here), 'utf8').replace(/<!--[\s\S]*?-->/, '').replace(/<[^>]+>/g, ' ');
  const data = fs.readFileSync(new URL('data.js', here), 'utf8');
  const allowed = new Set(['0.5', '0.6', '0.8', '1.0', '1.00', '0.10', '0.15', '1.6']);
  const miss = [...new Set(html.match(/\d+\.\d+/g) || [])].filter(x => !data.includes(x) && !allowed.has(x));
  check('5 numbers in the text', !miss.length, miss.length ? `not in data.js: ${miss.join(', ')}` : 'every decimal is in data.js or allowed');
}

// 6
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
  check('6 modules link', r.status === 0, (r.stdout + r.stderr).trim().split('\n').filter(l => /linked|Error|error/.test(l)).slice(0, 3).join(' | '));
}

// 7
{
  let JSDOM = null;
  try { JSDOM = createRequire(import.meta.url)('jsdom').JSDOM; } catch { /* not installed */ }
  if (!JSDOM) console.log('SKIP 7 DOM run  (jsdom not on NODE_PATH)');
  else {
    const html = fs.readFileSync(new URL('index.html', here), 'utf8').replace(/<script[^>]*src=[^>]*><\/script>/g, '');
    const dom = new JSDOM(html, { pretendToBeVisual: true });
    const w = dom.window, errs = [];
    const ctx = new Proxy({}, { get: (t, k) => t[k] ?? (() => {}), set: (t, k, v) => { t[k] = v; return true; } });
    w.HTMLCanvasElement.prototype.getContext = () => ctx;
    Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get() { return 600; } });
    Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { get() { return 400; } });
    w.HTMLElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 400 });
    for (const k of ['window', 'document', 'HTMLElement']) globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
    globalThis.ResizeObserver = class { observe() {} };
    globalThis.requestAnimationFrame = f => setTimeout(() => f(Date.now()), 16);
    globalThis.cancelAnimationFrame = clearTimeout;
    w.addEventListener('error', e => errs.push(e.message));
    try {
      await import('./main.js');
      const doc = w.document;
      const empty = ['byline', 'links', 'bxNums', 'scNums', 'pdNums', 'rpSay', 'bnBars', 'stages'].filter(id => !doc.getElementById(id).innerHTML.trim());
      doc.querySelector('#bxMode button:nth-child(1)').click();
      const seqText = doc.getElementById('bxNums').textContent;
      doc.querySelector('#rpKind button:nth-child(1)').click();
      const none = doc.getElementById('rpSay').textContent;
      const s = w.snSaver.enter({ seed: 4 }); const inSaver = doc.documentElement.classList.contains('m4-saver');
      await new Promise(r => setTimeout(r, 120));
      w.snSaver.exit();
      const out = !doc.documentElement.classList.contains('m4-saver');
      check('7 DOM run', !empty.length && !errs.length && /mean cells, this box/.test(seqText) && /β = 16 for every pair/.test(none) && inSaver && out && s.canvas.id === 'bxCanvas',
        `empty [${empty}], errors [${errs}], saver in/out ${inSaver}/${out}`);
    } catch (e) { check('7 DOM run', false, e.stack.split('\n').slice(0, 3).join(' | ')); }
  }
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
