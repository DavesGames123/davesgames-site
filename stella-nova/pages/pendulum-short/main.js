// ============================================================================
//  PENDULUM IN 100 LINES  ·  pages/pendulum-short/main.js — page controller
// ----------------------------------------------------------------------------
//  CREDIT. Ten Minute Physics #06 "pendulumShort" by Matthias Müller, MIT
//  License (the notice is kept at the top of sim.js, which holds the
//  upstream PBD loop). The credit bar (widgets/ten-minute-physics/kit.js)
//  names the author on the page and on the saver plate.
//
//  OUR ADDITIONS (davesgames.io, not upstream): copies, drive, mass and
//  start patterns, dragging, this renderer, the sim kit GUI and the saver.
//
//  grep -n targets: "function rebuild", "function draw",
//  "function bindPointer", "window.__pend"
// ============================================================================
import * as SM from './sim.js';
import { mount, isPhone, core as K } from '../../widgets/sim-kit/ui.js';
import { page2d, lutColor } from '../../widgets/sim-kit/page2d.js';
import * as H from '../../widgets/sim-kit/house2d.js';
import { installSaver } from './saver.js';

TMP.page({ n: '06', title: 'Pendulum in 100 Lines', file: '06-pendulumShort.html', video: 'XPZEeS70zzU', year: 2021, licence: 'MIT' });

const PHONE = isPhone();
const canvas = document.getElementById('view');
const S = SM.createSim();
let kit, P, veil = 1;

function rebuild() { SM.buildScene(S, kit.state, SM.sceneRng(kit.seed)); veil = 1; }

// The house palette: steel bobs, and the accent on the tracked (last) bob.
// Copies go from the accent to steel. Other palettes colour by copy or bob.
function colorOf(c, i, ch, lut, pal) {
  const st = kit.state, nc = S.chains.length;
  if (st.colorBy === 'copy' && lut) return lutColor(lut, nc > 1 ? 0.12 + 0.86 * c / (nc - 1) : 0.7);
  if (st.colorBy === 'speed' && lut) return lutColor(lut, (3 + Math.round(21 * Math.min(1, Math.hypot(ch.vx[i], ch.vy[i]) / 6))) / 24);
  if (st.palette !== H.HOUSE) return pal[(nc > 1 ? c : i - 1) % pal.length];
  if (nc > 1) return fan(pal, c, nc);
  return i === ch.x.length - 1 ? pal[0] : pal[1];
}
let fanKey = '', fanCols = [];
function fan(pal, c, nc) {
  const key = pal[0] + pal[1] + nc;
  if (key !== fanKey) { fanKey = key; fanCols = Array.from({ length: nc }, (_, k) => H.mix(pal[0], pal[1], k / (nc - 1))); }
  return fanCols[c];
}

function draw(ctx, v) {
  const st = kit.state, t = K.themeById(st.theme), s = v.s, d = P.dpr;
  H.backdrop(ctx, t, P.w, P.h, v, st.grid ? 0.1 : 0);
  const pal = H.houseColors(st.palette, t), lut = st.colorBy === 'palette' ? null : P.lut(st.cmap);
  const py = v.Y(S.pivot.y), thin = Math.max(d, s * 0.0028), many = S.chains.length > 1;
  // the drive rail
  if (st.driveA > 0) { ctx.strokeStyle = t.dim; ctx.globalAlpha = 0.35; ctx.lineWidth = d; ctx.beginPath(); ctx.moveTo(v.X(S.pivot.x0 - st.driveA - 0.03), py); ctx.lineTo(v.X(S.pivot.x0 + st.driveA + 0.03), py); ctx.stroke(); ctx.globalAlpha = 1; }
  for (let c = 0; c < S.chains.length; c++) {
    const ch = S.chains[c], nb = ch.x.length - 1;
    for (let i = st.trailAll ? 0 : nb - 1; i < nb; i++) H.trail(ctx, v, ch.tx, ch.ty, ch.tN, S.TL, nb, i, colorOf(c, i + 1, ch, lut, pal), thin);
  }
  for (let c = 0; c < S.chains.length; c++) {
    const ch = S.chains[c], nb = ch.x.length - 1;
    if (st.rods) H.rods(ctx, v, ch.x, ch.y, t, Math.max(1.25 * d, s * 0.0045), many ? 0.35 : 0.6);
    for (let i = 1; i <= nb; i++) {
      const X = v.X(ch.x[i]), Y = v.Y(ch.y[i]), R = Math.max(2 * d, s * 0.027 * Math.sqrt(ch.m[i])), col = colorOf(c, i, ch, lut, pal);
      if (st.glow) H.halo(ctx, X, Y, R, col);
      H.ball(ctx, X, Y, R, col, false, many ? 0.85 : 1);
    }
  }
  H.pivot(ctx, v.X(S.pivot.x), py, t, d);
  if (veil > 0) { ctx.fillStyle = t.bg; ctx.globalAlpha = veil; ctx.fillRect(0, 0, P.w, P.h); ctx.globalAlpha = 1; }
}

function bindPointer() {
  let last = null;
  canvas.addEventListener('pointerdown', e => {
    if (!P.view || kit.saver) return;
    const [x, y] = P.toWorld(e), g = SM.pick(S, x, y);
    if (!g) return;
    canvas.setPointerCapture(e.pointerId); S.grab = g; last = [x, y];
  });
  canvas.addEventListener('pointermove', e => { if (!S.grab) return; const [x, y] = P.toWorld(e); S.grab.x = x; S.grab.y = y; last = [x, y]; });
  const up = () => { S.grab = null; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
}

kit = mount({
  schema: SM.makeSchema(PHONE), title: 'Pendulum in 100 Lines', sub: 'Position based dynamics: predict, correct, update', panelTitle: 'Scene', guard: SM.guard,
  footer: 'Upstream demo: Ten Minute Physics #06 by Matthias Müller (MIT). Copies, drive, patterns, look and GUI: davesgames.io.',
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

window.__pend = { S, get kit() { return kit; }, canvas, rebuild, P };
installSaver(window.__pend);
