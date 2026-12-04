// ============================================================================
//  SHADER STUDIES  ·  build.mjs: generator for the page
// ----------------------------------------------------------------------------
//  Run: node build.mjs          (node build.mjs --check compares, writes nothing)
//  Writes shaders/pack.wgsl, spec.json, main.js, index.html, style.css.
//  NOT generated, hand written: page.js (quality cap, budget, frames in flight),
//  core.js (uniform layout shared with render.mjs), tests.mjs, shaders/prelude.wgsl.
//
//  CELL ROWS come from several files, so later builders add cells without
//  touching this script. Each file does `export default [row, row, ...]`:
//      cells-a.mjs (batch 1) · cells-b.mjs (batch 2) · cells-heavy.mjs (batch 3, 4) · cells-heavy2.mjs · cells-progressive.mjs
//  A missing file is skipped.
//
//  ROW FORMAT
//    [name, family, species, knobs, bodyWGSL, extraFns?, credit?, opts?]
//    name ....... snake_case id. Tile id is tile-<name>, entry point fs_<name>.
//    family ..... still | material | terrain | water | sky | abstract
//    species .... one sentence for the inspector
//    knobs ...... exactly 4 of {name, min, max, default}; real units. The slider
//                 is 0..1 and the shader gets kv = mix(min, max, slider).
//    bodyWGSL ... the body of
//                   @fragment fn fs_<name>(@builtin(position) fp: vec4f) -> @location(0) vec4f
//                 Predefined: fp, fc (vec2f pixel pos, GLSL orientation), res (vec2f
//                 target size), time (hover clock), q (quality 0..1), kv (vec4f knobs,
//                 real units), u (the XU uniform). Must `return vec4f(...)` (sRGB out).
//                 First line: // source: gallery/<file>.glsl (shader-skills 2e3d0b30, MIT gokayfem)
//    extraFns .. cell-private WGSL (helpers, consts). Name them <prefix>_name:
//                 module scope is shared. Identical duplicate helpers across cells
//                 are emitted once; different text under one name fails the build.
//    credit ..... [string, ...] sub-author credits; the page lists them per cell
//    opts ....... {static?: bool, cost?: 1..4}. static defaults to "body and
//                 extraFns never mention time or u.time": the cell renders once and
//                 stops. cost (1 cheap, 2 medium, 4 heavy) sets the tile scale and
//                 the per-frame draw budget (see core.js).
//  Prelude helpers (shaders/prelude.wgsl): hashes, gradient noise, fbm2/fbm3,
//  ridgedFbm2, voronoi2, screenUV, cameraMatrix/cameraRay, iSphere/iPlane/iBox,
//  srgb/linear, AgX, Neutral, Oklab, ditherTPDF, triangleTileWeights, rot2, qi/qf.
// ============================================================================
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const DIR = dirname(fileURLToPath(import.meta.url));
const CHECK = process.argv.includes('--check');

const FAM = {
  still: 'rgba(210,215,225,0.13)', material: 'rgba(255,190,110,0.15)', terrain: 'rgba(140,220,120,0.15)',
  water: 'rgba(110,170,255,0.15)', sky: 'rgba(150,215,255,0.15)', abstract: 'rgba(210,140,255,0.15)',
};

// ── load the rows ───────────────────────────────────────────────────────────
const ROWS = [];
for (const f of ['cells-a.mjs', 'cells-b.mjs', 'cells-heavy.mjs', 'cells-heavy2.mjs', 'cells-progressive.mjs']) {
  if (!existsSync(join(DIR, f))) continue;
  const m = await import(pathToFileURL(join(DIR, f)).href);
  if (!Array.isArray(m.default)) throw new Error(f + ': default export must be an array of rows');
  for (const r of m.default) ROWS.push({ file: f, r });
}
const seen = new Set();
const CELLS = ROWS.map(({ file, r }) => {
  const [name, family, species, knobs, body, extra = '', credit = [], opts = {}] = r;
  const where = `${file} ${name}`;
  if (!/^[a-z][a-z0-9_]*$/.test(name)) throw new Error(where + ': bad name');
  if (seen.has(name)) throw new Error(where + ': duplicate name'); seen.add(name);
  if (!FAM[family]) throw new Error(where + ': unknown family ' + family);
  if (!Array.isArray(knobs) || knobs.length !== 4) throw new Error(where + ': need exactly 4 knobs');
  for (const k of knobs) if (!k.name || !(k.min < k.max) || !(k.default >= k.min && k.default <= k.max)) throw new Error(where + ': bad knob ' + JSON.stringify(k));
  if (!/return\s/.test(body)) throw new Error(where + ': body has no return');
  const isStatic = opts.static ?? !/\btime\b|\bu\.time\b/.test(body + '\n' + extra);
  return { name, family, species, knobs, body, extra, credit, static: !!isStatic, cost: opts.cost || 1 };
});

// ── extraFns: split into top-level declarations, dedupe by name ─────────────
function splitDecls(src) {
  const out = []; let depth = 0, start = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) { out.push(src.slice(start, i + 1)); start = i + 1; } }
    else if (c === ';' && depth === 0) { out.push(src.slice(start, i + 1)); start = i + 1; }
  }
  const rest = src.slice(start).trim(); if (rest) out.push(rest);
  return out.map(s => s.trim()).filter(Boolean);
}
const norm = s => s.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').trim();
const declared = new Map();
const extraFor = cell => splitDecls(cell.extra).map(d => {
  const nm = (norm(d).match(/^(?:@\w+(?:\([^)]*\))?\s*)*(?:fn|const|struct|alias|var(?:<[^>]*>)?)\s+(\w+)/) || [])[1];
  if (!nm) throw new Error(cell.name + ': cannot read declaration name in extraFns: ' + d.slice(0, 40));
  const prev = declared.get(nm);
  if (prev) { if (prev.text !== norm(d)) throw new Error(`${cell.name}: ${nm} already declared by ${prev.by} with different text; prefix it with the cell id`); return ''; }
  declared.set(nm, { text: norm(d), by: cell.name }); return d;
}).filter(Boolean).join('\n');

// ── pack.wgsl ───────────────────────────────────────────────────────────────
const f6 = x => { const s = String(+x.toFixed(6)); return /[.e]/.test(s) ? s : s + '.0'; };
const prelude = readFileSync(join(DIR, 'shaders', 'prelude.wgsl'), 'utf8');
const frag = c => {
  const kv = c.knobs.map((k, i) => `mix(${f6(k.min)}, ${f6(k.max)}, u.k.${'xyzw'[i]})`).join(', ');
  return `@fragment fn fs_${c.name}(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(${kv});
${c.body}
}`;
};
const pack = prelude + `\n// ── the ${CELLS.length} cells ─────────────────────────────────────────────────────────────\n` +
  CELLS.map(c => {
    const ex = extraFor(c);
    return `\n// ── ${c.name} (${c.family}) ──\n` + [ex, frag(c)].filter(Boolean).join('\n');
  }).join('\n') + '\n';

// ── credits ─────────────────────────────────────────────────────────────────
const REPO = 'https://github.com/gokayfem/shader-skills';
const BASE_CREDITS = [
  'Troy Sobotka and Benjamin Wrensch (iolite): AgX tone mapping, both MIT',
  'Khronos Group: PBR Neutral tone mapping',
  'Bjorn Ottosson: Oklab',
  'Jarzynski and Olano, JCGT 9(3) 2020: pcg hashes',
  'Inigo Quilez: ray intersectors, noise derivatives',
  'Morten Mikkelsen: Practical Real-Time Hex-Tiling (2022)',
];
const byCredit = new Map();
for (const c of CELLS) for (const s of c.credit) byCredit.set(s, [...(byCredit.get(s) || []), c.name]);
const MIT = readFileSync(join(DIR, '..', '..', 'vendor', 'shader-skills@2e3d0b30', 'LICENSE'), 'utf8').trim();

// ── spec.json ───────────────────────────────────────────────────────────────
const spec = {
  cols: 6, uniform_bytes: 96,
  cells: CELLS.map(c => ({
    name: c.name, family: c.family, species: c.species,
    knobs: c.knobs.map(k => k.name),
    defaults: c.knobs.map(k => +((k.default - k.min) / (k.max - k.min)).toFixed(4)),
    knobSpec: c.knobs, fn: 'fs_' + c.name, static: c.static, cost: c.cost, credit: c.credit,
  })),
  gens: [
    { id: 'exposure', title: 'Exposure · brightness', fn: 'flat', period: 10, amp: 0, bias: 0.5, phase: 0,
      map: 'y => Math.pow(2, (y - 0.5) * 4)', unit: "v => (Math.log2(v) >= 0 ? '+' : '') + Math.log2(v).toFixed(1) + ' ev'" },
    { id: 'tempo', title: 'Tempo · hover speed', fn: 'flat', period: 8, amp: 0, bias: 0.5, phase: 0,
      map: 'y => 0.1 + 2.9 * y', unit: "v => v.toFixed(2) + 'x'" },
  ],
  swatches: [],
};

// ── index.html ──────────────────────────────────────────────────────────────
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const legend = Object.keys(FAM).map(f => `<span class="f-${f}"><i></i>${f}</span>`).join('');
const tiles = CELLS.map(c => `<div class="cell f-${c.family}" role="button" tabindex="0" id="tile-${c.name}" aria-label="${esc(c.name + ': ' + c.species)}"><canvas></canvas><span class="orb-status"></span><span class="tag">${c.name.replace(/_/g, ' ')}</span></div>`).join('');
const cellCredits = [...byCredit].map(([s, names]) => `<li data-credit-cells="${names.join(' ')}">${esc(s)} <span class="cc">(${names.map(n => n.replace(/_/g, ' ')).join(', ')})</span></li>`).join('');
const creditHtml = `<div class="sec credit" id="credits">
    <div class="sec-lbl">Credits</div>
    <p id="credit-main">Shader code ported from <a href="${REPO}" target="_blank" rel="noopener">gokayfem/shader-skills</a> (MIT, (c) 2026 gokayfem), commit 2e3d0b30.</p>
    <details><summary>Sub-authors and techniques</summary>
      <ul id="credits-base">${BASE_CREDITS.map(s => `<li>${esc(s)}</li>`).join('')}</ul>
      <ul id="credits-cells">${cellCredits}</ul>
    </details>
    <details><summary>MIT licence</summary><pre id="mit-text">${esc(MIT)}</pre></details>
  </div>`;
const indexHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<script src="../../lib/gpu-guard.js"></script>
<script src="../../lib/wishlist.js"></script>
<script src="../../lib/stats-beacon.js"></script>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Shader Studies // Stella Nova</title>
<meta name="description" content="${CELLS.length} shader studies ported from gokayfem/shader-skills (MIT) to WGSL: terrain, material and sky scenes.">
<!--
  SHADER STUDIES  ·  page shell (GENERATED by build.mjs, do not edit by hand)
  main.js loads the pack and the spec and hands them to the shared table-engine,
  which builds the sidebar and the frame loop; page.js owns the GPU work.
  ${CELLS.length} studies, one fragment shader per cell.
-->
<link href="../../vendor/fonts/cormorant-garamond+jetbrains-mono.4dfdb2d4.css" rel="stylesheet">
<link rel="stylesheet" href="style.css">
</head>
<body>

<script>if(window!==window.top)document.documentElement.classList.add("in-frame")</script>
<div class="grid-bg"></div>
<div class="topbar">
  <div class="topbar-l"><span class="sys-name">Stella Nova</span><span class="sys-status">Shader Studies</span></div>
  <div class="topbar-r">SYS // <strong>WGSL SHADER LAB</strong></div>
</div>
<div id="side">
  <div class="side-head"><div class="big">studies</div><div class="sub">|${CELLS.length} studies · ${Object.keys(FAM).length} families⟩</div></div>
  <div class="legend">${legend}</div>
  ${creditHtml}
  <div id="gens"></div>
  <div class="sec"><button class="chip on" id="hoveronly" type="button" aria-pressed="true">◉ animate on hover only</button></div>
  <div class="fps" id="fps"></div>
</div>
<div id="nogpu" class="nogpu" hidden>WebGPU is not available in this browser, so the table cannot render. Chrome, Edge, and Safari 26 have it on by default; Firefox has it behind <code>dom.webgpu.enabled</code>.</div>
<div id="stage"><div id="table">${tiles}</div></div>
<div id="modal" role="dialog" aria-modal="true" aria-labelledby="m-name">
  <div class="sheet">
    <div class="sheet-side">
      <canvas id="m-orb" width="220" height="220"></canvas>
      <h3 id="m-name"></h3><div class="fn" id="m-fn"></div><p id="m-species"></p><div id="m-knobs"></div>
    </div>
    <div class="sheet-main">
      <div class="sheet-head"><span class="lbl" id="m-src-lbl">WGSL</span><button class="panel-btn" id="m-copy" type="button">Copy function</button><button class="panel-btn" id="m-copy-pack" type="button">Copy library</button><button class="panel-btn" id="m-close" type="button">Close ✕</button></div>
      <pre id="m-src" tabindex="0"></pre>
    </div>
  </div>
</div>

<script type="module" src="main.js"></script>

</body>
</html>
`;

const mainJs = `// SHADER STUDIES  ·  main.js: data load and boot (GENERATED by build.mjs)
// The shared table-engine imports lib/table-mobile.js (columns, controls sheet,
// dpr cap, touch playhead) and injects its CSS; the import below makes the
// dependency explicit and is idempotent.
import '../../lib/table-mobile.js';
import { bootTable } from '../../lib/table-engine.js';
import { loadShaders } from '../../lib/shaders.js';
import { PAGE } from './page.js';

const SH = await loadShaders(import.meta.url, ['shaders/pack.wgsl']);
const spec = await (await fetch(new URL('spec.json', import.meta.url))).json();
bootTable(PAGE, { spec, pack: SH['shaders/pack.wgsl'] });
`;

const famCss = Object.entries(FAM).map(([f, c]) => `.f-${f}{--fam:${c};--fam-bg:${c.replace(/[\d.]+\)$/, '0.06)')}}`).join('\n');
const BASE_CSS = `:root{
  --bg:#0e1118; --bg2:#121620; --surface2:#243040;
  --border:rgba(150,200,255,0.07); --border-b:rgba(150,200,255,0.18);
  --blue:#96c8ff; --blue-dim:#5a8cc0; --blue-faint:rgba(150,200,255,0.05);
  --yellow:#ffc832; --yellow-dim:#b8901e; --yellow-faint:rgba(255,200,50,0.05);
  --green:#64c864; --text:#c8d0e0; --text-dim:#8090b0; --text-faint:#506080; --text-bright:#e8ecf4;
  --top:48px; --cell:100px;
  color-scheme:dark;
}
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
html,body{width:100%;height:100%;overflow:hidden;background:var(--bg)}
body{font-family:'JetBrains Mono',monospace;color:var(--text);-webkit-font-smoothing:antialiased;font-size:14px}
.grid-bg{position:fixed;inset:0;z-index:0;pointer-events:none;background-image:linear-gradient(rgba(150,200,255,0.018) 1px,transparent 1px),linear-gradient(90deg,rgba(150,200,255,0.018) 1px,transparent 1px),linear-gradient(rgba(150,200,255,0.006) 1px,transparent 1px),linear-gradient(90deg,rgba(150,200,255,0.006) 1px,transparent 1px);background-size:300px 300px,300px 300px,50px 50px,50px 50px}
button{font-family:inherit}
button:focus-visible,.cell:focus-visible,input:focus-visible{outline:1px solid var(--yellow);outline-offset:-1px}

/* topbar (hidden in the site shell) */
.topbar{position:fixed;top:0;left:0;right:0;height:var(--top);z-index:300;display:flex;align-items:center;justify-content:space-between;padding:0 1.4rem;background:rgba(14,17,24,0.92);backdrop-filter:blur(12px);border-bottom:1px solid var(--border-b)}
.in-frame .topbar{display:none!important}
.in-frame{--top:0px}
.topbar-l{display:flex;align-items:center;gap:1.4rem}
.sys-name{color:var(--text-bright);font-family:'Cormorant Garamond',serif;font-weight:300;font-size:1.15rem;letter-spacing:0.12em}
.sys-status{display:flex;align-items:center;gap:0.4rem;color:var(--green);font-size:0.68rem;letter-spacing:0.14em;text-transform:uppercase}
.sys-status::before{content:'';width:7px;height:7px;border-radius:50%;background:var(--green);box-shadow:0 0 6px var(--green);animation:blink 2.2s ease infinite;flex-shrink:0}
@keyframes blink{0%,100%{opacity:1}50%{opacity:0.2}}
.topbar-r{font-size:0.62rem;letter-spacing:0.12em;text-transform:uppercase;color:var(--text-faint)}
.topbar-r strong{color:var(--blue-dim);font-weight:500}

/* sidebar: signal generators */
:root{--side:320px}
#side{position:fixed;top:var(--top);left:0;bottom:0;width:var(--side);z-index:200;background:rgba(9,12,20,0.96);border-right:1px solid var(--border-b);backdrop-filter:blur(24px) saturate(1.5);display:flex;flex-direction:column;overflow-y:auto;overflow-x:hidden;user-select:none;scrollbar-width:thin;scrollbar-color:var(--surface2) transparent}
.side-head{padding:18px 20px 14px;border-bottom:1px solid var(--border);background:linear-gradient(180deg,rgba(150,200,255,0.04) 0%,transparent 100%)}
.side-head .big{font-family:'Cormorant Garamond',serif;font-style:italic;font-weight:300;font-size:2.2rem;line-height:1;color:var(--blue)}
.side-head .sub{font-family:'Cormorant Garamond',serif;font-style:italic;font-size:1rem;color:var(--text-dim);margin-top:6px}
.sec{padding:14px 20px 16px;border-bottom:1px solid var(--border)}
.sec-lbl{font-size:0.62rem;letter-spacing:0.24em;text-transform:uppercase;color:var(--blue-dim);font-weight:600;margin-bottom:10px;display:flex;align-items:center;gap:10px}
.sec-lbl::after{content:'';flex:1;height:1px;background:var(--border)}
.sec-lbl .now{font-family:'JetBrains Mono',monospace;color:var(--green);letter-spacing:0.04em;font-variant-numeric:tabular-nums;text-transform:none}
.modes{display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px}
.modes button{background:transparent;border:1px solid var(--border-b);color:var(--text-dim);padding:8px 4px;font-size:0.6rem;letter-spacing:0.08em;text-transform:uppercase;cursor:pointer;transition:all 0.14s;text-align:center}
.modes button:hover{color:var(--text);background:var(--blue-faint);border-color:rgba(150,200,255,0.3)}
.modes button.active{background:rgba(255,200,50,0.10);border-color:rgba(255,200,50,0.45);color:var(--yellow)}
.fns{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-bottom:10px}
.fns button{background:transparent;border:1px solid var(--border-b);color:var(--text-dim);height:34px;cursor:pointer;transition:all 0.14s;display:grid;place-items:center;padding:0}
.fns button svg{width:26px;height:16px;stroke:currentColor;fill:none;stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round}
.fns button:hover{color:var(--text);background:var(--blue-faint);border-color:rgba(150,200,255,0.3)}
.fns button.active{background:rgba(255,200,50,0.10);border-color:rgba(255,200,50,0.45);color:var(--yellow)}
.graph{display:block;width:100%;height:96px;border:1px solid var(--border-b);background:rgba(0,0,0,0.35);margin-bottom:10px}
.row{display:flex;align-items:center;gap:10px;margin-bottom:7px}
.row-lbl{font-size:0.6rem;color:var(--text-dim);width:58px;flex-shrink:0;letter-spacing:0.1em;text-transform:uppercase;font-weight:500}
.val{font-size:0.66rem;color:var(--blue);min-width:44px;text-align:right;flex-shrink:0;font-variant-numeric:tabular-nums}
input[type=range]{flex:1;min-width:0;-webkit-appearance:none;appearance:none;height:3px;background:rgba(150,200,255,0.16);border-radius:2px;outline:none;cursor:pointer}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border-radius:50%;background:var(--bg);border:2px solid var(--blue-dim);cursor:pointer;box-shadow:0 0 8px rgba(150,200,255,0.3)}
input[type=range]::-moz-range-thumb{width:14px;height:14px;border-radius:50%;background:var(--bg);border:2px solid var(--blue-dim);cursor:pointer}
.swatches{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px}
.swatch{display:flex;flex-direction:column;gap:5px}
.swatch span{font-size:0.56rem;letter-spacing:0.12em;text-transform:uppercase;color:var(--text-dim);text-align:center}
.swatch input[type=color]{width:100%;height:28px;padding:0;border:1px solid var(--border-b);background:transparent;cursor:pointer}
.swatch input[type=color]::-webkit-color-swatch-wrapper{padding:2px}
.swatch input[type=color]::-webkit-color-swatch{border:none}
.chip{background:transparent;border:1px solid var(--border-b);color:var(--text-dim);font-size:0.58rem;letter-spacing:0.12em;text-transform:uppercase;padding:7px 10px;cursor:pointer;transition:all 0.14s;width:100%}
.chip.on{border-color:rgba(150,200,255,0.4);color:var(--blue);background:var(--blue-faint)}
.fps{font-size:0.58rem;letter-spacing:0.1em;color:var(--text-faint);padding:12px 20px;font-variant-numeric:tabular-nums;margin-top:auto}
.nogpu{position:fixed;top:calc(var(--top) + 20px);left:calc(var(--side) + 20px);right:20px;z-index:150;padding:14px 18px;border:1px solid rgba(255,80,80,0.4);color:#ff9090;font-size:0.78rem;line-height:1.7;max-width:60ch;background:rgba(9,12,20,0.95)}
@media(max-width:700px){:root{--side:0px}#side{display:none}}

/* the table */
#stage{position:fixed;top:var(--top);left:var(--side);right:0;bottom:0;z-index:10;overflow-y:auto;overflow-x:hidden;padding:12px;scrollbar-width:thin;scrollbar-color:var(--surface2) transparent}
#table{margin:0 auto;width:calc(6 * var(--cell));display:grid;grid-template-columns:repeat(6,var(--cell));grid-auto-rows:var(--cell);border-top:1px solid var(--border-b);border-left:1px solid var(--border-b);background:rgba(9,12,20,0.55)}
.cell{position:relative;border-right:1px solid var(--border-b);border-bottom:1px solid var(--border-b);cursor:pointer;padding:0;transition:background 0.12s;box-shadow:inset 0 0 0 1px var(--fam)}
.cell canvas{display:block;width:100%;height:100%}
.cell:hover{background:var(--fam-bg);z-index:1}
.f-glass{--fam:rgba(150,200,255,0.10);--fam-bg:rgba(150,200,255,0.06)}
.f-liquid{--fam:rgba(255,200,50,0.10);--fam-bg:rgba(255,200,50,0.06)}
.f-ink{--fam:rgba(200,160,255,0.10);--fam-bg:rgba(200,160,255,0.06)}
.f-light{--fam:rgba(255,160,120,0.10);--fam-bg:rgba(255,160,120,0.06)}
.f-signal{--fam:rgba(120,230,200,0.10);--fam-bg:rgba(120,230,200,0.06)}
.f-orb{--fam:rgba(100,200,100,0.10);--fam-bg:rgba(100,200,100,0.06)}
.f-presence{--fam:rgba(255,120,160,0.10);--fam-bg:rgba(255,120,160,0.06)}
.orb-status{position:absolute;inset:0;display:grid;place-items:center;font-size:0.5rem;color:var(--text-faint);letter-spacing:0.14em;text-transform:uppercase;pointer-events:none;text-align:center;padding:4px}
.orb-status:empty{display:none}
.orb-status.err{color:#ff7070;text-transform:none;letter-spacing:0;overflow:hidden}

/* inspector */
#modal{position:fixed;inset:0;z-index:400;background:rgba(6,8,14,0.82);backdrop-filter:blur(6px);display:none;align-items:center;justify-content:center;padding:20px}
#modal.open{display:flex}
.sheet{background:rgba(9,12,20,0.98);border:1px solid var(--border-b);width:min(1040px,100%);max-height:100%;display:grid;grid-template-columns:280px 1fr;overflow:hidden}
.sheet-side{padding:22px;border-right:1px solid var(--border);overflow:auto}
.sheet-side canvas{display:block;aspect-ratio:1;width:100%;max-width:100%;height:auto}
.sheet-side h3{font-family:'Cormorant Garamond',serif;font-style:italic;font-weight:300;font-size:2.4rem;line-height:1;color:var(--blue);margin:18px 0 4px}
.sheet-side .fn{font-size:0.62rem;color:var(--text-faint);letter-spacing:0.08em}
.sheet-side p{color:var(--text-dim);margin:10px 0 18px;font-size:0.72rem;line-height:1.7}
.knob{display:grid;grid-template-columns:1fr auto;gap:2px 8px;align-items:center;margin-bottom:8px}
.knob label{font-size:0.6rem;color:var(--text-dim);letter-spacing:0.08em;text-transform:uppercase}
.knob output{font-size:0.66rem;color:var(--blue);font-variant-numeric:tabular-nums}
.knob input{grid-column:1 / -1;width:100%}
.sheet-main{display:flex;flex-direction:column;min-width:0;min-height:0}
.sheet-head{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--border)}
.sheet-head .lbl{font-size:0.62rem;letter-spacing:0.22em;text-transform:uppercase;color:var(--blue-dim);font-weight:600;margin-right:auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.panel-btn{background:transparent;border:1px solid var(--border-b);color:var(--text-dim);font-size:0.6rem;letter-spacing:0.12em;text-transform:uppercase;font-weight:500;padding:8px 12px;cursor:pointer;transition:all 0.15s;white-space:nowrap}
.panel-btn:hover{border-color:var(--yellow-dim);color:var(--yellow);background:var(--yellow-faint)}
.sheet-main pre{margin:0;padding:14px 16px;overflow:auto;flex:1;min-height:0;max-height:80vh;font:11.5px/1.6 'JetBrains Mono',monospace;color:var(--text);tab-size:4;scrollbar-width:thin;scrollbar-color:var(--surface2) transparent}
.tk-kw{color:var(--yellow)}.tk-ty{color:var(--blue)}.tk-bi{color:#a8e0ff}.tk-fn{color:var(--text-bright)}.tk-num{color:var(--green)}.tk-cm{color:var(--text-faint);font-style:italic}.tk-at{color:var(--yellow-dim)}.tk-op{color:var(--text-dim)}.tk-sw{color:#e0c8ff}
@media(max-width:820px){.sheet{grid-template-columns:1fr;overflow:auto}.sheet-side{border-right:0;border-bottom:1px solid var(--border);overflow:visible}.sheet-side canvas{max-width:180px}.sheet-main pre{max-height:50vh}}
@media(prefers-reduced-motion:reduce){.sys-status::before{animation:none}}
::-webkit-scrollbar{width:5px}::-webkit-scrollbar-track{background:var(--bg)}::-webkit-scrollbar-thumb{background:var(--surface2)}

.cell .tag{position:absolute;left:6px;bottom:4px;font-size:0.5rem;letter-spacing:0.12em;text-transform:uppercase;color:var(--text-bright);opacity:0;transition:opacity 0.15s;pointer-events:none;text-shadow:0 0 6px rgba(0,0,0,0.9)}
.cell:hover .tag{opacity:0.9}
.cell.round{padding:6%}.cell.round canvas{border-radius:50%}
.legend{display:flex;flex-wrap:wrap;gap:6px 12px;padding:10px 20px}
.legend span{font-size:0.56rem;letter-spacing:0.14em;text-transform:uppercase;color:var(--text-dim);display:flex;align-items:center;gap:6px}
.legend i{width:10px;height:10px;border:1px solid var(--border-b);box-shadow:inset 0 0 0 2px var(--fam)}
.sel{width:100%;background:rgba(0,0,0,0.35);border:1px solid var(--border-b);color:var(--text);font-family:inherit;font-size:0.66rem;padding:6px 8px;letter-spacing:0.04em}
.thumbs{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}
.thumbs button{padding:0;border:1px solid var(--border-b);background:#000;aspect-ratio:1;cursor:pointer;overflow:hidden;display:block}
.thumbs button.active{border-color:var(--yellow);box-shadow:0 0 0 1px var(--yellow)}
.thumbs canvas,.thumbs img{display:block;width:100%;height:100%;object-fit:cover}
.mini{font-size:0.58rem;color:var(--text-faint);letter-spacing:0.08em;margin-top:6px;line-height:1.6}
.f-ramps{--fam:rgba(255,200,50,0.12);--fam-bg:rgba(255,200,50,0.06)}
.f-spaces{--fam:rgba(150,200,255,0.12);--fam-bg:rgba(150,200,255,0.06)}
.f-tonemap{--fam:rgba(255,160,120,0.12);--fam-bg:rgba(255,160,120,0.06)}
.f-quantize{--fam:rgba(200,160,255,0.12);--fam-bg:rgba(200,160,255,0.06)}
.f-effects{--fam:rgba(120,230,200,0.12);--fam-bg:rgba(120,230,200,0.06)}
.credits{padding:4px 20px 10px;font-size:0.56rem;line-height:1.6;letter-spacing:0.08em;color:var(--text-dim)}
.credits a{color:inherit}
`;
const css = BASE_CSS + `
/* ── study families and credits (appended by build.mjs) ───────────────── */
${famCss}
.side-head .big{color:#9fd18a}
.legend span{text-transform:capitalize}
.credit p{font-size:0.66rem;line-height:1.5;color:var(--text-dim)}
.credit a{color:var(--blue)}
.credit details{margin-top:8px;font-size:0.6rem;color:var(--text-dim)}
.credit summary{cursor:pointer;letter-spacing:0.08em;text-transform:uppercase;color:var(--blue-dim)}
.credit ul{margin:6px 0 0 14px;line-height:1.5}
.credit .cc{color:var(--text-faint)}
.credit pre{white-space:pre-wrap;font:inherit;font-size:0.55rem;margin-top:6px;user-select:text}
`;

// ── write (or compare) ──────────────────────────────────────────────────────
const OUT = { 'shaders/pack.wgsl': pack, 'spec.json': JSON.stringify(spec), 'index.html': indexHtml, 'main.js': mainJs, 'style.css': css };
if (CHECK) {
  const stale = Object.entries(OUT).filter(([f, s]) => !existsSync(join(DIR, f)) || readFileSync(join(DIR, f), 'utf8') !== s).map(([f]) => f);
  console.log(stale.length ? 'STALE: ' + stale.join(', ') : 'up to date');
  process.exit(stale.length ? 1 : 0);
}
mkdirSync(join(DIR, 'shaders'), { recursive: true });
for (const [f, s] of Object.entries(OUT)) writeFileSync(join(DIR, f), s);
const fam = {}; for (const c of CELLS) fam[c.family] = (fam[c.family] || 0) + 1;
console.log('cells       : ' + CELLS.length + '  (static: ' + CELLS.filter(c => c.static).map(c => c.name).join(', ') + ')');
console.log('families    : ' + JSON.stringify(fam));
console.log('fs_ entries : ' + (pack.match(/@fragment fn fs_/g) || []).length);
console.log('wrote ' + Object.keys(OUT).join(', '));
