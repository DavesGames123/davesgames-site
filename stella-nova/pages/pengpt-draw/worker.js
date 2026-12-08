// ============================================================================
//  PENGPT SKETCHPAD WORKER  ·  pages/pengpt-draw/worker.js — the drawing model,
//  off the main thread
// ----------------------------------------------------------------------------
//  A module worker. It loads the PenGPT sampler (vendor/pengpt@1f53c20e/pen.js,
//  Apache-2.0, a byte copy of the module script of the upstream web page) and
//  the two files of the draw side: sketch.npz (the drawing model, 49.8 MB) and
//  words.npz (the reader of typed words, 25.9 MB). Drawing is pen.draw(), with
//  the same arguments as the upstream page: temperature 0.6, no top-k, a
//  seeded rng, and a `live` object of {guidance, ink} that the loop reads on
//  each token (so a slider moved mid-drawing changes the strokes still to
//  come). The model code is not changed or re-written here.
//
//  Nothing is fetched until the page sends {load: true}.
//
//  pen.js installs an onmessage handler of its own when it runs in a worker.
//  The import runs first, so the handler below replaces that handler.
//
//  MESSAGES IN
//    {load: true}                 fetch both files and build the models. A
//                                 second {load: true} after a failure or a
//                                 stop fetches again; a file that arrived is
//                                 kept, so only the missing one is fetched.
//    {abort: true}                stop the download (answers {error, stopped})
//    {draw: {id, text, n, seed, temperature, guidance, ink}}
//                                 n drawings of text, one after another;
//                                 drawing k uses mulberry(seed * 4 + k)
//    {tune: {guidance, ink}}      change the strokes still to come
//    {pause: bool}                hold or release the draw loop
//    {cancel: true}               stop the current job
//
//  MESSAGES OUT
//    {progress: {got, total}}     bytes of both files; total is the sum of the
//                                 known sizes (VENDOR.md), never a header
//    {ready: {fast}}              models built
//    {id, k, points}              drawing k so far, Float32Array [x, y, down, ...]
//    {id, done: true, ms}
//    {error, stopped?}  or  {id, error}
//
//  grep -n targets
//    known byte sizes ..... core.js, "export const SIZES"
//    file fetch ........... "async function fetchFile"
//    model build .......... "function load"
//    draw loop ............ "async function draw"
// ============================================================================
import { Pen, Words, npz, accelerate, mulberry } from '../../vendor/pengpt@1f53c20e/pen.js';
import { SIZES, TOTAL_BYTES } from './core.js';

// The live site gzips data files: content-length is not the size of the file.
// SIZES (core.js) are the sizes in vendor/pengpt@1f53c20e/VENDOR.md.
const URLS = {
  sketch: new URL('../../vendor/pengpt@1f53c20e/sketch.npz', import.meta.url).href,
  words: new URL('../../vendor/pengpt@1f53c20e/words.npz', import.meta.url).href,
};

let model = null, loading = null, ctl = null, job = 0, paused = false, wake = () => {};
const have = {};                       // file bytes that arrived whole
const gotOf = { sketch: 0, words: 0 };
const live = { guidance: 2, ink: null };

function report() {
  const got = gotOf.sketch + gotOf.words;
  postMessage({ progress: { got, total: Math.max(TOTAL_BYTES, got) } });
}

async function fetchFile(name) {
  if (have[name]) { gotOf[name] = SIZES[name]; return have[name]; }
  gotOf[name] = 0;
  const r = await fetch(URLS[name], { signal: ctl.signal });
  if (!r.ok) throw new Error(name + '.npz is not available (' + r.status + ')');
  const chunks = [];
  for (const reader = r.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    gotOf[name] += value.length;
    report();
  }
  gotOf[name] = Math.max(gotOf[name], SIZES[name]);
  return (have[name] = await new Blob(chunks).arrayBuffer());
}

function load() {
  if (model) return model;
  if (!loading) {
    ctl = new AbortController();
    loading = (async () => {
      const [a, b] = await Promise.all([fetchFile('sketch'), fetchFile('words')]);
      let pen = new Pen(await npz(a)), words = new Words(await npz(b));
      const fast = await accelerate(pen).then(() => true, () => false);
      if (fast) await accelerate(words).catch(() => {});
      const said = new Map();
      pen.encoder = (text) => said.get(text) || said.set(text, words.encode(text)).get(text);
      return (model = { pen, words, fast });
    })();
    loading.then(() => { loading = null; }, () => { loading = null; });
  }
  return loading;
}

async function draw(m) {
  const id = ++job, { pen } = await load(), t0 = performance.now();
  Object.assign(live, { guidance: +m.guidance || 2, ink: +m.ink || null });
  for (let k = 0; k < (m.n || 1); k++) {
    const rng = mulberry(((m.seed >>> 0) * 4 + k) >>> 0);
    for await (const points of pen.draw(m.text, '', +m.temperature || 0.6, null, rng, null, null, null, live)) {
      if (paused) await new Promise((go) => { wake = go; });
      if (id !== job) return;
      postMessage({ id: m.id, k, points }, [points.buffer]);
    }
  }
  postMessage({ id: m.id, done: true, ms: performance.now() - t0 });
}

self.onmessage = async ({ data: m }) => {
  const id = (m.draw || {}).id;
  try {
    if ('pause' in m) { paused = !!m.pause; if (!paused) wake(); return; }
    if ('tune' in m) { Object.assign(live, { guidance: +m.tune.guidance || 2, ink: +m.tune.ink || null }); return; }
    if (m.cancel) { job++; paused = false; wake(); return; }
    if (m.abort) { if (ctl) ctl.abort(); return; }
    if (m.load) {
      const { fast } = await load();
      return postMessage({ ready: { fast } });
    }
    if (m.draw) return await draw(m.draw);
  } catch (e) {
    const stopped = !!(e && e.name === 'AbortError');
    postMessage({ id, error: stopped ? 'the download was stopped' : String((e && e.message) || e), stopped });
  }
};
