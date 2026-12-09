// ============================================================================
//  TRELLIS.2  ·  lab3d.js — the O-Voxel lab view (three.js r160)
// ----------------------------------------------------------------------------
//  One canvas, two viewports that share one orbit camera (scissor test).
//  Left: the source mesh. Right: the chosen result, one of
//     voxels   the active voxels of the O-Voxel, one box each
//     ovoxel   the mesh rebuilt from the O-Voxel (fromOVoxel)
//     field    the watertight field-based mesh (fieldMesh)
//  Channel: shaded (PBR from the six channels), or one channel as grey:
//  base colour, metallic, roughness, alpha. The field mesh has no material,
//  so it is grey in every channel. A clip plane cuts both views open.
//  On a tall canvas the two viewports stack.
//
//  grep -n: "export function createLab"  "function meshObject"
//           "function voxelObject"  "function pbrMaterial"  "function frame"
// ============================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const GREY = new THREE.Color(0x9aa4ae);

// MeshStandardMaterial with metalness and roughness from a vertex attribute "mr".
function pbrMaterial(clip, transparent) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, clippingPlanes: [clip], transparent, depthWrite: !transparent });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 mr;\nvarying vec2 vMR;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMR = mr;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMR;')
      .replace('float metalnessFactor = metalness;', 'float metalnessFactor = vMR.x;')
      .replace('float roughnessFactor = roughness;', 'float roughnessFactor = max(vMR.y, 0.04);');
  };
  m.customProgramCacheKey = () => 'trellis2-mr-' + transparent;
  return m;
}

// Channel value as an RGBA colour for one vertex (attrs: r g b metal rough alpha).
function channelColour(a, o, ch, out) {
  if (ch === 'shaded' || ch === 'base') { out[0] = a[o]; out[1] = a[o + 1]; out[2] = a[o + 2]; }
  else { const g = ch === 'metal' ? a[o + 3] : ch === 'rough' ? a[o + 4] : a[o + 5]; out[0] = out[1] = out[2] = g; }
  out[3] = ch === 'shaded' ? a[o + 5] : 1;
}

// A mesh in grid units [0,N]^3 with 6 attrs per vertex (or none) -> a Group,
// opaque and see-through triangles in two meshes so the glass sorts.
function meshObject(M, N, ch, clip) {
  const g = new THREE.Group(), nv = M.pos.length / 3;
  const pos = new Float32Array(M.pos.length);
  for (let i = 0; i < M.pos.length; i++) pos[i] = M.pos[i] / N - 0.5;
  const col = new Float32Array(4 * nv), mr = new Float32Array(2 * nv), c = [0, 0, 0, 1];
  for (let v = 0; v < nv; v++) {
    if (M.attr) channelColour(M.attr, 6 * v, ch, c); else { c[0] = GREY.r; c[1] = GREY.g; c[2] = GREY.b; c[3] = 1; }
    col.set(c, 4 * v);
    mr[2 * v] = M.attr ? M.attr[6 * v + 3] : 0; mr[2 * v + 1] = M.attr ? M.attr[6 * v + 4] : 0.6;
  }
  const opaque = [], clear = [];
  for (let t = 0; t < M.idx.length; t += 3) {
    const a = (col[4 * M.idx[t] + 3] + col[4 * M.idx[t + 1] + 3] + col[4 * M.idx[t + 2] + 3]) / 3;
    (a > 0.95 ? opaque : clear).push(M.idx[t], M.idx[t + 1], M.idx[t + 2]);
  }
  for (const [list, see] of [[opaque, false], [clear, true]]) {
    if (!list.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    geo.setAttribute('mr', new THREE.BufferAttribute(mr, 2));
    geo.setIndex(list);
    geo.computeVertexNormals();
    const mat = ch === 'shaded' ? pbrMaterial(clip, see)
      : new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, clippingPlanes: [clip] });
    const mesh = new THREE.Mesh(geo, mat);
    if (see) mesh.renderOrder = 1;
    g.add(mesh);
  }
  return g;
}

function voxelObject(O, ch, clip) {
  const N = O.N, box = new THREE.BoxGeometry(0.9 / N, 0.9 / N, 0.9 / N);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0, clippingPlanes: [clip] });
  const inst = new THREE.InstancedMesh(box, mat, O.count), m4 = new THREE.Matrix4(), col = new THREE.Color(), c = [0, 0, 0, 1];
  for (let n = 0; n < O.count; n++) {
    m4.makeTranslation((O.keys[3 * n] + 0.5) / N - 0.5, (O.keys[3 * n + 1] + 0.5) / N - 0.5, (O.keys[3 * n + 2] + 0.5) / N - 0.5);
    inst.setMatrixAt(n, m4);
    channelColour(O.mat, 6 * n, ch === 'shaded' ? 'base' : ch, c);
    inst.setColorAt(n, col.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace));
  }
  return inst;
}

function dispose(o) {
  o.traverse(x => { if (x.geometry) x.geometry.dispose(); if (x.material) x.material.dispose(); });
}

export function createLab(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.localClippingEnabled = true;
  renderer.setClearColor(0x0b0f14);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const mk = () => { const s = new THREE.Scene(); s.environment = env; s.add(new THREE.HemisphereLight(0xffffff, 0x223344, 0.6)); const d = new THREE.DirectionalLight(0xffffff, 1.4); d.position.set(1, 2, 1.5); s.add(d); return s; };
  const left = mk(), right = mk();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 20);
  camera.position.set(1.25, 0.85, 1.65);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.12; controls.minDistance = 0.6; controls.maxDistance = 6;
  const clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1);
  let objL = null, objR = null, dirty = true, raf = 0, stacked = false, spin = 0;

  function set(srcMesh, rightMesh) {
    if (objL) { left.remove(objL); dispose(objL); }
    if (objR) { right.remove(objR); dispose(objR); }
    objL = srcMesh; objR = rightMesh;
    left.add(objL); right.add(objR);
    dirty = true;
  }
  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) renderer.setSize(w, h, false);
    stacked = h > w * 0.9;
    camera.aspect = stacked ? w / (h / 2) : (w / 2) / h;
    camera.updateProjectionMatrix();
  }
  function frame() {
    raf = requestAnimationFrame(frame);
    if (spin) { const a = spin * 0.004; const p = camera.position; const x = p.x, z = p.z; p.x = x * Math.cos(a) - z * Math.sin(a); p.z = x * Math.sin(a) + z * Math.cos(a); dirty = true; }
    if (controls.update()) dirty = true;
    if (!dirty || !objL) return;
    dirty = false;
    size();
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setScissorTest(true);
    const views = stacked ? [[left, 0, h / 2, w, h / 2], [right, 0, 0, w, h / 2]] : [[left, 0, 0, w / 2, h], [right, w / 2, 0, w / 2, h]];
    for (const [scene, x, y, vw, vh] of views) {
      renderer.setViewport(x, y, vw, vh); renderer.setScissor(x, y, vw, vh);
      renderer.render(scene, camera);
    }
  }
  controls.addEventListener('change', () => { dirty = true; });
  new ResizeObserver(() => { dirty = true; }).observe(canvas);
  raf = requestAnimationFrame(frame);

  return {
    set, meshObject: (M, N, ch) => meshObject(M, N, ch, clip), voxelObject: (O, ch) => voxelObject(O, ch, clip),
    setCut(f) { clip.constant = 0.5 - f + 0.001; dirty = true; },   // f in [0,1]: 0 shows all, 1 cuts all
    setSpin(s) { spin = s; },
    get stacked() { return stacked; },
    stop() { cancelAnimationFrame(raf); },
    canvas,
  };
}
