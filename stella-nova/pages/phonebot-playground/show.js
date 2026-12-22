// ============================================================================
//  PHONEBOT PLAYGROUND  ·  show.js — dresses the MuJoCo Lab renderer's scene
// ----------------------------------------------------------------------------
//  The shared renderer (../mujoco-lab/render) draws the physics geoms. This
//  file hides the robot geoms after each setSim and draws the designed robot
//  (robot.js) on the same bodies, with the phone face (screen.js) and the light
//  (stage.js). The page
//  (main.js) and the screensaver (saver.js) both use it. It only reads the sim.
//
//  GREP MAP
//    export function createShow ... -> { bind(R), frame(R, dt), dispose() }
// ============================================================================
import { buildRobot } from './robot.js';
import { createStage } from './stage.js';
import { drawFace, SCREEN_W, SCREEN_H } from './screen.js';
import { faceState, loadOf } from './signals.js';

const domCanvas = (w, h) => { if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export function createShow(view, { THREE, phone = false, makeCanvas = domCanvas } = {}) {
  const sc = makeCanvas(SCREEN_W, SCREEN_H), g2 = sc && sc.getContext('2d');
  const tex = sc ? new THREE.CanvasTexture(sc) : null;
  if (tex) { tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; }
  const robot = buildRobot(THREE, { phone, screenMap: tex });
  view.root.add(robot.group);
  const stage = createStage(view, THREE, { phone });
  let R = null, t = 0, drawT = 1, last = '';

  function bind(next) {
    R = next;
    for (const m of view.meshes) if (m.userData.body > 0) m.visible = false;
    robot.bind(R.S);
    drawT = 1;
  }
  function face(dt) {
    t += dt; drawT += dt;
    const state = faceState(R);
    if (!g2 || (drawT < (phone ? 0.1 : 0.05) && state === last)) return;
    drawT = 0; last = state;
    const s = R.stats(), load = loadOf(s.torqueSum, R.params.tauMax * 6);
    drawFace(g2, { state, t, speed: s.speed, load, turn: R.cmd.turn });
    tex.needsUpdate = true;
  }
  return {
    robot,
    bind,
    // call once per drawn frame, before view.render()
    frame(Rn, dt = 1 / 60) {
      if (Rn !== R) bind(Rn);
      robot.update(R, dt);
      stage.follow(R);
      face(dt);
    },
    dispose() { robot.dispose(); stage.dispose(); if (tex) tex.dispose(); R = null; },
  };
}
