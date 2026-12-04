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
//  pagehide -> device.destroy() is done by the engine.
// ============================================================================
import { UNIFORM_BYTES, fillUniform, BLIT_WGSL, Q_TILE, INSPECT_DPR, MAX_IN_FLIGHT, DRAW_BUDGET, tileScale, lowSize } from './core.js';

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
    // pipelines compile three at a time so a load does not flood the main thread
    const compile = async () => {
      for (let i = 0; i < tiles.length; i += 3) {
        await Promise.all(tiles.slice(i, i + 3).map(t => device.createRenderPipelineAsync({ layout, vertex: { module, entryPoint: 'vs_main' }, fragment: { module, entryPoint: 'fs_' + t.s.name, targets: [{ format }] }, primitive: { topology: 'triangle-list' } })
          .then(p => { t.pipeline = p; t.dirty = true; }).catch(e => ctx.setStatus(t, String(e.message || e).slice(0, 120), true))));
      }
    };
    compile();
    window.__studies = this; // debug: inflight, gov, gpuMs
  },

  // once per frame, before the engine picks the tiles that draw
  tick() {
    this.spent = 0; this.frame++;
    let again = this.needGlobal; this.needGlobal = false;
    const open = this.ctx.inspected();
    for (const t of this.ctx.tiles) {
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
    const [w, h] = lowSize(rect.width, rect.height, scale);
    const exposure = G.exposure ?? 1;
    const key = [s.name, w, h, q.toFixed(2), exposure.toFixed(3), surf.cache ? surf.cache.width : 0, t.knobs.join(',')].join('|');
    if (s.static && surf.drawn && surf.page.key === key) return;            // static cell: already drawn
    surf.page.key = key; this.spent += cost; this.drew = true;
    const lo = this.lowTarget(surf, w, h);
    fillUniform(surf.data, { w, h, time: t.phase, pixelScale: scale, exposure, frame: s.static ? 0 : this.frame, q, k: t.knobs });
    device.queue.writeBuffer(surf.buf, 0, surf.data);
    const clear = { r: 0, g: 0, b: 0, a: 1 };
    const p1 = enc.beginRenderPass({ colorAttachments: [{ view: lo.view, clearValue: clear, loadOp: 'clear', storeOp: 'store' }] });
    p1.setPipeline(t.pipeline); p1.setBindGroup(0, this.bind(surf)); p1.draw(3); p1.end();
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
