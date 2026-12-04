// Deno check: drives the real page.js (init, tick, draw, knob) for the room_radiosity cell on a real
// GPU device and prints the patch texture change per frame. Run: deno run -A render-radiosity.mjs [out.ppm]
// Not part of the site. Needs a Metal/Vulkan adapter. Tiny work: one 320x200 target, 12 gather frames.
import { RR_W, RR_H, RR_ITERS } from './core.js';
const dir = new URL('.', import.meta.url);
globalThis.window = globalThis; globalThis.innerWidth = 1280; globalThis.innerHeight = 800;
const { PAGE } = await import('./page.js');
const spec = JSON.parse(await Deno.readTextFile(new URL('spec.json', dir)));
const pack = await Deno.readTextFile(new URL('shaders/pack.wgsl', dir));
const cell = spec.cells.find(c => c.name === 'room_radiosity');
const adapter = await navigator.gpu.requestAdapter(); const device = await adapter.requestDevice();
const mk = device.createTexture.bind(device);   // harness only: let the patch texture be read back
device.createTexture = d => mk(d.format === 'rgba32float' ? { ...d, usage: d.usage | GPUTextureUsage.COPY_SRC } : d);
const errs = []; device.addEventListener('uncapturederror', e => errs.push(e.error.message));
const W = 320, H = 200, format = 'rgba8unorm';
const cache = device.createTexture({ size: [W, H], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING });
const surf = { page: {}, data: new Float32Array(24), cache, ctx: { getCurrentTexture: () => cache }, buf: device.createBuffer({ size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }) };
const t = { s: cell, knobs: [...cell.defaults], phase: 0, hover: true, dirty: true, page: {} };
const status = []; const msurf = { page: {}, data: new Float32Array(24) };
PAGE.ctx = null;
await PAGE.init({ device, format, tiles: [t], PACK: pack, $: () => null, setStatus: (tt, m) => status.push(m), inspected: () => null, G: { exposure: 1 }, msurf, sigTime: () => 0 });
for (let i = 0; i < 200 && !(t.pipeline && t.page.gather); i++) await new Promise(r => setTimeout(r, 20));
console.log('pipelines ready:', !!t.pipeline, !!t.page.gather, 'status:', JSON.stringify(status));
const rb = device.createBuffer({ size: 512 * RR_H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
async function patches() {
  const enc = device.createCommandEncoder(); enc.copyTextureToBuffer({ texture: t.page.tex[t.page.cur] }, { buffer: rb, bytesPerRow: 512 }, [RR_W, RR_H]); device.queue.submit([enc.finish()]);
  await rb.mapAsync(GPUMapMode.READ); const f = new Float32Array(rb.getMappedRange().slice(0)); rb.unmap();
  const out = []; for (let y = 0; y < RR_H; y++) for (let x = 0; x < RR_W; x++) out.push(...f.slice(y * 128 + x * 4, y * 128 + x * 4 + 3)); return out;
}
let prev = null;
async function frame() {
  PAGE.tick(); const enc = device.createCommandEncoder();
  PAGE.draw(enc, t, surf, { width: W, height: H }, 1, 0.016, 0, true); t.dirty = false;
  device.queue.submit([enc.finish()]); await device.queue.onSubmittedWorkDone();
  const p = await patches(); const sum = p.reduce((a, b) => a + b, 0);
  const d = prev ? Math.max(...p.map((v, i) => Math.abs(v - prev[i]))) : NaN; prev = p;
  return `iter ${String(t.page.iter).padStart(2)} sum ${sum.toFixed(3)} max delta ${d.toFixed(5)}`;
}
for (let i = 0; i < 9; i++) console.log('frame', i, await frame());
// converged: tick must stop dirtying the tile
PAGE.tick(); console.log('after settle: iter', t.page.iter, 'tile dirty', t.dirty, '(RR_ITERS ' + RR_ITERS + ')');
// slider restart
t.knobs[1] = 0.8; PAGE.knob(t, 1); console.log('knob 1 moved: reset flag', t.page.reset);
console.log('frame after knob', await frame());
for (let i = 0; i < 6; i++) await frame();
console.log('re-settled iter', t.page.iter);
// readback of the display
const enc = device.createCommandEncoder(); const dbuf = device.createBuffer({ size: 1280 * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
enc.copyTextureToBuffer({ texture: cache }, { buffer: dbuf, bytesPerRow: 1280 }, [W, H]); device.queue.submit([enc.finish()]);
await dbuf.mapAsync(GPUMapMode.READ); const px = new Uint8Array(dbuf.getMappedRange());
const ppm = new Uint8Array(W * H * 3); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) ppm[(y * W + x) * 3 + c] = px[y * 1280 + x * 4 + c];
const mean = [0, 1, 2].map(c => (ppm.filter((_, i) => i % 3 === c).reduce((a, b) => a + b, 0) / (W * H)).toFixed(1));
console.log('display mean rgb', mean.join(','), 'uncaptured GPU errors:', JSON.stringify(errs));
if (Deno.args[0]) await Deno.writeFile(Deno.args[0], new Uint8Array([...new TextEncoder().encode(`P6\n${W} ${H}\n255\n`), ...ppm]));
PAGE.freeRR(t); console.log('freed:', t.page.tex === null);
Deno.exit(0);
