// ============================================================================
//  TYPEWRITER MECHANISM  ·  kit.js — materials and mesh helpers for scene.js
// ----------------------------------------------------------------------------
//  createBuild() gives scene.js a root group and small helpers: mat() makes a
//  named, cached material; add() puts a mesh in a group and tags it with a
//  part id so main.js can label, hide or fade parts; rod() poses a unit
//  cylinder between two points. Units are millimetres, y is up, +z is the
//  typist side. Also the shape the tool tools/zfight-check.mjs expects.
//  GREP MAP:  createBuild . mat . add . rod . setRod . ghostable
// ============================================================================
import * as THREE from 'three';

export function setRod(m, a, b) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length() || 1e-6;
  m.position.copy(a).addScaledVector(d, 0.5);
  const r = m.userData.rad || 1; m.scale.set(r, len, r);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len));
  if (m.userData.roll) m.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), m.userData.roll));   // roll about its own axis so facets of neighbours differ
}

export function createBuild() {
  const root = new THREE.Group();
  const mats = {};
  const parts = {};   // part id -> [meshes]
  const rodGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
  const B = {
    root, mats, parts, THREE,
    mat(id, color, o = {}) {
      if (!mats[id]) mats[id] = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.55, metalness: o.metal ?? 0.35, side: o.side || THREE.FrontSide, emissive: 0x000000 });
      return mats[id];
    },
    add(parent, geo, m, part, x = 0, y = 0, z = 0) {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      if (part) { mesh.userData.part = part; (parts[part] ||= []).push(mesh); }
      parent.add(mesh);
      return mesh;
    },
    box(parent, w, h, d, m, part, x, y, z) { return B.add(parent, new THREE.BoxGeometry(w, h, d), m, part, x, y, z); },
    cyl(parent, r, len, m, part, x, y, z, axis = 'y') {
      const mesh = B.add(parent, new THREE.CylinderGeometry(r, r, len, 20), m, part, x, y, z);
      if (axis === 'x') mesh.rotation.z = Math.PI / 2; else if (axis === 'z') mesh.rotation.x = Math.PI / 2;
      return mesh;
    },
    rod(parent, r, m, part) {
      const mesh = new THREE.Mesh(rodGeo, m);
      mesh.scale.set(r, 1, r);
      mesh.userData.rad = r;
      if (part) { mesh.userData.part = part; (parts[part] ||= []).push(mesh); }
      parent.add(mesh);
      return mesh;
    },
  };
  return B;
}
export { setRod as poseRod };
