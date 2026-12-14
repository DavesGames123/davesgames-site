// ============================================================================
//  Mosaic4D  ·  main.js — the five labs, the stage list and the saver hook
// ----------------------------------------------------------------------------
//  Figure 2  three boxes in flatland (boxes.js sequence, rayBox, toQ)
//  Figure 3  scale from noisy pairwise ratios, Eq. S2 (boxes.js recoverScales)
//  Figure 4  box optimization, Eq. 4 (boxes.js optimizePads)
//  Figure 5  frame codes and their attention bias (hrope.js)
//  Figure 7  Table 1 as bars (data.js TABLE1)
//  The saver hook shows Figure 2's canvas alone and plays the clips.
//
//  grep -n: "function boxesLab"  "function drawBoxes"  "function scaleLab"
//           "function padLab"  "function ropeLab"  "function bench"
//           "function stages"  "window.snSaver"
// ============================================================================
import { PAPER, LINKS, STAGES, METRICS, BENCHES, TABLE1 } from './data.js';
import { PATHS, FRAMES, GRID, sequence, rayBox, trueScale, inBox, occupancy, recoverScales, optimizePads } from './boxes.js';
import { H16, KINDS, codes, beta, N as BAND } from './hrope.js';

const $ = id => document.getElementById(id);
const DPR = () => Math.min(2, window.devicePixelRatio || 1);
const f2 = x => x.toFixed(2), f3 = x => x.toFixed(3);

export const COL = { seq: '#f0b04a', cube: '#7fb2ff', ray: '#5fe0c8', body: '#d9c7a4', clip: '#ff5454', ink: '#d8dee6', dim: '#8692a0', grid: 'rgba(150,180,210,0.10)', d4: '#b49cff', d3: '#8692a0' };

function seg(el, items, on, pick) {
  el.innerHTML = items.map((t, i) => `<button type="button" class="${i === on ? 'on' : ''}" data-i="${i}">${t}</button>`).join('');
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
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

// ── header ──
function header() {
  $('byline').textContent = `${PAPER.authors}, ${PAPER.org}. arXiv:${PAPER.arxiv}${PAPER.version}, ${PAPER.date}. Paper ${PAPER.licence}; code not yet released.`;
  $('links').innerHTML = [['arxiv', 'arXiv'], ['pdf', 'PDF'], ['site', 'Project page'], ['video', 'Video'], ['repo', 'Repository']]
    .map(([k, l]) => `<a href="${LINKS[k]}" target="_blank" rel="noopener">${l}</a>`).join('');
  for (const a of document.querySelectorAll('a[data-link]')) {
    a.href = LINKS[a.dataset.link];
    if (!LINKS[a.dataset.link].startsWith('..')) { a.target = '_blank'; a.rel = 'noopener'; }
  }
}

// ── clips: computed once per motion ─────────────────────────────────────────
const clips = [];
const clip = i => clips[i] || (clips[i] = sequence(PATHS[i]));

// ── Figure 2: three boxes ───────────────────────────────────────────────────
const MODES = ['seq', 'cube', 'ray'];
const bx = { path: 0, mode: 2, pad: 0, t: 0, slide: 0, playing: false, raf: 0, last: 0, saver: false };

// the current ray-anchored box for frame f: pad choice and slide
function rayFor(f) {
  const box = bx.pad === 0 ? f.b0 : f.bs;
  const s0 = bx.pad === 0 ? f.s0 : f.ss;
  return { box, s: s0 * Math.exp(bx.slide) };
}
// view bounds of a clip: the sequence box plus a margin, camera included
function view(S) {
  const B = S.seqBox, r = B.side / 2 + 0.5;
  return { zTop: B.centre[1] + r, xHalf: Math.max(Math.abs(B.centre[0] - r), Math.abs(B.centre[0] + r), 0.5 * (B.centre[1] + r) * Math.tan(Math.PI / 6)) };
}
function boxSquare(f, mode) {
  const S = clip(bx.path);
  if (mode === 'seq') return S.seqBox;
  if (mode === 'cube') return f.cube;
  const { box, s } = rayFor(f);
  return { centre: [box.c[0] * box.d / s, box.c[1] * box.d / s], u: box.perp, v: box.c, side: 1 / s };
}

export function drawBoxes(cv, opt = {}) {
  const F = fit(cv); if (!F) return;
  const { g, w, h } = F, S = clip(bx.path), f = S.frames[bx.t], mode = MODES[bx.mode];
  g.fillStyle = '#06080b'; g.fillRect(0, 0, w, h);
  // view: z from -0.5 (camera row) to 8.6, x centred; image strip at the bottom
  const strip = opt.cover ? 0 : 26, V = view(S), zMin = -0.4;
  const sc = Math.min((h - strip - 12) / (V.zTop - zMin), w / (2 * V.xHalf));
  const ox = w / 2, oy = h - strip - 8 - (0 - zMin) * sc;
  const P = (x, z) => [ox + x * sc, oy - z * sc];
  // field of view and a few rays
  const half = Math.PI / 6;   // half of the 60 degree field of view
  g.strokeStyle = 'rgba(150,180,210,0.18)'; g.lineWidth = 1;
  for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(...P(0, 0)); g.lineTo(...P(sd * Math.tan(half) * 9, 9)); g.stroke(); }
  // silhouette rays
  g.strokeStyle = 'rgba(217,199,164,0.07)';
  f.sil.hits.forEach((hit, u) => { if (!hit || u % 2) return; g.beginPath(); g.moveTo(...P(0, 0)); g.lineTo(...P(hit[0], hit[1])); g.stroke(); });
  // ghosts of the other frames (sequence box shows the whole trajectory)
  if (mode === 'seq') for (const o of S.frames) if (o !== f) drawCreature(g, P, sc, o.parts, 'rgba(217,199,164,0.10)');
  // the box
  const B = boxSquare(f, mode), colour = COL[mode];
  const corner = (l, a) => P(B.centre[0] + B.u[0] * l + B.v[0] * a, B.centre[1] + B.u[1] * l + B.v[1] * a);
  const hs = B.side / 2;
  if (mode === 'ray') {   // crop wedge: rays through the mid-plane edges
    const { box, s } = rayFor(f);
    g.strokeStyle = 'rgba(95,224,200,0.28)'; g.setLineDash([4, 4]);
    for (const sd of [-1, 1]) { const e = [(box.perp[0] * sd * 0.5 + box.c[0] * box.d) / s, (box.perp[1] * sd * 0.5 + box.c[1] * box.d) / s]; g.beginPath(); g.moveTo(...P(0, 0)); g.lineTo(...P(e[0] * 1.6, e[1] * 1.6)); g.stroke(); }
    g.setLineDash([]);
  }
  // latent grid: 16 cells a side
  g.lineWidth = 1;
  g.strokeStyle = mode === 'ray' ? 'rgba(95,224,200,0.12)' : mode === 'cube' ? 'rgba(127,178,255,0.12)' : 'rgba(240,176,74,0.12)';
  for (let i = 1; i < 16; i++) {
    const k = -hs + B.side * i / 16;
    g.beginPath(); g.moveTo(...corner(k, -hs)); g.lineTo(...corner(k, hs)); g.stroke();
    g.beginPath(); g.moveTo(...corner(-hs, k)); g.lineTo(...corner(hs, k)); g.stroke();
  }
  g.strokeStyle = colour; g.lineWidth = 2;
  g.beginPath(); g.moveTo(...corner(-hs, -hs)); g.lineTo(...corner(hs, -hs)); g.lineTo(...corner(hs, hs)); g.lineTo(...corner(-hs, hs)); g.closePath(); g.stroke();
  // the creature, clipped points in red
  drawCreature(g, P, sc, f.parts, COL.body);
  const outside = X => {
    if (mode === 'ray') { const { box, s } = rayFor(f); return !inBox(box, s, X); }
    const dx = X[0] - B.centre[0], dz = X[1] - B.centre[1];
    return Math.abs(dx * B.u[0] + dz * B.u[1]) > hs || Math.abs(dx * B.v[0] + dz * B.v[1]) > hs;
  };
  g.fillStyle = COL.clip;
  let nOut = 0;
  for (const X of f.pts) if (outside(X)) { nOut++; const [x, y] = P(X[0], X[1]); g.fillRect(x - 1.2, y - 1.2, 2.4, 2.4); }
  // camera
  g.fillStyle = COL.ink; g.beginPath(); const [cx, cy] = P(0, 0); g.moveTo(cx, cy - 6); g.lineTo(cx - 7, cy + 5); g.lineTo(cx + 7, cy + 5); g.closePath(); g.fill();
  // one voxel and its pixel (ray mode)
  let pix = -1;
  if (mode === 'ray') {
    const { box, s } = rayFor(f);
    const l = 0.22, a = box.d - 0.18;
    const X = [(box.perp[0] * l + box.c[0] * a) / s, (box.perp[1] * l + box.c[1] * a) / s];
    const Fp = 80 / Math.tan(Math.PI / 6);
    pix = Math.floor(X[0] / X[1] * Fp + 80);
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(...P(0, 0)); g.lineTo(...P(X[0] * 1.25, X[1] * 1.25)); g.stroke();
    const [vx, vy] = P(X[0], X[1]), cs = B.side / 16 * sc / 2;
    g.fillStyle = '#ffffff'; g.fillRect(vx - cs, vy - cs, cs * 2, cs * 2);
  }
  // image strip
  if (strip) {
    const y0 = h - strip + 4, pw = (w - 20) / 160;
    for (let u = 0; u < 160; u++) {
      g.fillStyle = f.sil.hits[u] ? '#9c8d72' : '#141a22';
      if (u === pix) g.fillStyle = '#ffffff';
      g.fillRect(10 + u * pw, y0, Math.max(1, pw - 0.4), 12);
    }
    g.fillStyle = COL.dim; g.font = '10px system-ui, sans-serif'; g.textAlign = 'left';
    g.fillText('image (one row of 160 px)', 10, y0 + 22);
  }
  if (!opt.cover) {
    g.fillStyle = COL.dim; g.font = '11px system-ui, sans-serif'; g.textAlign = 'left';
    g.fillText(`frame ${bx.t}`, 10, 16);
  }
  return { nOut, pix };
}

function drawCreature(g, P, sc, parts, colour) {
  g.strokeStyle = colour; g.lineCap = 'round';
  for (const p of parts) { g.lineWidth = Math.max(1, 2 * p.r * sc); g.beginPath(); g.moveTo(...P(p.a[0], p.a[1])); g.lineTo(...P(p.b[0], p.b[1])); g.stroke(); }
}

function boxesNums(res) {
  const S = clip(bx.path), f = S.frames[bx.t], mode = MODES[bx.mode];
  const B = boxSquare(f, mode), occ = occupancy(f.parts, B);
  const { box, s } = rayFor(f);
  const list = [
    ['cells on the creature', `${occ} of ${GRID * GRID}`],
    ['surface points cut off', `${(100 * res.nOut / f.pts.length).toFixed(1)} %`],
    ['pad target p*', f3(f.pstar)],
  ];
  if (mode === 'ray') list.push(['pad in use', f3(box.pad)], ['box distance d', f2(box.d)], ['scale s', f3(s)], ['voxel reads pixel', res.pix]);
  else list.push(['mean cells, this box', Math.round(S.frames.reduce((a, o) => a + o.occ[mode], 0) / FRAMES)], ['mean cells, ray-anchored at p*', Math.round(S.frames.reduce((a, o) => a + o.occ.ray, 0) / FRAMES)]);
  $('bxNums').innerHTML = rows(list);
}

function boxesLab() {
  const cv = $('bxCanvas');
  const draw = () => { const r = drawBoxes(cv); if (r) boxesNums(r); };
  seg($('bxPath'), PATHS.map(p => p.name), 0, i => { bx.path = i; draw(); scaleRedraw(); padRedraw(); });
  seg($('bxMode'), ['sequence box', 'per-frame cube', 'ray-anchored'], 2, i => { bx.mode = i; draw(); });
  seg($('bxPad'), ['fixed 1.2', 'target p*'], 0, i => { bx.pad = i; draw(); });
  $('bxT').oninput = e => { bx.t = +e.target.value; $('bxTv').textContent = bx.t; draw(); };
  $('bxS').oninput = e => { bx.slide = +e.target.value / 100; $('bxSv').textContent = f2(Math.exp(bx.slide)); draw(); };
  $('bxPlay').onclick = () => {
    bx.playing = !bx.playing; $('bxPlay').textContent = bx.playing ? 'Pause' : 'Play';
    const tick = now => {
      if (!bx.playing) return;
      if (now - bx.last > 280) { bx.last = now; bx.t = (bx.t + 1) % FRAMES; $('bxT').value = bx.t; $('bxTv').textContent = bx.t; draw(); }
      bx.raf = requestAnimationFrame(tick);
    };
    bx.raf = requestAnimationFrame(tick);
  };
  new ResizeObserver(() => { if (!bx.saver) draw(); }).observe(cv);
  draw();
}

// ── Figure 3: scale from ratios ─────────────────────────────────────────────
const sc = { sigma: 0.1, seed: 3 };
let scaleRedraw = () => {};
function scaleLab() {
  const mat = $('scMat'), map = $('scMap');
  scaleRedraw = () => {
    const S = clip(bx.path), logS = S.frames.map(f => Math.log(f.ss));
    const sorted = logS.slice().sort((a, b) => a - b), med = (sorted[7] + sorted[8]) / 2;
    const { R, lambda } = recoverScales(logS, sc.sigma, sc.seed);
    // matrix
    const A = fit(mat);
    if (A) {
      const { g, w, h } = A, n = FRAMES, cs = Math.min(w, h) / n, x0 = (w - cs * n) / 2;
      g.fillStyle = '#06080b'; g.fillRect(0, 0, w, h);
      for (let u = 0; u < n; u++) for (let v = 0; v < n; v++) {
        const x = Math.max(-1, Math.min(1, R[u][v] / 0.3));
        g.fillStyle = x >= 0 ? `rgba(95,224,200,${Math.abs(x)})` : `rgba(240,176,74,${Math.abs(x)})`;
        if (u === v) g.fillStyle = '#1a2230';
        g.fillRect(x0 + v * cs, u * cs, cs - 1, cs - 1);
      }
    }
    // map: true centres vs recovered
    const B = fit(map); if (!B) return;
    const { g, w, h } = B;
    g.fillStyle = '#06080b'; g.fillRect(0, 0, w, h);
    const V = view(S), s2 = Math.min((h - 16) / (V.zTop + 0.4), w / (2 * V.xHalf)), P = (x, z) => [w / 2 + x * s2, h - 8 - (z + 0.4) * s2];
    g.strokeStyle = 'rgba(150,180,210,0.18)';
    for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(...P(0, 0)); g.lineTo(...P(sd * Math.tan(Math.PI / 6) * 9, 9)); g.stroke(); }
    let eHead = 0, eConst = 0;
    S.frames.forEach((f, t) => {
      const X = f.rb.centre;
      const head = Math.exp(logS[t] - lambda[t] - med), cons = Math.exp(logS[t] - med);
      eHead += Math.abs(head - 1); eConst += Math.abs(cons - 1);
      const [tx, ty] = P(X[0], X[1]);
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1.5; g.beginPath(); g.arc(tx, ty, 6, 0, 7); g.stroke();
      for (const [k, c] of [[cons, COL.cube], [head, COL.ray]]) {
        const [x, y] = P(X[0] * k, X[1] * k);
        g.strokeStyle = c; g.globalAlpha = 0.45; g.beginPath(); g.moveTo(tx, ty); g.lineTo(x, y); g.stroke(); g.globalAlpha = 1;
        g.fillStyle = c; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill();
      }
    });
    g.fillStyle = COL.ink; g.beginPath(); const [cx, cy] = P(0, 0); g.moveTo(cx, cy - 6); g.lineTo(cx - 7, cy + 5); g.lineTo(cx + 7, cy + 5); g.fill();
    const lamErr = Math.sqrt(lambda.reduce((a, l, t) => a + (l - (logS[t] - med)) ** 2, 0) / FRAMES);
    $('scNums').innerHTML = rows([
      ['spread of true log s', f3(sorted[15] - sorted[0])],
      ['λ error (rms)', f3(lamErr)],
      ['depth error, scale head', `${(100 * eHead / FRAMES).toFixed(1)} %`],
      ['depth error, constant size', `${(100 * eConst / FRAMES).toFixed(1)} %`],
    ]);
  };
  $('scN').oninput = e => { sc.sigma = +e.target.value / 100; $('scNv').textContent = f2(sc.sigma); scaleRedraw(); };
  $('scRe').onclick = () => { sc.seed++; scaleRedraw(); };
  const ro = new ResizeObserver(() => scaleRedraw()); ro.observe(mat); ro.observe(map);
  scaleRedraw();
}

// ── Figure 4: box optimization ──────────────────────────────────────────────
const pd = { K: 1, sigma: 0.1, seed: 5 };
let padRedraw = () => {};
function padLab() {
  const cv = $('pdCanvas');
  padRedraw = () => {
    const S = clip(bx.path), pstar = S.frames.map(f => f.pstar);
    const pads = optimizePads(pstar, 4, pd.sigma, pd.seed)[pd.K];
    const A = fit(cv); if (!A) return;
    const { g, w, h } = A, top = 3.2, y = p => h - 22 - (h - 34) * Math.log(p) / Math.log(top);
    g.fillStyle = '#06080b'; g.fillRect(0, 0, w, h);
    g.font = '10px system-ui, sans-serif'; g.fillStyle = COL.dim; g.textAlign = 'right';
    for (const p of [1, 1.07, 1.2, 1.5, 2, 3]) { g.strokeStyle = COL.grid; g.beginPath(); g.moveTo(34, y(p)); g.lineTo(w - 6, y(p)); g.stroke(); g.fillText(p.toString(), 30, y(p) + 3); }
    const bw = (w - 44) / FRAMES;
    let nClip = 0, waste = 0;
    pads.forEach((p, t) => {
      const f = S.frames[t], b = rayBox(f.sil, p), s = trueScale(b, f.pts);
      const cut = f.pts.some(X => !inBox(b, s, X));
      if (cut) nClip++; waste += Math.max(0, p / pstar[t] - 1);
      const x = 40 + t * bw;
      g.fillStyle = cut ? 'rgba(255,84,84,0.75)' : 'rgba(95,224,200,0.6)';
      g.fillRect(x + 2, y(p), bw - 4, y(1) - y(p));
      g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y(pstar[t])); g.lineTo(x + bw, y(pstar[t])); g.stroke(); g.lineWidth = 1;
      g.fillStyle = COL.dim; g.textAlign = 'center'; g.fillText(t, x + bw / 2, h - 8);
    });
    $('pdNums').innerHTML = rows([
      ['frames that cut the creature', `${nClip} of ${FRAMES}`],
      ['mean excess pad (p / p* − 1)', `${(100 * waste / FRAMES).toFixed(1)} %`],
      ['frames with p* > 1.8', pstar.filter(p => p > 1.8).length],
    ]);
  };
  $('pdK').oninput = e => { pd.K = +e.target.value; $('pdKv').textContent = pd.K; padRedraw(); };
  $('pdN').oninput = e => { pd.sigma = +e.target.value / 100; $('pdNv').textContent = f2(pd.sigma); padRedraw(); };
  $('pdRe').onclick = () => { pd.seed++; padRedraw(); };
  new ResizeObserver(() => padRedraw()).observe(cv);
  padRedraw();
}

// ── Figure 5: frame codes ───────────────────────────────────────────────────
const rp = { kind: 2, T: 16, m: 3, n: 9, seed: 1, phi: null };
function ropeLab() {
  const had = $('rpHad'), bet = $('rpBeta');
  let rnd = 1;
  const rand = () => { rnd = (rnd * 16807) % 2147483647; return rnd / 2147483647; };
  const recode = () => { rnd = rp.seed * 7919 + 1; rp.phi = codes(KINDS[rp.kind], rp.T, rand); };
  const draw = () => {
    const A = fit(had);
    if (A) {
      const { g, w, h } = A, cs = Math.min(w, h) / BAND, x0 = (w - cs * BAND) / 2;
      g.fillStyle = '#06080b'; g.fillRect(0, 0, w, h);
      for (let r = 0; r < BAND; r++) for (let k = 0; k < BAND; k++) {
        g.fillStyle = H16[r][k] > 0 ? '#c9d6e3' : '#1d2633';
        g.fillRect(x0 + k * cs, r * cs, cs - 1, cs - 1);
      }
      for (let k = 0; k < BAND; k++) if (H16[rp.m][k] === H16[rp.n][k]) { g.fillStyle = 'rgba(95,224,200,0.8)'; g.fillRect(x0 + k * cs + cs * 0.3, BAND * cs - cs * 0.1 - 4, cs * 0.4, 4); }
      g.strokeStyle = COL.seq; g.lineWidth = 2;
      for (const r of [rp.m, rp.n]) g.strokeRect(x0 + 1, r * cs + 1, cs * BAND - 2, cs - 2);
    }
    const B = fit(bet); if (!B) return;
    const { g, w, h } = B, T = rp.T, cs = Math.min(w, h) / T, x0 = (w - cs * T) / 2, M = beta(rp.phi);
    g.fillStyle = '#06080b'; g.fillRect(0, 0, w, h);
    let off = 0, offMin = Infinity, offMax = -Infinity;
    for (let m = 0; m < T; m++) for (let n = 0; n < T; n++) {
      const v = M[m][n] / 16;
      g.fillStyle = v >= 0 ? `rgba(95,224,200,${Math.min(1, v)})` : `rgba(240,176,74,${Math.min(1, -v)})`;
      g.fillRect(x0 + n * cs, m * cs, cs - 0.5, cs - 0.5);
      if (m !== n) { off = Math.max(off, Math.abs(M[m][n])); offMin = Math.min(offMin, M[m][n]); offMax = Math.max(offMax, M[m][n]); }
    }
    const agree = H16[rp.m].filter((x, k) => x === H16[rp.n][k]).length;
    const say = {
      0: `No frame code: β = 16 for every pair. Tokens at one voxel in different frames look the same to attention, so the frames drift (Table 2, 3D-RoPE).`,
      1: `T-RoPE: β falls from 16 as |m − n| grows (off-diagonal ${offMin.toFixed(1)} to ${offMax.toFixed(1)}). Near frames attend more, so the code carries the order of the frames.`,
      2: rp.T <= 16
        ? `H-RoPE: β = 16 on the diagonal and ${off < 1e-9 ? '0' : off.toFixed(2)} everywhere else, in any order. Rows ${rp.m} and ${rp.n} agree on ${agree} of 16 columns.`
        : `H-RoPE with ${rp.T} images: the codes come from the 8 bases of 128. β = 16 on the diagonal; off it, |β| ≤ ${off.toFixed(1)}, with no order.`,
    };
    $('rpSay').textContent = say[rp.kind];
  };
  seg($('rpKind'), ['none (3D-RoPE)', 'T-RoPE', 'H-RoPE'], 2, i => { rp.kind = i; recode(); draw(); });
  $('rpT').oninput = e => { rp.T = +e.target.value; $('rpTv').textContent = rp.T; recode(); draw(); };
  $('rpShuf').onclick = () => { rp.seed++; rp.m = (rp.m + 5) % BAND; rp.n = (rp.n + 3) % BAND; if (rp.m === rp.n) rp.n = (rp.n + 1) % BAND; recode(); draw(); };
  had.onclick = e => {
    const r = had.getBoundingClientRect(), cs = Math.min(r.width, r.height) / BAND, row = Math.floor((e.clientY - r.top) / cs);
    if (row < 0 || row >= BAND || row === rp.n) return;
    rp.m = rp.n; rp.n = row; draw();
  };
  const ro = new ResizeObserver(draw); ro.observe(had); ro.observe(bet);
  recode(); draw();
}

// ── Figure 7: Table 1 ───────────────────────────────────────────────────────
function bench() {
  const st = { b: 1, m: 1 };
  const draw = () => {
    const M = METRICS[st.m], vals = TABLE1.map(r => r.v[st.b][st.m]);
    const best = M.low ? Math.min(...vals) : Math.max(...vals), max = Math.max(...vals);
    $('bnAbout').textContent = `${M.label} (${M.low ? 'lower' : 'higher'} is better): ${M.about}.`;
    $('bnBars').innerHTML = TABLE1.map((r, i) => {
      const v = vals[i], cls = r.kind === 'ours' ? 'k-ours' : r.kind === '4D' ? 'k-4d' : 'k-3d';
      return `<div class="bar ${cls}${v === best ? ' best' : ''}"><div class="bl">${r.m}${r.fixed ? ' <span class="fx">◆</span>' : ''}</div><div class="bt"><div class="bf" style="width:${(100 * v / max).toFixed(1)}%"></div><span>${v.toFixed(3)}${v === best ? ' best' : ''}</span></div></div>`;
    }).join('');
  };
  seg($('bnBench'), BENCHES, 1, i => { st.b = i; draw(); });
  seg($('bnMetric'), METRICS.map(m => m.label), 1, i => { st.m = i; draw(); });
  draw();
}

function stages() {
  $('stages').innerHTML = STAGES.map(s => `<li><b>Stage ${s.n}. ${s.name}.</b> ${s.what}</li>`).join('');
}

// ── saver: Figure 2 alone, playing the clips ────────────────────────────────
let saverTimer = 0, saverRaf = 0;
window.snSaver = {
  enter(opts = {}) {
    document.documentElement.classList.add('m4-saver');
    bx.saver = true; bx.playing = false;
    const cv = $('bxCanvas');
    let k = Math.abs(Math.floor(opts.seed ?? Math.random() * 1e6));
    const shot = () => {
      bx.path = k % PATHS.length; bx.mode = [2, 2, 0, 2, 1][k % 5]; bx.pad = 1; bx.slide = 0; bx.t = 0; k++;
      const step = 360 + 300 * (opts.calm ?? 0.5);
      let last = 0;
      cancelAnimationFrame(saverRaf);
      const tick = now => {
        if (now - last > step) { last = now; drawBoxes(cv, { cover: true }); bx.t++; }
        if (bx.t < FRAMES) saverRaf = requestAnimationFrame(tick);
        else { bx.t = FRAMES - 1; saverTimer = setTimeout(shot, 2400); }
      };
      saverRaf = requestAnimationFrame(tick);
    };
    shot();
    return { canvas: cv, warmupMs: 400 };
  },
  exit() {
    clearTimeout(saverTimer); cancelAnimationFrame(saverRaf);
    document.documentElement.classList.remove('m4-saver');
    bx.saver = false; bx.path = 0; bx.mode = 2; bx.pad = 0; bx.t = 0; bx.slide = 0;
    $('bxPath').children[0].click(); $('bxMode').children[2].click(); $('bxPad').children[0].click();
    $('bxT').value = 0; $('bxTv').textContent = 0; $('bxS').value = 0; $('bxSv').textContent = '1.00';
  },
};

header();
boxesLab();
scaleLab();
padLab();
ropeLab();
bench();
stages();
