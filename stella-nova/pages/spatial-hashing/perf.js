// ============================================================================
//  SPATIAL HASHING  ·  pages/spatial-hashing/perf.js — frame cost rules
// ----------------------------------------------------------------------------
//  No DOM and no three.js, so app.js and tests.mjs use the same rules:
//    sphereLOD(n, phone)    sphere segments of a ball by ball count
//    advance(acc, ...)      the fixed-step loop with a time budget
//
//  grep -n targets: "export function sphereLOD", "export function advance"
// ============================================================================

// [widthSegments, heightSegments]; triangles = 2 w (h - 1)
export function sphereLOD(n, phone) {
  if (phone) return n <= 1500 ? [10, 7] : [7, 5];
  return n <= 3000 ? [12, 9] : n <= 10000 ? [8, 6] : [7, 5];
}
export const sphereTris = ([w, h]) => 2 * w * (h - 1);

// Run whole steps of length H from the accumulator. At most two steps, and
// the second only when the first left time in the budget (ms). Time that
// does not fit is dropped, so a slow machine runs slower and never builds a
// backlog. Returns the accumulator for the next frame.
export function advance(acc, H, step, now, budget = 7) {
  const t0 = now();
  let n = 0;
  while (acc >= H && n < 2 && (n === 0 || now() - t0 < budget / 2)) { step(); acc -= H; n++; }
  return acc >= H ? 0 : acc;
}
