// ============================================================================
//  ZIGZAG NEEDLEPOINT  ·  render.js — draw stitches on a canvas context or as SVG
// ----------------------------------------------------------------------------
//  Needs only a 2D context object (or none, for the SVG string), so node can
//  test it with a recording mock. Our own code.
//
//  GREP MAP
//    grep -n 'drawFabric'      mesh canvas: ground, thread lines, holes
//    grep -n 'drawStitches'    each stitch as a shaded, plied thread
//    grep -n 'stitchesToSvg'   the same picture as an SVG string
// ============================================================================
import { shade } from './stitch.js';

export function drawFabric(ctx, gw, gh, cell, ox, oy, canvasColor, showMesh = true) {
  const pad = cell * 0.6;
  ctx.fillStyle = canvasColor.bg;
  ctx.fillRect(ox - pad, oy - pad, gw * cell + 2 * pad, gh * cell + 2 * pad);
  if (!showMesh) return;
  ctx.strokeStyle = canvasColor.line;
  ctx.lineWidth = Math.max(1, cell * 0.12);
  ctx.lineCap = 'butt';
  ctx.beginPath();
  for (let i = 0; i <= gw; i++) { ctx.moveTo(ox + i * cell, oy - pad); ctx.lineTo(ox + i * cell, oy + gh * cell + pad); }
  for (let j = 0; j <= gh; j++) { ctx.moveTo(ox - pad, oy + j * cell); ctx.lineTo(ox + gw * cell + pad, oy + j * cell); }
  ctx.stroke();
  if (cell >= 6) {
    ctx.fillStyle = shade(canvasColor.bg, canvasColor.bg < '#808080' ? 0.25 : -0.45);
    const r = Math.max(0.8, cell * 0.075);
    ctx.beginPath();
    for (let j = 0; j <= gh; j++) for (let i = 0; i <= gw; i++) {
      ctx.moveTo(ox + i * cell + r, oy + j * cell);
      ctx.arc(ox + i * cell, oy + j * cell, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}

// stitches: from layoutStitches; palette: array of hex strings.
export function drawStitches(ctx, stitches, palette, cell, ox, oy) {
  ctx.lineCap = 'round';
  const cache = palette.map(h => ({ dark: shade(h, -0.45), mid: h, light: shade(h, 0.4) }));
  const ply = cell >= 7;
  for (const s of stitches) {
    const col = cache[s.c];
    const x1 = ox + s.x1 * cell, y1 = oy + s.y1 * cell, x2 = ox + s.x2 * cell, y2 = oy + s.y2 * cell;
    const wpx = Math.max(1, s.w * cell);
    // shadow edge, then body
    ctx.strokeStyle = col.dark;
    ctx.lineWidth = wpx + Math.max(1, cell * 0.1);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = col.mid;
    ctx.lineWidth = wpx;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    if (ply) {
      // a lit ply along the thread, offset to one side
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len, off = wpx * 0.2;
      const sh = wpx * 0.1; // shorten so the round caps do not stick out
      const ux = dx / len * sh, uy = dy / len * sh;
      ctx.strokeStyle = col.light;
      ctx.lineWidth = Math.max(1, wpx * 0.22);
      ctx.beginPath(); ctx.moveTo(x1 + nx * off + ux, y1 + ny * off + uy); ctx.lineTo(x2 + nx * off - ux, y2 + ny * off - uy); ctx.stroke();
      ctx.strokeStyle = col.dark;
      ctx.lineWidth = Math.max(1, wpx * 0.12);
      ctx.beginPath(); ctx.moveTo(x1 - nx * off + ux, y1 - ny * off + uy); ctx.lineTo(x2 - nx * off - ux, y2 - ny * off - uy); ctx.stroke();
    }
  }
}

const f1 = v => Math.round(v * 100) / 100;

// SVG string of canvas + stitches. size: pixels per cell.
export function stitchesToSvg(stitches, palette, gw, gh, cell, canvasColor, showMesh = true, size = null) {
  const pad = cell * 0.6, W = gw * cell + 2 * pad, H = gh * cell + 2 * pad;
  const p = [];
  p.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f1(W)} ${f1(H)}" width="${size ? size.w : f1(W)}" height="${size ? size.h : f1(H)}">`);
  p.push(`<rect width="${f1(W)}" height="${f1(H)}" fill="${canvasColor.bg}"/>`);
  if (showMesh) {
    let d = '';
    for (let i = 0; i <= gw; i++) d += `M${f1(pad + i * cell)} 0V${f1(H)}`;
    for (let j = 0; j <= gh; j++) d += `M0 ${f1(pad + j * cell)}H${f1(W)}`;
    p.push(`<path d="${d}" stroke="${canvasColor.line}" stroke-width="${f1(Math.max(1, cell * 0.12))}" fill="none"/>`);
  }
  const cache = palette.map(h => ({ dark: shade(h, -0.45), mid: h, light: shade(h, 0.4) }));
  p.push('<g stroke-linecap="round" fill="none">');
  for (const s of stitches) {
    const c = cache[s.c];
    const a = `${f1(pad + s.x1 * cell)} ${f1(pad + s.y1 * cell)}L${f1(pad + s.x2 * cell)} ${f1(pad + s.y2 * cell)}`;
    const wpx = Math.max(1, s.w * cell);
    p.push(`<path d="M${a}" stroke="${c.dark}" stroke-width="${f1(wpx + cell * 0.1)}"/>`);
    p.push(`<path d="M${a}" stroke="${c.mid}" stroke-width="${f1(wpx)}"/>`);
    const dx = s.x2 - s.x1, dy = s.y2 - s.y1, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len * wpx * 0.2, ny = dx / len * wpx * 0.2, sh = wpx * 0.1 / len;
    const l = `M${f1(pad + s.x1 * cell + nx + dx * cell * sh)} ${f1(pad + s.y1 * cell + ny + dy * cell * sh)}L${f1(pad + s.x2 * cell + nx - dx * cell * sh)} ${f1(pad + s.y2 * cell + ny - dy * cell * sh)}`;
    p.push(`<path d="${l}" stroke="${c.light}" stroke-width="${f1(Math.max(1, wpx * 0.22))}"/>`);
  }
  p.push('</g></svg>');
  return p.join('\n');
}
