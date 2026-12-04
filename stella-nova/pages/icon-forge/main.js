// ============================================================================
//  ICON FORGE  ·  main.js - page UI
// ----------------------------------------------------------------------------
//  Explainer, tool, lazy gallery and live validation. Rendering is render.js
//  (DOM-free); icons are icons-data.js (original geometry); the starter JSONs
//  are fetched from vendor/assets/style-starters/ (generate-icons, MIT).
//  Exports: boot() -> state, getState(), STARTER_FILES, STEPS, FIELDS, RULES,
//           buildExport(kind) -> {filename, mime, text}, runValidation(),
//           renderGrid(), renderGallery() -> Promise, selectIcon(name),
//           setStyle(id) -> Promise
//  Tests set window.__ifNoAutoBoot = true before import, then await boot().
//  grep -n targets: export async function boot  export function buildExport
// ============================================================================
import { STYLES, STYLE_LABELS, defaultParams, paramsFromStarter, iconSvg, iconInner,
  exportSingle, exportSprite, exportCss, exportStyleJson, exportReact, validateSvg, searchIcons } from './render.js';
import { icons } from './icons-data.js';
import { install } from './saver.js';

export const STARTER_FILES = {
  outline: 'outline.json', solid: 'solid.json', duotone: 'duotone-filled.json', gradient: 'soft-3d-gradient.json',
  glossy: 'app-icon-glossy.json', flat: 'flat-color.json', pixel: 'pixel.json', handdrawn: 'hand-drawn.json',
};
const STARTER_DIR = 'vendor/assets/style-starters/';
const CHUNK = 40;

export const STEPS = [
  { title: 'Read tokens', body: 'The skill starts from the design tokens of the project it is run in: colours, corner radius, font and surfaces. The starter files show the shape of that input in their context block: brand, onBrand, surface, sidebar, text, border, their dark twins, radius and font. Those same tokens are later used to draw the sample interface.', files: 'starter field: context' },
  { title: 'Style sheet', body: 'Tokens become one small JSON style sheet: grid and live area, paint (stroke or fill), stroke or radius values, named tones and a palette for light and dark and for the default, hover, active and disabled states. The sheet is the only place where colour and weight live. Shapes never carry colours of their own.', files: 'starter field: style' },
  { title: 'Sample in mock UI', body: 'Before drawing a whole set, the style is tried on a few icons inside a mock interface (sidebar, buttons, an empty state), in light and in dark. If the style is wrong it is cheaper to change the sheet here than after 150 icons.', files: 'compare "5. In a mock interface" below' },
  { title: 'Full set', body: 'Every icon is a list of shapes (line, circle, rect, poly, path and so on) that name a tone instead of a colour. The generator draws the same list through the style sheet, so changing the sheet restyles the whole set at once. Names are kebab-case and unique.', files: 'starter field: icons (name, label, group, tags, shapes)' },
  { title: 'Validated outputs', body: 'A validator checks the sheet and the shapes (live area, tones, bar thickness, integer coordinates for pixel) and then the built package: one svg per icon, sprite.svg, catalog.html, icons.css and manifest.json. Errors exit with code 1; warnings fail only in strict mode.', files: 'rules are listed in the Validation section' },
];

export const FIELDS = [
  ['name', 'The starter and the style it defines, for example "duotone-filled".'],
  ['package.name', 'The package name the generated set is published under (here "@starter/<name>").'],
  ['description', 'One line saying what the style is for: dense UI, tab bars, marketing, games.'],
  ['style.grid', 'Size of the square drawing grid in units. 24 for most styles, 16 for pixel. The emitted SVG has viewBox "0 0 grid grid".'],
  ['style.live', 'Edge length of the live area inside the grid. Every shape, stroke included, must stay inside it (tolerance 0.06). 20 on a 24 grid leaves a 2-unit margin; the glossy tile uses all 24.'],
  ['style.paint', '"stroke" draws lines (outline, hand-drawn); "fill" draws filled shapes (all others). Filled styles may not contain stroked shapes.'],
  ['style.prefix', 'Short prefix for names generated from the set (ic, flat, px, app, i3d, hd), so two sets can live on one page.'],
  ['style.tones', 'The named colour slots a shape can use (line, glyph, detail, body, accent, ink, wash, bg, gloss). fallback or fallbackOpacity says what a tone becomes when no palette colour is given; currentColor is the default fallback. A role note explains the slot.'],
  ['style.palette', 'Colours per mode (light, dark) and state (default, hover, active, disabled). Each tone gets a hex colour, or { gradient: [from, to] } in the gradient and glossy styles. 8-digit hex carries alpha.'],
  ['style.stroke', 'Outline and hand-drawn only: width, linecap and linejoin. Outline uses 1.75 with round caps and joins.'],
  ['style.radius', 'Corner rounding: outer for the outside of shapes, inner for cut-outs (solid 3 and 1.2, outline 2.5 and 1).'],
  ['style.minBar', 'Filled styles: the thinnest bar allowed, 1.8 by default, so details survive at 16 px. A shape bar below it is an error.'],
  ['style.primaryCheck', 'Multi-tone styles warn when no shape uses the primary tone. false turns that warning off (flat colour, glossy).'],
  ['style.sizes', 'Pixel sizes the set is meant for: 16, 20, 24 for UI styles, 48 and up for gradient and glossy.'],
  ['style.rendering', 'Only pixel sets "crispEdges": no anti-aliasing, so every coordinate must be an integer.'],
  ['style.context', 'The tokens of the mock interface used to sample the style: brand, onBrand, surface, sidebar, text, border, font, radius, and the dark variants.'],
  ['style.darkMode, darkSelector', 'How dark colours are switched in the emitted CSS: "class" with selectors such as .dark or [data-theme="dark"].'],
  ['style.illustration', 'Duotone only: sizes (48, 96) and tone gradients for a larger illustration version of the same icons.'],
  ['icons', 'The starter\'s sample icons: name, label, group, tags and shapes. Each shape has a tone and a type with its geometry.'],
];

export const RULES = [
  ['Names are kebab-case, start with a letter and are unique.', 'iconlib.py:10; validate.py:220-224'],
  ['Each icon has at least one shape.', 'validate.py:226-228'],
  ['Shapes carry no raw colours: only geometry keys plus type, tone, bar, paint, illo, fillRule, note. Colours come from tones.', 'iconlib.py:22; validate.py:231-233'],
  ['Shape type is a known type with its required attributes.', 'iconlib.py:12; validate.py:234-241'],
  ['Every tone used is declared in style.tones.', 'validate.py:209-210, 242-243'],
  ['Live area: every shape, stroke width included, sits inside offset..grid-offset (tolerance 0.06). Defaults: grid 24, live 20.', 'validate.py:24, 199, 260-264'],
  ['Filled styles: no stroked shapes, and bar >= style.minBar (default 1.8). A bar in a stroke style gives a warning.', 'validate.py:244-251'],
  ['Pixel (crispEdges) styles: integer coordinates only.', 'validate.py:252-256'],
  ['Multi-tone styles: a warning if no shape uses the primary tone.', 'validate.py:269-270'],
  ['The generated SVG parses as XML.', 'validate.py:271-274'],
  ['Built package: svg/<name>.svg per icon, viewBox equal to "0 0 grid grid", only palette hex colours, and sprite.svg, catalog.html, icons.css, manifest.json present; sprite.svg parses.', 'validate.py:283, 301-314'],
  ['The emitted SVG root has width, height and viewBox "0 0 g g".', 'iconlib.py:351'],
  ['Exit code 1 on errors; warnings fail only with --strict.', 'validate.py:337-339'],
];

const $ = id => document.getElementById(id);
const state = {
  style: 'outline', params: defaultParams('outline'), starters: {}, selected: 'home', query: '', cat: 'all',
  shown: 0, list: [], galleryDone: {}, starterOk: false, booted: false,
};
export const getState = () => state;
let booted = null, renderTimer = 0, gridObs = null, galObs = null;

const hex6 = (v, d) => { const m = typeof v === 'string' && /^#[0-9a-fA-F]{6}/.test(v) ? v.slice(0, 7).toLowerCase() : d; return m; };
const current = () => icons.find(i => i.name === state.selected) || icons[0];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const hasIO = () => typeof IntersectionObserver === 'function';

// ---- explainer -------------------------------------------------------------
function showStep(i) {
  const s = STEPS[i]; if (!s) return;
  document.querySelectorAll('.step').forEach(b => { const on = +b.dataset.step === i; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  $('step-title').textContent = (i + 1) + '. ' + s.title;
  $('step-body').textContent = s.body;
  $('step-files').textContent = s.files;
}
function buildExplainer() {
  document.querySelectorAll('.step').forEach(b => b.addEventListener('click', () => showStep(+b.dataset.step)));
  const pl = $('pipeline');
  pl.addEventListener('keydown', e => {   // arrow keys move between steps
    const cur = +(document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.step : -1);
    if (cur < 0) return;
    let n = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? cur + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? cur - 1 : null;
    if (n === null) return;
    n = (n + STEPS.length) % STEPS.length; e.preventDefault(); $('step-' + n).focus(); showStep(n);
  });
  showStep(0);
  $('fields').innerHTML = FIELDS.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  $('val-rules').innerHTML = RULES.map(([t, r]) => `<li>${esc(t)} <span class="ref">${esc(r)}</span></li>`).join('');
}
function showRaw() {
  const el = $('starter-json'); if (!el) return;
  const j = state.starters[state.style];
  el.textContent = j ? JSON.stringify(Object.assign({}, j, { icons: '(' + (j.icons ? j.icons.length : 0) + ' sample icons omitted here)' }), null, 1)
    : 'Starter file not loaded. The tool is using this page\'s built-in defaults.';
}

// ---- starters + params -----------------------------------------------------
async function loadStarters() {
  const msg = $('starter-msg');
  if (typeof fetch !== 'function') { msg.hidden = false; msg.textContent = 'This browser cannot fetch the style starter files. Showing built-in defaults instead.'; return; }
  const res = await Promise.allSettled(STYLES.map(async id => {
    const r = await fetch(STARTER_DIR + STARTER_FILES[id]);
    if (!r.ok) throw new Error(STARTER_FILES[id] + ' ' + r.status);
    state.starters[id] = await r.json();
  }));
  const bad = res.filter(r => r.status === 'rejected');
  state.starterOk = bad.length === 0;
  if (bad.length) { msg.hidden = false; msg.textContent = 'Could not load ' + bad.length + ' of 8 style starter files (' + (bad[0].reason && bad[0].reason.message || 'network error') + '). Those styles use built-in defaults. This page needs to be served over http(s).'; }
}
function paramsFor(id) {
  const j = state.starters[id];
  try { return j ? paramsFromStarter(j, id) : defaultParams(id); } catch { return defaultParams(id); }
}
function syncControls() {
  const p = state.params;
  const set = (id, v) => { const el = $(id); if (el) el.value = String(v); };
  set('ctl-grid', p.grid); set('ctl-stroke', p.stroke); set('ctl-radius', p.radius);
  set('ctl-tone1', hex6(p.tone1, '#5e6676')); set('ctl-tone2', hex6(p.tone2, '#c9ced8'));
  (p.palette || []).slice(0, 4).forEach((c, i) => set('ctl-p' + i, hex6(c, '#888888')));
  $('out-grid').textContent = p.grid; $('out-stroke').textContent = p.stroke; $('out-radius').textContent = p.radius;
  const dark = p.mode === 'dark';
  $('tool').dataset.mode = p.mode;
  $('mode-toggle').setAttribute('aria-pressed', String(dark));
  $('mode-toggle').textContent = 'Dark mode: ' + (dark ? 'on' : 'off');
  document.querySelectorAll('#style-chips .chip').forEach(b => { const on = b.dataset.style === state.style; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
}
export async function setStyle(id) {
  if (!STYLES.includes(id)) return;
  state.style = id; state.params = paramsFor(id);
  syncControls(); showRaw(); refresh();
}
function onControl() {
  const p = state.params, v = id => $(id).value;
  p.grid = +v('ctl-grid'); p.stroke = +v('ctl-stroke'); p.radius = +v('ctl-radius');
  p.tone1 = v('ctl-tone1'); p.tone2 = v('ctl-tone2');
  p.palette = [0, 1, 2, 3].map(i => v('ctl-p' + i));
  $('out-grid').textContent = p.grid; $('out-stroke').textContent = p.stroke; $('out-radius').textContent = p.radius;
  refresh();
}

// ---- grid ------------------------------------------------------------------
function cellHtml(ic, i) {
  return `<button type="button" class="cell" role="option" data-name="${ic.name}" aria-selected="${ic.name === state.selected}" aria-label="${ic.name}">${iconSvg(ic, state.params, { size: 32, idPrefix: 'g' + i })}<span>${ic.name}</span></button>`;
}
function appendChunk() {
  const grid = $('icon-grid');
  const end = Math.min(state.list.length, state.shown + CHUNK);
  let html = '';
  for (let i = state.shown; i < end; i++) html += cellHtml(state.list[i], i);
  grid.insertAdjacentHTML('beforeend', html);
  state.shown = end;
}
export function renderGrid(keep) {
  const grid = $('icon-grid');
  let list = searchIcons(icons, state.query);
  if (state.cat !== 'all') list = list.filter(i => i.cat === state.cat);
  state.list = list;
  const want = keep ? Math.max(CHUNK, state.shown) : CHUNK;
  grid.innerHTML = ''; state.shown = 0;
  $('grid-count').textContent = list.length + ' of ' + icons.length + ' icons';
  $('grid-empty').hidden = list.length > 0;
  if (!hasIO()) { while (state.shown < list.length) appendChunk(); return; }   // no observer: all, in chunks
  while (state.shown < Math.min(list.length, want)) appendChunk();
  watchSentinel();
}
function watchSentinel() {
  if (!hasIO()) return;
  if (!gridObs) gridObs = new IntersectionObserver(es => {
    if (es.some(e => e.isIntersecting) && state.shown < state.list.length) { appendChunk(); gridObs.unobserve($('grid-sentinel')); gridObs.observe($('grid-sentinel')); }
  }, { rootMargin: '400px' });
  gridObs.unobserve($('grid-sentinel')); gridObs.observe($('grid-sentinel'));
}
export function selectIcon(name) {
  if (!icons.some(i => i.name === name)) return;
  state.selected = name;
  document.querySelectorAll('#icon-grid .cell').forEach(c => c.setAttribute('aria-selected', String(c.dataset.name === name)));
  renderDetail(); renderMocks(); runValidation();
}

// ---- detail, mock UI ---------------------------------------------------------
function renderDetail() {
  const ic = current(), p = state.params;
  $('detail-svg').innerHTML = iconSvg(ic, p, { size: 128, idPrefix: 'dt' });
  for (const s of ['default', 'hover', 'active', 'disabled']) $('st-' + s).innerHTML = iconSvg(ic, p, { size: 32, idPrefix: 'st' + s });
  $('detail-name').textContent = ic.name;
  $('detail-meta').textContent = 'category ' + ic.cat + ' · tags ' + (ic.tags || []).join(', ') + ' · ' + ic.shapes.length + ' shapes · style ' + STYLE_LABELS[state.style];
}
function pick(name, fb) { return icons.find(i => i.name === name) || icons[fb]; }
function renderMocks() {
  const ctx = (state.starters[state.style] && state.starters[state.style].style && state.starters[state.style].style.context) || {};
  for (const mode of ['light', 'dark']) {
    const el = $('mock-' + mode), p = Object.assign({}, state.params, { mode }), n = [pick('home', 0), pick('search', 1), pick('settings', 2), pick('user', 3)];
    const k = mode === 'dark' ? 'Dark' : '';
    const set = (v, val) => val && el.style.setProperty(v, val);
    set('--b', ctx['surface' + k]); set('--s', ctx['sidebar' + k]); set('--t', ctx['text' + k]); set('--bd', ctx['border' + k]); set('--br', ctx.brand);
    if (ctx.radius != null) el.style.setProperty('--rad', ctx.radius + 'px');
    const sel = current();
    el.innerHTML = `<div class="side">${n.map((ic, i) => `<button type="button" class="nav${i === 0 ? ' on' : ''}" aria-label="${ic.name}">${iconSvg(ic, p, { size: 22, idPrefix: 'm' + mode[0] + i })}</button>`).join('')}</div>
      <div class="main"><div class="btns"><span class="btn pri">${iconSvg(sel, Object.assign({}, p, { tone1: '#ffffff' }), { size: 18, idPrefix: 'm' + mode[0] + 'b' })}${esc(sel.name)}</span><span class="btn">${iconSvg(pick('plus', 4), p, { size: 18, idPrefix: 'm' + mode[0] + 'c' })}New</span></div>
      <div class="empty">${iconSvg(pick('folder', 5), p, { size: 56, idPrefix: 'm' + mode[0] + 'e' })}<b>Nothing here yet</b><span>Create your first item to see it listed.</span></div></div>`;
  }
}

// ---- exports ---------------------------------------------------------------
const asText = x => typeof x === 'string' ? x : JSON.stringify(x, null, 2) + '\n';
export function buildExport(kind) {
  const p = state.params, ic = current();
  switch (kind) {
    case 'single': return { filename: ic.name + '.svg', mime: 'image/svg+xml', text: asText(exportSingle(ic, p)) };
    case 'sprite': return { filename: 'sprite.svg', mime: 'image/svg+xml', text: asText(exportSprite(icons, p)) };
    case 'css': return { filename: 'icons.css', mime: 'text/css', text: asText(exportCss(icons, p)) };
    case 'json': return { filename: 'icon-style.json', mime: 'application/json', text: asText(exportStyleJson(p, icons, ((state.starters[state.style] || {}).style || {}).context)) };
    case 'react': return { filename: 'Icon.jsx', mime: 'text/javascript', text: asText(exportReact(icons, p)) };
  }
  return null;
}
function download(kind) {
  const m = $('export-msg');
  try {
    const f = buildExport(kind);
    const blob = new Blob([f.text], { type: f.mime });
    if (typeof URL === 'undefined' || !URL.createObjectURL) throw new Error('downloads are not available here');
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = f.filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    m.hidden = false; m.textContent = 'Built ' + f.filename + ' (' + f.text.length.toLocaleString() + ' characters).';
  } catch (e) { m.hidden = false; m.textContent = 'Export failed: ' + (e && e.message || e); }
}

// ---- gallery ---------------------------------------------------------------
function galleryRow(id) {
  const box = document.createElement('div');
  box.className = 'grow'; box.id = 'gal-' + id;
  box.innerHTML = `<h3>${STYLE_LABELS[id]}</h3><div class="gcells${state.params.mode === 'dark' ? ' dark' : ''}" role="list" aria-label="${STYLE_LABELS[id]} icons"></div>`;
  return box;
}
export function renderGallery() {
  const rows = $('gallery-rows');
  if (state.galleryStarted) return state.galleryPromise;
  state.galleryStarted = true;
  rows.innerHTML = ''; STYLES.forEach(id => rows.appendChild(galleryRow(id)));
  const status = $('gallery-status');
  const fillRow = (id, from) => {
    const cells = rows.querySelector('#gal-' + id + ' .gcells'), p = Object.assign(paramsFor(id), { mode: state.params.mode });
    let html = '';
    for (let i = from; i < Math.min(icons.length, from + CHUNK); i++) html += `<span role="listitem" title="${icons[i].name}">${iconSvg(icons[i], p, { size: 32, idPrefix: 'ga' + id.slice(0, 2) + i })}</span>`;
    cells.insertAdjacentHTML('beforeend', html);
    return Math.min(icons.length, from + CHUNK);
  };
  const finish = () => { status.textContent = STYLES.length + ' styles x ' + icons.length + ' icons drawn.'; state.galleryDone.all = true; };
  if (!hasIO()) {   // fallback: everything, still in chunks
    for (const id of STYLES) { let n = 0; while (n < icons.length) n = fillRow(id, n); state.galleryDone[id] = true; }
    finish(); state.galleryPromise = Promise.resolve(); return state.galleryPromise;
  }
  status.textContent = 'Drawing...';
  state.galleryPromise = (async () => {
    for (const id of STYLES) {
      let n = 0;
      while (n < icons.length) { n = fillRow(id, n); await new Promise(r => setTimeout(r, 0)); }
      state.galleryDone[id] = true;
    }
    finish();
  })();
  return state.galleryPromise;
}
function watchGallery() {
  if (!hasIO()) { renderGallery(); return; }
  galObs = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { galObs.disconnect(); renderGallery(); } }, { rootMargin: '200px' });
  galObs.observe($('gallery-rows').parentElement);
}

// ---- validation --------------------------------------------------------------
function paintChecks(ul, res) {
  ul.innerHTML = res.checks.map(c => `<li class="${c.ok ? 'pass' : 'fail'}"><span class="mark">${c.ok ? 'PASS' : 'FAIL'}</span><span>${esc(c.label)}<br><span class="d">${esc(c.detail || '')}</span></span></li>`).join('')
    + `<li class="${res.ok ? 'pass' : 'fail'}"><span class="mark">${res.ok ? 'PASS' : 'FAIL'}</span><span><b>${res.ok ? 'all checks passed' : 'some checks failed'}</b></span></li>`;
}
export function runValidation() {
  const ic = current();
  $('val-target').textContent = 'Checking ' + ic.name + '.svg and sprite.svg, style ' + STYLE_LABELS[state.style] + '.';
  const a = validateSvg(buildExport('single').text), b = validateSvg(buildExport('sprite').text);
  paintChecks($('val-single'), a); paintChecks($('val-sprite'), b);
  return { single: a, sprite: b };
}

// ---- wiring + boot -----------------------------------------------------------
function refresh() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(() => { renderGrid(true); renderDetail(); renderMocks(); runValidation(); }, 40);
}
export function refreshNow() { clearTimeout(renderTimer); renderGrid(true); renderDetail(); renderMocks(); runValidation(); }

function wire() {
  $('style-chips').innerHTML = STYLES.map(id => `<button type="button" class="chip" data-style="${id}" aria-pressed="false">${STYLE_LABELS[id]}</button>`).join('');
  $('style-chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) setStyle(b.dataset.style); });
  const cats = ['all', ...new Set(icons.map(i => i.cat))];
  $('cat-chips').innerHTML = cats.map(c => `<button type="button" class="chip${c === 'all' ? ' on' : ''}" data-cat="${c}" aria-pressed="${c === 'all'}">${c}</button>`).join('');
  $('cat-chips').addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    state.cat = b.dataset.cat;
    $('cat-chips').querySelectorAll('.chip').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
    renderGrid();
  });
  $('search').addEventListener('input', e => { state.query = e.target.value; renderGrid(); });
  $('icon-grid').addEventListener('click', e => { const c = e.target.closest('.cell'); if (c) selectIcon(c.dataset.name); });
  for (const id of ['ctl-grid', 'ctl-stroke', 'ctl-radius', 'ctl-tone1', 'ctl-tone2', 'ctl-p0', 'ctl-p1', 'ctl-p2', 'ctl-p3']) $(id).addEventListener('input', onControl);
  $('mode-toggle').addEventListener('click', () => { state.params.mode = state.params.mode === 'dark' ? 'light' : 'dark'; syncControls(); refreshNow(); });
  $('reset-style').addEventListener('click', () => setStyle(state.style));
  $('ex-single').addEventListener('click', () => download('single'));
  $('ex-sprite').addEventListener('click', () => download('sprite'));
  $('ex-css').addEventListener('click', () => download('css'));
  $('ex-json').addEventListener('click', () => download('json'));
  $('ex-react').addEventListener('click', () => download('react'));
  $('val-run').addEventListener('click', runValidation);
}

export async function boot() {
  if (booted) return booted;
  booted = (async () => {
    buildExplainer(); wire();
    syncControls();
    try { await loadStarters(); } catch (e) { const m = $('starter-msg'); m.hidden = false; m.textContent = 'Starter files failed to load: ' + (e && e.message || e); }
    state.params = paramsFor(state.style);
    syncControls(); showRaw();
    refreshNow();
    watchGallery();
    state.booted = true;
    return state;
  })();
  return booted;
}

install(window);
if (!window.__ifNoAutoBoot) boot();
