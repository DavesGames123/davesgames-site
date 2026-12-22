// ============================================================================
//  PHONEBOT PLAYGROUND  ·  robot.js — the drawn robot: materials and meshes
// ----------------------------------------------------------------------------
//  Turns the part list (parts.js) into three meshes: one group per physics
//  body, one mesh per material in that body. Each frame the group takes the
//  body pose from mjData (xpos, xmat). Nothing here writes to the physics.
//  The rings on the servos glow with the torque of the joint.
//
//  GREP MAP
//    export function makeMaterials ... one PBR material per part class
//    export function buildRobot ...... -> { group, bind(S), update(R), dispose }
// ============================================================================
import { buildParts, slabGeometry, ringSpecs } from './parts.js';
import { loadOf, loadRGB } from './signals.js';

export function makeMaterials(THREE, { phone = false, screenMap = null } = {}) {
  const std = (color, metalness, roughness, extra = {}) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
  // clearcoat costs a second lobe: desktop only
  const coat = (color, metalness, roughness, cc, extra = {}) => phone ? std(color, metalness, roughness, extra)
    : new THREE.MeshPhysicalMaterial({ color, metalness, roughness, clearcoat: cc, clearcoatRoughness: 0.12, ...extra });
  return {
    shell: coat(0xe9ecf1, 0.0, 0.34, 1),                  // glossy white plastic
    graphite: coat(0x3a404c, 0.55, 0.42, 0.4),
    servo: std(0x191c22, 0.05, 0.62),                     // matte black servo case
    anod: coat(0xf07a24, 0.85, 0.34, 0.5),                // orange anodised aluminium
    accent: coat(0xf07a24, 0.7, 0.3, 0.6),
    alu: std(0xc4cad3, 1.0, 0.34),
    steel: std(0x9aa1ac, 1.0, 0.22),
    dark: std(0x07080a, 0.2, 0.5),
    carbon: coat(0x15171b, 0.3, 0.45, 0.8),
    cable: std(0x0c0d10, 0.0, 0.55),
    rubber: std(0x17181b, 0.0, 0.93),
    frame: coat(0x6d7686, 0.95, 0.27, 0.3),
    bezel: coat(0x050608, 0.1, 0.12, 1),
    lens: coat(0x0a1530, 0.9, 0.04, 1),
    led: std(0x0b2a18, 0, 0.4, { emissive: 0x42ff9c, emissiveIntensity: 1.6 }),
    screen: new THREE.MeshBasicMaterial({ map: screenMap, color: screenMap ? 0xffffff : 0x0a1830, toneMapped: false }),
    glass: coat(0xffffff, 0.0, 0.02, 1, { transparent: true, opacity: 0.07, depthWrite: false }),
  };
}

function merged(THREE, parts) {
  const pos = [], nor = [], uv = [];
  for (const p of parts) {
    const G = slabGeometry(p);
    for (const v of G.position) pos.push(v);
    for (const v of G.normal) nor.push(v);
    for (const v of G.uv) uv.push(v);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

export function buildRobot(THREE, { phone = false, screenMap = null } = {}) {
  const M = makeMaterials(THREE, { phone, screenMap });
  const group = new THREE.Group(); group.name = 'pb-robot';
  const bodies = new Map(), geos = [];
  const bodyGroup = name => {
    let g = bodies.get(name);
    if (!g) { g = new THREE.Group(); g.name = name; g.matrixAutoUpdate = false; group.add(g); bodies.set(name, g); }
    return g;
  };
  const byKey = new Map();
  for (const p of buildParts()) {
    const k = p.body + '|' + p.mat;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(p);
  }
  for (const [k, list] of byKey) {
    const [body, mat] = k.split('|');
    const geo = merged(THREE, list); geos.push(geo);
    const mesh = new THREE.Mesh(geo, M[mat]);
    mesh.name = k;
    mesh.castShadow = mat !== 'glass' && mat !== 'screen';
    mesh.receiveShadow = mat !== 'screen' && mat !== 'led';
    bodyGroup(body).add(mesh);
  }
  const rings = ringSpecs().map(s => {
    const geo = new THREE.TorusGeometry(s.r, 0.0011, 6, phone ? 20 : 32); geos.push(geo);
    const mat = new THREE.MeshBasicMaterial({ color: 0x083038, toneMapped: false });
    const ring = new THREE.Mesh(geo, mat);
    ring.position.set(...s.p);
    if (s.axis === 'x') ring.rotation.y = Math.PI / 2; else if (s.axis === 'y') ring.rotation.x = Math.PI / 2;
    bodyGroup(s.body).add(ring);
    return { joint: s.joint, mat, u: 0 };
  });

  let ids = [];
  const rgb = [0, 0, 0];
  return {
    group, materials: M, rings,
    bind(S) { ids = [...bodies].map(([name, g]) => [S.bodyNames.indexOf(name), g]); },
    update(R, dt = 1 / 60) {
      const X = R.d.xpos, Q = R.d.xmat;
      for (const [b, g] of ids) {
        if (b < 0) continue;
        const o = 9 * b;
        g.matrix.set(Q[o], Q[o + 1], Q[o + 2], X[3 * b], Q[o + 3], Q[o + 4], Q[o + 5], X[3 * b + 1], Q[o + 6], Q[o + 7], Q[o + 8], X[3 * b + 2], 0, 0, 0, 1);
        g.matrixWorldNeedsUpdate = true;
      }
      const k = Math.min(1, dt * 10);
      for (const r of rings) {
        r.u += (loadOf(R.tau[r.joint], R.params.tauMax) - r.u) * k;
        loadRGB(r.u, rgb);
        r.mat.color.setRGB(rgb[0], rgb[1], rgb[2]);
      }
    },
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of Object.values(M)) m.dispose();
      for (const r of rings) r.mat.dispose();
      group.removeFromParent();
    },
  };
}
