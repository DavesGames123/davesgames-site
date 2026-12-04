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
