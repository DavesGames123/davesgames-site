// ============================================================================
//  QAPT  ·  main.js — the viewer, the dial, the lab, the charts, the saver hook
// ----------------------------------------------------------------------------
//  Figure 1, 11  the authors' video loops: play only while they are in view
//  Figure 2      one scene, three questions: a divider between two images
//  Figure 5      the budget dial: six renders of two regions
//  Figure 6      the lab: tracer.js spends the same paths two ways, live
//  Figure 7      the patch grid of the lab's plan and the attention mask
//  Figure 10     Table 5 as an SVG chart (data.js TABLE5)
//  Figure 12     Table 2 as bars, with Tables 1 and 7
//  Figure 13     Table 4 as bars
//  The saver hook shows the lab's question-aware canvas alone and changes
//  the question, the view and the budget every 5 to 12 s.
//
//  grep -n: "function header"  "function loops"  "function viewer"
//           "function dial"  "function labFrame"  "function labDraw"
//           "function labNums"  "function labInit"  "function tokensDraw"
//           "function bench"  "function ablation"  "function apps"
//           "window.snSaver"
// ============================================================================
import { PAPER, LINKS, STATS, STAGES, TIMES, VIEWER, DIAL, GROUPS, TABLE5, REFERENCE, CHANCE, ABLATION, ALT_DATA, ALT_VLM, APPS } from './data.js';
import * as T from './tracer.js';

const $ = id => document.getElementById(id);
const DPR = () => Math.min(2, window.devicePixelRatio || 1);
const fmt = n => Math.round(n).toLocaleString('en-US');
export const COL = { ours: '#5fe0c8', uni: '#f0b04a', dif: [0.94, 0.69, 0.29], glo: [0.50, 0.70, 1.00], tra: [0.90, 0.55, 1.00], ink: '#d8dee6', dim: '#8692a0', cell: '#111720' };

function seg(el, items, on, pick) {
  el.innerHTML = items.map((t, i) => `<button type="button" class="${i === on ? 'on' : ''}" data-i="${i}">${t}</button>`).join('');
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    [...el.children].forEach(c => c.classList.toggle('on', c === b));
    pick(+b.dataset.i);
  };
}
const rows = pairs => pairs.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');

// ── header, headline numbers, stage list ────────────────────────────────────
function header() {
  $('byline').textContent = `${PAPER.authors}, ${PAPER.org}. arXiv:${PAPER.arxiv}${PAPER.version}, ${PAPER.date}. Paper ${PAPER.licence}, project page ${PAPER.siteLicence}; code not yet released.`;
  $('links').innerHTML = [['arxiv', 'arXiv'], ['pdf', 'PDF'], ['site', 'Project page'], ['video', 'Video']]
    .map(([k, l]) => `<a href="${LINKS[k]}" target="_blank" rel="noopener">${l}</a>`).join('');
  for (const a of document.querySelectorAll('a[data-link]')) {
    a.href = LINKS[a.dataset.link];
    if (!LINKS[a.dataset.link].startsWith('..')) { a.target = '_blank'; a.rel = 'noopener'; }
  }
  $('stats').innerHTML = STATS.map(s => `<div class="stat"><div class="v">${s.v}<small>${s.unit}</small></div><div class="w">${s.what}</div></div>`).join('');
  $('stages').innerHTML = STAGES.map(s => `<li><b>${s.name}.</b> ${s.what}</li>`).join('');
}

// ── Figures 1 and 11: loops play only in view ───────────────────────────────
const STILL = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
function loops() {
  if (STILL() || typeof IntersectionObserver === 'undefined') return;
  const io = new IntersectionObserver(es => {
    for (const e of es) {
      if (e.isIntersecting && e.intersectionRatio >= 0.5) { const p = e.target.play(); if (p && p.catch) p.catch(() => {}); }
      else e.target.pause();
    }
  }, { threshold: [0, 0.5] });
  document.querySelectorAll('video[data-loop]').forEach(v => io.observe(v));
}

// ── Figure 2: one scene, three questions ────────────────────────────────────
function viewer() {
  const st = { q: 0, view: 0, base: 0 };
  const draw = () => {
    const q = VIEWER.questions[st.q], v = VIEWER.views[st.view], b = VIEWER.base[st.base];
    $('vwTop').src = `artwork/${q.file}-${v.key}.webp`;
    $('vwTop').alt = `QAPT ${v.tag} for the question: ${q.text}`;
    $('vwBase').src = `artwork/scene-${b.key}.webp`;
    $('vwBase').alt = `${b.label} render of the whole scene, ${b.cfg}.`;
    $('vwTagL').textContent = `${b.label} · ${b.cfg} · ${fmt(b.ms)} ms`;
    $('vwTagR').textContent = st.view === 0 ? `QAPT · ${q.spp} spp` : `QAPT · ${v.tag}`;
    $('vwNums').innerHTML = rows([
      ['QAPT samples per pixel, whole frame', q.spp],
      ['main path component', q.comp],
      ['the word that carries the cue', q.cue],
      [`${b.label} (${b.cfg}) render time`, `${fmt(b.ms)} ms`],
    ]);
  };
  seg($('vwQ'), VIEWER.questions.map(q => q.text), 0, i => { st.q = i; draw(); });
  seg($('vwView'), VIEWER.views.map(v => v.label), 0, i => { st.view = i; draw(); });
  seg($('vwBaseSeg'), VIEWER.base.map(b => `${b.label} · ${b.cfg}`), 0, i => { st.base = i; draw(); });
  $('vwX').oninput = e => $('vwCmp').style.setProperty('--x', e.target.value + '%');
  draw();
}

// ── Figure 5: the budget dial ───────────────────────────────────────────────
function dial() {
  let warm = false;
  const draw = () => {
    const i = +$('dlX').value, d = DIAL[i];
    $('dlGlass').src = `artwork/budget-glass-${i}.webp`;
    $('dlMugs').src = `artwork/budget-mugs-${i}.webp`;
    $('dlV').textContent = d.mult;
    $('dlNums').innerHTML = rows([
      ['samples per pixel, whole frame', d.spp],
      ['VQA accuracy', d.acc],
      ['reference, 512 samples per pixel', `${REFERENCE.acc.toFixed(1)}%`],
    ]);
  };
  $('dlX').oninput = () => {
    if (!warm && typeof Image !== 'undefined') { warm = true; for (let i = 0; i < DIAL.length; i++) for (const n of ['glass', 'mugs']) new Image().src = `artwork/budget-${n}-${i}.webp`; }
    draw();
  };
  draw();
}

// ── Figure 6: the lab ───────────────────────────────────────────────────────
export const SPPS = [0.1, 0.2, 0.4, 0.8, 1.6, 3.2];
const REF_PASSES = 64, REF_READY = 8, POINT = T.QUESTIONS.length;
const VIEWS = ['Rendering', 'Relevance', 'Budget', 'Reference'];
const N = T.W * T.H;
const lab = {
  q: 0, view: 0, sppI: 3, live: true, pointer: [T.BW / 2, T.BH / 2], seed: 1, saver: false, onscreen: true,
  ref: null, refD: new Float32Array(N * 3), refAt: -1, refTimer: 0,
  plan: null, sigma: null, f: null, u: null, uD: new Float32Array(N * 3), qD: new Float32Array(N * 3), tmp: new Float32Array(N * 3),
  timer: 0, cost: 30, eu: 0, eq: 0, key: '',
};

function put(cv, d) {
  const g = cv.getContext('2d'), im = cv._im || (g && g.createImageData ? (cv._im = g.createImageData(T.W, T.H)) : null);
  if (!im || !im.data) return;
  const p = im.data;
  for (let i = 0, j = 0; i < N * 3; i += 3, j += 4) { p[j] = 255 * d[i]; p[j + 1] = 255 * d[i + 1]; p[j + 2] = 255 * d[i + 2]; p[j + 3] = 255; }
  g.putImageData(im, 0, 0);
}
const ramp = t => t < 0.5 ? [0.27 - 0.28 * t, 1.14 * t, 0.33 + 0.44 * t] : [0.13 + 1.72 * (t - 0.5), 0.57 + 0.68 * (t - 0.5), 0.55 - 0.82 * (t - 0.5)];

/** The relevance view (three component colours) or the budget view, over the grey G-buffer shade. */
function overlay(kind) {
  const g = T.gbuffer(), { plan, sigma, tmp } = lab;
  let kmax = 0;
  for (let b = 0; b < plan.kappa.length; b++) if (plan.kappa[b] > kmax) kmax = plan.kappa[b];
  for (let y = 0; y < T.H; y++) for (let x = 0; x < T.W; x++) {
    const i = y * T.W + x, b = (y >> 2) * T.BW + (x >> 2), s = 0.5 * g.shade[i];
    let r = s, gg = s, bl = s;
    if (kind === 1) {
      const d = sigma[b * 3], gl = sigma[b * 3 + 1], t = sigma[b * 3 + 2];
      r += d * COL.dif[0] + gl * COL.glo[0] + t * COL.tra[0]; gg += d * COL.dif[1] + gl * COL.glo[1] + t * COL.tra[1]; bl += d * COL.dif[2] + gl * COL.glo[2] + t * COL.tra[2];
    } else if (plan.R[b]) {
      const c = ramp(kmax ? plan.kappa[b] / kmax : 0);
      r = 0.15 * s + 0.85 * c[0]; gg = 0.15 * s + 0.85 * c[1]; bl = 0.15 * s + 0.85 * c[2];
    }
    tmp[i * 3] = Math.min(1, r); tmp[i * 3 + 1] = Math.min(1, gg); tmp[i * 3 + 2] = Math.min(1, bl);
  }
  return tmp;
}

function labDraw() {
  if (lab.u) put($('lbU'), lab.uD);
  const v = lab.view;
  put($('lbQ'), v === 0 ? lab.qD : v === 3 ? lab.refD : overlay(v));
  $('lbCap').innerHTML = v === 0 ? 'rendering' : v === 1 ? 'relevance: <span class="c-dif">diffuse</span>, <span class="c-glo">glossy</span>, <span class="c-tra">transmission</span>'
    : v === 2 ? 'samples for each block, dark to bright' : `our reference, ${Math.min(REF_PASSES, lab.ref.passes)} of ${REF_PASSES} samples per pixel`;
}

function labNums() {
  const { plan, f, u } = lab, R = plan.R;
  if (!u) return;
  const sq = T.regionStats(f, R), su = T.regionStats(u, R);
  let holes = 0;
  for (let i = 0; i < N; i++) if (!u.cnt[i]) holes++;
  const ready = lab.ref.passes >= REF_READY;
  if (ready) {
    const eu = T.rmse(lab.uD, lab.refD, R), eq = T.rmse(lab.qD, lab.refD, R), key = `${lab.q}|${lab.sppI}|${lab.q === POINT ? lab.pointer.map(Math.round) : ''}`;
    if (key !== lab.key) { lab.key = key; lab.eu = eu; lab.eq = eq; } else { lab.eu += 0.3 * (eu - lab.eu); lab.eq += 0.3 * (eq - lab.eq); }
  }
  const wait = `reference ${lab.ref.passes} of ${REF_READY}`;
  $('lbNums').innerHTML = '<tr><th></th><th>Uniform</th><th>Question-aware</th></tr>' + [
    ['paths in this frame', fmt(u.paths), `${fmt(f.paths)} <span class="dim">(${fmt(f.probes)} probes)</span>`],
    ['samples per pixel on the evidence', su.spp.toFixed(2), `<span class="good">${sq.spp.toFixed(1)}</span>`],
    ['share of the frame that is sampled', `${(100 * (1 - holes / N)).toFixed(0)}%`, `${(100 * sq.share).toFixed(1)}%`],
    ['mean path length, in segments', (u.segs / u.paths).toFixed(2), (f.segs / f.paths).toFixed(2)],
    ['error on the evidence (root mean square)', ready ? lab.eu.toFixed(3) : wait, ready ? `<span class="good">${lab.eq.toFixed(3)}</span> <span class="dim">${lab.eq > 0 ? (lab.eu / lab.eq).toFixed(1) : '0'}× lower</span>` : wait],
    ['visual tokens that hold samples', fmt(T.TOKENS), `<span class="good">${plan.tokens}</span> of ${T.TOKENS}`],
  ].map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('');
  const tot = f.lobes[0] + f.lobes[1] + f.lobes[2] || 1, pc = k => `${Math.round(100 * f.lobes[k] / tot)}%`;
  const why = lab.q === POINT ? 'You are the relevance module: the spot under your pointer is the region, with equal weight on all three components.' : T.QUESTIONS[lab.q].why;
  $('lbWhy').innerHTML = `${why} First-hit lobes of this question-aware frame: <span class="c-dif">diffuse ${pc(0)}</span>, <span class="c-glo">glossy ${pc(1)}</span>, <span class="c-tra">transmission ${pc(2)}</span>.`;
}

function labFrame() {
  const t0 = performance.now(), spp = SPPS[lab.sppI];
  lab.sigma = T.relevance(lab.q === POINT ? { pointer: lab.pointer } : T.QUESTIONS[lab.q]);
  lab.plan = T.allocate(lab.sigma, spp);
  lab.f = T.renderQapt(lab.plan, 2 * lab.seed + 1);
  lab.u = lab.saver ? null : T.renderUniform(spp, 2 * lab.seed);
  lab.seed++;
  T.toDisplay(lab.f, lab.qD);
  if (lab.u) T.toDisplay(lab.u, lab.uD);
  labDraw();
  if (!lab.saver) { labNums(); tokensDraw(); }
  lab.cost = performance.now() - t0;
}
function labLoop() {
  clearTimeout(lab.timer);
  if (!lab.live || !lab.onscreen || document.hidden) return;
  labFrame();
  lab.timer = setTimeout(labLoop, Math.max(125, 2.5 * lab.cost));
}
/** Grow the reference one pass at a time, in the background, while the lab is in view. */
function refLoop() {
  clearTimeout(lab.refTimer);
  if (lab.ref.passes >= REF_PASSES || !lab.onscreen || document.hidden || lab.saver) return;
  lab.ref.step(N);
  T.toDisplay(lab.ref, lab.refD);
  if (!lab.live || lab.ref.passes === REF_PASSES) { labDraw(); labNums(); }
  lab.refTimer = setTimeout(refLoop, 60);
}

function labInit() {
  lab.ref = T.makeReference();
  lab.live = !STILL();
  seg($('lbQuestion'), T.QUESTIONS.map(q => q.text).concat('Point: move over the right pane'), 0, i => { lab.q = i; $('lbQ').classList.toggle('point', i === POINT); labFrame(); });
  seg($('lbView'), VIEWS, 0, i => { lab.view = i; labDraw(); });
  $('lbSpp').oninput = e => { lab.sppI = +e.target.value; $('lbSppV').textContent = SPPS[lab.sppI]; labFrame(); };
  $('lbPlay').textContent = lab.live ? 'Pause' : 'Play';
  $('lbPlay').onclick = () => { lab.live = !lab.live; $('lbPlay').textContent = lab.live ? 'Pause' : 'Play'; labLoop(); };
  $('lbNew').onclick = () => labFrame();
  let pending = false;
  const point = e => {
    if (lab.q !== POINT) return;
    const r = $('lbQ').getBoundingClientRect();
    if (!r.width || !r.height) return;
    lab.pointer = [Math.max(0, Math.min(T.BW, (e.clientX - r.left) / r.width * T.BW)), Math.max(0, Math.min(T.BH, (e.clientY - r.top) / r.height * T.BH))];
    if (lab.live || pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; labFrame(); });
  };
  $('lbQ').addEventListener('pointermove', point);
  $('lbQ').addEventListener('pointerdown', point);
  const wake = () => { labLoop(); refLoop(); };
  if (typeof IntersectionObserver !== 'undefined') {
    lab.onscreen = false;
    new IntersectionObserver(es => { lab.onscreen = es[es.length - 1].isIntersecting || lab.saver; wake(); }, { rootMargin: '200px' }).observe($('lab'));
  }
  document.addEventListener('visibilitychange', wake);
  labFrame();
  wake();
}

// ── Figure 7: patches and the attention mask ────────────────────────────────
function tokensDraw() {
  const cv = $('tkMap'), plan = lab.plan, n = plan.tokens;
  const w = cv.clientWidth || 300, d = DPR(), cw = Math.round(w * d), ch = Math.round(w * d * T.PH / T.PW);
  if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
  const g = cv.getContext('2d');
  if (g) {
    const c = cw / T.PW;
    g.clearRect(0, 0, cw, ch);
    for (let y = 0; y < T.PH; y++) for (let x = 0; x < T.PW; x++) {
      g.fillStyle = plan.patch[y * T.PW + x] ? COL.ours : COL.cell;
      g.fillRect(x * c + d, y * c + d, c - 2 * d, c - 2 * d);
    }
  }
  const all = T.TOKENS, share = 100 * n / all;
  $('tkMask').style.setProperty('--n', `${Math.max(24, Math.min(60, share))}%`);
  $('tkMask').innerHTML =
    `<div class="tk-cell on"><b>relevant reads relevant</b>${n} × ${n}</div>` +
    `<div class="tk-cell on"><b>relevant reads the canvas</b>${n} × ${all - n}, from the cache</div>` +
    `<div class="tk-cell off"><b>canvas reads relevant</b>never</div>` +
    `<div class="tk-cell cache"><b>canvas reads canvas</b>one black image, computed once and cached</div>`;
  $('tkNums').innerHTML = rows([
    ['relevant patches, <i>n</i>', n],
    ['tokens into the language model', `${n} of ${all}`],
    ['attention pairs per layer, full frame', fmt(all * all)],
    ['pairs computed for this frame', fmt(n * all)],
    ['share of the full cost', `${share.toFixed(1)}%`],
    ['paper, average over its test set', `${TIMES.tokens} tokens, ${TIMES.vlm} ms`],
    ['paper, full frame', `${TIMES.tokensFull} tokens, ${TIMES.vlmFull} ms`],
  ]);
}

// ── Figure 10: Table 5 as a chart ───────────────────────────────────────────
const AXES = [
  { key: 'total', label: 'End-to-end time for one question (ms)', min: 60, max: 20000, short: 'End-to-end time' },
  { key: 'render', label: 'Render time (ms)', min: 1.5, max: 6000, short: 'Render time' },
  { key: 'tokens', label: 'Visual tokens', min: 30, max: 90000, short: 'Visual tokens' },
];
function bench() {
  const st = { axis: 0, group: -1, sel: -1 };
  const PTS = TABLE5.concat([{ ...REFERENCE, g: 'ref' }]);
  const W = 760, H = 430, L = 54, R = 34, TOP = 30, B = 46;
  const colour = g => g === 'ref' ? '#eef2f4' : GROUPS.find(x => x.key === g).colour;
  const say = i => {
    const r = PTS[i];
    $('bnSay').innerHTML = `<b>${r.m}</b>, ${r.cfg}: render ${fmt(r.render)} ms + VLM ${fmt(r.vlm)} ms = <b>${fmt(r.total)} ms</b> end to end, ${fmt(r.tokens)} visual tokens, <b>${r.acc.toFixed(1)}%</b> accuracy.`;
  };
  const draw = () => {
    const A = AXES[st.axis], lx = Math.log10(A.min), ux = Math.log10(A.max);
    const X = v => L + (W - L - R) * (Math.log10(v) - lx) / (ux - lx), Y = a => TOP + (H - TOP - B) * (90 - a) / (90 - 20);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="VQA accuracy against ${A.short.toLowerCase()} for every row of Table 5">`;
    for (let a = 30; a <= 90; a += 10) s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(a)}" y2="${Y(a)}"/><text x="${L - 8}" y="${Y(a) + 4}" text-anchor="end">${a}</text>`;
    for (let e = Math.floor(lx); e <= Math.ceil(ux); e++) for (const m of [1, 2, 5]) {
      const v = m * 10 ** e; if (v < A.min || v > A.max) continue;
      s += `<line class="grid" x1="${X(v)}" x2="${X(v)}" y1="${TOP}" y2="${H - B}"/><text x="${X(v)}" y="${H - B + 16}" text-anchor="middle">${fmt(v)}</text>`;
    }
    s += `<line class="ax" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/><line class="ax" x1="${L}" x2="${L}" y1="${TOP}" y2="${H - B}"/>`;
    s += `<text x="${(L + W - R) / 2}" y="${H - 8}" text-anchor="middle">${A.label}, logarithmic</text><text x="${L - 40}" y="14">VQA accuracy (%)</text>`;
    s += `<line class="guide" x1="${L}" x2="${W - R}" y1="${Y(REFERENCE.acc)}" y2="${Y(REFERENCE.acc)}"/><text x="${L + 8}" y="${Y(REFERENCE.acc) - 5}">reference, 512 samples: ${REFERENCE.acc}%</text>`;
    s += `<line class="guide" x1="${L}" x2="${W - R}" y1="${Y(CHANCE)}" y2="${Y(CHANCE)}"/><text x="${W - R - 6}" y="${Y(CHANCE) - 5}" text-anchor="end">a random guess: ${CHANCE}%</text>`;
    if (A.key === 'total') s += `<line class="guide" x1="${X(100)}" x2="${X(100)}" y1="${TOP}" y2="${H - B}"/><text x="${X(100) + 5}" y="${H - B - 8}">10 frames per second</text>`;
    PTS.forEach((r, i) => {
      const on = st.group < 0 || r.g === GROUPS[st.group].key || r.g === 'ref', ours = r.g === 'ours';
      s += `<circle class="pt${on ? '' : ' off'}${i === st.sel ? ' sel' : ''}" data-i="${i}" tabindex="0" cx="${X(r[A.key]).toFixed(1)}" cy="${Y(r.acc).toFixed(1)}" r="${ours ? 9 : 6}" fill="${r.g === 'ref' ? '#06080b' : colour(r.g)}"${r.g === 'ref' ? ' style="stroke:#eef2f4;stroke-width:2"' : ''}><title>${r.m}, ${r.cfg}: ${r.acc.toFixed(1)}%</title></circle>`;
      if (ours) s += `<text class="lab" x="${X(r[A.key]) + 13}" y="${Y(r.acc) + 4}">QAPT</text>`;
    });
    $('bnPlot').innerHTML = s + '</svg>';
  };
  const pick = e => {
    const c = e.target.closest ? e.target.closest('circle.pt') : null; if (!c) return;
    st.sel = +c.dataset.i; say(st.sel);
    for (const p of $('bnPlot').querySelectorAll('circle.pt')) p.classList.toggle('sel', +p.dataset.i === st.sel);
  };
  for (const ev of ['pointerover', 'focusin', 'click']) $('bnPlot').addEventListener(ev, pick);
  seg($('bnAxis'), AXES.map(a => a.short), 0, i => { st.axis = i; draw(); });
  seg($('bnGroup'), ['All methods'].concat(GROUPS.map(g => `<span style="color:${g.colour}">●</span> ${g.label}`)), 0, i => { st.group = i - 1; draw(); });
  draw();
  say(TABLE5.length - 1);
}

// ── Figure 12: Table 2, with Tables 1 and 7 ─────────────────────────────────
const bar = (cls, label, share, text) => `<div class="bar ${cls}"><div class="bl">${label}</div><div class="bt"><div class="bf" style="width:${(100 * share).toFixed(1)}%"></div><span>${text}</span></div></div>`;
function ablation() {
  const full = TABLE5[TABLE5.length - 1].acc, max = Math.max(...ABLATION.map(a => full - a.acc));
  $('abBars').innerHTML = ABLATION.map(a => bar('k-loss', `without ${a.what}<small>${a.note}</small>`, (full - a.acc) / max, `−${(full - a.acc).toFixed(1)} points, to ${a.acc.toFixed(1)}%`)).join('');
  $('mrVlms').innerHTML = ALT_VLM.map(v => bar('k-uni', `${v.vlm} · uniform`, v.uni / 100, `${v.uni.toFixed(1)}`) + bar('k-ours', `${v.vlm} · QAPT`, v.qapt / 100, `${v.qapt.toFixed(1)}`)).join('');
  $('mrData').innerHTML = ALT_DATA.map(d => bar('k-uni', `${d.set} · uniform`, d.uni / 100, `${d.uni.toFixed(1)}`) + bar('k-ours', `${d.set} · QAPT`, d.qapt / 100, `${d.qapt.toFixed(1)}`) + bar('', `${d.set} · reference`, d.ref / 100, `${d.ref.toFixed(1)}`)).join('');
}

// ── Figure 13: Table 4 ──────────────────────────────────────────────────────
function apps() {
  const tmax = Math.max(...APPS.flatMap(a => a.rows.map(r => r.s)));
  $('apBars').innerHTML = APPS.map(a => `<div><p class="ap-task">${a.task} <span class="dim">· at most ${a.limit} frames</span></p><p class="ap-eg">"${a.eg}"</p><div class="bars">` +
    a.rows.map(r => `<div class="bar ${r.m === 'QAPT' ? 'k-ours' : ''}"><div class="bl">${r.m}</div><div class="bt"><div class="bf" style="width:${r.ok}%"></div><span>${r.ok}% success</span></div><div class="bt"><div class="bf" style="width:${(100 * r.s / tmax).toFixed(1)}%"></div><span>${r.s.toFixed(2)} s</span></div></div>`).join('') + '</div></div>').join('');
}

// ── saver: the question-aware canvas alone ──────────────────────────────────
let saverTimer = 0, saverPrev = null;
window.snSaver = {
  enter(opts = {}) {
    document.documentElement.classList.add('qa-saver');
    saverPrev = { q: lab.q, view: lab.view, sppI: lab.sppI, live: lab.live };
    lab.saver = true; lab.live = true; lab.onscreen = true;
    let k = Math.abs(Math.floor(opts.seed ?? Math.random() * 1e6));
    const hold = 5000 + 7000 * (opts.calm ?? 0.5);
    const shot = () => {
      lab.q = k % T.QUESTIONS.length; lab.view = [0, 0, 1, 0, 2][k % 5]; lab.sppI = [3, 4, 3, 5][k % 4]; k++;
      labLoop();
      saverTimer = setTimeout(shot, hold);
    };
    shot();
    return { canvas: $('lbQ'), warmupMs: 300 };
  },
  exit() {
    clearTimeout(saverTimer);
    document.documentElement.classList.remove('qa-saver');
    lab.saver = false;
    if (saverPrev) {
      lab.live = saverPrev.live; lab.sppI = saverPrev.sppI;
      $('lbSpp').value = lab.sppI; $('lbSppV').textContent = SPPS[lab.sppI];
      $('lbView').children[saverPrev.view].click();
      $('lbQuestion').children[saverPrev.q].click();
    }
    labLoop(); refLoop();
  },
};

header();
loops();
viewer();
dial();
labInit();
bench();
ablation();
apps();
