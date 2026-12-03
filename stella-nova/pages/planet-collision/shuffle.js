// ============================================================================
//  PLANET COLLISION  ·  shuffle.js — the seed of the Shuffle button (no DOM)
// ----------------------------------------------------------------------------
//  Each press of Shuffle (main.js `shuffle`) draws a new seed in 1..SEED_MAX
//  and starts scenarios.randomScenario(seed). drawSeed never returns the
//  seed of the run on screen or one of the last HISTORY draws, so two
//  presses in a row never show the same collision. `rand` is Math.random
//  (a test passes its own).
//
//  EXPORTS  SEED_MAX, HISTORY, drawSeed, caption
// ============================================================================
export const SEED_MAX = 1e6, HISTORY = 12;

// recent: an array of the seeds already shown (the newest last); it is
// updated in place and trimmed to HISTORY. Returns the new seed.
export function drawSeed(rand, recent) {
  let seed = 1 + Math.floor(rand() * SEED_MAX);
  for (let k = 0; k < 64 && recent.includes(seed); k++) seed = 1 + Math.floor(rand() * SEED_MAX);
  // a stuck generator: step to the next free number
  while (recent.includes(seed)) seed = seed % SEED_MAX + 1;
  recent.push(seed);
  while (recent.length > HISTORY) recent.shift();
  return seed;
}

// the caption line after a press: what was drawn
export function caption(title, seed) { return `Shuffled: ${title} (seed ${seed})`; }
