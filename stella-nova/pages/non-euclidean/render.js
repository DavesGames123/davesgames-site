// ============================================================================
//  NON-EUCLIDEAN WORLDS  ·  render.js - WebGPU setup and the frame
// ----------------------------------------------------------------------------
//  createRenderer(canvas, wgslText) -> renderer | throws
//    renderer.setWorld(world)         uploads mats, portals, lights, statics
//    renderer.setPortals(portals)     re-uploads portals (portal gun, links)
//    renderer.setLights(lights)
//    renderer.frame(cam, dynPrims, opts) draws one frame:
//        cam = { eye, right, up, fwd, fov }, dynPrims appended after statics
//        opts = { scale, maxHops, ao, time, seams }
//    renderer.destroy()
//  Storage buffers grow by doubling; the bind group is remade on growth.
//  At most two frames are in flight: frame() skips while two are pending.
//
//  grep -n targets: export async function createRenderer  function ensure
//    function writeUniforms  frame(
// ============================================================================
import { packPrims, packMats, packPortals, packLights, slotTable, FLOATS_PRIM } from './world.js';

export async function createRenderer(canvas, wgsl) {
  if (!navigator.gpu) throw new Error('no-webgpu');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('no-adapter');
  const device = await adapter.requestDevice();
  const ctx = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format, alphaMode: 'opaque' });
  const module = device.createShaderModule({ code: wgsl });
  const info = module.getCompilationInfo ? await module.getCompilationInfo() : null;
  if (info && info.messages.some(m => m.type === 'error')) throw new Error('wgsl: ' + info.messages.map(m => m.lineNum + ': ' + m.message).join('; '));
  const pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs' },
    fragment: { module, entryPoint: 'fs', targets: [{ format }] },
    primitive: { topology: 'triangle-list' },
  });
  const ubuf = device.createBuffer({ size: 192, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const B = { prims: null, mats: null, portals: null, lights: null, slots: null };
  let bind = null, nSlots = 0, nStatic = 0, staticData = new Float32Array(0), nPortals = 0, nLights = 0, pending = 0, lost = false, W = null;
  device.lost.then(() => { lost = true; });

  function ensure(name, bytes) {
    bytes = Math.max(256, bytes);
    if (B[name] && B[name].size >= bytes) return;
    let size = 256; while (size < bytes) size *= 2;
    if (B[name]) B[name].destroy();
    B[name] = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    bind = null;
  }
  function rebind() {
    bind = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: ubuf } }, { binding: 1, resource: { buffer: B.prims } },
      { binding: 2, resource: { buffer: B.mats } }, { binding: 3, resource: { buffer: B.portals } },
      { binding: 4, resource: { buffer: B.lights } }, { binding: 5, resource: { buffer: B.slots } }] });
  }
  const R = {
    device, get lost() { return lost; },
    setWorld(world) {
      W = world;
      const m = packMats(world.mats); ensure('mats', m.byteLength); device.queue.writeBuffer(B.mats, 0, m);
      R.setStatics(world.prims); R.setPortals(world.portals); R.setLights(world.lights);
    },
    setStatics(prims) {
      // GPU copy in island order (slotTable): each island is one contiguous range
      const T = slotTable(prims); nSlots = T.n; nStatic = prims.length;
      staticData = packPrims(T.order.map(i => prims[i]));
      ensure('slots', T.slots.byteLength); device.queue.writeBuffer(B.slots, 0, T.slots);
    },
    setMats(mats) { const m = packMats(mats); ensure('mats', m.byteLength); device.queue.writeBuffer(B.mats, 0, m); },
    setPortals(portals) { nPortals = portals.length; const a = packPortals(portals); ensure('portals', a.byteLength); device.queue.writeBuffer(B.portals, 0, a); },
    setLights(lights) { nLights = lights.length; const a = packLights(lights); ensure('lights', a.byteLength); device.queue.writeBuffer(B.lights, 0, a); },
    frame(cam, dyn, o) {
      if (lost || !W) return false;
      if (pending >= 2) return false;
      const dpr = Math.min(window.devicePixelRatio || 1, 2) * (o.scale || 1);
      const w = Math.max(16, Math.round(canvas.clientWidth * dpr)), h = Math.max(16, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const total = nStatic + dyn.length;
      ensure('prims', total * FLOATS_PRIM * 4);
      if (!bind) rebind();
      if (nStatic) device.queue.writeBuffer(B.prims, 0, staticData);
      if (dyn.length) device.queue.writeBuffer(B.prims, nStatic * FLOATS_PRIM * 4, packPrims(dyn));
      const sk = W.sky, t = Math.tan((cam.fov || 1.2) / 2);
      const u = new ArrayBuffer(192), f = new Float32Array(u), ui = new Uint32Array(u);
      f.set([...cam.eye, 0, ...cam.right, 0, ...cam.up, 0, ...cam.fwd, t, w, h, o.time || 0, o.ao ? 1 : 0], 0);
      ui.set([total, nPortals, nLights, o.maxHops || 16], 20);
      f.set([...sk.sun, sk.sunI, ...sk.sunCol, 0, ...sk.top, 0, ...sk.hor, W.fog.density, ...W.fog.col, W.ambient, o.seams ? 1 : 0, o.hopTint ? 1 : 0, nStatic, nSlots], 24);
      device.queue.writeBuffer(ubuf, 0, u);
      const enc = device.createCommandEncoder();
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
      pass.setPipeline(pipeline); pass.setBindGroup(0, bind); pass.draw(3); pass.end();
      device.queue.submit([enc.finish()]);
      pending++;
      device.queue.onSubmittedWorkDone().then(() => { pending--; }, () => { pending--; });
      return true;
    },
    destroy() { try { Object.values(B).forEach(b => b && b.destroy()); ubuf.destroy(); device.destroy(); } catch (e) { /* gone */ } },
  };
  return R;
}
