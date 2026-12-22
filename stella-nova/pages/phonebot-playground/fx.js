// ============================================================================
//  PHONEBOT PLAYGROUND  ·  fx.js — what the simulation does, drawn on the floor
// ----------------------------------------------------------------------------
//  A footprint and a ring where a foot lands, a soft puff of dust (not on the
//  coarse tier), and a ring with an arrow where the visitor pushes. All objects
//  come from fixed pools (motion.js); a frame makes no new object. MuJoCo axes:
//  the group is a child of the renderer root. It only reads the sim.
//
//  GREP MAP
//    export function createFx ...... -> { bind(R), frame(R, dt), dispose() }
//    function land ................. print, ring, dust for one foot
//    function shove ................ the push marker
// ============================================================================
import { createFootWatch, createPool } from './motion.js';
import { floorBoxes, topZ } from './ground.js';
import { seeded } from './terrain.js';

const PUFF = 12;                                 // dust points for one landing
const MARK = { flat: [0x5aa8ff, 0.5], slope: [0x150c0a, 0.5], rough: [0x0d0906, 0.55] };
const DUST = { flat: [0.10, 0.15, 0.24], slope: [0.34, 0.24, 0.18], rough: [0.34, 0.27, 0.18] };

export function createFx(view, THREE, { coarse = false, arrow = true, makeCanvas }) {
  const group = new THREE.Group(); group.name = 'fx'; view.root.add(group);
  const own = [];
  const keep = x => { own.push(x); return x; };
  const soft = (inner, outer, n = 64) => {
    const c = makeCanvas(n, n); if (!c) return null;
    const g = c.getContext('2d'), gr = g.createRadialGradient(n / 2, n / 2, n * inner, n / 2, n / 2, n * outer);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, n, n);
    return keep(new THREE.CanvasTexture(c));
  };
  const flat = (geo, color, map) => {
    const m = keep(new THREE.MeshBasicMaterial({ color, map, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }));
    const o = new THREE.Mesh(geo, m); o.visible = false; group.add(o); return o;
  };

  // footprints and landing rings
  const printGeo = keep(new THREE.PlaneGeometry(0.085, 0.052)), ringGeo = keep(new THREE.RingGeometry(0.82, 1, 40));
  const softMap = soft(0.2, 0.5);
  const prints = createPool(coarse ? 8 : 24, coarse ? 2.5 : 5), rings = createPool(coarse ? 3 : 6, 0.45);
  const printMeshes = Array.from({ length: prints.n }, () => flat(printGeo, 0xffffff, softMap));
  const ringMeshes = Array.from({ length: rings.n }, () => flat(ringGeo, 0xffffff, null));

  // dust: one Points object, one colour for each point (additive: black = gone)
  let dust = null, motes = null, pos = null, col = null, vel = null;
  if (!coarse) {
    motes = createPool(PUFF * 10, 0.9);
    const g = keep(new THREE.BufferGeometry());
    pos = new THREE.BufferAttribute(new Float32Array(3 * motes.n), 3); col = new THREE.BufferAttribute(new Float32Array(3 * motes.n), 3); vel = new Float32Array(3 * motes.n);
    g.setAttribute('position', pos); g.setAttribute('color', col);
    dust = new THREE.Points(g, keep(new THREE.PointsMaterial({ size: 0.028, map: soft(0, 0.5), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    dust.frustumCulled = false; group.add(dust);
  }

  // push marker: a ring that opens and an arrow along the push
  const push = createPool(1, 0.8), at = [0, 0, 0], dir = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
  const shoveRing = flat(ringGeo, 0xffb266, null);
  const shoveArrow = arrow ? new THREE.ArrowHelper(dir, new THREE.Vector3(), 0.16, 0xffb266, 0.055, 0.04) : null;
  if (shoveArrow) {
    for (const part of [shoveArrow.line, shoveArrow.cone]) { part.material.transparent = true; part.material.depthTest = false; keep(part.material); }
    shoveArrow.visible = false; group.add(shoveArrow);
  }

  const rnd = seeded(41);
  let R = null, boxes = [], watch = null, kind = 'flat', lastT = 0, lastPush = 0, landings = 0;

  function clear() {
    prints.clear(); rings.clear(); push.clear(); if (motes) { motes.clear(); col.array.fill(0); col.needsUpdate = true; }
    for (const o of printMeshes) o.visible = false;
    for (const o of ringMeshes) o.visible = false;
    shoveRing.visible = false; if (shoveArrow) shoveArrow.visible = false;
    if (watch) watch.reset(); lastPush = 0;
  }
  function land(f) {
    landings++;
    const k = prints.spawn(), p = printMeshes[k], slope = kind === 'slope' ? Math.atan((topZ(boxes, f.x + 0.01, f.y) - topZ(boxes, f.x - 0.01, f.y)) / 0.02) : 0;
    p.position.set(f.x, f.y, f.z + 0.0012); p.rotation.set(0, -slope, f.yaw); p.visible = true;
    const j = rings.spawn(), o = ringMeshes[j];
    o.position.set(f.x, f.y, f.z + 0.0016); o.rotation.set(0, -slope, 0); o.visible = true;
    if (!motes) return;
    for (let i = 0; i < PUFF; i++) {
      const m = motes.spawn(), a = rnd() * Math.PI * 2, s = 0.05 + 0.09 * rnd();
      pos.array[3 * m] = f.x + Math.cos(a) * 0.028; pos.array[3 * m + 1] = f.y + Math.sin(a) * 0.022; pos.array[3 * m + 2] = f.z + 0.004;
      vel[3 * m] = Math.cos(a) * s; vel[3 * m + 1] = Math.sin(a) * s; vel[3 * m + 2] = 0.02 + 0.06 * rnd();
    }
  }
  function shove() {
    const F = R.push, n = Math.hypot(F[0], F[1]) || 1, q = R.d.qpos;
    dir.set(F[0] / n, F[1] / n, 0);
    at[0] = q[0] - dir.x * 0.09; at[1] = q[1] - dir.y * 0.09; at[2] = q[2] + 0.07;
    push.spawn();
    shoveRing.position.set(at[0], at[1], at[2]); shoveRing.quaternion.setFromUnitVectors(Z, dir); shoveRing.visible = true;
    if (shoveArrow) {
      const len = 0.09 + Math.min(0.16, n * 0.012);       // n: newtons
      shoveArrow.setDirection(dir); shoveArrow.setLength(len, 0.055, 0.04);
      shoveArrow.position.set(at[0] - dir.x * len, at[1] - dir.y * len, at[2]); shoveArrow.visible = true;
    }
  }

  function bind(next) {
    R = next; boxes = floorBoxes(R); watch = createFootWatch(R, boxes); kind = MARK[R.terrain] ? R.terrain : 'flat';
    clear(); lastT = R.d.time;
    for (const o of printMeshes) o.material.color.setHex(MARK[kind][0]);
    for (const o of ringMeshes) o.material.color.setHex(kind === 'flat' ? 0x8fc6ff : 0xe8c9a0);
  }

  function frame(Rn, dt) {
    if (Rn !== R) bind(Rn);
    if (R.d.time < lastT) clear();            // reset
    lastT = R.d.time;
    if (R.push && R.pushLeft > lastPush) shove();
    lastPush = Math.max(0, R.pushLeft);
    const landed = watch.update();
    if (landed & 1) land(watch.feet[0]);
    if (landed & 2) land(watch.feet[1]);
    prints.step(dt); rings.step(dt); push.step(dt);
    for (let i = 0; i < prints.n; i++) if (printMeshes[i].visible) { const u = prints.left(i); printMeshes[i].material.opacity = MARK[kind][1] * u; printMeshes[i].visible = u > 0; }
    for (let i = 0; i < rings.n; i++) if (ringMeshes[i].visible) { const u = rings.left(i); ringMeshes[i].material.opacity = 0.55 * u * u; ringMeshes[i].scale.setScalar(0.03 + 0.05 * (1 - u)); ringMeshes[i].visible = u > 0; }
    if (shoveRing.visible) {
      const u = push.left(0);
      shoveRing.material.opacity = 0.9 * u; shoveRing.scale.setScalar(0.025 + 0.11 * (1 - u * u)); shoveRing.visible = u > 0;
      if (shoveArrow) { shoveArrow.line.material.opacity = shoveArrow.cone.material.opacity = u; shoveArrow.visible = u > 0; }
    }
    if (motes && dt > 0) {
      motes.step(dt);
      const P = pos.array, C = col.array, c = DUST[kind], drag = Math.exp(-4 * dt);
      for (let i = 0; i < motes.n; i++) {
        const u = motes.left(i), o = 3 * i;
        if (u > 0) { P[o] += vel[o] * dt; P[o + 1] += vel[o + 1] * dt; P[o + 2] += vel[o + 2] * dt; vel[o] *= drag; vel[o + 1] *= drag; vel[o + 2] *= drag; }
        C[o] = c[0] * u; C[o + 1] = c[1] * u; C[o + 2] = c[2] * u;
      }
      pos.needsUpdate = col.needsUpdate = true;
    }
  }
  return {
    group, bind, frame,
    get landings() { return landings; },
    dispose() { view.root.remove(group); for (const x of own) x.dispose(); R = null; },
  };
}
