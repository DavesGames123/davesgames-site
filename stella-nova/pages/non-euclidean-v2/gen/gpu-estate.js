// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  gen/gpu-estate.js - Deno render of one estate per theme
// ----------------------------------------------------------------------------
//  Run: [NE_W=2560 NE_H=1600] deno run -A gen/gpu-estate.js <outdir> [seed]
//  Renders each theme from its spawn (frame 0, plus a second view at yaw + 2 rad)
//  to <outdir>/estate-<theme>[-b].png and prints ms per frame (min of 5, with
//  the queue drained after each frame). Textures decode with ImageMagick.
//  grep -n targets: function fakeCanvas  function readback  for (const theme
// ============================================================================
const HERE = new URL('.', import.meta.url);
const ENG = new URL('../engine/', HERE);
const OUT = Deno.args[0] || '.', SEED = +(Deno.args[1] || 3);
globalThis.window = globalThis; globalThis.devicePixelRatio = 1;
const W = +(Deno.env.get('NE_W') || 960), H = +(Deno.env.get('NE_H') || 600);
function fakeCanvas() {
  const c = { clientWidth: W, clientHeight: H, width: W, height: H, device: null, format: null, tex: null };
  const ctx = { configure(o) { c.device = o.device; c.format = o.format; },
    getCurrentTexture() { if (!c.tex) c.tex = c.device.createTexture({ size: [W, H], format: c.format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC }); return c.tex; } };
  c.getContext = () => ctx; return c;
}
async function readback(c) {
  const dev = c.device, bpr = Math.ceil(W * 4 / 256) * 256;
  const buf = dev.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = dev.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: c.tex }, { buffer: buf, bytesPerRow: bpr }, [W, H]);
  dev.queue.submit([enc.finish()]);
  await buf.mapAsync(GPUMapMode.READ);
  const src = new Uint8Array(buf.getMappedRange()), out = new Uint8Array(W * H * 4), bgra = c.format.startsWith('bgra');
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * bpr + x * 4, o = (y * W + x) * 4; out[o] = src[i + (bgra ? 2 : 0)]; out[o + 1] = src[i + 1]; out[o + 2] = src[i + (bgra ? 0 : 2)]; out[o + 3] = 255; }
  buf.unmap(); buf.destroy(); return out;
}
async function savePNG(px, file) {
  const p = new Deno.Command('magick', { args: ['-size', `${W}x${H}`, '-depth', '8', 'rgba:-', file], stdin: 'piped' }).spawn();
  const w = p.stdin.getWriter(); await w.write(px); await w.close(); await p.status;
}
const camAt = (eye, yaw, pitch = 0) => {
  // the v1 convention: yaw 0 looks along +z, F = (sin yaw, 0, cos yaw)
  const cp = Math.cos(pitch), fwd = [Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp];
  const right = [-fwd[2] / (cp || 1), 0, fwd[0] / (cp || 1)];
  const n = Math.hypot(right[0], right[2]) || 1; right[0] /= n; right[2] /= n;
  const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
  return { eye, right, up, fwd, fov: 75 * Math.PI / 180 };
};
const { createRenderer } = await import(new URL('render.js', ENG).href);
const { generateEstate, THEME_KEYS } = await import(new URL('estate.js', HERE).href);
const cv = fakeCanvas();
const R = await createRenderer(cv, { trace: await Deno.readTextFile(new URL('trace.wgsl', ENG)), blit: await Deno.readTextFile(new URL('blit.wgsl', ENG)) });
const man = JSON.parse(await Deno.readTextFile(new URL('../../../assets/architecture/manifest.json', HERE)));
const decode = async rel => {
  const r = await new Deno.Command('magick', { args: [new URL('../../../assets/architecture/' + rel, HERE).pathname, '-depth', '8', 'rgba:-'], stdout: 'piped' }).output();
  return { width: man.size, height: man.size, data: r.stdout };
};
const sets = [];
for (const s of man.sets) sets.push({ id: s.id, albedo: await decode(s.textures.albedo), normal: await decode(s.textures.normal), orm: await decode(s.textures.orm) });
R.setTextureLayers(sets);
console.log(`render ${W}x${H}, seed ${SEED}`);
for (const theme of THEME_KEYS) {
  const t0 = performance.now(), { W: Wd, meta } = generateEstate({ theme, seed: SEED });
  const gen = performance.now() - t0;
  R.setWorld(Wd);
  const cam = yaw => camAt([Wd.spawn.p[0], Wd.spawn.p[1] + 1.6, Wd.spawn.p[2]], yaw, -0.05);
  const o = { scale: 1, maxHops: 16, ao: true, time: 1, animate: true, motion: false };
  const views = [[Wd.spawn.yaw, ''], [Wd.spawn.yaw + 2.0, '-b']];
  const ms = [];
  for (const [yaw, suf] of views) {
    R.frame(cam(yaw), [], o); await cv.device.queue.onSubmittedWorkDone();
    let best = Infinity;
    for (let k = 0; k < 5; k++) { const t = performance.now(); R.frame(cam(yaw), [], o); await cv.device.queue.onSubmittedWorkDone(); best = Math.min(best, performance.now() - t); }
    ms.push(best);
    await savePNG(await readback(cv), `${OUT}/estate-${theme}${suf}.png`);
  }
  console.log(`${theme.padEnd(10)} rooms ${meta.rooms.length} prims ${Wd.prims.length} lights ${Wd.lights.length} gen ${gen.toFixed(0)} ms   frame ms ${ms.map(v => v.toFixed(1)).join(' / ')}`);
}
R.destroy();
