// ============================================================================
//  PHONEBOT PLAYGROUND  ·  stage.js — studio light for the designed robot
// ----------------------------------------------------------------------------
//  Replaces the lights of the MuJoCo Lab renderer on this page only: ACES tone
//  mapping, a RoomEnvironment map for reflections (the metals need it), and a
//  key light with a tight shadow box that follows the pelvis on a whole-texel
//  grid, so that shadows do not shimmer while the robot walks.
//
//  GREP MAP
//    export function createStage ... -> { follow(R), dispose() }
// ============================================================================
import { snapToTexel } from './signals.js';

const DIR = [0.9, 2.0, 0.7];     // from the target to the key light, three.js axes
const HALF = 0.6;                // half size of the shadow box, metres

export function createStage(view, THREE, { phone = false } = {}) {
  const { scene, renderer } = view;
  const old = scene.children.filter(o => o.isLight);
  for (const l of old) { l.visible = false; l.castShadow = false; }
  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x1a1c24, 0.7);
  const key = new THREE.DirectionalLight(0xfff1e0, 2.4), rim = new THREE.DirectionalLight(0x7fb4ff, 1.6);
  rim.position.set(-2, 1.2, -1.5);
  const size = phone ? 1024 : 2048;
  key.castShadow = true; key.shadow.mapSize.set(size, size);
  Object.assign(key.shadow.camera, { left: -HALF, right: HALF, top: HALF, bottom: -HALF, near: 0.1, far: 4 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0002; key.shadow.normalBias = 0.004; key.shadow.radius = 3;
  scene.add(hemi, key, key.target, rim);

  let env = null, alive = true;
  if (renderer) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    import('../../vendor/three@0.160.0/examples/jsm/environments/RoomEnvironment.js').then(({ RoomEnvironment }) => {
      if (!alive) return;
      const gen = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(renderer);
      env = gen.fromScene(room, 0.04);
      scene.environment = env.texture;
      gen.dispose();
      room.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    }).catch(e => console.warn('phonebot: no environment map', e));
  }
  return {
    key,
    follow(R) {
      const q = R.d.qpos, t = snapToTexel([q[0], 0.15, -q[1]], DIR, 2 * HALF / size);   // MuJoCo -> three
      key.target.position.set(...t);
      key.position.set(t[0] + DIR[0] * 0.8, t[1] + DIR[1] * 0.8, t[2] + DIR[2] * 0.8);
    },
    dispose() {
      alive = false;
      scene.remove(hemi, key, key.target, rim);
      key.dispose(); if (env) env.dispose();
      scene.environment = null;
    },
  };
}
