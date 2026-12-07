// ============================================================================
//  TYPEWRITER MECHANISM  ·  scene.js — the 3D machine, posed from mechanism.js
// ----------------------------------------------------------------------------
//  build(B) makes the typewriter with kit.js and returns { pose, apply, stamp,
//  clearPaper, setIsolate, setGhost, keyMeshes, anchors, paperTex }.
//  Parts are exaggerated for legibility (teeth, dogs, links) and have distinct
//  colours. The active typebar glows amber, a jammed one red.
//  Frame: y up, +z toward the typist, the printing point is (0,0,0).
//  Each typebar lives in a group G_i turned about y by its basket angle, so
//  inside G_i: x = out along the bar plane, y = up, z = sideways.
//
//  GREP MAP
//    function build ........... the whole machine
//    const COL ................ the colour of each named part
//    function typebarGeo ...... the tapered bar (thin at the slug)
//    function paperPoint ...... where a paper coordinate sits on the sheet path
//    function apply ........... pose every part from a Machine snapshot
//    function stamp ........... draw one printed character on the sheet
//    function pose(a) ......... demo pose used by tools/zfight-check.mjs
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KEYS, EXTRA, GEO, PITCH, PAPER, LINE, X0, KEY_PITCH, ROW_Z, typebarAngle, vibratorLift, paperPos, Machine } from './mechanism.js';
import { setRod } from './kit.js';

export const COL = {
  lever: 0xd9a441, link: 0xc9d1da, crank: 0xe0644f, bar: 0x8fa8c8, active: 0xffd23a, jam: 0xff2d2d, slug: 0xf0e2a0,
  segment: 0x6d7f95, guide: 0xb27cff, ribbon: 0xc23a3a, vib: 0x34d6a0, platen: 0x1d1d22, rack: 0xd8a24a, dog: 0xff5a5a,
  rocker: 0x9a7cf0, drum: 0x4fb9e8, band: 0xe8e8e8, carriage: 0x4a6ea8, ret: 0x4fd18b, bell: 0xffd54a, margin: 0xff8c42,
  uni: 0x7fd0ff, body: 0x3a4150, cap: 0xe9e4d6,
};
const PLATEN_R = 28.5, ARC0 = -Math.PI, ARC1 = 12 * Math.PI / 180;   // sheet wraps from the back (-180 deg) to +12 deg
const A = new THREE.Vector2(GEO.PLATEN_Z, GEO.PLATEN_Y);              // platen axis (z, y)
const ARC_LEN = PLATEN_R * (ARC1 - ARC0);
const S_PP = PLATEN_R * (-65 * Math.PI / 180 - ARC0);                 // path position of the printing point

// a point (z, y) and the sheet normal at path position s
function paperPoint(s, off = 0) {
  if (s < 0) return [A.x - PLATEN_R - off, A.y - s];                  // straight up behind the platen
  if (s <= ARC_LEN) { const psi = ARC0 + s / PLATEN_R; return [A.x + (PLATEN_R + off) * Math.cos(psi), A.y + (PLATEN_R + off) * Math.sin(psi)]; }
  const e = [A.x + PLATEN_R * Math.cos(ARC1), A.y + PLATEN_R * Math.sin(ARC1)], t = [-Math.sin(ARC1), Math.cos(ARC1)], d = s - ARC_LEN;
  return [e[0] + t[0] * d + Math.cos(ARC1) * off, e[1] + t[1] * d + Math.sin(ARC1) * off];
}

function typebarGeo() {
  const g = new THREE.BoxGeometry(GEO.L + GEO.HEEL, 3, 1, 12, 1, 1);
  g.translate((GEO.L - GEO.HEEL) / 2, 0, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), w = x <= 0 ? 4.0 : 4.0 - 2.4 * (x / GEO.L);
    p.setZ(i, Math.sign(p.getZ(i)) * w / 2);
  }
  g.computeVertexNormals();
  return g;
}

function labelTex(ch) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#e9e4d6'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#16181f'; g.font = 'bold 30px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(ch, 32, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Link rods are 8-sided. Each key rolls its rods about their own axis by a small fixed
// angle so the flat sides of neighbouring rods are not coplanar (no z-fighting).
const SEED_K = 1;
const rollOf = (code, seed, span) => { let h = seed + 1; for (const ch of code) h = (h * 31 + ch.charCodeAt(0)) % 9973; return (Math.sin(h * 12.9898 + seed) * 43758.5453 % 1 + 1) % 1 * span; };
const ROLL_K = code => rollOf(code, SEED_K, Math.PI / 4);

export function build(B) {
  const root = B.root, M = id => B.mat(id, COL[id], id === 'platen' ? { rough: 0.9, metal: 0 } : {});
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const body = new THREE.Group(); root.add(body);
  const bodyMat = B.mat('body', COL.body, { rough: 0.7, metal: 0.2 });
  B.box(body, 552, 8, 470, bodyMat, 'body', 0, -106, 100);
  for (const sx of [-1, 1]) B.box(body, 8, 120, 430, bodyMat, 'body', sx * 276, -48, 104);
  B.box(body, 536, 96, 8, bodyMat, 'body', 0, -48, -124);
  B.box(body, 300, 12, 150, bodyMat, 'body', 0, -96, 270);     // key bed
  const mainsp = new THREE.Group(); root.add(mainsp);

  // ── segment, rest rail, type guide
  const seg = new THREE.Group(); root.add(seg);
  { const sh = new THREE.Shape(); const n = 40, a0 = -88 * Math.PI / 180, a1 = 88 * Math.PI / 180;
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; sh[i ? 'lineTo' : 'moveTo'](168 * Math.sin(a), -168 * Math.cos(a)); }
    for (let i = n; i >= 0; i--) { const a = a0 + (a1 - a0) * i / n; sh.lineTo(152 * Math.sin(a), -152 * Math.cos(a)); }
    const g = new THREE.ExtrudeGeometry(sh, { depth: 12, bevelEnabled: false }); g.rotateX(-Math.PI / 2);
    B.add(seg, g, M('segment'), 'segment', 0, GEO.SEG_Y - 6, 0); }
  for (const sx of [-1, 1]) B.box(root, 10, 142, 10, M('segment'), 'segment', sx * 160 * Math.sin(1.45), -35, 160 * Math.cos(1.45));
  const rail = (r, y, mat, part, tube = 2.2) => { const g = new THREE.TorusGeometry(r, tube, 8, 64, Math.PI); g.rotateX(Math.PI / 2); return B.add(root, g, mat, part, 0, y, 0); };
  rail(GEO.CRANK[0], GEO.CRANK[1], M('crank'), 'crank', 1.8);
  rail(80, -34, B.mat('rest', 0x6b4f3a, { rough: 0.9, metal: 0 }), 'rest', 3);
  { const g = new THREE.TorusGeometry(14, 1.6, 8, 28, Math.PI); g.rotateX(Math.PI / 2); B.add(root, g, M('guide'), 'guide', 0, -22, 0);
    for (const sx of [-1, 1]) B.box(root, 3, 80, 3, M('guide'), 'guide', sx * 14, -62, 0); }

  // ── keyboard: levers, caps, links, cranks, typebars
  const tbGeo = typebarGeo(), slugGeo = new THREE.BoxGeometry(9, 5.5, 2.0);
  const kitMats = n => ({ lever: B.mat('lev' + n, COL.lever), crank: B.mat('cr' + n, COL.crank), bar: B.mat('bar' + n, COL.bar), link: B.mat('lk' + n, COL.link) });
  const keyMeshes = [], K = {};
  const fulcrum = B.cyl(root, 1.6, 300, M('lever'), 'lever', 0, GEO.LEVER_PIV[0], GEO.LEVER_PIV[1], 'x');
  const mkLever = (code, x, zb, rowDrop, label, wide) => {
    const pz = GEO.LEVER_PIV[1], py = GEO.LEVER_PIV[0], yb = -48 - 5 * rowDrop;
    const Lk = Math.hypot(zb - pz, yb - py), a0 = Math.atan2(yb - py, zb - pz);
    const g = new THREE.Group(); g.position.set(x, py, pz); root.add(g);
    const m = B.mat('lev' + code, COL.lever);
    B.box(g, 2, 3, Lk - 4, m, 'lever', 0, 0, Lk / 2 + 2);
    const cm = B.mat('cap' + code, COL.cap, { rough: 0.5, metal: 0.1 });
    let cap;
    if (wide) cap = B.box(g, wide, 5, 14, cm, 'lever', 0, 0, Lk);
    else { const geo = new THREE.CylinderGeometry(8, 8, 5, 20); const top = new THREE.MeshStandardMaterial({ map: labelTex(label), roughness: 0.5 });
      cap = new THREE.Mesh(geo, [cm, top, cm]); cap.position.set(0, 0, Lk); g.add(cap); cap.userData.part = 'lever'; (B.parts.lever ||= []).push(cap); }
    cap.userData.code = code; keyMeshes.push(cap);
    const lever = g.children[0]; lever.userData.code = code; keyMeshes.push(lever);
    return { g, Lk, a0, m, caps: cap };
  };
  const heelTo = new THREE.Vector3(), tmp = new THREE.Vector3();
  for (const k of KEYS) {
    const lv = mkLever(k.code, k.x, k.z, k.row, k.lo, 0);
    const G = new THREE.Group(); G.rotation.y = k.phi - Math.PI / 2; root.add(G); G.updateMatrixWorld(true);
    const mm = kitMats(k.code);
    const crank = new THREE.Group(); crank.position.set(GEO.CRANK[0], GEO.CRANK[1], 0); G.add(crank);
    for (const [len, ang, th, dz] of [[GEO.A1, GEO.A1_ANG, 4, 4], [GEO.A2, GEO.A2_ANG, 2.6, 3.4]]) { const m = B.box(crank, len + 1.5, th, dz, mm.crank, 'crank', 0, 0, 0); m.geometry.translate(len / 2 + 0.25, 0, 0); m.rotation.z = ang; }
    B.cyl(crank, 2.6, 5.4, mm.crank, 'crank', 0, 0, 0, 'z');
    const tb = new THREE.Group(); tb.position.set(GEO.PIV[0], GEO.SEG_Y - GEO.SEG_Y + GEO.PIV[1], 0); G.add(tb);
    B.add(tb, tbGeo, mm.bar, 'typebar'); B.add(tb, slugGeo, B.mat('slug', COL.slug, { rough: 0.4, metal: 0.6 }), 'typebar', GEO.L - 4, 0, 0);
    B.cyl(tb, 2.4, 6, mm.bar, 'typebar', 0, 0, 0, 'z');
    const rodH = B.rod(G, 0.8, mm.link, 'link'), rodK = B.rod(root, 0.6, mm.link, 'link');
        rodK.userData.roll = ROLL_K(k.code); 
    K[k.code] = { k, lv, G, crank, tb, mm, rodH, rodK, wb: new THREE.Group() };
  }
  const extras = {};
  const exDefs = [['Space', 'space', 0, 5, 120], ['ShiftLeft', 'shift', 0, 3, 30], ['ShiftRight', 'shift', 0, 3, 30], ['Backspace', 'back', 0, 0, 28], ['Enter', 'return', 0, 2, 28]];
  for (const [code, label, , drop, wide] of exDefs) { const e = EXTRA[code]; extras[code] = mkLever(code, e.x, e.z, drop, label, wide); }
  const uni = B.cyl(root, 2, 300, M('uni'), 'uni', 0, -80, 226, 'x');
  const uniRod = B.rod(root, 1, M('uni'), 'uni');

  // ── carriage (moves in x)
  const car = new THREE.Group(); root.add(car);
  const plM = M('platen'), cM = M('carriage');
  const platen = new THREE.Group(); platen.position.set(0, GEO.PLATEN_Y, GEO.PLATEN_Z); car.add(platen);
  B.cyl(platen, GEO.PLATEN_R, 250, plM, 'platen', 0, 0, 0, 'x');
  B.box(platen, 246, 1.4, 2.4, B.mat('mark', 0xf4f4f4), 'platen', 0, 0, GEO.PLATEN_R);
  B.cyl(platen, 4, 320, B.mat('shaft', 0xb0b0b0, { metal: 0.8 }), 'platen', 0, 0, 0, 'x');
  for (const sx of [-1, 1]) { B.cyl(platen, 12, 14, B.mat('knob', 0x303038), 'platen', sx * 160, 0, 0, 'x'); B.box(platen, 4, 26, 3, B.mat('knobm', 0xf4f4f4), 'platen', sx * 168, 0, 0); }
  { const g = new THREE.Group(); platen.add(g); B.cyl(g, 22, 3, B.mat('ratchet', 0xa0a0a8), 'platen', -131.5, 0, 0, 'x');
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; B.box(g, 4, 6, 3, B.mat('ratchet'), 'platen', -131.5, 22 * Math.cos(a), 22 * Math.sin(a)).rotation.x = -a; } }
  for (const sx of [-1, 1]) B.box(car, 5, 56, 90, cM, 'carriage', sx * 138, 22, -40);
  B.box(car, 276, 5, 5, cM, 'carriage', 0, 38, -78);
  B.box(car, 276, 4, 6, cM, 'carriage', 0, 40, -58);
  // escapement rack with exaggerated teeth, dogs and rocker
  const r0 = -X0, teeth = [new THREE.BoxGeometry(300, 4, 6)];
  for (let k = -50; k <= 50; k++) { const t = new THREE.BoxGeometry(PITCH / 2, 3, 5.4); t.translate(r0 + (k + 0.5) * PITCH, -3.2, 0); if (Math.abs(r0 + (k + 0.5) * PITCH) < 148) teeth.push(t); }
  B.add(car, mergeGeometries(teeth), M('rack'), 'rack', 0, 36, -58);
  const dogGeo = new THREE.BoxGeometry(1.1, 12, 5), dogA = B.add(root, dogGeo, M('dog'), 'dog', 0, 28, -58), dogB = B.add(root, dogGeo, M('dog'), 'dog', 6.5 * PITCH, 28, -58);
  const rocker = B.box(root, 34, 2.6, 6, M('rocker'), 'rocker', 10, 20, -58);
  B.box(root, 4, 124, 5, M('rocker'), 'rocker', 10, -42, -58);
  // carriage return lever and bell trip
  const retPivot = new THREE.Group(); retPivot.position.set(-141, 50, -40); car.add(retPivot);
  { const m = B.box(retPivot, 4, 4, 96, M('ret'), 'ret', 0, 0, 0); m.geometry.translate(0, 0, 48); m.userData.code = 'Enter'; keyMeshes.push(m);
    const kn = B.add(retPivot, new THREE.SphereGeometry(7, 16, 12), M('ret'), 'ret', 0, 0, 98); kn.userData.code = 'Enter'; keyMeshes.push(kn); }
  B.box(car, 6, 8, 6, M('bell'), 'bell', 119.6, 46, -62);       // bell trip lug (carriage)
  B.box(car, 6, 10, 6, M('margin'), 'margin', 124.8, 32, -85);  // margin stop block (carriage)
  B.box(root, 6, 10, 6, M('margin'), 'margin', 22, 32, -85);    // margin stop (frame)
  const bellG = new THREE.Group(); bellG.position.set(42, 40, -62); root.add(bellG);
  B.box(bellG, 3, 24, 4, M('bell'), 'bell', 0, 12, 0); { const h = new THREE.SphereGeometry(13, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2); B.add(root, h, M('bell'), 'bell', 42, 66, -62); }
  // mainspring drum and draw band
  const drum = new THREE.Group(); drum.position.set(-268, 20, -75); mainsp.add(drum);
  B.cyl(drum, 18, 14, M('drum'), 'drum', 0, 0, 0, 'z'); B.box(drum, 4, 30, 15.5, M('drum'), 'drum', 0, 0, 0);
  const band = B.box(mainsp, 1, 0.8, 8, M('band'), 'band', 0, 38, -75);

  // ── ribbon and vibrator
  const nrm = [Math.cos(-65 * Math.PI / 180), Math.sin(-65 * Math.PI / 180)];   // (z, y)
  const rib = new THREE.Group(); root.add(rib); rib.rotation.x = 65 * Math.PI / 180;
  const ribGeo = new THREE.PlaneGeometry(370, 9, 74, 1);
  const ribMesh = B.add(rib, ribGeo, B.mat('ribbon', COL.ribbon, { side: THREE.DoubleSide, rough: 0.9, metal: 0 }), 'ribbon');
  B.box(rib, 14, 7, 1.2, M('vib'), 'vib', 0, -1, 2.2); B.box(rib, 3, 30, 1.2, M('vib'), 'vib', 0, -22, 2.2);
  for (const sx of [-1, 1]) B.cyl(root, 12, 12, M('ribbon'), 'ribbon', sx * 185, -26, 8);
  const ribBase = Float32Array.from(ribGeo.attributes.position.array);
  // ── paper: a strip mesh that follows the sheet path; the canvas is the sheet
  const cv = document.createElement('canvas'); cv.width = 840; cv.height = 1000;
  const cg = cv.getContext('2d'); cg.fillStyle = '#f6f1e4'; cg.fillRect(0, 0, 840, 1000);
  const paperTex = new THREE.CanvasTexture(cv); paperTex.colorSpace = THREE.SRGBColorSpace; paperTex.anisotropy = 4;
  const NQ = 200, pg = new THREE.BufferGeometry();
  const pos = new Float32Array((NQ + 1) * 2 * 3), uv = new Float32Array((NQ + 1) * 2 * 2), idx = [];
  for (let i = 0; i <= NQ; i++) { const q = PAPER.H * i / NQ; for (let j = 0; j < 2; j++) { uv[(i * 2 + j) * 2] = j; uv[(i * 2 + j) * 2 + 1] = 1 - q / PAPER.H; } if (i < NQ) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); pg.setIndex(idx);
  const paper = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ map: paperTex, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 }));
  paper.frustumCulled = false; paper.userData.part = 'paper'; (B.parts.paper ||= []).push(paper); car.add(paper);
  let lastFeed = -1;
  function layPaper(feed) {
    if (Math.abs(feed - lastFeed) < 1e-6) return; lastFeed = feed;
    const sTop = S_PP + PAPER.MARGIN_T + feed * LINE;
    for (let i = 0; i <= NQ; i++) { const q = PAPER.H * i / NQ, p = paperPoint(sTop - q, 0.35); for (let j = 0; j < 2; j++) pos.set([(j ? 1 : -1) * PAPER.W / 2, p[1], p[0]], (i * 2 + j) * 3); }
    pg.attributes.position.needsUpdate = true; pg.computeBoundingSphere();
  }
  layPaper(0);
  function stamp(ch, col, line) {
    if (!ch || ch === ' ') return;
    const p = paperPos(col, line), k = 4, g = cg;
    g.fillStyle = '#17171c'; g.font = '19px "Courier New", Courier, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(ch, p.x * k, p.y * k); paperTex.needsUpdate = true;
  }
  function clearPaper() { cg.fillStyle = '#f6f1e4'; cg.fillRect(0, 0, 840, 1000); paperTex.needsUpdate = true; }

  // ── pose from a snapshot
  const st = { iso: null, ghost: false };
  const amber = new THREE.Color(COL.active), red = new THREE.Color(COL.jam), black = new THREE.Color(0);
  const dirty = new Set();
  function apply(S) {
    const byCode = {}; for (const s of S.strokes) byCode[s.code] = s;
    const sy = S.shift * GEO.SHIFT_DY;
    seg.position.y = sy;
    let vib = 0;
    const poseLever = (e, code, lev) => { const Delta = GEO.LEVER_TRAVEL / e.Lk; e.g.rotation.x = -e.a0 + Delta * lev; };
    for (const code in extras) poseLever(extras[code], code, byCode[code] ? byCode[code].lev : (code.startsWith('Shift') && S.shifted ? 1 : 0));
    for (const code in K) {
      const e = K[code], s = byCode[code], lev = s ? s.lev : 0, p = s ? s.p : 0;
      poseLever(e.lv, code, lev); e.G.visible = true;
      const th = typebarAngle(p), beta = GEO.CRANK_SWING * 0.5 * p;
      e.tb.rotation.z = th; e.tb.position.y = GEO.PIV[1] + sy;
      e.crank.rotation.z = beta;
      const c = Math.cos(th), sn = Math.sin(th);
      const heel = V(GEO.PIV[0] - GEO.HEEL * c, GEO.PIV[1] + sy - GEO.HEEL * sn, 0);
      const a2 = V(GEO.CRANK[0] + GEO.A2 * Math.cos(GEO.A2_ANG + beta), GEO.CRANK[1] + GEO.A2 * Math.sin(GEO.A2_ANG + beta), 0);
      const a1 = V(GEO.CRANK[0] + GEO.A1 * Math.cos(GEO.A1_ANG + beta), GEO.CRANK[1] + GEO.A1 * Math.sin(GEO.A1_ANG + beta), 0);
      setRod(e.rodH, heel, a2);
      const Delta = GEO.LEVER_TRAVEL / e.lv.Lk, ang = e.lv.a0 - Delta * lev;
      const att = V(e.k.x + 2.4, GEO.LEVER_PIV[0] + Math.sin(ang) * e.lv.Lk / 2, GEO.LEVER_PIV[1] + Math.cos(ang) * e.lv.Lk / 2);
      setRod(e.rodK, att, a1.applyMatrix4(e.G.matrixWorld));
      const col = s && (s.state === 'jam' || s.state === 'jamfree') && s.p > 0.3 ? red : (s ? amber : black);
      e.mm.bar.emissive.copy(col).multiplyScalar(s ? 0.9 : 0); e.mm.bar.color.setHex(s ? (col === red ? COL.jam : COL.active) : COL.bar);
      e.mm.lever.color.setHex(s ? COL.active : COL.lever); e.mm.lever.emissive.copy(s ? amber : black).multiplyScalar(0.3);
      e.lv.m.color.setHex(s ? COL.active : COL.lever);
      if (s) vib = Math.max(vib, s.vib);
      const show = !st.iso || st.iso === code;
      e.lv.g.visible = show; e.G.visible = show; e.rodK.visible = show;
    }
    for (const code in extras) { const e = extras[code]; e.g.visible = !st.iso || code === 'Space' || code.startsWith('Shift') || code === 'Enter' || code === 'Backspace'; }
    uni.position.y = -80 - 4 * S.uni;
    setRod(uniRod, V(150, uni.position.y, 226), V(27, 21, -58));
    // escapement and carriage
    const X = S.carriageX; car.position.x = X;
    dogA.position.y = 22 + 12 * S.eA - 6 + 0.5; dogB.position.y = 22 + 12 * S.eB - 6 + 0.5;
    dogA.position.y = 28 - 6.5 * (1 - S.eA); dogB.position.y = 28 - 6.5 * (1 - S.eB);
    rocker.rotation.z = (S.eB - S.eA) * 0.12;
    platen.rotation.x = -(S.feed * LINE) / PLATEN_R;
    layPaper(S.feed);
    retPivot.rotation.y = S.leverSwing * 0.5;
    const dx = X - 138 - (-250); band.scale.x = Math.max(1, dx); band.position.x = -250 + dx / 2;
    drum.rotation.z = (S.cpos * PITCH) / 18;
    // ribbon: the middle lifts toward the platen along the sheet normal
    const off = 1.4 + 12 * (1 - vib);
    rib.position.set(0, nrm[1] * off, nrm[0] * off);
    // hammer swing
    bellG.rotation.z = st.bell || 0;
  }
  function setIsolate(code) { st.iso = code; }
  function setGhost(on) { for (const m of body.children) { m.material.transparent = on; m.material.opacity = on ? 0.14 : 1; m.material.depthWrite = !on; } }
  function setBell(a) { st.bell = a; }
  function pose(a) {
    const m = new Machine(); m.keyDown('KeyG', 0); if (a > 2) m.keyDown('ShiftLeft', 0);
    for (let t = 0.005; t <= 0.02 + 0.03 * (a % 3); t += 0.005) m.step(t);
    apply(m.snapshot(m.mt));
  }
  const anchors = {
    'Key lever': V(0, -66, 235), 'Typebar': V(60, 5, 60), 'Segment': V(-155, 40, 40), 'Type guide': V(0, -22, 14),
    'Ribbon and vibrator': V(-80, -12, 4), 'Platen': V(110, 52, -12), 'Escapement': V(10, 22, -58), 'Mainspring drum and draw band': V(-268, 20, -75),
    'Carriage': V(120, 50, -40), 'Carriage return lever': V(-175, 52, 8), 'Bell and margin stop': V(42, 70, -62),
  };
  return { root, pose, apply, stamp, clearPaper, setIsolate, setGhost, setBell, keyMeshes, anchors, car, K, extras, paperTex };
}
