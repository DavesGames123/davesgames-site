// ============================================================================
//  HOME TESTS  ·  node stella-nova/pages/home/tests.mjs
// ----------------------------------------------------------------------------
//  Loads the home scripts in one vm sandbox, in the page order:
//    thumbs/list.js, ../../lib/nav-data.js, sectors.js, main.js
//  main.js touches the DOM at load. A deep stub stands in for document,
//  window and the browser APIs: every property is a stub, every call
//  returns a stub, and a stub iterates as an empty list. No browser runs.
//
//  The checks:
//    - main.js links and runs to its end in the stub (O.find is set)
//    - the star chart (chart-layout.js) has no label over a label, star or
//      line, nothing cut by the frame, no constellations that overlap
//    - every registered key except DIRECTORY_ONLY is in FIND_ITEMS
//    - every such page is a result of a search for its own label
//    - every port (CREDITS key) is a result of a search for "port"
//    - every Ten Minute Physics port is a result of "ten minute physics"
//      and of "muller" (accent folded)
//    - no DIRECTORY_ONLY page is in FIND_ITEMS
//    - the hero search text is true: its number <= the searchable count
//    - image budget: no <img> in index.html or in generated markup has a
//      src; every one has width and height; every file it names exists;
//      every key in thumbs/list.js has thumbs/sm/<key>.jpg at 320x200
//    - the hero sky canvas DPR cap (O.skyDpr): at most 1.5 and 4 M px
//    - the browser demo panel: no /play/ iframe at load, one after a click
//      on #playOpen, none after Close
//    - a jsdom boot of index.html: 0 errors, 0 images with a src at load,
//      and the image loader (O.lazy) fills and empties groups and rails.
//      jsdom is not in the repo. Set JSDOM_DIR to a folder whose
//      node_modules holds jsdom (npm i jsdom@24 there), else this part is
//      skipped with a note.
//    - bounded work in the jsdom boot: the listener count stays the same
//      over 20 resize events, and a hidden tab asks for no animation
//      frame and frees the sky canvas
//    - phone and tablet layouts (async function phoneLayouts), a jsdom boot
//      per home viewport with a matchMedia for it. The CSS checks use
//      tools/css-viewport.mjs (declared sizes, no layout engine):
//      the dock search and the chip row show, the chips scroll in their row
//      with snap, html (not body) holds overflow-x, no declared width is
//      wider than the viewport, touch targets are 44 px, the star chart is
//      the sector list below 1024 px (6 region headings, 25 sectors, one
//      open at a time, a chip opens its sector), and a phone image takes
//      its thumbs/sm copy with no srcset.
//
//  Exit 1 on any failure.
//
//  grep -n targets
//    DOM stub ............. "function stub"
//    sandbox load ......... "const FILES"
//    checks ............... "check("
//    image checks ......... "image budget"
//    jsdom boot ........... "async function jsdomBoot"
//    phone layouts ........ "async function phoneLayouts"
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HOME = path.dirname(fileURLToPath(import.meta.url));
const FILES = [
  path.join(HOME, 'thumbs', 'list.js'),
  path.join(HOME, '..', '..', 'lib', 'nav-data.js'),
  path.join(HOME, 'sectors.js'),
  path.join(HOME, '..', '..', 'lib', 'site-search.js'),
  path.join(HOME, 'chart-layout.js'),
  path.join(HOME, 'main.js'),
];

// A callable proxy: any property read gives a stub, a call gives a stub,
// it iterates as empty, and it turns into 0 or '' when coerced.
function stub() {
  const fn = function () {};
  return new Proxy(fn, {
    get(t, k) {
      if (k === Symbol.iterator) return function* () {};
      if (k === Symbol.toPrimitive) return hint => (hint === 'number' ? 0 : '');
      if (k === 'then') return undefined;
      if (k === 'length') return 0;
      if (k in t && k !== 'name') return t[k];
      if (!(k in store(t))) store(t)[k] = stub();
      return store(t)[k];
    },
    set(t, k, v) { store(t)[k] = v; return true; },
    apply() { return stub(); },
    construct() { return stub(); },
    has() { return true; },
  });
}
const STORES = new WeakMap();
function store(t) { if (!STORES.has(t)) STORES.set(t, {}); return STORES.get(t); }

const ctx = {
  console, Math, JSON, Date, Map, Set, WeakMap, Array, Object, String, Number, Promise, RegExp, Symbol, Error,
  setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
  requestAnimationFrame: () => 0, cancelAnimationFrame() {},
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  document: stub(), location: { protocol: 'https:', hash: '', href: 'https://davesgames.io/stella-nova/pages/home/' },
  navigator: stub(), localStorage: stub(), sessionStorage: stub(), history: stub(),
  IntersectionObserver: function () { return { observe() {}, unobserve() {}, disconnect() {} }; },
  ResizeObserver: function () { return { observe() {}, unobserve() {}, disconnect() {} }; },
  MutationObserver: function () { return { observe() {}, disconnect() {} }; },
  Event: function () {}, CustomEvent: function () {}, Image: function () { return stub(); },
  getComputedStyle: () => stub(), addEventListener() {}, removeEventListener() {},
  innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, fetch: () => new Promise(() => {}),
};
ctx.window = ctx; ctx.self = ctx; ctx.parent = ctx; ctx.top = ctx;
vm.createContext(ctx);

let fails = 0, passes = 0;
function check(name, ok, detail) {
  if (ok) { passes++; console.log('ok    ' + name); }
  else { fails++; console.log('FAIL  ' + name + (detail ? '\n      ' + detail : '')); }
}

for (const f of FILES) {
  try { vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f }); }
  catch (e) { check('load ' + path.relative(HOME, f), false, e.stack.split('\n').slice(0, 3).join('\n      ')); }
}
const O = ctx.Observatory;
check('main.js ran to its end (O.find is set)', !!(O && O.find));
// The deep stub gives every value a forEach, so it cannot catch $(sel) (one
// element) used where $$(sel) (a list) is meant. 799367a did that and the
// home page stopped at load in the browser. Check the source instead.
{
  const src = fs.readFileSync(path.join(HOME, 'main.js'), 'utf8');
  const bad = [...src.matchAll(/(?<![$\w])\$\(([^()]|\([^()]*\))*\)\.forEach/g)].map(m => m[0].slice(0, 60));
  check('main.js never calls forEach on $(sel) (one element; use $$)', !bad.length, bad.join(' | '));
}
// The star chart is readable (chart-layout.js): at the desktop chart
// widths no label covers another label or a star or line of any
// constellation, nothing is cut by the frame, and no two constellations
// share space. At 760 px (the narrowest two-column chart) one touch is
// allowed: the labels are then large against the chart.
{
  const pages = O.allPages(), groupsOf = sec => O.sectorGroups(sec, pages);
  for (const [px, allow] of [[760, 1], [900, 0], [1100, 0]]) {
    const r = O.chartIssues(O.layoutChart(O.SECTORS, groupsOf, O.LAYOUT, { chartPx: px }));
    const sum = Object.values(r).reduce((a, b) => a + b, 0);
    check(`star chart at ${px} px: labels clear of labels, stars and lines; nothing cut; no shared space (${allow} allowed)`, sum <= allow,
      Object.entries(r).map(([k, v]) => k + ' ' + v).join(', '));
  }
}
if (!O || !O.find) { console.log(`\n${passes} passed, ${fails} failed`); process.exit(1); }

const { FIND_ITEMS, findResults, FIND_TEXT } = O.find;
const { DIRECTORY_ONLY, CREDITS, EXCLUDED } = O;
const pages = ctx.snPages();
const want = pages.filter(p => !DIRECTORY_ONLY.has(p.key));
const inIndex = new Set(FIND_ITEMS.map(it => it.key).filter(Boolean));
// findResults returns the top 8; "total" counts all. Look in all hits.
const hits = q => FIND_ITEMS.filter(it => {
  const terms = q.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/\s+/).filter(Boolean);
  return terms.every(t => it.hay.includes(t));
});

const missing = want.filter(p => !inIndex.has(p.key)).map(p => p.key);
check(`every registered key except DIRECTORY_ONLY is in FIND_ITEMS (${want.length})`, !missing.length, 'missing: ' + missing.join(', '));

const notFound = want.filter(p => !hits(p.label).some(it => it.key === p.key)).map(p => p.key);
check('every page is found by its label', !notFound.length, 'not found: ' + notFound.join(', '));

const top = want.filter(p => {
  const r = findResults(p.label);
  return r.total <= 8 && !r.res.some(it => it.key === p.key);
}).map(p => p.key);
check('a label search shows the page in the visible results', !top.length, 'not shown: ' + top.join(', '));

// SEARCH_WORDS (sectors.js): words a visitor types that the label lacks.
for (const [q, key] of [['magic', 'fly-duel'], ['mtg', 'fly-duel'], ['fruit fly', 'fly-duel'], ['card game', 'fly-duel'], ['drosophila', 'fly-duel'],
  ['n-body', 'gravity-lab'], ['lagrange', 'gravity-lab'], ['moon crashes into earth', 'planet-collision'], ['giant impact', 'planet-collision'], ['tidal disruption', 'roche-limit']]) {
  check(`search "${q}" finds ${key}`, hits(q).some(it => it.key === key));
}
const ports = Object.keys(CREDITS).filter(k => pages.some(p => p.key === k));
const portHits = new Set(hits('port').map(it => it.key));
const lostPorts = ports.filter(k => !portHits.has(k));
check(`every port is found by "port" (${ports.length})`, !lostPorts.length, 'not found: ' + lostPorts.join(', '));

const excl = [...EXCLUDED].filter(k => pages.some(p => p.key === k));
check(`every registered EXCLUDED page is searchable (${excl.length})`, excl.every(k => inIndex.has(k)), excl.filter(k => !inIndex.has(k)).join(', '));
check('every registered EXCLUDED page has a credit line', excl.every(k => CREDITS[k]), excl.filter(k => !CREDITS[k]).join(', '));

const tmp = ports.filter(k => /Ten Minute Physics/.test(CREDITS[k]));
for (const q of ['ten minute physics', 'muller', 'Müller']) {
  const h = new Set(hits(q).map(it => it.key));
  const lost = tmp.filter(k => !h.has(k));
  check(`every Ten Minute Physics port is found by "${q}" (${tmp.length})`, !lost.length, 'not found: ' + lost.join(', '));
}

// Ranked search: lib/search-index.js loaded, findResults uses snSearch.
// The index must be current (tools/search-index.mjs --check).
{
  const { execFileSync } = await import('node:child_process');
  let fresh = true, msg = '';
  try { msg = execFileSync('node', [path.join(HOME, '..', '..', '..', 'tools', 'search-index.mjs'), '--check'], { encoding: 'utf8' }).trim(); }
  catch (e) { fresh = false; msg = String(e.stdout || e.message).trim(); }
  check('lib/search-index.js is up to date', fresh, msg);
  vm.runInContext(fs.readFileSync(path.join(HOME, '..', '..', 'lib', 'search-index.js'), 'utf8'), ctx);
  check('snSearch is ready after the index loads', !!(ctx.snSearch && ctx.snSearch.ready()));
  const idxKeys = new Set(ctx.SN_SEARCH_INDEX.pages.map(r => r.k));
  const noRow = want.filter(p => !idxKeys.has(p.key)).map(p => p.key);
  check(`every searchable page has an index row (${idxKeys.size})`, !noRow.length, 'missing: ' + noRow.join(', '));
  const lost = want.filter(p => !findResults(p.label).res.some(it => it.key === p.key)).map(p => p.key);
  check('ranked: a label search shows the page in the top 8', !lost.length, 'not shown: ' + lost.join(', '));
  const s = findResults('strings');
  check(`ranked: "strings" finds string-lab first and ${s.total} pages in all`, s.res[0] && s.res[0].key === 'string-lab' && s.total >= 8, s.res.map(it => it.key).join(' '));
  for (const [q, key] of [['violins', 'string-lab'], ['guitar', 'string-lab'], ['strng', 'string-lab'], ['orbits', 'orbital'], ['blackholes', 'blackhole'], ['fruit fly', 'fly-duel'], ['tidal disruption', 'roche-limit']]) {
    const r = findResults(q);
    check(`ranked: "${q}" finds ${key} in the top 8`, r.res.some(it => it.key === key), r.res.map(it => it.key).join(' '));
  }
  check('ranked: a nonsense word finds nothing', findResults('zzzzqx').total === 0);
}

const leak = [...DIRECTORY_ONLY].filter(k => inIndex.has(k));
check('no DIRECTORY_ONLY page is in FIND_ITEMS', !leak.length, 'leaked: ' + leak.join(', '));

const n = Number((FIND_TEXT.match(/(\d+)\+/) || [])[1]);
check(`hero search text "${FIND_TEXT}" is true (${inIndex.size} searchable)`, n > 0 && n <= inIndex.size && inIndex.size - n < 10);

const html = fs.readFileSync(path.join(HOME, 'index.html'), 'utf8');
check('index.html hero placeholder matches FIND_TEXT', html.includes(`placeholder="${FIND_TEXT}: black hole, chord, fire, orbit"`));

// ── image budget ──────────────────────────────────────────────────────────
{
  const imgs = [...html.matchAll(/<img\s[^>]*>/g)].map(m => m[0]);
  const withSrc = imgs.filter(t => /\ssrc=/.test(t));
  check(`no <img> in index.html has a src at load (${imgs.length} images)`, imgs.length > 0 && !withSrc.length, withSrc.slice(0, 3).join(' | '));
  const noWH = imgs.filter(t => !/\swidth="\d+"/.test(t) || !/\sheight="\d+"/.test(t));
  check('every <img> in index.html has width and height', !noWH.length, noWH.slice(0, 3).join(' | '));
  const { imgTag, SIZES } = O.img;
  const keys = [...O.THUMB_KEYS];
  const gen = [...keys.map(k => imgTag(`thumbs/${k}.jpg`, SIZES.card)), ...[1, 2, 3, 4, 5, 6].map(i => imgTag(`media/game-${i}.jpg`, SIZES.sector))];
  check(`no generated thumbnail <img> has a src (${gen.length})`, gen.every(t => !/\ssrc=/.test(t) && /\sdata-src=/.test(t)));
  check('every generated thumbnail <img> has width and height', gen.every(t => /\swidth="\d+"/.test(t) && /\sheight="\d+"/.test(t)));
  const named = [...html.matchAll(/data-src(?:set)?="([^"]+)"/g), ...gen.join(' ').matchAll(/data-src(?:set)?="([^"]+)"/g)]
    .flatMap(m => m[1].split(',').map(x => x.trim().split(/\s+/)[0]));
  const lost = [...new Set(named)].filter(f => !fs.existsSync(path.join(HOME, f)));
  check(`every image file named by data-src or data-srcset exists (${new Set(named).size})`, !lost.length, lost.slice(0, 5).join(', '));
  const { jpegSize } = await import(new URL('../../../tools/thumbs-small.mjs', import.meta.url));
  const noSm = keys.filter(k => { const f = path.join(HOME, 'thumbs', 'sm', k + '.jpg'); if (!fs.existsSync(f)) return true; const z = jpegSize(f); return !z || z.w !== 320 || z.h !== 200; });
  check(`every listed key has thumbs/sm/<key>.jpg at 320x200 (${keys.length})`, !noSm.length, noSm.join(', '));
  const sd = O.skyDpr;
  check('sky canvas DPR: 1440x1400 at DPR 2 stays <= 1.5 and <= 4 M px', sd(1440, 1400, 2) <= 1.5 && 1440 * 1400 * sd(1440, 1400, 2) ** 2 <= 4e6 + 1);
  check('sky canvas DPR: 390x1800 at DPR 3 is 1.5', sd(390, 1800, 3) === 1.5);
  check('sky canvas DPR: never above the screen DPR, never under 1 on high DPI', sd(1440, 900, 1) === 1 && sd(3840, 2400, 2) === 1);
}

// ── jsdom boot ────────────────────────────────────────────────────────────
async function jsdomBoot() {
  let JSDOM, VirtualConsole;
  try {
    const dir = process.env.JSDOM_DIR;
    const { createRequire } = await import('node:module');
    const req = createRequire(dir ? path.join(path.resolve(dir), 'x.js') : import.meta.url);
    ({ JSDOM, VirtualConsole } = req('jsdom'));
  } catch (e) { console.log('skip  jsdom boot (jsdom not found; set JSDOM_DIR)'); return; }
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (!/Could not parse CSS/.test(e.message)) errors.push(e.message); });
  vc.on('error', (...a) => errors.push('console.error ' + a.join(' ')));
  const ios = [];
  let adds = 0, rafs = 0;
  const dom = await JSDOM.fromFile(path.join(HOME, 'index.html'), {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.devicePixelRatio = 2;
      const ET = w.EventTarget.prototype, add = ET.addEventListener;
      ET.addEventListener = function (...a) { adds++; return add.apply(this, a); };
      const raf = w.requestAnimationFrame;
      w.requestAnimationFrame = cb => { rafs++; return raf.call(w, cb); };
      w.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {} });
      w.IntersectionObserver = class { constructor(cb, o) { this.cb = cb; this.o = o || {}; this.t = []; ios.push(this); } observe(t) { this.t.push(t); } unobserve() {} disconnect() {} takeRecords() { return []; } };
      w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
      // Canvas: every 2D call is a no-op. jsdom has no canvas.
      const g = new Proxy(function () {}, { get: (t, k) => (k === 'createRadialGradient' || k === 'createLinearGradient') ? () => ({ addColorStop() {} }) : typeof k === 'string' && k !== 'canvas' ? () => {} : undefined, set: () => true });
      w.HTMLCanvasElement.prototype.getContext = function () { return g; };
      w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = function () {};
    },
  });
  const w = dom.window, d = w.document;
  await new Promise(r => (d.readyState === 'complete' ? r() : w.addEventListener('load', r)));
  await new Promise(r => setTimeout(r, 200));
  const imgs = [...d.querySelectorAll('img')];
  check(`jsdom boot: no error (${errors.length})`, !errors.length, errors.slice(0, 3).join(' | '));
  check('jsdom boot: main.js ran (O.lazy is set)', !!(w.Observatory && w.Observatory.lazy));
  check(`jsdom boot: 0 of ${imgs.length} images have a src at load`, imgs.length > 100 && imgs.every(i => !i.getAttribute('src')), imgs.filter(i => i.getAttribute('src')).length + ' with src');
  check('jsdom boot: every image has width and height', imgs.every(i => i.getAttribute('width') && i.getAttribute('height')));
  // Drive the loader by hand: near/far are the observers with 400/1200 px margins.
  const near = ios.find(o => o.o.rootMargin === '400px 0px'), far = ios.find(o => o.o.rootMargin === '1200px 0px');
  const portals = d.querySelector('.portals');
  check('jsdom boot: the loader watches the portals, rails, inspector, tip and search lists', !!near && near.t.includes(portals) && near.t.includes(d.getElementById('featuredRail')) && near.t.includes(d.getElementById('inspector')) && near.t.includes(d.getElementById('chartTip')) && d.querySelectorAll('.find-list').length > 0 && [...d.querySelectorAll('.find-list')].every(l => near.t.includes(l)));
  if (near && far) {
    near.cb([{ target: portals, isIntersecting: true }]);
    const pi = [...portals.querySelectorAll('img')];
    check('loader: a near group gets src and srcset', pi.length === 4 && pi.every(i => i.getAttribute('src') && i.getAttribute('srcset')));
    check('loader: a portal game image takes media/sm (640 px) as src', /^media\/sm\/game-\d\.jpg$/.test(pi[0].getAttribute('src')));
    far.cb([{ target: portals, isIntersecting: false }]);
    check('loader: a far group drops src and srcset', pi.every(i => !i.getAttribute('src') && !i.getAttribute('srcset')));
    // Rail window: cards 336 px apart in a 1440 px rail.
    const rail = d.getElementById('featuredRail');
    const cards = [...rail.querySelectorAll('.card')];
    let shift = 0;
    rail.getBoundingClientRect = () => ({ left: 0, right: 1440, width: 1440, top: 0, bottom: 400 });
    cards.forEach((c, i) => { c.getBoundingClientRect = () => ({ left: i * 336 - shift, right: i * 336 + 320 - shift, width: 320, top: 0, bottom: 300 }); });
    near.cb([{ target: rail, isIntersecting: true }]);
    const loaded = () => cards.map(c => !!c.querySelector('img[src]'));
    const want = cards.map((c, i) => !!c.querySelector('img') && i * 336 < 2880);
    check(`loader: a rail loads cards up to 2 widths on (${loaded().filter(Boolean).length} of ${cards.length})`, loaded().join() === want.join());
    shift = 6000; w.Observatory.lazy.fill(rail);
    check('loader: a rail drops cards more than 2.5 widths back', cards.every((c, i) => i * 336 + 320 - shift >= -3600 || !c.querySelector('img[src]')));
  }
  // Browser demo: nothing of the game loads before a click on #playOpen.
  // The click shows #play with a /play/ iframe; Close removes the iframe.
  const playFrames = () => [...d.querySelectorAll('iframe')].filter(f => /\/play\/$/.test(f.getAttribute('src') || ''));
  const playPanel = d.getElementById('play');
  check('play: no game iframe and the panel is hidden at load', playFrames().length === 0 && !!playPanel && playPanel.hidden);
  d.getElementById('playOpen').click();
  check('play: a click shows the panel with one /play/ iframe', !playPanel.hidden && playFrames().length === 1 && d.getElementById('playOpen').getAttribute('aria-expanded') === 'true');
  d.getElementById('playClose').click();
  check('play: Close removes the iframe and hides the panel', playPanel.hidden && d.querySelectorAll('#playFrame iframe').length === 0);
  // Bounded work: 20 resizes add no listener; a hidden tab stops frames.
  const a0 = adds;
  for (let i = 0; i < 20; i++) { w.dispatchEvent(new w.Event('resize')); await new Promise(r => setTimeout(r, 160)); }
  check(`bounded: 20 resizes add no listener (${a0} -> ${adds})`, adds === a0);
  Object.defineProperty(d, 'hidden', { value: true, configurable: true });
  d.dispatchEvent(new w.Event('visibilitychange'));
  const r0 = rafs;
  await new Promise(r => setTimeout(r, 300));
  const sky = d.getElementById('sky');
  check(`bounded: a hidden tab asks for no frame (${rafs - r0}) and frees the sky canvas (${sky.width}x${sky.height})`, rafs === r0 && sky.width === 0);
  w.close();
}
await jsdomBoot();

// ── phone and tablet layouts ──────────────────────────────────────────────
// The home page runs in the shell frame. Its viewport is the screen less
// the top bar (56 px), and on a 1024 px tablet less the sidebar (290 px).
// 1024x768 is also checked alone (the page opened without the shell).
async function phoneLayouts() {
  let JSDOM, VirtualConsole;
  try {
    const dir = process.env.JSDOM_DIR;
    const { createRequire } = await import('node:module');
    const req = createRequire(dir ? path.join(path.resolve(dir), 'x.js') : import.meta.url);
    ({ JSDOM, VirtualConsole } = req('jsdom'));
  } catch (e) { console.log('skip  phone layouts (jsdom not found; set JSDOM_DIR)'); return; }
  const { mediaMatches, parseCss, styleOf, px, makeMatchMedia } = await import(new URL('../../../tools/css-viewport.mjs', import.meta.url));
  const css = parseCss(fs.readFileSync(path.join(HOME, 'style.css'), 'utf8'));
  const VPS = [
    ['360x740 phone', 360, 684, true], ['390x844 phone', 390, 788, true], ['430x932 phone', 430, 876, true],
    ['768x1024 tablet', 768, 968, true], ['844x390 landscape phone', 844, 334, true],
    ['1024x768 tablet in the shell', 734, 712, true], ['1024x768 tablet alone', 1024, 768, true],
  ];
  for (const [name, W, H, coarse] of VPS) {
    const vp = { w: W, h: H, coarse };
    const tag = `${name} (${W}x${H})`;
    const errors = [];
    const vc = new VirtualConsole();
    vc.on('jsdomError', e => { if (!/Could not parse CSS/.test(e.message)) errors.push(e.message); });
    vc.on('error', (...a) => errors.push('console.error ' + a.join(' ')));
    const seen = [];
    const dom = await JSDOM.fromFile(path.join(HOME, 'index.html'), {
      runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
      beforeParse(w) {
        w.devicePixelRatio = 3;
        w.innerWidth = W; w.innerHeight = H;
        w.matchMedia = makeMatchMedia(vp);
        w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
        w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
        const g = new Proxy(function () {}, { get: (t, k) => (k === 'createRadialGradient' || k === 'createLinearGradient') ? () => ({ addColorStop() {} }) : typeof k === 'string' && k !== 'canvas' ? () => {} : undefined, set: () => true });
        w.HTMLCanvasElement.prototype.getContext = function () { return g; };
        w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = function () { seen.push(this); };
      },
    });
    const w = dom.window, d = w.document;
    await new Promise(r => (d.readyState === 'complete' ? r() : w.addEventListener('load', r)));
    await new Promise(r => setTimeout(r, 100));
    const $ = q => d.querySelector(q), $$ = q => [...d.querySelectorAll(q)];
    const st = el => styleOf(el, css, vp);
    const small = mediaMatches('(max-width: 759px), (max-height: 500px) and (pointer: coarse)', vp);
    check(`${tag}: boots with no error`, !errors.length, errors.slice(0, 3).join(' | '));

    // Controls: the dock search and the chips.
    const chips = $('.dock-chips'), cs = st(chips), c0 = st($('.chip'));
    check(`${tag}: the dock search and the chip row show`, st($('.find-dock')).display !== 'none' && cs.display !== 'none' && !!$('.find-dock input'));
    check(`${tag}: the chips scroll in their row with snap`, cs['overflow-x'] === 'auto' && /^x /.test(cs['scroll-snap-type'] || '') && cs['overscroll-behavior-x'] === 'contain' && c0['scroll-snap-align'] === 'start' && c0.flex === 'none',
      JSON.stringify({ o: cs['overflow-x'], s: cs['scroll-snap-type'], a: c0['scroll-snap-align'] }));
    check(`${tag}: overflow-x is on html, not on body (sticky dock)`, st(d.documentElement)['overflow-x'] === 'hidden' && !st(d.body)['overflow-x'] && st($('.dock')).position === 'sticky');

    // Widths.
    const wide = [];
    for (const el of $$('body *')) {
      const s = st(el);
      for (const pr of ['width', 'min-width']) { const v = px(s[pr], vp); if (v > W + 0.5) wide.push(`${el.tagName.toLowerCase()}.${el.className} ${pr}:${s[pr]}`); }
    }
    check(`${tag}: no declared width is wider than ${W} px`, !wide.length, wide.slice(0, 4).join(' | '));

    // Touch targets.
    const tiny = [];
    for (const q of ['.chip', '.find-dock input', '.find-hero input', '.dock-mark', '#sectors .sector-head', '.dir li a', '.rail-btn']) {
      const el = $(q); if (!el) { tiny.push(q + ' missing'); continue; }
      const s = st(el);
      if (s.display === 'none') continue;
      const h = Math.max(px(s['min-height'], vp) || 0, px(s.height, vp) || 0);
      if (!(h >= 44)) tiny.push(`${q} ${h}`);
    }
    check(`${tag}: chips, search fields, sector heads and links are 44 px targets`, !tiny.length, tiny.join(', '));

    // The star chart or the sector list.
    const noChart = W <= 1023;
    check(`${tag}: ${noChart ? 'the sector list shows and the chart hides' : 'the star chart shows'}`,
      noChart ? st($('#chart')).display === 'none' && st($('#sectors')).display === 'block' : st($('#chart')).display !== 'none' && st($('#sectors')).display === 'none');
    const secs = $$('#sectors details.sector');
    check(`${tag}: the sector list has 6 region headings and 26 closed sectors`, $$('#sectors .sec-region').length === 6 && secs.length === 26 && secs.every(x => !x.open), `${$$('#sectors .sec-region').length} regions, ${secs.length} sectors`);
    if (noChart) {
      secs[3].querySelector('summary').click();
      secs[7].querySelector('summary').click();
      check(`${tag}: a tap opens a sector and closes the open one`, secs[7].open && !secs[3].open && $$('#sectors details[open]').length === 1);
      secs[7].querySelector('summary').click();
      check(`${tag}: a second tap closes it`, !secs[7].open);
      $('.chip[data-goto="quantum"]').click();
      check(`${tag}: a chip opens its sector and scrolls to it`, $('#sec-quantum').open && seen.includes($('#sec-quantum')));
      check(`${tag}: the sectors stack in one column`, st($('#sectors')).display === 'block' && !st(secs[0]).float && !/inline/.test(st(secs[0]).display || ''));
    }

    // Thumbnails.
    const img = $('#sec-quantum .card img[data-srcset]') || $('.card img[data-srcset]');
    w.Observatory.lazy.on(img);
    if (small) check(`${tag}: a card image takes the 320x200 thumbs/sm copy, no srcset`, /^thumbs\/sm\/[\w-]+\.jpg$/.test(img.getAttribute('src')) && !img.getAttribute('srcset'), img.getAttribute('src'));
    else check(`${tag}: a card image takes its srcset (sm 320w, full 640w)`, /thumbs\/sm\/.+ 320w/.test(img.getAttribute('srcset') || ''), img.getAttribute('srcset'));
    w.close();
  }
}
await phoneLayouts();

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
