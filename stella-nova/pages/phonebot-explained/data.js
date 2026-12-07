// ============================================================================
//  HOW PHONEBOT WORKS  ·  data.js — every number that the page quotes
// ----------------------------------------------------------------------------
//  Sources (read on 2026-12-07; none of their text, images or video is copied):
//   PAPER    Hou, Wang, Koh, Hong, "PhoneBot: A Low-Cost Open Humanoid Robot
//            Platform Reusing Smartphones", arXiv:2610.08737v1 (6 Oct 2026),
//            HTML version. arXiv licence: "arXiv.org perpetual non-exclusive
//            license" (not Creative Commons). Tables are cited as "Table II".
//   SITE     https://phonebot.dev (repo hruochenUCLA2021/PhoneBot-website,
//            commit e444cd1; the repository has no licence file; the page
//            says the CAD, exports, bill of materials and assembly notes are
//            CC BY-NC 4.0).
//   MJX      https://github.com/Babean-cloud/phonebot-mjx-locomotion
//            (unofficial reimplementation, README.md; MIT for its own code).
//  Change a number only when its source changes. tests.mjs checks the sums.
//  GREP MAP: SOURCES, ROBOT, JOINTS, SERVO, RANDOMISE, TRAIN, OBS, RESULTS,
//            PHONES, UNOFFICIAL, MODELS
// ============================================================================

export const SOURCES = [
  { key: 'paper', label: 'Paper, arXiv:2610.08737', url: 'https://arxiv.org/abs/2610.08737',
    licence: 'arXiv.org perpetual non-exclusive license (not Creative Commons; no reuse of text or figures here)' },
  { key: 'site', label: 'Project site, phonebot.dev', url: 'https://phonebot.dev',
    licence: 'Hardware files (CAD, exports, bill of materials, assembly notes): CC BY-NC 4.0, as the site states. The repository has no licence file, so this page copies no text, image or video from it.' },
  { key: 'siterepo', label: 'Project site repository', url: 'https://github.com/hruochenUCLA2021/PhoneBot-website',
    licence: 'No licence file in the repository (all rights reserved apart from the CC BY-NC 4.0 notice for hardware files on the site).' },
  { key: 'mjx', label: 'Unofficial MJX reimplementation', url: 'https://github.com/Babean-cloud/phonebot-mjx-locomotion',
    licence: 'MIT for the original code; robot design files in it are CC BY-NC 4.0 and one training file is Apache-2.0 (see its NOTICE.md). Not affiliated with the PhoneBot authors.' },
];

export const AUTHORS = ['Ruochen Hou', 'Quanyou Wang', 'Daniel Koh', 'Dennis W. Hong'];
export const LAB = 'Robotics and Mechanisms Laboratory (RoMeLa), Department of Mechanical and Aerospace Engineering, UCLA';

// PAPER Sec. III and Table I; SITE hardware section.
export const ROBOT = { heightCm: 48.3, widthCm: 18.3, depthCm: 12.5, massKg: 1.8, dof: 13, legDof: 6, hardwarePriceUsd: 400,
  servoPriceUsd: 23.9, servoModel: 'DYNAMIXEL XL430-W250-T', battery: '3S', sbcPowerV: 5 };

// PAPER Table I: small humanoid research platforms (price in US dollars).
export const COMPARE = [
  { name: 'ROBOTIS OP3', height: 0.51, mass: 3.5, dof: 20, price: 13800 },
  { name: 'ToddlerBot', height: 0.56, mass: 3.4, dof: 30, price: 6000 },
  { name: 'BRUCE', height: 0.70, mass: 4.8, dof: 16, price: 9000 },
  { name: 'Berkeley Lite', height: 0.80, mass: 16.0, dof: 22, price: 5000 },
  { name: 'HighTorque MiniPi', height: 0.52, mass: 7.0, dof: 12, price: 3500 },
  { name: 'PhoneBot', height: 0.48, mass: 1.8, dof: 13, price: 400, self: true },
];

// PAPER Table II. range in degrees. leg: 'R' (J1-J6), 'L' (J7-J12), 'T' (torso).
export const JOINTS = [
  { id: 'J1', name: 'Right hip yaw', leg: 'R', range: [-90, 90] },
  { id: 'J2', name: 'Right hip roll', leg: 'R', range: [-90, 90] },
  { id: 'J3', name: 'Right hip pitch', leg: 'R', range: [-90, 123] },
  { id: 'J4', name: 'Right knee pitch', leg: 'R', range: [-90, 90] },
  { id: 'J5', name: 'Right ankle pitch', leg: 'R', range: [-90, 90] },
  { id: 'J6', name: 'Right ankle roll', leg: 'R', range: [-90, 90] },
  { id: 'J7', name: 'Left hip yaw', leg: 'L', range: [-90, 90] },
  { id: 'J8', name: 'Left hip roll', leg: 'L', range: [-90, 90] },
  { id: 'J9', name: 'Left hip pitch', leg: 'L', range: [-123, 90] },
  { id: 'J10', name: 'Left knee pitch', leg: 'L', range: [-90, 90] },
  { id: 'J11', name: 'Left ankle pitch', leg: 'L', range: [-90, 90] },
  { id: 'J12', name: 'Left ankle roll', leg: 'L', range: [-90, 90] },
  { id: 'J13', name: 'Torso yaw', leg: 'T', range: [-90, 90] },
];

// PAPER Table III (maker's figures for the XL430-W250) and Table IV (the
// torque-aware model). Units: N·m, rad/s, N·m/rad, N·m·s/rad.
export const SERVO = { gearRatio: 258.5, stallTorque: 1.4, noLoadRpm: 57, stallCurrentA: 1.3, voltage: 11.1,
  resolution: 4096, massG: 57.2,
  kpReal: 600, kdReal: 0, kpScale: 150, kdScale: 16, kp: 4.0, kd: 0, kdMin: 0.162, rho: 3.0,
  tauMax: 0.93, speedTaper: 2.0, speedMax: 5.97, tauResidual: 0.08, tauBrake: 1.4,
  damping: 0.0013, armature: 0.0083, friction: 0.069,
  offsetRange: 0.05, backlashRange: [0.02, 0.1], backlashLoad: 0.1 };

// PAPER Sec. IV-A: per-episode scale factors, uniform within each range.
export const RANDOMISE = { gains: [0.7, 1.3], torques: [0.75, 1.1], speeds: [0.9, 1.1], rho: [0.5, 1.5] };

// PAPER Sec. IV-B, IV-D and Sec. VI-A.
export const TRAIN = { algorithm: 'PPO, asymmetric actor-critic', simulator: 'MuJoCo / MJX', policyHz: 50, dt: 0.02,
  vxRange: [-0.5, 0.5], vyRange: [-0.5, 0.5], wzRange: [-1.0, 1.0], standProb: 0.1, deadzone: 0.05,
  footHeightCm: 3, torqueUtilStart: 0.8, standupHeightM: 0.282,
  seeds: 5, evalEnvs: 256, curveSteps: 1.5e8, symSteps: 5e8, symCommand: 0.5 };

// PAPER Table V. [name, dims, actor?, critic?]
export const OBS = [
  ['Angular velocity (noisy)', 3, 1, 1], ['Gravity vector (noisy)', 3, 1, 1], ['Velocity command', 3, 1, 1],
  ['Joint position (noisy)', 13, 1, 1], ['Joint velocity (noisy)', 13, 1, 1], ['Previous action', 13, 1, 1],
  ['Gait phase (cos, sin)', 4, 1, 1],
  ['Linear velocity (noisy)', 3, 0, 1], ['Angular velocity (clean)', 3, 0, 1], ['Accelerometer', 3, 0, 1],
  ['Gravity vector (clean)', 3, 0, 1], ['Linear velocity (clean)', 3, 0, 1], ['Global angular velocity', 3, 0, 1],
  ['Joint position (clean)', 13, 0, 1], ['Joint velocity (clean)', 13, 0, 1], ['Base height', 1, 0, 1],
  ['Actuator force', 13, 0, 1], ['Foot contact', 2, 0, 1], ['Foot linear velocity', 6, 0, 1], ['Foot air time', 2, 0, 1],
];
export const OBS_TOTAL = { actor: 52, critic: 120 };

// PAPER Sec. VI-A, text of the symmetry test: deterministic rollouts at about
// 4.5e8 environment steps, five seeds each, 0.5 m/s forward command.
export const RESULTS = [
  { key: 'angle', label: 'Joint-angle symmetry error (rad)', without: 0.254, with: 0.003 },
  { key: 'torque', label: 'Left-right torque imbalance (relative)', without: 0.205, with: 0.034 },
  { key: 'power', label: 'Left-right mechanical-power imbalance (relative)', without: 0.339, with: 0.040 },
];

// PAPER Table IX: CPU use of the app on four phones, percent.
export const PHONES = [
  { name: 'Honor 9', price: 'used (2017)', released: 'Jul 2017', cpu: 'Kirin 960', ram: '4/6 GB', idle: 1.1, imu: 12.1, policy: 9.8, vision: 17.9, slam: null, hri: 2.5 },
  { name: 'moto g 2025', price: '$50', released: 'Jan 2025', cpu: 'Dimensity 6300', ram: '4 GB', idle: 0.4, imu: 13.4, policy: 10.3, vision: 15.6, slam: 34.3, hri: 3.6 },
  { name: 'Galaxy A16 5G', price: '$50 to $80', released: 'Oct 2024', cpu: 'Exynos 1330', ram: '4 GB', idle: 0.8, imu: 8.5, policy: 7.1, vision: 17.6, slam: 28.3, hri: 5.2 },
  { name: 'moto g 2024', price: '$50 to $90', released: 'Mar 2024', cpu: 'Snapdragon 4 Gen 1', ram: '4 GB', idle: 0.8, imu: 9.1, policy: 6.3, vision: 16.7, slam: 25.2, hri: 4.3 },
];

// MJX README, "Highlights" and "Results": the unofficial reimplementation's
// own simulation study (not the authors' result; not on the real robot).
export const UNOFFICIAL = { massKg: 1.722, stepsPerSecond: 370000, envs: 2048, gpu: 'laptop RTX 4060 (8 GB)',
  runSteps: 1e8, runMinutes: 95, policyVersions: 7, pushMs: 0.6, fallsBefore: 84, fallsAfter: 28,
  mirrorMedianBefore: 3.4, mirrorAfter: 0.9, actor: 52, critic: 120, status: 'no hardware test yet' };
