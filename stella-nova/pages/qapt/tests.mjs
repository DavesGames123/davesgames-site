// ============================================================================
//  QAPT  ·  tests.mjs — node tests
// ----------------------------------------------------------------------------
//  Run:  node stella-nova/pages/qapt/tests.mjs
//    1  Eqs. 2, 3, 4 and 9: for each question the lobe probabilities of a
//       block sum to 1, the region is the set of blocks above a tenth of the
//       strongest response, the score is 1 - prod(1 - sigma), no block
//       outside the region gets samples, and probes + sum(kappa) is the total
//    2  Eqs. 4 and 10 do not bias the picture: over the evidence region, the
//       mean of the pixel means of a question-aware frame agrees with a
//       plain path tracer (both with many samples)
//    3  Figure 6: at an equal number of paths (0.8 per pixel) the evidence
//       gets at least five times the samples and a lower error than uniform,
//       for all three questions
//    4  Figure 7: the lit patches are the patches that hold a region block,
//       and fewer than a fifth of the 660 patches are lit for each question
//    5  frames repeat for one seed and differ between seeds; the pointer
//       spot is a round region near the pointer
//    6  data.js: render + VLM = end-to-end time in every row of Table 5;
//       the headline numbers, the ablation and the agent claims agree with
//       the tables
//    7  numbers in the text: every decimal number in index.html is in
//       data.js or is a constant of the toy
//    8  media: every src and poster of index.html and every image that
//       main.js can request exists, and CREDITS.md names every file of
//       artwork/ and clips/
//    9  module link: main.js links (data, tracer) without running
//   10  DOM run (only when jsdom is on NODE_PATH): main.js fills every
//       readout, the controls work, and the saver enters and exits
// ============================================================================
import fs from 'fs';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import * as T from './tracer.js';
import * as D from './data.js';

const here = new URL('.', import.meta.url);
let fails = 0;
function check(name, ok, info) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!ok) fails++; }
const NB = T.BW * T.BH;

// 1
{
  let bad = 0, worstTotal = 0, nR = [];
  for (const q of T.QUESTIONS) {
    const s = T.relevance(q), plan = T.allocate(s, 0.8);
    let max = 0; for (const v of s) max = Math.max(max, v);
    let sumK = 0;
    for (let b = 0; b < NB; b++) {
      const a = s[b * 3], g = s[b * 3 + 1], t = s[b * 3 + 2];
      if (Math.abs(plan.p[b * 3] + plan.p[b * 3 + 1] + plan.p[b * 3 + 2] - 1) > 1e-5) bad++;
      if (!(a > 0 && a < 1 && g > 0 && g < 1 && t > 0 && t < 1)) bad++;
      const inR = Math.max(a, g, t) > T.REGION_CUT * max;
      if (!!plan.R[b] !== inR) bad++;
      if (inR && Math.abs(plan.r[b] - (1 - (1 - a) * (1 - g) * (1 - t))) > 1e-5) bad++;
      if (!inR && plan.kappa[b] !== 0) bad++;
      sumK += plan.kappa[b];
    }
    worstTotal = Math.max(worstTotal, Math.abs(sumK + plan.probes - plan.total));
    if (plan.probes !== T.PROBES * plan.nR || plan.total !== Math.round(0.8 * T.W * T.H)) bad++;
    nR.push(plan.nR);
  }
  check('1 Eqs. 2, 3, 4, 9', !bad && worstTotal < 0.5, `faults ${bad}, |probes + sum kappa - total| ${worstTotal.toFixed(3)}, region blocks ${nR.join('/')} of ${NB}`);
}

// 2
{
  const ref = T.makeReference(3); ref.step(T.W * T.H * 40);
  const out = [];
  let ok = true;
  T.QUESTIONS.forEach((q, i) => {
    const plan = T.allocate(T.relevance(q), 5), f = T.renderQapt(plan, 100 + i);
    // the mean of the pixel means: each pixel counts once, whatever its sample count
    let a = 0, b = 0, empty = 0;
    for (let y = 0; y < T.H; y++) for (let x = 0; x < T.W; x++) if (plan.R[(y >> 2) * T.BW + (x >> 2)]) {
      const k = y * T.W + x;
      if (!f.cnt[k]) { empty++; continue; }
      for (let c = 0; c < 3; c++) { a += f.sum[k * 3 + c] / f.cnt[k]; b += ref.sum[k * 3 + c] / ref.cnt[k]; }
    }
    const rel = a / b - 1;
    if (Math.abs(rel) > 0.03 || empty > 20) ok = false;
    out.push(`${q.key} ${(100 * rel).toFixed(1)}%`);
  });
  check('2 Eqs. 4 and 10 keep the mean', ok, `mean of the pixel means against a plain path tracer: ${out.join(', ')} (limit 3%)`);
}

// 3
const ref = T.makeReference(5); ref.step(T.W * T.H * 64);
const refD = T.toDisplay(ref);
{
  const out = [];
  let ok = true;
  T.QUESTIONS.forEach((q, i) => {
    const plan = T.allocate(T.relevance(q), 0.8);
    let eu = 0, eq = 0, su = 0, sq = 0, paths = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const u = T.renderUniform(0.8, 10 * seed + i), f = T.renderQapt(plan, 10 * seed + i + 5);
      eu += T.rmse(T.toDisplay(u), refD, plan.R) / 3; eq += T.rmse(T.toDisplay(f), refD, plan.R) / 3;
      su += T.regionStats(u, plan.R).spp / 3; sq += T.regionStats(f, plan.R).spp / 3;
      paths = Math.max(paths, Math.abs(f.paths - u.paths) / u.paths);
    }
    if (!(eq < 0.8 * eu && sq > 5 * su && paths < 0.02)) ok = false;
    out.push(`${q.key} rmse ${eq.toFixed(3)} vs ${eu.toFixed(3)}, spp ${sq.toFixed(1)} vs ${su.toFixed(2)}`);
  });
  check('3 Figure 6, equal paths', ok, out.join('; '));
}

// 4
{
  let bad = 0; const toks = [];
  for (const q of T.QUESTIONS) {
    const plan = T.allocate(T.relevance(q), 0.8);
    let n = 0;
    for (let py = 0; py < T.PH; py++) for (let px = 0; px < T.PW; px++) {
      let any = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) any |= plan.R[(py * 2 + j) * T.BW + px * 2 + i];
      if (!!any !== !!plan.patch[py * T.PW + px]) bad++;
      n += any;
    }
    if (n !== plan.tokens || n >= T.TOKENS / 5) bad++;
    toks.push(n);
  }
  check('4 Figure 7 patches', !bad && T.TOKENS === D.TIMES.tokensFull, `lit patches ${toks.join('/')} of ${T.TOKENS}`);
}

// 5
{
  const plan = T.allocate(T.relevance(T.QUESTIONS[0]), 0.4);
  const a = T.renderQapt(plan, 9), b = T.renderQapt(plan, 9), c = T.renderQapt(plan, 10);
  const same = a.sum.every((v, i) => v === b.sum[i]) && a.paths === b.paths, differ = a.sum.some((v, i) => v !== c.sum[i]);
  const ua = T.renderUniform(0.4, 4), ub = T.renderUniform(0.4, 4);
  const spot = T.allocate(T.relevance({ pointer: [20, 15] }), 0.8);
  let far = 0, cx = 0, cy = 0;
  for (let b2 = 0; b2 < NB; b2++) if (spot.R[b2]) { const x = b2 % T.BW + 0.5, y = (b2 / T.BW | 0) + 0.5; cx += x / spot.nR; cy += y / spot.nR; if (Math.hypot(x - 20, y - 15) > 11) far++; }
  check('5 seeds and the pointer spot', same && differ && ua.sum.every((v, i) => v === ub.sum[i]) && !far && Math.hypot(cx - 20, cy - 15) < 0.6 && spot.nR > 200 && spot.nR < 400,
    `same seed equal ${same}, next seed differs ${differ}, spot ${spot.nR} blocks, centre (${cx.toFixed(1)}, ${cy.toFixed(1)})`);
}

// 6
{
  const rowsBad = D.TABLE5.concat([D.REFERENCE]).filter(r => r.render + r.vlm !== r.total).length;
  const ours = D.TABLE5.find(r => r.g === 'ours'), best = D.TABLE5.reduce((m, r) => r.acc > m.acc ? r : m);
  const stats = D.STATS.map(s => s.v).join() === ['0.8', ours.acc.toFixed(1), String(ours.total), String(ours.tokens)].join();
  const times = D.TIMES.render === ours.render && D.TIMES.vlm === ours.vlm && D.TIMES.total === ours.total && D.TIMES.tokens === ours.tokens && D.TIMES.vlmFull === D.REFERENCE.vlm;
  const abl = D.ABLATION.every(a => a.acc < ours.acc) && D.ABLATION[0].acc === Math.min(...D.ABLATION.map(a => a.acc));
  const gains = D.APPS.map(a => a.rows[0].ok - Math.max(...a.rows.slice(1).map(r => r.ok)));
  const speed = D.APPS.flatMap(a => a.rows.slice(1).map(r => r.s / a.rows[0].s));
  const lo = Math.min(...speed), hi = Math.max(...speed);
  const ds = D.DATASET.train + D.DATASET.val + D.DATASET.test === D.DATASET.scenes && D.DATASET.scenes * D.DATASET.perScene === D.DATASET.qas;
  const ratio = D.REFERENCE.total / ours.total;
  check('6 data.js', !rowsBad && best === ours && stats && times && abl && gains.join() === D.GAIN.join() && lo >= D.SPEEDUP[0] && lo < D.SPEEDUP[0] + 0.1 && hi <= D.SPEEDUP[1] && hi > D.SPEEDUP[1] - 0.1 && ds && ratio > 40 && D.VIEWER.questions.length === 3 && D.DIAL.length === 6,
    `rows with a wrong sum ${rowsBad}, best row ${best.m}, gains ${gains.join('/')} points, speed-up ${lo.toFixed(2)} to ${hi.toFixed(2)}, reference/QAPT time ${ratio.toFixed(1)}`);
}

// 7
const html = fs.readFileSync(new URL('index.html', here), 'utf8');
{
  const text = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ');
  const data = fs.readFileSync(new URL('data.js', here), 'utf8');
  const allowed = new Set(['1.0']);   // "initial-scale=1.0" is in a tag and is stripped; kept for safety
  const miss = [...new Set(text.match(/\d+\.\d+/g) || [])].filter(x => !data.includes(x) && !allowed.has(x));
  const toy = text.includes(`${T.W} × ${T.H}`) && text.includes(`${T.PW} × ${T.PH}`);
  check('7 numbers in the text', !miss.length && toy, miss.length ? `not in data.js: ${miss.join(', ')}` : 'every decimal is in data.js; the toy sizes match tracer.js');
}

// 8
{
  const has = p => fs.existsSync(new URL(p, here));
  const refs = [...html.matchAll(/(?:src|poster)="((?:artwork|clips)\/[^"]+)"/g)].map(m => m[1]);
  for (const q of D.VIEWER.questions) for (const v of D.VIEWER.views) refs.push(`artwork/${q.file}-${v.key}.webp`);
  for (const b of D.VIEWER.base) refs.push(`artwork/scene-${b.key}.webp`);
  for (let i = 0; i < D.DIAL.length; i++) refs.push(`artwork/budget-glass-${i}.webp`, `artwork/budget-mugs-${i}.webp`);
  const missing = [...new Set(refs)].filter(p => !has(p));
  const credits = fs.readFileSync(new URL('CREDITS.md', here), 'utf8');
  const files = ['artwork', 'clips'].flatMap(d => fs.readdirSync(new URL(d + '/', here)).filter(f => !f.startsWith('.')).map(f => `${d}/${f}`));
  const uncredited = files.filter(f => !credits.includes('`' + f + '`')), unused = files.filter(f => !refs.includes(f));
  check('8 media', !missing.length && !uncredited.length && !unused.length, `${new Set(refs).size} files used; missing [${missing}], not in CREDITS.md [${uncredited}], not used [${unused}]`);
}

// 9
{
  const code = `
    import vm from 'vm'; import fs from 'fs'; import path from 'path';
    const cache = new Map();
    const load = async file => {
      if (cache.has(file)) return cache.get(file);
      const m = new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { identifier: file });
      cache.set(file, m); return m;
    };
    const linker = async (spec, ref) => load(path.resolve(path.dirname(ref.identifier), spec));
    for (const f of process.argv.slice(1)) { const m = await load(f); if (m.status === 'unlinked') await m.link(linker); }
    console.log('linked', cache.size, 'modules');`;
  const r = spawnSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', '--input-type=module', '-e', code, fileURLToPath(new URL('main.js', here))], { encoding: 'utf8' });
  check('9 modules link', r.status === 0, (r.stdout + r.stderr).trim().split('\n').filter(l => /linked|Error|error/.test(l)).slice(0, 3).join(' | '));
}

// 10
{
  let JSDOM = null;
  try { JSDOM = createRequire(import.meta.url)('jsdom').JSDOM; } catch { /* not installed */ }
  if (!JSDOM) console.log('SKIP 10 DOM run  (jsdom not on NODE_PATH)');
  else {
    const dom = new JSDOM(html.replace(/<script[^>]*src=[^>]*><\/script>/g, ''), { pretendToBeVisual: true });
    const w = dom.window, errs = [];
    let puts = 0;
    const ctx = new Proxy({}, { get: (t, k) => k === 'createImageData' ? ((a, b) => ({ data: new Uint8ClampedArray(a * b * 4) })) : k === 'putImageData' ? (() => { puts++; }) : t[k] ?? (() => {}), set: (t, k, v) => { t[k] = v; return true; } });
    w.HTMLCanvasElement.prototype.getContext = () => ctx;
    Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get() { return 600; } });
    w.HTMLElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 480, height: 352 });
    w.HTMLMediaElement.prototype.play = () => Promise.resolve();
    w.HTMLMediaElement.prototype.pause = () => {};
    for (const k of ['window', 'document', 'HTMLElement']) globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
    globalThis.requestAnimationFrame = f => setTimeout(() => f(Date.now()), 16);
    globalThis.cancelAnimationFrame = clearTimeout;
    w.addEventListener('error', e => errs.push(e.message));
    try {
      await import('./main.js');
      const doc = w.document, id = x => doc.getElementById(x);
      const ids = ['byline', 'links', 'stats', 'stages', 'vwNums', 'vwTagL', 'vwTagR', 'dlNums', 'lbNums', 'lbWhy', 'tkMask', 'tkNums', 'bnPlot', 'bnSay', 'abBars', 'mrVlms', 'mrData', 'apBars'];
      const empty = ids.filter(x => !id(x).innerHTML.trim());
      id('lbPlay').click();                                         // stop the live loop
      const paused = id('lbPlay').textContent === 'Play';
      doc.querySelector('#vwQ button:nth-child(2)').click(); doc.querySelector('#vwView button:nth-child(3)').click(); doc.querySelector('#vwBaseSeg button:nth-child(3)').click();
      const vw = id('vwTop').getAttribute('src') === 'artwork/q2-glossy.webp' && id('vwBase').getAttribute('src') === 'artwork/scene-rtxpt.webp' && /RTXPT/.test(id('vwTagL').textContent);
      id('dlX').value = 0; id('dlX').oninput({ target: id('dlX') });
      const dl = id('dlGlass').getAttribute('src') === 'artwork/budget-glass-0.webp' && id('dlV').textContent === D.DIAL[0].mult;
      doc.querySelector('#lbQuestion button:nth-child(3)').click();
      const float = /blue ball/.test(id('lbWhy').textContent) || /gap/.test(id('lbWhy').textContent);
      doc.querySelector('#lbQuestion button:nth-child(4)').click();
      const point = id('lbQ').classList.contains('point') && /relevance module/.test(id('lbWhy').textContent);
      doc.querySelector('#lbView button:nth-child(2)').click(); doc.querySelector('#lbView button:nth-child(3)').click();
      doc.querySelector('#bnAxis button:nth-child(3)').click();
      const pts = doc.querySelectorAll('#bnPlot circle.pt').length;
      doc.querySelector('#bnPlot circle.pt').dispatchEvent(new w.Event('click', { bubbles: true }));
      const said = /Blender Cycles/.test(id('bnSay').textContent);
      const s = w.snSaver.enter({ seed: 4 }); const inSaver = doc.documentElement.classList.contains('qa-saver');
      await new Promise(r => setTimeout(r, 200));
      w.snSaver.exit();
      const out = !doc.documentElement.classList.contains('qa-saver');
      check('10 DOM run', !empty.length && !errs.length && paused && vw && dl && float && point && pts === D.TABLE5.length + 1 && said && inSaver && out && s.canvas.id === 'lbQ' && puts > 4,
        `empty [${empty}], errors [${errs}], viewer ${vw}, dial ${dl}, questions ${float}/${point}, chart points ${pts}, saver in/out ${inSaver}/${out}, frames drawn ${puts}`);
    } catch (e) { check('10 DOM run', false, e.stack.split('\n').slice(0, 3).join(' | ')); }
  }
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
