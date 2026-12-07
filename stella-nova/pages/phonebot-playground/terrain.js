// ============================================================================
//  PHONEBOT PLAYGROUND  ·  terrain.js — the floor of the scene as MJCF text
// ----------------------------------------------------------------------------
//  Pure logic: no DOM, no wasm. Three floors. All floor geoms are named
//  floor*, ramp* or rough*, so main.js can set their friction at run time
//  (FLOOR_PREFIXES). Collision bits: floor contype 2, conaffinity 1; the robot
//  geoms have contype 1 and conaffinity 0, so the robot touches only the floor.
//
//    flat   one plane
//    slope  a plane, and a ramp that starts at x = RAMP_X0 and rises at
//           SLOPE_DEG degrees along +x (the robot walks along +x)
//    rough  a plane and a field of small boxes, seeded: same field each time
//
//  GREP MAP
//    export const TERRAINS ........ ids and labels for the UI
//    export function terrainXML ... MJCF geoms for one floor
//    export function rampTopZ ..... height of the ramp top at x (for tests)
//    export function seeded ....... small PRNG (mulberry32)
// ============================================================================
export const TERRAINS = [
  { id: 'flat', label: 'Flat' },
  { id: 'slope', label: 'Slope' },
  { id: 'rough', label: 'Rough' },
];
export const FLOOR_PREFIXES = ['floor', 'ramp', 'rough'];
export const SLOPE_DEG = 6;
export const RAMP_X0 = 0.5;
export const RAMP_LEN = 3;          // half length of the ramp box, metres
const RAMP_T = 0.05;                // half thickness
export const ROUGH_MAX = 0.007;     // tallest bump, metres

export function seeded(seed = 1) {
  let s = seed | 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const f = x => +x.toFixed(5);
const FLOOR = 'contype="2" conaffinity="1"';

// height of the top face of the ramp at world x (centre line)
export function rampTopZ(x) {
  const a = SLOPE_DEG * Math.PI / 180;
  return x <= RAMP_X0 ? 0 : (x - RAMP_X0) * Math.tan(a);
}

export function terrainXML(kind = 'flat', { friction = 0.9, seed = 7 } = {}) {
  const fr = `friction="${f(friction)} 0.02 0.0001"`;
  let out = `<geom name="floor" type="plane" size="30 30 0.1" rgba="0.2 0.23 0.3 1" ${FLOOR} ${fr}/>`;
  if (kind === 'slope') {
    const a = SLOPE_DEG * Math.PI / 180, L = RAMP_LEN, t = RAMP_T;
    const cx = RAMP_X0 + L * Math.cos(a) + t * Math.sin(a), cz = L * Math.sin(a) - t * Math.cos(a);
    out += `\n    <geom name="ramp" type="box" size="${L} 1.2 ${t}" pos="${f(cx)} 0 ${f(cz)}" euler="0 ${f(-a)} 0" rgba="0.3 0.34 0.42 1" ${FLOOR} ${fr}/>`;
  } else if (kind === 'rough') {
    const r = seeded(seed);
    let n = 0;
    for (let ix = 0; ix < 22; ix++) for (let iy = -4; iy < 4; iy++) {
      const h = r() * ROUGH_MAX, x = 0.35 + ix * 0.1 + 0.05, y = iy * 0.1 + 0.05;
      const tx = (r() - 0.5) * 0.04, ty = (r() - 0.5) * 0.04;       // tilt, radians (about +-1 degree)
      const g = 0.5 + 0.5 * r();
      // box top at height h: centre at h - half thickness
      out += `\n    <geom name="rough${n++}" type="box" size="0.05 0.05 0.02" pos="${f(x)} ${f(y)} ${f(h - 0.02)}" euler="${f(tx)} ${f(ty)} 0" rgba="${f(0.22 + 0.1 * g)} ${f(0.25 + 0.1 * g)} ${f(0.33 + 0.1 * g)} 1" ${FLOOR} ${fr}/>`;
    }
  } else if (kind !== 'flat') throw new Error(`terrainXML: unknown floor "${kind}"`);
  return out;
}
