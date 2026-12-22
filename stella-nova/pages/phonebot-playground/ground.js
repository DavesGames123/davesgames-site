// ============================================================================
//  PHONEBOT PLAYGROUND  ·  ground.js — the floor geoms as data, and their height
// ----------------------------------------------------------------------------
//  Pure logic: no DOM, no three. It reads the compiled floor geoms of the
//  physics model, so the drawn floor (scenery.js) and the physics floor are the
//  same shapes. World axes are MuJoCo axes (z up), metres.
//
//  GREP MAP
//    export function floorBoxes .... [{ name, plane, pos, mat, size }] from R
//    export function topZ .......... highest floor surface at (x, y)
// ============================================================================
export function floorBoxes(R) {
  const { m, d, S } = R;
  return R.floors.map(g => ({
    name: S.geomNames[g] || '', plane: m.geom_type[g] === 0,
    pos: Array.from(d.geom_xpos.subarray(3 * g, 3 * g + 3)),
    mat: Array.from(d.geom_xmat.subarray(9 * g, 9 * g + 9)),
    size: Array.from(m.geom_size.subarray(3 * g, 3 * g + 3)),
  }));
}

// No allocation: main loop code calls this each frame.
export function topZ(boxes, x, y) {
  let z = 0;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.plane) continue;
    const M = b.mat, p = b.pos, s = b.size, nx = M[2], ny = M[5], nz = M[8];
    const cx = p[0] + nx * s[2], cy = p[1] + ny * s[2], cz = p[2] + nz * s[2];   // centre of the top face
    const dx = x - cx, dy = y - cy, dz = -(nx * dx + ny * dy) / nz;
    const u = M[0] * dx + M[3] * dy + M[6] * dz, v = M[1] * dx + M[4] * dy + M[7] * dz;
    if (Math.abs(u) <= s[0] && Math.abs(v) <= s[1] && cz + dz > z) z = cz + dz;
  }
  return z;
}
