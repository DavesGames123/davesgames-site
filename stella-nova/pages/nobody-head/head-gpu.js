// ============================================================================
//  NOBODY, TAKEN APART  ·  head-gpu.js — the head of Figure 1 (no DOM)
// ----------------------------------------------------------------------------
//  Our own head: a signed distance field. A compute pass bakes the distance
//  into a 3D texture once, at load. Each frame then marches rays through that
//  texture, and evaluates the exact formula only at the point it hits.
//  It shares nothing with the studied renderer but the order of the ideas.
//  main.js draws it to a canvas; render.mjs draws it in Deno to a file.
//    createHead(device, format) -> { draw(view, opts) }
//    opts: { w, h, yaw, pitch, step 1..5, back 0|1, close 0|1 }
//  grep -n: "fn bake"  "fn map"  "fn exact"  "fn albedo"  "fn pore"  "fn lobe"  "fn fs"
// ============================================================================
import { colourTable, LUT } from './models.js';

// The baked box: cells, cell size and low corner, in units of 100 mm.
// 256 cells of two bytes make a row of 512 bytes, which the copy needs.
const GRID = [256, 256, 192], CELL = 0.0115, LOW = [-1.472, -1.74, -0.98];

export const HEAD_WGSL = /* wgsl */ `
struct U { res: vec2f, yaw: f32, pitch: f32, step: f32, back: f32, close: f32, pad: f32 };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> lut: array<vec4f>;
@group(0) @binding(2) var volume: texture_3d<f32>;
@group(0) @binding(3) var smooth_: sampler;
@group(0) @binding(4) var<storage, read_write> cells: array<u32>;
const GRID = vec3f(${GRID.map(n => n + '.0').join(', ')});
const LOW = vec3f(${LOW.join(', ')});
const CELL = ${CELL};

fn smin(a: f32, b: f32, k: f32) -> f32 { let h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
fn smax(a: f32, b: f32, k: f32) -> f32 { return -smin(-a, -b, k); }
fn ell(p: vec3f, r: vec3f) -> f32 { let k0 = length(p / r); let k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / max(k1, 1e-6); }
fn cap(p: vec3f, a: vec3f, b: vec3f, ra: f32, rb: f32) -> f32 {
  let pa = p - a; let ba = b - a; let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}
const EYE = vec3f(0.29, 0.03, 0.70);

// Distance to the skin, without the eyeballs. q is mirrored in x.
fn skin(p: vec3f) -> f32 {
  let q = vec3f(abs(p.x), p.y, p.z);
  var d = ell(p - vec3f(0.0, 0.24, -0.06), vec3f(0.76, 0.92, 0.94));
  d = smin(d, ell(p - vec3f(0.0, -0.22, 0.20), vec3f(0.62, 0.76, 0.68)), 0.22);
  d = smin(d, ell(p - vec3f(0.0, -0.74, 0.55), vec3f(0.24, 0.17, 0.23)), 0.20);
  d = smin(d, cap(q, vec3f(0.55, -0.45, 0.05), vec3f(0.16, -0.80, 0.55), 0.15, 0.10), 0.18);
  d = smin(d, length(q - vec3f(0.41, -0.13, 0.62)) - 0.17, 0.20);
  d = smin(d, cap(q, vec3f(0.08, 0.20, 0.83), vec3f(0.50, 0.21, 0.65), 0.085, 0.06), 0.14);
  d = smax(d, -ell(q - vec3f(0.30, 0.03, 0.90), vec3f(0.21, 0.14, 0.22)), 0.09);
  // lids: a shell on the eyeball with an almond opening
  let e = q - EYE;
  let open = 0.050 * max(0.0, 1.0 - pow((e.x) / 0.155, 2.0));
  let lid = max(max(length(e) - 0.183, -(length(e) - 0.158)), max(open - abs(e.y - 0.012 * e.x), -e.z));
  d = smin(d, lid, 0.035);
  // nose
  var n = cap(p, vec3f(0.0, 0.11, 0.84), vec3f(0.0, -0.27, 1.07), 0.055, 0.095);
  n = smin(n, length(p - vec3f(0.0, -0.30, 1.04)) - 0.105, 0.05);
  n = smin(n, length(q - vec3f(0.115, -0.33, 0.95)) - 0.078, 0.07);
  d = smin(d, n, 0.10);
  d = smax(d, -ell(q - vec3f(0.065, -0.405, 1.00), vec3f(0.048, 0.03, 0.06)), 0.025);
  // lips
  d = smin(d, cap(q, vec3f(0.0, -0.545, 0.885), vec3f(0.215, -0.575, 0.775), 0.047, 0.012), 0.05);
  d = smin(d, cap(q, vec3f(0.0, -0.628, 0.865), vec3f(0.19, -0.590, 0.775), 0.056, 0.014), 0.04);
  d = smax(d, -cap(q, vec3f(0.0, -0.583, 0.945), vec3f(0.23, -0.578, 0.80), 0.014, 0.006), 0.012);
  // ears: leaning back, wide above and narrow at the lobe, with a rim, an
  // inner ridge and a bowl
  var er = q - vec3f(0.785, -0.07, -0.08);
  er = vec3f(er.x + 0.30 * er.z, er.y, (er.z + 0.22 * er.y) / (1.0 + 1.3 * clamp(er.y, -0.35, 0.35)));
  var ear = ell(er, vec3f(0.060, 0.235, 0.145));
  ear = smax(ear, -ell(er - vec3f(0.062, 0.035, 0.012), vec3f(0.050, 0.165, 0.098)), 0.025);
  ear = smin(ear, cap(er, vec3f(0.018, 0.10, -0.035), vec3f(0.022, -0.09, -0.045), 0.020, 0.024), 0.03);
  ear = smax(ear, -ell(er - vec3f(0.050, -0.025, 0.030), vec3f(0.060, 0.060, 0.045)), 0.02);
  ear *= 0.7;                                        // the bent space stretches distances
  d = smin(d, ear, 0.04);
  // neck and shoulders
  d = smin(d, cap(p, vec3f(0.0, -0.55, -0.12), vec3f(0.0, -1.45, -0.14), 0.37, 0.40), 0.14);
  d = smin(d, ell(p - vec3f(0.0, -1.78, -0.20), vec3f(1.25, 0.40, 0.55)), 0.25);
  return d;
}
fn ball(p: vec3f) -> f32 { return length(vec3f(abs(p.x), p.y, p.z) - EYE) - 0.158; }
fn exact(p: vec3f) -> f32 { return min(skin(p), ball(p)); }
// The baked distance. Outside the box, and for the round eye, the formula.
fn map(p: vec3f) -> f32 {
  let c = (p - LOW) / (CELL * GRID); let edge = 0.5 / GRID;
  if (any(c < edge) || any(c > 1.0 - edge)) { return exact(p); }
  return min(textureSampleLevel(volume, smooth_, c, 0.0).r, ball(p));
}
// Two cells for each 32-bit word.
@compute @workgroup_size(4, 4, 4) fn bake(@builtin(global_invocation_id) g: vec3u) {
  let n = vec3u(GRID); let at = LOW + (vec3f(vec3u(g.x * 2u, g.yz)) + 0.5) * CELL;
  cells[g.x + (n.x / 2u) * (g.y + n.y * g.z)] = pack2x16float(vec2f(skin(at), skin(at + vec3f(CELL, 0.0, 0.0))));
}
fn normal(p: vec3f, e: f32) -> vec3f {
  let k = vec2f(1.0, -1.0);
  return normalize(k.xyy * exact(p + k.xyy * e) + k.yyx * exact(p + k.yyx * e) + k.yxy * exact(p + k.yxy * e) + k.xxx * exact(p + k.xxx * e));
}

fn hash3(c: vec3f) -> vec3f {
  var v = vec3u(vec3i(c) + 1000) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v = v ^ (v >> vec3u(16u));
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3f(v >> vec3u(8u)) / 16777216.0;
}
fn noise(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let w = f * f * (3.0 - 2.0 * f);
  var s = 0.0;
  for (var k = 0; k < 8; k++) {
    let o = vec3f(f32(k & 1), f32((k >> 1) & 1), f32((k >> 2) & 1));
    let t = mix(1.0 - w, w, o);
    s += t.x * t.y * t.z * hash3(i + o).x;
  }
  return s;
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
  let edge = sqrt(b) - sqrt(a);
  let pit = select(0.0, exp(-a * 18.0), id > 0.45);
  return smoothstep(0.0, 0.28, edge) - 1.3 * pit;
}

fn look(mel: f32, blood: f32) -> vec3f {
  let n = ${LUT.n}.0;
  let x = clamp(log(mel / ${LUT.mel[0]}) / log(${LUT.mel[1] / LUT.mel[0]}), 0.0, 1.0) * (n - 1.0);
  let y = clamp(log(blood / ${LUT.blood[0]}) / log(${LUT.blood[1] / LUT.blood[0]}), 0.0, 1.0) * (n - 1.0);
  let i = u32(min(x, n - 2.0)); let j = u32(min(y, n - 2.0)); let w = vec2f(x - f32(i), y - f32(j)); let N = u32(n);
  return mix(mix(lut[j * N + i].rgb, lut[j * N + i + 1u].rgb, w.x), mix(lut[(j + 1u) * N + i].rgb, lut[(j + 1u) * N + i + 1u].rgb, w.x), w.y);
}
fn spot(q: vec3f, c: vec3f, r: vec3f) -> f32 { return exp(-dot((q - c) / r, (q - c) / r)); }
// Melanin and blood by place, then the colour from the optics table.
fn albedo(p: vec3f) -> vec3f {
  let q = vec3f(abs(p.x), p.y, p.z);
  var mel = 0.030 * (0.82 + 0.36 * noise(p * 9.0)) * (0.9 + 0.2 * noise(p * 31.0));
  var blood = 0.018 * (0.75 + 0.5 * noise(p * 13.0 + 5.0));
  blood += 0.030 * spot(q, vec3f(0.42, -0.20, 0.68), vec3f(0.22, 0.16, 0.25));   // cheeks
  blood += 0.028 * spot(p, vec3f(0.0, -0.31, 1.08), vec3f(0.20, 0.13, 0.20));    // nose
  blood += 0.030 * spot(q, vec3f(0.80, -0.05, -0.05), vec3f(0.16, 0.30, 0.22));  // ears
  let lips = 1.0 - smoothstep(0.55, 1.15, length((q - vec3f(0.0, -0.588, 0.86)) / vec3f(0.215, 0.085 - 0.11 * q.x, 0.20)));
  blood = mix(blood, 0.075, lips);
  mel *= 1.0 + 0.8 * spot(q, vec3f(0.29, 0.04, 0.82), vec3f(0.20, 0.10, 0.15));
  var c = look(mel, blood);
  let brow = spot(q, vec3f(0.29, 0.20 - 0.35 * (q.x - 0.29) * (q.x - 0.29), 0.86), vec3f(0.19, 0.032, 0.25));
  c = mix(c, vec3f(0.035, 0.022, 0.015), clamp(brow * (0.45 + noise(p * vec3f(90.0, 40.0, 90.0))), 0.0, 0.85));
  let scalp = smoothstep(0.62, 0.78, p.y - 0.55 * max(p.z - 0.15, 0.0) + 0.04 * noise(p * 40.0));
  return mix(c, c * 0.55, scalp);
}

fn lobe(nh: f32, nv: f32, nl: f32, vh: f32, a: f32) -> f32 {
  let d = nh * nh * (a * a - 1.0) + 1.0; let D = a * a / (3.14159265 * d * d);
  let V = 0.5 / max(nl * sqrt(nv * nv * (1.0 - a * a) + a * a) + nv * sqrt(nl * nl * (1.0 - a * a) + a * a), 1e-5);
  return D * V * (0.028 + 0.972 * pow(1.0 - vh, 5.0));
}
fn shadow(p: vec3f, L: vec3f) -> f32 {
  var t = 0.03; var s = 1.0;
  for (var i = 0; i < 40; i++) {
    let d = map(p + L * t); s = min(s, 7.0 * d / t); t += clamp(d, 0.012, 0.14);
    if (s < 0.0 || t > 2.2) { break; }
  }
  return clamp(s, 0.0, 1.0);
}
// How much of the body lies between p and the light behind it, near p.
fn thick(p: vec3f, L: vec3f) -> f32 {
  var s = 0.0;
  for (var i = 1; i <= 12; i++) { s += select(0.0, 0.035, map(p + L * (0.035 * f32(i))) < 0.0); }
  return s;
}
fn turn(v: vec3f) -> vec3f {
  let cp = cos(u.pitch); let sp = sin(u.pitch); let cy = cos(u.yaw); let sy = sin(u.yaw);
  let a = vec3f(v.x, cp * v.y - sp * v.z, sp * v.y + cp * v.z);
  return vec3f(cy * a.x + sy * a.z, a.y, -sy * a.x + cy * a.z);
}

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(p[i], 0.0, 1.0);
}
@fragment fn fs(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = (frag.xy - 0.5 * u.res) / min(u.res.x, u.res.y) * vec2f(1.0, -1.0);
  let close = u.close > 0.5;
  let target_ = select(vec3f(0.0, -0.22, 0.0), vec3f(0.20, -0.30, 0.82), close);
  let span = select(2.95, 0.80, close);              // height of the view, units of 100 mm
  let dist = 8.0;
  let ro = turn(vec3f(0.0, 0.0, dist)) + select(target_, turn(target_), close);
  let rd = turn(normalize(vec3f(uv * span / dist, -1.0)));
  let bg = vec3f(0.012, 0.0095, 0.0085) + vec3f(0.010, 0.007, 0.005) * max(0.0, 1.0 - length(uv - vec2f(-0.25, 0.2)));
  var t = dist - 2.2; var hit = false;
  for (var i = 0; i < 160; i++) {
    let d = map(ro + rd * t);
    if (d < 0.002) { hit = true; break; }
    t += d * 0.9;
    if (t > dist + 2.5) { break; }
  }
  for (var i = 0; i < 3; i++) { if (hit) { t += exact(ro + rd * t); } }
  var col = bg;
  if (hit) {
    let p = ro + rd * t; let V = -rd; let step = i32(u.step);
    let isEye = ball(p) < skin(p);
    var N = normal(p, 0.0025);
    let K = turn(normalize(vec3f(-0.60, 0.55, 0.65)));
    let F = turn(normalize(vec3f(0.85, 0.05, 0.55)));
    let B = turn(normalize(vec3f(0.80, 0.35, -0.60)));
    let sh = shadow(p + N * 0.006, K);
    var ao = 0.0;
    for (var i = 1; i <= 5; i++) { let h = 0.035 * f32(i); ao += (h - map(p + N * h)) / h * (1.0 / f32(i)); }
    ao = clamp(1.0 - 0.55 * ao, 0.15, 1.0);
    var base = vec3f(0.36, 0.33, 0.30);
    var rough = 0.36;
    var cellA = 1.0;
    if (step >= 2) { base = albedo(p); }
    if (isEye) {
      let c = vec3f(sign(p.x) * EYE.x, EYE.y, EYE.z);
      let dir = normalize(p - c); let ax = normalize(vec3f(-sign(p.x) * 0.02, 0.0, 1.0));
      let ang = acos(clamp(dot(dir, ax), -1.0, 1.0));
      if (step >= 2) {
        let iris = mix(vec3f(0.11, 0.075, 0.035), vec3f(0.045, 0.07, 0.05), noise(p * 120.0));
        base = mix(vec3f(0.34, 0.30, 0.28), iris * (1.0 - 0.6 * smoothstep(0.30, 0.37, ang)), 1.0 - smoothstep(0.36, 0.39, ang));
        base = mix(vec3f(0.004), base, smoothstep(0.13, 0.16, ang));
      }
      rough = 0.06;
    } else if (step >= 5) {
      // pores, drawn about twice as large as real so that they show
      let s = 88.0; let px = span / min(u.res.x, u.res.y) * s;
      let k = 1.0 - smoothstep(0.25, 0.9, px);
      if (k > 0.0) {
        let q = p * s; let e = 0.06;
        let h0 = pore(q);
        let g = vec3f(pore(q + vec3f(e, 0.0, 0.0)) - h0, pore(q + vec3f(0.0, e, 0.0)) - h0, pore(q + vec3f(0.0, 0.0, e)) - h0) / e;
        N = normalize(N - 0.034 * k * (g - N * dot(g, N)));
        cellA = mix(1.0, 0.93 + 0.07 * clamp(h0, 0.0, 1.0), k);
      }
      rough += 0.10 * (1.0 - k);
    }
    // diffuse
    var dif = vec3f(0.0);
    if (step >= 3 && !isEye) {
      // red light travels further under the skin: it sees a smoother surface
      // and wraps further round the shadow line
      let Nr = normalize(mix(N, normal(p, 0.030), 0.55));
      let Ng = normalize(mix(N, normal(p, 0.014), 0.4));
      let w = vec3f(0.26, 0.13, 0.08);
      let ndk = vec3f(dot(Nr, K), dot(Ng, K), dot(N, K));
      let ndf = vec3f(dot(Nr, F), dot(Ng, F), dot(N, F));
      let kw = clamp((ndk + w) / (1.0 + w), vec3f(0.0), vec3f(1.0)) / (1.0 + w);
      let fw = clamp((ndf + w) / (1.0 + w), vec3f(0.0), vec3f(1.0)) / (1.0 + w);
      let shc = mix(vec3f(sh), pow(vec3f(sh), vec3f(0.75, 0.92, 1.0)), 0.6);
      dif = 2.3 * kw * shc * vec3f(1.0, 0.95, 0.90) + 0.55 * fw * ao * vec3f(0.80, 0.86, 1.0);
    } else {
      dif = 2.3 * max(dot(N, K), 0.0) * sh * vec3f(1.0, 0.95, 0.90) + 0.55 * max(dot(N, F), 0.0) * ao * vec3f(0.80, 0.86, 1.0);
    }
    dif += ao * mix(vec3f(0.10, 0.075, 0.06), vec3f(0.22, 0.24, 0.28), 0.5 + 0.5 * N.y);
    col = base * dif * cellA;
    // light from behind
    if (u.back > 0.5) {
      col += base * 1.8 * max(dot(N, B), 0.0) * shadow(p + N * 0.006, B) * vec3f(1.0, 0.95, 0.9);
      if (step >= 3 && !isEye) {
        let th = thick(p - N * 0.012, B);
        let glow = exp(-th * vec3f(9.0, 26.0, 34.0)) * max(0.0, 0.35 - dot(N, B));
        col += 1.5 * glow * vec3f(0.95, 0.35, 0.22);
      }
    }
    // highlight: two GGX lobes
    if (step >= 4 || (isEye && step >= 2)) {
      let nv = max(dot(N, V), 1e-4);
      for (var i = 0; i < 3; i++) {
        var L = K; var E = vec3f(3.4, 3.25, 3.1) * sh;
        if (i == 1) { L = F; E = vec3f(0.7, 0.75, 0.85) * ao; }
        if (i == 2) { if (u.back < 0.5) { continue; } L = B; E = vec3f(2.0, 1.9, 1.8); }
        let nl = dot(N, L); if (nl <= 0.0) { continue; }
        let H = normalize(L + V); let nh = max(dot(N, H), 0.0); let vh = max(dot(V, H), 0.0);
        var s = 0.45 * lobe(nh, nv, nl, vh, 0.75 * rough) + 0.55 * lobe(nh, nv, nl, vh, min(rough + 0.16, 0.7));
        if (isEye) { s = lobe(nh, nv, nl, vh, rough); }
        col += E * s * nl * 3.14159265 * cellA;
      }
    }
    col = col / (1.0 + 0.12 * col);
  }
  return vec4f(pow(clamp(col, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2)), 1.0);
}
`;

export async function createHead(device, format) {
  device.pushErrorScope('validation');
  const module = device.createShaderModule({ code: HEAD_WGSL });
  const pipeline = await device.createRenderPipelineAsync({ layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format }] } });
  const ubo = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const table = colourTable();
  const lut = device.createBuffer({ size: table.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(lut, 0, table);
  // Bake once: compute into a buffer, copy to the 3D texture, free the buffer.
  const baker = await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'bake' } });
  const cells = device.createBuffer({ size: GRID[0] * GRID[1] * GRID[2] * 2, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const volume = device.createTexture({ size: GRID, dimension: '3d', format: 'r16float', usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING });
  const enc = device.createCommandEncoder(), work = enc.beginComputePass();
  work.setPipeline(baker);
  work.setBindGroup(0, device.createBindGroup({ layout: baker.getBindGroupLayout(0), entries: [{ binding: 4, resource: { buffer: cells } }] }));
  work.dispatchWorkgroups(GRID[0] / 8, GRID[1] / 4, GRID[2] / 4); work.end();
  enc.copyBufferToTexture({ buffer: cells, bytesPerRow: GRID[0] * 2, rowsPerImage: GRID[1] }, { texture: volume }, GRID);
  device.queue.submit([enc.finish()]);
  cells.destroy();
  const smooth = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubo } }, { binding: 1, resource: { buffer: lut } }, { binding: 2, resource: volume.createView() }, { binding: 3, resource: smooth }] });
  const err = await device.popErrorScope();
  if (err) throw new Error(err.message);
  return {
    draw(view, o) {
      device.queue.writeBuffer(ubo, 0, new Float32Array([o.w, o.h, o.yaw, o.pitch, o.step, o.back ? 1 : 0, o.close ? 1 : 0, 0]));
      const enc = device.createCommandEncoder();
      const pass = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] });
      pass.setPipeline(pipeline); pass.setBindGroup(0, bind); pass.draw(3); pass.end();
      device.queue.submit([enc.finish()]);
    },
  };
}
