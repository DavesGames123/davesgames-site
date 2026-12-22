// ============================================================================
//  PINBALL  ·  pages/pinball/main.js — the page controller
// ----------------------------------------------------------------------------
//  CREDIT. Ten Minute Physics #04 "pinball" by Matthias Müller, MIT
//  License (the notice is kept at the top of sim.js, which holds the
//  upstream collisions and flippers). The credit bar names the author on
//  the page and on the saver plate.
//
//  OUR ADDITIONS (davesgames.io, not upstream): bumper layouts, the
//  autopilot, the drain, combos, the renderer (render.js), the sim kit GUI
//  and the saver.
//
//  Input: Z / M or the left / right arrow keys flip; a tap on the left or
//  right half of the table flips that side; a key or a tap takes the
//  flippers from the autopilot for 4 s. Drag a ball to move it.
//
//  grep -n targets: "function rebuild", "function draw", "function bindInput",
//  "window.__pin"
// ============================================================================
import * as SM from './sim.js';
import { mount, isPhone, core as K } from '../../widgets/sim-kit/ui.js';
import { page2d } from '../../widgets/sim-kit/page2d.js';
import { createRenderer } from './render.js';
import { installSaver } from './saver.js';

TMP.page({ n: '04', title: 'Pinball', file: '04-pinball.html', video: 'NhVUCsXp-Uo', year: 2021, licence: 'MIT' });

const PHONE = isPhone();
const canvas = document.getElementById('view');
const S = SM.createSim();
let kit, P, veil = 1;
const R = createRenderer({ canvas: (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }) });
const F = { S, v: null, st: null, dpr: 1, w: 1, h: 1, lut: null, veil: 0 };   // one frame object, used again

function rebuild() { SM.buildScene(S, kit.state, SM.sceneRng(kit.seed)); veil = 1; }

function draw(ctx, v, dt) {
  veil = Math.max(0, veil - dt / 0.45);
  const st = kit.state;
  F.v = v; F.st = st; F.dpr = P.dpr; F.w = P.w; F.h = P.h; F.veil = veil; F.lut = st.colorBy === 'speed' ? P.lut(st.cmap) : null;
  R.draw(ctx, F);
}

function bindInput() {
  const press = (k, on) => { S.keys[k] = on; if (on) S.manualT = 4; };
  addEventListener('keydown', e => { if (kit.saver || e.target.closest && e.target.closest('input, select, textarea')) return; const k = e.key.toLowerCase(); if (k === 'z' || k === 'arrowleft') press(0, true); if (k === 'm' || k === 'arrowright') press(1, true); });
  addEventListener('keyup', e => { const k = e.key.toLowerCase(); if (k === 'z' || k === 'arrowleft') S.keys[0] = false; if (k === 'm' || k === 'arrowright') S.keys[1] = false; });
  const touches = new Map();
  canvas.addEventListener('pointerdown', e => {
    if (!P.view || kit.saver) return;
    canvas.setPointerCapture(e.pointerId);
    const [x, y] = P.toWorld(e), g = SM.pick(S, x, y);
    if (g) { S.grab = g; touches.set(e.pointerId, 'grab'); return; }
    const side = x < 0.5 ? 0 : 1; press(side, true); touches.set(e.pointerId, side);
  });
  canvas.addEventListener('pointermove', e => { if (touches.get(e.pointerId) === 'grab' && S.grab) { const [x, y] = P.toWorld(e); S.grab.x = Math.max(0.03, Math.min(0.97, x)); S.grab.y = Math.max(0.3, Math.min(SM.H - 0.03, y)); } });
  const up = e => { const k = touches.get(e.pointerId); if (k === 'grab') S.grab = null; else if (k != null) S.keys[k] = false; touches.delete(e.pointerId); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
}

kit = mount({
  schema: SM.makeSchema(PHONE), title: 'Pinball', sub: 'Bumpers, flippers and the closest-segment border', panelTitle: 'Table', guard: SM.guard,
  footer: 'Upstream demo: Ten Minute Physics #04 by Matthias Müller (MIT). Layouts, autopilot, drain, look and GUI: davesgames.io.',
  actions: { act(id) { const r = K.rng(K.newSeed()); if (id === 'launch') SM.launch(S, kit.state, r); else SM.nudge(S, r); } },
});
kit.on('change', (out, st, why) => {
  if (why === 'scene' || why === 'group' || why === 'saver') return;
  if (Object.keys(out).some(k => SM.REBUILD.has(k))) rebuild(); else SM.applyParams(S, kit.state);
});
kit.on('scene', (seed, st, out, group) => { if (!group || Object.keys(out || {}).some(k => SM.REBUILD.has(k))) rebuild(); else SM.applyParams(S, kit.state); });
kit.on('reset', rebuild);
P = page2d({ canvas, kit, world: () => ({ w: SM.W, h: SM.H }), step: h => SM.step(S, h), draw });
if (!kit.fromHash) kit.newScene(); else rebuild();
bindInput();
addEventListener('pagehide', () => { kit.playing = false; });

window.__pin = { S, get kit() { return kit; }, canvas, rebuild, P };
installSaver(window.__pin);
