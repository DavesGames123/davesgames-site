// ============================================================================
//  SHADER STUDIES  ·  prelude.wgsl: the shared WGSL library (spliced into
//  shaders/pack.wgsl by build.mjs, ahead of the cells)
// ----------------------------------------------------------------------------
//  Ported from gokayfem/shader-skills (MIT, (c) 2026 gokayfem),
//  https://github.com/gokayfem/shader-skills at commit 2e3d0b30, from
//  skills/shader-art-coding/glsl/{hash,noise,camera,intersect,color,tonemap,
//  pattern,post,common}.glsl. Rewritten in WGSL; the maths is unchanged.
//  Credits: Jarzynski and Olano, JCGT 9(3) 2020 (pcg hashes); Inigo Quilez
//  (quintic noise derivatives, ray intersectors); Troy Sobotka and Benjamin
//  Wrensch / iolite (AgX, both MIT); Khronos Group (PBR Neutral); Bjorn
//  Ottosson (Oklab); Morten Mikkelsen, Practical Real-Time Hex-Tiling 2022
//  (triangle tile weights).
//
//  Conventions for the cells
//    fc ..... pixel position in GLSL convention (origin bottom left, pixel
//             centres at +0.5), in pixels of the render target
//    res .... render target size in pixels (u.size)
//    time ... the hover clock (u.time), seconds; u.frame is a frame counter
//    q ...... quality 0..1 (u.q). Grid tiles run at about 0.4, the inspector
//             at 1. Use qi / qf to scale loop counts and octaves with it.
//    kv ..... the four knobs in real units (min..max of the cell's row)
//  Cell helpers carry the cell id as a prefix (ntm_, bp_ ...): all functions
//  share one module namespace.
//  Tint rules kept: no mixed * and ^ or mixed && and || without parentheses.
// ============================================================================
const PI: f32 = 3.141592653589793;
const TAU: f32 = 6.283185307179586;

// the uniform block; page.js and render.mjs fill it through core.js fillUniform
struct XU {
    size: vec2f, time: f32, pixelScale: f32,
    ink: vec4f, tone: vec4f, cream: vec4f,
    exposure: f32, studio: f32, frame: f32, q: f32,
    k: vec4f,
};
@group(0) @binding(0) var<uniform> u: XU;

@vertex fn vs_main(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
    var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
    return vec4f(p[i], 0.0, 1.0);
}

// WebGPU puts the origin top left; the ported GLSL expects it bottom left
fn fragGL(fp: vec4f) -> vec2f { return vec2f(fp.x, u.size.y - fp.y); }

// quality: integer and float lerps between a tile setting (q = 0) and the full setting (q = 1)
fn qi(lo: i32, hi: i32) -> i32 { return lo + i32(round(f32(hi - lo) * clamp(u.q, 0.0, 1.0))); }
fn qf(lo: f32, hi: f32) -> f32 { return mix(lo, hi, clamp(u.q, 0.0, 1.0)); }

// ---- hash.glsl (Jarzynski and Olano 2020) ----
fn pcgHash(v: u32) -> u32 {
    let state = v * 747796405u + 2891336453u;
    let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
    return (word >> 22u) ^ word;
}
fn pcg3d(vin: vec3u) -> vec3u {
    var v = vin * 1664525u + 1013904223u;
    v.x += v.y * v.z;
    v.y += v.z * v.x;
    v.z += v.x * v.y;
    v ^= v >> vec3u(16u);
    v.x += v.y * v.z;
    v.y += v.z * v.x;
    v.z += v.x * v.y;
    return v;
}
// top 24 bits to [0,1): the result can never round up to 1.0
fn uintToUnit(h: u32) -> f32 { return f32(h >> 8u) * (1.0 / 16777216.0); }
fn uintToUnit2(h: vec2u) -> vec2f { return vec2f(h >> vec2u(8u)) * (1.0 / 16777216.0); }
fn uintToUnit3(h: vec3u) -> vec3f { return vec3f(h >> vec3u(8u)) * (1.0 / 16777216.0); }
fn hash12(p: vec2f) -> f32 {
    let q = bitcast<vec2u>(vec2i(floor(p)));
    return uintToUnit(pcgHash(q.x + pcgHash(q.y)));
}
fn hash22(p: vec2f) -> vec2f {
    let q = bitcast<vec2u>(vec2i(floor(p)));
    return uintToUnit2(pcg3d(vec3u(q.x, q.y, 0x2545u)).xy);
}
fn hash32(p: vec2f) -> vec3f {
    let q = bitcast<vec2u>(vec2i(floor(p)));
    return uintToUnit3(pcg3d(vec3u(q.x, q.y, 0x9E37u)));
}
fn hash33(p: vec3f) -> vec3f { return uintToUnit3(pcg3d(bitcast<vec3u>(vec3i(floor(p))))); }

// ---- noise.glsl ----
fn quintic2(f: vec2f) -> vec2f { return f * f * f * (f * (f * 6.0 - 15.0) + 10.0); }
fn quintic3(f: vec3f) -> vec3f { return f * f * f * (f * (f * 6.0 - 15.0) + 10.0); }
fn quinticD2(f: vec2f) -> vec2f { return 30.0 * f * f * (f * (f - 2.0) + 1.0); }
fn quinticD3(f: vec3f) -> vec3f { return 30.0 * f * f * (f * (f - 2.0) + 1.0); }
fn latticeGradient(cell: vec2f) -> vec2f {
    let a = TAU * hash12(cell);
    return vec2f(cos(a), sin(a));
}
// 2D gradient noise with analytic derivatives: vec3f(value, d/dx, d/dy)
fn gradientNoiseD2(p: vec2f) -> vec3f {
    let i = floor(p);
    let f = fract(p);
    let w = quintic2(f);
    let dw = quinticD2(f);
    let ga = latticeGradient(i);
    let gb = latticeGradient(i + vec2f(1.0, 0.0));
    let gc = latticeGradient(i + vec2f(0.0, 1.0));
    let gd = latticeGradient(i + vec2f(1.0, 1.0));
    let va = dot(ga, f);
    let vb = dot(gb, f - vec2f(1.0, 0.0));
    let vc = dot(gc, f - vec2f(0.0, 1.0));
    let vd = dot(gd, f - vec2f(1.0, 1.0));
    let k = va - vb - vc + vd;
    let value = va + w.x * (vb - va) + w.y * (vc - va) + w.x * w.y * k;
    let deriv = ga + w.x * (gb - ga) + w.y * (gc - ga) + w.x * w.y * (ga - gb - gc + gd)
              + dw * (vec2f(vb - va, vc - va) + w.yx * k);
    return vec3f(value, deriv);
}
fn gradientNoise2(p: vec2f) -> f32 { return gradientNoiseD2(p).x; }
fn latticeGradDot(cell: vec3f, corner: vec3f, f: vec3f) -> f32 {
    let g = hash33(cell + corner) * 2.0 - 1.0;
    return dot(g, f - corner);
}
fn gradientNoise3(p: vec3f) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let w = quintic3(f);
    let a = mix(mix(latticeGradDot(i, vec3f(0.0, 0.0, 0.0), f), latticeGradDot(i, vec3f(1.0, 0.0, 0.0), f), w.x),
                mix(latticeGradDot(i, vec3f(0.0, 1.0, 0.0), f), latticeGradDot(i, vec3f(1.0, 1.0, 0.0), f), w.x), w.y);
    let b = mix(mix(latticeGradDot(i, vec3f(0.0, 0.0, 1.0), f), latticeGradDot(i, vec3f(1.0, 0.0, 1.0), f), w.x),
                mix(latticeGradDot(i, vec3f(0.0, 1.0, 1.0), f), latticeGradDot(i, vec3f(1.0, 1.0, 1.0), f), w.x), w.y);
    return mix(a, b, w.z);
}
// fBm over 2D gradient noise, each octave rotated. octaves is a runtime count (at most 12):
// pass qi(lo, hi) to scale it with the quality
fn fbm2x(p: vec2f, octaves: i32, lacunarity: f32, persistence: f32) -> f32 {
    let rot = mat2x2f(0.8, 0.6, -0.6, 0.8);
    var pp = p;
    var sum = 0.0;
    var amp = 1.0;
    var norm = 0.0;
    for (var i = 0; i < 12; i++) {
        if (i >= octaves) { break; }
        sum += amp * gradientNoise2(pp);
        norm += amp;
        amp *= persistence;
        pp = lacunarity * (rot * pp) + vec2f(17.13, -3.71);
    }
    return 1.4 * sum / norm;
}
fn fbm2(p: vec2f, octaves: i32) -> f32 { return fbm2x(p, octaves, 2.01, 0.5); }
fn fbm3x(p: vec3f, octaves: i32, lacunarity: f32, persistence: f32) -> f32 {
    let rot = mat3x3f(0.00, 0.80, 0.60,
                      -0.80, 0.36, -0.48,
                      -0.60, -0.48, 0.64);
    var pp = p;
    var sum = 0.0;
    var amp = 1.0;
    var norm = 0.0;
    for (var i = 0; i < 12; i++) {
        if (i >= octaves) { break; }
        sum += amp * gradientNoise3(pp);
        norm += amp;
        amp *= persistence;
        pp = lacunarity * (rot * pp) + vec3f(17.13, -3.71, 5.29);
    }
    return sum / norm;
}
fn fbm3(p: vec3f, octaves: i32) -> f32 { return fbm3x(p, octaves, 2.01, 0.5); }
// ridged multifractal: sharp crests, detail gathers along the ridges
fn ridgedFbm2(p: vec2f, octaves: i32) -> f32 {
    let rot = mat2x2f(0.8, 0.6, -0.6, 0.8);
    var pp = p;
    var sum = 0.0;
    var amp = 0.5;
    var weight = 1.0;
    var norm = 0.0;
    for (var i = 0; i < 12; i++) {
        if (i >= octaves) { break; }
        var n = 1.0 - abs(gradientNoise2(pp) * 1.4);
        n *= n;
        sum += amp * n * weight;
        norm += amp;
        weight = clamp(n * 2.0, 0.0, 1.0);
        amp *= 0.5;
        pp = 2.01 * (rot * pp) + vec2f(17.13, -3.71);
    }
    return sum / norm;
}
// cellular noise: vec4f(F1, F2, nearest cell xy); jitter 0..1 (0 is a regular grid)
fn voronoi2(p: vec2f, jitter: f32) -> vec4f {
    let ip = floor(p);
    let fp = fract(p);
    var f1 = 8.0;
    var f2 = 8.0;
    var nearest = vec2f(0.0);
    for (var j = -1; j <= 1; j++) {
        for (var i = -1; i <= 1; i++) {
            let g = vec2f(f32(i), f32(j));
            let r = g + jitter * hash22(ip + g) - fp;
            let d = dot(r, r);
            if (d < f1) {
                f2 = f1;
                f1 = d;
                nearest = ip + g;
            } else if (d < f2) {
                f2 = d;
            }
        }
    }
    return vec4f(sqrt(f1), sqrt(f2), nearest);
}

// ---- common.glsl, camera.glsl ----
// rot2(a) * v rotates v counter-clockwise by a radians
fn rot2(a: f32) -> mat2x2f {
    let cs = normalize(vec2f(cos(a), sin(a)));
    return mat2x2f(cs.x, cs.y, -cs.y, cs.x);
}
fn cameraMatrix(ro: vec3f, ta: vec3f, roll: f32) -> mat3x3f {
    let w = normalize(ta - ro);
    let up = vec3f(sin(roll), cos(roll), 0.0);
    let uu = normalize(cross(w, up));
    let vv = cross(uu, w);
    return mat3x3f(uu, vv, w);
}
fn fovToFocal(fovDegrees: f32) -> f32 { return 1.0 / tan(radians(fovDegrees) * 0.5); }
fn cameraRay(cam: mat3x3f, uv: vec2f, focal: f32) -> vec3f { return normalize(cam * vec3f(uv, focal)); }
// uv = (2 fc - res) / res.y, so uv.y spans -1..1 and the aspect is kept
fn screenUV(fc: vec2f) -> vec2f { return (2.0 * fc - u.size) / u.size.y; }

// ---- intersect.glsl (Inigo Quilez intersectors); the vec2f is (near, far), -1 on a miss ----
fn iPlane(ro: vec3f, rd: vec3f, n: vec3f, h: f32) -> f32 {
    let denom = dot(rd, n);
    if (abs(denom) < 1e-8) { return -1.0; }
    return -(dot(ro, n) + h) / denom;
}
fn iSphere(ro: vec3f, rd: vec3f, c: vec3f, r: f32) -> vec2f {
    let oc = ro - c;
    let b = dot(oc, rd);
    let qc = oc - b * rd;
    var h = r * r - dot(qc, qc);
    if (h < 0.0) { return vec2f(-1.0); }
    h = sqrt(h);
    return vec2f(-b - h, -b + h);
}
fn iBox(ro: vec3f, rd: vec3f, b: vec3f) -> vec2f {
    let m = 1.0 / rd;
    let n = m * ro;
    let k = abs(m) * b;
    let t1 = -n - k;
    let t2 = -n + k;
    let tN = max(max(t1.x, t1.y), t1.z);
    let tF = min(min(t2.x, t2.y), t2.z);
    if (tN > tF || tF < 0.0) { return vec2f(-1.0); }
    return vec2f(tN, tF);
}

// ---- color.glsl ----
fn srgbToLinear(cin: vec3f) -> vec3f {
    let c = max(cin, vec3f(0.0));
    return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3f(2.4)), step(vec3f(0.04045), c));
}
// apply exactly once, after tonemapping
fn linearToSrgb(cin: vec3f) -> vec3f {
    let c = max(cin, vec3f(0.0));
    return mix(c * 12.92, 1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, step(vec3f(0.0031308), c));
}
// Oklab after Bjorn Ottosson (public domain / MIT)
fn linearSrgbToOklab(c: vec3f) -> vec3f {
    var lms = c * mat3x3f(0.4122214708, 0.5363325363, 0.0514459929,
                          0.2119034982, 0.6806995451, 0.1073969566,
                          0.0883024619, 0.2817188376, 0.6299787005);
    lms = sign(lms) * pow(abs(lms), vec3f(1.0 / 3.0));
    return lms * mat3x3f(0.2104542553, 0.7936177850, -0.0040720468,
                         1.9779984951, -2.4285922050, 0.4505937099,
                         0.0259040371, 0.7827717662, -0.8086757660);
}
fn oklabToLinearSrgb(lab: vec3f) -> vec3f {
    var lms = lab * mat3x3f(1.0, 0.3963377774, 0.2158037573,
                            1.0, -0.1055613458, -0.0638541728,
                            1.0, -0.0894841775, -1.2914855480);
    lms = lms * lms * lms;
    return lms * mat3x3f(4.0767416621, -3.3077115913, 0.2309699292,
                         -1.2684380046, 2.6097574011, -0.3413193965,
                         -0.0041960863, -0.7034186147, 1.7076147010);
}
fn mixOklab(a: vec3f, b: vec3f, t: f32) -> vec3f {
    return oklabToLinearSrgb(mix(linearSrgbToOklab(a), linearSrgbToOklab(b), t));
}

// ---- tonemap.glsl ----
// AgX after Troy Sobotka and Benjamin Wrensch (iolite), both MIT; mid grey 0.18 maps to about 0.5
fn tonemapAgX(cin: vec3f) -> vec3f {
    let inset = mat3x3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051,
                        0.0784335999999992, 0.878468636469772, 0.0784336,
                        0.0792237451477643, 0.0791661274605434, 0.879142973793104);
    let outset = mat3x3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438,
                         -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
                         -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
    let minEv = -12.47393;
    let maxEv = 4.026069;
    var c = inset * max(cin, vec3f(0.0));
    c = clamp((log2(max(c, vec3f(1e-10))) - minEv) / (maxEv - minEv), vec3f(0.0), vec3f(1.0));
    let x2 = c * c;
    let x4 = x2 * x2;
    c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
    c = outset * c;
    return pow(max(c, vec3f(0.0)), vec3f(2.2));
}
// Khronos PBR Neutral: leaves 0..0.76 almost untouched, compresses only the highlights
fn tonemapNeutral(cin: vec3f) -> vec3f {
    let startCompression = 0.76;
    let desaturation = 0.15;
    var c = max(cin, vec3f(0.0));
    let x = min(c.r, min(c.g, c.b));
    let offset = select(0.04, x - 6.25 * x * x, x < 0.08);
    c -= offset;
    let peak = max(c.r, max(c.g, c.b));
    if (peak < startCompression) { return c; }
    let d = 1.0 - startCompression;
    let newPeak = 1.0 - d * d / (peak + d - startCompression);
    c *= newPeak / peak;
    let g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
    return mix(c, vec3f(newPeak), g);
}

// ---- post.glsl: triangular-PDF dither of +-1 LSB. Add AFTER linearToSrgb. ----
fn ditherTPDF(fragCoord: vec2f, frame: f32) -> vec3f {
    let r = hash22(floor(fragCoord) + 7919.0 * f32(i32(frame) % 1024));
    return vec3f((r.x + r.y - 1.0) / 255.0);
}

// ---- pattern.glsl: triangle tile weights after Mikkelsen, hex-tiling 2022 ----
// Equilateral triangle holding p (unit edge). Each column: lattice id in xy, barycentric weight in z.
fn triangleTileWeights(p: vec2f) -> mat3x3f {
    let row = p.y * (2.0 / sqrt(3.0));
    let lattice = vec2f(p.x - 0.5 * row, row);
    let base = floor(lattice);
    let f = fract(lattice);
    var tip = vec2f(0.0);
    var weights = vec3f(1.0 - f.x - f.y, f.x, f.y);
    if (f.x + f.y > 1.0) {
        tip = vec2f(1.0);
        weights = vec3f(f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x);
    }
    return mat3x3f(vec3f(base + tip, weights.x),
                   vec3f(base + vec2f(1.0, 0.0), weights.y),
                   vec3f(base + vec2f(0.0, 1.0), weights.z));
}

// ── the 15 cells ─────────────────────────────────────────────────────────────

// ── noise_terrain_map (terrain) ──
fn ntm_height(p: vec2f, octaves: i32) -> f32 {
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
}
@fragment fn fs_noise_terrain_map(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(3.0, 9.0, u.k.x), mix(0.03, 0.25, u.k.y), mix(2.0, 6.0, u.k.z), mix(0.0, 360.0, u.k.w));
// source: gallery/noise-terrain-map.glsl (shader-skills 2e3d0b30, MIT gokayfem)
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
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);
}

// ── patinated_brass (material) ──
fn bp_rolledGrain(uv: vec2f) -> f32 {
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
}
@fragment fn fs_patinated_brass(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.8, 2.5, u.k.x), mix(2.0, 9.0, u.k.y), mix(0.0, 1.0, u.k.z), mix(0.0, 1.0, u.k.w));
// source: gallery/patinated-brass.glsl (shader-skills 2e3d0b30, MIT gokayfem)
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
  return vec4f(linearToSrgb(lit * u.exposure), 1.0);
}

// ── sdf_2d_poster (still) ──
fn sp_fill(d: f32, px: f32) -> f32 { return clamp(0.5 - d / px, 0.0, 1.0); }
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
}
@fragment fn fs_sdf_2d_poster(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.2, 0.5, u.k.x), mix(0.4, 1.8, u.k.y), mix(8.0, 30.0, u.k.z), mix(5.0, 13.0, u.k.w));
// source: gallery/sdf-2d-poster.glsl (shader-skills 2e3d0b30, MIT gokayfem)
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
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);
}

// ── comb_jelly (still) ──
fn cj_water(p: vec2f, layers: i32, time: f32) -> vec3f {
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
}
@fragment fn fs_comb_jelly(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.5, 5.0, u.k.x), mix(16.0, 48.0, u.k.y), mix(0.4, 2.0, u.k.z), mix(0.7, 1.3, u.k.w));
// source: gallery/comb-jelly.glsl (shader-skills 2e3d0b30, MIT gokayfem)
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
  return vec4f(linearToSrgb(tonemapNeutral(col * u.exposure)), 1.0);
}

// ── pigment_chamber (still) ──
const PC_ORB: vec3f = vec3f(-0.23, -0.39, -0.29);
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
}
@fragment fn fs_pigment_chamber(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.0, 2.5, u.k.x), mix(-0.6, 0.6, u.k.y), mix(0.4, 0.75, u.k.z), mix(0.8, 3.0, u.k.w));
// source: gallery/pigment-chamber.glsl (shader-skills 2e3d0b30, MIT gokayfem)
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
  return vec4f(linearToSrgb(tonemapAgX(col * kv.w * u.exposure)), 1.0);
}

// ── streamline_press (abstract) ──
fn st_flow(p: vec2f, radius: f32) -> vec2f {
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
}
@fragment fn fs_streamline_press(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.25, 0.5, u.k.x), mix(12.0, 44.0, u.k.y), mix(0.0, 4.0, u.k.z), mix(0.04, 0.16, u.k.w));
// source: gallery/streamline-press.glsl (shader-skills 2e3d0b30, MIT gokayfem)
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
  return vec4f(linearToSrgb(col * u.exposure), 1.0);
}

// ── woodland_edge (terrain) ──
struct WlStand { rootCover: f32, shade: f32, alpha: f32, crown: vec3f }
fn wl_bank(p: vec2f) -> f32 {
  let centre = 1.1 * sin(0.52 * p.y) + 0.32 * sin(1.47 * p.y + 0.5);
  return abs(p.x - centre);
}
fn wl_damp(p: vec2f, bankWidth: f32) -> f32 {
  return 1.0 - smoothstep(0.32, 0.32 + bankWidth, wl_bank(p));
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
}
@fragment fn fs_woodland_edge(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(5.0, 12.0, u.k.x), mix(0.4, 1.6, u.k.y), mix(0.7, 2.6, u.k.z), mix(0.0, 3.0, u.k.w));
// source: gallery/woodland-edge.glsl (shader-skills 2e3d0b30, MIT gokayfem)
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
  return vec4f(linearToSrgb(col * u.exposure), 1.0);
}

// ── tide_observatory (sky) ──
fn td_lunar(xy: vec2f, lightDirection: vec3f) -> f32 {
  let r2 = dot(xy, xy);
  if (r2 > 1.0) { return 0.0; }
  let normal = vec3f(xy, sqrt(max(1.0 - r2, 0.0)));
  return max(dot(normal, lightDirection), 0.0);
}
fn td_land(x: f32) -> f32 {
  return -0.44 + 0.14 * sin(2.1 * x + 0.7) + 0.06 * sin(7.2 * x) + 0.035 * fbm2(vec2f(x * 7.0, 2.4), 4);
}
@fragment fn fs_tide_observatory(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(17.0, 23.5, u.k.x), mix(0.0, 1.0, u.k.y), mix(0.0, 1.0, u.k.z), mix(-0.82, -0.55, u.k.w));
// source: gallery/tide-observatory.glsl (shader-skills 2e3d0b30, MIT gokayfem)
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
  return vec4f(linearToSrgb(tonemapNeutral(col * u.exposure)), 1.0);
}

// ── pattern_swatches (material) ──
fn ps_mod2(x: vec2f, y: vec2f) -> vec2f { return x - y * floor(x / y); }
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
fn ps_dot2(v: vec2f) -> f32 { return dot(v, v); }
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
}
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
}
@fragment fn fs_pattern_swatches(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(1.0, 5.0, u.k.x), mix(0.01, 0.08, u.k.y), mix(3.0, 8.0, u.k.z), mix(6.0, 24.0, u.k.w));
// source: gallery/pattern-swatches.glsl (shader-skills 2e3d0b30, MIT gokayfem)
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
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);
}

// ── banded_agate (material) ──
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
}
@fragment fn fs_banded_agate(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(12.0, 40.0, u.k.x), mix(0.4, 2.2, u.k.y), mix(8.0, 30.0, u.k.z), mix(0.0, 0.4, u.k.w));
// source: gallery/banded-agate.glsl (shader-skills 2e3d0b30, MIT gokayfem)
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
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);
}

// ── kelp_passage (water) ──
fn kp_mod2(x: f32) -> f32 { return x - 2.0 * floor(x * 0.5); }
fn kp_segment(p: vec2f, a: vec2f, b: vec2f) -> f32 {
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
}
fn kp_bend(heightFraction: f32, amplitude: f32, phase: f32) -> f32 {
  let h = clamp(heightFraction, 0.0, 1.0);
  return amplitude * h * h * (0.72 * sin(phase - 2.4 * h) + 0.28 * sin(1.7 * phase + 3.1 * h));
}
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
}
@fragment fn fs_kelp_passage(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.0, 1.6, u.k.x), mix(0.0, 1.6, u.k.y), mix(0.0, 3.0, u.k.z), mix(0.0, 18.0, u.k.w));
// source: gallery/kelp-passage.glsl (shader-skills 2e3d0b30, MIT gokayfem)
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
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);
}

// ── morpho (still) ──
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
}
@fragment fn fs_morpho(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.0, 1.6, u.k.x), mix(40.0, 160.0, u.k.y), mix(120.0, 230.0, u.k.z), mix(0.4, 3.0, u.k.w));
// source: gallery/morpho.glsl (shader-skills 2e3d0b30, MIT gokayfem)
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
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);
}

// ── cloudline_forest (sky) ──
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
}
@fragment fn fs_cloudline_forest(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.0, 1.4, u.k.x), mix(-1.2, 1.0, u.k.y), mix(0.0, 0.4, u.k.z), mix(0.5, 5.0, u.k.w));
// source: gallery/cloudline-forest.glsl (shader-skills 2e3d0b30, MIT gokayfem)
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
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);
}

// ── noise_progression (abstract) ──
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
}
@fragment fn fs_noise_progression(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(2.0, 10.0, u.k.x), mix(1.0, 7.0, u.k.y), mix(0.0, 1.0, u.k.z), mix(0.3, 3.0, u.k.w));
// source: gallery/noise-progression.glsl (shader-skills 2e3d0b30, MIT gokayfem)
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
  return vec4f(col * u.exposure + ditherTPDF(fc, u.frame), 1.0);
}

// ── lensed_disk (sky) ──
fn ld_orbitRate(s: vec2f) -> vec2f { return vec2f(s.y, 1.5 * s.x * s.x - s.x); }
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
}
@fragment fn fs_lensed_disk(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.04, 0.7, u.k.x), mix(0.4, 3.0, u.k.y), mix(0.0, 2.5, u.k.z), mix(3500.0, 9000.0, u.k.w));
// source: gallery/lensed-disk.glsl (shader-skills 2e3d0b30, MIT gokayfem)
  // single-pass path only: the camera transfer is traced and shaded in this one fragment (no bake texture)
  let tr = ld_transfer(fc, kv.x, 120 + i32(round(100.0 * clamp((q - 0.5) * 2.0, 0.0, 1.0))));
  var col = vec3f(0.0);
  if (tr.w > 1.5) {
    col = ld_diskLight(vec3f(tr.x, 0.0, tr.y), tr.z, time * kv.z, kv.w);
  } else if (tr.w > 0.5) {
    col = ld_stars(tr.xyz);
  }
  let o = linearToSrgb(tonemapAgX(kv.y * col * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);
}
