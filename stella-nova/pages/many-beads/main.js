// ============================================================================
//  MANY BEADS  ·  pages/many-beads/main.js — the page controller
// ----------------------------------------------------------------------------
//  CREDIT. Ten Minute Physics #05 "manyBeads" by Matthias Müller, MIT
//  License (the notice is kept at the top of sim.js, which holds the
//  upstream bead steps and collision). The credit bar names the author on
//  the page and on the saver plate.
//
//  OUR ADDITIONS (davesgames.io, not upstream): wires, start patterns,
//  shake/add/kick, this renderer, the sim kit GUI and the saver.
//
//  grep -n targets: "function rebuild", "function draw",
//  "function bindPointer", "window.__beads"
// ============================================================================
import * as SM from './sim.js';
import { mount, isPhone, core as K } from '../../widgets/sim-kit/ui.js';
import { page2d, lutColor } from '../../widgets/sim-kit/page2d.js';
import * as H from '../../widgets/sim-kit/house2d.js';
import { installSaver } from './saver.js';

TMP.page({ n: '05', title: 'Many Beads', file: '05-manyBeads.html', video: 'qISgdDhdCro', year: 2021, licence: 'MIT' });

const PHONE = isPhone();
const canvas = document.getElementById('view');
const S = SM.createSim();
const [CX, CY] = SM.CENTER;
let kit, P, veil = 1;

function rebuild() { SM.buildScene(S, kit.state, SM.sceneRng(kit.seed)); veil = 1; }

// The house palette: the accent on the first bead (the trailed one), steel
// for the rest. Other palettes colour by bead or by wire.
const step24 = u => (4 + Math.round(20 * u)) / 24;
function colorOf(b, lut, pal) {
  const st = kit.state;
  if (st.colorBy === 'speed' && lut) return lutColor(lut, step24(Math.min(1, Math.hypot(b.vx, b.vy) / 6)));
  if (st.colorBy === 'mass' && lut) { let lo = Infinity, hi = -Infinity; for (const x of S.b) { lo = Math.min(lo, x.m); hi = Math.max(hi, x.m); } return lutColor(lut, step24(hi > lo ? (b.m - lo) / (hi - lo) : 0.5)); }
  if (st.colorBy === 'wire') return pal[b.w % pal.length];
  if (st.palette === H.HOUSE) return pal[b.c === 0 ? 0 : 1];
  return pal[b.c % pal.length];
}

function draw(ctx, v) {
  const st = kit.state, t = K.themeById(st.theme), s = v.s, d = P.dpr;
  H.backdrop(ctx, t, P.w, P.h, v);
  const pal = H.houseColors(st.palette, t), lut = st.colorBy === 'palette' || st.colorBy === 'wire' ? null : P.lut(st.cmap);
  for (const R of S.wires) H.ring(ctx, v.X(CX), v.Y(CY), R * s, t, Math.max(1.5 * d, s * 0.005));
  // gravity arrow at the centre, only when gravity is tilted or turns
  if (S.P.tilt || S.P.turn || S.gang) {
    const ga = S.P.tilt + S.gang, gl = 0.18 * s, X = v.X(CX), Y = v.Y(CY);
    ctx.strokeStyle = t.dim; ctx.globalAlpha = 0.5; ctx.lineWidth = 1.5 * d; ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + gl * Math.sin(ga), Y + gl * Math.cos(ga)); ctx.stroke(); ctx.globalAlpha = 1;
  }
  // trails: the first bead, or every bead
  if (st.trail > 1) {
    const n = st.trailAll ? S.b.length : Math.min(1, S.b.length), thin = Math.max(d, s * 0.0028);
    for (let i = 0; i < n; i++) { const b = S.b[i]; H.trail(ctx, v, b.tx, b.ty, b.tN, S.TL, 1, 0, colorOf(b, lut, pal), thin); }
  }
  for (const b of S.b) {
    const X = v.X(b.x), Y = v.Y(b.y), R = Math.max(2, b.r * s), col = colorOf(b, lut, pal);
    if (st.glow) H.halo(ctx, X, Y, R, col);
    if (st.flash && b.hit > 0) { ctx.fillStyle = t.ink; ctx.globalAlpha = 0.35 * b.hit; ctx.beginPath(); ctx.arc(X, Y, R * (1.2 + 0.6 * b.hit), 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
    H.ball(ctx, X, Y, R, col);
  }
  if (veil > 0) { ctx.fillStyle = t.bg; ctx.globalAlpha = veil; ctx.fillRect(0, 0, P.w, P.h); ctx.globalAlpha = 1; }
}

function bindPointer() {
  canvas.addEventListener('pointerdown', e => {
    if (!P.view || kit.saver) return;
    const [x, y] = P.toWorld(e), g = SM.pick(S, x, y);
    if (g) { canvas.setPointerCapture(e.pointerId); S.grab = g; return; }
    if (!SM.addBead(S, kit.state, x, y, K.rng(K.newSeed()))) kit.say('Tap on a wire, in a free spot, to add a bead');
  });
  canvas.addEventListener('pointermove', e => { if (!S.grab) return; const [x, y] = P.toWorld(e); S.grab.x = x; S.grab.y = y; });
  const up = () => { S.grab = null; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
}

kit = mount({
  schema: SM.makeSchema(PHONE), title: 'Many Beads', sub: 'Beads on a wire that collide with each other', panelTitle: 'Scene', guard: SM.guard,
  footer: 'Upstream demo: Ten Minute Physics #05 by Matthias Müller (MIT). Wires, cradle, shake, look and GUI: davesgames.io.',
  actions: { act(id) { const r = K.rng(K.newSeed()); if (id === 'shake') SM.shake(S, r); else if (id === 'kick') SM.kick(S, r); else { const a = 2 * Math.PI * r(); if (!SM.addBead(S, kit.state, CX + S.wires[0] * Math.cos(a), CY + S.wires[0] * Math.sin(a), r)) kit.say('No room for another bead there'); } } },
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

window.__beads = { S, get kit() { return kit; }, canvas, rebuild, P };
installSaver(window.__beads);
