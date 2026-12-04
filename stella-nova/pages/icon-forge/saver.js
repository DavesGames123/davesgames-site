// ============================================================================
//  ICON FORGE  ·  saver.js - the window.snSaver hook (screensaver tour)
// ----------------------------------------------------------------------------
//  Protocol: lib/screensaver.js. Same shape as pages/particles4all/saver.js.
//  window.snSaver = { enter(opts), exit(), cut(key), debug() }
//    enter({ calm, seconds, caption, seed, label, labels })
//        -> { canvas, warmupMs }   canvas = #saver-canvas, in the document.
//      Shows the canvas, hides the page (html.if-saver), and starts a seeded
//      parade: one icon at a time, large, crossfading through all 8 styles,
//      with a slow row of the next icons drifting beneath it in the same
//      style. Framed in the clear band of the label plate (plateBand).
//      Reduced motion: no fade, no drift, longer holds.
//    exit()   stops the loop, hides the canvas, restores the page.
//    cut(key) force the next icon now; key = an icon name or omitted.
//    debug()  { running, shot, index, style, reduced }
//  Nothing runs until the host calls enter(): importing this file only
//  defines install(), and install() only sets window.snSaver.
//  makePlan(seed, n, count) is pure (no DOM): tests run it in node.
//  grep -n targets: export function makePlan  export function install
// ============================================================================
import { plateBand } from '../../lib/saver-clear.js';
import { STYLES, STYLE_LABELS, defaultParams, iconSvg } from './render.js';
import { icons } from './icons-data.js';

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// n shots from a seed: an icon index (never the same twice in a row), the style it
// starts on, the direction the style list is walked, a hold time per style (s) and
// the row drift speed. calm 0..1 makes holds longer.
export function makePlan(seed, n = 30, count = 153, calm = 0.7) {
  const r = rng(seed), out = [];
  let prev = -1;
  while (out.length < n) {
    let icon = Math.floor(r() * count);
    if (icon === prev) icon = (icon + 1) % count;
    prev = icon;
    out.push({ icon, style: Math.floor(r() * STYLES.length), dir: r() < 0.5 ? -1 : 1,
      hold: +(1.4 + calm * 0.8 + r() * 0.8).toFixed(2), drift: +(10 + r() * 14).toFixed(1) });
  }
  return out;
}

export function install(win = window) {
  const doc = win.document;
  let S = null;
  const cache = new Map();
  const reducedNow = () => !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function image(ic, style, px) {
    const key = ic.name + '|' + style + '|' + px;
    let e = cache.get(key);
    if (e) return e;
    if (cache.size > 500) cache.clear();
    const p = Object.assign(defaultParams(style), { mode: 'dark' });
    const svg = iconSvg(ic, p, { size: px, idPrefix: 'sv' + cache.size });
    const img = new win.Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    cache.set(key, img);
    return img;
  }
  const ready = im => im && im.complete && im.naturalWidth > 0;

  function band(h) { try { return plateBand(h); } catch { return null; } }
  function label(shot, style) {
    if (!S || !S.label) return;
    const ic = icons[shot.icon];
    S.label({ title: 'Icon Forge', sub: ic.name + ' in ' + STYLE_LABELS[STYLES[style]],
      lines: [`${icons.length} icons · ${STYLES.length} styles`, 'one style sheet, every icon changes',
        'generate-icons by Sergio Banhos, MIT; icons here are original geometry'] });
  }
  function cut(key) {
    if (!S) return;
    S.index++;
    const shot = Object.assign({}, S.plan[S.index % S.plan.length]);
    if (key) { const k = icons.findIndex(i => i.name === key); if (k >= 0) shot.icon = k; }
    S.shot = shot; S.t = 0; S.drift = 0; S.lastKey = '';
  }
  // which two styles are blended, and how far (0..1), at shot time t
  function styleAt(shot, t, reduced) {
    const hold = reduced ? 4 : shot.hold, fade = reduced ? 0 : 0.9;
    const step = Math.floor(t / hold), local = t - step * hold;
    const a = ((shot.style + shot.dir * step) % STYLES.length + STYLES.length) % STYLES.length;
    const b = ((a + shot.dir) % STYLES.length + STYLES.length) % STYLES.length;
    const f = fade > 0 && local > hold - fade ? (local - (hold - fade)) / fade : 0;
    return { step, a, b, f: f * f * (3 - 2 * f) };
  }
  function drawIcon(ctx, ic, st, x, y, size, px) {
    const A = image(ic, STYLES[st.a], px);
    const B = st.f > 0 ? image(ic, STYLES[st.b], px) : null;
    const h = size / 2;
    ctx.globalAlpha = 1 - st.f * (ready(B) ? 1 : 0);
    if (ready(A)) ctx.drawImage(A, x - h, y - h, size, size);
    if (B && ready(B)) { ctx.globalAlpha = st.f; ctx.drawImage(B, x - h, y - h, size, size); }
    ctx.globalAlpha = 1;
  }
  function frame(now) {
    if (!S) return;
    const dt = Math.min(0.1, Math.max(0, (now - S.last) / 1000));
    S.last = now;
    const reduced = reducedNow();
    S.reduced = reduced;
    S.t += dt;
    const cv = S.canvas, dpr = Math.min(2, win.devicePixelRatio || 1);
    const w = win.innerWidth, h = win.innerHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const ctx = cv.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#10131c'); g.addColorStop(1, '#07080d');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      const bd = band(h), top = bd ? bd.t : 0, bot = bd ? bd.b : 0;
      const clearH = Math.max(120, h - top - bot), cy = top + clearH / 2;
      const hero = Math.min(w * 0.55, clearH * 0.52), rowSz = hero * 0.26, gap = rowSz * 1.7;
      const st = styleAt(S.shot, S.t, reduced);
      if (!reduced) S.drift += dt * S.shot.drift * (1.3 - 0.6 * S.calm);
      const ic = icons[S.shot.icon];
      const px = Math.min(512, Math.max(128, Math.round(hero * dpr)));
      drawIcon(ctx, ic, st, w / 2, cy - hero * 0.12, hero, px);
      const rowY = cy + hero * 0.5 + rowSz * 0.7, rpx = Math.max(64, Math.round(rowSz * dpr));
      const first = Math.floor(S.drift / gap), off = S.drift - first * gap;
      for (let k = -Math.ceil(w / gap / 2) - 1; k <= Math.ceil(w / gap / 2) + 1; k++) {
        const x = w / 2 + k * gap - off;
        const idx = ((S.shot.icon + 1 + first + k) % icons.length + icons.length) % icons.length;
        ctx.globalAlpha = Math.max(0, 1 - Math.abs(x - w / 2) / (w * 0.6)) * 0.9;
        drawIcon(ctx, icons[idx], st, x, rowY, rowSz, rpx);
      }
      ctx.globalAlpha = 1;
    }
    const cur = styleAt(S.shot, S.t, reduced), key = S.shot.icon + ':' + cur.a;
    if (key !== S.lastKey) { S.lastKey = key; S.style = STYLES[cur.a]; label(S.shot, cur.a); }
    if (S.t >= (reduced ? 4 : S.shot.hold) * STYLES.length) cut();
    S.raf = win.requestAnimationFrame(frame);
  }

  win.snSaver = {
    enter(opts = {}) {
      if (S) this.exit();
      const canvas = doc.getElementById('saver-canvas');
      if (!canvas) return null;
      const calm = Math.min(1, Math.max(0, opts.calm == null ? 0.7 : opts.calm));
      const seed = opts.seed == null ? (Math.random() * 2 ** 31) | 0 : opts.seed | 0;
      S = { canvas, calm, label: opts.label, plan: makePlan(seed, 30, icons.length, calm), index: -1, shot: null,
            t: 0, drift: 0, last: win.performance.now(), raf: 0, lastKey: '', style: '', reduced: reducedNow() };
      canvas.hidden = false;
      doc.documentElement.classList.add('if-saver');
      cut();
      S.raf = win.requestAnimationFrame(frame);
      return { canvas, warmupMs: 1200 };
    },
    exit() {
      if (!S) return;
      try { win.cancelAnimationFrame(S.raf); } catch {}
      if (S.label) { try { S.label(null); } catch {} }
      S.canvas.hidden = true;
      doc.documentElement.classList.remove('if-saver');
      S = null;
    },
    cut(key) { cut(key); },
    debug() {
      return S ? { running: true, shot: S.shot, index: S.index, style: S.style, reduced: S.reduced } : { running: false };
    },
  };
  return win.snSaver;
}
