// ============================================================================
//  ZETA AND PRIMES  ·  compute.js  (the heavy job, in a worker when there is one)
// ----------------------------------------------------------------------------
//  makeCompute() gives { tables(n) -> Promise<{ primes, sch }>, worker, close() }.
//  With a Worker the sieve runs off the main thread (worker.js). If the worker
//  cannot start or fails, every pending request is settled by the same code run
//  inline, in a timeout, so no figure waits for ever. The sieve to 10^6 takes
//  about 10 ms in node, and the table runs in its own timeout, so each inline task stays short.
// ============================================================================
import { segSieve, schoenfeldTable } from './engine.js';

// two timeouts, one per step, so no single task holds the main thread for long
const inline = n => new Promise(res => setTimeout(() => { const primes = segSieve(n); setTimeout(() => res({ primes, sch: schoenfeldTable(primes) }), 0); }, 0));

export function makeCompute() {
  let worker = null, next = 1;
  const waiting = new Map();
  const settleInline = () => { for (const [id, w] of waiting) { waiting.delete(id); inline(w.n).then(w.res); } };
  try {
    if (typeof Worker !== 'undefined') {
      worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = e => { const m = e.data, w = waiting.get(m.id); if (w) { waiting.delete(m.id); w.res({ primes: m.primes, sch: m.sch }); } };
      worker.onerror = () => { worker = null; settleInline(); };
      worker.onmessageerror = worker.onerror;
    }
  } catch (e) { worker = null; }
  return {
    get worker() { return !!worker; },
    tables(n) {
      return new Promise(res => {
        if (!worker) { inline(n).then(res); return; }
        const id = next++; waiting.set(id, { res, n });
        try { worker.postMessage({ op: 'tables', id, n }); } catch (e) { worker = null; settleInline(); }
      });
    },
    close() { if (worker) worker.terminate(); worker = null; settleInline(); },
  };
}
