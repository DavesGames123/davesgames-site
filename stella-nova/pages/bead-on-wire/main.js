// ============================================================================
//  BEAD ON A WIRE  ·  pages/bead-on-wire/main.js — the page controller
// ----------------------------------------------------------------------------
//  CREDIT. Ten Minute Physics #05 "bead" by Matthias Müller, MIT License
//  (the notice is kept at the top of sim.js, which holds the upstream PBD
//  bead and the analytic bead). The credit bar names the author on the
//  page and on the saver plate.
//
//  OUR ADDITIONS (davesgames.io, not upstream): wire shapes, several
//  beads, force arrows, this renderer, the sim kit GUI and the saver.
//
//  grep -n targets: "function rebuild", "function draw",
//  "function bindPointer", "window.__bead"
// ============================================================================
import * as SM from './sim.js';
import { mount, isPhone, core as K } from '../../widgets/sim-kit/ui.js';
import { page2d, lutColor } from '../../widgets/sim-kit/page2d.js';
import * as H from '../../widgets/sim-kit/house2d.js';
import { installSaver } from './saver.js';

TMP.page({ n: '05', title: 'Bead on a Wire', file: '05-bead.html', video: 'qISgdDhdCro', year: 2021, licence: 'MIT' });

const PHONE = isPhone();
const canvas = document.getElementById('view');
const S = SM.createSim();
let kit, P, veil = 1, wire = null;

function rebuild() { SM.buildScene(S, kit.state, SM.sceneRng(kit.seed)); wire = SM.wirePoints(S); veil = 1; }
const twinsShown = () => kit.state.analytic && S.C.type === 'circle' && Math.abs(kit.state.tilt) < 1e-9;

// The house palette: the accent for the PBD beads, steel for the analytic
// twins. Other palettes colour by bead.
function beadColor(b, twin, lut, pal) {
  const st = kit.state;
  if (st.colorBy === 'speed' && lut && !twin) return lutColor(lut, (4 + Math.round(20 * Math.min(1, Math.hypot(b.vx, b.vy) / 8))) / 24);
  if (st.colorBy === 'force' && lut) return lutColor(lut, (4 + Math.round(20 * Math.min(1, Math.abs(b.force) / (6 * st.g)))) / 24);
  if (st.palette === H.HOUSE) return pal[twin ? 1 : 0];
  return twin ? pal[(2 + b.c) % pal.length] : pal[b.c % pal.length];
}

function arrow(ctx, x, y, dx, dy, col, w) {
  const L = Math.hypot(dx, dy); if (L < 2) return;
  const ux = dx / L, uy = dy / L, hd = Math.min(9 * w, L * 0.4);
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.25 * w;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dx - ux * hd, y + dy - uy * hd); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + dx, y + dy); ctx.lineTo(x + dx - ux * hd - uy * hd * 0.5, y + dy - uy * hd + ux * hd * 0.5); ctx.lineTo(x + dx - ux * hd + uy * hd * 0.5, y + dy - uy * hd - ux * hd * 0.5); ctx.fill();
}

function draw(ctx, v) {
  const st = kit.state, t = K.themeById(st.theme), s = v.s, d = P.dpr;
  H.backdrop(ctx, t, P.w, P.h, v, st.grid ? 0.2 : 0);
  const pal = H.houseColors(st.palette, t), lut = st.colorBy === 'palette' ? null : P.lut(st.cmap);
  H.wire(ctx, v, wire, t, Math.max(1.5 * d, s * 0.006));
  if (!S.C.closed) for (let k = 0; k < wire.length; k += wire.length - 1) { ctx.fillStyle = t.dim; ctx.fillRect(v.X(wire[k][0]) - 2 * d, v.Y(wire[k][1]) - 6 * d, 4 * d, 12 * d); }
  const twins = twinsShown() ? S.twins : [];
  const R = Math.max(3 * d, s * 0.045), thin = Math.max(d, s * 0.0028);
  // trails: the first bead, or every bead and twin
  const nb = st.trailAll ? S.beads.length : Math.min(1, S.beads.length);
  if (st.trailAll) for (const a of twins) H.trail(ctx, v, a.tx, a.ty, a.tN, S.TL, 1, 0, beadColor(a, true, null, pal), thin);
  for (let i = 0; i < nb; i++) { const b = S.beads[i]; H.trail(ctx, v, b.tx, b.ty, b.tN, S.TL, 1, 0, beadColor(b, false, null, pal), thin); }
  // force arrows, then twins, then beads
  const fScale = s * 0.35 / (3 * st.g), house = st.palette === H.HOUSE && st.colorBy === 'palette';
  if (st.arrows) {
    for (const b of S.beads) {
      const f = Math.min(Math.abs(b.force) * fScale, s * 0.6);
      arrow(ctx, v.X(b.x), v.Y(b.y), (b.nx || 0) * f, -(b.ny || 0) * f, house ? t.dim : beadColor(b, false, lut, pal), d);
    }
    // the analytic arrow points toward the centre; only with one bead
    if (S.beads.length === 1) for (const a of twins) {
      const dx = S.C.cx - a.x, dy = S.C.cy - a.y, f = Math.min(Math.abs(a.force) * fScale, s * 0.6) * Math.sign(a.force || 1) / (Math.hypot(dx, dy) || 1);
      arrow(ctx, v.X(a.x), v.Y(a.y), dx * f, -dy * f, house ? t.dim : beadColor(a, true, lut, pal), d * 0.7);
    }
  }
  for (const a of twins) {
    const X = v.X(a.x), Y = v.Y(a.y), col = beadColor(a, true, lut, pal);
    if (st.glow) H.halo(ctx, X, Y, R * 0.85, col);
    H.ball(ctx, X, Y, R * 0.85, col, false, 0.8);
    ctx.strokeStyle = col; ctx.globalAlpha = 0.6; ctx.lineWidth = d; ctx.beginPath(); ctx.arc(X, Y, R * 1.35, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
  }
  for (const b of S.beads) {
    const X = v.X(b.x), Y = v.Y(b.y), col = beadColor(b, false, lut, pal);
    if (st.glow) H.halo(ctx, X, Y, R, col);
    H.ball(ctx, X, Y, R, col);
  }
  // the upstream readout: constraint force of the PBD bead and the analytic one
  if (!kit.saver && S.beads.length) {
    ctx.font = `${11 * d}px Inter, system-ui, sans-serif`; ctx.textBaseline = 'middle'; ctx.fillStyle = t.dim;
    const exact = twins.length ? `  ·  analytic ${twins[0].force.toFixed(2)} N` : '';
    ctx.fillText(`Force: PBD ${S.beads[0].force.toFixed(2)} N${exact}`, v.rect.x + 8 * d, v.rect.y + 14 * d);
  }
  if (veil > 0) { ctx.fillStyle = t.bg; ctx.globalAlpha = veil; ctx.fillRect(0, 0, P.w, P.h); ctx.globalAlpha = 1; }
}

function bindPointer() {
  canvas.addEventListener('pointerdown', e => {
    if (!P.view || kit.saver) return;
    const [x, y] = P.toWorld(e), g = SM.pick(S, x, y);
    if (!g) return;
    canvas.setPointerCapture(e.pointerId); S.grab = g;
  });
  canvas.addEventListener('pointermove', e => { if (!S.grab) return; const [x, y] = P.toWorld(e); S.grab.x = x; S.grab.y = y; });
  const up = () => { S.grab = null; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
}

kit = mount({
  schema: SM.makeSchema(PHONE), title: 'Bead on a Wire', sub: 'Position based dynamics against the analytic solution', panelTitle: 'Scene', guard: SM.guard,
  footer: 'Upstream demo: Ten Minute Physics #05 by Matthias Müller (MIT). Wire shapes, several beads, look and GUI: davesgames.io.',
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

window.__bead = { S, get kit() { return kit; }, canvas, rebuild, P };
installSaver(window.__bead);
