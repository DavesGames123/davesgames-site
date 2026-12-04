// Progressive cells: the cell keeps state between frames. page.js runs the extra
// gather passes (rr_gather) into a small ping-pong texture; the cell function below
// only displays it. Row format is documented at the top of build.mjs.
const SRC = f => `// source: gallery/${f}.glsl (shader-skills 2e3d0b30, MIT gokayfem)
  // the gather pass rr_gather is gallery/room-radiosity/buffer-a.glsl`;

const roomRadiosity = ['room_radiosity', 'still',
  'the same blue and terracotta room as the pigment chamber, lit by a progressive gather: 80 wall patches pass their light to each other over successive frames until the colour bleeding settles',
  [{ name: 'bounce', min: 0, max: 2.5, default: 1 }, { name: 'panel x', min: -0.6, max: 0.6, default: 0.15 },
   { name: 'sphere radius', min: 0.4, max: 0.75, default: 0.6 }, { name: 'exposure', min: 0.8, max: 3, default: 1.7 }],
  `${SRC('room-radiosity/image')}
  let uv = screenUV(fc);
  let ro = vec3f(0.05, 0.08, 2.72);
  let rd = cameraRay(cameraMatrix(ro, vec3f(0.0, -0.12, -0.44), 0.0), uv, 1.55);
  let radius = kv.z;
  let px = kv.y;
  var t = (-1.6 - ro.z) / rd.z;
  var n = vec3f(0.0, 0.0, 1.0);
  var base = vec3f(0.73, 0.70, 0.64);
  if (abs(rd.x) > 1e-6) {
    let side = sign(rd.x);
    let wall = (side * 1.4 - ro.x) / rd.x;
    if (wall < t) { t = wall; n = vec3f(-side, 0.0, 0.0); base = pc_wallPigment(side); }
  }
  if (abs(rd.y) > 1e-6) {
    let plane = select(1.3, -1.0, rd.y < 0.0);
    let wall = (plane - ro.y) / rd.y;
    if (wall < t) { t = wall; n = vec3f(0.0, -sign(rd.y), 0.0); base = vec3f(0.72); }
  }
  let sph = iSphere(ro, rd, PC_ORB, radius);
  if (sph.x > 0.0 && sph.x < t) {
    t = sph.x;
    n = normalize(ro + t * rd - PC_ORB);
    base = vec3f(0.84, 0.81, 0.73);
  }
  let p = ro + t * rd;
  let direct = pc_panelLight(p, n, px, radius);
  let indirect = rr_gatherRoom(p, n, radius);
  base *= 0.97 + 0.035 * gradientNoise3(p * 34.0);
  var col = base * (vec3f(0.027) + direct + kv.x * indirect);
  if (n.y < -0.99 && abs(p.x - px) < 0.25 && abs(p.z + 0.5) < 0.5) { col = vec3f(4.0, 3.4, 2.4); }
  return vec4f(linearToSrgb(tonemapAgX(col * kv.w * u.exposure)), 1.0);`,
  // pc_* helpers (clearSegment, patchWeight, panelLight, wallPigment, PC_ORB) come from the pigment_chamber cell.
  `// the patch radiosity texture: 20 x 4 texels, written by rr_gather, read by both entry points (group 1)
@group(1) @binding(0) var rrPatch: texture_2d<f32>;
struct RRPatch { p: vec3f, n: vec3f, albedo: vec3f, area: f32 }
// five inward-facing room surfaces, 4 x 4 diffuse patches per surface
fn rr_roomPatch(index: vec2i) -> RRPatch {
  var o: RRPatch;
  let face = index.x / 4;
  let uv = (vec2f(f32(index.x % 4), f32(index.y)) + 0.5) / 4.0;
  let v = vec3f(mix(-1.4, 1.4, uv.x), mix(-1.0, 1.3, uv.y), mix(-1.6, 1.5, uv.x));
  if (face < 2) {
    let side = select(1.0, -1.0, face == 0);
    o.p = vec3f(1.4 * side, v.y, v.z); o.n = vec3f(-side, 0.0, 0.0);
    o.albedo = pc_wallPigment(side); o.area = 2.3 * 3.1 / 16.0;
  } else if (face < 4) {
    let side = select(1.0, -1.0, face == 2);
    o.p = vec3f(v.x, select(1.3, -1.0, side < 0.0), mix(-1.6, 1.5, uv.y)); o.n = vec3f(0.0, -side, 0.0);
    o.albedo = vec3f(0.72); o.area = 2.8 * 3.1 / 16.0;
  } else {
    o.p = vec3f(v.x, v.y, -1.6); o.n = vec3f(0.0, 0.0, 1.0);
    o.albedo = vec3f(0.73, 0.70, 0.64); o.area = 2.8 * 2.3 / 16.0;
  }
  return o;
}
fn rr_gatherRoom(p: vec3f, n: vec3f, radius: f32) -> vec3f {
  var incoming = vec3f(0.0);
  var totalWeight = 0.0;
  for (var y = 0; y < 4; y++) {
    for (var x = 0; x < 20; x++) {
      let id = vec2i(x, y);
      let c = rr_roomPatch(id);
      let weight = pc_patchWeight(p, n, c.p, c.n, c.area);
      if (weight > 0.0 && pc_clearSegment(p + 0.003 * n, c.p, radius)) {
        incoming += weight * textureLoad(rrPatch, id, 0).rgb;
        totalWeight += weight;
      }
    }
  }
  return incoming / max(1.0, totalWeight);
}
// one Jacobi radiosity iteration per pass, u.frame = 0 restarts from the emitter. Knob 1 is the panel x, knob 2 the sphere radius.
@fragment fn rr_gather(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let id = vec2i(fp.xy);
  let panelX = mix(-0.6, 0.6, u.k.y);
  let radius = mix(0.4, 0.75, u.k.z);
  let c = rr_roomPatch(id);
  var incoming = pc_panelLight(c.p, c.n, panelX, radius);
  if (u.frame > 0.5) { incoming += rr_gatherRoom(c.p, c.n, radius); }
  return vec4f(c.albedo * incoming, 1.0);
}`,
  ['Inigo Quilez: ray intersectors', 'Troy Sobotka and Benjamin Wrensch (iolite): AgX, both MIT', 'Jarzynski and Olano 2020: pcg hashes', 'Goral, Torrance, Greenberg and Battaile: Modeling the Interaction of Light Between Diffuse Surfaces (https://doi.org/10.1145/800031.808601)'],
  { cost: 2, static: false }];

export default [roomRadiosity];
