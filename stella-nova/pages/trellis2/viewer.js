// ============================================================================
//  TRELLIS.2  ·  viewer.js — look at a TRELLIS.2 output GLB in the browser
// ----------------------------------------------------------------------------
//  The page hosts no TRELLIS.2 output. A visitor who runs the model (or the
//  Hugging Face demo) can drop the GLB here and see it with the same channel
//  views as the lab. The file stays in the browser: nothing is uploaded.
//
//  Channels read the glTF PBR maps: base colour (map, alpha in A),
//  metallic (metalnessMap blue), roughness (roughnessMap green), alpha.
//  Scalar factors are used when a map is missing.
//
//  grep -n: "export function createViewer"  "function channelMaterial"
//           "function load"  "function fit"
// ============================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const CH = { base: 0, metal: 1, rough: 2, alpha: 3 };

function channelMaterial(src, ch) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      map: { value: src.map || null }, mr: { value: src.metalnessMap || src.roughnessMap || null },
      useMap: { value: src.map ? 1 : 0 }, useMR: { value: (src.metalnessMap || src.roughnessMap) ? 1 : 0 },
      colour: { value: src.color ? src.color.clone() : new THREE.Color(1, 1, 1) },
      metal: { value: src.metalness ?? 0 }, rough: { value: src.roughness ?? 1 }, opacity: { value: src.opacity ?? 1 },
      mode: { value: CH[ch] },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform sampler2D map, mr; uniform int useMap, useMR, mode; uniform vec3 colour; uniform float metal, rough, opacity;
      varying vec2 vUv;
      void main(){
        vec4 b = useMap == 1 ? texture2D(map, vUv) : vec4(1.0);
        vec4 m = useMR == 1 ? texture2D(mr, vUv) : vec4(1.0);
        vec3 c;
        if (mode == 0) c = b.rgb * colour;
        else if (mode == 1) c = vec3(m.b * metal);
        else if (mode == 2) c = vec3(m.g * rough);
        else c = vec3(b.a * opacity);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

export function createViewer(canvas, onInfo) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0x0b0f14);
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
  camera.position.set(1.6, 1.0, 2.0);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  let root = null, originals = new Map(), ch = 'shaded', dirty = true;

  function fit(obj) {
    const box = new THREE.Box3().setFromObject(obj), s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const k = 1 / Math.max(s.x, s.y, s.z, 1e-6);
    obj.scale.setScalar(k); obj.position.copy(c).multiplyScalar(-k);
    controls.target.set(0, 0, 0); camera.position.set(1.4, 0.9, 1.8); controls.update();
  }
  function applyChannel() {
    if (!root) return;
    root.traverse(o => {
      if (!o.isMesh) return;
      const src = originals.get(o);
      if (o.material !== src) o.material.dispose?.();
      o.material = ch === 'shaded' ? src : channelMaterial(src, ch);
    });
    dirty = true;
  }
  function load(file) {
    const url = URL.createObjectURL(file);
    new GLTFLoader().load(url, g => {
      URL.revokeObjectURL(url);
      if (root) { scene.remove(root); root.traverse(o => { o.geometry?.dispose(); }); }
      root = g.scene; originals = new Map();
      let tris = 0, verts = 0, maps = new Set();
      root.traverse(o => {
        if (!o.isMesh) return;
        originals.set(o, o.material);
        const gg = o.geometry; verts += gg.attributes.position.count; tris += (gg.index ? gg.index.count : gg.attributes.position.count) / 3;
        for (const k of ['map', 'metalnessMap', 'roughnessMap', 'normalMap']) if (o.material[k]) maps.add(k);
      });
      fit(root); scene.add(root); applyChannel();
      onInfo?.({ name: file.name, bytes: file.size, tris, verts, maps: [...maps] });
    }, undefined, err => { URL.revokeObjectURL(url); onInfo?.({ error: String(err && err.message || err) }); });
  }
  function frame() {
    requestAnimationFrame(frame);
    if (controls.update()) dirty = true;
    if (!dirty) return;
    dirty = false;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  controls.addEventListener('change', () => { dirty = true; });
  new ResizeObserver(() => { dirty = true; }).observe(canvas);
  requestAnimationFrame(frame);
  return { load, setChannel(c) { ch = c; applyChannel(); } };
}
