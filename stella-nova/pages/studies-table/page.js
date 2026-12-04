// ============================================================================
//  SHADER STUDIES  ·  page.js: the PAGE object for lib/table-engine.js
//  Hand written (build.mjs does not touch it). The engine is unchanged.
// ----------------------------------------------------------------------------
//  QUALITY CAP
//    grid tile ... renders into a small private texture (0.35..0.5 CSS px per
//                  pixel by cell cost, device pixel ratio ignored) with u.q = 0.4,
//                  then an upscale pass writes the surface cache (surf.cache).
//    inspector ... msurf: u.q = 1, render scale min(dpr, 1.5), same two passes.
//    The engine presents every visible cache on active frames (Safari flicker
//    fix, memory safari-table-flicker); draw() always writes surf.ctx.getCurrentTexture().
//    Tiles draw only while hovered, touch-focused or inspected (hoverOnly stays on).
//    static cells ... skipped when nothing changed (size, knobs, exposure, q): they
//                  render once and stop.
//    budget ......... non-hovered tile draws spend cost units (core.js DRAW_BUDGET);
//                  the overflow is retried next frame and keeps its cached image.
//    frames in flight capped at MAX_IN_FLIGHT: device.queue.submit is wrapped and
//                  counted with onSubmittedWorkDone (memory webgpu-frame-queue-stall);
//                  draw() skips while the cap is reached and retries.
//    governor ....... GPU time of a submit made with an idle queue; over 28 ms
//                  lowers this.gov (q and tile scale), under 14 ms lets it recover.
//    room_radiosity . the only cell with state: two 20x4 rgba32float patch textures
//                  (ping-pong). Each drawn frame encodes up to RR_PER_FRAME gather passes
//                  (rr_gather) before its display pass, until RR_ITERS passes have run;
//                  then it stops and the cell is as cheap as a static one. A knob that
//                  moves the lamp or the sphere restarts the gather. Small screens get one
//                  pass per frame and a smaller render target.
//  pagehide -> device.destroy() is done by the engine; the patch textures are also
//  destroyed here first.
// ============================================================================
import { UNIFORM_BYTES, fillUniform, BLIT_WGSL, Q_TILE, INSPECT_DPR, MAX_IN_FLIGHT, DRAW_BUDGET, tileScale, lowSize, RR_W, RR_H, RR_ITERS, RR_PER_FRAME } from './core.js';

const RR = 'room_radiosity';   // the one progressive cell: it feeds a patch texture back into itself (see stepRR)

export const PAGE = {
  inflight: 0, spent: 0, gov: 1, gpuMs: 0, frame: 0, drew: false, needGlobal: false, retry: new Set(),

  async init(ctx) {
    const { device, format, tiles, PACK } = ctx; this.ctx = ctx;
    // uniform bind group layout (one buffer per surface) and the cells' shared layout
    this.bgl = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }] });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [this.bgl] });
    const module = device.createShaderModule({ code: PACK });
    module.getCompilationInfo().then(info => { const errs = info.messages.filter(m => m.type === 'error'); if (errs.length) for (const t of tiles) ctx.setStatus(t, errs[0].message.slice(0, 120), true); });
    // upscale pass
    this.blitBgl = device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } }] });
    const bm = device.createShaderModule({ code: BLIT_WGSL });
    this.blit = device.createRenderPipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [this.blitBgl] }), vertex: { module: bm, entryPoint: 'vs_blit' }, fragment: { module: bm, entryPoint: 'fs_blit', targets: [{ format }] } });
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    // frames in flight: count every submit (the engine submits once per active frame)
    const queue = device.queue, submit = queue.submit.bind(queue);
    queue.submit = cmds => {
      const idle = this.inflight === 0, drew = this.drew, t0 = performance.now();
      this.drew = false; this.inflight++; submit(cmds);
      queue.onSubmittedWorkDone().then(() => {
        this.inflight--;
        if (idle && drew) { // a frame with draws on an idle queue: real GPU time
          const ms = performance.now() - t0; this.gpuMs = this.gpuMs * 0.8 + ms * 0.2;
          if (this.gpuMs > 28) this.gov = Math.max(0.5, this.gov * 0.9); else if (this.gpuMs < 14) this.gov = Math.min(1, this.gov * 1.02);
        }
      }, () => { this.inflight--; });
    };
    // room_radiosity: group 1 is the patch texture, read by the gather and by the display pass
    this.rrBgl = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } }] });
    const rrLayout = device.createPipelineLayout({ bindGroupLayouts: [this.bgl, this.rrBgl] });
    for (const t of tiles) if (t.s.name === RR) this.initRR(t, module, rrLayout);
    addEventListener('pagehide', () => { for (const t of tiles) this.freeRR(t); });
    // pipelines compile three at a time so a load does not flood the main thread
    const compile = async () => {
      for (let i = 0; i < tiles.length; i += 3) {
        await Promise.all(tiles.slice(i, i + 3).map(t => device.createRenderPipelineAsync({ layout: t.s.name === RR ? rrLayout : layout, vertex: { module, entryPoint: 'vs_main' }, fragment: { module, entryPoint: 'fs_' + t.s.name, targets: [{ format }] }, primitive: { topology: 'triangle-list' } })
          .then(p => { t.pipeline = p; t.dirty = true; }).catch(e => ctx.setStatus(t, String(e.message || e).slice(0, 120), true))));
      }
    };
    compile();
    window.__studies = this; // debug: inflight, gov, gpuMs
  },

  initRR(t, module, rrLayout) {
    const { device } = this.ctx; const pg = t.page;
    pg.tex = [0, 1].map(() => device.createTexture({ size: [RR_W, RR_H], format: 'rgba32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }));
    pg.view = pg.tex.map(x => x.createView());
    pg.read = pg.view.map(v => device.createBindGroup({ layout: this.rrBgl, entries: [{ binding: 0, resource: v }] }));
    // a ring of uniform buffers: two passes in one frame each carry their own iteration number
    pg.ubufs = []; pg.ubinds = []; pg.ring = 0; pg.data = new Float32Array(UNIFORM_BYTES / 4);
    for (let r = 0; r < RR_PER_FRAME; r++) { const b = device.createBuffer({ size: UNIFORM_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); pg.ubufs.push(b); pg.ubinds.push(device.createBindGroup({ layout: this.bgl, entries: [{ binding: 0, resource: { buffer: b } }] })); }
    pg.cur = 0; pg.iter = 0; pg.reset = true; pg.lastStep = -1;
    device.createRenderPipelineAsync({ layout: rrLayout, vertex: { module, entryPoint: 'vs_main' }, fragment: { module, entryPoint: 'rr_gather', targets: [{ format: 'rgba32float' }] }, primitive: { topology: 'triangle-list' } })
      .then(p => { pg.gather = p; t.dirty = true; }).catch(e => this.ctx.setStatus(t, String(e.message || e).slice(0, 120), true));
  },
  freeRR(t) { const pg = t.page; if (pg.tex) { for (const x of pg.tex) x.destroy(); for (const b of pg.ubufs) b.destroy(); pg.tex = null; pg.gather = null; } },
  // up to RR_PER_FRAME Jacobi passes, once per frame however many surfaces (tile, inspector) draw the cell
  stepRR(enc, t) {
    const { device } = this.ctx; const pg = t.page;
    if (!pg.gather || !pg.tex || pg.lastStep === this.frame) return;
    pg.lastStep = this.frame;
    if (pg.reset) { pg.reset = false; pg.iter = 0; }
    else if (pg.iter > RR_ITERS) return;   // pass 0 is the emitter, passes 1..RR_ITERS gather
    const small = Math.min(innerWidth, innerHeight) < 600;
    const n = Math.min(small ? 1 : RR_PER_FRAME, RR_ITERS + 1 - pg.iter);
    for (let i = 0; i < n; i++) {
      fillUniform(pg.data, { w: RR_W, h: RR_H, frame: pg.iter, q: 1, k: t.knobs });
      const r = pg.ring; pg.ring = (r + 1) % RR_PER_FRAME; device.queue.writeBuffer(pg.ubufs[r], 0, pg.data);
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: pg.view[1 - pg.cur], clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }] });
      pass.setPipeline(pg.gather); pass.setBindGroup(0, pg.ubinds[r]); pass.setBindGroup(1, pg.read[pg.cur]); pass.draw(3); pass.end();
      pg.cur = 1 - pg.cur; pg.iter++;
    }
  },

  // a knob that moves the lamp or the sphere changes the visibility, so the gather restarts
  knob(t, i) { if (t.s.name === RR && (i === 1 || i === 2)) { t.page.reset = true; t.dirty = true; } },

  // once per frame, before the engine picks the tiles that draw
  tick() {
    this.spent = 0; this.frame++;
    let again = this.needGlobal; this.needGlobal = false;
    const open = this.ctx.inspected();
    for (const t of this.ctx.tiles) {
      if (t.s.name === RR && t.page.gather && (t.page.reset || t.page.iter <= RR_ITERS)) t.dirty = true;   // keep drawing until the gather settles
      if (t.stale && !open) { t.stale = false; t.dirty = true; }
      if (this.retry.has(t) && this.inflight < MAX_IN_FLIGHT) { this.retry.delete(t); t.dirty = true; }
    }
    return again;
  },

  bind(surf) { if (!surf.page.bind) surf.page.bind = this.ctx.device.createBindGroup({ layout: this.bgl, entries: [{ binding: 0, resource: { buffer: surf.buf } }] }); return surf.page.bind; },

  lowTarget(surf, w, h) {
    let lo = surf.page.lo;
    if (lo && lo.w === w && lo.h === h) return lo;
    const { device, format } = this.ctx;
    if (lo) lo.tex.destroy();
    const tex = device.createTexture({ size: [w, h], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    lo = surf.page.lo = { w, h, tex, view: tex.createView(), bind: device.createBindGroup({ layout: this.blitBgl, entries: [{ binding: 0, resource: tex.createView() }, { binding: 1, resource: this.sampler }] }) };
    return lo;
  },

  draw(enc, t, surf, rect, dpr, dt, now, moving) {
    const { device, G, msurf } = this.ctx; const s = t.s;
    const insp = surf === msurf;
    if (!insp && this.ctx.inspected() === t) { t.stale = true; return; }   // hidden under the modal
    if (this.inflight >= MAX_IN_FLIGHT) { if (insp) this.needGlobal = true; else this.retry.add(t); return; }
    const hot = insp || t.hover || t.focus;
    const cost = s.cost || 1;
    if (!hot && this.spent > 0 && this.spent + cost > DRAW_BUDGET) { this.retry.add(t); return; }
    const q = insp ? 0.5 + 0.5 * this.gov : Q_TILE * this.gov;
    const scale = insp ? Math.min(dpr, INSPECT_DPR) : tileScale(cost) * (0.7 + 0.3 * this.gov);
    const small = s.name === RR && Math.min(innerWidth, innerHeight) < 600;
    const [w, h] = lowSize(rect.width, rect.height, small ? scale * 0.75 : scale);
    const exposure = G.exposure ?? 1;
    const key = [s.name, w, h, q.toFixed(2), exposure.toFixed(3), surf.cache ? surf.cache.width : 0, t.knobs.join(',')].join('|');
    if (s.static && surf.drawn && surf.page.key === key) return;            // static cell: already drawn
    surf.page.key = key; this.spent += cost; this.drew = true;
    const lo = this.lowTarget(surf, w, h);
    if (s.name === RR) this.stepRR(enc, t);
    fillUniform(surf.data, { w, h, time: t.phase, pixelScale: scale, exposure, frame: s.static ? 0 : this.frame, q, k: t.knobs });
    device.queue.writeBuffer(surf.buf, 0, surf.data);
    const clear = { r: 0, g: 0, b: 0, a: 1 };
    const p1 = enc.beginRenderPass({ colorAttachments: [{ view: lo.view, clearValue: clear, loadOp: 'clear', storeOp: 'store' }] });
    p1.setPipeline(t.pipeline); p1.setBindGroup(0, this.bind(surf)); if (s.name === RR) p1.setBindGroup(1, t.page.read[t.page.cur]); p1.draw(3); p1.end();
    const p2 = enc.beginRenderPass({ colorAttachments: [{ view: surf.ctx.getCurrentTexture().createView(), clearValue: clear, loadOp: 'clear', storeOp: 'store' }] });
    p2.setPipeline(this.blit); p2.setBindGroup(0, lo.bind); p2.draw(3); p2.end();
  },

  // the inspector shows each knob in real units (the engine shows the 0..1 slider value)
  inspect(t) {
    const ks = t.s.knobSpec || [];
    document.querySelectorAll('#m-knobs .knob').forEach((w, i) => {
      const k = ks[i]; if (!k) return;
      const out = w.querySelector('output'), inp = w.querySelector('input');
      const dp = k.max - k.min >= 20 ? 0 : k.max - k.min >= 2 ? 1 : 2;
      const show = () => { out.textContent = (k.min + (k.max - k.min) * (+inp.value)).toFixed(dp); };
      inp.addEventListener('input', show); show();
    });
  },
};
