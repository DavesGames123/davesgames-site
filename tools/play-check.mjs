#!/usr/bin/env node
// ============================================================================
//  tools/play-check.mjs — node checks of the play/ browser demo
// ----------------------------------------------------------------------------
//  play/ holds the Stella Nova demo build. The game repo's
//  web_site_build.sh writes every file there except play/index.html.
//  No browser runs. The checks:
//    1. play/index.html: the module script parses, and it fetches
//       stella-nova_bg.wasm.gz and imports ./stella-nova.js
//    2. no file in play/ is over 50 MB (GitHub warns over 50 MB and
//       refuses over 100 MB)
//    3. the wasm: gzip, inflated with DecompressionStream as the page does,
//       starts with the wasm magic, and V8 compiles it
//    4. each pak.gz (structural, assets, resources, ship_livery) inflates to
//       a file with the pak magic SNPAK001
//    5. assets/planets/manifest.txt exists and is not empty
//
//  Usage (repo root):  node tools/play-check.mjs
//  Exit 1 on any failure.
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLAY = path.join(ROOT, 'play');
let pass = 0, fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok    ' + name); }
  else { fail++; console.log('FAIL  ' + name + (detail ? '\n      ' + detail : '')); }
}

// The same steps as play/index.html inflate().
async function inflate(bytes) {
  if (!(bytes[0] === 0x1f && bytes[1] === 0x8b)) return bytes;
  const stream = new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// 1. the shell
const html = fs.readFileSync(path.join(PLAY, 'index.html'), 'utf8');
const m = html.match(/<script type="module">([\s\S]*?)<\/script>/);
check('index.html has one module script', !!m);
if (m) {
  let parsed = true, err = '';
  try { new vm.SourceTextModule(m[1]); } catch (e) {
    // SourceTextModule needs --experimental-vm-modules; fall back to an
    // async function body, which has the same grammar for this script.
    if (e instanceof TypeError) {
      try { new Function('return (async () => {' + m[1].replace(/import\(/g, 'Promise.resolve(') + '})'); } catch (e2) { parsed = false; err = e2.message; }
    } else { parsed = false; err = e.message; }
  }
  check('index.html: the module script parses', parsed, err);
  check('index.html: fetches stella-nova_bg.wasm.gz and imports ./stella-nova.js',
    m[1].includes("fetch('stella-nova_bg.wasm.gz')") && m[1].includes("import('./stella-nova.js')"));
  check('index.html: the canvas id is stella-canvas (the id the game asks for)', html.includes('id="stella-canvas"'));
}

// 2. sizes
const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else files.push(p);
  }
})(PLAY);
const LIMIT = 50 * 1024 * 1024;
const over = files.filter((f) => fs.statSync(f).size > LIMIT);
const total = files.reduce((a, f) => a + fs.statSync(f).size, 0);
check(`no file over 50 MB (${files.length} files, ${(total / 1048576).toFixed(1)} MB)`, over.length === 0, over.map((f) => path.relative(ROOT, f)).join(', '));

// 3. the wasm
const wgz = new Uint8Array(fs.readFileSync(path.join(PLAY, 'stella-nova_bg.wasm.gz')));
check('stella-nova_bg.wasm.gz is gzip', wgz[0] === 0x1f && wgz[1] === 0x8b);
const wasm = await inflate(wgz);
check(`the inflated wasm starts with the wasm magic (${(wasm.length / 1048576).toFixed(1)} MB)`,
  wasm[0] === 0 && wasm[1] === 0x61 && wasm[2] === 0x73 && wasm[3] === 0x6d);
try {
  const mod = await WebAssembly.compile(wasm);
  check(`V8 compiles the wasm (${WebAssembly.Module.exports(mod).length} exports)`, true);
} catch (e) { check('V8 compiles the wasm', false, e.message); }
check('stella-nova.js (the glue) is present', fs.existsSync(path.join(PLAY, 'stella-nova.js')));

// 4. the paks
for (const name of ['structural', 'assets', 'resources', 'ship_livery']) {
  const p = path.join(PLAY, 'assets', 'packed', name + '.pak.gz');
  if (!fs.existsSync(p)) { check(`${name}.pak.gz exists`, false); continue; }
  const raw = await inflate(new Uint8Array(fs.readFileSync(p)));
  check(`${name}.pak.gz inflates to a pak (${(raw.length / 1048576).toFixed(1)} MB)`,
    Buffer.from(raw.subarray(0, 8)).toString('latin1') === 'SNPAK001');
}

// 5. planets
const man = path.join(PLAY, 'assets', 'planets', 'manifest.txt');
const lines = fs.existsSync(man) ? fs.readFileSync(man, 'utf8').split('\n').filter((l) => l.trim()).length : 0;
check(`assets/planets/manifest.txt lists planets (${lines})`, lines > 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
