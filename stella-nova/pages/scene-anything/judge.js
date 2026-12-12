// ============================================================================
//  SceneAnything  ·  judge.js — blind acceptance, simulated
// ----------------------------------------------------------------------------
//  Our model of the acceptance rule of Sec. 3.6 and supplement S2, not the
//  authors' code. A judge sees the footage frame and two renders, left and
//  right, and says left, right or tie. Its hidden score is
//      u = delta * s + beta + noise,   noise ~ N(0, 1)
//  where s = +1 when the candidate is on the left, delta is how much better
//  the candidate really is, and beta is a pull toward the left slot (the
//  position bias). |u| < TIE gives a tie.
//
//  Two procedures judge the same N pairs:
//    blind   each pair in both display orders; a pair counts only when the
//            same render wins both; plus identical-image controls; accept
//            when the two-sided sign test gives p < 0.05 for the candidate
//            and the controls show no significant side
//    naive   each pair once, candidate always on the right; ties dropped;
//            the same sign test
//  The early stop of S2 (batches of four) is not simulated: every pair is
//  judged.
//
//  grep -n: "function signTest"  "function verdict"  "function runBlind"
//           "function runNaive"  "function acceptCurve"
// ============================================================================
import { rng } from './world.js';

export const TIE = 0.35;

// two-sided exact sign test, p = 0.5
export function signTest(wins, losses) {
  const n = wins + losses;
  if (!n) return 1;
  const k = Math.min(wins, losses);
  let s = 0, c = 1;               // c = C(n, i)
  for (let i = 0; i <= k; i++) { s += c; c = c * (n - i) / (i + 1); }
  return Math.min(1, 2 * s / Math.pow(2, n));
}

function gauss(R) { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); }
// one sheet: 'L', 'R' or 'T'
export function verdict(R, delta, beta, candLeft) {
  const u = delta * (candLeft ? 1 : -1) + beta + gauss(R);
  return u > TIE ? 'L' : u < -TIE ? 'R' : 'T';
}

// returns { pairs: [{o1, o2, out}], controls: [...], wins, losses, p, cw, cl, cp, accept }
export function runBlind(R, delta, beta, nPairs, nControls = 4, alpha = 0.05) {
  const pairs = [];
  let wins = 0, losses = 0;
  for (let i = 0; i < nPairs; i++) {
    const o1 = verdict(R, delta, beta, true), o2 = verdict(R, delta, beta, false);
    // order 1: candidate left; order 2: candidate right
    const c1 = o1 === 'L' ? 'C' : o1 === 'R' ? 'P' : 'T', c2 = o2 === 'R' ? 'C' : o2 === 'L' ? 'P' : 'T';
    const out = c1 === 'C' && c2 === 'C' ? 'win' : c1 === 'P' && c2 === 'P' ? 'loss' : 'out';
    if (out === 'win') wins++; else if (out === 'loss') losses++;
    pairs.push({ o1: c1, o2: c2, out });
  }
  // identical-image controls: copy A and copy B; delta is 0
  const controls = [];
  let cw = 0, cl = 0;
  for (let i = 0; i < nControls; i++) {
    const o1 = verdict(R, 0, beta, true), o2 = verdict(R, 0, beta, false);
    const a1 = o1 === 'L' ? 'A' : o1 === 'R' ? 'B' : 'T', a2 = o2 === 'R' ? 'A' : o2 === 'L' ? 'B' : 'T';
    const out = a1 === 'A' && a2 === 'A' ? 'A' : a1 === 'B' && a2 === 'B' ? 'B' : 'tie';
    if (out === 'A') cw++; else if (out === 'B') cl++;
    controls.push({ o1: a1, o2: a2, out });
  }
  const p = signTest(wins, losses), cp = signTest(cw, cl);
  return { pairs, controls, wins, losses, p, cw, cl, cp, accept: wins > losses && p < alpha && cp >= alpha };
}

export function runNaive(R, delta, beta, nPairs, alpha = 0.05) {
  let wins = 0, losses = 0;
  for (let i = 0; i < nPairs; i++) {
    const v = verdict(R, delta, beta, false);
    if (v === 'R') wins++; else if (v === 'L') losses++;
  }
  const p = signTest(wins, losses);
  return { wins, losses, p, accept: wins > losses && p < alpha };
}

// acceptance probability against delta, for both procedures
export function acceptCurve(beta, nPairs, deltas, trials = 300, seed = 1) {
  const R = rng(seed);
  return deltas.map(d => {
    let a = 0, b = 0;
    for (let k = 0; k < trials; k++) { if (runBlind(R, d, beta, nPairs).accept) a++; if (runNaive(R, d, beta, nPairs).accept) b++; }
    return [d, a / trials, b / trials];
  });
}
