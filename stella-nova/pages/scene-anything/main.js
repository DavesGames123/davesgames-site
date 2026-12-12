// ============================================================================
//  SceneAnything  ·  main.js — byline, tables, Figures 1 and 3, the saver
// ----------------------------------------------------------------------------
//  Builds the byline, the links and the paper tables from data.js, the
//  stage picker of Figure 1, and the judge lab of Figure 3 (judge.js): one
//  sampled revision drawn as sheets, and the chance of acceptance against
//  the true advantage for the blind and the naive rule. Figure 2 lives in
//  lod-lab.js. The saver hook shows Figure 2's camera view alone.
//
//  grep -n: "function table"  "function buildTables"  "function buildStages"
//           "function judgeOnce"  "function drawCurve"  "window.snSaver"
// ============================================================================
import { PAPER, LINKS, STAGES, DIRECT, T1, T2, AUTHORS } from './data.js';
import { runBlind, acceptCurve, signTest as signP } from './judge.js';
import { rng } from './world.js';
import { createLodLab } from './lod-lab.js';

const $ = id => document.getElementById(id);
const DPR = () => Math.min(2, window.devicePixelRatio || 1);

// ── byline, links, tables ──
function header() {
  $('byline').textContent = `${PAPER.authors}. ${PAPER.orgs}. arXiv:${PAPER.arxiv}, ${PAPER.date}.`;
  $('links').innerHTML = [['paper', 'Paper (arXiv)'], ['pdf', 'PDF'], ['supp', 'Supplement'], ['site', 'Project page (videos)']]
    .map(([k, l]) => `<a href="${LINKS[k]}" target="_blank" rel="noopener">${l}</a>`).join('');
  $('cite').textContent = `${PAPER.authors}. "${PAPER.title}." arXiv:${PAPER.arxiv} (${PAPER.date}).`;
  $('siteLink').href = LINKS.site;
}

const fmt = v => v == null ? '–' : v.toFixed(2);
// cols: [label, dir, note]; rows: [name, values]; dir 0 = no best mark
export function table(cols, rows, ours) {
  const best = cols.map((c, j) => {
    if (!c[1]) return null;
    const vals = rows.map(r => r[1][j]).filter(v => v != null);
    return c[1] > 0 ? Math.max(...vals) : Math.min(...vals);
  });
  const head = '<tr><th></th>' + cols.map(c => `<th>${c[0]}${c[1] ? (c[1] > 0 ? ' ↑' : ' ↓') : ''}${c[2] ? `<small>${c[2]}</small>` : ''}</th>`).join('') + '</tr>';
  const body = rows.map(r => `<tr class="${ours(r[0]) ? 'ours' : ''}"><td>${r[0]}</td>`
    + r[1].map((v, j) => `<td class="${v != null && v === best[j] ? 'best' : ''}">${fmt(v)}</td>`).join('') + '</tr>').join('');
  return `<table>${head}${body}</table>`;
}
function buildTables() {
  const T = {
    DIRECT: table([['LPIPS', -1, `${DIRECT.frames} frames`], ['DINOv3', 1, `${DIRECT.scenes} scenes`]], DIRECT.rows, n => n === 'SceneAnything'),
    T1: table(T1.cols, T1.rows, n => n === 'SceneAnything'),
    T2: table(T2.cols, T2.rows, n => n.startsWith('level')),
    AUTHORS: table([['LPIPS', -1, 'original cameras'], ['DINOv3', 1, 'original cameras']], AUTHORS.rows, n => n.startsWith('Claude')),
  };
  for (const el of document.querySelectorAll('[data-table]')) el.innerHTML = T[el.dataset.table];
}

// ── Figure 1 ──
function buildStages() {
  const row = $('stageRow'), card = $('stageCard');
  row.innerHTML = STAGES.map((s, i) => `<button role="tab" data-i="${i}">${s.name}<span class="dots">${s.who.map(w => `<i class="${w}"></i>`).join('')}</span></button>`).join('');
  const show = i => {
    const s = STAGES[i];
    row.querySelectorAll('button').forEach(b => { const on = +b.dataset.i === i; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    card.innerHTML = `<div><h3>Who acts</h3><p>${s.who.map(w => `<span class="chip ${w}">${w === 'judge' ? 'judges' : w === 'model' ? 'models' : w === 'tool' ? 'tools' : w}</span>`).join('')}</p><h3 style="margin-top:10px">Models and tools</h3><p>${s.models}</p></div>`
      + `<div><h3>What the agent decides</h3><p>${s.decides}</p></div><div><h3>What is checked</h3><p>${s.rule}</p></div>`;
  };
  row.onclick = e => { const b = e.target.closest('button'); if (b) show(+b.dataset.i); };
  show(0);
}

// ── Figure 3 ──
const J = { d: 0, b: -0.5, n: 35, seed: 11 };
let curveCache = null;
function judgeOnce() {
  const r = runBlind(rng(J.seed), J.d, J.b, J.n);
  $('sheets').innerHTML = r.pairs.map(p => `<span class="p ${p.out}" title="${p.out}"><i class="${p.o1}"></i><i class="${p.o2}"></i></span>`).join('')
    + r.controls.map(c => `<span class="p ctl" title="identical-image control: ${c.out}"><i class="${c.o1}"></i><i class="${c.o2}"></i></span>`).join('');
  // the naive rule on the same pairs: order 2 only (candidate on the right)
  let nw = 0, nl = 0; r.pairs.forEach(p => { if (p.o2 === 'C') nw++; else if (p.o2 === 'P') nl++; });
  const pn = signP(nw, nl);
  $('jOut').innerHTML = `Blind: ${r.wins} wins, ${r.losses} losses, ${J.n - r.wins - r.losses} left out; p = ${r.p.toFixed(3)}; controls ${r.cw}:${r.cl} → <b>${r.accept ? 'keep' : 'reject'}</b>. `
    + `Naive, the same judges on the right-hand sheets only: ${nw}:${nl}, p = ${pn.toFixed(3)} → <b>${nw > nl && pn < 0.05 ? 'keep' : 'reject'}</b>. Dashed squares are identical-image controls.`;
}


function drawCurve() {
  const c = $('jCurve'), r = c.getBoundingClientRect(), d = DPR();
  c.width = Math.max(1, Math.round(r.width * d)); c.height = Math.max(1, Math.round(r.height * d));
  const g = c.getContext('2d'), w = c.width, h = c.height;
  const key = `${J.b}|${J.n}`;
  if (!curveCache || curveCache.key !== key) {
    const ds = []; for (let x = -1; x <= 1.0001; x += 0.1) ds.push(+x.toFixed(2));
    curveCache = { key, pts: acceptCurve(J.b, J.n, ds, 300, 5) };
  }
  const L = 46 * d, R = 14 * d, T = 16 * d, B = 38 * d;
  const X = v => L + (v + 1) / 2 * (w - L - R), Y = v => h - B - v * (h - T - B);
  g.fillStyle = '#05070a'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(150,180,210,0.14)'; g.lineWidth = d; g.font = `${11 * d}px ui-monospace, Menlo, monospace`; g.fillStyle = '#8692a0';
  for (let v = 0; v <= 1.0001; v += 0.25) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - R, Y(v)); g.stroke(); g.fillText(v.toFixed(2), 6 * d, Y(v) + 4 * d); }
  for (let v = -1; v <= 1.0001; v += 0.5) { g.fillText(v.toFixed(1), X(v) - 10 * d, h - B + 16 * d); }
  g.fillText('true advantage δ', w / 2 - 50 * d, h - 6 * d);
  const line = (j, col) => { g.strokeStyle = col; g.lineWidth = 2.2 * d; g.beginPath(); curveCache.pts.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[j])) : g.moveTo(X(p[0]), Y(p[j]))); g.stroke(); };
  line(2, '#ff9a62'); line(1, '#86dc7c');
  g.strokeStyle = '#fff'; g.setLineDash([4 * d, 4 * d]); g.lineWidth = d; g.beginPath(); g.moveTo(X(J.d), T); g.lineTo(X(J.d), h - B); g.stroke(); g.setLineDash([]);
  g.font = `${12 * d}px Inter, system-ui, sans-serif`;
  g.fillStyle = '#86dc7c'; g.fillText('blind, both orders', L + 8 * d, T + 14 * d);
  g.fillStyle = '#ff9a62'; g.fillText('naive, one order', L + 8 * d, T + 32 * d);
  g.fillStyle = '#c4ccd5'; g.fillText('P(keep)', L + 8 * d, T + 50 * d);
}
function buildJudges() {
  const bind = (id, k, fmt) => { $(id).oninput = e => { J[k] = +e.target.value; $(id + 'V').textContent = fmt(J[k]); judgeOnce(); drawCurve(); }; };
  bind('jd', 'd', v => v.toFixed(2)); bind('jb', 'b', v => v.toFixed(2)); bind('jn', 'n', v => v);
  $('jRun').onclick = () => { J.seed++; judgeOnce(); };
  judgeOnce(); drawCurve();
  new ResizeObserver(drawCurve).observe($('jCurve'));
}

// ── saver ──
let lab, saverTimer = 0;
window.snSaver = {
  enter(opts = {}) {
    document.documentElement.classList.add('sa-saver');
    let k = Math.abs(Math.floor(opts.seed ?? Math.random() * 1e6));
    const shot = () => {
      const scene = k % 3 === 2 ? 'garden' : 'city';
      lab.set({ scene, seed: 1 + (k * 7919) % 9000, mode: k % 2 ? 'levels' : 'render', t: 0 });
      lab.play(true); k++;
      saverTimer = setTimeout(shot, 9000 + 3000 * (opts.calm ?? 0.5));
    };
    shot();
    return { canvas: $('lodCanvas'), warmupMs: 600 };
  },
  exit() { clearTimeout(saverTimer); lab.play(false); document.documentElement.classList.remove('sa-saver'); lab.redraw(); },
};

header();
buildTables();
buildStages();
lab = createLodLab();
buildJudges();
