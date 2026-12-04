// ============================================================================
//  NON-EUCLIDEAN MATHS  ·  main.js - the two widgets, the tables, the TeX
// ----------------------------------------------------------------------------
//  Widget 1 (#mapDemo): sliders for portal a, portal b, scale and twist; a plan
//  canvas and a front canvas. All maths is in maths.js. Widget 2 (#hopDemo):
//  the sacc table. Also fills #relevelTable. The TeX goes through
//  lib/sci-math.js (MathJax SVG). In node the module loads and exports only;
//  the boot runs only when a document exists.
//  grep -n targets: export function drawMap  export function mapState  function boot
// ============================================================================
import { frameFromYaw, portalMap, applyMap, hopLadder, relevelTable } from './maths.js';
import { typesetAll } from '../../lib/sci-math.js';

const DEG = Math.PI / 180;
const CA = [-4.5, 0, -2], CB = [4.5, 0, 2];

// Everything the widget shows, from the slider values (no DOM).
export function mapState(v) {
  const a = frameFromYaw(CA, v.aYaw * DEG), b = frameFromYaw(CB, v.bYaw * DEG);
  const s = Math.pow(2, v.sLog), { M } = portalMap(a, 1, b, s, v.twist * DEG);
  // the point is just behind a: p = c_a + r x + u y - n d
  const p = [0, 1, 2].map(i => a.c[i] + a.r[i] * v.px + a.u[i] * v.py - a.n[i] * v.pz);
  const q = applyMap(M, p);
  const local = [(q[0] - b.c[0]), (q[1] - b.c[1]), (q[2] - b.c[2])];
  const lb = [0, 1, 2].map(k => [b.r, b.u, b.n][k][0] * local[0] + [b.r, b.u, b.n][k][1] * local[1] + [b.r, b.u, b.n][k][2] * local[2]);
  return { a, b, s, M, p, q, lb };
}

const f = (x, d = 3) => (Math.abs(x) < 5e-4 ? 0 : x).toFixed(d);
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#fff';

function arrow(ctx, x0, y0, x1, y1) {
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
}
export function drawMap(plan, front, st) {
  const cA = css('--m5'), cB = css('--m1'), cS = css('--m2');
  // ---- plan: x to the right, z up the screen
  let ctx = plan.getContext('2d'), W = plan.width, H = plan.height;
  const k = W / 20, X = x => W / 2 + x * k, Y = z => H / 2 - z * k;
  ctx.clearRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(160,175,255,0.10)'; ctx.lineWidth = 1;
  for (let g = -9; g <= 9; g++) { arrow(ctx, X(g), 0, X(g), H); }
  for (let g = -6; g <= 6; g++) { arrow(ctx, 0, Y(g), W, Y(g)); }
  const door = (fr, hw, col) => {
    ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.lineCap = 'round';
    arrow(ctx, X(fr.c[0] - fr.r[0] * hw), Y(fr.c[2] - fr.r[2] * hw), X(fr.c[0] + fr.r[0] * hw), Y(fr.c[2] + fr.r[2] * hw));
    ctx.lineWidth = 2; arrow(ctx, X(fr.c[0]), Y(fr.c[2]), X(fr.c[0] + fr.n[0] * 1.2), Y(fr.c[2] + fr.n[2] * 1.2));
  };
  door(st.a, 1, cA); door(st.b, st.s, cB);
  ctx.setLineDash([6, 5]); ctx.lineWidth = 1.5;
  ctx.strokeStyle = cA; arrow(ctx, X(st.a.c[0]), Y(st.a.c[2]), X(st.p[0]), Y(st.p[2]));
  ctx.strokeStyle = cB; arrow(ctx, X(st.b.c[0]), Y(st.b.c[2]), X(st.q[0]), Y(st.q[2]));
  ctx.setLineDash([]);
  const dot = (p, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(X(p[0]), Y(p[2]), 7, 0, 7); ctx.fill(); };
  dot(st.p, cA); dot(st.q, cB);
  ctx.fillStyle = '#c9cedb'; ctx.font = '600 15px Inter, system-ui, sans-serif';
  ctx.fillText('a', X(st.a.c[0]) - 5, Y(st.a.c[2]) + (st.a.n[2] > 0 ? 24 : -14));
  ctx.fillText('b', X(st.b.c[0]) - 5, Y(st.b.c[2]) + (st.b.n[2] > 0 ? 24 : -14));
  ctx.font = '13px Inter, system-ui, sans-serif'; ctx.fillStyle = '#8b92a2';
  ctx.fillText('plan view (x across, z up the screen)', 10, H - 10);
  // ---- front: each door seen from its front, up is up
  ctx = front.getContext('2d'); W = front.width; H = front.height;
  ctx.clearRect(0, 0, W, H);
  const u = Math.min(80, 80 / Math.max(1, st.s)), cy = H / 2 - 6;
  const rect = (cx, hw, col, label, x, y, pcol) => {
    ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.strokeRect(cx - hw * u, cy - hw * u, 2 * hw * u, 2 * hw * u);
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(cx - 7, cy - hw * u - 6); ctx.lineTo(cx + 7, cy - hw * u - 6); ctx.lineTo(cx, cy - hw * u - 16); ctx.fill();
    ctx.fillStyle = pcol; ctx.beginPath(); ctx.arc(cx + x * u, cy - y * u, 7, 0, 7); ctx.fill();
    ctx.fillStyle = '#c9cedb'; ctx.font = '13px Inter, system-ui, sans-serif'; ctx.fillText(label, cx - 40, H - 8);
  };
  // local coordinates of the point in a: x and y
  const xa = [0, 1, 2].reduce((t, i) => t + st.a.r[i] * (st.p[i] - st.a.c[i]), 0);
  const ya = [0, 1, 2].reduce((t, i) => t + st.a.u[i] * (st.p[i] - st.a.c[i]), 0);
  rect(W * 0.25, 1, cA, 'door a, seen from the front', xa, ya, cA);
  rect(W * 0.75, st.s, cB, 'door b, seen from the front', st.lb[0], st.lb[1], cB);
}

function readout(st) {
  const M = st.M, row = r => [0, 1, 2, 3].map(c => f(M[c * 4 + r]).padStart(8)).join(' ');
  const L = [`M (rows)`, row(0), row(1), row(2), row(3),
    `s = ${f(st.s)}`, `p  = (${st.p.map(v => f(v, 2)).join(', ')})`, `Mp = (${st.q.map(v => f(v, 2)).join(', ')})`,
    `in b: x ${f(st.lb[0], 2)}  y ${f(st.lb[1], 2)}  z ${f(st.lb[2], 2)}  (z = s * distance behind a)`];
  return L.join('\n');
}

function boot() {
  const $ = id => document.getElementById(id);
  const ids = { aYaw: 'a-yaw', bYaw: 'b-yaw', sLog: 's', twist: 'twist', px: 'px', py: 'py', pz: 'pz' };
  const upd = () => {
    const v = {}; for (const k in ids) v[k] = +$(ids[k]).value;
    $('o-a-yaw').textContent = v.aYaw + '°'; $('o-b-yaw').textContent = v.bYaw + '°';
    $('o-s').textContent = Math.pow(2, v.sLog).toFixed(3); $('o-twist').textContent = v.twist + '°';
    $('o-px').textContent = v.px.toFixed(2); $('o-py').textContent = v.py.toFixed(2); $('o-pz').textContent = v.pz.toFixed(1);
    const st = mapState(v);
    drawMap($('planCv'), $('frontCv'), st);
    $('mOut').textContent = readout(st);
  };
  for (const k in ids) $(ids[k]).addEventListener('input', upd);
  upd();

  // sacc table
  const hop = () => {
    const s = Math.pow(2, +$('h-s').value), n = +$('h-n').value;
    $('o-h-s').textContent = s.toFixed(3); $('o-h-n').textContent = n;
    $('hopTable').tBodies[0].innerHTML = hopLadder(s, n).map(r =>
      `<tr><td>${r.k}</td><td>${r.sacc.toPrecision(3)}</td><td>${r.local.toFixed(1)} m</td><td>${r.metres.toPrecision(3)} m</td><td>${r.dist.toPrecision(4)} m</td><td>${r.fog.toFixed(3)}</td></tr>`).join('');
  };
  $('h-s').addEventListener('input', hop); $('h-n').addEventListener('input', hop);
  hop();

  // relevel table: a quarter turn at 60 fps
  const rows = relevelTable(Math.PI / 2, 1 / 60, 40).filter(r => [0, 2, 4, 6, 8, 10, 12, 14, 16, 17].includes(r.frame));
  $('relevelTable').tBodies[0].innerHTML = rows.map(r => `<tr><td>${r.frame}</td><td>${(r.frame / 60).toFixed(2)}</td><td>${r.deg.toFixed(2)}°</td></tr>`).join('');

  typesetAll(document).catch(() => {});
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
}
