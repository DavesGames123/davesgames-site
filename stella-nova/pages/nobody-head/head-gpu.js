// ============================================================================
//  NOBODY, TAKEN APART  ·  head-gpu.js — the head of Plate 1 (no DOM)
// ----------------------------------------------------------------------------
//  Google's GNM head model with a random shape, drawn as a mesh. bake.mjs
//  computed the shape, the open sky of each point and the softened normals
//  once, offline. Live, for each view: shadow maps, colour, light, highlight.
//    createHead(device, format, { bin, skin, relief }) -> { draw(view, opts) }
//      bin: ArrayBuffer of head.bin. skin, relief: ImageBitmap, or
//      { data, width, height } with RGBA bytes.
//    opts: { w, h, yaw, pitch, step 1..5, back 0|1, close 0|1 }
//  grep -n: "fn vs"  "fn shade"  "fn lit"  "fn pore"  "fn lobe"  "fn eye"
// ============================================================================

export const HEAD_WGSL = /* wgsl */ `
struct Eye { ball: vec4f, iris: vec4f };
struct U {
  res: vec2f, step: f32, back: f32,
  right: vec4f, up: vec4f, toward: vec4f,        // camera axes in head space; w of right: width of the view, w of up: close
  aim: vec4f,
  low: vec4f, span: vec4f,
  eyes: array<Eye, 2>,
};
struct Lamp { right: vec4f, up: vec4f, to: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var skinMap: texture_2d<f32>;
@group(0) @binding(3) var reliefMap: texture_2d<f32>;
@group(0) @binding(4) var<uniform> lamps: array<Lamp, 2>;
@group(0) @binding(5) var shadows: texture_depth_2d_array;
@group(1) @binding(0) var<uniform> lamp: Lamp;

const DIST = 80.0;                                 // cm from the camera to the aim
const REACH = 20.0;                                // cm, half size of the lamp view
const MID = vec3f(0.0, -6.0, -7.0);

struct V { @builtin(position) at: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) soft: vec3f, @location(3) uv: vec2f, @location(4) sky: f32, @location(5) part: f32 };
@vertex fn vs(@location(0) q: vec4f, @location(1) uv: vec2f, @location(2) n: vec4f, @location(3) soft: vec4f) -> V {
  let p = u.low.xyz + q.xyz * u.span.xyz; let d = p - u.aim.xyz;
  let c = vec3f(dot(d, u.right.xyz), dot(d, u.up.xyz), dot(d, u.toward.xyz)); let far = DIST - c.z;
  let k = 2.0 * DIST / u.right.w * min(u.res.x, u.res.y) / u.res;
  var o: V;
  o.at = vec4f(c.xy * k, (far - 40.0) / 80.0 * far, far);
  o.p = p; o.n = n.xyz; o.soft = soft.xyz; o.uv = vec2f(uv.x, 1.0 - uv.y); o.sky = q.w; o.part = n.w;
  return o;
}
fn onLamp(l: Lamp, p: vec3f) -> vec3f { let d = (p - MID) / REACH; return vec3f(dot(d, l.right.xyz), dot(d, l.up.xyz), 0.5 - 0.4 * dot(d, l.to.xyz)); }
@vertex fn vsLamp(@location(0) q: vec4f) -> @builtin(position) vec4f { return vec4f(onLamp(lamp, u.low.xyz + q.xyz * u.span.xyz), 1.0); }

@vertex fn vsBack(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(p[i], 1.0, 1.0);
}
fn wall(frag: vec2f) -> vec3f {
  let uv = (frag - 0.5 * u.res) / min(u.res.x, u.res.y) * vec2f(1.0, -1.0);
  return vec3f(0.012, 0.0095, 0.0085) + vec3f(0.016, 0.011, 0.008) * max(0.0, 1.0 - length(uv - vec2f(-0.25, 0.2)));
}
fn film(c: vec3f) -> vec4f { return vec4f(pow(clamp(c / (1.0 + 0.14 * c), vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2)), 1.0); }
@fragment fn fsBack(@builtin(position) frag: vec4f) -> @location(0) vec4f { return film(wall(frag.xy)); }

fn hash3(c: vec3f) -> vec3f {
  var v = vec3u(vec3i(c) + 1000) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v = v ^ (v >> vec3u(16u));
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3f(v >> vec3u(8u)) / 16777216.0;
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
  let d = nh * nh * (a * a - 1.0) + 1.0; let D = a * a / (3.14159265 * d * d);
  let V = 0.5 / max(nl * sqrt(nv * nv * (1.0 - a * a) + a * a) + nv * sqrt(nl * nl * (1.0 - a * a) + a * a), 1e-5);
  return D * V * (0.028 + 0.972 * pow(1.0 - vh, 5.0));
}
// Light from lamp i at p: x with a narrow shadow edge, y with a wide one,
// z: cm of flesh between p and the lamp.
fn lit(i: i32, p: vec3f, n: vec3f, spin: f32) -> vec3f {
  let at = onLamp(lamps[i], p + n * 0.12); let deep = onLamp(lamps[i], p - n * 0.1).z;
  let size = f32(textureDimensions(shadows).x); let mid = (at.xy * vec2f(0.5, -0.5) + 0.5) * size;
  var s = vec3f(0.0);
  for (var k = 0; k < 20; k++) {
    let a = f32(k) * 2.39996323 + spin; let r = sqrt((f32(k) + 0.5) / 20.0); let o = vec2f(cos(a), sin(a)) * r * size / (2.0 * REACH);
    let near = textureLoad(shadows, vec2i(mid + o * 0.28), i, 0); let wide = textureLoad(shadows, vec2i(mid + o * 0.75), i, 0);
    s += vec3f(select(0.0, 1.0, at.z < near + 0.0015), select(0.0, 1.0, at.z < wide + 0.004), max(0.0, deep - near) * REACH / 0.4);
  }
  return s / 20.0;
}
fn eye(p: vec3f, e: Eye, colour: bool) -> vec3f {
  if (!colour) { return vec3f(0.36, 0.33, 0.30); }
  let q = (p.xy - e.iris.xy) / e.iris.w; let d = length(q); let a = atan2(q.y, q.x);
  let fibre = 0.75 + 0.25 * sin(a * 29.0 + 1.4 * sin(5.0 * a)) * sin(a * 47.0 + 1.8 * sin(8.0 * a));
  var c = mix(vec3f(0.12, 0.085, 0.045), vec3f(0.050, 0.062, 0.050), smoothstep(0.40, 0.85, d)) * fibre;
  c *= 1.0 - 0.7 * smoothstep(0.74, 0.98, d);
  let edge = fwidth(d) + 0.02;
  c = mix(vec3f(0.004), c, smoothstep(0.36 - edge, 0.36 + edge, d));
  return mix(c, vec3f(0.50, 0.46, 0.43) * (1.0 - 0.35 * smoothstep(1.4, 2.6, d)), smoothstep(0.93 - edge, 1.05 + edge, d));
}

@fragment fn shade(v: V) -> @location(0) vec4f {
  let texel = textureSample(skinMap, smp, v.uv).rgb; let bump = textureSample(reliefMap, smp, v.uv).xyz * 2.0 - 1.0;
  let px = dpdx(v.p); let py = dpdy(v.p); let tx = dpdx(v.uv); let ty = dpdy(v.uv); let cell = length(px) * 95.0 / 10.0;
  let irisA = eye(v.p, u.eyes[0], u.step > 1.5); let irisB = eye(v.p, u.eyes[1], u.step > 1.5);
  let isEye = v.part > 0.5; let step = i32(u.step);
  var N = normalize(v.n); let S = normalize(v.soft);
  let toEye = u.aim.xyz + u.toward.xyz * DIST - v.p; let W = normalize(toEye);
  let K = lamps[0].to.xyz; let B = lamps[1].to.xyz;
  let F = normalize(u.right.xyz * 0.85 + u.up.xyz * 0.05 + u.toward.xyz * 0.55);
  var base = vec3f(0.36, 0.33, 0.30); var rough = 0.36; var cavity = 1.0;
  if (isEye) { base = select(irisB, irisA, v.p.x > 0.0); rough = 0.07; }
  else {
    if (step >= 2) { base = texel; }
    if (step >= 5) {
      // relief of the scan, then fine cells that no scan of this size holds
      let a = cross(py, N); let b = cross(N, px); let T = a * tx.x + b * ty.x; let Q = -(a * tx.y + b * ty.y);
      let k = inverseSqrt(max(max(dot(T, T), dot(Q, Q)), 1e-20));
      N = normalize(T * k * bump.x + Q * k * bump.y + N * max(bump.z, 0.2));
      let near = 1.0 - smoothstep(0.25, 0.9, cell);
      if (near > 0.0) {
        let q = v.p * 9.5; let h = pore(q); let e = 0.06;
        let g = vec3f(pore(q + vec3f(e, 0.0, 0.0)) - h, pore(q + vec3f(0.0, e, 0.0)) - h, pore(q + vec3f(0.0, 0.0, e)) - h) / e;
        N = normalize(N - 0.030 * near * (g - N * dot(g, N)));
        cavity = mix(1.0, 0.93 + 0.07 * clamp(h, 0.0, 1.0), near);
      }
      rough += 0.05 * (1.0 - near);
    }
  }
  let spin = fract(52.9829189 * fract(dot(v.at.xy, vec2f(0.06711056, 0.00583715)))) * 6.2831853;
  let key = lit(0, v.p, normalize(v.n), spin); let sky = v.sky;
  let warm = vec3f(1.0, 0.95, 0.90); let cool = vec3f(0.80, 0.86, 1.0);
  var light = vec3f(0.0);
  if (step >= 3 && !isEye) {
    // red light travels further under the skin: it reads a smoother surface
    // and wraps further round the shadow edge
    let nr = normalize(mix(N, S, 0.75)); let ng = normalize(mix(N, S, 0.35)); let w = vec3f(0.28, 0.12, 0.07);
    let nk = vec3f(dot(nr, K), dot(ng, K), dot(N, K)); let nf = vec3f(dot(nr, F), dot(ng, F), dot(N, F));
    let kw = clamp((nk + w) / (1.0 + w), vec3f(0.0), vec3f(1.0)) / (1.0 + w); let fw = clamp((nf + w) / (1.0 + w), vec3f(0.0), vec3f(1.0)) / (1.0 + w);
    light = 1.75 * kw * vec3f(key.y, mix(key.x, key.y, 0.4), key.x) * warm + 0.5 * fw * pow(vec3f(sky), vec3f(0.7, 1.0, 1.1)) * cool;
    light += pow(vec3f(sky), vec3f(0.75, 1.0, 1.1)) * mix(vec3f(0.12, 0.09, 0.075), vec3f(0.21, 0.225, 0.25), 0.5 + 0.5 * N.y);
  } else {
    light = 1.75 * max(dot(N, K), 0.0) * key.x * warm + 0.5 * max(dot(N, F), 0.0) * sky * cool + sky * mix(vec3f(0.12, 0.09, 0.075), vec3f(0.21, 0.225, 0.25), 0.5 + 0.5 * N.y);
  }
  if (isEye) { light *= mix(0.35, 1.0, smoothstep(0.05, 0.6, sky)); }
  var col = base * light * cavity;
  var rim = vec3f(0.0);
  if (u.back > 0.5) {
    rim = lit(1, v.p, normalize(v.n), spin);
    col += base * 1.5 * max(dot(N, B), 0.0) * rim.x * warm;
    if (step >= 3 && !isEye) { col += 1.1 * exp(-rim.z * vec3f(1.1, 3.0, 3.8)) * max(0.0, 0.35 - dot(S, B)) * vec3f(0.95, 0.35, 0.22); }
  }
  if (step >= 4 || (isEye && step >= 2)) {
    let nv = max(dot(N, W), 1e-4);
    for (var i = 0; i < 3; i++) {
      var L = K; var E = vec3f(3.4, 3.25, 3.1) * key.x;
      if (i == 1) { L = F; E = vec3f(0.7, 0.75, 0.85) * sky; }
      if (i == 2) { if (u.back < 0.5) { continue; } L = B; E = vec3f(2.4, 2.3, 2.2) * rim.x; }
      let nl = dot(N, L); if (nl <= 0.0) { continue; }
      let H = normalize(L + W); let nh = max(dot(N, H), 0.0); let vh = max(dot(W, H), 0.0);
      var s = 0.45 * lobe(nh, nv, nl, vh, 0.75 * rough) + 0.55 * lobe(nh, nv, nl, vh, min(rough + 0.16, 0.7));
      if (isEye) { s = lobe(nh, nv, nl, vh, rough); }
      col += E * s * nl * 3.14159265 * cavity;
    }
  }
  // the model ends at the shoulders: fade into the wall
  col = mix(wall(v.at.xy), col, smoothstep(-20.5, -13.5, v.p.y));
  return film(col);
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
  const n = new DataView(bin).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 4, n)));
  return { ...meta, verts: new Uint8Array(bin, 4 + n, 20 * meta.nv), index: new Uint16Array(bin.slice(4 + n + 20 * meta.nv, 4 + n + 20 * meta.nv + 2 * meta.ni)) };
}

export async function createHead(device, format, { bin, skin, relief }) {
  device.pushErrorScope('validation');
  const mesh = readHead(bin);
  const make = (data, usage) => { const b = device.createBuffer({ size: Math.ceil(data.byteLength / 4) * 4, usage: usage | GPUBufferUsage.COPY_DST, mappedAtCreation: true }); new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)); b.unmap(); return b; };
  const verts = make(mesh.verts, GPUBufferUsage.VERTEX), index = make(mesh.index, GPUBufferUsage.INDEX);
  const module = device.createShaderModule({ code: HEAD_WGSL }), VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, FR = GPUShaderStage.FRAGMENT;
  const sceneOnly = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: VF, buffer: {} }] });
  const scene = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: VF, buffer: {} }, { binding: 1, visibility: FR, sampler: {} }, { binding: 2, visibility: FR, texture: {} }, { binding: 3, visibility: FR, texture: {} },
    { binding: 4, visibility: FR, buffer: {} }, { binding: 5, visibility: FR, texture: { sampleType: 'depth', viewDimension: '2d-array' } }] });
  const lampLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: {} }] });
  const buffers = [{ arrayStride: 20, attributes: [{ shaderLocation: 0, offset: 0, format: 'unorm16x4' }, { shaderLocation: 1, offset: 8, format: 'unorm16x2' }, { shaderLocation: 2, offset: 12, format: 'snorm8x4' }, { shaderLocation: 3, offset: 16, format: 'snorm8x4' }] }];
  const layout = device.createPipelineLayout({ bindGroupLayouts: [scene] }), multisample = { count: 4 }, primitive = { cullMode: 'back' };
  const draw = (vertex, entryPoint, depthStencil, prim) => device.createRenderPipelineAsync({ layout, vertex, fragment: { module, entryPoint, targets: [{ format }] }, depthStencil, multisample, primitive: prim });
  const [body, wall, lampPipe] = await Promise.all([
    draw({ module, entryPoint: 'vs', buffers }, 'shade', { format: 'depth24plus', depthCompare: 'less', depthWriteEnabled: true }, primitive),
    draw({ module, entryPoint: 'vsBack' }, 'fsBack', { format: 'depth24plus', depthCompare: 'always', depthWriteEnabled: false }, {}),
    device.createRenderPipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [sceneOnly, lampLayout] }), vertex: { module, entryPoint: 'vsLamp', buffers }, depthStencil: { format: 'depth32float', depthCompare: 'less', depthWriteEnabled: true } }),
  ]);
  const uniform = size => device.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const ubo = uniform(176), lampBuf = uniform(96), lampOne = [uniform(48), uniform(48)];
  const shadow = device.createTexture({ size: [SHADOW, SHADOW, 2], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
  const layers = [0, 1].map(i => shadow.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }));
  const smp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 });
  const res = [{ buffer: ubo }, smp, upload(device, skin, 'rgba8unorm-srgb'), upload(device, relief, 'rgba8unorm'), { buffer: lampBuf }, shadow.createView({ dimension: '2d-array' })];
  const bind = device.createBindGroup({ layout: scene, entries: res.map((resource, binding) => ({ binding, resource })) });
  const bindSolo = device.createBindGroup({ layout: sceneOnly, entries: [{ binding: 0, resource: { buffer: ubo } }] });
  const bindLamp = lampOne.map(buffer => device.createBindGroup({ layout: lampLayout, entries: [{ binding: 0, resource: { buffer } }] }));
  const err = await device.popErrorScope();
  if (err) throw new Error(err.message);

  let colour = null, depth = null, w = 0, h = 0;
  const unit = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return {
    draw(view, o) {
      if (o.w !== w || o.h !== h) {
        colour?.destroy(); depth?.destroy(); w = o.w; h = o.h;
        const target = f => device.createTexture({ size: [w, h], sampleCount: 4, format: f, usage: GPUTextureUsage.RENDER_ATTACHMENT });
        colour = target(format); depth = target('depth24plus');
      }
      const cp = Math.cos(o.pitch), sp = Math.sin(o.pitch), cy = Math.cos(o.yaw), sy = Math.sin(o.yaw);
      const turn = ([x, y, z]) => { const b = cp * y - sp * z, c = sp * y + cp * z; return [cy * x + sy * c, b, -sy * x + cy * c]; };
      const aim = o.close ? turn([1.9, -2.2, 3]).map((x, i) => x + [0, 0, -3][i]) : [0, -5.4, -4.5];
      const f = new Float32Array(44);
      f.set([w, h, o.step, o.back ? 1 : 0, ...turn([1, 0, 0]), o.close ? 8.4 : 33, ...turn([0, 1, 0]), o.close ? 1 : 0, ...turn([0, 0, 1]), 0, ...aim, 0, ...mesh.low, 0, ...mesh.span, 0]);
      mesh.eyes.forEach((e, i) => f.set([...e.ball, 0, ...e.iris, e.r], 28 + 8 * i));
      device.queue.writeBuffer(ubo, 0, f);
      // The lamps stay with the camera, so the shadow maps are drawn for each view.
      const both = new Float32Array(24);
      [[-0.60, 0.55, 0.65], [0.80, 0.35, -0.60]].forEach((d, i) => {
        const to = unit(turn(d)), right = unit(cross([0, 1, 0], to)), up = cross(to, right), one = new Float32Array([...right, 0, ...up, 0, ...to, 0]);
        both.set(one, 12 * i); device.queue.writeBuffer(lampOne[i], 0, one);
      });
      device.queue.writeBuffer(lampBuf, 0, both);
      const enc = device.createCommandEncoder();
      const mount = p => { p.setVertexBuffer(0, verts); p.setIndexBuffer(index, 'uint16'); p.drawIndexed(mesh.ni); p.end(); };
      for (let i = 0; i < (o.back ? 2 : 1); i++) {
        const p = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: layers[i], depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
        p.setPipeline(lampPipe); p.setBindGroup(0, bindSolo); p.setBindGroup(1, bindLamp[i]); mount(p);
      }
      const p = enc.beginRenderPass({ colorAttachments: [{ view: colour.createView(), resolveTarget: view, loadOp: 'clear', storeOp: 'discard' }], depthStencilAttachment: { view: depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' } });
      p.setBindGroup(0, bind); p.setPipeline(wall); p.draw(3); p.setPipeline(body); mount(p);
      device.queue.submit([enc.finish()]);
    },
  };
}
