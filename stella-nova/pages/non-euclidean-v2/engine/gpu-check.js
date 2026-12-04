// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  engine/gpu-check.js - Deno WebGPU check
// ----------------------------------------------------------------------------
//  Run (from any folder): [NE_W=2560 NE_H=1600] deno run -A gpu-check.js <outdir> [space]
//  Deno validates WGSL with naga, not Tint: Chrome and Safari stay unverified.
//  1 every v1 space: v1 renderer and v2 renderer, frame 0, same camera:
//    mean pixel difference and the share of pixels off by more than 4 / 255
//  2 timing, frame 0, 960 x 600: v1 and v2 alternate, min of 3 rounds
//  3 a textured test scene with all five prim kinds (textures decoded with
//    ImageMagick): frame 0 and frame 48 to PNG, convergence, no NaN, and
//    frame() stops at maxSpp
//
//  grep -n targets: function fakeCanvas  async function readback  function camAt
//    function testScene  PART 1  PART 2  PART 3
// ============================================================================
const HERE = new URL('.', import.meta.url);
const V1 = new URL('../../non-euclidean/', HERE);
const OUT = Deno.args[0] || '.', ONLY = Deno.args[1];
globalThis.window = globalThis; globalThis.devicePixelRatio = 1;
const W = +(Deno.env.get("NE_W") || 960), H = +(Deno.env.get("NE_H") || 600);   // NE_W / NE_H: timing at other sizes

function fakeCanvas() {
  const c = { clientWidth: W, clientHeight: H, width: W, height: H, device: null, format: null, tex: null };
  const ctx = {
    configure(o) { c.device = o.device; c.format = o.format; },
    getCurrentTexture() {
      if (!c.tex || c.tex.width !== c.width || c.tex.height !== c.height) {
        c.tex && c.tex.destroy();
        c.tex = c.device.createTexture({ size: [c.width, c.height], format: c.format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
      }
      return c.tex;
    },
  };
  c.getContext = () => ctx;
  return c;
}
async function readback(c) {
  const dev = c.device, bpr = Math.ceil(c.width * 4 / 256) * 256;
  const buf = dev.createBuffer({ size: bpr * c.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = dev.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: c.tex }, { buffer: buf, bytesPerRow: bpr }, [c.width, c.height]);
  dev.queue.submit([enc.finish()]);
  await buf.mapAsync(GPUMapMode.READ);
  const src = new Uint8Array(buf.getMappedRange()), out = new Uint8Array(c.width * c.height * 4);
  const bgra = c.format.startsWith('bgra');
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const i = y * bpr + x * 4, o = (y * c.width + x) * 4;
    out[o] = src[i + (bgra ? 2 : 0)]; out[o + 1] = src[i + 1]; out[o + 2] = src[i + (bgra ? 0 : 2)]; out[o + 3] = 255;
  }
  buf.unmap(); buf.destroy();
  return out;
}
async function savePNG(px, file) {
  const p = new Deno.Command('magick', { args: ['-size', `${W}x${H}`, '-depth', '8', 'rgba:-', file], stdin: 'piped' }).spawn();
  const w = p.stdin.getWriter(); await w.write(px); await w.close(); await p.status;
}
const camAt = (eye, yaw, pitch = 0) => {
  const cp = Math.cos(pitch), fwd = [Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
  const right = [Math.cos(yaw), 0, Math.sin(yaw)];
  const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
  return { eye, right, up, fwd, fov: 75 * Math.PI / 180 };
};
const diff = (a, b) => { let s = 0, big = 0; for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) { const d = Math.abs(a[i + c] - b[i + c]); s += d; if (d > 4) big++; } return { mean: s / (a.length / 4 * 3), big: big / (a.length / 4 * 3) }; };
const sync = async R => R.device.queue.onSubmittedWorkDone();

const { createRenderer: makeV1 } = await import(new URL('render.js', V1).href);
const { SPACES, buildSpace } = await import(new URL('spaces.js', V1).href);
const { createRenderer: makeV2 } = await import(new URL('render.js', HERE).href);
const v1src = await Deno.readTextFile(new URL('trace.wgsl', V1));
const v2src = { trace: await Deno.readTextFile(new URL('trace.wgsl', HERE)), blit: await Deno.readTextFile(new URL('blit.wgsl', HERE)) };
const c1 = fakeCanvas(), c2 = fakeCanvas();
const R1 = await makeV1(c1, v1src), R2 = await makeV2(c2, v2src);
let failures = 0;
const check = (cond, msg) => { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) failures++; };

// ---------------------------------------------------------------- PART 1 + PART 2
console.log('== 1 v1 vs v2 pixels, frame 0   2 ms per frame (min of 3 rounds, 4 yaws)');
console.log('space            mean diff  >4/255     v1 ms   v2 ms');
for (const [key] of SPACES) {
  if (ONLY && key !== ONLY) continue;
  const Wd = buildSpace(key, 7);
  R1.setWorld(Wd); R2.setWorld(Wd);
  const o = { scale: 1, maxHops: Math.max(16, Wd.maxHops || 0), ao: true, time: 1, animate: true, motion: false };
  const cams = [0, 1, 2, 3].map(k => camAt(Wd.spawn.p, Wd.spawn.yaw + k * Math.PI / 2));
  R1.frame(cams[0], [], o); await sync(R1); const a = await readback(c1);
  R2.frame(cams[0], [], o); await sync(R2); const b = await readback(c2);
  const d = diff(a, b);
  if (key === 'labyrinth' || key === 'penrose-stairs') { await savePNG(a, `${OUT}/v1-${key}.png`); await savePNG(b, `${OUT}/v2-${key}.png`); }
  const best = [Infinity, Infinity];
  for (let round = 0; round < 3; round++) for (const [i, R] of [[0, R1], [1, R2]]) {
    let t0 = performance.now();
    for (const cam of cams) { R.frame(cam, [], o); await sync(R); }
    best[i] = Math.min(best[i], (performance.now() - t0) / cams.length);
  }
  console.log(key.padEnd(16), d.mean.toFixed(3).padStart(9), (100 * d.big).toFixed(2).padStart(7) + '%', best[0].toFixed(1).padStart(8), best[1].toFixed(1).padStart(7));
  check(d.mean < 1.0 && d.big < 0.01, `${key}: v2 frame 0 matches v1 (mean < 1, < 1% of channels off by > 4)`);
}

// ---------------------------------------------------------------- PART 3
const Wm = await import(new URL('world.js', V1).href);
const { texMat } = await import(new URL('pack.js', HERE).href);
function testScene() {
  const w = new Wm.World('engine-test', 'Engine test');
  const S = Wm.space(w, [0, 0, 0], 1);
  const floor = texMat(w, 'stone_floor'), plaster = texMat(w, 'plaster'), brick = texMat(w, 'brick'), marble = texMat(w, 'marble', { gloss: 0.3 });
  const metal = texMat(w, 'metal'), mosaic = texMat(w, 'mosaic'), parquet = texMat(w, 'parquet'), concrete = texMat(w, 'board_concrete'), walnut = texMat(w, 'walnut');
  const plain = w.mat([0.8, 0.5, 0.3], 4);
  S.slab([-8, -0.4, -12], [8, 0, 4], floor);
  S.slab([-8, 0, -12.4], [8, 6, -12], brick);
  S.slab([-8.4, 0, -12], [-8, 6, 4], plaster);
  S.slab([8, 0, -12], [8.4, 6, 4], plaster);
  for (let i = 0; i < 4; i++) w.addPrim({ kind: 2, c: [-5 + i * 3.3, 2.5, -9], h: [0.35, 2.5, 0.35], rot: Wm.I3(), mat: marble, ps: 1 });
  w.addPrim({ kind: 4, c: [4.5, 0.9, -4], h: [1.5, 0.9, 2.5], rot: Wm.rotY(Math.PI), mat: concrete, ps: 1 });
  w.addPrim({ kind: 3, c: [-4, 1.2, -4], h: [0.4, 0.8, 0.4], rot: Wm.rotZ(0.5), mat: metal, ps: 1 });
  w.addPrim({ kind: 1, c: [-1.5, 0.9, -5], h: [0.9, 0.9, 0.9], rot: Wm.I3(), mat: mosaic, ps: 1 });
  w.addPrim({ kind: 0, c: [1.5, 0.5, -5.5], h: [0.9, 0.5, 0.6], rot: Wm.rotY(0.4), mat: walnut, ps: 1 });
  S.slab([-2, 0, -1.5], [2, 0.05, 1.5], parquet);
  S.slab([5, 0, 0], [6, 1, 1], plain);
  w.lights.push({ p: [0, 4.5, -3], color: [5, 4.4, 3.6], range: 14, radius: 0.35 });
  w.sky = { top: [0.25, 0.42, 0.7], hor: [0.75, 0.8, 0.86], sun: Wm.norm([0.5, 0.8, 0.35]), sunI: 1.6, sunCol: [1, 0.95, 0.85], sunRadius: 0.03 };
  w.fog = { col: [0.7, 0.75, 0.8], density: 0.004 }; w.ambient = 0.35;
  return w;
}
console.log('== 3 textured scene, all five kinds');
const man = JSON.parse(await Deno.readTextFile(new URL('../../../assets/architecture/manifest.json', HERE)));
const decode = async rel => {
  const f = new URL('../../../assets/architecture/' + rel, HERE).pathname;
  const r = await new Deno.Command('magick', { args: [f, '-depth', '8', 'rgba:-'], stdout: 'piped' }).output();
  return { width: man.size, height: man.size, data: r.stdout };
};
const t0 = performance.now();
const sets = [];
for (const s of man.sets) sets.push({ id: s.id, albedo: await decode(s.textures.albedo), normal: await decode(s.textures.normal), orm: await decode(s.textures.orm) });
R2.setTextureLayers(sets);
console.log(`  ${sets.length} sets decoded and uploaded with mips in ${(performance.now() - t0).toFixed(0)} ms`);
const scene = testScene();
R2.setWorld(scene);
const cam = camAt([0, 1.7, 3], 0, -0.12), o3 = { scale: 1, maxHops: 16, ao: true, time: 1, maxSpp: 48 };
R2.frame(cam, [], o3); await sync(R2);
const f0 = await readback(c2); await savePNG(f0, `${OUT}/v2-test-f0.png`);
let drawn = 1, prev = null, last = null;
for (let k = 1; k < 60; k++) {
  if (R2.frame(cam, [], o3)) drawn++;
  await sync(R2);
  if (k === 46) prev = await readback(c2);
  if (k === 47) last = await readback(c2);
}
await savePNG(last, `${OUT}/v2-test-f47.png`);
const dConv = diff(prev, last), dRef = diff(f0, last);
let dark = 0; for (let i = 0; i < last.length; i += 4) if (last[i] + last[i + 1] + last[i + 2] === 0) dark++;
check(drawn === 48, `frame() drew 48 frames then stopped (drew ${drawn} of 60 calls)`);
check(dConv.mean < 0.6, `refinement converges: frame 46 vs 47 mean diff ${dConv.mean.toFixed(3)}`);
check(dRef.mean > 0.3 && dRef.mean < 12, `refined image differs from frame 0 but stays near it: mean ${dRef.mean.toFixed(2)}`);
check(dark < W * H * 0.001, `no black (NaN) pixels: ${dark}`);
R2.frame(camAt([0, 1.7, 3], 0.01, -0.12), [], o3); await sync(R2);
check(R2.spp === 1, 'a camera move resets to frame 0');
console.log(failures ? `${failures} FAILED` : 'all GPU checks passed');
R1.destroy(); R2.destroy();
