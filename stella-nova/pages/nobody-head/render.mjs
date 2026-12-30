// Draw the head of Figure 1 without a browser.
//   deno run --unstable-webgpu --allow-read --allow-write --allow-run=magick render.mjs OUTDIR [w h yaw close back head.bin assets-dir step pitch]
// ImageMagick decodes the two images.
// Writes OUTDIR/step1.ppm to step5.ppm.
import { createHead } from './head-gpu.js';

const [out, W = '640', H = '400', yaw = '0.42', close = '0', back = '0', bin = 'head.bin', from = '.', only = '0', pitch = '0.02'] = Deno.args;
const w = +W, h = +H;
const adapter = await navigator.gpu?.requestAdapter();
if (!adapter) { console.log('no WebGPU adapter in this Deno'); Deno.exit(1); }
const device = await adapter.requestDevice();
device.addEventListener('uncapturederror', e => { console.log('GPU error:', e.error.message); Deno.exit(1); });
const at = f => new URL(f, import.meta.url);
const image = (f, width) => ({ width, height: width, data: new Uint8Array(new Deno.Command('magick', { args: [at(f).pathname, '-depth', '8', 'rgba:-'] }).outputSync().stdout) });
const head = await createHead(device, 'rgba8unorm', { bin: Deno.readFileSync(bin === 'head.bin' ? at(bin) : bin).buffer, skin: image(from === '.' ? 'skin.webp' : 'file://' + from + '/skin.webp', 2048), relief: image(from === '.' ? 'relief.webp' : 'file://' + from + '/relief.webp', 1024) });
const tex = device.createTexture({ size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
const row = Math.ceil(w * 4 / 256) * 256;
for (let step = +only || 1; step <= (+only || 5); step++) {
  const t0 = performance.now();
  while (head.draw(tex.createView(), { w, h, yaw: +yaw, pitch: +pitch, step, back: +back, close: +close })) await device.queue.onSubmittedWorkDone();
  const buf = device.createBuffer({ size: row * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = device.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: row }, [w, h]);
  device.queue.submit([enc.finish()]);
  await buf.mapAsync(GPUMapMode.READ);
  const src = new Uint8Array(buf.getMappedRange()), rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) rgb[(y * w + x) * 3 + k] = src[y * row + x * 4 + k];
  const head_ = new TextEncoder().encode(`P6\n${w} ${h}\n255\n`), file = new Uint8Array(head_.length + rgb.length);
  file.set(head_); file.set(rgb, head_.length);
  Deno.writeFileSync(`${out}/step${step}.ppm`, file);
  console.log(`step ${step}: ${w}x${h}, ${(performance.now() - t0).toFixed(0)} ms`);
  buf.destroy();
}
