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

// ── the 24 cells ─────────────────────────────────────────────────────────────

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

// ── raymarch_sdf (still) ──
const RS_SUN_COLOR = vec3f(3.2, 2.8, 2.3);
const RS_SKY_FILL = vec3f(0.35, 0.45, 0.6);
const RS_GROUND_FILL = vec3f(0.18, 0.15, 0.12);
struct RS_Mat { albedo: vec3f, rough: f32, metal: f32 }
fn rs_sdSphere(p: vec3f, r: f32) -> f32 { return length(p) - r; }
fn rs_sdRoundBox(p: vec3f, b: vec3f, r: f32) -> f32 {
  let qq = abs(p) - b + vec3f(r);
  return length(max(qq, vec3f(0.0))) + min(max(qq.x, max(qq.y, qq.z)), 0.0) - r;
}
fn rs_sdTorus(p: vec3f, t: vec2f) -> f32 {
  let qq = vec2f(length(p.xz) - t.x, p.y);
  return length(qq) - t.y;
}
fn rs_smin(a: f32, b: f32, k: f32) -> f32 {
  let h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
fn rs_smax(a: f32, b: f32, k: f32) -> f32 { return -rs_smin(-a, -b, k); }
// smooth union that also returns the blend weight: (distance, weight)
fn rs_sminBlend(a: f32, b: f32, k: f32) -> vec2f {
  let h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return vec2f(mix(b, a, h) - k * h * (1.0 - h), h);
}
// (distance, material id): integer part = material, fraction = glaze blend weight
fn rs_map(p: vec3f, blend: f32) -> vec2f {
  var res = vec2f(p.y, 1.0);
  let plinth = rs_sdRoundBox(p - vec3f(0.0, 0.3, 0.0), vec3f(0.9, 0.3, 0.9), 0.04);
  if (plinth < res.x) { res = vec2f(plinth, 2.0); }
  var q = p - vec3f(0.0, 1.0, 0.0);
  let qxz = rot2(0.6) * q.xz;
  q = vec3f(qxz.x, q.y, qxz.y);
  let block = rs_sdRoundBox(q, vec3f(0.32, 0.38, 0.32), 0.08);
  let ball = rs_sdSphere(q - vec3f(0.16, 0.44, 0.05), 0.3);
  var blob = rs_sminBlend(block, ball, blend);
  blob.x = rs_smax(blob.x, -rs_sdTorus(q - vec3f(0.0, -0.08, 0.0), vec2f(0.4, 0.05)), 0.04);
  if (blob.x < res.x) { res = vec2f(blob.x, 3.0 + 0.99 * blob.y); }
  var r = p - vec3f(-0.45, 0.8, -0.5);
  let ryz = rot2(1.25) * r.yz;
  r = vec3f(r.x, ryz.x, ryz.y);
  let ring = rs_sdTorus(r, vec2f(0.17, 0.035));
  if (ring < res.x) { res = vec2f(ring, 4.0); }
  return res;
}
// returns (t, material id, steps) with t = -1 on a miss
fn rs_march(ro: vec3f, rd: vec3f, steps: i32, blend: f32) -> vec3f {
  var t = 0.1;
  for (var i = 0; i < 100; i++) {
    if (i >= steps) { break; }
    let h = rs_map(ro + rd * t, blend);
    if (abs(h.x) < max(0.0002 * t, 1e-5)) { return vec3f(t, h.y, f32(i)); }
    t += h.x;
    if (t > 30.0) { break; }
  }
  return vec3f(-1.0, -1.0, f32(steps));
}
fn rs_normal(p: vec3f, eps: f32, blend: f32) -> vec3f {
  var n = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let e = 0.5773 * (2.0 * vec3f(f32(((i + 3) >> 1) & 1), f32((i >> 1) & 1), f32(i & 1)) - vec3f(1.0));
    n += e * rs_map(p + e * eps, blend).x;
  }
  return normalize(n);
}
fn rs_softShadow(ro: vec3f, rd: vec3f, tmin: f32, tmax: f32, k: f32, steps: i32, blend: f32) -> f32 {
  var res = 1.0;
  var t = tmin;
  var ph = 1e10;
  for (var i = 0; i < 32; i++) {
    if (i >= steps) { break; }
    let h = rs_map(ro + rd * t, blend).x;
    if (h < 0.0001) { return 0.0; }
    let y = h * h / (2.0 * ph);
    let d = sqrt(max(h * h - y * y, 0.0));
    res = min(res, k * d / max(t - y, 1e-4));
    ph = h;
    t += clamp(h, 0.005, 0.5);
    if (res < 0.001 || t > tmax) { break; }
  }
  res = clamp(res, 0.0, 1.0);
  return res * res * (3.0 - 2.0 * res);
}
fn rs_ao(p: vec3f, n: vec3f, scale: f32, blend: f32) -> f32 {
  var occ = 0.0;
  var weight = 1.0;
  for (var i = 0; i < 5; i++) {
    let h = 0.01 + scale * f32(i) / 4.0;
    let d = rs_map(p + h * n, blend).x;
    occ += (h - d) * weight;
    weight *= 0.95;
  }
  return clamp(1.0 - 3.0 * occ / max(scale / 0.12, 1e-3), 0.0, 1.0);
}
fn rs_fresnel(uu: f32, f0: vec3f) -> vec3f {
  let m = clamp(1.0 - uu, 0.0, 1.0);
  let m2 = m * m;
  return f0 + (vec3f(1.0) - f0) * (m2 * m2 * m);
}
fn rs_ggx(NoH: f32, alpha: f32) -> f32 {
  let a2 = alpha * alpha;
  let d = NoH * NoH * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d);
}
fn rs_smith(NoV: f32, NoL: f32, alpha: f32) -> f32 {
  let a2 = alpha * alpha;
  let gv = NoL * sqrt(NoV * NoV * (1.0 - a2) + a2);
  let gl = NoV * sqrt(NoL * NoL * (1.0 - a2) + a2);
  return 0.5 / max(gv + gl, 1e-6);
}
fn rs_specularGGX(n: vec3f, v: vec3f, l: vec3f, roughness: f32, f0: vec3f) -> vec3f {
  let h = normalize(v + l);
  let NoL = clamp(dot(n, l), 0.0, 1.0);
  let NoV = max(dot(n, v), 1e-4);
  let NoH = clamp(dot(n, h), 0.0, 1.0);
  let VoH = clamp(dot(v, h), 0.0, 1.0);
  let r = max(roughness, 0.045);
  let alpha = r * r;
  return PI * rs_ggx(NoH, alpha) * rs_smith(NoV, NoL, alpha) * rs_fresnel(VoH, f0) * NoL;
}
fn rs_shadePBR(n: vec3f, v: vec3f, l: vec3f, albedo: vec3f, roughness: f32, metallic: f32) -> vec3f {
  let f0 = mix(vec3f(0.04), albedo, metallic);
  let NoL = clamp(dot(n, l), 0.0, 1.0);
  let F = rs_fresnel(max(dot(n, v), 0.0), f0);
  let diffuse = albedo * (1.0 - metallic) * (vec3f(1.0) - F) * NoL;
  return diffuse + rs_specularGGX(n, v, l, roughness, f0);
}
// split-sum environment specular (Karis 2014, after Lazarov)
fn rs_envBRDF(f0: vec3f, NoV: f32, roughness: f32) -> vec3f {
  let r = roughness * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
  let a = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  let ab = vec2f(-1.04, 1.04) * a + r.zw;
  return f0 * ab.x + vec3f(ab.y);
}
fn rs_simpleSky(rd: vec3f, sunDir: vec3f) -> vec3f {
  let y = max(rd.y, 0.0);
  var col = mix(vec3f(0.62, 0.74, 0.88), vec3f(0.12, 0.28, 0.62), pow(y, 0.5));
  col = mix(col, vec3f(0.28, 0.26, 0.24), 1.0 - smoothstep(-0.08, 0.0, rd.y));
  let mu = max(dot(rd, sunDir), 0.0);
  col += vec3f(1.0, 0.75, 0.45) * (0.25 * pow(mu, 8.0) + 0.6 * pow(mu, 64.0) + 2.0 * pow(mu, 512.0));
  return col;
}
fn rs_triangleWave(x: vec2f) -> vec2f { return vec2f(1.0) - 2.0 * abs(fract(x * 0.5) - vec2f(0.5)); }
// box-filtered checker, footprint w from the ray's pixel size (no derivatives)
fn rs_filteredChecker(p: vec2f, w0: vec2f) -> f32 {
  let w = max(w0, vec2f(1e-4));
  let i = (rs_triangleWave(p + 0.5 * w) - rs_triangleWave(p - 0.5 * w)) / w;
  return 0.5 - 0.5 * i.x * i.y;
}
fn rs_material(id: f32, p: vec3f, footprint: f32) -> RS_Mat {
  var m: RS_Mat;
  let k = floor(id);
  m.rough = 0.5;
  m.metal = 0.0;
  if (k == 1.0) {
    let checker = rs_filteredChecker(p.xz * 2.0, vec2f(footprint * 2.0));
    m.albedo = mix(vec3f(0.30, 0.28, 0.26), vec3f(0.42, 0.40, 0.37), checker);
    m.rough = 0.7;
  } else if (k == 2.0) {
    m.albedo = vec3f(0.55, 0.53, 0.5);
    m.rough = 0.85;
  } else if (k == 3.0) {
    let w = fract(id) / 0.99;
    m.albedo = mixOklab(srgbToLinear(vec3f(0.95, 0.45, 0.25)), srgbToLinear(vec3f(0.15, 0.55, 0.6)), w);
    m.rough = 0.25;
  } else {
    m.albedo = vec3f(1.0, 0.78, 0.34);
    m.rough = 0.2;
    m.metal = 1.0;
  }
  return m;
}
@fragment fn fs_raymarch_sdf(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.04, 0.6, u.k.x), mix(0.15, 1.3, u.k.y), mix(1.6, 3.4, u.k.z), mix(0.5, 2.0, u.k.w));
// source: gallery/raymarch-sdf.glsl (shader-skills 2e3d0b30, MIT gokayfem)
  let sunDir = normalize(vec3f(0.7, kv.y, -0.4));
  let steps = qi(36, 100);
  let shSteps = qi(14, 32);
  let uv = screenUV(fc);
  let an = 0.35 * time;
  let ro = vec3f(3.4 * sin(an), 1.9, -3.4 * cos(an));
  let cam = cameraMatrix(ro, vec3f(0.0, 0.85, 0.0), 0.0);
  let rd = cameraRay(cam, uv, kv.z);
  let sky = rs_simpleSky(rd, sunDir);
  var col = sky;
  let hit = rs_march(ro, rd, steps, kv.x);
  if (hit.x >= 0.0) {
    let t = hit.x;
    let p = ro + rd * t;
    let n = rs_normal(p, 0.0005 * t, kv.x);
    let v = -rd;
    let mt = rs_material(hit.y, p, t * 2.0 / (u.size.y * kv.z));
    let sha = rs_softShadow(p + n * 0.002, sunDir, 0.01, 8.0, 12.0, shSteps, kv.x);
    let ao = rs_ao(p, n, 0.15, kv.x);
    let refl = reflect(rd, n);
    let f0 = mix(vec3f(0.04), mt.albedo, mt.metal);
    let key = rs_shadePBR(n, v, sunDir, mt.albedo, mt.rough, mt.metal) * RS_SUN_COLOR * sha;
    let fill = mt.albedo * (1.0 - mt.metal) * mix(RS_GROUND_FILL, RS_SKY_FILL, 0.5 + 0.5 * n.y) * ao;
    let spec = rs_envBRDF(f0, max(dot(n, v), 0.0), mt.rough) * rs_simpleSky(refl, sunDir) * ao * smoothstep(-0.1, 0.3, refl.y);
    let bounceDir = normalize(vec3f(-sunDir.x, 0.0, -sunDir.z));
    let bounce = mt.albedo * (1.0 - mt.metal) * vec3f(0.25, 0.18, 0.12) * clamp(dot(n, bounceDir), 0.0, 1.0) * ao;
    let lit = key + fill + spec + bounce;
    col = mix(lit, sky, 1.0 - exp(-t * 0.02));
  }
  let o = linearToSrgb(tonemapAgX(col * kv.w * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);
}

// ── volumetric_clouds (sky) ──
const VC_SUN_COLOR = vec3f(6.0, 5.2, 4.2);
const VC_BOTTOM: f32 = 1.5;
const VC_TOP: f32 = 3.2;
fn vc_density(p: vec3f, octaves: i32, coverage: f32, dens: f32, wind: f32, tm: f32) -> f32 {
  let h = (p.y - VC_BOTTOM) / (VC_TOP - VC_BOTTOM);
  if (h < 0.0 || h > 1.0) { return 0.0; }
  let profile = smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.45, 1.0, h));
  let qq = p * 0.55 + vec3f(tm * wind, 0.0, 0.0);
  let n = 0.5 + 0.5 * fbm3x(qq, octaves, 2.02, 0.5);
  let d = clamp((n * profile - (1.0 - coverage)) / coverage, 0.0, 1.0);
  return d * dens;
}
fn vc_phaseHG(mu: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-6), 1.5));
}
fn vc_phaseDualHG(mu: f32, gF: f32, gB: f32, w: f32) -> f32 { return mix(vc_phaseHG(mu, gB), vc_phaseHG(mu, gF), w); }
// Beer-Powder (Schneider): 2 e^-d (1 - e^-2d)
fn vc_beerPowder(d: f32) -> f32 { return 2.0 * exp(-d) * (1.0 - exp(-2.0 * d)); }
fn vc_simpleSky(rd: vec3f, sunDir: vec3f) -> vec3f {
  let y = max(rd.y, 0.0);
  var col = mix(vec3f(0.62, 0.74, 0.88), vec3f(0.12, 0.28, 0.62), pow(y, 0.5));
  col = mix(col, vec3f(0.28, 0.26, 0.24), 1.0 - smoothstep(-0.08, 0.0, rd.y));
  let mu = max(dot(rd, sunDir), 0.0);
  col += vec3f(1.0, 0.75, 0.45) * (0.25 * pow(mu, 8.0) + 0.6 * pow(mu, 64.0) + 2.0 * pow(mu, 512.0));
  return col;
}
// sun disk with limb darkening (Neckel 1996)
fn vc_sunDisk(rd: vec3f, sunDir: vec3f, angularRadius: f32, pixelAngle: f32) -> vec3f {
  let ang = acos(clamp(dot(rd, sunDir), -1.0, 1.0));
  let edge = 1.0 - smoothstep(angularRadius - pixelAngle, angularRadius + pixelAngle, ang);
  let r = clamp(ang / angularRadius, 0.0, 1.0);
  let muLimb = sqrt(max(1.0 - r * r, 0.0));
  return edge * pow(vec3f(muLimb), vec3f(0.397, 0.503, 0.652));
}
@fragment fn fs_volumetric_clouds(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.2, 0.7, u.k.x), mix(4.0, 14.0, u.k.y), mix(0.05, 0.6, u.k.z), mix(0.0, 0.3, u.k.w));
// source: gallery/volumetric-clouds.glsl (shader-skills 2e3d0b30, MIT gokayfem)
  let sunDir = normalize(vec3f(0.6, kv.z, -0.75));
  let uv = screenUV(fc);
  let ro = vec3f(0.0, 0.3, 0.0);
  let cam = cameraMatrix(ro, ro + vec3f(0.35, 0.32, -1.0), 0.0);
  let rd = cameraRay(cam, uv, 1.6);
  let sky = vc_simpleSky(rd, sunDir) * 1.2;
  var col = sky + VC_SUN_COLOR * vc_sunDisk(rd, sunDir, 0.03, 2.0 / (u.size.y * 1.6));
  if (rd.y > 0.01) {
    let t0 = (VC_BOTTOM - ro.y) / rd.y;
    let t1 = min((VC_TOP - ro.y) / rd.y, 30.0);
    if (t1 > t0) {
      let steps = qi(14, 40);
      let lightSteps = qi(2, 5);
      let octMain = qi(2, 5);
      let octLight = qi(2, 3);
      let dt = (t1 - t0) / f32(steps);
      var t = t0 + dt * fract(52.9829189 * fract(dot(floor(fc) + vec2f(5.588238 * (u.frame % 64.0)), vec2f(0.06711056, 0.00583715))));
      let mu = dot(rd, sunDir);
      let phase = 4.0 * PI * vc_phaseDualHG(mu, 0.75, -0.25, 0.75);
      var radiance = vec3f(0.0);
      var trans = vec3f(1.0);
      for (var i = 0; i < 40; i++) {
        if (i >= steps) { break; }
        let p = ro + rd * t;
        let sigma = vc_density(p, octMain, kv.x, kv.y, kv.w, time);
        if (sigma > 0.001) {
          var depth = 0.0;
          for (var j = 0; j < 5; j++) {
            if (j >= lightSteps) { break; }
            depth += vc_density(p + sunDir * (0.1 + 0.25 * f32(j)), octLight, kv.x, kv.y, kv.w, time) * 0.25;
          }
          depth = depth * (5.0 / f32(lightSteps));
          let h = (p.y - VC_BOTTOM) / (VC_TOP - VC_BOTTOM);
          let sunLight = VC_SUN_COLOR * phase * mix(exp(-depth), vc_beerPowder(depth), 0.5 - 0.5 * mu);
          let ambient = vec3f(0.22, 0.28, 0.38) * (0.3 + 0.7 * h);
          let sigT = vec3f(sigma);
          let inScatter = sigma * (sunLight + ambient);
          let stepT = exp(-sigT * dt);
          let integral = (inScatter - inScatter * stepT) / max(sigT, vec3f(1e-7));
          radiance += trans * integral;
          trans *= stepT;
        }
        if (trans.x < 0.01) { break; }
        t += dt;
      }
      let fade = exp(-0.04 * max(t0, 0.0));
      col = mix(col, col * trans + radiance, fade);
    }
  }
  let o = linearToSrgb(tonemapAgX(col * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);
}

// ── ribbed_wreck (water) ──
fn rw_mod(x: f32, y: f32) -> f32 { return x - y * floor(x / y); }
fn rw_sdBox(p: vec3f, b: vec3f) -> f32 {
  let qq = abs(p) - b;
  return length(max(qq, vec3f(0.0))) + min(max(qq.x, max(qq.y, qq.z)), 0.0);
}
fn rw_sdCapsule(p: vec3f, a: vec3f, b: vec3f, r: f32) -> f32 {
  let pa = p - a;
  let ba = b - a;
  let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
fn rw_sandHeight(p: vec2f) -> f32 { return -0.60 + 0.12 * sin(0.86 * p.x - 0.42 * p.y) + 0.042 * sin(3.1 * p.y + 0.4 * p.x); }
// (distance, material): 0 sand, 1 timber
fn rw_map(p: vec3f) -> vec2f {
  let nearest = vec2f((p.y - rw_sandHeight(p.xz)) * 0.93, 0.0);
  let qxy = rot2(0.19) * p.xy;
  let q = vec3f(qxy.x, qxy.y, p.z);
  let bound = rw_sdBox(q - vec3f(0.0, 0.32, 0.0), vec3f(1.25, 1.3, 2.75));
  if (bound > 0.22) { return vec2f(min(bound, nearest.x), nearest.y); }
  let taper = 1.0 - 0.60 * pow(clamp(abs(q.z) / 2.5, 0.0, 1.0), 2.0);
  let hull = q.xy - vec2f(0.0, 0.98);
  let ring = abs(length(vec2f(hull.x / taper, hull.y * 0.74)) - 1.0) * min(taper, 1.0) - 0.054;
  let rib = abs(rw_mod(q.z + 0.18, 0.36) - 0.18) - 0.055;
  let brokenTop = 0.83 + 0.23 * sin(4.2 * floor(q.z / 0.36 + 0.5) + sign(q.x));
  let frame = max(max(ring, rib), max(q.y - brokenTop, abs(q.z) - 2.5));
  let plank = abs(rw_mod(q.y + 0.10, 0.20) - 0.10) - 0.081;
  let shell = max(max(ring - 0.016, plank), max(q.y - select(0.42, 0.12, q.x < 0.0), abs(q.z) - 2.42));
  let timber = min(frame, shell);
  let mast = rw_sdCapsule(q, vec3f(0.0, -0.25, -0.57), vec3f(0.52, 1.43, -0.93), 0.075);
  let yard = rw_sdCapsule(q, vec3f(-0.42, 0.96, -0.88), vec3f(1.04, 0.85, -0.66), 0.045);
  let d = 0.70 * min(timber, min(mast, yard));
  if (d < nearest.x) { return vec2f(d, 1.0); }
  return nearest;
}
// procedural caustic filaments, footprint in pattern units
fn rw_causticLace(p: vec2f, tm: f32, footprint: f32) -> f32 {
  let qq = p + 0.22 * vec2f(sin(1.7 * p.y + tm), cos(1.3 * p.x - 0.7 * tm));
  let f = sin(2.9 * qq.x + qq.y) + 0.80 * sin(2.6 * qq.y - 1.2 * qq.x);
  let width = clamp(2.0 * footprint, 0.015, 0.30);
  let line = 1.0 - smoothstep(0.055, 0.055 + width, abs(f));
  return mix(line, 0.085, smoothstep(0.08, 0.32, footprint));
}
// screen-filtered fBm, footprint in lattice cells (PBRT-style band fade)
fn rw_fbmLod(p0: vec2f, octaves: i32, footprint: f32) -> f32 {
  let count = clamp(octaves, 0, 12);
  if (count == 0) { return 0.0; }
  var p = p0;
  var width = max(footprint, 0.0);
  var sum = 0.0;
  var amplitude = 1.0;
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
@fragment fn fs_ribbed_wreck(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.1, 1.5, u.k.x), mix(0.0, 1.0, u.k.y), mix(0.05, 0.45, u.k.z), mix(0.0, 3.0, u.k.w));
// source: gallery/ribbed-wreck.glsl (shader-skills 2e3d0b30, MIT gokayfem)
  let uv = screenUV(fc);
  let a = kv.x + 0.05 * sin(time * 0.19);
  let ro = vec3f(4.5 * cos(a), 2.4 - 1.8 * kv.y, 4.5 * sin(a));
  let rd = cameraRay(cameraMatrix(ro, vec3f(0.0, 0.18, 0.0), 0.035), uv, 1.65);
  let water = mix(vec3f(0.006, 0.052, 0.092), vec3f(0.055, 0.24, 0.27), smoothstep(-0.6, 0.5, rd.y));
  var col = water;
  let steps = qi(28, 64);
  var t = 0.02;
  for (var i = 0; i < 64; i++) {
    if (i >= steps) { break; }
    let p = ro + t * rd;
    let h = rw_map(p);
    if (h.x < 0.001 + 0.0004 * t) {
      let e = vec2f(0.002, 0.0);
      let n = normalize(vec3f(rw_map(p + e.xyy).x - rw_map(p - e.xyy).x,
                              rw_map(p + e.yxy).x - rw_map(p - e.yxy).x,
                              rw_map(p + e.yyx).x - rw_map(p - e.yyx).x));
      let fpx = 2.0 * t / (1.65 * u.size.y);
      let caustic = rw_causticLace(2.2 * p.xz + vec2f(0.42 * p.y), time * 0.43, 2.2 * fpx);
      var base = vec3f(0.31, 0.39, 0.30) * (0.85 + 0.15 * sin(19.0 * p.z + 2.3 * sin(2.0 * p.x)));
      if (h.y > 0.5) {
        let grain = rw_fbmLod(vec2f(p.z * 2.0, p.y * 28.0 + p.x * 7.0), 4, fpx * 28.0);
        base = mix(vec3f(0.075, 0.042, 0.024), vec3f(0.32, 0.18, 0.084), 0.5 + 0.5 * grain);
        base = mix(base, vec3f(0.09, 0.18, 0.09), 0.38 * smoothstep(0.32, 0.84, n.y));
      }
      let lit = base * (0.22 + max(dot(n, normalize(vec3f(-0.3, 0.84, -0.32))), 0.0) * (1.05 + 1.5 * caustic));
      col = mix(water, lit, exp(-kv.z * vec3f(1.45, 0.90, 0.74) * t));
      break;
    }
    t += max(h.x, 0.001);
    if (t > 18.0) { break; }
  }
  // light shafts: integrate the caustic pattern along the visible segment
  let nShaft = qi(4, 8);
  let span = min(t, 12.0);
  var shaft = 0.0;
  for (var j = 0; j < 8; j++) {
    if (j >= nShaft) { break; }
    let s = (f32(j) + 0.5) * span / f32(nShaft);
    let qq = ro + s * rd;
    shaft += exp(-0.27 * s) * rw_causticLace(0.85 * qq.xz + qq.y * vec2f(0.24, 0.10), 0.22 * time, 0.07) * span / f32(nShaft);
  }
  col += kv.w * shaft * vec3f(0.035, 0.065, 0.058);
  return vec4f(linearToSrgb(tonemapNeutral(col)), 1.0);
}

// ── sponge_shelf (water) ──
fn ss_mod(x: f32, y: f32) -> f32 { return x - y * floor(x / y); }
fn ss_seabed(p: vec2f) -> f32 { return -0.50 + 0.09 * sin(p.x * 2.0) + 0.07 * sin(1.8 * p.y + p.x); }
// (distance, material): 0 silt, 1..2 sponge with a per-barrel hue
fn ss_field(p: vec3f) -> vec2f {
  var best = vec2f((p.y - ss_seabed(p.xz)) * 0.9, 0.0);
  let spacing = 1.55;
  let id = floor(p.xz / spacing);
  let h = hash32(id);
  let root = (id + vec2f(0.42) + 0.16 * h.xy) * spacing;
  let y = p.y - ss_seabed(root);
  let height = 0.43 + 1.18 * h.z;
  let t = clamp(y / height, 0.0, 1.0);
  let q = p.xz - root - vec2f(0.13, -0.055) * t * t;
  let angle = atan2(q.y, q.x + 1e-7);
  var radius = (0.16 + 0.15 * h.y) * (0.62 + 0.42 * t) + 0.088 * sin(PI * t);
  radius += 0.018 * sin(7.0 * angle + 2.2 * t) * smoothstep(0.08, 0.24, length(q));
  let rim = height + 0.048 * sin(3.0 * angle + 4.0 * h.x) + 0.023 * sin(7.0 * angle);
  let radial = length(q);
  let outer = max(radial - radius, max(-y, y - rim));
  let inner = max(radial - (radius - 0.043), 0.12 - y);
  let d = 0.56 * max(outer, -inner);
  if (d < best.x) { best = vec2f(d, 1.0 + h.x); }
  // every barrel sits inside its tile, so a positive guard lets rays cross the seams
  let edge = vec2f(0.5 * spacing) - abs(vec2f(ss_mod(p.x, spacing), ss_mod(p.z, spacing)) - vec2f(0.5 * spacing));
  best.x = min(best.x, min(edge.x, edge.y) + 0.07);
  return best;
}
@fragment fn fs_sponge_shelf(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.0, 3.0, u.k.x), mix(0.6, 1.8, u.k.y), mix(0.3, 3.0, u.k.z), mix(-1.2, 1.2, u.k.w));
// source: gallery/sponge-shelf.glsl (shader-skills 2e3d0b30, MIT gokayfem)
  let uv = screenUV(fc);
  let ro = vec3f(1.12, kv.y, 3.23 + 0.12 * sin(0.32 * time));
  let rd = cameraRay(cameraMatrix(ro, vec3f(0.65, 0.42, 0.0), 0.04), uv, 1.65);
  let water = mix(vec3f(0.012, 0.022, 0.065), vec3f(0.034, 0.17, 0.19), smoothstep(-0.38, 0.5, rd.y));
  let light = normalize(vec3f(-0.55 * cos(kv.w) + 0.32 * sin(kv.w), 0.75, 0.32 * cos(kv.w) + 0.55 * sin(kv.w)));
  var col = water;
  let steps = qi(30, 64);
  var t = 0.03;
  for (var i = 0; i < 64; i++) {
    if (i >= steps) { break; }
    let p = ro + t * rd;
    let hit = ss_field(p);
    if (hit.x < 0.0015 + 0.0003 * t) {
      let e = vec2f(0.002, 0.0);
      let n = normalize(vec3f(ss_field(p + e.xyy).x - ss_field(p - e.xyy).x,
                              ss_field(p + e.yxy).x - ss_field(p - e.yxy).x,
                              ss_field(p + e.yyx).x - ss_field(p - e.yyx).x));
      let grain = 0.5 + 0.5 * gradientNoise3(p * 14.0);
      var base = mix(vec3f(0.05, 0.07, 0.12), vec3f(0.14, 0.11, 0.16), grain);
      if (hit.y > 0.5) {
        let cellId = floor(p.xz / 1.55);
        let root = (cellId + vec2f(0.42) + 0.16 * hash32(cellId).xy) * 1.55;
        var surface = vec2f(atan2(p.z - root.y, p.x - root.x + 1e-7) * 3.82, p.y * 13.0);
        surface.x += 0.5 * ss_mod(floor(surface.y), 2.0);
        let pore = fract(surface) - vec2f(0.5);
        let pores = 1.0 - smoothstep(0.10, 0.28, length(pore * vec2f(1.0, 0.72)));
        base = mix(vec3f(0.19, 0.065, 0.26), vec3f(0.63, 0.19, 0.21), hit.y - 1.0) * (0.6 + 0.4 * grain) * (1.0 - 0.4 * pores);
        base += kv.x * vec3f(0.62, 0.10, 0.25) * pow(max(n.y, 0.0), 6.0);
      }
      let caustic = pow(0.5 + 0.5 * sin(9.0 * p.x + 2.3 * sin(5.0 * p.z + time * 0.4)), 8.0);
      var lit = base * (0.25 + 1.25 * max(dot(n, light), 0.0)) * (1.0 + 0.35 * caustic);
      lit += vec3f(0.025, 0.13, 0.15) * pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
      col = mix(water, lit, exp(-kv.z * vec3f(0.19, 0.13, 0.11) * t));
      break;
    }
    t += max(hit.x, 0.001);
    if (t > 10.0) { break; }
  }
  return vec4f(linearToSrgb(tonemapNeutral(col)), 1.0);
}

// ── terrain (terrain) ──
const TN_GROUND: f32 = 6360.0;
const TN_TOP: f32 = 6460.0;
// terrain fBm where each octave is damped by the accumulated slope (eroded look without simulation)
fn tn_eroded(pin: vec2f, octaves: i32) -> f32 {
  let rotm = mat2x2f(0.8, 0.6, -0.6, 0.8);
  var p = pin;
  var h = 0.0;
  var amp = 0.5;
  var slope = vec2f(0.0);
  for (var i = 0; i < 12; i++) {
    if (i >= octaves) { break; }
    let n = gradientNoiseD2(p);
    slope += n.yz;
    h += amp * n.x / (1.0 + dot(slope, slope));
    amp *= 0.5;
    p = 2.0 * (rotm * p);
  }
  return 2.0 * h;
}
fn tn_height(xz: vec2f, relief: f32, octaves: i32) -> f32 { return relief * tn_eroded(xz * 0.32, octaves); }
fn tn_normal(p: vec3f, eps: f32, relief: f32, octaves: i32) -> vec3f {
  var n = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let e = 0.5773 * (2.0 * vec3f(f32(((i + 3) >> 1) & 1), f32((i >> 1) & 1), f32(i & 1)) - 1.0);
    let q3 = p + e * eps;
    n += e * (0.45 * (q3.y - tn_height(q3.xz, relief, octaves)));
  }
  return normalize(n);
}
fn tn_shadow(ro: vec3f, rd: vec3f, tmin: f32, tmax: f32, k: f32, steps: i32, relief: f32, octaves: i32) -> f32 {
  var res = 1.0;
  var t = tmin;
  var ph = 1e10;
  for (var i = 0; i < 64; i++) {
    if (i >= steps) { break; }
    let p = ro + rd * t;
    let h = 0.45 * (p.y - tn_height(p.xz, relief, octaves));
    if (h < 0.0001) { return 0.0; }
    let y = h * h / (2.0 * ph);
    let d = sqrt(max(h * h - y * y, 0.0));
    res = min(res, k * d / max(t - y, 1e-4));
    ph = h;
    t += clamp(h, 0.005, 0.5);
    if (res < 0.001 || t > tmax) { break; }
  }
  res = clamp(res, 0.0, 1.0);
  return res * res * (3.0 - 2.0 * res);
}
// screen-filtered fBm (pharr, jakob, humphreys): octaves fade out below 2 pixels per cell
fn tn_fbmLod(pin: vec2f, octaves: i32, footprint: f32) -> f32 {
  let count = clamp(octaves, 0, 12);
  if (count == 0) { return 0.0; }
  let rotm = mat2x2f(0.8, 0.6, -0.6, 0.8);
  var p = pin;
  var width = max(footprint, 0.0);
  var sum = 0.0;
  var amplitude = 1.0;
  for (var i = 0; i < 12; i++) {
    if (i >= count || width >= 0.5) { break; }
    let keep = 1.0 - smoothstep(0.25, 0.5, width);
    sum += amplitude * keep * gradientNoise2(p);
    p = 2.01 * (rotm * p) + vec2f(17.13, -3.71);
    amplitude *= 0.5;
    width *= 2.01;
  }
  return 1.4 * sum / (2.0 * (1.0 - exp2(-f32(count))));
}
fn tn_density(h: f32) -> vec3f { return vec3f(exp(-h / 8.0), exp(-h / 1.2), max(0.0, 1.0 - abs(h - 25.0) / 15.0)); }
fn tn_extinction(d: vec3f) -> vec3f {
  return vec3f(5.802, 13.558, 33.1) * 1e-3 * d.x + (3.996 + 4.40) * 1e-3 * d.y + vec3f(0.650, 1.881, 0.085) * 1e-3 * d.z;
}
fn tn_sunT(heightKm: f32, dir: vec3f) -> vec3f {
  let ro = vec3f(0.0, TN_GROUND + heightKm, 0.0);
  if (iSphere(ro, dir, vec3f(0.0), TN_GROUND).x > 0.0) { return vec3f(0.0); }
  let tl = iSphere(ro, dir, vec3f(0.0), TN_TOP).y;
  var depth = vec3f(0.0);
  for (var i = 0; i < 12; i++) {
    let q3 = ro + dir * ((f32(i) + 0.5) * tl / 12.0);
    depth += tn_extinction(tn_density(length(q3) - TN_GROUND)) * tl / 12.0;
  }
  return exp(-depth);
}
// single scattering sky after Hillaire (EGSR 2020), view and light step counts scale with q
fn tn_sky(rd: vec3f, sunDir: vec3f, viewKm: f32, sunI: f32, vs: i32, ls: i32) -> vec3f {
  let rayleighS = vec3f(5.802, 13.558, 33.1) * 1e-3;
  let mieS = 3.996e-3;
  let ro = vec3f(0.0, TN_GROUND + max(viewKm, 0.001), 0.0);
  let top = iSphere(ro, rd, vec3f(0.0), TN_TOP);
  if (top.y <= 0.0) { return vec3f(0.0); }
  let ground = iSphere(ro, rd, vec3f(0.0), TN_GROUND);
  let tStart = max(top.x, 0.0);
  let tEnd = select(top.y, ground.x, ground.x > 0.0);
  let mu = dot(rd, sunDir);
  let pR = 3.0 / (16.0 * PI) * (1.0 + mu * mu);
  let g = 0.8;
  let g2 = g * g;
  let pM = 3.0 / (8.0 * PI) * (1.0 - g2) * (1.0 + mu * mu) / ((2.0 + g2) * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-6), 1.5));
  let dt = (tEnd - tStart) / f32(vs);
  var radiance = vec3f(0.0);
  var trans = vec3f(1.0);
  for (var i = 0; i < 16; i++) {
    if (i >= vs) { break; }
    let p = ro + rd * (tStart + (f32(i) + 0.5) * dt);
    let dens = tn_density(length(p) - TN_GROUND);
    var sunT = vec3f(0.0);
    if (iSphere(p, sunDir, vec3f(0.0), TN_GROUND).x < 0.0) {
      let tl = iSphere(p, sunDir, vec3f(0.0), TN_TOP).y;
      let dl = tl / f32(ls);
      var depth = vec3f(0.0);
      for (var j = 0; j < 8; j++) {
        if (j >= ls) { break; }
        let q3 = p + sunDir * ((f32(j) + 0.5) * dl);
        depth += tn_extinction(tn_density(length(q3) - TN_GROUND)) * dl;
      }
      sunT = exp(-depth);
    }
    let scatter = sunT * (rayleighS * dens.x * pR + mieS * dens.y * pM) * sunI;
    let sigmaT = tn_extinction(dens);
    let stepT = exp(-sigmaT * dt);
    radiance += trans * ((scatter - scatter * stepT) / max(sigmaT, vec3f(1e-7)));
    trans *= stepT;
  }
  return radiance;
}
// sun disk with limb darkening (Neckel 1996)
fn tn_sunDisk(rd: vec3f, sunDir: vec3f, angR: f32, pixAng: f32) -> vec3f {
  let ang = acos(clamp(dot(rd, sunDir), -1.0, 1.0));
  let edge = 1.0 - smoothstep(angR - pixAng, angR + pixAng, ang);
  let r = clamp(ang / angR, 0.0, 1.0);
  let mu = sqrt(max(1.0 - r * r, 0.0));
  return edge * pow(vec3f(mu), vec3f(0.397, 0.503, 0.652));
}
@fragment fn fs_terrain(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.06, 0.6, u.k.x), mix(1.0, 3.2, u.k.y), mix(0.5, 1.6, u.k.z), mix(0.5, 8.0, u.k.w));
// source: gallery/terrain.glsl (shader-skills 2e3d0b30, MIT gokayfem)
  let uv = (2.0 * fc - res) / res.y;
  let sunDir = normalize(vec3f(0.85, kv.x, -0.45));
  let relief = kv.y;
  let oct = qi(4, 6);
  let marchSteps = qi(48, 100);
  let shadowSteps = qi(12, 24);
  let skyV = qi(4, 8);
  let skyL = qi(2, 4);
  var ro = vec3f(-3.0 + 0.2 * time, 0.0, 4.0 - 0.6 * time);
  ro.y = tn_height(ro.xz, relief, oct) + 0.9;
  let ta = ro + vec3f(0.25, -0.16, -1.0);
  let rd = cameraRay(cameraMatrix(ro, ta, 0.0), uv, 1.8);
  let sunColor = 2.4 * tn_sunT(ro.y, sunDir);
  // march: p.y - h is not a distance on slopes, 0.45 keeps it safe; running out of steps counts as a distant hit
  var t = 0.01;
  var hitT = -1.0;
  for (var i = 0; i < 100; i++) {
    if (i >= marchSteps) { hitT = t; break; }
    let p = ro + rd * t;
    let h = 0.45 * (p.y - tn_height(p.xz, relief, oct));
    if (abs(h) < max(0.0002 * t, 1e-5)) { hitT = t; break; }
    t += h;
    if (t > 40.0) { break; }
  }
  var col: vec3f;
  if (hitT < 0.0) {
    col = tn_sky(rd, sunDir, ro.y, 20.0, skyV, skyL)
        + sunColor * 40.0 * tn_sunDisk(rd, sunDir, 0.012, 2.0 / (res.y * 1.8));
  } else {
    let tt = hitT;
    let p = ro + rd * tt;
    let n = tn_normal(p, 0.001 * tt, relief, oct);
    let footprint = (2.0 * tt / (res.y * 1.8)) / max(abs(dot(n, rd)), 0.05);
    let flatness = smoothstep(0.72, 0.88, n.y);
    let snow = smoothstep(kv.z - 0.15, kv.z + 0.1, p.y + 0.25 * tn_fbmLod(p.xz * 6.0, 3, footprint * 6.0))
             * smoothstep(0.55, 0.8, n.y);
    let grain = 0.5 + 0.5 * tn_fbmLod(p.xz * 40.0, 4, footprint * 40.0);
    let rock = mix(vec3f(0.10, 0.085, 0.07), vec3f(0.20, 0.17, 0.14), grain);
    let grass = mix(vec3f(0.06, 0.08, 0.03), vec3f(0.11, 0.12, 0.05), grain);
    var albedo = mix(rock, grass, flatness * (1.0 - smoothstep(0.6, 1.0, p.y)));
    albedo = mix(albedo, vec3f(0.85, 0.88, 0.92), snow);
    let sha = tn_shadow(p + n * 0.01, sunDir, 0.02, 20.0, 16.0, shadowSteps, relief, oct);
    let NoL = clamp(dot(n, sunDir), 0.0, 1.0);
    let skyAmbient = tn_sky(vec3f(0.0, 1.0, 0.0), sunDir, p.y, 20.0, skyV, skyL);
    let key = albedo * sunColor * NoL * sha;
    let fill = albedo * skyAmbient * (0.5 + 0.5 * n.y) * 2.0;
    let bounce = albedo * sunColor * 0.08 * clamp(dot(n, normalize(vec3f(-sunDir.x, 0.0, -sunDir.z))), 0.0, 1.0);
    let lit = key + fill + bounce;
    let fogColor = tn_sky(normalize(vec3f(rd.x, max(rd.y, 0.02), rd.z)), sunDir, ro.y, 20.0, skyV, skyL);
    let airT = exp(-tt * tn_extinction(tn_density(0.5 * (ro.y + p.y))) * kv.w);
    col = lit * airT + fogColor * (1.0 - airT);
  }
  let o = linearToSrgb(tonemapAgX(col * 1.4 * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);
}

// ── coastal_water (water) ──
// the sea floor: three islands, noise and ripples, lowered by the tide knob
fn cw_bed(p: vec2f, tide: f32) -> f32 {
  let a = p - vec2f(-7.0, -8.0);
  let b = p - vec2f(7.0, -19.0);
  let c = p - vec2f(-5.0, -1.0);
  let islands = 5.7 * exp(-0.055 * dot(a, a)) + 5.0 * exp(-0.07 * dot(b, b)) + 1.1 * exp(-0.15 * dot(c, c));
  return -2.4 - tide + islands * (1.0 + 0.18 * gradientNoise2(p * 0.75)) + 0.12 * sin(p.x * 1.7) * sin(p.y * 1.2);
}
fn cw_bedNormal(p: vec2f, eps: f32, tide: f32) -> vec3f {
  let d = vec2f(cw_bed(p + vec2f(eps, 0.0), tide) - cw_bed(p - vec2f(eps, 0.0), tide),
                cw_bed(p + vec2f(0.0, eps), tide) - cw_bed(p - vec2f(0.0, eps), tide)) / (2.0 * eps);
  return normalize(vec3f(-d.x, 1.0, -d.y));
}
// sum of finite-depth sine waves after Finch (GPU Gems 1 ch.1): vec4(height, dh/dx, dh/dz, laplacian)
fn cw_waves(p: vec2f, footprint: f32, count: i32, ampScale: f32, time: f32) -> vec4f {
  var sum = vec4f(0.0);
  for (var i = 0; i < 8; i++) {
    if (i >= count) { break; }
    let fi = f32(i);
    let angle = 0.7 + fi * 2.39996;
    let wavelength = 4.5 * pow(0.69, fi);
    let amp = 0.075 * pow(0.58, fi) * ampScale;
    let k = TAU / wavelength;
    let keep = smoothstep(2.0, 6.0, wavelength / max(footprint, 0.000001));
    let dir = vec2f(cos(angle), sin(angle));
    let e = exp(-6.0 * k);
    let omega = sqrt(9.81 * k * (1.0 - e) / (1.0 + e));
    let phase = k * dot(dir, p + vec2f(fi * 1.37, fi * 0.79)) - omega * time;
    let h = amp * keep * sin(phase);
    sum += vec4f(h, amp * keep * k * cos(phase) * dir, -k * k * h);
  }
  return sum;
}
fn cw_trace(ro: vec3f, rd: vec3f, includeWater: bool, maxSteps: i32, nw: i32, kv: vec4f) -> vec2f {
  var t = 0.01;
  var previous = 0.0;
  let closing = max(0.05, abs(rd.y) + 4.0 * length(rd.xz));
  for (var i = 0; i < 180; i++) {
    if (i >= maxSteps) { break; }
    let p = ro + rd * t;
    var h = cw_bed(p.xz, kv.w);
    if (includeWater) {
      let gf = 2.0 * t / (u.size.y * 1.75 * max(abs(rd.y), 0.1));
      h = max(h, cw_waves(p.xz, gf, nw, kv.x, u.time).x);
    }
    let gap = p.y - h;
    if (gap < 0.0) {
      var lo = previous;
      var hi = t;
      for (var j = 0; j < 10; j++) {
        let mid = 0.5 * (lo + hi);
        let qp = ro + rd * mid;
        var surface = cw_bed(qp.xz, kv.w);
        if (includeWater) {
          let fp = 2.0 * mid / (u.size.y * 1.75 * max(abs(rd.y), 0.1));
          surface = max(surface, cw_waves(qp.xz, fp, nw, kv.x, u.time).x);
        }
        if (qp.y > surface) { lo = mid; } else { hi = mid; }
      }
      return vec2f(0.5 * (lo + hi), f32(i));
    }
    previous = t;
    t += max(gap / closing, 0.012 + 0.008 * t);
    if (t > 95.0) { break; }
  }
  if (includeWater && rd.y < -0.0001) { return vec2f(max(0.01, -ro.y / rd.y), f32(maxSteps)); }
  return vec2f(-1.0, f32(maxSteps));
}
fn cw_sky(rd: vec3f, sun: vec3f) -> vec3f {
  var c = mix(vec3f(0.22, 0.40, 0.60), vec3f(0.025, 0.13, 0.36), sqrt(max(rd.y, 0.0)));
  let clouds = smoothstep(0.1, 0.55, fbm2(rd.xz / max(rd.y + 0.4, 0.15) * 1.3, 4));
  c = mix(c, vec3f(0.95, 0.97, 1.0), clouds * 0.18 * smoothstep(0.03, 0.3, rd.y));
  // sun disk with limb darkening (Neckel 1996)
  let ang = acos(clamp(dot(rd, sun), -1.0, 1.0));
  let edge = 1.0 - smoothstep(0.012 - 0.002, 0.012 + 0.002, ang);
  let r = clamp(ang / 0.012, 0.0, 1.0);
  let limb = pow(vec3f(sqrt(max(1.0 - r * r, 0.0))), vec3f(0.397, 0.503, 0.652));
  return c + vec3f(9.0, 8.0, 6.0) * edge * limb;
}
fn cw_shadeBed(p: vec3f, n: vec3f, submerged: bool, footprint: f32, sun: vec3f, ext: vec3f, time: f32) -> vec3f {
  let grain = 0.5 + 0.5 * fbm2(p.xz * 2.5, 4) * (1.0 - smoothstep(0.03, 0.25, footprint));
  let rock = smoothstep(0.45, 1.0, p.y) * (1.0 - smoothstep(0.65, 0.9, n.y));
  let sand = mix(vec3f(0.38, 0.29, 0.15), vec3f(0.7, 0.59, 0.37), grain);
  var albedo = mix(sand, vec3f(0.17, 0.15, 0.12), rock);
  let vegetation = smoothstep(1.2, 2.0, p.y) * smoothstep(0.5, 0.82, n.y);
  albedo = mix(albedo, vec3f(0.07, 0.12, 0.025), vegetation);
  var direct = vec3f(2.5, 2.3, 1.9) * max(dot(n, sun), 0.0);
  if (submerged) {
    direct *= exp(-ext * max(-p.y, 0.0) / sun.y);
    let caustic = pow(max(0.0, sin(p.x * 7.0 + sin(p.z * 4.0 + time) * 1.3) * sin(p.z * 6.0 + cos(p.x * 4.0 - time) * 1.2)), 9.0);
    let keep = 1.0 - smoothstep(0.02, 0.12, footprint);
    direct *= 1.0 + caustic * keep * 1.2;
  }
  let hemi = mix(vec3f(0.12, 0.10, 0.07), vec3f(0.35, 0.43, 0.5), 0.5 + 0.5 * n.y);
  return albedo * (direct + hemi);
}
// exact unpolarised dielectric Fresnel
fn cw_fresnel(cosI: f32, etaI: f32, etaT: f32) -> f32 {
  let ci = clamp(abs(cosI), 0.0, 1.0);
  let sinT2 = (etaI * etaI) / (etaT * etaT) * max(0.0, 1.0 - ci * ci);
  if (sinT2 >= 1.0) { return 1.0; }
  let ct = sqrt(max(0.0, 1.0 - sinT2));
  let rs = (etaI * ci - etaT * ct) / max(etaI * ci + etaT * ct, 0.000001);
  let rp = (etaT * ci - etaI * ct) / max(etaT * ci + etaI * ct, 0.000001);
  return clamp(0.5 * (rs * rs + rp * rp), 0.0, 1.0);
}
// GGX microfacet glint (Filament formulas, Apache-2.0)
fn cw_specGGX(n: vec3f, v: vec3f, l: vec3f, roughness: f32, f0: vec3f) -> vec3f {
  let h = normalize(v + l);
  let NoL = clamp(dot(n, l), 0.0, 1.0);
  let NoV = max(dot(n, v), 1e-4);
  let NoH = clamp(dot(n, h), 0.0, 1.0);
  let VoH = clamp(dot(v, h), 0.0, 1.0);
  var alpha = max(roughness, 0.045);
  alpha = alpha * alpha;
  let a2 = alpha * alpha;
  let d = NoH * NoH * (a2 - 1.0) + 1.0;
  let D = a2 / (PI * d * d);
  let gv = NoL * sqrt(NoV * NoV * (1.0 - a2) + a2);
  let gl = NoV * sqrt(NoL * NoL * (1.0 - a2) + a2);
  let V = 0.5 / max(gv + gl, 1e-6);
  let m = clamp(1.0 - VoH, 0.0, 1.0);
  let m2 = m * m;
  let F = f0 + (1.0 - f0) * (m2 * m2 * m);
  return PI * D * V * F * NoL;
}
@fragment fn fs_coastal_water(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.3, 2.2, u.k.x), mix(0.2, 1.0, u.k.y), mix(0.4, 2.6, u.k.z), mix(-0.5, 0.7, u.k.w));
// source: gallery/coastal-water.glsl (shader-skills 2e3d0b30, MIT gokayfem)
  let uv = (2.0 * fc - res) / res.y;
  let ro = vec3f(0.0, 3.5, 7.5);
  let rd = cameraRay(cameraMatrix(ro, vec3f(-0.8, -0.1, -6.0), 0.0), uv, 1.75);
  let sun = normalize(vec3f(-0.35, kv.y, -0.55));
  let steps = qi(100, 180);
  let nw = qi(6, 8);
  let landReflection = q > 0.7;
  let ext = vec3f(0.42, 0.085, 0.045) * kv.z;
  let sky = cw_sky(rd, sun);
  let hit = cw_trace(ro, rd, true, steps, nw, kv);
  var col: vec3f;
  if (hit.x < 0.0) {
    col = sky;
  } else {
    let p = ro + rd * hit.x;
    let footprint = 2.0 * hit.x / (res.y * 1.75);
    let bed = cw_bed(p.xz, kv.w);
    if (bed > p.y - 0.015) {
      let n = cw_bedNormal(p.xz, max(footprint, 0.003), kv.w);
      col = cw_shadeBed(p, n, false, footprint, sun, ext, time);
    } else {
      let waves = cw_waves(p.xz, footprint / max(abs(rd.y), 0.1), nw, kv.x, time);
      let n = normalize(vec3f(-waves.y, 1.0, -waves.z));
      let v = -rd;
      let F = cw_fresnel(max(dot(n, v), 0.0), 1.0, 1.333);
      let refracted = refract(rd, n, 1.0 / 1.333);
      let bottomHit = cw_trace(p - n * 0.006, refracted, false, steps, nw, kv);
      let path = select(30.0, bottomHit.x, bottomHit.x > 0.0);
      let bottomPoint = p - n * 0.006 + refracted * path;
      let bottomColor = cw_shadeBed(bottomPoint, cw_bedNormal(bottomPoint.xz, 0.01, kv.w), true, footprint, sun, ext, time);
      let T = exp(-ext * path);
      let body = bottomColor * T + vec3f(0.012, 0.19, 0.24) * (1.0 - T);
      let reflected = reflect(rd, n);
      var reflection = cw_sky(normalize(vec3f(reflected.x, max(reflected.y, 0.01), reflected.z)), sun);
      if (landReflection) {
        let rh = cw_trace(p + n * 0.015, reflected, false, steps, nw, kv);
        if (rh.x > 0.0) {
          let rp = p + n * 0.015 + reflected * rh.x;
          if (rp.y > 0.02) { reflection = cw_shadeBed(rp, cw_bedNormal(rp.xz, 0.015, kv.w), false, footprint, sun, ext, time); }
        }
      }
      let unresolved = smoothstep(0.02, 0.18, footprint);
      let rough = mix(0.075, 0.20, unresolved);
      let glint = cw_specGGX(n, v, sun, rough, vec3f(0.02037)) * vec3f(3.5, 3.2, 2.7);
      let shallow = 1.0 - smoothstep(0.08, 0.5, max(p.y - bed, 0.0));
      let shorePulse = 0.5 + 0.5 * sin((p.y - bed) * 19.0 - time * 1.5 + fbm2(p.xz * 2.0, 3) * 3.0);
      var foam = shallow * smoothstep(0.25, 0.7, shorePulse) * 0.8;
      foam += 0.12 * smoothstep(0.18, 0.6, -waves.w) * (1.0 - unresolved);
      foam = clamp(foam, 0.0, 1.0);
      col = mix(body * (1.0 - F) + reflection * F + glint, vec3f(0.8, 0.84, 0.82), foam);
    }
    col = mix(col, cw_sky(normalize(vec3f(rd.x, 0.025, rd.z)), sun), 1.0 - exp(-hit.x * 0.003));
  }
  let o = linearToSrgb(tonemapAgX(col * 1.05 * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);
}

// ── procedural_city (still) ──
fn cc_hash13(p: vec3f) -> f32 {
  let q3 = bitcast<vec3u>(vec3i(floor(p)));
  return uintToUnit(pcgHash(q3.x + pcgHash(q3.y + pcgHash(q3.z))));
}
// stable building profile (height, half width, half depth, roof style) from a parcel id, after Mueller et al. 2006
fn cc_profile(id: vec2f, hs: f32) -> vec4f {
  let h = hash32(id);
  var b = vec4f(mix(2.8, 13.0, h.x * h.x) * hs, mix(0.75, 1.13, h.y), mix(0.75, 1.13, h.z), floor(3.0 * hash12(id + vec2f(83.0, 19.0))));
  if (length(id) < 0.5) { b = vec4f(18.0 * hs, 1.15, 1.15, 2.0); }
  return b;
}
fn cc_sdBox(p: vec3f, b: vec3f) -> f32 {
  let q3 = abs(p) - b;
  return length(max(q3, vec3f(0.0))) + min(max(q3.x, max(q3.y, q3.z)), 0.0);
}
fn cc_sdRoundBox(p: vec3f, b: vec3f, r: f32) -> f32 {
  let q3 = abs(p) - b + r;
  return length(max(q3, vec3f(0.0))) + min(max(q3.x, max(q3.y, q3.z)), 0.0) - r;
}
fn cc_sdCapsule(p: vec3f, a: vec3f, b: vec3f, r: f32) -> f32 {
  let pa = p - a;
  let ba = b - a;
  let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
// 3x3 neighbour parcels plus an unvisited-cell distance cap, so taller remote blocks are never skipped
fn cc_map(p: vec3f, hs: f32) -> vec2f {
  let id = floor(p.xz / vec2f(3.6) + 0.5);
  let local = p.xz - id * 3.6;
  var best = vec2f(p.y, 0.0);
  for (var z = -1; z <= 1; z++) {
    for (var x = -1; x <= 1; x++) {
      let cell = id + vec2f(f32(x), f32(z));
      let b = cc_profile(cell, hs);
      let q3 = p - vec3f(cell.x * 3.6, 0.0, cell.y * 3.6);
      let body = cc_sdRoundBox(q3 - vec3f(0.0, b.x * 0.38, 0.0), vec3f(b.y, b.x * 0.38, b.z) - 0.035, 0.035);
      let upper = cc_sdRoundBox(q3 - vec3f(0.0, b.x * 0.83, 0.0), vec3f(b.y * 0.72, b.x * 0.17, b.z * 0.72) - 0.025, 0.025);
      let podium = cc_sdBox(q3 - vec3f(0.0, 0.35, 0.0), vec3f(b.y + 0.15, 0.35, b.z + 0.15));
      var d = min(podium, min(body, upper));
      if (b.w > 0.5) { d = min(d, cc_sdBox(q3 - vec3f(0.0, b.x + 0.22, 0.0), vec3f(b.y * 0.45, 0.22, b.z * 0.5))); }
      if (b.w > 1.5) { d = min(d, cc_sdCapsule(q3, vec3f(0.0, b.x, 0.0), vec3f(0.0, b.x + 1.1, 0.0), 0.035)); }
      if (d < best.x) { best = vec2f(d, 1.0); }
    }
  }
  let unvisited = min(1.5 * 3.6 - abs(local.x), 1.5 * 3.6 - abs(local.y));
  best.x = min(best.x, unvisited);
  return best;
}
fn cc_normal(p: vec3f, eps: f32, hs: f32) -> vec3f {
  var n = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let e = 0.5773 * (2.0 * vec3f(f32(((i + 3) >> 1) & 1), f32((i >> 1) & 1), f32(i & 1)) - 1.0);
    n += e * cc_map(p + e * eps, hs).x;
  }
  return normalize(n);
}
fn cc_shadow(ro: vec3f, rd: vec3f, tmin: f32, tmax: f32, k: f32, steps: i32, hs: f32) -> f32 {
  var res = 1.0;
  var t = tmin;
  var ph = 1e10;
  for (var i = 0; i < 64; i++) {
    if (i >= steps) { break; }
    let h = cc_map(ro + rd * t, hs).x;
    if (h < 0.0001) { return 0.0; }
    let y = h * h / (2.0 * ph);
    let d = sqrt(max(h * h - y * y, 0.0));
    res = min(res, k * d / max(t - y, 1e-4));
    ph = h;
    t += clamp(h, 0.005, 0.5);
    if (res < 0.001 || t > tmax) { break; }
  }
  res = clamp(res, 0.0, 1.0);
  return res * res * (3.0 - 2.0 * res);
}
fn cc_ao(p: vec3f, n: vec3f, scale: f32, steps: i32, hs: f32) -> f32 {
  var occ = 0.0;
  var weight = 1.0;
  for (var i = 0; i < 5; i++) {
    if (i >= steps) { break; }
    let h = 0.01 + scale * f32(i) / f32(max(steps - 1, 1));
    let d = cc_map(p + h * n, hs).x;
    occ += (h - d) * weight;
    weight *= 0.95;
  }
  return clamp(1.0 - 3.0 * occ / max(scale / 0.12, 1e-3), 0.0, 1.0);
}
fn cc_sky(rd: vec3f, sun: vec3f) -> vec3f {
  let h = smoothstep(-0.12, 0.7, rd.y);
  var c = mix(vec3f(0.10, 0.12, 0.19), vec3f(0.012, 0.028, 0.07), h);
  c += vec3f(0.12, 0.055, 0.025) * pow(max(dot(rd, sun), 0.0), 12.0);
  return c;
}
// box-filtered rectangular windows (Quilez-style filtered procedurals)
fn cc_windowMask(uv: vec2f, fillIn: vec2f, footprint: vec2f) -> f32 {
  let fill = clamp(fillIn, vec2f(0.0), vec2f(1.0));
  let w = max(footprint, vec2f(0.0001));
  let a = uv + 0.5 * fill + 0.5 * w;
  let b = uv + 0.5 * fill - 0.5 * w;
  let ia = floor(a) * fill + min(fract(a), fill);
  let ib = floor(b) * fill + min(fract(b), fill);
  let coverage = clamp((ia - ib) / w, vec2f(0.0), vec2f(1.0));
  return coverage.x * coverage.y;
}
fn cc_stripes(x: f32, wIn: f32) -> f32 {
  let w = max(wIn, 1e-4);
  let a = x + 0.5 * w;
  let b = x - 0.5 * w;
  let ia = floor(a) * 0.5 + max(fract(a) - 0.5, 0.0);
  let ib = floor(b) * 0.5 + max(fract(b) - 0.5, 0.0);
  return (ia - ib) / w;
}
// metallic-roughness shading for one light (Filament formulas, Apache-2.0)
fn cc_shadePBR(n: vec3f, v: vec3f, l: vec3f, albedo: vec3f, roughness: f32, metallic: f32) -> vec3f {
  let f0 = mix(vec3f(0.04), albedo, metallic);
  let NoL = clamp(dot(n, l), 0.0, 1.0);
  let NoV = max(dot(n, v), 1e-4);
  let m0 = clamp(1.0 - max(dot(n, v), 0.0), 0.0, 1.0);
  let m02 = m0 * m0;
  let Fn = f0 + (1.0 - f0) * (m02 * m02 * m0);
  let diffuse = albedo * (1.0 - metallic) * (1.0 - Fn) * NoL;
  let h = normalize(v + l);
  let NoH = clamp(dot(n, h), 0.0, 1.0);
  let VoH = clamp(dot(v, h), 0.0, 1.0);
  var alpha = max(roughness, 0.045);
  alpha = alpha * alpha;
  let a2 = alpha * alpha;
  let dd = NoH * NoH * (a2 - 1.0) + 1.0;
  let D = a2 / (PI * dd * dd);
  let gv = NoL * sqrt(NoV * NoV * (1.0 - a2) + a2);
  let gl = NoV * sqrt(NoL * NoL * (1.0 - a2) + a2);
  let V = 0.5 / max(gv + gl, 1e-6);
  let m = clamp(1.0 - VoH, 0.0, 1.0);
  let m2 = m * m;
  let F = f0 + (1.0 - f0) * (m2 * m2 * m);
  return diffuse + PI * D * V * F * NoL;
}
@fragment fn fs_procedural_city(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.5, 1.7, u.k.x), mix(0.15, 1.0, u.k.y), mix(0.0, 2.2, u.k.z), mix(0.0, 0.02, u.k.w));
// source: gallery/procedural-city.glsl (shader-skills 2e3d0b30, MIT gokayfem)
  let uv = (2.0 * fc - res) / res.y;
  let sun = normalize(vec3f(-0.6, kv.y, 0.4));
  let hs = kv.x;
  let marchSteps = qi(56, 96);
  let shadowSteps = qi(12, 24);
  let aoSteps = qi(2, 3);
  let orbit = 0.5 + 0.035 * time;
  let ro = vec3f(32.0 * sin(orbit), 17.0, 32.0 * cos(orbit));
  let rd = cameraRay(cameraMatrix(ro, vec3f(0.0, 6.0, 0.0), 0.0), uv, 1.85);
  let sky = cc_sky(rd, sun);
  var t = 0.05;
  var hitT = -1.0;
  var mat = 0.0;
  for (var i = 0; i < 96; i++) {
    if (i >= marchSteps) { hitT = t; mat = 1.0; break; }
    let h = cc_map(ro + rd * t, hs);
    if (abs(h.x) < max(0.0002 * t, 1e-5)) { hitT = t; mat = h.y; break; }
    t += h.x * 0.95;
    if (t > 110.0) { break; }
  }
  var col = sky;
  if (hitT >= 0.0) {
    let p = ro + rd * hitT;
    let n = cc_normal(p, max(0.001, hitT * 0.00015), hs);
    let id = floor(p.xz / vec2f(3.6) + 0.5);
    let variation = hash12(id);
    var fpx = 2.0 * hitT / (res.y * 1.85);
    fpx = fpx / max(abs(dot(n, rd)), 0.15);
    var albedo = mix(vec3f(0.16, 0.19, 0.21), vec3f(0.32, 0.29, 0.25), variation);
    var emission = vec3f(0.0);
    if (mat > 0.5 && n.y < 0.6) {
      let facade = vec2f(select(p.x, p.z, abs(n.x) > abs(n.z)), p.y);
      let grid = facade / vec2f(0.30, 0.43);
      let windows = cc_windowMask(grid, vec2f(0.62, 0.65), vec2f(fpx * 3.8, fpx * 2.5));
      var occupied = step(0.42, cc_hash13(vec3f(floor(grid + 0.5), variation * 100.0)));
      let keep = 1.0 - smoothstep(0.3, 1.2, fpx / 0.30);
      occupied = mix(0.58, occupied, keep);
      let glass = vec3f(0.018, 0.035, 0.055) + cc_sky(reflect(rd, n), sun) * 0.3;
      albedo = mix(albedo, glass, windows);
      emission = windows * occupied * mix(vec3f(0.6, 0.22, 0.055), vec3f(1.2, 0.74, 0.33), variation) * kv.z;
    } else if (mat < 0.5) {
      albedo = vec3f(0.045, 0.05, 0.06);
      let streets = abs(p.xz - vec2f(3.6) * floor(p.xz / vec2f(3.6) + 0.5));
      let marking = (1.0 - smoothstep(0.025, 0.025 + fpx, abs(streets.x - 3.6 * 0.5)))
                  * cc_stripes(p.z * 1.3, fpx * 1.3);
      albedo = mix(albedo, vec3f(0.42, 0.32, 0.13), marking);
    }
    let ao = cc_ao(p, n, 0.18, aoSteps, hs);
    let shadow = cc_shadow(p + n * 0.015, sun, 0.02, 20.0, 10.0, shadowSteps, hs);
    var lit = cc_shadePBR(n, -rd, sun, albedo, 0.4, 0.15) * vec3f(0.9, 0.75, 0.6) * shadow;
    lit += albedo * mix(vec3f(0.07, 0.065, 0.055), vec3f(0.30, 0.43, 0.66), 0.5 + 0.5 * n.y) * ao;
    lit += emission;
    // analytic height fog
    let a = kv.w;
    let b = 0.055;
    let base = a * exp(-ro.y * b);
    let amount = select(base * (1.0 - exp(-hitT * rd.y * b)) / (rd.y * b), base * hitT, abs(rd.y) < 1e-4);
    let haze = 1.0 - exp(-max(amount, 0.0));
    col = mix(lit, cc_sky(normalize(vec3f(rd.x, 0.06, rd.z)), sun), haze);
  }
  let o = linearToSrgb(tonemapAgX(col * 1.05 * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);
}

// ── ocean (water) ──
const OC_GROUND: f32 = 6360.0;
const OC_TOP: f32 = 6460.0;
struct OcWave { dir: vec2f, k: f32, amp: f32, phase: f32 }
struct OcDetail { s: vec4f, lost: f32, crest: f32 }
// wave i of the sum: wavelengths fall geometrically from the swell, long waves run with the wind
fn oc_wave(i: i32, kv: vec4f) -> OcWave {
  let fi = f32(i);
  let h = hash32(vec2f(fi, 17.0));
  let a = 1.9 + mix(0.35, 1.3, min(fi / 12.0, 1.0)) * (2.0 * h.x - 1.0);
  var w: OcWave;
  w.dir = vec2f(cos(a), sin(a));
  w.k = TAU / (34.0 * pow(0.8, fi) * mix(0.85, 1.15, h.y));
  w.amp = kv.x * pow(0.7, fi);
  w.phase = TAU * h.z;
  return w;
}
// deep-water dispersion: omega = sqrt(g k), so long swell outruns chop
fn oc_phase(w: OcWave, xz: vec2f, time: f32) -> f32 { return w.k * dot(w.dir, xz) - sqrt(9.81 * w.k) * time + w.phase; }
// how much of a wave survives filtering: 1 while its wavelength spans 6+ pixel footprints, 0 below 2
fn oc_keep(w: OcWave, fp: vec4f) -> f32 {
  let footprint = length(vec2f(dot(w.dir, vec2f(-fp.y, fp.x)) * fp.z, dot(w.dir, fp.xy) * fp.w));
  return smoothstep(2.0, 6.0, TAU / (w.k * footprint));
}
fn oc_height(xz: vec2f, count: i32, fp: vec4f, kv: vec4f, time: f32) -> f32 {
  var h = 0.0;
  for (var i = 0; i < 28; i++) {
    if (i >= count) { break; }
    let w = oc_wave(i, kv);
    h += oc_keep(w, fp) * w.amp * (exp(kv.y * (sin(oc_phase(w, xz, time)) - 1.0)) - 0.3);
  }
  return h;
}
fn oc_maxSlope(s: f32) -> f32 {
  let sn = (sqrt(1.0 + 4.0 * s * s) - 1.0) / (2.0 * s);
  return s * sqrt(1.0 - sn * sn) * exp(s * (sn - 1.0));
}
// bounds of the traced surface: (lowest height, highest height, steepest slope)
fn oc_bounds(count: i32, kv: vec4f) -> vec3f {
  var ampSum = 0.0;
  var slopeSum = 0.0;
  for (var i = 0; i < 12; i++) {
    if (i >= count) { break; }
    let w = oc_wave(i, kv);
    ampSum += w.amp;
    slopeSum += w.amp * w.k;
  }
  return vec3f(-0.3 * ampSum, 0.7 * ampSum, slopeSum * oc_maxSlope(kv.y));
}
// ray vs the wave slab: step by the height gap over the fastest rate it can close, secant refine
fn oc_trace(ro: vec3f, rd: vec3f, bounds: vec3f, spread: vec4f, count: i32, maxSteps: i32, kv: vec4f, time: f32) -> vec2f {
  if (rd.y >= 0.0) { return vec2f(-1.0, 0.0); }
  var t = max((ro.y - bounds.y) / -rd.y, 0.0);
  let tEnd = min((ro.y - bounds.x) / -rd.y, 400.0);
  let closing = -rd.y + 0.6 * bounds.z * length(rd.xz);
  var tPrev = t;
  var gapPrev = 1e10;
  for (var i = 0; i < 80; i++) {
    if (i >= maxSteps) { break; }
    let p = ro + rd * t;
    let gap = p.y - oc_height(p.xz, count, spread * vec4f(1.0, 1.0, t, t), kv, time);
    if (gap < 0.0) { return vec2f(mix(tPrev, t, gapPrev / (gapPrev - gap)), f32(i)); }
    if (t >= tEnd) { break; }
    tPrev = t;
    gapPrev = gap;
    t = min(t + max(gap / closing, 0.004 * t), tEnd);
  }
  return vec2f(-1.0, f32(maxSteps));
}
// shading detail: height, slope and laplacian of the shade waves, plus the slope variance of the faded waves and crest convexity
fn oc_detail(xz: vec2f, fp: vec4f, count: i32, kv: vec4f, time: f32) -> OcDetail {
  let sharp = kv.y;
  let slopeRms = 0.3 + 0.06 * sharp;
  var s = vec4f(0.0);
  var lost = 0.0;
  var crest = 0.0;
  var crestMax = 0.0;
  for (var i = 0; i < 28; i++) {
    if (i >= count) { break; }
    let w = oc_wave(i, kv);
    let keep = oc_keep(w, fp);
    let theta = oc_phase(w, xz, time);
    let sn = sin(theta);
    let cs = cos(theta);
    let e = exp(sharp * (sn - 1.0));
    let d1 = sharp * cs * e;
    let d2 = sharp * (sharp * cs * cs - sn) * e;
    s += keep * w.amp * vec4f(e - 0.3, w.k * d1 * w.dir, w.k * w.k * d2);
    lost += (1.0 - keep) * (w.amp * w.k * slopeRms) * (w.amp * w.k * slopeRms);
    if (i < 6) {
      crest -= keep * w.amp * w.k * w.k * d2;
      crestMax += w.amp * w.k * w.k * sharp;
    }
  }
  var d: OcDetail;
  d.s = s;
  d.lost = lost;
  d.crest = crest / crestMax;
  return d;
}
// 2D simplex flow noise with analytic gradient: vec3f(value, d/dx, d/dy)
fn oc_simplexD(p: vec2f, rotation: f32) -> vec3f {
  let SKEW = 0.36602540378;
  let UNSKEW = 0.21132486541;
  let cell = floor(p + (p.x + p.y) * SKEW);
  let d0 = p - cell + (cell.x + cell.y) * UNSKEW;
  let o = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), d0.x > d0.y);
  var corners = array<vec2f, 3>(cell, cell + o, cell + vec2f(1.0));
  var offsets = array<vec2f, 3>(d0, d0 - o + UNSKEW, d0 - vec2f(1.0) + 2.0 * UNSKEW);
  let spin = rot2(rotation);
  var sum = vec3f(0.0);
  for (var k = 0; k < 3; k++) {
    let d = offsets[k];
    let t = max(0.5 - dot(d, d), 0.0);
    let g = spin * latticeGradient(corners[k]);
    let gd = dot(g, d);
    let t3 = t * t * t;
    sum += vec3f(t3 * t * gd, t3 * t * g - 8.0 * t3 * gd * d);
  }
  return 99.2 * sum;
}
fn oc_billow(pin: vec2f, octaves: i32) -> f32 {
  let rotm = mat2x2f(0.8, 0.6, -0.6, 0.8);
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
    p = 2.01 * (rotm * p) + vec2f(17.13, -3.71);
  }
  return sum / norm;
}
// exact distance to Voronoi cell borders (Quilez), two passes
fn oc_voronoiBorder(p: vec2f, jitter: f32) -> f32 {
  let ip = floor(p);
  let fpp = fract(p);
  var mg = vec2f(0.0);
  var mr = vec2f(0.0);
  var md = 8.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let g = vec2f(f32(i), f32(j));
      let r = g + jitter * hash22(ip + g) - fpp;
      let d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
  }
  md = 8.0;
  for (var j = -2; j <= 2; j++) {
    for (var i = -2; i <= 2; i++) {
      let g = mg + vec2f(f32(i), f32(j));
      let r = g + jitter * hash22(ip + g) - fpp;
      let dd = mr - r;
      if (dot(dd, dd) > 1e-5) { md = min(md, dot(0.5 * (mr + r), normalize(r - mr))); }
    }
  }
  return md;
}
fn oc_specGGX(n: vec3f, v: vec3f, l: vec3f, roughness: f32, f0: vec3f) -> vec3f {
  let h = normalize(v + l);
  let NoL = clamp(dot(n, l), 0.0, 1.0);
  let NoV = max(dot(n, v), 1e-4);
  let NoH = clamp(dot(n, h), 0.0, 1.0);
  let VoH = clamp(dot(v, h), 0.0, 1.0);
  var alpha = max(roughness, 0.045);
  alpha = alpha * alpha;
  let a2 = alpha * alpha;
  let d = NoH * NoH * (a2 - 1.0) + 1.0;
  let D = a2 / (PI * d * d);
  let gv = NoL * sqrt(NoV * NoV * (1.0 - a2) + a2);
  let gl = NoV * sqrt(NoL * NoL * (1.0 - a2) + a2);
  let V = 0.5 / max(gv + gl, 1e-6);
  let m = clamp(1.0 - VoH, 0.0, 1.0);
  let m2 = m * m;
  let F = f0 + (1.0 - f0) * (m2 * m2 * m);
  return PI * D * V * F * NoL;
}
// AgX with the punchy look (Sobotka, Wrensch)
fn oc_agxPunchy(cin: vec3f) -> vec3f {
  let inset = mat3x3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051,
                      0.0784335999999992, 0.878468636469772, 0.0784336,
                      0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  let outset = mat3x3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438,
                       -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
                       -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  var c = inset * max(cin, vec3f(0.0));
  c = clamp((log2(max(c, vec3f(1e-10))) + 12.47393) / (12.47393 + 4.026069), vec3f(0.0), vec3f(1.0));
  let x2 = c * c;
  let x4 = x2 * x2;
  c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
  c = pow(max(c, vec3f(0.0)), vec3f(1.35));
  let luma = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  c = vec3f(luma) + 1.4 * (c - vec3f(luma));
  c = outset * c;
  return pow(max(c, vec3f(0.0)), vec3f(2.2));
}
fn oc_density(h: f32) -> vec3f { return vec3f(exp(-h / 8.0), exp(-h / 1.2), max(0.0, 1.0 - abs(h - 25.0) / 15.0)); }
fn oc_extinction(d: vec3f) -> vec3f {
  return vec3f(5.802, 13.558, 33.1) * 1e-3 * d.x + (3.996 + 4.40) * 1e-3 * d.y + vec3f(0.650, 1.881, 0.085) * 1e-3 * d.z;
}
fn oc_sunT(heightKm: f32, dir: vec3f) -> vec3f {
  let ro = vec3f(0.0, OC_GROUND + heightKm, 0.0);
  if (iSphere(ro, dir, vec3f(0.0), OC_GROUND).x > 0.0) { return vec3f(0.0); }
  let tl = iSphere(ro, dir, vec3f(0.0), OC_TOP).y;
  var depth = vec3f(0.0);
  for (var i = 0; i < 12; i++) {
    let q3 = ro + dir * ((f32(i) + 0.5) * tl / 12.0);
    depth += oc_extinction(oc_density(length(q3) - OC_GROUND)) * tl / 12.0;
  }
  return exp(-depth);
}
// single scattering sky after Hillaire (EGSR 2020), view and light step counts scale with q
fn oc_sky(rd: vec3f, sunDir: vec3f, viewKm: f32, sunI: f32, vs: i32, ls: i32) -> vec3f {
  let rayleighS = vec3f(5.802, 13.558, 33.1) * 1e-3;
  let mieS = 3.996e-3;
  let ro = vec3f(0.0, OC_GROUND + max(viewKm, 0.001), 0.0);
  let top = iSphere(ro, rd, vec3f(0.0), OC_TOP);
  if (top.y <= 0.0) { return vec3f(0.0); }
  let ground = iSphere(ro, rd, vec3f(0.0), OC_GROUND);
  let tStart = max(top.x, 0.0);
  let tEnd = select(top.y, ground.x, ground.x > 0.0);
  let mu = dot(rd, sunDir);
  let pR = 3.0 / (16.0 * PI) * (1.0 + mu * mu);
  let g = 0.8;
  let g2 = g * g;
  let pM = 3.0 / (8.0 * PI) * (1.0 - g2) * (1.0 + mu * mu) / ((2.0 + g2) * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-6), 1.5));
  let dt = (tEnd - tStart) / f32(vs);
  var radiance = vec3f(0.0);
  var trans = vec3f(1.0);
  for (var i = 0; i < 16; i++) {
    if (i >= vs) { break; }
    let p = ro + rd * (tStart + (f32(i) + 0.5) * dt);
    let dens = oc_density(length(p) - OC_GROUND);
    var sunT = vec3f(0.0);
    if (iSphere(p, sunDir, vec3f(0.0), OC_GROUND).x < 0.0) {
      let tl = iSphere(p, sunDir, vec3f(0.0), OC_TOP).y;
      let dl = tl / f32(ls);
      var depth = vec3f(0.0);
      for (var j = 0; j < 8; j++) {
        if (j >= ls) { break; }
        let q3 = p + sunDir * ((f32(j) + 0.5) * dl);
        depth += oc_extinction(oc_density(length(q3) - OC_GROUND)) * dl;
      }
      sunT = exp(-depth);
    }
    let scatter = sunT * (rayleighS * dens.x * pR + mieS * dens.y * pM) * sunI;
    let sigmaT = oc_extinction(dens);
    let stepT = exp(-sigmaT * dt);
    radiance += trans * ((scatter - scatter * stepT) / max(sigmaT, vec3f(1e-7)));
    trans *= stepT;
  }
  return radiance;
}
// sun disk with limb darkening (Neckel 1996)
fn oc_sunDisk(rd: vec3f, sunDir: vec3f, angR: f32, pixAng: f32) -> vec3f {
  let ang = acos(clamp(dot(rd, sunDir), -1.0, 1.0));
  let edge = 1.0 - smoothstep(angR - pixAng, angR + pixAng, ang);
  let r = clamp(ang / angR, 0.0, 1.0);
  let mu = sqrt(max(1.0 - r * r, 0.0));
  return edge * pow(vec3f(mu), vec3f(0.397, 0.503, 0.652));
}
@fragment fn fs_ocean(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.2, 1.6, u.k.x), mix(1.0, 3.0, u.k.y), mix(0.04, 0.5, u.k.z), mix(0.0, 1.8, u.k.w));
// source: gallery/ocean.glsl (shader-skills 2e3d0b30, MIT gokayfem)
  let uv = (2.0 * fc - res) / res.y;
  let sunDir = normalize(vec3f(0.2, kv.z, -1.0));
  let pixelAngle = 2.0 / (res.y * 2.0);
  let viewKm = 0.003;
  let traceW = qi(4, 6);
  let shadeW = qi(6, 10);
  let steps = qi(48, 80);
  let skyV = qi(4, 8);
  let skyL = qi(2, 4);
  let ro = vec3f(0.0, 3.0, 0.0);
  let rd = cameraRay(cameraMatrix(ro, ro + vec3f(0.0, -0.06, -1.0), 0.0), uv, 2.0);
  let sunColor = 2.4 * oc_sunT(viewKm, sunDir);
  var col: vec3f;
  if (rd.y >= 0.0) {
    col = oc_sky(rd, sunDir, viewKm, 20.0, skyV, skyL) + sunColor * 40.0 * oc_sunDisk(rd, sunDir, 0.012, pixelAngle);
  } else {
    let pixelSpread = vec4f(normalize(rd.xz), pixelAngle, pixelAngle / max(-rd.y, 0.01));
    let bounds = oc_bounds(traceW, kv);
    let hit = oc_trace(ro, rd, bounds, pixelSpread, traceW, steps, kv, time);
    let t = select(ro.y / -rd.y, hit.x, hit.x > 0.0);
    let p = ro + rd * t;
    let fpv = pixelSpread * vec4f(1.0, 1.0, t, t);
    let det = oc_detail(p.xz, fpv, shadeW, kv, time);
    let wv = det.s;
    var slope = wv.yz;
    var lostSlope2 = det.lost;
    let crest = det.crest;
    // capillary ripples: two octaves of simplex flow noise whose gradients spin
    let footprint = sqrt(fpv.z * fpv.w);
    let keepRipple = smoothstep(2.0, 6.0, 0.8 / footprint);
    let keepFine = smoothstep(2.0, 6.0, 0.3 / footprint);
    if (keepRipple > 0.0) {
      let r1 = oc_simplexD(p.xz * 1.3 + vec2f(0.3, 0.9) * time, 1.3 * time);
      slope += 0.008 * keepRipple * 1.3 * r1.yz;
      if (keepFine > 0.0) {
        let r2 = oc_simplexD(p.xz * 3.7 - vec2f(0.6, 0.2) * time, -2.1 * time);
        slope += 0.008 * keepRipple * 0.5 * 3.7 * keepFine * r2.yz;
      }
    }
    lostSlope2 += 0.008 * 0.008 * 4.0 * (1.0 - keepRipple);
    let n = normalize(vec3f(-slope.x, 1.0, -slope.y));
    // foam: crest convexity sets how much of a billow-noise lace is covered
    let coverage = 0.7 * smoothstep(0.08, 0.3, crest);
    var foam = 0.0;
    if (coverage > 0.0) {
      let lace = oc_billow(p.xz * vec2f(1.2, 2.4) + vec2f(0.0, 0.5 * time), qi(4, 6));
      foam = kv.w * coverage * smoothstep(1.0 - coverage, 1.15 - coverage, lace);
      var bubbleTone = 0.75;
      if (foam > 0.0 && keepFine > 0.0) {
        let border = oc_voronoiBorder(p.xz * vec2f(2.5, 4.0), 1.0);
        let bubbles = 1.0 - smoothstep(0.0, 0.22, border);
        bubbleTone = mix(bubbleTone, mix(0.4, 1.0, bubbles), keepFine);
      }
      foam *= bubbleTone;
    }
    let v = -rd;
    let NoV = max(dot(n, v), 1e-3);
    let mF = clamp(1.0 - NoV, 0.0, 1.0);
    let mF2 = mF * mF;
    let F = vec3f(0.02) + (1.0 - vec3f(0.02)) * (mF2 * mF2 * mF);
    var refl = reflect(rd, n);
    refl.y = abs(refl.y);
    let skyRefl = oc_sky(refl, sunDir, viewKm, 20.0, skyV, skyL);
    let skyAmbient = oc_sky(vec3f(0.0, 1.0, 0.0), sunDir, viewKm, 20.0, skyV, skyL);
    let alpha = sqrt(0.02 * 0.02 + 2.0 * lostSlope2);
    let glint = oc_specGGX(n, v, sunDir, sqrt(alpha), vec3f(0.02)) * sunColor;
    let reflection = F * skyRefl;
    let backlit = pow(clamp(dot(rd, sunDir), 0.0, 1.0), 4.0);
    let thin = smoothstep(0.45, 0.9, (wv.x - bounds.x) / (bounds.y - bounds.x));
    let body = (1.0 - F) * (vec3f(0.004, 0.02, 0.04) * (skyAmbient + sunColor * max(dot(n, sunDir), 0.0))
                          + vec3f(0.05, 0.26, 0.25) * sunColor * backlit * thin);
    let foamColor = vec3f(0.9) * (sunColor * (max(dot(n, sunDir), 0.0) + 0.5 * backlit) + 3.0 * skyAmbient);
    let lit = mix(reflection + glint + body, foamColor, foam);
    let fogColor = oc_sky(normalize(vec3f(rd.x, 0.0, rd.z)), sunDir, viewKm, 20.0, skyV, skyL);
    let airT = exp(-t * 0.001 * 6.0 * oc_extinction(oc_density(0.0)));
    col = lit * airT + fogColor * (1.0 - airT);
  }
  let o = linearToSrgb(oc_agxPunchy(col * 0.9 * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);
}

// ── room_radiosity (still) ──
// the patch radiosity texture: 20 x 4 texels, written by rr_gather, read by both entry points (group 1)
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
}
@fragment fn fs_room_radiosity(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let fc = fragGL(fp);
  let res = u.size;
  let time = u.time;
  let q = u.q;
  let kv = vec4f(mix(0.0, 2.5, u.k.x), mix(-0.6, 0.6, u.k.y), mix(0.4, 0.75, u.k.z), mix(0.8, 3.0, u.k.w));
// source: gallery/room-radiosity/image.glsl (shader-skills 2e3d0b30, MIT gokayfem)
  // the gather pass rr_gather is gallery/room-radiosity/buffer-a.glsl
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
  return vec4f(linearToSrgb(tonemapAgX(col * kv.w * u.exposure)), 1.0);
}
