// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  engine/pack.js - GPU buffer layouts
// ----------------------------------------------------------------------------
//  Prims and portals keep the v1 layouts (world.js packPrims, packPortals):
//  the new kinds are new values of c.w only. Materials and lights grow:
//    Mat   12 floats  col.rgb + pattern | emit, gloss, cell, layer | tile, bump, 0, 0
//          layer: texture array layer (-1 = no texture, the v1 pattern is used)
//          tile: metres per texture repeat (at prim scale ps = 1)
//    Light  8 floats  p.xyz + range | col.rgb + radius (soft shadows when still)
//  A material names its texture by pack id (mat.tex = 'brick'); layerOf maps
//  the id to the layer that the renderer loaded (manifest order).
//
//  grep -n targets: FLOATS_MAT2  FLOATS_LIGHT2  export function packMats2
//    export function packLights2  export function texMat
// ============================================================================
export { packPrims, packPortals, FLOATS_PRIM, FLOATS_PORTAL } from '../../non-euclidean/world.js';

export const FLOATS_MAT2 = 12;
export const FLOATS_LIGHT2 = 8;

export function packMats2(mats, layerOf = () => -1) {
  const a = new Float32Array(Math.max(1, mats.length) * FLOATS_MAT2);
  mats.forEach((m, i) => {
    const layer = m.tex != null ? layerOf(m.tex) : -1;
    a.set([m.color[0], m.color[1], m.color[2], m.pattern || 0, m.emit || 0, m.gloss || 0, m.cell || 1, layer,
      m.tile || 2, m.bump == null ? 1 : m.bump, 0, 0], i * FLOATS_MAT2);
  });
  return a;
}
export function packLights2(lights) {
  const a = new Float32Array(Math.max(1, lights.length) * FLOATS_LIGHT2);
  lights.forEach((l, i) => a.set([l.p[0], l.p[1], l.p[2], l.range, l.color[0], l.color[1], l.color[2], l.radius || 0], i * FLOATS_LIGHT2));
  return a;
}
// add a textured material to a v1 World (mats are shared by key)
export function texMat(world, tex, { color = [1, 1, 1], tile = null, gloss = 0, emit = 0, bump = 1 } = {}) {
  const k = 'tex|' + tex + '|' + color.map(v => v.toFixed(3)).join(',') + '|' + tile + '|' + gloss + '|' + emit + '|' + bump;
  if (world._matKey.has(k)) return world._matKey.get(k);
  world.mats.push({ color: color.slice(), pattern: 0, emit, gloss, cell: 1, tex, tile, bump });
  world._matKey.set(k, world.mats.length - 1);
  return world.mats.length - 1;
}
