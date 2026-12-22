// ============================================================================
//  CANNONBALL 3D  ·  pages/cannonball-3d/cannon.js — cannon model and shot FX
// ----------------------------------------------------------------------------
//  buildCannon(THREE, stage) -> { group, muzzle, pose(c, yaw, pitch, kick),
//  dispose() }. A field gun: a tapered barrel with a muzzle swell, brass
//  reinforce rings and a cascabel, trunnions, a wooden carriage with a
//  trail and two spoked wheels. The carriage turns for yaw. The barrel tips
//  about the trunnions for pitch and slides back for recoil. The sizes and
//  the trunnion point come from sim.js, so the muzzle of the mesh is the
//  muzzle of the physics.
//
//  createShotFx(THREE, { phone }) -> { group, fire(shot), tick(dt), kick,
//  clear() }. Muzzle flash, a short point light (not on phones) and pooled
//  smoke puffs. Everything is made once; tick() allocates nothing.
//
//  Our code (davesgames.io); the upstream credit is in sim.js.
//
//  grep -n targets: "export function buildCannon", "function makeWheel",
//  "export function createShotFx", "export function recoilAt"
// ============================================================================
import { BORE_R, MUZZLE_LEN } from './sim.js';

export const RECOIL_S = 0.32, FLASH_S = 0.09, SMOKE_S = 1.8;
const WHEEL_R = 0.218, AXLE_Y = 0.24;

// The recoil fraction (0..1) at a time after a shot: a fast kick, a slow return.
export function recoilAt(age) {
  const u = age / RECOIL_S;
  if (u <= 0 || u >= 1) return 0;
  if (u < 0.16) return u / 0.16;
  const v = (u - 0.16) / 0.84;
  return 1 - v * v * (3 - 2 * v);
}

export function buildCannon(THREE, stage) {
  const iron = stage.material('#59606e', 'metal'), dark = stage.material('#2c3038', 'metal');
  const brass = stage.material('#d0a04e', 'metal'), wood = stage.material('#8b5a2e', 'matte'), wood2 = stage.material('#6d4423', 'matte');
  const black = new THREE.MeshBasicMaterial({ color: 0x050506, side: THREE.DoubleSide });
  const geos = [];
  const mesh = (parent, g, m, x = 0, y = 0, z = 0) => {
    geos.push(g);
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o;
  };
  // a cylinder along x or z
  const rod = (ra, rb, len, axis, n = 20) => { const g = new THREE.CylinderGeometry(ra, rb, len, n); if (axis === 'x') g.rotateZ(Math.PI / 2); else g.rotateX(Math.PI / 2); return g; };

  const group = new THREE.Group();                  // at (x, 0, z); turns for yaw
  const carriage = new THREE.Group(); group.add(carriage);
  const tip = new THREE.Group(); carriage.add(tip); // at the trunnions; pitch
  const barrel = new THREE.Group(); tip.add(barrel); // slides back on recoil

  // the barrel: one lathe profile (radius, z), breech to muzzle face
  const prof = [[0.001, -0.305], [0.09, -0.3], [0.148, -0.275], [0.158, -0.22], [0.152, -0.06], [0.14, -0.04], [0.136, 0.14], [0.124, 0.16],
    [0.116, 0.37], [0.124, 0.41], [0.142, 0.445], [0.14, 0.465], [0.124, MUZZLE_LEN], [BORE_R, MUZZLE_LEN]].map(p => new THREE.Vector2(p[0], p[1]));
  const body = new THREE.LatheGeometry(prof, 36); body.rotateX(Math.PI / 2);
  mesh(barrel, body, iron);
  for (const [z, r] of [[-0.235, 0.158], [-0.05, 0.147], [0.15, 0.132], [0.395, 0.121]]) mesh(barrel, new THREE.TorusGeometry(r, 0.014, 10, 36), brass, 0, 0, z);
  mesh(barrel, new THREE.TorusGeometry(BORE_R + 0.016, 0.012, 10, 36), brass, 0, 0, MUZZLE_LEN - 0.012);
  // the bore
  const bore = new THREE.CylinderGeometry(BORE_R, BORE_R, 0.2, 28, 1, true); bore.rotateX(Math.PI / 2);
  mesh(barrel, bore, black, 0, 0, MUZZLE_LEN - 0.1).castShadow = false;
  mesh(barrel, new THREE.CircleGeometry(BORE_R, 28), black, 0, 0, MUZZLE_LEN - 0.2).castShadow = false;
  // the cascabel: a neck and a knob behind the breech
  mesh(barrel, rod(0.035, 0.05, 0.07, 'z'), iron, 0, 0, -0.33);
  mesh(barrel, new THREE.SphereGeometry(0.055, 20, 14), brass, 0, 0, -0.385);
  mesh(barrel, new THREE.SphereGeometry(0.018, 10, 8), brass, 0, 0.155, -0.2);   // vent
  const muzzle = new THREE.Object3D(); muzzle.position.z = MUZZLE_LEN; barrel.add(muzzle);
  // trunnions, on the tip node so that the barrel slides between them
  mesh(tip, rod(0.042, 0.042, 0.46, 'x'), dark);

  // the carriage: two cheeks cut from a side profile (z, y), and the trail
  const pivotY = 0.38;
  const side = new THREE.Shape();
  side.moveTo(-0.66, 0.015); side.lineTo(-0.52, 0.015); side.lineTo(0.13, 0.19); side.lineTo(0.15, 0.31); side.lineTo(0.06, pivotY + 0.035);
  side.lineTo(-0.07, pivotY + 0.035); side.lineTo(-0.2, 0.29); side.lineTo(-0.66, 0.085); side.closePath();
  for (const x of [-0.19, 0.19]) {
    const g = new THREE.ExtrudeGeometry(side, { depth: 0.04, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 });
    g.translate(0, 0, -0.02); g.rotateY(-Math.PI / 2);
    mesh(carriage, g, wood, x, 0, 0);
    mesh(carriage, rod(0.054, 0.054, 0.06, 'x'), brass, x, pivotY, 0);             // cap square
  }
  mesh(carriage, new THREE.BoxGeometry(0.34, 0.06, 0.14), wood2, 0, 0.055, -0.58); // trail transom
  mesh(carriage, new THREE.BoxGeometry(0.34, 0.07, 0.08), wood2, 0, 0.18, -0.2);
  mesh(carriage, new THREE.BoxGeometry(0.4, 0.03, 0.05), dark, 0, 0.028, -0.66);   // spade
  mesh(carriage, rod(0.03, 0.03, 0.7, 'x'), dark, 0, AXLE_Y, 0.04);
  function makeWheel(x) {
    const w = new THREE.Group(); w.position.set(x, AXLE_Y, 0.04);
    mesh(w, new THREE.TorusGeometry(WHEEL_R, 0.022, 8, 40), dark).rotation.y = Math.PI / 2;
    mesh(w, new THREE.TorusGeometry(WHEEL_R - 0.033, 0.022, 8, 40), wood).rotation.y = Math.PI / 2;
    const spoke = new THREE.BoxGeometry(0.026, WHEEL_R - 0.04, 0.026); spoke.translate(0, (WHEEL_R - 0.04) / 2, 0);
    for (let k = 0; k < 10; k++) mesh(w, spoke, wood).rotation.x = k * Math.PI / 5;
    mesh(w, rod(0.052, 0.052, 0.09, 'x'), wood2);
    mesh(w, rod(0.028, 0.028, 0.115, 'x'), brass);
    carriage.add(w); return w;
  }
  const wheels = [makeWheel(-0.3), makeWheel(0.3)];

  return {
    group, muzzle,
    // c: the trunnion point of sim.cannonPose; kick: recoil fraction 0..1
    pose(c, yaw, pitch, kick) {
      group.position.set(c.x, 0, c.z); group.rotation.y = yaw;
      tip.position.y = c.y; tip.rotation.x = -pitch;
      barrel.position.z = -0.11 * kick;
      carriage.position.z = -0.06 * kick;
      for (const w of wheels) w.rotation.x = -0.06 * kick / WHEEL_R;
    },
    dispose() { for (const g of geos) g.dispose(); black.dispose(); },
  };
}

// A soft round dot made in code (white, alpha falls to the rim).
function dotTexture(THREE, n = 64) {
  const d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const r = Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) / (n / 2), a = Math.max(0, 1 - r);
    d.set([255, 255, 255, Math.round(255 * a * a * (3 - 2 * a))], (j * n + i) * 4);
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export function createShotFx(THREE, { phone = false } = {}) {
  const group = new THREE.Group(), tex = dotTexture(THREE);
  const glowMat = (color) => new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const flash = new THREE.Group(); flash.visible = false; group.add(flash);
  const core = new THREE.Sprite(glowMat(0xfff2c0)), glow = new THREE.Sprite(glowMat(0xff7a22));
  const coneG = new THREE.ConeGeometry(0.15, 0.5, 14, 1, true); coneG.rotateX(-Math.PI / 2); coneG.translate(0, 0, 0.25);
  const coneM = new THREE.MeshBasicMaterial({ color: 0xffa538, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  flash.add(core, glow, new THREE.Mesh(coneG, coneM));
  // the light stays in the scene at intensity 0, so shaders do not rebuild
  const light = phone ? null : new THREE.PointLight(0xffb060, 0, 3.5, 2);
  if (light) group.add(light);

  const N = phone ? 18 : 56, PER = phone ? 5 : 11;
  const puffs = [];
  for (let i = 0; i < N; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xc3c6ce, transparent: true, depthWrite: false, opacity: 0 }));
    s.visible = false; group.add(s);
    puffs.push({ s, age: 0, life: 0, v: new THREE.Vector3(), size: 0 });
  }
  let next = 0, age = Infinity;
  const A = new THREE.Vector3(), LOOK = new THREE.Vector3();

  function fire(shot) {
    const [px, py, pz] = shot.point;
    A.set(shot.axis[0], shot.axis[1], shot.axis[2]);
    age = 0;
    flash.position.set(px, py, pz); flash.lookAt(LOOK.set(px, py, pz).add(A));
    core.position.z = 0.05; glow.position.z = 0.12;
    if (light) light.position.set(px, py, pz).addScaledVector(A, 0.15);
    for (let k = 0; k < PER; k++) {
      const p = puffs[next]; next = (next + 1) % N;
      const sp = 0.15 + 1.5 * k / PER;
      p.v.set(A.x * sp + (Math.random() - 0.5) * 0.35, A.y * sp + (Math.random() - 0.5) * 0.35, A.z * sp + (Math.random() - 0.5) * 0.35);
      p.s.position.set(px, py, pz).addScaledVector(A, 0.04 * k);
      p.age = 0; p.life = SMOKE_S * (0.6 + 0.4 * Math.random()); p.size = 0.12 + 0.1 * Math.random();
      p.s.visible = true;
    }
    draw();
  }
  function draw() {
    const f = age < FLASH_S ? 1 - age / FLASH_S : 0;
    flash.visible = f > 0;
    if (f > 0) {
      core.scale.setScalar(0.25 + 0.15 * f); glow.scale.setScalar(0.5 + 0.35 * (1 - f));
      core.material.opacity = f; glow.material.opacity = 0.8 * f; coneM.opacity = 0.85 * f;
    }
    if (light) light.intensity = age < 1.5 * FLASH_S ? 3 * (1 - age / (1.5 * FLASH_S)) : 0;
    for (const p of puffs) {
      if (!p.s.visible) continue;
      const u = p.age / p.life;
      p.s.scale.setScalar(p.size * (1 + 3.2 * Math.sqrt(u)));
      p.s.material.opacity = 0.5 * (1 - u) * (1 - u);
    }
  }
  function tick(dt) {
    age += dt;
    const k = Math.max(0, 1 - 2.4 * dt);
    for (const p of puffs) {
      if (!p.s.visible) continue;
      p.age += dt;
      if (p.age >= p.life) { p.s.visible = false; continue; }
      p.v.multiplyScalar(k); p.v.y += 0.22 * dt;
      p.s.position.addScaledVector(p.v, dt);
    }
    draw();
  }
  function clear() { age = Infinity; for (const p of puffs) p.s.visible = false; draw(); }
  return {
    group, fire, tick, clear, flash, light, puffs,
    get kick() { return recoilAt(age); },
  };
}
