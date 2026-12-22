// ============================================================================
//  CANNONBALL 2D  ·  pages/cannonball-2d/render.js — the canvas renderer
// ----------------------------------------------------------------------------
//  OUR ADDITION (davesgames.io, not upstream). No DOM: main.js passes a
//  canvas factory, so node can test it with a stub.
//
//  Speed rules: no gradient and no colour string is made per ball per
//  frame. Balls, glows, pegs and cannons are sprites drawn once (art.js)
//  and then copied with drawImage. Trails are batched: one path per colour and age band.
//
//  grep -n targets: "export function makeRenderer", "function trails",
//  "function fluid", "function frame"
// ============================================================================
import * as SM from './sim.js';
import { makeArt } from './art.js';
import { core as K } from '../../widgets/sim-kit/ui.js';
import { background, lutColor } from '../../widgets/sim-kit/page2d.js';

const NC = 16, BANDS = 6;

export function makeRenderer(makeCanvas) {
  const art = makeArt(makeCanvas), bucket = art.bucket;
  const IRON_TRAIL = '#8d97a8', RIM = '#7fb2ee';

  // data colouring: a tint on the iron (rim light, glow and trail)
  let cols = [IRON_TRAIL], colKey = '';
  function colours(st, lut) {
    const key = lut ? 'l' + st.cmap : 'iron';
    if (key !== colKey) {
      colKey = key; art.clear();
      cols = lut ? Array.from({ length: NC }, (_, k) => lutColor(lut, 0.12 + 0.88 * k / (NC - 1))) : [IRON_TRAIL];
    }
  }
  let ci = new Uint8Array(160);
  function colourIndex(st, S, lut) {
    if (ci.length < S.n) ci = new Uint8Array(S.cap);
    for (let i = 0; i < S.n; i++) {
      if (!lut) { ci[i] = 0; continue; }
      let t;
      if (st.colorBy === 'speed') t = Math.sqrt(S.vx[i] ** 2 + S.vy[i] ** 2) / 24;
      else if (st.colorBy === 'height') t = S.y[i] / SM.H;
      else t = (0.5 * (S.vx[i] ** 2 + S.vy[i] ** 2) + S.P.g * S.y[i]) / (0.5 * 24 * 24);
      ci[i] = Math.max(0, Math.min(NC - 1, (t * (NC - 1)) | 0));
    }
  }

  // Trails: each age band of each colour is one path and one stroke.
  function trails(ctx, v, S) {
    const L = S.tlen, N = Math.min(S.tN, L);
    if (N < 2 || !S.n) return;
    const stride = Math.max(1, Math.floor(N / 36));
    let rm = 0; for (let i = 0; i < S.n; i++) rm += S.r[i]; rm /= S.n;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let c = 0; c < cols.length; c++) {
      let any = false; for (let i = 0; i < S.n; i++) if (ci[i] === c) { any = true; break; }
      if (!any) continue;
      ctx.strokeStyle = cols[c];
      for (let b = 0; b < BANDS; b++) {
        const k0 = Math.floor(b * (N - 1) / BANDS), k1 = Math.floor((b + 1) * (N - 1) / BANDS);
        if (k1 <= k0) continue;
        const f = (b + 1) / BANDS;
        ctx.globalAlpha = (cols.length > 1 ? 0.45 : 0.3) * f; ctx.lineWidth = Math.max(1, rm * v.s * 0.7 * f);
        ctx.beginPath();
        for (let i = 0; i < S.n; i++) {
          if (ci[i] !== c) continue;
          let px = NaN, py = NaN;
          for (let k = k0; ; k = Math.min(k1, k + stride)) {
            const a = (S.tN - N + k) % L, x = S.tx[i * L + a], y = S.ty[i * L + a];
            if (x === x) {
              if (Math.abs(x - px) < 2 && Math.abs(y - py) < 2) ctx.lineTo(v.X(x), v.Y(y)); else ctx.moveTo(v.X(x), v.Y(y));
            }
            px = x; py = y;
            if (k === k1) break;
          }
        }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  // The fluid: paint one pixel per cell, then scale up with smoothing. The
  // motes are two paths (slow and fast), two strokes.
  let fc = null, fg = null, img = null;
  function fluid(ctx, v, st, F, lut) {
    if (!fc) { fc = makeCanvas(F.nx, F.ny); fg = fc.getContext('2d'); img = fg.createImageData(F.nx, F.ny); }
    F.paint(img.data, st.dye, lut); fg.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(fc, v.X(0), v.Y(F.ny * F.h), F.W * v.s, F.ny * F.h * v.s);
    ctx.lineCap = 'round'; ctx.strokeStyle = K.themeById(st.theme).ink;
    for (let fast = 0; fast < 2; fast++) {
      ctx.globalAlpha = fast ? 0.42 : 0.16; ctx.lineWidth = Math.max(1, v.s * (fast ? 0.022 : 0.016)); ctx.beginPath();
      for (let k = 0; k < F.NM; k++) {
        const x = F.mx[k], y = F.my[k]; F.sample(x, y);
        const s2 = F.su * F.su + F.sv * F.sv;
        if (s2 < 0.04 || (s2 > 6) !== !!fast) continue;
        ctx.moveTo(v.X(x - F.su * 0.06), v.Y(y - F.sv * 0.06)); ctx.lineTo(v.X(x), v.Y(y));
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function frame(ctx, v, st, S, o) {
    const t = K.themeById(st.theme), cw = o.cw, ch = o.ch, s = v.s, lut = o.lut, aim = o.aim;
    colours(st, lut); colourIndex(st, S, lut);
    background(ctx, t, cw, ch, st.grid ? v : null, 1);
    // the box
    ctx.save();
    ctx.strokeStyle = t.wall; ctx.globalAlpha = 0.55; ctx.lineWidth = Math.max(1, s * 0.04);
    ctx.beginPath(); ctx.moveTo(v.X(0), v.Y(st.ceiling ? SM.H : SM.H * 0.15)); ctx.lineTo(v.X(0), v.Y(0)); ctx.lineTo(v.X(SM.W), v.Y(0)); ctx.lineTo(v.X(SM.W), v.Y(st.ceiling ? SM.H : SM.H * 0.15));
    if (st.ceiling) { ctx.moveTo(v.X(0), v.Y(SM.H)); ctx.lineTo(v.X(SM.W), v.Y(SM.H)); }
    ctx.stroke(); ctx.restore();
    ctx.fillStyle = t.dark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)'; ctx.fillRect(v.X(0), v.Y(0), SM.W * s, ch - v.Y(0));
    if (S.fluid && st.fluid) fluid(ctx, v, st, S.fluid, o.fluidLut);
    // pegs and bumpers
    for (const p of S.pegs) {
      const X = v.X(p.x), Y = v.Y(p.y), Rr = bucket(p.r * s);
      if (p.hit) { const G = Rr * (1.4 + 0.6 * p.hit); ctx.globalAlpha = 0.5 * p.hit; ctx.drawImage(art.glow(t.accent), X - G, Y - G, 2 * G, 2 * G); ctx.globalAlpha = 1; }
      ctx.drawImage(art.peg(Rr, !!p.bumper), X - Rr - 2, Y - Rr - 2);
    }
    if (S.tx && st.trail > 1) trails(ctx, v, S);
    // balls: a tint glow, the iron, then the heat of a fresh shot
    if (lut) {
      ctx.globalAlpha = 0.5;
      for (let i = 0; i < S.n; i++) { const G = Math.max(1.5, S.r[i] * s) * 2.2; ctx.drawImage(art.glow(cols[ci[i]]), v.X(S.x[i]) - G, v.Y(S.y[i]) - G, 2 * G, 2 * G); }
      ctx.globalAlpha = 1;
    }
    for (let i = 0; i < S.n; i++) { const Rr = bucket(S.r[i] * s); ctx.drawImage(art.ball(Rr, lut ? cols[ci[i]] : RIM), v.X(S.x[i]) - Rr - 1, v.Y(S.y[i]) - Rr - 1); }
    if (st.glow) {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < S.n; i++) {
        if (S.age[i] >= 0.7) continue;
        const G = Math.max(2, S.r[i] * s) * 1.7; ctx.globalAlpha = 0.8 * (1 - S.age[i] / 0.7);
        ctx.drawImage(art.glow('#ff7a26'), v.X(S.x[i]) - G, v.Y(S.y[i]) - G, 2 * G, 2 * G);
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    // bins
    if (S.bins.length) {
      ctx.strokeStyle = t.wall; ctx.globalAlpha = 0.6; ctx.lineWidth = Math.max(1, s * 0.05); ctx.beginPath();
      for (const bx of S.bins) { ctx.moveTo(v.X(bx), v.Y(0)); ctx.lineTo(v.X(bx), v.Y(S.binH)); }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    // cannons
    for (const c of S.cannons) { if (c.hopper) art.hopper(ctx, v, c); else art.cannon(ctx, v, c); }
    // the fling aim
    if (aim) { ctx.strokeStyle = t.accent; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.moveTo(v.X(aim.x0), v.Y(aim.y0)); ctx.lineTo(v.X(aim.x1), v.Y(aim.y1)); ctx.stroke(); ctx.setLineDash([]); }
    if (o.veil > 0) { ctx.fillStyle = t.bg; ctx.globalAlpha = o.veil; ctx.fillRect(0, 0, cw, ch); ctx.globalAlpha = 1; }
  }
  return { frame, get sprites() { return art.size; } };
}
