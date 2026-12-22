// ============================================================================
//  TYPEWRITER MECHANISM  ·  kit.js — materials and mesh helpers for scene.js
// ----------------------------------------------------------------------------
//  createBuild() gives scene.js a root group and small helpers: mat() makes a
//  named, cached physically based material from a class in MAT_DEF; add() puts
//  a mesh in a group and tags it with a part id so main.js can label, hide or
//  fade parts; rod() poses a unit cylinder between two points. All textures
//  are made here from numbers (no image files). Units are millimetres, y is
//  up, +z is the typist side. Also the shape tools/zfight-check.mjs expects.
//  GREP MAP:  MAT_DEF . noiseTex . createBuild . mat . add . merged . rod . setRod
// ============================================================================
import * as THREE from 'three';

export function setRod(m, a, b) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length() || 1e-6;
  m.position.copy(a).addScaledVector(d, 0.5);
  const r = m.userData.rad || 1; m.scale.set(r, len, r);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len));
  if (m.userData.roll) m.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), m.userData.roll));   // roll about its own axis so facets of neighbours differ
}

// one entry per material class; `phys` picks MeshPhysicalMaterial
export const MAT_DEF = {
  enamel: { color: 0x0f3a33, roughness: 0.38, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.07, phys: true },
  black:  { color: 0x0c0d0f, roughness: 0.34, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1, phys: true },
  nickel: { color: 0xd8d4ca, roughness: 0.26, metalness: 1 },
  chrome: { color: 0xf0f2f4, roughness: 0.09, metalness: 1 },
  steel:  { color: 0xaeb3bb, roughness: 0.34, metalness: 1 },
  blued:  { color: 0x506286, roughness: 0.27, metalness: 1 },
  brass:  { color: 0xc8a057, roughness: 0.3, metalness: 1 },
  cast:   { color: 0x64666b, roughness: 0.62, metalness: 0.75, grain: 6 },
  rubber: { color: 0x1a1a1d, roughness: 0.86, metalness: 0, grain: 12 },
  felt:   { color: 0x5e2420, roughness: 1, metalness: 0, grain: 18 },
  ivory:  { color: 0xffffff, roughness: 0.55, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, phys: true },
  ribbon: { color: 0xffffff, roughness: 0.72, metalness: 0, weave: true },
};

// a small tiling height map: random grain, or a plain weave
export function noiseTex(n = 64, weave = false, repeat = 4) {
  const d = new Uint8Array(n * n * 4);
  let s = 12345;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    s = (s * 1103515245 + 12345) >>> 0;
    const r = (s >>> 16) & 255;
    const v = weave ? (((x >> 1) + (y >> 1)) & 1 ? 200 : 60) + (r >> 3) : 96 + (r >> 1);
    d.set([v, v, v, 255], (y * n + x) * 4);
  }
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export function createBuild() {
  const root = new THREE.Group();
  const mats = {};
  const parts = {};   // part id -> [meshes]
  const rodGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
  const tag = (mesh, part) => { if (part) { mesh.userData.part = part; (parts[part] ||= []).push(mesh); } mesh.castShadow = mesh.receiveShadow = true; };
  const B = {
    root, mats, parts, THREE,
    // id names the instance (so one part can glow alone), cls is the MAT_DEF class
    mat(id, cls = id, extra = {}) {
      if (mats[id]) return mats[id];
      const { phys, grain, weave, ...def } = MAT_DEF[cls] || MAT_DEF.steel;
      const o = { ...def, ...extra };
      if (grain) { o.bumpMap = noiseTex(64, false, grain); o.bumpScale = 0.6; }
      if (weave) { o.bumpMap = noiseTex(64, true, 1); o.bumpMap.repeat.set(60, 2); o.bumpScale = 0.5; }
      mats[id] = phys ? new THREE.MeshPhysicalMaterial(o) : new THREE.MeshStandardMaterial(o);
      return mats[id];
    },
    add(parent, geo, m, part, x = 0, y = 0, z = 0) {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      tag(mesh, part);
      parent.add(mesh);
      return mesh;
    },
    // non-indexed copies, so boxes, cylinders and extrusions merge into one geometry
    merged(list) {
      const gs = list.map(g => g.index ? g.toNonIndexed() : g), out = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv']) {
        const size = gs[0].attributes[name].itemSize, arr = new Float32Array(gs.reduce((a, g) => a + g.attributes[name].array.length, 0));
        let at = 0; for (const g of gs) { arr.set(g.attributes[name].array, at); at += g.attributes[name].array.length; }
        out.setAttribute(name, new THREE.BufferAttribute(arr, size));
      }
      return out;
    },
    box(parent, w, h, d, m, part, x, y, z) { return B.add(parent, new THREE.BoxGeometry(w, h, d), m, part, x, y, z); },
    cyl(parent, r, len, m, part, x, y, z, axis = 'y', seg = 20) {
      const mesh = B.add(parent, new THREE.CylinderGeometry(r, r, len, seg), m, part, x, y, z);
      if (axis === 'x') mesh.rotation.z = Math.PI / 2; else if (axis === 'z') mesh.rotation.x = Math.PI / 2;
      return mesh;
    },
    rod(parent, r, m, part) {
      const mesh = new THREE.Mesh(rodGeo, m);
      mesh.scale.set(r, 1, r);
      mesh.userData.rad = r;
      tag(mesh, part);
      parent.add(mesh);
      return mesh;
    },
  };
  return B;
}
export { setRod as poseRod };
