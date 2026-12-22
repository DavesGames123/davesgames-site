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
//  grep -n targets: "export function makeRenderer", "function trails", "function backdrop", "function preview",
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

  // The static layer: sky, stone floor, grid, bins and the iron-bound box.
  // It is painted again only when the view, the theme or the box changes.
  let back = null, backKey = '', paints = 0;
  function backdrop(v, st, S, t, cw, ch) {
    const key = [cw, ch, v.s.toFixed(3), v.ox.toFixed(1), v.oy.toFixed(1), t.id, st.grid, st.ceiling, S.bins.length, S.binH].join();
    if (key === backKey) return back;
    backKey = key; paints++;
    if (!back || back.width !== cw || back.height !== ch) back = makeCanvas(cw, ch);
    const g = back.getContext('2d'), s = v.s, x0 = v.X(0), x1 = v.X(SM.W), y0 = v.Y(0), y1 = v.Y(SM.H);
    background(g, t, cw, ch, st.grid ? v : null, 1);
    const sky = g.createRadialGradient((x0 + x1) / 2, y0, 0, (x0 + x1) / 2, y0, (x1 - x0) * 0.65);
    sky.addColorStop(0, t.dark ? 'rgba(217,150,90,0.13)' : 'rgba(255,255,255,0.3)'); sky.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sky; g.fillRect(x0, y1, x1 - x0, y0 - y1);
    // stone floor: two courses of blocks
    const fl = g.createLinearGradient(0, y0, 0, y0 + 1.3 * s);
    fl.addColorStop(0, '#34333a'); fl.addColorStop(1, t.bg);
    g.fillStyle = fl; g.fillRect(0, y0, cw, ch - y0);
    g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = Math.max(1, 0.035 * s); g.beginPath();
    for (let row = 0; row < 3; row++) {
      const a = y0 + row * 0.45 * s;
      g.moveTo(0, a + 0.45 * s); g.lineTo(cw, a + 0.45 * s);
      for (let x = x0 - 12 * s + row * 0.6 * s; x < cw; x += 1.25 * s) { g.moveTo(x, a); g.lineTo(x, a + 0.45 * s); }
    }
    g.stroke();
    g.fillStyle = 'rgba(255,224,170,0.35)'; g.fillRect(0, y0, cw, Math.max(1, 0.025 * s));
    // the box: iron uprights with brass rivets; a full frame with a ceiling
    const w = 0.14 * s, top = st.ceiling ? y1 : v.Y(SM.H * 0.42);
    const iron = (x, y, ww, hh, across) => {
      const gr = across ? g.createLinearGradient(0, y, 0, y + hh) : g.createLinearGradient(x, 0, x + ww, 0);
      gr.addColorStop(0, '#6b727f'); gr.addColorStop(0.35, '#3a3f49'); gr.addColorStop(1, '#14161b');
      g.fillStyle = gr; g.fillRect(x, y, ww, hh);
    };
    const rivet = (x, y) => { g.fillStyle = '#c89a4a'; g.beginPath(); g.arc(x, y, Math.max(1, 0.035 * s), 0, 7); g.fill(); };
    for (const x of [x0 - w, x1]) { iron(x, top, w, y0 - top, false); for (let y = y0 - 0.3 * s; y > top; y -= 0.9 * s) rivet(x + w / 2, y); }
    if (st.ceiling) { iron(x0 - w, y1 - w, x1 - x0 + 2 * w, w, true); for (let x = x0 + 0.5 * s; x < x1; x += 1.5 * s) rivet(x, y1 - w / 2); }
    for (const bx of S.bins) { const x = v.X(bx), hh = S.binH * s; iron(x - 0.04 * s, y0 - hh, 0.08 * s, hh, false); rivet(x, y0 - hh); }
    return back;
  }

  // The fling preview: the ball, the arc it will take without air, the speed.
  function preview(ctx, v, st, aim, t) {
    const k = 3.2, cl = a => Math.max(-30, Math.min(30, a));
    const vx = cl((aim.x0 - aim.x1) * k), vy = cl((aim.y0 - aim.y1) * k), s = v.s;
    ctx.strokeStyle = t.accent; ctx.lineWidth = Math.max(1, 0.025 * s); ctx.globalAlpha = 0.6;
    ctx.beginPath(); ctx.moveTo(v.X(aim.x0), v.Y(aim.y0)); ctx.lineTo(v.X(aim.x1), v.Y(aim.y1)); ctx.stroke();
    ctx.fillStyle = t.ink;
    for (let i = 1; i <= 24; i++) {
      const q = i * 0.05, x = aim.x0 + (vx + 0.5 * st.wind * q) * q, y = aim.y0 + (vy - 0.5 * st.g * q) * q;
      if (x < 0 || x > SM.W || y < 0) break;
      ctx.globalAlpha = 0.85 * (1 - i / 26); ctx.beginPath(); ctx.arc(v.X(x), v.Y(y), Math.max(1, 0.045 * s), 0, 7); ctx.fill();
    }
    const R = bucket(Math.max(0.05, st.r) * s);
    ctx.globalAlpha = 0.75; ctx.drawImage(art.ball(R, t.accent), v.X(aim.x0) - R - 1, v.Y(aim.y0) - R - 1);
    ctx.globalAlpha = 1; ctx.font = `${Math.round(Math.max(11, 0.24 * s))}px ui-monospace, Menlo, monospace`;
    ctx.fillText(`${Math.hypot(vx, vy).toFixed(1)} m/s`, v.X(aim.x0) + R + 6, v.Y(aim.y0) - R - 4);
  }

  // The key for data colouring: the colour ramp with its range.
  const LEGEND = { speed: ['speed', '0', '24 m/s'], height: ['height', '0', `${SM.H} m`], energy: ['energy per mass', '0', '288 J/kg'] };
  function legend(ctx, v, st, t) {
    const [name, lo, hi] = LEGEND[st.colorBy], s = v.s, w = 3.2 * s, x = v.X(SM.W / 2) - w / 2, y = v.Y(SM.H) + 0.45 * s;
    for (let k = 0; k < NC; k++) { ctx.fillStyle = cols[k]; ctx.fillRect(x + w * k / NC, y, w / NC + 1, 0.11 * s); }
    ctx.fillStyle = t.ink; ctx.globalAlpha = 0.75; ctx.font = `${Math.round(Math.max(10, 0.22 * s))}px ui-monospace, Menlo, monospace`;
    ctx.textAlign = 'center'; ctx.fillText(name, x + w / 2, y - 0.1 * s);
    ctx.textAlign = 'right'; ctx.fillText(lo, x - 6, y + 0.13 * s);
    ctx.textAlign = 'left'; ctx.fillText(hi, x + w + 6, y + 0.13 * s);
    ctx.globalAlpha = 1;
  }

  function frame(ctx, v, st, S, o) {
    const t = K.themeById(st.theme), cw = o.cw, ch = o.ch, s = v.s, lut = o.lut, aim = o.aim;
    colours(st, lut); colourIndex(st, S, lut);
    ctx.drawImage(backdrop(v, st, S, t, cw, ch), 0, 0);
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
    // cannons
    for (const c of S.cannons) { if (c.hopper) art.hopper(ctx, v, c); else art.cannon(ctx, v, c); }
    if (lut) legend(ctx, v, st, t);
    if (aim) preview(ctx, v, st, aim, t);
    if (o.veil > 0) { ctx.fillStyle = t.bg; ctx.globalAlpha = o.veil; ctx.fillRect(0, 0, cw, ch); ctx.globalAlpha = 1; }
  }
  return { frame, get sprites() { return art.size; }, get backPaints() { return paints; } };
}
