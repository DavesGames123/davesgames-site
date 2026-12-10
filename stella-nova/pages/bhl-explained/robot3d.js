// ============================================================================
//  robot3d.js — Figure 1: the real model, posed and drawn (no stepping)
// ----------------------------------------------------------------------------
//  loadBHL (../bhl-playground/robot.js) builds the 22-joint sim. This module
//  only writes qpos and calls mj_forward; the MuJoCo Lab renderer (three r160)
//  reads mjData. The loop runs while the figure is on screen and the tab shows.
//
//  export function poseQ(S, sliders)  slider values -> qpos of the joints
//  export async function mountRobot(ui)  ui = { canvas, msg, list, groups, wave,
//      reset, read }; returns { dispose }
// ============================================================================
import { groupOf, prettyJoint, jointPose, deg } from './logic.js';

export const GROUPS = [['arm_left', 'Left arm'], ['arm_right', 'Right arm'], ['leg_left', 'Left leg'], ['leg_right', 'Right leg']];

// s: { group: -1..1, joint: { index: -1..1 } }; returns angle for each joint index
export function anglesFor(S, s) {
  return S.joints.map((n, i) => {
    const v = s.joint && s.joint[i] != null ? s.joint[i] : (s.group && s.group[groupOf(n)]) || 0;
    return jointPose(S.jointRange[i], S.q0[i], v);
  });
}
export function applyPose(mj, S, angles) {
  for (let i = 0; i < S.N; i++) S.d.qpos[7 + i] = angles[i];
  mj.mj_forward(S.m, S.d);
}
// the wave: shoulder, elbow, hip, knee and ankle pitch swing; left and right in antiphase
export function waveSliders(S, t) {
  const joint = {};
  S.joints.forEach((n, i) => {
    const side = n.includes('_left_') ? 0 : Math.PI;
    if (/arm_.*shoulder_pitch/.test(n)) joint[i] = 0.9 * Math.sin(2.2 * t + side);
    else if (/arm_.*elbow_pitch/.test(n)) joint[i] = 0.5 + 0.5 * Math.sin(2.2 * t + side + 1.2);
    else if (/leg_.*hip_pitch/.test(n)) joint[i] = 0.5 * Math.sin(2.2 * t + side);
    else if (/leg_.*knee_pitch/.test(n)) joint[i] = 0.4 + 0.4 * Math.sin(2.2 * t + side + 1.5);
    else if (/leg_.*ankle_pitch/.test(n)) joint[i] = 0.3 * Math.sin(2.2 * t + side + 3);
  });
  return { joint };
}

const get = async (p, kind) => {
  const r = await fetch(p);
  if (!r.ok) throw new Error(p + ' ' + r.status);
  return kind === 'json' ? r.json() : kind === 'buf' ? new Uint8Array(await r.arrayBuffer()) : r.text();
};

export async function mountRobot(ui) {
  const [{ loadMuJoCo }, { loadBHL }, { createMjRenderer }, THREE] = await Promise.all([
    import('../mujoco-lab/core/engine.js'), import('../bhl-playground/robot.js'),
    import('../mujoco-lab/render/renderer.js'), import('three'),
  ]);
  const mj = await loadMuJoCo(), S = await loadBHL(mj, 'humanoid', get);
  const phone = matchMedia('(max-width: 819px)').matches;
  const R = createMjRenderer(ui.canvas, S, { THREE, phone, theme: 'night', shadows: !phone, interact: false });
  const state = { group: {}, joint: {}, sel: -1, wave: false, t0: performance.now(), dirty: true, visible: false };

  R.setCamera({ mode: 'free', azimuth: 135, elevation: -8, distance: 2.1, lookat: [0, 0, 0.42] });
  ui.msg.hidden = true;
  // our own orbit and zoom: the renderer's pointer spring would pull on a body we never step
  const cv = ui.canvas, ptr = new Map(); let pinch = 0;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
  cv.addEventListener('pointerup', e => ptr.delete(e.pointerId));
  cv.addEventListener('pointercancel', e => ptr.delete(e.pointerId));
  cv.addEventListener('pointermove', e => {
    const p = ptr.get(e.pointerId); if (!p) return;
    if (ptr.size === 1) { const c = R.getCamera(); R.setCamera({ azimuth: c.azimuth - (e.clientX - p[0]) * 0.4, elevation: Math.max(-85, Math.min(60, c.elevation - (e.clientY - p[1]) * 0.3)) }); }
    p[0] = e.clientX; p[1] = e.clientY;
    if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) { const c = R.getCamera(); R.setCamera({ distance: Math.max(0.8, Math.min(5, c.distance * pinch / d)) }); } pinch = d; }
  });
  cv.addEventListener('wheel', e => { e.preventDefault(); const c = R.getCamera(); R.setCamera({ distance: Math.max(0.8, Math.min(5, c.distance * Math.exp(e.deltaY * 0.001))) }); }, { passive: false });

  // sliders per group
  ui.groups.textContent = '';
  for (const [id, label] of GROUPS) {
    const l = document.createElement('label'), r = document.createElement('input');
    r.type = 'range'; r.min = -1; r.max = 1; r.step = 0.02; r.value = 0; r.setAttribute('aria-label', label + ' sweep');
    r.addEventListener('input', () => { state.group[id] = +r.value; state.joint = {}; state.wave = false; ui.wave.classList.remove('on'); state.dirty = true; });
    l.append(label, r); ui.groups.append(l); r.dataset.g = id;
  }
  // joint list
  const btns = S.joints.map((n, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = prettyJoint(n);
    b.addEventListener('click', () => select(i)); ui.list.append(b); return b;
  });
  function select(i) {
    state.sel = i; btns.forEach((b, k) => b.classList.toggle('on', k === i));
    const [lo, hi] = S.jointRange[i], body = S.m.jnt_bodyid[S.jointNames.indexOf(S.joints[i])];
    R.select(body);
    ui.read.textContent = `${prettyJoint(S.joints[i])}: range ${deg(lo)} to ${deg(hi)} degrees (${lo.toFixed(2)} to ${hi.toFixed(2)} rad), default ${deg(S.q0[i])} degrees. Drag the slider to move only this joint.`;
    ensureJointSlider(i);
  }
  let js = null;
  function ensureJointSlider(i) {
    if (!js) { js = document.createElement('input'); js.type = 'range'; js.min = -1; js.max = 1; js.step = 0.02; js.setAttribute('aria-label', 'Selected joint'); js.style.width = '100%'; ui.read.after(js); }
    js.value = state.joint[i] || 0;
    js.oninput = () => { state.joint = { [i]: +js.value }; state.wave = false; ui.wave.classList.remove('on'); state.dirty = true; };
  }
  ui.wave.onclick = () => { state.wave = !state.wave; ui.wave.classList.toggle('on', state.wave); state.t0 = performance.now(); state.dirty = true; };
  ui.reset.onclick = () => { state.group = {}; state.joint = {}; state.wave = false; ui.wave.classList.remove('on'); ui.groups.querySelectorAll('input').forEach(r => { r.value = 0; }); if (js) js.value = 0; state.dirty = true; };

  const io = new IntersectionObserver(es => { state.visible = es.some(e => e.isIntersecting); if (state.visible) loop(); }, { rootMargin: '80px' });
  io.observe(ui.canvas);
  const ro = new ResizeObserver(() => R.resize()); ro.observe(ui.canvas);
  let raf = 0;
  function loop() {
    cancelAnimationFrame(raf);
    if (!state.visible || document.hidden) return;
    raf = requestAnimationFrame(loop);
    if (state.wave || state.dirty) {
      const s = state.wave ? waveSliders(S, (performance.now() - state.t0) / 1000) : state;
      applyPose(mj, S, anglesFor(S, s)); state.dirty = false;
    }
    R.render();
  }
  document.addEventListener('visibilitychange', loop);
  applyPose(mj, S, anglesFor(S, state));
  return { dispose() { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); R.dispose(); } };
}
