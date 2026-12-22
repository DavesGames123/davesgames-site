// ============================================================================
//  TIMEPIECE RANDOMIZER  ·  tests-model.mjs — node tests-model.mjs
// ────────────────────────────────────────────────────────────────────────────
//  Builds whole pieces (movement, case, dial, hands) in node with the vendor
//  three.js and a stub canvas, for seeds of every type:
//    every build runs; no NaN position or normal; no empty geometry; the
//    case parts (not strap or lid) stay within 1.35 dims.R in x and y; a
//    turned band faces outward; a dome faces the viewer.
//  The default run is small. SEEDS=n builds n of each type and every style.
// ============================================================================
import { register } from 'node:module';
const V = new URL('../../vendor/three@0.160.0/', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){if(s==='three')return n(${JSON.stringify(V + 'build/three.module.js')},c);if(s.startsWith('three/addons/'))return n(${JSON.stringify(V + 'examples/jsm/')}+s.slice(13),c);return n(s,c)}`));
const noop = new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : noop, apply: () => noop, set: () => true });
globalThis.document = { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => noop }) };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.Image = class { set src(v) {} addEventListener() {} };

const THREE = await import('three');
const Gen = await import('./generator.js');
const { caseDims } = await import('./dims.js');
const { buildCase } = await import('./cases/index.js');
const { loft, dome } = await import('./cases/parts.js');
const { createBuild } = await import('../watch-movement/kit.js');
const { loadCalibre } = await import('../watch-movement/calibres/index.js');

let pass = 0, fail = 0;
const ok = (c, name, info = '') => { if (c) pass++; else fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); };

export async function buildPiece(seed, type) {
  const spec = Gen.makeSpec(seed, { type }), cal = await loadCalibre(spec.movement.calibre);
  const dims = caseDims(spec, cal), B = createBuild({ palette: Gen.TYPES[type].palette?.(spec) || {} });
  const scene = await import(`../watch-movement/scenes/${spec.movement.calibre}.js`);
  scene.build(B, cal, { noDial: dims.noDial, dialPaint: dims.paint, hands: dims.hands, hide: dims.hide });
  const kase = buildCase(B, spec, cal, dims);
  B.root.updateMatrixWorld(true);
  return { spec, B, dims, kase };
}
{
  const mesh = { mesh: g => new THREE.Mesh(g) };
  const [m] = loft(mesh, 10, [{ r: 5, z: 0 }, { r: 10, z: 0 }, { r: 10, z: 2 }, { r: 5, z: 2 }]);
  const p = m.geometry.attributes.position, n = m.geometry.attributes.normal;
  let out = 0, seen = 0;
  for (let i = 0; i < p.count; i++) if (Math.abs(n.getZ(i)) < 0.1 && Math.hypot(p.getX(i), p.getY(i)) > 9) { seen++; if (n.getX(i) * p.getX(i) + n.getY(i) * p.getY(i) > 0) out++; }
  ok(seen > 0 && out === seen, 'a turned band faces outward', `${out}/${seen}`);
  const d = dome(mesh, 10, 1, 0).geometry;
  let back = 0;
  for (let i = 0; i < d.attributes.normal.count; i++) if (d.attributes.normal.getZ(i) > 0.3) back++;
  ok(back === 0, 'a dome faces the viewer');
}
{
  const { faceted, indexShapes, DIAL_RELIEF } = await import('./detail.js');
  let inward = 0;
  for (const numerals of ['baton', 'applied', 'dots', 'arrow', 'triangle']) for (const s of indexShapes({ numerals, track: 'minutes', seconds: 'none' }, 20)) {
    const g = faceted(s.outline, s.p0, s.p1, 0, 0.3), p = g.attributes.position;
    let v = 0;
    for (let i = 0; i < p.count; i += 3) { const a = new THREE.Vector3().fromBufferAttribute(p, i), b = new THREE.Vector3().fromBufferAttribute(p, i + 1), c = new THREE.Vector3().fromBufferAttribute(p, i + 2); v += a.dot(b.cross(c)); }
    if (!(v > 0)) inward++;
  }
  ok(inward === 0, 'applied indices are solids that face outward', String(inward));
  let n = 0;
  for (const numerals of Gen.NUMERALS.filter((_, i) => process.env.SEEDS || i % 3 === 0)) { const { B } = await buildPiece('h' + n++, 'wrist'); B.dispose(); }
  for (const h of Gen.HAND_STYLES.filter((_, i) => process.env.SEEDS || i % 3 === 0)) {
    let i = 0; while (Gen.makeSpec(h + i).face.handStyle !== h) i++;
    const { B } = await buildPiece(h + i, Gen.makeSpec(h + i).type); B.dispose();
  }
  ok(true, `pieces build for a sample of hand styles (SEEDS set: all ${Gen.HAND_STYLES.length})`, Object.keys(DIAL_RELIEF).length + ' dial reliefs');
}
const N = +(process.env.SEEDS || 1);          // per type; SEEDS=6 for a wider run
const MARGIN = 1.35;
for (const type of Object.keys(Gen.TYPES)) {
  const bad = [];
  let worst = 0;
  for (let i = 0; i < N; i++) {
    try {
      const { B, dims, kase } = await buildPiece(`m${i}`, type);
      B.root.traverse(o => {
        if (!o.isMesh || o.userData.live) return;
        const g = o.geometry, p = g.attributes.position;
        if (!p || !p.count) { if (!o.frustumCulled) return; bad.push(`m${i} empty ${o.userData.part}`); return; }
        for (const a of [p, g.attributes.normal]) if (a && a.array.some(v => !Number.isFinite(v))) { bad.push(`m${i} NaN ${o.userData.part}`); break; }
      });
      // every case part stays within MARGIN times the camera fit radius
      for (const id of kase.toggles) {
        if (id === 'strap' || id === 'lid' || !B.parts[id]) continue;
        const b = new THREE.Box3().setFromObject(B.parts[id].holder), r = Math.max(-b.min.x, b.max.x, -b.min.y, b.max.y) / dims.R;
        worst = Math.max(worst, r);
        if (r > MARGIN) bad.push(`m${i} ${id} outside ${r.toFixed(2)} R`);
      }
      B.dispose();
    } catch (e) { bad.push(`m${i} ${e.message}`); }
  }
  ok(bad.length === 0, `${type}: ${N} pieces build clean`, `widest part ${worst.toFixed(2)} R; ` + [...new Set(bad)].slice(0, 4).join('; '));
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
