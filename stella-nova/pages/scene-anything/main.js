// ============================================================================
//  SceneAnything  ·  main.js: byline, tables, figures 2, 3, 6 and 9, saver
// ----------------------------------------------------------------------------
//  Builds the byline, the paper tables and the pipeline (Figure 2) from
//  data.js. Figure 3 wipes between the footage and our reconstruction over
//  17 frames. Figure 6 runs the level-of-detail rule (lod.js) on measured
//  records. Figure 9 is the judge simulation (judge.js). The saver shows
//  Figure 3's canvas alone.
//
//  grep -n: "function table"  "function pipeline"  "function shotFigure"
//           "function lodFigure"  "function showPick"  "function judgeOnce"
//           "function drawCurve"  "window.snSaver"
// ============================================================================
import { PAPER, LINKS, STAGES, STAGE_ART, DIRECT, T1, T2, AUTHORS, LOD_DEFAULTS, OURS } from './data.js';
import { ELEMENTS } from './lod-data.js';
import { classify, rng } from './lod.js';
import { runBlind, acceptCurve, signTest as signP } from './judge.js';
import { SEQ, paint, idAt, preload } from './viewer.js';

const $ = id => document.getElementById(id);
const DPR = () => Math.min(2, window.devicePixelRatio || 1);
const LV = [[58, 146, 62], [28, 112, 196], [232, 112, 40]], NAME = ['recipe (L0)', 'fitted instance (L1)', 'part by part (L2)'];

// ── byline and tables ──
function header() {
  $('authors').textContent = PAPER.authors; $('orgs').textContent = PAPER.orgs;
  $('links').innerHTML = [['paper', `arXiv:${PAPER.arxiv}`], ['pdf', 'PDF'], ['supp', 'Supplement'], ['site', 'Project page with videos']]
    .map(([k, l]) => `<a href="${LINKS[k]}" target="_blank" rel="noopener">${l}</a>`).join('');
  $('cite').textContent = `${PAPER.authors}. “${PAPER.title}.” arXiv:${PAPER.arxiv}, ${PAPER.date}.`;
  $('siteLink').href = LINKS.site; $('videoLink').href = OURS.video; $('ccLink').href = OURS.licence;
}
// cols: [label, dir, note]; rows: [name, values]
function table(cols, rows, ours) {
  const best = cols.map((c, j) => (c[1] > 0 ? Math.max : Math.min)(...rows.map(r => r[1][j])));
  return '<table><thead><tr><th></th>' + cols.map(c => `<th>${c[0]} ${c[1] > 0 ? '↑' : '↓'}${c[2] ? `<small>${c[2]}</small>` : ''}</th>`).join('') + '</tr></thead><tbody>'
    + rows.map(r => `<tr class="${ours(r[0]) ? 'ours' : ''}"><td>${r[0]}</td>` + r[1].map((v, j) => `<td class="${v === best[j] ? 'best' : ''}"><i class="bar" style="width:${Math.round(v * 60)}px"></i>${v.toFixed(2)}</td>`).join('') + '</tr>').join('') + '</tbody></table>';
}
function tables() {
  const sa = n => n === 'SceneAnything', T = {
    DIRECT: table([['LPIPS', -1], ['DINOv3', 1]], DIRECT.rows, sa), T1: table(T1.cols, T1.rows, sa),
    T2: table(T2.cols, T2.rows, n => n.startsWith('level')), AUTHORS: table([['LPIPS', -1], ['DINOv3', 1]], AUTHORS.rows, n => n.startsWith('Claude')),
  };
  for (const el of document.querySelectorAll('[data-table]')) el.innerHTML = T[el.dataset.table];
}

// ── Figure 2: the pipeline ──
function pipeline() {
  const who = w => ({ judge: 'judges', model: 'models', tool: 'tools' }[w] || w);
  $('pipe').innerHTML = STAGES.map((s, i) => { const [im, cap, fig] = STAGE_ART[s.key];
    return `<li><h3><span>${i + 1}</span>${s.name}</h3><a href="#fig${fig}"><img src="img/${im}.webp" alt="${cap}" loading="lazy" width="960" height="540"></a><p class="cap">${cap}</p><p class="who">${s.who.map(w => `<span class="chip ${w}">${who(w)}</span>`).join('')}</p><p><b>Decides.</b> ${s.decides}</p><p><b>Checked by.</b> ${s.rule}</p><details><summary>Models and tools</summary>${s.models}</details></li>`; }).join('');
}

// ── a frame slider with play, shared by figures 3 and 6 ──
function clock(slider, button, label, draw) {
  let k = SEQ.indexOf(34), timer = 0, on = false;
  const show = () => { slider.value = k; label.textContent = `${((SEQ[k] - 1) / 5).toFixed(1)} s`; return draw(SEQ[k]); };
  const step = async () => { if (!on) return; k = (k + 1) % SEQ.length; await show().catch(() => {}); if (on) timer = setTimeout(step, 420); };
  const play = v => { on = v; clearTimeout(timer); button.textContent = v ? 'Pause' : 'Play'; if (v) step(); };
  slider.max = SEQ.length - 1; slider.oninput = () => { k = +slider.value; show(); }; button.onclick = () => play(!on);
  return { show, play, get frame() { return SEQ[k]; } };
}
function seg(box, items, get, set) {
  box.innerHTML = items.map(([k, l]) => `<button type="button" data-k="${k}">${l}</button>`).join('');
  const sync = () => box.querySelectorAll('button').forEach(b => { const on = b.dataset.k === get(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  box.onclick = e => { const b = e.target.closest('button'); if (b) { set(b.dataset.k); sync(); } }; sync(); return sync;
}

// ── Figure 3: footage against reconstruction ──
const meshCol = (b, p) => { const h = ((p || b * 53) * 0.61803) % 1 * 6, f = x => 255 * (0.52 + 0.46 * Math.min(1, Math.max(0, Math.abs((h + x) % 6 - 3) - 1))); return [f(0), f(4), f(2), 205]; };
meshCol.fixed = true;
const shot = { wipe: 0.5, right: 'render', clock: null };
function shotFigure() {
  const cv = $('shot');
  const draw = i => paint(cv, i, { kind: 'v' }, shot.right === 'render' ? { kind: 'r' } : { kind: 'r', grey: true, tint: meshCol }, shot.wipe);
  shot.clock = clock($('shotT'), $('shotPlay'), $('shotV'), draw);
  shot.sync = seg($('shotMode'), [['render', 'Render'], ['meshes', 'Separate meshes']], () => shot.right, k => { shot.right = k; shot.clock.show(); });
  const move = e => { const r = cv.getBoundingClientRect(); shot.wipe = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); $('shotW').value = Math.round(100 * shot.wipe); shot.clock.show(); };
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); move(e); }; cv.onpointermove = e => { if (e.buttons) move(e); };
  $('shotW').oninput = e => { shot.wipe = e.target.value / 100; shot.clock.show(); };
  new ResizeObserver(() => shot.clock.show()).observe(cv);
}

// ── Figure 6: the level-of-detail rule on measured records ──
const THR = [['n1', 'n₁', 1, 31, 1, ' frames', 'm1'], ['a1', 'α₁', 0, 4, 0.02, '%', 'm1'], ['a0', 'α₀', 0.1, 10, 0.1, '%', 'm2'], ['n2', 'n₂', 1, 31, 1, ' frames', 'm2'], ['w0', 'w₀', 2, 40, 1, ' px', 'm2'], ['tau', 'τ', 0.3, 0.95, 0.01, '', 'm5']];
const lod = { thr: { ...LOD_DEFAULTS }, rule: true, picked: null, cls: null, clock: null };
function lodColour(b, p) {
  const r = lod.cls.rows[b - 1]; let l = r.level;
  if (l === 2 && p) { l = lod.cls.rows[p - 1].level; return [...LV[l], 235]; }
  const hit = lod.picked === b - 1; return [...LV[l], hit ? 190 : 135];
}
function lodFigure() {
  const cv = $('lodCanvas');
  lod.clock = clock($('lodT'), $('lodPlay'), $('lodV'), i => paint(cv, i, null, { kind: 'r', grey: true, tint: lodColour }, 0));
  $('lodThr').innerHTML = THR.map(([k, l, a, b, s, , c]) => `<label for="thr_${k}"><span class="${c}">${l}</span><input type="range" id="thr_${k}" min="${a}" max="${b}" step="${s}"><output id="thr_${k}V"></output></label>`).join('');
  const reclass = () => {
    lod.cls = classify(ELEMENTS, lod.thr, lod.rule); const c = lod.cls;
    THR.forEach(([k, , , , , u]) => { $('thr_' + k).value = lod.thr[k]; $('thr_' + k + 'V').textContent = lod.thr[k] + u; });
    $('lodRows').innerHTML = ELEMENTS.map((e, i) => [e, c.rows[i], i]).filter(([e]) => e.k === 'b').map(([e, r, i]) =>
      `<tr data-i="${i}" class="${lod.picked === i ? 'on' : ''}"><td>${e.n}</td><td class="${r.T >= lod.thr.n1 ? '' : 'no'}">${r.T}</td><td class="${r.med >= lod.thr.a1 ? '' : 'no'}">${r.med.toFixed(2)}</td><td class="${r.nA0 >= lod.thr.n2 ? '' : 'no'}">${r.nA0}</td><td class="${r.S2 || r.w >= lod.thr.w0 ? '' : 'no'}">${r.m ? r.w.toFixed(0) : '–'}</td><td class="${r.Fp ? '' : 'no'}">${r.F == null ? '–' : r.F.toFixed(2)}</td><td><span class="lv l${r.level}">L${r.level}</span></td></tr>`).join('');
    $('lodSum').textContent = `${c.count[2]} built part by part, ${c.count[1]} fitted, ${c.count[0]} by recipe. ` + (c.count[2] ? `Of their parts, ${c.parts[1]} are fitted and ${c.parts[0]} come from a recipe. ` : '') + `Part-by-part buildings cover ${(100 * c.share2).toFixed(0)}% of the element pixels.`;
    showPick(); lod.clock.show();
  };
  THR.forEach(([k]) => { $('thr_' + k).oninput = e => { lod.thr[k] = +e.target.value; reclass(); }; });
  $('thrReset').onclick = () => { lod.thr = { ...LOD_DEFAULTS }; reclass(); };
  $('thrFine').onclick = () => { lod.thr = { ...LOD_DEFAULTS, w0: OURS.w0Demo }; reclass(); };
  $('lodRule').onchange = e => { lod.rule = e.target.checked; reclass(); };
  $('lodRows').onclick = e => { const t = e.target.closest('tr'); if (t) { lod.picked = +t.dataset.i; reclass(); } };
  cv.onclick = async e => { const [b] = await idAt(cv, lod.clock.frame, e); lod.picked = b ? b - 1 : null; reclass(); };
  new ResizeObserver(() => lod.clock.show()).observe(cv);
  reclass();
}
function showPick() {
  const i = lod.picked, el = $('lodPick'); if (i == null) { el.textContent = 'Select a building in the picture or in the table to read its decision.'; return; }
  const e = ELEMENTS[i], r = lod.cls.rows[i], y = b => b ? 'pass' : 'fail';
  el.innerHTML = `<b>${e.n}</b>: S₁ ${y(r.S1)}, S₂ ${y(r.S2)}, F ${r.F == null ? 'not measured' : y(r.Fp)}. ` + (!lod.rule ? 'The rule is off, so every seen building is one fitted instance.' : r.level === 2 ? 'Built part by part.' : r.proposed === 2 ? 'Proposed part by part, but the fit test sends it back to one fitted instance.' : `Built as a ${NAME[r.level]}` + (r.S1 && !r.S2 ? (r.m ? ', because its parts are too small in the picture or too few frames show it large.' : ', because we gave it no measured parts.') : '.'));
}

// ── Figure 9: judges ──
const J = { d: 0, b: -0.5, n: 35, seed: 11 };
let curve = null;
function judgeOnce() {
  const r = runBlind(rng(J.seed), J.d, J.b, J.n), sq = (p, c, t) => `<span class="p ${c}" title="${t}"><i class="${p.o1}"></i><i class="${p.o2}"></i></span>`;
  $('sheets').innerHTML = r.pairs.map(p => sq(p, p.out, p.out)).join('') + r.controls.map(c => sq(c, 'ctl', 'identical-image control')).join('');
  let nw = 0, nl = 0; r.pairs.forEach(p => { if (p.o2 === 'C') nw++; else if (p.o2 === 'P') nl++; });
  const pn = signP(nw, nl);
  $('jOut').innerHTML = `<b class="m3">Both orders:</b> ${r.wins} wins, ${r.losses} losses, ${J.n - r.wins - r.losses} left out, p = ${r.p.toFixed(3)}, <b>${r.accept ? 'keep' : 'reject'}</b>. <b class="m2">One order:</b> ${nw} to ${nl}, p = ${pn.toFixed(3)}, <b>${nw > nl && pn < 0.05 ? 'keep' : 'reject'}</b>.`;
}
function drawCurve() {
  const c = $('jCurve'), r = c.getBoundingClientRect(), d = DPR(), key = `${J.b}|${J.n}`;
  c.width = Math.max(1, Math.round(r.width * d)); c.height = Math.max(1, Math.round(r.height * d));
  const g = c.getContext('2d'), w = c.width, h = c.height;
  if (!curve || curve.key !== key) { const ds = []; for (let x = -1; x <= 1.0001; x += 0.1) ds.push(+x.toFixed(2)); curve = { key, pts: acceptCurve(J.b, J.n, ds, 300, 5) }; }
  const L = 46 * d, R = 14 * d, T = 14 * d, B = 42 * d, X = v => L + (v + 1) / 2 * (w - L - R), Y = v => h - B - v * (h - T - B);
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e3e3e0'; g.lineWidth = d; g.font = `${12 * d}px Inter, sans-serif`; g.fillStyle = '#555';
  g.textAlign = 'right'; for (const v of [0, 0.25, 0.5, 0.75, 1]) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - R, Y(v)); g.stroke(); g.fillText(v.toFixed(2), L - 6 * d, Y(v) + 4 * d); }
  g.textAlign = 'center'; for (const v of [-1, -0.5, 0, 0.5, 1]) g.fillText(v.toFixed(1), X(v), h - B + 17 * d);
  g.fillText('true advantage δ of the candidate', (L + w - R) / 2, h - 7 * d);
  const line = (j, col) => { g.strokeStyle = col; g.lineWidth = 2.2 * d; g.beginPath(); curve.pts.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[j])) : g.moveTo(X(p[0]), Y(p[j]))); g.stroke(); };
  line(2, '#c2560f'); line(1, '#2f7d33');
  g.strokeStyle = '#222'; g.setLineDash([4 * d, 4 * d]); g.lineWidth = d; g.beginPath(); g.moveTo(X(J.d), T); g.lineTo(X(J.d), h - B); g.stroke(); g.setLineDash([]);
  g.textAlign = 'left'; g.fillStyle = '#222'; g.fillText('chance to keep it', L + 8 * d, T + 14 * d); g.fillStyle = '#2f7d33'; g.fillText('both orders', L + 8 * d, T + 32 * d); g.fillStyle = '#c2560f'; g.fillText('one order', L + 8 * d, T + 50 * d);
}
function judges() {
  const bind = (id, k, f) => { $(id).oninput = e => { J[k] = +e.target.value; $(id + 'V').textContent = f(J[k]); judgeOnce(); drawCurve(); }; };
  bind('jd', 'd', v => v.toFixed(2)); bind('jb', 'b', v => v.toFixed(2)); bind('jn', 'n', v => v);
  $('jRun').onclick = () => { J.seed++; judgeOnce(); };
  judgeOnce(); new ResizeObserver(drawCurve).observe($('jCurve'));
}

// ── saver: the shot plays while the wipe crosses it ──
let saverTimer = 0, saverOld = null;
window.snSaver = {
  enter(opts = {}) {
    document.documentElement.classList.add('sa-saver'); saverOld = { wipe: shot.wipe, right: shot.right };
    let k = Math.abs(Math.floor(opts.seed ?? Math.random() * 1e6)), n = 0; const len = 240 + 120 * (opts.calm ?? 0.5);
    preload(['v', 'r', 'm']);
    const step = async () => { if (n % len < 1) { shot.right = k++ % 2 ? 'meshes' : 'render'; } shot.wipe = 0.5 - 0.5 * Math.cos(n++ / len * 6.2832); await shot.clock.show().catch(() => {}); if (saverOld) saverTimer = setTimeout(step, 50); };
    shot.clock.play(true); step(); return { canvas: $('shot'), warmupMs: 1200 };
  },
  exit() { clearTimeout(saverTimer); shot.clock.play(false); Object.assign(shot, saverOld); saverOld = null; document.documentElement.classList.remove('sa-saver'); shot.sync(); shot.clock.show(); },
};

header(); tables(); pipeline(); shotFigure(); lodFigure(); judges();
