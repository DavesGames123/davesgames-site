// ============================================================================
//  SceneAnything  ·  data.js — the facts and numbers from the paper
// ----------------------------------------------------------------------------
//  Source: Xue, Hadadan, Rousselle, Montazeri, Ramamoorthi, Hasan,
//  "SceneAnything: Agentic Reconstruction of Large-Scale Mesh Scenes from a
//  Single Video", arXiv:2611.25340v1 (19 Nov 2026), with its supplement.
//  The arXiv licence is the default non-exclusive licence, so this file
//  holds facts and numbers only. The page text is our own. The project page
//  has no licence: the page links to it and copies nothing from it.
//
//  Every decimal number that the article quotes must be in this file:
//  tests.mjs check 6.
//
//  grep -n: "PAPER"  "LINKS"  "STAGES"  "DIRECT"  "T1"  "T2"  "AUTHORS"
//           "COST"  "MOTION"  "LOD_DEFAULTS"  "JUDGE"  "SETUP"  "AUDIT"  "OURS"  "STAGE_ART"
// ============================================================================

export const PAPER = {
  title: 'SceneAnything: Agentic Reconstruction of Large-Scale Mesh Scenes from a Single Video',
  name: 'SceneAnything',
  authors: 'Bowen Xue, Saeed Hadadan, Fabrice Rousselle, Zahra Montazeri, Ravi Ramamoorthi, Miloš Hašan',
  orgs: 'NVIDIA, University of Manchester, University of California San Diego',
  arxiv: '2611.25340', date: '19 Nov 2026',
};

export const LINKS = {
  paper: 'https://arxiv.org/abs/2611.25340',
  pdf: 'https://arxiv.org/pdf/2611.25340',
  site: 'https://research.nvidia.com/labs/rtr/project/sceneanything/',
  supp: 'https://research.nvidia.com/labs/rtr/project/sceneanything/supplementary.pdf',
};

// The stages of one run (paper Fig. 2, Algorithm 1, supplement Table S2),
// in our words. who: the actors; decides: what an agent decides there;
// rule: what the harness or a tool checks.
export const STAGES = [
  { key: 'init', name: 'Initialization', who: ['harness', 'model'],
    models: 'Lyra 2 (reconstruction branch, with ViPE poses and a tuned Depth Anything 3) on 128 frames of one shot',
    decides: 'Nothing: no agent acts in this stage.',
    rule: 'The harness cuts the video into shots and timestamps the frames. One run handles one continuous shot.' },
  { key: 'cams', name: 'Cameras and scale', who: ['owner', 'tool'],
    models: 'COLMAP or GLOMAP structure from motion, rotation-only bundle adjustment for a pivoting camera; ViPE, Depth Pro, MoGe-2 and UniDepth as cross-checks',
    decides: 'The owner accepts, re-solves or corrects the cameras, picks the gravity cue and sets the scale from two independent objects of known size.',
    rule: 'Diagnostic programs report reprojection error, jumps in the trajectory, vertical alignment and near-object parallax.' },
  { key: 'seg', name: 'Segmentation', who: ['owner', 'model', 'tool'],
    models: 'Mask2Former (semantic regions), SAM 3.1 (prompted instances), SAM 2.1 (tracks through time)',
    decides: 'The owner names the classes and gives text or box prompts. An agent never draws a mask itself.',
    rule: 'Tools project the 3D points into each view, drop occluded points, vote labels from the masks and cluster them into instance locations.' },
  { key: 'plan', name: 'Planning and detail', who: ['owner', 'harness'],
    models: 'Plane fits, clusters and the per-element visibility measurements',
    decides: 'The owner splits the scene into components and families, writes a brief for each author and sets the visibility thresholds per family, with a reason.',
    rule: 'The level-of-detail rule proposes L0, L1 or L2 for every element from image measurements.' },
  { key: 'build', name: 'Construction', who: ['author', 'tool'],
    models: 'Blender runs the generators; Cycles renders them',
    decides: 'Each author decides how to model its family and writes one parameterized Blender generator for it.',
    rule: 'Delivery checks: named closed meshes, a label manifest, declared supports, and rendered silhouettes against the masks.' },
  { key: 'light', name: 'Lighting and motion', who: ['owner', 'tool'],
    models: 'Sun-and-sky or luminaire fits, a fitted camera response, rigid, mechanism and water-surface motion fits',
    decides: 'The owner picks the light sources, the calibration regions and the kind of motion for each moving object.',
    rule: 'Fitting tools estimate light strengths, sun direction, albedo and motion parameters.' },
  { key: 'rev', name: 'Revision and acceptance', who: ['owner', 'judge', 'harness'],
    models: 'Cycles renders the parent and the candidate with the same cameras and camera response',
    decides: 'The owner lists defects and fixes the worst one per revision. Judges say which render is closer to the footage.',
    rule: 'Physical audits and motion checks, then blind judging in both display orders, a sign test and identical-image controls.' },
];

// Direct-agent comparison (Sec. 4.2): 30 scenes, 101 original-camera frames.
// [method, LPIPS (lower better), DINOv3 similarity (higher better)]
export const DIRECT = {
  scenes: 30, frames: 101,
  rows: [
    ['GPT-6 Astra, max effort', [0.69, 0.52]],
    ['Claude Opus 5.5, max effort', [0.66, 0.55]],
    ['SceneAnything', [0.51, 0.76]],
  ],
};

// Table 1: geometry-producing video-to-3D methods, 10 jointly aligned
// scenes (4 real, 6 generated). [method, LPIPS orig, DINOv3 orig, DINOv3 novel]
export const T1 = {
  cols: [['LPIPS', -1, 'original views'], ['DINOv3', 1, 'original views'], ['DINOv3', 1, 'novel views']],
  rows: [
    ['Pi3-X', [0.56, 0.74, 0.38]],
    ['PGSR', [0.61, 0.54, 0.31]],
    ['COLMAP dense + mesher', [0.67, 0.41, 0.27]],
    ['SceneAnything', [0.50, 0.74, 0.53]],
  ],
  scenes: 10, real: 4, generated: 6, run: 21,
  registered: { 'SceneAnything': 21, 'Pi3-X': 19, 'PGSR': 15, 'COLMAP': 12 },
};

// Table 2: level-of-detail ablation, LPIPS on the pixels the rule governs.
export const T2 = {
  cols: [['fence bed', -1], ['daylily bed', -1], ['path bed', -1], ['city', -1]],
  rows: [
    ['one generator per element', [0.64, 0.65, 0.70, 0.53]],
    ['level-of-detail rule', [0.55, 0.57, 0.58, 0.49]],
  ],
  cityBuildings: 1800, l2Share: 77, foliageFence: 0.78, foliagePath: 0.84,
  densestPlants: 150, leafRevisions: ['8:0', '8:0', '10:0'], leavesAdded: 300,
};

// Author-model alternatives (Sec. 4.4): 14 scenes, 11 with an Opus author too.
// [author, LPIPS, DINOv3] at the original cameras, mean over the 11 scenes.
export const AUTHORS = {
  scenes: 14, common: 11, runs: 28,
  rows: [
    ['Claude Opus 5.5', [0.47, 0.79]],
    ['DeepSeek V4.1 Flash', [0.55, 0.66]],
    ['Nemotron 3.5 Super VL', [0.58, 0.60]],
  ],
  // supplement S9: the same open model in every role, stopped after 19 h
  allRoles: { scenes: 6, hours: 19, nemotron: 1, deepseek: 4, withOpusOwner: 6 },
};

// Output-token cost (Sec. 4.1), 40 Wikimedia Commons scenes.
export const COST = { scenes: 40, tokMin: 0.9, tokMax: 5.6, tokMed: 2.4, usdPerM: 20, usdMin: 18, usdMax: 111, usdMed: 47 };

// Motion (Sec. 4.5): five moving objects.
export const MOTION = { iouMin: 0.89, iouMax: 0.98, pxMin: 2, pxMax: 13, iouDrop: 0.005,
  objects: ['high-speed train', 'harbour boat', 'funicular car', 'airliner', 'slewing crane'] };

// The scene collection (Sec. 4.1).
export const SETUP = { total: 100, staticVideos: 39, movingVideos: 20, generated: 17, photoSets: 24 };

// Level-of-detail defaults (supplement S3) and the fit threshold.
export const LOD_DEFAULTS = { n1: 2, a1: 0.1, a0: 1, n2: 3, w0: 15, tau: 0.6 };

// Judging (Sec. 3.6, supplement S2).
export const JUDGE = { alpha: 0.05, pairsLo: 30, pairsHi: 40, batch: 4, stopProb: 0.95, minPairs: 8,
  identical: [61, 66], stored: 183, keptLo: 99.1, keptHi: 99.6, sheetsLo: 66, sheetsHi: 91, richer: 18 };

// Physical audits (supplement S8).
export const AUDIT = { floatCm: 3, albedoLo: 0.02, albedoHi: 1, interp: 31 };

// Camera model bounds (supplement S1).
export const CAMERA = { gammaLo: 0.9, gammaHi: 1.1, sMin: 8, parallaxPx: 30 };

// Our own re-enactment of the method on one of the paper's source videos.
// These are measurements of OUR scene (tools/scene/), not of the authors'.
export const OURS = {
  video: 'https://commons.wikimedia.org/wiki/File:Saint_Petersburg_Winter_Palace_Embankment_facade_en_2018.ogv',
  licence: 'https://creativecommons.org/licenses/by-sa/4.0/', author: 'Pierre André',
  seconds: 11.8, cameras: 31, tracks: 1478, observations: 9077, medPx: 0.32, p95Px: 0.92, hfov: 61.7,
  bay: 4.88, bayResidualCm: 5.9, mainW: 1.36, mainH: 3.42, windows: 44, columns: 9, colW: 1.92,
  buildings: 9, parts: 359, iouTheatre: 0.89, iouBridge: 0.71, iouBoat: 0.46, w0Demo: 7,
};
// How each stage looks on our example: image, caption, and the figure with detail.
export const STAGE_ART = {
  init: ['v34', 'one frame of the shot', 3], cams: ['cameras', '31 cameras, seen from above', 4], seg: ['masks', 'masks of buildings and parts', 4],
  plan: ['mass', 'measured blocks', 5], build: ['meshes', 'one colour per mesh', 5], light: ['r34', 'sun, sky and water', 8], rev: ['pair', 'parent | candidate', 9],
};
