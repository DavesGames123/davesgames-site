// Batch 1 cells. Row format is documented at the top of build.mjs.
const SRC = f => `// source: gallery/${f}.glsl (shader-skills 2e3d0b30, MIT gokayfem)`;

const noiseTerrainMap = ['noise_terrain_map', 'terrain',
  'a top-down relief map: warped hills, ridged mountains and cellular breakup, with an artistic river mask',
  [{ name: 'scale', min: 3, max: 9, default: 5 }, { name: 'river', min: 0.03, max: 0.25, default: 0.10 },
   { name: 'detail', min: 2, max: 6, default: 5 }, { name: 'sun', min: 0, max: 360, default: 149 }],
  `${SRC('noise-terrain-map')}
  let uv = screenUV(fc);
  let scale = kv.x;
  let oct = clamp(i32(round(kv.z * mix(0.7, 1.0, q))), 2, 12);
  let p = uv * scale;
  let field = ntm_fields(p, oct, kv.y);
  let e = 2.0 * scale / res.y;
  let sx = ntm_fields(p + vec2f(e, 0.0), oct, kv.y).x - ntm_fields(p - vec2f(e, 0.0), oct, kv.y).x;
  let sy = ntm_fields(p + vec2f(0.0, e), oct, kv.y).x - ntm_fields(p - vec2f(0.0, e), oct, kv.y).x;
  let slope = vec2f(sx, sy) / (2.0 * e);
  let n = normalize(vec3f(-slope.x, 0.7, -slope.y));
  let hills = smoothstep(0.38, 0.63, field.x);
  let rock = smoothstep(0.58, 0.78, field.x) * smoothstep(0.2, 0.75, length(slope));
  var land = mix(srgbToLinear(vec3f(0.32, 0.42, 0.20)), srgbToLinear(vec3f(0.61, 0.57, 0.35)), hills);
  land = mix(land, srgbToLinear(vec3f(0.57, 0.56, 0.50)), rock);
  let ang = radians(kv.w);
  let sun = normalize(vec3f(cos(ang) * 0.5831, 0.9, sin(ang) * 0.5831));
  let diffuse = max(dot(n, sun), 0.0);
  var col = land * (0.3 + 1.2 * diffuse);
  let bank = 1.0 - smoothstep(0.02, 0.11, abs(field.y - 0.4));
  col = mix(col, srgbToLinear(vec3f(0.64, 0.58, 0.37)), bank * 0.65);
  let water = mix(vec3f(0.01, 0.12, 0.15), vec3f(0.05, 0.31, 0.36), 0.5 + 0.5 * sin(p.y * 7.0 + p.x * 3.0));
  col = mix(col, water, field.y);
  let o = linearToSrgb(tonemapAgX(col * 1.2 * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);`,
  `fn ntm_height(p: vec2f, octaves: i32) -> f32 {
  let count = clamp(octaves, 1, 12);
  let warp = vec2f(fbm2(p * 0.35, count), fbm2(p * 0.35 + vec2f(19.1, -7.3), count));
  let w = p + 0.8 * warp;
  let broad = 0.5 + 0.5 * fbm2(w * 0.45, count);
  let ridges = ridgedFbm2(w * 1.7, count);
  let cells = 1.0 - clamp(voronoi2(w * 2.5, 0.75).x, 0.0, 1.0);
  return clamp(0.45 * broad + 0.45 * ridges + 0.10 * cells, 0.0, 1.0);
}
// vec2f(height, river mask)
fn ntm_fields(p: vec2f, octaves: i32, riverWidth: f32) -> vec2f {
  var h = ntm_height(p, octaves);
  let bend = 0.9 * fbm2(vec2f(p.y * 0.36, 2.7), 4);
  let riverDistance = abs(p.x - bend);
  let river = 1.0 - smoothstep(riverWidth, riverWidth + 0.075, riverDistance);
  h = mix(h, 0.19, river);
  return vec2f(h, river);
}`,
  ['Inigo Quilez: noise derivatives and domain warping', 'Jarzynski and Olano 2020: pcg hashes', 'Troy Sobotka and Benjamin Wrensch (iolite): AgX, both MIT'],
  { cost: 2 }];

const patinatedBrass = ['patinated_brass', 'material',
  'a stamped brass panel: hex-tiled grain, engraved rings and diamonds, green patina collecting in the grooves under a turning light',
  [{ name: 'repeat', min: 0.8, max: 2.5, default: 1.35 }, { name: 'grain', min: 2, max: 9, default: 4.3 },
   { name: 'patina', min: 0, max: 1, default: 0.8 }, { name: 'shuffle', min: 0, max: 1, default: 1 }],
  `${SRC('patinated-brass')}
  let p = screenUV(fc);
  let pixel = 2.0 / res.y;
  let dx = vec2f(pixel, 0.0);
  let dy = vec2f(0.0, pixel);
  let e0 = 0.6 - 0.5 * kv.z;
  // fwidth(groove) replaced by forward differences of the groove field
  let g0 = bp_groove(p, kv.x);
  let width = max(abs(bp_groove(p + dx, kv.x) - g0) + abs(bp_groove(p + dy, kv.x) - g0), 0.0001);
  let recess = 1.0 - smoothstep(0.004, 0.019 + width, g0);
  let grain = bp_sheetGrain(p * kv.y, kv.w);
  let deposit = smoothstep(e0, e0 + 0.52, grain);
  let patina = recess * deposit;
  let h0 = 0.01 * grain - 0.022 * recess;
  // dFdx / dFdy of the height replaced by one-pixel finite differences
  let hx = bp_height(p + dx, kv.x, kv.y, kv.w, e0, width);
  let hy = bp_height(p + dy, kv.x, kv.y, kv.w, e0, width);
  let normal = normalize(vec3f(-(hx - h0), -(hy - h0), pixel));
  let ti = time + 1.2;
  let light = normalize(vec3f(cos(ti * 0.45), sin(ti * 0.45), 1.1));
  let brass = mix(vec3f(0.29, 0.13, 0.035), vec3f(0.58, 0.34, 0.11), grain);
  let base = mix(brass, vec3f(0.025, 0.17, 0.13), patina);
  let spec = pow(max(dot(normal, normalize(light + vec3f(0.0, 0.0, 1.0))), 0.0), 48.0);
  let lit = base * (0.28 + 0.72 * max(dot(normal, light), 0.0)) + brass * spec * (1.0 - patina);
  return vec4f(linearToSrgb(lit * u.exposure), 1.0);`,
  `fn bp_rolledGrain(uv: vec2f) -> f32 {
  let phase = TAU * uv;
  return 0.5 + 0.22 * sin(phase.y + 2.6 * sin(phase.x))
             + 0.18 * sin(3.0 * phase.y + 1.8 * cos(phase.x))
             + 0.10 * cos(phase.x + 5.0 * phase.y);
}
// one hex-tiling tap: x = weighted grain, y = weight
fn bp_tap(vertex: vec3f, p: vec2f) -> vec2f {
  let seed = hash32(vertex.xy);
  let weight = vertex.z * vertex.z;
  let uv = rot2(TAU * seed.x) * p + seed.yz;
  return vec2f(weight * bp_rolledGrain(uv), weight);
}
fn bp_sheetGrain(p: vec2f, shuffle: f32) -> f32 {
  let tiles = triangleTileWeights(p);
  let s = bp_tap(tiles[0], p) + bp_tap(tiles[1], p) + bp_tap(tiles[2], p);
  return mix(bp_rolledGrain(p), s.x / s.y, shuffle);
}
fn bp_groove(p: vec2f, repeat: f32) -> f32 {
  let cell = fract(p * repeat + 0.5) - 0.5;
  let r = length(cell);
  let ring = min(abs(r - 0.33), abs(r - 0.385));
  let diamond = abs(abs(cell.x) + abs(cell.y) - 0.42) * 0.7071;
  return min(ring, diamond);
}
fn bp_height(p: vec2f, repeat: f32, grainScale: f32, shuffle: f32, e0: f32, width: f32) -> f32 {
  let recess = 1.0 - smoothstep(0.004, 0.019 + width, bp_groove(p, repeat));
  return 0.01 * bp_sheetGrain(p * grainScale, shuffle) - 0.022 * recess;
}`,
  ['SamG-Coder (MIT): SmartImposter and KingdomComeGlueMapper informed this scene', 'Morten Mikkelsen: Practical Real-Time Hex-Tiling (2022)', 'Jarzynski and Olano 2020: pcg hashes'],
  {}];


const sdf2dPoster = ['sdf_2d_poster', 'still',
  'a flat-graphic dusk poster: striped sun, layered ridges, palm plants and twinkling stars, all from 2D distance fields',
  [{ name: 'sun size', min: 0.2, max: 0.5, default: 0.36 }, { name: 'ridge height', min: 0.4, max: 1.8, default: 1.0 },
   { name: 'star grid', min: 8, max: 30, default: 18 }, { name: 'leaves', min: 5, max: 13, default: 9 }],
  `${SRC('sdf-2d-poster')}
  let uv = screenUV(fc);
  let px = 2.0 / res.y;
  var col = mixOklab(srgbToLinear(vec3f(0.98, 0.52, 0.36)), srgbToLinear(vec3f(0.13, 0.10, 0.30)), smoothstep(-0.3, 1.0, uv.y));
  // stars
  let cell = floor(uv * kv.z);
  let rnd = hash32(cell);
  let star = (length(uv * kv.z - cell - 0.2 - 0.6 * rnd.xy) - (0.02 + 0.05 * rnd.z * rnd.z)) / kv.z;
  let twinkle = 0.6 + 0.4 * sin(time * (1.0 + 3.0 * rnd.z) + 6.0 * rnd.x);
  col += vec3f(1.0, 0.95, 0.9) * sp_fill(star, px) * smoothstep(0.1, 0.8, uv.y) * twinkle;
  // striped sun, gaps thicken toward its bottom edge
  let sp = uv - vec2f(0.42, 0.18);
  let sun = length(sp) - kv.x;
  let gaps = sp_stripes(sp.y * 14.0 + 0.5, px * 14.0);
  let gapMask = mix(1.0, gaps, 1.0 - smoothstep(-0.3, 0.0, sp.y));
  let sunCol = srgbToLinear(vec3f(1.0, 0.86, 0.55));
  col = mix(col, sunCol * 1.6, sp_fill(sun, px) * gapMask);
  col += sunCol * 0.25 * exp(-6.0 * max(sun, 0.0));
  // ridges, back to front
  let farC = srgbToLinear(vec3f(0.55, 0.30, 0.42));
  let nearC = srgbToLinear(vec3f(0.20, 0.12, 0.26));
  let ro = i32(round(qf(3.0, 5.0)));
  col = mix(col, farC, sp_fill(sp_ridge(uv, -0.1, 0.18 * kv.y, 1.2, 3.0, ro), px));
  col = mix(col, mixOklab(farC, nearC, 0.6), sp_fill(sp_ridge(uv, -0.32, 0.14 * kv.y, 1.8, 11.0, ro), px));
  col = mix(col, nearC, sp_fill(sp_ridge(uv, -0.55, 0.10 * kv.y, 2.6, 23.0, ro), px));
  // foreground plants
  let plants = min(sp_plant((uv - vec2f(-0.95, 0.15)) / 0.9, kv.w) * 0.9,
                   sp_plant((uv - vec2f(1.25, -0.05)) * vec2f(-1.0, 1.0) / 0.7, kv.w) * 0.7);
  col = mix(col, srgbToLinear(vec3f(0.07, 0.05, 0.12)), sp_fill(plants, px));
  // film grain in linear, palette-faithful tonemap, encode, dither
  let gn = hash12(fc + 131.0 * u.frame) * 2.0 - 1.0;
  col = col + 0.04 * sqrt(max(col, vec3f(0.0))) * gn;
  let o = linearToSrgb(tonemapNeutral(col * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);`,
  `fn sp_fill(d: f32, px: f32) -> f32 { return clamp(0.5 - d / px, 0.0, 1.0); }
fn sp_stripes(x: f32, wIn: f32) -> f32 {
  let w = max(wIn, 1e-4);
  let a = x + 0.5 * w;
  let b = x - 0.5 * w;
  let ia = floor(a) * 0.5 + max(fract(a) - 0.5, 0.0);
  let ib = floor(b) * 0.5 + max(fract(b) - 0.5, 0.0);
  return (ia - ib) / w;
}
fn sp_vesica(pin: vec2f, r: f32, d: f32) -> f32 {
  let p = abs(pin);
  let b = sqrt(r * r - d * d);
  if ((p.y - b) * d > p.x * b) { return length(p - vec2f(0.0, b)); }
  return length(p - vec2f(-d, 0.0)) - r;
}
fn sp_segment(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let pa = p - a;
  let ba = b - a;
  let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}
fn sp_bezier(pos: vec2f, A: vec2f, B: vec2f, C: vec2f) -> f32 {
  let a = B - A;
  let b = A - 2.0 * B + C;
  let c = a * 2.0;
  let d = A - pos;
  let bb = dot(b, b);
  if (bb < 1e-10) { return sp_segment(pos, A, C); }
  let kk = 1.0 / bb;
  let kx = kk * dot(a, b);
  let ky = kk * (2.0 * dot(a, a) + dot(d, b)) / 3.0;
  let kz = kk * dot(d, a);
  let pp = ky - kx * kx;
  let q = kx * (2.0 * kx * kx - 3.0 * ky) + kz;
  var h = q * q + 4.0 * pp * pp * pp;
  var res = 0.0;
  if (h >= 0.0) {
    h = sqrt(h);
    let x = (vec2f(h, -h) - q) / 2.0;
    let uv = sign(x) * pow(abs(x), vec2f(1.0 / 3.0));
    let t = clamp(uv.x + uv.y - kx, 0.0, 1.0);
    let e = d + (c + b * t) * t;
    res = dot(e, e);
  } else {
    let z = sqrt(-pp);
    let v = acos(clamp(q / (pp * z * 2.0), -1.0, 1.0)) / 3.0;
    let m = cos(v);
    let n = sin(v) * 1.7320508;
    let t = clamp(vec2f(m + m, -n - m) * z - kx, vec2f(0.0), vec2f(1.0));
    let e0 = d + (c + b * t.x) * t.x;
    let e1 = d + (c + b * t.y) * t.y;
    res = min(dot(e0, e0), dot(e1, e1));
  }
  return sqrt(res);
}
fn sp_polar(p: vec2f, n: f32) -> vec2f {
  if (dot(p, p) < 1e-20) { return p; }
  let sector = TAU / n;
  let id = floor(atan2(p.y, p.x) / sector + 0.5);
  return rot2(-id * sector) * p;
}
fn sp_ridge(uv: vec2f, base: f32, amp: f32, freq: f32, seed: f32, oct: i32) -> f32 {
  let h = base + amp * fbm2(vec2f(uv.x * freq + seed, seed), oct);
  return (uv.y - h) / sqrt(1.0 + 4.0 * amp * amp * freq * freq);
}
fn sp_plant(p: vec2f, leaves: f32) -> f32 {
  let trunk = sp_bezier(p, vec2f(0.0, -1.0), vec2f(0.12, -0.45), vec2f(0.02, 0.0)) - 0.025;
  var q = p - vec2f(0.02, 0.0);
  q = sp_polar(q, floor(leaves));
  q.y += 0.06 * q.x * q.x;
  let leaf = sp_vesica((q - vec2f(0.24, 0.0)).yx, 0.32, 0.27);
  return min(trunk, leaf);
}`,
  ['Inigo Quilez: 2D SDF catalog, filtered stripes, Bezier distance', 'Jarzynski and Olano 2020: pcg hashes', 'Bjorn Ottosson: Oklab', 'Khronos Group: PBR Neutral tonemap', 'polar repetition, after hg_sdf (Mercury)', 'Mercury demogroup: hg_sdf (mercury.sexy/hg_sdf)'],
  { cost: 2 }];


const combJelly = ['comb_jelly', 'still',
  'a transparent sea gooseberry: two visible interfaces, eight beating ciliary rows with a rainbow sheen, trailing tentacles, drifting plankton',
  [{ name: 'beat speed', min: 0.5, max: 5, default: 2.6 }, { name: 'comb plates', min: 16, max: 48, default: 32 },
   { name: 'key light', min: 0.4, max: 2, default: 1 }, { name: 'body scale', min: 0.7, max: 1.3, default: 1 }],
  `${SRC('comb-jelly')}
  let uv = screenUV(fc);
  let px = 2.0 / res.y;
  let radii = vec3f(0.56, 0.77, 0.50) * kv.w;
  let layers = qi(2, 3);
  let qq = rot2(-0.35) * (uv - vec2f(0.03, 0.12 + 0.035 * sin(time * 0.5)));
  var col = cj_water(uv, layers, time);
  // two trailing tentacles with fine lateral branches, behind the body
  for (var i = 0; i < 2; i++) {
    let side = select(1.0, -1.0, i == 0);
    let along = max(-qq.y - 0.24, 0.0);
    let x = side * (0.22 + 0.18 * along) + 0.12 * sin(5.0 * along + time * 0.6 + side) * along;
    let dist = abs(qq.x - x);
    let stem = 1.0 - smoothstep(0.002, 0.003 + px, dist);
    let twig = abs(fract(along * 27.0 + (qq.x - x) * side * 16.0) - 0.5);
    let fringe = (1.0 - smoothstep(0.03, 0.15, twig)) * (1.0 - smoothstep(0.0, 0.07, dist));
    col += vec3f(0.12, 0.34, 0.34) * (stem + 0.42 * fringe) * smoothstep(0.0, 0.07, along);
  }
  var ro = vec3f(qq, 2.0);
  var rd = vec3f(0.0, 0.0, -1.0);
  let r1 = rot2(0.21);
  let roxz = r1 * vec2f(ro.x, ro.z);
  let rdxz = r1 * vec2f(rd.x, rd.z);
  ro = vec3f(roxz.x, ro.y, roxz.y);
  rd = vec3f(rdxz.x, rd.y, rdxz.y);
  let angle = 0.38 + 0.14 * sin(0.4 * time);
  let r2 = rot2(angle);
  let royz = r2 * vec2f(ro.y, ro.z);
  let rdyz = r2 * vec2f(rd.y, rd.z);
  ro = vec3f(ro.x, royz.x, royz.y);
  rd = vec3f(rd.x, rdyz.x, rdyz.y);
  let hit = cj_ellipsoid(ro, rd, radii);
  if (hit.y > 0.0) {
    let front = (ro + rd * hit.x) / radii;
    let back = (ro + rd * hit.y) / radii;
    let n = normalize(front / radii);
    let path = hit.y - hit.x;
    let rim = pow(1.0 - max(dot(n, -rd), 0.0), 2.2);
    let nearRows = cj_surface(front, px, radii, kv.x, kv.y, kv.z, time);
    let farRows = cj_surface(back, px, radii, kv.x, kv.y, kv.z, time);
    let transmission = exp(-path * vec3f(0.16, 0.10, 0.085));
    let refracted = cj_water(uv - 0.014 * n.xy * path, layers, time);
    col = mix(col, refracted, 0.67) * transmission + farRows.rgb * transmission * 0.38 + nearRows.rgb;
    let gut = exp(-55.0 * abs(qq.x - 0.035 * sin(qq.y * 7.0))) * (1.0 - smoothstep(0.12, 0.58, abs(qq.y)));
    col += vec3f(0.23, 0.095, 0.055) * gut + vec3f(0.012, 0.082, 0.081) * path;
    col += vec3f(0.20, 0.57, 0.53) * rim;
  }
  return vec4f(linearToSrgb(tonemapNeutral(col * u.exposure)), 1.0);`,
  `fn cj_water(p: vec2f, layers: i32, time: f32) -> vec3f {
  var water = mix(vec3f(0.002, 0.010, 0.028), vec3f(0.011, 0.086, 0.095), exp(-1.7 * length(p - vec2f(-0.7, 0.65))));
  for (var layer = 0; layer < 3; layer++) {
    if (layer >= layers) { break; }
    let q = p * (8.0 + f32(layer) * 6.0) + vec2f(f32(layer) * 4.3, 0.035 * time);
    let id = floor(q);
    let h = hash32(id);
    let d = length(fract(q) - mix(vec2f(0.1), vec2f(0.9), h.xy));
    water += vec3f(0.10, 0.24, 0.25) * step(0.80, h.z) * exp(-d * d * (180.0 + 200.0 * h.z));
  }
  return water;
}
fn cj_ellipsoid(ro: vec3f, rd: vec3f, radii: vec3f) -> vec2f {
  let v = rd / radii;
  let speed = length(v);
  let t = iSphere(ro / radii, v / speed, vec3f(0.0), 1.0);
  if (t.x == -1.0 && t.y == -1.0) { return vec2f(-1.0); }
  return t / speed;
}
fn cj_surface(unitPos: vec3f, px: f32, radii: vec3f, beatSpeed: f32, plates: f32, keyLight: f32, time: f32) -> vec4f {
  let lat = asin(clamp(unitPos.y, -1.0, 1.0));
  let lon = atan2(unitPos.z, unitPos.x);
  let tracks = lon * 8.0 / TAU + 0.15 * sin(2.0 * lat);
  let crossRow = abs(fract(tracks + 0.5) - 0.5) * max(0.12, cos(lat));
  let row = 1.0 - smoothstep(0.022, 0.055 + px, crossRow);
  let beat = lat * 8.0 - time * beatSpeed + 0.55 * cos(lon);
  let phase = lat * plates / PI + 0.18 * sin(beat);
  var plate = 0.5 + 0.5 * cos(TAU * phase);
  plate = mix(0.5, plate, 1.0 - smoothstep(0.22, 0.5, px * plates / max(0.12, cos(lat))));
  let gate = 1.0 - smoothstep(1.03, 1.38, abs(lat));
  let spectrum = 0.5 + 0.5 * cos(beat + vec3f(0.0, 2.1, 4.2) + 1.3 * sin(lon));
  let n = normalize(unitPos / radii);
  let lamp = 0.16 + 0.84 * max(dot(n, normalize(vec3f(-0.55, 0.65, 0.65))), 0.0);
  let strength = keyLight * gate * row * plate * lamp;
  return vec4f((0.09 + spectrum * spectrum) * strength * 2.5, strength);
}`,
  ['Inigo Quilez: ray intersectors', 'Jarzynski and Olano 2020: pcg hashes', 'Khronos Group: PBR Neutral tonemap', 'Optical properties of the iridescent organ of Beroe cucumis, Phys. Rev. E 73, 041916 (https://doi.org/10.1103/PhysRevE.73.041916)'],
  { cost: 2 }];


const pigmentChamber = ['pigment_chamber', 'still',
  'a warm ceiling panel lights a plaster sphere in a blue and terracotta room, with coloured light bounced off each wall',
  [{ name: 'bounce', min: 0, max: 2.5, default: 1 }, { name: 'panel x', min: -0.6, max: 0.6, default: 0.15 },
   { name: 'sphere radius', min: 0.4, max: 0.75, default: 0.6 }, { name: 'exposure', min: 0.8, max: 3, default: 1.7 }],
  `${SRC('pigment-chamber')}
  let uv = screenUV(fc);
  let ro = vec3f(0.05, 0.08, 2.72);
  let rd = cameraRay(cameraMatrix(ro, vec3f(0.0, -0.12, -0.44), 0.0), uv, 1.55);
  let grid = qi(2, 3);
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
  let left = pc_wallBounce(p, n, -1.0, px, radius, grid);
  let right = pc_wallBounce(p, n, 1.0, px, radius, grid);
  let indirect = left + right;
  base *= 0.97 + 0.035 * gradientNoise3(p * 34.0);
  var col = base * (vec3f(0.027) + direct + kv.x * indirect);
  if (n.y < -0.99 && abs(p.x - px) < 0.25 && abs(p.z + 0.5) < 0.5) { col = vec3f(4.0, 3.4, 2.4); }
  return vec4f(linearToSrgb(tonemapAgX(col * kv.w * u.exposure)), 1.0);`,
  `const PC_ORB: vec3f = vec3f(-0.23, -0.39, -0.29);
fn pc_clearSegment(a: vec3f, b: vec3f, radius: f32) -> bool {
  let delta = b - a;
  let t = clamp(dot(PC_ORB - a, delta) / max(dot(delta, delta), 1e-7), 0.0, 1.0);
  return length(a + t * delta - PC_ORB) > radius - 0.002;
}
fn pc_patchWeight(point: vec3f, normal: vec3f, center: vec3f, patchNormal: vec3f, area: f32) -> f32 {
  let delta = center - point;
  let distance2 = dot(delta, delta);
  let direction = delta * inverseSqrt(max(distance2, 1e-10));
  let coupling = max(dot(normal, direction), 0.0) * max(dot(patchNormal, -direction), 0.0);
  return coupling * max(area, 0.0) / max(PI * distance2 + max(area, 0.0), 1e-10);
}
fn pc_panelLight(p: vec3f, n: vec3f, panelX: f32, radius: f32) -> vec3f {
  var sum = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let source = vec3f(panelX + 0.25 * (f32(i % 2) - 0.5), 1.29, -0.50 + 0.5 * (f32(i / 2) - 0.5));
    if (pc_clearSegment(p + 0.003 * n, source, radius)) {
      sum += vec3f(11.0, 8.8, 6.7) * pc_patchWeight(p, n, source, vec3f(0.0, -1.0, 0.0), 0.125);
    }
  }
  return sum;
}
fn pc_wallPigment(side: f32) -> vec3f {
  return select(vec3f(0.035, 0.40, 0.62), vec3f(0.82, 0.135, 0.044), side < 0.0);
}
fn pc_wallBounce(p: vec3f, n: vec3f, side: f32, panelX: f32, radius: f32, grid: i32) -> vec3f {
  var sum = vec3f(0.0);
  let inward = vec3f(-side, 0.0, 0.0);
  let g = f32(grid);
  for (var j = 0; j < 3; j++) {
    if (j >= grid) { break; }
    for (var i = 0; i < 3; i++) {
      if (i >= grid) { break; }
      let sp = vec3f(side * 1.4, -1.0 + (f32(i) + 0.5) * 2.3 / g, -1.6 + (f32(j) + 0.5) * 3.1 / g);
      if (pc_clearSegment(p + 0.003 * n, sp, radius)) {
        sum += pc_panelLight(sp, inward, panelX, radius) * pc_patchWeight(p, n, sp, inward, 2.3 * 3.1 / (g * g));
      }
    }
  }
  return pc_wallPigment(side) * sum;
}`,
  ['Inigo Quilez: ray intersectors', 'Troy Sobotka and Benjamin Wrensch (iolite): AgX, both MIT', 'Jarzynski and Olano 2020: pcg hashes', 'Goral, Torrance, Greenberg and Battaile: Modeling the Interaction of Light Between Diffuse Surfaces (https://doi.org/10.1145/800031.808601)'],
  { cost: 2 }];


const streamlinePress = ['streamline_press', 'abstract',
  'a two-ink relief print of potential flow around a circular cylinder: streamline hatching, contour lines and a vermilion tracer ribbon',
  [{ name: 'cylinder radius', min: 0.25, max: 0.5, default: 0.37 }, { name: 'contours', min: 12, max: 44, default: 28 },
   { name: 'tracer speed', min: 0, max: 4, default: 1.9 }, { name: 'streak length', min: 0.04, max: 0.16, default: 0.095 }],
  `${SRC('streamline-press')}
  let radius = kv.x;
  let center = vec2f(-0.37, 0.06);
  let p = rot2(-0.095) * (screenUV(fc) - center);
  let px = 2.0 / res.y;
  let r2 = max(dot(p, p), radius * radius);
  let psi = p.y * (1.0 - radius * radius / r2);
  let potential = p.x * (1.0 + radius * radius / r2);
  let v = st_flow(p, radius);
  let paper = vec3f(0.87, 0.77, 0.54);
  let ink = vec3f(0.018, 0.092, 0.11);
  let vermilion = vec3f(0.67, 0.105, 0.045);
  var col = paper;
  let distanceToBody = length(p) - radius;
  if (distanceToBody > -px) {
    let lines = st_streaks(p, px, radius, kv.w, qi(8, 16));
    let grain = smoothstep(0.42, 0.61, lines);
    let contour = st_stripes(kv.y * psi, kv.y * px * max(length(v), 0.01));
    let tracer = 0.5 + 0.5 * cos(9.0 * potential - kv.z * time + 4.0 * psi);
    let ribbon = 1.0 - smoothstep(0.018, 0.050, abs(psi - 0.065));
    col = mix(paper, ink, clamp(0.80 * grain + 0.13 * contour, 0.0, 1.0));
    col = mix(col, vermilion, ribbon * (0.50 + 0.40 * tracer));
  }
  let interior = 1.0 - smoothstep(-px, px, distanceToBody);
  let lacquer = mix(ink, vermilion, 0.76 + 0.19 * p.y / radius);
  col = mix(col, lacquer, interior);
  col *= 0.96 + 0.07 * hash12(fc);
  return vec4f(linearToSrgb(col * u.exposure), 1.0);`,
  `fn st_flow(p: vec2f, radius: f32) -> vec2f {
  let r2 = max(dot(p, p), radius * radius);
  let scale = radius * radius / (r2 * r2);
  return vec2f(1.0, 0.0) - scale * vec2f(p.x * p.x - p.y * p.y, 2.0 * p.x * p.y);
}
fn st_direction(p: vec2f, radius: f32) -> vec2f {
  let v = st_flow(p, radius);
  return v / max(length(v), 0.0001);
}
fn st_valueNoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let w = quintic2(f);
  let a = hash12(i);
  let b = hash12(i + vec2f(1.0, 0.0));
  let c = hash12(i + vec2f(0.0, 1.0));
  let d = hash12(i + vec2f(1.0, 1.0));
  return a + (b - a) * w.x + (c - a) * w.y + (a - b - c + d) * w.x * w.y;
}
fn st_stripes(x: f32, wIn: f32) -> f32 {
  let w = max(wIn, 1e-4);
  let a = x + 0.5 * w;
  let b = x - 0.5 * w;
  let ia = floor(a) * 0.5 + max(fract(a) - 0.5, 0.0);
  let ib = floor(b) * 0.5 + max(fract(b) - 0.5, 0.0);
  return (ia - ib) / w;
}
fn st_streaks(p: vec2f, px: f32, radius: f32, len: f32, taps: i32) -> f32 {
  let h = len / f32(taps);
  let freq = min(170.0, 0.45 / px);
  var total = st_valueNoise(p * freq);
  var weights = 1.0;
  for (var signIndex = 0; signIndex < 2; signIndex++) {
    var s = p;
    let stepSize = select(-h, h, signIndex == 0);
    for (var j = 1; j <= 16; j++) {
      if (j > taps) { break; }
      let mid = s + 0.5 * stepSize * st_direction(s, radius);
      s += stepSize * st_direction(mid, radius);
      if (dot(s, s) < radius * radius) { break; }
      let w = 0.5 + 0.5 * cos(PI * f32(j) / f32(taps + 1));
      total += w * st_valueNoise(s * freq);
      weights += w;
    }
  }
  return total / weights;
}`,
  ['Inigo Quilez: filtered stripes, value noise derivatives', 'Jarzynski and Olano 2020: pcg hashes', 'Cabral and Leedom: line integral convolution (https://www.osti.gov/servlets/purl/10185520-hIb0EP/)', 'MIT Fluids Modules, cylinder potential flow, lecture 10 (https://web.mit.edu/fluids-modules/www/potential_flows/Lectures/lec10/lecture10.pdf)'],
  { cost: 1 }];


const woodlandEdge = ['woodland_edge', 'terrain',
  'a plan view of open meadow, oak groves and alder along a winding stream, with ferns, shrubs and flowers placed by cell and crown shade',
  [{ name: 'zoom', min: 5, max: 12, default: 8 }, { name: 'tree density', min: 0.4, max: 1.6, default: 1 },
   { name: 'bank width', min: 0.7, max: 2.6, default: 1.5 }, { name: 'flow speed', min: 0, max: 3, default: 1 }],
  `${SRC('woodland-edge')}
  let px = kv.x / res.y;
  let p = (fc - 0.5 * res) * px;
  let id = floor(p * 3.0);
  let seed = hash32(id);
  let root = (id + 0.28 + 0.44 * seed.xy) / 3.0;
  let bank = kv.z;
  let st = wl_stand(p, root, px, bank, kv.y, qi(2, 3));
  let cover = st.rootCover;
  let shade = st.shade;
  let wet = wl_damp(root, bank);
  let edge = 4.0 * cover * (1.0 - cover);
  let fern = cover * wet;
  let shrub = edge * (1.0 - 0.5 * wet);
  let flowers = (1.0 - cover) * (1.0 - wet);
  let grain = st_valueNoise(p * 3.0) + 0.45 * st_valueNoise(p * 13.0);
  var ground = mix(vec3f(0.34, 0.32, 0.115), vec3f(0.13, 0.21, 0.086), wl_damp(p, bank));
  ground = mix(ground, vec3f(0.13, 0.085, 0.042), shade * 0.85) * (0.67 + 0.46 * grain);
  let blade = rot2(seed.y * TAU) * (p - root);
  let fernShape = min(length(blade * vec2f(0.7, 2.0)), length(blade * vec2f(2.0, 0.7)));
  var understory = vec3f(0.0);
  var plant = 0.0;
  if (wl_bank(root) > 0.34) {
    if (seed.z < fern) {
      plant = 1.0 - smoothstep(0.040 - px, 0.040 + px, fernShape);
      understory = vec3f(0.18, 0.36, 0.09);
    } else if (seed.z < fern + shrub) {
      plant = 1.0 - smoothstep(0.072 - px, 0.072 + px, length(blade));
      understory = vec3f(0.085, 0.17, 0.047);
    } else if (seed.z > 1.0 - 0.36 * flowers) {
      plant = 1.0 - smoothstep(0.028 - px, 0.028 + px, length(blade));
      understory = vec3f(0.82, 0.66, 0.26);
    }
  }
  let water = 1.0 - smoothstep(0.23, 0.31, wl_bank(p));
  let stream = vec3f(0.043, 0.19, 0.20) * (0.8 + 0.3 * st_valueNoise(vec2f(p.x * 19.0, p.y * 3.0 - time * kv.w)));
  var col = mix(mix(ground, understory, plant), stream, water);
  col = mix(col * (1.0 - 0.35 * shade), st.crown, st.alpha);
  return vec4f(linearToSrgb(col * u.exposure), 1.0);`,
  `struct WlStand { rootCover: f32, shade: f32, alpha: f32, crown: vec3f }
fn wl_bank(p: vec2f) -> f32 {
  let centre = 1.1 * sin(0.52 * p.y) + 0.32 * sin(1.47 * p.y + 0.5);
  return abs(p.x - centre);
}
fn wl_damp(p: vec2f, bankWidth: f32) -> f32 {
  return 1.0 - smoothstep(0.32, 0.32 + bankWidth, wl_bank(p));
}
fn st_valueNoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let w = quintic2(f);
  let a = hash12(i);
  let b = hash12(i + vec2f(1.0, 0.0));
  let c = hash12(i + vec2f(0.0, 1.0));
  let d = hash12(i + vec2f(1.0, 1.0));
  return a + (b - a) * w.x + (c - a) * w.y + (a - b - c + d) * w.x * w.y;
}
fn wl_stand(p: vec2f, root: vec2f, px: f32, bankWidth: f32, density: f32, crowns: i32) -> WlStand {
  let cell = floor(p * 0.5);
  var rootCover = 0.0;
  var shade = 0.0;
  var crownColor = vec3f(0.0);
  var crownAlpha = 0.0;
  var top = -1.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let id = cell + vec2f(f32(x), f32(y));
      let seed = hash32(id);
      let founder = 2.0 * (id + 0.2 + 0.6 * seed.xy);
      let wet = wl_damp(founder, bankWidth);
      let alder = step(seed.z, wet);
      let suitability = max(wet, smoothstep(0.25, 0.75, st_valueNoise(founder * 0.26)));
      if (hash12(id + 91.0) > suitability * density) { continue; }
      for (var j = 0; j < 3; j++) {
        if (j >= crowns) { break; }
        let r = hash33(vec3f(id, f32(j)));
        var centre = founder;
        var radius = mix(0.44, 0.76, r.z);
        if (j > 0) {
          let angle = TAU * r.x;
          centre += mix(0.40, 0.94, r.y) * vec2f(cos(angle), sin(angle));
          radius *= 0.64;
        }
        if (wl_bank(centre) < 0.34 || distance(centre, vec2f(-2.5, 0.0)) < 0.7) { continue; }
        let qv = (p - centre) / radius;
        let d = length(qv);
        rootCover = max(rootCover, 1.0 - smoothstep(0.70, 1.42, distance(root, centre) / radius));
        shade = max(shade, 1.0 - smoothstep(0.77, 1.12, length(qv - vec2f(0.27, -0.24))));
        if (d > 1.18) { continue; }
        let lobes = st_valueNoise(3.5 * qv + 16.0 * r.xy);
        let edge = d - (0.82 + 0.32 * lobes);
        let alpha = 1.0 - smoothstep(-px / radius, px / radius, edge);
        crownAlpha = max(crownAlpha, alpha);
        let height = radius * (1.25 - d * d + 0.24 * lobes);
        if (alpha > 0.0 && height > top) {
          top = height;
          let twigs = st_valueNoise(qv * 8.0 + 24.0 * r.yz);
          let leaves = mix(vec3f(0.16, 0.25, 0.061), vec3f(0.072, 0.22, 0.13), alder);
          let light = clamp(0.68 + dot(qv, vec2f(-0.34, 0.36)), 0.23, 1.0);
          crownColor = leaves * light * (0.40 + lobes + 0.42 * twigs) * (0.84 + 0.3 * r.z);
        }
      }
    }
  }
  return WlStand(rootCover, shade, crownAlpha, crownColor);
}`,
  ['SamG-Coder (MIT): SmartImposter and KingdomComeGlueMapper informed this scene', 'Morten Mikkelsen: Practical Real-Time Hex-Tiling (2022)', 'Inigo Quilez: value noise derivatives', 'Jarzynski and Olano 2020: pcg hashes'],
  { cost: 2 }];


const tideObservatory = ['tide_observatory', 'sky',
  'a coastal lighthouse under a drifting weather front: a lunar terminator, a layered night sky and a tide that rises and falls',
  [{ name: 'hour', min: 17, max: 23.5, default: 19.7 }, { name: 'overcast', min: 0, max: 1, default: 0.32 },
   { name: 'moon phase', min: 0, max: 1, default: 0.18 }, { name: 'tide level', min: -0.82, max: -0.55, default: -0.70 }],
  `${SRC('tide-observatory')}
  let p = screenUV(fc);
  let px = 2.0 / res.y;
  let oct = qi(3, 5);
  let angle = TAU * (kv.x - 6.0) / 24.0;
  let elevation = sin(angle);
  let daylight = smoothstep(-0.24, 0.16, elevation);
  let dusk = exp(-8.0 * abs(elevation + 0.10));
  let sky = mix(vec3f(0.007, 0.012, 0.045), vec3f(0.09, 0.37, 0.65), daylight);
  let horizon = mix(vec3f(0.055, 0.09, 0.15), vec3f(0.63, 0.79, 0.84), daylight) + dusk * vec3f(1.05, 0.31, 0.095);
  var col = mix(horizon, sky, smoothstep(-0.35, 1.05, p.y));
  let sun = vec2f(-0.65 * cos(angle), -0.22 + 1.23 * elevation);
  col += vec3f(1.7, 1.05, 0.53) * (exp(-9.0 * length(p - sun)) * 0.8 + 1.0 - smoothstep(0.061, 0.061 + px, length(p - sun)));
  let star = p * 85.0;
  let h = hash32(floor(star));
  let sd = fract(star) - h.xy;
  let galaxy = exp(-7.0 * abs(p.y - 0.33 * p.x - 0.46)) * smoothstep(-0.3, 0.6, fbm2(p * 5.0, oct));
  col += (1.0 - daylight) * (galaxy * vec3f(0.16, 0.092, 0.15) + step(0.955, h.z) * exp(-39.0 * dot(sd, sd)) * 0.9);
  let moon = (p - vec2f(-0.62, 0.44)) / 0.13;
  let disk = 1.0 - smoothstep(1.0 - px / 0.13, 1.0 + px / 0.13, length(moon));
  let phase = TAU * kv.z;
  let lunar = td_lunar(moon, vec3f(sin(phase), 0.0, -cos(phase)));
  col = mix(col, mix(sky, vec3f(0.95, 0.93, 0.79), lunar) * (0.94 + 0.06 * gradientNoise2(moon * 15.0)), disk * (1.0 - 0.8 * daylight));
  let cloudUV = vec2f(1.35 * p.x + 0.028 * time, 4.2 * p.y);
  let density = fbm2(cloudUV, oct + 1);
  let cloud = smoothstep(0.40 - 0.82 * kv.y, 0.70 - 0.82 * kv.y, density);
  col = mix(col, mix(vec3f(0.029, 0.047, 0.10), vec3f(0.74, 0.78, 0.80), daylight) + dusk * vec3f(0.38, 0.12, 0.08), cloud * 0.88);
  let land = td_land(p.x);
  let shore = 1.0 - smoothstep(land - px, land + px, p.y);
  col = mix(col, vec3f(0.019, 0.038, 0.046) * (0.6 + daylight), shore);
  let ground = td_land(0.62);
  let qv = p - vec2f(0.62, ground);
  let tower = max(abs(qv.x) - (0.058 - 0.026 * clamp(qv.y / 0.33, 0.0, 1.0)), abs(qv.y - 0.15) - 0.18);
  let lantern = max(abs(qv.x) - 0.047, abs(qv.y - 0.35) - 0.03);
  let roof = max(abs(qv.x) * 0.8 + qv.y - 0.423, 0.378 - qv.y);
  col = mix(col, vec3f(0.064, 0.065, 0.066), 1.0 - smoothstep(-px, px, min(tower, roof)));
  col = mix(col, vec3f(2.8, 1.2, 0.34), 1.0 - smoothstep(-px, px, lantern));
  col += vec3f(0.8, 0.24, 0.055) * exp(-23.0 * length(qv - vec2f(0.0, 0.35))) * (1.0 - daylight);
  let tide = kv.w + 0.025 * sin(time * 0.3);
  if (p.y < tide) {
    let wave = sin(72.0 * p.y + 5.0 * sin(3.0 * p.x + time) + 0.6 * time);
    col = mix(vec3f(0.012, 0.036, 0.058), horizon, 0.07 + 0.045 * wave);
    col += vec3f(0.58, 0.24, 0.09) * exp(-7.0 * abs(p.x - 0.62 + 0.045 * wave)) * pow(0.5 + 0.5 * wave, 6.0);
  }
  return vec4f(linearToSrgb(tonemapNeutral(col * u.exposure)), 1.0);`,
  `fn td_lunar(xy: vec2f, lightDirection: vec3f) -> f32 {
  let r2 = dot(xy, xy);
  if (r2 > 1.0) { return 0.0; }
  let normal = vec3f(xy, sqrt(max(1.0 - r2, 0.0)));
  return max(dot(normal, lightDirection), 0.0);
}
fn td_land(x: f32) -> f32 {
  return -0.44 + 0.14 * sin(2.1 * x + 0.7) + 0.06 * sin(7.2 * x) + 0.035 * fbm2(vec2f(x * 7.0, 2.4), 4);
}`,
  ['Jarzynski and Olano 2020: pcg hashes', 'Khronos Group: PBR Neutral tonemap'],
  { cost: 2 }];

export default [noiseTerrainMap, patinatedBrass, sdf2dPoster, combJelly, pigmentChamber, streamlinePress, woodlandEdge, tideObservatory];
