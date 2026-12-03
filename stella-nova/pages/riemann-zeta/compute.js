// ============================================================================
//  RIEMANN ZETA  ·  compute.js  (the heavy jobs, in a worker when there is one)
// ----------------------------------------------------------------------------
//  makeCompute() gives { zeros(count) -> Promise<number[]>, tile(p, onBand,
//  onDone) -> cancel(), close() }. With a Worker the numerics run off the main
//  thread (worker.js). Without one (an old browser, a test) the same
//  generator runs on the main thread in slices of about 10 ms.
//    tile(p): p = { cx, cy, scale, w, h, grid }. onBand({ stride, y0, y1, w, h, data }).
// ============================================================================
import * as E from './engine.js';

export function makeCompute() {
  let worker = null, next = 1;
  const waiting = new Map();
  let tileCb = null, tileId = 0, lastTile = null;
  const zeroCounts = new Map();
  try {
    if (typeof Worker !== 'undefined') {
      worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = e => {
        const m = e.data;
        if (m.zeros && waiting.has(m.id)) { waiting.get(m.id)(m.zeros); waiting.delete(m.id); }
        else if (m.id === tileId && tileCb) { if (m.done) { const f = tileCb.done; tileCb = null; f && f(); } else tileCb.band({ stride: m.stride, y0: m.y0, y1: m.y1, w: m.w, h: m.h, data: new Uint8ClampedArray(m.data) }); }
      };
      worker.onerror = () => {
        worker = null;
        for (const [id, res] of waiting) { waiting.delete(id); res(E.zeros(zeroCounts.get(id) || 200)); }
        if (tileCb) { const cb = tileCb; tileCb = null; lastTile && inlineTile(lastTile, cb.band, cb.done); }
      };
    }
  } catch (e) { worker = null; }

  let inlineJob = 0;
  function inlineTile(p, band, done) {
    const job = ++inlineJob, strides = [4, 2, 1];
    let si = 0, gen = null, w = 0, h = 0;
    const step = () => {
      if (job !== inlineJob) return;
      const t0 = Date.now();
      while (Date.now() - t0 < 10) {
        if (!gen) {
          if (si >= strides.length) { done && done(); return; }
          const stride = strides[si++]; w = Math.ceil(p.w / stride); h = Math.ceil(p.h / stride);
          gen = E.renderRows({ cx: p.cx, cy: p.cy, scale: p.scale, w, h, stride, rows: 2, grid: p.grid }); gen.stride = stride;
        }
        const r = gen.next();
        if (r.done) { gen = null; continue; }
        band({ stride: gen.stride, y0: r.value.y0, y1: r.value.y1, w, h, data: r.value.data });
      }
      setTimeout(step, 0);
    };
    setTimeout(step, 0);
    return () => { inlineJob++; };
  }

  return {
    get worker() { return !!worker; },
    zeros(count) {
      if (!worker) return new Promise(res => setTimeout(() => res(E.zeros(count)), 0));
      return new Promise(res => { const id = next++; waiting.set(id, res); zeroCounts.set(id, count); worker.postMessage({ op: 'zeros', id, count }); });
    },
    tile(p, band, done) {
      if (!worker) return inlineTile(p, band, done);
      tileId = next++; tileCb = { band, done }; lastTile = p;
      worker.postMessage({ op: 'tile', id: tileId, cx: p.cx, cy: p.cy, scale: p.scale, w: p.w, h: p.h, grid: !!p.grid });
      const mine = tileId;
      return () => { if (tileId === mine) { tileCb = null; } };
    },
    close() { if (worker) worker.terminate(); worker = null; },
  };
}
