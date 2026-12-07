// ============================================================================
//  PENGPT WORKER  ·  pages/pengpt/worker.js — the handwriting model, off the
//  main thread
// ----------------------------------------------------------------------------
//  A module worker. It loads the PenGPT sampler (vendor/pengpt@1f53c20e/pen.js,
//  Apache-2.0, a byte copy of the module script of the upstream web page) and
//  the handwriting weights (hand.npz, 5.8 MB), and writes text as pen points.
//  The showcase page (pages/pengpt) and the research page
//  (pages/pengpt-explained) use this one file.
//
//  pen.js installs an onmessage handler of its own when it runs in a worker.
//  The import runs first, so the handler below replaces that handler.
//
//  MESSAGES IN
//    {load: true}                 fetch the weights and build the model
//    {pause: bool}                hold or release the write loop
//    {cancel: true}               stop the current job
//    {write: {id, text, writer, temperature, seed}}
//                                 write text; one message per word
//    {tokens: {id, text, writer, temperature, seed}}
//                                 the stroke tokens of text (not decoded)
//  writer is a hand name, or {a, b, t}: a blend of two hands, t from 0 to 1.
//
//  MESSAGES OUT
//    {progress: {got, total}}     weight download
//    {ready: {writers, merges, grid, meta, fast}}
//    {id, i, points}              word i as Float32Array [x, y, down, ...]
//    {id, done: true, ms, words}
//    {id, tokens: [[...], ...], ink: [points, ...], special: {PAD, END, WORD, BOS}}
//                                 ink is the decoded curve of each word
//    {id, error}  or  {error}
//
//  grep -n targets
//    weight fetch ......... "async function weights"
//    model build .......... "function load"
//    hand blend ........... "function style"
//    write loop ........... "async function write"
// ============================================================================
import { Pen, npz, accelerate, mulberry } from '../../vendor/pengpt@1f53c20e/pen.js';

const WEIGHTS = new URL('../../vendor/pengpt@1f53c20e/hand.npz', import.meta.url).href;
const WEIGHTS_BYTES = 5800624;      // the live site gzips: content-length is not the size

let model = null, job = 0, paused = false, wake = () => {};

async function weights() {
  const r = await fetch(WEIGHTS);
  if (!r.ok) throw new Error('the model weights are not available (' + r.status + ')');
  const chunks = [];
  let got = 0;
  for (const reader = r.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    postMessage({ progress: { got, total: Math.max(WEIGHTS_BYTES, got) } });
  }
  return new Blob(chunks).arrayBuffer();
}

function load() {
  if (!model) {
    model = (async () => {
      const z = await npz(await weights());
      const merges = Int32Array.from(z.merges.data);
      const meta = JSON.parse(z.meta.data[0]);
      let pen = new Pen(z);
      pen = await accelerate(pen).catch(() => pen);
      return { pen, merges, meta, fast: !pen.w['tok_emb.weight'].q };
    })();
    model.catch(() => { model = null; });
  }
  return model;
}

// A hand name gives the learned vector of that writer. A blend mixes two.
function style(pen, writer) {
  if (!writer || typeof writer === 'string') return writer || '';
  const a = pen.style(writer.a), b = pen.style(writer.b), t = +writer.t || 0;
  return a.map((u, i) => u + (b[i] - u) * t);
}

async function write(m) {
  const id = ++job, { pen } = await load();
  const t0 = performance.now();
  let i = 0;
  for await (const points of pen.write(m.text, style(pen, m.writer), +m.temperature || 0, null, m.seed | 0)) {
    if (paused) await new Promise((go) => { wake = go; });
    if (id !== job) return;
    postMessage({ id: m.id, i: i++, points }, [points.buffer]);
  }
  postMessage({ id: m.id, done: true, ms: performance.now() - t0, words: i });
}

self.onmessage = async ({ data: m }) => {
  const id = (m.write || m.tokens || {}).id;
  try {
    if ('pause' in m) { paused = !!m.pause; if (!paused) wake(); return; }
    if (m.cancel) { job++; paused = false; wake(); return; }
    if (m.load) {
      const { pen, merges, meta, fast } = await load();
      return postMessage({ ready: { writers: pen.writers.slice(1), merges, grid: pen.grid, meta, fast } });
    }
    if (m.write) return await write(m.write);
    if (m.tokens) {
      const { pen } = await load(), q = m.tokens;
      const tokens = pen.tokens(q.text, style(pen, q.writer), [], +q.temperature || 0, null, mulberry(q.seed | 0));
      return postMessage({ id: q.id, tokens, ink: tokens.map((t) => pen.decode(t)), special: { PAD: pen.PAD, END: pen.END, WORD: pen.WORD, BOS: pen.BOS } });
    }
  } catch (e) {
    postMessage({ id, error: String((e && e.message) || e) });
  }
};
