// ============================================================================
//  Ariadne  ·  data.js — the facts and numbers that the page quotes
// ----------------------------------------------------------------------------
//  Source: Lingsch, Mousavi, De Lorenzis, Mishra, "Ariadne: Discrete
//  Tokenization for the Physical Sciences on Arbitrary Domains",
//  arXiv:2612.19893v1, 12 December 2026. The paper is CC BY-NC-SA 4.0, so
//  this file keeps numbers (facts) only; no figure, table layout or text.
//    grep -n 'PAPER'    byline          grep -n 'TOKEN'     token layout
//    grep -n 'TABLE1'   Table 1 fields  grep -n 'GEOMETRY'  Table 1 geometry
//    grep -n 'ABLATION' Figure 2a       grep -n 'LATENT'    Figure 2b
// ============================================================================

export const PAPER = {
  title: 'Ariadne: Discrete Tokenization for the Physical Sciences on Arbitrary Domains',
  authors: 'Levi Lingsch, Sepehr Mousavi, Laura De Lorenzis, Siddhartha Mishra',
  org: 'ETH Zurich (ETH AI Center, Seminar for Applied Mathematics, Mechanical and Process Engineering)',
  arxiv: '2612.19893', version: 'v1', date: '12 December 2026',
  licence: 'CC BY-NC-SA 4.0', codeLicence: 'MIT',
};

export const LINKS = {
  arxiv: 'https://arxiv.org/abs/2612.19893',
  pdf: 'https://arxiv.org/pdf/2612.19893',
  repo: 'https://github.com/LeviLingsch/Ariadne',
  ccbyncsa: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
  phaedra: 'https://arxiv.org/abs/2602.03915',
};

// TOKEN: one token per patch
export const TOKEN = {
  bits: 23, morphBits: 13, ampBits: 10, morphCodes: 8192, ampLevels: 1024,
  morphDims: 8, channels: 9, nmaxChoices: [16, 32, 64], grid2d: '128 × 128, 4 × 4 blocks', grid3d: '64³, 2³ blocks',
  neighbours: 12, intraLayers: 3, interDecoderLayers: 4, support: 1.5, ffMaxPeriods: 32,
  asinhC: 32, asinhAbove: 100,
  params: 14.3, paramsQuarter: 1.1, intraParams: 0.1, steps: 300000, hours: 66, gpu: 'RTX 4090',
  trainFields: 22, heldOut: 7, fieldSets: 29, geoSets: 3, subset: 262144, bigPoints: 240,
  optSteps: 200, contSteps: 400, floatBits: 32, coordBits: 96,
  contBitsSingle: 12.5, contBitsHalf: 6.3,
};

// HEADLINE claims in the abstract and Section 3
export const HEADLINE = {
  winsCNN: '9/11', winsSP: '26/29', spErr: 1.7, phaedraErr: 1.2,
  sirenSlower: '20× to 8,000×', fineTune: 17, sirenVsFT: 0.85, sirenBetter: '17/29',
  optWins: '19/29', optFaster2d: 17, optFaster3d: 1.1, compress: '11 to 27',
  rateSlope: [-0.27, -0.64], halfLeafGain: [20, 26], halfLeafTokens: [1.6, 3.8],
  sirenSlowerMean: 265, retunedOpt: [53, 57], tokensChanged: 90,
  geoBits: [2.3, 2.6], geoAcc: [0.094, 0.111], gpcc: 3.3, draco: 8.9, sparse: 3.3,
  geoAdds: [4, 21], jointCost: 2.9, jointHeld: 0.0, surfMem: [21, 25],
  gridOpt: [0.71, 0.78], gridCont: [0.77, 0.77], gridNoQ: [0.51, 0.43],
  sirenShock: 5.8, gaot: 4.1,
};

// TABLE1: relative L1 error (%) at Ariadne's rate. null: not applicable.
// cols: compression, Ariadne, Phaedra, SP | fine-tuned, optimized, SIREN, NeurComp
export const COLS = ['Ariadne', 'Phaedra', 'SP', 'fine-tuned', 'optimized', 'SIREN', 'NeurComp'];
export const GROUPS = ['2D grids', '3D grids', '2D meshes and point clouds', '3D surfaces', '3D volume point clouds'];
export const TABLE1 = [
  ['2D grids', 'RiemannCurved', 22, [4.06, 3.04, 7.32, 3.62, 3.05, 6.66, 8.50]],
  ['2D grids', 'IEU Gauss', 22, [0.446, 0.351, 0.911, 0.277, 0.187, 0.206, 0.733]],
  ['2D grids', 'Acoustic, layered', 22, [0.486, 0.495, 1.21, 0.332, 0.235, 0.242, 1.18]],
  ['2D grids', 'PDEBench CNS', 22, [0.399, 0.583, 0.821, 0.395, 0.227, 0.107, 0.561]],
  ['2D grids', 'Allen–Cahn (held out)', 22, [0.560, 0.644, 1.47, 0.248, 0.166, 0.242, 0.767]],
  ['3D grids', 'Cylindrical shear', 11, [5.32, 5.79, 12.8, 5.01, 4.20, 6.32, 11.0]],
  ['3D grids', 'Taylor–Green (GenCFD)', 11, [5.49, 5.94, 14.8, 5.03, 4.27, 8.74, 11.1]],
  ['3D grids', 'Cloud–shock', 11, [2.13, 2.60, 6.86, 2.09, 1.34, 2.27, 10.9]],
  ['3D grids', 'The Well, gravity cooling', 11, [2.00, 2.39, 4.59, 1.87, 1.53, 2.68, 11.6]],
  ['3D grids', 'The Well MHD (held out)', 11, [4.76, 7.77, 13.9, 4.03, 3.28, 7.23, 10.2]],
  ['3D grids', 'Convective boundary layer (held out)', 11, [2.91, 5.79, 8.73, 2.29, 1.84, 4.39, 4.69]],
  ['2D meshes and point clouds', 'Acoustic, disk', 27, [3.40, null, 6.42, 2.91, 2.33, 4.92, null]],
  ['2D meshes and point clouds', 'NACA 2412 (GAOT)', 20, [0.235, null, 0.341, 0.211, 0.125, 1.23, null]],
  ['2D meshes and point clouds', 'Elasticity, linear', 18, [1.24, null, 1.85, 0.971, 0.634, 1.48, null]],
  ['2D meshes and point clouds', 'Elasticity, rubber', 18, [3.82, null, 4.57, 3.11, 1.19, 4.16, null]],
  ['2D meshes and point clouds', 'AirfRANS', 21, [0.976, null, 1.75, 1.31, 0.600, 0.448, null]],
  ['2D meshes and point clouds', 'Heat, L-domain (held out)', 25, [0.851, null, 2.60, 0.432, 0.282, 0.246, null]],
  ['3D surfaces', 'NASA CRM', 16, [4.64, null, 4.46, 3.81, 2.11, 2.52, null]],
  ['3D surfaces', 'DrivAerNet++', 20, [3.69, null, 4.96, 3.30, 2.08, 2.11, null]],
  ['3D surfaces', 'SuperWing', 17, [3.64, null, 3.35, 2.66, 1.26, 0.349, null]],
  ['3D surfaces', 'Emmi-Wing surface', 23, [1.28, null, 1.53, 1.15, 0.854, 0.816, null]],
  ['3D surfaces', 'HiLiftAeroML surface', 16, [6.59, null, 7.07, 6.47, 4.44, 4.02, null]],
  ['3D surfaces', 'SHIFT crash', 14, [13.5, null, 16.1, 12.2, 9.20, 9.82, null]],
  ['3D surfaces', 'SHIFT pump (held out)', 15, [11.0, null, 17.7, 6.95, 3.89, 3.31, null]],
  ['3D surfaces', 'DrivAerML surface (held out)', 14, [12.9, null, 17.4, 10.8, 6.25, 6.87, null]],
  ['3D volume point clouds', 'Emmi-Wing volume', 13, [1.94, null, 2.47, 1.80, 1.12, 1.08, null]],
  ['3D volume point clouds', 'HiLiftAeroML volume', 13, [3.70, null, 3.95, 3.76, 2.06, 1.86, null]],
  ['3D volume point clouds', 'SuperWing volume', 13, [6.71, null, 6.17, 6.18, 4.48, 2.27, null]],
  ['3D volume point clouds', 'DrivAerML volume (held out)', 12, [9.90, null, 14.2, 8.06, 5.02, 8.08, null]],
];
// footer: error / Ariadne (geometric mean), median encoding time 2D / 3D
export const FOOTER = {
  errRatio: [1, 1.2, 1.7, 0.83, 0.54, 0.70, 2.2],
  enc2d: ['22 ms', '9.0 ms', '16 ms', '21 ms', '1.2 s', '31 s', '34 s'],
  enc3d: ['874 ms', '55 ms', '2.7 s', '898 ms', '74 s', '88 s', '65 s'],
};

// GEOMETRY: mean surface distance in median point spacings, same bits per point
export const GEO_COLS = ['Ariadne', 'G-PCC', 'Draco', 'SparsePCGC', 'Ariadne optimized', 'SIREN'];
export const GEOMETRY = [
  ['ABC (CAD)', 37, [0.096, 0.246, 0.724, 0.213, 0.078, 0.427]],
  ['Thingi10K (3D printing)', 37, [0.094, 0.261, 0.628, 0.229, 0.068, 0.163]],
  ['GSO (scanned objects)', 42, [0.111, 0.271, 0.607, 0.214, 0.081, 0.117]],
  ['SuperWing', 44, [0.026, 0.262, 0.710, 0.459, 0.019, 0.143]],
  ['DrivAerNet++', 51, [0.085, 0.186, 0.680, 0.173, 0.077, 0.141]],
  ['NASA CRM (held out)', 41, [0.133, 0.479, 1.112, 0.431, 0.071, 0.532]],
];

// ABLATION: Figure 2a, error relative to a control (geometric mean over 28
// field datasets) and the number of datasets where the variant is worse
export const ABLATION = [
  ['quarter width (1.1M parameters)', 2.04, 28],
  ['local decoder only', 1.54, 28],
  ['no inter-patch decoder', 1.47, 28],
  ['wide intra-patch encoder', 1.22, 27],
  ['FSQ morphology', 1.08, 25],
  ['no inter-patch encoder', 1.05, 23],
  ['one patch size', 1.05, 25],
  ['continuous latents (no quantization)', 0.72, 2],
];

// LATENT: Figure 2b, frozen decoder, error relative to the encoder's tokens
export const LATENT = [
  ["encoder's tokens", 1],
  ['continuous, encoder', 0.86],
  ['tokens, optimized', 0.61],
  ['continuous, optimized', 0.26],
];

// Figure 1 items (test samples, one set of weights)
export const SHOWCASE = [
  ['2D grid', 'RiemannCurved, density', 2.94, 22, '22 ms'],
  ['3D grid', 'Taylor–Green, kinetic energy', 5.99, 11, '371 ms'],
  ['3D surface field', 'DrivAerNet++, pressure', 2.10, 21, '1.2 s'],
  ['3D volume field', 'DrivAerML, velocity (held out)', 6.86, 12, '975 ms'],
];
