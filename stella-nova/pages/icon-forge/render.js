// Icon Forge renderer: DOM-free ES module (node + browser). Original geometry only.
export const STYLES = ['outline', 'solid', 'duotone', 'gradient', 'glossy', 'flat', 'pixel', 'handdrawn'];
export const STYLE_LABELS = {
  outline: 'Outline', solid: 'Solid', duotone: 'Duotone', gradient: 'Gradient',
  glossy: 'Glossy tile', flat: 'Flat colour', pixel: 'Pixel', handdrawn: 'Hand-drawn',
};
const MONO = new Set(['outline', 'solid', 'duotone', 'pixel', 'handdrawn']);

const n = (v) => String(Math.round(v * 100) / 100);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
const HEX = /^#[0-9a-fA-F]{6}/;

// ---------- params ----------
export function defaultParams(styleId) {
  const style = STYLES.includes(styleId) ? styleId : 'outline';
  return {
    style, grid: 24, stroke: 1.75, radius: 2,
    tone1: '#4f46e5', tone2: '#a5b4fc',
    palette: ['#4f46e5', '#06b6d4', '#f59e0b', '#ef4444'],
    mode: 'light', seed: 7,
  };
}

const STARTER_STYLE = {
  outline: 'outline', solid: 'solid', 'duotone-filled': 'duotone', duotone: 'duotone',
  'soft-3d-gradient': 'gradient', 'app-icon-glossy': 'glossy', 'flat-color': 'flat',
  pixel: 'pixel', 'hand-drawn': 'handdrawn',
};

function collectColors(obj, out) {
  if (typeof obj === 'string') { if (HEX.test(obj)) out.push(obj.slice(0, 7)); return; }
  if (Array.isArray(obj)) { obj.forEach((o) => collectColors(o, out)); return; }
  if (obj && typeof obj === 'object') Object.values(obj).forEach((o) => collectColors(o, out));
}

export function paramsFromStarter(starter, styleId) {
  const j = starter || {};
  const s = j.style || {};
  const id = STYLES.includes(styleId) ? styleId : (STARTER_STYLE[s.name] || STARTER_STYLE[j.name] || 'outline');
  const p = defaultParams(id);
  const st = s.stroke;
  const sw = num(st && typeof st === 'object' ? st.width : st, null);
  if (sw !== null) p.stroke = clamp(sw, 0.5, 4);
  const r = s.radius;
  const rv = num(r && typeof r === 'object' ? r.outer : r, null);
  if (rv !== null) p.radius = clamp(rv, 0, 12);
  if (id === 'pixel' && num(s.grid, 0) >= 8) p.grid = clamp(Math.round(s.grid), 8, 48);
  const pal = s.palette || {};
  const mode = pal.light ? 'light' : pal.dark ? 'dark' : 'light';
  p.mode = mode;
  const def = (pal[mode] && pal[mode].default) || {};
  const cols = [];
  collectColors(def, cols);
  const uniq = [...new Set(cols)].filter((c) => c.toLowerCase() !== '#ffffff');
  if (uniq[0]) p.tone1 = uniq[0];
  if (uniq[1]) p.tone2 = uniq[1];
  if (uniq.length >= 2) {
    const pl = uniq.slice(0, 4);
    while (pl.length < 4) pl.push(p.palette[pl.length]);
    p.palette = pl;
  }
  return p;
}

// ---------- geometry ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const isClosed = (s) => s.t === 'circle' || s.t === 'rect' || (s.t === 'poly' && s.closed);

function arcPt(s, a) {
  const r = (a * Math.PI) / 180;
  return [s.cx + s.r * Math.cos(r), s.cy + s.r * Math.sin(r)];
}
function shapeD(s) {
  if (s.t === 'line') return `M${n(s.x1)} ${n(s.y1)}L${n(s.x2)} ${n(s.y2)}`;
  if (s.t === 'poly') return 'M' + s.pts.map((p) => `${n(p[0])} ${n(p[1])}`).join('L') + (s.closed ? 'Z' : '');
  if (s.t === 'arc') {
    const span = s.a1 - s.a0;
    if (Math.abs(span) >= 360) return circleD(s.cx, s.cy, s.r);
    const a = arcPt(s, s.a0), b = arcPt(s, s.a1);
    return `M${n(a[0])} ${n(a[1])}A${n(s.r)} ${n(s.r)} 0 ${Math.abs(span) > 180 ? 1 : 0} ${span > 0 ? 1 : 0} ${n(b[0])} ${n(b[1])}`;
  }
  if (s.t === 'circle') return circleD(s.cx, s.cy, s.r);
  if (s.t === 'rect') {
    const rx = clamp(s.rx || 0, 0, Math.min(s.w, s.h) / 2), { x, y, w, h } = s;
    if (!rx) return `M${n(x)} ${n(y)}H${n(x + w)}V${n(y + h)}H${n(x)}Z`;
    return `M${n(x + rx)} ${n(y)}H${n(x + w - rx)}A${n(rx)} ${n(rx)} 0 0 1 ${n(x + w)} ${n(y + rx)}V${n(y + h - rx)}A${n(rx)} ${n(rx)} 0 0 1 ${n(x + w - rx)} ${n(y + h)}H${n(x + rx)}A${n(rx)} ${n(rx)} 0 0 1 ${n(x)} ${n(y + h - rx)}V${n(y + rx)}A${n(rx)} ${n(rx)} 0 0 1 ${n(x + rx)} ${n(y)}Z`;
  }
  return '';
}
function circleD(cx, cy, r) {
  return `M${n(cx - r)} ${n(cy)}A${n(r)} ${n(r)} 0 1 1 ${n(cx + r)} ${n(cy)}A${n(r)} ${n(r)} 0 1 1 ${n(cx - r)} ${n(cy)}Z`;
}
// polyline sample of a shape: {pts, closed}
function sample(s, steps = 40) {
  if (s.t === 'line') return { pts: [[s.x1, s.y1], [s.x2, s.y2]], closed: false };
  if (s.t === 'poly') return { pts: s.pts.map((p) => [p[0], p[1]]), closed: !!s.closed };
  if (s.t === 'rect') return { pts: [[s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h]], closed: true };
  if (s.t === 'circle') {
    const pts = [];
    for (let i = 0; i < steps; i++) { const a = (i / steps) * Math.PI * 2; pts.push([s.cx + s.r * Math.cos(a), s.cy + s.r * Math.sin(a)]); }
    return { pts, closed: true };
  }
  const pts = [];
  for (let i = 0; i <= steps; i++) pts.push(arcPt(s, s.a0 + ((s.a1 - s.a0) * i) / steps));
  return { pts, closed: false };
}

// ---------- element builders ----------
function el(s, attrs) {
  const a = Object.entries(attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
  if (s.t === 'circle') return `<circle cx="${n(s.cx)}" cy="${n(s.cy)}" r="${n(s.r)}"${a}/>`;
  if (s.t === 'rect') return `<rect x="${n(s.x)}" y="${n(s.y)}" width="${n(s.w)}" height="${n(s.h)}"${s.rx ? ` rx="${n(s.rx)}"` : ''}${a}/>`;
  return `<path d="${shapeD(s)}"${a}/>`;
}
const strokeAttrs = (p, color, extra = {}) => ({
  fill: 'none', stroke: color, 'stroke-width': n(p.stroke), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra,
});

// ---------- pixel ----------
function distSeg(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - a[0]) * dx + (py - a[1]) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}
function inPoly(px, py, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function pixelInner(icon, p) {
  const g = clamp(Math.round(p.grid) || 16, 8, 48);
  const cell = 24 / g;
  const half = Math.max(p.stroke, cell) / 2;
  const subs = (icon.shapes || []).map((s) => {
    const sm = sample(s);
    return { sm, fill: !!s.fill && isClosed(s) };
  });
  const on = [];
  for (let gy = 0; gy < g; gy++) {
    const row = [];
    for (let gx = 0; gx < g; gx++) {
      let hit = 0;
      for (let sy = 0; sy < 3; sy++) for (let sx = 0; sx < 3; sx++) {
        const px = (gx + (sx + 0.5) / 3) * cell, py = (gy + (sy + 0.5) / 3) * cell;
        let h = false;
        for (const { sm, fill } of subs) {
          if (fill && inPoly(px, py, sm.pts)) { h = true; break; }
          const m = sm.pts.length, last = sm.closed ? m : m - 1;
          for (let i = 0; i < last; i++) if (distSeg(px, py, sm.pts[i], sm.pts[(i + 1) % m]) <= half) { h = true; break; }
          if (h) break;
        }
        if (h) hit++;
      }
      row.push(hit >= 4);
    }
    on.push(row);
  }
  let out = '';
  for (let gy = 0; gy < g; gy++) {
    let gx = 0;
    while (gx < g) {
      if (!on[gy][gx]) { gx++; continue; }
      let e = gx;
      while (e < g && on[gy][e]) e++;
      out += `<rect x="${n(gx * cell)}" y="${n(gy * cell)}" width="${n((e - gx) * cell)}" height="${n(cell)}"/>`;
      gx = e;
    }
  }
  return `<g fill="currentColor" shape-rendering="crispEdges">${out}</g>`;
}

// ---------- hand-drawn ----------
function handdrawnInner(icon, p) {
  const rnd = mulberry32((hashStr(icon.name) + Math.imul(p.seed | 0, 2654435761)) >>> 0);
  const j = (amt) => (rnd() - 0.5) * 2 * amt;
  let out = '';
  for (const s of icon.shapes || []) {
    let d;
    const filled = !!s.fill && isClosed(s);
    if (s.t === 'circle' || s.t === 'arc') {
      const sm = sample(s, s.t === 'circle' ? 10 : 8);
      let pts = sm.pts.map((q) => {
        const dx = q[0] - s.cx, dy = q[1] - s.cy, k = 1 + j(0.07);
        return [s.cx + dx * k + j(0.15), s.cy + dy * k + j(0.15)];
      });
      if (s.t === 'circle') pts = pts.concat([[pts[0][0] + j(0.35), pts[0][1] + j(0.35)]]); // overshoot, not exact close
      d = catmull(pts);
    } else {
      const sm = sample(s);
      const base = sm.pts.slice();
      if (sm.closed) base.push(base[0]);
      d = 'M' + n(base[0][0] + j(0.25)) + ' ' + n(base[0][1] + j(0.25));
      for (let i = 1; i < base.length; i++) {
        const a = base[i - 1], b = base[i];
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len, w = j(Math.min(0.55, 0.12 + len * 0.03));
        d += `Q${n(mx + nx * w)} ${n(my + ny * w)} ${n(b[0] + j(0.25))} ${n(b[1] + j(0.25))}`;
      }
    }
    out += `<path d="${d}"${filled ? ' fill="currentColor" fill-opacity="0.85"' : ' fill="none"'} stroke="currentColor" stroke-width="${n(p.stroke)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  return out;
}
function catmull(pts) {
  let d = `M${n(pts[0][0])} ${n(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    d += `C${n(p1[0] + (p2[0] - p0[0]) / 6)} ${n(p1[1] + (p2[1] - p0[1]) / 6)} ${n(p2[0] - (p3[0] - p1[0]) / 6)} ${n(p2[1] - (p3[1] - p1[1]) / 6)} ${n(p2[0])} ${n(p2[1])}`;
  }
  return d;
}

// ---------- inner markup per style ----------
function shade(hex, amt) {
  const m = HEX.test(hex) ? hex : '#4f46e5';
  const c = [1, 3, 5].map((i) => clamp(Math.round(parseInt(m.slice(i, i + 2), 16) * (1 + amt)), 0, 255));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}
const pid = (icon, o) => `${(o && o.idPrefix) || 'if-'}${icon.name}`;

export function iconInner(icon, params, opts) {
  const p = { ...defaultParams(params && params.style), ...(params || {}) };
  const shapes = icon.shapes || [];
  const id = pid(icon, opts);
  switch (p.style) {
    case 'solid':
      return shapes.map((s) => (isClosed(s)
        ? el(s, { fill: 'currentColor', stroke: 'currentColor', 'stroke-width': n(Math.min(p.stroke, 1)), 'stroke-linejoin': 'round' })
        : el(s, strokeAttrs(p, 'currentColor')))).join('');
    case 'duotone':
      return shapes.map((s) => (isClosed(s)
        ? el(s, { fill: 'currentColor', 'fill-opacity': '0.28', 'data-tone': '2', stroke: 'currentColor', 'stroke-width': n(p.stroke), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })
        : el(s, strokeAttrs(p, 'currentColor')))).join('');
    case 'gradient': {
      const defs = `<defs><linearGradient id="${id}-g" gradientUnits="userSpaceOnUse" x1="3" y1="3" x2="21" y2="21"><stop offset="0" stop-color="${esc(p.tone1)}"/><stop offset="1" stop-color="${esc(p.tone2)}"/></linearGradient></defs>`;
      const body = shapes.map((s) => (s.fill && isClosed(s)
        ? el(s, { fill: `url(#${id}-g)`, stroke: `url(#${id}-g)`, 'stroke-width': n(p.stroke), 'stroke-linejoin': 'round' })
        : el(s, strokeAttrs(p, `url(#${id}-g)`, isClosed(s) ? { 'fill-opacity': '0.18' } : {})))).join('');
      return defs + body;
    }
    case 'glossy': {
      const rx = clamp(p.radius * 2.6, 0, 12);
      const c1 = p.palette[0] || p.tone1, c2 = shade(p.palette[1] || p.tone2, -0.35);
      const defs = `<defs><linearGradient id="${id}-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${esc(c1)}"/><stop offset="1" stop-color="${esc(shade(c1, -0.45))}"/></linearGradient>` +
        `<linearGradient id="${id}-gl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>`;
      void c2;
      const tile = `<rect x="0" y="0" width="24" height="24" rx="${n(rx)}" fill="url(#${id}-bg)"/>`;
      const gloss = `<path d="M${n(rx)} 0H${n(24 - rx)}A${n(rx)} ${n(rx)} 0 0 1 24 ${n(rx)}V10Q12 15 0 10V${n(rx)}A${n(rx)} ${n(rx)} 0 0 1 ${n(rx)} 0Z" fill="url(#${id}-gl)"/>`;
      const glyph = shapes.map((s) => (s.fill && isClosed(s)
        ? el(s, { fill: '#fff', stroke: '#fff', 'stroke-width': n(p.stroke), 'stroke-linejoin': 'round' })
        : el(s, strokeAttrs(p, '#fff', isClosed(s) ? { 'fill-opacity': '0.25' } : {})))).join('');
      return defs + tile + gloss + `<g transform="translate(3 3) scale(0.75)">${glyph}</g>`;
    }
    case 'flat': {
      const pal = p.palette.length ? p.palette : [p.tone1];
      return shapes.map((s, i) => {
        const c = pal[i % pal.length];
        if (isClosed(s)) return el(s, { fill: c, stroke: c, 'stroke-width': n(Math.min(p.stroke, 1.2)), 'stroke-linejoin': 'round' });
        return el(s, strokeAttrs(p, pal[(i + 1) % pal.length]));
      }).join('');
    }
    case 'pixel': return pixelInner(icon, p);
    case 'handdrawn': return handdrawnInner(icon, p);
    default:
      return shapes.map((s) => el(s, strokeAttrs(p, 'currentColor'))).join('');
  }
}

export function iconSvg(icon, params, opts) {
  const o = opts || {};
  const p = { ...defaultParams(params && params.style), ...(params || {}) };
  const size = num(o.size, 24);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${n(size)}" height="${n(size)}" data-style="${p.style}" aria-hidden="true">${iconInner(icon, p, o)}</svg>`;
}

// ---------- exports ----------
export function exportSingle(icon, params) {
  return iconSvg(icon, params, { size: 24, idPrefix: 'if-' });
}
export function exportSprite(icons, params) {
  const syms = icons.map((ic) => `<symbol id="icon-${ic.name}" viewBox="0 0 24 24">${iconInner(ic, params, { idPrefix: 'if-' })}</symbol>`).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">\n${syms}\n</svg>\n`;
}
const dataUri = (svg) => 'data:image/svg+xml,' + encodeURIComponent(svg).replace(/\(/g, '%28').replace(/\)/g, '%29');

export function exportCss(icons, params) {
  const p = { ...defaultParams(params && params.style), ...(params || {}) };
  const mono = MONO.has(p.style);
  let css = `/* Icon Forge: style "${p.style}" */\n:root { --icon-size: 1.5rem; --icon-color: currentColor; --icon-color-hover: ${p.tone1}; --icon-color-active: ${p.tone1}; --icon-color-disabled: #9ca3af; }\n`;
  css += mono
    ? `.icon { display: inline-block; width: var(--icon-size); height: var(--icon-size); flex: none; vertical-align: middle; background-color: var(--icon-color); -webkit-mask: var(--icon-url) center / contain no-repeat; mask: var(--icon-url) center / contain no-repeat; transition: background-color .15s, opacity .15s; }\n`
    : `.icon { display: inline-block; width: var(--icon-size); height: var(--icon-size); flex: none; vertical-align: middle; background: var(--icon-url) center / contain no-repeat; transition: opacity .15s, filter .15s; }\n`;
  css += `.icon-sm { --icon-size: 1rem; }\n.icon-lg { --icon-size: 2rem; }\n.icon-xl { --icon-size: 3rem; }\n`;
  css += mono
    ? `.icon:hover, .icon.is-hover { background-color: var(--icon-color-hover); }\n.icon.is-active { background-color: var(--icon-color-active); }\n.icon.is-disabled, .icon[aria-disabled="true"] { background-color: var(--icon-color-disabled); cursor: not-allowed; }\n`
    : `.icon:hover, .icon.is-hover { filter: brightness(1.1); }\n.icon.is-active { filter: saturate(1.3); }\n.icon.is-disabled, .icon[aria-disabled="true"] { opacity: .4; filter: grayscale(1); cursor: not-allowed; }\n`;
  for (const ic of icons) css += `.icon-${ic.name} { --icon-url: url("${dataUri(exportSingle(ic, p))}"); }\n`;
  css += `/* Sprite alternative: <svg class="icon-svg"><use href="sprite.svg#icon-NAME"/></svg> */\n.icon-svg { width: var(--icon-size); height: var(--icon-size); color: var(--icon-color); }\n`;
  return css;
}

const PAINT = { outline: 'stroke', handdrawn: 'stroke', gradient: 'stroke' };
const TONES = {
  outline: ['line'], solid: ['glyph'], duotone: ['detail', 'body'], gradient: ['detail', 'body'],
  glossy: ['glyph', 'glyph2', 'bg', 'gloss'], flat: ['detail', 'body', 'accent', 'accent2'],
  pixel: ['ink', 'fill'], handdrawn: ['ink', 'wash'],
};
function toneColors(p, mode) {
  const dark = mode === 'dark', pal = p.palette;
  const ink = dark ? '#C9CED8' : '#2F3542', soft = dark ? '#3A4252' : '#C9CED8';
  switch (p.style) {
    case 'outline': return { line: p.tone1 };
    case 'solid': return { glyph: p.tone1 };
    case 'duotone': return { detail: p.tone1, body: p.tone2 };
    case 'gradient': return { detail: { gradient: [p.tone1, p.tone2] }, body: { gradient: [p.tone2, p.tone1] } };
    case 'glossy': return { glyph: '#FFFFFF', glyph2: '#FFFFFFA6', bg: { gradient: [pal[0], shade(pal[0], -0.45)] }, gloss: { gradient: ['#FFFFFF73', '#FFFFFF00'] } };
    case 'flat': return { detail: pal[0], body: pal[1], accent: pal[2], accent2: pal[3] };
    case 'pixel': return { ink: p.tone1 || ink, fill: soft };
    default: return { ink: p.tone1 || ink, wash: soft };
  }
}
function shapeToStarter(s, tone) {
  if (s.t === 'circle') return { tone, type: 'circle', cx: s.cx, cy: s.cy, r: s.r };
  return { tone, type: 'path', d: shapeD(s) };
}
const DEFAULT_CONTEXT = {
  font: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", radius: 10, brand: '#3D4FE0', onBrand: '#FFFFFF',
  surface: '#FFFFFF', sidebar: '#F4F5F8', text: '#1B1F27', border: '#E3E6EC',
  surfaceDark: '#12151C', sidebarDark: '#181C25', textDark: '#E6E8EE', borderDark: '#2A303C',
};
// style.context: the design tokens of the mock interface the style is sampled on. Brand follows the editor colour.
function buildContext(p, base) {
  const brand = p.style === 'glossy' ? (p.palette[0] || p.tone1) : p.tone1;
  const ctx = { ...DEFAULT_CONTEXT, ...(base || {}) };
  if (HEX.test(brand)) ctx.brand = brand.slice(0, 7);
  return ctx;
}

export function exportStyleJson(params, icons, context) {
  const p = { ...defaultParams(params && params.style), ...(params || {}) };
  const tones = TONES[p.style];
  const paint = PAINT[p.style] || 'fill';
  const mk = (mode) => {
    const c = toneColors(p, mode);
    const state = (o) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, o && typeof v === 'string' ? o : v]));
    if (!MONO.has(p.style)) return { default: c };
    return { default: c, hover: state(null), active: state(null), disabled: state(null) };
  };
  const style = {
    name: p.style, grid: p.style === 'pixel' ? p.grid : 24, live: p.style === 'pixel' ? p.grid - 2 : p.style === 'glossy' ? 24 : 20,
    paint, prefix: 'ic',
  };
  if (paint === 'stroke') style.stroke = { width: p.stroke, linecap: 'round', linejoin: 'round' };
  if (p.style === 'pixel') style.rendering = 'crispEdges';
  style.radius = { outer: p.radius, inner: Math.max(0, Math.round(p.radius * 0.4 * 10) / 10) };
  style.tones = Object.fromEntries(tones.map((t, i) => [t, p.style === 'glossy' ? { fallback: 'palette' } : { fallbackOpacity: i === 0 ? 1 : 0.35 }]));
  style.palette = { light: mk('light'), dark: mk('dark') };
  style.sizes = p.style === 'glossy' ? [48, 64, 96] : [16, 20, 24];
  style.darkMode = 'class';
  style.context = buildContext(p, context);
  const out = {
    name: p.style === 'handdrawn' ? 'hand-drawn' : p.style,
    package: { name: `@forge/${p.style}` },
    description: `Icon Forge "${STYLE_LABELS[p.style]}" style. Stroke ${p.stroke}, radius ${p.radius}, seed ${p.seed}.`,
    style,
    icons: (icons || []).map((ic) => ({
      name: ic.name, label: ic.name.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()), group: ic.cat, tags: ic.tags || [],
      shapes: (ic.shapes || []).map((s) => shapeToStarter(s, tones[0])),
    })),
  };
  return out;
}

export function exportReact(icons, params) {
  const p = { ...defaultParams(params && params.style), ...(params || {}) };
  const map = {};
  for (const ic of icons) map[ic.name] = iconInner(ic, p, { idPrefix: 'if-' });
  return `// Generated by Icon Forge (style: ${p.style}). Requires React.
import React from 'react';

export const icons = ${JSON.stringify(map, null, 2)};

export const iconNames = Object.keys(icons);

export function Icon({ name, size = 24, color, title, style, ...rest }) {
  const inner = icons[name];
  if (inner === undefined) return null;
  return React.createElement('svg', {
    xmlns: 'http://www.w3.org/2000/svg',
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    role: title ? 'img' : undefined,
    'aria-hidden': title ? undefined : true,
    'aria-label': title,
    style: color ? { color, ...style } : style,
    dangerouslySetInnerHTML: { __html: inner },
    ...rest,
  });
}

export default Icon;
`;
}

// ---------- validation ----------
function checkWellFormed(s) {
  const stack = [];
  let wf = true, why = '';
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  let m;
  while ((m = re.exec(s))) {
    const selfClose = /\/\s*$/.test(m[3]);
    if (m[1]) {
      const top = stack.pop();
      if (top !== m[2]) { wf = false; why = `unexpected </${m[2]}>`; break; }
    } else if (!selfClose) stack.push(m[2]);
  }
  if (wf && stack.length) { wf = false; why = `unclosed <${stack[stack.length - 1]}>`; }
  const stray = s.replace(re, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '');
  if (wf && /[<>]/.test(stray.replace(/&[a-z]+;/g, ''))) { wf = false; why = 'stray < or >'; }
  return { ok: wf, why };
}

export function validateSvg(svg) {
  const s = String(svg || '');
  const checks = [];
  const add = (id, label, ok, detail) => checks.push({ id, label, ok: !!ok, detail: detail || '' });
  const root = /<svg\b[^>]*>/i.exec(s);
  const rootTag = root ? root[0] : '';
  const vb = /\bviewBox="([^"]*)"/i.exec(rootTag);
  if (/<symbol\b/i.test(s) && /^\s*<svg\b/i.test(s)) {
    const syms = [...s.matchAll(/<symbol\b[^>]*>/gi)];
    add('root', 'Root element is <svg> (sprite)', !!root, '');
    add('xmlns', 'Has xmlns', /\bxmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(rootTag), '');
    const badVb = syms.filter((m) => {
      const v = /\bviewBox="([^"]*)"/i.exec(m[0]);
      const q = v ? v[1].trim().split(/[\s,]+/).map(Number) : [];
      return !(q.length === 4 && q[0] === 0 && q[1] === 0 && q[2] === 24 && q[3] === 24);
    });
    add('symbols', 'Sprite has symbols', syms.length > 0, `${syms.length} symbols`);
    add('square', 'Every symbol viewBox is 0 0 24 24', badVb.length === 0, badVb.map((m) => (/\bid="([^"]*)"/.exec(m[0]) || [])[1] || '?').join(', '));
    const bad2 = [];
    if (/<image\b/i.test(s)) bad2.push('<image>');
    if (/<foreignObject\b/i.test(s)) bad2.push('<foreignObject>');
    if (/<script\b/i.test(s)) bad2.push('<script>');
    if (/data:image\/(png|jpe?g|gif|webp|bmp)/i.test(s)) bad2.push('raster data URI');
    add('noraster', 'No raster, script or foreignObject', bad2.length === 0, bad2.join(', '));
    const w = checkWellFormed(s);
    add('wellformed', 'Well-formed (balanced tags)', w.ok, w.why);
    return { ok: checks.every((c) => c.ok), checks };
  }
  add('root', 'Root element is <svg>', root && s.trimStart().startsWith('<svg'), root ? '' : 'no <svg> found');
  add('xmlns', 'Has xmlns', /\bxmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(rootTag), '');
  add('viewbox', 'Has viewBox', !!vb, vb ? vb[1] : 'missing');
  const parts = vb ? vb[1].trim().split(/[\s,]+/).map(Number) : [];
  add('square', 'viewBox is square 0 0 24 24', parts.length === 4 && parts[0] === 0 && parts[1] === 0 && parts[2] === 24 && parts[3] === 24, vb ? vb[1] : '');
  const bad = [];
  if (/<image\b/i.test(s)) bad.push('<image>');
  if (/<foreignObject\b/i.test(s)) bad.push('<foreignObject>');
  if (/<script\b/i.test(s)) bad.push('<script>');
  if (/data:image\/(png|jpe?g|gif|webp|bmp)/i.test(s)) bad.push('raster data URI');
  if (/\son[a-z]+\s*=/i.test(s)) bad.push('event handler');
  add('noraster', 'No raster, script or foreignObject', bad.length === 0, bad.join(', '));
  add('noexternal', 'No external references', !/(href|src)\s*=\s*"(?!#)[^"]*"/i.test(s) && !/url\(\s*['"]?(https?:|\/\/)/i.test(s), '');
  const style = (/data-style="([a-z]+)"/.exec(rootTag) || [])[1];
  const mono = style ? MONO.has(style) : true;
  const hasCC = /currentColor/.test(s);
  const explicit = /(fill|stroke|stop-color)="#[0-9a-fA-F]{3,8}"/.test(s);
  if (mono) add('currentcolor', 'Uses currentColor', hasCC, hasCC ? '' : 'monochrome style without currentColor');
  else add('currentcolor', 'Uses currentColor (info: colour style)', hasCC || explicit, hasCC ? 'info: currentColor present' : explicit ? 'info: explicit palette colours' : 'no colour at all');
  add('size', 'Has width and height', /\bwidth="[^"]+"/.test(rootTag) && /\bheight="[^"]+"/.test(rootTag), '');
  const wfr = checkWellFormed(s);
  const wf = wfr.ok, why = wfr.why;
  add('wellformed', 'Well-formed (balanced tags)', wf, why);
  return { ok: checks.every((c) => c.ok), checks };
}

export function searchIcons(icons, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return icons.slice();
  return icons.filter((ic) => ic.name.toLowerCase().includes(q) || String(ic.cat || '').toLowerCase().includes(q)
    || (ic.tags || []).some((t) => String(t).toLowerCase().includes(q)));
}
