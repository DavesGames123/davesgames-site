// ============================================================================
//  TRIPLE PENDULUM  ·  pages/triple-pendulum/main.js — the page controller
// ----------------------------------------------------------------------------
//  CREDIT. Ten Minute Physics #06 "pendulum" by Matthias Müller, MIT
//  License (the notice is kept at the top of sim.js, which holds the
//  upstream PBD and analytic steps). The credit bar names the author on
//  the page and on the saver plate.
//
//  OUR ADDITIONS (davesgames.io, not upstream): random chains, the second
//  copy, dragging, this renderer, the sim kit GUI and the saver.
//
//  The pendulum coordinates have the pivot at (0, 0); the view adds
//  (W/2, H/2).
//
//  grep -n targets: "function rebuild", "function draw",
//  "function bindPointer", "window.__tri"
// ============================================================================
import * as SM from './sim.js';
import { mount, isPhone, core as K } from '../../widgets/sim-kit/ui.js';
import { page2d, lutColor } from '../../widgets/sim-kit/page2d.js';
import * as H from '../../widgets/sim-kit/house2d.js';
import { installSaver } from './saver.js';

TMP.page({ n: '06', title: 'Triple Pendulum', file: '06-pendulum.html', video: 'XPZEeS70zzU', year: 2021, licence: 'MIT' });

const PHONE = isPhone();
const canvas = document.getElementById('view');
const S = SM.createSim();
const OX = SM.W / 2, OY = SM.H / 2;
let kit, P, veil = 1;

function rebuild() { SM.buildScene(S, kit.state, SM.sceneRng(kit.seed)); veil = 1; }
const shown = p => p.kind !== 'analytic' || (kit.state.analytic && SM.subsOf(kit.state) >= 100);

// The house palette: the accent for PBD, steel for the analytic solution,
// and a mix of the two for the PBD copy. Other palettes keep their order.
let twinKey = '', twinCol = '';
function colorOf(p, i, lut, pal) {
  const st = kit.state;
  if (st.colorBy === 'speed' && lut) return lutColor(lut, (4 + Math.round(20 * Math.min(1, Math.hypot(p.vx[i], p.vy[i]) / 5))) / 24);
  if (st.palette !== H.HOUSE) return pal[{ pbd: 0, analytic: 2, twin: 3 }[p.kind] % pal.length];
  if (p.kind === 'pbd') return pal[0];
  if (p.kind === 'analytic') return pal[1];
  const key = pal[0] + pal[1];
  if (key !== twinKey) { twinKey = key; twinCol = H.mix(pal[0], pal[1], 0.5); }
  return twinCol;
}

function draw(ctx, v) {
  const st = kit.state, t = K.themeById(st.theme), s = v.s, d = P.dpr;
  H.backdrop(ctx, t, P.w, P.h, v, st.grid ? 0.08 : 0);
  const pal = H.houseColors(st.palette, t), lut = st.colorBy === 'palette' ? null : P.lut(st.cmap);
  const X = x => v.X(x + OX), Y = y => v.Y(y + OY), thin = Math.max(d, s * 0.0028);
  const list = S.list.filter(shown);
  for (const p of list) {
    if (p.kind !== 'pbd' && !st.trailAll) continue;
    H.trail(ctx, v, p.tx, p.ty, p.tN, S.TL, 1, 0, colorOf(p, p.x.length - 1, null, pal), thin, OX, OY);
  }
  // drawn from last to first, so that the PBD chain is on top
  for (let k = list.length - 1; k >= 0; k--) {
    const p = list[k], alpha = p.kind === 'pbd' ? 1 : 0.8;
    if (st.rods) H.rods(ctx, v, p.x, p.y, t, Math.max(1.25 * d, s * 0.0045), 0.45, OX, OY);
    for (let i = 1; i < p.x.length; i++) {
      const cx = X(p.x[i]), cy = Y(p.y[i]), R = Math.max(2 * d, s * 0.027 * Math.sqrt(p.m[i]) + 1.5 * d), col = colorOf(p, i, lut, pal);
      if (st.glow) H.halo(ctx, cx, cy, R, col);
      H.ball(ctx, cx, cy, R, col, false, alpha);
    }
  }
  H.pivot(ctx, X(0), Y(0), t, d);
  // legend: which colour is which solver
  if (!kit.saver && list.length > 1) {
    ctx.font = `${11 * d}px Inter, system-ui, sans-serif`; ctx.textBaseline = 'middle';
    for (let k = 0; k < list.length; k++) {
      const p = list[k], x0 = v.rect.x + 8 * d, y0 = v.rect.y + (14 + 16 * k) * d;
      ctx.fillStyle = colorOf(p, 1, null, pal); ctx.beginPath(); ctx.arc(x0 + 3 * d, y0, 3 * d, 0, 7); ctx.fill();
      ctx.fillStyle = t.dim; ctx.fillText({ pbd: 'PBD', analytic: 'Analytic', twin: 'PBD copy' }[p.kind], x0 + 12 * d, y0);
    }
  }
  if (veil > 0) { ctx.fillStyle = t.bg; ctx.globalAlpha = veil; ctx.fillRect(0, 0, P.w, P.h); ctx.globalAlpha = 1; }
}

function bindPointer() {
  canvas.addEventListener('pointerdown', e => {
    if (!P.view || kit.saver) return;
    const [x, y] = P.toWorld(e), g = SM.pick(S, x - OX, y - OY);
    if (!g) return;
    canvas.setPointerCapture(e.pointerId); S.grab = g;
  });
  canvas.addEventListener('pointermove', e => { if (!S.grab) return; const [x, y] = P.toWorld(e); S.grab.x = x - OX; S.grab.y = y - OY; });
  const up = () => { S.grab = null; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
}

kit = mount({
  schema: SM.makeSchema(PHONE), title: 'Triple Pendulum', sub: 'Position based dynamics against the analytic solution', panelTitle: 'Scene', guard: SM.guard,
  footer: 'Upstream demo: Ten Minute Physics #06 by Matthias Müller (MIT). Random chains, the copy, look and GUI: davesgames.io.',
  actions: {},
});
kit.on('change', (out, st, why) => {
  if (why === 'scene' || why === 'group' || why === 'saver') return;
  if (Object.keys(out).some(k => SM.REBUILD.has(k))) rebuild(); else SM.applyParams(S, kit.state);
});
kit.on('scene', (seed, st, out, group) => { if (!group || Object.keys(out || {}).some(k => SM.REBUILD.has(k))) rebuild(); else SM.applyParams(S, kit.state); });
kit.on('reset', rebuild);
// a late frame runs at most 3 steps and drops the rest of its time
P = page2d({ canvas, kit, maxSteps: 3, world: () => ({ w: SM.W, h: SM.H }), step: h => SM.step(S, h), draw: (ctx, v, dt) => { veil = Math.max(0, veil - dt / 0.45); draw(ctx, v); } });
if (!kit.fromHash) kit.newScene(); else rebuild();
bindPointer();
addEventListener('pagehide', () => { kit.playing = false; });

window.__tri = { S, get kit() { return kit; }, canvas, rebuild, P };
installSaver(window.__tri);
