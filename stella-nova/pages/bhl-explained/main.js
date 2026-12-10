// ============================================================================
//  HOW BERKELEY HUMANOID LITE WORKS  ·  main.js
// ----------------------------------------------------------------------------
//  Table, Figures 2 to 5 and the lazy start of Figure 1 (robot3d.js). A figure
//  draws only while it is on screen and the tab is visible. Numbers: data.js.
//  The maths: logic.js. No network except Figure 1's model files.
//
//  GREP MAP
//    measTable ..... Section IV numbers        cycloid ... Figure 2 (canvas)
//    costChart ..... Figure 3 (SVG)            bus ....... Figure 4 (canvas)
//    obsFig ........ Figure 5 (DOM boxes)      lazy() .... on-screen start/stop
// ============================================================================
import { MEASURED, COST, ELEC, OBS } from './data.js';
import { geom, discProfile, placed, pinCentres, discPose, ratio, lobes, obsLayout, ticks, countIn } from './logic.js';

const $ = id => document.getElementById(id);
const mk = (tag, props = {}, kids = []) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };
const svgNS = 'http://www.w3.org/2000/svg';
const sv = (tag, a = {}) => { const e = document.createElementNS(svgNS, tag); for (const k in a) e.setAttribute(k, a[k]); return e; };
const COL = { us: '#62c4ff', cn: '#ff9a62', good: '#86dc7c', gold: '#ffd666', ink: '#eef3fb', dim: '#8394ae', edge: 'rgba(150,200,255,.25)', m1: '#62c4ff', m2: '#ff9a62', m3: '#86dc7c', m4: '#e889dc', m5: '#ffd666', m6: '#a8a4ff' };

// run fn(on) when the element enters/leaves the screen; a loop gets start/stop
function lazy(el, { enter, leave, margin = '100px' }) {
  const io = new IntersectionObserver(es => { for (const e of es) (e.isIntersecting ? enter : leave || (() => {}))(); }, { rootMargin: margin });
  io.observe(el);
}
function loop(el, draw) {
  let raf = 0, on = false, last = 0;
  const frame = now => { if (!on) return; raf = requestAnimationFrame(frame); draw(now, Math.min(0.1, (now - last) / 1000 || 0)); last = now; };
  const start = () => { if (on || document.hidden) return; on = true; last = performance.now(); raf = requestAnimationFrame(frame); };
  const stop = () => { on = false; cancelAnimationFrame(raf); };
  lazy(el, { enter: () => { el._vis = true; start(); }, leave: () => { el._vis = false; stop(); } });
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : el._vis && start()));
  return { redraw: () => draw(performance.now(), 0) };
}
function fit(canvas, aspect) {
  const dpr = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth, h = Math.round(w * aspect);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.style.height = h + 'px'; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return { g, w, h };
}

// ---- Section IV table -------------------------------------------------------------------
{
  const tb = document.querySelector('#measTable tbody');
  for (const m of MEASURED) tb.append(mk('tr', {}, [mk('td', { textContent: m.id }), mk('td', { textContent: m.what }), mk('td', { textContent: m.value }), mk('td', { textContent: m.note })]));
}

// ---- Figure 2: cycloidal reducer ----------------------------------------------------------
{
  const cv = $('cycCanvas'), range = $('pinRange'), out = $('pinOut'), read = $('cycRead');
  let g = geom(+range.value), prof = discProfile(g, 90 * g.N), theta = 0;
  const rebuild = () => { g = geom(+range.value); prof = discProfile(g, 90 * g.N); out.textContent = g.N; };
  range.addEventListener('input', () => { rebuild(); L.redraw(); });
  const draw = (now, dt) => {
    const { g: c, w, h } = fit(cv, 0.8), s = Math.min(w, h) / 270;
    theta += dt * 1.4;
    c.clearRect(0, 0, w, h); c.save(); c.translate(w / 2, h / 2); c.scale(s, s); c.scale(1, -1);
    const pose = discPose(g, theta), pr = 0.06 * g.R;
    // fixed pins
    c.strokeStyle = COL.edge; c.lineWidth = 1; c.beginPath(); c.arc(0, 0, g.R + pr + 6, 0, 6.2832); c.stroke();
    c.fillStyle = COL.us; for (const [x, y] of pinCentres(g)) { c.beginPath(); c.arc(x, y, g.rp, 0, 6.2832); c.fill(); }
    // disc
    const P = placed(g, prof, theta);
    c.beginPath(); P.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
    c.fillStyle = 'rgba(255,154,98,.22)'; c.fill(); c.strokeStyle = COL.m2; c.lineWidth = 1.6; c.stroke();
    // output pins ride in holes of the disc: hole centre = disc centre + rotated pin position
    const Ro = 0.5 * g.R, cr = Math.cos(pose.rot), sr = Math.sin(pose.rot);
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3, px = Ro * Math.cos(a), py = Ro * Math.sin(a);
      const hx = pose.cx + cr * px - sr * py, hy = pose.cy + sr * px + cr * py, ox = cr * px - sr * py, oy = sr * px + cr * py;
      c.beginPath(); c.arc(hx, hy, pr + g.e, 0, 6.2832); c.strokeStyle = 'rgba(255,154,98,.6)'; c.lineWidth = 1; c.stroke();
      c.beginPath(); c.arc(ox, oy, pr, 0, 6.2832); c.fillStyle = COL.good; c.fill();
    }
    // eccentric: the input shaft centre (origin), the cam centre, and the arm between them
    c.beginPath(); c.moveTo(0, 0); c.lineTo(pose.cx, pose.cy); c.strokeStyle = COL.gold; c.lineWidth = 2.5; c.stroke();
    c.beginPath(); c.arc(0, 0, 3, 0, 6.2832); c.fillStyle = COL.ink; c.fill();
    c.beginPath(); c.arc(pose.cx, pose.cy, 4, 0, 6.2832); c.fillStyle = COL.gold; c.fill();
    c.restore();
    const turns = theta / 6.2832, outDeg = -turns / (g.N - 1) * 360;
    read.textContent = `${g.N} pins, ${lobes(g.N)} lobes: ratio ${ratio(g.N)} to 1, output opposite to input. Input ${turns.toFixed(1)} turns, output ${outDeg.toFixed(1)} degrees.${g.N === 16 ? ' This is the 15:1 case of the repo config.' : ''}`;
  };
  var L = loop(cv, draw); rebuild();
}

// ---- Figure 3: cost bars ---------------------------------------------------------------------
{
  const svg = $('costSvg'), read = $('costRead'), rows = COST.rows.concat([['Total', COST.total[0], COST.total[1]]]);
  const W = 560, LBL = 150, RH = 34, T = 8, max = COST.total[0], x = v => LBL + (W - LBL - 46) * v / max;
  svg.setAttribute('viewBox', `0 0 ${W} ${T + rows.length * RH + 28}`);
  rows.forEach((r, i) => {
    const y = T + i * RH, tot = i === rows.length - 1, g = sv('g', { tabindex: 0, role: 'button', 'aria-label': `${r[0]}: US ${r[1]}, China ${r[2]} dollars` });
    const t = sv('text', { x: LBL - 8, y: y + 20, 'text-anchor': 'end', 'font-weight': tot ? 700 : 400 }); t.textContent = r[0];
    g.append(t);
    [[1, 'us'], [2, 'cn']].forEach(([k, cl], j) => {
      g.append(sv('rect', { class: cl, x: LBL, y: y + 4 + j * 12, width: Math.max(2, x(r[k]) - LBL), height: 10, rx: 2 }));
      const v = sv('text', { x: x(r[k]) + 5, y: y + 13 + j * 12 }); v.textContent = '$' + r[k]; v.setAttribute('style', 'font-size:10px'); g.append(v);
    });
    g.append(sv('rect', { class: 'hit', x: 0, y, width: W, height: RH }));
    const show = () => {
      svg.querySelectorAll('g.sel').forEach(e => e.classList.remove('sel')); g.classList.add('sel');
      const d = r[1] - r[2], pct = Math.round(100 * r[1] / COST.total[0]);
      read.textContent = `${r[0]}: US $${r[1]}, China $${r[2]} (${d >= 0 ? 'US is $' + d + ' more' : 'China is $' + -d + ' more'}). ${tot ? 'Paper totals.' : 'It is ' + pct + ' % of the US total.'}`;
    };
    g.addEventListener('pointerenter', show); g.addEventListener('click', show); g.addEventListener('focus', show);
    svg.append(g);
  });
  const ly = T + rows.length * RH + 14;
  svg.append(sv('rect', { class: 'us', x: LBL, y: ly - 9, width: 10, height: 10 })); let t = sv('text', { x: LBL + 16, y: ly }); t.textContent = 'US suppliers'; svg.append(t);
  svg.append(sv('rect', { class: 'cn', x: LBL + 120, y: ly - 9, width: 10, height: 10 })); t = sv('text', { x: LBL + 136, y: ly }); t.textContent = 'China suppliers'; svg.append(t);
}

// ---- Figure 4: three clocks ---------------------------------------------------------------------
{
  const cv = $('busCanvas'), zr = $('zoomRange'), zo = $('zoomOut'), read = $('busRead');
  const ROWS = [['Policy', ELEC.policyHz.v, COL.m5], ['CAN frames', ELEC.commHz.v, COL.m1], ['Physics steps', ELEC.physicsHz.v, COL.m3]];
  const win = () => Math.pow(10, -2.4 * zr.value / 100);
  const draw = () => {
    const { g, w, h } = fit(cv, 0.52), W = win(), L = 96, rh = (h - 30) / 3;
    zo.textContent = W >= 0.1 ? (W >= 0.995 ? '1 s' : (W * 1000).toFixed(0) + ' ms') : (W * 1000).toFixed(W < 0.01 ? 1 : 0) + ' ms';
    g.clearRect(0, 0, w, h); g.font = '12px Inter, system-ui, sans-serif';
    const counts = [];
    ROWS.forEach(([name, hz, col], i) => {
      const y = 6 + i * rh, T = ticks(hz, 0, W), n = T.length; counts.push(n);
      g.fillStyle = COL.dim; g.textAlign = 'left'; g.fillText(name, 4, y + rh / 2 + 4); g.fillText(hz + ' Hz', 4, y + rh / 2 + 18);
      g.strokeStyle = COL.edge; g.strokeRect(L, y, w - L - 4, rh - 8);
      const px = (w - L - 4) / (n || 1);
      if (px < 3) { g.fillStyle = col; g.globalAlpha = 0.5; g.fillRect(L, y + 2, w - L - 4, rh - 12); g.globalAlpha = 1; }
      else { g.fillStyle = col; for (const t of T) g.fillRect(L + (w - L - 4) * t / W - 1, y + 2, 2, rh - 12); }
    });
    g.fillStyle = COL.dim; g.textAlign = 'left'; g.fillText('0', L, h - 4); g.textAlign = 'right'; g.fillText(zo.textContent, w - 4, h - 4);
    read.textContent = `In this window: ${counts[0]} policy decisions, ${counts[1]} CAN rounds, ${counts[2]} physics steps (${ROWS.map(r => r[1]).join(', ')} Hz).`;
  };
  const L2 = loop(cv, draw); zr.addEventListener('input', () => L2.redraw()); addEventListener('resize', () => L2.redraw());
  lazy(cv, { enter: () => L2.redraw() });
}

// ---- Figure 5: the observation vector -------------------------------------------------------------
{
  const boxes = $('obsBoxes'), legend = $('obsLegend'), read = $('obsRead'), tog = $('obsToggle');
  let key = 'biped', sel = -1;
  const render = () => {
    const J = OBS.variants[key].joints, segs = obsLayout(J), tot = OBS.variants[key].obs;
    boxes.textContent = ''; legend.textContent = '';
    segs.forEach((s, gi) => {
      for (let k = 0; k < s.n; k++) boxes.append(mk('i', { className: sel >= 0 && sel !== gi ? 'dim' : '', style: `background:${COL[s.cls]}`, title: `${s.label} (${k + 1} of ${s.n})`, onclick: () => pick(gi) }));
      legend.append(mk('button', { type: 'button', className: sel === gi ? 'on' : '', onclick: () => pick(gi) }, [mk('b', { style: `background:${COL[s.cls]}` }), document.createTextNode(`${s.label} · ${s.n}`)]));
    });
    read.textContent = sel < 0 ? `${OBS.variants[key].label}: ${segs.map(s => s.n).join(' + ')} = ${tot} numbers in, ${J} numbers out (target offsets).` :
      `${segs[sel].label}: numbers ${segs[sel].start + 1} to ${segs[sel].start + segs[sel].n} of ${tot}.`;
  };
  const pick = gi => { sel = sel === gi ? -1 : gi; render(); };
  for (const k of Object.keys(OBS.variants)) tog.append(mk('button', { type: 'button', textContent: `${OBS.variants[k].label} ${OBS.variants[k].obs}`, className: k === key ? 'on' : '', onclick: e => { key = k; sel = -1; [...tog.children].forEach(b => b.classList.toggle('on', b === e.currentTarget)); render(); } }));
  render();
}

// ---- Figure 1: start the model when it comes near ----------------------------------------------------
{
  const fig = $('robotFig'); let started = false;
  lazy(fig, { margin: '300px', enter: async () => {
    if (started) return; started = true;
    $('robotMsg').textContent = 'Loading the model…';
    try {
      const { mountRobot } = await import('./robot3d.js');
      await mountRobot({ canvas: $('robotCanvas'), msg: $('robotMsg'), list: $('jointList'), groups: $('groupSliders'), wave: $('waveBtn'), reset: $('resetBtn'), read: $('jointRead') });
    } catch (e) { console.error(e); $('robotMsg').hidden = false; $('robotMsg').textContent = 'The 3D view could not start here (it needs WebGL and WebAssembly).'; }
  } });
}
