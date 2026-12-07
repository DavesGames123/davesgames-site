// ============================================================================
//  PENGPT EXPLAINED  ·  data.js — the numbers that the page quotes
// ----------------------------------------------------------------------------
//  Each number comes from the PenGPT repository at commit 1f53c20e
//  (github.com/greydanus/pengpt, Apache-2.0): README.md, paper/pengpt.tex and
//  paper/tables/ablations.tex. MODEL is also checked against the meta record
//  of the hosted weights (tests.mjs). Change a number here only when the
//  source changes.
// ============================================================================
export const SOURCE = { repo: 'https://github.com/greydanus/pengpt', commit: '1f53c20e', release: 'models-2026-11-16',
  blog: 'https://greydanus.github.io/2026/11/12/pengpt/', demo: 'https://greydanus.github.io/pengpt/' };

export const MODEL = { layers: 8, heads: 4, widthBase: 192, widthReleased: 208, paramsBase: '5.2M', paramsReleased: '6.1M',
  block: 256, textBytes: 50, grid: 0.02, merges: 512, vocab: 526, hands: 1192, stepsReleased: 45000, minutes: 8,
  fileMB: 5.8, bits: 8, packLoss: 0.001, scoreReleased: 0.711, wordsPerSequence: 4, wordsPerCall: 2, xHeight: 0.123 };

export const DATA = { words: 495590, writers: 1255, sources: 7, heldOutWriters: 63, heldOutWords: 4744 };

// Handwriting rows of the ablation table. score: nats per pen move on
// held-out words (lower is better). delta: against the base recipe.
// rank: style rank of 16 (lower is better; null = not measured).
// legible: percent of sampled words that TrOCR reads exactly.
export const ABLATIONS = [
  { name: 'PenGPT, base recipe', score: 0.716, delta: 0, unseen: 0.786, rank: 1.9, legible: 54, base: true },
  { name: 'Graves-style LSTM, same tokens', score: 0.745, delta: 0.029, unseen: 0.806, rank: 2.2, legible: 49, group: 'Baseline' },
  { name: 'No BPE merges (about 2x compute)', score: 0.706, delta: -0.010, unseen: 0.791, rank: null, legible: 55, group: 'Recipe' },
  { name: 'ScribeTokens BPE, 31,988 merges', score: 0.714, delta: -0.001, unseen: 0.792, rank: 1.9, legible: 53, group: 'Recipe' },
  { name: 'No pen position', score: 0.716, delta: 0.001, unseen: 0.786, rank: 1.9, legible: 52, group: 'Recipe' },
  { name: 'No augmentation', score: 0.744, delta: 0.028, unseen: 0.804, rank: 2.0, legible: 52, group: 'Recipe' },
  { name: 'No writer vectors', score: 0.768, delta: 0.053, unseen: 0.787, rank: 1.8, legible: 54, group: 'Recipe' },
  { name: 'One word a sequence', score: 0.724, delta: 0.009, unseen: 1.157, rank: 6.0, legible: 52, group: 'Recipe' },
  { name: '1.9M parameters (63% smaller)', score: 0.732, delta: 0.016, unseen: 0.793, rank: 2.0, legible: 50, group: 'Size and data' },
  { name: '11.2M parameters (114% larger)', score: 0.712, delta: -0.004, unseen: 0.786, rank: 1.9, legible: 55, group: 'Size and data' },
  { name: 'A tenth of the words', score: 0.765, delta: 0.050, unseen: 0.826, rank: 3.0, legible: 47, group: 'Size and data' },
  { name: 'Without the CSAFE source', score: 0.729, delta: 0.011, unseen: 0.813, rank: 2.2, legible: 50, group: 'Size and data' },
];
export const REAL_INK_LEGIBLE = 66;
