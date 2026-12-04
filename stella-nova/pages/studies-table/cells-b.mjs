// Batch 2 cells (b). Row format is documented at the top of build.mjs.
const SRC = f => `// source: gallery/${f}.glsl (shader-skills 2e3d0b30, MIT gokayfem)`;

// shared helper text (identical text under one name is emitted once by build.mjs)
const SH_VORB = `fn ps_dot2(v: vec2f) -> f32 { return dot(v, v); }
// exact distance to Voronoi borders: x = border distance, yz = vector to the nearest feature point
fn ps_voronoiBorder(p: vec2f, jitter: f32) -> vec3f {
  let ip = floor(p);
  let fp = fract(p);
  var mg = vec2f(0.0);
  var mr = vec2f(0.0);
  var md = 8.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let g = vec2f(f32(i), f32(j));
      let r = g + jitter * hash22(ip + g) - fp;
      let d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
  }
  md = 8.0;
  for (var j = -2; j <= 2; j++) {
    for (var i = -2; i <= 2; i++) {
      let g = mg + vec2f(f32(i), f32(j));
      let r = g + jitter * hash22(ip + g) - fp;
      if (ps_dot2(mr - r) > 1e-5) {
        md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
      }
    }
  }
  return vec3f(md, mr);
}`;

const SH_BEZ = `fn kp_segment(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let pa = p - a;
  let ba = b - a;
  let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}
fn kp_bezier(pos: vec2f, A: vec2f, B: vec2f, C: vec2f) -> f32 {
  let a = B - A;
  let b = A - 2.0 * B + C;
  let c = a * 2.0;
  let d = A - pos;
  let bb = dot(b, b);
  if (bb < 1e-10) { return kp_segment(pos, A, C); }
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
    let v = d + (c + b * t) * t;
    res = dot(v, v);
  } else {
    let z = sqrt(-pp);
    let v = acos(clamp(q / (pp * z * 2.0), -1.0, 1.0)) / 3.0;
    let m = cos(v);
    let n = sin(v) * 1.7320508;
    let t = clamp(vec2f(m + m, -n - m) * z - kx, vec2f(0.0), vec2f(1.0));
    let v0 = d + (c + b * t.x) * t.x;
    let v1 = d + (c + b * t.y) * t.y;
    res = min(dot(v0, v0), dot(v1, v1));
  }
  return sqrt(res);
}`;

const SH_BEND = `fn kp_bend(heightFraction: f32, amplitude: f32, phase: f32) -> f32 {
  let h = clamp(heightFraction, 0.0, 1.0);
  return amplitude * h * h * (0.72 * sin(phase - 2.4 * h) + 0.28 * sin(1.7 * phase + 3.1 * h));
}`;

const patternSwatches = ['pattern_swatches', 'material',
  'a board of six texture-free swatches: warped marble, cracked earth, bevelled hex tiles, Truchet weave, soft organic cells and a filtered checker floor',
  [{ name: 'warp', min: 1, max: 5, default: 3 }, { name: 'crack', min: 0.01, max: 0.08, default: 0.03 },
   { name: 'density', min: 3, max: 8, default: 5 }, { name: 'softness', min: 6, max: 24, default: 12 }],
  `${SRC('pattern-swatches')}
  let uv = fc / res.y;
  let px = 1.0 / res.y;
  let aspect = res.x / res.y;
  let tileSize = vec2f(aspect, 1.0) / vec2f(3.0, 2.0);
  let id = floor(uv / tileSize);
  let local = (uv - id * tileSize) / tileSize.y;
  let tsz = vec2f(tileSize.x / tileSize.y, 1.0);
  let p = local - 0.5 * tsz;
  let k = id.x + 3.0 * (1.0 - id.y);
  let lpx = px / tileSize.y;
  var col = vec3f(0.0);
  if (k < 0.5) { col = ps_marble(p + 0.05 * time, kv.x, qi(3, 5)); }
  else if (k < 1.5) { col = ps_crackedEarth(p, lpx, kv.y); }
  else if (k < 2.5) { col = ps_hexTiles(p, lpx, kv.z); }
  else if (k < 3.5) { col = ps_truchet(p, lpx, kv.z); }
  else if (k < 4.5) { col = ps_organicCells(p + vec2f(0.0, 0.03 * time), kv.w); }
  else { col = ps_checker(p, lpx); }
  let e = min(local, tsz - local);
  col *= smoothstep(0.0, 0.02, min(e.x, e.y));
  let o = linearToSrgb(col * u.exposure);
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);`,
  `fn ps_mod2(x: vec2f, y: vec2f) -> vec2f { return x - y * floor(x / y); }
fn ps_fill(d: f32, px: f32) -> f32 { return clamp(0.5 - d / px, 0.0, 1.0); }
fn ps_marble(p: vec2f, strength: f32, oct: i32) -> vec3f {
  let pp = p * 1.5;
  let qv = vec2f(fbm2(pp, oct), fbm2(pp + vec2f(3.1, 7.4), oct));
  let rv = vec2f(fbm2(pp + strength * qv + vec2f(9.7, 2.6), oct), fbm2(pp + strength * qv + vec2f(6.3, 1.9), oct));
  let f = fbm2(pp + strength * rv, oct);
  var col = mixOklab(srgbToLinear(vec3f(0.92, 0.90, 0.86)), srgbToLinear(vec3f(0.35, 0.38, 0.45)), clamp(length(qv) * 0.9, 0.0, 1.0));
  col = mix(col, srgbToLinear(vec3f(0.62, 0.42, 0.30)), clamp(rv.y * rv.y * 2.0, 0.0, 1.0));
  return col * (0.85 + 0.25 * f);
}
${SH_VORB}
fn ps_smoothVoronoi(p: vec2f, k: f32) -> f32 {
  let ip = floor(p);
  let fp = fract(p);
  var acc = 0.0;
  for (var j = -2; j <= 2; j++) {
    for (var i = -2; i <= 2; i++) {
      let g = vec2f(f32(i), f32(j));
      let r = g + hash22(ip + g) - fp;
      acc += exp2(-k * length(r));
    }
  }
  return -log2(acc) / k;
}
fn ps_triangleWave(x: vec2f) -> vec2f { return 1.0 - 2.0 * abs(fract(x * 0.5) - 0.5); }
fn ps_filteredChecker(p: vec2f, win: vec2f) -> f32 {
  let w = max(win, vec2f(1e-4));
  let i = (ps_triangleWave(p + 0.5 * w) - ps_triangleWave(p - 0.5 * w)) / w;
  return 0.5 - 0.5 * i.x * i.y;
}
// hexagonal tiling, pointy-top: xy local offset, zw integer hex id
fn ps_hexGrid(p: vec2f) -> vec4f {
  let s = vec2f(1.0, 1.7320508);
  let a = ps_mod2(p, s) - 0.5 * s;
  let b = ps_mod2(p - 0.5 * s, s) - 0.5 * s;
  let loc = select(b, a, dot(a, a) < dot(b, b));
  let center = p - loc;
  let id = floor(vec2f(center.x * 2.0, center.y * 1.1547005) + 0.5);
  return vec4f(loc, id);
}
fn ps_hexEdge(loc: vec2f) -> f32 {
  let a = abs(loc);
  return 0.5 - max(a.x, dot(a, vec2f(0.5, 0.8660254)));
}
fn ps_truchetArcs(p: vec2f, w: f32) -> f32 {
  let id = floor(p);
  var f = fract(p) - 0.5;
  if (hash12(id) < 0.5) { f.x = -f.x; }
  let qq = f - 0.5 * sign(f.x + f.y + 1e-6);
  return abs(length(qq) - 0.5) - w;
}
fn ps_oklch(lch: vec3f) -> vec3f { return oklabToLinearSrgb(vec3f(lch.x, lch.y * cos(lch.z), lch.y * sin(lch.z))); }
fn ps_crackedEarth(p: vec2f, px: f32, crack: f32) -> vec3f {
  let v = ps_voronoiBorder(p * 4.0, 0.9);
  let cell = floor(p * 4.0 + v.yz);
  let tint = hash12(cell);
  var col = mix(srgbToLinear(vec3f(0.62, 0.44, 0.30)), srgbToLinear(vec3f(0.75, 0.58, 0.40)), tint);
  col *= 0.75 + 0.25 * smoothstep(0.0, 0.25, v.x);
  let plate = ps_fill(crack - v.x, px * 4.0);
  return mix(srgbToLinear(vec3f(0.12, 0.08, 0.06)), col, plate);
}
fn ps_hexTiles(p: vec2f, px: f32, density: f32) -> vec3f {
  let h = ps_hexGrid(p * density);
  let edge = ps_hexEdge(h.xy);
  let base = ps_oklch(vec3f(0.7, 0.09, 3.6 + 0.8 * hash12(h.zw)));
  let bevel = smoothstep(0.0, 0.12, edge);
  let w = px * density;
  return mix(vec3f(0.02), base * (0.7 + 0.3 * bevel), smoothstep(0.03 - w, 0.03 + w, edge));
}
fn ps_truchet(p: vec2f, px: f32, density: f32) -> vec3f {
  let d = ps_truchetArcs(p * density, 0.12) / density;
  let stripe = ps_truchetArcs(p * density, 0.03) / density;
  var col = srgbToLinear(vec3f(0.08, 0.10, 0.16));
  col = mix(col, srgbToLinear(vec3f(0.95, 0.75, 0.30)), ps_fill(d, px));
  return mix(col, srgbToLinear(vec3f(0.55, 0.20, 0.10)), ps_fill(stripe, px));
}
fn ps_organicCells(p: vec2f, k: f32) -> vec3f {
  let s = ps_smoothVoronoi(p * 5.0, k);
  let col = mixOklab(srgbToLinear(vec3f(0.95, 0.55, 0.55)), srgbToLinear(vec3f(0.35, 0.05, 0.15)), clamp(s * 1.6, 0.0, 1.0));
  return col * (0.6 + 0.4 * smoothstep(0.1, 0.5, s));
}
fn ps_checker(p: vec2f, px: f32) -> vec3f {
  let z = 1.0 / max(0.55 - p.y, 0.02);
  let floorUV = vec2f(p.x * z, z) * 1.5;
  let c = ps_filteredChecker(floorUV, vec2f(px * z * z * 1.5 + px * z * 1.5));
  return mix(vec3f(0.05), vec3f(0.8), c) * (1.0 - smoothstep(0.3, 0.55, p.y));
}`,
  ['Inigo Quilez: domain warping, Voronoi borders, filtered checker', 'Morten Mikkelsen: hexagonal tiling idea', 'Bjorn Ottosson: Oklab and OkLCh', 'Jarzynski and Olano 2020: pcg hashes'],
  { cost: 2 }];
const bandedAgate = ['banded_agate', 'material',
  'a backlit agate slice: iron-oxide rind, warped chalcedony growth bands and a faceted quartz pocket with glinting crystals',
  [{ name: 'bands', min: 12, max: 40, default: 27 }, { name: 'backlight', min: 0.4, max: 2.2, default: 1.25 },
   { name: 'crystal', min: 8, max: 30, default: 18 }, { name: 'glint', min: 0, max: 0.4, default: 0.035 }],
  `${SRC('banded-agate')}
  let uv = (2.0 * fc - res) / res.y;
  let px = 2.64 / res.y;
  let oct = qi(4, 6);
  let st = ag_field(uv, kv.x, oct);
  let p = ag_p(uv);
  // fwidth(phase) and fwidth(field) from one-pixel finite differences
  let e = 2.0 / res.y;
  let sx = ag_field(uv + vec2f(e, 0.0), kv.x, oct);
  let sy = ag_field(uv + vec2f(0.0, e), kv.x, oct);
  let fw = abs(sx.y - st.y) + abs(sy.y - st.y);
  let w = max(abs(sx.x - st.x) + abs(sy.x - st.x), 0.0001);
  let field = st.x;
  let phase = st.y;
  let warp = st.z;
  let veins = ag_stripes(phase, fw);
  let micro = ag_stripes(phase * 3.0, 3.0 * fw);
  let cloud = ag_fbmLod(p * 10.0, oct, px * 10.0);
  let teal = mix(vec3f(0.012, 0.087, 0.11), vec3f(0.10, 0.49, 0.43), veins);
  let honey = mix(vec3f(0.31, 0.069, 0.022), vec3f(1.05, 0.50, 0.14), veins);
  let iron = smoothstep(-0.22, 0.65, sin(field * 19.0 + 1.0) + 0.45 * warp);
  var bands = mix(teal, honey, iron) * (0.80 + 0.24 * micro + 0.36 * cloud);
  let milky = ag_stripes(phase * 0.27, fw * 0.27) * (0.17 + 0.12 * cloud);
  bands = mix(bands, vec3f(0.83, 0.84, 0.66), milky);
  let core = 1.0 - smoothstep(0.35 - w, 0.35 + w, field);
  let rind = smoothstep(1.03 - w, 1.03 + w, field);
  var stone = mix(bands, vec3f(0.18, 0.087, 0.038) * (1.0 + cloud), rind);
  if (core > 0.0) {
    let crystalUV = p * kv.z;
    let cell = ps_voronoiBorder(crystalUV, 0.95);
    let id = floor(crystalUV + cell.yz);
    let face = hash12(id);
    let ridge = 1.0 - smoothstep(0.0, 0.085 + px * kv.z, cell.x);
    let flash = pow(max(0.0, cos(6.283 * face + kv.w * time * 6.0)), 18.0);
    let quartz = mix(vec3f(0.09, 0.19, 0.22), vec3f(0.68, 0.81, 0.77), face);
    let axis = vec2f(cos(6.283 * face), sin(6.283 * face));
    let facet = dot(cell.yz, axis) + 0.35 * abs(dot(cell.yz, vec2f(-axis.y, axis.x)));
    let plane = smoothstep(-px * kv.z, px * kv.z, facet);
    stone = mix(stone, quartz * (0.46 + 0.44 * plane + 0.5 * cell.x) + ridge * (0.18 + flash), core);
  }
  let outline = 1.0 - smoothstep(1.085 - w, 1.085 + w, field);
  let glow = exp(-1.9 * length(p - vec2f(-0.42, 0.24)));
  let backdrop = vec3f(0.013, 0.020, 0.025) * (1.0 + 0.4 * uv.y);
  let color = mix(backdrop, stone * (0.74 + kv.y * glow), outline) * u.exposure;
  let o = linearToSrgb(tonemapNeutral(color));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);`,
  `${SH_VORB}
fn ag_p(uv: vec2f) -> vec2f { return (rot2(-0.32) * (uv - vec2f(-0.22, 0.02))) * vec2f(0.82, 1.32); }
// screen-filtered fBm: same spectrum as fbm2, octaves fade out when under-resolved
fn ag_fbmLod(pin: vec2f, octaves: i32, footprint: f32) -> f32 {
  let count = clamp(octaves, 0, 12);
  if (count == 0) { return 0.0; }
  var width = max(footprint, 0.0);
  var sum = 0.0;
  var amplitude = 1.0;
  var p = pin;
  let rotation = mat2x2f(0.8, 0.6, -0.6, 0.8);
  for (var i = 0; i < 12; i++) {
    if (i >= count || width >= 0.5) { break; }
    let keep = 1.0 - smoothstep(0.25, 0.5, width);
    sum += amplitude * keep * gradientNoise2(p);
    p = 2.01 * (rotation * p) + vec2f(17.13, -3.71);
    amplitude *= 0.5;
    width *= 2.01;
  }
  return 1.4 * sum / (2.0 * (1.0 - exp2(-f32(count))));
}
fn ag_stripes(x: f32, win: f32) -> f32 {
  let w = max(win, 1e-4);
  let a = x + 0.5 * w;
  let b = x - 0.5 * w;
  let ia = floor(a) * 0.5 + max(fract(a) - 0.5, 0.0);
  let ib = floor(b) * 0.5 + max(fract(b) - 0.5, 0.0);
  return (ia - ib) / w;
}
// vec3f(field, band phase, warp)
fn ag_field(uv: vec2f, bandCount: f32, oct: i32) -> vec3f {
  let p = ag_p(uv);
  let px = 2.64 / u.size.y;
  let warp = ag_fbmLod(p * 2.1 + vec2f(3.2, 0.8), oct, px * 2.1);
  let field = length(p) + 0.23 * warp + 0.07 * sin(4.0 * p.x - p.y);
  let phase = field * bandCount + 0.36 * sin(18.0 * field);
  return vec3f(field, phase, warp);
}`,
  ['Inigo Quilez: Voronoi borders, filtered patterns, noise derivatives', 'Khronos Group: PBR Neutral tone mapping', 'Jarzynski and Olano 2020: pcg hashes', 'Pharr, Jakob and Humphreys, PBRT 3e, Noise: footprint-filtered fBm (https://pbr-book.org/3ed-2018/Texture/Noise)'],
  { cost: 2 }];
const kelpPassage = ['kelp_passage', 'water',
  'a drift through staggered curtains of swaying kelp under light shafts, with a gliding manta, a small school of fish and floating silt',
  [{ name: 'current', min: 0, max: 1.6, default: 0.7 }, { name: 'shafts', min: 0, max: 1.6, default: 0.8 },
   { name: 'swim', min: 0, max: 3, default: 1 }, { name: 'fish', min: 0, max: 18, default: 18 }],
  `${SRC('kelp-passage')}
  let p = (2.0 * fc - res) / res.y;
  let px = 2.0 / res.y;
  let t = time;
  let ts = time * kv.z;
  let rays = pow(0.5 + 0.5 * sin(9.5 * p.x - 3.3 * p.y + 1.15 * sin(4.2 * p.x + 0.21 * t)), 8.0);
  let water = mix(vec3f(0.005, 0.042, 0.065), vec3f(0.055, 0.50, 0.52), smoothstep(-1.3, 1.2, p.y));
  var col = water + kv.y * vec3f(0.21, 0.34, 0.22) * rays * (0.32 + 0.34 * p.y);
  for (var i = 0; i < 4; i++) {
    let z = f32(i);
    var qv = vec2f(p.x * (1.95 - 0.30 * z) + z * 3.5 + ts * (0.025 + 0.014 * z), p.y + 0.10 * z);
    let gap = smoothstep(0.15, 1.05, abs(p.x + 0.10 + 0.10 * sin(z)));
    qv.y += (1.0 - gap) * (0.75 + 0.20 * z);
    let blades = kp_curtain(qv, z, px * (1.95 - 0.30 * z), kv.x, t);
    let frond = mix(vec3f(0.032, 0.27, 0.25), vec3f(0.011, 0.090, 0.052), z / 3.0);
    col = mix(col, frond * (1.0 + 0.35 * rays + 0.15 * sin(qv.y * 17.0)), blades);
  }
  let hero = (rot2(-0.16) * (p - vec2f(-0.15 + 0.18 * sin(t * 0.25), 0.42))) / 0.58;
  let manta = kp_manta(hero, px / 0.58, t);
  col = mix(col, vec3f(0.021, 0.10, 0.13) * (1.0 + 0.55 * exp(-6.0 * abs(hero.x))), manta);
  var animals = 0.0;
  let nFish = i32(round(kv.w));
  for (var j = 0; j < 18; j++) {
    if (j >= nFish) { break; }
    let h = hash32(vec2f(f32(j), 31.0));
    let qv = (p - vec2f(0.43 + 0.86 * (h.x - 0.5) + 0.15 * sin(t * 0.47), 0.04 + 0.39 * (h.y - 0.5) + 0.024 * sin(t * 2.0 + 8.0 * h.x))) / (0.027 + 0.029 * h.z);
    let fish = min(length(qv * vec2f(1.05, 3.1)) - 1.0, max(abs(qv.y) - 0.55 * max(-qv.x - 0.5, 0.0), abs(qv.x + 0.98) - 0.36));
    animals = max(animals, 1.0 - smoothstep(-px * 20.0, px * 20.0, fish));
  }
  col = mix(col, vec3f(0.075, 0.26, 0.25), animals);
  let silt = p * 22.0 + vec2f(0.12 * ts, -0.26 * ts);
  let mote = hash32(floor(silt));
  let dm = fract(silt) - mote.xy;
  col += vec3f(0.28, 0.43, 0.32) * step(0.78, mote.z) * exp(-150.0 * dot(dm, dm));
  let o = linearToSrgb(tonemapNeutral(col * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);`,
  `fn kp_mod2(x: f32) -> f32 { return x - 2.0 * floor(x * 0.5); }
${SH_BEZ}
${SH_BEND}
fn kp_curtain(p: vec2f, layer: f32, px: f32, current: f32, t: f32) -> f32 {
  let cellWidth = 0.47;
  var cover = 0.0;
  for (var k = -1; k <= 1; k++) {
    let id = floor(p.x / cellWidth) + f32(k);
    let h = hash32(vec2f(id, layer));
    let root = (id + 0.22 + 0.55 * h.x) * cellWidth;
    let height = 0.46 + 1.55 * h.y;
    let y = p.y + 1.0;
    let tt = clamp(y / height, 0.0, 1.0);
    let x = p.x - root - kp_bend(tt, 0.28 * current, t * 0.65 + 5.0 * h.z);
    let stem = abs(x) - 0.009 * (1.2 - 0.7 * tt);
    let row = tt * 12.0;
    let side = kp_mod2(floor(row)) * 2.0 - 1.0;
    let span = (0.08 + 0.07 * sin(PI * tt)) * (0.9 - 0.5 * tt);
    let along = side * x / span;
    let leaf = abs(fract(row) - 0.16 - 0.65 * along - 0.10 * sin(along * PI)) - 0.20 * sin(PI * clamp(along, 0.0, 1.0));
    let d = min(stem, max(max(-along, along - 1.0) * span, leaf * height / 12.0));
    cover = max(cover, 1.0 - smoothstep(-px, px, max(d, max(-y, y - height))));
  }
  return cover;
}
fn kp_manta(p: vec2f, px: f32, t: f32) -> f32 {
  let x = abs(p.x);
  let y = p.y - 0.15 * x * sin(t * 1.15) - 0.22 * x * x;
  let wing = max(x - 1.0, abs(y - 0.08 * x) - 0.32 * pow(max(1.0 - x, 0.0), 1.55));
  let tail = kp_bezier(p, vec2f(0.0, -0.18), vec2f(0.07, -0.40), vec2f(0.19, -0.69)) - 0.012;
  let fins = kp_segment(vec2f(x, p.y), vec2f(0.07, 0.21), vec2f(0.12, 0.36)) - 0.022;
  return 1.0 - smoothstep(-px, px, min(min(wing, tail), fins));
}`,
  ['Inigo Quilez: quadratic Bezier distance, SDF primitives', 'Khronos Group: PBR Neutral tone mapping', 'Jarzynski and Olano 2020: pcg hashes'],
  { cost: 2 }];
const morpho = ['morpho', 'still',
  'a Morpho butterfly in a forest clearing: veined wings with a melanin margin, structural-blue scales that flash as the wings beat',
  [{ name: 'beat', min: 0, max: 1.6, default: 0.62 }, { name: 'scales', min: 40, max: 160, default: 105 },
   { name: 'layer_nm', min: 120, max: 230, default: 172 }, { name: 'flash', min: 0.4, max: 3, default: 1.75 }],
  `${SRC('morpho')}
  let uv = (2.0 * fc - res) / res.y;
  let px = 2.0 / res.y;
  let blur = fbm2(uv * 2.3, 3);
  var col = mix(vec3f(0.008, 0.029, 0.024), vec3f(0.13, 0.22, 0.105), smoothstep(-0.45, 0.45, blur));
  for (var i = 0; i < 18; i++) {
    let h = hash32(vec2f(f32(i), 17.0));
    let d = length(uv - (h.xy - 0.5) * vec2f(4.0, 2.5));
    col += vec3f(0.12, 0.14, 0.065) * (1.0 - smoothstep(0.035 + 0.09 * h.z, 0.13 + 0.09 * h.z, d));
  }
  let q2 = rot2(-0.13) * (uv + vec2f(0.03, -0.04));
  let beat = 0.42 + 0.40 * sin(kv.x * time);
  let p = vec2f(abs(q2.x) / cos(0.51 * beat), q2.y);
  let nseg = qi(6, 9);
  let hind = mo_outline(p, false, nseg);
  let fore = mo_outline(p, true, nseg);
  if (hind < px) { col = mix(col, mo_wing(p, hind, false, beat + 0.28, px, kv.y, kv.z, kv.w), 1.0 - smoothstep(-px, px, hind)); }
  if (fore < px) { col = mix(col, mo_wing(p, fore, true, beat + sign(q2.x) * 0.20, px, kv.y, kv.z, kv.w), 1.0 - smoothstep(-px, px, fore)); }
  let antenna = kp_bezier(vec2f(abs(q2.x), q2.y), vec2f(0.012, 0.21), vec2f(0.085, 0.41), vec2f(0.19, 0.46));
  let body = min(mo_ellipse(q2 - vec2f(0.0, -0.04), vec2f(0.044, 0.27)), length(q2 - vec2f(0.0, 0.20)) - 0.054);
  col = mix(col, vec3f(0.024, 0.014, 0.009) * (1.0 + 0.5 * sin(q2.y * 150.0)), 1.0 - smoothstep(-px, px, min(antenna - 0.004, body)));
  let o = linearToSrgb(tonemapNeutral(col * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);`,
  `${SH_BEZ}
fn mo_ellipse(p: vec2f, r: vec2f) -> f32 {
  let k0 = length(p / r);
  let k1 = length(p / (r * r));
  if (k1 < 1e-8) { return -min(r.x, r.y); }
  return k0 * (k0 - 1.0) / k1;
}
fn mo_bragg(periodNm: f32, n: f32, cosIncidence: f32) -> f32 {
  let c = clamp(abs(cosIncidence), 0.0, 1.0);
  return 2.0 * periodNm * sqrt(max(n * n - 1.0 + c * c, 0.0));
}
// one cubic arc of the outline: returns vec2f(min squared distance, even-odd side), updating state d
fn mo_arc(p: vec2f, a: vec2f, b: vec2f, c: vec2f, d: vec2f, state: vec2f, nseg: i32) -> vec2f {
  var dist2 = state.x;
  var side = state.y;
  var prev = a;
  for (var i = 1; i <= 9; i++) {
    if (i > nseg) { break; }
    let t = f32(i) / f32(nseg);
    let qq = mix(mix(mix(a, b, t), mix(b, c, t), t), mix(mix(b, c, t), mix(c, d, t), t), t);
    let edge = qq - prev;
    let diff = p - prev;
    let delta = diff - edge * clamp(dot(diff, edge) / max(dot(edge, edge), 1e-9), 0.0, 1.0);
    dist2 = min(dist2, dot(delta, delta));
    if ((qq.y > p.y) != (prev.y > p.y)) {
      if (p.x < prev.x + edge.x * diff.y / edge.y) { side = -side; }
    }
    prev = qq;
  }
  return vec2f(dist2, side);
}
fn mo_outline(p: vec2f, fore: bool, nseg: i32) -> f32 {
  let root = vec2f(0.025, 0.06);
  var s = vec2f(10.0, 1.0);
  if (fore) {
    let tip = vec2f(1.30, 0.67);
    let corner = vec2f(1.14, -0.08);
    s = mo_arc(p, root, vec2f(0.28, 0.40), vec2f(0.95, 0.82), tip, s, nseg);
    s = mo_arc(p, tip, vec2f(1.42, 0.56), vec2f(1.33, 0.12), corner, s, nseg);
    s = mo_arc(p, corner, vec2f(0.84, -0.27), vec2f(0.31, -0.17), root, s, nseg);
  } else {
    let outer = vec2f(1.02, -0.22);
    let tail = vec2f(0.47, -0.76);
    s = mo_arc(p, root, vec2f(0.34, 0.11), vec2f(0.94, 0.08), outer, s, nseg);
    s = mo_arc(p, outer, vec2f(1.04, -0.46), vec2f(0.81, -0.73), tail, s, nseg);
    s = mo_arc(p, tail, vec2f(0.21, -0.78), vec2f(0.065, -0.38), root, s, nseg);
  }
  return s.y * sqrt(s.x);
}
fn mo_wing(p: vec2f, outline: f32, fore: bool, tilt: f32, px: f32, density: f32, periodNm: f32, flashGain: f32) -> vec3f {
  let fromBase = p - vec2f(0.015, 0.07);
  let r = length(fromBase);
  let a = atan2(fromBase.y, fromBase.x) + select(0.15, 0.0, fore);
  let nv = select(6.0, 7.4, fore);
  let phase = (a + 0.15 * r + 0.025 * sin(6.0 * r)) * nv;
  let halfWidth = mix(0.008, 0.002, smoothstep(0.0, 1.1, r));
  let veinDist = abs(fract(phase + 0.5) - 0.5) * max(r, 0.02) / nv;
  var vein = 1.0 - smoothstep(halfWidth, halfWidth + px, veinDist);
  let branch = abs(fract(phase + 0.5 + 0.56 * smoothstep(0.51, 1.26, r)) - 0.5) * max(r, 0.02) / 7.4;
  vein = max(vein, 0.68 * (1.0 - smoothstep(0.002, 0.002 + px, branch)) * smoothstep(0.55, 0.82, r));
  let margin = 1.0 - smoothstep(0.021, 0.105, -outline + 0.017 * sin(a * 38.0));
  var tile = vec2f(r * 0.85, a * max(r, 0.06)) * density;
  tile.x += 0.5 * (floor(tile.y) - 2.0 * floor(floor(tile.y) * 0.5));
  let seed = hash12(floor(tile));
  let scales = (seed - 0.5) * (1.0 - smoothstep(0.25, 1.0, px * density));
  let bend = tilt + 0.30 * sin(3.0 * p.x + 2.0 * p.y) + 0.095 * sin(phase * TAU) + 0.18 * scales;
  let nm = mo_bragg(periodNm, 1.48, cos(bend));
  let cyan = smoothstep(450.0, 501.0, nm);
  let reflected = mix(vec3f(0.018, 0.08, 0.83), vec3f(0.012, 0.72, 0.87), cyan);
  let flash = exp(-3.2 * bend * bend) * (0.70 + 0.5 * scales);
  let pigment = vec3f(0.023, 0.011, 0.009) * (1.0 + 0.5 * scales);
  var color = mix(pigment + reflected * (0.19 + flashGain * flash), pigment, margin);
  let spots = exp(-130.0 * abs(-outline - 0.042)) * pow(0.5 + 0.5 * cos(phase * TAU), 8.0);
  color += vec3f(0.55, 0.49, 0.36) * spots * smoothstep(0.65, 1.14, r);
  return mix(color, pigment, vein * 0.88);
}`,
  ['Kinoshita et al.: structural colour of Morpho wing scales (Bragg peak model)', 'Inigo Quilez: ellipse and quadratic Bezier distance, SDF primitives', 'Khronos Group: PBR Neutral tone mapping', 'Jarzynski and Olano 2020: pcg hashes', 'Wing-scale curvature study, Biology Letters (https://doi.org/10.1098/rsbl.2024.0358)'],
  { cost: 2 }];
const cloudlineForest = ['cloudline_forest', 'sky',
  'seven receding ridges of alpine firs at sunset: near trees keep their boughs, far ones collapse to a crown silhouette',
  [{ name: 'wind', min: 0, max: 1.4, default: 0.55 }, { name: 'sun_x', min: -1.2, max: 1.0, default: -0.58 },
   { name: 'drift', min: 0, max: 0.4, default: 0.065 }, { name: 'detail_px', min: 0.5, max: 5, default: 1.5 }],
  `${SRC('cloudline-forest')}
  let uv = (2.0 * fc - res) / res.y;
  let sky = mix(vec3f(1.15, 0.47, 0.22), vec3f(0.14, 0.28, 0.50), smoothstep(-0.4, 0.85, uv.y));
  let solar = uv - vec2f(kv.y, 0.22);
  var col = sky + vec3f(1.2, 0.72, 0.3) * (exp(-4.5 * length(solar)) + 1.0 - smoothstep(0.125, 0.131, length(solar)));
  let px = 2.0 / res.y;
  for (var layer = 0; layer < 7; layer++) {
    let nearLevel = f32(layer) / 6.0;
    let z = mix(55.0, 2.8, pow(nearLevel, 0.56));
    let scale = 1.5 / z;
    let x = uv.x / scale + f32(layer) * 16.31 + time * kv.z;
    let id = floor(x / 0.58);
    let ground = -0.05 - 0.77 * nearLevel + 0.13 * sin(uv.x * (2.0 + nearLevel) + f32(layer) * 1.78)
               + 0.055 * gradientNoise2(vec2f(uv.x * 4.0, f32(layer)));
    var forest = 1.0 - smoothstep(ground - px, ground + px, uv.y);
    for (var j = -1; j <= 1; j++) {
      let tree = id + f32(j);
      let seed = hash32(vec2f(tree, f32(layer)));
      let height = 0.65 + 0.71 * seed.y;
      let local = vec2f(x - (tree + 0.24 + 0.40 * seed.x) * 0.58, (uv.y - ground) / scale) / height;
      let errPx = max(0.042 * height, 0.0) * 1.5 * res.y / (2.0 * max(z, 1e-5));
      let treeMask = cf_fir(local, px / (scale * height), errPx, 6.28 * seed.z, kv.x, kv.w, time);
      forest = max(forest, treeMask.x);
    }
    var woodland = mix(vec3f(0.34, 0.27, 0.34), vec3f(0.012, 0.042, 0.053), pow(nearLevel, 0.75));
    woodland += vec3f(0.10, 0.055, 0.045) * (1.0 - nearLevel) * exp(-2.4 * abs(uv.x - kv.y));
    col = mix(col, woodland, forest);
  }
  let o = linearToSrgb(tonemapNeutral(col * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);`,
  `${SH_BEND}
fn cf_fir(pin: vec2f, px: f32, errorPx: f32, seed: f32, wind: f32, thresh: f32, t: f32) -> vec2f {
  var p = pin;
  let y = p.y;
  p.x -= kp_bend(y, 0.105 * wind, t * 0.62 + seed);
  let crown = max(abs(p.x) - 0.32 * (1.0 - y), max(-y, y - 1.0));
  let trunk = max(abs(p.x) - 0.029, abs(y + 0.035) - 0.10);
  let detail = smoothstep(thresh, 2.0 * thresh, errorPx);
  var d = crown;
  if (detail > 0.0 && y < 1.04 && y > -0.04 && abs(p.x) < 0.42) {
    var bough = 1.0;
    for (var k = 0; k < 6; k++) {
      let low = 0.14 * f32(k);
      let h = 0.31 - 0.017 * f32(k);
      let w = 0.32 * (1.0 - low);
      let uu = (y - low) / h;
      let skirt = low + 0.07 * (1.0 - abs(p.x) / max(w, 0.01));
      bough = min(bough, max(abs(p.x) - w * (1.0 - uu), max(skirt - y, y - low - h)));
    }
    d = mix(crown, bough, detail);
  }
  return vec2f(1.0 - smoothstep(-px, px, min(d, trunk)), detail);
}`,
  ['Inigo Quilez: SDF primitives, noise derivatives', 'Khronos Group: PBR Neutral tone mapping', 'Jarzynski and Olano 2020: pcg hashes'],
  { cost: 2 }];
const noiseProgression = ['noise_progression', 'abstract',
  'ten noise studies on one board: gradient, Voronoi borders, simplex, fBm, domain warp, value, Worley F2-F1, ridged, billow and a hybrid terrain height',
  [{ name: 'scale', min: 2, max: 10, default: 5 }, { name: 'octaves', min: 1, max: 7, default: 5 },
   { name: 'jitter', min: 0, max: 1, default: 0.85 }, { name: 'warp', min: 0.3, max: 3, default: 1.5 }],
  `${SRC('noise-progression')}
  let board = fc / res * vec2f(5.0, 2.0);
  let tile = floor(board);
  let id = i32(tile.x + (1.0 - tile.y) * 5.0);
  let local = fract(board);
  let p = local * kv.x + vec2f(1.23, 4.56);
  let px = kv.x * 5.0 / res.x;
  let oct = clamp(i32(round(kv.y * mix(0.7, 1.0, q))), 1, 12);
  let f = np_study(id, p, px, oct, kv.z, kv.w);
  var col = vec3f(clamp(f, 0.0, 1.0));
  let edge = min(local, 1.0 - local);
  let frame = smoothstep(0.01, 0.025, min(edge.x, edge.y));
  col = mix(vec3f(0.035), col, frame);
  let tick = step(0.965, local.y) * step(0.1, local.x) * step(local.x, 0.1 + 0.03 * (tile.x + 1.0));
  col = mix(col, vec3f(0.9), tick);
  return vec4f(col * u.exposure + ditherTPDF(fc, u.frame), 1.0);`,
  `${SH_VORB}
fn np_valueNoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let w = quintic2(f);
  let a = hash12(i);
  let b = hash12(i + vec2f(1.0, 0.0));
  let c = hash12(i + vec2f(0.0, 1.0));
  let d = hash12(i + vec2f(1.0, 1.0));
  return a + (b - a) * w.x + (c - a) * w.y + (a - b - c + d) * w.x * w.y;
}
fn np_simplexTerm(d: vec2f, corner: vec2f) -> f32 {
  let t = max(0.5 - dot(d, d), 0.0);
  let g = latticeGradient(corner);
  let t3 = t * t * t;
  return t3 * t * dot(g, d);
}
fn np_simplex(p: vec2f) -> f32 {
  let SKEW = 0.36602540378;
  let UNSKEW = 0.21132486541;
  let cell = floor(p + (p.x + p.y) * SKEW);
  let d0 = p - cell + (cell.x + cell.y) * UNSKEW;
  let o = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), d0.x > d0.y);
  let s = np_simplexTerm(d0, cell) + np_simplexTerm(d0 - o + UNSKEW, cell + o) + np_simplexTerm(d0 - 1.0 + 2.0 * UNSKEW, cell + 1.0);
  return 99.2 * s;
}
fn np_billow(pin: vec2f, octaves: i32) -> f32 {
  let rot = mat2x2f(0.8, 0.6, -0.6, 0.8);
  var p = pin;
  var sum = 0.0;
  var amp = 0.5;
  var weight = 1.0;
  var norm = 0.0;
  for (var i = 0; i < 12; i++) {
    if (i >= octaves) { break; }
    var n = abs(gradientNoise2(p) * 1.4);
    n = n * (2.0 - n);
    sum += amp * n * weight;
    norm += amp;
    weight = clamp(n * 1.5, 0.0, 1.0);
    amp *= 0.5;
    p = 2.01 * (rot * p) + vec2f(17.13, -3.71);
  }
  return sum / norm;
}
fn np_hybrid(p: vec2f, octaves: i32) -> f32 {
  let count = clamp(octaves, 1, 12);
  let warp = vec2f(fbm2(p * 0.35, count), fbm2(p * 0.35 + vec2f(19.1, -7.3), count));
  let qq = p + 0.8 * warp;
  let broad = 0.5 + 0.5 * fbm2(qq * 0.45, count);
  let ridges = ridgedFbm2(qq * 1.7, count);
  let cells = 1.0 - clamp(voronoi2(qq * 2.5, 0.75).x, 0.0, 1.0);
  return clamp(0.45 * broad + 0.45 * ridges + 0.10 * cells, 0.0, 1.0);
}
fn np_study(id: i32, p: vec2f, px: f32, oct: i32, jitter: f32, warpK: f32) -> f32 {
  if (id == 0) { return 0.5 + 0.7 * gradientNoise2(p); }
  if (id == 1) { return 1.0 - smoothstep(0.0, 0.13 + px, ps_voronoiBorder(p, jitter).x); }
  if (id == 2) { return 0.5 + 0.5 * np_simplex(p); }
  if (id == 3) { return 0.5 + 0.5 * fbm2(p, oct); }
  if (id == 4) {
    let pp = p * 0.6;
    let o3 = min(oct, 3);
    let qv = vec2f(fbm2(pp, o3), fbm2(pp + vec2f(3.1, 7.4), o3));
    let rv = vec2f(fbm2(pp + warpK * qv + vec2f(9.7, 2.6), o3), fbm2(pp + warpK * qv + vec2f(6.3, 1.9), o3));
    let f = fbm2(pp + warpK * rv, o3);
    return 0.5 + 0.5 * sin(p.x * 2.0 + 6.0 * f);
  }
  if (id == 5) { return np_valueNoise(p); }
  if (id == 6) {
    let cell = voronoi2(p, jitter);
    return clamp(1.8 * (cell.y - cell.x), 0.0, 1.0);
  }
  if (id == 7) { return ridgedFbm2(p, oct); }
  if (id == 8) { return np_billow(p, oct); }
  return np_hybrid(p, oct);
}`,
  ['Inigo Quilez: noise derivatives, Voronoi borders, domain warping', 'Ken Perlin: gradient noise', 'Gustavson and McEwan: simplex noise idea (shader-skills own implementation; psrdnoise code not used)', 'Jarzynski and Olano 2020: pcg hashes', 'Gonzalez Vivo and Lowe: The Book of Shaders, chapters 12 and 13 (https://thebookofshaders.com/12/, https://thebookofshaders.com/13/)', 'libnoise Billow documentation (https://libnoise.sourceforge.net/docs/classnoise_1_1module_1_1Billow.html)', 'Gustavson: Simplex noise demystified (2005)'],
  { cost: 2 }];
const lensedDisk = ['lensed_disk', 'sky',
  'a Schwarzschild black hole: null geodesics integrated per pixel bend a turbulent blackbody accretion disk over and under the shadow, with lensed stars behind',
  [{ name: 'inclination', min: 0.04, max: 0.7, default: 0.17 }, { name: 'exposure', min: 0.4, max: 3, default: 1.3 },
   { name: 'spin', min: 0, max: 2.5, default: 0.85 }, { name: 'disk_kelvin', min: 3500, max: 9000, default: 6200 }],
  `${SRC('lensed-disk')}
  // single-pass path only: the camera transfer is traced and shaded in this one fragment (no bake texture)
  let tr = ld_transfer(fc, kv.x, 120 + i32(round(100.0 * clamp((q - 0.5) * 2.0, 0.0, 1.0))));
  var col = vec3f(0.0);
  if (tr.w > 1.5) {
    col = ld_diskLight(vec3f(tr.x, 0.0, tr.y), tr.z, time * kv.z, kv.w);
  } else if (tr.w > 0.5) {
    col = ld_stars(tr.xyz);
  }
  let o = linearToSrgb(tonemapAgX(kv.y * col * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);`,
  `fn ld_orbitRate(s: vec2f) -> vec2f { return vec2f(s.y, 1.5 * s.x * s.x - s.x); }
fn ld_orbitStep(s: vec2f, angle: f32) -> vec2f {
  let a = ld_orbitRate(s);
  let b = ld_orbitRate(s + 0.5 * angle * a);
  let c = ld_orbitRate(s + 0.5 * angle * b);
  let d = ld_orbitRate(s + angle * c);
  return s + (angle / 6.0) * (a + 2.0 * b + 2.0 * c + d);
}
fn ld_blackbody(kelvin: f32) -> vec3f {
  let T = clamp(kelvin, 1000.0, 15000.0);
  let uu = (0.860117757 + 1.54118254e-4 * T + 1.28641212e-7 * T * T) / (1.0 + 8.42420235e-4 * T + 7.08145163e-7 * T * T);
  let vv = (0.317398726 + 4.22806245e-5 * T + 4.20481691e-8 * T * T) / (1.0 - 2.89741816e-5 * T + 1.61456053e-7 * T * T);
  let x = 3.0 * uu / (2.0 * uu - 8.0 * vv + 4.0);
  let y = 2.0 * vv / (2.0 * uu - 8.0 * vv + 4.0);
  let xyz = vec3f(x / y, 1.0, (1.0 - x - y) / y);
  var rgb = xyz * mat3x3f(3.2406, -1.5372, -0.4986,
                          -0.9689, 1.8758, 0.0415,
                          0.0557, -0.2040, 1.0570);
  rgb = max(rgb, vec3f(0.0));
  return rgb / max(max(rgb.r, rgb.g), max(rgb.b, 1e-6));
}
fn ld_diskLight(p: vec3f, shift: f32, t: f32, kelvin: f32) -> vec3f {
  let r = length(p);
  let az = atan2(p.z, p.x);
  let phi = az - t * 0.85 / pow(r / 3.0, 1.5);
  let orbit = vec2f(cos(phi), sin(phi));
  let turbulent = fbm2(vec2f(r * 1.8, dot(orbit, vec2f(2.0, 1.3))) + 0.22 * orbit, 4);
  let filaments = 0.55 + 0.45 * sin(13.0 * r + 9.0 * turbulent + 3.0 * sin(phi + r));
  let heat = (0.45 + 0.9 * filaments) * (0.75 + 0.6 * turbulent);
  let radial = smoothstep(3.0, 3.55, r) * (1.0 - smoothstep(9.0, 13.0, r));
  let temperature = kelvin * pow(3.0 / r, 0.72) * shift * (0.85 + 0.2 * heat);
  return ld_blackbody(max(1000.0, temperature)) * radial * heat * pow(shift, 4.0) * 5.0 / sqrt(r);
}
fn ld_stars(dir: vec3f) -> vec3f {
  let uv = vec2f(atan2(dir.z, dir.x), asin(clamp(dir.y, -1.0, 1.0)));
  let qq = uv * 115.0;
  let id = floor(qq);
  let h = hash32(id);
  let dd = fract(qq) - mix(vec2f(0.12), vec2f(0.88), h.xy);
  let star = exp(-65.0 * dot(dd, dd)) * step(0.945, h.z);
  let dust = 0.5 + 0.5 * fbm3(dir * 4.0, 4);
  return vec3f(0.004, 0.005, 0.011) + vec3f(0.065, 0.042, 0.065) * dust * dust
       + mix(vec3f(0.65, 0.77, 1.0), vec3f(1.0, 0.71, 0.40), h.x) * star;
}
// xyz = escape direction and w = 1 (sky), or xy = disk plane position, z = redshift factor, w = 2 direct / 3 higher-order disk
fn ld_transfer(fc: vec2f, incl: f32, steps: i32) -> vec4f {
  let uv = rot2(0.095) * screenUV(fc);
  let radial = vec3f(0.0, sin(incl), cos(incl));
  let ro = 22.0 * radial;
  let rd = cameraRay(cameraMatrix(ro, vec3f(0.0), 0.0), uv, 3.1);
  var side = rd - dot(rd, radial) * radial;
  let sine = length(side);
  side = side / max(sine, 1e-8);
  let u0 = 1.0 / 22.0;
  var orbit = vec2f(u0, -dot(rd, radial) * u0 * sqrt(1.0 - u0) / max(sine, 1e-8));
  var crossing = atan2(-radial.y, side.y);
  crossing = crossing - PI * floor(crossing / PI);
  // the tile budget keeps the same total sweep (220 x 0.048 rad) with fewer, larger RK4 steps
  let stepAngle = 0.048 * 220.0 / f32(steps);
  for (var i = 0; i < 220; i++) {
    if (i >= steps) { break; }
    let phi = f32(i) * stepAngle;
    let next = ld_orbitStep(orbit, stepAngle);
    if (phi + stepAngle >= crossing) {
      let atDisk = ld_orbitStep(orbit, clamp(crossing - phi, 0.0, stepAngle));
      if (atDisk.x > 1.0 / 13.0 && atDisk.x < 1.0 / 3.0) {
        let er = cos(crossing) * radial + sin(crossing) * side;
        let ep = -sin(crossing) * radial + cos(crossing) * side;
        let view = normalize(atDisk.y * er - atDisk.x * sqrt(1.0 - atDisk.x) * ep);
        let p = er / atDisk.x;
        let r = length(p);
        let speed = inverseSqrt(2.0 * (r - 1.0));
        let tangent = vec3f(-p.z, 0.0, p.x) / r;
        let shift = sqrt((1.0 - 1.0 / r) * (1.0 - speed * speed)) / (1.0 - speed * dot(tangent, view));
        return vec4f(p.x, p.z, shift, select(3.0, 2.0, crossing < PI));
      }
      crossing += PI;
    }
    if (next.x >= 1.0 || sine < 1e-7) { break; }
    if (next.x <= 0.0) {
      let escape = phi + stepAngle * orbit.x / (orbit.x - next.x);
      return vec4f(cos(escape) * radial + sin(escape) * side, 1.0);
    }
    orbit = next;
  }
  return vec4f(0.0);
}`,
  ['Bruneton: Schwarzschild geodesic and black hole rendering model (arXiv 2010.08735)', 'Krystek 1985: Planckian locus fit for the blackbody colour', 'Troy Sobotka and Benjamin Wrensch (iolite): AgX tone mapping, both MIT', 'Jarzynski and Olano 2020: pcg hashes'],
  { cost: 4 }];

export default [patternSwatches, bandedAgate, kelpPassage, morpho, cloudlineForest, noiseProgression, lensedDisk];
