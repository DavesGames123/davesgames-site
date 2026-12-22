// ============================================================================
//  pages/typewriter/motion.js — timing of the moving parts (pure, no DOM)
// ----------------------------------------------------------------------------
//  One strike: the typebar accelerates to the paper in SWING_MS. At that
//  moment the ink lands, the sound plays and the carriage escapes one pitch.
//  The bar rests HOLD_MS on the paper and falls back in FALL_MS. The ribbon
//  is up before the slug arrives and drops with the bar.
//  A carriage return: the lever feeds the line first, then pushes the carriage
//  to the margin stop, where it rebounds a little.
//
//  GREP MAP
//    grep -n 'strikeLevel'   typebar position 0 (rest) .. 1 (on the paper)
//    grep -n 'ribbonLevel'   ribbon lift 0 .. 1
//    grep -n 'keyLevel'      how far a struck key is down 0 .. 1
//    grep -n 'returnPlan'    durations of a carriage return
//    grep -n 'returnState'   carriage column, feed and lever at a time
//    grep -n 'approach'      frame-rate independent easing
//    grep -n 'canRepeat'     which held keys repeat
// ============================================================================
export const SWING_MS = 55, HOLD_MS = 20, FALL_MS = 95;
export const STRIKE_MS = SWING_MS + HOLD_MS + FALL_MS;
export const FEED_MS = 90, REBOUND_MS = 80, DRAIN_MS = 65;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

export function strikeLevel(ms) {
  if (ms <= 0 || ms >= STRIKE_MS) return 0;
  if (ms < SWING_MS) { const u = ms / SWING_MS; return u * u; }
  if (ms <= SWING_MS + HOLD_MS) return 1;
  return 1 - smooth((ms - SWING_MS - HOLD_MS) / FALL_MS);
}
export function ribbonLevel(ms) {
  if (ms <= 0 || ms >= STRIKE_MS) return 0;
  if (ms < SWING_MS * 0.7) return smooth(ms / (SWING_MS * 0.7));
  if (ms <= SWING_MS + HOLD_MS) return 1;
  return 1 - smooth((ms - SWING_MS - HOLD_MS) / FALL_MS);
}
// The key leads the bar: it is at the bottom before the slug lands, stays
// down while the bar rests and comes up as the bar falls.
export function keyLevel(ms) {
  if (ms <= 0 || ms >= STRIKE_MS) return 0;
  if (ms < SWING_MS * 0.6) return smooth(ms / (SWING_MS * 0.6));
  if (ms <= SWING_MS + HOLD_MS) return 1;
  return 1 - smooth((ms - SWING_MS - HOLD_MS) / FALL_MS);
}
export function returnPlan(from, to) {
  const dist = Math.abs(from - to);
  const sweepMs = dist ? clamp(150 + dist * 6, 180, 620) : 0;
  return { from, to, feedMs: FEED_MS, sweepMs, dur: FEED_MS + sweepMs + (dist ? REBOUND_MS : 0) };
}
export function returnState(p, ms) {
  const feed = smooth(ms / p.feedMs);
  if (ms >= p.dur) return { col: p.to, feed: 1, lever: 0, done: true };
  const lever = ms < p.feedMs ? feed : 1 - smooth((ms - p.feedMs) / (p.dur - p.feedMs));
  let col = p.from;
  const u = p.sweepMs ? (ms - p.feedMs) / p.sweepMs : 0;
  if (u > 1) col = p.to + 0.22 * Math.sin(Math.PI * clamp((ms - p.feedMs - p.sweepMs) / REBOUND_MS, 0, 1));
  else if (u > 0) col = p.from + (p.to - p.from) * Math.pow(u, 1.6);   // gathers speed until the stop
  return { col, feed, lever, done: false };
}
export function approach(cur, target, dtMs, tauMs) {
  const v = cur + (target - cur) * (1 - Math.exp(-Math.max(0, dtMs) / tauMs));
  return Math.abs(target - v) < 0.004 ? target : v;
}
// A manual machine has no auto-repeat on its type keys.
export const canRepeat = (kind) => kind === 'space' || kind === 'back';
