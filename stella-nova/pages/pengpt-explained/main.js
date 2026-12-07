// ============================================================================
//  HOW PENGPT WRITES  ·  main.js — the live figures
// ----------------------------------------------------------------------------
//  One model worker (../pengpt/worker.js) serves all figures. The worker does
//  one job at a time, so ask() puts the requests in a queue.
//
//  grep -n targets
//    worker queue ......... "function ask"
//    one line of ink ...... "function inkLine"
//    token figure ......... "function drawTokens"
//    vocabulary figure .... "function drawVocab"
//    hands, blend, temp ... "function rowsFigure"
//    ablation bars ........ "function ablations"
//    screensaver hook ..... "installSaver" (saver.js)
// ============================================================================
import { walk, merge, expand, tables, trace, special, DOWN, UP } from './tokens.js';
import { ABLATIONS } from './data.js';
import { strokesOf, pathD, bounds, SPACE } from '../pengpt/layout.js';
import { installSaver } from './saver.js';

const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const INKS = [[26, 35, 126], [15, 76, 92], [27, 67, 50], [95, 15, 64], [107, 45, 15], [43, 42, 39]];
const TOKEN_COLOURS = ['#1a4fd6', '#d1495b', '#1b8a5a', '#b86e00', '#7b3fc4', '#0e7c86'];
const worker = new Worker(new URL('../pengpt/worker.js', import.meta.url), { type: 'module' });

let M = null;           // {writers, merges, grid, T, special} after the model is ready

// ── worker queue ───────────────────────────────────────────────────────────
let chain = Promise.resolve(), nextId = 1;
const open = new Map();
function ask(kind, req) {
  const id = nextId++;
  const p = chain.then(() => new Promise((res, rej) => { open.set(id, { res, rej, words: [] }); worker.postMessage({ [kind]: { ...req, id } }); }));
  chain = p.catch(() => {});
  return p;
}
const ready = new Promise((res, rej) => {
  worker.onmessage = ({ data: m }) => {
    if (m.progress) return;
    if (m.ready) return res(m.ready);
    const job = open.get(m.id);
    if (m.error && !job) return rej(new Error(m.error));
    if (!job) return;
    if (m.points) return void (job.words[m.i] = m.points);
    open.delete(m.id);
    if (m.error) job.rej(new Error(m.error)); else job.res(m.tokens ? m : job.words);
  };
  worker.onerror = (e) => rej(new Error(e.message || 'this browser cannot run the model'));
});

// The screensaver (saver.js) draws the figures again on its own canvas and asks this queue.
installSaver({ ask, model: () => M });

// ── one line of ink in an SVG ──────────────────────────────────────────────
function handInk(name) {
  let h = 0;
  for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 9973;
  const t = h / 9973 * INKS.length, a = INKS[t | 0], b = INKS[((t | 0) + 1) % INKS.length];
  return 'rgb(' + a.map((u, i) => Math.round(u + (b[i] - u) * (t % 1))).join(',') + ')';
}

function inkLine(svg, words, colour) {
  let x = 0.15, d = '';
  for (const p of words) {
    if (!p || !p.length) continue;
    const { lo, hi } = bounds(p);
    for (const s of strokesOf(p, x - lo, 0)) d += pathD(s) + ' ';
    x += hi - lo + SPACE;
  }
  svg.setAttribute('viewBox', `0 -0.42 ${Math.max(x, 2).toFixed(2)} 0.74`);
  svg.innerHTML = `<path d="${d}" stroke="${colour}"/>`;
}

function rowsFigure(host, rows, text, gen) {
  host.replaceChildren();
  for (const r of rows) {
    const line = host.appendChild(Object.assign(document.createElement('div'), { className: 'rowline' }));
    line.appendChild(document.createElement('span')).textContent = r.label;
    const svg = line.appendChild(document.createElementNS(NS, 'svg'));
    svg.setAttribute('viewBox', '0 -0.42 4 0.74');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `"${text}" in handwriting, ${r.label}`);
    ask('write', { text, writer: r.writer, temperature: r.temperature, seed: r.seed || 0 })
      .then((words) => { if (gen()) inkLine(svg, words, r.ink); }).catch(() => {});
  }
}

// ── figure: a word as tokens ───────────────────────────────────────────────
const tok = { base: [[]], ink: [], shifts: [], drawMode: false, strokes: [], timer: 0 };

function fit(canvas, h) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth || 600;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  canvas.style.height = h + 'px';
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}

// The token records of each word, placed side by side, for the merge count.
function tokenRecords() {
  const n = +$('tokMerges').value, words = tok.base.map((b) => trace(merge(b, M.merges, n), M.T));
  let shift = 0;
  const recs = [];
  tok.shifts = [];
  for (const w of words) {
    let lo = Infinity, hi = -Infinity;
    for (const r of w) for (const s of r.segs) for (const [x] of s) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
    if (lo === Infinity) { lo = 0; hi = 0; }
    for (const r of w) recs.push({ ...r, dx: shift - lo });
    tok.shifts.push(shift - lo);
    shift += hi - lo + 8;
  }
  return recs;
}

function drawTokens() {
  const { g, w, h } = fit($('tokFig'), 260);
  if (!M) return;
  if (tok.drawMode && !tok.base[0].length) {
    g.fillStyle = '#8a97a8'; g.font = '15px system-ui,sans-serif'; g.textAlign = 'center';
    g.fillText('Write a word here with the mouse or a finger.', w / 2, h / 2);
    for (const s of tok.strokes) { g.strokeStyle = '#1a237e'; g.lineWidth = 2; g.beginPath(); s.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
    $('tokRead').textContent = '';
    return;
  }
  const recs = tokenRecords(), step = Math.min(+$('tokStep').value, recs.length);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const r of recs) for (const s of r.segs.concat(r.air ? [r.air] : [])) for (const [x, y] of s) { x0 = Math.min(x0, x + r.dx); x1 = Math.max(x1, x + r.dx); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x0 === Infinity) { $('tokRead').textContent = 'The model wrote no ink for this word.'; return; }
  const cell = Math.min((w - 30) / (x1 - x0 + 2), (h - 30) / (y1 - y0 + 2), 22);
  const ox = (w - (x1 - x0) * cell) / 2 - x0 * cell, oy = (h - (y1 - y0) * cell) / 2 - y0 * cell;
  if (cell >= 5) {
    g.strokeStyle = '#e4e9f0'; g.lineWidth = 1; g.beginPath();
    for (let x = Math.floor(-ox / cell); x * cell + ox < w; x++) { g.moveTo(x * cell + ox + 0.5, 0); g.lineTo(x * cell + ox + 0.5, h); }
    for (let y = Math.floor(-oy / cell); y * cell + oy < h; y++) { g.moveTo(0, y * cell + oy + 0.5); g.lineTo(w, y * cell + oy + 0.5); }
    g.stroke();
  }
  g.lineCap = 'round'; g.lineJoin = 'round';
  const line = (s, dx) => { g.beginPath(); s.forEach(([x, y], i) => { const X = (x + dx) * cell + ox, Y = y * cell + oy; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }); g.stroke(); };
  // The smooth ink that the walk stands for, under the tokens.
  g.strokeStyle = '#d3dae4'; g.lineWidth = Math.max(4, cell * 0.9);
  tok.ink.forEach((word, k) => { for (const s of word) if (s.length > 1) line(s, tok.shifts[k] || 0); });
  recs.forEach((r, i) => {
    if (i >= step) return;
    const now = i === step - 1 && step < recs.length;
    if (r.air) { g.setLineDash([3, 4]); g.strokeStyle = '#a9b4c2'; g.lineWidth = 1; line(r.air, r.dx); g.setLineDash([]); }
    g.strokeStyle = TOKEN_COLOURS[i % TOKEN_COLOURS.length]; g.lineWidth = now ? 4.5 : Math.max(1.6, Math.min(3, cell * 0.28));
    for (const s of r.segs) { if (s.length === 1) { g.fillStyle = g.strokeStyle; g.beginPath(); g.arc((s[0][0] + r.dx) * cell + ox, s[0][1] * cell + oy, g.lineWidth * 0.6, 0, 7); g.fill(); } else line(s, r.dx); }
    if (cell >= 4 && r.segs.length) { const [x, y] = r.segs[0][0]; g.fillStyle = g.strokeStyle; g.beginPath(); g.arc((x + r.dx) * cell + ox, y * cell + oy, Math.min(3, cell * 0.3), 0, 7); g.fill(); }
  });
  const moves = tok.base.reduce((n, b) => n + b.length, 0), cur = recs[step - 1];
  $('tokRead').textContent = `${moves} base symbols become ${recs.length} tokens with ${$('tokMerges').value} merges (${(moves / Math.max(recs.length, 1)).toFixed(1)} symbols a token).` +
    (cur && step < recs.length ? ` Token ${step} of ${recs.length}: id ${cur.t}, ${M.T.base[cur.t].length} base symbol${M.T.base[cur.t].length === 1 ? '' : 's'}.` : '');
}

function setTokens(base, ink = []) {
  tok.base = base.length ? base : [[]];
  tok.ink = ink;
  syncSteps(true);
}

function syncSteps(toEnd) {
  const n = tokenRecords().length, s = $('tokStep');
  s.max = n;
  if (toEnd || +s.value > n) s.value = n;
  drawTokens();
}

async function writeWord() {
  const text = $('tokText').value.trim() || 'hello';
  setDraw(false);
  try {
    const m = await ask('tokens', { text, writer: 'sam', temperature: 0, seed: 0 });
    setTokens(m.tokens.map((w) => expand(w, M.merges)), m.ink.map((p) => strokesOf(p).map((s) => s.map(([x, y]) => [x / M.grid, y / M.grid]))));
  } catch (e) { $('tokRead').textContent = 'The model could not write this word: ' + e.message; }
}

function setDraw(on) {
  tok.drawMode = on;
  $('tokDraw').setAttribute('aria-pressed', String(on));
  $('tokFig').classList.toggle('drawing', on);
  if (on) { tok.strokes = []; tok.base = [[]]; tok.ink = []; drawTokens(); }
}

function drawInput() {
  const c = $('tokFig');
  let cur = null;
  const at = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  c.addEventListener('pointerdown', (e) => {
    if (!tok.drawMode) return;
    e.preventDefault();
    if (tok.base[0].length) { tok.strokes = []; tok.base = [[]]; tok.ink = []; }
    c.setPointerCapture(e.pointerId);
    tok.strokes.push(cur = [at(e)]);
    clearTimeout(tok.timer);
    drawTokens();
  });
  c.addEventListener('pointermove', (e) => { if (cur) { cur.push(at(e)); drawTokens(); } });
  const end = () => {
    if (!cur) return;
    cur = null;
    clearTimeout(tok.timer);
    // The box is 1.3 model units tall, so a letter of normal size is about 25 px.
    tok.timer = setTimeout(() => { const k = 1.3 / 260; const own = tok.strokes.map((s) => s.map(([x, y]) => [x * k, y * k])); setTokens([walk(own, M.grid)], [own.map((s) => s.map(([x, y]) => [x / M.grid, y / M.grid]))]); }, 900);
  };
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
}

function play() {
  const s = $('tokStep');
  if (tok.playing) { clearInterval(tok.playing); tok.playing = 0; $('tokPlay').textContent = 'Play'; return; }
  if (+s.value >= +s.max) s.value = 0;
  $('tokPlay').textContent = 'Stop';
  tok.playing = setInterval(() => {
    s.value = +s.value + 1;
    drawTokens();
    if (+s.value >= +s.max) play();
  }, 90);
}

// ── figure: the vocabulary ─────────────────────────────────────────────────
const TILE = 36;
function drawVocab(hot = -1) {
  const c = $('vocabFig'), n = M.merges.length / 3, cols = Math.max(6, Math.floor((c.clientWidth || 600) / TILE)), rows = Math.ceil(n / cols);
  const { g } = fit(c, rows * TILE);
  for (let k = 0; k < n; k++) {
    const t = 10 + k, r = trace([t], M.T, { x: 0, y: 0, down: true })[0], cx = (k % cols) * TILE, cy = Math.floor(k / cols) * TILE;
    let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
    const all = r.segs.concat(r.air ? [r.air] : []);
    for (const s of all) for (const [x, y] of s) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const sc = Math.min(5, (TILE - 10) / Math.max(x1 - x0, y1 - y0, 1)), ox = cx + TILE / 2 - (x0 + x1) / 2 * sc, oy = cy + TILE / 2 - (y0 + y1) / 2 * sc;
    if (k === hot) { g.fillStyle = '#1c3a63'; g.fillRect(cx + 1, cy + 1, TILE - 2, TILE - 2); }
    g.lineCap = 'round'; g.lineJoin = 'round';
    if (r.air) { g.strokeStyle = '#4a5870'; g.lineWidth = 1; g.setLineDash([2, 3]); g.beginPath(); r.air.forEach(([x, y], i) => (i ? g.lineTo(x * sc + ox, y * sc + oy) : g.moveTo(x * sc + ox, y * sc + oy))); g.stroke(); g.setLineDash([]); }
    g.strokeStyle = '#cfe0f5'; g.lineWidth = 1.6;
    for (const s of r.segs) { g.beginPath(); s.forEach(([x, y], i) => (i ? g.lineTo(x * sc + ox, y * sc + oy) : g.moveTo(x * sc + ox, y * sc + oy))); if (s.length === 1) g.lineTo(s[0][0] * sc + ox + 0.1, s[0][1] * sc + oy); g.stroke(); }
    if (r.dot) { g.fillStyle = '#ff7a6b'; g.beginPath(); g.arc(r.dot[0] * sc + ox, r.dot[1] * sc + oy, 2, 0, 7); g.fill(); }
  }
  return cols;
}

function vocabInput() {
  const c = $('vocabFig');
  const pick = (e) => {
    const r = c.getBoundingClientRect(), cols = Math.max(6, Math.floor(r.width / TILE));
    const k = Math.floor((e.clientY - r.top) / TILE) * cols + Math.floor((e.clientX - r.left) / TILE);
    if (k < 0 || k >= M.merges.length / 3 || (e.clientX - r.left) >= cols * TILE) return;
    drawVocab(k);
    const a = M.merges[3 * k], b = M.merges[3 * k + 1], base = M.T.base[10 + k], name = (t) => (t < 8 ? 'step ' + 'E SE S SW W NW N NE'.split(' ')[t] : t === DOWN ? 'pen down' : t === UP ? 'pen up' : 'token ' + t);
    $('vocabRead').textContent = `Token ${10 + k} (merge ${k + 1} of 512) = ${name(a)} + ${name(b)}. It stands for ${base.length} base symbols: ${base.filter((t) => t < 8).length} steps` +
      (base.includes(DOWN) ? ', a pen down' : '') + (base.includes(UP) ? ', a pen up' : '') + '.';
  };
  c.addEventListener('pointermove', pick);
  c.addEventListener('pointerdown', pick);
}

// ── figures: hands, blend, temperature ─────────────────────────────────────
let handsGen = 0, blendGen = 0;
function hands(shuffle) {
  const text = $('handsText').value.trim() || 'a quick brown fox', gen = ++handsGen, pool = M.writers.filter((w) => w !== 'sam');
  if (shuffle || !hands.set) hands.set = ['sam', ...Array.from({ length: 5 }, () => pool[Math.floor(Math.random() * pool.length)])];
  if (shuffle) hands.set[0] = pool[Math.floor(Math.random() * pool.length)];
  rowsFigure($('handsFig'), hands.set.map((w) => ({ label: w, writer: w, temperature: 0.2, ink: handInk(w) })), text, () => gen === handsGen);
}

function blend() {
  const a = $('blendA').value, b = $('blendB').value, gen = ++blendGen;
  rowsFigure($('blendFig'), [0, 0.25, 0.5, 0.75, 1].map((t) => ({ label: t === 0 ? a : t === 1 ? b : Math.round(t * 100) + '%', writer: { a, b, t }, temperature: 0, ink: '#1a237e' })),
    'a quick brown fox', () => gen === blendGen);
}

function temperatures() {
  rowsFigure($('tempFig'), [0, 0.2, 0.4, 0.7, 1].map((t) => ({ label: 'T = ' + t.toFixed(1), writer: 'sam', temperature: t, seed: 3, ink: '#1a237e' })), 'a quick brown fox', () => true);
}

// ── figure: ablation bars ──────────────────────────────────────────────────
function ablations() {
  const host = $('ablFig'), span = 0.075, add = (cls, text) => { const e = host.appendChild(document.createElement('div')); e.className = cls; e.textContent = text; return e; };
  add('h', 'Change to the recipe'); add('h', 'Score against the base'); add('h num', 'Score'); add('h num leg', 'Legible');
  let group = '';
  for (const r of ABLATIONS) {
    if (!r.base && r.group !== group) add('g', group = r.group);
    add(r.base ? 'base' : '', r.name);
    const bar = add('bar', ''), fill = bar.appendChild(document.createElement('i')), frac = Math.min(Math.abs(r.delta) / span, 1) * 80;
    fill.style.cssText = r.delta >= 0 ? `left:20%;width:${frac}%;background:var(--bad)` : `right:80%;width:${Math.min(frac, 20)}%;background:var(--good)`;
    bar.title = (r.delta > 0 ? '+' : '') + r.delta.toFixed(3) + ' nats per pen move';
    add('num', r.score.toFixed(3)); add('num leg', r.legible + '%');
  }
}

// ── start ──────────────────────────────────────────────────────────────────
ablations();
drawInput();
$('tokDraw').addEventListener('click', () => (tok.drawMode ? writeWord() : setDraw(true)));
$('tokPlay').addEventListener('click', play);
$('tokStep').addEventListener('input', drawTokens);
$('tokMerges').addEventListener('input', () => syncSteps(true));
$('tokWrite').addEventListener('click', writeWord);
$('tokText').addEventListener('keydown', (e) => { if (e.key === 'Enter') writeWord(); });
window.addEventListener('resize', () => { if (M) { drawTokens(); drawVocab(); } });

worker.postMessage({ load: true });
ready.then((r) => {
  M = { writers: r.writers, merges: r.merges, grid: r.grid, T: tables(r.merges), special: special(r.merges) };
  $('wait').hidden = true;
  ask('write', { text: 'A small transformer that holds a pen.', writer: 'sam', temperature: 0.2, seed: 0 }).then((w) => inkLine($('heroFig'), w, '#1a237e')).catch(() => {});
  writeWord();
  drawVocab();
  vocabInput();
  const sorted = ['sam', ...r.writers.filter((w) => w !== 'sam').sort()];
  for (const id of ['blendA', 'blendB']) { for (const w of sorted) $(id).add(new Option(w, w)); $(id).disabled = false; $(id).addEventListener('change', blend); }
  $('blendB').selectedIndex = 1 + Math.floor(Math.random() * (sorted.length - 1));
  for (const id of ['tokWrite', 'handsShuffle']) $(id).disabled = false;
  $('handsShuffle').addEventListener('click', () => hands(true));
  $('handsText').addEventListener('change', () => hands(false));
  hands(false);
  blend();
  temperatures();
}).catch((e) => { const w = $('wait'); w.hidden = false; w.classList.add('bad'); w.textContent = 'The figures could not load the model: ' + e.message; });
