// ============================================================================
//  LINKAGES  ·  tools/thumb.mjs — a CPU render of any mechanism, no browser
// ----------------------------------------------------------------------------
//  node tools/thumb.mjs <mechanism> <out.png> [WxH] [phase] [--view three]
//                       [--ss 2] [--nobase] [--envelopes file.json]
//  node tools/thumb.mjs --envelopes file.json        (envelopes of every unit)
//
//  <mechanism>  an id in mech.js UNITS (fourbar, peaucellier, jansen, and any
//               unit that a later wave adds to UNITS and to scene.js build()).
//  [WxH]        default 1280x720. 720x1280 gives the portrait crop.
//  [phase]      the crank turn 0..1 (th = phase * 2 pi). Default 0.3 rad, the
//               page's S.th at start.
//  --view       a name of VIEWS in main.js (three, close, front, side,
//               exploded). Default three, the page's first view.
//  --envelopes  write the motion envelope of the mechanism(s) as JSON: min and
//               max x, y of every joint over one full turn (720 samples), of
//               the trace joint, and of the backboard (scene.js box).
//
//  WHAT IS THE PAGE'S OWN. scene.js build(), layers.js, mech.js and kit.js
//  run unchanged (kit.js gets a stub for document.createElement('canvas'), so
//  its textures build as blank maps). The VIEWS table, the fit distance (layers.js fitDist)
//  and the camera zoom of stage.js resize() are read from main.js / copied.
//  The lights (key, rim, hemisphere, exposure, ACES) and the studio panels are
//  read from stage.js by regex; the tool stops if the regex finds nothing.
//  The page background is the CSS radial gradient of #stage.
//
//  WHAT IS NOT. This is not WebGL: a CPU rasteriser (z-buffer, GGX shading, a
//  2048 shadow map with a 3x3 PCF, an environment map from the studio panels
//  blurred per roughness). Roughness maps are applied as their mean, 0.9. The
//  page's side panel / dock occlusion is not modelled: the view is the whole
//  canvas, so a 1280x720 render is more spacious than the page with its panel.
//
//  GREP MAP
//    function loadPage ........ node hooks for 'three', DOM stub, page modules
//    function lightsFromStage . lights and studio panels, read from stage.js
//    function buildEnv ........ studio room -> blurred equirect levels
//    function collect ......... meshes -> world triangles
//    function fill ............ the z-buffer fill (camera and shadow pass)
//    function shadePixel ...... PBR for one subsample
//    function envelope ........ joint min/max over a turn
//    function writePNG ........ RGB PNG with node:zlib
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PAGE = path.resolve(HERE, '..');
const VENDOR = path.resolve(PAGE, '../../vendor/three@0.160.0');

// ── args ────────────────────────────────────────────────────────────────────
const pos = [], opt = {};
{
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith('--')) { const k = a[i].slice(2); opt[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; } else pos.push(a[i]);
  }
}
const ENV_ONLY = opt.envelopes && pos.length === 0;
const MECH = pos[0], OUT = pos[1] && path.resolve(pos[1]);
const [W, H] = (pos[2] || '1280x720').split('x').map(Number);
const SS = Math.max(1, +opt.ss || 2);
const VIEW = typeof opt.view === 'string' ? opt.view : 'three';
const TAU = Math.PI * 2;
if (!ENV_ONLY && (!MECH || !OUT)) { console.error('usage: thumb.mjs <mechanism> <out.png> [WxH] [phase] [--view v] [--ss n] [--envelopes f.json]'); process.exit(2); }

// ── the page's modules in node ──────────────────────────────────────────────
async function loadPage() {
  const hooks = `
    const T = ${JSON.stringify(pathToFileURL(path.join(VENDOR, 'build/three.module.js')).href)};
    const A = ${JSON.stringify(pathToFileURL(path.join(VENDOR, 'examples/jsm/')).href)};
    export async function resolve(s, c, n) {
      if (s === 'three') return { url: T, shortCircuit: true };
      if (s.startsWith('three/addons/')) return { url: A + s.slice(13), shortCircuit: true };
      return n(s, c);
    }`;
  register('data:text/javascript,' + encodeURIComponent(hooks));
  const stubCtx = new Proxy({}, { get: (t, k) => (k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx, style: {} }) };
  const THREE = await import(pathToFileURL(path.join(VENDOR, 'build/three.module.js')).href);
  const kit = await import(pathToFileURL(path.join(PAGE, 'kit.js')).href);
  const scene = await import(pathToFileURL(path.join(PAGE, 'scene.js')).href);
  const mech = await import(pathToFileURL(path.join(PAGE, 'mech.js')).href);
  const layers = await import(pathToFileURL(path.join(PAGE, 'layers.js')).href);
  return { THREE, kit, scene, mech, layers };
}

// ── envelope ────────────────────────────────────────────────────────────────
function envelope(mech, id) {
  const u = mech.unit(id), L = mech.makeLinkage(u), N = 720;
  const J = {}, all = [Infinity, -Infinity, Infinity, -Infinity];
  const ext = (b, x, y) => { b[0] = Math.min(b[0], x); b[1] = Math.max(b[1], x); b[2] = Math.min(b[2], y); b[3] = Math.max(b[3], y); };
  L.reset && L.reset();
  for (let i = 0; i < N; i++) {
    const Q = L.pose(i / N * TAU);
    for (const k in Q.J) { J[k] = J[k] || [Infinity, -Infinity, Infinity, -Infinity]; ext(J[k], Q.J[k][0], Q.J[k][1]); ext(all, Q.J[k][0], Q.J[k][1]); }
  }
  L.reset && L.reset();
  const r = b => ({ minX: +b[0].toFixed(2), maxX: +b[1].toFixed(2), minY: +b[2].toFixed(2), maxY: +b[3].toFixed(2), w: +(b[1] - b[0]).toFixed(2), h: +(b[3] - b[2]).toFixed(2) });
  return { id, samples: N, trace: L.trace, all: r(all), joints: Object.fromEntries(Object.entries(J).map(([k, b]) => [k, r(b)])) };
}

// ── lights and studio from stage.js ─────────────────────────────────────────
function lightsFromStage(THREE) {
  const src = fs.readFileSync(path.join(PAGE, 'stage.js'), 'utf8');
  const panels = [...src.matchAll(/^\s*panel\(([^)]*)\);/gm)].map(m => m[1].split(',').map(s => s.trim()));
  const dl = [...src.matchAll(/new THREE\.DirectionalLight\((0x[0-9a-f]+),\s*([\d.]+)\)/gi)];
  const hm = src.match(/new THREE\.HemisphereLight\((0x[0-9a-f]+),\s*(0x[0-9a-f]+),\s*([\d.]+)\)/i);
  const ex = src.match(/toneMappingExposure\s*=\s*([\d.]+)/);
  const fov = src.match(/new THREE\.PerspectiveCamera\((\d+)/);
  const room = src.match(/const k = ([\d.]+) \+ ([\d.]+) \* Math\.max\(0, y\) \+ ([\d.]+) \* Math\.max\(0, -y\)/) || src.match(/k = ([\d.]+) \+ ([\d.]+) \* Math\.max\(0, y\) \+ ([\d.]+) \* Math\.max\(0, -y\)/);
  if (panels.length < 5 || dl.length < 2 || !hm || !ex || !fov || !room) throw new Error('stage.js lights: regex found ' + [panels.length, dl.length, !!hm, !!ex, !!fov, !!room]);
  const col = (hex, I = 1) => { const c = new THREE.Color(Number(hex)); return [c.r * I, c.g * I, c.b * I]; };
  return {
    panels: panels.map(p => ({ w: +p[0], h: +p[1], c: col(p[2], +p[3]), pos: new THREE.Vector3(+p[4], +p[5], +p[6]) })),
    key: { c: col(dl[0][1], +dl[0][2]) }, rim: { c: col(dl[1][1], +dl[1][2]) },
    hemi: { sky: col(hm[1], +hm[3]), ground: col(hm[2], +hm[3]) },
    exposure: +ex[1], fov: +fov[1], room: [+room[1], +room[2], +room[3]],
  };
}

// ── environment: the studio room as equirect radiance, blurred per roughness
function buildEnv(THREE, LT) {
  const P = LT.panels.map(p => {
    const m = new THREE.Object3D(); m.position.copy(p.pos); m.lookAt(0, 0, 0); m.updateMatrixWorld(true);
    const e = m.matrixWorld.elements;
    return { x: [e[0], e[1], e[2]], y: [e[4], e[5], e[6]], n: [e[8], e[9], e[10]], p: p.pos.toArray(), w: p.w / 2, h: p.h / 2, c: p.c };
  });
  const radiance = (dx, dy, dz) => {
    // panels are in front of the room sphere (r 50): the nearest hit wins
    let best = Infinity, c = null;
    for (const q of P) {
      const dn = dx * q.n[0] + dy * q.n[1] + dz * q.n[2];
      if (Math.abs(dn) < 1e-9) continue;
      const t = (q.p[0] * q.n[0] + q.p[1] * q.n[1] + q.p[2] * q.n[2]) / dn;
      if (t <= 0 || t >= best) continue;
      const hx = dx * t - q.p[0], hy = dy * t - q.p[1], hz = dz * t - q.p[2];
      const u = hx * q.x[0] + hy * q.x[1] + hz * q.x[2], v = hx * q.y[0] + hy * q.y[1] + hz * q.y[2];
      if (Math.abs(u) <= q.w && Math.abs(v) <= q.h) { best = t; c = q.c; }
    }
    if (c) return c;
    const [a, b, d] = LT.room, k = a + b * Math.max(0, dy) + d * Math.max(0, -dy);
    return [k, k * 1.02, k * 1.08];
  };
  const dirOf = (i, j, w, h) => { const ph = ((i + 0.5) / w - 0.5) * TAU, th = (j + 0.5) / h * Math.PI; return [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]; };
  const SW = 256, SH = 128, src = new Float32Array(SW * SH * 3), sd = new Float32Array(SW * SH * 4);
  for (let j = 0; j < SH; j++) for (let i = 0; i < SW; i++) {
    const [x, y, z] = dirOf(i, j, SW, SH), c = radiance(x, y, z), k = j * SW + i;
    src.set(c, k * 3); sd.set([x, y, z, Math.sin((j + 0.5) / SH * Math.PI)], k * 4);   // 4th: solid angle weight
  }
  const levels = [{ R: 0, w: SW, h: SH, d: src }];
  const blur = (w, h, sigma, cosine) => {
    const out = new Float32Array(w * h * 3), win = cosine ? Math.PI : Math.min(Math.PI, 3 * sigma);
    const cw = Math.cos(win), dt = Math.PI / SH, dp = TAU / SW;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const [x, y, z] = dirOf(i, j, w, h);
      const th = Math.acos(Math.max(-1, Math.min(1, y)));
      const j0 = Math.max(0, Math.floor((th - win) / dt)), j1 = Math.min(SH - 1, Math.ceil((th + win) / dt));
      let r = 0, g = 0, b = 0, ws = 0;
      for (let sj = j0; sj <= j1; sj++) {
        const row = sj * SW;
        for (let si = 0; si < SW; si++) {
          const k = (row + si) * 4, dd = x * sd[k] + y * sd[k + 1] + z * sd[k + 2];
          if (dd < cw) continue;
          const wt = (cosine ? Math.max(0, dd) : Math.exp(-(Math.acos(Math.min(1, dd)) ** 2) / (2 * sigma * sigma))) * sd[k + 3];
          r += src[(row + si) * 3] * wt; g += src[(row + si) * 3 + 1] * wt; b += src[(row + si) * 3 + 2] * wt; ws += cosine ? 0 : wt;
        }
      }
      const norm = cosine ? dt * dp / Math.PI : 1 / ws;
      out[(j * w + i) * 3] = r * norm; out[(j * w + i) * 3 + 1] = g * norm; out[(j * w + i) * 3 + 2] = b * norm;
    }
    return out;
  };
  for (const R of [0.14, 0.25, 0.4, 0.62, 1.0]) {
    const s = R * 0.6, w = s < 0.12 ? 256 : 128, h = w / 2;
    levels.push({ R, w, h, d: blur(w, h, s, false) });
  }
  const diffuse = { w: 32, h: 16, d: blur(32, 16, 0, true) };
  const tap = (L, i, j, o) => { i = ((i % L.w) + L.w) % L.w; j = Math.max(0, Math.min(L.h - 1, j)); const k = (j * L.w + i) * 3; return [L.d[k + o]]; };
  const samp = (L, dx, dy, dz, out) => {
    const u = (Math.atan2(dz, dx) / TAU + 0.5) * L.w - 0.5, v = Math.acos(Math.max(-1, Math.min(1, dy))) / Math.PI * L.h - 0.5;
    const i0 = Math.floor(u), j0 = Math.floor(v), fu = u - i0, fv = v - j0;
    for (let o = 0; o < 3; o++) {
      const a = tap(L, i0, j0, o)[0], b = tap(L, i0 + 1, j0, o)[0], c = tap(L, i0, j0 + 1, o)[0], d = tap(L, i0 + 1, j0 + 1, o)[0];
      out[o] = (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv;
    }
  };
  const A = [0, 0, 0], B = [0, 0, 0];
  return {
    spec(dx, dy, dz, rough, out) {
      let k = 0; while (k < levels.length - 2 && rough > levels[k + 1].R) k++;
      const t = Math.max(0, Math.min(1, (rough - levels[k].R) / (levels[k + 1].R - levels[k].R)));
      samp(levels[k], dx, dy, dz, A); samp(levels[k + 1], dx, dy, dz, B);
      for (let o = 0; o < 3; o++) out[o] = A[o] * (1 - t) + B[o] * t;
    },
    diff(dx, dy, dz, out) { samp(diffuse, dx, dy, dz, out); },
  };
}

// ── meshes -> world triangles ───────────────────────────────────────────────
function collect(THREE, root) {
  const mats = [], matIdx = new Map(), V = [], N = [], T = [], M = [];
  const nm = new THREE.Matrix3(), pv = new THREE.Vector3(), nv = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!o.isMesh) return;
    for (let p = o; p; p = p.parent) if (!p.visible) return;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!mat || mat.visible === false || (mat.transparent && mat.opacity < 0.3)) return;
    if (!matIdx.has(mat)) {
      matIdx.set(mat, mats.length);
      mats.push({ c: [mat.color.r, mat.color.g, mat.color.b], metal: mat.metalness ?? 0, rough: Math.max(0.0525, (mat.roughness ?? 0.5) * (mat.roughnessMap ? 0.9 : 1)), cc: mat.clearcoat || 0, ccr: Math.max(0.0525, mat.clearcoatRoughness ?? 0) });
    }
    const mi = matIdx.get(mat), g = o.geometry, ps = g.attributes.position, ns = g.attributes.normal, ix = g.index;
    nm.getNormalMatrix(o.matrixWorld);
    const base = V.length / 3;
    for (let i = 0; i < ps.count; i++) {
      pv.fromBufferAttribute(ps, i).applyMatrix4(o.matrixWorld); V.push(pv.x, pv.y, pv.z);
      nv.fromBufferAttribute(ns, i).applyMatrix3(nm).normalize(); N.push(nv.x, nv.y, nv.z);
    }
    const n = ix ? ix.count : ps.count;
    for (let t = 0; t + 2 < n; t += 3) { T.push(base + (ix ? ix.getX(t) : t), base + (ix ? ix.getX(t + 1) : t + 1), base + (ix ? ix.getX(t + 2) : t + 2)); M.push(mi); }
  });
  return { mats, V: Float32Array.from(V), N: Float32Array.from(N), T: Int32Array.from(T), M: Int32Array.from(M) };
}

// ── z-buffer fill ───────────────────────────────────────────────────────────
// proj(x, y, z, out) -> out = [sx, sy, depth, invw]; returns false to skip.
// store: depth Float32Array; with ids/bary given, also tri id and barycentrics.
function fill(mesh, Wd, Ht, proj, depth, ids, b0a, b1a) {
  const { V, T } = mesh, nT = T.length / 3, S = new Float32Array(12), q = [0, 0, 0, 0];
  for (let t = 0; t < nT; t++) {
    let ok = true;
    for (let k = 0; k < 3; k++) {
      const v = T[t * 3 + k] * 3;
      if (!proj(V[v], V[v + 1], V[v + 2], q)) { ok = false; break; }
      S[k * 4] = q[0]; S[k * 4 + 1] = q[1]; S[k * 4 + 2] = q[2]; S[k * 4 + 3] = q[3];
    }
    if (!ok) continue;
    const x0 = S[0], y0 = S[1], x1 = S[4], y1 = S[5], x2 = S[8], y2 = S[9];
    const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
    if (Math.abs(area) < 1e-12) continue;
    const ia = 1 / area;
    const xa = Math.max(0, Math.floor(Math.min(x0, x1, x2))), xb = Math.min(Wd - 1, Math.ceil(Math.max(x0, x1, x2)));
    const ya = Math.max(0, Math.floor(Math.min(y0, y1, y2))), yb = Math.min(Ht - 1, Math.ceil(Math.max(y0, y1, y2)));
    const z0 = S[2], z1 = S[6], z2 = S[10], w0 = S[3], w1 = S[7], w2 = S[11];
    for (let y = ya; y <= yb; y++) {
      const py = y + 0.5;
      for (let x = xa; x <= xb; x++) {
        const px = x + 0.5;
        const l0 = ((x1 - px) * (y2 - py) - (y1 - py) * (x2 - px)) * ia;
        const l1 = ((x2 - px) * (y0 - py) - (y2 - py) * (x0 - px)) * ia;
        const l2 = 1 - l0 - l1;
        if (l0 < 0 || l1 < 0 || l2 < 0) continue;
        const z = l0 * z0 + l1 * z1 + l2 * z2, i = y * Wd + x;
        if (z >= depth[i]) continue;
        depth[i] = z;
        if (ids) {
          const p0 = l0 * w0, p1 = l1 * w1, p2 = l2 * w2, s = 1 / (p0 + p1 + p2);
          ids[i] = t; b0a[i] = p0 * s; b1a[i] = p1 * s;
        }
      }
    }
  }
}

// ── PNG ─────────────────────────────────────────────────────────────────────
function writePNG(file, w, h, rgb) {
  const crcT = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c; }
  const crc = b => { let c = -1; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w, 0); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = 2;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

// ── main ────────────────────────────────────────────────────────────────────
const { THREE, kit, scene, mech, layers } = await loadPage();
const ids = ENV_ONLY ? mech.UNITS.map(u => u.id) : [MECH];
if (!ENV_ONLY && !mech.UNITS.some(u => u.id === MECH)) { console.error(`unknown mechanism "${MECH}"; UNITS: ${mech.UNITS.map(u => u.id).join(', ')}`); process.exit(2); }

if (opt.envelopes) {
  const file = path.resolve(opt.envelopes);
  const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  for (const id of ids) {
    const e = envelope(mech, id);
    const B = kit.createBuild(), sc = scene.build(B, id);
    e.board = { cx: +sc.box.c[0].toFixed(2), cy: +sc.box.c[1].toFixed(2), R: +sc.box.R.toFixed(2), depth: sc.depth };
    prev[id] = e;
    console.log(`envelope ${id}: x ${e.all.minX}..${e.all.maxX}  y ${e.all.minY}..${e.all.maxY}  (${e.all.w} x ${e.all.h} mm)`);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(prev, null, 1));
  if (ENV_ONLY) process.exit(0);
}

const t0 = Date.now();
const id = MECH;
const mainSrc = fs.readFileSync(path.join(PAGE, 'main.js'), 'utf8');
const vm = mainSrc.match(/const VIEWS = (\{[\s\S]*?\n\});/);
if (!vm) throw new Error('main.js: VIEWS table not found');
const VIEWS = new Function('return ' + vm[1])();
const view = VIEWS[VIEW];
if (!view) throw new Error(`no view "${VIEW}"; VIEWS: ${Object.keys(VIEWS).join(', ')}`);
const LT = lightsFromStage(THREE);

const B = kit.createBuild(), sc = scene.build(B, id);
if (opt.nobase) B.parts.base.holder.visible = false;
B.setSection(false);
const phase = pos[3] !== undefined ? +pos[3] : 0.3 / TAU;
sc.pose(phase * TAU);
const ex = view.explode || 0;
if (ex) B.applyExplode(ex);
const rootGroup = new THREE.Group(); rootGroup.add(B.root);
rootGroup.updateMatrixWorld(true);

// camera: main.js setView -> stage.flyTo, stage.js resize()
const R = sc.box.R, ctr = new THREE.Vector3(...sc.box.c);
const target = view.at === 'trace' ? new THREE.Vector3(...sc.keys.trace) : ctr;
const aspect = W / H;
const dist = layers.fitDist(sc.box, aspect, view.k);   // main.js fitDist
const sph = new THREE.Spherical(dist, (90 - view.el) * Math.PI / 180, view.az * Math.PI / 180);
const cam = new THREE.PerspectiveCamera(LT.fov, aspect, Math.max(2, R * 0.02), R * 30);
cam.position.setFromSpherical(sph).add(target);
cam.up.set(0, 1, 0); cam.lookAt(target);
cam.zoom = layers.viewZoom(aspect);   // stage.js resize() with no panel
cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements;

// lights, as stage.setShadowExtent
const keyPos = new THREE.Vector3(ctr.x + R * 0.9, ctr.y + R * 1.5, ctr.z + R * 1.6);
const Ld = keyPos.clone().sub(ctr).normalize();                       // toward the key light
const rimD = new THREE.Vector3(-R, -R * 0.5, -R).normalize();         // rim target is the origin
const lr = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), Ld).normalize(), lu = new THREE.Vector3().crossVectors(Ld, lr);
const EXT = 1.6 * R, MS = 2048;

const mesh = collect(THREE, rootGroup);
const nTri = mesh.T.length / 3;

// shadow map
const sdep = new Float32Array(MS * MS).fill(Infinity);
fill(mesh, MS, MS, (x, y, z, o) => {
  const dx = x - ctr.x, dy = y - ctr.y, dz = z - ctr.z;
  o[0] = (dx * lr.x + dy * lr.y + dz * lr.z) / EXT * 0.5 * MS + MS / 2;
  o[1] = (dx * lu.x + dy * lu.y + dz * lu.z) / EXT * 0.5 * MS + MS / 2;
  o[2] = -(dx * Ld.x + dy * Ld.y + dz * Ld.z); o[3] = 1; return true;
}, sdep);

// camera pass
const WS = W * SS, HS = H * SS;
const zb = new Float32Array(WS * HS).fill(Infinity), tid = new Int32Array(WS * HS).fill(-1), bb0 = new Float32Array(WS * HS), bb1 = new Float32Array(WS * HS);
fill(mesh, WS, HS, (x, y, z, o) => {
  const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
  if (w <= 1e-6) return false;
  const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12], cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13], cz = vp[2] * x + vp[6] * y + vp[10] * z + vp[14];
  o[0] = (cx / w * 0.5 + 0.5) * WS; o[1] = (0.5 - cy / w * 0.5) * HS; o[2] = cz / w; o[3] = 1 / w; return true;
}, zb, tid, bb0, bb1);

const env = buildEnv(THREE, LT);

// ── shading ─────────────────────────────────────────────────────────────────
const aces = (r, g, b, e) => {
  r *= e / 0.6; g *= e / 0.6; b *= e / 0.6;
  let R_ = 0.59719 * r + 0.35458 * g + 0.04823 * b, G_ = 0.076 * r + 0.90834 * g + 0.01566 * b, B_ = 0.0284 * r + 0.13383 * g + 0.83777 * b;
  const f = v => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  R_ = f(R_); G_ = f(G_); B_ = f(B_);
  return [1.60475 * R_ - 0.53108 * G_ - 0.07367 * B_, -0.10208 * R_ + 1.10813 * G_ - 0.00605 * B_, -0.00327 * R_ - 0.07276 * G_ + 1.07602 * B_];
};
const oetf = v => { v = Math.max(0, Math.min(1, v)); return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; };
const dGGX = (a2, nh) => { const d = nh * nh * (a2 - 1) + 1; return a2 / (Math.PI * d * d); };
const vGGX = (a2, nv, nl) => { const gv = nl * Math.sqrt(a2 + (1 - a2) * nv * nv), gl = nv * Math.sqrt(a2 + (1 - a2) * nl * nl); return 0.5 / Math.max(1e-6, gv + gl); };
const dfg = (rough, nv) => {
  const rx = -1 * rough + 1, ry = -0.0275 * rough + 0.0425, rz = -0.572 * rough + 1.04, rw = 0.022 * rough - 0.04;
  const a = Math.min(rx * rx, Math.pow(2, -9.28 * nv)) * rx + ry;
  return [-1.04 * a + rz, 1.04 * a + rw];
};
const camP = cam.position, { V: PV, N: PN, T: PT, M: PM, mats } = mesh;
const keyC = LT.key.c, rimC = LT.rim.c, hs = LT.hemi.sky, hg = LT.hemi.ground;
const eS = [0, 0, 0], eD = [0, 0, 0], eC = [0, 0, 0];
function shadow(px, py, pz, nx, ny, nz) {
  // normalBias 0.4 and a depth bias, then a 3x3 PCF
  const x = px + nx * 0.4 - ctr.x, y = py + ny * 0.4 - ctr.y, z = pz + nz * 0.4 - ctr.z;
  const u = (x * lr.x + y * lr.y + z * lr.z) / EXT * 0.5 * MS + MS / 2, v = (x * lu.x + y * lu.y + z * lu.z) / EXT * 0.5 * MS + MS / 2;
  const d = -(x * Ld.x + y * Ld.y + z * Ld.z) - 0.6;
  let lit = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const sx = Math.floor(u) + i, sy = Math.floor(v) + j;
    if (sx < 0 || sy < 0 || sx >= MS || sy >= MS || d <= sdep[sy * MS + sx]) lit++;
  }
  return lit / 9;
}
function shadePixel(i) {
  const t = tid[i], b0 = bb0[i], b1 = bb1[i], b2 = 1 - b0 - b1;
  const a = PT[t * 3] * 3, b = PT[t * 3 + 1] * 3, c = PT[t * 3 + 2] * 3, m = mats[PM[t]];
  const px = b0 * PV[a] + b1 * PV[b] + b2 * PV[c], py = b0 * PV[a + 1] + b1 * PV[b + 1] + b2 * PV[c + 1], pz = b0 * PV[a + 2] + b1 * PV[b + 2] + b2 * PV[c + 2];
  let nx = b0 * PN[a] + b1 * PN[b] + b2 * PN[c], ny = b0 * PN[a + 1] + b1 * PN[b + 1] + b2 * PN[c + 1], nz = b0 * PN[a + 2] + b1 * PN[b + 2] + b2 * PN[c + 2];
  let l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  let vx = camP.x - px, vy = camP.y - py, vz = camP.z - pz; l = Math.hypot(vx, vy, vz); vx /= l; vy /= l; vz /= l;
  let nv = nx * vx + ny * vy + nz * vz;
  if (nv < 0) { nx = -nx; ny = -ny; nz = -nz; nv = -nv; }
  nv = Math.max(1e-3, nv);
  const rough = m.rough, a2 = Math.pow(rough, 4), met = m.metal;
  const f0 = [0.04 * (1 - met) + m.c[0] * met, 0.04 * (1 - met) + m.c[1] * met, 0.04 * (1 - met) + m.c[2] * met];
  const dif = [m.c[0] * (1 - met), m.c[1] * (1 - met), m.c[2] * (1 - met)];
  const out = [0, 0, 0];
  const direct = (Lx, Ly, Lz, C, vis) => {
    const nl = nx * Lx + ny * Ly + nz * Lz;
    if (nl <= 0 || vis <= 0) return;
    let hx = Lx + vx, hy = Ly + vy, hz = Lz + vz; const hl = Math.hypot(hx, hy, hz); hx /= hl; hy /= hl; hz /= hl;
    const nh = Math.max(0, nx * hx + ny * hy + nz * hz), vh = Math.max(0, vx * hx + vy * hy + vz * hz), fw = Math.pow(1 - vh, 5);
    const sp = dGGX(a2, nh) * vGGX(a2, nv, nl);
    for (let o = 0; o < 3; o++) out[o] += C[o] * nl * vis * (dif[o] / Math.PI + (f0[o] + (1 - f0[o]) * fw) * sp);
  };
  direct(Ld.x, Ld.y, Ld.z, keyC, shadow(px, py, pz, nx, ny, nz));
  direct(rimD.x, rimD.y, rimD.z, rimC, 1);
  // hemisphere light
  const hk = 0.5 + 0.5 * ny;
  for (let o = 0; o < 3; o++) out[o] += (hg[o] + (hs[o] - hg[o]) * hk) * dif[o] / Math.PI;
  // image based light: diffuse + specular
  const rx = 2 * nv * nx - vx, ry = 2 * nv * ny - vy, rz = 2 * nv * nz - vz;
  env.diff(nx, ny, nz, eD); env.spec(rx, ry, rz, rough, eS);
  const [A, Bq] = dfg(rough, nv);
  let ccF = 0;
  if (m.cc > 0) ccF = m.cc * (0.04 + 0.96 * Math.pow(1 - nv, 5));
  for (let o = 0; o < 3; o++) out[o] = (out[o] + eD[o] * dif[o] + eS[o] * (f0[o] * A + Bq)) * (1 - ccF);
  if (m.cc > 0) {
    env.spec(rx, ry, rz, m.ccr, eC);
    const [ca, cb] = dfg(m.ccr, nv);
    for (let o = 0; o < 3; o++) out[o] += eC[o] * (0.04 * ca + cb) * m.cc;
    // coat highlight of the key light
    const hx = Ld.x + vx, hy = Ld.y + vy, hz = Ld.z + vz, hl = Math.hypot(hx, hy, hz), nh = Math.max(0, (nx * hx + ny * hy + nz * hz) / hl), nl = Math.max(0, nx * Ld.x + ny * Ld.y + nz * Ld.z);
    const sp = dGGX(Math.pow(m.ccr, 4), nh) * vGGX(Math.pow(m.ccr, 4), nv, nl) * 0.04 * nl * m.cc;
    for (let o = 0; o < 3; o++) out[o] += keyC[o] * sp;
  }
  return out;
}

// page background: #stage radial-gradient(120% 90% at 60% 40%, #161826 0%, #08090f 70%), in sRGB
const bgA = [0x16, 0x18, 0x26], bgB = [0x08, 0x09, 0x0f];
const bgAt = (x, y) => {
  const dx = (x / WS - 0.6) / 1.2, dy = (y / HS - 0.4) / 0.9, t = Math.min(1, Math.hypot(dx, dy) / 0.7);
  return [0, 1, 2].map(k => (bgA[k] + (bgB[k] - bgA[k]) * t) / 255);
};

const img = Buffer.alloc(W * H * 3);
const ex_ = LT.exposure;
const acc = [0, 0, 0];
const shaded = new Float32Array(WS * HS * 3);
for (let y = 0; y < HS; y++) for (let x = 0; x < WS; x++) {
  const i = y * WS + x;
  if (tid[i] < 0) { const bg = bgAt(x + 0.5, y + 0.5); shaded.set(bg, i * 3); continue; }
  const c = shadePixel(i), tm = aces(c[0], c[1], c[2], ex_);
  shaded[i * 3] = oetf(tm[0]); shaded[i * 3 + 1] = oetf(tm[1]); shaded[i * 3 + 2] = oetf(tm[2]);
}
// dither like the page does not; just average the subsamples in sRGB
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  acc[0] = acc[1] = acc[2] = 0;
  for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) { const k = ((y * SS + dy) * WS + x * SS + dx) * 3; acc[0] += shaded[k]; acc[1] += shaded[k + 1]; acc[2] += shaded[k + 2]; }
  for (let o = 0; o < 3; o++) img[(y * W + x) * 3 + o] = Math.round(255 * Math.max(0, Math.min(1, acc[o] / (SS * SS))));
}
writePNG(OUT, W, H, img);
console.log(`thumb ${id} ${W}x${H} view=${VIEW} phase=${phase.toFixed(3)}: ${nTri} triangles, R=${R.toFixed(0)} dist=${dist.toFixed(0)} zoom=${cam.zoom.toFixed(3)}, ${((Date.now() - t0) / 1000).toFixed(1)} s -> ${OUT}`);
