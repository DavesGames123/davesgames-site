// ============================================================================
//  Anneal  ·  tests.mjs — node tests
// ----------------------------------------------------------------------------
//  Run:  node stella-nova/pages/anneal/tests.mjs
//    1  Figure 1 counts: 1,712 defined pairs for unchecked_div_exact; the
//       exact preconditions admit no UB pair; the two off-by-one specs
//       admit exactly one row (256) and one diagonal (255), as the note says
//    2  Figure 3: the verdict of every program and specification, and the
//       counterexample of each failure
//    3  Figure 3: each MIR rendering maps every statement and terminator to
//       a line; div has the divide-by-zero assert
//    4  Figure 4: at the defaults only the kernel-bug and build-script
//       attacks get a clean receipt; all gates on stops every attack; the
//       two flags give TAINTED; turning replay off frees sorry, axiom and
//       native_decide but not the override (preflight still stops it)
//    5  numbers in the text: every number of 3 or more digits in
//       index.html is in data.js or in the allowed constants below
//    6  module link: main.js links (data, mir, audit) without running
//    7  DOM run (only when jsdom is on NODE_PATH): main.js builds all five
//       figures, Verify writes a receipt, and the saver enters and exits
// ============================================================================
import fs from 'fs';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { OPS, CELL, classifyOp, PROGRAMS, mirLines, verify } from './mir.js';
import { GATES, ATTACKS, judge, defaults } from './audit.js';
import * as D from './data.js';

const here = new URL('.', import.meta.url);
let fails = 0;
function check(name, ok, info) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!ok) fails++; }

// 1
{
  const op = id => OPS.find(o => o.id === id);
  const t = classifyOp(op('div_exact'), 0), ex = classifyOp(op('div_exact'), 2);
  const shl = classifyOp(op('shl'), 1), add = classifyOp(op('add'), 3);
  const exact = [['div_exact', 2], ['add', 2], ['shl', 2], ['sub', 1]].every(([id, j]) => classifyOp(op(id), j).n[CELL.BUG] === 0);
  check('1 Figure 1 counts', t.n[CELL.OK] === 1712 && ex.n[CELL.LOST] === 0 && exact && shl.n[CELL.BUG] === 256 && add.n[CELL.BUG] === 255
    && classifyOp(op('strict_div'), 0).n[CELL.PANIC] === 256,
    `defined ${t.n[CELL.OK]}, shl<=8 bugs ${shl.n[CELL.BUG]}, add off-by-one bugs ${add.n[CELL.BUG]}, exact specs clean ${exact}`);
}

// 2
{
  const want = {
    zero: ['selected_unit_verified', 'failed'], mid_unchecked: ['failed', 'selected_unit_verified'],
    mid_safe: ['selected_unit_verified', 'failed'], div: ['failed', 'selected_unit_verified'],
    div_or_zero: ['selected_unit_verified', 'selected_unit_verified'], shl: ['failed', 'selected_unit_verified'], first: ['refused'],
  };
  const got = {}, cex = [];
  for (const p of PROGRAMS) got[p.id] = p.specs.map((s, j) => { const r = verify(p, j); if (r.cex) cex.push(`${p.id}(${r.cex.args}) ${r.cex.out.k}`); return r.status; });
  const ok = JSON.stringify(got) === JSON.stringify(want);
  const kinds = cex.join('; ');
  check('2 toy verdicts', ok && /mid_unchecked\(255,1\) ub/.test(kinds) && /div\(0,0\) panic/.test(kinds) && /shl\(0,8\) ub/.test(kinds), kinds);
}

// 3
{
  let bad = [];
  for (const p of PROGRAMS) {
    if (p.refused) continue;
    const m = mirLines(p);
    p.blocks.forEach((b, bi) => { for (let si = 0; si <= b.s.length; si++) if (m.at(bi, si) < 0) bad.push(`${p.id} bb${bi}:${si}`); });
  }
  const div = mirLines(PROGRAMS.find(p => p.id === 'div')).lines.join('\n');
  check('3 MIR line map', !bad.length && /assert\(!move _3, "attempt to divide by zero"\) -> bb1/.test(div), bad.join(', ') || 'every statement mapped');
}

// 4
{
  const falses = act => ATTACKS.filter(a => judge(a, act).kind === 'false').map(a => a.id);
  const d = falses(defaults());
  const all = {}; GATES.forEach(g => { all[g.id] = true; });
  const noReplay = { ...defaults(), replay: false };
  const sorryFlag = judge(ATTACKS.find(a => a.id === 'sorry'), defaults(), { sorry: true }).kind;
  const unbox = judge(ATTACKS.find(a => a.id === 'meta'), { ...defaults(), box: false }, { unsandboxed: true }).kind;
  const nr = falses(noReplay);
  check('4 gate table', d.join() === 'kernel,buildrs' && falses(all).length === 0 && sorryFlag === 'tainted' && unbox === 'tainted'
    && nr.join() === 'sorry,axiom,native,kernel,buildrs',
    `defaults: ${d.join()}; replay off: ${nr.join()}; flags: ${sorryFlag}, ${unbox}`);
}

// 5
{
  const html = fs.readFileSync(new URL('index.html', here), 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ');
  const nums = [...html.matchAll(/\d{1,3}(?:,\d{3})+|\d{3,}/g)].map(m => +m[0].replace(/,/g, ''));
  const allowed = new Set([65536, 1712, 256, 255, 128, 100, 2026,   // 100: "a 100% pass rate"
    D.LIMITS.instances, ...D.ZONES.map(z => z.lines)]);
  const flat = JSON.stringify(D);
  const missing = [...new Set(nums.filter(n => !allowed.has(n) && !flat.includes(String(n))))];
  check('5 numbers in the text', missing.length === 0, `${nums.length} numbers, missing [${missing.join(', ')}]`);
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
    const ctx = new Proxy({}, { get: (t, k) => k === 'createImageData' ? (a, b) => ({ data: new Uint8ClampedArray(a * b * 4) }) : t[k] ?? (() => {}), set: (t, k, v) => { t[k] = v; return true; } });
    w.HTMLCanvasElement.prototype.getContext = () => ctx;
    Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get() { return 600; } });
    Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { get() { return 600; } });
    for (const k of ['window', 'document', 'HTMLElement']) globalThis[k] = k === 'window' ? w : w[k] ?? globalThis[k];
    globalThis.ResizeObserver = class { observe() {} };
    globalThis.requestAnimationFrame = f => setTimeout(() => f(Date.now()), 16);
    globalThis.cancelAnimationFrame = clearTimeout;
    w.addEventListener('error', e => errs.push(e.message));
    try {
      await import('./main.js');
      const doc = w.document;
      const filled = ['spNums', 'pipeRow', 'tcbList', 'taintList', 'tyMir', 'tyLocals', 'gtTable', 'zoneBars', 'profiles'].filter(id => !doc.getElementById(id).innerHTML.trim());
      doc.getElementById('tyVerify').click();
      const rc = doc.getElementById('tyReceipt').textContent;
      doc.querySelector('#spOp button:nth-child(3)').click();
      doc.querySelector('#spSpec button:nth-child(2)').click();
      const v = doc.getElementById('spVerdict').textContent;
      const s = w.snSaver.enter({ seed: 3 }); const inSaver = doc.documentElement.classList.contains('an-saver');
      w.snSaver.exit();
      check('7 DOM run', !filled.length && !errs.length && /\[FAIL\]/.test(rc) && /255, 1/.test(rc) && /Proof fails/.test(v) && inSaver && s.canvas.id === 'spCanvas',
        `empty [${filled}], errors [${errs}], receipt ${/\[FAIL\]/.test(rc) ? '[FAIL] at (255, 1)' : rc.slice(0, 60)}, shl<=8: ${v.slice(0, 40)}`);
    } catch (e) { check('7 DOM run', false, e.stack.split('\n').slice(0, 3).join(' | ')); }
  }
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
