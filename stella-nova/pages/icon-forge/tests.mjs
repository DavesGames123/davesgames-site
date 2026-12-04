// ============================================================================
//  ICON FORGE  ·  tests.mjs - node checks (jsdom, no browser)
// ----------------------------------------------------------------------------
//  Run: NODE_PATH=<dir>/node_modules node tests.mjs     (jsdom 24)
//  1 vendor PIN shas + 8 starter JSONs parse   2 icon data: count, unique names
//  3 every icon x 8 styles renders valid SVG and passes validateSvg
//  4 page boots in jsdom (fetch mocked from disk), 0 errors; search; exports
//    (single, sprite, css, json, react via node --check) validate
//  5 snSaver hook shape, idle until enter   6 handdrawn determinism, grid change
//  Prints "N passed, M failed".
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');
const STARTERS = 'vendor/assets/style-starters/';

// 1 ---------------------------------------------------------------- PIN + starters
{
  const pin = read('vendor/PIN');
  ok(/e407e6d2/.test(pin), 'PIN names commit e407e6d2');
  let n = 0;
  for (const line of pin.split('\n')) {
    const m = line.match(/^([0-9a-f]{64})\s+(\S+)$/);
    if (!m) continue;
    n++;
    const got = crypto.createHash('sha256').update(fs.readFileSync(path.join(DIR, 'vendor', m[2]))).digest('hex');
    ok(got === m[1], 'sha ' + m[2]);
  }
  ok(n === 9, 'PIN lists 9 files, got ' + n);
  const files = fs.readdirSync(path.join(DIR, STARTERS)).filter(f => f.endsWith('.json'));
  ok(files.length === 8, '8 starter JSONs on disk, got ' + files.length);
  for (const f of files) {
    try { const j = JSON.parse(read(STARTERS + f)); ok(j && j.style && Array.isArray(j.icons), 'starter has style + icons: ' + f); }
    catch (e) { ok(false, 'starter parses: ' + f + ' ' + e.message); }
  }
}

// jsdom boot ----------------------------------------------------------------
const require = createRequire(import.meta.url);
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { console.log('jsdom missing: set NODE_PATH'); process.exit(1); }
const html = read('index.html');
const dom = new JSDOM(html.replace(/<script[^>]*><\/script>/g, '').replace(/<script type="module"[^>]*><\/script>/, ''),
  { url: 'http://localhost/stella-nova/pages/icon-forge/index.html', pretendToBeVisual: true });
const W = dom.window;
const errors = [];
W.addEventListener('error', e => errors.push('window error: ' + (e.message || e.error)));
const origErr = console.error;
console.error = (...a) => { errors.push('console.error: ' + a.join(' ')); };
W.console.error = console.error;
const setG = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
setG('window', W); setG('document', W.document); setG('location', W.location);
setG('HTMLElement', W.HTMLElement); setG('navigator', W.navigator);
setG('fetch', async url => {
  const f = path.join(DIR, String(url));
  if (!fs.existsSync(f)) return { ok: false, status: 404, json: async () => { throw new Error('404'); } };
  const t = fs.readFileSync(f, 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(t), text: async () => t };
});
W.__ifNoAutoBoot = true;

const R = await import(pathToFileURL(path.join(DIR, 'render.js')).href);
const D = await import(pathToFileURL(path.join(DIR, 'icons-data.js')).href);
const icons = D.icons;
const parse = s => new W.DOMParser().parseFromString(s, 'image/svg+xml');
const parsesOk = (s) => { const d = parse(s); return !d.querySelector('parsererror') && d.documentElement.localName === 'svg' ? d : null; };

// 2 ---------------------------------------------------------------- icon data
ok(icons.length >= 120, 'icon count >= 120, got ' + icons.length);
{
  const seen = new Set(), dup = [];
  for (const i of icons) { if (seen.has(i.name)) dup.push(i.name); seen.add(i.name); }
  ok(dup.length === 0, 'no duplicate icon names: ' + dup.join(','));
  ok(icons.every(i => /^[a-z][a-z0-9-]*$/.test(i.name)), 'all names kebab-case');
  ok(icons.every(i => i.shapes && i.shapes.length > 0), 'every icon has shapes');
  ok(R.STYLES.length === 8, '8 styles');
}

// 3 ---------------------------------------------------------------- every icon x style
{
  let bad = 0, vbad = 0, first = '', vfirst = '';
  for (const style of R.STYLES) {
    const p = R.defaultParams(style);
    for (const ic of icons) {
      const svg = R.exportSingle(ic, p);
      const d = parsesOk(svg);
      if (!d || !d.documentElement.getAttribute('viewBox')) { bad++; if (!first) first = ic.name + '/' + style; }
      const v = R.validateSvg(svg);
      if (!v.ok) { vbad++; if (!vfirst) vfirst = ic.name + '/' + style + ' ' + v.checks.filter(c => !c.ok).map(c => c.id + ':' + c.detail).join(';'); }
    }
  }
  ok(bad === 0, bad + ' of ' + icons.length * 8 + ' icon renders not valid SVG with viewBox, first ' + first);
  ok(vbad === 0, vbad + ' icon renders fail validateSvg, first ' + vfirst);
}

// 4 ---------------------------------------------------------------- page boot
const M = await import(pathToFileURL(path.join(DIR, 'main.js')).href);
let thrown = null;
try { await M.boot(); } catch (e) { thrown = e; }
ok(!thrown, 'main.js boot throws nothing' + (thrown ? ': ' + thrown.stack : ''));
{
  const st = M.getState();
  ok(st.booted && st.starterOk, 'booted, all 8 starters loaded via mock fetch');
  ok(Object.keys(st.starters).length === 8, '8 starters in state');
  ok(W.document.querySelectorAll('#icon-grid .cell').length > 0, 'grid has cells');
  await M.renderGallery();
  ok(W.document.querySelectorAll('#gallery-rows .gcells span').length === icons.length * 8, 'gallery drew icons x 8 styles');

  // search
  const s = (q) => R.searchIcons(icons, q).map(i => i.name);
  ok(s('pencil').includes('edit'), "search 'pencil' finds edit, got " + s('pencil').join(','));
  ok(s('gear').includes('settings'), "search 'gear' finds settings, got " + s('gear').join(','));
  ok(s('zzzzqq').length === 0, 'nonsense search empty');

  // exports in every style, with selection changes
  for (const style of R.STYLES) {
    await M.setStyle(style);
    M.refreshNow();
    ok(M.getState().style === style, 'setStyle ' + style);
    if (style === 'outline' || style === 'pixel' || style === 'glossy') {
      const single = M.buildExport('single'), sprite = M.buildExport('sprite');
      const sd = parsesOk(single.text);
      ok(!!sd && !!sd.documentElement.getAttribute('viewBox'), style + ': single SVG parses with viewBox');
      ok(R.validateSvg(single.text).ok, style + ': single passes validateSvg');
      const pd = parsesOk(sprite.text);
      ok(!!pd, style + ': sprite parses');
      ok(pd && pd.querySelectorAll('symbol').length === icons.length, style + ': sprite symbols == icons (' + (pd ? pd.querySelectorAll('symbol').length : 0) + ')');
      const sv = R.validateSvg(sprite.text);
      ok(sv.ok, style + ': sprite passes validateSvg ' + sv.checks.filter(c => !c.ok).map(c => c.id + ':' + c.detail).join(';'));
    }
  }
  await M.setStyle('outline'); M.refreshNow();
  M.selectIcon('edit');
  ok(M.getState().selected === 'edit' && M.buildExport('single').filename === 'edit.svg', 'selectIcon edit -> edit.svg');
  const rv = M.runValidation();
  ok(rv.single.ok, 'runValidation single ok');
  ok(rv.sprite.ok, 'runValidation sprite ok ' + rv.sprite.checks.filter(c => !c.ok).map(c => c.id + ':' + c.detail).join(';'));
  ok(W.document.querySelectorAll('#val-single li.fail, #val-sprite li.fail').length === 0, 'validation panels show no FAIL');

  const css = M.buildExport('css');
  ok(css.text.length > 0 && css.text.includes('.icon'), 'CSS non-empty and contains .icon');
  const js = M.buildExport('json');
  let jj = null; try { jj = JSON.parse(js.text); } catch (e) { ok(false, 'icon-style.json parses: ' + e.message); }
  ok(jj && 'style' in jj, 'icon-style.json has style key, keys: ' + (jj ? Object.keys(jj).join(',') : ''));
  const re = M.buildExport('react');
  ok(re.text.length > 0, 'React text non-empty');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'if-react-'));
  const rf = path.join(tmp, 'Icon.mjs');
  fs.writeFileSync(rf, re.text);
  const chk = spawnSync(process.execPath, ['--check', rf], { encoding: 'utf8' });
  ok(chk.status === 0, 'React export passes node --check ' + (chk.stderr || '').split('\n')[0]);
  fs.rmSync(tmp, { recursive: true, force: true });
  ok(M.buildExport('bogus') === null, 'unknown export kind -> null');
}

// 5 ---------------------------------------------------------------- saver
{
  const sv = W.snSaver;
  ok(!!sv, 'window.snSaver exists');
  ok(sv && typeof sv.enter === 'function' && typeof sv.exit === 'function', 'snSaver has enter and exit');
  ok(sv && sv.debug && sv.debug().running === false, 'saver not running before enter');
  ok(!W.document.documentElement.classList.contains('if-saver'), 'html not if-saver before enter');
  const S = await import(pathToFileURL(path.join(DIR, 'saver.js')).href);
  const a = S.makePlan(5, 30, icons.length), b = S.makePlan(5, 30, icons.length);
  ok(JSON.stringify(a) === JSON.stringify(b) && a.length === 30, 'makePlan deterministic, 30 shots');
  ok(a.every((s, i) => s.icon >= 0 && s.icon < icons.length && (i === 0 || s.icon !== a[i - 1].icon)), 'makePlan icons in range, no immediate repeat');
  ok(JSON.stringify(S.makePlan(6, 30, icons.length)) !== JSON.stringify(a), 'makePlan seed changes plan');
}

// 5b -------------------------------------------------------------- follow-ups: broadcast, context, redraws
{
  ok(icons.some(i => i.name === 'broadcast'), 'icon broadcast exists');
  ok(!icons.some(i => i.name === 'bluetooth'), 'icon bluetooth does not exist');
  ok(!/bluetooth/i.test(read('icons-data.js') + read('saver.js') + read('index.html') + read('main.js')), 'no bluetooth word in page sources');
  for (const style of R.STYLES) {
    const j = R.exportStyleJson(R.defaultParams(style), icons);
    const c = j.style && j.style.context;
    ok(c && typeof c.font === 'string' && typeof c.radius === 'number' && /^#[0-9a-fA-F]{6}$/.test(c.brand) && !!c.surface && !!c.surfaceDark, 'icon-style.json has style.context: ' + style);
  }
  const jp = R.exportStyleJson(Object.assign(R.defaultParams('outline'), { tone1: '#ff0000' }), icons);
  ok(jp.style.context.brand === '#ff0000', 'style.context.brand follows editor tone1');
  const redrawn = ['wrench', 'paperclip-note', 'leaf', 'flame', 'umbrella', 'undo', 'redo', 'settings', 'link', 'broadcast'];
  let rb = 0, rfirst = '';
  for (const name of redrawn) {
    const ic = icons.find(i => i.name === name);
    if (!ic) { rb++; rfirst = rfirst || name + ' missing'; continue; }
    for (const style of R.STYLES) {
      const svg = R.exportSingle(ic, R.defaultParams(style));
      const d = parsesOk(svg);
      if (!d || !d.documentElement.getAttribute('viewBox') || !R.validateSvg(svg).ok || /NaN|undefined/.test(svg)) { rb++; rfirst = rfirst || name + '/' + style; }
    }
  }
  ok(rb === 0, rb + ' redrawn icon renders invalid, first ' + rfirst);
}

// 6 ---------------------------------------------------------------- determinism / grid
{
  const ic = icons[0], p = R.defaultParams('handdrawn');
  ok(R.iconSvg(ic, p, { size: 32, idPrefix: 'a' }) === R.iconSvg(ic, Object.assign({}, p), { size: 32, idPrefix: 'a' }), 'handdrawn deterministic for same params');
  ok(icons.slice(0, 20).every(i => R.exportSingle(i, p) === R.exportSingle(i, Object.assign({}, p))), 'handdrawn export deterministic over 20 icons');
  const q = R.defaultParams('pixel');
  const a = R.exportSingle(ic, q), b = R.exportSingle(ic, Object.assign({}, q, { grid: 16 }));
  ok(a !== b, 'pixel output differs when grid changes');
  const c = R.exportSingle(ic, Object.assign({}, q, { grid: 32 }));
  ok(c !== a && c !== b, 'pixel output differs for grid 32');
}

// final ---------------------------------------------------------------- errors
ok(errors.length === 0, 'page boot: 0 window/console errors, got ' + errors.length + ': ' + errors.slice(0, 3).join(' | '));
console.error = origErr;
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
