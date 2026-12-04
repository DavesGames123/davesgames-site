// ============================================================================
//  SHADER WORLDS  ·  tests.mjs: node checks (no browser, no GPU)
//  Run: node tests.mjs        Prints "N passed, M failed".
//  1 build is current  2 files present  3 credits  4 vendor PIN (shasum -a 256 -c)
//  5 naga validates every WGSL string at each tier  6 Tint precedence grep (with a self test)
//  7 engine patches (no pointer lock, 2 frames in flight, pagehide teardown, phones Low)
//  8 CSS: [hidden] guard  9 page registry (skipped with a note until the nav entry exists)
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeWgsl } from './shaders.js';
import { COMMIT, CREDITS, WORLDS } from './page.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(DIR, '..', '..');
const VENDOR = path.join(ROOT, 'vendor', 'shader-skills-worlds-dive@2e3d0b30');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
const html = read('index.html'), css = read('style.css'), engine = read('engine.js');

// 1 ---------------------------------------------------------------- build current
{
  const r = spawnSync('node', [path.join(DIR, 'build.mjs'), '--check'], { encoding: 'utf8' });
  ok(r.status === 0 && /up to date/.test(r.stdout), 'build.mjs --check: ' + r.stdout.trim());
  console.log('build  : ' + r.stdout.trim());
}

// 2 ---------------------------------------------------------------- files
{
  for (const f of ['index.html', 'style.css', 'main.js', 'page.js', 'engine.js', 'shaders.js', 'build.mjs', 'src/input.js', 'tests.mjs']) ok(fs.existsSync(path.join(DIR, f)), 'file ' + f);
  for (const s of ['gpu-guard.js', 'wishlist.js', 'stats-beacon.js']) {
    ok(html.includes(`../../lib/${s}`) && fs.existsSync(path.join(ROOT, 'lib', s)), 'script lib/' + s);
  }
  ok(html.indexOf('gpu-guard.js') < html.indexOf('main.js'), 'gpu-guard loads before main.js');
  ok(!/screensaver/i.test(html + read('main.js')), 'no screensaver hook');
  console.log('files  : ok');
}

// 3 ---------------------------------------------------------------- credits
{
  for (const n of ['gokayfem', 'Maksymilian Dendura', 'SamG-Coder']) ok(html.includes(n), 'credit names ' + n);
  ok(COMMIT === '2e3d0b30d9b588d727159cc7e21b4a0dce50bb3e' && html.includes(COMMIT), 'pinned commit in page and page.js');
  for (const c of CREDITS) {
    ok(c.licence === 'MIT' && html.includes(c.licenceUrl) && html.includes(c.sourceUrl), 'credit links for ' + c.who);
    ok(c.licenceUrl.includes(COMMIT) || c.sourceUrl.includes(COMMIT), 'pinned url for ' + c.who);
  }
  ok(/not runnable in a browser/i.test(html) && /Rust\/wgpu/.test(html), 'landscape-engine card marked native, not runnable');
  ok(WORLDS.filter((w) => w.runnable).length === 1 && WORLDS[0].id === 'abyssal-garden', 'one runnable world');
  ok(html.includes('worlds/landscape-engine/LICENSE'), 'landscape-engine MIT link');
  for (const f of ['engine.js', 'shaders.js']) { const t = read(f).slice(0, 1200); ok(/Maksymilian Dendura/.test(t) && /gokayfem/.test(t) && t.includes(COMMIT) && /MIT/.test(t), f + ' credit header'); }
  console.log('credits: ' + CREDITS.map((c) => c.who).join(', '));
}

// 4 ---------------------------------------------------------------- vendor pin
{
  const r = spawnSync('shasum', ['-a', '256', '-c', 'PIN'], { cwd: VENDOR, encoding: 'utf8' });
  const lines = r.stdout.trim().split('\n');
  ok(r.status === 0 && lines.every((l) => l.endsWith(': OK')), 'vendor PIN verifies: ' + (r.stderr || lines.filter((l) => !l.endsWith(': OK')).join('; ')));
  console.log(`pin    : ${lines.filter((l) => l.endsWith(': OK')).length}/${lines.length} files OK`);
}

// 5 ---------------------------------------------------------------- naga
const SETS = [0, 1, 2].map((lv) => ({ lv, w: makeWgsl(lv, lv > 1 ? 256 : 512, lv ? 2048 : 4096, lv > 1 ? 1 : 4, lv > 1 ? 12 : 34) }));
{
  const naga = path.join(os.homedir(), '.cargo/bin/naga');
  if (!fs.existsSync(naga)) console.log('naga   : SKIP (~/.cargo/bin/naga not found)');
  else {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'swd-naga-'));
    let n = 0;
    for (const { lv, w } of SETS) for (const [name, code] of Object.entries(w)) {
      const f = path.join(tmp, `${name}.lv${lv}.wgsl`); fs.writeFileSync(f, code);
      const r = spawnSync(naga, [f], { encoding: 'utf8' }); n++;
      ok(r.status === 0, `naga ${name} LV${lv}: ${(r.stderr || r.stdout).split('\n').slice(0, 4).join(' | ')}`);
    }
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log(`naga   : ${n} modules validated (12 shaders x 3 tiers)`);
  }
}

// 6 ---------------------------------------------------------------- Tint precedence
// Chrome's Tint rejects mixing && with ||, and ^ with * / % + - & | << >> , unless parenthesised.
// Heuristic scan: operators seen at one bracket depth between statement separators.
export function tintMixes(src) {
  const code = src.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const bad = []; let stack = [new Set()]; let stmt = '';
  const flush = () => { stmt = ''; stack = [new Set()]; };
  for (let i = 0; i < code.length; i++) {
    const c = code[i], two = code.substr(i, 2);
    stmt += c;
    if (c === '(' || c === '[') { stack.push(new Set()); continue; }
    if (c === ')' || c === ']') { if (stack.length > 1) stack.pop(); continue; }
    if (c === ',') { stack[stack.length - 1].clear(); continue; } // arguments are separate expressions
    if (c === ';' || c === '{' || c === '}') { if (stack.length <= 1) flush(); continue; }
    let op = null;
    if (two === '&&' || two === '||' || two === '<<' || two === '>>') { op = two; i++; }
    else if (two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '+=' || two === '-=' || two === '*=' || two === '/=' || two === '->') { i++; continue; }
    else if ('*/%+-^&|'.includes(c)) {
      // unary position: after an operator, an opening bracket, '=' or at the start
      const prev = code.slice(0, i).trimEnd().slice(-1);
      if (c !== '+' && c !== '-' && c !== '*' && c !== '&' ? false : (prev === '' || '=(,[{;<>!&|^*/%+-:'.includes(prev))) continue;
      op = c;
    }
    if (!op) continue;
    const s = stack[stack.length - 1]; s.add(op);
    const arith = ['*', '/', '%', '+', '-', '<<', '>>', '&', '|'];
    if ((s.has('&&') && s.has('||')) || (s.has('^') && arith.some((a) => s.has(a))) || (s.has('&') && s.has('|'))) { bad.push(stmt.trim().slice(-70)); s.clear(); }
  }
  return bad;
}
{
  // self test: the scan must catch the two known Tint rejections and pass parenthesised forms
  ok(tintMixes('let a = x * y ^ z;').length === 1, 'tint scan catches * with ^');
  ok(tintMixes('if (a && b || c) {}').length === 1, 'tint scan catches && with ||');
  ok(tintMixes('let a = (x * y) ^ z; let b = (a && b) || c; let c = -x * y; let d = vec3f(a * b, c ^ d);').length === 0, 'tint scan passes parenthesised forms');
  let total = 0, lines = 0;
  for (const { lv, w } of SETS) for (const [name, code] of Object.entries(w)) {
    const bad = tintMixes(code); total += bad.length; lines += code.split('\n').length;
    ok(bad.length === 0, `Tint precedence in ${name} LV${lv}: ${bad.slice(0, 3).join(' || ')}`);
  }
  console.log(`tint   : ${total} mixed-operator expressions in ${lines} WGSL lines`);
}

// 7 ---------------------------------------------------------------- engine patches
{
  ok(!/requestPointerLock|pointerLockElement|pointerlockchange/.test(engine), 'no pointer lock');
  ok(/const MAX_INFLIGHT = 2;/.test(engine) && /inflight >= MAX_INFLIGHT/.test(engine) && /onSubmittedWorkDone\(\)\.then\(\(\) => \{ inflight--/.test(engine), 'frames in flight capped at 2');
  ok(/addEventListener\('pagehide', teardown\)/.test(engine) && /device\.destroy\(\)/.test(engine) && /cancelAnimationFrame\(rafId\)/.test(engine), 'pagehide teardown destroys the device');
  ok(/mob \? 2 :/.test(engine), 'phones default to Low');
  ok(!/localStorage\.abyssal\b|'abyssal'/.test(engine) && /swDive/.test(engine), 'storage keys renamed');
  ok(/pointerdown/.test(engine) && /setPointerCapture/.test(engine) && /touch-action|touchAction|pinch/.test(engine + css), 'pointer drag and pinch present');
  ok(/function setMode/.test(engine) && /'orbit'/.test(engine), 'orbit and fly modes');
  ok(!/Noniv|ko-fi/i.test(engine), 'no upstream donation links in the engine');
  for (const id of ['c', 's', 'b', 'w', 'd', 'q', 'q-note', 'i', 'b-mode', 'b-swim', 'b-up', 'b-down', 'b-view', 'b-fast', 'b-menu', 'b-hud', 'b-mute']) ok(html.includes(`id="${id}"`), 'html id ' + id);
  console.log('engine : patches present');
}

// 8 ---------------------------------------------------------------- CSS
{
  ok(/\[hidden\]\s*\{\s*display:\s*none\s*!important/.test(css), '[hidden]{display:none!important} rule');
  // every element with the hidden attribute: no display rule on its id or class except the guard
  for (const m of html.matchAll(/<[^>]*\bhidden\b[^>]*>/g)) {
    const id = /id="([^"]+)"/.exec(m[0]), cls = /class="([^"]+)"/.exec(m[0]);
    const sels = [id && '#' + id[1], ...(cls ? cls[1].split(/\s+/).map((c) => '.' + c) : [])].filter(Boolean);
    for (const s of sels) { const re = new RegExp('(^|[,}\\s])' + s.replace('.', '\\.') + '\\s*\\{[^}]*display\\s*:', 'm'); ok(!re.test(css), `hidden element ${s} has no display rule`); }
  }
  ok(/@media \(pointer:coarse\)/.test(css) && /min-aspect-ratio/.test(css), 'coarse-pointer block and portrait/landscape sheet');
  console.log('css    : hidden guard ok');
}

// 9 ---------------------------------------------------------------- registry
{
  const nav = fs.readFileSync(path.join(ROOT, 'lib', 'nav-data.js'), 'utf8');
  if (!/["']shader-worlds["']/.test(nav)) console.log('registry: SKIP, no "shader-worlds" entry in lib/nav-data.js yet (the nav unit adds it)');
  else {
    const line = nav.split('\n').find((l) => /["']shader-worlds["']/.test(l));
    ok(/Shader Worlds/.test(line), 'registry entry title: ' + line);
    console.log('registry: ' + line.trim());
  }
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
