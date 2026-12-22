// ============================================================================
//  TYPEWRITER MECHANISM  ·  scene.js — the 3D machine, posed from mechanism.js
// ----------------------------------------------------------------------------
//  build(B) makes the typewriter with kit.js and returns { pose, apply, stamp,
//  clearPaper, setIsolate, setGhost, keyMeshes, anchors, paperTex, car, K }.
//  Every moving joint comes from solveLinkage / shiftLink of mechanism.js, so
//  no rod changes length. Parts have the materials of a real machine; only the
//  active typebar, its link and its lever glow (amber, or red in a jam).
//  Frame: y up, +z toward the typist, the printing point is (0,0,0). The type
//  basket lies on AX (platen normal at the print point) and DN (down the
//  tangent plane); at(r, w, phi) is a point in the bar plane at angle phi.
//
//  GREP MAP
//    function build ............ the whole machine
//    function frameBody ........ enamel panels, desk
//    function segmentParts ..... slotted segment, wires, rest pad
//    function typebarGeo ....... bar, heel and type head for one key
//    function keyCap ........... nickel ring and paper legend
//    function paperPoint ....... where a paper coordinate sits on the sheet path
//    function apply ............ pose every part from a Machine snapshot
//    function stamp ............ draw one printed character on the sheet
//    function pose(a) .......... demo pose used by tools/zfight-check.mjs
// ============================================================================
import * as THREE from 'three';
import { KEYS, EXTRA, GEO, PITCH, PAPER, LINE, X0, AX, DN, PLATEN_AXIS, PSI, ESC, vec, linkFor, solveLinkage, shiftLink, planeBasis,
  leverAngleForDip, restAngle, paperPos, Machine } from './mechanism.js';
import { setRod, noiseTex } from './kit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const VA = a => new THREE.Vector3(a[0], a[1], a[2]);
const D = Math.PI / 180;
const PR = GEO.PLATEN_R;
const PAPER_R = PR + 0.2, ARC0 = -Math.PI, ARC1 = 34 * D;             // sheet wraps from the back (-180 deg) to +34 deg
const A = new THREE.Vector2(PLATEN_AXIS[2], PLATEN_AXIS[1]);          // platen axis (z, y)
const ARC_LEN = PAPER_R * (ARC1 - ARC0);
const S_PP = PAPER_R * (PSI - ARC0);                                  // path position of the printing point
const at = (r, w, phi) => planeBasis(phi).at(r, w);
// local x = out along the bar plane (r), y = along AX (w), z = r x w
const planeQuat = phi => { const B = planeBasis(phi); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(VA(B.r), VA(AX), VA(B.q).negate())); };

// a point (z, y) and the sheet normal at path position s
function paperPoint(s, off = 0) {
  if (s < 0) return [A.x - PAPER_R - off, A.y - s];                    // straight up behind the platen
  if (s <= ARC_LEN) { const psi = ARC0 + s / PAPER_R; return [A.x + (PAPER_R + off) * Math.cos(psi), A.y + (PAPER_R + off) * Math.sin(psi)]; }
  const e = [A.x + PAPER_R * Math.cos(ARC1), A.y + PAPER_R * Math.sin(ARC1)], t = [-Math.sin(ARC1), Math.cos(ARC1)], d = s - ARC_LEN;
  return [e[0] + t[0] * d + Math.cos(ARC1) * off, e[1] + t[1] * d + Math.sin(ARC1) * off];
}

// canvas textures
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function legendTex(lo, hi) {
  return canvasTex(128, 128, g => {
    g.fillStyle = '#ece3cc'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#17171b'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const letter = lo >= 'a' && lo <= 'z';
    g.font = `bold ${letter ? 68 : 46}px "Courier New", Courier, monospace`;
    if (letter) g.fillText(hi, 64, 68); else { g.fillText(hi, 64, 40); g.fillText(lo, 64, 92); }
  });
}
function wordTex(word) {
  return canvasTex(128, 128, g => {
    g.fillStyle = '#ece3cc'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#17171b'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 28px "Courier New", Courier, monospace'; g.fillText(word.toUpperCase(), 64, 66);
  });
}

// ── the body: enamel side panels, apron and base, on a wooden desk
function frameBody(B, body, desk) {
  const enamel = B.mat('body', 'enamel'), gold = B.mat('pinstripe', 'brass');
  const prof = [[-168, -200], [214, -200], [214, -164], [196, -156], [104, -140], [64, -100], [26, -54], [-22, -32], [-168, -36]];   // (z, y)
  const side = new THREE.Shape(prof.map(([z, y]) => new THREE.Vector2(z, y)));
  const sideGeo = new THREE.ExtrudeGeometry(side, { depth: 9, bevelEnabled: true, bevelThickness: 2.5, bevelSize: 2.5, bevelSegments: 3 });
  sideGeo.rotateY(-Math.PI / 2);                  // shape x -> +z, extrude -> -x
  for (const x of [-164, 173]) B.add(body, sideGeo.clone(), enamel, 'body', x, 0, 0);
  B.box(body, 328, 6, 380, B.mat('base', 'black'), 'body', 0, -199, 22);
  B.box(body, 328, 150, 8, enamel, 'body', 0, -119, -162);
  B.box(body, 328, 30, 8, enamel, 'body', 0, -181, 212);
  for (const y of [-172, -190]) B.box(body, 300, 1.4, 1, gold, 'body', 0, y, 216.6);
  for (const x of [-175.8, 175.8]) for (const y of [-176, -186]) B.box(body, 0.8, 1.4, 340, gold, 'body', x, y, 20);
  const wood = canvasTex(512, 512, g => {
    g.fillStyle = '#3a2416'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 260; i++) {
      const y = (i * 97.31) % 512, a = 0.05 + ((i * 53) % 17) / 110;
      g.strokeStyle = i % 3 ? `rgba(20,10,4,${a})` : `rgba(150,100,60,${a})`; g.lineWidth = 1 + (i % 4);
      g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(170, y + (i % 11) - 5, 340, y - (i % 13) + 6, 512, y); g.stroke();
    }
    // a soft contact shadow under the machine
    for (let i = 14; i > 0; i--) { g.fillStyle = 'rgba(0,0,0,0.07)'; g.fillRect(256 - 82 - i * 4, 256 - 96 - i * 4, 164 + i * 8, 192 + i * 8); }
  });
  const top = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.55, metalness: 0, color: 0xffffff });
  B.mats.desk = top;
  const d = B.add(desk, new THREE.PlaneGeometry(760, 760), top, 'desk', 0, -204, 20); d.rotation.x = -Math.PI / 2; d.castShadow = false;
}

// ── segment: a slotted arc on the tangent plane, its bar wire, and the rest pad
function segmentParts(B, seg, frame) {
  const L = GEO.L, H = GEO.H0, cast = B.mat('cast'), felt = B.mat('felt'), wire = B.mat('wire', 'chrome');
  const basis = new THREE.Matrix4().makeBasis(V(1, 0, 0), VA(DN).negate(), VA(AX));
  const sector = (r0, r1, a0, a1, w0, w1) => {
    const n = Math.max(2, Math.ceil((a1 - a0) / 0.05)), sh = new THREE.Shape(), p = (r, a) => [r * Math.sin(a), -r * Math.cos(a)];
    for (let i = 0; i <= n; i++) sh[i ? 'lineTo' : 'moveTo'](...p(r1, a0 + (a1 - a0) * i / n));
    for (let i = n; i >= 0; i--) sh.lineTo(...p(r0, a0 + (a1 - a0) * i / n));
    const g = new THREE.ExtrudeGeometry(sh, { depth: w1 - w0, bevelEnabled: false }); g.translate(0, 0, w0); g.applyMatrix4(basis); return g;
  };
  const phis = KEYS.map(k => k.phi).sort((a, b) => a - b), gap = 1.3 / L, end = 84 * D;
  const geos = [sector(L + 3.8, L + 7.2, -end, end, H - 8, H - 3)];   // the outer rail: the heel arms swing on the inner side
  const edges = [-end, ...phis.flatMap(p => [p - gap, p + gap]), end];
  for (let i = 0; i < edges.length; i += 2) geos.push(sector(L - 8.8, L + 4, edges[i], edges[i + 1], H - 6, H + 3));
  B.add(seg, B.merged(geos), cast, 'segment');
  const arc = (parent, r, w, tube, a, m, part) => {
    const g = new THREE.TorusGeometry(r, tube, 8, 96, 2 * a); g.rotateZ(-Math.PI / 2 - a); g.translate(0, 0, w); g.applyMatrix4(basis);
    return B.add(parent, g, m, part);
  };
  arc(seg, L, H, 0.55, end, wire, 'segment');
  const cranks = GEO.TIER_LINK.map(d => H - GEO.LINK - d);         // one sublever wire per tier
  cranks.forEach((w, i) => arc(frame, L, w, 0.8, (85 - 3 * i) * D, wire, 'crank'));
  // the pad that the bars rest on: a felt arc for the 75 degree bars, a tongue for the lower-stepped ones
  const l = 58, spot = th => [L - l * Math.cos(th), H + l * Math.sin(th)];
  const [r0, w0] = spot(GEO.TH_REST[0]), [r1, w1] = spot(GEO.TH_REST[1]);
  const pads = [sector(r0 + 1.6, r0 + 5.6, -84 * D, 84 * D, w1 - 3, w0 + 3)];
  for (const k of KEYS) if (k.idx % 2) pads.push(sector(r1 + 1.5, r0 + 1.9, k.phi - 1.4 / r1, k.phi + 1.4 / r1, w1 - 1.6, w1 + 1.6));
  B.add(seg, B.merged(pads), felt, 'rest');
  for (const sx of [-1, 1]) {
    const p = VA(at(r0 + 3.6, w0 - 2, sx * 83 * D));
    setRod(B.rod(seg, 1.7, B.mat('cast'), 'rest'), p, VA(at(L - 8, H, sx * 83 * D)));
    // the lug that the shift rod lifts, and the guide it slides in
    const lug = VA(shiftLink(sx < 0 ? 'ShiftLeft' : 'ShiftRight').solve(0).lug);
    setRod(B.rod(seg, 2.2, cast, 'segment'), VA(at(L - 2, H, sx * 84 * D)), lug);
    B.cyl(seg, 3, 5, B.mat('brass'), 'segment', lug.x, lug.y, lug.z, 'x');
    setRod(B.rod(frame, 2.4, cast, 'segment'), V(sx * 162, -46, -24), V(sx * 130, -10, -12));
    B.box(frame, 5, 26, 9, cast, 'segment', sx * 130, -10, -12);
    // the post that holds the upper sublever wire, and a strut from it to the lower wire
    const [c, c2] = cranks.map((w, i) => VA(at(L, w, sx * (85 - 3 * i) * D)));
    setRod(B.rod(frame, 2.4, cast, 'crank'), c, V(c.x + sx * 4, -196, c.z + 10));
    setRod(B.rod(frame, 1.7, cast, 'crank'), c2, c);
  }
}

// ── one typebar in its own frame: x from the pivot along the bar, y toward the
//    platen at the strike, the pivot axis along z
function typebarGeo(B, k) {
  const L = GEO.L, G = GEO.GAM, H = GEO.HEEL;
  const bar = new THREE.BoxGeometry(L, 2.2, 1, 12, 1, 1); bar.translate(L / 2, 0, 0);
  const p = bar.attributes.position;
  for (let i = 0; i < p.count; i++) { const f = p.getX(i) / L; p.setZ(i, p.getZ(i) * (1.6 - 0.7 * f)); p.setY(i, p.getY(i) * (1 - 0.3 * f)); }
  bar.computeVertexNormals();
  const heel = new THREE.BoxGeometry(H, 2.4, 1.85); heel.translate(H / 2, 0, 0); heel.rotateZ(Math.atan2(-Math.sin(G), -Math.cos(G)));
  const hub = new THREE.CylinderGeometry(2.2, 2.2, 2.1, 14); hub.rotateX(Math.PI / 2);
  // the type head stands upright at the strike whatever the basket angle
  const turn = g => { g.rotateY(k.phi); g.translate(L, 0, 0); return g; };
  const neck = new THREE.BoxGeometry(GEO.CAP + 3.4, GEO.H0 - 1.4, 2.8); neck.translate(GEO.CAP / 2, (GEO.H0 - 1.4) / 2 - 0.6, 0);
  const faces = [0, GEO.CAP].map(x => { const g = new THREE.BoxGeometry(2.8, 0.8, 2.2); g.translate(x, GEO.H0 - 0.4, 0); return turn(g); });
  return { bar: B.merged([bar, heel, hub]), head: B.merged([turn(neck), ...faces]) };
}

// ── a key: nickel cup and ring, ivory paper legend under glass
function keyCap(B, tex, r = 8.2) {
  const g = new THREE.Group();
  const cup = new THREE.CylinderGeometry(r, r - 1.4, 3.6, 28); cup.translate(0, -2.4, 0);
  const ring = new THREE.TorusGeometry(r - 0.7, 0.95, 10, 32); ring.rotateX(Math.PI / 2); ring.translate(0, -0.3, 0);
  const rim = B.add(g, B.merged([cup, ring]), B.mat('keyring', 'chrome'), 'cap');
  const face = new THREE.CircleGeometry(r - 1.2, 28); face.rotateX(-Math.PI / 2);
  const top = B.mats['leg' + tex.uuid] = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.02 });
  const disc = B.add(g, face, top, 'cap', 0, -0.15, 0);
  return { g, meshes: [rim, disc] };
}

export function build(B) {
  const root = B.root;
  const body = new THREE.Group(), desk = new THREE.Group(), frame = new THREE.Group(), seg = new THREE.Group();
  root.add(body, desk, frame, seg);
  frameBody(B, body, desk);
  segmentParts(B, seg, frame);
  const nickel = B.mat('nickel'), steel = B.mat('steel'), cast = B.mat('cast'), brass = B.mat('brass'), blued = B.mat('blued'), black = B.mat('black'), chrome = B.mat('chrome');

  // ── keyboard: levers, keys, pull rods, sublevers, heel links, typebars
  const keyMeshes = [], K = {};
  const FY = GEO.LEVER_Y, FZ = GEO.FUL_Z;
  const tagKey = (meshes, code) => { for (const m of meshes) { m.userData.code = code; keyMeshes.push(m); } };
  B.cyl(frame, 2, 320, nickel, 'lever', 0, FY, FZ, 'x');
  for (const sx of [-1, 1]) B.box(frame, 6, 32, 9, cast, 'lever', sx * 156, FY - 12, FZ);
  // a lever in its lane, with the bent stem that reaches the key
  const leverGeo = (lane, kx, ky, kz) => {
    const len = kz - FZ, flat = new THREE.BoxGeometry(1.5, 4, len); flat.translate(lane, 0, len / 2);
    const a = V(lane, 0, len), b = V(kx, ky - FY - 3.5, len), d = b.clone().sub(a);
    const stem = new THREE.CylinderGeometry(1.1, 1.1, d.length(), 8);
    stem.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())); stem.translate((a.x + b.x) / 2, (a.y + b.y) / 2, len);
    const eye = new THREE.CylinderGeometry(2.6, 2.6, 2, 12); eye.rotateZ(Math.PI / 2); eye.translate(lane, 0, 0);
    return B.merged([flat, stem, eye]);
  };
  const leverGroup = () => { const g = new THREE.Group(); g.position.set(0, FY, FZ); root.add(g); return g; };
  const roll = i => (i * 0.37) % (Math.PI / 4);
  for (const k of KEYS) {
    const L = linkFor(k), g = leverGroup();
    const mm = { lever: B.mat('lev' + k.code, 'nickel'), bar: B.mat('bar' + k.code, 'steel'), link: B.mat('lk' + k.code, 'blued') };
    const lever = B.add(g, leverGeo(L.lane, k.x, k.y, k.z), mm.lever, 'lever');
    const cap = keyCap(B, legendTex(k.lo, k.hi)); cap.g.position.set(k.x, k.y - FY, k.z - FZ); g.add(cap.g);
    tagKey([lever, ...cap.meshes], k.code);
    const holder = new THREE.Group(); holder.position.copy(VA(L.C)); holder.quaternion.copy(planeQuat(k.phi)); root.add(holder);
    const crank = new THREE.Group(); holder.add(crank);
    const arm = (len, ang, t) => { const a = new THREE.BoxGeometry(len, 1.8, t); a.translate(len / 2, 0, 0); a.rotateZ(ang); const eye = new THREE.CylinderGeometry(1.3, 1.3, t + 0.7, 10); eye.rotateX(Math.PI / 2); eye.translate(len * Math.cos(ang), len * Math.sin(ang), 0); return [a, eye]; };
    const hub = new THREE.CylinderGeometry(2, 2, 2.4, 12); hub.rotateX(Math.PI / 2);
    B.add(crank, B.merged([...arm(GEO.HEEL, 0, 0.5), ...arm(L.a1, L.alpha0 - L.beta0, 1.2), hub]), brass, 'crank');
    const tg = typebarGeo(B, k), tb = new THREE.Group(); root.add(tb);
    B.add(tb, tg.bar, mm.bar, 'typebar'); B.add(tb, tg.head, nickel, 'typebar');
    const rodH = B.rod(root, 0.45, mm.link, 'link'), rodK = B.rod(root, 0.4, mm.link, 'link');
    rodH.userData.roll = roll(k.idx); rodK.userData.roll = roll(k.idx + 7);
    K[k.code] = { k, L, g, holder, crank, tb, mm, rodH, rodK };
  }

  // ── space bar, shift, back space and return keys
  // the middle of a clear gap between two key levers, near x
  const freeLane = x => { const l = Object.values(K).map(e => e.L.lane).sort((a, b) => a - b);
    return l.slice(1).map((v, i) => [(v + l[i]) / 2, v - l[i]]).filter(([m, g]) => g > 2.6 && Math.abs(m - x) < 16).sort((a, b) => b[1] - a[1])[0]?.[0] ?? x; };
  const extras = {};
  for (const [code, label] of [['Space', 'space'], ['ShiftLeft', 'shift'], ['ShiftRight', 'shift'], ['Backspace', 'back'], ['Enter', 'return']]) {
    const e = EXTRA[code], g = leverGroup(), meshes = [];
    if (code === 'Space') {
      for (const x of [freeLane(-50), freeLane(54)]) meshes.push(B.add(g, leverGeo(x, x, e.y - 2, e.z), nickel, 'lever'));
      const bar = B.cyl(g, 6, 128, black, 'cap', e.x, e.y - FY - 4, e.z - FZ, 'x', 24); meshes.push(bar);
      for (const sx of [-1, 1]) meshes.push(B.cyl(g, 6.6, 3, chrome, 'cap', e.x + sx * 65.5, e.y - FY - 4, e.z - FZ, 'x'));
    } else {
      meshes.push(B.add(g, leverGeo(e.x, e.x, e.y, e.z), nickel, 'lever'));
      const cap = keyCap(B, wordTex(label), 10); cap.g.position.set(e.x, e.y - FY, e.z - FZ); g.add(cap.g); meshes.push(...cap.meshes);
    }
    tagKey(meshes, code);
    extras[code] = { e, g };
    if (code.startsWith('Shift')) { extras[code].link = shiftLink(code); extras[code].rod = B.rod(root, 1.15, blued, 'link'); }
  }

  // ── universal bar under the levers, and its push rod to the escapement rocker
  const uni = new THREE.Group(); root.add(uni);
  const UNI_Y = FY - 2 - 2.6;
  B.cyl(uni, 2.6, 232, steel, 'uni', 0, 0, GEO.UNI_Z, 'x');
  const lanes = Object.values(K).map(e => e.L.lane).sort((a, b) => a - b);
  let ux = 0; for (let i = 1; i < lanes.length; i++) if (lanes[i] > 8 && lanes[i] - lanes[i - 1] > 2.6) { ux = (lanes[i] + lanes[i - 1]) / 2; break; }
  const RK = { y: -30, z: -68 };
  B.cyl(uni, 0.8, RK.y - UNI_Y, steel, 'uni', ux, (RK.y - UNI_Y) / 2, GEO.UNI_Z, 'y', 8);

  // ── escapement on the frame: the rocker with its two dogs
  const rocker = new THREE.Group(); rocker.position.set(0, RK.y, RK.z); root.add(rocker);
  B.cyl(frame, 1.5, 44, chrome, 'rocker', 4, RK.y, RK.z, 'x');
  setRod(B.rod(frame, 2.6, cast, 'rocker'), V(-18, RK.y, RK.z), V(-18, -196, -112));
  B.box(rocker, 18, 3.6, 4, brass, 'rocker', 4, 0, 0);
  for (const sx of [-0.9, 0.9]) B.box(rocker, 0.5, 2, 15, brass, 'rocker', ux + sx * 1.4, 0, -7.5);
  const dog = (x, z) => { B.box(rocker, ESC.DOG_W, 14.3, 2.2, blued, 'dog', x, 8.35, z); B.box(rocker, ESC.DOG_W * 0.9, 1.6, Math.abs(z) + 1, brass, 'rocker', x, 0.4, z / 2); };
  dog(ESC.A_X, 4.5); dog(ESC.B_X, -4.5);

  // ── carriage (moves in x): platen, side plates, rack, return lever, lugs
  const car = new THREE.Group(); root.add(car);
  const platen = new THREE.Group(); platen.position.set(0, PLATEN_AXIS[1], PLATEN_AXIS[2]); car.add(platen);
  B.cyl(platen, PR, 250, B.mat('rubber'), 'platen', 0, 0, 0, 'x', 56);
  B.cyl(platen, 3, 300, chrome, 'platen', 0, 0, 0, 'x');
  for (const sx of [-1, 1]) {
    B.cyl(platen, PR - 2, 2.4, chrome, 'platen', sx * 126.4, 0, 0, 'x', 48);
    B.cyl(platen, 13, 13, black, 'platen', sx * 149, 0, 0, 'x', 32);
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; B.box(platen, 12, 1.6, 2.2, black, 'platen', sx * 149, 13.2 * Math.cos(a), 13.2 * Math.sin(a)).rotation.x = a; }
    B.cyl(platen, 7, 1.6, chrome, 'platen', sx * 156.4, 0, 0, 'x');
  }
  { const teeth = []; for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, t = new THREE.BoxGeometry(2.2, 3, 2); t.translate(0, 15.5, 0); t.rotateX(a); teeth.push(t); }
    const disc = new THREE.CylinderGeometry(14.4, 14.4, 2.2, 40); disc.rotateZ(Math.PI / 2); teeth.push(disc);
    B.add(platen, B.merged(teeth), nickel, 'platen', -135, 0, 0); }
  const sh = new THREE.Shape([[-82, -16], [-6, -16], [10, 4], [2, 22], [-44, 26], [-82, 8]].map(([z, y]) => new THREE.Vector2(z, y)));
  const hole = new THREE.Path(); hole.absarc(PLATEN_AXIS[2], PLATEN_AXIS[1], 4, 0, Math.PI * 2, true); sh.holes.push(hole);
  const cheek = new THREE.ExtrudeGeometry(sh, { depth: 4, bevelEnabled: true, bevelThickness: 1, bevelSize: 1, bevelSegments: 2 }); cheek.rotateY(-Math.PI / 2);
  for (const x of [-128.6, 132.6]) B.add(car, cheek.clone(), B.mat('carriage', 'enamel'), 'carriage', x, 0, 0);
  B.cyl(car, 2.4, 262, chrome, 'carriage', 0, 16, -68, 'x');                 // paper support rod
  B.box(car, 262, 4, 12, steel, 'rack', 0, -10, RK.z);
  { const teeth = []; for (let n = -3; n <= 66; n++) { const t = new THREE.BoxGeometry(ESC.TOOTH_W, 3.2, 14); t.translate(-X0 + n * PITCH, -13.5, 0); teeth.push(t); }
    B.add(car, B.merged(teeth), brass, 'rack', 0, 0, RK.z); }
  // rail on the frame and the rollers that ride on it
  B.cyl(frame, 3, 336, chrome, 'carriage', 0, -13, -82, 'x');
  for (const x of [-60, 60]) { B.cyl(car, 4.6, 5, brass, 'carriage', x, -5.4, -82, 'x'); B.box(car, 4, 4, 12, steel, 'carriage', x, -6, -76); }
  for (const sx of [-1, 1]) setRod(B.rod(frame, 3, cast, 'carriage'), V(sx * 166, -13, -82), V(sx * 166, -120, -130));
  const retPivot = new THREE.Group(); retPivot.position.set(-133, 27, -40); car.add(retPivot);
  { const m = B.box(retPivot, 5, 3, 72, nickel, 'ret', 0, 0, 36); const kn = B.add(retPivot, new THREE.SphereGeometry(7, 24, 16), black, 'ret', 0, 0, 76); tagKey([m, kn], 'Enter');
    B.cyl(retPivot, 4, 8, chrome, 'ret', 0, -2, 0); }
  // bell trip lug and margin lug on the carriage, stop post and bell on the frame
  B.box(car, 6, 12, 4, brass, 'bell', 119.6, -20, -90); B.box(car, 5.4, 4, 10, brass, 'bell', 119.6, -13, -86.7);
  B.box(car, 6, 6, 30, steel, 'margin', 124.8, -10, -92);
  B.box(car, 5.4, 26, 5, steel, 'margin', 124.8, -22, -108);
  B.box(frame, 6, 12, 7, cast, 'margin', 22, -30, -108);
  setRod(B.rod(frame, 2.4, cast, 'margin'), V(22, -35, -108), V(22, -196, -130));
  const bellG = new THREE.Group(); bellG.position.set(42, -50, -90); root.add(bellG);
  B.box(bellG, 2.4, 26, 2, nickel, 'bell', 0, 13, 0); B.add(bellG, new THREE.SphereGeometry(3, 14, 10), chrome, 'bell', 0, 26, 0);
  B.cyl(frame, 2, 16, steel, 'bell', 42, -50, -96, 'z');
  { const dome = new THREE.SphereGeometry(16, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2); dome.rotateX(-Math.PI / 2);
    B.add(frame, dome, chrome, 'bell', 58, -40, -112); B.cyl(frame, 2.5, 8, brass, 'bell', 58, -40, -114, 'z'); }
  setRod(B.rod(frame, 2.4, cast, 'bell'), V(58, -40, -116), V(58, -196, -140));
  setRod(B.rod(frame, 2.4, cast, 'bell'), V(42, -50, -102), V(58, -90, -124));
  // mainspring drum and draw band
  const DRUM = { x: -150, y: -46, z: -100, r: 17 }, BAND_Y = DRUM.y + DRUM.r;
  const drum = new THREE.Group(); drum.position.set(DRUM.x, DRUM.y, DRUM.z); root.add(drum);
  B.cyl(drum, DRUM.r, 12, brass, 'drum', 0, 0, 0, 'z', 40);
  for (const z of [-7, 7]) B.cyl(drum, DRUM.r + 2.5, 2, brass, 'drum', 0, 0, z, 'z', 40);
  B.box(drum, 3, 28, 2, blued, 'drum', 0, 0, 9); B.cyl(drum, 4, 5, chrome, 'drum', 0, 0, 11.1, 'z');
  setRod(B.rod(frame, 3, cast, 'drum'), V(DRUM.x, DRUM.y, DRUM.z - 8), V(-168, DRUM.y, DRUM.z - 8));
  const band = B.box(root, 1, 0.6, 7, B.mat('band', 'nickel'), 'band', 0, BAND_Y + 0.3, DRUM.z);
  B.box(car, 4, BAND_Y * -1 - 7.4, 4, steel, 'band', -20, (BAND_Y - 8) / 2 - 0.3, DRUM.z);
  B.box(car, 3.5, 4, 20, steel, 'band', -20, -9, DRUM.z + 11);

  // ── paper support and ribbon
  const wpt = (x, t, w) => V(x, DN[1] * t + AX[1] * w, DN[2] * t + AX[2] * w);
  // type guide: two posts beside the type head, on stems to a bracket below
  for (const sx of [-1, 1]) {
    setRod(B.rod(frame, 0.7, chrome, 'guide'), wpt(sx * 3.2, -6.5, 2.3), wpt(sx * 3.2, 4, 2.3));
    setRod(B.rod(frame, 0.7, chrome, 'guide'), wpt(sx * 3.2, 4, 2.3), wpt(sx * 3.2, 46, 2.3));
    setRod(B.rod(frame, 1.6, cast, 'guide'), wpt(sx * 14, 48, 0), wpt(sx * 30, 48, -30));
    setRod(B.rod(frame, 1.6, cast, 'guide'), wpt(sx * 30, 48, -30), V(sx * 30, -196, -125));
  }
  B.box(frame, 34, 5, 4, cast, 'guide', 0, DN[1] * 48 + AX[1] * 0.6, DN[2] * 48 + AX[2] * 0.6).rotation.x = -PSI;
  // the vibrator: a fork that slides in the tangent plane and carries the ribbon
  const vibG = new THREE.Group(); root.add(vibG);
  const VIB = 10;                                                   // vibrator travel
  const fork = (w, h, x, t, d = 0.7) => { const m = B.box(vibG, w, h, d, B.mat('vib', 'nickel'), 'vib'); m.position.copy(wpt(x, t, 1.15)); m.rotation.x = -PSI; };
  for (const sx of [-1, 1]) fork(1.4, 16, sx * 9, 3); fork(19.4, 2, 0, 11.5, 1.05); fork(3, 30, 0, 27, 0.4);
  const ribTex = canvasTex(8, 32, g => { g.fillStyle = '#141116'; g.fillRect(0, 0, 8, 17); g.fillStyle = '#6d1717'; g.fillRect(0, 17, 8, 15); });
  const ribMat = B.mat('ribbon', 'ribbon', { map: ribTex, side: THREE.DoubleSide });
  const RX = [-132, -40, -9, 9, 40, 132], RT = [26, VIB, null, null, VIB, 26], RH = 4.5;
  const ribGeo = new THREE.BufferGeometry(), ribPos = new Float32Array(RX.length * 6), ribUv = new Float32Array(RX.length * 4), ribIdx = [];
  RX.forEach((x, i) => { ribUv.set([i / (RX.length - 1), 1, i / (RX.length - 1), 0], i * 4); if (i < RX.length - 1) ribIdx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); });
  ribGeo.setAttribute('position', new THREE.BufferAttribute(ribPos, 3)); ribGeo.setAttribute('uv', new THREE.BufferAttribute(ribUv, 2)); ribGeo.setIndex(ribIdx);
  const ribMesh = B.add(root, ribGeo, ribMat, 'ribbon'); ribMesh.frustumCulled = false; ribMesh.castShadow = false;
  function layRibbon(vib) {
    RX.forEach((x, i) => {
      const t = RT[i] === null ? VIB * (1 - vib) : RT[i];
      for (let j = 0; j < 2; j++) wpt(x, t + (j ? RH : -RH), 0.45).toArray(ribPos, (i * 2 + j) * 3);
    });
    ribGeo.attributes.position.needsUpdate = true; ribGeo.computeVertexNormals();
  }
  for (const sx of [-1, 1]) {
    const sp = new THREE.Group(); sp.position.copy(wpt(sx * 140, 26, 0)); sp.rotation.x = -PSI; root.add(sp);
    B.cyl(sp, 7, 8.2, B.mat('spoolInk', 'felt', { color: 0x171318 }), 'ribbon', 0, 0, -1, 'z', 32);
    for (const z of [-6, 4]) B.cyl(sp, 10, 1.2, black, 'ribbon', 0, 0, z, 'z', 32);
    B.cyl(sp, 2.4, 3, chrome, 'ribbon', 0, 0, 5.6, 'z');
    setRod(B.rod(frame, 2.4, cast, 'ribbon'), wpt(sx * 140, 26, -7.2), V(sx * 166, -50, -20.8));
  }
  // ── paper: a strip mesh that follows the sheet path; the canvas is the sheet
  const cv = document.createElement('canvas'); cv.width = 840; cv.height = 1000;
  const cg = cv.getContext('2d');
  function blank() {
    cg.fillStyle = '#f3eee0'; cg.fillRect(0, 0, 840, 1000);
    let s = 7;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 5000; i++) { const x = r() * 840, y = r() * 1000; cg.fillStyle = r() < 0.5 ? 'rgba(120,100,70,0.10)' : 'rgba(255,255,255,0.45)'; cg.fillRect(x, y, 1 + r() * 4, 1); }
  }
  blank();
  const paperTex = new THREE.CanvasTexture(cv); paperTex.colorSpace = THREE.SRGBColorSpace; paperTex.anisotropy = 4;
  const NQ = 200, pg = new THREE.BufferGeometry();
  const pos = new Float32Array((NQ + 1) * 2 * 3), uv = new Float32Array((NQ + 1) * 2 * 2), idx = [];
  for (let i = 0; i <= NQ; i++) { const q = PAPER.H * i / NQ; for (let j = 0; j < 2; j++) { uv[(i * 2 + j) * 2] = j; uv[(i * 2 + j) * 2 + 1] = 1 - q / PAPER.H; } if (i < NQ) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); pg.setIndex(idx);
  const paperMat = B.mats.paper = new THREE.MeshStandardMaterial({ map: paperTex, bumpMap: noiseTex(64, false, 6), bumpScale: 0.35, side: THREE.DoubleSide, roughness: 0.92, metalness: 0 });
  const paper = B.add(car, pg, paperMat, 'paper'); paper.frustumCulled = false; paper.castShadow = false;
  let lastFeed = -1;
  function layPaper(feed) {
    if (Math.abs(feed - lastFeed) < 1e-6) return; lastFeed = feed;
    const sTop = S_PP + PAPER.MARGIN_T + feed * LINE;
    for (let i = 0; i <= NQ; i++) { const q = PAPER.H * i / NQ, p = paperPoint(sTop - q); for (let j = 0; j < 2; j++) pos.set([(j ? 1 : -1) * PAPER.W / 2, p[1], p[0]], (i * 2 + j) * 3); }
    pg.attributes.position.needsUpdate = true; pg.computeVertexNormals(); pg.computeBoundingSphere();
  }
  layPaper(0);
  function stamp(ch, col, line) {
    if (!ch || ch === ' ') return;
    const p = paperPos(col, line), k = 4, g = cg;
    g.fillStyle = 'rgba(18,16,20,0.92)'; g.font = 'bold 19px "Courier New", Courier, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(ch, p.x * k, p.y * k); paperTex.needsUpdate = true;
  }
  function clearPaper() { blank(); paperTex.needsUpdate = true; }

  // ── pose from a snapshot
  const st = { iso: null, ghost: false };
  const amber = new THREE.Color(0xff9a1f), red = new THREE.Color(0xff2a1a), off = new THREE.Color(0);
  const heelV = V(0, 0, 0), pinV = V(0, 0, 0), m4 = new THREE.Matrix4();
  function apply(S) {
    const byCode = {}; for (const s of S.strokes) byCode[s.code] = s;
    const seat = vec.mul(DN, S.shift * GEO.SHIFT);
    seg.position.copy(VA(seat));
    let vib = 0, uniDrop = 0;
    const poseLever = (g, k, lev) => {
      const d = leverAngleForDip(lev * GEO.KEY_DIP, k.y - FY, k.z); g.rotation.x = d; return d;
    };
    const dropAt = d => (GEO.UNI_Z - FZ) * Math.sin(d);
    for (const code in extras) {
      const E = extras[code], lev = byCode[code] ? byCode[code].lev : 0;
      if (E.link) {
        const J = E.link.solve(S.shift); E.g.rotation.x = J.delta; setRod(E.rod, heelV.fromArray(J.lug), pinV.fromArray(J.att));
      } else { const d = poseLever(E.g, E.e, lev); if (code === 'Space') uniDrop = Math.max(uniDrop, dropAt(d)); }
      E.g.visible = !st.iso || !E.link;
    }
    for (const code in K) {
      const e = K[code], s = byCode[code], p = s ? s.p : 0;
      const J = solveLinkage(e.k, p, S.shift);
      e.g.rotation.x = J.delta; uniDrop = Math.max(uniDrop, dropAt(J.delta));
      const c = Math.cos(J.th), sn = Math.sin(J.th), Bs = e.L.B;
      const eL = vec.add(vec.mul(Bs.r, -c), vec.mul(AX, sn)), eN = vec.add(vec.mul(Bs.r, -sn), vec.mul(AX, -c));
      e.tb.quaternion.setFromRotationMatrix(m4.makeBasis(VA(eL), VA(eN), VA(Bs.q).negate()));
      e.tb.position.fromArray(J.pivot);
      e.crank.rotation.z = J.beta;
      setRod(e.rodH, heelV.fromArray(J.heel), pinV.fromArray(J.pin2));
      setRod(e.rodK, heelV.fromArray(J.pin1), pinV.fromArray(J.att));
      const jam = s && (s.state === 'jam' || s.state === 'jamfree') && s.p > 0.3;
      const tint = jam ? red : s ? amber : off;
      e.mm.bar.emissive.copy(tint).multiplyScalar(0.55); e.mm.link.emissive.copy(tint).multiplyScalar(0.45); e.mm.lever.emissive.copy(tint).multiplyScalar(0.35);
      if (s) vib = Math.max(vib, s.vib);
      const show = !st.iso || st.iso === code;
      e.g.visible = e.holder.visible = e.tb.visible = e.rodK.visible = e.rodH.visible = show;
    }
    uni.position.y = UNI_Y - uniDrop;
    // escapement: the rocker swaps which dog is in the rack; back space and return drop both
    rocker.rotation.x = -0.34 + 0.68 * S.rock;
    rocker.position.y = RK.y - 2.6 * S.release;
    // carriage
    const X = S.carriageX; car.position.x = X;
    platen.rotation.x = -(S.feed * LINE) / PAPER_R;
    layPaper(S.feed);
    retPivot.rotation.y = S.leverSwing * 0.5;
    const dx = X - 20 - DRUM.x; band.scale.x = Math.max(1, dx); band.position.x = DRUM.x + dx / 2;
    drum.rotation.z = (S.cpos * PITCH) / DRUM.r;
    layRibbon(vib);
    vibG.position.copy(VA(vec.mul(DN, -VIB * vib)));
    bellG.rotation.z = st.bell || 0;
  }
  function setIsolate(code) { st.iso = code; }
  function setGhost(on) {
    for (const m of body.children) { m.material.transparent = on; m.material.opacity = on ? 0.12 : 1; m.material.depthWrite = !on; m.material.needsUpdate = true; m.castShadow = !on; }
  }
  function setBell(a) { st.bell = a; }
  function pose(a) {
    const m = new Machine(); m.keyDown('KeyG', 0); if (a > 2) m.keyDown('ShiftLeft', 0);
    for (let t = 0.005; t <= 0.02 + 0.03 * (a % 3); t += 0.005) m.step(t);
    apply(m.snapshot(m.mt));
  }
  const anchors = {
    'Key lever': V(0, FY, 60), 'Typebar': VA(at(GEO.L - 40 * Math.cos(75 * D), 40, 20 * D)), 'Segment': VA(at(GEO.L, 6, -72 * D)),
    'Type guide': V(0, 2, 4), 'Bell crank': VA(at(GEO.L, GEO.H0 - GEO.LINK, 55 * D)), 'Ribbon and vibrator': wpt(-62, 18, 1),
    'Platen': V(100, 30, -23), 'Escapement': V(4, -14, -68), 'Mainspring drum and draw band': V(DRUM.x, DRUM.y, DRUM.z),
    'Carriage': V(132, 18, -55), 'Carriage return lever': V(-133, 30, 34), 'Bell and margin stop': V(58, -40, -112),
  };
  return { root, pose, apply, stamp, clearPaper, setIsolate, setGhost, setBell, keyMeshes, anchors, car, K, extras, paperTex };
}
