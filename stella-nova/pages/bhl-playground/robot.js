// ============================================================================
//  BERKELEY HUMANOID LITE PLAYGROUND  ·  robot.js — model, policy, deploy loop
// ----------------------------------------------------------------------------
//  The sim2sim loop of the upstream repo (berkeley_humanoid_lite/
//  environments/mujoco.py, MujocoSimulator) in JS, on the MuJoCo Lab core
//  (MuJoCo 3.15 WASM). No DOM and no THREE: tests.mjs runs it in node.
//
//  FILES (stella-nova/vendor/berkeley-humanoid-lite, from tools/bhl/convert.py)
//    mjcf/<robot>.xml + <scene>.xml ... upstream MJCF, unchanged (CC BY-SA 4.0)
//    derived/visual.bin ............... decimated STL meshes; the MJCF wants
//                                       them at assets/merged/<file>.stl
//    derived/<policy>.json ............ MLP weights + upstream config values
//
//  DEPLOY LOOP (the upstream order)
//    every policy_dt (humanoid 25 Hz, biped 50 Hz):
//      obs = [ cmd vx vy wz, gyro, g_b, q - q0, dq, a_prev ]   (45 or 75)
//      a = MLP(obs)   four layers, ELU, no normalizer
//      q* = q0 + 0.25 a
//    every physics_dt (0.5 ms):
//      tau = clip(kp (q* - q) - kd dq, +-effort_limit), mj_step
//
//  PLAYGROUND KNOBS (ours, not upstream; all default to the upstream run)
//    mode 'policy' | 'hold' (PD to q0) | 'limp' (zero torque)
//    torqueScale ... multiplies effort_limits
//    latency ....... policy outputs wait this many policy steps
//    noise ......... the training observation noise (env_cfg Unoise ranges)
//    payload ....... kg added to the base body
//    friction ...... multiplies the sliding friction of every geom
//    push(dvx, dvy)  adds a base velocity change, as the training push does
//
//  GREP MAP
//    export const VARIANTS ........ humanoid (22 joints) and biped (12)
//    export function unpack ....... visual.bin reader
//    export function stlBytes ..... binary STL for the MuJoCo VFS
//    export function opaqueMaterials  material alpha -> 1 before compile
//    export function createMLP .... the policy network in plain JS
//    export async function loadBHL  fetch + compile -> sim with controller
//    function makeObs ............. the observation vector
//    function physicsStep ......... PD + clip + mj_step
//    function policyStep .......... obs -> action -> targets
// ============================================================================
import { createSim } from '../mujoco-lab/core/engine.js';

export const V = '../../vendor/berkeley-humanoid-lite/';
export const VARIANTS = {
  humanoid: {
    label: 'Humanoid · 22 joints', policy: 'policy_humanoid',
    // command ranges of config/humanoid/env_cfg.py CommandsCfg
    range: { vx: [-1, 1], vy: [-0.5, 0.5], wz: [-1.5, 1.5] },
  },
  biped: {
    label: 'Biped · 12 leg joints', policy: 'policy_biped_50hz',
    range: { vx: [-0.5, 0.5], vy: [-0.25, 0.25], wz: [-1, 1] },
  },
};
// env_cfg.py PolicyCfg Unoise half-widths: gyro, gravity, q, dq
export const NOISE = { gyro: 0.3, grav: 0.05, q: 0.05, dq: 2.0 };

// [u32 header length][header JSON {files:[{name,offset,length,nv,nt}]}][payload]
// payload per entry: float32 xyz * nv, then uint16 abc * nt
export function unpack(buf) {
  const ab = buf instanceof ArrayBuffer ? buf : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const n = new DataView(ab).getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 4, n)));
  const base = 4 + n, out = {};
  for (const e of H.files) {
    const o = base + e.offset;
    out[e.name] = { v: new Float32Array(ab.slice(o, o + 12 * e.nv)), t: new Uint16Array(ab.slice(o + 12 * e.nv, o + 12 * e.nv + 6 * e.nt)), ntFull: e.nt_full };
  }
  return out;
}

export function stlBytes(v, t) {
  const nt = t.length / 3, ab = new ArrayBuffer(84 + 50 * nt), dv = new DataView(ab);
  dv.setUint32(80, nt, true);
  for (let f = 0; f < nt; f++) {
    let o = 84 + 50 * f + 12;
    for (let k = 0; k < 3; k++) { const i = t[3 * f + k] * 3; dv.setFloat32(o, v[i], true); dv.setFloat32(o + 4, v[i + 1], true); dv.setFloat32(o + 8, v[i + 2], true); o += 12; }
  }
  return new Uint8Array(ab);
}

export function f32(b64) {
  const s = atob(b64), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return new Float32Array(u.buffer);
}

// Gemm (y = W x + b, W row-major [out][in]) and ELU between layers
export function createMLP(P) {
  const L = P.layers.map(l => ({ W: f32(l.W), b: f32(l.b), n: l.out, m: l.in, y: new Float32Array(l.out) }));
  return {
    nin: L[0].m, nout: L[L.length - 1].n, layers: L,
    run(x) {
      let a = x;
      for (let li = 0; li < L.length; li++) {
        const { W, b, n, m, y } = L[li], last = li === L.length - 1;
        for (let r = 0; r < n; r++) {
          let s = b[r]; const o = r * m;
          for (let k = 0; k < m; k++) s += W[o + k] * a[k];
          y[r] = last || s > 0 ? s : Math.expm1(s);
        }
        a = y;
      }
      return a;
    },
  };
}

// world vector v into the frame of quaternion q (w x y z), the upstream
// quat_rotate_inverse formula: v (2w^2 - 1) - 2w (u x v) + 2u (u . v).
// It equals R^T v for a unit q and gives -v for the zero quaternion that
// the upstream first observation reads, so the first action matches.
export function rotInv(q, v, out) {
  const [w, x, y, z] = q, [a, b, c] = v, s = 2 * w * w - 1, dt = 2 * (x * a + y * b + z * c);
  const cx = y * c - z * b, cy = z * a - x * c, cz = x * b - y * a;
  out[0] = a * s - 2 * w * cx + x * dt;
  out[1] = b * s - 2 * w * cy + y * dt;
  out[2] = c * s - 2 * w * cz + z * dt;
  return out;
}

// <material ... rgba="r g b a"> -> alpha 1. Other rgba attributes stay.
export function opaqueMaterials(xml) {
  return xml.replace(/(<material\b[^>]*\brgba=")(\S+) (\S+) (\S+) (\S+)(")/g, '$1$2 $3 $4 1$6');
}

// get(path, 'text' | 'json' | 'buf'), paths relative to the page
export async function loadBHL(mj, key, get, opts = {}) {
  const VAR = VARIANTS[key], vdir = opts.vendor || V;
  const P = await get(vdir + `derived/${VAR.policy}.json`, 'json');
  const [xml, scene, vis] = await Promise.all([
    get(vdir + 'mjcf/' + P.mjcf, 'text'), get(vdir + 'mjcf/' + P.scene, 'text'),
    opts.visual ? Promise.resolve(opts.visual) : get(vdir + 'derived/visual.bin', 'buf').then(unpack),
  ]);
  // The upstream <material> rgba has alpha 0.65-0.77. A see-through robot
  // shows the inner CAD shells (screws, gears, rotor stacks) through the
  // outer shell, and the faces sort badly. Draw it opaque: set alpha 1 in
  // the text before compile. The file on disk stays unchanged.
  const files = { [P.mjcf]: opaqueMaterials(xml) };
  for (const f of new Set((xml.match(/file="[^"]+\.stl"/g) || []).map(s => s.slice(6, -1)))) {
    const name = f.replace(/^.*\//, ''), e = vis[name];
    if (!e) throw new Error('visual.bin has no ' + name);
    files['assets/' + f] = stlBytes(e.v, e.t);
  }
  const S = createSim(mj, { name: 'bhl-' + key, xml: scene, files });
  S.visual = vis;
  attachController(mj, S, P, VAR, key);
  return S;
}

function attachController(mj, S, P, VAR, key) {
  const { m, d } = S, c = P.cfg, N = c.num_joints;
  m.opt.timestep = c.physics_dt;
  const sub = Math.round(c.policy_dt / c.physics_dt);
  const q0 = Float64Array.from(c.default_joint_positions), kp = Float64Array.from(c.joint_kp), kd = Float64Array.from(c.joint_kd);
  const lim = Float64Array.from(c.effort_limits);
  const net = createMLP(P);
  const s0 = 3 * m.nu;   // sensordata: jointpos N, jointvel N, jointactuatorfrc N, imu quat, imu gyro
  const base = S.bodyNames.indexOf('base'), mass0 = m.body_mass[base];
  const fr0 = Float64Array.from({ length: m.ngeom }, (_, g) => m.geom_friction[3 * g]);
  const G = [0, 0, -1], gb = [0, 0, 0], vb = [0, 0, 0];
  const queue = [];
  let rng = 12345;
  const rnd = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };
  const uni = h => (2 * rnd() - 1) * h;

  Object.assign(S, {
    key, variant: VAR, policyCfg: c, joints: c.joints.slice(), N, q0, kp, kd, effort: lim, sub,
    cmd: new Float64Array(3), obs: new Float32Array(c.num_observations), action: new Float32Array(N),
    target: Float64Array.from(q0), tau: new Float64Array(N), policySteps: 0,
    mode: 'policy', torqueScale: 1, latency: 0, noise: false, payload: 0, friction: 1,
    pushes: 0, fallen: false, peakTau: new Float64Array(N), satFrac: 0,
    jointRange: c.joints.map(j => { const ji = S.jointNames.indexOf(j); return [m.jnt_range[2 * ji], m.jnt_range[2 * ji + 1]]; }),
  });

  // jointactuatorfrc fills N values after jointvel, so the IMU quat sits at 3N
  const qi = s0;
  const imuQuat = () => { const s = d.sensordata; return [s[qi], s[qi + 1], s[qi + 2], s[qi + 3]]; };

  function makeObs() {
    const o = S.obs, s = d.sensordata;
    o[0] = S.cmd[0]; o[1] = S.cmd[1]; o[2] = S.cmd[2];
    const nz = S.noise;
    for (let k = 0; k < 3; k++) o[3 + k] = s[qi + 4 + k] + (nz ? uni(NOISE.gyro) : 0);
    rotInv(imuQuat(), G, gb);
    for (let k = 0; k < 3; k++) o[6 + k] = gb[k] + (nz ? uni(NOISE.grav) : 0);
    for (let i = 0; i < N; i++) {
      o[9 + i] = s[i] - q0[i] + (nz ? uni(NOISE.q) : 0);
      o[9 + N + i] = s[N + i] + (nz ? uni(NOISE.dq) : 0);
      o[9 + 2 * N + i] = S.action[i];
    }
    return o;
  }

  function policyStep() {
    if (S.mode === 'policy') {
      const a = net.run(makeObs());
      const lo = c.action_limit_lower, hi = c.action_limit_upper;
      const out = new Float32Array(N);
      for (let i = 0; i < N; i++) out[i] = Math.min(hi, Math.max(lo, a[i]));
      queue.push(out);
      while (queue.length > S.latency + 1) queue.shift();
      const use = queue.length > S.latency ? queue[0] : null;
      if (use) { S.action.set(use); for (let i = 0; i < N; i++) S.target[i] = q0[i] + use[i] * c.action_scale; }
    } else {
      makeObs();
      S.target.set(q0);
    }
    S.policySteps++;
  }

  let sat = 0, cnt = 0;
  function physicsStep() {
    const s = d.sensordata;
    for (let i = 0; i < N; i++) {
      const L = lim[i] * S.torqueScale;
      let t = S.mode === 'limp' ? 0 : kp[i] * (S.target[i] - s[i]) - kd[i] * s[N + i];
      if (t > L) { t = L; sat++; } else if (t < -L) { t = -L; sat++; }
      S.tau[i] = t; d.ctrl[i] = t;
      const at = Math.abs(t); if (at > S.peakTau[i]) S.peakTau[i] = at;
    }
    cnt += N;
    S.step(1);
  }

  // one control period: policy, then sub physics steps
  S.control = () => {
    policyStep();
    for (let k = 0; k < sub; k++) physicsStep();
    S.satFrac = cnt ? sat / cnt : 0; sat = 0; cnt = 0;
    rotInv(imuQuat(), G, gb);
    S.fallen = d.qpos[2] < -0.3 || gb[2] > -0.5;
  };
  // run whole control periods for real seconds; the rest carries over
  let acc = 0;
  S.run = (seconds, speed = 1, maxPeriods = 12) => {
    acc += seconds * speed;
    let n = Math.floor(acc / c.policy_dt + 1e-9);
    if (n > maxPeriods) { n = maxPeriods; acc = 0; } else acc -= n * c.policy_dt;
    for (let i = 0; i < n; i++) S.control();
    return n;
  };

  // upstream: true reads the first observation before any mj_forward, as
  // the upstream reset does (all sensors zero); the page uses the default
  S.resetRobot = ({ upstream = false } = {}) => {
    mj.mj_resetData(m, d);
    d.qpos[0] = c.default_base_position[0]; d.qpos[1] = c.default_base_position[1]; d.qpos[2] = c.default_base_position[2];
    d.qpos[3] = 1; d.qpos[4] = d.qpos[5] = d.qpos[6] = 0;
    for (let i = 0; i < N; i++) d.qpos[7 + i] = q0[i];
    if (!upstream) mj.mj_forward(m, d);
    S.action.fill(0); S.target.set(q0); S.tau.fill(0); S.obs.fill(0); S.peakTau.fill(0);
    queue.length = 0; acc = 0; S.policySteps = 0; S.fallen = false; rng = 12345;
  };
  S.push = (dvx, dvy) => { d.qvel[0] += dvx; d.qvel[1] += dvy; S.pushes++; };
  S.setPayload = kg => { S.payload = kg; m.body_mass[base] = mass0 + kg; };
  S.setFriction = mu => { S.friction = mu; for (let g = 0; g < m.ngeom; g++) m.geom_friction[3 * g] = fr0[g] * mu; };
  S.setCmd = (vx, vy, wz) => {
    const r = VAR.range, cl = (x, [a, b]) => Math.min(b, Math.max(a, x));
    S.cmd[0] = cl(vx, r.vx); S.cmd[1] = cl(vy, r.vy); S.cmd[2] = cl(wz, r.wz);
  };
  S.bodyVel = () => { rotInv([d.qpos[3], d.qpos[4], d.qpos[5], d.qpos[6]], [d.qvel[0], d.qvel[1], d.qvel[2]], vb); return [vb[0], vb[1], d.qvel[5]]; };
  S.basePos = () => [d.qpos[0], d.qpos[1], d.qpos[2]];
  S.jointPos = i => d.sensordata[i];
  S.jointVel = i => d.sensordata[N + i];
  S.mass = () => { let s = 0; for (let b = 1; b < m.nbody; b++) s += m.body_mass[b]; return s; };
  S.net = net;
  S.resetRobot();
}
