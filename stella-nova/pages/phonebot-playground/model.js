// ============================================================================
//  PHONEBOT PLAYGROUND  ·  model.js — this site's own approximate MJCF
// ----------------------------------------------------------------------------
//  NOT the authors' model. The PhoneBot design files (CAD, URDF, meshes) are
//  CC BY-NC 4.0, so this site does not copy them. This file builds a small
//  phone-driven biped from facts that the public project site states: 48.3 cm
//  tall, 1.8 kg with the phone, 13 actuated joints (six per leg and one torso
//  yaw), one servo per joint. Link lengths, masses and joint ranges are this
//  site's own rough guesses (capsules and boxes, a box for the phone).
//  No DOM and no wasm: it returns MJCF text.
//
//  Frame: z up, the robot faces +x, its left side is +y.
//  Joint axes: hip_yaw z; hip_roll x (positive = foot to +y); hip_pitch -y
//  (positive = thigh forward); knee +y (positive = bend); ankle_pitch +y
//  (positive = toe down, flat foot when ankle = hip - knee); ankle_roll x.
//  Servos are <motor> actuators: ctrl is a torque, computed in controller.js.
//
//  GREP MAP
//    export const JOINTS ........ 13 joints: name, side, range, stand value
//    export const DIMS .......... link lengths, foot size, total mass target
//    export function modelXML ... the whole scene (robot, light, floor)
//    export const BODY_PELVIS ... name of the free-joint body
//    export function standQpos .. keyframe values for the 13 joints
// ============================================================================
import { terrainXML } from './terrain.js';

export const DIMS = {
  thigh: 0.12, shank: 0.12, ankleH: 0.03, hipHalf: 0.045,   // metres
  footHalf: [0.06, 0.035, 0.006], pelvisZ: 0.305, massTarget: 1.8, heightTarget: 0.483,
};
export const BODY_PELVIS = 'pelvis';
export const ROOT_JOINT = 'root_free';

// stand pose: knees bent a little, flat feet (ankle = hip - knee)
const H0 = 0.3, K0 = 0.6;
export const JOINTS = [
  { name: 'torso_yaw', side: '', kind: 'yaw', range: [-0.8, 0.8], stand: 0 },
  ...['l', 'r'].flatMap(s => [
    { name: `${s}_hip_yaw`, side: s, kind: 'hip_yaw', range: [-0.6, 0.6], stand: 0 },
    { name: `${s}_hip_roll`, side: s, kind: 'hip_roll', range: [-0.6, 0.6], stand: 0 },
    { name: `${s}_hip_pitch`, side: s, kind: 'hip_pitch', range: [-1.2, 1.2], stand: H0 },
    { name: `${s}_knee`, side: s, kind: 'knee', range: [0, 2.0], stand: K0 },
    { name: `${s}_ankle_pitch`, side: s, kind: 'ankle_pitch', range: [-0.9, 0.9], stand: H0 - K0 },
    { name: `${s}_ankle_roll`, side: s, kind: 'ankle_roll', range: [-0.5, 0.5], stand: 0 },
  ]),
];
export const ACT_NAMES = JOINTS.map(j => 'm_' + j.name);
export const standQpos = () => JOINTS.map(j => j.stand);
const f = x => +x.toFixed(5);
const r2 = a => `${f(a[0])} ${f(a[1])}`;

function leg(s) {
  const sg = s === 'l' ? 1 : -1, D = DIMS, fh = D.footHalf;
  const jr = n => { const j = JOINTS.find(x => x.name === n); return `range="${r2(j.range)}"`; };
  const J = (n, axis) => `<joint name="${n}" axis="${axis}" ${jr(n)} limited="true" damping="0.02" armature="0.004" frictionloss="0.01"/>`;
  return `
      <body name="${s}_hip_yaw" pos="0 ${f(sg * D.hipHalf)} -0.02">
        ${J(`${s}_hip_yaw`, '0 0 1')}
        <geom type="box" size="0.02 0.02 0.012" mass="0.05" rgba="0.55 0.58 0.66 1"/>
        <body name="${s}_hip_roll" pos="0 0 -0.025">
          ${J(`${s}_hip_roll`, '1 0 0')}
          <geom type="box" size="0.022 0.022 0.018" mass="0.06" rgba="0.55 0.58 0.66 1"/>
          <body name="${s}_thigh" pos="0 0 0">
            ${J(`${s}_hip_pitch`, '0 -1 0')}
            <geom type="capsule" fromto="0 0 0 0 0 -${D.thigh}" size="0.016" mass="0.12" rgba="0.9 0.55 0.25 1"/>
            <body name="${s}_shank" pos="0 0 -${D.thigh}">
              ${J(`${s}_knee`, '0 1 0')}
              <geom type="capsule" fromto="0 0 0 0 0 -${D.shank}" size="0.014" mass="0.10" rgba="0.9 0.55 0.25 1"/>
              <body name="${s}_ankle" pos="0 0 -${D.shank}">
                ${J(`${s}_ankle_pitch`, '0 1 0')}
                <geom type="box" size="0.02 0.02 0.012" mass="0.04" rgba="0.55 0.58 0.66 1"/>
                <body name="${s}_foot" pos="0 0 0">
                  ${J(`${s}_ankle_roll`, '1 0 0')}
                  <geom name="${s}_sole" type="box" size="${fh.join(' ')}" pos="0.01 0 ${f(-D.ankleH + fh[2])}" mass="0.06" rgba="0.2 0.22 0.28 1"/>
                </body>
              </body>
            </body>
          </body>
        </body>
      </body>`;
}

export function modelXML({ terrain = 'flat', friction = 0.9, seed = 7 } = {}) {
  const D = DIMS;
  const motors = JOINTS.map(j => `<motor name="m_${j.name}" joint="${j.name}" gear="1" ctrllimited="true" ctrlrange="-1.5 1.5"/>`).join('\n    ');
  return `<mujoco model="phonebot_site_approximation">
  <compiler angle="radian" autolimits="true"/>
  <option timestep="0.002" integrator="implicitfast" solver="Newton" iterations="30" tolerance="1e-8" cone="pyramidal"/>
  <default>
    <geom contype="1" conaffinity="0" condim="4" friction="0.1 0.02 0.0001" solref="0.004 1"/>
  </default>
  <worldbody>
    <light name="key" directional="true" pos="1 -1 3" dir="-0.3 0.3 -1" diffuse="0.8 0.8 0.8"/>
    ${terrainXML(terrain, { friction, seed })}
    <body name="${BODY_PELVIS}" pos="0 0 ${D.pelvisZ}">
      <freejoint name="${ROOT_JOINT}"/>
      <geom type="box" size="0.03 0.055 0.02" mass="0.40" rgba="0.55 0.58 0.66 1"/>
      <body name="torso" pos="0 0 0.02">
        <joint name="torso_yaw" axis="0 0 1" range="${r2(JOINTS[0].range)}" limited="true" damping="0.02" armature="0.004" frictionloss="0.01"/>
        <geom name="electronics" type="box" size="0.03 0.05 0.035" pos="0 0 0.04" mass="0.30" rgba="0.55 0.58 0.66 1"/>
        <geom name="phone" type="box" size="0.005 0.038 0.07" pos="0.03 0 0.1" mass="0.20" rgba="0.1 0.12 0.16 1"/>
        <geom name="phone_screen" type="box" size="0.0012 0.034 0.064" pos="0.0362 0 0.1" mass="0.0005" rgba="0.35 0.6 0.95 1"/>
      </body>${leg('l')}${leg('r')}
    </body>
  </worldbody>
  <actuator>
    ${motors}
  </actuator>
  <keyframe>
    <key name="stand" qpos="0 0 ${f(D.pelvisZ)} 1 0 0 0 ${standQpos().join(' ')}"/>
  </keyframe>
</mujoco>`;
}
