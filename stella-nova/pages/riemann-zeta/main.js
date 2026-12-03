// ============================================================================
//  RIEMANN ZETA  ·  main.js  (the widgets, the TeX readouts, boot)
// ----------------------------------------------------------------------------
//  Eight canvases, each a Stage (canvas + redraw on demand) and a widget that
//  owns the controls. The painters are in draw.js, the numerics in engine.js.
//  Heavy jobs (the domain colouring, the first 200 zeros) run through
//  compute.js, in a worker when the browser has one. A canvas draws only
//  when something changed, except while a Play button runs.
//
//  GREP MAP
//    grep -n 'class Stage'         canvas box with redraw on demand
//    grep -n 'function mapWidget'  grep -n 'function walkWidget'
//    grep -n 'function realWidget' grep -n 'function symWidget'
//    grep -n 'function curveWidget' grep -n 'function zWidget'
//    grep -n 'function countWidget' grep -n 'function psiWidget'
//    grep -n 'function tables'     Bernoulli table, Hadamard product
// ============================================================================
import * as E from './engine.js';
import * as D from './draw.js';
import { makeCompute } from './compute.js';
import { typeset, typesetAll } from '../../lib/sci-math.js';
import './saver.js';

const $ = id => document.getElementById(id);
const clamp = D.clamp;

// number as TeX: 12 -> 12.000, 1.2e-9 -> 1.20\times10^{-9}
export function tn(v, d = 3) {
  if (!isFinite(v)) return v > 0 ? '\\infty' : '-\\infty';
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e7)) { const e = Math.floor(Math.log10(a)); return `${v < 0 ? '-' : ''}${(a / Math.pow(10, e)).toFixed(2)}\\times10^{${e}}`; }
  return (v < 0 && +a.toFixed(d) !== 0 ? '-' : '') + a.toFixed(d);
}
export const cn = (z, d = 3) => `${tn(z[0], d)}${z[1] < 0 && +Math.abs(z[1]).toFixed(d) !== 0 ? '-' : '+'}${tn(Math.abs(z[1]), d).replace(/^-/, '')}i`;

const timers = {};
function tex(id, s) { const el = $(id); if (el && el.dataset.tex !== s) typeset(el, s); }
function later(key, fn, ms = 40) { clearTimeout(timers[key]); timers[key] = setTimeout(fn, ms); }

// ---- shared pieces --------------------------------------------------------------
class Stage {
  constructor(id, draw) {
    this.cv = $(id); this.g = this.cv.getContext('2d'); this.draw = draw; this.w = 320; this.h = 240; this.dpr = 1; this.q = 0;
    if (typeof ResizeObserver !== 'undefined') { this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.cv.parentElement); }
    else addEventListener('resize', () => this.resize());
    this.resize();
  }
  resize() {
    const r = this.cv.parentElement.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.max(60, Math.round(r.width)), h = Math.max(60, Math.round(r.height));
    if (this.sized && w === this.w && h === this.h && dpr === this.dpr) return;
    this.sized = true;
    this.w = w; this.h = h; this.dpr = dpr;
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    if (this.onResize) this.onResize();
    this.invalidate();
  }
  invalidate() { if (this.q) return; this.q = requestAnimationFrame(() => { this.q = 0; this.paint(); }); }
  paint() { const g = this.g; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); this.draw(g, { x: 0, y: 0, w: this.w, h: this.h }); }
  local(e) { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
}
// a slider with an output; fmt turns the value into text
function slider(id, fmt, on) {
  const el = $(id), out = $(id + 'V');
  const upd = () => { out.textContent = fmt(+el.value); };
  el.addEventListener('input', () => { upd(); on(+el.value); });
  upd();
  return { get value() { return +el.value; }, set(v) { el.value = v; upd(); } };
}
// a segmented control: calls on(value) and keeps the class "on"
function segment(id, on) {
  const box = $(id), btns = [...box.querySelectorAll('button')];
  const set = v => { btns.forEach(b => b.classList.toggle('on', b.dataset.v === String(v))); };
  btns.forEach(b => b.addEventListener('click', () => { set(b.dataset.v); on(b.dataset.v); }));
  return { set };
}
// pointer drag on a canvas: cb(x, y, phase) with phase 'down' | 'move' | 'up'
function pointer(st, cb) {
  let down = false;
  const cv = st.cv;
  cv.addEventListener('pointerdown', e => { down = true; try { cv.setPointerCapture(e.pointerId); } catch (_) { /* not supported */ } const [x, y] = st.local(e); cb(x, y, 'down'); });
  cv.addEventListener('pointermove', e => { if (!down) return; const [x, y] = st.local(e); cb(x, y, 'move'); });
  const up = e => { if (!down) return; down = false; const [x, y] = st.local(e); cb(x, y, 'up'); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
}
// a Play button that steps value 0..1 over `secs`; calls step(u). Returns { stop }
function player(btn, secs, step, onStart) {
  let raf = 0, t0 = 0, playing = false;
  const stop = () => { playing = false; cancelAnimationFrame(raf); btn.textContent = 'Play'; };
  const frame = now => { if (!playing) return; const u = clamp((now - t0) / (secs * 1000), 0, 1); step(u); if (u >= 1) stop(); else raf = requestAnimationFrame(frame); };
  btn.addEventListener('click', () => {
    if (playing) { stop(); return; }
    playing = true; btn.textContent = 'Pause'; t0 = performance.now(); if (onStart) onStart();
    raf = requestAnimationFrame(frame);
  });
  return { stop, get playing() { return playing; } };
}

const zerosRef = { list: [] };
const onZeros = [];

// ---- widget 1: the map ----------------------------------------------------------------
function mapWidget(compute) {
  const cv = $('mapCv'), busy = $('mapBusy');
  const PRESETS = [{ cx: 2.5, cy: 8, wu: 30 }, { cx: 0.5, cy: 25, wu: 20 }, { cx: 0.5, cy: 120, wu: 36 }, { cx: 1, cy: 0, wu: 3.2 }];
  const opts = { grid: false, labels: true, strip: true };
  let view = { cx: PRESETS[0].cx, cy: PRESETS[0].cy, ppu: 10 }, layers = [], cancel = null, probe = null, tween = 0, timer = 0, inited = false;
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  const st = new Stage('mapCv', (g, R) => {
    g.fillStyle = '#0d1018'; g.fillRect(0, 0, R.w, R.h);
    g.imageSmoothingEnabled = true;
    for (const L of layers) {
      const lv = L.view, k = view.ppu / lv.ppu, dw = lv.w * k, dh = lv.h * k;
      const dx = R.w / 2 + (lv.cx - view.cx) * view.ppu - dw / 2, dy = R.h / 2 - (lv.cy - view.cy) * view.ppu - dh / 2;
      for (const s of [4, 2, 1]) if (L.passes[s]) g.drawImage(L.passes[s], dx, dy, dw, dh);
    }
    D.drawMapOverlay(g, R, view, { zeros: zerosRef.list, labels: opts.labels, strip: opts.strip, probe });
  });
  function clampView() {
    const R = st, minPpu = R.w / 160, half = R.h / (2 * view.ppu);
    view.ppu = clamp(view.ppu, minPpu, 3000);
    view.cx = clamp(view.cx, -80, 80);
    const lim = Math.max(0, 300 - R.h / (2 * view.ppu)); view.cy = clamp(view.cy, -lim, lim); void half;
  }
  function request() {
    clearTimeout(timer);
    if (cancel) cancel();
    const v = { cx: view.cx, cy: view.cy, ppu: view.ppu, w: st.w, h: st.h }, L = { view: v, passes: {} };
    layers.push(L); if (layers.length > 2) layers.shift();
    busy.hidden = false;
    cancel = compute.tile({ cx: v.cx, cy: v.cy, scale: 1 / v.ppu, w: v.w, h: v.h, grid: opts.grid }, band => {
      let c = L.passes[band.stride];
      if (!c) { c = mk(band.w, band.h); L.passes[band.stride] = c; }
      const img = typeof ImageData === 'function' ? new ImageData(band.data, band.w, band.y1 - band.y0) : null;
      if (img) c.getContext('2d').putImageData(img, 0, band.y0);
      if (band.stride === 4 && band.y1 >= band.h) layers = [L];
      st.invalidate();
    }, () => { busy.hidden = true; layers = [L]; st.invalidate(); });
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(request, 160); };
  function goTo(p, instant) {
    const to = { cx: p.cx, cy: p.cy, ppu: st.w / p.wu };
    cancelAnimationFrame(tween);
    if (instant) { Object.assign(view, to); clampView(); request(); st.invalidate(); return; }
    const from = { ...view }, t0 = performance.now(), dur = 800;
    const ease = u => u * u * (3 - 2 * u);
    const step = now => {
      const u = clamp((now - t0) / dur, 0, 1), e = ease(u);
      view.cx = from.cx + (to.cx - from.cx) * e; view.cy = from.cy + (to.cy - from.cy) * e;
      view.ppu = from.ppu * Math.pow(to.ppu / from.ppu, e); clampView(); st.invalidate();
      if (u < 1) tween = requestAnimationFrame(step); else request();
    };
    tween = requestAnimationFrame(step);
  }
  function zoomAt(px, py, f) {
    const re = view.cx + (px - st.w / 2) / view.ppu, im = view.cy - (py - st.h / 2) / view.ppu;
    view.ppu *= f; clampView();
    view.cx = re - (px - st.w / 2) / view.ppu; view.cy = im + (py - st.h / 2) / view.ppu; clampView();
    st.invalidate(); schedule();
  }
  st.onResize = () => { if (!inited) { inited = true; view.ppu = st.w / PRESETS[0].wu; clampView(); request(); } else schedule(); };
  if (!inited) { inited = true; view.ppu = st.w / PRESETS[0].wu; request(); }

  const ptrs = new Map(); let tap = null;
  cv.addEventListener('pointerdown', e => {
    cancelAnimationFrame(tween);
    const [x, y] = st.local(e); ptrs.set(e.pointerId ?? 0, [x, y]);
    tap = ptrs.size === 1 ? { x, y, t: Date.now() } : null;
    try { cv.setPointerCapture(e.pointerId); } catch (_) { /* not supported */ }
  });
  cv.addEventListener('pointermove', e => {
    const id = e.pointerId ?? 0; if (!ptrs.has(id)) return;
    const [x, y] = st.local(e), [px, py] = ptrs.get(id);
    if (ptrs.size === 1) { view.cx -= (x - px) / view.ppu; view.cy += (y - py) / view.ppu; clampView(); }
    else if (ptrs.size === 2) {
      const other = [...ptrs.entries()].find(([k]) => k !== id)[1];
      const d0 = Math.hypot(px - other[0], py - other[1]) || 1, d1 = Math.hypot(x - other[0], y - other[1]) || 1;
      zoomAt((x + other[0]) / 2, (y + other[1]) / 2, d1 / d0);
      view.cx -= ((x - px) / 2) / view.ppu; view.cy += ((y - py) / 2) / view.ppu; clampView();
    }
    ptrs.set(id, [x, y]);
    if (tap && Math.hypot(x - tap.x, y - tap.y) > 6) tap = null;
    st.invalidate(); schedule();
  });
  const up = e => {
    const id = e.pointerId ?? 0; if (!ptrs.has(id)) return;
    ptrs.delete(id);
    if (tap && e.type === 'pointerup' && Date.now() - tap.t < 600) { setProbe(tap.x, tap.y); }
    tap = null;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); const [x, y] = st.local(e); zoomAt(x, y, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016))); }, { passive: false });
  cv.addEventListener('dblclick', e => { const [x, y] = st.local(e); zoomAt(x, y, 2); });

  function setProbe(x, y) {
    const re = view.cx + (x - st.w / 2) / view.ppu, im = view.cy - (y - st.h / 2) / view.ppu;
    probe = [re, im]; st.invalidate();
    const z = E.zeta(re, im);
    tex('mapTex', `s=${cn([re, im], 4)},\\qquad \\class{m1}{\\zeta(s)}=${cn(z, 4)},\\qquad |\\zeta(s)|=${tn(E.cabs(z), 4)},\\quad \\arg\\zeta(s)=${tn(E.carg(z), 3)}`);
  }
  const preset = segment('mapPreset', v => goTo(PRESETS[+v]));
  $('mapIn').addEventListener('click', () => { zoomAt(st.w / 2, st.h / 2, 1.8); preset.set(-1); });
  $('mapOut').addEventListener('click', () => { zoomAt(st.w / 2, st.h / 2, 1 / 1.8); preset.set(-1); });
  for (const b of $('mapOpts').querySelectorAll('button')) b.addEventListener('click', () => {
    const k = b.dataset.k; opts[k] = !opts[k]; b.classList.toggle('on', opts[k]);
    if (k === 'grid') request(); else st.invalidate();
  });
  // the wheel in the corner: the hue of an argument, east = red, counter-clockwise
  const wh = $('wheel'); if (wh) {
    const stops = []; for (let i = 0; i <= 12; i++) { const c = E.hsv(-(i / 12), 0.8, 0.95); stops.push(`rgb(${c.map(Math.round)}) ${(i / 12 * 360).toFixed(1)}deg`); }
    wh.style.background = `conic-gradient(from 90deg, ${stops.join(',')})`;
  }
  setProbe(st.w * 0.5 + 1, st.h * 0.4);   // a first readout
  onZeros.push(() => st.invalidate());
  return st;
}

// ---- widget 2: the walk ----------------------------------------------------------------
function walkWidget() {
  let mode = 'dir', playing = null;
  const PR = E.primesUpTo(2000);
  const sig = slider('walkSigma', v => v.toFixed(2), () => update());
  const tt = slider('walkT', v => v.toFixed(2), () => update());
  const nn = slider('walkN', v => String(v), () => update());
  const st = new Stage('walkCv', (g, R) => {
    const s = sig.value, t = tt.value, N = nn.value;
    let pts, target, label = 'ζ(s)';
    if (mode === 'euler') {
      pts = []; let r = [1, 0];
      for (let k = 0; k < N && k < PR.length; k++) { const l = Math.log(PR[k]), m = Math.exp(-s * l), a = -t * l; r = E.cdiv(r, [1 - m * Math.cos(a), -m * Math.sin(a)]); pts.push(r); }
      target = E.zeta(s, t);
    } else if (mode === 'eta') { pts = E.walkSums(s, t, N, true); target = E.eta(s, t); label = 'η(s)'; }
    else { pts = E.walkSums(s, t, N, false); target = E.zeta(s, t); }
    D.drawWalk(g, R, { pts, target, label });
    st.last = { pts, target, mode };
  });
  function update() {
    st.invalidate();
    later('walk', () => {
      st.paint(); const { pts, target } = st.last, S = pts[pts.length - 1], err = E.cabs(E.csub(S, target)), s = sig.value;
      const name = mode === 'euler' ? 'P_N' : 'S_N', tg = mode === 'eta' ? '\\eta(s)' : '\\class{m1}{\\zeta(s)}';
      tex('walkTex', `${name}=${cn(S)},\\qquad ${tg}=${cn(target)},\\qquad |${name}-${mode === 'eta' ? '\\eta' : '\\zeta'}|=${tn(err)}`);
      $('walkNote').textContent = mode === 'dir' && s <= 1 ? 'Here σ ≤ 1 and the series diverges: the walk does not settle. Switch to the alternating series.'
        : mode === 'euler' && s <= 1 ? 'The Euler product converges only for σ > 1; here it does not.'
        : mode === 'eta' && s < 1 ? 'The alternating series converges for σ > 0, slowly when σ is small.' : '';
    });
  }
  segment('walkMode', v => { mode = v; update(); });
  const pl = player($('walkPlay'), 7, u => { nn.set(Math.max(1, Math.round(1 + u * 299))); update(); }, () => nn.set(1));
  $('walkZero').addEventListener('click', () => {
    pl.stop(); mode = 'eta'; $('walkMode').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === 'eta'));
    sig.set(0.5); tt.set(E.zeros(1)[0].toFixed(2)); nn.set(300); update();
  });
  update();
  return st;
}

// ---- widget 3: the real line --------------------------------------------------------------
function realWidget() {
  const RANGES = [[-10, 6], [-3, 5], [0.4, 2.5]];
  let range = 0, probe = 2, m = null;
  const mm = slider('realM', v => (v ? String(v) : 'off'), () => { st.invalidate(); read(); });
  const st = new Stage('realCv', (g, R) => { const [a, b] = RANGES[range]; m = D.drawReal(g, R, { x0: a, x1: b, partial: mm.value, probe }); });
  function read() {
    const z = E.zeta(probe, 0)[0];
    later('real', () => tex('realTex', `x=${tn(probe, 3)},\\qquad \\class{m1}{\\zeta(x)}=${tn(z, 5)}${mm.value ? `,\\qquad \\class{m2}{\\textstyle\\sum_{n\\le ${mm.value}}n^{-x}}=${tn((() => { let s = 0; for (let k = 1; k <= mm.value; k++) s += Math.pow(k, -probe); return s; })(), 5)}` : ''}`));
  }
  segment('realRange', v => { range = +v; const [a, b] = RANGES[range]; probe = clamp(probe, a, b); if (probe === 1) probe = 1.5; st.invalidate(); read(); });
  pointer(st, (x, y, ph) => { if (!m || ph === 'up') return; const [a, b] = RANGES[range]; probe = clamp(m.inv(x), a, b); if (Math.abs(probe - 1) < 1e-3) probe = 1.001; st.invalidate(); read(); });
  read();
  return st;
}

// ---- widget 4: the symmetry -----------------------------------------------------------------
function symWidget() {
  const sg = slider('symSigma', v => v.toFixed(2), () => update());
  const tt = slider('symT', v => v.toFixed(2), () => update());
  const st = new Stage('symCv', (g, R) => D.drawSym(g, R, { s: [sg.value, tt.value], zeros: zerosRef.list }));
  function update() {
    st.invalidate();
    later('sym', () => {
      const s = [sg.value, tt.value], one = [1 - s[0], -s[1]];
      const a = E.zeta(s[0], s[1]), b = E.cmul(E.chi(s[0], s[1]), E.zeta(one[0], one[1]));
      const x1 = E.xi(s[0], s[1]), x2 = E.xi(one[0], one[1]);
      tex('symTex1', `s=${cn(s, 3)},\\qquad 1-s=${cn(one, 3)}`);
      tex('symTex2', `\\class{m1}{\\zeta(s)}=${cn(a, 6)}\\;=\\;\\class{m6}{\\chi(s)}\\class{m1}{\\zeta(1-s)}=${cn(b, 6)}`);
      tex('symTex3', `\\class{m6}{\\xi(s)}=${cn(x1, 6)},\\qquad \\class{m6}{\\xi(1-s)}=${cn(x2, 6)}`);
    });
  }
  pointer(st, (x, y) => {
    const ext = D.symExtent(tt.value), sc = Math.min(st.w, st.h) / (2 * ext);
    const re = 0.5 + (x - st.w / 2) / sc, im = (st.h / 2 - y) / sc;
    sg.set(clamp(re, -1, 2).toFixed(2)); tt.set(clamp(im, 0.5, 40).toFixed(2)); update();
  });
  update();
  return st;
}

// ---- widget 5: the curve ---------------------------------------------------------------------
function curveWidget() {
  let mode = 'one', frac = 1, cache = {}, main = null, mainKey = '', playing = null;
  const sg = slider('curveSigma', v => v.toFixed(2), () => { frac = 1; update(); });
  const tt = slider('curveT', v => String(v), () => { frac = 1; update(); });
  const GH = [0, 0.25, 0.75, 1, 1.25, 1.5], COLS = ['rgba(255,154,98,0.40)', 'rgba(255,214,102,0.34)', 'rgba(134,220,124,0.36)', 'rgba(98,196,255,0.36)', 'rgba(168,164,255,0.40)', 'rgba(232,137,220,0.38)'];
  function data() {
    const T = tt.value, s = sg.value, key = `${s}|${T}`;
    if (mainKey !== key) { main = D.lineImage(s, 0, T, 24); mainKey = key; }
    const out = { curve: main };
    if (mode !== 'one') {
      if (cache.T !== T) { cache = { T, ghosts: GH.map((s0, i) => ({ sigma: s0, xy: D.lineImage(s0, 0, T, 10), col: COLS[i] })), grid: [] };
        for (let k = 1; k <= 12; k++) cache.grid.push({ xy: D.hLineImage(T * k / 12, 0, 1.5, 40), col: 'rgba(134,220,124,0.26)' }); }
      out.ghosts = cache.ghosts.filter(g => Math.abs(g.sigma - s) > 0.005);
      if (mode === 'grid') out.grid = cache.grid;
    }
    return out;
  }
  const st = new Stage('curveCv', (g, R) => {
    const d = data(), s = sg.value, n = d.curve.length / 2 - 1, upto = Math.max(1, Math.floor(n * frac));
    let mx = 0; for (let i = 0; i <= upto; i++) { const v = Math.hypot(d.curve[2 * i], d.curve[2 * i + 1]); if (isFinite(v)) mx = Math.max(mx, v); }
    const half = Math.min(9, Math.max(mode === 'one' ? 1.4 : 3.2, mx * 1.12)), tcur = tt.value * frac;
    const hit = Math.abs(s - 0.5) < 0.005 && zerosRef.list.some(z => Math.abs(z - tcur) < 0.4 && z <= tt.value);
    D.drawCurve(g, R, { curve: d.curve, frac, sigma: s, half, ghosts: d.ghosts, grid: d.grid, zerosHit: hit });
  });
  function closest() {
    data();
    const s = sg.value, T = tt.value * frac, n = Math.floor(main.length / 2) - 1, upto = Math.max(1, Math.floor(n * frac));
    let bi = 0, bv = Infinity; for (let i = 0; i <= upto; i++) { const v = Math.hypot(main[2 * i], main[2 * i + 1]); if (isFinite(v) && v < bv) { bv = v; bi = i; } }
    const h = T / Math.max(1, upto) * 1.2, f = t => E.cabs(E.zeta(s, t));
    let a = Math.max(0, bi * T / Math.max(1, upto) - h), b = bi * T / Math.max(1, upto) + h;
    for (let k = 0; k < 40; k++) { const c = a + (b - a) / 3, d = b - (b - a) / 3; if (f(c) < f(d)) b = d; else a = c; }
    return Math.min(bv, f((a + b) / 2));
  }
  function update() {
    st.invalidate();
    later('curve', () => {
      const s = sg.value, m = closest();
      tex('curveTex', `\\class{m5}{\\sigma}=${tn(s, 2)},\\quad \\class{m4}{t}\\le ${tn(tt.value * frac, 1)},\\qquad \\min|\\class{m1}{\\zeta}|=${tn(m, 3)}`);
      $('curveNote').textContent = m < 1e-6 ? 'The curve goes through 0: it meets a zero of ζ.' : 'The curve misses the origin.';
    }, 80);
  }
  segment('curveMode', v => { mode = v; st.invalidate(); });
  playing = player($('curvePlay'), 9, u => { frac = Math.max(0.01, u * u * (3 - 2 * u)); update(); }, () => { frac = 0.01; });
  $('curveHalf').addEventListener('click', () => { playing.stop(); sg.set(0.5); frac = 1; update(); });
  update();
  onZeros.push(() => st.invalidate());
  return st;
}

// ---- widget 6: Hardy Z --------------------------------------------------------------------------
const gramCache = new Map();
export function gramsIn(t0, t1) {
  const out = [], n0 = Math.max(-1, Math.ceil(E.theta(Math.max(t0, 7)) / Math.PI)), n1 = Math.floor(E.theta(t1) / Math.PI);
  for (let n = n0; n <= n1 && out.length < 60; n++) { if (!gramCache.has(n)) gramCache.set(n, E.gram(n)); out.push({ n, t: gramCache.get(n) }); }
  return out;
}
function zWidget() {
  let W = 45, theta = false, probe = null, m = null;
  const ZT0MAX = 306; // t0 + the widest window (90) stays under the 200th zero, 396.38
  const t0s = slider('zT0', v => v.toFixed(1), () => { probe = null; update(); });
  const st = new Stage('zCv', (g, R) => {
    const t0 = t0s.value, t1 = t0 + W;
    m = D.drawZ(g, R, { t0, t1, zeros: zerosRef.list, grams: gramsIn(t0, t1), showTheta: theta, probe });
  });
  function update() {
    st.invalidate();
    later('z', () => {
      const t0 = t0s.value, t1 = t0 + W, tp = probe ?? (t0 + t1) / 2, k = zerosRef.list.filter(z => z >= t0 && z <= t1).length;
      tex('zTex', `\\class{m4}{t}=${tn(tp, 3)},\\quad \\class{m1}{Z(t)}=${tn(E.hardyZ(tp), 4)},\\quad \\class{m6}{\\theta(t)}=${tn(E.theta(tp), 4)}\\\\[2pt] \\text{zeros in view: }${k}`);
    });
  }
  segment('zWin', v => { W = +v; update(); });
  $('zOpts').querySelector('button').addEventListener('click', e => { theta = !theta; e.currentTarget.classList.toggle('on', theta); st.invalidate(); });
  let lastX = 0;
  pointer(st, (x, y, ph) => {
    if (!m) return;
    if (ph === 'down') { lastX = x; probe = m.inv(x); update(); return; }
    if (ph === 'move') { const dt = -(x - lastX) / m.W * W; lastX = x; if (Math.abs(dt) > 0) { t0s.set(clamp(t0s.value + dt, 0, 306).toFixed(1)); probe = null; update(); } }
  });
  update();
  onZeros.push(update);
  return st;
}

// ---- widget 7: N(T) -------------------------------------------------------------------------------
function countWidget() {
  const tt = slider('countT', v => String(v), () => update());
  const st = new Stage('countCv', (g, R) => D.drawCount(g, R, { T: tt.value, zeros: zerosRef.list }));
  function update() {
    st.invalidate();
    later('count', () => {
      const T = tt.value, N = zerosRef.list.filter(z => z <= T).length, sm = E.riemannN(T);
      tex('countTex', `N(T)=${N},\\qquad \\class{m6}{\\tfrac{\\theta(T)}{\\pi}+1}=${tn(sm, 3)},\\qquad \\class{m5}{S(T)}=${tn(N - sm, 3)}`);
    });
  }
  update();
  onZeros.push(update);
  return st;
}

// ---- widget 8: ψ --------------------------------------------------------------------------------------
export function psiTable(n) {
  const a = new Float64Array(n + 1);
  for (const p of E.primesUpTo(n)) for (let q = p; q <= n; q *= p) a[q] += Math.log(p);
  for (let i = 1; i <= n; i++) a[i] += a[i - 1];
  return a;
}
function psiWidget() {
  let mode = 'psi'; const table = psiTable(150);
  const nn = slider('psiN', v => String(v), () => update());
  const xx = slider('psiX', v => String(v), () => update());
  const st = new Stage('psiCv', (g, R) => D.drawPsi(g, R, { X: xx.value, K: Math.min(nn.value, zerosRef.list.length), zeros: zerosRef.list, mode, psiAt: table }));
  function update() {
    st.invalidate();
    later('psi', () => {
      const K = Math.min(nn.value, zerosRef.list.length), X = xx.value; let worst = 0;
      for (let n = 10; n < X; n++) worst = Math.max(worst, Math.abs(E.psiExplicit(n + 0.5, zerosRef.list, K) - table[n]));
      tex('psiTex', `\\class{m3}{N}=${nn.value},\\qquad \\max_{10<x<${X}}\\bigl|\\psi(x)-\\hat\\psi_{N}(x)\\bigr|=${tn(worst, 2)}`);
    });
  }
  segment('psiMode', v => { mode = v; st.invalidate(); });
  player($('psiPlay'), 12, u => { nn.set(Math.round(u * 200)); update(); }, () => nn.set(0));
  update();
  onZeros.push(update);
  return st;
}

// ---- tables ---------------------------------------------------------------------------------------------
const ratTex = ([a, b]) => b === 1n ? String(a) : `${a < 0n ? '-' : ''}\\frac{${a < 0n ? -a : a}}{${b}}`;
export function bernRows() {
  const rows = [], gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
  for (let i = 0; i < 6; i++) {
    const n = 2 * i + 1, [bn, bd] = E.bernoulli(n + 1);
    let num = -bn, den = bd * BigInt(n + 1); const d = gcd(num, den); num /= d; den /= d;
    const k = i + 1, [a, b] = E.zetaEvenExact(k);
    rows.push(`\\class{m1}{\\zeta(-${n})}=-\\frac{B_{${n + 1}}}{${n + 1}}=${ratTex([num, den])}\\approx ${tn(Number(num) / Number(den), 6)}`);
    rows.push(`\\class{m1}{\\zeta(${2 * k})}=${ratTex([a, b])}\\,\\pi^{${2 * k}}\\approx ${tn(Number(a) / Number(b) * Math.pow(Math.PI, 2 * k), 6)}`);
  }
  return rows;
}
export function hadamardRows(zs) {
  const out = [];
  for (const N of [10, 50, 200]) {
    if (N > zs.length) continue;
    let p = 0.5; for (let k = 0; k < N; k++) p *= 1 + 2 / (0.25 + zs[k] * zs[k]);
    out.push(`N=${N}:\\qquad \\tfrac12\\prod_{k=1}^{N}\\Bigl(1+\\frac{2}{\\tfrac14+\\class{m3}{\\gamma_k}^{2}}\\Bigr)=${tn(p, 6)}\\qquad\\Bigl(\\xi(2)=\\tfrac{\\pi}{6}=${tn(Math.PI / 6, 6)}\\Bigr)`);
  }
  return out;
}
function tables() {
  const bt = $('bernTbl');
  for (const s of bernRows()) { const d = document.createElement('div'); d.className = 'sci-eq'; bt.append(d); typeset(d, s); }
}
function hadamard() {
  const box = $('hadEqs'); box.textContent = '';
  for (const s of hadamardRows(zerosRef.list)) { const d = document.createElement('div'); d.className = 'sci-eq'; box.append(d); typeset(d, s); }
}

// ---- boot ----------------------------------------------------------------------------------------------------
typesetAll(document.getElementById('doc'));
const compute = makeCompute();
const stages = [mapWidget(compute), walkWidget(), realWidget(), symWidget(), curveWidget(), zWidget(), countWidget(), psiWidget()];
tables();
compute.zeros(200).then(z => { zerosRef.list = z; hadamard(); onZeros.forEach(f => f()); stages.forEach(s => s.invalidate()); });
