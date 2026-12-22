// ============================================================================
//  TIMEPIECE RANDOMIZER  ·  tests-straps.mjs — checks for wrist straps
// ────────────────────────────────────────────────────────────────────────────
//  tests.mjs imports this. It builds the wrist case (no movement needed) in
//  node with the vendor three.js, for one seed of each strap and case shape:
//    the strap meets the lugs: each end piece is 0 to 0.1 mm clear of both
//    lug faces; bracelet end links clear the case flank by 0 to 0.6 mm;
//    no strap face fights a strap or case face over more than 0.5 mm2
//    (the --min of tools/zfight-check.mjs); a seed builds the same strap.
// ============================================================================
import { register } from 'node:module';
const V = new URL('../../vendor/three@0.160.0/', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){if(s==='three')return n(${JSON.stringify(V + 'build/three.module.js')},c);if(s.startsWith('three/addons/'))return n(${JSON.stringify(V + 'examples/jsm/')}+s.slice(13),c);return n(s,c)}`));
const noop = new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : noop, apply: () => noop, set: () => true });
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => noop }) };
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });

const THREE = await import('three');
const Gen = await import('./generator.js');
const { caseDims } = await import('./dims.js');
const { build, caseOutline } = await import('./cases/wrist.js');
const { flankY } = await import('./cases/straps.js');
const { createBuild } = await import('../watch-movement/kit.js');
const { loadCalibre } = await import('../watch-movement/calibres/index.js');

async function wrist(seed) {
  const spec = Gen.makeSpec(seed, { type: 'wrist' }), cal = await loadCalibre(spec.movement.calibre);
  const B = createBuild({ palette: Gen.TYPES.wrist.palette(spec) });
  build(B, spec, cal, caseDims(spec, cal), -4, 4);
  B.root.updateMatrixWorld(true);
  return { spec, B };
}
// world triangles of the case and strap parts
function triangles(B) {
  const out = [], v = new THREE.Vector3(), M = new THREE.Matrix4(), I = new THREE.Matrix4();
  let mesh = 0;
  B.root.traverse(o => {
    if (!o.isMesh || (o.userData.part !== 'strap' && o.userData.part !== 'case')) return;
    const p = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : p.count;
    mesh++;
    for (let k = 0; k < (o.isInstancedMesh ? o.count : 1); k++) {
      M.copy(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(k, I); M.multiply(I); }
      for (let i = 0; i + 2 < n; i += 3) {
        const [a, b, c] = [0, 1, 2].map(j => v.fromBufferAttribute(p, ix ? ix.getX(i + j) : i + j).applyMatrix4(M).clone());
        const nn = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)), area = nn.length() / 2;
        if (area < 1e-6) continue;
        out.push({ t: new THREE.Triangle(a, b, c), n: nn.normalize(), area, strap: o.userData.part === 'strap', id: mesh });
      }
    }
  });
  return out;
}
// the strap area that lies in another face within eps and faces the same way
function fightArea(tris, eps = 0.012, h = 1.5) {
  const G = new Map(), key = (x, y, z) => `${x},${y},${z}`;
  tris.forEach(t => {
    const lo = new THREE.Vector3().copy(t.t.a).min(t.t.b).min(t.t.c).subScalar(eps).divideScalar(h).floor();
    const hi = new THREE.Vector3().copy(t.t.a).max(t.t.b).max(t.t.c).addScalar(eps).divideScalar(h).floor();
    for (let x = lo.x; x <= hi.x; x++) for (let y = lo.y; y <= hi.y; y++) for (let z = lo.z; z <= hi.z; z++) { const k = key(x, y, z); if (!G.has(k)) G.set(k, []); G.get(k).push(t); }
  });
  let area = 0;
  const q = new THREE.Vector3(), f = new THREE.Vector3(), bc = new THREE.Vector3();
  for (const t of tris) {
    if (!t.strap) continue;
    const { a, b, c } = t.t, N = Math.min(16, Math.max(1, Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / 0.5)));
    for (let i = 0; i < N; i++) for (let j = 0; i + j < N; j++) {
      const u = (i + 1 / 3) / N, w = (j + 1 / 3) / N;
      q.set(0, 0, 0).addScaledVector(a, 1 - u - w).addScaledVector(b, u).addScaledVector(c, w);
      const hit = (G.get(key(Math.floor(q.x / h), Math.floor(q.y / h), Math.floor(q.z / h))) || []).some(s => {
        if (s === t || s.n.dot(t.n) < 0.95) return false;
        const d = f.copy(q).sub(s.t.a).dot(s.n);
        if (Math.abs(d) > eps) return false;
        s.t.getBarycoord(f.copy(q).addScaledVector(s.n, -d), bc);
        return Math.min(bc.x, bc.y, bc.z) > 1e-5;
      });
      if (hit) { area += t.area / (N * (N + 1) / 2); if (process.env.DBG) console.log("HIT", t.id, q.toArray().map(x => x.toFixed(2)).join()); }
    }
  }
  return area;
}
const digest = B => triangles(B).map(t => [t.t.a, t.t.b, t.t.c].map(v => v.toArray().map(x => x.toFixed(4))).join()).join(';');

export default async function strapTests(ok) {
  // the first seed of each strap and case shape
  const seeds = new Map();
  for (let i = 0; i < 400 && seeds.size < 12; i++) {
    const c = Gen.makeSpec('w' + i, { type: 'wrist' }).case, k = c.strap + ' ' + c.shape;
    if (!seeds.has(k)) seeds.set(k, 'w' + i);
  }
  const gaps = [], flank = [], fight = [];
  let determinism = true;
  for (const [name, seed] of seeds) {
    const { spec, B } = await wrist(seed);
    const lug = { 1: Infinity, '-1': Infinity }, ends = [], v = new THREE.Vector3();
    B.root.traverse(o => {
      if (!o.isMesh) return;
      const p = o.geometry.attributes.position;
      if (o.userData.lug) for (let i = 0; i < p.count; i++) lug[o.userData.lug] = Math.min(lug[o.userData.lug], Math.abs(v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).x));
      if (o.userData.strapEnd) ends.push(o);
    });
    const half = { 1: 0, '-1': 0 };
    for (const o of ends) {
      const sy = o.userData.strapEnd, p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
        half[sy] = Math.max(half[sy], Math.abs(v.x));
      }
    }
    for (const sy of [1, -1]) gaps.push({ name, gap: lug[sy] - half[sy] });
    if (spec.case.strap === 'bracelet') {
      // the outline as cases/wrist.js draws it, from the case's own radius
      const Ro = +B.root.userData.caseR, out = caseOutline(spec.case.shape, Ro);
      for (const o of ends) {
        const sy = o.userData.strapEnd, p = o.geometry.attributes.position;
        let near = Infinity;
        for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); near = Math.min(near, sy * v.y - flankY(out, v.x, sy) - 0.18); }
        flank.push({ name, gap: near });
      }
    }
    const area = fightArea(triangles(B));
    fight.push({ name, area });
    const again = await wrist(seed);
    if (digest(B) !== digest(again.B)) determinism = false;
    B.dispose(); again.B.dispose();
  }
  const range = a => `${Math.min(...a).toFixed(3)} to ${Math.max(...a).toFixed(3)} mm`;
  ok(seeds.size === 12, 'wrist: every strap kind on every case shape is checked', `${seeds.size} of 12`);
  ok(gaps.every(g => g.gap >= 0 && g.gap <= 0.1), 'strap ends meet the lugs', `gap ${range(gaps.map(g => g.gap))}`);
  ok(flank.length > 0 && flank.every(g => g.gap >= 0 && g.gap <= 0.6), 'bracelet end links follow the case flank', `clearance ${range(flank.map(g => g.gap))}`);
  const worst = fight.reduce((a, b) => b.area > a.area ? b : a);
  ok(worst.area <= 0.5, 'no strap z-fight above 0.5 mm2', `worst ${worst.area.toFixed(2)} mm2 (${worst.name})`);
  ok(determinism, 'the same seed builds the same strap');
}
