// ============================================================================
//  ZIGZAG NEEDLEPOINT  ·  view3d.js — the needlepoint canvas in 3D (three.js)
// ----------------------------------------------------------------------------
//  The caller gives THREE (and OrbitControls to mount), so this module has no
//  bare import and node can build the world from the vendored copy. Our own
//  code; thread3d.js holds the geometry maths.
//
//  WORLD (createWorld). Scene units are cells. toWorld maps a grid point
//  (x right, y down, z out of the front) to three space (X right, Y up, Z).
//    canvas    two InstancedMesh sets of cylinders, the mono canvas threads
//              at half-integer lines; the holes are the gaps between them
//    stitches  one InstancedMesh for each stitch shape (length + width): a
//              flat wool tube that arcs over the canvas, dives into the two
//              holes, with a plied texture; instances are in stitching order,
//              so mesh.count shows the first k stitches
//    back      the short threads on the back between stitches, same order
//    active    the stitch in progress, a tube rebuilt each frame, and the
//              needle that pulls it
//  MOUNT (mount). Renderer, camera, OrbitControls, picking, flip to the back,
//  follow the needle.
//
//  GREP MAP
//    grep -n 'function plyTexture'   the twisted-ply texture (DataTexture)
//    grep -n 'function tubeGeometry' flat elliptical tube along a path
//    grep -n 'export function createWorld'  scene, setPiece, setProgress
//    grep -n 'setPiece'             grid + ordered stitches -> instances
//    grep -n 'setProgress'          k + speed -> counts, needle, thread
//    grep -n 'export function mount'        renderer, camera, controls
//    grep -n 'pick'                 screen point -> grid cell
//    grep -n 'flip'                 turn the canvas to see the back
// ============================================================================
import { CANVAS_R, FLAT, NEEDLE_LEN, snapEnds, needleState, backThreads, arcHeight, DIVE } from './thread3d.js';

const lowerBound = (arr, v) => { let a = 0, b = arr.length; while (a < b) { const m = (a + b) >> 1; if (arr[m] < v) a = m + 1; else b = m; } return a; };

// Twisted ply: diagonal light and dark bands with fine fibres, grey so the
// instance colour shows through. u runs along the thread, v around it.
function plyTexture(THREE) {
  const N = 64, d = new Uint8Array(N * N * 4);
  let r = 12345; const rnd = () => ((r = (r * 1103515245 + 12345) >>> 0) / 4294967296);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const ph = ((x + y) / N) * 2;                         // two plies a tile
    const band = 0.5 + 0.5 * Math.cos(ph * Math.PI * 2);
    const fibre = 0.5 + 0.5 * Math.sin(((x * 3 + y) / N) * Math.PI * 2 * 9);
    const v = Math.round(255 * (0.62 + 0.3 * band + 0.06 * fibre + 0.04 * rnd()));
    const i = (y * N + x) * 4; d[i] = d[i + 1] = d[i + 2] = Math.min(255, v); d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return t;
}

// pts: [[X,Y,Z]...] in three space; B: unit horizontal side vector; rh, rv:
// half width and half height. Ends inside the holes taper to 60 percent.
function tubeGeometry(THREE, pts, B, rh, rv, radial = 6, uScale = 2.2) {
  const n = pts.length, pos = [], nor = [], uv = [], idx = [];
  let s = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
    const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    // N = B x T
    let nx = B[1] * tz - B[2] * ty, ny = B[2] * tx - B[0] * tz, nz = B[0] * ty - B[1] * tx;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    if (i > 0) { const p = pts[i - 1], q = pts[i]; s += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); }
    const below = Math.max(0, -pts[i][2] / DIVE);         // 0 above the canvas, 1 at the dive depth
    const k = 1 - 0.4 * Math.min(1, below * 1.6);
    for (let j = 0; j <= radial; j++) {
      const a2 = (j / radial) * Math.PI * 2, c = Math.cos(a2), sn = Math.sin(a2);
      const ox = c * rh * k, oy = sn * rv * k;
      pos.push(pts[i][0] + B[0] * ox + nx * oy, pts[i][1] + B[1] * ox + ny * oy, pts[i][2] + B[2] * ox + nz * oy);
      let mx = B[0] * c * rv + nx * sn * rh, my = B[1] * c * rv + ny * sn * rh, mz = B[2] * c * rv + nz * sn * rh;
      const ml = Math.hypot(mx, my, mz) || 1; nor.push(mx / ml, my / ml, mz / ml);
      uv.push(s * uScale, j / radial);
    }
  }
  const R = radial + 1;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < radial; j++) {
    const a = i * R + j, b = a + R;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// A path in grid space from (x1,y1) to (x2,y2), without the hole snap.
function rawPath(x1, y1, x2, y2, w, lift, n = 12) {
  const pts = [[x1, y1, -DIVE], [x1, y1, -DIVE * 0.3]];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, arcHeight(w, t, lift)]); }
  pts.push([x2, y2, -DIVE * 0.3], [x2, y2, -DIVE]);
  return pts;
}

export function createWorld(THREE) {
  const scene = new THREE.Scene();
  const root = new THREE.Group(); scene.add(root);
  const ply = plyTexture(THREE);
  const threadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: ply, bumpMap: ply, bumpScale: 2.5, roughness: 0.82, metalness: 0 });
  const activeMat = threadMat.clone();
  const canvasMat = new THREE.MeshStandardMaterial({ color: 0xe9dfc4, roughness: 0.95, metalness: 0 });
  const needleMat = new THREE.MeshStandardMaterial({ color: 0xdfe3ea, roughness: 0.22, metalness: 0.85 });
  const hoverMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false });

  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x30333d, 1.15));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.castShadow = true; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight(0xbcd0ff, 0.6); rim.position.set(-30, -20, -40); scene.add(rim);

  // the needle: tip at the origin, pointing +Y
  const needle = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, NEEDLE_LEN - 0.3, 10), needleMat);
  shaft.position.y = -(NEEDLE_LEN - 0.3) / 2 - 0.3;
  const point = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.3, 10), needleMat); point.position.y = -0.15;
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.022, 6, 14), needleMat); eye.position.y = -NEEDLE_LEN + 0.12;
  needle.add(shaft, point, eye); needle.traverse(o => { o.castShadow = true; });
  needle.visible = false; root.add(needle);

  const activeThread = new THREE.Mesh(new THREE.BufferGeometry(), activeMat);
  activeThread.castShadow = true; activeThread.visible = false; root.add(activeThread);

  const hover = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([0, 1, 2, 3].map(() => new THREE.Vector3())), hoverMat);
  hover.renderOrder = 10; hover.visible = false; root.add(hover);

  const st = { gw: 1, gh: 1, list: [], keys: [], back: null, backIdx: null, canvas: [], palette: [], colors: [], k: -1 };
  const toWorld = (x, y, z = 0) => [x - st.gw / 2, st.gh / 2 - y, z];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), zAxis = new THREE.Vector3(0, 0, 1);

  function clear() {
    for (const o of [...st.canvas, ...st.keys.map(k => k.mesh), st.back].filter(Boolean)) { root.remove(o); o.geometry.dispose(); o.dispose && o.dispose(); }
    st.canvas = []; st.keys = []; st.back = null;
  }

  // grid {w,h}; list: stitches in order; ground: {bg}; palette: hex strings
  function setPiece({ grid, list, ground, palette }) {
    clear();
    st.gw = grid.w; st.gh = grid.h; st.list = list; st.palette = palette; st.k = -1;
    st.colors = palette.map(h => new THREE.Color(h));
    canvasMat.color.set(ground.bg);
    // canvas threads
    const pad = 2;
    const cyl = new THREE.CylinderGeometry(CANVAS_R, CANVAS_R, 1, 6, 1, true);
    const make = (count, along) => {
      const g = cyl.clone(); if (along === 'x') g.rotateZ(Math.PI / 2);
      const m = new THREE.InstancedMesh(g, canvasMat, count); m.receiveShadow = true; m.castShadow = true; return m;
    };
    const nx = grid.h + 2 * pad, ny = grid.w + 2 * pad;
    const hx = make(nx, 'x'), vy = make(ny, 'y');
    for (let j = 0; j < nx; j++) { const p = toWorld(grid.w / 2, j - pad + 0.5, 0); m4.compose(v3.set(p[0], p[1], 0), q.identity(), new THREE.Vector3(grid.w + 2 * pad, 1, 1)); hx.setMatrixAt(j, m4); }
    for (let i = 0; i < ny; i++) { const p = toWorld(i - pad + 0.5, grid.h / 2, 0); m4.compose(v3.set(p[0], p[1], 0), q.identity(), new THREE.Vector3(1, grid.h + 2 * pad, 1)); vy.setMatrixAt(i, m4); }
    cyl.dispose();
    st.canvas = [hx, vy]; root.add(hx, vy);
    // stitches, grouped by shape
    const groups = new Map();
    list.forEach((s, i) => {
      const e = snapEnds(s), L = Math.hypot(e.x2 - e.x1, e.y2 - e.y1);
      const key = `${L.toFixed(3)}|${s.w.toFixed(3)}`;
      if (!groups.has(key)) groups.set(key, { L, w: s.w, idx: [] });
      groups.get(key).idx.push(i);
    });
    for (const g of groups.values()) {
      const path = rawPath(-g.L / 2, 0, g.L / 2, 0, g.w, 0).map(p => [p[0], -p[1], p[2]]);
      const geo = tubeGeometry(THREE, path, [0, 1, 0], g.w / 2, (g.w * FLAT) / 2);
      const mesh = new THREE.InstancedMesh(geo, threadMat, g.idx.length);
      mesh.castShadow = true; mesh.receiveShadow = true;
      g.idx.forEach((li, n) => {
        const e = snapEnds(list[li]), a = toWorld(e.x1, e.y1), b = toWorld(e.x2, e.y2);
        q.setFromAxisAngle(zAxis, Math.atan2(b[1] - a[1], b[0] - a[0]));
        m4.compose(v3.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0), q, one);
        mesh.setMatrixAt(n, m4); mesh.setColorAt(n, st.colors[list[li].c]);
      });
      mesh.count = 0; root.add(mesh);
      st.keys.push({ mesh, idx: Int32Array.from(g.idx), L: g.L, w: g.w });
    }
    // back threads
    const bt = backThreads(list, list.length);
    if (bt.length) {
      const g = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true); g.rotateZ(Math.PI / 2);
      const mesh = new THREE.InstancedMesh(g, threadMat, bt.length); mesh.receiveShadow = true;
      bt.forEach((t, n) => {
        const a = toWorld(t.a[0], t.a[1]), b = toWorld(t.b[0], t.b[1]), w = list[t.i].w;
        q.setFromAxisAngle(zAxis, Math.atan2(b[1] - a[1], b[0] - a[0]));
        m4.compose(v3.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -(CANVAS_R + (w * FLAT) / 2)), q, new THREE.Vector3(Math.hypot(b[0] - a[0], b[1] - a[1]) + w * 0.5, w / 2, (w * FLAT) / 2));
        mesh.setMatrixAt(n, m4); mesh.setColorAt(n, st.colors[t.c]);
      });
      mesh.count = 0; st.back = mesh; st.backIdx = Int32Array.from(bt.map(t => t.i)); root.add(mesh);
    }
    // the sun's shadow box fits the piece
    const r = Math.max(grid.w, grid.h) / 2 + pad + 2;
    sun.position.set(-r * 0.6, r * 0.9, r * 1.6); sun.target.position.set(0, 0, 0);
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.5, far: r * 5 });
    sun.shadow.camera.updateProjectionMatrix();
  }

  // k: progress (floor(k) done, the next one at phase k - floor(k));
  // animate: show the needle and the thread in motion (slow speeds).
  const needleWorld = new THREE.Vector3();
  function setProgress(k, animate) {
    const N = st.list.length, done = Math.max(0, Math.min(N, Math.floor(k)));
    if (done !== st.k) {
      for (const g of st.keys) g.mesh.count = lowerBound(g.idx, done);
      if (st.back) st.back.count = lowerBound(st.backIdx, done);
      st.k = done;
    }
    const cur = st.list[done];
    activeThread.visible = false; needle.visible = false;
    if (!cur) return null;
    const e = snapEnds(cur), a = toWorld(e.x1, e.y1), b = toWorld(e.x2, e.y2);
    if (!animate) {
      // fast: the needle waits over the next stitch
      const m = toWorld((e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2, 1.2);
      needle.position.set(m[0], m[1], m[2] + NEEDLE_LEN * 0.3);
      needle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.3, -0.2, -1).normalize());
      needle.visible = true; needleWorld.copy(needle.position);
      return needleWorld;
    }
    const ns = needleState(cur, k - done);
    const dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, B = [-(b[1] - a[1]) / dl, (b[0] - a[0]) / dl, 0];
    if (ns.thread.length >= 2) {
      activeThread.geometry.dispose();
      activeThread.geometry = tubeGeometry(THREE, ns.thread.map(p => toWorld(p[0], p[1], p[2])), B, cur.w / 2, (cur.w * FLAT) / 2);
      activeMat.color.copy(st.colors[cur.c] || st.colors[0]);
      activeThread.visible = true;
    }
    if (ns.show) {
      const t = toWorld(ns.tip[0], ns.tip[1], ns.tip[2]);
      needle.position.set(t[0], t[1], t[2]);
      needle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(ns.dir[0], -ns.dir[1], ns.dir[2]).normalize());
      needle.visible = true;
    }
    const m = toWorld((e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2, 0.4);
    return needleWorld.set(m[0], m[1], m[2]);
  }

  function setHover(cell) {
    if (!cell) { hover.visible = false; return; }
    const p = hover.geometry.attributes.position, z = 0.75;
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([dx, dy], i) => { const w = toWorld(cell.x + dx, cell.y + dy, z); p.setXYZ(i, w[0], w[1], w[2]); });
    p.needsUpdate = true; hover.geometry.computeBoundingSphere(); hover.visible = true;
  }

  // grid cell under a world point on the canvas plane, or null
  function cellAt(X, Y) {
    const x = Math.floor(X + st.gw / 2), y = Math.floor(st.gh / 2 - Y);
    return x >= 0 && y >= 0 && x < st.gw && y < st.gh ? { x, y } : null;
  }

  function info() {
    return { gw: st.gw, gh: st.gh, shapes: st.keys.length, instances: st.keys.reduce((a, g) => a + g.idx.length, 0), shown: st.keys.reduce((a, g) => a + g.mesh.count, 0), back: st.back ? st.backIdx.length : 0, backShown: st.back ? st.back.count : 0 };
  }

  return { scene, root, setPiece, setProgress, setHover, cellAt, toWorld, info, needle, activeThread, size: () => Math.max(st.gw, st.gh) };
}

// ---- mount: renderer, camera, controls -------------------------------------
export function mount(THREE, OrbitControls, canvas, world, { lowPower = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(lowPower ? 1.5 : 2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  world.scene.background = new THREE.Color('#05060a');
  world.scene.traverse(o => { if (o.isDirectionalLight && o.castShadow) o.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048); });
  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 4000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.09; controls.screenSpacePanning = true;
  controls.minDistance = 2.5;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.2), hit = new THREE.Vector3();
  let tween = null;

  function resize() {
    const w = canvas.clientWidth || 600, h = canvas.clientHeight || 600;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  // whole piece in view, tilted like a canvas on a frame
  function frame(back = false) {
    const r = world.size() / 2 + 2.5;
    const d = r / Math.tan((camera.fov * Math.PI) / 360) * (camera.aspect < 1 ? 1.25 / camera.aspect : 1.15);
    controls.target.set(0, 0, 0);
    camera.position.set(0, -d * 0.42, d * 0.91 * (back ? -1 : 1));
    controls.maxDistance = d * 3; controls.update();
  }
  function flip() {
    const to = camera.position.clone().sub(controls.target); to.z = -to.z; if (Math.abs(to.z) < 1) to.z = -Math.sign(camera.position.z - controls.target.z || 1) * to.length() * 0.8;
    tween = { from: camera.position.clone().sub(controls.target), to, t: 0 };
  }
  function step(dt, follow) {
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / 1.1);
      const u = tween.t * tween.t * (3 - 2 * tween.t), len = tween.from.length() * (1 - u) + tween.to.length() * u;
      camera.position.copy(tween.from.clone().lerp(tween.to, u).setLength(len)).add(controls.target);
      if (tween.t >= 1) tween = null;
    }
    if (follow) {
      const d = follow.clone().sub(controls.target).multiplyScalar(Math.min(1, dt * 3));
      controls.target.add(d); camera.position.add(d);
    }
    controls.update();
    renderer.render(world.scene, camera);
  }
  function closeUp(p) {
    const off = camera.position.clone().sub(controls.target).setLength(11);
    controls.target.copy(p); camera.position.copy(p).add(off); controls.update();
  }
  // a screen point -> grid cell (or null)
  function pick(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    plane.constant = camera.position.z >= 0 ? -0.2 : 0.2;   // front or back face of the canvas
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    return world.cellAt(hit.x, hit.y);
  }
  resize(); frame();
  return { renderer, camera, controls, resize, frame, flip, step, pick, closeUp, dispose: () => { controls.dispose(); renderer.dispose(); } };
}
