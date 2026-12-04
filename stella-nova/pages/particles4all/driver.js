// ============================================================================
//  PARTICLES4ALL  ·  driver.js - our own frame driver around the vendored solver
// ----------------------------------------------------------------------------
//  The solver, the renderers and the scene builder are Ryo Matsuoka's
//  Particles4All (matsuoka-601/Particles4All @ 58d6fa6d, MIT, byte copy in
//  vendor/). vendor/src/main.js is a whole page and cannot be torn down, so
//  this file does what it does (device request, preset .ini, pour hose,
//  push impulse, solid grab, frame loop) as a module with start() / stop().
//  Pour logic, grab maths and the ray pick are ported from vendor/src/main.js
//  (MIT); the frame order is the same. This file adds no WGSL.
//
//  start({ canvas, gpu, base, deps, win, fetchFn, preset, phone }) -> handle
//    canvas   the <canvas>; gpu = navigator.gpu (or a mock); base = URL of vendor/
//    deps     { Sim, Renderer, Camera, SurfaceMesh, Solids, RayMarch, FluidSSFR,
//               GpuTimer, Environment, PRESETS, defaultParams, iniToQuery,
//               screenRay, halfExtent }  (tests inject mocks; the page passes
//               the vendor modules)
//  handle.ui, handle.sim, handle.cam   live state
//  handle.setPreset(name) setParticles(n) setGravity(g) setIterations(n)
//  handle.setSolids(kind) pour(on) reset() setPaused(b) setMode(m) stop()
//  handle.onStatus(fn)   fn(text) every 0.25 s
//  stop() cancels the rAF, removes every listener, destroys the device.
//
//  grep -n targets: export async function start  function frame  function stop
//                   function pourStep  function applySettings
// ============================================================================

export const SOLIDS = {
  none: [], preset: null, sphere: ['sphere:0.5'], torus: ['torus:0.8'],
  box: ['box:1.4'], trio: ['sphere:0.5', 'torus:0.8', 'box:1.4'],
};

const POUR_SLACK = 1.25;
export function pourLatticeAcross(width, spacing) {
  return Math.max(1, Math.round(width / Math.max(spacing, 1e-4)));
}
export function pourRatePerSecond(ui, spacing) {
  const k = pourLatticeAcross(ui.pourWidth, spacing);
  return Math.floor(k * k * ui.pourSpeed / Math.max(spacing * POUR_SLACK, 1e-4));
}

function bodyHalfExtent(halfExtent, b) {
  const h = halfExtent(b);
  if (b.shape === 'sphere') return [h[0], h[0], h[0]];
  if (b.shape === 'torus') return [h[0] + h[1], h[1], h[0] + h[1]];
  return h;
}
export function dragTarget(halfExtent, want, b, pose, box) {
  const h = bodyHalfExtent(halfExtent, b), R = pose.rot, out = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const ext = Math.abs(R[i]) * h[0] + Math.abs(R[3 + i]) * h[1] + Math.abs(R[6 + i]) * h[2];
    out[i] = Math.min(Math.max(want[i], ext), box[i] - ext);
  }
  return out;
}
export function pickBody(halfExtent, sim, ro, rd) {
  let best = -1, bestT = 1e30;
  const bodies = sim.bodies || [];
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i], R = sim.bodyPose[i].rot, c = sim.bodyPose[i].centre;
    const w = [ro[0] - c[0], ro[1] - c[1], ro[2] - c[2]];
    const o = [R[0] * w[0] + R[1] * w[1] + R[2] * w[2], R[3] * w[0] + R[4] * w[1] + R[5] * w[2],
               R[6] * w[0] + R[7] * w[1] + R[8] * w[2]];
    const d = [R[0] * rd[0] + R[1] * rd[1] + R[2] * rd[2], R[3] * rd[0] + R[4] * rd[1] + R[5] * rd[2],
               R[6] * rd[0] + R[7] * rd[1] + R[8] * rd[2]];
    const he = halfExtent(b);
    let t = -1;
    if (b.shape === 'box') {
      let t0 = -1e30, t1 = 1e30, miss = false;
      for (let a = 0; a < 3; a++) {
        if (Math.abs(d[a]) < 1e-9) { if (o[a] < -he[a] || o[a] > he[a]) { miss = true; break; } continue; }
        let ta = (-he[a] - o[a]) / d[a], tb = (he[a] - o[a]) / d[a];
        if (ta > tb) { const s = ta; ta = tb; tb = s; }
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      }
      if (!miss && t1 > Math.max(t0, 0)) t = t0 > 0 ? t0 : t1;
    } else {
      const rad = b.shape === 'sphere' ? he[0] : he[0] + he[1];
      const bq = o[0] * d[0] + o[1] * d[1] + o[2] * d[2];
      const disc = bq * bq - (o[0] * o[0] + o[1] * o[1] + o[2] * o[2] - rad * rad);
      if (disc > 0) { const sq = Math.sqrt(disc), ta = -bq - sq, tb = -bq + sq; if (tb > 0) t = ta > 0 ? ta : tb; }
    }
    if (t > 0 && t < bestT) { bestT = t; best = i + 1; }
  }
  return best > 0 ? { body: best, t: bestT, hit: [ro[0] + rd[0] * bestT, ro[1] + rd[1] * bestT, ro[2] + rd[2] * bestT] }
                  : { body: -1, t: 0, hit: [0, 0, 0] };
}

// the settings .ini -> query keys; the fields they set (defaults captured once)
const NUM = {
  radius: 'radius', speedmax: 'speedMax', timescale: 'timeScale', fradius: 'forceRadius',
  fstrength: 'forceStrength', flimit: 'forceLimit', grabstrength: 'grabStrength',
  pourspeed: 'pourSpeed', pourwidth: 'pourWidth', pourheight: 'pourHeight', pourtilt: 'pourTilt',
  meshres: 'meshRes', meshiso: 'meshIso', fieldsmooth: 'fieldSmooth', normalsmooth: 'normalSmooth',
  raysurface: 'raySurface',
};
const RAY = { ior: 'ior', absorption: 'absorption', thicksteps: 'thicknessSteps',
  groundrefl: 'groundReflection', roughness: 'roughness', sunint: 'sunIntensity',
  sunelev: 'sunElevation', sunazim: 'sunAzimuth', exposure: 'exposure' };
const SSFR = { ssfrradius: 'splatRadius', ssfrscale: 'renderScale', ssfrfilter: 'filter',
  ssfriters: 'filterIterations', ssfrsigma: 'filterSigma', ssfrdelta: 'narrowDelta',
  ssfrmu: 'narrowMu', ssfrthickr: 'thicknessRadius', ssfrthick: 'thicknessScale',
  ssfrthickblur: 'thicknessFilterSize', ssfrdepthcull: 'depthCullFraction', ssfrrange: 'bilateralRange' };
const MESH = { anisoratio: 'anisoRatio', anisoradius: 'anisoRadiusScale', anisolambda: 'anisoLambda',
  anisonbrs: 'anisoMinNeighbours', anisoks: 'anisoKs', anisostretch: 'anisoStretch', anisolonely: 'anisoLonely' };
const PARAMS = { substeps: 'substeps', iters: 'iterations', omega: 'omega', xsph: 'xsphC',
  scorr: 'sCorrK', spacing: 'spacing', gravity: 'gravity', tension: 'surfaceTensionK',
  cfm: 'cfmEpsilonRel', scorrdq: 'sCorrDq', bodysize: 'bodySize' };

export async function start(o) {
  const { canvas, gpu, base, deps: D } = o;
  const win = o.win || window;
  const fetchFn = o.fetchFn || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const phone = !!o.phone;
  const listeners = [];
  const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); listeners.push([t, ev, fn, opt]); };
  let stopped = false, raf = 0, device = null;
  const statusFns = new Set();

  const adapter = (await gpu.requestAdapter({ powerPreference: 'high-performance' })) ||
                  (await gpu.requestAdapter());
  if (!adapter) throw new Error('WebGPU is present but the browser gave no adapter.');
  const L = adapter.limits || {};
  const lim = (k, want) => (L[k] ? Math.min(want, L[k]) : want);
  device = await adapter.requestDevice({
    requiredLimits: {
      maxStorageBuffersPerShaderStage: lim('maxStorageBuffersPerShaderStage', 16),
      maxStorageBufferBindingSize: lim('maxStorageBufferBindingSize', 1 << 30),
      maxBufferSize: lim('maxBufferSize', 1 << 30),
      maxComputeInvocationsPerWorkgroup: lim('maxComputeInvocationsPerWorkgroup', 256),
    },
  });
  let lastError = '';
  device.addEventListener?.('uncapturederror', e => {
    lastError = String(e.error?.message || e.error);
    console.error('WebGPU error:', lastError);
  });
  const ctx = canvas.getContext('webgpu');
  const format = gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format, alphaMode: 'opaque' });

  const sim = new D.Sim(device);
  const renderer = new D.Renderer(device, ctx, format);
  const mesh = new D.SurfaceMesh(device, format);
  const solids = new D.Solids(device, format);
  const ray = new D.RayMarch(device, format);
  const ssfr = new D.FluidSSFR(device, format);
  const env = new D.Environment(device);
  ray.env = env; ssfr.env = env;
  const cam = new D.Camera();
  const simTimer = new D.GpuTimer(device, 512, 'simTimer');
  const renderTimer = new D.GpuTimer(device, 48, 'renderTimer');
  sim.timer = simTimer; renderer.timer = renderTimer; mesh.timer = renderTimer;
  solids.timer = renderTimer; ray.timer = renderTimer; ssfr.timer = renderTimer;

  // defaults of every tunable, so a preset change starts clean
  const snap = (obj, map) => Object.fromEntries(Object.values(map).map(f => [f, obj[f]]));
  const DEF = { ray: snap(ray, RAY), ssfr: snap(ssfr, SSFR), mesh: snap(mesh, MESH),
    env: { intensity: env.intensity, floorPlane: env.floorPlane }, transmit: ray.transmit && ray.transmit.slice() };

  const ui = {
    preset: 'small', params: null, paused: false, bodies: true, solids: 'preset',
    presetBodies: [], force: true, mode: 'orbit', grab: false,
    pouring: false, pourLeft: 0, pourBudget: 0, pourExtruded: 0, pourNextLayer: 0,
    boxBaseX: 1, dragging: false, display: 3,
  };
  let seed = 22222;
  const jitter = step => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return ((seed >>> 8 & 0xffff) / 65535 - 0.5) * 0.002 * step; };

  async function readIni(name) {
    const P = D.PRESETS[name];
    if (!P) return new URLSearchParams();
    if (!P.ini) return new URLSearchParams();           // inline preset (extreme)
    const url = new URL(P.ini, base).href;               // fetched from vendor/, not the page URL
    const r = await fetchFn(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const { query } = D.iniToQuery(await r.text());
    const q = new URLSearchParams(query);
    if (q.get('cubemap')) q.set('cubemap', new URL(q.get('cubemap'), base).href);   // env/<file>
    return q;
  }

  function applySettings(q, name) {
    const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d);
    ui.preset = name;
    ui.params = D.defaultParams(name);
    Object.assign(ui, { radius: num('radius', 0.5), speedMax: num('speedmax', 3), timeScale: num('timescale', 1),
      forceRadius: num('fradius', 0.12), forceStrength: num('fstrength', 30), forceLimit: num('flimit', 4),
      grabStrength: num('grabstrength', 10), pourSpeed: num('pourspeed', 3), pourWidth: num('pourwidth', 0.24),
      pourHeight: num('pourheight', 0.85), pourTilt: num('pourtilt', 0), meshRes: num('meshres', 128),
      meshIso: num('meshiso', 0.4), fieldSmooth: num('fieldsmooth', 0), normalSmooth: num('normalsmooth', 2),
      raySurface: num('raysurface', 1) });
    ui.display = q.has('view') ? ({ mesh: 1, ray: 2, ssfr: 3 }[q.get('view')] || 0) : 3;
    Object.assign(ray, DEF.ray); Object.assign(ssfr, DEF.ssfr); Object.assign(mesh, DEF.mesh);
    if (DEF.transmit) { ray.transmit = DEF.transmit.slice(); ssfr.transmit = DEF.transmit.slice(); }
    for (const [k, f] of Object.entries(RAY)) ray[f] = num(k, ray[f]);
    for (const [k, f] of Object.entries(SSFR)) ssfr[f] = num(k, ssfr[f]);
    for (const [k, f] of Object.entries(MESH)) mesh[f] = num(k, mesh[f]);
    if (!q.has('ssfrscale') && phone) ssfr.renderScale = 0.6;
    mesh.normalSmoothPasses = ui.normalSmooth;
    ssfr.cleanupPass = q.get('ssfrcleanup') !== '0';
    const vec = (k, n) => { const v = q.get(k); if (!v) return null; const a = v.split(/[ ,]+/).map(Number);
      return a.length >= n && a.every(Number.isFinite) ? a : null; };
    const t = vec('transmit', 3); if (t) { ray.transmit = t.slice(0, 3); ssfr.transmit = t.slice(0, 3); }
    for (const [k, f] of Object.entries(PARAMS)) ui.params[f] = num(k, ui.params[f]);
    ui.params.targetParticleCount = num('particles', ui.params.targetParticleCount);
    if (phone) ui.params.targetParticleCount = Math.min(ui.params.targetParticleCount, 60000);
    if (q.get('body')) ui.params.bodies = q.get('body').split(',');
    if (q.get('bodies') === '0') ui.params.bodies = [];
    const b = vec('box', 3); if (b) ui.params.box = b.slice(0, 3);
    ui.boxBaseX = ui.params.box[0];
    ui.presetBodies = ui.params.bodies.slice();
    ui.solids = ui.presetBodies.length ? 'preset' : 'none';
    env.intensity = num('cubemapintensity', DEF.env.intensity);
    env.yaw = num('cubemapyaw', 0) * Math.PI / 180;
    env.floorPlane = DEF.env.floorPlane; ray.floorPlane = env.floorPlane; ssfr.floorPlane = env.floorPlane;
    if (q.has('floorplane')) { const f = q.get('floorplane') !== '0'; env.floorPlane = f; ray.floorPlane = f; ssfr.floorPlane = f; env.floorPlaneExplicit = true; }
  }

  function applyScene() {
    sim.reset(ui.params);
    renderer.bindSim(sim);
    renderer.setBox(ui.params.box);
    solids.build(sim);
    ui.pourBudget = sim.pourBudget; ui.pourLeft = sim.pourBudget;
    ui.pourExtruded = 0; ui.pourNextLayer = 0; ui.pouring = false;
    dragBody = -1;
  }

  let presetSeq = 0;
  async function setPreset(name) {
    const mine = ++presetSeq;
    let note = '';
    let q = new URLSearchParams();
    try { q = await readIni(name); } catch (e) { note = `preset ${name}: ${e.message}; its own tuning is not applied`; }
    if (stopped || mine !== presetSeq) return;
    applySettings(q, name);
    const cm = q.get('cubemap');
    if (cm && env.src !== cm) {
      try { await env.load(cm); env.src = cm; if (!env.floorPlaneExplicit) { env.floorPlane = false; ray.floorPlane = false; ssfr.floorPlane = false; } }
      catch (e) { env.clear?.(); note = `environment: ${e.message || e}`; }
      if (stopped || mine !== presetSeq) return;
    }
    applyScene();
    cam.frame(ui.params.box);
    resize(true);
    handle.note = note;
  }

  function resize(force) {
    const dpr = Math.min(win.devicePixelRatio || 1, phone ? 1.5 : 2);
    const w = Math.max(1, Math.floor((canvas.clientWidth || canvas.width) * dpr));
    const h = Math.max(1, Math.floor((canvas.clientHeight || canvas.height) * dpr));
    if (force || canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; renderer.resize(w, h); }
  }

  // ---- pour hose (ported from vendor/src/main.js pourStep) -------------------
  function pourStep(simDt) {
    if (!ui.pouring || ui.pourLeft <= 0 || simDt <= 0) return 0;
    const p = sim.params, d = p.spacing, box = p.box, layerStep = d * POUR_SLACK;
    ui.pourExtruded += ui.pourSpeed * simDt;
    let layers = 0;
    for (let m = ui.pourNextLayer; m * layerStep <= ui.pourExtruded; ++m) ++layers;
    if (layers <= 0) return 0;
    layers = Math.min(layers, 32);
    const k = pourLatticeAcross(ui.pourWidth, d), span = (k - 1) * d;
    const nozzle = [sim.h + d, ui.pourHeight * box[1], 0.5 * box[2]];
    const tilt = ui.pourTilt * Math.PI / 180;
    const jet = [ui.pourSpeed * Math.cos(tilt), -ui.pourSpeed * Math.sin(tilt), 0];
    const pos = [], vel = [], g = p.gravity;
    for (let l = 0; l < layers && pos.length / 3 < ui.pourLeft; ++l) {
      const m = ui.pourNextLayer + l;
      const t = (ui.pourExtruded - m * layerStep) / Math.max(ui.pourSpeed, 1e-6);
      const cx = nozzle[0] + jet[0] * t, cy = nozzle[1] + jet[1] * t - 0.5 * g * t * t, vy = jet[1] - g * t;
      if (cx >= box[0] - d || cy <= d) break;
      for (let iy = 0; iy < k && pos.length / 3 < ui.pourLeft; ++iy)
        for (let iz = 0; iz < k && pos.length / 3 < ui.pourLeft; ++iz) {
          const y = cy - 0.5 * span + iy * d + jitter(d);
          if (y <= d || y >= box[1] - d) continue;
          pos.push(cx + jitter(d), y, nozzle[2] - 0.5 * span + iz * d + jitter(d));
          vel.push(jet[0], vy, 0);
        }
    }
    ui.pourNextLayer += layers;
    if (!pos.length) return 0;
    const added = sim.appendFluid(pos, vel);
    ui.pourLeft = Math.max(0, ui.pourLeft - added);
    if (ui.pourLeft === 0) ui.pouring = false;
    return added;
  }

  // ---- pointer: orbit / push / grab; pinch zoom -----------------------------
  const pts = new Map();
  let lastX = 0, lastY = 0, pinch = 0, pendingImpulse = [0, 0, 0];
  let forceOrigin = [0, 0, 0], forceDir = [0, 0, -1], forcePending = false;
  let dragBody = -1, dragDistance = 0, dragOffset = [0, 0, 0], rotating = false, pushing = false, panning = false;
  const rayAt = (cx, cy) => { const r = canvas.getBoundingClientRect();
    const a = Math.max(1, r.width) / Math.max(1, r.height);
    return D.screenRay(cam, (cx - r.left) / Math.max(1, r.width), (cy - r.top) / Math.max(1, r.height), a); };
  const pushFrom = (ox, oy, nx, ny) => {
    const a = rayAt(ox, oy), b = rayAt(nx, ny);
    forceOrigin = b.origin; forceDir = b.dir;
    for (let k = 0; k < 3; k++) pendingImpulse[k] += ui.forceStrength * (b.dir[k] - a.dir[k]);
    forcePending = true;
  };
  on(canvas, 'contextmenu', e => e.preventDefault());
  on(canvas, 'pointerdown', e => {
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    try { canvas.setPointerCapture?.(e.pointerId); } catch {}
    lastX = e.clientX; lastY = e.clientY;
    if (pts.size >= 2) { rotating = pushing = false; if (dragBody > 0) { dragBody = -1; sim.releaseBody(); }
      const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); return; }
    if (e.button === 2 || e.button === 1) { panning = true; return; }
    if (ui.mode === 'grab') {
      const r = rayAt(e.clientX, e.clientY), p = pickBody(D.halfExtent, sim, r.origin, r.dir);
      if (p.body > 0) { dragBody = p.body; dragDistance = p.t;
        const c = sim.bodyPose[p.body - 1].centre; dragOffset = [p.hit[0] - c[0], p.hit[1] - c[1], p.hit[2] - c[2]]; return; }
    }
    if (ui.mode === 'push') pushing = true; else rotating = true;
  });
  on(canvas, 'pointerup', e => {
    pts.delete(e.pointerId);
    try { canvas.releasePointerCapture?.(e.pointerId); } catch {}
    if (dragBody > 0) { dragBody = -1; sim.releaseBody(); }
    if (pts.size === 0) rotating = pushing = panning = false;
  });
  on(canvas, 'pointercancel', e => { pts.delete(e.pointerId); if (dragBody > 0) { dragBody = -1; sim.releaseBody(); } if (!pts.size) rotating = pushing = panning = false; });
  on(canvas, 'pointermove', e => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size >= 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch > 0 && d > 0) cam.zoom(pinch / d);
      pinch = d; return;
    }
    const dx = e.clientX - lastX, dy = e.clientY - lastY, ox = lastX, oy = lastY;
    lastX = e.clientX; lastY = e.clientY;
    if (rotating) cam.orbit(-dx * 0.008, dy * 0.008);
    if (panning) cam.pan(dx * 0.0012, dy * 0.0012);
    if ((dx || dy) && ui.force && dragBody < 0 && !rotating && !panning &&
        (pushing || (e.pointerType === 'mouse' && pts.size === 0))) pushFrom(ox, oy, e.clientX, e.clientY);
  });
  on(canvas, 'wheel', e => { e.preventDefault(); cam.zoom(e.deltaY > 0 ? 1.1 : 0.9); }, { passive: false });

  function holdFrame() {
    if (dragBody < 1 || ui.paused || dragBody > sim.bodies.length) return;
    const r = rayAt(lastX, lastY);
    const want = [0, 1, 2].map(i => r.origin[i] + r.dir[i] * dragDistance - dragOffset[i]);
    const target = dragTarget(D.halfExtent, want, sim.bodies[dragBody - 1], sim.bodyPose[dragBody - 1], ui.params.box);
    sim.holdBody(dragBody, target, ui.grabStrength, Math.max(ui.forceLimit, 0.1));
  }

  // ---- frame loop -----------------------------------------------------------
  let last = (win.performance || performance).now(), fpsAcc = 0, fpsN = 0, shown = 0, statusAcc = 0, frames = 0;
  function frame(now) {
    if (stopped) return;
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.05)); last = now;
    fpsAcc += dt; fpsN++; statusAcc += dt;
    if (fpsAcc > 0.25) { shown = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
    if (sim.params) {
      resize(false);
      for (const k of ['ior', 'absorption', 'transmit', 'roughness', 'sunIntensity', 'sunElevation', 'sunAzimuth', 'exposure', 'groundReflection']) ssfr[k] = ray[k];
      { const R = mesh.anisoRadiusScale * sim.h, full = 4.18879 * Math.pow(R / Math.max(ui.params.spacing, 1e-6), 3);
        ssfr.depthCullNeighbours = ssfr.depthCullFraction > 0 ? Math.floor(ssfr.depthCullFraction * full) : 0; }
      if (forcePending) { sim.applyRayImpulse(forceOrigin, forceDir, pendingImpulse, ui.forceRadius, ui.forceLimit);
        pendingImpulse = [0, 0, 0]; forcePending = false; }
      holdFrame();
      if (!ui.paused) {
        if (ui.pouring && ui.pourLeft > 0) {
          const sub = 1 / 60 / Math.max(1, ui.params.substeps);
          let want = dt * ui.timeScale;
          for (let guard = 0; want > 1e-6 && guard < 64; ++guard) {
            const slice = Math.min(want, sub);
            sim.step(slice); pourStep(sim.lastAdvanced || 0); want -= slice;
          }
        } else sim.step(dt * ui.timeScale);
      }
      renderer.draw(sim, cam, { radius: ui.radius * ui.params.spacing, speedMax: ui.speedMax, display: ui.display,
        mesh, solids, ray, ssfr, raySurface: ui.raySurface, meshRes: ui.meshRes, meshIso: ui.meshIso, fieldSmooth: ui.fieldSmooth });
      frames++;
      if (statusAcc > 0.25) { statusAcc = 0; const s = sim.stats || {};
        const text = `${shown.toFixed(0)} fps · ${sim.n.toLocaleString()} particles ` +
          `(${sim.scene.nFluid.toLocaleString()} water + ${sim.scene.nBody.toLocaleString()} solid)` +
          (ui.pouring ? ` · pouring ${ui.pourLeft.toLocaleString()} left` : '') +
          (lastError ? ` · GPU error: ${lastError}` : '');
        handle.status = text; handle.fps = shown; handle.maxSpeed = s.maxSpeed || 0;
        for (const f of statusFns) f(text); }
    }
    raf = win.requestAnimationFrame(frame);
  }

  const handle = {
    ui, sim, cam, renderer, device, ssfr, note: '', status: '', fps: 0, maxSpeed: 0,
    get frames() { return frames; },
    get stopped() { return stopped; },
    onStatus(fn) { statusFns.add(fn); return () => statusFns.delete(fn); },
    setPreset,
    setParticles(n) { ui.params.targetParticleCount = Math.max(1000, Math.round(n)); applyScene(); },
    setGravity(g) { ui.params.gravity = g; },
    setIterations(n) { ui.params.iterations = Math.max(1, Math.round(n)); },
    setSubsteps(n) { ui.params.substeps = Math.max(1, Math.round(n)); },
    setSolids(kind) {
      ui.solids = kind in SOLIDS ? kind : 'preset';
      ui.bodies = ui.solids !== 'none';
      ui.params.bodies = ui.solids === 'preset' ? ui.presetBodies.slice() : (SOLIDS[ui.solids] || []).slice();
      applyScene();
    },
    pour(onOff) { ui.pouring = (onOff === undefined ? !ui.pouring : !!onOff) && ui.pourLeft > 0; return ui.pouring; },
    reset() { applyScene(); },
    setPaused(b) { ui.paused = !!b; },
    setMode(m) { ui.mode = m; ui.force = true; },
    stop,
  };

  function stop() {
    if (stopped) return;
    stopped = true;
    if (raf) { try { win.cancelAnimationFrame(raf); } catch {} raf = 0; }
    for (const [t, ev, fn, opt] of listeners) { try { t.removeEventListener(ev, fn, opt); } catch {} }
    listeners.length = 0;
    statusFns.clear();
    try { ctx.unconfigure?.(); } catch {}
    try { device.destroy(); } catch {}
  }

  await setPreset(o.preset || 'small');
  if (!stopped) raf = win.requestAnimationFrame(frame);
  return handle;
}
