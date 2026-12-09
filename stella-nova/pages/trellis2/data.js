// ============================================================================
//  TRELLIS.2  ·  data.js — the facts and numbers from the paper and README
// ----------------------------------------------------------------------------
//  Source: Xiang, Chen, Xu, Wang, Lv, Deng, Zhu, Dong, Zhao, Yuan, Yang,
//  "Native and Compact Structured Latents for 3D Generation",
//  arXiv:2512.14692v1 (16 Dec 2025). The arXiv licence is the default
//  non-exclusive licence, so this file holds facts and numbers only. The
//  page text is our own. Code and weights: MIT (github.com/microsoft/TRELLIS.2).
//
//  Every number the article quotes must be in this file: tests.mjs check 5.
//
//  grep -n: "PAPER"  "T1"  "T2"  "T3"  "TIMES"  "TRAIN"  "MATREC"  "LINKS"
// ============================================================================

export const PAPER = {
  title: 'Native and Compact Structured Latents for 3D Generation',
  name: 'TRELLIS.2',
  authors: 'Jianfeng Xiang, Xiaoxue Chen, Sicheng Xu, Ruicheng Wang, Zelong Lv, Yu Deng, Hongyuan Zhu, Yue Dong, Hao Zhao, Nicholas Jing Yuan, Jiaolong Yang',
  orgs: 'Tsinghua University, Microsoft Research, USTC, Microsoft AI',
  arxiv: '2512.14692', date: '16 Dec 2025',
  params: '4B', ditParams: '1.3B',
};

export const LINKS = {
  paper: 'https://arxiv.org/abs/2512.14692',
  code: 'https://github.com/microsoft/TRELLIS.2',
  model: 'https://huggingface.co/microsoft/TRELLIS.2-4B',
  demo: 'https://huggingface.co/spaces/microsoft/TRELLIS.2',
  site: 'https://microsoft.github.io/TRELLIS.2',
};

// Table 1, Toys4K columns. cols: [key, label, dir(+1 higher is better), note]
// rows: [method, tokens (K), latent dims (K), fdown, dec s, MD, F1 1e-8, CD, F1 1e-6, PSNR-N, LPIPS-N]
// MD and CD are x1e6 in the paper.
export const T1 = {
  cols: [
    ['tok', '#Token', 0, 'thousands'], ['fd', 'f<sub>down</sub>', 0, ''],
    ['dec', 'Decode', -1, 's, A100'],
    ['md', 'MD', -1, 'all surfaces ×10⁶'], ['f1a', 'F1', 1, 'all, 10⁻⁸'],
    ['cd', 'CD', -1, 'outer ×10⁶'], ['f1o', 'F1', 1, 'outer, 10⁻⁶'],
    ['psnr', 'PSNR', 1, 'normals, dB'], ['lpips', 'LPIPS', -1, 'normals'],
  ],
  rows: [
    ['Dora',             2.0,  131,  null, 37.7,  366.1,  0.019, 325.3,  0.140, 27.26, 0.117],
    ['Dora',             4.1,  262,  null, 43.0,  360.8,  0.019, 327.3,  0.138, 27.32, 0.115],
    ['TRELLIS',          9.6,  77,   4,    0.108, 85.07,  0.074, 2.755,  0.544, 30.29, 0.067],
    ['Direct3D-S2 512',  3.0,  48,   8,    1.86,  137.6,  0.002, 23.85,  0.027, 26.34, 0.138],
    ['Direct3D-S2 1024', 17,   271,  8,    13.0,  73.17,  0.001, 13.45,  0.001, 27.38, 0.134],
    ['SparseFlex 512',   56,   452,  4,    1.22,  1.303,  0.735, 0.8366, 0.840, 36.56, 0.027],
    ['SparseFlex 1024',  225,  1799, 4,    3.21,  0.3132, 0.845, 0.8062, 0.843, 37.34, 0.042],
    ['TRELLIS.2 512',    2.2,  70,   16,   0.077, 0.0323, 0.888, 0.5890, 0.851, 39.54, 0.013],
    ['TRELLIS.2 1024',   9.6,  306,  16,   0.301, 0.0042, 0.971, 0.5660, 0.855, 43.11, 0.005],
  ],
};

// Table 2: image-to-3D. [method, CLIP, CLIP-N, ULIP-2, Uni3D, Pref %, Pref-N %]
export const T2 = {
  cols: [['CLIP', 1], ['CLIP-N', 1], ['ULIP-2', 1], ['Uni3D', 1], ['Pref %', 1], ['Pref-N %', 1]],
  rows: [
    ['TRELLIS',       [0.876, 0.748, 0.470, 0.414, 6.40, 2.82]],
    ['Hi3DGen',       [null,  0.753, 0.395, 0.373, null, 6.57]],
    ['Direct3D-S2',   [null,  0.746, 0.420, 0.392, null, 12.2]],
    ['Step1X-3D',     [0.875, 0.738, 0.464, 0.411, 11.8, 0.469]],
    ['Hunyuan3D 2.1', [0.869, 0.753, 0.474, 0.427, 13.3, 7.51]],
    ['TRELLIS.2',     [0.894, 0.758, 0.477, 0.436, 66.5, 69.0]],
  ],
};

// Table 3: SC-VAE ablation at 256^3, Sketchfab set. [setting, tokens, dec ms, MD, F1, PSNR, LPIPS]
export const T3 = {
  cols: [['#Token', 0], ['Dec. ms', -1], ['MD', -1], ['F1', 1], ['PSNR', 1], ['LPIPS', -1]],
  rows: [
    ['SC-VAE f16c32',     [503, 28.6, 1.032, 0.312, 27.26, 0.072]],
    ['  no residual AE',  [503, 28.7, 1.747, 0.268, 26.73, 0.081]],
    ['  no opt. ResBlock',[503, 29.6, 1.198, 0.285, 26.67, 0.083]],
    ['SC-VAE f32c128',    [118, 33.9, 1.405, 0.273, 26.65, 0.081]],
    ['  no residual AE',  [118, 34.0, 7.394, 0.192, 25.01, 0.102]],
  ],
};

// Generation time on one H100 (paper section 1 and README). [res, total s, shape s, material s]
export const TIMES = [[512, 3, 2, 1], [1024, 17, 10, 7], [1536, 60, 35, 25]];
// Latent tokens for a textured asset (paper Figure 1): [res, ~tokens]
export const TOKENS = [[512, 2200], [1024, 9600], [1536, 20000]];

// Material reconstruction (section 4.1): PSNR dB / LPIPS
export const MATREC = { attr: [38.89, 0.033], shaded: [38.69, 0.026] };

export const TRAIN = {
  vaeGpus: 16, vaeBatch: 128, ditGpus: 32, ditBatch: 256,
  assets: '800K', views: 16, lr: '1e-4', wd: 0.01, cfgDrop: 0.1,
  dit: { width: 1536, blocks: 30, heads: 12, mlp: 8192 },
  users: 40, cuda: '12.4', prompts: 100, sketchfab: 90, minVram: 24,
  mesh2ovoxel: '< 10 s on one CPU', ovoxel2mesh: '< 100 ms on CUDA',
  ablation: { md16: 69, psnr16: 0.5, md32: 526, md32ratio: 5.26, psnr32: 1.6, mdRes: 16, psnrRes: 0.6 },
};
