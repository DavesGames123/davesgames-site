// ============================================================================
//  Proxima-1 page  ·  exports.js — our toy scene written as MJCF and URDF text
// ----------------------------------------------------------------------------
//  The 2D scene (x right, y up) is extruded along MuJoCo's y axis by each
//  item's depth, so a 2D point (x, y) becomes (x, 0, y). Mass is the item's
//  mass; each convex piece gets a share by area. The out-of-plane inertia is
//  exact for the 2D shape; the other two come from the bounding box. This is
//  our own writer of two public formats, not SpAItial's exporter.
//
//  grep -n: "export function toMjcf"  "export function toUrdf"  "export function summary"
// ============================================================================
import { polyArea } from './physics2d.js';

const f = (x, d = 4) => (Math.abs(x) < 5e-5 ? 0 : +x.toFixed(d)).toString();
const live = items => items.filter(it => it.role !== 'excluded');
const slug = s => s.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
const origin = b => [b.x, b.y];
const bbox = b => { const p = b.local.flat(); const xs = p.map(q => q[0]), ys = p.map(q => q[1]); return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; };
export function pieceMasses(b) { const a = b.local.map(polyArea), t = a.reduce((s, v) => s + v, 0); return a.map(v => b.m * v / t); }

export function toMjcf(items) {
  const L = ['<mujoco model="toy_room">', '  <asset>'];
  for (const it of live(items)) it.body.local.forEach((poly, k) => {
    const d = it.body.depth / 2;
    L.push(`    <mesh name="${slug(it.id)}_${k}" vertex="${poly.flatMap(p => [[p[0], -d, p[1]], [p[0], d, p[1]]]).flat().map(v => f(v)).join(' ')}"/>`);
  });
  L.push('  </asset>', '  <worldbody>', '    <geom name="floor" type="plane" size="10 10 0.1"/>');
  for (const it of live(items)) {
    const b = it.body, [x, y] = origin(b), mv = it.role === 'movable', ms = pieceMasses(b);
    L.push(`    <body name="${slug(it.id)}" pos="${f(x)} 0 ${f(y)}" euler="0 ${f(-b.a * 180 / Math.PI, 2)} 0">`);
    if (mv) L.push('      <freejoint/>');
    b.local.forEach((_, k) => L.push(`      <geom type="mesh" mesh="${slug(it.id)}_${k}"${mv ? ` mass="${f(ms[k], 4)}"` : ''} friction="${f(b.mu, 2)} 0.005 0.0001"/>`));
    L.push('    </body>');
  }
  L.push('  </worldbody>', '</mujoco>');
  return L.join('\n');
}

export function toUrdf(items) {
  const L = ['<robot name="toy_room">'];
  for (const it of live(items)) {
    const b = it.body, [bx, bz] = bbox(b), d = b.depth, m = b.m;
    L.push(`  <link name="${slug(it.id)}">`);
    if (it.role === 'movable') {
      L.push('    <inertial>', '      <origin xyz="0 0 0"/>', `      <mass value="${f(m, 4)}"/>`,
        `      <inertia ixx="${f(m * (d * d + bz * bz) / 12, 5)}" ixy="0" ixz="0" iyy="${f(b.I, 5)}" iyz="0" izz="${f(m * (bx * bx + d * d) / 12, 5)}"/>`, '    </inertial>');
    }
    b.local.forEach((_, k) => L.push(`    <collision><geometry><mesh filename="${slug(it.id)}_collision_${k}.obj"/></geometry></collision>`));
    L.push('  </link>');
  }
  L.push('  <!-- layout, metres: ' + live(items).map(it => `${slug(it.id)} at (${f(it.body.x, 3)}, ${f(it.body.y, 3)})`).join('; ') + ' -->', '</robot>');
  return L.join('\n');
}

export function summary(items) {
  const mv = items.filter(i => i.role === 'movable');
  return { bodies: live(items).length, movable: mv.length, colliders: live(items).reduce((s, i) => s + i.body.local.length, 0), mass: mv.reduce((s, i) => s + i.body.m, 0) };
}
