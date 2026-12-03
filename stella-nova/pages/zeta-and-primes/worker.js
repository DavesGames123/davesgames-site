// ============================================================================
//  ZETA AND PRIMES  ·  worker.js  (module worker)
//  One message { id, op: 'tables', n } -> { id, primes, sch }:
//  the primes up to n (segmented sieve) and the π(x) − li(x) table of the last figure.
// ============================================================================
import { segSieve, schoenfeldTable } from './engine.js';

self.onmessage = e => {
  const m = e.data;
  if (m.op !== 'tables') return;
  const primes = segSieve(m.n), sch = schoenfeldTable(primes);
  self.postMessage({ id: m.id, primes, sch }, [primes.buffer]);
};
