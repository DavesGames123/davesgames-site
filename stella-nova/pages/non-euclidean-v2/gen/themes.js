// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  gen/themes.js - four estate themes
// ----------------------------------------------------------------------------
//  A theme gives the materials (textures from assets/architecture, see
//  TILE), the furnishers it draws rooms from with weights, the joins it
//  prefers, lamp colour, ambient light, and the sky for open rooms.
//  mats(W) returns { floor, wall, ceil, trim, accent, wood, stone, metal,
//  water, soil, bark, leaf, vine, lamp, books[], open (floor of open rooms) }.
//
//  grep -n targets: export const TILE  export const THEMES  function texm
// ============================================================================
import { texMat } from '../engine/pack.js';
import { hsl } from '../../non-euclidean/spaces.js';

// metres per repeat, from assets/architecture/manifest.json (tests compare)
export const TILE = { stone_floor: 1.8, plaster: 2.23, parquet: 3.4, walnut: 1.8, marble: 1.5, mosaic: 2, terrazzo: 2,
  metal: 2, board_concrete: 1.8, concrete_floor: 2, roof_tiles: 2.5, brick: 3, cobbles: 2 };
const texm = (W, id, o = {}) => texMat(W, id, { tile: TILE[id], ...o });
// pattern 5: book spines, one stripe per 4.5 cm cell
const books = (W, hue) => [0, 1, 2, 3, 4, 5].map(k => W.mat(hsl(hue + k * 0.13, 0.45, 0.22 + 0.06 * (k % 3)), 5, { cell: 0.045 }));
const common = W => ({
  lamp: W.mat([1, 0.92, 0.8], 0, { emit: 2.4 }),
  water: W.mat([0.16, 0.42, 0.52], 0, { gloss: 0.9 }),
  soil: W.mat([0.22, 0.15, 0.1], 2, { cell: 0.25 }),
  bark: W.mat([0.33, 0.23, 0.15], 3, { cell: 0.3 }),
  leaf: W.mat(hsl(0.29, 0.45, 0.3), 0),
  vine: W.mat(hsl(0.26, 0.5, 0.24), 0),
});

export const THEMES = {
  monastery: {
    name: 'Monastery and library', lamp: [1.25, 0.98, 0.72], ambient: 0.2,
    furnish: { library: 4, colonnade: 2, stairwell: 2, courtyard: 1.5, gallery: 1 },
    joins: { door: 3, arch: 2, landing: 2, pocket: 2, mirror: 2, 'quarter-left': 1, 'quarter-right': 1, shrink: 1, grow: 1, mousehole: 1.5, loop: 1, trapdoor: 1, window: 1 },
    mats: W => ({ ...common(W), floor: texm(W, 'stone_floor'), wall: texm(W, 'plaster'), ceil: texm(W, 'plaster', { color: [0.9, 0.88, 0.84] }),
      trim: texm(W, 'walnut'), accent: W.mat([0.62, 0.18, 0.12], 0, { gloss: 0.3 }), wood: texm(W, 'walnut'), stone: texm(W, 'stone_floor'),
      metal: texm(W, 'metal'), books: books(W, 0.02), open: texm(W, 'cobbles'), alt: texm(W, 'parquet') }),
  },
  baths: {
    name: 'Baths and greenhouse', lamp: [1.0, 1.0, 1.05], ambient: 0.26,
    furnish: { baths: 4, greenhouse: 3, colonnade: 2, gallery: 1 },
    joins: { arch: 3, door: 2, shrink: 2, grow: 2, mirror: 2, 'quarter-left': 1, 'quarter-right': 1, pocket: 1, mousehole: 1, loop: 1.5, trapdoor: 1, window: 1.5 },
    mats: W => ({ ...common(W), floor: texm(W, 'terrazzo'), wall: texm(W, 'marble'), ceil: texm(W, 'marble', { color: [0.95, 0.95, 0.95] }),
      trim: texm(W, 'mosaic'), accent: W.mat([0.1, 0.45, 0.5], 0, { gloss: 0.6 }), wood: texm(W, 'walnut'), stone: texm(W, 'marble', { gloss: 0.3 }),
      metal: texm(W, 'metal', { color: [0.7, 0.85, 0.75] }), books: books(W, 0.5), open: texm(W, 'mosaic'), alt: texm(W, 'mosaic') }),
  },
  brutalist: {
    name: 'Brutalist atrium', lamp: [0.9, 0.97, 1.2], ambient: 0.24,
    furnish: { gallery: 3, colonnade: 2.5, courtyard: 2, stairwell: 1, baths: 1 },
    joins: { door: 2, arch: 2, 'quarter-left': 2, 'quarter-right': 2, landing: 2, grow: 1.5, shrink: 1, mirror: 1, mousehole: 1, loop: 1.5, trapdoor: 1.5, window: 1, pocket: 1 },
    mats: W => ({ ...common(W), floor: texm(W, 'concrete_floor'), wall: texm(W, 'board_concrete'), ceil: texm(W, 'board_concrete', { color: [0.85, 0.85, 0.85] }),
      trim: texm(W, 'metal'), accent: W.mat([0.85, 0.42, 0.1], 0, { gloss: 0.4 }), wood: texm(W, 'walnut'), stone: texm(W, 'board_concrete'),
      metal: texm(W, 'metal'), books: books(W, 0.1), open: texm(W, 'concrete_floor'), alt: texm(W, 'terrazzo') }),
  },
  rooftops: {
    name: 'Rooftops and courtyards', lamp: [1.2, 1.0, 0.78], ambient: 0.3,
    furnish: { rooftop: 4, courtyard: 3, greenhouse: 1.5, stairwell: 1.5, library: 1 },
    joins: { door: 3, arch: 1.5, trapdoor: 2, landing: 2, pocket: 2, 'quarter-left': 1, 'quarter-right': 1, shrink: 1, grow: 1, mousehole: 1, mirror: 1, loop: 1, window: 1.5 },
    mats: W => ({ ...common(W), floor: texm(W, 'parquet'), wall: texm(W, 'brick'), ceil: texm(W, 'plaster'),
      trim: texm(W, 'walnut'), accent: W.mat([0.2, 0.3, 0.55], 0, { gloss: 0.3 }), wood: texm(W, 'walnut'), stone: texm(W, 'brick'),
      metal: texm(W, 'metal'), books: books(W, 0.7), open: texm(W, 'cobbles'), alt: texm(W, 'roof_tiles') }),
  },
};
