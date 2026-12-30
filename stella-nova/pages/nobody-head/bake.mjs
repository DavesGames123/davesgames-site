// Bake the head of Plate 1 from Google's GNM head model. Runs once, offline.
//   deno run --unstable-webgpu --allow-read --allow-write --allow-run=magick bake.mjs gnm_head.bin head.bin [seed] [size] [rays] [skin.webp]
// gnm_head.bin: the GNM v4 head (Apache-2.0) in the flat form of gnm-live's
// tools/convert.py. The face is a random mix of the shape modes of the model,
// from a seed, so it is the face of nobody.
// head.bin: u32 length of the JSON, JSON, then 20 bytes a vertex and u16
// indices. A vertex: position and open sky (unorm16 x4), uv (unorm16 x2),
// normal and part (snorm8 x4; part 0 skin, 1 eye), softened normal and scalp
// hair density (snorm8 x4). Then 12 bytes a hair: triangle (u16), place in it
// (2 x u8), length in 0.1 mm (u8), shade (u8: 0-99 scalp, 100-149 beard,
// 150-199 brow, 200-255 lash), direction (3 x s8), bend (3 x s8).
import { rng } from './models.js';
const [src, out, seed = '9', size = '1.1', rays = '128', skinFile = 'skin.webp'] = Deno.args;
const file = Deno.readFileSync(src).buffer, dv = new DataView(file);
const [nv, nt, nId, nExpr, nMark, nGroup] = Array.from({ length: 6 }, (_, i) => dv.getUint32(8 + 4 * i, true));
let at = 32;
const f32 = n => { const a = new Float32Array(file.slice(at, at + 4 * n)); at += 4 * n; return a; };
const u32 = n => { const a = new Uint32Array(file.slice(at, at + 4 * n)); at += 4 * n; return a; };
const words = n => Array.from({ length: n }, () => { const l = dv.getUint32(at, true); at += 4 + l; return new TextDecoder().decode(new Uint8Array(file, at - l, l)); });
const pos = f32(3 * nv), tris = u32(3 * nt), uvs = f32(6 * nt), id = f32(3 * nv * nId);
const expr = at; at += 12 * nv * nExpr + 4 * nv + 12 + 4 * nMark;
const acts = words(nExpr);
const groups = words(nGroup), flags = u32(nv), inG = (v, g) => (flags[v] >> groups.indexOf(g)) & 1;

const r = rng(+seed), mean = pos.slice();           // mean: the shape before the random mix, for regions
for (let m = 0; m < nId; m++) {
  const g = Math.max(-2, Math.min(2, Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()))) * +size;
  for (let i = 0; i < 3 * nv; i++) pos[i] += g * id[3 * nv * m + i];
}
// a set brow and closed lips, a little
const FACE = { brow_lowerer_l: 0.25, brow_lowerer_r: 0.20, lid_tightener_l: 0.15, lid_tightener_r: 0.15, eyes_closed_l: 0.07, eyes_closed_r: 0.07, cheek_suck_l: 0.12, cheek_suck_r: 0.12, lip_pressor_l: 0.25, lip_pressor_r: 0.25, lips_toward: 0.12 };
for (const [name, g] of Object.entries(FACE)) {
  const e = new Float32Array(file.slice(expr + 12 * nv * acts.indexOf(name), expr + 12 * nv * (acts.indexOf(name) + 1)));
  for (let i = 0; i < 3 * nv; i++) pos[i] += g * e[i];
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
const used = [...new Set(keep.map(k => tris[k]))], RAYS = +rays;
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

// Hair. Regions are read on the mean shape; the brows from the dark texels of
// the photo, so that each strand stands where the scan has brow.
const EDGE = [[-13, -7.5], [-11, -5], [-9.8, -0.5], [-9, -0.3], [-7, -0.3], [-6.4, -2.9], [-5.0, -2.7], [-4.2, 2.0], [-3, 4.6], [-1.2, 6.1], [1, 7.3], [9, 7.3]];
const edgeAt = z => { let i = 1; while (i < EDGE.length - 1 && z > EDGE[i][0]) i++; const [a, b] = [EDGE[i - 1], EDGE[i]], t = Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0]))); return a[1] + t * (b[1] - a[1]); };
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const scalp = ([x, y, z]) => smooth(-0.3, z > -4 ? 1.9 : 1.1, y - edgeAt(z) + 0.22 * Math.sin(x * 3.1 + z * 2.3) + 0.15 * Math.sin(x * 7.7 + 1) - 2.0 * Math.exp(-(((Math.abs(x) - 4.6) / 1.5) ** 2)) * smooth(-3, 0, z));
const beard = ([x, y, z]) => {
  const X = Math.abs(x), top = X < 3 ? -5.5 : -5.5 + (X - 3) * 0.42;
  return smooth(0, 0.9, top - y) * smooth(-13.6, -11.6, y) * smooth(-7.6, -6.2, z);
};
const px = new Uint8Array(new Deno.Command('magick', { args: [skinFile, '-resize', '1024x1024!', '-colorspace', 'gray', '-depth', '8', 'gray:-'] }).outputSync().stdout);
const brow = (u, w) => { const x = u * 1024, y = (1 - w) * 1024; return y > 300 && y < 366 && Math.abs(x - 512) > 22 && Math.abs(x - 512) < 138 ? smooth(150, 95, px[Math.floor(y) * 1024 + Math.floor(x)]) : 0; };
const M = v => [mean[3 * v], mean[3 * v + 1], mean[3 * v + 2]], mix3 = (l, b) => [0, 1, 2].map(i => l[0][i] * b[0] + l[1][i] * b[1] + l[2][i] * b[2]);
const add = (...l) => [0, 1, 2].map(i => l.reduce((s, [k, v]) => s + k * v[i], 0)), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const hairs = [], rr = rng(77), jit = k => [k * (rr() - 0.5), k * (rr() - 0.5), k * (rr() - 0.5)];
const grow = (t, b, len, shade, dir, bend) => hairs.push([t, b[1], b[2], len, shade, unit(dir), bend]);
const CROWN = [0.8, 8.4, -12.6], barred = v => inG(v, 'ears') || inG(v, 'upper_lip') || inG(v, 'lower_lip') || inG(v, 'mouth_sock') || inG(v, 'eye_sockets') || eyeOf(v);
for (let k = 0; k < keep.length; k += 3) {
  const ids = [0, 1, 2].map(j => tris[keep[k + j]]); if (ids.some(v => barred(v) && !inG(v, 'ears')) || (ids.every(barred) && Math.min(...ids.map(v => mean[3 * v + 1])) < 0.1)) continue;
  const p = ids.map(P), m = ids.map(M), n = ids.map(v => N[v]), a = add([1, p[1]], [-1, p[0]]), b = add([1, p[2]], [-1, p[0]]);
  const area = 0.5 * Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
  const spread = (rate, fn) => { let c = area * rate; for (c = Math.floor(c) + (rr() < c % 1 ? 1 : 0); c > 0; c--) { let s = rr(), t = rr(); if (s + t > 1) { s = 1 - s; t = 1 - t; } const w = [1 - s - t, s, t]; fn(w, mix3(m, w), unit(mix3(n, w))); } };
  const uvAt = w => [0, 1].map(i => w.reduce((s, x, j) => s + x * uvs[2 * keep[k + j] + i], 0));
  const along = (v, n) => unit(add([1, v], [-dot(v, n), n]));
  const c = mix3(m, [1 / 3, 1 / 3, 1 / 3]);
  if (c[1] > -8.5 && (c[1] > 5 || c[2] < -3.5)) spread(75, (w, q, n) => {
    const d = scalp(q); if (rr() > d) return;
    const top = smooth(4, 8, q[1]), flow = along(add([1, q], [-1, CROWN], [1, [0, -2.5 * (1 - top), 1.5 * top]]), n);
    const len = (3.2 + 5.2 * top) * (0.45 + 0.55 * d) * (0.75 + 0.5 * rr());
    grow(k / 3, w, len, Math.floor(100 * rr()), add([1, flow], [0.36, n], [1, jit(0.42)]), add([0.5, flow], [-0.13, n], [1, jit(0.4)]));
  });
  if (c[1] < -3 && c[1] > -14 && c[2] > -8.5 && !ids.some(v => inG(v, 'nose_region') && mean[3 * v + 1] > -5.2)) spread(62, (w, q, n) => {
    if (rr() > beard(q)) return;
    const flow = along([q[0] * 0.05, -1, 0.1], n);
    grow(k / 3, w, 0.7 + 1.1 * rr(), 100 + Math.floor(50 * rr()), add([0.6, flow], [0.8, n], [1, jit(0.7)]), add([0.3, flow], [1, jit(0.4)]));
  });
  if (c[1] > 0.4 && c[1] < 4 && c[2] > -2) spread(165, (w, q, n) => {
    const [u, v] = uvAt(w); if (rr() > brow(u, v)) return;
    const s = Math.sign(q[0]), X = Math.abs(q[0]), flow = along([s * (0.45 + 0.25 * X), 1.25 - 0.36 * X, 0], n);
    grow(k / 3, w, 4.5 + 4 * rr(), 150 + Math.floor(50 * rr()), add([1, flow], [0.42, n], [1, jit(0.45)]), add([0.3, [s, -0.7, 0]], [-0.35, n], [1, jit(0.3)]));
  });
}
// Lashes: from the edge between the lids and the eye sockets.
const lid = v => inG(v, 'skin_exterior') && !inG(v, 'eye_sockets'), socket = v => inG(v, 'eye_sockets');
for (let k = 0; k < keep.length; k += 3) {
  const ids = [0, 1, 2].map(j => tris[keep[k + j]]), l = [0, 1, 2].filter(j => lid(ids[j]));
  if (l.length !== 2 || !ids.some(socket)) continue;
  const m = mix3(ids.map(M), l.reduce((b, j) => (b[j] = 0.5, b), [0, 0, 0])), s = Math.sign(m[0]), x = (Math.abs(m[0]) - 3.05) / 1.35, up = m[1] > 0.02 - 0.12 * x;
  const [A, B] = l.map(j => P(ids[j])), n = Math.hypot(...add([1, A], [-1, B])) * (up ? 58 : 26);
  for (let c = Math.floor(n + rr()); c > 0; c--) {
    const t = rr(), b = [0, 0, 0]; b[l[0]] = t; b[l[1]] = 1 - t;
    const fan = s * x * 0.75 + 0.25 * (rr() - 0.5);
    if (up) grow(k / 3, b, 7.5 + 3.2 * rr() + 1.5 * x, 200 + Math.floor(50 * rr()), [fan, -0.45 + 0.2 * rr(), 1], [fan * 0.4, 1.5, -0.45]);
    else grow(k / 3, b, 3.2 + 2 * rr(), 200 + Math.floor(50 * rr()), [fan, -0.55, 1], [fan * 0.4, -0.5, -0.1]);
  }
}
const low = [1e9, 1e9, 1e9], high = [-1e9, -1e9, -1e9];
for (const [v] of verts) P(v).forEach((x, i) => { low[i] = Math.min(low[i], x); high[i] = Math.max(high[i], x); });
const eye = g => {                                 // centre of the ball, centre and radius of the iris
  const mean = l => [0, 1, 2].map(i => l.reduce((s, v) => s + pos[3 * v + i], 0) / l.length);
  const all = [...Array(nv).keys()].filter(v => inG(v, g)), iris = all.filter(v => inG(v, 'irises')), c = mean(iris);
  const lo = [0, 1, 2].map(i => Math.min(...all.map(v => pos[3 * v + i]))), hi = [0, 1, 2].map(i => Math.max(...all.map(v => pos[3 * v + i])));
  return { ball: lo.map((x, i) => (x + hi[i]) / 2), iris: c, r: Math.max(...iris.map(v => Math.hypot(pos[3 * v] - c[0], pos[3 * v + 1] - c[1]))) };
};
const meta = JSON.stringify({ nv: verts.length, ni: index.length, low, span: high.map((h, i) => h - low[i]), nh: hairs.length, eyes: [eye('left_eye'), eye('right_eye')], seed: +seed });
const text = new TextEncoder().encode(meta.padEnd(Math.ceil(meta.length / 4) * 4)), base = 4 + text.length;
const bytes = new Uint8Array(base + 20 * verts.length + 2 * index.length + 12 * hairs.length), o = new DataView(bytes.buffer);
o.setUint32(0, text.length, true); bytes.set(text, 4);
verts.forEach(([v, u, w], i) => {
  const b = base + 20 * i;
  P(v).forEach((x, k) => o.setUint16(b + 2 * k, Math.round(65535 * (x - low[k]) / (high[k] - low[k])), true));
  o.setUint16(b + 6, Math.round(65535 * sky[v]), true); o.setUint16(b + 8, Math.round(65535 * u), true); o.setUint16(b + 10, Math.round(65535 * w), true);
  for (let k = 0; k < 3; k++) { o.setInt8(b + 12 + k, Math.round(127 * N[v][k])); o.setInt8(b + 16 + k, Math.round(127 * soft[v][k])); }
  o.setInt8(b + 15, eyeOf(v) ? 127 : 0);
  o.setInt8(b + 19, Math.round(127 * (barred(v) || M(v)[1] < -8.5 || (M(v)[1] < 5 && M(v)[2] > -3.5) ? 0 : scalp(M(v)))));
});
index.forEach((x, i) => o.setUint16(base + 20 * verts.length + 2 * i, x, true));
hairs.forEach(([t, s, w, len, shade, dir, bend], i) => {
  const b = base + 20 * verts.length + 2 * index.length + 12 * i, s8 = x => Math.round(127 * Math.max(-1, Math.min(1, x)));
  o.setUint16(b, t, true); o.setUint8(b + 2, Math.round(255 * s)); o.setUint8(b + 3, Math.round(255 * w)); o.setUint8(b + 4, Math.min(255, Math.round(10 * len))); o.setUint8(b + 5, shade);
  for (let k = 0; k < 3; k++) { o.setInt8(b + 6 + k, s8(dir[k])); o.setInt8(b + 9 + k, s8(bend[k] / 2)); }
});
const kinds = [0, 0, 0, 0]; for (const h of hairs) kinds[h[4] < 100 ? 0 : h[4] < 150 ? 1 : h[4] < 200 ? 2 : 3]++;
console.log(`hairs: scalp ${kinds[0]}, beard ${kinds[1]}, brows ${kinds[2]}, lashes ${kinds[3]}`);
Deno.writeFileSync(out, bytes);
console.log(`${out}: ${verts.length} vertices, ${index.length / 3} triangles, ${bytes.length} bytes`, meta);
