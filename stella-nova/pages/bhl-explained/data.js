// ============================================================================
//  HOW BERKELEY HUMANOID LITE WORKS  ·  data.js — every number the page shows
// ----------------------------------------------------------------------------
//  Each entry carries its source: a section of arXiv:2504.17249 ("paper III-A"),
//  the MJCF, or the open repo ("repo ..."). Facts only, in our own words.
//  tests.mjs checks that every decimal number in index.html is written here.
// ============================================================================
export const PAPER = {
  title: 'Demonstrating Berkeley Humanoid Lite: An Open-source, Accessible, and Customizable 3D-printed Humanoid Robot',
  authors: 'Yufeng Chi, Qiayuan Liao, Junfeng Long, Xiaoyu Huang, Sophia Shao, Borivoje Nikolic, Zhongyu Li, Koushil Sreenath',
  venue: 'RSS 2025', arxiv: '2504.17249', date: '24 Apr 2025',
};
export const LINKS = {
  site: 'https://lite.berkeley-humanoid.org',
  paper: 'https://arxiv.org/abs/2504.17249',
  repo: 'https://github.com/HybridRobotics/Berkeley-Humanoid-Lite',
  assets: 'https://github.com/HybridRobotics/Berkeley-Humanoid-Lite-Assets',
  docs: 'https://berkeley-humanoid-lite.gitbook.io/docs',
};

export const KEY = {
  height: { v: 0.8, unit: 'm', src: 'paper III-A' },
  mass: { v: 16, unit: 'kg', src: 'paper III-A' },
  massModel: { v: 16.33, unit: 'kg', src: 'MJCF, summed by this site' },
  dof: { v: 22, unit: 'DoF', src: 'paper III-A, V-B' },
  armDof: { v: 5, unit: 'DoF each', src: 'paper V-B' },
  legDof: { v: 6, unit: 'DoF each', src: 'paper III-A' },
  priceUS: { v: 5000, unit: 'USD, under', src: 'paper abstract' },
};
export const PRINT = {
  fits: { v: 200, unit: 'mm cube', src: 'paper III-C2, docs' },
  parts: { v: 'about a week', src: 'paper III-C3' },
  assembly: { v: 'about three days', src: 'paper III-C3' },
};
export const VERSIONS = { licence: '4.0', canBus: '2.0', isaacLab: '2.1', isaacSim: '4.5', src: 'repo docs' };

// ---- actuator -----------------------------------------------------------------
export const ACT = {
  gearRatio: { v: 15, unit: ':1', src: 'repo motor_configuration.json, gear_ratio -15' },
  sizes: [
    { name: '6512', count: 10, motor: 'MAD M6C12 150KV drone BLDC', bearing: '6811ZZ', src: 'paper Table III' },
    { name: '5010', count: 12, motor: null, src: 'paper Table III' },
  ],
  driver: 'B-G431B-ESC1', encoder: 'AS5600 (magnetic)',
};
// Section IV, the measured numbers
export const MEASURED = [
  { id: 'IV-A', what: 'Efficiency', value: 'about 90 %', note: 'across most operating conditions' },
  { id: 'IV-B', what: 'Transmission stiffness', value: '319.49 N m/rad', note: 'torsional, of the printed gearbox' },
  { id: 'IV-C', what: 'Durability', value: '60 h', note: '6512 on a 0.5 kg, 0.5 m pendulum, -45 to +90 deg at 0.5 Hz; backlash rose slightly' },
  { id: 'IV-D', what: 'Unit to unit', value: '+-0.5 N m', note: 'six actuators from two printers agree in torque' },
  { id: 'IV-D', what: 'Backlash, worst case', value: '0.0229 rad', note: 'standard deviation 0.0042 rad' },
  { id: 'IV-E', what: 'Arm repeatability', value: '3.433 mm', note: '5-DoF arm, 4 targets x 100 repetitions, end-effector standard deviation' },
];
export const NUM = { eff: 90, stiff: 319.49, hours: 60, pend: 0.5, pendLen: 0.5, lo: -45, hi: 90, hz: 0.5, tq: 0.5, backlash: 0.0229, backSd: 0.0042, reach: 3.433, targets: 4, reps: 100 };

// ---- cost: Table III (US dollars) ---------------------------------------------------
export const COST = {
  src: 'paper Table III',
  cols: ['US', 'China'],
  rows: [
    ['Mini PC', 129, 223],
    ['USB-CAN adapters (4x)', 68, 43],
    ['USB hubs (2x)', 36, 11],
    ['BNO085 IMU', 13, 12],
    ['6S LiPo battery', 70, 81],
    ['6512 actuators (10x)', 1880, 1563],
    ['5010 actuators (12x)', 1632, 1130],
    ['Grippers (2x)', 72, 44],
    ['Aluminium extrusions', 39, 3],
    ['3D printed components', 200, 84],
    ['Misc structural', 50, 14],
    ['Misc electronic', 123, 28],
  ],
  total: [4312, 3236],
};

// ---- electronics and rates -----------------------------------------------------------
export const ELEC = {
  cpu: 'Intel N95 mini PC, in the torso', imu: 'BNO085, USB through an Arduino',
  busMbps: { v: 1, unit: 'Mbps', src: 'paper III-A' }, buses: { v: 4, src: 'paper III-A' },
  commHz: { v: 250, unit: 'Hz', src: 'paper III-A' },
  policyHz: { v: 25, unit: 'Hz', src: 'paper V-A' },
  physicsHz: { v: 2000, unit: 'Hz', src: 'repo, physics_dt 0.5 ms (bhl-playground)' },
  battery: { cells: '6S', mAh: 4000, minutes: 30, src: 'paper III-A' },
};

// ---- learning: from the repo ---------------------------------------------------------
export const OBS = {
  groups: [
    { id: 'cmd', label: 'command vx vy wz', n: () => 3, cls: 'm5' },
    { id: 'gyro', label: 'base angular velocity', n: () => 3, cls: 'm1' },
    { id: 'grav', label: 'projected gravity', n: () => 3, cls: 'm6' },
    { id: 'q', label: 'joint position minus default', n: j => j, cls: 'm3' },
    { id: 'dq', label: 'joint velocity', n: j => j, cls: 'm2' },
    { id: 'act', label: 'previous action', n: j => j, cls: 'm4' },
  ],
  variants: { biped: { joints: 12, obs: 45, label: 'Biped' }, humanoid: { joints: 22, obs: 75, label: 'Humanoid' } },
  hidden: [256, 128, 128], act: 'ELU', actionScale: 0.25, kpLeg: 20, kpArm: 10, kd: 2, effort: 5,
  src: 'repo config',
};
export const TRAIN = {
  simDt: 0.005, decimation: 4, bipedDecimation: 8, simHz: 200, trainHz: 50,
  humanoidCmd: { vx: 1, vy: 0.5, yaw: 1.5 }, bipedCmd: { vx: 0.5, vy: 0.25, yaw: 1 },
  noise: { gyro: 0.3, gravity: 0.05, q: 0.05, dq: 2 },
  friction: [0.4, 1.2], massLo: -1, massHi: 2, iterations: 6000, wallclock: 'around two hours', torqueFrac: 30,
  src: 'repo config and docs',
};
export const PERF = { src: 'paper III-B', note: 'values only in a figure; no numbers quoted' };
export const PLATFORMS = ['Digit', 'GR1', 'THEMIS', 'OpenLoong', 'NAO', 'Unitree H1', 'Unitree G1', 'Berkeley Humanoid', 'MIT Humanoid', 'Wukong', 'Toddlerbot'];
