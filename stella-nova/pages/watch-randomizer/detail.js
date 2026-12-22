// ============================================================================
//  TIMEPIECE RANDOMIZER  ·  detail.js — finishes added after a case is built
// ────────────────────────────────────────────────────────────────────────────
//  addDetail(B, spec, dims, o) works on every case type:
//    dial ...... a normal map for the base (sunray, guilloche, clous,
//                tapisserie, linen, brushed, grain) and a lacquer or enamel
//                gloss; applied faceted indices in metal for the baton,
//                applied, dots, arrow and triangle styles
//    hands ..... a ridged spine, so a solid hand has two facets
//    glass ..... a blue anti-reflective tint (iridescence on fine pointers)
//    leather ... a pebble grain normal map
//  Textures are DataTextures (no canvas), cached and never disposed.
//
//  GREP MAP
//    function normalTex ....... height function -> tangent normal map
//    const DIAL_RELIEF ........ base -> relief
//    function faceted ......... one roof-topped index
//    function addDetail ....... the pass
// ============================================================================
import * as THREE from 'three';
const TAU = Math.PI * 2;
const cache = new Map();

// h(u, v) in [0, 1]^2 gives a height; k is its strength
function normalTex(key, n, h, k, wrap) {
  if (cache.has(key)) return cache.get(key);
  const H = new Float32Array(n * n), d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) H[y * n + x] = h(x / n, y / n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (H[y * n + (x + 1) % n] - H[y * n + (x + n - 1) % n]) * k, dy = (H[((y + 1) % n) * n + x] - H[((y + n - 1) % n) * n + x]) * k;
    const l = Math.hypot(dx, dy, 1), i = (y * n + x) * 4;
    d[i] = 127.5 - 127.5 * dx / l; d[i + 1] = 127.5 - 127.5 * dy / l; d[i + 2] = 127.5 + 127.5 / l; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  cache.set(key, t);
  return t;
}
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const polarH = f => (u, v) => { const x = u - 0.5, y = v - 0.5; return f(Math.hypot(x, y) * 2, Math.atan2(y, x)); };
const saw = x => Math.abs((x % 1 + 1) % 1 - 0.5) * 2;
const pebble = (u, v) => 0.5 + 0.25 * Math.sin(u * TAU * 9 + 2 * Math.sin(v * TAU * 5)) * Math.sin(v * TAU * 9 + 2 * Math.cos(u * TAU * 4)) + 0.2 * hash(Math.floor(u * 64), Math.floor(v * 64));
// [height, strength]; the dial maps cover the whole dial once
export const DIAL_RELIEF = {
  sunray: [polarH((r, a) => hash(Math.floor((a / TAU + 0.5) * 540), 3) * Math.min(1, r * 3)), 1.2],
  'silver-guilloche': [polarH((r, a) => r < 0.62 ? saw(r * 30 + 0.35 * Math.sin(a * 36)) : saw(r * 70)), 1.6],
  'breguet-guilloche': [polarH((r, a) => r < 0.6 ? saw(r * 26 + 0.5 * Math.sin(a * 24 + Math.floor(r * 26) * Math.PI)) : 0), 1.8],
  clous: [(u, v) => 1 - Math.max(saw(u * 40), saw(v * 40)), 3],
  tapisserie: [(u, v) => Math.min(1, 3 * (1 - Math.max(saw(u * 30), saw(v * 30)))), 2],
  linen: [(u, v) => saw(u * 84) * (hash(Math.floor(u * 84), 1) + 0.4) + saw(v * 84) * (hash(1, Math.floor(v * 84)) + 0.4), 0.5],
  brushed: [(u, v) => hash(Math.floor(u * 400), 7) + 0.2 * hash(Math.floor(u * 400), Math.floor(v * 6)), 0.7],
  grain: [(u, v) => hash(Math.floor(u * 512), Math.floor(v * 512)), 0.45],
};
const GRAINED = new Set(['opaline', 'two-tone', 'tropical', 'slate', 'salmon']);
const reliefFor = base => base.startsWith('sunray') ? 'sunray' : DIAL_RELIEF[base] ? base : GRAINED.has(base) ? 'grain' : null;

export const APPLIED = new Set(['applied', 'baton', 'dots', 'arrow', 'triangle']);
const LIGHT_DIAL = b => !['black', 'slate', 'sunray-blue', 'sunray-green', 'tropical', 'lacquer', 'clous', 'tapisserie'].includes(b);

// a prism on a plan outline [[x, y], ...]: walls, then facets up to a ridge
// from p0 to p1 (the top is toward -z)
export function faceted(outline, p0, p1, z, h) {
  const pos = [], n = outline.length, mid = z - h * 0.45, top = z - h;
  let area = 0;
  for (let i = 0; i < n; i++) { const a = outline[i], b = outline[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const o = area > 0 ? outline : [...outline].reverse();
  const near = q => Math.hypot(q[0] - p0[0], q[1] - p0[1]) <= Math.hypot(q[0] - p1[0], q[1] - p1[1]) ? p0 : p1;
  // seen from -z a counter-clockwise outline is clockwise, hence the order
  const tri = (a, b, c) => pos.push(...a, ...c, ...b);
  for (let i = 0; i < n; i++) {
    const a = o[i], b = o[(i + 1) % n], ra = near(a), rb = near(b);
    tri([a[0], a[1], z], [b[0], b[1], z], [b[0], b[1], mid]);
    tri([a[0], a[1], z], [b[0], b[1], mid], [a[0], a[1], mid]);
    tri([a[0], a[1], mid], [b[0], b[1], mid], [rb[0], rb[1], top]);
    if (ra !== rb) tri([a[0], a[1], mid], [rb[0], rb[1], top], [ra[0], ra[1], top]);
    else if (ra !== a) tri([a[0], a[1], mid], [rb[0], rb[1], top], [ra[0], ra[1], top]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(pos.filter((_, i) => i % 3 < 2), 2));
  g.computeVertexNormals();
  return g;
}

// the outlines of the indices, at the places dials.js would paint them.
// Seen from the dial +x is 9, so x is mirrored.
export function indexShapes(face, R) {
  const out = [], rn = ['fivemin', 'tachymeter', 'pulsometer'].includes(face.track) ? 0.68 : 0.75, style = face.numerals;
  for (let i = 0; i < 12; i++) {
    if (i === 6 && (face.seconds === 'small' || face.seconds === 'aperture')) continue;
    const t = i / 12 * TAU, big = i % 3 === 0;
    const P = (x, r) => [-(Math.sin(t) * r + Math.cos(t) * x), Math.cos(t) * r - Math.sin(t) * x];
    const add = (pts, r0, r1, x = 0) => out.push({ outline: pts.map(([px, r]) => P(px + x, r)), p0: P(x, r0), p1: P(x, r1) });
    if (style === 'dots') {
      const r = R * (big ? 0.045 : 0.03), c = P(0, R * rn);
      out.push({ outline: Array.from({ length: 16 }, (_, k) => [c[0] + r * Math.cos(k / 16 * TAU), c[1] + r * Math.sin(k / 16 * TAU)]), p0: c, p1: c });
    } else if (style === 'arrow' || style === 'triangle') {
      const r0 = R * (rn + 0.1), h = R * (big ? 0.16 : 0.12), w = R * (style === 'arrow' ? (big ? 0.05 : 0.035) : (big ? 0.09 : 0.06));
      if (style === 'arrow') add([[-w / 2, r0], [w / 2, r0], [w * 0.15, r0 - h], [-w * 0.15, r0 - h]], r0 - h * 0.15, r0 - h * 0.85);
      else add([[-w / 2, r0], [w / 2, r0], [0, r0 - h * (i ? 0.8 : 1.2)]], r0 - h * 0.25, r0 - h * 0.5);
    } else {
      const w = R * (big ? 0.042 : 0.028) * (style === 'applied' ? 1.25 : 1), h = R * (big ? 0.16 : 0.12), r0 = R * (rn + 0.11);
      for (const x of i === 0 && style === 'applied' ? [-w * 0.8, w * 0.8] : [0]) add([[-w / 2, r0 - h], [w / 2, r0 - h], [w / 2, r0], [-w / 2, r0]], r0 - h + w * 0.45, r0 - w * 0.45, x);
    }
  }
  return out;
}

const SOLID = new Set(['dauphine', 'alpha', 'sword', 'pencil', 'baton', 'leaf', 'lance', 'feuille', 'syringe', 'arrow', 'plongeur']);

export function addDetail(B, spec, dims, o = {}) {
  const f = spec.face, dial = B.parts.dial;
  let face = null;
  if (dial) dial.holder.traverse(m => { if (m.isMesh && m.userData.dialMat) face = m; });
  if (face && !dims.ownFace) {
    const mat = face.userData.dialMat, R = dims.dialR, key = reliefFor(f.base);
    if (key) {
      const [h, k] = DIAL_RELIEF[key], t = normalTex('dial-' + key, o.coarse ? 512 : 1024, h, k, false).clone();
      t.repeat.set(1 / (2 * R), 1 / (2 * R)); t.offset.set(0.5, 0.5);
      mat.normalMap = t; mat.normalScale = new THREE.Vector2(0.55, 0.55);
      mat.userData.ownMap = t;
    }
    const metal = f.base.startsWith('sunray') || f.base === 'brushed';
    if (metal) Object.assign(mat, { metalness: 0.55, roughness: 0.34 });
    else if (['enamel', 'cream', 'lacquer', 'cartouche', 'cloisonne'].includes(f.base)) mat.roughness = 0.22;
    else { mat.clearcoat = 0.3; mat.roughness = 0.52; }
    if (APPLIED.has(f.numerals)) {
      const z = face.geometry.attributes.position.getZ(0), h = Math.min(0.3, Math.max(0.16, R * 0.012));
      const name = f.handColor === 'gold' ? 'gold' : LIGHT_DIAL(f.base) ? (f.handColor === 'blued' ? 'blued' : 'black') : 'polished';
      for (const s of indexShapes(f, R)) B.add(dial, B.mesh(faceted(s.outline, s.p0, s.p1, z - 0.004, h), name));
    }
  }
  if (!dims.ownFace && SOLID.has(f.handStyle)) for (const id of ['hourHand', 'minuteHand']) {
    const p = B.parts[id];
    if (!p || p.removed) continue;
    let big = null, len = 0;
    p.root.traverse(m => {
      if (!m.isMesh) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      if (m.geometry.boundingBox.max.y > len) { len = m.geometry.boundingBox.max.y; big = m; }
    });
    if (!big) continue;
    const bb = big.geometry.boundingBox, w = Math.min(len * 0.022, (bb.max.x - bb.min.x) * 0.3);
    const g = faceted([[-w, len * 0.16], [w, len * 0.16], [w * 0.5, len * 0.62], [-w * 0.5, len * 0.62]], [0, len * 0.19], [0, len * 0.6], bb.min.z - 0.002, 0.07);
    const spine = B.mesh(g, big.userData.matName);
    spine.position.copy(big.position); spine.quaternion.copy(big.quaternion);
    B.add(p, spine);
    big.parent.add(spine);
  }
  const grain = normalTex('leather', 256, pebble, 2.2, true);
  for (const id in B.parts) for (const name in B.parts[id].mats) {
    const m = B.parts[id].mats[name];
    if (name === 'glass') {
      m.specularColor = new THREE.Color(0x9fb8ff); m.envMapIntensity = 1.5;
      if (!o.coarse) Object.assign(m, { iridescence: 0.35, iridescenceIOR: 1.32, iridescenceThicknessRange: [180, 260] });
    } else if (name === 'leather') {
      const t = grain.clone(); t.repeat.set(1 / 5, 1 / 5); m.normalMap = t; m.normalScale = new THREE.Vector2(0.7, 0.7); m.userData.ownMap = t;
    }
  }
}
// free the per-build texture clones (the cached images stay)
export function disposeDetail(B) {
  const mats = [];
  for (const id in B.parts) mats.push(...Object.values(B.parts[id].mats));
  for (const m of mats) m.userData?.ownMap?.dispose();
}
