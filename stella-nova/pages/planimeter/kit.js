// ============================================================================
//  PLANIMETER  ·  kit.js — materials and mesh helpers for scene.js
// ----------------------------------------------------------------------------
//  createBuild() gives scene.js a root group, cached materials and small mesh
//  helpers. It is also the shape that tools/zfight-check.mjs expects.
//  GREP MAP:  createBuild . mat . add . box . cyl
// ============================================================================
import * as THREE from 'three';

export function createBuild() {
  const root = new THREE.Group(), mats = {};
  const B = {
    root, mats, THREE,
    mat(id, color, o = {}) {
      return mats[id] || (mats[id] = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.55, metalness: o.metal ?? 0.25, side: o.side || THREE.FrontSide,
        transparent: !!o.alpha, opacity: o.alpha ?? 1, depthWrite: o.alpha ? false : true, emissive: o.emissive || 0x000000 }));
    },
    add(parent, geo, m, x = 0, y = 0, z = 0) { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); parent.add(mesh); return mesh; },
    box(parent, w, h, d, m, x, y, z) { return B.add(parent, new THREE.BoxGeometry(w, h, d), m, x, y, z); },
    cyl(parent, r, len, m, x, y, z, seg = 28) { return B.add(parent, new THREE.CylinderGeometry(r, r, len, seg), m, x, y, z); },
  };
  return B;
}
