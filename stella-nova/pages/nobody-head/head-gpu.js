// ============================================================================
//  NOBODY, TAKEN APART  ·  head-gpu.js — the head of Plate 1 (no DOM)
// ----------------------------------------------------------------------------
//  Google's GNM head model with a random shape, drawn as a mesh, with the skin
//  of a real scan and about 406,000 strands of hair. bake.mjs computed the
//  shape, the open sky of each point, the softened normals and the hair roots
//  once, offline. Live, for each view: shadow maps, and the share of each lamp
//  that each strand sees (fn comb). A still view renews them each fourth frame.
//  Live, for each frame: colour, light, highlight, hair.
//  Each frame takes other points on the lamps and other places in the pixel.
//  While the view stays the same the frames are averaged, up to STILL frames.
//    createHead(device, format, { bin, skin, relief }) -> { draw(view, opts) }
//      bin: ArrayBuffer of head.bin. skin, relief: ImageBitmap, or
//      { data, width, height } with RGBA bytes.
//    opts: { w, h, yaw, pitch, step 1..5, back 0|1, close 0|1,
//            lite 0|1: less hair while the view changes }
//    idle() -> a promise: the GPU finished what draw sent.
//    draw returns true while more frames make the picture better.
//  grep -n: "fn vs"  "fn shade"  "fn cloth"  "fn strand"  "fn lit"  "fn comb"  "fn pore"
//           "fn lobe"  "fn eye"  "fn film"
// ============================================================================

import { rng } from './models.js';

export const HEAD_WGSL = /* wgsl */ `
struct Eye { ball: vec4f, iris: vec4f };
struct U {
  res: vec2f, step: f32, back: f32,
  right: vec4f, up: vec4f, toward: vec4f,        // camera axes in head space; w of right: width of the view, w of up: close
  aim: vec4f,
  low: vec4f, span: vec4f,                       // w of low: pieces of a strand
  eyes: array<Eye, 2>,
  jitter: vec4f,                                 // place in the pixel, frame number, scale of the hair width
};
struct Lamp { right: vec4f, up: vec4f, to: vec4f, light: vec4f };   // w of right, up: half size of the lamp as a tangent
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var skinMap: texture_2d<f32>;
@group(0) @binding(3) var reliefMap: texture_2d<f32>;
@group(0) @binding(4) var<uniform> lamps: array<Lamp, 3>;
@group(0) @binding(5) var shadows: texture_depth_2d_array;
@group(1) @binding(0) var<uniform> lamp: Lamp;

const DIST = 95.0;                                 // cm from the camera to the aim
const REACH = 20.0;                                // cm, half size of the lamp view
const DEPTH = 50.0;                                // cm for one unit of lamp depth
const MID = vec3f(0.0, -6.0, -7.0);
const PI = 3.14159265;

fn project(p: vec3f) -> vec4f {
  let d = p - u.aim.xyz; let c = vec3f(dot(d, u.right.xyz), dot(d, u.up.xyz), dot(d, u.toward.xyz)); let far = DIST - c.z;
  let k = 2.0 * DIST / u.right.w * min(u.res.x, u.res.y) / u.res;
  return vec4f(c.xy * k + u.jitter.xy * 2.0 / u.res * far, (far - 50.0) / 90.0 * far, far);
}
fn onLamp(l: Lamp, p: vec3f) -> vec3f { let d = (p - MID) / REACH; return vec3f(dot(d, l.right.xyz), dot(d, l.up.xyz), 0.5 - 0.4 * dot(d, l.to.xyz)); }

struct V { @builtin(position) at: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) soft: vec4f, @location(3) uv: vec2f, @location(4) sky: f32, @location(5) part: f32 };
@vertex fn vs(@location(0) q: vec4f, @location(1) uv: vec2f, @location(2) n: vec4f, @location(3) soft: vec4f) -> V {
  let p = u.low.xyz + q.xyz * u.span.xyz;
  var o: V; o.at = project(p); o.p = p; o.n = n.xyz; o.soft = soft; o.uv = vec2f(uv.x, 1.0 - uv.y); o.sky = q.w; o.part = n.w;
  return o;
}
@vertex fn vsLamp(@location(0) q: vec4f) -> @builtin(position) vec4f { return vec4f(onLamp(lamp, u.low.xyz + q.xyz * u.span.xyz), 1.0); }

// The shirt: the same mesh, pushed out, cut at the collar.
fn collar(p: vec3f) -> f32 { return -14.9 - 0.40 * (p.z + 4.0) - 0.035 * p.x * p.x * smoothstep(-12.0, -4.0, p.z) - p.y; }  // cm below the collar edge
@vertex fn vsCloth(@location(0) q: vec4f, @location(1) uv: vec2f, @location(2) n: vec4f, @location(3) soft: vec4f) -> V {
  var p = u.low.xyz + q.xyz * u.span.xyz; let d = collar(p); let m = normalize(soft.xyz);
  p += m * (0.22 + 0.16 * smoothstep(0.0, 0.5, d) * (1.0 - smoothstep(1.0, 1.5, d)) + 0.25 * smoothstep(1.5, 5.0, d));
  var o: V; o.at = project(p); o.p = p; o.n = n.xyz; o.soft = soft; o.uv = uv; o.sky = q.w; o.part = n.w;
  return o;
}

@vertex fn vsBack(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(p[i], 1.0, 1.0);
}
fn wall(frag: vec2f) -> vec3f {
  let uv = (frag - 0.5 * u.res) / min(u.res.x, u.res.y) * vec2f(1.0, -1.0);
  return vec3f(0.0075, 0.0082, 0.0092) + vec3f(0.017, 0.018, 0.020) * exp(-2.6 * dot(uv - vec2f(0.12, 0.02), uv - vec2f(0.12, 0.02)));
}
@fragment fn fsBack(@builtin(position) frag: vec4f) -> @location(0) vec4f { return vec4f(wall(frag.xy), 1.0); }

const CLAY = vec3f(0.62, 0.62, 0.58);
fn hash3(c: vec3f) -> vec3f {
  var v = vec3u(vec3i(c) + 1000) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v = v ^ (v >> vec3u(16u));
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3f(v >> vec3u(8u)) / 16777216.0;
}
fn bumps(p: vec3f) -> f32 {                        // smooth noise, 0 to 1
  let i = floor(p); let f = fract(p); let w = f * f * (3.0 - 2.0 * f);
  let a = mix(vec2f(hash3(i).x, hash3(i + vec3f(0.0, 0.0, 1.0)).x), vec2f(hash3(i + vec3f(1.0, 0.0, 0.0)).x, hash3(i + vec3f(1.0, 0.0, 1.0)).x), w.x);
  let b = mix(vec2f(hash3(i + vec3f(0.0, 1.0, 0.0)).x, hash3(i + vec3f(0.0, 1.0, 1.0)).x), vec2f(hash3(i + vec3f(1.0, 1.0, 0.0)).x, hash3(i + vec3f(1.0, 1.0, 1.0)).x), w.x);
  let c = mix(a, b, w.y); return mix(c.x, c.y, w.z);
}
// A 3D cell pattern, cut by the surface: no texture map, no stretching.
// Returns the height: ridges between cells, a pit at some cell centres.
fn pore(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p);
  var a = 8.0; var b = 8.0; var id = 0.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec3f(f32(x), f32(y), f32(z)); let h = hash3(i + o);
    let r = o + 0.15 + 0.7 * h - f; let d = dot(r, r);
    if (d < a) { b = a; a = d; id = h.z; } else if (d < b) { b = d; }
  } } }
  let pit = select(0.0, exp(-a * 18.0), id > 0.45);
  return smoothstep(0.0, 0.28, sqrt(b) - sqrt(a)) - 1.3 * pit;
}
fn lobe(nh: f32, nv: f32, nl: f32, vh: f32, a: f32) -> f32 {
  let d = nh * nh * (a * a - 1.0) + 1.0; let D = a * a / (PI * d * d);
  let V = 0.5 / max(nl * sqrt(nv * nv * (1.0 - a * a) + a * a) + nv * sqrt(nl * nl * (1.0 - a * a) + a * a), 1e-5);
  return D * V * (0.028 + 0.972 * pow(1.0 - vh, 5.0));
}
fn grain(at: vec2f) -> f32 { return fract(52.9829189 * fract(dot(at + 5.588238 * u.jitter.z, vec2f(0.06711056, 0.00583715)))); }
// Light from the lamp i at p: x the share of the lamp that p sees, y the same
// with light that spreads 2 mm under the skin, z: cm of flesh toward the lamp.
fn lit(i: i32, p: vec3f, n: vec3f, spin: f32) -> vec3f {
  let l = lamps[i]; let at = onLamp(l, p + n * 0.10); let deep = onLamp(l, p - n * 0.1).z;
  let size = f32(textureDimensions(shadows).x); let mid = (at.xy * vec2f(0.5, -0.5) + 0.5) * size; let texel = size / (2.0 * REACH);
  let spread = vec2f(l.right.w, -l.up.w); var gap = 0.0; var hits = 0.0; var flesh = 0.0;
  for (var k = 0; k < 12; k++) {
    let a = f32(k) * 2.39996323 + spin; let r = sqrt((f32(k) + 0.5) / 12.0); let o = vec2f(cos(a), sin(a)) * r;
    let near = textureLoad(shadows, vec2i(mid + o * spread * 5.0 * texel), i, 0); let g = (at.z - near) * DEPTH;
    if (g > 0.05) { gap += g; hits += 1.0; }
    flesh += max(0.0, deep - textureLoad(shadows, vec2i(mid + o * 0.35 * texel), i, 0)) * DEPTH;
  }
  if (hits == 0.0) { return vec3f(1.0, 1.0, flesh / 12.0); }
  let soft = max(gap / hits * spread, vec2f(0.03, -0.03)); var s = vec2f(0.0);
  for (var k = 0; k < 20; k++) {
    let a = f32(k) * 2.39996323 + spin * 1.7; let r = sqrt((f32(k) + 0.5) / 20.0); let o = vec2f(cos(a), sin(a)) * r;
    s.x += step(at.z, textureLoad(shadows, vec2i(mid + o * soft * texel), i, 0) + 0.0012 + 0.01 * r * abs(soft.x));
    s.y += step(at.z, textureLoad(shadows, vec2i(mid + o * (soft + vec2f(0.11, -0.11)) * texel), i, 0) + 0.004 + 0.01 * r * abs(soft.x));
  }
  return vec3f(s / 20.0, flesh / 12.0);
}
fn onto(l: Lamp, k: i32, spin: f32) -> vec3f {     // a direction to a point of the lamp
  let a = fract(vec2f(f32(k) * 0.7548777, f32(k) * 0.5698403) + vec2f(spin, spin * 3.7) / 6.2831853) * 2.0 - 1.0;
  return normalize(l.to.xyz + l.right.xyz * l.right.w * a.x + l.up.xyz * l.up.w * a.y);
}
fn onIris(d: vec3f, e: Eye) -> vec2f {             // in the plane across the gaze
  let g = normalize(e.iris.xyz - e.ball.xyz); let x = normalize(cross(vec3f(0.0, 1.0, 0.0), g)); return vec2f(dot(d, x), dot(d, cross(g, x)));
}
fn eye(p: vec3f, e: Eye, W: vec3f, n: vec3f) -> vec3f {
  let g = normalize(e.iris.xyz - e.ball.xyz); let bent = refract(-W, n, 0.75); let white = onIris(p - e.iris.xyz, e) / e.iris.w; let q = white + onIris(bent, e) / max(-dot(bent, g), 0.3) * 0.16 / e.iris.w;
  let d = length(q); let o = length(white); let a = atan2(q.y, q.x);
  let fibre = 0.55 + 0.9 * bumps(vec3f(a * 14.0, d * 3.0, 4.0)) * (0.5 + bumps(vec3f(a * 37.0, d * 5.0, 9.0)));
  var c = mix(vec3f(0.19, 0.155, 0.095), vec3f(0.150, 0.172, 0.150), smoothstep(0.42, 0.72, d)) * fibre;
  c *= 1.0 - 0.8 * smoothstep(0.72, 1.0, d);
  c = mix(vec3f(0.003), c, smoothstep(0.35, 0.41, d));
  let vein = smoothstep(0.80, 0.98, 1.0 - abs(2.0 * bumps(p * 7.0 + 3.0 * bumps(p * 3.0)) - 1.0)) * smoothstep(1.2, 2.6, o);
  let sclera = mix(vec3f(0.40, 0.355, 0.32), vec3f(0.36, 0.21, 0.17), 0.55 * smoothstep(1.5, 2.9, o)) * mix(vec3f(1.0), vec3f(0.92, 0.55, 0.50), 0.5 * vein);
  return mix(c, sclera, smoothstep(0.92, 1.10, o));
}
// Light that comes back from skin near the point keeps the folds from going black, and red.
fn bounce(sky: f32, base: vec3f) -> vec3f {
  let a = 2.0404 * base - 0.3324; let b = -4.7951 * base + 0.6417; let c = 2.7552 * base + 0.6903;
  return max(vec3f(sky), ((sky * a + b) * sky + c) * sky);
}
fn room(n: vec3f) -> vec3f {                       // the dim studio round him
  let y = dot(n, u.up.xyz); let x = dot(n, u.right.xyz);
  return mix(vec3f(0.070, 0.058, 0.050), vec3f(0.100, 0.103, 0.110), 0.5 + 0.5 * y) * (1.0 - 0.25 * x);
}

@fragment fn shade(v: V) -> @location(0) vec4f {
  if (collar(v.p) > 0.6) { discard; }
  let texel = textureSample(skinMap, smp, v.uv).rgb; let bump = textureSample(reliefMap, smp, v.uv).xyz * 2.0 - 1.0;
  let grey = vec3f(0.3, 0.55, 0.15); let e = 1.0 / 2048.0;
  let hx = dot(textureSample(skinMap, smp, v.uv + vec2f(e, 0.0)).rgb - textureSample(skinMap, smp, v.uv - vec2f(e, 0.0)).rgb, grey);
  let hy = dot(textureSample(skinMap, smp, v.uv - vec2f(0.0, e)).rgb - textureSample(skinMap, smp, v.uv + vec2f(0.0, e)).rgb, grey);
  let around = textureSampleBias(skinMap, smp, v.uv, 3.5).rgb;
  let px = dpdx(v.p); let py = dpdy(v.p); let tx = dpdx(v.uv); let ty = dpdy(v.uv); let cell = length(px) * 17.0;
  let isEye = v.part > 0.5; let step = i32(u.step);
  var N = normalize(v.n); let G = N; let S = normalize(v.soft.xyz);
  let W = normalize(u.aim.xyz + u.toward.xyz * DIST - v.p);
  let spin = grain(v.at.xy) * 6.2831853;
  var base = CLAY; var rough = 0.42; var cavity = 1.0; var oil = 0.5; var wide = N; var sky = v.sky; var hairy = 0.0;
  if (isEye) {
    var ball = u.eyes[1]; if (v.p.x > 0.0) { ball = u.eyes[0]; }
    // the cornea stands out of the ball
    let g = normalize(ball.iris.xyz - ball.ball.xyz); let q = v.p - ball.iris.xyz; let flat_ = q - g * dot(q, g); let r = length(flat_) / ball.iris.w; N = normalize(v.p - ball.ball.xyz);
    N = normalize(N + flat_ * 0.42 * (1.0 - smoothstep(0.85, 1.25, r))); wide = normalize(v.p - ball.ball.xyz);
    base = eye(v.p, ball, W, N); rough = 0.06;
    if (step == 2) { let q = length(onIris(v.p - ball.iris.xyz, ball)) / ball.iris.w; base = CLAY * mix(0.02, mix(0.30, 0.95, smoothstep(0.92, 1.06, q)), smoothstep(0.38, 0.46, q)); }
  } else {
    let a = cross(py, N); let b = cross(N, px); let T = a * tx.x + b * ty.x; let Q = -(a * tx.y + b * ty.y);
    let k = inverseSqrt(max(max(dot(T, T), dot(Q, Q)), 1e-20));
    N = normalize(T * k * bump.x + Q * k * bump.y + N * max(bump.z, 0.2)); wide = N;
    if (step >= 3) { base = pow(texel, vec3f(1.08)) * vec3f(0.78, 0.60, 0.585); }
    if (step >= 3 && v.uv.x > 0.846 && v.uv.y < 0.104) { base = vec3f(0.05, 0.012, 0.010); oil = 0.0; }   // inside the mouth
    let ear = smoothstep(6.6, 7.4, abs(v.p.x)) * smoothstep(1.2, 0.4, v.p.y) * smoothstep(-7.5, -6.5, v.p.y) * f32(step >= 3);
    base *= mix(vec3f(1.0), vec3f(1.0, 0.80, 0.78), ear);
    // the forehead, the nose and the lips are smoother and more oily than the cheeks
    let X = abs(v.p.x);
    oil = clamp(0.30 + 0.55 * smoothstep(1.0, 4.0, v.p.y) + 0.60 * (1.0 - smoothstep(0.8, 2.2, X)) * smoothstep(1.5, 3.0, v.p.z) - 0.35 * smoothstep(-8.0, -12.0, v.p.y) + 0.5 * (bumps(v.p * 1.7) - 0.5), 0.0, 1.0);
    {
      // dark dots of the photo are pits: relief at the full detail of the scan
      let lum = max(dot(around, grey), 0.05);
      N = normalize(N - (T * k * hx + Q * k * hy) / lum * select(0.75, 0.22, step == 2));
      cavity = select(clamp(0.55 + 0.45 * dot(texel, grey) / lum, 0.35, 1.05), 1.0, step == 2);
      let near = 1.0 - smoothstep(0.25, 0.9, cell);
      if (near > 0.0) {
        let q = v.p * 17.0; let h = pore(q); let d = 0.06;
        let g = vec3f(pore(q + vec3f(d, 0.0, 0.0)) - h, pore(q + vec3f(0.0, d, 0.0)) - h, pore(q + vec3f(0.0, 0.0, d)) - h) / d;
        N = normalize(N - 0.014 * near * (g - N * dot(g, N)));
      }
    }
    rough = mix(0.50, 0.34, oil);
    if (step >= 5) { hairy = clamp(v.soft.w, 0.0, 1.0); sky *= 1.0 - 0.75 * hairy; base *= 1.0 - 0.65 * hairy; }   // the skin between the hairs gets little light
  }
  if (step == 2) { sky = pow(sky, 1.5); }
  if (step == 1) { return vec4f(vec3f(0.010, 0.0105, 0.012) * (0.5 + 1.5 * max(dot(N, W), 0.0)), 1.0); }
  if (step == 3) { return vec4f(base * 0.95, 1.0); }   // the colour alone: no lamp, no shadow
  var light = bounce(sky, base) * room(mix(N, S, 0.2)); var shine = vec3f(0.0);
  // only the ears and the nose are thin (hair in the shadow map looks thin too)
  let thin = max(0.32 * smoothstep(7.0, 7.8, abs(v.p.x)) * smoothstep(1.2, 0.4, v.p.y), 0.05 * smoothstep(2.6, 3.4, v.p.z) * smoothstep(-1.0, -2.0, v.p.y) * smoothstep(-5.6, -5.0, v.p.y));
  let nv = max(dot(N, W), 0.02); let under = step >= 4 && !isEye;
  for (var i = 0; i < 3; i++) {
    if (i == 2 && u.back < 0.5) { continue; }
    let l = lamps[i]; let L = l.to.xyz;
    if (dot(G, L) < -0.75) { continue; }
    let s = lit(i, v.p, G, spin);
    if (under) {
      // red light travels further under the skin: it reads a smoother surface
      // and wraps further round the shadow edge
      let far = normalize(mix(wide, S, 0.16)); let half = normalize(mix(N, wide, 0.7)); let w = vec3f(0.075, 0.055, 0.045);
      let nl = vec3f(dot(far, L), dot(half, L), dot(normalize(mix(N, wide, 0.45)), L));
      let wrap = clamp((nl + w) / (1.0 + w), vec3f(0.0), vec3f(1.0)); 
      light += l.light.rgb * wrap * mix(vec3f(s.x), vec3f(s.y), vec3f(0.20, 0.10, 0.05) * (1.0 - hairy));
      light += l.light.rgb * thin * exp(-max(s.z, 0.25) * vec3f(1.4, 4.2, 5.4)) * smoothstep(0.15, -0.6, dot(S, L));
    } else { light += l.light.rgb * max(dot(N, L), 0.0) * s.x; }
    if (isEye && step >= 4) {
      // the wet eye mirrors the lamp as a window
      // (the large lamp has a card below it, which only the eyes show)
      var R = reflect(-W, N); if (i == 0) { R = normalize(R + u.up.xyz * 0.42); } let z = dot(R, L); let q = abs(vec2f(dot(R, l.right.xyz), dot(R, l.up.xyz)) / max(z, 0.01)) / vec2f(l.right.w, l.up.w);
      let window = select(0.0, 1.0 - smoothstep(0.8, 1.1, max(q.x, q.y)), z > 0.0);
      shine += l.light.rgb * window * max(s.x, 0.6) * (0.028 + 0.972 * pow(1.0 - nv, 5.0)) / (PI * 4.0 * l.right.w * l.up.w) * PI * smoothstep(0.02, 0.35, sky);
    } else if (step >= 4) {
      var f = 0.0;
      for (var k = 0; k < 6; k++) {
        let D = onto(l, k, spin); let nl = dot(N, D); if (nl <= 0.0) { continue; }
        let H = normalize(D + W); let nh = max(dot(N, H), 0.0); let vh = max(dot(W, H), 0.0);
        let tight = rough * rough; f += nl * mix(lobe(nh, nv, nl, vh, min(tight * 1.9 + 0.12, 0.7)), lobe(nh, nv, nl, vh, tight), 0.34 + 0.3 * oil);
      }
      shine += l.light.rgb * f / 6.0 * PI * s.x * mix(1.1, 1.9, oil) * cavity * (1.0 - 0.6 * hairy);
    }
  }
  if (isEye) { light *= mix(0.45, 1.15, smoothstep(0.03, 0.40, sky)); }
  if (step >= 4) { shine += room(reflect(-W, N)) * (0.03 + 0.5 * pow(1.0 - nv, 5.0)) * sky * sky; }
  return vec4f(min(base * light * mix(1.0, cavity, 0.5) + shine, vec3f(12.0)), 1.0);
}

@fragment fn cloth(v: V) -> @location(0) vec4f {
  let d = collar(v.p) + 0.05 * sin(v.p.x * 2.0); if (d < 0.0) { discard; }
  let G = normalize(v.soft.xyz); let rib = smoothstep(1.15, 1.02, d); let a = atan2(v.p.x, v.p.z + 9.0);
  let side = normalize(cross(vec3f(0.0, 1.0, 0.0), G));
  var N = normalize(G + side * (0.35 * rib * sin(a * 190.0) + 0.5 * (bumps(v.p * vec3f(0.55, 0.18, 0.55)) - 0.5) * (1.0 - rib)) + 0.5 * (hash3(floor(v.p * 26.0)) - 0.5) * (1.0 - rib));
  N = normalize(N + vec3f(0.0, 1.3, 0.0) * smoothstep(0.16, 0.0, d) - vec3f(0.0, 1.0, 0.0) * smoothstep(0.14, 0.0, abs(d - 1.10)));
  let W = normalize(u.aim.xyz + u.toward.xyz * DIST - v.p); let spin = grain(v.at.xy) * 6.2831853;
  var light = room(N) * v.sky;
  for (var i = 0; i < 3; i++) { if (i == 2 && u.back < 0.5) { continue; } light += lamps[i].light.rgb * max(dot(N, lamps[i].to.xyz), 0.0) * lit(i, v.p, G, spin).x; }
  var col = vec3f(0.0135, 0.014, 0.0155) * light * (1.0 + 2.5 * pow(1.0 - max(dot(N, W), 0.0), 3.0));
  if (u.step < 1.5) { col = vec3f(0.006, 0.0063, 0.007); } else if (u.step < 2.5) { col = CLAY * light; } else if (u.step < 3.5) { col = vec3f(0.004); }
  return vec4f(mix(col, wall(v.at.xy), smoothstep(8.5, 12.5, abs(v.p.x) + 0.25 * d)), 1.0);
}

// The mesh: each edge of the model is a ribbon that faces the camera. The
// shirt pushes its edges out as vsCloth does.
struct E { @builtin(position) at: vec4f, @location(0) side: f32, @location(1) glow: f32, @location(2) wide: f32, @location(3) far: f32 };
fn dressed(p: vec3f, m: vec3f) -> vec3f { let d = collar(p); return p + m * select(0.0, 0.22 + 0.16 * smoothstep(0.0, 0.5, d) * (1.0 - smoothstep(1.0, 1.5, d)) + 0.25 * smoothstep(1.5, 5.0, d), d > 0.0); }
@vertex fn vsEdge(@builtin(vertex_index) i: u32, @location(0) a: vec4f, @location(1) b: vec4f, @location(2) na: vec4f, @location(3) nb: vec4f) -> E {
  let pa = dressed(a.xyz, na.xyz); let pb = dressed(b.xyz, nb.xyz); let first = i < 2u; let p = select(pb, pa, first); let n = select(nb.xyz, na.xyz, first);
  let W = normalize(u.aim.xyz + u.toward.xyz * DIST - p); let across = normalize(cross(pb - pa, W)); let pixel = u.right.w / min(u.res.x, u.res.y);
  let real = mix(0.014, 0.050, a.w); let w = max(real, 1.1 * pixel); let s = f32(i & 1u) * 2.0 - 1.0;
  var o: E; o.at = project(p + n * 0.02 + W * 0.05 + across * s * 0.5 * w); o.side = s; o.wide = min(real / w, 1.0);
  let key = max(dot(n, normalize(-0.5 * u.right.xyz + 0.6 * u.up.xyz + 0.6 * u.toward.xyz)), 0.0);
  o.glow = smoothstep(0.0, 0.45, dot(n, W)) * (0.10 + 0.90 * key) * mix(0.70, 1.0, a.w); o.far = smoothstep(8.5, 12.5, abs(p.x) + 0.25 * max(collar(p), 0.0)); return o;
}
@fragment fn edge(v: E) -> @location(0) vec4f { return vec4f(vec3f(0.95, 0.97, 1.0) * v.glow, v.wide * (1.0 - v.far) * (0.35 + 0.65 * v.glow)); }

// Hair: each strand is a ribbon of two or four pieces that faces the camera or the lamp.
struct H { @builtin(position) at: vec4f, @location(0) p: vec3f, @location(1) t: vec3f, @location(2) n: vec3f, @location(3) @interpolate(flat) id: vec4f, @location(4) q: vec2f, @location(5) @interpolate(flat) open: vec4f };
fn curve(root: vec4f, dir: vec4f, bend: vec4f, t: f32) -> vec3f { return root.xyz + dir.w * (dir.xyz * t + bend.xyz * t * t); }
fn strandWidth(kind: f32, t: f32) -> f32 {         // cm, full width
  let w = select(select(select(0.0070, 0.0065, kind > 0.5), 0.0080, kind > 1.5), 0.0105, kind > 2.5);
  return w * (1.0 - 0.75 * smoothstep(select(0.75, 0.25, kind > 1.5), 1.0, t));
}
struct Strand { root: vec4f, dir: vec4f, bend: vec4f, n: vec4f };
@group(1) @binding(1) var<storage, read> hairs: array<Strand>;
@group(1) @binding(2) var<storage, read_write> seen: array<u32>;
@compute @workgroup_size(64) fn comb(@builtin(global_invocation_id) at: vec3u) {
  if (at.x >= arrayLength(&seen)) { return; }
  let s = hairs[at.x]; let p = curve(s.root, s.dir, s.bend, 0.6); var a = vec4f(0.0);
  if (dot(s.n.xyz, u.toward.xyz) >= -0.5) {
    let spin = fract(f32(at.x) * 0.618034) * 6.2831853;
    for (var i = 0; i < 3; i++) { if (i < 2 || u.back > 0.5) { a[i] = lit(i, p, normalize(s.n.xyz) * 0.6, spin).x; } }
  }
  seen[at.x] = pack4x8unorm(a);
}
@vertex fn vsHair(@builtin(vertex_index) i: u32, @builtin(instance_index) id: u32, @location(0) root: vec4f, @location(1) dir: vec4f, @location(2) bend: vec4f, @location(3) n: vec4f, @location(4) open: vec4f) -> H {
  let t = f32(i / 2u) / u.low.w; let side = f32(i & 1u) * 2.0 - 1.0;
  let p = curve(root, dir, bend, t); let g = normalize(dir.xyz + 2.0 * bend.xyz * t);
  let W = normalize(u.aim.xyz + u.toward.xyz * DIST - p); let across = normalize(cross(g, W));
  let pixel = u.right.w / min(u.res.x, u.res.y); let real = strandWidth(root.w, t) * select(1.0, u.jitter.w, root.w < 0.5); let w = max(real, 0.9 * pixel);
  var o: H; o.p = p; o.at = project(p + across * side * 0.5 * w); o.t = g; o.n = n.xyz; o.id = vec4f(root.w, bend.w, n.w, f32(id)); o.q = vec2f(t, real / w); o.open = open;
  if (dot(n.xyz, u.toward.xyz) < -0.5) { o.at = vec4f(0.0, 0.0, -1.0, 1.0); }   // on the far side of the head: one answer for the whole strand
  return o;
}
struct HL { @builtin(position) at: vec4f, @location(0) @interpolate(flat) skip: f32 };
@vertex fn vsHairLamp(@builtin(vertex_index) i: u32, @builtin(instance_index) id: u32, @location(0) root: vec4f, @location(1) dir: vec4f, @location(2) bend: vec4f, @location(3) n: vec4f) -> HL {
  let t = f32(i / 2u) / u.low.w; let side = f32(i & 1u) * 2.0 - 1.0; let texel = 2.0 * REACH / 2048.0;
  let p = curve(root, dir, bend, t); let g = normalize(dir.xyz + 2.0 * bend.xyz * t); let across = normalize(cross(g, lamp.to.xyz) + 1e-4);
  var o: HL; o.at = vec4f(onLamp(lamp, p + across * side * 0.6 * texel), 1.0);
  o.skip = f32(fract(f32(id) * 0.618034 + u.jitter.z * 0.754878) > strandWidth(root.w, 0.4) * select(1.0, u.jitter.w, root.w < 0.5) / (1.2 * texel));
  return o;
}
@fragment fn fsHairLamp(v: HL) { if (v.skip > 0.5) { discard; } }
@fragment fn strand(v: H) -> @location(0) vec4f {
  let kind = v.id.x; let shadeOf = v.id.y; let T = normalize(v.t); let W = normalize(u.aim.xyz + u.toward.xyz * DIST - v.p);
  // grey, white and dark hairs mixed; more white at the temples and on the chin
  let h = hash3(vec3f(v.id.w, 3.0, 7.0)); let old = clamp(0.46 + 0.24 * smoothstep(4.0, -2.0, v.p.y) + (0.30 * smoothstep(-8.5, -11.0, v.p.y) - 0.30) * f32(kind > 0.5 && kind < 1.5) - 0.26 * f32(kind > 1.5), 0.0, 1.0);
  var base = mix(vec3f(0.020, 0.017, 0.015), vec3f(0.060, 0.050, 0.042), h.y); if (h.x < old) { base = mix(vec3f(0.13, 0.118, 0.100), vec3f(0.33, 0.305, 0.265), h.z); }
  if (kind > 2.5) { base = vec3f(0.018, 0.013, 0.010); }
  let spin = grain(v.at.xy) * 6.2831853; let N = normalize(v.n); let tw = dot(T, W); let sw = sqrt(max(0.0, 1.0 - tw * tw));
  let root = mix(0.22, 1.0, smoothstep(0.0, 0.8, v.q.x)); let open = select(root, mix(0.75, 1.0, v.q.x), kind > 0.5);
  var col = base * room(normalize(N + 0.5 * W)) * 1.3 * open;
  for (var i = 0; i < 3; i++) {
    if (i == 2 && u.back < 0.5) { continue; }
    let l = lamps[i]; let s = v.open[i]; let L = onto(l, i32(v.id.w) % 7, spin);
    let tl = dot(T, L); let sl = sqrt(max(0.0, 1.0 - tl * tl)); let round = saturate(0.5 * dot(N, L) + 0.62);
    // two shifted highlights along the strand, and light through it from behind
    let a = tl + tw; let first = exp(-pow((a + 0.10) / 0.13, 2.0)); let second = exp(-pow((a - 0.16) / 0.26, 2.0));
    let through = pow(max(0.0, -dot(W, L)), 3.0) * exp(-pow(a / 0.35, 2.0));
    col += l.light.rgb * s * open * round * (base * sl * 0.85 + 0.20 * mix(1.0, 0.45, f32(kind > 0.5)) * first * sl + 0.75 * base * second * sl + 1.3 * sqrt(base) * base * through);
  }
  // the share of the pixel, at random to a full quarter: the dither of the GPU leaves a pattern
  let part = v.q.y * (1.0 - 0.6 * smoothstep(0.8, 1.0, v.q.x)); let toss = hash3(vec3f(v.at.xy, u.jitter.z + v.id.w * 0.37)).x;
  return vec4f(min(col, vec3f(8.0)), floor(part * 4.0 + toss) / 4.0);
}

// The picture: the mean of the frames so far, then the curve of a film.
@group(0) @binding(0) var now: texture_2d<f32>;
@fragment fn keep(@builtin(position) at: vec4f) -> @location(0) vec4f { return textureLoad(now, vec2i(at.xy), 0); }
@fragment fn film(@builtin(position) at: vec4f) -> @location(0) vec4f {
  var c = max(textureLoad(now, vec2i(at.xy), 0).rgb, vec3f(0.0));
  c *= 1.12 * pow(max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 1e-4) / 0.18, 0.17);   // contrast about middle grey
  c = c * (1.0 + c / 7.0) / (1.0 + c * 0.72);                        // soft shoulder
  let y = dot(c, vec3f(0.2126, 0.7152, 0.0722)); c = mix(vec3f(y), c, 0.92);
  let g = hash3(vec3f(at.xy, 5.0)); c = pow(clamp(c, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2));
  return vec4f(c + (g.x + g.y - 1.0) * 0.011, 1.0);
}
`;

const SHADOW = 2048;
const MIP_WGSL = `@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var s: sampler;
struct O { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> O { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return O(vec4f(q * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0), q); }
@fragment fn fs(o: O) -> @location(0) vec4f { return textureSample(t, s, o.uv); }`;

function upload(device, image, format) {           // with its smaller copies
  const size = [image.width, image.height], mipLevelCount = 1 + Math.floor(Math.log2(Math.max(...size)));
  const tex = device.createTexture({ size, format, mipLevelCount, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
  if (image.data) device.queue.writeTexture({ texture: tex }, image.data, { bytesPerRow: 4 * size[0] }, size);
  else device.queue.copyExternalImageToTexture({ source: image }, { texture: tex }, size);
  const module = device.createShaderModule({ code: MIP_WGSL }), smp = device.createSampler({ minFilter: 'linear' });
  const pipe = device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format }] } });
  const enc = device.createCommandEncoder(), level = l => tex.createView({ baseMipLevel: l, mipLevelCount: 1 });
  for (let l = 1; l < mipLevelCount; l++) {
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: level(l), loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(pipe); pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: level(l - 1) }, { binding: 1, resource: smp }] }));
    pass.draw(3); pass.end();
  }
  device.queue.submit([enc.finish()]);
  return tex.createView();
}

export function readHead(bin) {
  const n = new DataView(bin).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 4, n))), a = 4 + n, b = a + 20 * meta.nv, c = b + 2 * meta.ni;
  return { ...meta, verts: new Uint8Array(bin, a, 20 * meta.nv), index: new Uint16Array(bin.slice(b, c)), hair: new DataView(bin, c, 12 * meta.nh) };
}
// 16 floats a strand: root + kind, direction + length, bend + shade, skin normal + scalp density.
// Each scalp record gives THICK strands, a little apart.
const THICK = 9;
export function strands(mesh) {
  const shadeAt = i => mesh.hair.getUint8(12 * i + 5); let scalp = 0; for (let i = 0; i < mesh.nh; i++) if (shadeAt(i) < 100) scalp++;
  const v = new DataView(mesh.verts.buffer, mesh.verts.byteOffset), out = new Float32Array(16 * (mesh.nh + scalp * (THICK - 1))), h = mesh.hair, r = rng(5);
  let nth = 0;
  for (let i = 0; i < mesh.nh; i++) {
    const t = 3 * h.getUint16(12 * i, true), s = h.getUint8(12 * i + 2) / 255, w = h.getUint8(12 * i + 3) / 255, part = [Math.max(0, 1 - s - w), s, w], shade = h.getUint8(12 * i + 5);
    const o = 16 * i;
    for (let j = 0; j < 3; j++) {
      const b = 20 * mesh.index[t + j];
      for (let k = 0; k < 3; k++) { out[o + k] += part[j] * (mesh.low[k] + mesh.span[k] * v.getUint16(b + 2 * k, true) / 65535); out[o + 12 + k] += part[j] * v.getInt8(b + 12 + k) / 127; }
    }
    for (let k = 0; k < 3; k++) { out[o + 4 + k] = h.getInt8(12 * i + 6 + k) / 127; out[o + 8 + k] = h.getInt8(12 * i + 9 + k) / 127; }
    out[o + 3] = shade < 100 ? 0 : shade < 150 ? 1 : shade < 200 ? 2 : 3; out[o + 7] = h.getUint8(12 * i + 4) / 100; out[o + 11] = shade / 255;
    if (shade < 100) { for (let c = 1; c < THICK; c++) {
      const extra = 16 * (mesh.nh + scalp * (c - 1) + nth);      // copy after copy: a part of the list is an even, thinner head of hair
      out.copyWithin(extra, o, o + 16); out[extra + 7] *= 0.7 + 0.5 * r();
      const n = out.subarray(o + 12, o + 15), j = [0, 1, 2].map(() => 0.17 * (r() - 0.5)), lift = j[0] * n[0] + j[1] * n[1] + j[2] * n[2];
      for (let k = 0; k < 3; k++) { out[extra + k] += j[k] - lift * n[k]; out[extra + 4 + k] += 0.4 * (r() - 0.5); out[extra + 8 + k] += 0.3 * (r() - 0.5); }
    } nth++; }
  }
  return out;
}

// The edges of the model, 16 floats each: end + bold, end, two normals. GNM is
// made of quads and the file has triangles: two triangles in sequence that share
// an edge were one quad, and the shared edge is not an edge of the model.
// Each second line is bold: a line keeps its kind through a point with four
// edges, and the two opposite sides of a quad are of different kinds.
export function edges(mesh) {
  const v = new DataView(mesh.verts.buffer, mesh.verts.byteOffset), ix = mesh.index, all = new Map(), at = new Map(), across = new Map();
  const xyz = i => [0, 1, 2].map(k => v.getUint16(20 * i + 2 * k, true)), point = i => xyz(i).map((x, k) => mesh.low[k] + mesh.span[k] * x / 65535), normal = i => [0, 1, 2].map(k => v.getInt8(20 * i + 12 + k) / 127);
  const place = i => { const [x, y, z] = xyz(i); return x + 65536 * (y + 65536 * z); }, key = (a, b) => { const x = place(a), y = place(b); return x < y ? x + '_' + y : y + '_' + x; };
  const push = (map, k, x) => map.has(k) ? map.get(k).push(x) : map.set(k, [x]), sides = t => [0, 1, 2].map(k => [ix[t + k], ix[t + (k + 1) % 3]]);
  for (let t = 0; t < ix.length;) {
    const one = sides(t), two = t + 3 < ix.length ? sides(t + 3) : [], other = new Set(two.map(e => key(...e))), cut = one.findIndex(e => other.has(key(...e)));
    const loop = cut < 0 ? one : [...one, ...two].filter(e => key(...e) !== key(...one[cut])), ks = loop.map(e => key(...e));
    loop.forEach((e, i) => { if (!all.has(ks[i])) { all.set(ks[i], e); for (const x of e) push(at, place(x), ks[i]); } });
    if (cut >= 0) for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (!loop[i].some(x => loop[j].some(y => place(x) === place(y)))) { push(across, ks[i], ks[j]); push(across, ks[j], ks[i]); }
    // at a point, the two sides of one quad are not one line
    if (cut >= 0) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j && loop[i].some(x => loop[j].some(y => place(x) === place(y)))) push(across, 'corner' + ks[i], ks[j]);
    t += cut < 0 ? 3 : 6;
  }
  const bold = new Map();
  for (const start of all.keys()) {
    if (bold.has(start)) continue;
    bold.set(start, 1); const queue = [start];
    for (let i = 0; i < queue.length; i++) {
      const k = queue[i], me = bold.get(k), beside = new Set(across.get('corner' + k)), give = (x, b) => { if (!bold.has(x)) { bold.set(x, b); queue.push(x); } };
      for (const p of all.get(k)) { const here = at.get(place(p)); if (here.length === 4) for (const x of here) if (x !== k && !beside.has(x)) give(x, me); }
      for (const x of across.get(k) || []) give(x, 1 - me);
    }
  }
  const out = new Float32Array(16 * all.size); let o = 0;
  for (const [k, [a, b]] of all) { out.set([...point(a), bold.get(k), ...point(b), 0, ...normal(a), 0, ...normal(b), 0], o); o += 16; }
  return out;
}

const STILL = 33;                                  // frames of a finished picture; the first, with less hair, is not in the mean
// Lamps, fixed to the camera: direction, half size (tangent), colour x power.
const LAMPS = [
  { to: [-0.62, 0.52, 0.62], size: [0.50, 0.50], light: [1.75, 1.63, 1.50] },     // large soft lamp, left, high
  { to: [0.95, 0.34, -0.20], size: [0.16, 0.50], light: [1.65, 1.68, 1.75] },     // tall strip, right, a little behind
  { to: [0.55, 0.28, -0.85], size: [0.22, 0.22], light: [3.6, 3.3, 3.0] },        // the lamp behind him
];

// The white surface has one near lamp from the left and a weak fill.
const PLAIN = [{ to: [-0.60, 0.62, 0.50], size: [0.30, 0.30], light: [1.45, 1.45, 1.38] }, { to: [0.80, 0.25, 0.30], size: [0.6, 0.6], light: [0.16, 0.16, 0.17] }, LAMPS[2]];

export async function createHead(device, format, { bin, skin, relief }) {
  device.pushErrorScope('validation');
  const mesh = readHead(bin), HDR = 'rgba16float';
  const make = (data, usage) => { const b = device.createBuffer({ size: Math.ceil(data.byteLength / 4) * 4, usage: usage | GPUBufferUsage.COPY_DST, mappedAtCreation: true }); new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)); b.unmap(); return b; };
  const verts = make(mesh.verts, GPUBufferUsage.VERTEX), index = make(mesh.index, GPUBufferUsage.INDEX), comb_ = strands(mesh), hair = make(comb_, GPUBufferUsage.VERTEX | GPUBufferUsage.STORAGE), nHair = comb_.length / 16, someHair = copies => mesh.nh + copies * (nHair - mesh.nh) / (THICK - 1);
  const edge_ = edges(mesh), wires = make(edge_, GPUBufferUsage.VERTEX), nEdge = edge_.length / 16;
  const seen = device.createBuffer({ size: 4 * nHair, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.STORAGE });
  const cut = HEAD_WGSL.indexOf('// The picture:'), pick = f => HEAD_WGSL.slice(HEAD_WGSL.indexOf(f), HEAD_WGSL.indexOf('\n}\n', HEAD_WGSL.indexOf(f)) + 3);
  const module = device.createShaderModule({ code: HEAD_WGSL.slice(0, cut) }), post = device.createShaderModule({ code: pick('@vertex fn vsBack') + pick('fn hash3') + HEAD_WGSL.slice(cut) });
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, FR = GPUShaderStage.FRAGMENT, CO = GPUShaderStage.COMPUTE;
  const sceneOnly = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: VF, buffer: {} }] });
  const scene = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: VF | CO, buffer: {} }, { binding: 1, visibility: FR, sampler: {} }, { binding: 2, visibility: FR, texture: {} }, { binding: 3, visibility: FR, texture: {} },
    { binding: 4, visibility: FR | CO, buffer: {} }, { binding: 5, visibility: FR | CO, texture: { sampleType: 'depth', viewDimension: '2d-array' } }] });
  const lampLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: {} }] });
  const combLayout = device.createBindGroupLayout({ entries: [{ binding: 1, visibility: CO, buffer: { type: 'read-only-storage' } }, { binding: 2, visibility: CO, buffer: { type: 'storage' } }] });
  const picture = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: FR, texture: { sampleType: 'unfilterable-float' } }] });
  const buffers = [{ arrayStride: 20, attributes: [{ shaderLocation: 0, offset: 0, format: 'unorm16x4' }, { shaderLocation: 1, offset: 8, format: 'unorm16x2' }, { shaderLocation: 2, offset: 12, format: 'snorm8x4' }, { shaderLocation: 3, offset: 16, format: 'snorm8x4' }] }];
  const strandsIn = [{ arrayStride: 64, stepMode: 'instance', attributes: [0, 1, 2, 3].map(i => ({ shaderLocation: i, offset: 16 * i, format: 'float32x4' })) }], litIn = [...strandsIn, { arrayStride: 4, stepMode: 'instance', attributes: [{ shaderLocation: 4, offset: 0, format: 'unorm8x4' }] }];
  const layoutOf = (...l) => device.createPipelineLayout({ bindGroupLayouts: l }), layout = layoutOf(scene), lampPL = layoutOf(sceneOnly, lampLayout), solid = { format: 'depth24plus', depthCompare: 'less', depthWriteEnabled: true };
  const draw = (vertex, entryPoint, primitive = { cullMode: 'back' }, depthStencil = solid, extra = {}) => device.createRenderPipelineAsync({ layout, vertex, fragment: { module, entryPoint, targets: [{ format: HDR }] }, depthStencil, multisample: { count: 4, ...extra }, primitive });
  const full = (entryPoint, target) => device.createRenderPipelineAsync({ layout: layoutOf(picture), vertex: { module: post, entryPoint: 'vsBack' }, fragment: { module: post, entryPoint, targets: [target] } });
  const depth32 = { format: 'depth32float', depthCompare: 'less', depthWriteEnabled: true }, mean = { srcFactor: 'constant', dstFactor: 'one-minus-constant' }, strip = { topology: 'triangle-strip' };
  const [body, shirt, wall, hairPipe, lampPipe, hairLamp, keep, film, combPipe, edgePipe] = await Promise.all([
    draw({ module, entryPoint: 'vs', buffers }, 'shade'), draw({ module, entryPoint: 'vsCloth', buffers }, 'cloth'),
    draw({ module, entryPoint: 'vsBack' }, 'fsBack', {}, { format: 'depth24plus', depthCompare: 'always', depthWriteEnabled: false }),
    draw({ module, entryPoint: 'vsHair', buffers: litIn }, 'strand', strip, solid, { alphaToCoverageEnabled: true }),
    device.createRenderPipelineAsync({ layout: lampPL, vertex: { module, entryPoint: 'vsLamp', buffers }, depthStencil: depth32 }),
    device.createRenderPipelineAsync({ layout: lampPL, vertex: { module, entryPoint: 'vsHairLamp', buffers: strandsIn }, fragment: { module, entryPoint: 'fsHairLamp', targets: [] }, depthStencil: depth32, primitive: strip }),
    full('keep', { format: HDR, blend: { color: mean, alpha: mean } }), full('film', { format }),
    device.createComputePipelineAsync({ layout: layoutOf(scene, combLayout), compute: { module, entryPoint: 'comb' } }),
    draw({ module, entryPoint: 'vsEdge', buffers: strandsIn }, 'edge', strip, { ...solid, depthWriteEnabled: false }, { alphaToCoverageEnabled: true }),
  ]);
  const uniform = size => device.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const ubo = uniform(192), lampBuf = uniform(192), lampOne = LAMPS.map(() => uniform(64));
  const shadow = device.createTexture({ size: [SHADOW, SHADOW, 3], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
  const layers = LAMPS.map((_, i) => shadow.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }));
  const smp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 });
  const res = [{ buffer: ubo }, smp, upload(device, skin, 'rgba8unorm-srgb'), upload(device, relief, 'rgba8unorm'), { buffer: lampBuf }, shadow.createView({ dimension: '2d-array' })];
  const bind = device.createBindGroup({ layout: scene, entries: res.map((resource, binding) => ({ binding, resource })) });
  const one = (l, resource) => device.createBindGroup({ layout: l, entries: [{ binding: 0, resource }] });
  const bindSolo = one(sceneOnly, { buffer: ubo }), bindLamp = lampOne.map(buffer => one(lampLayout, { buffer }));
  const bindComb = device.createBindGroup({ layout: combLayout, entries: [{ binding: 1, resource: { buffer: hair } }, { binding: 2, resource: { buffer: seen } }] });
  const err = await device.popErrorScope();
  if (err) throw new Error(err.message);

  let t = null, w = 0, h = 0, last = '', frame = 0;
  const unit = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return {
    draw(view, o) {
      if (o.w !== w || o.h !== h) {
        if (t) for (const x of t.all) x.destroy();
        w = o.w; h = o.h;
        const all = [], target = (f, sampleCount, usage) => { const x = device.createTexture({ size: [w, h], sampleCount, format: f, usage: usage | GPUTextureUsage.RENDER_ATTACHMENT }); all.push(x); return x.createView(); };
        t = { all, colour: target(HDR, 4, 0), depth: target('depth24plus', 4, 0), now: target(HDR, 1, GPUTextureUsage.TEXTURE_BINDING), sum: target(HDR, 1, GPUTextureUsage.TEXTURE_BINDING) };
        t.bindNow = one(picture, t.now); t.bindSum = one(picture, t.sum);
      }
      const key = JSON.stringify(o); if (key !== last) { last = key; frame = 0; }
      const enc = device.createCommandEncoder();
      if (frame < STILL) {
        const cp = Math.cos(o.pitch), sp = Math.sin(o.pitch), cy = Math.cos(o.yaw), sy = Math.sin(o.yaw);
        const turn = ([x, y, z]) => { const b = cp * y - sp * z, c = sp * y + cp * z; return [cy * x + sy * c, b, -sy * x + cy * c]; };
        const aim = o.close ? turn([1.9, -2.2, 3]).map((x, i) => x + [0, 0, -3][i]) : [0, -3.4, -5.5];
        // while the view changes: less and wider hair, of fewer pieces
        const copies = frame ? THICK - 1 : o.lite ? 0 : 2, wide = [3.5, 0, 2][copies] || 1, pieces = frame ? 4 : 2, count = someHair(copies);
        const f = new Float32Array(48), hairOn = o.step >= 5, lamps = o.step === 2 ? PLAIN : LAMPS;
        f.set([w, h, o.step, o.back ? 1 : 0, ...turn([1, 0, 0]), o.close ? 8.4 : 28.5, ...turn([0, 1, 0]), o.close ? 1 : 0, ...turn([0, 0, 1]), 0, ...aim, 0, ...mesh.low, pieces, ...mesh.span, 0]);
        // he looks at the camera as far as eyes turn
        const cam = turn([0, 0, 95]).map((x, i) => x + aim[i]);
        mesh.eyes.forEach((e, i) => {
          const g = unit(cam.map((x, k) => x - e.ball[k])), side = Math.hypot(g[0], g[1]), most = Math.sin(0.50), k = g[2] < 0 ? 0 : 0.7 * Math.min(1, most / side), r = Math.hypot(...e.iris.map((x, k) => x - e.ball[k]));
          const d = [g[0] * k, g[1] * k]; d.push(Math.sqrt(1 - d[0] ** 2 - d[1] ** 2));
          f.set([...e.ball, 0, ...d.map((x, k) => e.ball[k] + r * x), e.r], 28 + 8 * i);
        });
        f.set([(frame * 0.7548777 + 0.5) % 1 - 0.5, (frame * 0.5698403 + 0.5) % 1 - 0.5, frame, wide], 44);
        device.queue.writeBuffer(ubo, 0, f);
        // The lamps stay with the camera, so the shadow maps are drawn for each view.
        const all = new Float32Array(48);
        lamps.forEach((l, i) => {
          const to = unit(turn(l.to)), right = unit(cross([0, 1, 0], to)), up = cross(to, right), a = new Float32Array([...right, l.size[0], ...up, l.size[1], ...to, 0, ...l.light, 0]);
          all.set(a, 16 * i); device.queue.writeBuffer(lampOne[i], 0, a);
        });
        device.queue.writeBuffer(lampBuf, 0, all);
        const mount = p => { p.setVertexBuffer(0, verts); p.setIndexBuffer(index, 'uint16'); p.drawIndexed(mesh.ni); }, comb = (p, pipe) => { p.setPipeline(pipe); p.setVertexBuffer(0, hair); if (pipe === hairPipe) p.setVertexBuffer(1, seen); p.draw(2 * pieces + 2, count); };
        // a shadow map holds a random part of the thin hairs: a new part each fourth frame
        const shade = !frame || frame % 4 === 1;
        if (shade) for (let i = 0; i < (o.back ? 3 : 2); i++) {
          const p = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: layers[i], depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
          p.setBindGroup(0, bindSolo); p.setBindGroup(1, bindLamp[i]); p.setPipeline(lampPipe); mount(p); if (hairOn) comb(p, hairLamp); p.end();
        }
        if (shade && hairOn) { const c = enc.beginComputePass(); c.setPipeline(combPipe); c.setBindGroup(0, bind); c.setBindGroup(1, bindComb); c.dispatchWorkgroups(Math.ceil(count / 64)); c.end(); }
        const p = enc.beginRenderPass({ colorAttachments: [{ view: t.colour, resolveTarget: t.now, loadOp: 'clear', storeOp: 'discard' }], depthStencilAttachment: { view: t.depth, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' } });
        p.setBindGroup(0, bind); p.setPipeline(wall); p.draw(3); p.setPipeline(shirt); mount(p); p.setPipeline(body); mount(p); if (hairOn) comb(p, hairPipe);
        if (o.step === 1) { p.setPipeline(edgePipe); p.setVertexBuffer(0, wires); p.draw(4, nEdge); } p.end();
        const q = enc.beginRenderPass({ colorAttachments: [{ view: t.sum, loadOp: frame > 1 ? 'load' : 'clear', storeOp: 'store' }] });
        q.setPipeline(keep); q.setBindGroup(0, t.bindNow); q.setBlendConstant(Array(4).fill(1 / Math.max(1, frame))); q.draw(3); q.end();
        frame++;
      }
      const p = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] });
      p.setPipeline(film); p.setBindGroup(0, t.bindSum); p.draw(3); p.end();
      device.queue.submit([enc.finish()]);
      return frame < STILL;
    },
    idle: () => device.queue.onSubmittedWorkDone(),
  };
}
