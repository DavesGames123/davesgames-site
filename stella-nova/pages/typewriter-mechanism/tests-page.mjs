// ============================================================================
//  TYPEWRITER MECHANISM  ·  tests-page.mjs — run main.js in node, no browser
// ----------------------------------------------------------------------------
//  node stella-nova/pages/typewriter-mechanism/tests-page.mjs
//  Resolves `three` as the importmap of index.html does, stubs the DOM from the
//  ids in index.html, then imports main.js and drives it: frames, typing through
//  its own key handlers, a tap on a 3D key, every button, and the saver.
//
//  NOT REAL HERE: WebGLRenderer (render only updates the matrices), so no
//  shader, shadow or pixel is checked; PMREMGenerator.fromScene needs a GL
//  context and returns an empty texture; canvas 2D calls do nothing.
//
//  GREP MAP:  register . class El . // drive . // saver . // static checks
// ============================================================================
import fs from 'node:fs';
import { register } from 'node:module';

const here = new URL('./', import.meta.url);
const html = fs.readFileSync(new URL('index.html', here), 'utf8');
const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
const THREE_URL = new URL(map.three, here).href, ADDONS = new URL(map['three/addons/'], here).href;
// main.js and the addons get the real three, but with a fake renderer and PMREM
const WRAP = 'data:text/javascript,' + encodeURIComponent(`
  export * from ${JSON.stringify(THREE_URL)};
  import { Texture } from ${JSON.stringify(THREE_URL)};
  export class WebGLRenderer {
    constructor(o) { this.domElement = o.canvas; this.shadowMap = {}; this.frames = 0; globalThis.__renderer = this; }
    setSize(w, h) { this.size = [w, h]; } setPixelRatio(r) { this.ratio = r; }
    render(scene, camera) { scene.updateMatrixWorld(); camera.updateMatrixWorld(); this.scene = scene; this.frames++; }
  }
  export class PMREMGenerator { fromScene(s) { s.updateMatrixWorld(); return { texture: new Texture() }; } dispose() {} }
`);
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) {
  if (s === 'three') return { url: ${JSON.stringify(WRAP)}, shortCircuit: true };
  if (s.startsWith('three/addons/')) return n(${JSON.stringify(ADDONS)} + s.slice(13), c);
  return n(s, c);
}`));

let n = 0, fails = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL ' + msg); } };

const ctx2d = new Proxy({}, { get: (t, k) => k in t ? t[k] : (k === 'getImageData' ? () => ({ data: [] }) : () => ctx2d), set: (t, k, v) => { t[k] = v; return true; } });
class El {
  constructor(tag, attrs = {}) {
    this.tagName = tag.toUpperCase(); this.attrs = { ...attrs }; this.style = {}; this.dataset = {}; this.kids = []; this.on = {};
    this.hidden = 'hidden' in attrs; this.textContent = ''; this.width = 300; this.height = 150; this.clientWidth = 1000; this.clientHeight = 620;
    const cls = new Set();
    this.classList = { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, v) => (v ? cls.add(c) : cls.delete(c), v) };
    for (const [k, v] of Object.entries(attrs)) if (k.startsWith('data-')) this.dataset[k.slice(5)] = v;
  }
  addEventListener(t, f) { (this.on[t] ||= []).push(f); }
  removeEventListener(t, f) { this.on[t] = (this.on[t] || []).filter(g => g !== f); }
  dispatch(t, e = {}) { for (const f of this.on[t] || []) f({ target: this, preventDefault() {}, ...e }); }
  setAttribute(k, v) { this.attrs[k] = String(v); } getAttribute(k) { return this.attrs[k] ?? null; }
  appendChild(c) { this.kids.push(c); return c; }
  getContext() { return ctx2d; }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; }
  getRootNode() { return document; } setPointerCapture() {} releasePointerCapture() {} focus() {} blur() {}
}
const byId = {}, views = [], steps = [];
for (const [, tag, rest] of html.matchAll(/<([a-z0-9]+)((?:\s+[a-z-]+(?:="[^"]*")?)*)\s*>/g)) {
  const attrs = Object.fromEntries([...rest.matchAll(/([a-z-]+)(?:="([^"]*)")?/g)].map(m => [m[1], m[2] ?? '']));
  if (attrs.id) byId[attrs.id] = new El(tag, attrs);
  if ('data-view' in attrs) views.push(new El(tag, attrs));
}
for (let i = 0; i < (html.match(/<ol id="steps"[\s\S]*?<\/ol>/)[0].match(/<li>/g)).length; i++) steps.push(new El('li'));
const winEvents = new El('window'), rafs = new Map();
let rafId = 0, now = 1000;
const doc = new El('document');
Object.assign(doc, {
  hidden: false, documentElement: new El('html'), body: new El('body'),
  getElementById: id => byId[id] ?? null, createElement: t => new El(t),
  querySelectorAll: s => s === '[data-view]' ? views : s === '#steps li' ? steps : (() => { throw new Error('unstubbed selector ' + s); })(),
});
Object.assign(globalThis, {
  document: doc, window: globalThis, devicePixelRatio: 2, scrollY: 0, scrollTo() {},
  matchMedia: () => ({ matches: false }), ResizeObserver: class { constructor(f) { this.f = f; } observe() { this.f(); } },
  requestAnimationFrame: f => { rafs.set(++rafId, f); return rafId; }, cancelAnimationFrame: id => rafs.delete(id),
  addEventListener: (t, f) => winEvents.addEventListener(t, f), removeEventListener: (t, f) => winEvents.removeEventListener(t, f),
  dispatchEvent: e => { winEvents.dispatch(e.type, e); return true; },
});
globalThis.top = globalThis;
performance.now = () => now;
const frames = k => { for (let i = 0; i < k; i++) { now += 1000 / 60; const q = [...rafs.values()]; rafs.clear(); for (const f of q) f(now); } };

// drive
await import('./main.js');
const app = window.twApp, R = window.__renderer;
ok(app && R && rafs.size === 1, 'main.js loads, builds the scene and starts one frame loop');
const sceneRes = () => { const m = new Set(), t = new Set(); R.scene.traverse(o => { for (const x of [o.material].flat()) if (x) { m.add(x); for (const k of ['map', 'bumpMap']) if (x[k]) t.add(x[k]); } }); return [m.size, t.size]; };
frames(2);
const res0 = sceneRes();
const key = (type, code, k) => winEvents.dispatch(type, { code, key: k, target: doc.body });
let held = null;
const word = 'typewriter';
for (let i = 0; i < 120; i++) {
  if (held) { key('keyup', held[0], held[1]); held = null; }
  if (i % 12 === 0 && word[i / 12]) { const c = word[i / 12]; held = ['Key' + c.toUpperCase(), c]; key('keydown', ...held); }
  frames(1);
}
const printed = () => app.M.text.map(t => t.ch).join('');
ok(printed() === word, `the typed word prints: "${printed()}"`);
ok(R.frames >= 122, `frames rendered: ${R.frames}`);
ok(String(sceneRes()) === String(res0), `no material or texture is made while typing (${res0} -> ${sceneRes()})`);
ok(byId.hint.hidden && /line 1, column/.test(byId.pos.textContent), 'hint hides and the position readout updates');
// shift, then the keys with no typebar
key('keydown', 'ShiftLeft', 'Shift'); key('keydown', 'KeyA', 'A'); frames(12); key('keyup', 'KeyA', 'A'); key('keyup', 'ShiftLeft', 'Shift');
ok(printed().endsWith('A'), 'shift prints the upper character');
for (const [c, k] of [['Space', ' '], ['Backspace', 'Backspace'], ['Enter', 'Enter']]) { key('keydown', c, k); frames(20); key('keyup', c, k); }
frames(90);
ok(app.M.line === 1, 'Enter turns one line');
// jam message
key('keydown', 'KeyT', 't'); key('keydown', 'KeyY', 'y'); frames(8); frames(80); key('keyup', 'KeyT', 't'); key('keyup', 'KeyY', 'y');
// a tap on a 3D key
const canvas = byId.view;
{
  const hitsBefore = app.M.nStroke, mesh = app.sc.keyMeshes.find(m => m.userData.code === 'KeyG' && m.userData.part === 'cap');
  const p = mesh.getWorldPosition(new app.THREE.Vector3()).project(app.camera);
  canvas.dispatch('pointerdown', { clientX: (p.x + 1) / 2 * canvas.clientWidth, clientY: (1 - p.y) / 2 * canvas.clientHeight });
  winEvents.dispatch('pointerup'); frames(20);
  ok(app.M.nStroke > hitsBefore, 'a tap on a 3D key cap presses a key');
}
// every toggle on and off, every view
for (const id of ['slow', 'iso', 'ghost', 'labels', 'mute']) for (let i = 0; i < 2; i++) {
  byId[id].dispatch('click'); key('keydown', 'KeyN', 'n'); frames(15); key('keyup', 'KeyN', 'n'); frames(5);
}
ok(views.length === 4, 'four view buttons');
const poses = new Set();
for (const v of views) { v.dispatch('click'); frames(3); poses.add(app.camera.position.toArray().map(Math.round).join()); }
ok(poses.size === 4, 'each view moves the camera');
doc.hidden = true; doc.dispatch('visibilitychange'); ok(rafs.size === 0, 'the loop stops while hidden');
doc.hidden = false; doc.dispatch('visibilitychange'); ok(rafs.size === 1, 'the loop starts again');
byId.clear.dispatch('click'); ok(app.M.text.length === 0, 'Clear paper empties the text');

// saver
const M0 = app.M, cam0 = app.camera.position.clone(), msg0 = byId.msg.textContent;
await window.snSaver.enter({ seed: 5 });
ok(app.M !== M0 && doc.documentElement.classList.contains('tw-saver'), 'saver enter swaps the machine and hides the chrome');
for (const kind of ['wide', 'basket', 'bar', 'escape', 'return', 'body']) { window.snSaver.cut(kind); frames(400); ok(window.snSaver.debug().kind, 'saver shot ' + kind); }
window.snSaver.exit(); frames(10);
ok(app.M === M0 && app.camera.position.distanceTo(cam0) < 1e-6 && byId.msg.textContent === msg0 && !doc.documentElement.classList.contains('tw-saver'), 'saver exit puts the visitor state back');

// static checks
const src = fs.readFileSync(new URL('main.js', here), 'utf8');
const ids = [...src.matchAll(/(?:\$|getElementById)\(\s*'([^']+)'/g), ...src.matchAll(/\btog\('([^']+)'/g)].map(m => m[1]);
const missing = ids.filter(id => !byId[id]);
ok(ids.length > 8 && !missing.length, `every id in main.js is in index.html (${ids.length} uses, missing: ${missing})`);

console.log(fails ? `${fails} of ${n} page checks FAILED` : `all ${n} page checks passed`);
process.exit(fails ? 1 : 0);
