// ============================================================================
//  SceneAnything  ·  lod-lab.js — Figure 2, the level-of-detail lab
// ----------------------------------------------------------------------------
//  Builds the world (world.js), measures it once per (scene, seed), and
//  classifies again on every threshold change (cheap). Draws the camera
//  view from world.drawList with a "cover" fit, so the same code fills the
//  16:9 figure and the full-window saver. The map shows the elements from
//  above, coloured by level, with the camera path and the view cone.
//
//  createLodLab() returns { set(state), play(on), redraw(), state }.
//  grep -n: "function paint"  "function paintMap"  "function reclass"
//           "function pickAt"  "const THR"
// ============================================================================
import { makeWorld, measure, classify, drawList, camera, pick, PRESETS, LV_COL, UNSEEN_COL, W, H } from './world.js';
import { LOD_DEFAULTS } from './data.js';

const $ = id => document.getElementById(id);
const DPR = () => Math.min(2, window.devicePixelRatio || 1);
const css = c => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${c[3] ?? 1})`;
const LV_NAME = ['recipe (L0)', 'fitted instance (L1)', 'part by part (L2)'];

// [key, label, min, max, step, unit]
const THR = [
  ['n1', 'n₁', 1, 12, 1, 'frames'], ['a1', 'α₁', 0, 1, 0.01, '%'], ['a0', 'α₀', 0.1, 5, 0.1, '%'],
  ['n2', 'n₂', 1, 24, 1, 'frames'], ['w0', 'w₀', 2, 40, 1, 'px'], ['tau', 'τ', 0.3, 0.95, 0.01, ''],
];

export function createLodLab() {
  const S = { scene: 'city', seed: 7, mode: 'render', t: 0, rule: true, thr: { ...LOD_DEFAULTS, a2: 0, m0: 0 }, picked: -1 };
  let world, M, cls, playing = false, raf = 0, last = 0;
  const cv = $('lodCanvas'), ctx = cv.getContext('2d'), mp = $('lodMap'), mctx = mp.getContext('2d');

  function rebuild() { world = makeWorld(S.scene, S.seed); M = measure(world); S.picked = -1; $('lodT').max = world.T - 1; reclass(); }
  function reclass() { cls = classify(world, M, S.thr, S.rule); stats(); paint(); paintMap(); showPick(); }

  function fit(c) {
    const r = c.getBoundingClientRect(), d = DPR(), w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    return [w, h];
  }
  function xf() { const [w, h] = fit(cv), k = Math.max(w / W, h / H); return { k, ox: (w - W * k) / 2, oy: (h - H * k) / 2, w, h }; }

  function paint() {
    if (!world) return;
    const T = xf();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, T.w, T.h);
    ctx.setTransform(T.k, 0, 0, T.k, T.ox, T.oy);
    for (const p of drawList(world, cls, S.t, S.mode)) {
      if (p.t === 'grad') { const g = ctx.createLinearGradient(0, p.y0, 0, p.y1); g.addColorStop(0, css(p.c0)); g.addColorStop(1, css(p.c1)); ctx.fillStyle = g; ctx.fillRect(-W, p.y0, 3 * W, p.y1 - p.y0); continue; }
      ctx.fillStyle = css(p.c); ctx.beginPath();
      if (p.t === 'rect') ctx.rect(p.x, p.y, p.w, p.h);
      else if (p.t === 'ell') ctx.ellipse(p.x, p.y, Math.max(0.3, p.rx), Math.max(0.3, p.ry), 0, 0, 6.2832);
      else { ctx.moveTo(p.p[0], p.p[1]); for (let i = 2; i < p.p.length; i += 2) ctx.lineTo(p.p[i], p.p[i + 1]); ctx.closePath(); }
      ctx.fill();
    }
    if (S.picked >= 0) { // outline the picked element
      const e = world.els[S.picked], C = camera(world, S.t);
      const pr = (X, Y) => { const dx = X - C.x, dy = Y - C.y, dz = e.z - C.z, zc = dz * C.c - dy * C.s, yc = dy * C.c + dz * C.s; return [W / 2 + C.f * dx / zc, H / 2 - C.f * yc / zc]; };
      const a = pr(e.x - e.w / 2, 0), b = pr(e.x + e.w / 2, e.h);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 / T.k; ctx.strokeRect(a[0] - 3, b[1] - 3, b[0] - a[0] + 6, a[1] - b[1] + 6);
    }
    $('lodTag').textContent = `frame ${S.t + 1} / ${world.T}`;
  }

  function paintMap() {
    if (!world) return;
    const [w, h] = fit(mp);
    mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.fillStyle = '#05070a'; mctx.fillRect(0, 0, w, h);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const e of world.els) { x0 = Math.min(x0, e.x); x1 = Math.max(x1, e.x); z0 = Math.min(z0, e.z); z1 = Math.max(z1, e.z); }
    const P = world.P.path; x0 = Math.min(x0, P[0]); x1 = Math.max(x1, P[1]); z0 = Math.min(z0, P[2]);
    const pad = 10 * DPR(), k = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (z1 - z0));
    const X = x => w / 2 + (x - (x0 + x1) / 2) * k, Y = z => h - pad - (z - z0) * k;
    const r = Math.max(1, 1.4 * DPR());
    world.els.forEach((e, i) => {
      const row = cls.rows[i];
      mctx.fillStyle = css(row.unseen ? [...UNSEEN_COL, 0.55] : [...LV_COL[row.level], 1]);
      const ww = Math.max(r * 2, e.w * k);
      mctx.fillRect(X(e.x) - ww / 2, Y(e.z) - r, ww, r * 2);
    });
    // camera path and view cone at frame t
    const C = camera(world, S.t), half = Math.atan(W / 2 / C.f), far = (z1 - z0) * 1.1;
    mctx.strokeStyle = 'rgba(255,255,255,0.5)'; mctx.lineWidth = DPR();
    mctx.beginPath(); mctx.moveTo(X(P[0]), Y(P[2])); mctx.lineTo(X(P[1]), Y(P[3])); mctx.stroke();
    mctx.fillStyle = 'rgba(255,255,255,0.06)'; mctx.beginPath(); mctx.moveTo(X(C.x), Y(C.z));
    mctx.lineTo(X(C.x - Math.tan(half) * far), Y(C.z + far)); mctx.lineTo(X(C.x + Math.tan(half) * far), Y(C.z + far)); mctx.closePath(); mctx.fill();
    mctx.fillStyle = '#fff'; mctx.beginPath(); mctx.arc(X(C.x), Y(C.z), 3 * DPR(), 0, 6.2832); mctx.fill();
    if (S.picked >= 0) { const e = world.els[S.picked]; mctx.strokeStyle = '#fff'; mctx.strokeRect(X(e.x) - 5, Y(e.z) - 5, 10, 10); }
  }

  function stats() {
    const n = world.els.length, c = cls.count, pct = v => (100 * v / n).toFixed(0) + '%';
    const unit = S.scene === 'city' ? 'building' : 'plant';
    $('lodNums').innerHTML = [
      ['elements', n],
      [`<span class="m2">part by part</span>`, `${c[2]} · ${pct(c[2])}`],
      [`<span class="m1">fitted instance</span>`, `${c[1]} · ${pct(c[1])}`],
      [`<span class="m3">recipe</span>`, `${c[0]} · ${pct(c[0])}`],
      [`<span class="unseen">of which never seen</span>`, cls.unseen],
      ['L2 candidates that failed F', cls.fellBack],
      [`${unit} pixels built part by part`, (100 * cls.share2).toFixed(0) + '%'],
    ].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
  }

  function showPick() {
    const el = $('lodPick');
    if (S.picked < 0) { el.textContent = 'No element picked. Tap one in the camera view.'; return; }
    const e = world.els[S.picked], r = cls.rows[S.picked];
    const name = e.kind === 'plant' ? e.sub : e.kind, yes = b => b ? 'pass' : 'fail';
    if (r.unseen) { el.innerHTML = `<b>${name}</b> #${e.id}: no mask in any frame, so it is a <span class="m3">recipe</span>, marked inferred.`; return; }
    el.innerHTML = `<b>${name}</b> #${e.id}, ${e.parts.length} parts, separability ${e.sep.toFixed(2)} (hidden from the tests). ` +
      `|T| = ${r.Tn} frames, median share ${r.med.toFixed(3)}%, ${r.nA0} frames ≥ α₀, w = ${r.w.toFixed(1)} px over m = ${r.m} part masks, median fit IoU ${r.F.toFixed(2)}. ` +
      `S₁ ${yes(r.S1)}, S₂ ${yes(r.S2)}, F ${yes(r.Fp)}. Proposed ${LV_NAME[r.proposed]}, built <b>${LV_NAME[r.level]}</b>.`;
  }

  function pickAt(ev) {
    const T = xf(), b = cv.getBoundingClientRect(), d = DPR();
    const x = ((ev.clientX - b.left) * d - T.ox) / T.k, y = ((ev.clientY - b.top) * d - T.oy) / T.k;
    S.picked = pick(world, S.t, x, y); paint(); paintMap(); showPick();
  }

  // controls
  function seg(id, items, key, after) {
    const box = $(id);
    box.innerHTML = items.map(([k, l]) => `<button data-k="${k}">${l}</button>`).join('');
    const sync = () => box.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === S[key]));
    box.onclick = e => { const b = e.target.closest('button'); if (!b) return; S[key] = b.dataset.k; sync(); after(); };
    sync(); return sync;
  }
  const syncScene = seg('lodScene', Object.entries(PRESETS).map(([k, p]) => [k, p.label]), 'scene', () => { S.t = 0; $('lodT').value = 0; rebuild(); });
  const syncMode = seg('lodMode', [['render', 'Scene'], ['levels', 'Levels']], 'mode', paint);
  $('lodThr').innerHTML = THR.map(([k, l, a, b, s, u]) => `<div class="ctl ctl-row"><label for="thr_${k}" class="ctl-l">${l}</label><input type="range" id="thr_${k}" min="${a}" max="${b}" step="${s}" value="${S.thr[k]}"><span class="val" id="thr_${k}V">${S.thr[k]}${u === '%' ? '%' : u ? ' ' + u : ''}</span></div>`).join('')
    + '<button class="btn" id="thrReset">Paper defaults</button>';
  const syncThr = () => THR.forEach(([k, , , , , u]) => { $('thr_' + k).value = S.thr[k]; $('thr_' + k + 'V').textContent = S.thr[k] + (u === '%' ? '%' : u ? ' ' + u : ''); });
  THR.forEach(([k]) => { $('thr_' + k).oninput = e => { S.thr[k] = +e.target.value; syncThr(); reclass(); }; });
  $('thrReset').onclick = () => { S.thr = { ...LOD_DEFAULTS, a2: 0, m0: 0 }; syncThr(); reclass(); };
  $('lodRule').onchange = e => { S.rule = e.target.checked; reclass(); };
  $('lodT').oninput = e => { S.t = +e.target.value; paint(); paintMap(); };
  $('lodSeed').onclick = () => { S.seed = 1 + Math.floor(Math.random() * 9999); rebuild(); };
  $('lodPlay').onclick = () => play(!playing);
  cv.addEventListener('click', pickAt);

  function tick(now) {
    if (!playing) return;
    if (now - last > 120) { last = now; S.t = (S.t + 1) % world.T; $('lodT').value = S.t; paint(); paintMap(); }
    raf = requestAnimationFrame(tick);
  }
  function play(on) {
    playing = on; $('lodPlay').textContent = on ? 'Pause' : 'Play';
    cancelAnimationFrame(raf); if (on) raf = requestAnimationFrame(tick);
  }
  new ResizeObserver(() => { paint(); paintMap(); }).observe(cv);
  new ResizeObserver(paintMap).observe(mp);

  rebuild();
  return {
    state: S, play, redraw: () => { paint(); paintMap(); },
    set(o) {
      const re = (o.scene && o.scene !== S.scene) || (o.seed && o.seed !== S.seed);
      Object.assign(S, o); syncScene(); syncMode(); $('lodRule').checked = S.rule;
      if (re) rebuild(); else reclass();
    },
  };
}
