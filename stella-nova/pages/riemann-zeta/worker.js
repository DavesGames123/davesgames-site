// ============================================================================
//  RIEMANN ZETA  ·  worker.js  (module worker, runs engine.js off the main thread)
// ----------------------------------------------------------------------------
//  One message is one job: { id, op, ... }. A newer job of the same op
//  replaces an older one: the loop yields to the event loop after every
//  band of rows, reads the new message, and stops the old job.
//    tile   { id, cx, cy, scale, w, h, grid }   passes at stride 4, 2, 1.
//           Replies { id, stride, y0, y1, w, h, data } for each band,
//           then { id, done: true }. data is an RGBA buffer, transferred.
//    zeros  { id, count }   replies { id, zeros: [t...] }
// ============================================================================
import { renderRows, zeros } from './engine.js';

let tileId = 0;
const tick = () => new Promise(r => setTimeout(r, 0));

async function tile(m) {
  tileId = m.id;
  for (const stride of [4, 2, 1]) {
    const w = Math.ceil(m.w / stride), h = Math.ceil(m.h / stride);
    const rows = Math.max(2, Math.round(24 / stride));
    for (const band of renderRows({ cx: m.cx, cy: m.cy, scale: m.scale, w, h, stride, rows, grid: m.grid })) {
      if (tileId !== m.id) return;
      self.postMessage({ id: m.id, stride, y0: band.y0, y1: band.y1, w, h, data: band.data.buffer }, [band.data.buffer]);
      await tick();
      if (tileId !== m.id) return;
    }
  }
  self.postMessage({ id: m.id, done: true });
}

self.onmessage = e => {
  const m = e.data;
  if (m.op === 'tile') tile(m);
  else if (m.op === 'zeros') self.postMessage({ id: m.id, zeros: zeros(m.count) });
};
