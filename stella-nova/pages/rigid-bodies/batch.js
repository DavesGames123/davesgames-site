// ============================================================================
//  RIGID BODIES  ·  pages/rigid-bodies/batch.js — instanced drawing
// ----------------------------------------------------------------------------
//  The upstream classes (sim.js) make one mesh per box, two per sphere and
//  one per thread: a 12 x 12 net is 564 draw calls, and 564 more for the
//  shadows. createBatch() hides those meshes and draws the same shapes with
//  a few THREE.InstancedMesh: boxes, the two sphere halves (small and large
//  radius) and the threads. The hidden meshes stay in the scene for picking.
//
//  createBatch(root, sim, { material, phone }) -> {
//    update()             copy the body and thread transforms (once a frame)
//    colour(of, thread)   of(bodyIndex, half) -> colour; thread -> colour
//    material(m)          the lit material of the bodies
//    dispose()
//  }
//
//  grep -n targets: "export function createBatch"
// ============================================================================
const SMALL = 0.05;                 // sphere radius below this: fewer segments
const DRAG_COLOUR = '#ff0000';      // the upstream drag thread is red

export function createBatch(root, sim, opts) {
  const THREE = globalThis.THREE, phone = !!opts.phone;
  const m4 = new THREE.Matrix4(), scale = new THREE.Vector3(), col = new THREE.Color();
  const threadMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const meshes = [], parts = [];    // parts: { mesh, items: [{ body, index, half }] }

  function instanced(geometry, material, n) {
    const mesh = new THREE.InstancedMesh(geometry, material, n);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;     // the culling sphere covers one instance only
    mesh.castShadow = mesh.receiveShadow = true;
    for (let i = 0; i < n; i++) mesh.setColorAt(i, col.set(0xffffff));
    root.add(mesh); meshes.push(mesh);
    return mesh;
  }
  function bodyPart(items, geometry) {
    if (!items.length) return geometry.dispose();
    parts.push({ mesh: instanced(geometry, opts.material, items.length), items });
  }

  const boxes = [], small = [[], []], large = [[], []];
  sim.rigidBodies.forEach((body, index) => {
    body.meshes.forEach((m, half) => {
      m.visible = false;
      if (body.type === 'box') boxes.push({ body, index, half });
      else (body.size.x < SMALL ? small : large)[half].push({ body, index, half });
    });
  });
  bodyPart(boxes, new THREE.BoxGeometry(1, 1, 1));
  const ball = (w, h, half) => new THREE.SphereGeometry(1, w, h, half * Math.PI, Math.PI);
  for (let half = 0; half < 2; half++) {
    bodyPart(small[half], phone ? ball(8, 10, half) : ball(10, 14, half));
    bodyPart(large[half], phone ? ball(16, 20, half) : ball(24, 32, half));
  }

  // threads: one unit cylinder; the last instance is for the drag thread
  const cons = sim.distanceConstraints;
  const threads = instanced(new THREE.CylinderGeometry(1, 1, 1, phone ? 6 : 8), threadMat, cons.length + 1);
  threads.setColorAt(cons.length, col.set(DRAG_COLOUR));
  for (const c of cons) c.cylinder.visible = false;

  function thread(c, i) {
    const cy = c.cylinder, r = cy.geometry.parameters.radiusTop;
    m4.compose(cy.position, cy.quaternion, scale.set(r, cy.scale.y, r));
    threads.setMatrixAt(i, m4);
  }
  function update() {
    for (const { mesh, items } of parts) {
      for (let i = 0; i < items.length; i++) {
        const b = items[i].body;
        if (b.type === 'box') scale.copy(b.size); else scale.setScalar(b.size.x);
        mesh.setMatrixAt(i, m4.compose(b.pos, b.rot, scale));
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < cons.length; i++) thread(cons[i], i);
    const drag = sim.dragConstraint;
    if (drag) { drag.cylinder.visible = false; thread(drag, cons.length); }
    threads.count = cons.length + (drag ? 1 : 0);
    threads.instanceMatrix.needsUpdate = true;
  }
  update();

  return {
    update,
    colour(of, threadColour) {
      for (const { mesh, items } of parts) {
        items.forEach((it, i) => mesh.setColorAt(i, col.set(of(it.index, it.half))));
        mesh.instanceColor.needsUpdate = true;
      }
      for (let i = 0; i < cons.length; i++) threads.setColorAt(i, col.set(threadColour));
      threads.instanceColor.needsUpdate = true;
    },
    material(m) { for (const p of parts) p.mesh.material = m; },
    dispose() {
      for (const m of meshes) { m.geometry.dispose(); m.dispose(); root.remove(m); }
      threadMat.dispose();
    },
  };
}
