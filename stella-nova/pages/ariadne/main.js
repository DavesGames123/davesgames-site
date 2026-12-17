// ============================================================================
//  Ariadne  ·  main.js — the labs, the result charts and the saver hook
// ----------------------------------------------------------------------------
//  Figure 2  patches: quadtree leaves, intra- and inter-patch graphs
//  Figure 3  one patch, one token: Eq. 1, the codebook, the 23 bits
//  Figure 4  decode: hard tiles against partition-of-unity blending, slice
//  Figure 5  optimized tokens: discrete sweeps through the frozen decoder
//  Figure 6  geometry as a signed distance (geometry.js)
//  Figures 7-9  Table 1, the geometry codecs, Figure 2 of the paper as bars
//  The saver hook shows Figure 4's canvas alone and cycles samples.
//  grep -n: "function patchLab"  "function drawPatches"  "function tokenLab"
//           "function decodeLab"  "export function drawField"  "function drawSlice"
//           "function optLab"  "function shapeLab"  "function bench"
//           "window.snSaver"
// ============================================================================
import { PAPER, LINKS, COLS, GROUPS, TABLE1, FOOTER, GEO_COLS, GEOMETRY, ABLATION, LATENT } from './data.js';
import * as E from './engine.js';
import * as G from './geometry.js';

const $ = id => document.getElementById(id);
const DPR = () => Math.min(2, window.devicePixelRatio || 1);
export const COL = { patch: '#ffa24a', nbr: '#5fe0c8', ink: '#d8dee6', dim: '#8692a0', line: 'rgba(150,180,210,0.16)', wall: '#20262e', err: '#ff5454', opt: '#b49cff' };
const f2 = x => x.toFixed(2), f3 = x => x.toFixed(3);

function seg(el, items, on, pick) {
  el.innerHTML = items.map((t, i) => `<button type="button" class="${i === on ? 'on' : ''}" data-i="${i}">${t}</button>`).join('');
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    [...el.children].forEach(c => c.classList.toggle('on', c === b));
    pick(+b.dataset.i);
  };
}
function fit(cv) {
  const w = cv.clientWidth, h = cv.clientHeight, d = DPR();
  if (!w || !h) return null;
  if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
  const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0);
  return { g, w, h };
}
const rows = pairs => pairs.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
// world [-1, 1]^2 into a square view
function view(w, h, pad = 10, zoom = null, cover = false) {
  if (cover) { const k = Math.max(w, h) / 2, cx = w < h ? -0.3 : 0; return { X: x => w / 2 + (x - cx) * k, Y: y => h / 2 - y * k, k, cx }; }
  const s = (Math.min(w, h) - 2 * pad) / 2;
  if (zoom) { const k = Math.min(w, h) / 2 / (zoom.h * 1.02); return { X: x => w / 2 + (x - zoom.c[0]) * k, Y: y => h / 2 - (y - zoom.c[1]) * k, k }; }
  return { X: x => w / 2 + x * s, Y: y => h / 2 - y * s, k: s };
}
// colour map for the density: deep blue, teal, sand, white
const STOPS = [[8, 16, 40], [22, 70, 120], [40, 150, 160], [150, 200, 150], [240, 210, 130], [255, 245, 230]];
export function cmap(t) {
  t = Math.max(0, Math.min(1, t)) * (STOPS.length - 1);
  const i = Math.min(STOPS.length - 2, Math.floor(t)), f = t - i, a = STOPS[i], b = STOPS[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
const css = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;

function header() {
  $('byline').textContent = `${PAPER.authors}, ${PAPER.org}. arXiv:${PAPER.arxiv}${PAPER.version}, ${PAPER.date}. Paper ${PAPER.licence}; code and weights ${PAPER.codeLicence}.`;
  $('links').innerHTML = [['arxiv', 'arXiv'], ['pdf', 'PDF'], ['repo', 'Code and weights'], ['phaedra', 'Phaedra (the earlier grid tokenizer)']]
    .map(([k, l]) => `<a href="${LINKS[k]}" target="_blank" rel="noopener">${l}</a>`).join('');
  for (const a of document.querySelectorAll('a[data-link]')) { a.href = LINKS[a.dataset.link]; a.target = '_blank'; a.rel = 'noopener'; }
}

// ── the shared sample ───────────────────────────────────────────────────────
const NMAX = [16, 32, 64, 128];
const st = { kind: 'mesh', nmax: 32, sel: -1, S: null, opt: null, sweeps: [], listeners: [] };
const cache = new Map();
function sample(kind, nmax) {
  const key = kind === 'grid' ? 'grid' : kind + nmax;
  if (!cache.has(key)) {
    const S = E.tokenize(kind, kind === 'grid' ? 16 : nmax);
    S.hard = E.reconstruct(S.P, S.tree, S.toks, S.Q, S.cov, false);
    S.blend = E.reconstruct(S.P, S.tree, S.toks, S.Q, S.cov, true);
    S.errHard = E.relL1(S.P, S.hard); S.errBlend = E.relL1(S.P, S.blend);
    cache.set(key, S);
  }
  return cache.get(key);
}
function setSample(kind = st.kind, nmax = st.nmax) {
  st.kind = kind; st.nmax = nmax; st.S = sample(kind, nmax); st.opt = null; st.sweeps = [];
  // keep the selection near the leading edge of the airfoil
  st.sel = E.locate(st.S.tree, -0.42, 0.42);
  if (st.sel < 0) st.sel = 0;
  for (const f of st.listeners) f();
}
const onSample = f => st.listeners.push(f);
const select = pid => { if (pid >= 0) { st.sel = pid; for (const f of st.listeners) f(true); } };

// ── Figure 2: patches ───────────────────────────────────────────────────────
function airfoilPath(g, V) {
  g.beginPath(); E.AIRFOIL.forEach(([x, y], i) => i ? g.lineTo(V.X(x), V.Y(y)) : g.moveTo(V.X(x), V.Y(y))); g.closePath();
}
function drawPatches(cv) {
  const F = fit(cv); if (!F || !st.S) return;
  const { g, w, h } = F, S = st.S, V = view(w, h), span = S.hi - S.lo;
  g.fillStyle = '#06080b'; g.fillRect(0, 0, w, h);
  const r = S.kind === 'grid' ? Math.max(1, V.k / 64) : 1.6;
  for (const p of S.P) { g.fillStyle = css(cmap((p[2] - S.lo) / span)); g.fillRect(V.X(p[0]) - r / 2, V.Y(p[1]) - r / 2, r, r); }
  g.strokeStyle = COL.line; g.lineWidth = 1;
  for (const L of S.tree.leaves) g.strokeRect(V.X(L.c[0] - L.h), V.Y(L.c[1] + L.h), 2 * L.h * V.k, 2 * L.h * V.k);
  airfoilPath(g, V); g.fillStyle = COL.wall; g.fill();
  const L = S.tree.leaves[st.sel]; if (!L) return;
  // inter-patch graph: 12 nearest patches
  g.strokeStyle = COL.nbr; g.lineWidth = 1.2;
  for (const q of L.nbr) {
    const M = S.tree.leaves[q];
    g.globalAlpha = 0.35; g.strokeRect(V.X(M.c[0] - M.h), V.Y(M.c[1] + M.h), 2 * M.h * V.k, 2 * M.h * V.k);
    g.globalAlpha = 0.9; g.beginPath(); g.moveTo(V.X(L.c[0]), V.Y(L.c[1])); g.lineTo(V.X(M.c[0]), V.Y(M.c[1])); g.stroke();
    g.fillStyle = COL.nbr; g.beginPath(); g.arc(V.X(M.c[0]), V.Y(M.c[1]), 2.5, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
  // intra-patch graph: every pair of points in the patch
  if (L.idx.length <= 64) {
    g.strokeStyle = 'rgba(255,162,74,0.25)'; g.lineWidth = 0.6; g.beginPath();
    for (let a = 0; a < L.idx.length; a++) for (let b = a + 1; b < L.idx.length; b++) {
      const p = S.P[L.idx[a]], q = S.P[L.idx[b]]; g.moveTo(V.X(p[0]), V.Y(p[1])); g.lineTo(V.X(q[0]), V.Y(q[1]));
    }
    g.stroke();
  }
  g.strokeStyle = COL.patch; g.lineWidth = 2;
  g.strokeRect(V.X(L.c[0] - L.h), V.Y(L.c[1] + L.h), 2 * L.h * V.k, 2 * L.h * V.k);
  g.setLineDash([4, 4]); g.lineWidth = 1;
  g.strokeRect(V.X(L.c[0] - 1.5 * L.h), V.Y(L.c[1] + 1.5 * L.h), 3 * L.h * V.k, 3 * L.h * V.k); g.setLineDash([]);
  for (const i of L.idx) { const p = S.P[i]; g.fillStyle = COL.patch; g.beginPath(); g.arc(V.X(p[0]), V.Y(p[1]), 2, 0, 7); g.fill(); }
}
function patchLab() {
  const cv = $('pcCanvas');
  const nums = () => {
    const S = st.S, N = S.P.length, T = S.tree.leaves.length, L = S.tree.leaves[st.sel];
    $('pcNums').innerHTML = rows([
      ['points', N.toLocaleString('en-US')],
      ['patches = tokens', T.toLocaleString('en-US')],
      ['points per patch, mean', (N / T).toFixed(1)],
      ['bits per point', (23 * T / N).toFixed(2)],
      ['compression vs 32-bit floats', (32 * N / (23 * T)).toFixed(1) + '×'],
      ['selected patch: points', L ? L.idx.length : '–'],
      ['selected patch: half-size h', L ? L.h.toFixed(4) : '–'],
    ]);
  };
  seg($('pcKind'), ['point cloud, refined at wall and shock', 'grid 128 × 128, 4 × 4 blocks'], 0, i => {
    setSample(i ? 'grid' : 'mesh', st.nmax);
    [...$('pcN').children].forEach(b => { b.disabled = i === 1; });
  });
  seg($('pcN'), NMAX.map(String), 1, i => setSample(st.kind, NMAX[i]));
  cv.onclick = e => {
    const r = cv.getBoundingClientRect(), V = view(r.width, r.height);
    select(E.locate(st.S.tree, (e.clientX - r.left - r.width / 2) / V.k, -(e.clientY - r.top - r.height / 2) / V.k));
  };
  onSample(() => { drawPatches(cv); nums(); });
  new ResizeObserver(() => drawPatches(cv)).observe(cv);
}

// ── Figure 3: one patch, one token ──────────────────────────────────────────
function drawPatchZoom(cv) {
  const F = fit(cv); if (!F || !st.S) return;
  const { g, w, h } = F, S = st.S, L = S.tree.leaves[st.sel], T = S.toks[st.sel];
  const V = view(w, h, 0, { c: L.c, h: 1.5 * L.h }), span = S.hi - S.lo;
  g.fillStyle = '#06080b'; g.fillRect(0, 0, w, h);
  // the decoded patch field over its whole support
  const n = 72, img = g.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = -1.5 + 3 * (i + 0.5) / n, v = 1.5 - 3 * (j + 0.5) / n, c = cmap((E.patchField(T, S.Q, u, v) - S.lo) / span), o = 4 * (j * n + i);
    img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
  }
  const tmp = document.createElement('canvas'); tmp.width = tmp.height = n; tmp.getContext('2d').putImageData(img, 0, 0);
  g.imageSmoothingEnabled = true;
  g.drawImage(tmp, V.X(L.c[0] - 1.5 * L.h), V.Y(L.c[1] + 1.5 * L.h), 3 * L.h * V.k, 3 * L.h * V.k);
  g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip(); airfoilPath(g, V); g.fillStyle = COL.wall; g.fill(); g.restore();
  g.strokeStyle = COL.patch; g.lineWidth = 2; g.strokeRect(V.X(L.c[0] - L.h), V.Y(L.c[1] + L.h), 2 * L.h * V.k, 2 * L.h * V.k);
  g.font = '11px system-ui, sans-serif'; g.fillStyle = COL.dim; g.fillText('support |u| ≤ 1.5', 8, h - 8);
  // the true values as rings: fill colour = truth
  for (const i of L.idx) {
    const p = S.P[i];
    g.fillStyle = css(cmap((p[2] - S.lo) / span)); g.strokeStyle = '#06080b'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(V.X(p[0]), V.Y(p[1]), 5, 0, 7); g.fill(); g.stroke();
  }
}
function drawBook(cv) {
  const F = fit(cv); if (!F || !st.S) return;
  const { g, w, h } = F, T = st.S.toks[st.sel], c = 16, s = Math.min(w, h) / c, n = 10;
  g.fillStyle = '#06080b'; g.fillRect(0, 0, w, h);
  const x0 = (w - s * c) / 2;
  for (let k = 0; k < E.SHAPE_N; k++) {
    const cx = x0 + (k % c) * s, cy = Math.floor(k / c) * s;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const v = E.shapeAt(k, -1 + 2 * (i + 0.5) / n, 1 - 2 * (j + 0.5) / n);
      g.fillStyle = css(cmap(0.5 + v / 4)); g.fillRect(cx + 1 + i * (s - 2) / n, cy + 1 + j * (s - 2) / n, (s - 2) / n + 0.5, (s - 2) / n + 0.5);
    }
  }
  const box = (k, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; g.strokeRect(x0 + (k % c) * s + 0.5, Math.floor(k / c) * s + 0.5, s - 1, s - 1); };
  T.top.forEach(k => box(k, COL.opt, 1.5));
  box(T.k, COL.patch, 2.5);
}
function tokenLab() {
  const z = $('tkPatch'), b = $('tkBook');
  const nums = () => {
    const S = st.S, L = S.tree.leaves[st.sel], T = S.toks[st.sel];
    const st1 = E.patchStats(L.idx.map(i => S.P[i][2])), bits = E.tokenBits(T).split(' ');
    $('tkBits').innerHTML = `<span class="b-amp">${bits[0]}</span><span class="b-morph">${bits[1].slice(0, 8)}</span><span class="b-scale">${bits[1].slice(8)}</span>`;
    $('tkNums').innerHTML = rows([
      ['points in the patch', L.idx.length],
      ['μ<sub>P</sub>, σ<sub>P</sub> (Eq. 1)', `${f3(st1.mu)}, ${f3(st1.sig)}`],
      ['shape code k (of 256)', T.k],
      ['cosine to the best code', f3(T.cos)],
      ['level: 10 bits', `${T.qm} → m = ${f3(S.Q.dm(T.qm))}`],
      ['scale: 5 bits', `${T.qs} → s = ${f3(S.Q.ds(T.qs))}`],
    ]);
  };
  onSample(() => { drawPatchZoom(z); drawBook(b); nums(); });
  b.onclick = e => {
    const r = b.getBoundingClientRect(), s = Math.min(r.width, r.height) / 16, x0 = (r.width - 16 * s) / 2;
    const k = Math.floor((e.clientY - r.top) / s) * 16 + Math.floor((e.clientX - r.left - x0) / s);
    if (k < 0 || k >= E.SHAPE_N) return;
    // try another code on this patch: refit level and scale, then redraw
    const S = st.S, L = S.tree.leaves[st.sel], U = L.idx.map(i => E.local(L, S.P[i][0], S.P[i][1])), Y = L.idx.map(i => S.P[i][2]), f = E.fitCode(k, U, Y);
    S.toks[st.sel] = { ...S.toks[st.sel], k, cos: f.cos, qs: S.Q.qs(f.s), qm: S.Q.qm(f.m) };
    S.blend = E.reconstruct(S.P, S.tree, S.toks, S.Q, S.cov, true); S.hard = E.reconstruct(S.P, S.tree, S.toks, S.Q, S.cov, false);
    S.errBlend = E.relL1(S.P, S.blend); S.errHard = E.relL1(S.P, S.hard);
    for (const fn of st.listeners) fn(true);
  };
  $('tkReset').onclick = () => { cache.delete(st.kind === 'grid' ? 'grid' : st.kind + st.nmax); const sel = st.sel; setSample(); select(sel); };
  const ro = new ResizeObserver(() => { drawPatchZoom(z); drawBook(b); }); ro.observe(z); ro.observe(b);
}

// ── Figure 4: decode ────────────────────────────────────────────────────────
const MODES = ['truth', 'hard tiles', 'blended (Eq. 2)', 'error × 10'];
const dc = { mode: 2 };
export function drawField(cv, opt = {}) {
  const F = fit(cv); if (!F || !st.S) return;
  const { g, w, h } = F, S = opt.S || st.S, toks = opt.toks || S.toks, mode = opt.mode ?? dc.mode;
  const V = view(w, h, 10, null, !!opt.cover), span = S.hi - S.lo;
  // the image covers the visible part of [-1, 1]^2
  const x0 = Math.max(-1, (0 - w / 2) / V.k + (V.cx || 0)), x1 = Math.min(1, (w - w / 2) / V.k + (V.cx || 0));
  const y1 = Math.min(1, h / 2 / V.k), y0 = -y1;
  const n = opt.res || 220, nh = Math.max(1, Math.round(n * (y1 - y0) / (x1 - x0))), img = g.createImageData(n, nh);
  for (let j = 0; j < nh; j++) for (let i = 0; i < n; i++) {
    const x = x0 + (x1 - x0) * (i + 0.5) / n, y = y1 - (y1 - y0) * (j + 0.5) / nh, o = 4 * (j * n + i);
    let c = [6, 8, 11];
    if (!E.inAirfoil(x, y)) {
      const t = E.rho(x, y);
      if (mode === 0) c = cmap((t - S.lo) / span);
      else {
        const v = E.decodeAt(S.tree, toks, S.Q, x, y, mode !== 1);
        if (!Number.isNaN(v)) c = mode === 3 ? cmap(Math.min(1, 10 * Math.abs(v - t) / span)) : cmap((v - S.lo) / span);
      }
    }
    img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
  }
  const tmp = document.createElement('canvas'); tmp.width = n; tmp.height = nh; tmp.getContext('2d').putImageData(img, 0, 0);
  g.fillStyle = '#06080b'; g.fillRect(0, 0, w, h);
  g.imageSmoothingEnabled = !!opt.smooth;
  g.drawImage(tmp, V.X(x0), V.Y(y1), (x1 - x0) * V.k, (y1 - y0) * V.k);
  airfoilPath(g, V); g.fillStyle = COL.wall; g.fill();
  if (opt.leaves) {
    g.strokeStyle = `rgba(6,8,11,${opt.leaves})`; g.lineWidth = 1;
    for (const L of S.tree.leaves) g.strokeRect(V.X(L.c[0] - L.h), V.Y(L.c[1] + L.h), 2 * L.h * V.k, 2 * L.h * V.k);
  }
  if (!opt.cover && st.sel >= 0) {
    const L = S.tree.leaves[st.sel];
    g.strokeStyle = COL.patch; g.lineWidth = 1.5; g.strokeRect(V.X(L.c[0] - L.h), V.Y(L.c[1] + L.h), 2 * L.h * V.k, 2 * L.h * V.k);
    g.setLineDash([3, 4]); g.beginPath(); g.moveTo(V.X(L.c[0] - 4 * L.h), V.Y(L.c[1])); g.lineTo(V.X(L.c[0] + 4 * L.h), V.Y(L.c[1])); g.stroke(); g.setLineDash([]);
  }
}
const SLICE_COLS = ['#ffa24a', '#5fe0c8', '#b49cff', '#7fb2ff', '#f06292', '#c5e17a'];
function drawSlice(cv) {
  const F = fit(cv); if (!F || !st.S) return;
  const { g, w, h } = F, S = st.S, L = S.tree.leaves[st.sel], y0 = L.c[1];
  const xa = Math.max(-1, L.c[0] - 4 * L.h), xb = Math.min(1, L.c[0] + 4 * L.h), n = 320, X = x => 40 + (x - xa) / (xb - xa) * (w - 50);
  g.fillStyle = '#06080b'; g.fillRect(0, 0, w, h);
  const per = new Map(), yhat = [], truth = [];
  for (let i = 0; i <= n; i++) {
    const x = xa + (xb - xa) * i / n, pid = E.locate(S.tree, x, y0);
    if (pid < 0 || E.inAirfoil(x, y0)) { yhat.push(NaN); truth.push(NaN); continue; }
    let D = 0; const here = [];
    for (const q of [pid, ...S.tree.leaves[pid].nbr]) {
      const M = S.tree.leaves[q], [u, v] = E.local(M, x, y0);
      if (Math.abs(u) >= E.SUPPORT || Math.abs(v) >= E.SUPPORT) continue;
      const wq = E.weight(u, v); D += wq; here.push([q, wq, E.patchField(S.toks[q], S.Q, u, v)]);
    }
    let N = 0;
    for (const [q, wq, f] of here) { N += wq * f; if (!per.has(q)) per.set(q, []); per.get(q).push([x, wq / D, f]); }
    yhat.push(N / D); truth.push(E.rho(x, y0));
  }
  const bands = [[8, h * 0.28], [h * 0.34, h * 0.62], [h * 0.68, h - 14]];
  g.font = '11px system-ui, sans-serif'; g.fillStyle = COL.dim;
  ['φk', 'fk', 'ŷ'].forEach((t, i) => g.fillText(t, 6, bands[i][0] + 12));
  let lo = Infinity, hi = -Infinity;
  for (const v of truth) if (!Number.isNaN(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  for (const arr of per.values()) for (const [, , f] of arr) { lo = Math.min(lo, f); hi = Math.max(hi, f); }
  const pad = (hi - lo) * 0.08 + 1e-6; lo -= pad; hi += pad;
  const Yv = (b, v) => bands[b][1] - (v - lo) / (hi - lo) * (bands[b][1] - bands[b][0]);
  let ci = 0;
  for (const [q, arr] of per) {
    const col = q === st.sel ? COL.patch : SLICE_COLS[1 + (ci++ % (SLICE_COLS.length - 1))];
    g.strokeStyle = col; g.lineWidth = q === st.sel ? 2 : 1.2;
    g.beginPath(); arr.forEach(([x, p], i) => { const yy = bands[0][1] - p * (bands[0][1] - bands[0][0]); i ? g.lineTo(X(x), yy) : g.moveTo(X(x), yy); }); g.stroke();
    g.beginPath(); arr.forEach(([x, , f], i) => i ? g.lineTo(X(x), Yv(1, f)) : g.moveTo(X(x), Yv(1, f))); g.stroke();
  }
  const line = (arr, col, lw, dash) => {
    g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash || []); g.beginPath(); let on = false;
    arr.forEach((v, i) => { if (Number.isNaN(v)) { on = false; return; } const x = X(xa + (xb - xa) * i / n); on ? g.lineTo(x, Yv(2, v)) : g.moveTo(x, Yv(2, v)); on = true; });
    g.stroke(); g.setLineDash([]);
  };
  line(truth, 'rgba(216,222,230,0.55)', 1, [4, 3]);
  line(yhat, COL.nbr, 2);
  for (const p of S.P) if (Math.abs(p[1] - y0) < L.h * 0.25 && p[0] >= xa && p[0] <= xb) { g.fillStyle = COL.ink; g.beginPath(); g.arc(X(p[0]), Yv(2, p[2]), 2, 0, 7); g.fill(); }
  g.strokeStyle = COL.line; g.beginPath(); for (const b of bands) { g.moveTo(40, b[1] + 0.5); g.lineTo(w - 10, b[1] + 0.5); } g.stroke();
}
function decodeLab() {
  const cv = $('dcField'), sl = $('dcSlice');
  const nums = () => {
    const S = st.S;
    $('dcNums').innerHTML = rows([
      ['rel-L1, hard tiles', f3(S.errHard) + ' %'],
      ['rel-L1, blended', f3(S.errBlend) + ' %'],
      ['tokens', S.tree.leaves.length],
      ['compression vs 32-bit floats', (32 * S.P.length / (23 * S.tree.leaves.length)).toFixed(1) + '×'],
    ]);
  };
  seg($('dcMode'), MODES, dc.mode, i => { dc.mode = i; drawField(cv); });
  cv.onclick = e => {
    const r = cv.getBoundingClientRect(), V = view(r.width, r.height);
    select(E.locate(st.S.tree, (e.clientX - r.left - r.width / 2) / V.k, -(e.clientY - r.top - r.height / 2) / V.k));
  };
  onSample(() => { drawField(cv); drawSlice(sl); nums(); });
  const ro = new ResizeObserver(() => { drawField(cv); drawSlice(sl); }); ro.observe(cv); ro.observe(sl);
}

// ── Figure 5: optimized tokens ──────────────────────────────────────────────
const op = { timer: 0 };
function drawOpt() {
  const S = st.S, m = fit($('opMap')), c = fit($('opChart'));
  if (m) {
    const { g, w, h } = m, V = view(w, h);
    g.fillStyle = '#06080b'; g.fillRect(0, 0, w, h);
    const toks = st.opt || S.toks;
    S.tree.leaves.forEach((L, i) => {
      const a = S.toks[i], b = toks[i], ch = a.k !== b.k || a.qs !== b.qs || a.qm !== b.qm;
      g.fillStyle = ch ? 'rgba(180,156,255,0.55)' : 'rgba(150,180,210,0.07)';
      g.fillRect(V.X(L.c[0] - L.h) + 0.5, V.Y(L.c[1] + L.h) + 0.5, 2 * L.h * V.k - 1, 2 * L.h * V.k - 1);
    });
    airfoilPath(g, V); g.fillStyle = COL.wall; g.fill();
  }
  if (c) {
    const { g, w, h } = c, errs = [S.errBlend, ...st.sweeps.map(s => s.err)], max = S.errBlend * 1.1, bw = (w - 60) / 6;
    g.fillStyle = '#06080b'; g.fillRect(0, 0, w, h);
    g.font = '11px system-ui, sans-serif';
    errs.forEach((e, i) => {
      const bh = (h - 44) * e / max, x = 44 + i * bw;
      g.fillStyle = i ? COL.opt : COL.dim; g.fillRect(x, h - 22 - bh, bw - 10, bh);
      g.fillStyle = COL.ink; g.fillText(e.toFixed(3), x, h - 26 - bh);
      g.fillStyle = COL.dim; g.fillText(i ? 'sweep ' + i : 'encoder', x, h - 8);
    });
    g.save(); g.translate(12, h / 2 + 30); g.rotate(-Math.PI / 2); g.fillStyle = COL.dim; g.fillText('rel-L1 error, %', 0, 0); g.restore();
  }
  const last = st.sweeps[st.sweeps.length - 1], toks = st.opt || S.toks;
  const changed = toks.filter((t, i) => t.k !== S.toks[i].k || t.qs !== S.toks[i].qs || t.qm !== S.toks[i].qm).length;
  $('opNums').innerHTML = rows([
    ["rel-L1, encoder's tokens", f3(S.errBlend) + ' %'],
    ['rel-L1, optimized tokens', last ? f3(last.err) + ' %' : '–'],
    ['error ratio', last ? f2(last.err / S.errBlend) : '–'],
    ['tokens changed', `${changed} of ${toks.length} (${(100 * changed / toks.length).toFixed(0)} %)`],
    ['bits', 'unchanged: 23 per token'],
  ]);
}
function runSweeps(k = 4, then) {
  clearTimeout(op.timer);
  const S = st.S;
  if (!st.opt) st.opt = S.toks.map(t => ({ ...t }));
  const step = () => {
    if (st.sweeps.length >= 5 || k-- <= 0) { if (then) then(); return; }
    E.optimizeSweep(S.P, S.tree, st.opt, S.Q, S.cov);
    st.sweeps.push({ err: E.relL1(S.P, E.reconstruct(S.P, S.tree, st.opt, S.Q, S.cov, true)) });
    drawOpt(); op.timer = setTimeout(step, 350);
  };
  step();
}
function optLab() {
  $('opRun').onclick = () => runSweeps(5);
  $('opReset').onclick = () => { clearTimeout(op.timer); st.opt = null; st.sweeps = []; drawOpt(); };
  onSample(sel => { if (!sel) clearTimeout(op.timer); drawOpt(); });
  const ro = new ResizeObserver(drawOpt); ro.observe($('opMap')); ro.observe($('opChart'));
}

// ── Figure 6: geometry ──────────────────────────────────────────────────────
const SP = 0.012, sh = { nmax: 16, P: null, S: null, seg: null, acc: null, lattice: false };
function shapeEncode() {
  sh.P = sh.P || G.outlinePoints(SP);
  sh.S = G.encodeShape(sh.P, sh.nmax);
  sh.seg = G.contour(G.decodeGrid(sh.S, 301), 301);
  sh.acc = G.accuracy(sh.seg, SP);
}
export function drawShape(cv, opt = {}) {
  const F = fit(cv); if (!F || !sh.S) return;
  const { g, w, h } = F, V = view(w, h, opt.cover ? 0 : 10);
  g.fillStyle = '#06080b'; g.fillRect(0, 0, w, h);
  const n = 160, img = g.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const d = G.sdf(-1 + 2 * (i + 0.5) / n, 1 - 2 * (j + 0.5) / n), o = 4 * (j * n + i), t = d < 0 ? 30 : 10;
    img.data[o] = t; img.data[o + 1] = t + 6; img.data[o + 2] = t + 14; img.data[o + 3] = 255;
  }
  const tmp = document.createElement('canvas'); tmp.width = tmp.height = n; tmp.getContext('2d').putImageData(img, 0, 0);
  g.drawImage(tmp, V.X(-1), V.Y(1), 2 * V.k, 2 * V.k);
  g.strokeStyle = COL.line; g.lineWidth = 1;
  for (const L of sh.S.tree.leaves) g.strokeRect(V.X(L.c[0] - L.h), V.Y(L.c[1] + L.h), 2 * L.h * V.k, 2 * L.h * V.k);
  if (sh.lattice) {
    g.fillStyle = COL.dim;
    for (const L of sh.S.tree.leaves) for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) { g.beginPath(); g.arc(V.X(L.c[0] + u * L.h), V.Y(L.c[1] + v * L.h), 1.6, 0, 7); g.fill(); }
  }
  g.fillStyle = 'rgba(216,222,230,0.5)';
  for (const p of sh.P) g.fillRect(V.X(p[0]) - 0.8, V.Y(p[1]) - 0.8, 1.6, 1.6);
  g.lineWidth = 2.2; g.lineCap = 'round';
  for (const [p, q] of sh.seg) {
    const e = Math.min(1, Math.abs(G.sdf((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)) / SP / 2);
    g.strokeStyle = `rgb(${95 + 160 * e | 0},${224 - 140 * e | 0},${200 - 116 * e | 0})`;
    g.beginPath(); g.moveTo(V.X(p[0]), V.Y(p[1])); g.lineTo(V.X(q[0]), V.Y(q[1])); g.stroke();
  }
}
function shapeLab() {
  const cv = $('shCanvas');
  const nums = () => {
    const S = sh.S;
    $('shNums').innerHTML = rows([
      ['outline points', sh.P.length],
      ['leaves = tokens', S.tree.leaves.length],
      ['bits per point (tree included)', f2(S.bpp)],
      ['compression vs 2 × 32-bit coordinates', S.compression.toFixed(1) + '×'],
      ['mean distance to the true outline', f3(sh.acc.mean) + ' spacings'],
      ['worst vertex', f2(sh.acc.worst) + ' spacings'],
    ]);
  };
  const redo = () => { shapeEncode(); drawShape(cv); nums(); };
  seg($('shN'), ['8', '16', '32', '64'], 1, i => { sh.nmax = [8, 16, 32, 64][i]; redo(); });
  seg($('shLat'), ['outline', 'outline + 3 × 3 lattices'], 0, i => { sh.lattice = !!i; drawShape(cv); });
  redo();
  new ResizeObserver(() => drawShape(cv)).observe(cv);
}

// ── Figures 7-9: the paper's numbers ────────────────────────────────────────
const METHOD_COL = ['#5fe0c8', '#7fb2ff', '#f0b04a', '#9fe8d8', '#b49cff', '#f06292', '#8692a0'];
function bench() {
  const b = { g: 0, side: 0 };
  const sets = [[0, 1, 2], [3, 4, 5, 6]];
  const draw = () => {
    const cols = sets[b.side].filter(c => TABLE1.some(r => r[0] === GROUPS[b.g] && r[3][c] != null));
    const rowsT = TABLE1.filter(r => r[0] === GROUPS[b.g]);
    $('bnKey').innerHTML = cols.map(c => `<span><i style="background:${METHOD_COL[c]}"></i>${COLS[c]}</span>`).join('');
    $('bnBars').innerHTML = rowsT.map(r => {
      const vals = cols.map(c => r[3][c]), max = Math.max(...vals), best = Math.min(...vals);
      return `<div class="brow"><div class="bl">${r[1]} <span class="dim">${r[2]}×</span></div><div class="bset">${cols.map((c, i) => `<div class="bt"><div class="bf" style="width:${(100 * vals[i] / max).toFixed(1)}%;background:${METHOD_COL[c]}"></div><span>${vals[i]}${vals[i] === best ? ' ◂' : ''}</span></div>`).join('')}</div></div>`;
    }).join('');
    $('bnFoot').innerHTML = cols.map(c => `<span><b>${COLS[c]}</b>: ${FOOTER.errRatio[c]}× error, ${FOOTER.enc2d[c]} 2D, ${FOOTER.enc3d[c]} 3D</span>`).join('');
  };
  seg($('bnGroup'), GROUPS, 0, i => { b.g = i; draw(); });
  seg($('bnSide'), ['one model: Ariadne vs other tokenizers', 'fitted per dataset or per sample'], 0, i => { b.side = i; draw(); });
  draw();
  // geometry codecs
  const gd = { s: 0 };
  const geo = () => {
    const r = GEOMETRY[gd.s], max = Math.max(...r[2]), best = Math.min(...r[2]);
    $('geoBars').innerHTML = r[2].map((v, i) => `<div class="bar"><div class="bl">${GEO_COLS[i]}</div><div class="bt"><div class="bf" style="width:${(100 * v / max).toFixed(1)}%;background:${i === 0 || i === 4 ? '#5fe0c8' : '#8692a0'}"></div><span>${v}${v === best ? ' ◂ best' : ''}</span></div></div>`).join('');
    $('geoAbout').textContent = `${r[0]}: every codec at Ariadne's bits per point, ${r[1]}× smaller than single-precision coordinates.`;
  };
  seg($('geoSet'), GEOMETRY.map(r => r[0]), 0, i => { gd.s = i; geo(); });
  geo();
  const bar = (list, max, good) => list.map(([k, v, n]) => `<div class="bar"><div class="bl">${k}</div><div class="bt"><div class="bf" style="width:${(100 * v / max).toFixed(1)}%;background:${good(v) ? '#5fe0c8' : '#f0b04a'}"></div><span>${v}×${n != null ? `, worse on ${n}/28` : ''}</span></div></div>`).join('');
  $('abBars').innerHTML = bar(ABLATION, 2.1, v => v < 1);
  $('ltBars').innerHTML = bar(LATENT, 1.05, v => v < 1);
}

// ── saver: Figure 4's canvas alone ──────────────────────────────────────────
let saverTimer = 0;
window.snSaver = {
  enter(opts = {}) {
    document.documentElement.classList.add('ar-saver');
    const cv = $('dcField');
    let k = Math.abs(Math.floor(opts.seed ?? Math.random() * 1e6));
    const hold = 2600 + 2400 * (opts.calm ?? 0.5);
    const shots = [];
    const plan = () => {
      const kind = k % 5 === 4 ? 'grid' : 'mesh', nmax = NMAX[(k * 7 + 1) % 4];
      k++;
      const S = sample(kind, nmax);
      shots.push({ S, mode: 0, leaves: 0 }, { S, mode: 0, leaves: 0.8 }, { S, mode: 1, leaves: 0.5 }, { S, mode: 2, leaves: 0 }, { S, mode: 3, leaves: 0 });
    };
    const next = () => {
      if (!shots.length) plan();
      const s = shots.shift();
      drawField(cv, { S: s.S, mode: s.mode, leaves: s.leaves, cover: true, res: 360, smooth: s.mode !== 1 });
      saverTimer = setTimeout(next, hold);
    };
    next();
    return { canvas: cv, warmupMs: 300 };
  },
  exit() {
    clearTimeout(saverTimer);
    document.documentElement.classList.remove('ar-saver');
    drawField($('dcField'));
  },
};

header();
patchLab();
tokenLab();
decodeLab();
optLab();
shapeLab();
bench();
setSample('mesh', 32);
