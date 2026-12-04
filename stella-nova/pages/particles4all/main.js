// ============================================================================
//  PARTICLES4ALL  ·  main.js - page UI, boot and teardown
// ----------------------------------------------------------------------------
//  Solver by Ryo Matsuoka (matsuoka-601/Particles4All, MIT), vendor/ at
//  58d6fa6d. Frame loop and GPU lifetime: driver.js. Hook: saver.js.
//
//  Exports: boot() -> handle | null, teardown(), state()
//  Without navigator.gpu, boot() shows #nogpu and throws nothing; the vendor
//  modules are not even imported. Teardown (also on pagehide) stops the rAF,
//  removes every page listener, and destroys the GPU device (driver.stop).
//
//  grep -n targets: export async function boot  export function teardown
// ============================================================================
import { install } from './saver.js';

const $ = id => document.getElementById(id);
let handle = null;
let booted = null;
const listeners = [];
const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); listeners.push([t, ev, fn, opt]); };

export const state = () => ({ handle, listeners: listeners.length });

function showNoGpu(msg) {
  if ($('loading')) $('loading').hidden = true;
  const box = $('nogpu');
  if (!box) return;
  if (msg) $('nogpu-msg').textContent = msg;
  box.hidden = false;
}

export function teardown() {
  if (window.snSaver && window.snSaver.exit) { try { window.snSaver.exit(); } catch {} }
  if (handle) { try { handle.stop(); } catch {} handle = null; }
  for (const [t, ev, fn, opt] of listeners) { try { t.removeEventListener(ev, fn, opt); } catch {} }
  listeners.length = 0;
}

// slider max for the particle count: 300k (100k on coarse pointers), or the real count if larger
export function particleMax(count, phone) {
  return phone ? Math.max(100000, count) : Math.max(300000, count);
}

export function wire(h, phone) {
  const out = (id, txt) => { const o = $('o-' + id); if (o) o.textContent = txt; };
  const slider = (id, key, get, set, fmt, evt = 'input') => {
    const el = $('s-' + id); if (!el) return;
    const sync = () => {
      const v = get();
      if (id === 'particles') el.max = String(particleMax(v, phone));   // never clamp the real count
      el.value = String(v); out(key, fmt(v));
    };
    sync();
    on(el, 'input', () => out(key, fmt(Number(el.value))));
    on(el, evt, () => { set(Number(el.value)); out(key, fmt(Number(el.value))); });
    return sync;
  };
  const sync = [];
  sync.push(slider('particles', 'particles', () => h.ui.params.targetParticleCount, v => h.setParticles(v), v => v.toLocaleString(), 'change'));
  sync.push(slider('gravity', 'gravity', () => h.ui.params.gravity, v => h.setGravity(v), v => v.toFixed(2)));
  sync.push(slider('iters', 'iters', () => h.ui.params.iterations, v => h.setIterations(v), v => v));
  sync.push(slider('substeps', 'substeps', () => h.ui.params.substeps, v => h.setSubsteps(v), v => v));
  sync.push(slider('quality', 'quality', () => h.ssfr.renderScale, v => { h.ssfr.renderScale = v; }, v => v.toFixed(2) + ' x'));
  sync.push(slider('pourspeed', 'pourspeed', () => h.ui.pourSpeed, v => { h.ui.pourSpeed = v; }, v => v.toFixed(1) + ' m/s'));
  const syncAll = () => { for (const s of sync) s && s(); $('s-solids').value = h.ui.solids; };

  const pourBtn = $('b-pour'), pauseBtn = $('b-pause');
  const syncBtns = () => {
    pourBtn.textContent = h.ui.pouring ? 'Stop pouring' : 'Pour water';
    pourBtn.classList.toggle('on', h.ui.pouring);
    pourBtn.disabled = h.ui.pourLeft <= 0 && !h.ui.pouring;
    pauseBtn.textContent = h.ui.paused ? 'Resume' : 'Pause';
  };
  on(pourBtn, 'click', () => { h.pour(); syncBtns(); });
  on(pauseBtn, 'click', () => { h.setPaused(!h.ui.paused); syncBtns(); });
  on($('b-reset'), 'click', () => { h.reset(); syncBtns(); });
  const modeNames = { push: 'Push', grab: 'Carry', orbit: 'Orbit' };
  const setMode = m => { h.setMode(m); $('b-mode').textContent = modeNames[m]; $('s-mode').value = m; };
  on($('b-mode'), 'click', () => setMode({ push: 'grab', grab: 'orbit', orbit: 'push' }[h.ui.mode]));
  on($('s-mode'), 'change', () => setMode($('s-mode').value));
  setMode(phone ? 'push' : 'orbit');
  on($('s-solids'), 'change', () => { h.setSolids($('s-solids').value); syncBtns(); });
  on($('b-more'), 'click', () => {
    const open = $('panel').hidden;
    $('panel').hidden = !open;
    $('b-more').setAttribute('aria-expanded', String(open));
  });
  for (const b of document.querySelectorAll('[data-preset]'))
    on(b, 'click', async () => {
      for (const o of document.querySelectorAll('[data-preset]')) o.classList.toggle('on', o === b);
      await h.setPreset(b.dataset.preset);
      if (phone) h.ui.params.targetParticleCount = Math.min(h.ui.params.targetParticleCount, 100000);
      syncAll(); syncBtns();
    });
  on(window, 'keydown', e => {
    if (e.code === 'Space' && !/^(INPUT|SELECT)$/.test(e.target.tagName)) { pauseBtn.click(); e.preventDefault(); }
  });
  h.onStatus(t => { $('status').textContent = t + (h.note ? ' · ' + h.note : ''); syncBtns(); });
  syncAll(); syncBtns();
}

export async function boot() {
  if (booted) return booted;
  booted = (async () => {
    on(window, 'pagehide', teardown);
    if (!navigator.gpu) { showNoGpu(); return null; }
    let h = null;
    try {
      const [sim, render, scene, mesh, solids, ray, ssfr, timer, env, ini, drv] = await Promise.all([
        import('./vendor/src/sim.js'), import('./vendor/src/render.js'), import('./vendor/src/scene.js'),
        import('./vendor/src/mesh.js'), import('./vendor/src/solids.js'), import('./vendor/src/ray.js'),
        import('./vendor/src/ssfr.js'), import('./vendor/src/gputimer.js'), import('./vendor/src/env.js'),
        import('./vendor/src/settingsini.js'), import('./driver.js')]);
      const phone = !!(window.matchMedia && window.matchMedia('(pointer:coarse)').matches);
      const q = new URLSearchParams(location.search);
      const want = q.get('preset');
      h = await drv.start({
        canvas: $('view'), gpu: navigator.gpu, base: new URL('./vendor/', import.meta.url), phone,
        preset: scene.PRESETS[want] ? want : 'small',
        deps: { Sim: sim.Sim, Renderer: render.Renderer, Camera: render.Camera, screenRay: render.screenRay,
          SurfaceMesh: mesh.SurfaceMesh, Solids: solids.Solids, halfExtent: solids.halfExtent,
          RayMarch: ray.RayMarch, FluidSSFR: ssfr.FluidSSFR, GpuTimer: timer.GpuTimer, Environment: env.Environment,
          PRESETS: scene.PRESETS, defaultParams: scene.defaultParams, iniToQuery: ini.iniToQuery },
      });
    } catch (e) {
      console.error(e);
      showNoGpu('WebGPU did not start: ' + (e && e.message ? e.message : e));
      return null;
    }
    handle = h;
    window.p4 = { handle: h, teardown };
    wire(h, !!(window.matchMedia && window.matchMedia('(pointer:coarse)').matches));
    $('loading').classList.add('gone');
    return h;
  })();
  return booted;
}

install(() => handle);
if (!window.__p4NoAutoBoot) boot();
