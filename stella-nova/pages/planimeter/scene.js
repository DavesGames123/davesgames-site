// ============================================================================
//  PLANIMETER  ·  scene.js — the 3D instrument on its drawing board
// ----------------------------------------------------------------------------
//  build(B) makes the board, the pole weight, pole arm, elbow, tracer arm,
//  tracer point, measuring wheel (red index, tick marks), graduated drum,
//  counter disc, fixed vernier plate, rail (linear mode), roll and slip
//  arrows, the field arrows, the swept-segment trail, the ink trail, the zero
//  circle and the shape. Units are cm, y is up. A board point (x, y) is at
//  three.js (x, h, -y), so the board seen from above has y up the screen and a
//  counter-clockwise loop looks counter-clockwise.
//  Heights (cm): paper top .10, shape fill .14, outline .17, wheel axle
//  .10 + rw, pole arm 1.8-2.4, tracer arm 2.6-3.2. No two parts share a plane.
//
//  sc.update(inst)         pose every part from the instrument state
//  sc.pose(a)              test pose for tools/zfight-check.mjs
//  sc.setShape / setField / setTrail / setZero / setMode / clearInk
//  sc.logSweep(E, T)       add one swept arm segment to the trail
//  GREP MAP:  function ribbon . function arrowGeo . class Strip . function build
// ============================================================================
import * as THREE from 'three';
import * as P from './planimeter.js';

const P3 = (p, h = 0) => new THREE.Vector3(p[0], h, -p[1]);

function ribbon(pts, w, y, closed = true) {          // a flat strip along a polyline
  const n = pts.length, pos = [], idx = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    pos.push(pts[i][0] - dy * w / 2, y, -(pts[i][1] + dx * w / 2), pts[i][0] + dy * w / 2, y, -(pts[i][1] - dx * w / 2));
  }
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) { const j = (i + 1) % n; idx.push(2 * i, 2 * i + 1, 2 * j, 2 * i + 1, 2 * j + 1, 2 * j); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
function arrowGeo() {                                  // flat arrow along +x, length 1
  const v = [0, 0, -0.07, 0.62, 0, -0.07, 0.62, 0, 0.07, 0, 0, -0.07, 0.62, 0, 0.07, 0, 0, 0.07, 0.62, 0, -0.2, 1, 0, 0, 0.62, 0, 0.2];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return g;
}
class Strip {                                          // growing ribbon, preallocated
  constructor(cap, w, y, mat) {
    this.cap = cap; this.w = w; this.y = y; this.n = 0; this.last = null;
    this.pos = new Float32Array(cap * 6); const idx = [];
    for (let i = 0; i < cap - 1; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    this.geo = new THREE.BufferGeometry(); this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.geo.setIndex(idx);
    this.geo.setDrawRange(0, 0); this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false;
  }
  clear() { this.n = 0; this.last = null; this.geo.setDrawRange(0, 0); }
  add(p) {
    if (this.n >= this.cap) return;
    const a = this.last || p; let dx = p[0] - a[0], dy = p[1] - a[1]; const l = Math.hypot(dx, dy);
    if (this.last && l < 0.05) return;
    if (l > 1e-9) { dx /= l; dy /= l; } else { dx = 1; dy = 0; }
    const i = this.n * 6, w = this.w / 2;
    this.pos.set([p[0] - dy * w, this.y, -(p[1] + dx * w), p[0] + dy * w, this.y, -(p[1] - dx * w)], i);
    if (this.n === 1) { const q = this.pos; q.copyWithin(0, 6, 12); }   // the first pair takes the first direction
    this.n++; this.last = p.slice();
    this.geo.setDrawRange(0, Math.max(0, (this.n - 1) * 6)); this.geo.attributes.position.needsUpdate = true;
  }
}

export function build(B) {
  const root = new THREE.Group(); B.root.add(root);
  const M = {
    board: B.mat('board', 0x6b5236, { rough: 0.8, metal: 0 }), paper: B.mat('paper', 0xeeeadb, { rough: 0.95, metal: 0 }),
    lead: B.mat('lead', 0x555a66, { metal: 0.6, rough: 0.4 }), poleArm: B.mat('poleArm', 0x3b82c4, { metal: 0.5 }), tracer: B.mat('tracerArm', 0xe8a43a, { metal: 0.5 }),
    brass: B.mat('brass', 0xd9b36a, { metal: 0.8, rough: 0.3 }), rubber: B.mat('rubber', 0x222428, { rough: 0.9, metal: 0 }), tick: B.mat('tick', 0xf4f4f0, { rough: 0.6, metal: 0 }),
    red: B.mat('red', 0xe02a2a, { rough: 0.5, metal: 0, emissive: 0x330000 }), drum: B.mat('drum', 0xcfd3dc, { metal: 0.6, rough: 0.35 }), disc: B.mat('disc', 0x8fd18a, { metal: 0.4 }),
    rail: B.mat('rail', 0x9aa0ac, { metal: 0.7, rough: 0.35 }), car: B.mat('car', 0x6b4fb0, { metal: 0.5 }),
    fill: B.mat('fill', 0x58b4ff, { rough: 1, metal: 0, alpha: 0.28 }), line: new THREE.MeshBasicMaterial({ color: 0x0b3d91, side: THREE.DoubleSide }),
    ink: new THREE.MeshBasicMaterial({ color: 0xd1218a, side: THREE.DoubleSide }), zero: new THREE.MeshBasicMaterial({ color: 0xd04a00, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false }),
    reach: new THREE.MeshBasicMaterial({ color: 0x9a9a9a, side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false }),
    roll: new THREE.MeshBasicMaterial({ color: 0xf2a900, side: THREE.DoubleSide }), slip: new THREE.MeshBasicMaterial({ color: 0x00a6c8, side: THREE.DoubleSide }),
    field: new THREE.MeshBasicMaterial({ color: 0x1b6e3c, side: THREE.DoubleSide }), sweepP: new THREE.MeshBasicMaterial({ color: 0xffa400, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }),
    sweepN: new THREE.MeshBasicMaterial({ color: 0x1fa0ff, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }),
  };
  const bw = P.BOARD.w, bh = P.BOARD.h;
  B.box(root, bw, 1.2, bh, M.board, 0, -0.6, 0);                 // top at y = 0
  B.box(root, bw - 4, 0.1, bh - 4, M.paper, 0, 0.05, 0);          // paper 0 .. 0.10
  const grid = []; for (let x = -28; x <= 28; x += 4) grid.push(x, 0.12, -18, x, 0.12, 18); for (let y = -18; y <= 18; y += 4) grid.push(-30, 0.12, -y, 30, 0.12, -y);
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(grid, 3)); root.add(new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: 0xb9b4a0 })));

  // --- pole, arms, elbow ---
  const poleG = new THREE.Group(); root.add(poleG);
  B.cyl(poleG, 2.0, 1.6, M.lead, 0, 0.9, 0); B.cyl(poleG, 0.4, 1.2, M.brass, 0, 2.3, 0); B.cyl(poleG, 0.8, 0.75, M.brass, 0, 2.125, 0, 24);
  const poleArm = new THREE.Group(); root.add(poleArm);
  const paBar = B.box(poleArm, 1, 0.6, 0.9, M.poleArm, 0.5, 2.1, 0);              // length set per pose
  const elbowBoss = B.cyl(poleArm, 0.8, 0.68, M.poleArm, 1, 2.12, 0, 24); elbowBoss.userData.atEnd = true;
  const tracerArm = new THREE.Group(); root.add(tracerArm);
  const taBar = B.box(tracerArm, 1, 0.6, 0.9, M.tracer, 0.5, 2.9, 0);
  const elbowG = new THREE.Group(); root.add(elbowG);
  B.cyl(elbowG, 0.45, 1.4, M.brass, 0, 2.9, 0, 20); B.cyl(elbowG, 0.7, 0.2, M.brass, 0, 2.5, 0, 24);
  B.add(elbowG, new THREE.SphereGeometry(0.62, 18, 12), M.brass, 0, 3.75, 0);
  const rail = new THREE.Group(); root.add(rail); B.box(rail, 64, 0.4, 1.2, M.rail, 0, 0.3, 0); const carriage = new THREE.Group(); root.add(carriage);
  B.box(carriage, 3, 1.5, 2.2, M.car, 0, 1.45, 0); B.box(carriage, 1.2, 0.3, 3.4, M.car, 0, 0.55, 0);
  // stylus (one lathe, no coplanar caps), cursor ring
  const stylus = new THREE.Group(); root.add(stylus);
  B.add(stylus, new THREE.LatheGeometry([new THREE.Vector2(0.02, 0.1), new THREE.Vector2(0.3, 0.9), new THREE.Vector2(0.3, 3.9), new THREE.Vector2(0.02, 3.9)].map(v => v), 18), M.lead, 0, 0, 0);
  const ring = B.add(stylus, new THREE.RingGeometry(0.75, 1.0, 40), M.red, 0, 0.2, 0); ring.rotation.x = -Math.PI / 2;

  // --- measuring wheel: axis along the tracer arm, hangs under it ---
  const wheelG = new THREE.Group(); root.add(wheelG);          // local +x = arm direction, origin on the board under the wheel contact
  const RW = P.RW, axleY = 0.1 + RW;
  const wheel = new THREE.Group(); wheel.position.y = axleY; wheelG.add(wheel);
  const tread = B.cyl(wheel, RW, 0.5, M.rubber, 0, 0, 0, 48); tread.rotation.z = Math.PI / 2;
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, t = B.box(wheel, 0.5 + 0.06, 0.14, 0.14, i === 0 ? M.red : M.tick, 0, 0, 0); if (i === 0) t.scale.set(1.15, 1.6, 2.2);
    t.position.set(0, Math.cos(a) * (RW + 0.01), Math.sin(a) * (RW + 0.01)); t.rotation.x = a; }
  B.cyl(wheelG, 0.13, 1.6, M.lead, 0, axleY, 0, 12).rotation.z = Math.PI / 2;
  for (const sx of [-0.62, 0.62]) B.box(wheelG, 0.14, 2.4 - 0.1, 0.5, M.lead, sx * 1.2, 0.1 + 1.15 + 0.0 + 0.1, 0);   // fork uprights up to the arm
  // drum on the same axle, beside the wheel, with graduations drawn in a texture, plus a fixed vernier plate
  const drumTex = (() => { const c = document.createElement('canvas'); c.width = 1024; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#d9dde6'; g.fillRect(0, 0, 1024, 64);
    g.fillStyle = '#111'; g.font = 'bold 20px sans-serif'; for (let i = 0; i < 100; i++) { const x = i * 10.24; g.fillRect(x, 0, i % 10 === 0 ? 3 : 1.5, i % 5 === 0 ? 30 : 18); if (i % 10 === 0) g.fillText(String(i / 10), x + 5, 56); }
    g.fillStyle = '#e02a2a'; g.fillRect(0, 0, 6, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t; })();
  const drum = new THREE.Group(); drum.position.set(1.55, axleY + 1.15, 0); wheelG.add(drum);
  const dm = B.add(drum, new THREE.CylinderGeometry(0.95, 0.95, 0.9, 40, 1, true), new THREE.MeshStandardMaterial({ map: drumTex, metalness: 0.3, roughness: 0.5, side: THREE.DoubleSide }), 0, 0, 0); dm.rotation.z = Math.PI / 2;
  B.cyl(drum, 0.5, 0.2, M.brass, 0, 0, 0, 16).rotation.z = Math.PI / 2; drum.children[1].position.x = 0.62;
  const ver = new THREE.Group(); ver.position.set(1.55, axleY + 1.15, 0); wheelG.add(ver);
  B.box(ver, 0.75, 0.12, 0.34, M.tick, 0, 1.08, 0.0); for (let i = 0; i < 11; i++) B.box(ver, 0.05, 0.06, 0.05 + (i % 5 === 0 ? 0.1 : 0), M.red, -0.35 + i * 0.07, 1.17, 0);
  const counter = new THREE.Group(); counter.position.set(-1.7, axleY + 1.15, 0); wheelG.add(counter);   // counts whole wheel turns: 1/10 turn per wheel turn
  const cdisc = B.cyl(counter, 0.8, 0.2, M.disc, 0, 0, 0, 30); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, t = B.box(counter, 0.08, 0.26, 0.28, i === 0 ? M.red : M.lead, Math.cos(a) * 0.74, 0, Math.sin(a) * 0.74); t.rotation.y = -a; }
  B.box(wheelG, 0.14, 0.3, 0.9, M.red, -1.7, axleY + 1.15 + 0.25, 0.7);

  // --- arrows: roll (along n) and slip (along u) at the wheel contact ---
  const rollA = new THREE.Mesh(arrowGeo(), M.roll), slipA = new THREE.Mesh(arrowGeo(), M.slip); rollA.position.y = 0.32; slipA.position.y = 0.45; root.add(rollA, slipA);

  // --- shape, field, zero circle, reach rings, ink, sweep trail ---
  const shapeG = new THREE.Group(); root.add(shapeG);
  const zeroG = new THREE.Group(), reachG = new THREE.Group(); root.add(zeroG, reachG);
  const fieldMesh = new THREE.InstancedMesh(arrowGeo(), M.field, 1200); fieldMesh.frustumCulled = false; fieldMesh.count = 0; root.add(fieldMesh);
  const ink = new Strip(9000, 0.22, 0.2, M.ink); root.add(ink.mesh);
  const CAPQ = 2600, sw = new Float32Array(CAPQ * 18), swn = new Float32Array(CAPQ * 18); let nq = 0, nn = 0, lastSw = null;
  const swGeo = new THREE.BufferGeometry(), swGeoN = new THREE.BufferGeometry();
  swGeo.setAttribute('position', new THREE.BufferAttribute(sw, 3)); swGeoN.setAttribute('position', new THREE.BufferAttribute(swn, 3)); swGeo.setDrawRange(0, 0); swGeoN.setDrawRange(0, 0);
  const swM = new THREE.Mesh(swGeo, M.sweepP), swMn = new THREE.Mesh(swGeoN, M.sweepN); swM.frustumCulled = swMn.frustumCulled = false; swM.renderOrder = 2; swMn.renderOrder = 2; swM.position.y = 0.26; swMn.position.y = 0.3; root.add(swM, swMn);
  const sline = new Float32Array(CAPQ * 6), slG = new THREE.BufferGeometry(); slG.setAttribute('position', new THREE.BufferAttribute(sline, 3)); slG.setDrawRange(0, 0);
  const slM = new THREE.LineSegments(slG, new THREE.LineBasicMaterial({ color: 0x7a4a00 })); slM.frustumCulled = false; slM.position.y = 0.34; root.add(slM);
  let trailOn = false, nl = 0;

  const sc = { root, cfg: P.DEF.polar, wheelPos: new THREE.Vector3(), tracerPos: new THREE.Vector3() };
  sc.setShape = pts => { shapeG.clear(); if (!pts) return; const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
    const f = new THREE.Mesh(new THREE.ShapeGeometry(sh), M.fill); f.rotation.x = -Math.PI / 2; f.position.y = 0.14; shapeG.add(f);
    const l = new THREE.Mesh(ribbon(pts, 0.28, 0.17, true), M.line); shapeG.add(l); };
  sc.setZero = (cfg, on) => { zeroG.clear(); if (!on) return; const z = P.zeroCircle(cfg), c = []; for (let i = 0; i < 180; i++) { const t = P.TAU * i / 180; c.push([cfg.pole[0] + z.r * Math.cos(t), cfg.pole[1] + z.r * Math.sin(t)]); }
    zeroG.add(new THREE.Mesh(ribbon(c, 0.3, 0.22, true), M.zero)); };
  sc.setMode = cfg => { sc.cfg = cfg; const pol = cfg.mode === 'polar'; poleG.visible = poleArm.visible = pol; rail.visible = carriage.visible = !pol; rail.position.set(0, 0, -cfg.y0 || 0);
    reachG.clear(); if (pol) { const l = P.reachLimits(cfg); for (const d of [l.dmin, l.dmax]) { const c = []; for (let i = 0; i < 180; i++) { const t = P.TAU * i / 180; c.push([cfg.pole[0] + d * Math.cos(t), cfg.pole[1] + d * Math.sin(t)]); } reachG.add(new THREE.Mesh(ribbon(c, 0.16, 0.19, true), M.reach)); } }
    sc.setField(sc.fieldOn); };
  sc.fieldOn = false;
  sc.setField = on => { sc.fieldOn = on; fieldMesh.visible = on; if (!on) return; const cfg = sc.cfg, m = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3(); let k = 0;
    for (let x = -28; x <= 28; x += 2.4) for (let y = -16; y <= 16; y += 2.4) { if (k >= 1200) break; const f = P.fieldAt(cfg, [x, y]); if (!f) continue;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(f.F[1], f.F[0])); sv.set(1.5, 1, 1.5); pv.set(x - 0.75 * f.F[0], 0.24, -(y - 0.75 * f.F[1])); m.compose(pv, q, sv); fieldMesh.setMatrixAt(k++, m); }
    fieldMesh.count = k; fieldMesh.instanceMatrix.needsUpdate = true; };
  sc.setTrail = on => { trailOn = on; swM.visible = swMn.visible = slM.visible = on; };
  sc.clearInk = () => { ink.clear(); nq = nn = nl = 0; lastSw = null; swGeo.setDrawRange(0, 0); swGeoN.setDrawRange(0, 0); slG.setDrawRange(0, 0); };
  sc.inkAdd = T => ink.add(T);
  sc.logSweep = (E, T, sign) => {                      // one swept quad per call, coloured by the sign of the sweep
    if (!trailOn) return;
    if (nl < CAPQ) { sline.set([E[0], 0, -E[1], T[0], 0, -T[1]], nl * 6); nl++; slG.setDrawRange(0, nl * 2); slG.attributes.position.needsUpdate = true; }
    if (lastSw) { const [e0, t0] = lastSw, pos = sign >= 0 ? sw : swn, i = sign >= 0 ? nq : nn; if (i < CAPQ) {
      pos.set([e0[0], 0, -e0[1], t0[0], 0, -t0[1], T[0], 0, -T[1], e0[0], 0, -e0[1], T[0], 0, -T[1], E[0], 0, -E[1]], i * 18);
      if (sign >= 0) { nq++; swGeo.setDrawRange(0, nq * 6); swGeo.attributes.position.needsUpdate = true; } else { nn++; swGeoN.setDrawRange(0, nn * 6); swGeoN.attributes.position.needsUpdate = true; } } }
    lastSw = [E.slice(), T.slice()];
  };
  const lay = (g, a, b, len, y) => { g.position.set(a[0], 0, -a[1]); g.rotation.y = Math.atan2(b[1] - a[1], b[0] - a[0]); g.userData.len = len; };
  // inst: makeInst object; vel: { roll, slip } recent rates (cm per s) for the arrows
  sc.update = (I, vel = { roll: 0, slip: 0 }) => {
    const S = I.S, c = I.cfg, pole = c.pole, phi = S.phi, pol = c.mode === 'polar';
    if (pol) { const dx = S.E[0] - pole[0], dy = S.E[1] - pole[1], l = Math.hypot(dx, dy);
      poleG.position.set(pole[0], 0, -pole[1]); poleArm.position.set(pole[0], 0, -pole[1]); poleArm.rotation.y = Math.atan2(dy, dx); paBar.scale.x = l; paBar.position.x = l / 2; elbowBoss.position.x = l; }
    carriage.position.set(S.E[0], 0, -S.E[1]);
    elbowG.position.set(S.E[0], 0, -S.E[1]);
    tracerArm.position.set(S.E[0], 0, -S.E[1]); tracerArm.rotation.y = phi; taBar.scale.x = c.L; taBar.position.x = c.L / 2;
    stylus.position.set(S.T[0], 0, -S.T[1]);
    const W = I.W(); wheelG.position.set(W[0], 0, -W[1]); wheelG.rotation.y = phi;
    const th = I.roll() / P.RW; wheel.rotation.x = -th; drum.rotation.x = -th; counter.rotation.y = th / 10 * 1;
    drumTex.offset.x = 0;
    sc.wheelPos.set(W[0], 0.1 + P.RW, -W[1]); sc.tracerPos.set(S.T[0], 0.2, -S.T[1]);
    // arrows: roll along n, slip along u; length grows with the rate, sign flips the arrow
    const place = (a, ang, v) => { const L = Math.min(6, Math.abs(v) * 0.5); a.visible = L > 0.05; a.position.x = W[0]; a.position.z = -W[1]; a.rotation.y = ang + (v < 0 ? Math.PI : 0); a.scale.set(Math.max(L, 0.01), 1, 1); };
    place(rollA, phi + Math.PI / 2, vel.roll); place(slipA, phi, vel.slip);
  };
  // test pose for zfight-check: the tracer on a circle, built on a real instrument
  const test = P.makeInst({ ...P.DEF.polar }); sc.setMode(test.cfg); sc.setTrail(true); sc.setShape(P.makeShape('lake').pts); sc.setField(true);
  test.place([0, 0]); sc.update(test, { roll: 3, slip: 2 });
  sc.pose = a => { test.place([4 * Math.cos(a), 4 * Math.sin(a)]); sc.update(test, { roll: 3, slip: 2 }); };
  sc.test = test;
  return sc;
}
export { ribbon, arrowGeo };
