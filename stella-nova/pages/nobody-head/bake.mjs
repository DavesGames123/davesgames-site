// Bake the head of Plate 1 from Google's GNM head model. Runs once, offline.
//   deno run --unstable-webgpu --allow-read --allow-write bake.mjs gnm_head.bin head.bin [seed] [size]
// gnm_head.bin: the GNM v4 head (Apache-2.0) in the flat form of gnm-live's
// tools/convert.py. The face is a random mix of the shape modes of the model,
// from a seed, so it is the face of nobody.
// head.bin: u32 length of the JSON, JSON, then 20 bytes a vertex and u16
// indices. A vertex: position and open sky (unorm16 x4), uv (unorm16 x2),
// normal and part (snorm8 x4; part 0 skin, 1 eye), softened normal (snorm8 x4).
import { rng } from './models.js';
const [src, out, seed = '3', size = '0.8'] = Deno.args;
const file = Deno.readFileSync(src).buffer, dv = new DataView(file);
const [nv, nt, nId, nExpr, nMark, nGroup] = Array.from({ length: 6 }, (_, i) => dv.getUint32(8 + 4 * i, true));
let at = 32;
const f32 = n => { const a = new Float32Array(file.slice(at, at + 4 * n)); at += 4 * n; return a; };
const u32 = n => { const a = new Uint32Array(file.slice(at, at + 4 * n)); at += 4 * n; return a; };
const words = n => Array.from({ length: n }, () => { const l = dv.getUint32(at, true); at += 4 + l; return new TextDecoder().decode(new Uint8Array(file, at - l, l)); });
const pos = f32(3 * nv), tris = u32(3 * nt), uvs = f32(6 * nt), id = f32(3 * nv * nId);
at += 12 * nv * nExpr + 4 * nv + 12 + 4 * nMark;
words(nExpr);
const groups = words(nGroup), flags = u32(nv), inG = (v, g) => (flags[v] >> groups.indexOf(g)) & 1;

const r = rng(+seed);
for (let m = 0; m < nId; m++) {
  const g = Math.max(-2, Math.min(2, Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()))) * +size;
  for (let i = 0; i < 3 * nv; i++) pos[i] += g * id[3 * nv * m + i];
}
const eyeOf = v => inG(v, 'left_eye') || inG(v, 'right_eye');
const keep = [];                                   // corners of the skin and eye triangles
for (let t = 0; t < nt; t++) {
  const c = [3 * t, 3 * t + 1, 3 * t + 2];
  if (c.every(k => inG(tris[k], 'skin')) || c.every(k => eyeOf(tris[k]))) keep.push(...c);
}
const P = v => [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]];
const unit = n => { const l = Math.hypot(...n) || 1; return n.map(x => x / l); };
const N = Array.from({ length: nv }, () => [0, 0, 0]), near = Array.from({ length: nv }, () => new Set());
for (let k = 0; k < keep.length; k += 3) {
  const [a, b, c] = [0, 1, 2].map(j => tris[keep[k + j]]), A = P(a), B = P(b), C = P(c);
  const u = B.map((x, i) => x - A[i]), w = C.map((x, i) => x - A[i]);
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  for (const v of [a, b, c]) for (let i = 0; i < 3; i++) N[v][i] += n[i];
  near[a].add(b).add(c); near[b].add(a).add(c); near[c].add(a).add(b);
}
for (let v = 0; v < nv; v++) N[v] = unit(N[v]);
let soft = N.map(n => n.slice());
for (let it = 0; it < 8; it++) soft = soft.map((n, v) => { const s = n.slice(); for (const w of near[v]) for (let i = 0; i < 3; i++) s[i] += soft[w][i]; return unit(s); });

// Open sky for each vertex: 128 rays over the half sphere against each
// triangle, on the graphics processor. A hit counts less when it is far.
const used = [...new Set(keep.map(k => tris[k]))], RAYS = 128;
const device = await (await navigator.gpu.requestAdapter()).requestDevice();
const buf = (data, usage) => { const b = device.createBuffer({ size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(b, 0, data); return b; };
const soup = new Float32Array(keep.length * 4); keep.forEach((k, i) => soup.set(P(tris[k]), 4 * i));
const points = new Float32Array(used.length * 8); used.forEach((v, i) => { points.set(P(v), 8 * i); points.set(N[v], 8 * i + 4); });
const pipe = device.createComputePipeline({ layout: 'auto', compute: { entryPoint: 'main', module: device.createShaderModule({ code: `
@group(0) @binding(0) var<storage, read> soup: array<vec4f>;
@group(0) @binding(1) var<storage, read> points: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> sky: array<f32>;
@group(0) @binding(3) var<uniform> first: vec4u;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = first.x + g.x; if (i >= ${used.length}u || g.x >= first.y) { return; }
  let n = points[2u * i + 1u].xyz; let o = points[2u * i].xyz + n * 0.04;
  let t = normalize(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(n.x) > 0.7)); let u = normalize(cross(n, t)); let w = cross(n, u);
  var s = 0.0;
  for (var r = 0u; r < ${RAYS}u; r++) {
    let z = (f32(r) + 0.5) / ${RAYS}.0; let a = f32(r) * 2.39996323; let q = sqrt(z);
    let d = u * (q * cos(a)) + w * (q * sin(a)) + n * sqrt(1.0 - z);
    var hit = 9.0;
    for (var k = 0u; k < ${keep.length}u; k += 3u) {
      let A = soup[k].xyz; let e1 = soup[k + 1u].xyz - A; let e2 = soup[k + 2u].xyz - A;
      let h = cross(d, e2); let det = dot(e1, h); if (abs(det) < 1e-9) { continue; }
      let c = o - A; let b1 = dot(c, h) / det; let x = cross(c, e1); let b2 = dot(d, x) / det; let l = dot(e2, x) / det;
      if (b1 >= 0.0 && b2 >= 0.0 && b1 + b2 <= 1.0 && l > 0.0 && l < hit) { hit = l; }
    }
    s += smoothstep(0.0, 9.0, hit);
  }
  sky[i] = s / ${RAYS}.0;
}` }) } });
const skyBuf = device.createBuffer({ size: used.length * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
const uni = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
const bind = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [buf(soup, GPUBufferUsage.STORAGE), buf(points, GPUBufferUsage.STORAGE), skyBuf, uni].map((buffer, binding) => ({ binding, resource: { buffer } })) });
for (let i = 0; i < used.length; i += 512) {
  device.queue.writeBuffer(uni, 0, new Uint32Array([i, 512, 0, 0]));
  const enc = device.createCommandEncoder(), p = enc.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, bind); p.dispatchWorkgroups(8); p.end();
  device.queue.submit([enc.finish()]); await device.queue.onSubmittedWorkDone();
}
const read = device.createBuffer({ size: used.length * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), enc = device.createCommandEncoder();
enc.copyBufferToBuffer(skyBuf, 0, read, 0, used.length * 4); device.queue.submit([enc.finish()]); await read.mapAsync(GPUMapMode.READ);
const sky = new Float32Array(nv); new Float32Array(read.getMappedRange()).forEach((s, i) => { sky[used[i]] = s; });

// One output vertex for each pair of point and uv.
const seen = new Map(), verts = [], index = new Uint16Array(keep.length);
keep.forEach((k, i) => {
  const v = tris[k], u = uvs[2 * k], w = uvs[2 * k + 1], key = `${v} ${u.toFixed(5)} ${w.toFixed(5)}`;
  if (!seen.has(key)) { seen.set(key, verts.length); verts.push([v, u, w]); }
  index[i] = seen.get(key);
});
const low = [1e9, 1e9, 1e9], high = [-1e9, -1e9, -1e9];
for (const [v] of verts) P(v).forEach((x, i) => { low[i] = Math.min(low[i], x); high[i] = Math.max(high[i], x); });
const eye = g => {                                 // centre of the ball, centre and radius of the iris
  const mean = l => [0, 1, 2].map(i => l.reduce((s, v) => s + pos[3 * v + i], 0) / l.length);
  const all = [...Array(nv).keys()].filter(v => inG(v, g)), iris = all.filter(v => inG(v, 'irises')), c = mean(iris);
  const shell = all.filter(v => used.includes(v)), lo = [0, 1, 2].map(i => Math.min(...shell.map(v => pos[3 * v + i]))), hi = [0, 1, 2].map(i => Math.max(...shell.map(v => pos[3 * v + i])));
  return { ball: lo.map((x, i) => (x + hi[i]) / 2), iris: c, r: Math.max(...iris.map(v => Math.hypot(pos[3 * v] - c[0], pos[3 * v + 1] - c[1]))) };
};
const meta = JSON.stringify({ nv: verts.length, ni: index.length, low, span: high.map((h, i) => h - low[i]), eyes: [eye('left_eye'), eye('right_eye')], seed: +seed });
const text = new TextEncoder().encode(meta.padEnd(Math.ceil(meta.length / 4) * 4)), base = 4 + text.length;
const bytes = new Uint8Array(base + 20 * verts.length + 2 * index.length), o = new DataView(bytes.buffer);
o.setUint32(0, text.length, true); bytes.set(text, 4);
verts.forEach(([v, u, w], i) => {
  const b = base + 20 * i;
  P(v).forEach((x, k) => o.setUint16(b + 2 * k, Math.round(65535 * (x - low[k]) / (high[k] - low[k])), true));
  o.setUint16(b + 6, Math.round(65535 * sky[v]), true); o.setUint16(b + 8, Math.round(65535 * u), true); o.setUint16(b + 10, Math.round(65535 * w), true);
  for (let k = 0; k < 3; k++) { o.setInt8(b + 12 + k, Math.round(127 * N[v][k])); o.setInt8(b + 16 + k, Math.round(127 * soft[v][k])); }
  o.setInt8(b + 15, eyeOf(v) ? 127 : 0);
});
index.forEach((x, i) => o.setUint16(base + 20 * verts.length + 2 * i, x, true));
Deno.writeFileSync(out, bytes);
console.log(`${out}: ${verts.length} vertices, ${index.length / 3} triangles, ${bytes.length} bytes`, meta);
