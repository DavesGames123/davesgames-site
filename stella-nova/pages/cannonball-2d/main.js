// ============================================================================
//  CANNONBALL 2D  ·  pages/cannonball-2d/main.js — the page controller
// ----------------------------------------------------------------------------
//  CREDIT. Ten Minute Physics #01 "cannonball2d" by Matthias Müller, MIT
//  License (the notice is kept at the top of sim.js, which holds the
//  upstream Euler step). The credit bar (widgets/ten-minute-physics/kit.js)
//  names the author on the page and on the saver plate.
//
//  OUR ADDITIONS (davesgames.io, not upstream): the cannons, pegs, many
//  balls, the air (fluid.js), the renderer (render.js, art.js), the sim kit GUI (widgets/sim-kit) and the saver.
//
//  Flow: the sim kit (mount) owns the GUI state; page2d owns the canvas,
//  the clear rect and the fixed-step loop. A change to a key in
//  sim.REBUILD builds a new scene; every other key is a live set.
//
//  grep -n targets
//    scene build .......... "function rebuild"
//    drawing .............. "function draw" (calls render.js)
//    pointer .............. "function bindPointer"
//    saver hooks .......... "window.__cb2"
// ============================================================================
import * as SM from './sim.js';
import { mount, isPhone, core as K } from '../../widgets/sim-kit/ui.js';
import { page2d } from '../../widgets/sim-kit/page2d.js';
import { makeRenderer } from './render.js';
import { createFluid } from './fluid.js';
import { installSaver } from './saver.js';

TMP.page({ n: '01', title: 'Cannonball 2D', file: '01-cannonball2d.html', video: 'oPuSvdBGrpE', year: 2021, licence: 'MIT' });

const PHONE = isPhone();
const SCHEMA = SM.makeSchema(PHONE);
const canvas = document.getElementById('view');
const S = SM.createSim(PHONE ? 80 : 160);
const R = makeRenderer((w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; });
// a phone gets a coarser grid, fewer motes and fewer pressure iterations
S.fluid = createFluid(SM.W, SM.H, PHONE ? 64 : 96, PHONE ? { iters: 8, motes: 200, budget: 3 } : { iters: 12, motes: 420, budget: 4 });
let kit, P, veil = 1, aim = null;

function rebuild() { SM.buildScene(S, kit.state, SM.sceneRng(kit.seed)); veil = 1; for (let k = 0; k < 2; k++) SM.fire(S); }

function draw(ctx, v) {
  R.frame(ctx, v, kit.state, S, { cw: P.w, ch: P.h, veil, aim, lut: kit.state.colorBy === 'iron' ? null : P.lut(kit.state.cmap), fluidLut: kit.state.dye === 'speed' ? P.lut(kit.state.cmap) : null });
}

function bindPointer() {
  let last = null;
  canvas.addEventListener('pointerdown', e => {
    if (!P.view || kit.saver) return;
    canvas.setPointerCapture(e.pointerId);
    const [x, y] = P.toWorld(e), i = SM.pick(S, x, y);
    if (i >= 0) { S.grab = i; last = [x, y, performance.now()]; }
    else aim = { x0: x, y0: y, x1: x, y1: y };
  });
  canvas.addEventListener('pointermove', e => {
    if (!P.view) return;
    const [x, y] = P.toWorld(e);
    if (S.grab >= 0) { const now = performance.now(), dt = Math.max(0.008, (now - last[2]) / 1000); const i = S.grab; S.vx[i] = (x - last[0]) / dt; S.vy[i] = (y - last[1]) / dt; S.x[i] = Math.max(S.r[i], Math.min(SM.W - S.r[i], x)); S.y[i] = Math.max(S.r[i], y); last = [x, y, now]; }
    else if (aim) { aim.x1 = x; aim.y1 = y; }
  });
  const up = () => {
    if (S.grab >= 0) { const i = S.grab; const sp = Math.hypot(S.vx[i], S.vy[i]); if (sp > 30) { S.vx[i] *= 30 / sp; S.vy[i] *= 30 / sp; } S.grab = -1; }
    if (aim) {
      const dx = aim.x0 - aim.x1, dy = aim.y0 - aim.y1, k = 3.2;
      const x = Math.max(0.3, Math.min(SM.W - 0.3, aim.x0)), y = Math.max(0.3, aim.y0);
      SM.addBall(S, x, y, Math.max(-30, Math.min(30, dx * k)), Math.max(-30, Math.min(30, dy * k)), Math.max(0.05, kit.state.r));
      aim = null;
    }
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
}

kit = mount({
  schema: SCHEMA, title: 'Cannonball 2D', sub: 'Cannonballs fired through a box of moving air', panelTitle: 'Scene', guard: SM.guard,
  footer: 'Upstream demo: Ten Minute Physics #01 by Matthias Müller (MIT). Cannons, pegs, many balls, look and GUI: davesgames.io.',
  actions: { fire(n) { for (let k = 0; k < +n; k++) SM.fire(S); }, clear() { S.n = 0; S.head = 0; S.fluid.reset(S.pegs); } },
});
kit.on('change', (out, st, why) => {
  if (why === 'scene' || why === 'group' || why === 'saver') return;
  if (Object.keys(out).some(k => SM.REBUILD.has(k))) rebuild(); else SM.applyParams(S, kit.state);
});
kit.on('scene', (seed, st, out, group) => { if (!group || Object.keys(out || {}).some(k => SM.REBUILD.has(k))) rebuild(); else SM.applyParams(S, kit.state); });
kit.on('reset', rebuild);
P = page2d({ canvas, kit, world: () => ({ w: SM.W, h: SM.H }), maxSteps: 2, step: h => SM.step(S, h), draw: (ctx, v, dt) => { veil = Math.max(0, veil - dt / 0.45); draw(ctx, v); } });
if (!kit.fromHash) kit.newScene(); else rebuild();
bindPointer();
addEventListener('pagehide', () => { kit.playing = false; });

window.__cb2 = { S, get kit() { return kit; }, canvas, rebuild, P };
installSaver(window.__cb2);
