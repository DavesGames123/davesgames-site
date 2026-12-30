// NOBODY, TAKEN APART · main.js — the figures and the saver hook. The maths is
// in models.js, the head shader in head-gpu.js. A figure draws on demand; the
// cheek and the eyes animate and stop when off screen or the tab is hidden.
import * as M from './models.js';
import { createHead } from './head-gpu.js';

const $ = id => document.getElementById(id);
const STILL = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const INK = '#eae1d5', DIM = '#9d8d7f', RULE = 'rgba(226,200,170,0.20)', HAEM = '#e2735c', VEIN = '#8fb3c4', UMBER = '#c99a68';

function fit(canvas, draw) {          // 2D canvas at device resolution, in CSS px
  const run = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(2, window.devicePixelRatio || 1);
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
    const c = canvas.getContext('2d');
    c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); c.font = '12px Inter, system-ui, sans-serif';
    draw(c, w, h);
  };
  new ResizeObserver(run).observe(canvas);
  return run;
}
function loop(el, want, step) {       // step(dt) while on screen and want()
  let seen = false, id = 0, last = 0;
  const tick = now => {
    id = 0;
    if (!seen || document.hidden || !want()) return;
    step(Math.min(0.05, last ? (now - last) / 1000 : 1 / 60)); last = now;
    id = requestAnimationFrame(tick);
  };
  const wake = () => { if (!id) { last = 0; id = requestAnimationFrame(tick); } };
  new IntersectionObserver(es => { seen = es[es.length - 1].isIntersecting; wake(); }).observe(el);
  document.addEventListener('visibilitychange', wake);
  return wake;
}

// ── head ────────────────────────────────────────────────────────────────────
const SAY = [
  'The mesh of the model, with no surface. Each line is an edge of GNM; each second line is drawn bold.',
  'The same mesh as a white surface under one lamp. All that you read now is form, and it looks like plaster.',
  'The colour alone, with no lamp and no shadow. It comes from a scan: lips, brows, stubble, spots of sun. Plate 2 shows where such colours come from.',
  'The same colour in studio light. Light spreads under the skin, two highlights show the oil on it (Plate 3), and pores break them into grain.',
  'Real strands, each with its own root, bend, colour and shadow: cropped hair, brows, lashes and stubble. Nothing is painted on the scalp.',
];
const head = { yaw: 0.30, pitch: -0.07, step: 5, gpu: null, ctx: null, pending: false, dirty: true, seen: false, slow: 0, late: 0, timer: 0 };
const headCanvas = $('head');
// One frame at a time: the next one waits until the GPU is done. A new view goes
// first; frames that only refine a still view leave the GPU free half of the time.
function headDraw() { head.dirty = true; headNext(); }
function headNext() {
  if (head.pending || !head.gpu || !head.seen || document.hidden) return;
  head.pending = true;
  requestAnimationFrame(async () => {
    const moving = head.dirty, cw = headCanvas.clientWidth, ch = headCanvas.clientHeight; head.dirty = false;
    // slow: 0 all, 1 less hair in motion, 2 and 3 also a smaller picture in motion
    const k = Math.min(window.devicePixelRatio || 1, 1.5, 1100 / Math.max(cw, ch, 1)) * (moving ? [1, 1, 0.65, 0.45][head.slow] : 1);
    const w = Math.max(2, Math.round(cw * k)), h = Math.max(2, Math.round(ch * k));
    if (headCanvas.width !== w || headCanvas.height !== h) { headCanvas.width = w; headCanvas.height = h; }
    const t0 = performance.now(), more = head.gpu.draw(head.ctx.getCurrentTexture().createView(), { w, h, yaw: head.yaw, pitch: head.pitch, step: head.step, back: $('back').checked, close: $('close').checked, lite: head.slow > 0 });
    await head.gpu.idle();
    const ms = performance.now() - t0;
    if (moving) { head.late = ms > 22 ? head.late + 1 : 0; if (head.late > 3 && head.slow < 3) { head.slow++; head.late = 0; } }
    head.pending = false;
    if (head.dirty) headNext();
    else if (more) { clearTimeout(head.timer); head.timer = setTimeout(headNext, moving ? 60 : Math.min(ms, 200)); }
  });
}
function noGPU(why) {
  head.gpu = null;
  headCanvas.hidden = true; $('headControls').hidden = true; $('stepSay').hidden = true;
  $('nogpu').hidden = false; $('nogpuWhy').textContent = why;
}
async function headInit() {
  $('stepSay').textContent = SAY[head.step - 1];
  for (const r of document.querySelectorAll('input[name=step]')) r.addEventListener('change', () => { head.step = +r.value; $('stepSay').textContent = SAY[head.step - 1]; headDraw(); });
  const turnTo = y => { head.yaw = M.clamp(y, -2.2, 2.2); $('yaw').value = head.yaw; headDraw(); };
  $('yaw').addEventListener('input', () => turnTo(+$('yaw').value));
  $('close').addEventListener('change', headDraw); $('back').addEventListener('change', headDraw);
  let drag = null;
  headCanvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; headCanvas.setPointerCapture(e.pointerId); headCanvas.classList.add('dragging'); });
  headCanvas.addEventListener('pointermove', e => {
    if (!drag) return;
    head.pitch = M.clamp(head.pitch - (e.clientY - drag.y) * 0.006, -0.5, 0.5);
    turnTo(head.yaw - (e.clientX - drag.x) * 0.009);
    drag = { x: e.clientX, y: e.clientY };
  });
  for (const t of ['pointerup', 'pointercancel']) headCanvas.addEventListener(t, () => { drag = null; headCanvas.classList.remove('dragging'); });
  headCanvas.addEventListener('keydown', e => {
    const k = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.06], ArrowDown: [0, -0.06] }[e.key];
    if (!k) return;
    e.preventDefault(); head.pitch = M.clamp(head.pitch + k[1], -0.5, 0.5); turnTo(head.yaw + k[0]);
  });
  try {
    const adapter = navigator.gpu && await navigator.gpu.requestAdapter();
    if (!adapter) return noGPU(navigator.gpu ? 'No graphics adapter is available.' : 'The browser has no WebGPU. It also stays closed on a page served over plain http.');
    const device = await adapter.requestDevice(), format = navigator.gpu.getPreferredCanvasFormat();
    head.ctx = headCanvas.getContext('webgpu');
    head.ctx.configure({ device, format, alphaMode: 'opaque' });
    const get = async f => { const r = await fetch(new URL(f, import.meta.url)); if (!r.ok) throw new Error(f + ' did not load.'); return r; };
    const image = async f => createImageBitmap(await (await get(f)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const [bin, skin, relief] = await Promise.all([get('head.bin').then(r => r.arrayBuffer()), image('skin.webp'), image('relief.webp')]);
    head.gpu = await createHead(device, format, { bin, skin, relief });
    device.lost.then(() => noGPU('The graphics device was lost. Reload the page to try again.'));
    new ResizeObserver(headDraw).observe(headCanvas);
    new IntersectionObserver(es => { head.seen = es[es.length - 1].isIntersecting; headNext(); }).observe(headCanvas);
    document.addEventListener('visibilitychange', headNext);
    headDraw();
  } catch (e) { noGPU(String(e && e.message || e)); }
}

// ── skin ────────────────────────────────────────────────────────────────────
function skinInit() {
  const logAt = (lo, hi, t) => lo * (hi / lo) ** t;
  const st = { blood: 1, pressed: false };     // blood: share of the slider value left
  const read = () => ({ mel: logAt(0.01, 0.3, +$('mel').value), blood: logAt(0.002, 0.15, +$('blood').value), oxy: +$('oxy').value });
  const plot = fit($('spec'), (c, w, h) => {
    const v = read(), L = 34, B = 24, T = 8, R = 6, top = 0.8;
    const X = l => L + (l - 400) / 300 * (w - L - R), Y = r => T + (1 - r / top) * (h - T - B);
    c.strokeStyle = RULE; c.fillStyle = DIM;
    for (let r = 0; r <= top + 1e-9; r += 0.2) { c.beginPath(); c.moveTo(L, Y(r)); c.lineTo(w - R, Y(r)); c.stroke(); c.fillText(Math.round(r * 100) + '%', 2, Y(r) + 4); }
    for (const l of [400, 500, 600, 700]) { c.textAlign = l === 700 ? 'right' : 'center'; c.fillText(l + ' nm', X(l), h - 4); }
    c.textAlign = 'left';
    const line = (spec, color, width, dash) => { c.beginPath(); spec.forEach((r, i) => c[i ? 'lineTo' : 'moveTo'](X(M.LAMBDA[i]), Y(Math.min(r, top)))); c.strokeStyle = color; c.lineWidth = width; c.setLineDash(dash); c.stroke(); c.setLineDash([]); };
    line(M.skinSpectrum(v.mel, v.blood, v.oxy), DIM, 1, [4, 4]);
    line(M.skinSpectrum(v.mel, v.blood * st.blood, v.oxy), INK, 2, []);
  });
  const draw = () => {
    const v = read(), rgb = M.skinRGB(v.mel, v.blood * st.blood, v.oxy);
    $('swatch').style.background = M.hex(rgb);
    $('melV').textContent = (v.mel * 100).toFixed(1) + '%';
    $('bloodV').textContent = (v.blood * st.blood * 100).toFixed(2) + '%';
    $('oxyV').textContent = Math.round(v.oxy * 100) + '%';
    $('skinRead').textContent = `${M.hex(rgb)} · luminance ${(M.luminance(rgb) * 100).toFixed(0)}% of white`;
    plot();
  };
  const goal = () => st.pressed ? 0.12 : 1;
  const run = loop($('spec'), () => Math.abs(st.blood - goal()) > 0.003, dt => { st.blood = M.bloodStep(st.blood, goal(), dt); draw(); });
  const press = on => {
    st.pressed = on; $('press').classList.toggle('on', on);
    if (STILL) { st.blood = goal(); draw(); } else run();
  };
  const b = $('press');
  b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); press(true); });
  for (const t of ['pointerup', 'pointercancel', 'blur']) b.addEventListener(t, () => press(false));
  b.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); press(true); } });
  b.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') press(false); });
  for (const id of ['mel', 'blood', 'oxy']) $(id).addEventListener('input', draw);
  draw();
}

// ── gloss ───────────────────────────────────────────────────────────────────
function glossInit() {
  const read = () => ({ a: +$('rough').value, k: +$('narrow').value, lamp: +$('lamp').value });
  const plot = fit($('lobes'), (c, w, h) => {
    const { a, k } = read(), L = 8, B = 24, T = 8;
    const at = (deg, two) => { const nh = Math.cos(deg * Math.PI / 180); return two ? k * M.ggxD(nh, M.lobeWidths(a)[0]) + (1 - k) * M.ggxD(nh, M.lobeWidths(a)[1]) : M.ggxD(nh, a); };
    const top = 1.08 * Math.max(at(0, false), at(0, true));
    const X = d => L + (d + 45) / 90 * (w - 2 * L), Y = v => T + (1 - v / top) * (h - T - B);
    c.strokeStyle = RULE; c.beginPath(); c.moveTo(L, Y(0)); c.lineTo(w - L, Y(0)); c.moveTo(X(0), T); c.lineTo(X(0), Y(0)); c.stroke();
    c.fillStyle = DIM; c.textAlign = 'center';
    for (const d of [-40, -20, 0, 20, 40]) c.fillText(d + '°', X(d), h - 6);
    c.textAlign = 'left';
    for (const [two, col] of [[false, VEIN], [true, HAEM]]) {
      c.beginPath(); for (let d = -45; d <= 45; d += 0.5) c[d > -45 ? 'lineTo' : 'moveTo'](X(d), Y(at(d, two)));
      c.strokeStyle = col; c.lineWidth = 2; c.stroke();
    }
  });
  function ball(canvas, two) {
    const { a, k, lamp } = read(), c = canvas.getContext('2d'), n = canvas.width, img = c.createImageData(n, n);
    const raw = [Math.sin(lamp) * 0.9, 0.44, Math.cos(lamp) * 0.9], L = raw.map(v => v / Math.hypot(...raw)), skin = M.skinRGB(0.03, 0.025, 0.7);
    const hl = Math.hypot(L[0], L[1], L[2] + 1), H = [L[0] / hl, L[1] / hl, (L[2] + 1) / hl];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n * 2.08 - 1.04, v = 1.04 - (y + 0.5) / n * 2.08, r = u * u + v * v;
      if (r >= 1) continue;
      const z = Math.sqrt(1 - r), nl = u * L[0] + v * L[1] + z * L[2], nh = u * H[0] + v * H[1] + z * H[2], nv = Math.max(z, 1e-3);
      const s = nl > 0 ? (two ? M.twoLobes(nh, nv, nl, H[2], a, k, 0.028) : M.lobe(nh, nv, nl, H[2], a, 0.028)) * nl * Math.PI * 3 : 0;
      const p = (y * n + x) * 4;
      for (let q = 0; q < 3; q++) img.data[p + q] = 255 * M.encode(M.clamp(skin[q] * (Math.max(nl, 0) * 1.5 + 0.08) + s, 0, 1));
      img.data[p + 3] = 255 * M.clamp((1 - Math.sqrt(r)) * n / 2, 0, 1);
    }
    c.putImageData(img, 0, 0);
  }
  const draw = () => {
    const { a, k } = read(), [an, aw] = M.lobeWidths(a);
    $('roughV').textContent = a.toFixed(2);
    $('narrowV').textContent = `${Math.round(k * 100)}% (widths ${an.toFixed(2)} and ${aw.toFixed(2)})`;
    plot(); ball($('ball1'), false); ball($('ball2'), true);
  };
  for (const id of ['rough', 'narrow', 'lamp']) $(id).addEventListener('input', draw);
  draw();
}

// ── hair ────────────────────────────────────────────────────────────────────
function hairInit() {
  const roots = M.makeRoots(150), rest = M.patch(0);
  const skinDraw = fit($('roots'), (c, w, h) => {
    const mesh = M.patch(+$('deform').value);
    const s = Math.min(w / 140, h / 66), ox = (w - 124 * s) / 2, oy = h - 8 * s;
    const P = ([x, y, z]) => [ox + (x + z * 0.45) * s, oy - (y + z * 0.38) * s];
    const path = pts => { c.beginPath(); pts.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...P(p))); };
    for (let i = mesh.tri.length - 1; i >= 0; i--) { path(mesh.tri[i].map(k => mesh.v[k])); c.closePath(); c.fillStyle = '#7a5a4c'; c.fill(); c.strokeStyle = 'rgba(234,225,213,0.35)'; c.lineWidth = 0.8; c.stroke(); }
    const frames = roots.map(r => ({ r, f: M.rootFrame(mesh, r) })).sort((a, b) => b.f.p[2] - a.f.p[2]);
    c.strokeStyle = '#1b0f0a'; c.lineWidth = 1.3;
    for (const { r, f } of frames) {
      const tip = f.p.map((v, k) => v + (f.n[k] * 0.75 + f.e[k] * 0.65) * r.len);
      const mid = f.p.map((v, k) => v + f.n[k] * r.len * 0.6 + f.e[k] * r.len * 0.15);
      c.beginPath(); c.moveTo(...P(f.p)); c.quadraticCurveTo(...P(mid), ...P(tip)); c.stroke();
    }
    const row = rest.v.slice(M.PATCH.nx, 2 * M.PATCH.nx), now = mesh.v.slice(M.PATCH.nx, 2 * M.PATCH.nx);
    path([...row, ...row.slice().reverse().map(p => [p[0] + 5, p[1] + 14, p[2]])]); c.closePath();
    c.fillStyle = 'rgba(201,154,104,0.34)'; c.fill(); c.strokeStyle = UMBER; c.lineWidth = 1.2; c.stroke();
    let gap = 0, at = 0;
    row.forEach((p, i) => { const d = Math.hypot(now[i][0] - p[0], now[i][1] - p[1]); if (d > gap) { gap = d; at = i; } });
    if (gap > 0.2) { path([row[at], now[at]]); c.strokeStyle = HAEM; c.lineWidth = 3; c.stroke(); }
    $('gapRead').textContent = `Widest gap under the card: ${gap.toFixed(1)} mm. The rooted strands stay on the skin.`;
  });
  $('deform').addEventListener('input', skinDraw);
  const N = 8;
  const grid = exact => (c, w, h) => {
    const r = +$('width').value / 2, shift = +$('shift').value, s = w / N, nx = Math.cos(0.32), ny = Math.sin(0.32);
    let total = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const d = (i + 0.5 - N / 2 - shift * 2) * nx + (j + 0.5 - N / 2) * ny;
      const a = exact ? M.coverage(d, r, nx, ny) : (Math.abs(d) <= r ? 1 : 0);
      total += a;
      const base = [199, 160, 140], hair = [30, 17, 11];
      c.fillStyle = `rgb(${base.map((b, k) => Math.round(b + (hair[k] - b) * a))})`; c.fillRect(i * s, j * s, s + 0.5, s + 0.5);
    }
    c.strokeStyle = VEIN; c.lineWidth = 1;
    for (const e of [-r, r]) { c.beginPath(); for (const j of [0, N]) c.lineTo(((e - (j - N / 2) * ny) / nx + N / 2 + shift * 2) * s, j * s); c.stroke(); }
    c.fillStyle = '#1b0f0a'; c.fillText(`ink ${total.toFixed(1)} px²`, 6, h - 8);
  };
  const a = fit($('cover'), grid(true)), b = fit($('cover1'), grid(false));
  const draw = () => { $('widthV').textContent = (+$('width').value).toFixed(2); a(); b(); };
  $('width').addEventListener('input', draw); $('shift').addEventListener('input', draw);
  draw();
}

// ── cheek ───────────────────────────────────────────────────────────────────
function cheekInit() {
  const body = M.makeBody(), blood = body.tris.map(() => 1), cv = $('body');
  let view = null, pointer = null, quiet = 0;
  const paint = fit(cv, (c, w, h) => {
    const s = Math.min(w / (body.nx + 1), h / (body.ny + 3)), ox = (w - (body.nx - 1) * s) / 2, oy = h - s;
    view = { s, ox, oy };
    const X = q => ox + q.x * s, Y = q => oy - q.y * s;
    c.fillStyle = '#d9cdbb'; c.fillRect(ox - s * 0.4, oy, (body.nx - 0.2) * s, s * 0.6);
    c.fillStyle = '#3a2d25'; c.fillText('bone', ox, oy + s * 0.45 + 2);
    body.tris.forEach((t, i) => {
      const k = M.clamp(blood[i], 0, 1.4), pale = [226, 196, 172], full = [190, 98, 82];
      c.fillStyle = `rgb(${pale.map((p, q) => Math.round(M.clamp(p + (full[q] - p) * (k * 0.7), 60, 255)))})`;
      c.beginPath(); t.t.forEach((id, j) => c[j ? 'lineTo' : 'moveTo'](X(body.p[id]), Y(body.p[id]))); c.closePath(); c.fill();
    });
    for (const e of body.edges) {
      const a = body.p[e.a], b = body.p[e.b], stiff = e.c < 1e-5;
      if (!stiff && Math.abs(a.rx - b.rx) + Math.abs(a.ry - b.ry) > 1.5) continue;
      c.strokeStyle = stiff ? 'rgba(60,30,20,0.75)' : 'rgba(40,18,12,0.22)'; c.lineWidth = stiff ? 1.4 : 0.8;
      c.beginPath(); c.moveTo(X(a), Y(a)); c.lineTo(X(b), Y(b)); c.stroke();
    }
    if (body.grab) { c.fillStyle = INK; c.beginPath(); c.arc(X(body.grab), Y(body.grab), 6, 0, 7); c.fill(); }
  });
  const advance = dt => {
    M.stepBody(body, 1 / 60);
    body.tris.forEach((t, i) => { blood[i] = M.bloodStep(blood[i], M.clamp(1 - 4 * (1 - M.areaRatio(body, t)), 0.05, 1.25), dt); });
  };
  const moving = () => body.grab || body.p.some(q => Math.abs(q.x - q.px) + Math.abs(q.y - q.py) > 2e-4) || blood.some(b => Math.abs(b - 1) > 0.02);
  const run = loop(cv, () => !STILL && (quiet > 0 || moving()), dt => { quiet--; advance(dt); paint(); });
  const poke = () => { quiet = 30; if (STILL) { for (let i = 0; i < 90; i++) advance(1 / 60); paint(); } else run(); };
  const fromSliders = () => {
    const i = Math.round(+$('fx').value * (body.nx - 1)), top = (body.ny - 1) * body.nx + i, q = body.p[top];
    body.grab = { i: top, x: q.rx, y: q.ry + +$('fy').value * 2.8 };
    poke();
  };
  $('fx').addEventListener('input', fromSliders); $('fy').addEventListener('input', fromSliders);
  const release = () => { pointer = null; body.grab = null; $('fy').value = 0; poke(); };
  $('let').addEventListener('click', release);
  const at = e => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left - view.ox) / view.s, y: (view.oy - (e.clientY - b.top)) / view.s }; };
  cv.addEventListener('pointerdown', e => {
    const m = at(e);
    let best = -1, d = 2.5;
    body.p.forEach((q, i) => { const k = Math.hypot(q.x - m.x, q.y - m.y); if (q.w && k < d) { d = k; best = i; } });
    if (best < 0) return;
    pointer = e.pointerId; cv.setPointerCapture(e.pointerId); body.grab = { i: best, ...m }; poke();
  });
  cv.addEventListener('pointermove', e => { if (e.pointerId !== pointer) return; const m = at(e); body.grab.x = M.clamp(m.x, -1, body.nx); body.grab.y = M.clamp(m.y, 0.3, body.ny + 2); poke(); });
  cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);
  paint();
}

// ── eyes ────────────────────────────────────────────────────────────────────
function eyesInit() {
  const tl = M.makeTimeline(3, 30), st = { t: 0, playing: !STILL };
  const gaze = () => $('dead').checked ? { x: 0, y: 0, lid: 0, target: -1 } : M.gazeAt(tl, st.t);
  const face = fit($('face'), (c, w, h) => {
    const g = gaze(), s = Math.min(w / 320, h / 130);
    c.translate(w / 2, h / 2); c.scale(s, s);
    for (const side of [-1, 1]) {
      const cx = side * 76, cy = -14, open = 24 * (1 - g.lid);
      const almond = () => { c.beginPath(); c.moveTo(cx - 44, cy); c.quadraticCurveTo(cx, cy - open * 1.7 + (24 - open) * 0.55, cx + 44, cy); c.quadraticCurveTo(cx, cy + open * 1.3 + (24 - open) * 0.55, cx - 44, cy); };
      c.save(); almond(); c.fillStyle = '#d8cdc2'; c.fill(); c.clip();
      const ix = cx + g.x * 3.4, iy = cy - g.y * 3.4;
      for (const [r, col] of [[20, '#3d4a35'], [15, '#6b6a3f'], [7.5, '#0c0806']]) { c.beginPath(); c.arc(ix, iy, r, 0, 7); c.fillStyle = col; c.fill(); }
      c.beginPath(); c.arc(cx - 6, cy - 7, 3.4, 0, 7); c.fillStyle = '#fff'; c.fill();
      c.restore();
      almond(); c.strokeStyle = UMBER; c.lineWidth = 2.4; c.stroke();
      c.beginPath(); c.moveTo(cx - 42, cy - 33 - g.y); c.quadraticCurveTo(cx, cy - 46 - g.y, cx + 42, cy - 33 - g.y); c.lineWidth = 5; c.strokeStyle = '#6d513c'; c.stroke();
    }
    c.beginPath(); c.moveTo(-34, 46); c.quadraticCurveTo(0, 36, 34, 46); c.quadraticCurveTo(0, 62, -34, 46); c.fillStyle = '#9c5a50'; c.fill();
  });
  const trace = fit($('trace'), (c, w, h) => {
    const X = t => t / tl.dur * w, dead = $('dead').checked;
    c.strokeStyle = RULE; c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w, h / 2); c.stroke();
    c.fillStyle = 'rgba(234,225,213,0.22)';
    if (!dead) for (const b of tl.blinks) c.fillRect(X(b), 0, Math.max(2, X(0.45)), h);
    for (const [key, col, k] of [['x', VEIN, 2.4], ['y', HAEM, 6]]) {
      c.beginPath();
      for (let i = 0; i <= w; i++) { const g = dead ? { x: 0, y: 0 } : M.gazeAt(tl, i / w * tl.dur); c[i ? 'lineTo' : 'moveTo'](i, h / 2 - M.clamp(g[key] * k, -h / 2 + 2, h / 2 - 2)); }
      c.strokeStyle = col; c.lineWidth = 1.2; c.stroke();
    }
    c.fillStyle = INK; c.fillRect(X(st.t) - 1, 0, 2, h);
    c.fillStyle = VEIN; c.fillText('across', 4, 12); c.fillStyle = HAEM; c.fillText('up and down', 56, 12);
  });
  const draw = () => {
    const g = gaze();
    $('time').value = st.t; $('timeV').textContent = st.t.toFixed(1) + ' s';
    $('gazeRead').textContent = $('dead').checked ? 'Both eyes fixed on one point, never closing.' : `Looking at ${M.TARGETS[g.target].name}${g.lid > 0.2 ? ', blinking' : ''}.`;
    face(); trace();
  };
  const run = loop($('face'), () => st.playing, dt => { st.t = (st.t + dt) % tl.dur; draw(); });
  const label = () => { $('play').textContent = st.playing ? 'Pause' : 'Play'; $('play').setAttribute('aria-pressed', String(st.playing)); };
  $('play').addEventListener('click', () => { st.playing = !st.playing; label(); run(); });
  $('time').addEventListener('input', () => { st.t = +$('time').value; draw(); });
  $('dead').addEventListener('change', draw);
  const scrub = e => { const b = $('trace').getBoundingClientRect(); st.t = M.clamp((e.clientX - b.left) / b.width, 0, 0.999) * tl.dur; draw(); };
  $('trace').addEventListener('pointerdown', e => { $('trace').setPointerCapture(e.pointerId); scrub(e); });
  $('trace').addEventListener('pointermove', e => { if (e.buttons) scrub(e); });
  label(); draw();
}

// ── frame ───────────────────────────────────────────────────────────────────
function frameInit() {
  const SPACE = { mesh: 'on the mesh', uv: 'on the skin map', light: 'from the lamps', screen: 'on the screen' };
  const steps = [...M.BAKED.map(p => ({ ...p, baked: true })), ...M.PASSES], list = $('passes');
  let at = 0;
  list.innerHTML = steps.map(p => `<li><button type="button"><span>${p.name}</span><small class="${p.baked ? 'baked' : ''}">${p.baked ? 'baked' : 'live'}</small></button></li>`).join('');
  const show = i => {
    at = (i + steps.length) % steps.length;
    [...list.children].forEach((li, k) => { li.className = k === at ? 'on' : k < at ? 'done' : ''; li.firstChild.setAttribute('aria-current', k === at ? 'step' : 'false'); });
    const p = steps[at];
    const note = p.baked ? 'Done once at load.' : `${SPACE[p.space]}. ${p.view ? 'Runs again for every camera view.' : 'Does not depend on where the camera is.'}`;
    $('passSay').innerHTML = `<b>${at + 1}. ${p.name}</b><br>${p.what}<br><span style="color:${p.baked ? UMBER : p.view ? HAEM : VEIN}">${note}</span>`;
  };
  [...list.children].forEach((li, k) => li.firstChild.addEventListener('click', () => show(k)));
  $('prev').addEventListener('click', () => show(at - 1)); $('next').addEventListener('click', () => show(at + 1));
  show(0);
}

// ── saver: the head alone, turning; without WebGPU the eyes of Plate 6 ──────
let saver = null;
window.snSaver = {
  enter(opts = {}) {
    const gpu = !!head.gpu, shot = gpu ? headCanvas : $('face');
    document.documentElement.classList.add('nb-saver');
    shot.classList.add('nb-shot');
    saver = { yaw: head.yaw, step: head.step, raf: 0, shot };
    if (!gpu) { if ($('play').getAttribute('aria-pressed') !== 'true') $('play').click(); return { canvas: shot, warmupMs: 300 }; }
    const hold = 5 + 7 * (opts.calm ?? 0.5), seed = Math.abs(Math.floor(opts.seed ?? Math.random() * 1e6)), t0 = performance.now();
    const tick = now => {
      const t = (now - t0) / 1000;
      head.step = [5, 1, 2, 3, 4][(seed + Math.floor(t / hold)) % 5];
      head.yaw = 0.75 * Math.sin(t * 0.22 + seed);
      headDraw();
      saver.raf = requestAnimationFrame(tick);
    };
    saver.raf = requestAnimationFrame(tick);
    return { canvas: shot, warmupMs: 500 };
  },
  exit() {
    if (!saver) return;
    cancelAnimationFrame(saver.raf);
    document.documentElement.classList.remove('nb-saver');
    saver.shot.classList.remove('nb-shot');
    head.yaw = saver.yaw; head.step = saver.step; saver = null;
    headDraw();
  },
};

headInit();
skinInit();
glossInit();
hairInit();
cheekInit();
eyesInit();
frameInit();
