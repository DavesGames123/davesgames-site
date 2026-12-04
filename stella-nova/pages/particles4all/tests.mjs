// ============================================================================
//  PARTICLES4ALL  ·  tests.mjs - node checks (jsdom, no browser, no GPU)
// ----------------------------------------------------------------------------
//  Run: NODE_PATH=<dir>/node_modules node tests.mjs     (jsdom 24)
//  1 vendor PIN shas still match the files   2 page markup: credit links,
//  controls, [hidden] rule, guard order   3 no-WebGPU import: main.js shows
//  #nogpu, throws nothing   4 snSaver hook shape + plan/fit maths
//  5 driver with a mocked device: preset .ini and env fetched from vendor/ URLs,
//    teardown destroys the device, cancels the rAF, removes every listener
//  6 pour hose and grab maths   Prints "N passed, M failed".
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');

// 1 ---------------------------------------------------------------- PIN
{
  const pin = read('vendor/PIN');
  ok(/58d6fa6d/.test(pin), 'PIN names commit 58d6fa6d');
  let n = 0;
  for (const line of pin.split('\n')) {
    const m = line.match(/^([0-9a-f]{64})\s+(\S+)$/);
    if (!m) continue;
    n++;
    const got = crypto.createHash('sha256').update(fs.readFileSync(path.join(DIR, 'vendor', m[2]))).digest('hex');
    ok(got === m[1], 'sha ' + m[2]);
  }
  ok(n === 26, 'PIN lists 26 files, got ' + n);
}

// 2 ---------------------------------------------------------------- markup
const html = read('index.html'), css = read('style.css');
for (const u of ['https://github.com/matsuoka-601/Particles4All', 'https://particles4all.netlify.app', '../particles4all-maths/'])
  ok(html.includes(`href="${u}"`), 'link ' + u);
ok(/Ryo Matsuoka/.test(html) && /matsuoka-601/.test(html), 'credit names Ryo Matsuoka / matsuoka-601');
ok(/<div id="credit">[\s\S]*Ryo Matsuoka[\s\S]*<\/div>/.test(html), 'credit bar visible by default (not in hidden panel)');
for (const id of ['view', 'nogpu', 'b-pour', 'b-pause', 'b-reset', 'b-mode', 'b-more', 's-particles', 's-gravity', 's-iters',
  's-substeps', 's-quality', 's-solids', 's-mode', 's-pourspeed'])
  ok(html.includes(`id="${id}"`), 'control #' + id);
for (const p of ['small', 'medium', 'large', 'extreme']) ok(html.includes(`data-preset="${p}"`), 'preset button ' + p);
ok(/\[hidden\]\s*\{\s*display:\s*none\s*!important/.test(css), 'CSS [hidden]{display:none!important}');
ok(/gpu-guard\.js[\s\S]*wishlist\.js[\s\S]*stats-beacon\.js/.test(html.slice(0, html.indexOf('<meta'))), 'gpu-guard, wishlist, stats-beacon in order');
ok(html.indexOf('gpu-guard.js') > 0 && html.indexOf('gpu-guard.js') < html.indexOf('wishlist.js'), 'gpu-guard before wishlist');
ok(/viewport-fit=cover/.test(html), 'viewport-fit=cover');
ok(/pointer:\s*coarse/.test(css) && /orientation:\s*landscape/.test(css), 'phone layer: coarse pointer + landscape drawer');

// 3 ---------------------------------------------------------------- jsdom, no WebGPU
const require = createRequire(import.meta.url);
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { console.log('jsdom missing: set NODE_PATH'); process.exit(1); }
const dom = new JSDOM(html.replace(/<script[^>]*><\/script>/g, '').replace(/<script type="module"[^>]*><\/script>/, ''),
  { url: 'http://localhost/stella-nova/pages/particles4all/index.html', pretendToBeVisual: true });
const W = dom.window;
const setG = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
for (const k of ['window', 'document', 'location', 'HTMLElement'])
  setG(k, k === 'window' ? W : W[k] || W.document[k]);
setG('navigator', W.navigator);   // no .gpu
ok(!W.navigator.gpu, 'jsdom navigator has no gpu');
let thrown = null, mainMod = null;
try { mainMod = await import(pathToFileURL(path.join(DIR, 'main.js')).href); await mainMod.boot(); } catch (e) { thrown = e; }
ok(!thrown, 'main.js import + boot throws nothing' + (thrown ? ': ' + thrown.message : ''));
const ng = W.document.getElementById('nogpu');
ok(ng && !ng.hidden, 'no-WebGPU: #nogpu is shown');
ok(/WebGPU/.test(ng.textContent) && /Ryo Matsuoka/.test(ng.textContent), 'no-WebGPU message names WebGPU and credits Ryo Matsuoka');
ok(W.document.getElementById('loading').hidden === true, 'no-WebGPU: loading hidden');
console.log('NOWEBGPU: nogpu hidden=' + ng.hidden + ' thrown=' + thrown + ' text="' + ng.textContent.trim().slice(0, 60).replace(/\s+/g, ' ') + '"');

// 3b: particle readout shows the real count (extreme = 1,000,000)
{
  ok(mainMod.particleMax(1000000, false) === 1000000 && mainMod.particleMax(60000, false) === 300000, 'particleMax desktop');
  ok(mainMod.particleMax(60000, true) === 100000, 'particleMax coarse pointer cap 100k');
  const mk = n => ({ ui: { params: { targetParticleCount: n, gravity: 9.81, iterations: 4, substeps: 4 }, pourSpeed: 3, mode: 'orbit', solids: 'preset', pouring: false, pourLeft: 1, paused: false },
    ssfr: { renderScale: 1 }, onStatus() {}, setMode() {}, setParticles() {} });
  mainMod.wire(mk(1000000), false);
  const el = W.document.getElementById('s-particles');
  ok(Number(el.max) >= 1000000 && Number(el.value) === 1000000, 'slider holds 1,000,000 (max ' + el.max + ')');
  ok(W.document.getElementById('o-particles').textContent === (1000000).toLocaleString(), 'readout shows ' + W.document.getElementById('o-particles').textContent);
  mainMod.teardown();
  mainMod.wire(mk(60000), true);
  ok(Number(W.document.getElementById('s-particles').max) === 100000, 'coarse pointer keeps the 100k cap');
  mainMod.teardown();
}

// 4 ---------------------------------------------------------------- snSaver
const S = W.snSaver;
ok(S && typeof S.enter === 'function' && typeof S.exit === 'function' && typeof S.cut === 'function' && typeof S.debug === 'function', 'window.snSaver { enter, exit, cut, debug }');
ok(S.debug().running === false, 'snSaver.debug() idle shape');
const sv = await import(pathToFileURL(path.join(DIR, 'saver.js')).href);
const p1 = sv.makePlan(5, 30), p2 = sv.makePlan(5, 30), p3 = sv.makePlan(6, 30);
ok(JSON.stringify(p1) === JSON.stringify(p2) && JSON.stringify(p1) !== JSON.stringify(p3), 'plan is seeded');
ok(p1.every((s, i) => i === 0 || s.solids !== p1[i - 1].solids), 'no solids set twice in a row');
ok(p1.every(s => s.dur >= 6 && s.dur <= 12.5), 'shot durations 6-12 s');
for (const [asp, band] of [[16 / 9, null], [9 / 16, null], [9 / 16, { t: 500, b: 500 }], [1.6, { t: 260, b: 220 }]]) {
  const d = sv.fitDist([1.5, 1.5, 1], asp, band, 800);
  ok(d >= 2.7 && d < 15, `fitDist ${asp.toFixed(2)} ${JSON.stringify(band)} = ${d.toFixed(2)}`);
}
ok(sv.fitDist([1.5, 1.5, 1], 9 / 16, null, 800) > sv.fitDist([1.5, 1.5, 1], 16 / 9, null, 800), 'portrait stands further back');
// enter() with a fake handle: runs a shot, exit restores
{
  const calls = [];
  const fake = { stopped: false, ui: { params: { box: [1.5, 1.5, 1], gravity: 9.81, substeps: 4, iterations: 4 }, mode: 'push' },
    sim: { n: 100 }, cam: { az: 0, el: 0, dist: 0, target: [0, 0, 0] },
    setSolids: k => calls.push('solids:' + k), pour: b => calls.push('pour:' + b), setPaused: b => calls.push('pause:' + b) };
  const rafs = [];
  const fakeWin = { document: W.document, innerWidth: 450, innerHeight: 800, performance: { now: () => 0 },
    requestAnimationFrame: f => rafs.push(f) && rafs.length, cancelAnimationFrame: () => calls.push('cancel'),
    setTimeout: (f) => 0 };
  const hook = sv.install(() => fake, fakeWin);
  const labels = [];
  const r = await hook.enter({ calm: 0.5, seed: 3, label: i => labels.push(i) });
  ok(r && 'canvas' in r && r.warmupMs > 0, 'enter returns { canvas, warmupMs }');
  ok(calls.some(c => c.startsWith('solids:')) && fake.cam.dist > 0 && labels.length === 1 && labels[0].title === 'Particles4All', 'enter runs shot 0, frames camera, labels it');
  ok(W.document.documentElement.classList.contains('p4-saver'), 'enter hides GUI (html.p4-saver)');
  ok(hook.debug().running && hook.debug().index === 0, 'debug() while running');
  hook.cut('box'); ok(hook.debug().shot.solids === 'box', 'cut(key) forces solids kind');
  hook.exit();
  ok(!W.document.documentElement.classList.contains('p4-saver') && hook.debug().running === false && labels[labels.length - 1] === null, 'exit restores GUI and clears label');
  W.snSaver = S;
}

// 5 ---------------------------------------------------------------- driver with mocked device
const drv = await import(pathToFileURL(path.join(DIR, 'driver.js')).href);
const vscene = await import(pathToFileURL(path.join(DIR, 'vendor/src/scene.js')).href);
const vini = await import(pathToFileURL(path.join(DIR, 'vendor/src/settingsini.js')).href);
{
  const fetched = [];
  const fetchFn = async url => { fetched.push(String(url));
    const f = String(url).replace(/^file:\/\//, '');
    return { ok: fs.existsSync(f), status: fs.existsSync(f) ? 200 : 404, text: async () => fs.readFileSync(f, 'utf8') }; };
  let destroyed = 0, cfg = 0, unconf = 0, raf = 0, cancelled = [], loaded = [];
  const device = { destroy: () => destroyed++, addEventListener() {}, features: new Set(), queue: {} };
  const mkClass = (extra = {}) => class { constructor() { Object.assign(this, { transmit: [1, 1, 1], ior: 1.3, absorption: 0.4, roughness: 0.05,
    sunIntensity: 1, sunElevation: 20, sunAzimuth: 0, exposure: 1, groundReflection: 0, thicknessSteps: 40, splatRadius: 1, renderScale: 1, filter: 1,
    filterIterations: 3, filterSigma: 1, narrowDelta: 1, narrowMu: 1, thicknessRadius: 1, thicknessScale: 1, thicknessFilterSize: 1, depthCullFraction: 0,
    bilateralRange: 1, anisoRatio: 2, anisoRadiusScale: 1, anisoLambda: 1, anisoMinNeighbours: 5, anisoKs: 1, anisoStretch: 1, anisoLonely: 1,
    intensity: 1, yaw: 0, floorPlane: true }, extra); } clear() {} async load(src) { loaded.push(String(src)); } };
  class Cam { constructor() { this.az = 0; this.el = 0; this.dist = 2; this.target = [0, 0, 0]; } frame(b) { this.dist = 1.8 * Math.max(...b); } orbit() {} zoom() {} pan() {} }
  class Sim { constructor() { this.n = 0; this.stats = {}; }
    reset(p) { this.params = p; this.n = 10; this.h = 0.04; this.scene = { nFluid: 8, nBody: 2 }; this.pourBudget = 5; this.bodies = []; this.bodyPose = []; }
    step() {} releaseBody() {} }
  const deps = { Sim, Renderer: class { bindSim() {} setBox() {} resize() {} draw() {} }, Camera: Cam, screenRay: () => ({ origin: [0, 0, 0], dir: [0, 0, -1] }),
    SurfaceMesh: mkClass(), Solids: class { build() {} }, halfExtent: () => [0.1, 0.1, 0.1], RayMarch: mkClass(), FluidSSFR: mkClass(),
    GpuTimer: class {}, Environment: mkClass(), PRESETS: vscene.PRESETS, defaultParams: vscene.defaultParams, iniToQuery: vini.iniToQuery };
  const gpu = { getPreferredCanvasFormat: () => 'bgra8unorm', requestAdapter: async () => ({ limits: { maxStorageBuffersPerShaderStage: 10, maxBufferSize: 1 << 28 },
    requestDevice: async lim => { gpu.lim = lim; return device; } }) };
  const added = new Map(), removed = new Map();
  const cv = W.document.getElementById('view');
  const oa = cv.addEventListener.bind(cv), orm = cv.removeEventListener.bind(cv);
  cv.addEventListener = (t, f, o) => { added.set(t + f, (added.get(t + f) || 0) + 1); oa(t, f, o); };
  cv.removeEventListener = (t, f, o) => { removed.set(t + f, (removed.get(t + f) || 0) + 1); orm(t, f, o); };
  cv.getContext = () => ({ configure() { cfg++; }, unconfigure() { unconf++; } });
  const win = Object.assign(Object.create(null), { devicePixelRatio: 1, performance: { now: () => 0 },
    requestAnimationFrame: f => { raf++; return 77; }, cancelAnimationFrame: id => cancelled.push(id) });
  const base = pathToFileURL(path.join(DIR, 'vendor') + '/');
  const h = await drv.start({ canvas: cv, gpu, base, deps, win, fetchFn, preset: 'small' });
  ok(gpu.lim.requiredLimits.maxStorageBuffersPerShaderStage === 10, 'device limits clamp to the adapter (10 of 16)');
  ok(gpu.lim.requiredLimits.maxBufferSize === 1 << 28, 'maxBufferSize clamps to adapter');
  ok(fetched[0] === new URL('presets/small.ini', base).href, 'preset .ini fetched from vendor/ URL: ' + fetched[0]);
  ok(loaded[0] === new URL('env/quarry_cloudy_1k.hdr', base).href, 'environment loaded from vendor/env URL: ' + loaded[0]);
  ok(h.ui.params.iterations === 4 && h.ui.display === 3, 'small.ini applied (iterations 4, ssfr view)');
  await h.setPreset('medium');
  ok(fetched.at(-1).endsWith('vendor/presets/medium.ini') && h.ui.params.targetParticleCount === 100000 && h.ui.params.box[0] === 2, 'medium preset: 100000 particles, box 2 m');
  await h.setPreset('extreme');
  ok(h.ui.params.targetParticleCount === 1000000 && !fetched.at(-1).includes('extreme'), 'extreme preset inline (scene.js), no fetch');
  h.setIterations(7); h.setGravity(3); h.setParticles(20000);
  ok(h.ui.params.iterations === 7 && h.ui.params.gravity === 3 && h.ui.params.targetParticleCount === 20000, 'controls set iterations, gravity, particles');
  h.setSolids('torus'); ok(h.ui.params.bodies.join() === 'torus:0.8', 'solids: torus');
  h.setSolids('none'); ok(h.ui.params.bodies.length === 0, 'solids: none');
  ok(h.pour(true) === true && h.ui.pouring, 'pour on'); ok(h.pour() === false, 'pour toggles off');
  ok(raf >= 1 && added.size > 0, 'rAF scheduled and listeners added');
  h.stop();
  ok(destroyed === 1, 'teardown: device.destroy called once');
  ok(cancelled.includes(77), 'teardown: cancelAnimationFrame(77)');
  ok(unconf === 1, 'teardown: context unconfigured');
  ok([...added].every(([k, n]) => removed.get(k) === n), 'teardown: every canvas listener removed (' + added.size + ' kinds)');
  h.stop(); ok(destroyed === 1, 'second stop is a no-op');
  ok(h.stopped, 'handle.stopped');
}

// 6 ---------------------------------------------------------------- maths ported from vendor main.js
ok(drv.pourLatticeAcross(0.24, 0.02) === 12 && drv.pourRatePerSecond({ pourWidth: 0.24, pourSpeed: 3 }, 0.02) === Math.floor(144 * 3 / 0.025), 'pour rate matches vendor formula');
{
  const R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const t = drv.dragTarget(() => [0.1, 0.1, 0.1], [5, -5, 0.5], { shape: 'box' }, { rot: R }, [1.5, 1.5, 1]);
  ok(t[0] === 1.4 && t[1] === 0.1 && t[2] === 0.5, 'dragTarget clamps inside the tank');
  const sim = { bodies: [{ shape: 'sphere' }], bodyPose: [{ rot: R, centre: [0, 0, -2] }] };
  const p = drv.pickBody(() => [0.5, 0.5, 0.5], sim, [0, 0, 0], [0, 0, -1]);
  ok(p.body === 1 && Math.abs(p.t - 1.5) < 1e-9, 'pickBody hits a sphere at t=1.5');
  ok(drv.pickBody(() => [0.5, 0.5, 0.5], sim, [0, 0, 0], [0, 1, 0]).body === -1, 'pickBody misses');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
