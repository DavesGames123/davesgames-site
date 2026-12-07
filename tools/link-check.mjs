#!/usr/bin/env node
// ============================================================================
//  tools/link-check.mjs — node checks of how a link finds its page
// ----------------------------------------------------------------------------
//  A link to one page must open that page, not the home page. This file
//  checks the parts that carry a link to the shell route. No browser runs.
//
//    1. lib/link-resolve.js (vm): each registered key and each label
//       resolves; text that an app adds is cut; unknown text gives null
//    2. the shell (functions from the inline script of stella-nova/index.html,
//       vm with a fake window): the first route of #blackhole, #black-hole,
//       #Black%20Hole and #blackhole?utm=x mounts Black Hole and the URL gets
//       the exact key; an unknown hash mounts home, keeps the hash in
//       sessionStorage and asks for a worker update; the next shell start
//       takes the kept hash one time
//    3. index.html (root): the script keeps the query and the hash, and the
//       meta refresh is inside noscript
//    4. 404.html (vm, fake location): /blackhole, /black-hole and
//       /stella-nova/Black-Hole/ go to /stella-nova/#blackhole; a path that
//       names no page does not navigate
//
//  Usage (repo root):  node tools/link-check.mjs      Exit 1 on any failure.
// ============================================================================
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let fails = 0, passes = 0;
const ok = (cond, name) => { if (cond) passes++; else { fails++; console.log('FAIL  ' + name); } };
const eq = (a, b, name) => ok(a === b, name + '  (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')');

// ── 1. resolver ──────────────────────────────────────────────────────────
const base = { console };
base.window = base;
vm.createContext(base);
vm.runInContext(read('stella-nova/lib/nav-data.js'), base);
vm.runInContext(read('stella-nova/lib/link-resolve.js'), base);
const L = base.snLink, T = L.tables();
const keys = Object.keys(T.pages);
ok(keys.length > 100, 'tables() lists the pages');
ok(keys.every((k) => L.resolve(k, T.pages, T.labels) === k), 'each key resolves to itself');
ok(keys.every((k) => k === 'home' || L.resolve(k.toUpperCase(), T.pages, T.labels) === k), 'each key in upper case resolves (home is the default, not a match)');
const labelMiss = keys.filter((k) => k !== 'home' && L.resolve(T.labels[k], T.pages, T.labels) !== k);
// A label can be the folded text of a different key or of a second label.
ok(labelMiss.length <= keys.length * 0.05, 'labels resolve to their key (' + labelMiss.length + ' of ' + keys.length + ' do not: ' + labelMiss.slice(0, 8).join(', ') + ')');
for (const [t, want] of [['black-hole', 'blackhole'], ['Black%20Hole', 'blackhole'], ['BlackHole', 'blackhole'], ['blackhole?utm_source=x', 'blackhole'],
  ['blackhole&t=1', 'blackhole'], ['blackhole:~:text=hi', 'blackhole'], ['#blackhole', 'blackhole'], ['no-such-page-xyz', null], ['', null], ['home', 'home'], ['%E0%A4%A', null]]) {
  eq(L.resolve(t, T.pages, T.labels), want, 'resolve ' + JSON.stringify(t));
}
for (const [p, want] of [['/blackhole', 'blackhole'], ['/black-hole/', 'blackhole'], ['/stella-nova/Black-Hole/', 'blackhole'], ['/stella-nova/pages/blackhole/index.html', 'blackhole'],
  ['/blackhole.html', 'blackhole'], ['/nothing/here', null], ['/', null]]) {
  const r = L.fromPath(p, T.pages, T.labels);
  eq(r ? r.key : null, want, 'fromPath ' + p);
}
eq(L.fromPath('/wiki/e/iron', T.pages, T.labels) && L.fromPath('/wiki/e/iron', T.pages, T.labels).sub, 'e/iron', 'fromPath keeps the route after the key');

// ── 2. shell route ───────────────────────────────────────────────────────
const shell = read('stella-nova/index.html');
ok(/<script src="lib\/link-resolve\.js"><\/script>\s*<script>/.test(shell), 'the shell loads lib/link-resolve.js before its inline script');
const fn = (name) => { const m = new RegExp('^function ' + name + '\\(.*$', 'm').exec(shell); if (!m) throw new Error('no function ' + name); return m[0]; };
function startShell(hash, store) {
  const log = { mounts: [], updates: 0 };
  const w = { console, snLink: L, PAGES: T.pages, LABELS: T.labels, activeTab: null, activeSub: '' };
  w.window = w;
  w.location = { hash };
  w.history = { replaceState: (a, b, h) => { w.location.hash = h; }, pushState: (a, b, h) => { w.location.hash = h; } };
  w.sessionStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  w.navigator = { serviceWorker: { getRegistration: () => Promise.resolve({ update: () => { log.updates++; } }) } };
  vm.createContext(w);
  vm.runInContext(['var WANT_KEY=\'sn-want\';var pendingTab=null,swapBusy=false;', fn('pageRoute'), fn('tabHash'), fn('parseShellHash'), fn('setHistory'),
    'function currentFrame(){return null}', fn('wantedHash'), fn('resolveRoute'), fn('routeFromHash'),
    'function switchTab(id,sub,mode){activeTab=id;activeSub=sub||"";setHistory(tabHash(id,sub),mode||"push");LOG.mounts.push(id)}'].join('\n'), Object.assign(w, { LOG: log }));
  vm.runInContext('routeFromHash()', w);
  return { w, log };
}
for (const h of ['#blackhole', '#black-hole', '#Black%20Hole', '#BLACKHOLE', '#blackhole?utm_source=x']) {
  const s = startShell(h, {});
  eq(s.log.mounts.join(), 'blackhole', 'shell start at ' + h + ' mounts Black Hole');
  eq(s.w.location.hash, '#blackhole', 'shell start at ' + h + ' writes the exact key');
}
{ const s = startShell('#wiki/e/resources/iron-ingot', {}); eq(s.w.location.hash, '#wiki/e/resources/iron-ingot', 'a page route stays in the hash'); eq(s.log.mounts.join(), 'wiki', 'a page route mounts its page'); }
{ const s = startShell('', {}); eq(s.log.mounts.join(), 'home', 'no hash mounts home'); }
{
  const store = {};
  const s = startShell('#page-of-next-week', store);
  eq(s.log.mounts.join(), 'home', 'an unknown hash mounts home');
  eq(store['sn-want'], '#page-of-next-week', 'an unknown hash is kept in sessionStorage');
  await Promise.resolve(); await Promise.resolve();
  eq(s.log.updates, 1, 'an unknown hash asks the service worker for an update');
  // The reload after a worker update: the URL is #home, the kept hash now resolves.
  store['sn-want'] = '#black-hole';
  const s2 = startShell('#home', store);
  eq(s2.log.mounts.join(), 'blackhole', 'the next shell start takes the kept hash');
  eq(s2.w.location.hash, '#blackhole', 'the kept hash goes into the URL');
  ok(!('sn-want' in store), 'the kept hash is taken one time');
  const store3 = { 'sn-want': '#still-unknown' };
  const s3 = startShell('#home', store3);
  eq(s3.log.mounts.join(), 'home', 'a kept hash that no shell knows mounts home');
  ok(!('sn-want' in store3), 'a kept hash that no shell knows is not kept again');
  const store4 = { 'sn-want': '#blackhole' };
  const s4 = startShell('#wiki', store4);
  eq(s4.log.mounts.join(), 'wiki', 'a kept hash does not replace a real page hash');
}

// ── 3. root index.html ───────────────────────────────────────────────────
const root = read('index.html');
ok(root.includes("location.replace('/stella-nova/' + location.search + location.hash)"), 'root: the script keeps the query and the hash');
ok(!/http-equiv="refresh"/.test(root.replace(/<noscript>[\s\S]*?<\/noscript>/g, '')), 'root: no meta refresh outside noscript');
ok(/<noscript><meta http-equiv="refresh"/.test(root), 'root: the meta refresh is inside noscript');

// ── 4. 404.html ──────────────────────────────────────────────────────────
const nf = read('404.html');
ok(nf.includes('src="/stella-nova/lib/nav-data.js"') && nf.includes('src="/stella-nova/lib/link-resolve.js"'), '404: script URLs are absolute');
const inline = /<script>\s*([\s\S]*?)<\/script>/.exec(nf)[1];
function run404(pathname, search, hash) {
  let to = null;
  const el = { textContent: '' };
  const c = vm.createContext({ snLink: L, snPages: base.snPages, SN_HIDDEN: base.SN_HIDDEN, document: { getElementById: () => el },
    location: { pathname, search: search || '', hash: hash || '', replace: (u) => { to = u; } } });
  // tables() reads window.snPages: give the resolver its own window.
  c.window = c;
  vm.runInContext(inline.replace(/snLink\.tables\(\)/, 'TABLES'), Object.assign(c, { TABLES: T }));
  return to;
}
eq(run404('/blackhole'), '/stella-nova/#blackhole', '404: /blackhole');
eq(run404('/black-hole/'), '/stella-nova/#blackhole', '404: /black-hole/');
eq(run404('/stella-nova/Black-Hole/', '?utm_source=x'), '/stella-nova/?utm_source=x#blackhole', '404: label path, query kept');
eq(run404('/wiki', '', '#e/resources/iron-ingot'), '/stella-nova/#wiki/e/resources/iron-ingot', '404: the hash goes on as the page route');
eq(run404('/no/such/thing'), null, '404: a path that names no page does not navigate');

console.log((fails ? 'FAILED' : 'ok') + '  link-check: ' + passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
