// ============================================================================
//  CANNONBALL 2D  ·  pages/cannonball-2d/art.js — cannons, iron shot, pegs
// ----------------------------------------------------------------------------
//  OUR ADDITION (davesgames.io, not upstream). All art is drawn by code into
//  cached sprites: a bronze barrel (cascabel, base ring, two reinforces,
//  chase, muzzle swell, trunnion), a wooden carriage, spoked wheels with
//  iron tyres, cast-iron balls, brass pegs and the Galton hopper. One light
//  for every object: from the upper left (LX, LY in screen axes). No DOM:
//  the caller passes a canvas factory.
//
//  grep -n targets: "export function makeArt", "function barrel",
//  "function carriage", "function wheel", "function ball", "function cannon"
// ============================================================================
import { CAN } from './sim.js';

const LX = -0.55, LY = -0.83;

export function makeArt(makeCanvas) {
  const cache = new Map();
  function sprite(key, w, hh, paint) {
    let c = cache.get(key);
    if (c) return c;
    if (cache.size > 500) cache.clear();
    c = makeCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(hh))); paint(c.getContext('2d')); cache.set(key, c);
    return c;
  }
  const disc = (g, x, y, r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const poly = (g, pts) => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < pts.length; k++) g.lineTo(pts[k][0], pts[k][1]); g.closePath(); };
  function lit(g, x, y, r, stops) {
    const gr = g.createRadialGradient(x + LX * r * 0.45, y + LY * r * 0.45, r * 0.05, x, y, r);
    stops.forEach((c, k) => gr.addColorStop(k / (stops.length - 1), c));
    return gr;
  }

  // radius in device px, in steps of 2 above 12 px (few sprites)
  const bucket = R => (R < 12 ? Math.max(2, Math.round(R)) : 2 * Math.round(R / 2));

  // ---- the cast-iron ball: dark body, one highlight, a rim light ----------
  // rim: the rim-light colour (the data colour when the balls are tinted)
  function ball(r, rim = '#7fb2ee') {
    return sprite('b' + r + rim, 2 * r + 2, 2 * r + 2, g => {
      const c = r + 1;
      disc(g, c, c, r, lit(g, c, c, r, ['#a7afba', '#565d68', '#2a2e36', '#15171c', '#0b0c10']));
      // casting pits
      let s = 9;
      for (let k = 0; k < Math.min(40, r * 2); k++) {
        s = (s * 48271) % 2147483647; const a = s % 628 / 100; s = (s * 48271) % 2147483647; const d = Math.sqrt(s / 2147483647) * r * 0.82;
        g.globalAlpha = 0.22; disc(g, c + Math.cos(a) * d, c + Math.sin(a) * d, Math.max(0.5, r * 0.045), k & 1 ? '#000000' : '#6b727d');
      }
      g.globalAlpha = 0.85; g.strokeStyle = rim; g.lineCap = 'round'; g.lineWidth = Math.max(1, r * 0.11);
      g.beginPath(); g.arc(c, c, r - g.lineWidth * 0.6, 0.02 * Math.PI, 0.6 * Math.PI); g.stroke();
      g.globalAlpha = 0.9; disc(g, c + LX * r * 0.55, c + LY * r * 0.55, Math.max(0.7, r * 0.13), '#eef3fa');
      g.globalAlpha = 1;
    });
  }
  function glow(col) {
    return sprite('g' + col, 64, 64, g => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
      disc(g, 32, 32, 32, gr);
    });
  }

  // ---- brass peg, or a red-capped bumper ----------------------------------
  function peg(r, bumper) {
    return sprite('p' + r + bumper, 2 * r + 8, 2 * r + 8, g => {
      const c = r + 2;
      g.globalAlpha = 0.45; disc(g, c + 3, c + 4, r, '#000000'); g.globalAlpha = 1;
      disc(g, c, c, r, lit(g, c, c, r, ['#fff0c4', '#d9ab55', '#8a6428', '#4a3414']));
      if (bumper) {
        disc(g, c, c, r * 0.72, '#2a1a10');
        disc(g, c, c, r * 0.62, lit(g, c, c, r * 0.62, ['#ffc2b0', '#e24a3a', '#8c1f1c', '#4a0d10']));
      } else {
        g.strokeStyle = '#6a4b1c'; g.lineWidth = Math.max(1, r * 0.1); g.beginPath(); g.arc(c, c, r * 0.55, 0, 7); g.stroke();
        disc(g, c, c, r * 0.28, lit(g, c, c, r * 0.28, ['#fff6d8', '#c79a48', '#5a4018']));
      }
    });
  }

  // ---- the barrel, baked at its elevation so the light stays put ----------
  // Profile in metres along the bore: [x, half width]. x = 0 is the trunnion.
  const PROFILE = [[-0.55, 0.3], [-0.45, 0.32], [-0.43, 0.285], [0.02, 0.265], [0.03, 0.29], [0.1, 0.29], [0.11, 0.25],
    [0.48, 0.23], [0.49, 0.26], [0.56, 0.26], [0.57, 0.215], [1.0, 0.18], [1.01, 0.195], [1.1, 0.235], [CAN.muzzle, 0.225]];
  function barrel(s, deg, dir) {
    const R = Math.ceil(CAN.muzzle * s + 0.3 * s);
    return sprite(`br${s.toFixed(1)}:${deg}:${dir}`, 2 * R, 2 * R, g => {
      const a = deg * Math.PI / 180;
      // which side of the tube faces the light (+1 top, -1 bottom)
      const face = Math.max(-1, Math.min(1, 1.3 * ((-dir * Math.sin(a)) * LX + (-Math.cos(a)) * LY)));
      g.translate(R, R); g.scale(dir, 1); g.rotate(-a);
      const m = v => v * s, hi = 0.5 - 0.27 * face;
      const gr = g.createLinearGradient(0, -m(0.3), 0, m(0.3));
      gr.addColorStop(0, '#5a3a17'); gr.addColorStop(Math.max(0.05, hi - 0.18), '#a9762f'); gr.addColorStop(hi, '#ffe2a0');
      gr.addColorStop(Math.min(0.95, hi + 0.18), '#b07c31'); gr.addColorStop(1, '#33200c');
      // cascabel: neck and knob
      g.fillStyle = gr; poly(g, [[m(-0.66), -m(0.07)], [m(-0.53), -m(0.11)], [m(-0.53), m(0.11)], [m(-0.66), m(0.07)]]); g.fill();
      disc(g, m(-0.7), 0, m(0.1), lit(g, m(-0.7), 0, m(0.1), ['#ffe2a0', '#a9762f', '#3a250e']));
      // tube
      const pts = PROFILE.map(p => [m(p[0]), -m(p[1])]).concat(PROFILE.slice().reverse().map(p => [m(p[0]), m(p[1])]));
      g.fillStyle = gr; poly(g, pts); g.fill();
      g.strokeStyle = 'rgba(20,10,2,0.75)'; g.lineWidth = Math.max(1, m(0.018)); g.stroke();
      // ring edges
      for (const [x, w] of [[-0.43, 0.3], [0.03, 0.29], [0.11, 0.27], [0.49, 0.26], [0.57, 0.23], [1.01, 0.19], [1.12, 0.23]]) {
        g.strokeStyle = 'rgba(40,22,4,0.7)'; g.lineWidth = Math.max(1, m(0.022)); g.beginPath(); g.moveTo(m(x), -m(w)); g.lineTo(m(x), m(w)); g.stroke();
        g.strokeStyle = 'rgba(255,230,170,0.35)'; g.lineWidth = Math.max(1, m(0.01)); g.beginPath(); g.moveTo(m(x + 0.025), -m(w)); g.lineTo(m(x + 0.025), m(w)); g.stroke();
      }
      // muzzle face and bore
      g.fillStyle = '#6b4a1d'; g.beginPath(); g.ellipse(m(CAN.muzzle), 0, m(0.05), m(0.225), 0, 0, 7); g.fill();
      g.fillStyle = '#0c0806'; g.beginPath(); g.ellipse(m(CAN.muzzle), 0, m(0.032), m(0.15), 0, 0, 7); g.fill();
      // trunnion and its cap
      disc(g, 0, 0, m(0.12), lit(g, 0, 0, m(0.12), ['#ffe6ae', '#a9762f', '#2e1d0a']));
      disc(g, 0, 0, m(0.055), '#2b2d33');
    });
  }

  // ---- the wooden carriage (dir: +1 faces right) --------------------------
  function carriage(s, dir) {
    const R = Math.ceil(1.5 * s);
    return sprite(`ca${s.toFixed(1)}:${dir}`, 2 * R, 2 * R, g => {
      g.translate(R, R);
      const m = (x, y) => [dir * x * s, -y * s];   // metres from the trunnion, y up
      const floor = -CAN.y;
      const cheek = [m(-0.14, 0.1), m(0.2, 0.1), m(0.36, -0.14), m(0.3, -0.42), m(-0.2, -0.46), m(-1.02, floor), m(-1.24, floor), m(-1.22, floor + 0.12), m(-0.58, -0.08)];
      const gr = g.createLinearGradient(0, -0.1 * s, 0, 0.85 * s);
      gr.addColorStop(0, '#a66c3a'); gr.addColorStop(0.45, '#6d4122'); gr.addColorStop(1, '#3a2112');
      g.fillStyle = gr; poly(g, cheek); g.fill();
      g.strokeStyle = '#1d0f06'; g.lineWidth = Math.max(1, 0.025 * s); g.stroke();
      // grain
      g.strokeStyle = 'rgba(30,14,4,0.45)'; g.lineWidth = Math.max(1, 0.012 * s);
      for (let k = 0; k < 5; k++) { g.beginPath(); const [x0, y0] = m(-0.02 - 0.09 * k, -0.02 - 0.05 * k), [x1, y1] = m(-0.75 - 0.08 * k, -0.52 - 0.05 * k); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
      // iron straps, bolts and the trail ring
      g.strokeStyle = '#3b3f48'; g.lineWidth = Math.max(1, 0.06 * s);
      for (const [a, b] of [[[0.2, 0.1], [0.31, -0.4]], [[-0.52, -0.12], [-0.3, -0.48]], [[-0.98, -0.52], [-0.9, -0.75]]]) { g.beginPath(); g.moveTo(...m(...a)); g.lineTo(...m(...b)); g.stroke(); }
      for (const p of [[0.22, 0.0], [0.29, -0.32], [-0.5, -0.17], [-0.34, -0.42], [-0.96, -0.6], [-0.92, -0.71]]) { const [x, y] = m(...p); disc(g, x, y, Math.max(0.8, 0.028 * s), '#aeb4bf'); }
      g.strokeStyle = '#4a4f59'; g.lineWidth = Math.max(1, 0.035 * s); g.beginPath(); const [tx, ty] = m(-1.27, floor + 0.11); g.arc(tx, ty, 0.07 * s, 0, 7); g.stroke();
    });
  }

  // ---- a spoked wheel; it turns as the gun rolls --------------------------
  function wheel(s) {
    const r = CAN.wheel * s, c = Math.ceil(r) + 2;
    return sprite('wh' + s.toFixed(1), 2 * c, 2 * c, g => {
      g.translate(c, c);
      g.strokeStyle = '#8d5a30'; g.lineCap = 'butt';
      for (let k = 0; k < 10; k++) {
        g.save(); g.rotate(k * Math.PI / 5);
        g.fillStyle = '#8a5730'; poly(g, [[0, -0.055 * s], [r * 0.86, -0.03 * s], [r * 0.86, 0.03 * s], [0, 0.055 * s]]); g.fill();
        g.strokeStyle = '#2c170a'; g.lineWidth = Math.max(1, 0.01 * s); g.stroke(); g.restore();
      }
      // felloe and iron tyre
      g.strokeStyle = '#6b4020'; g.lineWidth = 0.1 * s; g.beginPath(); g.arc(0, 0, r - 0.1 * s, 0, 7); g.stroke();
      g.strokeStyle = '#3a3e46'; g.lineWidth = 0.065 * s; g.beginPath(); g.arc(0, 0, r - 0.033 * s, 0, 7); g.stroke();
      for (let k = 0; k < 10; k++) { const a = (k + 0.5) * Math.PI / 5; disc(g, Math.cos(a) * (r - 0.035 * s), Math.sin(a) * (r - 0.035 * s), Math.max(0.7, 0.018 * s), '#b9bfc9'); }
      // hub
      disc(g, 0, 0, 0.13 * s, lit(g, 0, 0, 0.13 * s, ['#b47f4c', '#6b4020', '#2c170a']));
      disc(g, 0, 0, 0.06 * s, lit(g, 0, 0, 0.06 * s, ['#e4e8ee', '#6a707c', '#23262d']));
    });
  }

  function flash(s) {
    const R = Math.ceil(0.9 * s);
    return sprite('fl' + s.toFixed(1), 2 * R, 2 * R, g => {
      const gr = g.createRadialGradient(R, R, 0, R, R, R);
      gr.addColorStop(0, 'rgba(255,250,225,1)'); gr.addColorStop(0.3, 'rgba(255,190,80,0.85)'); gr.addColorStop(1, 'rgba(255,90,20,0)');
      g.fillStyle = gr;
      const pts = []; for (let k = 0; k < 18; k++) { const a = k * Math.PI / 9, r = R * (k % 2 ? 0.34 : Math.cos(a) > 0.5 ? 1 : 0.6); pts.push([R + Math.cos(a) * r, R + Math.sin(a) * r * 0.7]); }
      poly(g, pts); g.fill();
    });
  }

  // One cannon in world view v. c = { x, y, dir, recoil, aim (deg) }.
  function cannon(ctx, v, c) {
    const s = v.s, back = 0.12 * c.recoil * c.recoil, x = c.x - c.dir * back, X = v.X(x), Y = v.Y(c.y), deg = Math.round(c.aim);
    ctx.globalAlpha = 0.4; ctx.drawImage(glow('#000000'), X - 1.5 * s, v.Y(0) - 0.14 * s, 2.4 * s, 0.28 * s); ctx.globalAlpha = 1;
    const ca = carriage(s, c.dir); ctx.drawImage(ca, X - ca.width / 2, Y - ca.height / 2);
    const br = barrel(s, deg, c.dir); ctx.drawImage(br, X - br.width / 2, Y - br.height / 2);
    const wh = wheel(s), wx = v.X(x + c.dir * CAN.wheelX), wy = v.Y(CAN.wheel);
    ctx.save(); ctx.translate(wx, wy); ctx.rotate(-c.dir * back / CAN.wheel); ctx.drawImage(wh, -wh.width / 2, -wh.height / 2); ctx.restore();
    // the light on the tyre does not turn with the wheel
    ctx.strokeStyle = 'rgba(230,238,255,0.4)'; ctx.lineWidth = Math.max(1, 0.02 * s); ctx.beginPath(); ctx.arc(wx, wy, (CAN.wheel - 0.02) * s, 1.05 * Math.PI, 1.6 * Math.PI); ctx.stroke();
    if (c.recoil > 0.6) {
      const a = deg * Math.PI / 180, f = (c.recoil - 0.6) / 0.4, fl = flash(s);
      ctx.save(); ctx.translate(v.X(x + c.dir * CAN.muzzle * Math.cos(a)), v.Y(c.y + CAN.muzzle * Math.sin(a))); ctx.scale(c.dir, 1); ctx.rotate(-a);
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = f; const k = 1.3 - 0.4 * f;
      ctx.drawImage(fl, -fl.width * 0.3 * k, -fl.height * 0.5 * k, fl.width * k, fl.height * k); ctx.restore();
    }
  }

  // The Galton hopper: a riveted iron funnel on a brass lip.
  function hopper(ctx, v, c) {
    const s = v.s, w = Math.ceil(2.2 * s), hh = Math.ceil(1.1 * s);
    const sp = sprite('ho' + s.toFixed(1), w, hh, g => {
      const m = w / 2;
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, '#232730'); gr.addColorStop(0.3, '#8b93a1'); gr.addColorStop(0.55, '#4a505c'); gr.addColorStop(1, '#171a20');
      g.fillStyle = gr; poly(g, [[m - 0.95 * s, 0.1 * s], [m + 0.95 * s, 0.1 * s], [m + 0.3 * s, 0.8 * s], [m + 0.3 * s, 1.08 * s], [m - 0.3 * s, 1.08 * s], [m - 0.3 * s, 0.8 * s]]); g.fill();
      g.fillStyle = '#c89a4a'; g.fillRect(m - 1.02 * s, 0.02 * s, 2.04 * s, 0.14 * s); g.fillRect(m - 0.34 * s, 0.78 * s, 0.68 * s, 0.08 * s);
      for (let k = -5; k <= 5; k++) disc(g, m + k * 0.17 * s, 0.09 * s, Math.max(0.7, 0.03 * s), '#4a3414');
    });
    ctx.drawImage(sp, v.X(c.x) - w / 2, v.Y(c.y) - 0.75 * s);
  }

  return { bucket, ball, glow, peg, cannon, hopper, clear: () => cache.clear(), get size() { return cache.size; } };
}
