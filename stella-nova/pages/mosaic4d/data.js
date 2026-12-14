// ============================================================================
//  Mosaic4D  ·  data.js — facts and numbers from the paper
// ----------------------------------------------------------------------------
//  Every number that the article quotes is here. Source: Robin Borth and
//  Matthias Nießner, "Mosaic4D: Ray-Anchored 4D Mesh Generation",
//  arXiv:2612.18685v1, 11 December 2026, with its supplement. The paper is
//  CC BY 4.0, so the three figure images in artwork/ are crops of the paper's
//  own figures, credited on the page. The code repository
//  (github.com/robinborth/Mosaic4D) had no code and no licence on
//  14 December 2026 ("Code coming soon"), so nothing from it is used.
//
//  grep -n: "PAPER"  "LINKS"  "NUM"  "TABLE1"  "TABLE2"  "TABLE3"  "TABLE4"
//           "TABLE5"  "TABLES1"  "STAGES"
// ============================================================================

export const PAPER = {
  title: 'Mosaic4D: Ray-Anchored 4D Mesh Generation',
  authors: 'Robin Borth and Matthias Nießner',
  org: 'Technical University of Munich',
  arxiv: '2612.18685',
  version: 'v1',
  date: '11 December 2026',
  licence: 'CC BY 4.0',
  repoState: 'README and teaser only, "Code coming soon", no licence (read 14 December 2026)',
};

export const LINKS = {
  arxiv: 'https://arxiv.org/abs/2612.18685',
  pdf: 'https://arxiv.org/pdf/2612.18685',
  repo: 'https://github.com/robinborth/Mosaic4D',
  site: 'https://robinborth.github.io/mosaic4d/',
  video: 'https://youtu.be/uKFaEgtoteg',
  ccby: 'https://creativecommons.org/licenses/by/4.0/',
  trellis2: '../trellis2/',
};

// Numbers that the text quotes outside the tables.
export const NUM = {
  padStart: 1.2,          // p(0), Eq. 4
  padFloor: 1.07,         // floor of Eq. 4 = 1 / (1 - 4/64)
  marginVoxels: 2,        // margin on each side at 64^3
  occGrid: 64,            // occupancy grid of the pad target and of IoU
  tokensPerFrame: 4096,   // 16^3 sparse-structure tokens
  latentGrid: 16,
  params: '1.34B',        // structure transformer
  blocks: 30, width: 1536, globalBlocks: 15,
  ropePairs: 64, headDims: 128, pairsPerAxis: 21, bandPairs: 16, bandPerAxis: 5,
  codes16: 16, bases: 8, codes128: 128, overlapIn: 0, overlapAcross: 4,
  agree: 8,
  maxImages: 20,          // per pass: 4 views + 16 frames
  window: 16, anchors: 4,
  longClips: [96, 240],
  trainObjects: 9705,     // animated Objaverse objects (about 10k)
  rigidHQ: '15k',
  benchObjects: 128, benchFrames: 16, render: 512, texVersePool: '18.8k', categories: 13,
  orbitDeg: 180, orbitStep: 12, fov: 49.13,
  gpus: 4, gpu: 'NVIDIA GH200',
  itersStructure: '50k', lr: '2 · 10⁻⁵', itersShape: ['20k', '10k'], itersTexture: '10k',
  steps: 25, cfg: 3, lossWeight: 0.1,
  completionGrid: '2 × 2', completionTile: 512, completionEdit: 1024, darken: '20%',
  f1Tau: 0.02, iouGrid: '64³', points: '10⁵',
};

// The 4D pipeline, Figure 2 of the paper, in our words.
export const STAGES = [
  { n: 0, name: 'Ray-anchored box optimization', what: 'One denoising step reads the box tokens, which predict each frame\'s pad and relative scale. Every frame is re-cropped; repeat K times.' },
  { n: 1, name: 'Joint structure generation', what: 'One shared transformer denoises the 16³ sparse-structure latents of all frames together, with frame-wise and global attention.' },
  { n: 2, name: 'Joint shape generation', what: 'The shape stage refines geometry inside each placed box; global attention is windowed for memory.' },
  { n: 3, name: 'Joint texture generation', what: 'The texture stage paints PBR materials, again jointly over frames.' },
  { n: 4, name: 'Fixed-topology fitting (optional)', what: '2D tracks are lifted onto the meshes by one ray cast each, and one source mesh is deformed through all frames.' },
];

// Table 1. Columns per benchmark: CD-3D, CD-4D, IoU, NC, F1.
// fixed: the method keeps one mesh topology for the clip. kind: per-frame 3D
// generator, 4D generator, or ours.
export const METRICS = [
  { id: 'cd3', label: 'CD-3D', low: true, about: 'per-frame shape error (each frame aligned on its own)' },
  { id: 'cd4', label: 'CD-4D', low: true, about: 'shape and drift error (first frame\'s alignment kept for the clip)' },
  { id: 'iou', label: 'IoU', low: false, about: 'voxel volume overlap at 64³' },
  { id: 'nc', label: 'NC', low: false, about: 'normal consistency' },
  { id: 'f1', label: 'F1', low: false, about: 'share of surface points close in both directions (τ = 0.02)' },
];
export const BENCHES = ['ActionBench', 'M4DB static', 'M4DB orbit'];
export const TABLE1 = [
  { m: 'TRELLIS.2', kind: '3D', fixed: false, v: [[0.054, 0.177, 0.679, 0.760, 0.590], [0.076, 0.342, 0.533, 0.638, 0.475], [0.078, 0.368, 0.518, 0.633, 0.457]] },
  { m: 'Pixal3D', kind: '3D', fixed: false, v: [[0.048, 0.160, 0.703, 0.775, 0.612], [0.060, 0.285, 0.609, 0.674, 0.546], [0.066, 0.321, 0.584, 0.662, 0.515]] },
  { m: 'Motion 3-to-4', kind: '4D', fixed: true, v: [[0.065, 0.108, 0.633, 0.743, 0.490], [0.093, 0.216, 0.504, 0.626, 0.374], [0.103, 0.328, 0.458, 0.598, 0.332]] },
  { m: 'ActionMesh', kind: '4D', fixed: true, v: [[0.055, 0.086, 0.674, 0.771, 0.552], [0.081, 0.177, 0.530, 0.643, 0.417], [0.090, 0.312, 0.491, 0.619, 0.373]] },
  { m: 'Sculpt4D', kind: '4D', fixed: false, v: [[0.048, 0.136, 0.711, 0.789, 0.606], [0.065, 0.266, 0.601, 0.674, 0.494], [0.071, 0.294, 0.575, 0.659, 0.465]] },
  { m: 'Mesh4D', kind: '4D', fixed: true, v: [[0.060, 0.104, 0.645, 0.758, 0.511], [0.097, 0.222, 0.474, 0.626, 0.359], [0.105, 0.391, 0.444, 0.608, 0.328]] },
  { m: 'SS4D', kind: '4D', fixed: false, v: [[0.052, 0.076, 0.615, 0.729, 0.571], [0.069, 0.133, 0.512, 0.618, 0.469], [0.070, 0.264, 0.507, 0.615, 0.458]] },
  { m: 'Mosaic4D', kind: 'ours', fixed: false, v: [[0.037, 0.055, 0.757, 0.802, 0.698], [0.044, 0.088, 0.683, 0.705, 0.656], [0.041, 0.132, 0.696, 0.714, 0.681]] },
  { m: 'Mosaic4D + fixed topology', kind: 'ours', fixed: true, v: [[0.037, 0.060, 0.759, 0.802, 0.699], [0.048, 0.094, 0.660, 0.688, 0.631], [0.047, 0.148, 0.659, 0.683, 0.637]] },
];

// Table 2. Frame codes. Columns: ActionBench CD-3D, CD-4D; M4DB orbit
// CD-3D, CD-4D, F1; M4DB multi-view CD-3D, IoU, F1.
export const TABLE2 = [
  { data: 'video', code: '3D-RoPE (no frame code)', v: [0.0391, 0.0698, 0.0472, 0.1482, 0.625, 0.0509, 0.647, 0.600] },
  { data: 'video', code: 'T-RoPE', v: [0.0375, 0.0640, 0.0421, 0.1343, 0.664, 0.0440, 0.694, 0.652] },
  { data: 'video', code: 'H-RoPE', v: [0.0382, 0.0600, 0.0423, 0.1347, 0.666, 0.0431, 0.693, 0.658] },
  { data: 'video', code: 'H-RoPE, global attention over 3 frames', v: [0.0393, 0.0680, 0.0474, 0.1525, 0.629, 0.0485, 0.668, 0.618] },
  { data: '+ Rigid HQ', code: 'T-RoPE', v: [0.0378, 0.0603, 0.0412, 0.1342, 0.672, 0.0412, 0.712, 0.675] },
  { data: '+ Rigid HQ', code: 'H-RoPE', v: [0.0382, 0.0589, 0.0410, 0.1341, 0.677, 0.0397, 0.721, 0.691] },
];

// Table 3. M4DB orbit. Columns: All CD-3D, CD-4D; translation >= half size
// CD-3D, CD-4D; size change > 30 % CD-3D, CD-4D.
export const TABLE3 = [
  { box: 'Sequence box', scale: 'default', v: [0.051, 0.246, 0.046, 0.586, 0.052, 0.278] },
  { box: 'Per-frame cube', scale: 'default', v: [0.060, 0.325, 0.045, 0.863, 0.059, 0.326] },
  { box: 'Per-frame cube', scale: 'median depth', v: [0.059, 0.192, 0.042, 0.498, 0.058, 0.196] },
  { box: 'Per-frame cube', scale: 'depth prior', v: [0.062, 0.360, 0.046, 0.546, 0.069, 0.390] },
  { box: 'Per-frame cube', scale: 'scale head', v: [0.059, 0.168, 0.042, 0.404, 0.058, 0.167] },
  { box: 'Ray-anchored box', scale: 'default', v: [0.053, 0.416, 0.038, 0.452, 0.063, 0.571] },
  { box: 'Ray-anchored box', scale: 'median depth', v: [0.048, 0.179, 0.032, 0.486, 0.047, 0.191] },
  { box: 'Ray-anchored box', scale: 'depth prior', v: [0.052, 0.375, 0.036, 0.580, 0.060, 0.408] },
  { box: 'Ray-anchored box', scale: 'scale head', v: [0.048, 0.150, 0.031, 0.309, 0.048, 0.183] },
  { box: 'Ray-anchored box', scale: 'ground-truth oracle', v: [0.048, 0.136, 0.031, 0.300, 0.047, 0.140] },
];

// Table 4. M4DB static, CD-3D / CD-4D after K re-crops, by ground-truth pad.
export const TABLE4 = {
  cols: ['all', 'p* ≤ 1.5', '1.5 < p* ≤ 1.8', 'p* > 1.8'],
  rows: [
    { k: 'fixed 1.2', v: [[0.044, 0.088], [0.044, 0.087], [0.062, 0.137], [0.055, 0.127]] },
    { k: 'K = 1', v: [[0.044, 0.084], [0.043, 0.084], [0.058, 0.130], [0.053, 0.099]] },
    { k: 'K = 2', v: [[0.043, 0.085], [0.043, 0.084], [0.057, 0.125], [0.054, 0.099]] },
    { k: 'K = 3', v: [[0.043, 0.085], [0.043, 0.084], [0.056, 0.123], [0.051, 0.097]] },
    { k: 'K = 4', v: [[0.043, 0.087], [0.043, 0.086], [0.056, 0.126], [0.049, 0.093]] },
  ],
};

// Table 5. M4DB static, fixed-topology fitting. Columns: CD-3D, CD-4D,
// CD-M, EPE (px), PCK@8 (%). null: not applicable.
export const TABLE5 = [
  { m: 'Pixal3D per frame', v: [0.060, 0.285, null, null, null] },
  { m: '+ ActionMesh', v: [0.065, 0.296, 0.679, 9.05, 57.9] },
  { m: '+ our fit', v: [0.062, 0.287, 0.667, 7.27, 70.8] },
  { m: 'Mosaic4D per frame', v: [0.044, 0.088, null, null, null] },
  { m: '+ ActionMesh', v: [0.052, 0.106, 0.310, 7.79, 66.2] },
  { m: '+ our fit', v: [0.048, 0.094, 0.301, 5.22, 76.4] },
];

// Table S1. Same model and schedule (10k steps); only the conditioning and
// per-frame vs joint differ. Columns: ActionBench, M4DB static, M4DB orbit,
// each CD-3D, CD-4D.
export const TABLES1 = [
  { m: 'Cross-attention, per frame', v: [0.049, 0.092, 0.058, 0.144, 0.062, 0.205] },
  { m: 'Cross-attention, joint', v: [0.046, 0.082, 0.054, 0.136, 0.051, 0.187] },
  { m: 'Ray-anchored, per frame', v: [0.041, 0.083, 0.051, 0.134, 0.056, 0.183] },
  { m: 'Ray-anchored, joint', v: [0.038, 0.073, 0.046, 0.123, 0.043, 0.173] },
];
