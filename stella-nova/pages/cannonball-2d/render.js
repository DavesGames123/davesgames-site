// ============================================================================
//  CANNONBALL 2D  ·  pages/cannonball-2d/render.js — the canvas renderer
// ----------------------------------------------------------------------------
//  OUR ADDITION (davesgames.io, not upstream). No DOM: main.js passes a
//  canvas factory, so node can test it with a stub.
//
//  Speed rules: no gradient and no colour string is made per ball per
//  frame. Balls, glows and pegs are sprites drawn once and then copied with
//  drawImage. Trails are batched: one path per colour and age band.
//
//  grep -n targets: "export function makeRenderer", "function sprite",
//  "function trails",
//  "function fluid", "function frame"
// ============================================================================
import * as SM from './sim.js';
import { core as K } from '../../widgets/sim-kit/ui.js';
import { background, lutColor } from '../../widgets/sim-kit/page2d.js';

const NC = 16, BANDS = 6;

export function makeRenderer(makeCanvas) {
  const cache = new Map();
  function sprite(key, size, paint) {
    let c = cache.get(key);
    if (c) return c;
    if (cache.size > 400) cache.clear();
    c = makeCanvas(size, size); paint(c.getContext('2d'), size / 2); cache.set(key, c);
    return c;
  }
  const disc = (g, c, r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(c, c, r, 0, 7); g.fill(); };
  const ballSprite = (col, r) => sprite('b' + col + r, 2 * r + 2, (g, c) => {
    const gr = g.createRadialGradient(c - r * 0.35, c - r * 0.4, r * 0.1, c, c, r);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.25, col); gr.addColorStop(1, col);
    disc(g, c, r, gr);
  });
  const glowSprite = col => sprite('g' + col, 64, (g, c) => {
    const gr = g.createRadialGradient(c, c, 0, c, c, c);
    gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    disc(g, c, c, gr);
  });
  const pegSprite = (col, r, dark) => sprite('p' + col + r + dark, 2 * r + 2, (g, c) => {
    const gr = g.createRadialGradient(c - r * 0.35, c - r * 0.35, r * 0.1, c, c, r);
    gr.addColorStop(0, col); gr.addColorStop(1, dark ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.35)');
    disc(g, c, r, gr);
  });
  // radius in device px, in steps of 2 above 12 px (few sprites)
  const bucket = R => (R < 12 ? Math.max(2, Math.round(R)) : 2 * Math.round(R / 2));

  let cols = [], colKey = '';
  function colours(st, lut) {
    const key = lut ? 'l' + st.cmap : 'p' + st.palette;
    if (key !== colKey) {
      colKey = key; cache.clear();
      cols = lut ? Array.from({ length: NC }, (_, k) => lutColor(lut, 0.12 + 0.88 * k / (NC - 1))) : K.paletteColors(st.palette);
    }
  }
  let ci = new Uint8Array(160);
  function colourIndex(st, S, lut) {
    if (ci.length < S.n) ci = new Uint8Array(S.cap);
    for (let i = 0; i < S.n; i++) {
      if (!lut) { ci[i] = S.c[i] % cols.length; continue; }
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
        ctx.globalAlpha = 0.45 * f; ctx.lineWidth = Math.max(1, rm * v.s * 0.7 * f);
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
      if (p.hit) { const G = Rr * (1.4 + 0.6 * p.hit); ctx.globalAlpha = 0.5 * p.hit; ctx.drawImage(glowSprite(t.accent), X - G, Y - G, 2 * G, 2 * G); ctx.globalAlpha = 1; }
      ctx.drawImage(pegSprite(p.bumper ? t.accent : t.wall, Rr, t.dark), X - Rr - 1, Y - Rr - 1);
    }
    if (S.tx && st.trail > 1) trails(ctx, v, S);
    // balls
    if (st.glow) {
      ctx.globalAlpha = 0.35;
      for (let i = 0; i < S.n; i++) { const G = Math.max(1.5, S.r[i] * s) * 3; ctx.drawImage(glowSprite(cols[ci[i]]), v.X(S.x[i]) - G, v.Y(S.y[i]) - G, 2 * G, 2 * G); }
      ctx.globalAlpha = 1;
    }
    for (let i = 0; i < S.n; i++) { const Rr = bucket(S.r[i] * s); ctx.drawImage(ballSprite(cols[ci[i]], Rr), v.X(S.x[i]) - Rr - 1, v.Y(S.y[i]) - Rr - 1); }
    // bins
    if (S.bins.length) {
      ctx.strokeStyle = t.wall; ctx.globalAlpha = 0.6; ctx.lineWidth = Math.max(1, s * 0.05); ctx.beginPath();
      for (const bx of S.bins) { ctx.moveTo(v.X(bx), v.Y(0)); ctx.lineTo(v.X(bx), v.Y(S.binH)); }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    // cannons
    for (const c of S.cannons) {
      if (c.hopper) {
        const X = v.X(c.x), Y = v.Y(c.y), w = 0.9 * s;
        ctx.fillStyle = t.wall; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.moveTo(X - w, Y - 0.6 * s); ctx.lineTo(X + w, Y - 0.6 * s); ctx.lineTo(X + 0.25 * s, Y + 0.1 * s); ctx.lineTo(X - 0.25 * s, Y + 0.1 * s); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
        continue;
      }
      const a = st.angle * Math.PI / 180, X = v.X(c.x), Y = v.Y(c.y), Ln = 1.1 * s * (1 - 0.15 * c.recoil), Wd = 0.34 * s;
      ctx.save(); ctx.translate(X, Y); ctx.scale(c.dir, 1); ctx.rotate(-a);
      ctx.fillStyle = t.wall; ctx.globalAlpha = 0.9; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(-0.2 * s, -Wd / 2, Ln, Wd, Wd / 2); else ctx.rect(-0.2 * s, -Wd / 2, Ln, Wd); ctx.fill();
      if (c.recoil > 0.3) { ctx.fillStyle = t.accent; ctx.globalAlpha = c.recoil * 0.5; ctx.beginPath(); ctx.arc(Ln + Wd * 0.3, 0, Wd * 0.45 * (1 + c.recoil), 0, 7); ctx.fill(); }
      ctx.restore();
      ctx.fillStyle = t.wall; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.arc(X, Y, 0.36 * s, Math.PI, 0); ctx.fill(); ctx.globalAlpha = 1;
    }
    // the fling aim
    if (aim) { ctx.strokeStyle = t.accent; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.moveTo(v.X(aim.x0), v.Y(aim.y0)); ctx.lineTo(v.X(aim.x1), v.Y(aim.y1)); ctx.stroke(); ctx.setLineDash([]); }
    if (o.veil > 0) { ctx.fillStyle = t.bg; ctx.globalAlpha = o.veil; ctx.fillRect(0, 0, cw, ch); ctx.globalAlpha = 1; }
  }
  return { frame, get sprites() { return cache.size; } };
}
