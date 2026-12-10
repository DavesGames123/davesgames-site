#!/usr/bin/env python3
# ============================================================================
#  BERKELEY HUMANOID LITE  ·  convert.py — one-time conversion of the
#  upstream robot files for pages/bhl-playground and pages/bhl-explained
# ----------------------------------------------------------------------------
#  Reads two clones:
#    --main    HybridRobotics/Berkeley-Humanoid-Lite         (code MIT; README
#              puts the other assets under CC BY-SA 4.0)
#    --assets  HybridRobotics/Berkeley-Humanoid-Lite-Assets  (CC BY-SA 4.0)
#  Writes stella-nova/vendor/berkeley-humanoid-lite/:
#    LICENCE-CC-BY-SA-4.0, LICENCE-MIT ..... upstream licence texts, unchanged
#    mjcf/*.xml ............................ upstream MJCF, unchanged
#    configs/<policy>.yaml ................. upstream deploy configs, unchanged
#    derived/<policy>.json ................. MLP weights (float32, base64),
#                                            the config values, reference
#                                            outputs and a reference rollout
#    derived/visual.bin .................... decimated STL meshes, keyed by
#                                            the upstream mesh file name
#
#  The visual meshes are 41 MB (26 STL files). The robot MJCF gives every
#  body an explicit <inertial> and collides only with primitives, so the
#  decimated meshes change the picture and nothing in the physics. The
#  script checks it: it runs the rollout on the full and on the decimated
#  meshes and stores both base paths.
#
#  Observation order (45 or 75 numbers), from the biped/humanoid env_cfg.py
#  PolicyCfg: command vx vy wz, base angular velocity (IMU gyro), projected
#  gravity, q - q0, dq, last action. No scales and no normalizer (the ONNX
#  graph is four Gemm layers with ELU). Action: q* = q0 + 0.25 a.
#
#  Needs: python 3.12, mujoco==3.15.0, onnx, onnxruntime, numpy, pyyaml,
#  trimesh, fast-simplification.
#  Run:
#    python3 tools/bhl/convert.py --main <clone> --assets <clone> \
#        --out stella-nova/vendor/berkeley-humanoid-lite
#
#  GREP MAP
#    def export_policy ..... ONNX -> JSON, reference outputs
#    def visual_pack ....... decimated meshes
#    def load_model ........ MJCF + mesh dict -> MjModel (VFS-like)
#    def rollout ........... the upstream MujocoSimulator loop, headless
# ============================================================================
import argparse, base64, json, os, re, shutil, struct, tempfile
import numpy as np
import onnx, onnxruntime as ort, yaml, mujoco, trimesh, fast_simplification
from onnx import numpy_helper

POLICIES = {'policy_humanoid': 'berkeley_humanoid_lite.xml', 'policy_biped_50hz': 'berkeley_humanoid_lite_biped.xml'}
SCENES = {'berkeley_humanoid_lite.xml': 'bhl_scene.xml', 'berkeley_humanoid_lite_biped.xml': 'bhl_biped_scene.xml'}
ROBOT = 'data/robots/berkeley_humanoid/berkeley_humanoid_lite/'
TRI_BUDGET = 90000


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a, dtype='<f4').tobytes()).decode()


def export_policy(main, name, out):
    cfg = yaml.safe_load(open(f'{main}/configs/{name}.yaml'))
    m = onnx.load(f'{main}/checkpoints/{name}.onnx')
    ops = [n.op_type for n in m.graph.node]
    assert ops == ['Gemm', 'Elu', 'Gemm', 'Elu', 'Gemm', 'Elu', 'Gemm'], ops
    for n in m.graph.node:
        if n.op_type == 'Elu':
            alpha = [a.f for a in n.attribute if a.name == 'alpha']
            assert not alpha or abs(alpha[0] - 1) < 1e-9, alpha
        if n.op_type == 'Gemm':
            at = {a.name: (a.i if a.type == 2 else a.f) for a in n.attribute}
            assert at.get('transB', 0) == 1 and at.get('alpha', 1) == 1 and at.get('beta', 1) == 1, at
    W = {t.name: numpy_helper.to_array(t) for t in m.graph.initializer}
    layers = [{'W': b64(W[f'actor.{i}.weight']), 'b': b64(W[f'actor.{i}.bias']), 'out': int(W[f'actor.{i}.weight'].shape[0]),
               'in': int(W[f'actor.{i}.weight'].shape[1])} for i in (0, 2, 4, 6)]
    keep = ['control_dt', 'policy_dt', 'physics_dt', 'num_joints', 'joints', 'joint_kp', 'joint_kd', 'effort_limits',
            'default_base_position', 'default_joint_positions', 'num_observations', 'num_actions', 'action_scale',
            'action_indices', 'action_limit_lower', 'action_limit_upper']
    sess = ort.InferenceSession(f'{main}/checkpoints/{name}.onnx')
    rng = np.random.default_rng(7)
    X = rng.normal(0, 0.5, (24, layers[0]['in'])).astype(np.float32)
    Y = np.stack([sess.run(None, {sess.get_inputs()[0].name: x[None]})[0][0] for x in X])
    pol = {'kind': 'mlp-elu', 'source': f'checkpoints/{name}.onnx', 'layers': layers,
           'cfg': {k: cfg[k] for k in keep},
           'ref': {'x': b64(X), 'y': b64(Y), 'n': len(X)}}
    return pol, cfg


def read_stl(path, cell=0.0005):
    """Load an STL and weld it on a 0.5 mm grid. The Onshape export has
    sliver triangles and near-duplicate vertices, and the quadric simplifier
    stops at about half the faces on it. After the weld it reaches the
    budget."""
    mesh = trimesh.load(path, force='mesh', process=True)
    v = np.asarray(mesh.vertices, np.float64)
    _, inv = np.unique(np.round(v / cell).astype(np.int64), axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    V = np.zeros((inv.max() + 1, 3)); np.add.at(V, inv, v); V /= np.bincount(inv)[:, None]
    t = inv[np.asarray(mesh.faces, np.int64)]
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    return V, t


def visual_pack(mesh_dir, files):
    raw = {f: read_stl(os.path.join(mesh_dir, f)) for f in files}
    total = sum(len(t) for _, t in raw.values())
    out, header, payload = {}, [], bytearray()
    for f, (v, t) in raw.items():
        want = max(400, int(TRI_BUDGET * len(t) / total))
        if len(t) > want:
            v2, t2 = fast_simplification.simplify(v.astype(np.float32), t.astype(np.int32), target_reduction=1 - want / len(t))
        else:
            v2, t2 = v, t
        assert len(v2) < 65536, (f, len(v2))
        out[f] = (np.asarray(v2, np.float32), np.asarray(t2, np.uint16))
        vb = out[f][0].astype('<f4').tobytes(); tb = out[f][1].astype('<u2').tobytes()
        header.append({'name': f, 'offset': len(payload), 'length': len(vb) + len(tb), 'nv': len(v2), 'nt': len(t2), 'nt_full': int(len(t))})
        payload += vb + tb
        if len(payload) % 4: payload += b'\0' * (4 - len(payload) % 4)
    h = json.dumps({'files': header}).encode()
    h += b' ' * ((4 - (4 + len(h)) % 4) % 4)
    return struct.pack('<I', len(h)) + h + bytes(payload), out, total


def stl_bytes(v, t):
    b = bytearray(84); struct.pack_into('<I', b, 80, len(t))
    for a, c, d in t:
        b += struct.pack('<12fH', 0, 0, 0, *v[a], *v[c], *v[d], 0)
    return bytes(b)


def load_model(mjcf_dir, xml, meshes):
    """meshes: file name -> STL bytes. The MJCF says meshdir="assets" and
    file="merged/<name>.stl"; the same paths go into the browser VFS."""
    d = tempfile.mkdtemp()
    for f in os.listdir(mjcf_dir):
        if f.endswith('.xml'): shutil.copy(os.path.join(mjcf_dir, f), d)
    os.makedirs(os.path.join(d, 'assets/merged'))
    for f, by in meshes.items():
        open(os.path.join(d, 'assets/merged', f), 'wb').write(by)
    return mujoco.MjModel.from_xml_path(os.path.join(d, SCENES[xml]))


def quat_inv_rot(q, v):
    w, x = q[0], q[1:]
    return v * (2 * w * w - 1) - np.cross(x, v) * w * 2 + x * np.dot(x, v) * 2


def rollout(m, cfg, run_policy, cmd, seconds):
    """The MujocoSimulator loop of berkeley_humanoid_lite/environments/mujoco.py:
    policy every policy_dt, PD + torque clip every physics step."""
    m.opt.timestep = cfg['physics_dt']
    d = mujoco.MjData(m)
    N = cfg['num_joints']; q0 = np.array(cfg['default_joint_positions'])
    kp, kd, lim = (np.array(cfg[k]) for k in ('joint_kp', 'joint_kd', 'effort_limits'))
    d.qpos[0:3] = cfg['default_base_position']; d.qpos[3:7] = [1, 0, 0, 0]; d.qpos[7:] = q0
    sub = round(cfg['policy_dt'] / cfg['physics_dt']); s0 = 3 * m.nu
    a = np.zeros(N); path = []
    for k in range(int(round(seconds / cfg['policy_dt']))):
        q = d.sensordata[0:N]; dq = d.sensordata[N:2 * N]
        quat = d.sensordata[s0:s0 + 4]; gyro = d.sensordata[s0 + 4:s0 + 7]
        obs = np.concatenate([cmd, gyro, quat_inv_rot(quat, np.array([0, 0, -1.])), q - q0, dq, a]).astype(np.float32)
        a = np.clip(run_policy(obs).astype(np.float64), cfg['action_limit_lower'], cfg['action_limit_upper'])
        tgt = q0 + a * cfg['action_scale']
        for _ in range(sub):
            d.ctrl[:] = np.clip(kp * (tgt - d.sensordata[0:N]) - kd * d.sensordata[N:2 * N], -lim, lim)
            mujoco.mj_step(m, d)
        if (k + 1) % round(0.5 / cfg['policy_dt']) == 0:
            path.append([round(float(d.time), 4)] + [round(float(x), 5) for x in d.qpos[0:3]])
    return path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--main', required=True); ap.add_argument('--assets', required=True); ap.add_argument('--out', required=True)
    A = ap.parse_args()
    out = A.out; os.makedirs(f'{out}/mjcf', exist_ok=True); os.makedirs(f'{out}/configs', exist_ok=True); os.makedirs(f'{out}/derived', exist_ok=True)
    shutil.copy(f'{A.assets}/LICENCE', f'{out}/LICENCE-CC-BY-SA-4.0')
    shutil.copy(f'{A.main}/LICENCE', f'{out}/LICENCE-MIT')
    mjcf_dir = f'{A.assets}/{ROBOT}mjcf'
    for f in ['berkeley_humanoid_lite.xml', 'berkeley_humanoid_lite_biped.xml', 'bhl_scene.xml', 'bhl_biped_scene.xml']:
        shutil.copy(f'{mjcf_dir}/{f}', f'{out}/mjcf/{f}')
    files = sorted({re.sub(r'^.*/', '', f) for f in re.findall(r'file="([^"]+\.stl)"', open(f'{mjcf_dir}/berkeley_humanoid_lite.xml').read())})
    pack, small, total = visual_pack(f'{A.assets}/{ROBOT}meshes', files)
    open(f'{out}/derived/visual.bin', 'wb').write(pack)
    print(f'visual.bin {len(pack)} bytes, {sum(len(t) for _, t in small.values())} of {total} triangles')
    full = {f: open(f'{A.assets}/{ROBOT}meshes/{f}', 'rb').read() for f in files}
    dec = {f: stl_bytes(*small[f]) for f in files}
    for name, xml in POLICIES.items():
        shutil.copy(f'{A.main}/configs/{name}.yaml', f'{out}/configs/{name}.yaml')
        pol, cfg = export_policy(A.main, name, out)
        sess = ort.InferenceSession(f'{A.main}/checkpoints/{name}.onnx'); iname = sess.get_inputs()[0].name
        run = lambda o: sess.run(None, {iname: o[None]})[0][0]
        runs = {}
        for tag, cmd in (('walk', [0.4, 0, 0]), ('turn', [0.3, 0, 0.8]), ('stand', [0, 0, 0])):
            pf = rollout(load_model(mjcf_dir, xml, full), cfg, run, np.array(cmd, np.float32), 6)
            pd = rollout(load_model(mjcf_dir, xml, dec), cfg, run, np.array(cmd, np.float32), 6)
            err = max(abs(a - b) for r1, r2 in zip(pf, pd) for a, b in zip(r1, r2))
            print(f'{name} {tag}: full-mesh vs decimated max diff {err:.2e}; final {pf[-1]}')
            runs[tag] = {'cmd': cmd, 'path': pd, 'path_full_mesh': pf}
        pol['rollout'] = runs
        pol['mjcf'] = xml; pol['scene'] = SCENES[xml]
        json.dump(pol, open(f'{out}/derived/{name}.json', 'w'), separators=(',', ':'))
        print(f'{name}.json written')


if __name__ == '__main__':
    main()
