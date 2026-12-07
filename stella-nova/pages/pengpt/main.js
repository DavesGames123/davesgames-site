// ============================================================================
//  PENGPT PAGE WRITER  ·  main.js
// ----------------------------------------------------------------------------
//  Binds the controls, sends the text to the model worker, puts each word on
//  a sheet (layout.js) and draws the ink with a moving pen.
//
//  Three kinds of change, from the most to the least work:
//    write()     the text, the hand, neat/loose or the seed changed: the model
//                writes again. A word that is the same as before gets its ink
//                at once, so an edit at the end of the text does not replay
//                the page.
//    reflow()    the writing size, the sheet or the drift changed: the same
//                words go on new lines. The model does not run.
//    restyle()   the paper, the ink or the nib changed: CSS only.
//
//  grep -n targets
//    worker messages ...... "worker.onmessage"
//    one word on a sheet .. "function place"
//    pen animation ........ "function frame"
//    sheet and rules ...... "function sheetFor"
//    save and print ....... "function svgFile"
//    screensaver hold ..... "installSaver" (saver.js is the hook; `hold` and `held` stop the page run)
// ============================================================================
import { parse, geometry, Flow, strokesOf, pathD } from './layout.js';
import { TEXTS } from './texts.js';
import { installSaver } from './saver.js';

const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const INKS = [[26, 35, 126], [15, 76, 92], [27, 67, 50], [95, 15, 64], [107, 45, 15], [43, 42, 39]];
const SPEEDS = [0.25, 0.5, 1, 2.5, 6, 16, Infinity];      // pen points per millisecond
const NIB = 0.0135;

const el = { text: $('text'), preset: $('preset'), hand: $('hand'), desk: $('desk'), status: $('status') };
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });

let ready = false, fast = false, run = 0, seed = 0, busy = false, paused = false, timer = 0, last = 0, lastFollow = 0;
let parsed = { words: [], brk: [] }, geo = geometry(), flow = null;
let shown = [], before = [], queue = [], sheets = [], t0 = 0;
// The screensaver (saver.js) uses the same worker. While it runs, the page does not
// start a model run (write() is held); release() runs the page again if it was cut off.
let hold = false, held = false, writers = [];
installSaver({
  worker, ready: () => ready, writers: () => writers,
  hold() { hold = true; held = busy; if (busy) { busy = false; worker.postMessage({ cancel: true }); } },
  release() { hold = false; if (held) { held = false; write(); } },
});

// ── ink ────────────────────────────────────────────────────────────────────
// Each hand has an ink of its own: a hash of its name along six inks.
function handInk(name) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 9973;
  const t = h / 9973 * INKS.length, a = INKS[t | 0], b = INKS[((t | 0) + 1) % INKS.length];
  return 'rgb(' + a.map((u, i) => Math.round(u + (b[i] - u) * (t % 1))).join(',') + ')';
}
const inkNow = () => ($('ink').value === 'hand' ? handInk(el.hand.value) : $('ink').value);

function restyle() {
  const paper = $('paper').value;
  el.desk.classList.toggle('cream', paper === 'cream');
  el.desk.style.setProperty('--pen', inkNow());
  el.desk.style.setProperty('--nib', $('nib').value);
  for (const s of sheets) rules(s);
}

// ── sheets ─────────────────────────────────────────────────────────────────
function node(name, attrs, parent) {
  const e = document.createElementNS(NS, name);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return parent ? parent.appendChild(e) : e;
}

function rules(sheet) {
  const g = sheet.querySelector('.rules'), paper = $('paper').value, { W, H, top, line, lines, left } = geo;
  g.replaceChildren();
  if (paper === 'ruled' || paper === 'cream') {
    for (let k = 0; k < lines; k++) node('line', { x1: 0, x2: W, y1: top + k * line, y2: top + k * line }, g);
    node('line', { class: 'margin', x1: left - 0.18, x2: left - 0.18, y1: 0, y2: H }, g);
  } else if (paper === 'grid') {
    for (let y = top - 2 * line; y < H; y += line / 2) node('line', { x1: 0, x2: W, y1: y, y2: y }, g);
    for (let x = left % (line / 2); x < W; x += line / 2) node('line', { x1: x, x2: x, y1: 0, y2: H }, g);
  } else if (paper === 'dots') {
    for (let y = top - 2 * line; y < H; y += line / 2) for (let x = left % (line / 2); x < W; x += line / 2) node('circle', { cx: x.toFixed(3), cy: y.toFixed(3), r: 0.012 }, g);
  }
}

function sheetFor(page) {
  while (sheets.length <= page) {
    const n = sheets.length;
    const s = node('svg', { class: 'sheet', viewBox: `0 0 ${geo.W.toFixed(3)} ${geo.H.toFixed(3)}`, role: 'img', 'aria-label': 'Handwritten page ' + (n + 1) });
    node('g', { class: 'rules' }, s);
    node('g', { class: 'ink' }, s);
    const num = node('text', { class: 'num', x: geo.W / 2, y: geo.H - 0.22 }, s);
    num.textContent = String(n + 1);
    el.desk.appendChild(s);
    sheets.push(s);
    rules(s);
  }
  return sheets[page];
}

function clearDesk() {
  for (const s of sheets) s.remove();
  sheets = [];
  queue = [];
}

function newFlow() {
  geo = geometry({ lines: +$('lines').value, size: $('size').value });
  flow = new Flow(geo, { wander: +$('wander').value, seed: 7 });
}

// ── one word ───────────────────────────────────────────────────────────────
function place(i, points, instant) {
  const at = flow.place(points, parsed.brk[i] || 0);
  if (!at) return;
  const ink = sheetFor(at.page).querySelector('.ink');
  for (const stroke of strokesOf(points, at.dx, at.dy)) {
    const path = node('path', { d: instant ? pathD(stroke) : '' }, ink);
    if (!instant) queue.push({ path, stroke, n: 0 });
  }
}

function same(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function reflow() {
  if (!ready) return;
  clearDesk();
  newFlow();
  restyle();
  shown.forEach((p, i) => place(i, p, true));
  if (!sheets.length) sheetFor(0);
  if (!busy) report();
}

// ── pen animation ──────────────────────────────────────────────────────────
function frame(now) {
  const ms = Math.min(now - last, 100), speed = SPEEDS[+$('speed').value];
  last = now;
  let budget = paused || hold ? 0 : speed === Infinity ? Infinity : Math.max(1, Math.round(ms * speed));
  let tip = null;
  while (budget > 0 && queue.length) {
    const s = queue[0], take = Math.min(budget, s.stroke.length - s.n);
    s.n += take;
    budget -= take;
    s.path.setAttribute('d', pathD(s.stroke, s.n));
    tip = s.path;
    if (s.n === s.stroke.length) queue.shift();
  }
  if (tip && $('follow').checked && now - lastFollow > 450) {
    lastFollow = now;
    const r = tip.getBoundingClientRect(), vh = window.innerHeight;
    if (r.bottom > vh - 60 || r.top < 60) window.scrollBy({ top: r.top - vh * 0.45, behavior: 'smooth' });
  }
  if (!busy && !queue.length && penDown) { penDown = false; report(); }
  requestAnimationFrame(frame);
}
let penDown = false;

function flush() {
  for (const s of queue) s.path.setAttribute('d', pathD(s.stroke));
  queue = [];
}

// ── model runs ─────────────────────────────────────────────────────────────
function say(text, bad) {
  el.status.textContent = text;
  el.status.classList.toggle('bad', !!bad);
}

function report() {
  const words = shown.filter((p) => p && p.length).length, missed = shown.length - words, pages = sheets.length;
  const how = fast ? 'WebAssembly SIMD' : 'plain JavaScript';
  say(`${words} word${words === 1 ? '' : 's'} on ${pages} page${pages === 1 ? '' : 's'} in ${(tookMs / 1000).toFixed(1)} s, in the hand "${el.hand.value}". ${how}, on your device.` +
    (missed ? ` The model wrote no ink for ${missed} word${missed === 1 ? '' : 's'}.` : ''));
}
let tookMs = 0;

function setPause(on) {
  paused = on;
  worker.postMessage({ pause: on });
  $('pause').textContent = on ? 'Resume' : 'Pause';
}

function write() {
  if (!ready) return;
  if (hold) { held = true; return; }
  clearTimeout(timer);
  setPause(false);
  parsed = parse(el.text.value);
  before = shown;
  shown = [];
  clearDesk();
  newFlow();
  restyle();
  sheetFor(0);
  if (!parsed.words.length) { busy = false; worker.postMessage({ cancel: true }); say('Type some text, and the model writes it here.'); return; }
  busy = true;
  penDown = true;
  t0 = performance.now();
  say(`Writing ${parsed.words.length} words.`);
  $('pause').disabled = false;
  worker.postMessage({ write: { id: ++run, text: parsed.words.join(' '), writer: el.hand.value, temperature: +$('loose').value, seed } });
}

worker.onmessage = ({ data: m }) => {
  if (m.progress) {
    $('waitBar').style.width = Math.round(100 * m.progress.got / m.progress.total) + '%';
    return;
  }
  if (m.id >= 1e6) return;                       // a job of the screensaver
  if (m.ready) {
    ready = true;
    writers = m.ready.writers;
    fast = m.ready.fast;
    $('wait').hidden = true;
    el.hand.replaceChildren();
    for (const w of ['sam', ...m.ready.writers.filter((w) => w !== 'sam').sort()]) el.hand.add(new Option(w, w));
    for (const id of ['hand', 'another', 'rewrite', 'saveSvg', 'savePng', 'print']) $(id).disabled = false;
    return write();
  }
  if (m.error) {
    busy = false;
    $('wait').hidden = true;
    return say('The model could not run: ' + m.error, true);
  }
  if (m.id !== run) return;
  if (m.points) {
    const i = m.i, instant = same(before[i], m.points);
    shown[i] = m.points;
    place(i, m.points, instant);
    if (i % 8 === 0) say(`Writing word ${i + 1} of ${parsed.words.length}, page ${sheets.length}.`);
    return;
  }
  if (m.done) {
    busy = false;
    tookMs = m.ms;
    $('pause').disabled = true;
    if (!queue.length) report();
  }
};
worker.onerror = (e) => say('The model could not start: ' + (e.message || 'this browser cannot run it'), true);

// ── save and print ─────────────────────────────────────────────────────────
function svgFile(list) {
  const { W, H } = geo, gap = 0.3, paper = getComputedStyle(el.desk).getPropertyValue('--paper').trim() || '#fdfcf8';
  const cs = getComputedStyle(el.desk), rule = cs.getPropertyValue('--rule').trim(), margin = cs.getPropertyValue('--marginline').trim();
  const css = `.rules line{stroke:${rule};stroke-width:.008}.rules line.margin{stroke:${margin};stroke-width:.01}.rules circle{fill:${rule}}` +
    `.ink path{fill:none;stroke:${inkNow()};stroke-width:${(NIB * +$('nib').value).toFixed(4)};stroke-linecap:round;stroke-linejoin:round}.num{font:.13px sans-serif;fill:#9aa7b8;text-anchor:middle}`;
  const total = list.length * H + (list.length - 1) * gap;
  const body = list.map((s, k) => `<g transform="translate(0 ${(k * (H + gap)).toFixed(3)})"><rect width="${W.toFixed(3)}" height="${H.toFixed(3)}" fill="${paper}"/>${s.innerHTML}</g>`).join('');
  return `<svg xmlns="${NS}" viewBox="0 0 ${W.toFixed(3)} ${total.toFixed(3)}" width="${Math.round(W * 120)}" height="${Math.round(total * 120)}"><style>${css}</style>${body}</svg>`;
}

function download(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

async function savePng() {
  flush();
  for (let k = 0; k < sheets.length; k++) {
    const url = URL.createObjectURL(new Blob([svgFile([sheets[k]])], { type: 'image/svg+xml' }));
    try {
      const img = new Image();
      await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error('the browser could not draw the page')); img.src = url; });
      const c = document.createElement('canvas');
      c.width = 1654;                                   // A4 at 200 dpi
      c.height = Math.round(1654 * geo.H / geo.W);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
      if (blob) download(blob, `pengpt-page-${k + 1}.png`);
      await new Promise((ok) => setTimeout(ok, 350));
    } catch (e) { say('The PNG was not saved: ' + e.message, true); } finally { URL.revokeObjectURL(url); }
  }
}

// ── controls ───────────────────────────────────────────────────────────────
for (const t of TEXTS) el.preset.add(new Option(t.label, t.id));
el.preset.add(new Option('Your own text', ''));
el.text.value = TEXTS[0].text;
el.preset.addEventListener('change', () => {
  const t = TEXTS.find((x) => x.id === el.preset.value);
  if (t) { el.text.value = t.text; write(); } else el.text.focus();
});
el.text.addEventListener('input', () => {
  el.preset.value = '';
  clearTimeout(timer);
  timer = setTimeout(write, 600);
});
el.hand.addEventListener('change', write);
$('loose').addEventListener('change', write);
$('another').addEventListener('click', () => { el.hand.selectedIndex = Math.floor(Math.random() * el.hand.length); write(); });
$('rewrite').addEventListener('click', () => { seed++; write(); });
for (const id of ['lines', 'size', 'wander']) $(id).addEventListener('change', reflow);
for (const id of ['paper', 'ink']) $(id).addEventListener('change', restyle);
$('nib').addEventListener('input', restyle);
$('pause').addEventListener('click', () => setPause(!paused));
$('saveSvg').addEventListener('click', () => { flush(); download(new Blob([svgFile(sheets)], { type: 'image/svg+xml' }), 'pengpt-page.svg'); });
$('savePng').addEventListener('click', savePng);
$('print').addEventListener('click', () => { flush(); window.print(); });
if (window.matchMedia && window.matchMedia('(max-width:900px)').matches) $('follow').checked = false;

requestAnimationFrame(frame);
worker.postMessage({ load: true });
