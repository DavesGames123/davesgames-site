// ============================================================================
//  Proxima-1 page  ·  main.js — the five labs, the stage walk-through, saver
// ----------------------------------------------------------------------------
//  Figure 1  the room, four roles, shake, 5-second check (scene.js buildRoom)
//  Figure 2  convex collider pieces for an armchair (scene.js decompose)
//  Figure 3  a guessed mass against the true one (scene.js buildPush)
//  Figure 4  the ball flood (flood.js)
//  Figure 5  the room as MJCF and URDF (exports.js)
//  One animation loop steps and draws the labs that are on screen.
//  The saver hook shows Figure 4's canvas alone on autopilot.
//
//  grep -n: "function roomLab"  "function cupLab"  "function pushLab"
//           "function floodLab"  "function exportLab"  "function stagesBox"
//           "window.snSaver"
// ============================================================================
import { SOURCE, LINKS, STAGES, OUTPUTS, FACTS } from './data.js';
import { settleCheck, energy } from './physics2d.js';
import { MATERIALS, ROLES, CELL, buildRoom, setRole, nextRole, maskCells, decompose, buildCup, dropBall, inCavity, buildPush, pushStep, slideDistance, slideAnalytic, blockMass, BLOCK, ROOM_W, ROOM_H } from './scene.js';
import { Flood, FW, FH, PEGS, RAMPS } from './flood.js';
import { toMjcf, toUrdf, summary } from './exports.js';

const $ = id => document.getElementById(id);
const DPR = () => Math.min(2, window.devicePixelRatio || 1);
const f1 = x => x.toFixed(1), f2 = x => x.toFixed(2), f3 = x => x.toFixed(3);
export const COL = { movable: '#5fe0c8', support: '#f0b04a', fixed: '#7fb2ff', excluded: '#ff7a7a', room: '#2a3441', ink: '#d8dee6', dim: '#8692a0', piece: '#b49cff', ball: '#e9eef3', chair: '#3a4656' };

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
// world (metres, y up) to screen: fit a box [x0,x1] x [y0,y1] into the canvas
function view(w, h, x0, x1, y0, y1, pad = 12) {
  const s = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0));
  const ox = (w - s * (x1 - x0)) / 2 - s * x0, oy = h - (h - s * (y1 - y0)) / 2 + s * y0;
  return { s, X: x => ox + s * x, Y: y => oy - s * y, wx: px => (px - ox) / s, wy: py => (oy - py) / s };
}
function pathPoly(g, v, V) { g.beginPath(); v.forEach((p, i) => i ? g.lineTo(V.X(p[0]), V.Y(p[1])) : g.moveTo(V.X(p[0]), V.Y(p[1]))); g.closePath(); }
function inPoly(v, x, y) { for (let i = 0; i < v.length; i++) { const a = v[i], b = v[(i + 1) % v.length]; if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false; } return true; }
const onScreen = el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < (window.innerHeight || 800); };
function pointerWorld(cv, e, V) { const r = cv.getBoundingClientRect(); return [V.wx(e.clientX - r.left), V.wy(e.clientY - r.top)]; }

// ── header, outputs, stage walk-through ─────────────────────────────────────
function header() {
  $('byline').textContent = `${SOURCE.org} (${SOURCE.author}), ${SOURCE.date}. Source: ${SOURCE.licence}.`;
  $('links').innerHTML = [['blog', 'Release post'], ['docs', 'Documentation'], ['api', 'API guide'], ['exports', 'Export docs']]
    .map(([k, l]) => `<a href="${LINKS[k]}" target="_blank" rel="noopener">${l}</a>`).join('');
  for (const a of document.querySelectorAll('a[data-link]')) { a.href = LINKS[a.dataset.link]; a.target = '_blank'; a.rel = 'noopener'; }
  $('outputs').innerHTML = OUTPUTS.map(o => `<tr><td>${o.model}</td><td>${o.gives}</td></tr>`).join('');
}
function stagesBox() {
  const show = i => {
    const s = STAGES[i];
    $('stageSays').innerHTML = `<b>${i + 1}. ${s.name}.</b> ${s.says}`;
    $('stageLab').innerHTML = s.lab ? `Try it: <a href="#${s.lab}">${{ room: 'Figure 1', cup: 'Figure 2', push: 'Figure 3' }[s.lab]}</a>.` : 'No toy of ours for this stage: it needs a perception model, and ours would be a fake.';
  };
  seg($('stageSeg'), STAGES.map((s, i) => `${i + 1}. ${s.name}`), 0, show);
  show(0);
}

// ── Figure 1: the room ──────────────────────────────────────────────────────
const rm = { seed: 1, room: null, speed: 1, mode: 0, acc: 0, shake: 0, drag: null, V: null, check: null, gScale: 1, fScale: 1 };
function roomLab() {
  const cv = $('rmCanvas');
  const make = () => {
    rm.room = buildRoom(rm.seed); rm.shake = 0; rm.check = null;
    for (const it of rm.room.items) { it.init = { x: it.body.x, y: it.body.y, a: it.body.a, mu: it.body.mu }; }
    rm.room.world.g = +$('rmG').value; applyFriction();
    chips(); readout();
  };
  const applyFriction = () => { for (const it of rm.room.items) it.body.mu = it.init.mu * rm.fScale; };
  const chips = () => {
    $('rmItems').innerHTML = rm.room.items.map(it => `<button type="button" class="chip r-${it.role}" data-id="${it.id}" title="click to change the role">${it.name}: ${it.role}</button>`).join('');
  };
  $('rmItems').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const it = rm.room.items.find(i => i.id === b.dataset.id); cycle(it);
  };
  const cycle = it => { setRole(rm.room, it, nextRole(it.role)); rm.check = null; chips(); readout(); $('exNow').click(); };
  seg($('rmMode'), ['drag objects', 'set roles'], 0, i => rm.mode = i);
  seg($('rmSpeed'), FACTS.speeds, 0, i => rm.speed = [1, 0.5, 0.25][i]);
  $('rmG').oninput = e => { rm.room.world.g = +e.target.value; $('rmGv').textContent = f2(+e.target.value); for (const b of rm.room.world.bodies) rm.room.world.wake(b); };
  $('rmF').oninput = e => { rm.fScale = +e.target.value; $('rmFv').textContent = f2(rm.fScale); applyFriction(); };
  $('rmShake').onclick = () => { rm.shake = 2; for (const b of rm.room.world.bodies) rm.room.world.wake(b); };
  $('rmReset').onclick = () => { make(); $('exNow').click(); };
  $('rmNew').onclick = () => { rm.seed++; make(); $('exNow').click(); };
  $('rmCheck').onclick = () => {
    const r = settleCheck(rm.room.world, FACTS.checkSeconds);
    rm.check = r; readout();
  };
  cv.addEventListener('pointerdown', e => {
    if (!rm.V) return;
    const [x, y] = pointerWorld(cv, e, rm.V);
    const hit = rm.room.items.filter(it => it.role !== 'excluded').find(it => it.body.wv.some(p => inPoly(p, x, y)));
    if (rm.mode === 1) { if (hit) cycle(hit); else { const gh = rm.room.items.find(it => it.role === 'excluded' && Math.hypot(x - it.init.x, y - it.init.y) < 0.35); if (gh) cycle(gh); } return; }
    if (hit && hit.role === 'movable') {
      const b = hit.body, c = Math.cos(b.a), s = Math.sin(b.a), dx = x - b.x, dy = y - b.y;
      rm.drag = { body: b, lx: c * dx + s * dy, ly: -s * dx + c * dy, tx: x, ty: y };
      rm.room.world.drag = rm.drag; cv.setPointerCapture?.(e.pointerId);
    }
  });
  cv.addEventListener('pointermove', e => { if (rm.drag && rm.V) { [rm.drag.tx, rm.drag.ty] = pointerWorld(cv, e, rm.V); } });
  const up = () => { rm.drag = null; rm.room.world.drag = null; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  make();
}
function readout() {
  const w = rm.room.world, mv = rm.room.items.filter(i => i.role === 'movable'), e = energy(w);
  const asleep = mv.filter(i => i.body.asleep).length, kg = mv.reduce((s, i) => s + i.body.m, 0);
  const ck = rm.check ? (rm.check.settled ? `settled (${rm.check.restedAt === null ? 'not at rest' : f1(rm.check.restedAt) + ' s'})` : `NOT settled, ${f2(rm.check.maxSpeed)} m/s left${rm.check.fell ? ', ' + rm.check.fell + ' fell out' : ''}`) : 'not run';
  $('rmNums').innerHTML = rows([['movable bodies', `${mv.length} (${kg.toFixed(1)} kg)`], ['at rest', `${asleep} of ${mv.length}`], ['kinetic energy', `${f2(e.ke)} J`], ['5-second check', ck]]);
}
function drawRoom(frame) {
  const cv = $('rmCanvas'), c = fit(cv); if (!c) return;
  const { g, w, h } = c, V = rm.V = view(w, h, -0.3, ROOM_W + 0.3, -0.3, ROOM_H + 0.1);
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#0a0d12'; g.fillRect(V.X(0), V.Y(ROOM_H), V.s * ROOM_W, V.s * ROOM_H);
  const showCol = $('rmCol').checked, labels = $('rmLab').checked;
  for (const b of rm.room.world.bodies) if (b.name === 'room') { g.fillStyle = COL.room; for (const p of b.wv) { pathPoly(g, p, V); g.fill(); } }
  for (const it of rm.room.items) {
    const b = it.body, col = COL[it.role];
    if (it.role === 'excluded') {
      g.strokeStyle = col; g.setLineDash([4, 4]); g.lineWidth = 1;
      const dx = it.init.x - b.x, dy = it.init.y - b.y, ca = Math.cos(it.init.a - b.a), sa = Math.sin(it.init.a - b.a);
      for (const sh of b.local) { const ghost = sh.map(p => { const x = b.x + Math.cos(it.init.a) * p[0] - Math.sin(it.init.a) * p[1], y = b.y + Math.sin(it.init.a) * p[0] + Math.cos(it.init.a) * p[1]; return [x + dx, y + dy]; }); pathPoly(g, ghost, V); g.stroke(); }
      g.setLineDash([]);
      if (labels) { g.fillStyle = col; g.font = '10px system-ui'; g.fillText(it.name + ' (excluded)', V.X(it.init.x) - 24, V.Y(it.init.y + 0.12)); }
      continue;
    }
    g.fillStyle = col + (it.role === 'movable' ? 'cc' : '88'); g.strokeStyle = col; g.lineWidth = 1;
    if (it.id === 'chair' && !showCol) {
      const ca = Math.cos(b.a), sa = Math.sin(b.a);
      for (const [i, j] of maskCells()) {
        const cx = (i + 0.5) * CELL - b.com0[0], cy = (j + 0.5) * CELL - b.com0[1], hs = CELL / 2;
        const q = [[-hs, -hs], [hs, -hs], [hs, hs], [-hs, hs]].map(([px, py]) => [b.x + ca * (cx + px) - sa * (cy + py), b.y + sa * (cx + px) + ca * (cy + py)]);
        pathPoly(g, q, V); g.fill();
      }
    } else for (const p of b.wv) { pathPoly(g, p, V); g.fill(); if (showCol || it.id === 'chair') { g.strokeStyle = showCol ? COL.piece : col; g.stroke(); } }
    if (labels) { g.fillStyle = COL.ink; g.font = '10px system-ui'; const top = Math.max(...b.wv.flat().map(p => p[1])); g.fillText(it.role === 'movable' ? `${it.name} ${b.m.toFixed(1)} kg` : it.name, V.X(b.x) - 22, V.Y(top + 0.08)); }
  }
  if (rm.drag) { const d = rm.drag, b = d.body, c2 = Math.cos(b.a), s2 = Math.sin(b.a); g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(V.X(b.x + c2 * d.lx - s2 * d.ly), V.Y(b.y + s2 * d.lx + c2 * d.ly)); g.lineTo(V.X(d.tx), V.Y(d.ty)); g.stroke(); }
  if (rm.shake > 0) { g.fillStyle = COL.support; g.font = '11px system-ui'; g.fillText('shaking', 12, 18); }
}
function roomStep(dt) {
  const w = rm.room.world, h = 1 / 120;
  rm.acc += Math.min(dt, 0.05) * rm.speed;
  while (rm.acc >= h) {
    if (rm.shake > 0) { rm.shake -= h; w.frame = [5 * Math.sin(2 * Math.PI * 3 * w.t) * Math.min(1, rm.shake), 0]; } else w.frame = [0, 0];
    w.step(h); rm.acc -= h;
  }
}

// ── Figure 2: the cup ───────────────────────────────────────────────────────
const TOLS = [0, 0.05, 0.15, 0.3, 0.6, 1.5, 10];
const cp = { cup: null, V: null, acc: 0, k: 0 };
function cupLab() {
  const cv = $('cpCanvas'), cells = maskCells();
  const build = () => {
    const tol = TOLS[+$('cpT').value]; cp.cup = buildCup(tol); cp.balls = [];
    $('cpTv').textContent = tol >= 10 ? 'one hull' : f2(tol); cp.k = 0; cpRead();
  };
  const drop = x => { if (cp.balls.length < 60) cp.balls.push(dropBall(cp.cup, x, 0.07, () => { cp.k = (cp.k * 16807 + 11) % 2147483647; return cp.k / 2147483647; })); };
  $('cpT').oninput = build;
  $('cpClear').onclick = build;
  $('cpRain').onclick = () => { for (let i = 0; i < 12; i++) { const k = i; setTimeout(() => drop(0.9 + CELL * (3.4 + 0.5 * k)), 120 * i); } };
  cv.addEventListener('pointerdown', e => { if (cp.V) drop(pointerWorld(cv, e, cp.V)[0]); });
  build();
}
function cpRead() {
  const s = cp.cup.stats, inn = cp.balls.filter(b => inCavity(cp.cup, b)).length;
  $('cpNums').innerHTML = rows([['collider pieces', s.pieces], ['collider area', `${f2(s.area)} m²`], ['true area', `${f2(s.trueArea)} m²`], ['overshoot', `${(s.overshoot * 100).toFixed(0)} %`], ['balls dropped', cp.balls.length], ['balls in the seat', inn], ['pieces in the post\'s armchair', FACTS.armchairShapes]]);
}
function drawCup() {
  const cv = $('cpCanvas'), c = fit(cv); if (!c) return;
  const { g, w, h } = c, V = cp.V = view(w, h, 0.5, 2.5, -0.1, 2.0);
  g.clearRect(0, 0, w, h);
  g.fillStyle = COL.room; pathPoly(g, [[-3, 0], [6, 0], [6, -0.5], [-3, -0.5]], V); g.fill();
  const ox = 0.9;
  g.fillStyle = COL.chair;
  for (const [i, j] of maskCells()) g.fillRect(V.X(ox + i * CELL), V.Y((j + 1) * CELL), V.s * CELL + 0.5, V.s * CELL + 0.5);
  cp.cup.chair.wv.forEach((p, i) => { g.strokeStyle = i % 2 ? COL.piece : '#d9c8ff'; g.lineWidth = 1.5; pathPoly(g, p, V); g.stroke(); });
  g.fillStyle = 'rgba(95,224,200,0.07)'; const cv2 = cp.cup.cav; g.fillRect(V.X(cv2.x0), V.Y(cv2.y1), V.s * (cv2.x1 - cv2.x0), V.s * (cv2.y1 - cv2.y0));
  for (const b of cp.balls) { g.fillStyle = inCavity(cp.cup, b) ? COL.movable : COL.ball; pathPoly(g, b.wv[0], V); g.fill(); }
}
function cupStep(dt) {
  cp.acc += Math.min(dt, 0.05);
  while (cp.acc >= 1 / 120) { cp.cup.world.step(1 / 120); cp.acc -= 1 / 120; }
  for (const b of cp.balls) if (b.y < -1) { cp.cup.world.remove(b); }
  cp.balls = cp.balls.filter(b => cp.cup.world.bodies.includes(b));
}

// ── Figure 3: the push test ─────────────────────────────────────────────────
const ps = { mat: 'wood', truth: null, guess: null, acc: 0, matKeys: ['wood', 'steel', 'cardboard', 'foam'] };
const psScale = () => Math.pow(2, +$('psG').value / 10);
function pushLab() {
  const launch = () => {
    const v0 = +$('psV').value / 10, sc = psScale();
    ps.truth = buildPush(ps.mat, 1, v0); ps.guess = buildPush(ps.mat, sc, v0); ps.v0 = v0; ps.acc = 0;
    $('psGv').textContent = f2(sc); $('psVv').textContent = f1(v0); psRead();
  };
  seg($('psMat'), ps.matKeys.map(k => MATERIALS[k].label), 0, i => { ps.mat = ps.matKeys[i]; launch(); });
  $('psG').oninput = launch; $('psV').oninput = launch; $('psGo').onclick = launch;
  launch();
}
function psRead() {
  const a = ps.truth, b = ps.guess, mt = blockMass(ps.mat, 1), mg = blockMass(ps.mat, psScale());
  const at = slideAnalytic(mt, ps.v0, a.mu), ag = slideAnalytic(mg, ps.v0, b.mu);
  const dt = slideDistance(a), dg = slideDistance(b);
  $('psNums').innerHTML = rows([['true mass', `${f1(mt)} kg`], ['guessed mass', `${f1(mg)} kg`], ['slide, true', `${(dt * 100).toFixed(0)} cm`], ['slide, guessed', `${(dg * 100).toFixed(0)} cm`], ['closed form, true', `${(at.d * 100).toFixed(0)} cm`], ['closed form, guessed', `${(ag.d * 100).toFixed(0)} cm`], ['error from the guess', `${((dg - dt) * 100).toFixed(0)} cm`]]);
}
function drawPush() {
  const cv = $('psCanvas'), c = fit(cv); if (!c) return;
  const { g, w, h } = c;
  g.clearRect(0, 0, w, h);
  const lanes = [[ps.truth, 'true mass', COL.movable], [ps.guess, 'guessed mass', COL.piece]];
  lanes.forEach(([p, label, col], k) => {
    const y0 = k * h / 2, V = view(w, h / 2, 0.5, 6.5, -0.15, 0.9, 10);
    g.save(); g.translate(0, y0);
    g.fillStyle = COL.room; pathPoly(g, [[-3, 0], [9, 0], [9, -0.4], [-3, -0.4]], V); g.fill();
    g.fillStyle = COL.dim; g.font = '11px system-ui'; g.fillText(`${label}: ${f1(p.block.m)} kg`, 10, 16);
    const an = slideAnalytic(p.block.m, ps.v0, p.mu);
    g.setLineDash([3, 3]); g.strokeStyle = '#f0b04a'; g.beginPath(); g.moveTo(V.X(p.x0 + BLOCK.w / 2 + an.d), V.Y(0)); g.lineTo(V.X(p.x0 + BLOCK.w / 2 + an.d), V.Y(0.5)); g.stroke(); g.setLineDash([]);
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.moveTo(V.X(p.x0 + BLOCK.w / 2), V.Y(0)); g.lineTo(V.X(p.x0 + BLOCK.w / 2), V.Y(0.5)); g.stroke();
    for (const b of p.world.bodies) { if (b.name === 'floor') continue; g.fillStyle = b.name === 'puck' ? COL.dim : col; for (const s of b.wv) { pathPoly(g, s, V); g.fill(); } }
    g.restore();
  });
}
function pushStepAll(dt) {
  ps.acc += Math.min(dt, 0.05);
  while (ps.acc >= 1 / 120) { pushStep(ps.truth, 1 / 120); pushStep(ps.guess, 1 / 120); ps.acc -= 1 / 120; }
}

// ── Figure 4: the flood ─────────────────────────────────────────────────────
const fl = { f: new Flood(7), paused: false, V: null, ms: 0, auto: null, t: 0 };
const SPEED_COL = ['#5fe0c8', '#7ad7a8', '#b6d98a', '#e8d070', '#f0a050', '#ff6a50'];
function floodLab() {
  const cv = $('flCanvas');
  const sync = () => { fl.f.gAngle = +$('flG').value * Math.PI / 180; fl.f.bounce = +$('flB').value; fl.f.mu = +$('flM').value; $('flNv').textContent = $('flN').value; $('flGv').textContent = $('flG').value; $('flBv').textContent = f2(fl.f.bounce); $('flMv').textContent = f2(fl.f.mu); };
  for (const id of ['flN', 'flG', 'flB', 'flM']) $(id).oninput = sync;
  $('flGo').onclick = () => { fl.f.target = +$('flN').value; fl.f.rate = 500; };
  $('flClear').onclick = () => { fl.f.clear(); };
  $('flPause').onclick = () => { fl.paused = !fl.paused; $('flPause').textContent = fl.paused ? 'Resume' : 'Pause'; };
  const move = e => { if (!fl.V) return; const r = cv.getBoundingClientRect(), x = fl.V.wx(e.clientX - r.left), y = fl.V.wy(e.clientY - r.top), P = fl.f.paddle; P.vx = (x - P.x) * 30; P.vy = (y - P.y) * 30; P.x = x; P.y = y; };
  cv.addEventListener('pointerdown', e => { fl.f.paddle.on = true; fl.f.paddle.x = fl.V ? fl.V.wx(e.clientX - cv.getBoundingClientRect().left) : 0; fl.f.paddle.y = fl.V ? fl.V.wy(e.clientY - cv.getBoundingClientRect().top) : 0; cv.setPointerCapture?.(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (fl.f.paddle.on) move(e); });
  const up = () => { fl.f.paddle.on = false; fl.f.paddle.vx = fl.f.paddle.vy = 0; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  sync();
}
function floodStep(dt) {
  const f = fl.f;
  if (fl.auto) autopilot(dt);
  if (fl.paused) return;
  const t0 = performance.now();
  f.step(1 / 60);
  const P = f.paddle; P.vx *= 0.9; P.vy *= 0.9;
  fl.ms = fl.ms * 0.9 + (performance.now() - t0) * 0.1;
}
function floodRead() {
  const s = fl.f.stats();
  $('flNums').innerHTML = rows([['balls', s.n], ['solver time per step', `${f1(fl.ms)} ms`], ['touching pairs', s.pairs], ['mean speed²/2', f3(s.meanKE)], ['fastest ball', `${f1(s.fast)} m/s`], ['room', '12 × 5 m']]);
}
function drawFlood() {
  const cv = $('flCanvas'), c = fit(cv); if (!c) return;
  const { g, w, h } = c, V = fl.V = view(w, h, 0, FW, 0, FH, 6), f = fl.f;
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#0a0d12'; g.fillRect(V.X(0), V.Y(FH), V.s * FW, V.s * FH);
  g.fillStyle = '#35404e'; for (const p of PEGS) { g.beginPath(); g.arc(V.X(p[0]), V.Y(p[1]), p[2] * V.s, 0, 7); g.fill(); }
  g.strokeStyle = '#35404e'; g.lineWidth = 4; for (const s of RAMPS) { g.beginPath(); g.moveTo(V.X(s[0]), V.Y(s[1])); g.lineTo(V.X(s[2]), V.Y(s[3])); g.stroke(); }
  const buckets = SPEED_COL.map(() => []);
  for (let i = 0; i < f.n; i++) buckets[Math.min(5, Math.floor(Math.hypot(f.vx[i], f.vy[i]) * 1.2))].push(i);
  buckets.forEach((idx, k) => {
    g.fillStyle = SPEED_COL[k]; g.beginPath();
    for (const i of idx) { const r = f.r[i] * V.s, x = V.X(f.x[i]), y = V.Y(f.y[i]); g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); }
    g.fill();
  });
  if (f.paddle.on) { g.strokeStyle = '#fff'; g.beginPath(); g.arc(V.X(f.paddle.x), V.Y(f.paddle.y), f.paddle.r * V.s, 0, 7); g.stroke(); }
}
// saver autopilot: tilt, paddle sweeps and re-pours, with variety per seed
function autopilot(dt) {
  const a = fl.auto, f = fl.f; a.t += dt;
  const T = a.t * (1 - 0.5 * a.calm);
  f.gAngle = a.tilt * Math.sin(T * a.freq + a.phase);
  const P = f.paddle; P.on = a.sweep > 0;
  if (P.on) { const nx = FW / 2 + (FW * 0.42) * Math.sin(T * a.sweep + a.phase), ny = 1.6 + 1.2 * Math.sin(T * a.sweep * 1.7); P.vx = (nx - P.x) / dt * 0.5; P.vy = (ny - P.y) / dt * 0.5; P.x = nx; P.y = ny; }
  if (a.t > a.cycle) { a.t = 0; f.clear(); f.emitX = 2 + Math.random() * 8; f.target = 3000; f.rate = 400 + Math.random() * 400; }
}

// ── Figure 5: the room as text ──────────────────────────────────────────────
const ex = { fmt: 0, last: 0 };
function exportLab() {
  seg($('exFmt'), ['MJCF (MuJoCo)', 'URDF'], 0, i => { ex.fmt = i; refresh(); });
  const refresh = () => {
    const items = rm.room.items, txt = ex.fmt ? toUrdf(items) : toMjcf(items), s = summary(items);
    $('exText').textContent = txt;
    $('exNums').innerHTML = rows([['bodies written', s.bodies], ['movable', s.movable], ['collider pieces', s.colliders], ['movable mass', `${s.mass.toFixed(1)} kg`], ['lines', txt.split('\n').length]]);
  };
  $('exNow').onclick = refresh;
  $('exCopy').onclick = () => { navigator.clipboard?.writeText($('exText').textContent).then(() => { $('exCopy').textContent = 'Copied'; setTimeout(() => $('exCopy').textContent = 'Copy', 1200); }).catch(() => {}); };
  refresh();
  ex.refresh = refresh;
}

// ── the loop ────────────────────────────────────────────────────────────────
let last = 0, frameNo = 0, saverOn = false;
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; frameNo++;
  if (!saverOn) {
    if (onScreen($('room'))) { roomStep(dt); drawRoom(); if (frameNo % 6 === 0) readout(); }
    if (onScreen($('cup'))) { cupStep(dt); drawCup(); if (frameNo % 10 === 0) cpRead(); }
    if (onScreen($('push'))) { pushStepAll(dt); drawPush(); if (frameNo % 10 === 0) psRead(); }
    if (onScreen($('flood'))) { floodStep(dt); drawFlood(); if (frameNo % 10 === 0) floodRead(); }
    else if (fl.auto) fl.auto = null;
    if (onScreen($('exp')) && frameNo % 45 === 0) ex.refresh();
  } else { floodStep(dt); drawFlood(); }
  raf = requestAnimationFrame(loop);
}
let raf = 0;

// ── saver hook: Figure 4 alone, on autopilot ────────────────────────────────
window.snSaver = {
  enter(opts = {}) {
    document.documentElement.classList.add('pr-saver');
    saverOn = true;
    const seed = Math.abs(Math.floor(opts.seed ?? Math.random() * 1e6)), calm = Math.max(0, Math.min(1, opts.calm ?? 0.5));
    const r = k => { const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
    fl.saved = { n: $('flN').value, g: $('flG').value };
    fl.f = new Flood(seed + 1); fl.paused = false;
    fl.f.emitX = 2.5 + 7 * r(1); fl.f.target = 3000; fl.f.rate = 450 + 350 * r(2); fl.f.bounce = 0.15 + 0.4 * r(3); fl.f.mu = 0.2 + 0.3 * r(4);
    fl.auto = { t: 0, calm, tilt: (0.25 + 0.5 * r(5)) * (1 - 0.4 * calm), freq: 0.25 + 0.35 * r(6), phase: r(7) * 6.28, sweep: r(8) > 0.35 ? 0.5 + 0.8 * r(9) : 0, cycle: 26 + 14 * r(10) };
    return { canvas: $('flCanvas'), warmupMs: 1500 };
  },
  exit() {
    document.documentElement.classList.remove('pr-saver');
    saverOn = false; fl.auto = null;
    fl.f = new Flood(7); fl.f.paddle.on = false;
    fl.f.gAngle = 0; fl.f.bounce = +$('flB').value; fl.f.mu = +$('flM').value;
    $('flN').value = fl.saved?.n ?? 3000; $('flG').value = 0; $('flGv').textContent = '0'; $('flNv').textContent = $('flN').value;
  },
};

header();
stagesBox();
roomLab();
cupLab();
pushLab();
floodLab();
exportLab();
raf = requestAnimationFrame(loop);
