// ============================================================================
//  PHONEBOT PLAYGROUND  ·  scenery.js — floors, horizon and fog, per terrain
// ----------------------------------------------------------------------------
//  Draws the floor geoms of the physics model (ground.js) with procedural
//  canvas textures, a backdrop sphere around the camera and a fog of the
//  horizon colour, so the edge of the floor is never seen. The renderer's own
//  floor meshes are hidden (show.js). The plane moves with the robot in whole
//  metres, which is the texture tile, so the pattern stays still.
//    flat   lab floor: polished dark slabs with a 10 cm grid
//    slope  dusk yard: warm concrete, a plank ramp with hazard edges, hills
//    rough  night desert: sand, stone blocks, mountain ridges and stars
//
//  GREP MAP
//    export const LOOKS ............ colours for each terrain
//    function floorMaps ............ colour and roughness canvases (1 m tile)
//    function rampMaps ............. planks and hazard stripes
//    function skyCanvas ............ gradient and horizon silhouettes
//    function boxesGeometry ........ all boxes of a floor in one geometry
//    export function createScenery . -> { bind(R), frame(R), dispose() }
// ============================================================================
import { floorBoxes } from './ground.js';
import { seeded } from './terrain.js';

export const LOOKS = {
  flat: { horizon: '#1b2333', zenith: '#05070c', base: '#283043', line: 'rgba(130,175,255,0.22)', major: 'rgba(150,200,255,0.55)', rough: 0.34, metal: 0.25, block: [0.2, 0.23, 0.3] },
  slope: { horizon: '#4a3140', zenith: '#0b0e1e', base: '#4a4244', line: 'rgba(0,0,0,0.28)', major: 'rgba(0,0,0,0.5)', rough: 0.78, metal: 0.02, block: [0.35, 0.3, 0.28] },
  rough: { horizon: '#232a40', zenith: '#03040a', base: '#4b4136', line: null, major: null, rough: 0.9, metal: 0, block: [0.42, 0.36, 0.3] },
};
const PLANE = 40;                       // metres; the fog ends long before this

function speckle(g, S, r, n, light, dark, max) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = r() < 0.5 ? light : dark;
    const w = 1 + r() * max, x = r() * S, y = r() * S;
    g.fillRect(x, y, w, w);
  }
}
function floorMaps(make, kind, S) {
  const L = LOOKS[kind], map = make(S, S), rm = make(S, S);
  if (!map || !rm) return null;
  const g = map.getContext('2d'), q = rm.getContext('2d'), r = seeded(kind.length * 31);
  g.fillStyle = L.base; g.fillRect(0, 0, S, S);
  q.fillStyle = '#c8c8c8'; q.fillRect(0, 0, S, S);
  // soft blotches, wrapped so that the tile has no seam
  for (let i = 0; i < 46; i++) {
    const x = r() * S, y = r() * S, rad = S * (0.05 + r() * 0.16), up = r() < 0.5;
    for (let ox = -S; ox <= S; ox += S) for (let oy = -S; oy <= S; oy += S) {
      for (const [c, col] of [[g, up ? '255,255,255,0.05' : '0,0,0,0.09'], [q, up ? '255,255,255,0.35' : '0,0,0,0.3']]) {
        const gr = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
        gr.addColorStop(0, `rgba(${col})`); gr.addColorStop(1, `rgba(${col.slice(0, col.lastIndexOf(','))},0)`);
        c.fillStyle = gr; c.fillRect(x + ox - rad, y + oy - rad, 2 * rad, 2 * rad);
      }
    }
  }
  speckle(g, S, r, S * (kind === 'flat' ? 3 : 14), 'rgba(255,240,220,0.14)', 'rgba(0,0,0,0.25)', kind === 'rough' ? 3 : 1.4);
  if (L.line) {
    const lines = (step, col, w) => { g.fillStyle = col; for (let p = 0; p <= S + 1; p += step) { g.fillRect(p - w / 2, 0, w, S); g.fillRect(0, p - w / 2, S, w); } };
    if (kind === 'flat') { lines(S / 10, L.line, S / 512); lines(S / 2, L.major, S / 256); g.fillStyle = L.major; for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) { g.fillRect(i * S / 2 - S / 40, j * S / 2 - S / 512, S / 20, S / 256); g.fillRect(i * S / 2 - S / 512, j * S / 2 - S / 40, S / 256, S / 20); } }
    else lines(S / 2, L.line, S / 200);
  }
  return [map, rm];
}
function rampMaps(make, S) {
  const c = make(S, S); if (!c) return null;
  const g = c.getContext('2d'), r = seeded(17), n = 8, h = S / n;
  for (let i = 0; i < n; i++) {
    const t = r();
    g.fillStyle = `rgb(${150 + 34 * t | 0},${108 + 26 * t | 0},${68 + 18 * t | 0})`; g.fillRect(0, i * h, S, h);
    for (let k = 0; k < 70; k++) { g.fillStyle = r() < 0.5 ? 'rgba(70,40,20,0.22)' : 'rgba(255,215,160,0.14)'; g.fillRect(r() * S, i * h + r() * h, 20 + r() * S / 4, 1); }
    g.fillStyle = 'rgba(30,16,8,0.7)'; g.fillRect(0, i * h, S, 2);
    g.fillStyle = 'rgba(40,40,46,0.9)'; for (const x of [0.04, 0.54]) { g.beginPath(); g.arc(S * x, i * h + h / 2, S / 180, 0, 7); g.fill(); }
  }
  return c;
}
function skyCanvas(make, kind, W, H) {
  const c = make(W, H); if (!c) return null;
  const g = c.getContext('2d'), L = LOOKS[kind], r = seeded(5 + kind.length), mid = H / 2;
  const gr = g.createLinearGradient(0, 0, 0, mid);
  gr.addColorStop(0, L.zenith); gr.addColorStop(0.45, L.zenith); gr.addColorStop(1, L.horizon);
  g.fillStyle = L.horizon; g.fillRect(0, 0, W, H); g.fillStyle = gr; g.fillRect(0, 0, W, mid);
  if (kind !== 'flat') for (let i = 0; i < (kind === 'rough' ? 420 : 120); i++) { g.fillStyle = `rgba(220,230,255,${0.15 + r() * 0.6})`; g.fillRect(r() * W, r() * H * 0.36, 1.5, 1.5); }
  if (kind === 'flat') {
    // tall soft light panels of a studio wall
    for (let i = 0; i < 12; i++) {
      const x = (i + 0.5) * W / 12, w = W / 90, top = mid - H * 0.2;
      const p = g.createLinearGradient(0, top, 0, mid);
      p.addColorStop(0, 'rgba(120,170,255,0)'); p.addColorStop(0.55, i % 3 ? 'rgba(120,170,255,0.20)' : 'rgba(240,163,94,0.28)'); p.addColorStop(1, 'rgba(120,170,255,0)');
      g.fillStyle = p; g.fillRect(x - w, top, 2 * w, mid - top); g.fillRect(x - w / 4, top, w / 2, mid - top);
    }
  } else {
    if (kind === 'slope') { const sun = g.createRadialGradient(W * 0.3, mid, 0, W * 0.3, mid, H * 0.3); sun.addColorStop(0, 'rgba(255,170,100,0.55)'); sun.addColorStop(1, 'rgba(255,120,90,0)'); g.fillStyle = sun; g.fillRect(0, 0, W, mid); }
    const ridge = (amp, col, jag) => {
      const a = r() * 6, b = r() * 6, k = kind === 'rough' ? 11 : 5;
      g.fillStyle = col; g.beginPath(); g.moveTo(0, mid);
      for (let x = 0; x <= W; x += 8) { const u = x / W * Math.PI * 2; g.lineTo(x, mid - H * amp * (0.6 + 0.25 * Math.sin(u * 3 + a) + 0.15 * Math.sin(u * k + b)) - (x > 0 && x < W ? r() * jag : 0)); }
      g.lineTo(W, mid); g.fill();
    };
    ridge(0.14, kind === 'slope' ? '#362438' : '#171d31', kind === 'rough' ? 7 : 2);
    ridge(0.07, kind === 'slope' ? '#2a1d2c' : '#10152a', kind === 'rough' ? 5 : 1);
  }
  // the lowest band fades to the fog colour, which the far floor also has
  const low = g.createLinearGradient(0, mid - H * 0.05, 0, mid);
  low.addColorStop(0, 'rgba(0,0,0,0)'); low.addColorStop(1, L.horizon);
  g.fillStyle = low; g.fillRect(0, mid - H * 0.05, W, H * 0.05 + 1);
  return c;
}
// All boxes in one geometry, in world axes, with uv in metres of the top face
// (uvScale tiles for each metre) and one grey or tint level for each box.
export function boxesGeometry(THREE, boxes, { tint = [1, 1, 1], vary = 0, uvScale = 1 } = {}) {
  const pos = [], nor = [], uv = [], col = [], idx = [], r = seeded(23);
  for (const b of boxes) {
    const [sx, sy, sz] = b.size, M = b.mat, src = new THREE.BoxGeometry(2 * sx, 2 * sy, 2 * sz);
    const P = src.attributes.position, N = src.attributes.normal, base = pos.length / 3, k = 1 + (r() - 0.5) * vary;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = N.getX(i), c = N.getY(i), e = N.getZ(i);
      for (let j = 0; j < 3; j++) {
        pos.push(b.pos[j] + M[3 * j] * x + M[3 * j + 1] * y + M[3 * j + 2] * z);
        nor.push(M[3 * j] * a + M[3 * j + 1] * c + M[3 * j + 2] * e);
        col.push(tint[j] * k);
      }
      uv.push((x + sx) * uvScale, (y + sy) * uvScale);
    }
    for (const i of src.index.array) idx.push(base + i);
    src.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

export function createScenery(view, THREE, { phone = false, makeCanvas }) {
  const { scene, camera, root } = view;
  const group = new THREE.Group(); group.name = 'scenery'; root.add(group);
  const fog = new THREE.Fog(0x000000, 3, 10);
  const skyGeo = new THREE.SphereGeometry(1, 64, 96), uv = skyGeo.attributes.uv;
  // more texels near the horizon: v = 0.5 +- 0.5 sqrt(|elevation| / 90)
  for (let i = 0; i < uv.count; i++) { const e = 2 * uv.getY(i) - 1; uv.setY(i, 0.5 + 0.5 * Math.sign(e) * Math.sqrt(Math.abs(e))); }
  const skyMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false, depthTest: false });
  const sky = new THREE.Mesh(skyGeo, skyMat); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
  let own = [], plane = null;

  const tex = (canvas, color, repeat) => {
    const t = new THREE.CanvasTexture(canvas); own.push(t);
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
    t.anisotropy = phone ? 4 : 8;
    return t;
  };
  const mesh = (geo, mat) => { own.push(geo, mat); const o = new THREE.Mesh(geo, mat); o.receiveShadow = true; group.add(o); return o; };
  function clear() { group.clear(); for (const x of own) x.dispose(); own = []; plane = null; }

  function bind(R) {
    clear();
    const kind = LOOKS[R.terrain] ? R.terrain : 'flat', L = LOOKS[kind], boxes = floorBoxes(R);
    const maps = floorMaps(makeCanvas, kind, phone ? 512 : 1024);
    const pm = new THREE.MeshStandardMaterial({ color: maps ? 0xffffff : L.base, roughness: maps ? Math.min(1, L.rough * 1.3) : L.rough, metalness: L.metal, envMapIntensity: kind === 'flat' ? 0.9 : 0.45 });
    if (maps) { pm.map = tex(maps[0], true, PLANE); pm.roughnessMap = tex(maps[1], false, PLANE); }
    plane = mesh(new THREE.PlaneGeometry(PLANE, PLANE), pm);
    plane.position.z = (boxes.find(b => b.plane) || { pos: [0, 0, 0] }).pos[2];

    const ramps = boxes.filter(b => b.name.startsWith('ramp')), stones = boxes.filter(b => b.name.startsWith('rough'));
    if (ramps.length) {
      const c = rampMaps(makeCanvas, phone ? 256 : 512);
      const mat = new THREE.MeshStandardMaterial({ color: c ? 0xffffff : 0x9a7048, roughness: 0.62, metalness: 0, envMapIntensity: 0.5 });
      if (c) { mat.map = tex(c, true, 1); }
      mesh(boxesGeometry(THREE, ramps, { uvScale: 1 }), mat).castShadow = true;
      // hazard stripes: thin plates that lie on the two long edges of the top face
      const sc = makeCanvas(64, 64);
      let st = null;
      if (sc) { const g = sc.getContext('2d'); g.fillStyle = '#20222a'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#f0b23e'; for (const o of [-64, 0, 64]) { g.beginPath(); g.moveTo(o, 64); g.lineTo(o + 32, 64); g.lineTo(o + 96, 0); g.lineTo(o + 64, 0); g.fill(); } st = tex(sc, true, 1); }
      const edges = [];
      for (const b of ramps) for (const side of [-1, 1]) {
        const M = b.mat, w = 0.04, v = side * (b.size[1] - w), h = b.size[2];
        edges.push({ pos: [0, 1, 2].map(j => b.pos[j] + M[3 * j + 1] * v + M[3 * j + 2] * h), mat: M, size: [b.size[0], w, 0.0006] });
      }
      mesh(boxesGeometry(THREE, edges, { uvScale: 12.5 }), new THREE.MeshStandardMaterial({ color: st ? 0xffffff : 0xf0b23e, map: st, roughness: 0.5 }));
    }
    if (stones.length) {
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02, envMapIntensity: 0.5, flatShading: true });
      if (maps) mat.roughnessMap = tex(maps[1], false, 1);
      mesh(boxesGeometry(THREE, stones, { tint: L.block, vary: 0.7 }), mat).castShadow = true;
    }

    const sc = skyCanvas(makeCanvas, kind, phone ? 1024 : 2048, phone ? 256 : 512);
    if (sc) { skyMat.map = tex(sc, true); skyMat.color.set(0xffffff); } else { skyMat.map = null; skyMat.color.set(L.horizon); }
    skyMat.needsUpdate = true;
    // the renderer sets its own background and fog in setSim: set ours after it
    fog.color.set(L.horizon); scene.fog = fog;
    if (camera.far < 45) { camera.far = 45; camera.updateProjectionMatrix(); }
  }
  return {
    group, sky, fog,
    bind,
    frame(R) {
      const q = R.d.qpos;
      if (plane) { plane.position.x = Math.round(q[0]); plane.position.y = Math.round(q[1]); }
      sky.position.copy(camera.position); sky.scale.setScalar(20);
      const d = Math.hypot(camera.position.x - q[0], camera.position.y - q[2], camera.position.z + q[1]);
      fog.near = d + 0.8; fog.far = d * 1.5 + 8;
    },
    dispose() { clear(); root.remove(group); scene.remove(sky); skyGeo.dispose(); skyMat.dispose(); scene.fog = null; },
  };
}
