// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  engine/render.js - WebGPU setup and the frame
// ----------------------------------------------------------------------------
//  createRenderer(canvas, { trace, blit }) -> renderer | throws
//    (trace, blit: the text of engine/trace.wgsl and engine/blit.wgsl)
//    renderer.setWorld(world)        mats, statics (BVH), portals, lights
//    renderer.setStatics(prims)      rebuilds the BVH and uploads statics once
//    renderer.setPortals / setLights / setMats
//    renderer.setTextureLayers(sets) sets = [{ id, albedo, normal, orm }], each
//                                    map { width, height, data: RGBA bytes }
//    renderer.loadTextures(baseUrl)  fetch baseUrl/manifest.json + WebP, decode
//    renderer.frame(cam, dynPrims, opts) -> true if it drew
//        cam = { eye, right, up, fwd, fov }; dynPrims go after the statics
//        opts = { scale, maxHops, ao, time, seams, hopTint, animate, maxSpp, motion }
//    renderer.spp                    frames accumulated for the current view
//    renderer.scale                  governor scale of moving frames (engine/govern.js)
//    renderer.destroy()
//  Two passes: trace.wgsl writes linear light to one of two rgba16float
//  targets and reads the other (progressive refinement); blit.wgsl tone maps
//  to the canvas. When the camera, the dynamic prims and the scene do not
//  change, the frame index goes up and the image refines. At maxSpp (default
//  64) frame() draws nothing and the canvas keeps the last image. A change, or
//  opts.animate, starts again at frame 0 (the v1 look).
//  Motion (opts.motion, default on): a frame whose view changed is a moving
//  frame. It has no AO (refinement adds AO when the camera stops) and draws
//  into the top-left scale x scale part of the target (setViewport), so no
//  texture is made again. blit.wgsl scales that part up with a linear filter.
//  The first still frame after motion is frame 0 again, at full size.
//  At most two moving frames are in flight. A skip at two pending tells the
//  governor to lower the scale. Still frames keep one in flight, so refine
//  frames cannot delay the next moving frame. motion: false = the old path
//  (full size and AO on every frame), for the Deno tools.
//
//  grep -n targets: export async function createRenderer  function ensure
//    function mipChain  setTextureLayers  loadTextures  function viewKey  frame(
//    lastMoving  gov.skip  setViewport
// ============================================================================
import { packPrims, packPortals, packMats2, packLights2, FLOATS_PRIM } from './pack.js';
import { buildBVH } from './bvh.js';
import { createGovernor } from './govern.js';

const UNI_BYTES = 256;
const srgbToLin = new Float32Array(256).map((_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
const linToSrgb = v => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));

// box-filter mip chain of RGBA8 data; srgb: filter in linear light
export function mipChain(img, srgb) {
  const out = [img];
  let { width: w, height: h, data } = img;
  while (w > 1 || h > 1) {
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), nd = new Uint8Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) for (let c = 0; c < 4; c++) {
      let s = 0;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const v = data[((Math.min(h - 1, y * 2 + dy)) * w + Math.min(w - 1, x * 2 + dx)) * 4 + c];
        s += srgb && c < 3 ? srgbToLin[v] : v;
      }
      nd[(y * nw + x) * 4 + c] = srgb && c < 3 ? linToSrgb(s / 4) : Math.round(s / 4);
    }
    out.push({ width: nw, height: nh, data: nd });
    w = nw; h = nh; data = nd;
  }
  return out;
}

export async function createRenderer(canvas, wgsl) {
  if (!navigator.gpu) throw new Error('no-webgpu');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('no-adapter');
  const device = await adapter.requestDevice();
  const ctx = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format, alphaMode: 'opaque' });
  const compile = async code => {
    const m = device.createShaderModule({ code });
    const info = m.getCompilationInfo ? await m.getCompilationInfo() : null;
    if (info && info.messages.some(x => x.type === 'error')) throw new Error('wgsl: ' + info.messages.map(x => x.lineNum + ': ' + x.message).join('; '));
    return m;
  };
  const [mTrace, mBlit] = await Promise.all([compile(wgsl.trace), compile(wgsl.blit)]);
  const ACC = 'rgba16float';
  const pTrace = device.createRenderPipeline({ layout: 'auto', vertex: { module: mTrace, entryPoint: 'vs' },
    fragment: { module: mTrace, entryPoint: 'fs', targets: [{ format: ACC }] }, primitive: { topology: 'triangle-list' } });
  const pBlit = device.createRenderPipeline({ layout: 'auto', vertex: { module: mBlit, entryPoint: 'vs' },
    fragment: { module: mBlit, entryPoint: 'fs', targets: [{ format }] }, primitive: { topology: 'triangle-list' } });
  const ubuf = device.createBuffer({ size: UNI_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const bsamp = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const bbuf = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const gov = createGovernor();
  let lastMoving = true;
  const samp = device.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 1 });
  const B = { prims: null, mats: null, portals: null, lights: null, nodes: null };
  const T = { albedo: null, normal: null, orm: null };
  let acc = [null, null], accW = 0, accH = 0, cur = 0;
  let bindT = null, bindB = null, lost = false, W = null, pending = 0;
  let nStatic = 0, nNodes = 0, staticData = new Float32Array(0), staticDirty = true, nPortals = 0, nLights = 0;
  let layers = new Map(), texOn = false, dirty = true, lastKey = null, frameIdx = 0;
  device.lost.then(() => { lost = true; });

  function ensure(name, bytes) {
    bytes = Math.max(256, bytes);
    if (B[name] && B[name].size >= bytes) return;
    let size = 256; while (size < bytes) size *= 2;
    if (B[name]) B[name].destroy();
    B[name] = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    if (name === 'prims') staticDirty = true;
    bindT = null;
  }
  function texArray(name, mips, fmt) {
    const n = mips.length, w = mips[0][0].width, h = mips[0][0].height;
    if (T[name]) T[name].destroy();
    const t = device.createTexture({ size: [w, h, n], format: fmt, mipLevelCount: mips[0].length, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    mips.forEach((chain, layer) => chain.forEach((m, lvl) =>
      device.queue.writeTexture({ texture: t, mipLevel: lvl, origin: [0, 0, layer] }, m.data, { bytesPerRow: m.width * 4, rowsPerImage: m.height }, [m.width, m.height, 1])));
    T[name] = t; bindT = null;
  }
  const one = rgba => [[{ width: 1, height: 1, data: new Uint8Array(rgba) }]];
  texArray('albedo', one([255, 255, 255, 255]), 'rgba8unorm-srgb');
  texArray('normal', one([128, 128, 255, 255]), 'rgba8unorm');
  texArray('orm', one([255, 255, 128, 255]), 'rgba8unorm');

  function ensureAcc(w, h) {
    if (acc[0] && accW === w && accH === h) return;
    acc.forEach(t => t && t.destroy());
    acc = [0, 1].map(() => device.createTexture({ size: [w, h], format: ACC, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }));
    accW = w; accH = h; bindT = null; dirty = true;
  }
  function rebind() {
    const views = acc.map(t => t.createView());
    const base = [
      { binding: 0, resource: { buffer: ubuf } }, { binding: 1, resource: { buffer: B.prims } },
      { binding: 2, resource: { buffer: B.mats } }, { binding: 3, resource: { buffer: B.portals } },
      { binding: 4, resource: { buffer: B.lights } }, { binding: 5, resource: { buffer: B.nodes } },
      { binding: 6, resource: samp }, { binding: 7, resource: T.albedo.createView({ dimension: '2d-array' }) },
      { binding: 8, resource: T.normal.createView({ dimension: '2d-array' }) }, { binding: 9, resource: T.orm.createView({ dimension: '2d-array' }) }];
    // bindT[k] writes acc[k] and reads acc[1 - k]; bindB[k] shows acc[k]
    bindT = [0, 1].map(k => device.createBindGroup({ layout: pTrace.getBindGroupLayout(0), entries: [...base, { binding: 10, resource: views[1 - k] }] }));
    bindB = [0, 1].map(k => device.createBindGroup({ layout: pBlit.getBindGroupLayout(0), entries: [{ binding: 0, resource: views[k] },
      { binding: 1, resource: bsamp }, { binding: 2, resource: { buffer: bbuf } }] }));
  }
  const layerOf = id => (layers.has(id) ? layers.get(id) : -1);
  // the view key: everything a frame depends on except time
  function viewKey(u, dynData) {
    const k = new Float32Array(52 + dynData.length);
    k.set(new Float32Array(u, 0, 52)); k[18] = 0; k.set(dynData, 52);
    return k;
  }
  const sameKey = (a, b) => { if (!a || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !(a[i] !== a[i] && b[i] !== b[i])) return false; return true; };

  const R = {
    device, format, get lost() { return lost; }, get spp() { return frameIdx + 1; }, get scale() { return gov.scale; }, get layers() { return layers; },
    setWorld(world) { W = world; R.setMats(world.mats); R.setStatics(world.prims); R.setPortals(world.portals); R.setLights(world.lights); },
    setStatics(prims) {
      const bvh = buildBVH(prims);
      nStatic = prims.length; nNodes = bvh.leaves ? bvh.n : 0;
      staticData = packPrims(bvh.order.map(i => prims[i]));
      ensure('nodes', bvh.nodes.byteLength); device.queue.writeBuffer(B.nodes, 0, bvh.nodes);
      staticDirty = true; dirty = true;
      return bvh;
    },
    setMats(mats) { const m = packMats2(mats, layerOf); ensure('mats', m.byteLength); device.queue.writeBuffer(B.mats, 0, m); dirty = true; },
    setPortals(portals) { nPortals = portals.length; const a = packPortals(portals); ensure('portals', a.byteLength); device.queue.writeBuffer(B.portals, 0, a); dirty = true; },
    setLights(lights) { nLights = lights.length; const a = packLights2(lights); ensure('lights', a.byteLength); device.queue.writeBuffer(B.lights, 0, a); dirty = true; },
    setTextureLayers(sets) {
      if (!sets.length) return;
      texArray('albedo', sets.map(s => mipChain(s.albedo, true)), 'rgba8unorm-srgb');
      texArray('normal', sets.map(s => mipChain(s.normal, false)), 'rgba8unorm');
      texArray('orm', sets.map(s => mipChain(s.orm, false)), 'rgba8unorm');
      layers = new Map(sets.map((s, i) => [s.id, i])); texOn = true;
      if (W) R.setMats(W.mats);
      dirty = true;
    },
    async loadTextures(base) {
      const man = await (await fetch(base + '/manifest.json')).json();
      const decode = async rel => {
        const blob = await (await fetch(base + '/' + rel)).blob();
        const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(bmp, 0, 0);
        const d = g.getImageData(0, 0, bmp.width, bmp.height);
        return { width: d.width, height: d.height, data: new Uint8Array(d.data.buffer) };
      };
      const sets = await Promise.all(man.sets.map(async s => ({ id: s.id, tile: s.tile,
        albedo: await decode(s.textures.albedo), normal: await decode(s.textures.normal), orm: await decode(s.textures.orm) })));
      R.setTextureLayers(sets);
      return man;
    },
    frame(cam, dyn, o = {}) {
      if (lost || !W) return false;
      const motion = o.motion !== false, now = performance.now() / 1000;
      if (pending >= 2 || (motion && !lastMoving && pending >= 1)) { if (motion && lastMoving && pending >= 2) gov.skip(now); return false; }
      const dpr = Math.min(globalThis.devicePixelRatio || 1, 2) * (o.scale || 1);
      const w = Math.max(16, Math.round(canvas.clientWidth * dpr)), h = Math.max(16, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ensureAcc(w, h);
      const total = nStatic + dyn.length;
      ensure('prims', total * FLOATS_PRIM * 4);
      if (!bindT) rebind();
      if (staticDirty && nStatic) { device.queue.writeBuffer(B.prims, 0, staticData); staticDirty = false; }
      const dynData = dyn.length ? packPrims(dyn) : new Float32Array(0);
      if (dyn.length) device.queue.writeBuffer(B.prims, nStatic * FLOATS_PRIM * 4, dynData);
      const sk = W.sky, t = Math.tan((cam.fov || 1.2) / 2);
      const u = new ArrayBuffer(UNI_BYTES), f = new Float32Array(u), ui = new Uint32Array(u);
      f.set([...cam.eye, 0, ...cam.right, 0, ...cam.up, 0, ...cam.fwd, t, w, h, o.time || 0, o.ao ? 1 : 0], 0);
      ui.set([total, nPortals, nLights, o.maxHops || 16], 20);
      f.set([...sk.sun, sk.sunI, ...sk.sunCol, sk.sunRadius == null ? 0.02 : sk.sunRadius, ...sk.top, 0, ...sk.hor, W.fog.density,
        ...W.fog.col, W.ambient, o.seams ? 1 : 0, o.hopTint ? 1 : 0, nStatic, nNodes], 24);
      const key = viewKey(u, dynData);
      const still = !dirty && !o.animate && sameKey(key, lastKey);
      const moving = motion && !still;
      if (still && !(motion && lastMoving)) frameIdx++;
      else frameIdx = 0;
      lastKey = key; dirty = false;
      if (frameIdx >= (o.maxSpp || 64)) { frameIdx = (o.maxSpp || 64); lastMoving = false; return false; }
      const k = moving ? gov.scale : 1;
      const sw = Math.max(16, Math.round(w * k)), sh = Math.max(16, Math.round(h * k));
      if (moving) { f[16] = sw; f[17] = sh; f[19] = 0; }
      f.set([frameIdx, texOn ? 1 : 0, 0, 0], 48);
      device.queue.writeBuffer(ubuf, 0, u);
      device.queue.writeBuffer(bbuf, 0, new Float32Array([sw / w, sh / h, w, h]));
      cur = 1 - cur;
      const enc = device.createCommandEncoder();
      const p1 = enc.beginRenderPass({ colorAttachments: [{ view: acc[cur].createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
      p1.setPipeline(pTrace); p1.setBindGroup(0, bindT[cur]); p1.setViewport(0, 0, sw, sh, 0, 1); p1.draw(3); p1.end();
      const p2 = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
      p2.setPipeline(pBlit); p2.setBindGroup(0, bindB[cur]); p2.draw(3); p2.end();
      device.queue.submit([enc.finish()]);
      pending++;
      device.queue.onSubmittedWorkDone().then(() => { pending--; }, () => { pending--; });
      if (moving) gov.drew(now);
      lastMoving = moving;
      return true;
    },
    destroy() { try { bbuf.destroy(); Object.values(B).forEach(b => b && b.destroy()); Object.values(T).forEach(t => t && t.destroy()); acc.forEach(t => t && t.destroy()); ubuf.destroy(); device.destroy(); } catch (e) { /* gone */ } },
  };
  return R;
}
