// ============================================================================
//  SHADER STUDIES  ·  tests.mjs: node checks (no browser, no GPU)
//  Run: node tests.mjs        Prints "N passed, M failed".
//  1 build is current   2 spec rows vs fs_ fns vs tile ids   3 naga validates the pack
//  4 vendor PIN (shasum -a 256 -c)   5 credits   6 Tint pitfalls   7 page.js logic on a mock device
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const VENDOR = path.join(DIR, '..', '..', 'vendor', 'shader-skills@2e3d0b30');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const read = f => fs.readFileSync(path.join(DIR, f), 'utf8');
const pack = read('shaders/pack.wgsl'), html = read('index.html'), spec = JSON.parse(read('spec.json'));

// 1 ---------------------------------------------------------------- build current
{
  const r = spawnSync('node', [path.join(DIR, 'build.mjs'), '--check'], { encoding: 'utf8' });
  ok(r.status === 0 && /up to date/.test(r.stdout), 'build.mjs --check: ' + r.stdout.trim());
  console.log('build  : ' + r.stdout.trim());
}

// 2 ---------------------------------------------------------------- rows, fns, tiles
{
  ok(spec.cells.length > 0, 'spec has cells');
  const names = spec.cells.map(c => c.name);
  ok(new Set(names).size === names.length, 'cell names unique');
  for (const c of spec.cells) {
    ok(pack.includes(`fn ${c.fn}(`) && c.fn === 'fs_' + c.name, 'fn ' + c.fn);
    ok(html.includes(`id="tile-${c.name}"`), 'tile-' + c.name);
    ok(c.knobs.length === 4 && c.knobs.every(Boolean) && c.knobSpec.length === 4, c.name + ' has 4 named knobs');
    ok(c.defaults.length === 4 && c.defaults.every(d => d >= 0 && d <= 1), c.name + ' defaults in 0..1');
    ok(typeof c.static === 'boolean' && c.cost >= 1, c.name + ' static/cost flags');
    ok(new RegExp(`// source: gallery/[\\w/-]+\\.glsl \\(shader-skills 2e3d0b30, MIT gokayfem\\)`).test(pack.slice(pack.indexOf(`// ── ${c.name} (`))), c.name + ' has the source comment');
  }
  ok((pack.match(/@fragment fn fs_/g) || []).length === spec.cells.length, 'fs_ count equals spec rows');
  ok((html.match(/id="tile-/g) || []).length === spec.cells.length, 'tile count equals spec rows');
  ok(spec.uniform_bytes === 96 && /exposure: f32, studio: f32, frame: f32, q: f32/.test(pack), 'XU has frame and q, 96 bytes');
  ok(!/__[A-Z_]+__/.test(pack), 'no template placeholder left in the pack');
  console.log('cells  : ' + spec.cells.map(c => `${c.name}${c.static ? ' (static)' : ''}`).join(', '));
}

// 3 ---------------------------------------------------------------- naga
{
  const naga = path.join(os.homedir(), '.cargo/bin/naga');
  if (fs.existsSync(naga)) {
    const r = spawnSync(naga, [path.join(DIR, 'shaders', 'pack.wgsl')], { encoding: 'utf8' });
    const out = (r.stdout + r.stderr).trim();
    ok(/Validation successful/.test(out), 'naga validates pack.wgsl: ' + out.slice(0, 200));
    console.log('naga   : ' + out.split('\n').pop());
  } else { ok(false, 'naga missing at ~/.cargo/bin/naga'); }
}

// 4 ---------------------------------------------------------------- vendor PIN
{
  const r = spawnSync('shasum', ['-a', '256', '-c', 'PIN'], { cwd: VENDOR, encoding: 'utf8' });
  const lines = r.stdout.split('\n').filter(Boolean);
  ok(r.status === 0 && lines.length > 0 && lines.every(l => /: OK$/.test(l)), 'shasum -a 256 -c PIN');
  console.log(`PIN    : ${lines.filter(l => /: OK$/.test(l)).length}/${lines.length} OK, shasum exit ${r.status}`);
  const pin = fs.readFileSync(path.join(VENDOR, 'PIN'), 'utf8');
  ok(/2e3d0b30/.test(pin), 'PIN names commit 2e3d0b30');
  for (const m of pack.matchAll(/\/\/ source: (gallery\/[\w\/-]+\.glsl) \(/g)) ok(pin.includes(m[1]), 'PIN lists ' + m[1]);
}

// 5 ---------------------------------------------------------------- credits
{
  ok(html.includes('Shader code ported from') && html.includes('gokayfem/shader-skills') && /MIT, \(c\) 2026 gokayfem/.test(html), 'credit line');
  ok(html.includes('href="https://github.com/gokayfem/shader-skills"'), 'credit link');
  ok(/id="credits"/.test(html) && /id="credits-cells"/.test(html) && /id="mit-text"/.test(html) && /Permission is hereby granted/.test(html), 'credit ids and MIT text');
  ok(/Copyright \(c\) 2026 gokayfem/.test(html), 'MIT copyright line');
  for (const c of spec.cells) for (const s of c.credit) ok(html.includes(s.replace(/&/g, '&amp;')), 'credit present: ' + s.slice(0, 40));
  ok(!spec.cells.some(c => c.name === 'patinated_brass') || (/SamG-Coder/.test(html) && /Mikkelsen/.test(html)), 'SamG-Coder and Mikkelsen credited with patinated_brass');
  ok(/AgX/.test(pack) && /Sobotka/.test(pack), 'AgX credit comment in the pack');
  ok(!/opChamferUnion|opStairsUnion|opEngrave/.test(pack), 'hg_sdf functions absent');
}

// 6 ---------------------------------------------------------------- Tint pitfalls
const RESERVED = new Set(('NULL Self abstract active alignas alignof as asm asm_fragment async attribute auto await become binding_array cast catch class co_await co_return co_yield coherent column_major common compile compile_fragment concept const_cast consteval constexpr constinit crate debugger decltype delete demote demote_to_helper do dynamic_cast enum explicit export extends extern external fallthrough filter final finally friend from fxgroup get goto groupshared highp impl implements import inline instanceof interface layout lowp macro macro_rules match mediump meta mod module move mut mutable namespace new nil noexcept noinline nointerpolation noperspective null nullptr of operator package packoffset partition pass patch pixelfragment precise precision premerge priv protected pub public readonly ref regardless register reinterpret_cast require resource restrict self set shared sizeof smooth snorm static static_assert static_cast std subroutine super target template this thread_local throw trait try type typedef typeid typename typeof union unless unorm unsafe unsized use using varying virtual volatile wgsl where with writeonly yield').split(' '));
function lint(src) {
  const bad = [];
  const code = src.replace(/\/\/[^\n]*/g, '').replace(/\b(bitcast|array|vec[234]|mat\dx\d|ptr|atomic)\s*<[^<>()]*(?:<[^<>()]*>)?[^<>()]*>/g, '$1');
  for (const stmt of code.split(/[;{}]/)) {
    // check each parenthesis level on its own: inner groups collapse to P
    let s = stmt;
    const levels = [];
    for (let guard = 0; guard < 200; guard++) {
      const m = s.match(/\([^()]*\)/); if (!m) break;
      levels.push(m[0].slice(1, -1)); s = s.replace(m[0], 'P');
    }
    levels.push(s);
    for (const lv of levels) {
      const e = lv.replace(/(\|\||&&|<<=|>>=|<<|>>|[-+*\/%&|^]=|[<>!=]=)/g, m => ({ '||': ' OR ', '&&': ' AND ', '<<': ' SHL ', '>>': ' SHR ' }[m] || ' ASSIGN '))
        .replace(/(^|[^\w)\]P.])\s*[-!~]/g, '$1 ');          // unary minus / not
      const has = re => re.test(e);
      if (has(/ OR /) && has(/ AND /)) bad.push('mixed && and ||: ' + lv.trim().slice(0, 70));
      const bit = new Set(e.match(/[&|^]/g) || []);
      if (bit.size > 1) bad.push('mixed & | ^: ' + lv.trim().slice(0, 70));
      if (bit.size && has(/[-+*\/%]|SHL|SHR|OR|AND|[<>]/)) bad.push('bitwise op beside another binary op: ' + lv.trim().slice(0, 70));
      if ((has(/SHL|SHR/)) && has(/[-+*\/%]/)) bad.push('shift beside arithmetic: ' + lv.trim().slice(0, 70));
    }
  }
  for (const m of code.matchAll(/\b[A-Za-z_]\w*\b/g)) if (RESERVED.has(m[0])) bad.push('reserved word: ' + m[0]);
  return bad;
}
{
  ok(lint('let a = b * c ^ d;').length > 0, 'lint catches * with ^');
  ok(lint('let a = (b * c) ^ d;').length === 0, 'lint accepts (b * c) ^ d');
  ok(lint('let a = x && y || z;').length > 0, 'lint catches && with ||');
  ok(lint('let a = (x && y) || z;').length === 0, 'lint accepts (x && y) || z');
  ok(lint('let a = x >> 2u + 1u;').length > 0, 'lint catches shift beside +');
  ok(lint('let mod = 1.0;').length > 0, 'lint catches reserved word');
  ok(lint('let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; v ^= v >> vec3u(16u); let m = -a * b + (c & 1u);').length === 0, 'lint accepts the prelude idioms');
  const bad = lint(pack);
  ok(bad.length === 0, 'pack Tint pitfalls: ' + bad.slice(0, 3).join(' | '));
  console.log('tint   : ' + (bad.length ? bad.length + ' findings' : 'no mixed */^ , no mixed &&/||, no reserved words'));
}

// 7 ---------------------------------------------------------------- page.js on a mock device
{
  globalThis.GPUShaderStage = { FRAGMENT: 2 }; globalThis.GPUTextureUsage = { RENDER_ATTACHMENT: 16, TEXTURE_BINDING: 4 };
  globalThis.window = globalThis;
  const { PAGE } = await import('./page.js');
  const { DRAW_BUDGET, MAX_IN_FLIGHT, Q_TILE, tileScale } = await import('./core.js');
  const passes = []; let writes = 0;
  const tex = (w, h) => ({ width: w, height: h, createView: () => ({}), destroy() {} });
  const dev = { queue: { writeBuffer() { writes++; }, submit() {}, onSubmittedWorkDone: () => new Promise(() => {}) }, createTexture: ({ size }) => tex(size[0], size[1]), createBindGroup: () => ({}), createSampler: () => ({}) };
  const enc = { beginRenderPass: () => { const p = { setPipeline() {}, setBindGroup() {}, draw() {}, end() { passes.push(1); } }; return p; } };
  const mk = (name, st, cost) => ({ s: { name, static: st, cost, knobSpec: [] }, knobs: [0.5, 0.5, 0.5, 0.5], phase: 0, hover: false, pipeline: {}, surf: null, page: {} });
  const surf = () => { const s = { page: {}, buf: {}, data: new Float32Array(24), drawn: false, cache: tex(100, 100) }; s.ctx = { getCurrentTexture: () => { s.drawn = true; return s.cache; } }; return s; };
  const msurf = surf();
  const tiles = [mk('a', true, 1), mk('b', false, 1), mk('c', false, 4), mk('d', false, 4)];
  PAGE.ctx = { device: dev, format: 'rgba8unorm', tiles, G: { exposure: 1 }, msurf, inspected: () => null };
  PAGE.bgl = {}; PAGE.blitBgl = {}; PAGE.sampler = {}; PAGE.blit = {};
  const rect = { width: 120, height: 80 };
  // static: first draw runs two passes (low-res render, upscale), the second is skipped
  tiles[0].surf = surf(); PAGE.tick(); PAGE.draw(enc, tiles[0], tiles[0].surf, rect, 2, 0.016, 0, false);
  ok(passes.length === 2 && tiles[0].surf.page.lo.w === Math.round(120 * tileScale(1)), 'tile draws a low-res pass plus an upscale pass at tile scale');
  ok(tiles[0].surf.data[19] === Math.fround(Q_TILE) && tiles[0].surf.data[3] === tileScale(1), 'tile uniform carries q=0.4 and the scale, dpr ignored');
  PAGE.tick(); PAGE.draw(enc, tiles[0], tiles[0].surf, rect, 2, 0.016, 0, false);
  ok(passes.length === 2, 'static cell does not draw again');
  tiles[0].knobs = [0.6, 0.5, 0.5, 0.5]; PAGE.draw(enc, tiles[0], tiles[0].surf, rect, 2, 0.016, 0, false);
  ok(passes.length === 4, 'static cell redraws when a knob changes');
  // budget: cost-4 tiles, one per frame; the others are retried and keep their cache
  passes.length = 0; PAGE.tick(); PAGE.retry.clear();
  for (const t of tiles.slice(2)) { t.surf = surf(); PAGE.draw(enc, t, t.surf, rect, 1, 0.016, 0, false); }
  ok(passes.length === 2 && PAGE.retry.size === 1, 'heavy budget: one cost-4 draw per frame, the other retried');
  PAGE.tick(); ok(tiles[3].dirty === true && !PAGE.retry.has(tiles[3]), 'tick re-dirties the retried tile');
  // frames in flight
  passes.length = 0; PAGE.inflight = MAX_IN_FLIGHT; PAGE.tick(); tiles[1].surf = surf();
  PAGE.draw(enc, tiles[1], tiles[1].surf, rect, 1, 0.016, 0, true);
  ok(passes.length === 0 && PAGE.retry.has(tiles[1]), 'no draw while ' + MAX_IN_FLIGHT + ' frames are in flight');
  PAGE.inflight = 0;
  // inspector: q = 1 at gov 1, scale = min(dpr, 1.5)
  passes.length = 0; PAGE.gov = 1; PAGE.tick(); PAGE.draw(enc, tiles[1], msurf, { width: 400, height: 300 }, 3, 0.016, 0, true);
  ok(msurf.data[19] === 1 && msurf.page.lo.w === 600 && msurf.page.lo.h === 450, 'inspector: q=1, 400x300 css at dpr 3 renders 600x450 (cap 1.5)');
}

// 8 ---------------------------------------------------------------- page wiring and self-containment
{
  for (const s of ['gpu-guard', 'wishlist', 'stats-beacon']) ok(html.includes(`<script src="../../lib/${s}.js">`), s + ' script tag');
  ok(/<meta name="description"/.test(html), 'meta description');
  ok(html.includes('gokayfem') && html.includes('MIT') && html.includes('https://github.com/gokayfem/shader-skills'), 'credit text');
  const bad = fs.readdirSync(DIR).filter(f => fs.statSync(path.join(DIR, f)).isFile() && f !== 'tests.mjs' && /color-table/.test(fs.readFileSync(path.join(DIR, f), 'utf8')));
  ok(bad.length === 0, 'no file references color-table: ' + bad.join(', '));
}


// 9 ---------------------------------------------------------------- every CREDITS.md source named for the cell that uses it
{
  // [CREDITS.md source name, cell that ports it (gallery file), text that must appear in index.html inside that cell's credit]
  const MAP = [
    ['Mercury demogroup, hg_sdf', 'sdf_2d_poster', 'Mercury demogroup: hg_sdf'],
    ['Cabral and Leedom', 'streamline_press', 'Cabral and Leedom'],
    ['MIT cylinder flow', 'streamline_press', 'cylinder potential flow, lecture 10'],
    ['Beroe cucumis comb-row paper', 'comb_jelly', 'Beroe cucumis'],
    ['Goral et al.', 'pigment_chamber', 'Goral, Torrance, Greenberg and Battaile'],
    ['Goral et al.', 'room_radiosity', 'Goral, Torrance, Greenberg and Battaile'],
    ['Sobotka and Wrensch', 'room_radiosity', 'Troy Sobotka and Benjamin Wrensch'],
    ['Kinoshita et al.', 'morpho', 'Kinoshita et al.'],
    ['wing-scale curvature study', 'morpho', 'Wing-scale curvature study'],
    ['Pharr, Jakob and Humphreys', 'banded_agate', 'Pharr, Jakob and Humphreys, PBRT 3e'],
    ['Gonzalez Vivo and Lowe', 'noise_progression', 'Gonzalez Vivo and Lowe'],
    ['libnoise Billow', 'noise_progression', 'libnoise Billow'],
    ['Gustavson (demystified)', 'noise_progression', 'Gustavson: Simplex noise demystified'],
    ['Gustavson (demystified)', 'ocean', 'Gustavson: Simplex noise demystified'],
    ['Ken Perlin', 'noise_progression', 'Ken Perlin'],
    ['Bruneton', 'lensed_disk', 'Bruneton'],
    ['Krystek', 'lensed_disk', 'Krystek 1985'],
    ['Hillaire', 'volumetric_clouds', 'Sebastien Hillaire'],
    ['Schneider', 'volumetric_clouds', 'Andrew Schneider'],
    ['Cornette and Shanks', 'volumetric_clouds', 'Cornette and Shanks 1992'],
    ['Neckel', 'volumetric_clouds', 'Neckel 1996'],
    ['Jimenez', 'volumetric_clouds', 'Jimenez 2014'],
    ['Mark Finch', 'coastal_water', 'Mark Finch'],
    ['MIT Marine Hydrodynamics lecture 20', 'coastal_water', 'MIT Marine Hydrodynamics lecture 20'],
    ['MIT Marine Hydrodynamics lecture 20', 'ocean', 'MIT Marine Hydrodynamics lecture 20'],
    ['PBRT dielectric Fresnel', 'coastal_water', 'Pharr, Jakob and Humphreys (PBRT): dielectric Fresnel'],
    ['PBRT transmittance', 'coastal_water', 'PBRT 4e: transmittance'],
    ['Filament', 'raymarch_sdf', 'Filament/Google'],
    ['Karis', 'raymarch_sdf', 'Brian Karis'],
    ['Mueller et al. 2006', 'procedural_city', 'Procedural Modeling of Buildings, SIGGRAPH 2006'],
    ['SIGGRAPH 2011 urban course', 'procedural_city', 'SIGGRAPH 2011 urban modeling course'],
    ['Sobotka and Wrensch', 'pigment_chamber', 'Troy Sobotka and Benjamin Wrensch'],
    ['Khronos Group', 'comb_jelly', 'Khronos Group'],
    ['Ottosson', 'sdf_2d_poster', 'Bjorn Ottosson'],
    ['Jarzynski and Olano', 'streamline_press', 'Jarzynski and Olano'],
    ['Mikkelsen', 'patinated_brass', 'Morten Mikkelsen'],
    ['SamG-Coder', 'woodland_edge', 'SamG-Coder'],
    ['Quilez', 'streamline_press', 'Inigo Quilez'],
  ];
  for (const [name, cell, text] of MAP) {
    const re = new RegExp('<li data-credit-cells="([^"]*)">([^<]*)');
    const hit = [...html.matchAll(new RegExp(re, 'g'))].some(m => m[1].split(' ').includes(cell) && m[2].includes(text));
    ok(hit, 'CREDITS.md "' + name + '" credited on cell ' + cell);
  }
}

// 10 --------------------------------------------------------------- room_radiosity: the progressive cell
{
  const c = spec.cells.find(x => x.name === 'room_radiosity');
  ok(!!c && c.static === false && c.fn === 'fs_room_radiosity', 'room_radiosity registered, not static');
  ok(/@fragment fn rr_gather\(/.test(pack) && /@group\(1\) @binding\(0\) var rrPatch: texture_2d<f32>/.test(pack), 'pack has the rr_gather pass and the group 1 patch texture');
  ok(!/alpine_cache|reaction_diffusion/.test(pack + JSON.stringify(spec)), 'alpine-cache and reaction-diffusion stay out');
  const pageSrc = read('page.js');
  ok(/pg\.reset = true/.test(pageSrc) && /knob\(t, i\)/.test(pageSrc) && /freeRR/.test(pageSrc) && /addEventListener\('pagehide'/.test(pageSrc), 'page.js has the reset path, the knob hook and the pagehide release');
  ok(read('cells-progressive.mjs').includes('Goral, Torrance, Greenberg and Battaile'), 'Goral et al. 1984 credited in the cell row');
  // mock device: the gather steps, caps its work per frame, restarts on a knob, settles, frees
  const { RR_ITERS, RR_PER_FRAME } = await import('./core.js');
  globalThis.GPUBufferUsage = { UNIFORM: 64, COPY_DST: 8 }; globalThis.innerWidth = 1280; globalThis.innerHeight = 800;
  const { PAGE: P } = await import('./page.js');
  let rp = 0, destroyed = 0; const dev = { queue: { writeBuffer() {} }, createBindGroup: () => ({}), createBuffer: () => ({ destroy() { destroyed++; } }),
    createTexture: () => ({ createView: () => ({}), destroy() { destroyed++; } }), createRenderPipelineAsync: () => new Promise(() => {}) };
  const enc = { beginRenderPass: () => ({ setPipeline() {}, setBindGroup() {}, draw() {}, end() { rp++; } }) };
  const t = { s: { name: 'room_radiosity' }, knobs: [0.4, 0.5, 0.5, 0.5], page: {}, dirty: false };
  P.ctx = { device: dev, tiles: [t], inspected: () => null, setStatus() {} }; P.bgl = {}; P.rrBgl = {}; P.frame = 0; P.stale = null;
  P.initRR(t, {}, {}); t.page.gather = {};
  const frames = []; for (let i = 0; i < 12; i++) { P.tick(); const b = rp; P.stepRR(enc, t); frames.push(rp - b); P.stepRR(enc, t); }
  ok(frames.every(n => n <= RR_PER_FRAME) && frames[0] === RR_PER_FRAME, 'gather encodes at most ' + RR_PER_FRAME + ' passes per frame (and a second draw in the same frame adds none)');
  ok(rp === RR_ITERS + 1 && t.page.iter === RR_ITERS + 1, 'gather stops after the emitter pass plus ' + RR_ITERS + ' iterations: ' + rp);
  P.tick(); t.dirty = false; P.tick(); ok(t.dirty === false, 'settled cell stops asking for frames');
  P.knob(t, 3); ok(t.page.reset === false, 'exposure knob does not restart the gather');
  P.knob(t, 1); P.tick(); ok(t.page.reset === true && t.dirty === true, 'lamp knob restarts the gather and dirties the tile');
  P.tick(); const before = rp; P.stepRR(enc, t); ok(t.page.iter === RR_PER_FRAME && rp - before === RR_PER_FRAME, 'after a restart the passes begin again at the emitter (iteration 0)');
  P.freeRR(t); ok(destroyed >= 4 && t.page.tex === null, 'freeRR destroys the textures and uniform buffers');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
