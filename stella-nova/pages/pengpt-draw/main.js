// ============================================================================
//  PENGPT SKETCHPAD  ·  main.js
// ----------------------------------------------------------------------------
//  Binds the controls, asks the model worker for four drawings of a prompt, and
//  draws the ink on four paper sheets as vector paths with a pen tip.
//
//  The model files are 75.7 MB, so nothing is fetched when the page opens. The
//  button #load sends {load: true} to the worker. The progress bar uses the
//  known sizes (core.js), not the content-length of the response. While the
//  files come in, the page stays usable: the prompt, "Surprise me", the sliders
//  and the seed all work, and #stopLoad stops the download. After a stop or a
//  failure, #load becomes a retry button; a file that arrived whole is kept by
//  the worker, so a retry fetches only what is missing.
//
//  A run is four drawings, one after another. The worker sends the whole
//  drawing so far each time (about every eight pen moves); the pen here walks
//  along it at its own pace (penBudget in core.js), so the ink shows as a pen
//  stroke and not as a flash. The sliders are read live by the model: moving
//  them while it draws changes the strokes still to come.
//
//  grep -n targets
//    load and progress .... "function startLoad"
//    worker messages ...... "worker.onmessage"
//    start a run .......... "function draw"
//    pen animation ........ "function frame"
//    save SVG and PNG ..... "function saveSvg"
//    screensaver hold ..... "installSaver" (saver.js is the hook)
// ============================================================================
import { TOTAL_BYTES, IDEAS, progressOf, loadLabel, strokesOf, countPoints, firstPoints, pathD, penBudget, svgFile, mb, INK, PAPER } from './core.js';
import { installSaver } from './saver.js';

const $ = (id) => document.getElementById(id);
const N = 4;                                  // drawings for one prompt (the upstream page draws four)
const el = { text: $('text'), status: $('status'), load: $('load'), desk: $('desk') };
const sheets = Array.from(el.desk.querySelectorAll('.sheet')).map((fig, k) => ({
  fig, k, ink: fig.querySelector('.ink'), tip: fig.querySelector('.tip'), cap: fig.querySelector('figcaption'),
  strokes: [], avail: 0, shown: 0, done: false, label: '',
}));
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });

let ready = false, fast = false, loading = false, run = 0, busy = false, paused = false, sel = 0, last = 0;
let hold = false, held = false;

installSaver({
  worker, ready: () => ready,
  hold() { hold = true; held = busy; if (busy) { busy = false; worker.postMessage({ cancel: true }); } },
  release() { hold = false; if (held) { held = false; say('The drawing was cut off by the screensaver. Press Draw to start again.'); } },
});

function say(text, bad) {
  el.status.textContent = text;
  el.status.classList.toggle('bad', !!bad);
}

// ── loading the model ──────────────────────────────────────────────────────
el.load.textContent = loadLabel();
$('loadHint').textContent = `The page has not downloaded the model. Press the button to fetch it (${mb(TOTAL_BYTES)} MB; your browser keeps it afterwards).`;

function setBar(got) {
  const p = progressOf(got);
  $('waitBar').style.width = p.percent + '%';
  $('waitText').textContent = `${p.text} (${p.percent}%)`;
  $('wait').querySelector('[role=progressbar]').setAttribute('aria-valuenow', String(p.percent));
}

function startLoad() {
  if (ready || loading) return;
  loading = true;
  el.load.disabled = true;
  el.load.textContent = 'Loading the model…';
  $('wait').hidden = false;
  setBar(0);
  say('Downloading the model. You can type a prompt while you wait.');
  worker.postMessage({ load: true });
}

function loadFailed(message, stopped) {
  loading = false;
  $('wait').hidden = true;
  el.load.disabled = false;
  el.load.textContent = (stopped ? 'Resume: load the drawing model' : 'Retry: load the drawing model') + ` (${Math.round(TOTAL_BYTES / 1e6)} MB)`;
  say(stopped ? 'The download was stopped. Press the button to try again.' : 'The model did not load: ' + message + '. Press the button to try again.', !stopped);
}

el.load.addEventListener('click', startLoad);
$('stopLoad').addEventListener('click', () => worker.postMessage({ abort: true }));

// ── a run ──────────────────────────────────────────────────────────────────
function resetSheets() {
  for (const s of sheets) {
    Object.assign(s, { strokes: [], avail: 0, shown: 0, done: false, label: '' });
    s.ink.replaceChildren();
    s.tip.hidden = true;
    s.cap.textContent = 'Drawing ' + (s.k + 1);
  }
  refreshSave();
}

function tune() { return { guidance: +$('literal').value, ink: +$('dense').value || null }; }

function seedValue() {
  const v = Math.floor(+$('seed').value);
  return Number.isFinite(v) && v >= 0 ? Math.min(v, 999999) : 1;
}

function draw() {
  const asked = el.text.value.trim().toLowerCase();
  if (!ready) {
    el.load.classList.add('attn');
    setTimeout(() => el.load.classList.remove('attn'), 1600);
    return say(loading ? 'The model is still downloading.' : 'Press "Load the drawing model" first.');
  }
  if (!asked) return say('Type what to draw, or press Surprise me.');
  if (hold) return;
  setPause(false);
  resetSheets();
  const seed = seedValue();
  sheets.forEach((s, k) => { s.label = `“${asked}” · seed ${seed}, drawing ${k + 1}`; s.cap.textContent = 'waiting…'; });
  $('seed').value = String(seed + 1);          // the next run is a new run; "New seed" picks a random one
  busy = true;
  $('pause').disabled = false;
  say(`Drawing “${asked}”, four times.`);
  worker.postMessage({ draw: { id: ++run, text: asked, n: N, seed, temperature: 0.6, ...tune() } });
}

worker.onmessage = ({ data: m }) => {
  if (m.progress) return setBar(m.progress.got);
  if (m.id >= 1e6) return;                       // a job of the screensaver
  if (m.ready) {
    ready = true; loading = false; fast = m.ready.fast;
    setBar(TOTAL_BYTES);
    $('loadCard').classList.add('done');
    $('drawBtn').disabled = false;
    say('The model is ready. Press Draw.');
    return draw();
  }
  if (m.error) {
    if (m.id === undefined || m.id === null || !ready) return loadFailed(m.error, m.stopped);
    busy = false;
    return say('The model could not draw: ' + m.error, true);
  }
  if (m.id !== run) return;
  if (m.points) {
    const s = sheets[m.k];
    s.strokes = strokesOf(m.points);
    s.avail = countPoints(s.strokes);
    s.cap.textContent = s.label;
    for (let j = 0; j < m.k; j++) sheets[j].done = true;
    return;
  }
  if (m.done) {
    busy = false;
    for (const s of sheets) s.done = true;
    $('pause').disabled = true;
    const how = fast ? 'WebAssembly SIMD' : 'plain JavaScript';
    say(`${N} drawings in ${(m.ms / 1000).toFixed(1)} s · ${how}, on your device.`);
    refreshSave();
  }
};
worker.onerror = (e) => { loadFailed(e.message || 'this browser cannot run the model'); };

// ── the pen ────────────────────────────────────────────────────────────────
function paint(s) {
  const cut = firstPoints(s.strokes, s.shown);
  s.ink.innerHTML = cut.map((st) => `<path d="${pathD(st)}"/>`).join('');
  const lastStroke = cut[cut.length - 1], tip = lastStroke && lastStroke[lastStroke.length - 1];
  s.tip.hidden = !tip || (s.shown >= s.avail && s.done);
  if (tip) s.tip.setAttribute('transform', `translate(${tip[0].toFixed(3)} ${tip[1].toFixed(3)})`);
}

function frame(now) {
  const ms = Math.min(now - last, 100);
  last = now;
  if (!paused && !hold) {
    const waiting = sheets.reduce((n, s) => n + s.avail - s.shown, 0);
    let budget = penBudget(ms, waiting);
    for (const s of sheets) {
      if (budget <= 0) break;
      const take = Math.min(budget, s.avail - s.shown);
      if (take > 0) { s.shown += take; budget -= take; paint(s); }
    }
    for (const s of sheets) if (s.done && s.shown >= s.avail && !s.tip.hidden) paint(s);
    refreshSave();
  }
  requestAnimationFrame(frame);
}

function refreshSave() {
  const any = sheets[sel] && sheets[sel].shown > 0;
  $('saveSvg').disabled = $('savePng').disabled = !any;
}

function setPause(on) {
  paused = on;
  worker.postMessage({ pause: on });
  $('pause').textContent = on ? 'Resume' : 'Pause';
}

// ── save ───────────────────────────────────────────────────────────────────
function download(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// The chosen sheet is saved as far as the model has drawn it: the ink that is
// waiting for the pen is included.
function saveSvg() {
  const s = sheets[sel];
  if (!s || !s.avail) return;
  download(new Blob([svgFile(s.strokes, { ink: INK, paper: PAPER })], { type: 'image/svg+xml' }), `pengpt-drawing-${sel + 1}.svg`);
}

async function savePng() {
  const s = sheets[sel];
  if (!s || !s.avail) return;
  const url = URL.createObjectURL(new Blob([svgFile(s.strokes, { ink: INK, paper: PAPER, px: 1600 })], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error('the browser could not draw the sheet')); img.src = url; });
    const c = document.createElement('canvas');
    c.width = c.height = 1600;
    c.getContext('2d').drawImage(img, 0, 0, 1600, 1600);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
    if (blob) download(blob, `pengpt-drawing-${sel + 1}.png`); else throw new Error('no PNG was made');
  } catch (e) { say('The PNG was not saved: ' + e.message, true); } finally { URL.revokeObjectURL(url); }
}

// ── controls ───────────────────────────────────────────────────────────────
function choose(k) {
  sel = k;
  for (const s of sheets) s.fig.setAttribute('aria-pressed', String(s.k === k));
  refreshSave();
}
for (const s of sheets) {
  s.fig.addEventListener('click', () => choose(s.k));
  s.fig.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(s.k); } });
}
$('drawBtn').addEventListener('click', draw);
el.text.addEventListener('keydown', (e) => { if (e.key === 'Enter') draw(); });
$('surprise').addEventListener('click', () => {
  const now = el.text.value.trim().toLowerCase(), pool = IDEAS.filter((t) => t !== now);
  el.text.value = pool[Math.floor(Math.random() * pool.length)];
  if (ready) draw(); else say(`Prompt: “${el.text.value}”. Load the model to draw it.`);
});
$('reseed').addEventListener('click', () => { $('seed').value = String(Math.floor(Math.random() * 1e6)); });
for (const id of ['literal', 'dense']) $(id).addEventListener('input', () => { if (busy) worker.postMessage({ tune: tune() }); });
$('pause').addEventListener('click', () => setPause(!paused));
$('clear').addEventListener('click', () => {
  if (busy) { busy = false; worker.postMessage({ cancel: true }); }
  setPause(false);
  $('pause').disabled = true;
  resetSheets();
  say(ready ? 'Cleared. Press Draw.' : 'Load the model, then press Draw.');
});
$('saveSvg').addEventListener('click', saveSvg);
$('savePng').addEventListener('click', savePng);

requestAnimationFrame(frame);
