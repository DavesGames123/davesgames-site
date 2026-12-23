// ============================================================================
//  QAPT  ·  data.js — facts and numbers from the paper and its project page
// ----------------------------------------------------------------------------
//  Every number that the article quotes is here. Sources:
//    Jiahui Fan and Matthias Nießner, "QAPT: Question-Aware Path Tracing for
//    Vision-Language Models", Technical University of Munich,
//    arXiv:2612.06237v1, 3 December 2026, with its supplement (CC BY 4.0).
//    The project page, https://whois-jiahui.fun/project_pages/QAPT/
//    (CC BY-SA 4.0): the images and the two video loops in artwork/ and
//    clips/, the per-question samples of VIEWER and the DIAL values.
//  The project page had no code link on 23 December 2026, so no code of the
//  authors is used. tracer.js is our own toy and holds its own constants.
//
//  grep -n: "PAPER"  "LINKS"  "STATS"  "STAGES"  "TIMES"  "VIEWER"  "DIAL"
//           "GROUPS"  "TABLE5"  "REFERENCE"  "ABLATION"  "VARIANTS"
//           "DENOISE"  "ALT_DATA"  "ALT_VLM"  "APPS"  "DATASET"  "TRAIN"
//           "GAIN"  "SPEEDUP"
// ============================================================================

export const PAPER = {
  title: 'QAPT: Question-Aware Path Tracing for Vision-Language Models',
  authors: 'Jiahui Fan and Matthias Nießner',
  org: 'Technical University of Munich',
  arxiv: '2612.06237',
  version: 'v1',
  date: '3 December 2026',
  licence: 'CC BY 4.0',
  siteLicence: 'CC BY-SA 4.0',
  codeState: 'the project page had no code link on 23 December 2026',
};

export const LINKS = {
  arxiv: 'https://arxiv.org/abs/2612.06237',
  pdf: 'https://arxiv.org/pdf/2612.06237',
  site: 'https://whois-jiahui.fun/project_pages/QAPT/',
  video: 'https://www.youtube.com/watch?v=oL1Dy7SMDyA',
  ccby: 'https://creativecommons.org/licenses/by/4.0/',
  ccbysa: 'https://creativecommons.org/licenses/by-sa/4.0/',
  cornell: '../cornell/',
  sampling: '../sampling-table/',
};

// the four headline numbers (abstract and Table 5)
export const STATS = [
  { v: '0.8', unit: 'spp', what: 'samples per pixel per frame, on average' },
  { v: '84.0', unit: '%', what: 'VQA accuracy; the 512-spp reference reaches 86.4%' },
  { v: '98', unit: 'ms', what: 'to render and answer, about 10 frames per second on one RTX 4090' },
  { v: '45', unit: 'tokens', what: 'visual tokens per frame, down from 660' },
];

// Fig. 2 and Sec. 3; the times are from Appendix A and Table 5
export const TIMES = { detector: 4.4, relevance: 5, probes: 8.8, budget: 3, render: 54, vlm: 44, total: 98, vlmFull: 145, tokens: 45, tokensFull: 660 };
export const STAGES = [
  { n: 1, name: 'Read the question', what: 'The question text is embedded by layers of the downstream VLM, and a frozen open-vocabulary detector (OWLv2) proposes boxes for the objects it names. The detector takes 4.4 ms.' },
  { n: 2, name: 'Relevance module U', what: 'A conditional U-Net with cross-attention and FiLM reads albedo, normal and depth G-buffers at one quarter resolution, with the boxes and the question embedding. It gives one relevance value for each 4 × 4 pixel block and each path component: diffuse, glossy, transmission. It takes 5 ms.' },
  { n: 3, name: 'Probe', what: 'Sparse probe samples are traced inside the relevant region only, to measure how hard the light is there. This takes 8.8 ms.' },
  { n: 4, name: 'Budget module D', what: 'A second small U-Net turns the G-buffers, the probe statistics and the relevance score into a difficulty for each block and component. A tiny MLP (one hidden layer of 8 units) sets the total budget. It takes 3 ms.' },
  { n: 5, name: 'Path trace', what: 'A modified Blender Cycles kernel traces the frame: no samples outside the region, lobes chosen by relevance, path lengths set by the difficulty. The whole render side takes 54 ms on average.' },
  { n: 6, name: 'Sample-aware VLM', what: 'A fine-tuned Qwen3-VL-8B reads only the patches that hold samples, 45 tokens on average, and answers in 44 ms.' },
];

// Figure 2: the scene of the paper's Fig. 4. Samples and components are from
// the project page. base[].ms is the render time of this scene.
export const VIEWER = {
  questions: [
    { text: 'What is behind the colourless glass container?', cue: 'behind', spp: '2.04', comp: 'Transmission', file: 'q1' },
    { text: 'Which way is the handle of the polished mug pointing to?', cue: 'polished', spp: '0.32', comp: 'Glossy', file: 'q2' },
    { text: 'What sits closest to the vase floating above the table?', cue: 'floating', spp: '1.41', comp: 'Diffuse', file: 'q3' },
  ],
  views: [
    { key: 'render', label: 'Rendering', tag: 'rendering' },
    { key: 'diffuse', label: 'Diffuse relevance', tag: 'diffuse relevance' },
    { key: 'glossy', label: 'Glossy relevance', tag: 'glossy relevance' },
    { key: 'transmission', label: 'Transmission relevance', tag: 'transmission relevance' },
    { key: 'budget', label: 'Budget', tag: 'sample budget' },
  ],
  base: [
    { key: 'reference', label: 'Reference', cfg: '512 spp', ms: 4218 },
    { key: 'cycles', label: 'Cycles', cfg: '32 spp', ms: 264 },
    { key: 'rtxpt', label: 'RTXPT', cfg: '32 spp', ms: 78 },
    { key: 'eevee', label: 'EEVEE', cfg: '16 TAA', ms: 218 },
  ],
};

// Figure 5: Appendix C and the paper's Fig. 7. Only the 1x accuracy is in a
// table; the project page reads the other five off the figure's curve.
export const DIAL = [
  { mult: '0.125×', spp: '0.1', acc: 'about 65%' },
  { mult: '0.25×', spp: '0.21', acc: 'about 75%' },
  { mult: '0.5×', spp: '0.41', acc: 'about 80%' },
  { mult: '1×', spp: '0.82', acc: '84.0%' },
  { mult: '2×', spp: '1.64', acc: 'about 85%' },
  { mult: '4×', spp: '3.29', acc: 'about 85%' },
];

// Table 5. spp is the text of the configuration; render + vlm = total (ms).
export const GROUPS = [
  { key: 'uniform', label: 'Uniform path tracing', colour: '#8692a0' },
  { key: 'render', label: 'Rendering acceleration', colour: '#c9d35a' },
  { key: 'fovea', label: 'Image-space foveation', colour: '#ff9d6c' },
  { key: 'vlm', label: 'VLM acceleration', colour: '#b49cff' },
  { key: 'ours', label: 'QAPT', colour: '#5fe0c8' },
];
export const TABLE5 = [
  { m: 'Blender Cycles', g: 'uniform', cfg: '1 spp', render: 35, tokens: 660, vlm: 145, total: 180, acc: 34.4 },
  { m: 'Blender Cycles', g: 'uniform', cfg: '4 spp', render: 61, tokens: 660, vlm: 145, total: 206, acc: 42.8 },
  { m: 'Blender Cycles', g: 'uniform', cfg: '32 spp', render: 264, tokens: 660, vlm: 145, total: 409, acc: 73.0 },
  { m: 'Blender EEVEE Next', g: 'render', cfg: '1 TAA sample', render: 180, tokens: 660, vlm: 145, total: 325, acc: 57.4 },
  { m: 'Blender EEVEE Next', g: 'render', cfg: '16 TAA samples', render: 218, tokens: 660, vlm: 145, total: 363, acc: 60.9 },
  { m: 'FastGI', g: 'render', cfg: '1 spp', render: 30, tokens: 660, vlm: 145, total: 175, acc: 51.3 },
  { m: 'FastGI', g: 'render', cfg: '4 spp', render: 50, tokens: 660, vlm: 145, total: 195, acc: 51.8 },
  { m: 'FastGI', g: 'render', cfg: '32 spp', render: 196, tokens: 660, vlm: 145, total: 341, acc: 70.3 },
  { m: 'RTXPT', g: 'render', cfg: '1 spp', render: 2, tokens: 660, vlm: 145, total: 147, acc: 54.3 },
  { m: 'RTXPT', g: 'render', cfg: '4 spp', render: 10, tokens: 660, vlm: 145, total: 155, acc: 69.9 },
  { m: 'RTXPT', g: 'render', cfg: '32 spp', render: 78, tokens: 660, vlm: 145, total: 223, acc: 72.9 },
  { m: 'GazeVLM', g: 'fovea', cfg: '32 spp, gaze labels given', render: 264, tokens: 2494, vlm: 210, total: 474, acc: 75.2 },
  { m: 'ViCrop', g: 'fovea', cfg: '32 spp, 3 VLM calls', render: 264, tokens: 2656, vlm: 628, total: 892, acc: 71.0 },
  { m: 'ZoomEye', g: 'fovea', cfg: '32 spp, 50 VLM calls', render: 264, tokens: 62859, vlm: 12522, total: 12786, acc: 73.8 },
  { m: 'FastV', g: 'vlm', cfg: '32 spp', render: 264, tokens: 348, vlm: 110, total: 374, acc: 64.3 },
  { m: 'VisionZip', g: 'vlm', cfg: '32 spp', render: 264, tokens: 64, vlm: 83, total: 347, acc: 59.0 },
  { m: 'VisionZip', g: 'vlm', cfg: '32 spp', render: 264, tokens: 192, vlm: 104, total: 368, acc: 68.1 },
  { m: 'VisionZip', g: 'vlm', cfg: '32 spp', render: 264, tokens: 462, vlm: 123, total: 387, acc: 69.8 },
  { m: 'SparseVLM', g: 'vlm', cfg: '32 spp', render: 264, tokens: 64, vlm: 98, total: 362, acc: 58.2 },
  { m: 'SparseVLM', g: 'vlm', cfg: '32 spp', render: 264, tokens: 124, vlm: 105, total: 369, acc: 63.3 },
  { m: 'SparseVLM', g: 'vlm', cfg: '32 spp', render: 264, tokens: 188, vlm: 107, total: 371, acc: 66.6 },
  { m: 'QAPT', g: 'ours', cfg: '0.8 spp on average', render: 54, tokens: 45, vlm: 44, total: 98, acc: 84.0 },
];
export const REFERENCE = { m: 'Reference', cfg: '512 spp', render: 4017, tokens: 660, vlm: 145, total: 4162, acc: 86.4 };
export const CHANCE = 25, CI95 = 1.2;

// Table 2: accuracy with one part removed (full pipeline 84.0)
export const ABLATION = [
  { what: 'asymmetric attention', acc: 70.2, note: 'only the relevant patches go in, with their positions, and no canvas' },
  { what: 'path component relevance', acc: 74.9, note: 'the region is kept, the lobes are chosen as usual' },
  { what: 'sampling scheme as VLM input', acc: 80.7, note: 'the VLM does not know how each patch was sampled' },
  { what: 'two-pass training', acc: 81.3, note: 'the modules learn from generator labels only' },
  { what: 'open-vocabulary detector', acc: 81.6, note: 'no boxes for unseen objects' },
  { what: 'budget module', acc: 82.7, note: 'about 4× more samples per frame then give the same accuracy' },
];
// Table 3
export const VARIANTS = [
  { m: 'QAPT', acc: 84.0 },
  { m: 'RTXPT (32 spp) + QAPT regions', acc: 78.7 },
  { m: 'RTXPT (32 spp) + VisionZip (462 tokens)', acc: 71.2 },
];
// Table 6: the 32-spp rows with a denoiser
export const DENOISE = [
  { m: 'RTXPT, 32 spp + native denoiser', total: 230, acc: 75.4 },
  { m: 'FastGI, 32 spp + OIDN', total: 347, acc: 75.7 },
  { m: 'Blender Cycles, 32 spp + OIDN', total: 416, acc: 74.5 },
];
// Table 1: public sets re-rendered at night; uniform PT at 32 spp
export const ALT_DATA = [
  { set: 'CLEVR (night)', ref: 64.6, uni: 48.1, qapt: 57.9 },
  { set: 'Spatial457 (night)', ref: 55.5, uni: 47.4, qapt: 52.8 },
];
// Table 7: other backbones; uniform PT at equal render time
export const ALT_VLM = [
  { vlm: 'Qwen3-VL-8B', uni: 42.8, qapt: 84.0 },
  { vlm: 'InternVL3.5-8B', uni: 41.9, qapt: 76.0 },
  { vlm: 'LLaVA-OneVision-7B', uni: 46.3, qapt: 85.4 },
];
// Table 4: 50 scenes for each task; time over the successful scenes only
export const APPS = [
  { task: 'Object moving', eg: 'Turn the shiny mug so that its handle points to the left.', limit: 100,
    rows: [{ m: 'QAPT', ok: 56, s: 3.35 }, { m: 'EEVEE', ok: 36, s: 9.05 }, { m: 'RTXPT', ok: 24, s: 5.55 }, { m: 'Cycles', ok: 20, s: 8.20 }] },
  { task: 'Layout design', eg: 'Rearrange the layout so that A is in B, and C is closest to D.', limit: 20,
    rows: [{ m: 'QAPT', ok: 92, s: 2.21 }, { m: 'EEVEE', ok: 38, s: 5.58 }, { m: 'RTXPT', ok: 32, s: 4.05 }, { m: 'Cycles', ok: 28, s: 6.10 }] },
];
// Sec. 4
export const DATASET = { scenes: 1400, train: 700, val: 167, test: 533, perScene: 7, qas: 9800, objects: 25, phrasings: 10, heldOut: 3, w: 960, h: 720, room: '4 × 4 × 2.7 m' };
// Sec. 3.4 and Appendix A
export const TRAIN = { dilate: 8, band: 40, budgets: 5, within: 0.05, confidence: 0.5, lora: 16, hours: 4, epochs1: 30, epochs2: 10, noiseRenders: 32 };
// abstract: success-rate gain over the best other renderer (points), and the range of the end-to-end speed-up
export const GAIN = [20, 54], SPEEDUP = [1.6, 2.8];
