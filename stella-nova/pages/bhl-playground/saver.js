// ============================================================================
//  BERKELEY HUMANOID LITE PLAYGROUND  ·  saver.js — the screensaver hook
// ----------------------------------------------------------------------------
//  Sets window.snSaver = { enter(opts), exit() } (lib/screensaver.js has the
//  protocol). index.html loads this file as a module. The robot walks a
//  seeded route: forward, arcs, turns, sidesteps, now and then a push. The
//  route, the camera and the push times come from drive.js makePlan(seed), so
//  one seed gives one film. A cut comes every 5 to 12 s, or at once when the
//  robot falls.
//
//  enter({ calm, seed, label }) -> { canvas, warmupMs }
//      Hides the page, puts a full-frame canvas in the document, loads
//      MuJoCo, and runs shots. Camera calm and wide, framed for 9:16 and for
//      fill (frameDist by aspect), and moved into the clear band between the
//      text of the label plate (plateBand, bandFrame).
//  exit()  stops the loop, frees the sim and the renderer, removes the canvas.
//
//  The director has no DOM: tests.mjs runs startSaver in node with the real
//  sim and a stand-in view.
//
//  GREP MAP
//    export function startSaver ... the director: cut, tick, plate
//    function doCut ............... fade, next sim (reused for the same variant)
//    function plate ............... the label text
//    window.snSaver ............... the browser hook (enter, exit)
// ============================================================================
import { makePlan, cmdAt, camAt, pushDue, pushVec, bandFrame, yawOf } from './drive.js';
import { VARIANTS } from './robot.js';

const hasDOM = typeof document !== 'undefined';
export const CREDIT = 'Berkeley Humanoid Lite · CC BY-SA 4.0 · MuJoCo 3.15.0 · Apache-2.0';
export const TEX = String.raw`\tau = \mathrm{clip}\big(K_p\,(q^{*} - q) - K_d\,\dot q\big),\qquad q^{*} = q_0 + 0.25\,a`;

// env = { load(variant) -> Promise<S>, view (renderer or null), canvas (or null) }
export function startSaver(env, o = {}) {
  const calm = Math.max(0, Math.min(1, o.calm ?? 0.7)), label = typeof o.label === 'function' ? o.label : () => {};
  const phone = o.phone ?? (hasDOM && typeof matchMedia === 'function' && matchMedia('(max-width:768px), (pointer:coarse)').matches);
  const seed = (o.seed >>> 0) || ((Math.random() * 2 ** 32) >>> 0);
  const plan = makePlan(seed, 400, { phone }), fadeMs = o.fadeMs ?? 600;
  let shot = null, S = null, n = 0, t = 0, busy = true, alive = true, fails = 0, bandT = 0, band = null, bandFn = null, labT = 0;
  const cur = { azimuth: 0, elevation: -15, distance: 3, lookat: [0, 0, 0.5] };
  if (o.band) bandFn = () => o.band;
  else if (hasDOM) import('../../lib/saver-clear.js').then(m => { bandFn = m.plateBand; }).catch(() => { /* no band */ });
  const fade = v => { if (env.canvas && env.canvas.style) env.canvas.style.opacity = v; };
  const wait = ms => (ms > 0 ? new Promise(res => setTimeout(res, ms)) : Promise.resolve());

  let cutP = Promise.resolve();
  function cut() { busy = true; cutP = cutP.then(doCut, doCut); return cutP; }
  async function doCut() {
    busy = true;
    fade('0');
    await wait(fadeMs);
    if (!alive) return;
    const next = plan[n++ % plan.length];
    let S2 = S;
    if (!S || S.key !== next.variant) {
      try { S2 = await env.load(next.variant); } catch (err) {
        console.error(err);
        if (alive && ++fails < 8) setTimeout(cut, 300);
        return;
      }
      if (!alive) { try { S2.dispose(); } catch (x) { /* freed */ } return; }
      const old = S; S = S2;
      if (env.view) env.view.setSim(S);
      if (old && old !== S) { try { old.dispose(); } catch (x) { /* freed */ } }
    }
    fails = 0; shot = next; t = 0;
    S.resetRobot(); S.setFriction(1); S.setPayload(0); S.mode = 'policy'; S.torqueScale = 1; S.latency = 0; S.noise = false;
    const c = camAt(shot, 0, aspect(), calm);
    Object.assign(cur, c); cur.lookat = focus(); applyCam();
    label(plate());
    busy = false;
    setTimeout(() => { if (alive) fade('1'); }, fadeMs ? 120 : 0);
  }
  const aspect = () => (env.canvas && env.canvas.clientHeight > 0 ? env.canvas.clientWidth / env.canvas.clientHeight : 16 / 9);

  // the base body in MuJoCo world coordinates, a little above the pelvis
  function focus() {
    const b = S.bodyNames.indexOf('base'), x = S.d.xpos;
    const p = [x[3 * b], x[3 * b + 1], Math.max(0.35, x[3 * b + 2] * 0.85)];
    for (let i = 0; i < 3; i++) if (!Number.isFinite(p[i])) p[i] = 0;
    return p;
  }
  function applyCam() {
    const v = env.view; if (!v) return;
    const h = env.canvas ? env.canvas.clientHeight : 0, w = env.canvas ? env.canvas.clientWidth : 0, bf = bandFrame(h, band);
    v.setCamera({ mode: 'free', azimuth: cur.azimuth, elevation: cur.elevation, distance: cur.distance * bf.k, lookat: cur.lookat });
    const c = v.camera;
    if (c && c.setViewOffset && w > 0 && h > 0) { if (bf.dy) c.setViewOffset(w, h, 0, bf.dy, w, h); else if (c.clearViewOffset) c.clearViewOffset(); c.updateProjectionMatrix(); }
  }

  function tick(dt) {
    if (bandFn && (bandT += dt) > 0.5) { bandT = 0; try { band = bandFn(env.canvas ? env.canvas.clientHeight : 0); } catch (e) { band = null; } }
    if (busy || !shot || !S) return;
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    const t0 = t; t += dt;
    const c = cmdAt(shot, t, VARIANTS[S.key].range); S.setCmd(c[0], c[1], c[2]);
    if (pushDue(shot, t0, t)) { const v = pushVec(shot.push.dir, yawOf([S.d.qpos[3], S.d.qpos[4], S.d.qpos[5], S.d.qpos[6]]), shot.push.size); S.push(v[0], v[1]); }
    S.run(dt, 1);
    const cc = camAt(shot, t, aspect(), calm), k = 1 - Math.exp(-dt * 2.4 * (1 - 0.4 * calm)), f = focus(), kf = 1 - Math.exp(-dt * 4);
    cur.azimuth += (cc.azimuth - cur.azimuth) * k; cur.elevation += (cc.elevation - cur.elevation) * k; cur.distance += (cc.distance - cur.distance) * k;
    for (let i = 0; i < 3; i++) cur.lookat[i] += (f[i] - cur.lookat[i]) * kf;
    applyCam();
    if ((labT += dt) > 1) { labT = 0; label(plate()); }
    const q = S.d.qpos; let finite = true;
    for (let i = 0; i < 7; i++) if (!Number.isFinite(q[i])) finite = false;
    if (t >= shot.dur || S.fallen || !finite) cut();
  }

  function plate() {
    const V = VARIANTS[S.key], v = S.bodyVel(), c = S.cmd, hz = Math.round(1 / S.policyCfg.policy_dt);
    return {
      title: 'Berkeley Humanoid Lite',
      sub: `${V.label} · the upstream walking policy at ${hz} Hz${shot.push ? ' · with a push' : ''}`,
      tex: [TEX],
      params: [
        { sym: 'v^{*}_x', name: 'command', value: `${c[0].toFixed(2)} m/s`, cls: 'm1' },
        { sym: '\\omega^{*}_z', name: 'yaw command', value: `${c[2].toFixed(2)} rad/s`, cls: 'm3' },
        { sym: '\\mathbf v_x', name: 'body speed', value: `${v[0].toFixed(2)} m/s`, cls: 'm2' },
        { sym: 'n', name: 'joints', value: String(S.N) },
      ],
      lines: [CREDIT],
    };
  }

  function dispose() {
    alive = false; busy = true;
    if (S) { const s = S; S = null; try { s.dispose(); } catch (x) { /* freed */ } }
  }
  cut();
  return {
    tick, dispose, cut: () => cut(), plate: () => (shot && S ? plate() : null),
    debug: () => ({ n, t, busy, variant: S && S.key, shot: shot && { i: shot.i, kind: shot.cam.look, dur: shot.dur }, cam: { ...cur, lookat: cur.lookat.slice() }, plan: plan.slice(0, 8) }),
    get sim() { return S; }, get shot() { return shot; },
  };
}

// ---- the browser hook ------------------------------------------------------------
if (hasDOM && typeof window !== 'undefined') {
  let run = null;
  const HIDE = 'body>*:not(.bhl-saver-canvas){display:none!important}.bhl-saver-canvas{position:fixed;inset:0;width:100vw;height:100vh;display:block;cursor:none;transition:opacity .6s ease;background:#06080d}';
  window.snSaver = {
    async enter(o = {}) {
      if (run) window.snSaver.exit();
      window.snSaverActive = true;
      try { window.dispatchEvent(new CustomEvent('sn-saver-enter')); } catch (e) { /* old browser */ }
      const st = document.createElement('style'); st.textContent = HIDE; document.head.appendChild(st);
      const canvas = document.createElement('canvas'); canvas.className = 'bhl-saver-canvas'; canvas.setAttribute('aria-hidden', 'true');
      document.body.appendChild(canvas);
      const R = run = { st, canvas, view: null, sv: null, raf: 0, alive: true };
      start(R, o).catch(e => console.error('bhl saver', e));
      return { canvas, warmupMs: 3500 };
    },
    exit() {
      const R = run; if (!R) return;
      run = null; R.alive = false;
      cancelAnimationFrame(R.raf);
      if (R.onResize) window.removeEventListener('resize', R.onResize);
      try { R.sv && R.sv.dispose(); } catch (e) { /* freed */ }
      try { R.view && R.view.dispose(); } catch (e) { /* freed */ }
      R.canvas.remove(); R.st.remove();
      window.snSaverActive = false;
      try { window.dispatchEvent(new CustomEvent('sn-saver-exit')); } catch (e) { /* old browser */ }
    },
    debug: () => (run && run.sv ? run.sv.debug() : null),
  };

  async function start(R, o) {
    const here = p => new URL(p, import.meta.url).href;
    const [eng, rend, rob, THREE] = await Promise.all([
      import('../mujoco-lab/core/engine.js'), import('../mujoco-lab/render/renderer.js'), import('./robot.js'),
      globalThis.THREE ? Promise.resolve(globalThis.THREE) : import(here('../../vendor/three@0.160.0/build/three.module.js')),
    ]);
    const mj = await eng.loadMuJoCo();
    if (!R.alive) return;
    const get = async (p, kind) => {
      const r = await fetch(new URL(p, import.meta.url));
      if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
      return kind === 'text' ? r.text() : kind === 'json' ? r.json() : new Uint8Array(await r.arrayBuffer());
    };
    let visual = null;
    const phone = typeof matchMedia === 'function' && matchMedia('(max-width:768px), (pointer:coarse)').matches;
    R.view = rend.createMjRenderer(R.canvas, null, { THREE, phone, theme: 'night', interact: false, flags: { perturb: false } });
    R.view.resize();
    R.onResize = () => R.view && R.view.resize();
    window.addEventListener('resize', R.onResize);
    const env = {
      canvas: R.canvas, view: R.view,
      load: async key => {
        if (!visual) visual = rob.unpack(await get(rob.V + 'derived/visual.bin', 'buf'));
        return rob.loadBHL(mj, key, get, { visual });
      },
    };
    R.sv = startSaver(env, { ...o, phone });
    let last = performance.now();
    const frame = now => {
      if (!R.alive) return;
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      R.sv.tick(dt);
      if (R.sv.sim) R.view.render();
      R.raf = requestAnimationFrame(frame);
    };
    R.raf = requestAnimationFrame(frame);
  }
}
