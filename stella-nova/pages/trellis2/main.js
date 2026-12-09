// ============================================================================
//  TRELLIS.2  ·  main.js — tables, charts, the lab, the GLB viewer, the saver
// ----------------------------------------------------------------------------
//  Builds the byline, the links and the paper tables from data.js, draws
//  Figure 2 (time bars) and Figure 3 (tokens against PSNR), and runs the
//  lab: shapes.js -> ovoxel.js -> lab3d.js. The O-Voxel and the field mesh
//  are cached per (shape, N, lambda_reg, boundary) and (shape, N); a slider
//  rebuilds after a short pause. The chamfer distance runs after the frame
//  is drawn. The GLB viewer (viewer.js) starts on the first file.
//
//  grep -n: "function table"  "function buildTables"  "function drawScatter"
//           "function rebuild"  "function stats"  "function startViewer"
//           "window.snSaver"
// ============================================================================
import { PAPER, LINKS, T1, T2, T3, TIMES } from './data.js';
import { SHAPES, SHAPE_LABELS } from './shapes.js';
import { toOVoxel, fromOVoxel, fieldMesh, chamfer, scaleMesh } from './ovoxel.js';
import { createLab } from './lab3d.js';

const $ = id => document.getElementById(id);
const DPR = () => Math.min(2, window.devicePixelRatio || 1);

// ── byline, links, tables ──
function header() {
  $('byline').textContent = `${PAPER.authors}. ${PAPER.orgs}. arXiv:${PAPER.arxiv}, ${PAPER.date}.`;
  $('links').innerHTML = [['paper', 'Paper (arXiv)'], ['code', 'Code (GitHub, MIT)'], ['model', 'Weights (Hugging Face)'], ['demo', 'Live demo'], ['site', 'Project page']]
    .map(([k, l]) => `<a href="${LINKS[k]}" target="_blank" rel="noopener">${l}</a>`).join('');
  $('cite').textContent = `${PAPER.authors}. "${PAPER.title}." arXiv:${PAPER.arxiv} (${PAPER.date}).`;
  $('siteLink').href = LINKS.site; $('demoLink').href = LINKS.demo;
}

const fmt = v => v == null ? '–' : String(v);
// cols: [label, dir] ; rows: [name, values]; dir 0 = no best mark
export function table(cols, rows, ours) {
  const best = cols.map((c, j) => {
    if (!c[1]) return null;
    const vals = rows.map(r => r[1][j]).filter(v => v != null);
    return c[1] > 0 ? Math.max(...vals) : Math.min(...vals);
  });
  const head = '<tr><th></th>' + cols.map(c => `<th>${c[0]}${c[1] ? (c[1] > 0 ? ' ↑' : ' ↓') : ''}${c[2] ? `<small>${c[2]}</small>` : ''}</th>`).join('') + '</tr>';
  const body = rows.map(r => `<tr class="${ours(r[0]) ? 'ours' : ''}"><td>${r[0].trim()}</td>`
    + r[1].map((v, j) => `<td class="${v != null && v === best[j] ? 'best' : ''}">${fmt(v)}</td>`).join('') + '</tr>').join('');
  return `<table>${head}${body}</table>`;
}
export function buildTables() {
  const t1cols = T1.cols.map(c => [c[1], c[2], c[3]]);
  const t1rows = T1.rows.map(r => [r[0], [`${r[1]}K (${r[2]}K)`, r[3] == null ? null : r[3] + '×', ...r.slice(4)]]);
  const T = {
    T1: table(t1cols, t1rows, n => n.startsWith('TRELLIS.2')),
    T2: table(T2.cols, T2.rows, n => n === 'TRELLIS.2'),
    T3: table(T3.cols, T3.rows, n => !n.startsWith(' ')),
  };
  for (const el of document.querySelectorAll('[data-table]')) el.innerHTML = T[el.dataset.table];
  return Object.keys(T).length;
}

// ── Figure 2: time bars ──
function timeBars() {
  const max = Math.max(...TIMES.map(t => t[1]));
  $('timeBars').innerHTML = TIMES.map(([r, tot, s, m]) => `<div class="bar"><span class="lbl">${r}³</span>`
    + `<span class="track"><span class="s" style="width:${100 * s / max}%"></span><span class="m" style="width:${100 * m / max}%"></span></span>`
    + `<span class="t">~${tot} s</span></div>`).join('');
}

// ── Figure 3: tokens (log) against normal PSNR, Toys4K ──
export function scatterPoints() {
  return T1.rows.map(r => ({ name: r[0], tok: r[1] * 1000, psnr: r[9], ours: r[0].startsWith('TRELLIS.2') }));
}
function drawScatter() {
  const cv = $('scatter'), w = cv.clientWidth, h = cv.clientHeight, d = DPR();
  if (!w) return;
  cv.width = w * d; cv.height = h * d;
  const g = cv.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0);
  const css = getComputedStyle(document.documentElement);
  const m1 = css.getPropertyValue('--m1').trim() || '#62c4ff';
  const L = 46, R = 16, T = 14, B = 36, x0 = Math.log10(1000), x1 = Math.log10(400000), y0 = 25, y1 = 45;
  const X = t => L + (Math.log10(t) - x0) / (x1 - x0) * (w - L - R), Y = p => T + (1 - (p - y0) / (y1 - y0)) * (h - T - B);
  g.font = '11px ui-monospace, Menlo, monospace'; g.textBaseline = 'middle';
  g.strokeStyle = 'rgba(150,180,210,0.14)'; g.fillStyle = '#8692a0'; g.lineWidth = 1;
  for (const t of [1e3, 1e4, 1e5]) { g.beginPath(); g.moveTo(X(t), T); g.lineTo(X(t), h - B); g.stroke(); g.textAlign = 'center'; g.fillText(t >= 1e5 ? '100K' : t >= 1e4 ? '10K' : '1K', X(t), h - B + 14); }
  for (let p = 25; p <= 45; p += 5) { g.beginPath(); g.moveTo(L, Y(p)); g.lineTo(w - R, Y(p)); g.stroke(); g.textAlign = 'right'; g.fillText(p, L - 6, Y(p)); }
  g.textAlign = 'center'; g.fillText('latent tokens', (L + w - R) / 2, h - 8);
  g.save(); g.translate(12, (T + h - B) / 2); g.rotate(-Math.PI / 2); g.fillText('normal PSNR, dB', 0, 0); g.restore();
  const pts = scatterPoints();
  g.font = '12px Inter, system-ui, sans-serif';
  for (const p of pts) {
    const x = X(p.tok), y = Y(p.psnr);
    g.beginPath(); g.arc(x, y, p.ours ? 6 : 4.5, 0, Math.PI * 2);
    g.fillStyle = p.ours ? m1 : '#a7b1bc'; g.fill();
    g.fillStyle = p.ours ? '#eaf6ff' : '#a7b1bc'; g.textAlign = x > w - 150 ? 'right' : 'left';
    g.fillText(p.name, x + (x > w - 150 ? -10 : 10), y + (p.name === 'Dora' && p.tok > 3000 ? 12 : p.name === 'Dora' ? -10 : 0));
  }
}

// ── Figure 1: the lab ──
const S = { shape: 'bottle', view: 'ovoxel', ch: 'shaded', N: 64, lreg: 0.05, bound: true, cut: 0 };
const VIEWS = { voxels: 'O-Voxel', ovoxel: 'From O-Voxel', field: 'Field (watertight)' };
const CHANS = { shaded: 'Shaded', base: 'Base colour', metal: 'Metallic', rough: 'Roughness', alpha: 'Alpha' };
const cacheO = new Map(), cacheF = new Map();
let lab = null, timer = 0, job = 0;

function seg(el, opts, key, after) {
  el.innerHTML = Object.entries(opts).map(([k, l]) => `<button type="button" data-k="${k}">${l}</button>`).join('');
  const sync = () => el.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === S[key]));
  el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S[key] = b.dataset.k; sync(); after(); });
  sync();
  return sync;
}
// the source mesh with per-vertex materials, in grid units
function sourceMesh(m, N) {
  const nv = m.pos.length / 3, attr = new Float32Array(6 * nv), part = new Int16Array(nv).fill(-1);
  for (let t = 0; t < m.idx.length / 3; t++) for (let e = 0; e < 3; e++) { const v = m.idx[3 * t + e]; if (part[v] < 0) part[v] = m.part[t]; }
  for (let v = 0; v < nv; v++) attr.set(m.material(m.pos[3 * v], m.pos[3 * v + 1], m.pos[3 * v + 2], Math.max(0, part[v])), 6 * v);
  return { pos: scaleMesh(m, N).pos, idx: m.idx, attr };
}
export function computeO(shape, N, lreg, bound) {
  const key = [shape, N, lreg, bound].join('|');
  if (!cacheO.has(key)) {
    const O = toOVoxel(SHAPES[shape], N, { lambdaReg: lreg, boundary: bound });
    const R = fromOVoxel(O);
    if (cacheO.size > 6) cacheO.delete(cacheO.keys().next().value);
    cacheO.set(key, { O, R });
  }
  return cacheO.get(key);
}
function computeF(shape, N) {
  const key = shape + '|' + N;
  if (!cacheF.has(key)) { if (cacheF.size > 4) cacheF.delete(cacheF.keys().next().value); cacheF.set(key, fieldMesh(SHAPES[shape], N)); }
  return cacheF.get(key);
}
export function tokens16(O) {
  const s = new Set();
  for (let n = 0; n < O.count; n++) s.add(((O.keys[3 * n] >> 4) * 64 + (O.keys[3 * n + 1] >> 4)) * 64 + (O.keys[3 * n + 2] >> 4));
  return s.size;
}
function stats(O, R, F, cd) {
  const rows = [
    ['Source triangles', O.stats.tris.toLocaleString()], ['Active voxels', O.count.toLocaleString()],
    ['Cut grid edges', O.stats.cutEdges.toLocaleString()], ['Open mesh edges', O.stats.boundaryEdges.toLocaleString()],
    ['Mesh → O-Voxel', O.stats.ms.toFixed(0) + ' ms'], ['O-Voxel → mesh', R.ms.toFixed(0) + ' ms'],
    ['Rebuilt triangles', (R.idx.length / 3).toLocaleString()], ['16³ blocks (tokens at 16×)', tokens16(O).toLocaleString()],
  ];
  if (S.view === 'field' && F) rows.push(['Field mesh time', F.ms.toFixed(0) + ' ms'], ['Field triangles', (F.idx.length / 3).toLocaleString()]);
  const lbl = S.view === 'field' ? 'Field' : 'O-Voxel';
  rows.push([`${lbl}: source → result`, cd ? (100 * cd.ab / S.N).toFixed(2) + '% of box' : '…'], [`${lbl}: result → source`, cd ? (100 * cd.ba / S.N).toFixed(2) + '% of box' : '…']);
  let html = '';
  for (let i = 0; i < rows.length; i += 2) html += '<tr>' + rows.slice(i, i + 2).map(r => `<td>${r[0]}</td><td>${r[1]}</td>`).join('') + '</tr>';
  $('labNums').innerHTML = html;
}
function rebuild() {
  const my = ++job;
  $('busy').hidden = false;
  setTimeout(() => {
    if (my !== job) return;
    const m = SHAPES[S.shape], { O, R } = computeO(S.shape, S.N, S.lreg, S.bound);
    const F = S.view === 'field' ? computeF(S.shape, S.N) : null;
    const src = sourceMesh(m, S.N);
    const right = S.view === 'voxels' ? lab.voxelObject(O, S.ch) : S.view === 'field' ? lab.meshObject(F, S.N, S.ch) : lab.meshObject(R, S.N, S.ch);
    lab.set(lab.meshObject(src, S.N, S.ch), right);
    $('tagR').textContent = VIEWS[S.view];
    $('shapeNote').textContent = m.note;
    stats(O, R, F, null);
    $('busy').hidden = true;
    setTimeout(() => {   // the distance check after the frame
      if (my !== job) return;
      const cd = chamfer({ pos: src.pos, idx: src.idx }, S.view === 'field' ? F : R, 1500);
      if (my === job) stats(O, R, F, cd);
    }, 60);
  }, 16);
}
const later = () => { clearTimeout(timer); timer = setTimeout(rebuild, 160); };
let syncers = [];
function buildLab() {
  lab = createLab($('labCanvas'));
  syncers = [seg($('shapes'), SHAPE_LABELS, 'shape', rebuild), seg($('views'), VIEWS, 'view', rebuild), seg($('chans'), CHANS, 'ch', rebuild)];
  const slider = (id, key, f = Number, show = v => v) => {
    const el = $(id), out = $(id + 'V');
    el.addEventListener('input', () => { S[key] = f(el.value); out.textContent = show(S[key]); if (key === 'cut') lab.setCut(S.cut); else later(); });
  };
  slider('res', 'N'); slider('cut', 'cut', Number, v => v.toFixed(2)); slider('lreg', 'lreg', Number, v => v.toFixed(2));
  $('bound').addEventListener('change', e => { S.bound = e.target.checked; rebuild(); });
  rebuild();
}

// ── Figure 4: GLB viewer, started on the first file ──
let viewer = null, glbCh = 'shaded';
async function startViewer(file) {
  if (!viewer) {
    const { createViewer } = await import('./viewer.js');
    viewer = createViewer($('glbCanvas'), info => {
      $('glbInfo').textContent = info.error ? 'Could not read that file: ' + info.error
        : `${info.name}: ${(info.bytes / 1048576).toFixed(1)} MB, ${Math.round(info.tris).toLocaleString()} triangles, ${info.verts.toLocaleString()} vertices; maps: ${info.maps.join(', ') || 'none'}.`;
      if (!info.error) $('drop').classList.add('loaded');
    });
  }
  viewer.setChannel(glbCh);
  viewer.load(file);
}
function buildViewer() {
  const el = $('glbChans');
  el.innerHTML = Object.entries(CHANS).map(([k, l]) => `<button type="button" data-k="${k}" class="${k === glbCh ? 'on' : ''}">${l}</button>`).join('');
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    glbCh = b.dataset.k; el.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    viewer?.setChannel(glbCh);
  });
  const drop = $('drop');
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) startViewer(f); });
  $('glbFile').addEventListener('change', e => { const f = e.target.files[0]; if (f) startViewer(f); });
}

// ── screensaver: the lab alone, slow orbit, a new object and view every shot ──
let saverTimer = 0;
window.snSaver = {
  enter(opts = {}) {
    document.documentElement.classList.add('t2-saver');
    const shapes = Object.keys(SHAPES), plan = [['ovoxel', 'shaded', 0], ['voxels', 'base', 0.5], ['field', 'shaded', 0.5], ['ovoxel', 'alpha', 0], ['ovoxel', 'rough', 0.45]];
    let k = Math.abs(Math.floor(opts.seed ?? Math.random() * 1e6));
    const calm = opts.calm ?? 1;
    lab.setSpin(0.5 + 0.5 * calm);
    const shot = () => {
      const p = plan[k % plan.length];
      S.shape = shapes[Math.floor(k / plan.length) % shapes.length]; [S.view, S.ch, S.cut] = p; S.N = 72; k++;
      syncers.forEach(f => f()); $('res').value = S.N; $('resV').textContent = S.N; $('cut').value = S.cut; $('cutV').textContent = S.cut.toFixed(2);
      lab.setCut(S.cut); rebuild();
      saverTimer = setTimeout(shot, 9000);
    };
    shot();
    return { canvas: $('labCanvas'), warmupMs: 900 };
  },
  exit() { clearTimeout(saverTimer); lab.setSpin(0); document.documentElement.classList.remove('t2-saver'); },
};

header();
buildTables();
timeBars();
buildLab();
buildViewer();
drawScatter();
new ResizeObserver(drawScatter).observe($('scatter'));
