// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  engine/govern.js - render scale for moving frames
// ----------------------------------------------------------------------------
//  A moving frame costs the full trace (about 30 ms on a laptop at 2268x1474
//  before this governor). The renderer keeps at most two frames in flight and
//  skips a frame when both are pending: a skip means that the GPU is behind,
//  and the picture then updates at uneven times (the stutter).
//  The governor uses skips, not timings, because onSubmittedWorkDone latency
//  has a floor that is not GPU time (13 ms in Deno).
//    skip(now)   the GPU was behind while the camera moved: scale x down,
//                and the ceiling goes just below the scale that was too much
//    drew(now)   a moving frame went out: after upAfter s with no skip, step
//                the scale up to the ceiling; after relax s, raise the ceiling
//  now is in seconds. The renderer multiplies width and height by scale.
//  grep -n targets: export function createGovernor
// ============================================================================
export function createGovernor({ min = 0.5, max = 1, down = 0.88, upStep = 0.04, upAfter = 1.2, cool = 0.3, relax = 8 } = {}) {
  let scale = max, ceil = max, lastDown = -1e9, lastSkip = -1e9, lastUp = -1e9, lastRelax = -1e9;
  return {
    get scale() { return scale; },
    get ceil() { return ceil; },
    skip(now) {
      lastSkip = now;
      if (now - lastDown < cool) return;
      ceil = Math.max(min, Math.min(ceil, scale - 0.02));
      scale = Math.max(min, scale * down);
      lastDown = now;
    },
    drew(now) {
      const calm = now - lastSkip;
      if (calm > upAfter && now - lastUp > upAfter / 2 && scale < ceil) { scale = Math.min(ceil, scale + upStep); lastUp = now; }
      if (calm > relax && now - lastRelax > relax && ceil < max) { ceil = Math.min(max, ceil + 0.05); lastRelax = now; }
    },
  };
}
