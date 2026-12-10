// ============================================================================
//  BERKELEY HUMANOID LITE PLAYGROUND  ·  main.js — variant, drive, knobs, data, loop
// ----------------------------------------------------------------------------
//  robot.js runs the sim (MuJoCo WASM + the upstream policy in JS), drive.js
//  holds the logic that needs no DOM, the MuJoCo Lab renderer draws, and this
//  file binds the controls. The panel and dock code follows legged-rl.
//
//  TIME
//    S.run(dt, speed) runs whole control periods (25 or 50 Hz) from the frame
//    time times the speed (1, 1/2, 1/4). Pause stops it, Step runs one period.
//    The loop does nothing while the tab is hidden.
//
//  COMMAND
//    The sliders hold the cruise command in the training range of the variant.
//    A held key or the pad replaces it on its axis (drive.js mixCmd).
//
//  GRAB
//    The renderer's mouse spring pulls the body under the pointer. This page
//    only writes the camera, the groups and the overlay flags.
//
//  MEMORY
//    One variant at a time: setVariant builds the new sim, hands it to the
//    renderer (R.setSim), then disposes the old one. pagehide frees the sim
//    and the renderer. The screensaver (saver.js) frees both while it runs.
//
//  GREP MAP
//    async function ensureMj ....... load MuJoCo WASM once
//    async function setVariant ..... swap the humanoid / biped
//    function applyKnobs ........... mode, torque, latency, noise, payload, friction
//    function readCmd .............. sliders + keys + pad -> S.setCmd
//    function setCam ............... camera presets, follow
//    function drawVel / drawTorque . the velocity plot, the torque bars
//    function drawObs .............. observation and action bars
//    function frame ................ the loop
//    window.__bhl .................. { S, R, selfTest() } for tests
// ============================================================================
import * as THREE from 'three';
import { loadMuJoCo } from '../mujoco-lab/core/engine.js';
import { createMjRenderer } from '../mujoco-lab/render/renderer.js';
import { loadBHL, VARIANTS } from './robot.js';
import { mixCmd, obsLayout, obsBars, ACTION_SCALE, torqueRows, shortJoint, pushVec, yawOf, latencyMs, limitLabel, Ring, Odometer } from './drive.js';

const $ = id => document.getElementById(id);
const PHONE_Q = matchMedia('(max-width:768px), (max-height:500px) and (pointer:coarse)');
const COARSE = matchMedia('(pointer:coarse)').matches;
const ORDER = ['humanoid', 'biped'];
const INFO = {
  humanoid: { title: 'Humanoid', kind: '22 joints · policy 25 Hz', lede: 'Both arms (5 joints each) and both legs (6 each). The policy balances the legs and holds the arms near their default pose.' },
  biped: { title: 'Biped', kind: '12 leg joints · policy 50 Hz', lede: 'The legs alone, with a policy that runs twice as often. A smaller command range: it was trained to walk slower.' },
};
const MODE_NOTE = {
  policy: 'The trained network sets the joint targets every policy step.',
  hold: 'Every joint is pulled to its stand angle by the PD law. There is no balance, so it stands only until it tips.',
  limp: 'No torque at all. The robot collapses under its own weight.',
};

const G = {
  mj: null, R: null, S: null, key: null, visual: null, loading: false, saver: false,
  paused: false, speed: 1, follow: true, coll: false, camView: 'chase', strafe: false,
  cruise: [0, 0, 0], pad: null, keys: new Set(),
  knobs: { mode: 'policy', torque: 1, latency: 0, noise: false, payload: 0, friction: 1 },
  vel: new Ring(300, 6), odo: new Odometer(), flags: {},
};

// ── loading ─────────────────────────────────────────────────────────────────
const bar = $('loadBar'), msg = $('loadMsg');
const setLoad = (text, f) => { $('loading').classList.remove('gone'); $('loading').classList.remove('err'); msg.textContent = text; bar.style.width = `${Math.round(f * 100)}%`; };
const doneLoad = () => $('loading').classList.add('gone');
async function get(p, kind) {
  const r = await fetch(new URL(p, import.meta.url));
  if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
  return kind === 'text' ? r.text() : kind === 'json' ? r.json() : new Uint8Array(await r.arrayBuffer());
}
async function ensureMj() {
  if (G.mj) return G.mj;
  if (typeof WebAssembly !== 'object') { $('nowasm').hidden = false; throw new Error('no wasm'); }
  G.mj = await loadMuJoCo();
  return G.mj;
}

function makeRenderer(S) {
  const o = { THREE, phone: PHONE_Q.matches, theme: 'night', flags: { perturb: true, tendons: false } };
  // node tests: a stand-in renderer class, or null for no WebGL at all
  if (typeof window.__bhlRenderer === 'function') o.renderer = new window.__bhlRenderer({ canvas: $('view') });
  else if (window.__bhlRenderer === null) o.renderer = null;
  return createMjRenderer($('view'), S, o);
}

async function setVariant(key) {
  if (G.loading || !VARIANTS[key] || (G.S && G.key === key)) return;
  G.loading = true;
  try {
    setLoad(`${INFO[key].title}: robot and policy`, 0.3);
    const mj = await ensureMj();
    setLoad(`${INFO[key].title}: robot and policy`, 0.6);
    const S = await loadBHL(mj, key, get, G.visual ? { visual: G.visual } : {});
    G.visual = S.visual;
    const old = G.S;
    if (!G.R) {
      try { G.R = makeRenderer(S); } catch (e) { $('nogl').hidden = false; S.dispose(); throw e; }
    } else G.R.setSim(S);
    if (old) old.dispose();
    G.S = S; G.key = key; G.lastKey = key;
    applyKnobs(); setRanges(); fillInfo(); setView(G.camView, true); applyGroups();
    G.vel.clear(); G.odo.reset(); G.fallT = 0;
    try { history.replaceState(null, '', `#${key}`); } catch (e) { /* framed */ }
    doneLoad();
    resize();
  } catch (e) {
    console.error(e);
    $('loading').classList.add('err'); setLoad(`Could not load: ${e.message}`, 0);
  } finally { G.loading = false; }
}

// ── knobs ───────────────────────────────────────────────────────────────────
function applyKnobs() {
  const S = G.S, k = G.knobs; if (!S) return;
  S.mode = k.mode; S.torqueScale = k.torque; S.latency = k.latency; S.noise = k.noise;
  S.setPayload(k.payload); S.setFriction(k.friction);
}
function showKnobs() {
  const k = G.knobs, S = G.S;
  $('kTqV').textContent = S ? limitLabel(S, k.torque) : `×${k.torque.toFixed(2)}`;
  $('kLatV').textContent = `${k.latency} · ${S ? latencyMs(k.latency, S.policyCfg.policy_dt) : 0} ms`;
  $('kPayV').textContent = `+${k.payload.toFixed(2)} kg`;
  $('kFricV').textContent = `μ ×${k.friction.toFixed(2)}`;
  $('tNoise').classList.toggle('on', k.noise);
  document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === k.mode));
  $('modeNote').textContent = MODE_NOTE[k.mode];
}
const KN = [['kTq', 'torque'], ['kLat', 'latency'], ['kPay', 'payload'], ['kFric', 'friction']];
for (const [id, name] of KN) $(id).addEventListener('input', e => { G.knobs[name] = +e.target.value; applyKnobs(); showKnobs(); });
$('tNoise').addEventListener('click', () => { G.knobs.noise = !G.knobs.noise; applyKnobs(); showKnobs(); });
$('modes').addEventListener('click', e => { const b = e.target.closest && e.target.closest('button'); if (b && b.dataset.mode) setMode(b.dataset.mode); });
function setMode(m) { G.knobs.mode = m; applyKnobs(); showKnobs(); }

// ── panel text ──────────────────────────────────────────────────────────────
function buildPicker() {
  const box = $('variants');
  box.innerHTML = ORDER.map(k => `<button class="mv" type="button" data-key="${k}"><b>${INFO[k].title}</b><span>${INFO[k].kind}</span></button>`).join('') + '<div id="engInfo"><p class="lede" id="engLede"></p></div>';
  box.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.mv'); if (b) { setVariant(b.dataset.key); if (PHONE_Q.matches) setOpen(false); } });
}
function fillInfo() {
  $('engLede').textContent = INFO[G.key].lede;
  document.querySelectorAll('#variants .mv').forEach(b => b.classList.toggle('on', b.dataset.key === G.key));
  const S = G.S, c = S.policyCfg, lim = [...new Set(c.effort_limits)].sort((a, b) => b - a).join(' and ');
  $('knobNote').textContent = `Upstream: effort limit ${lim} N m, PD to q* at ${Math.round(1 / c.physics_dt)} Hz physics, ${c.num_observations} observation numbers. Model mass ${S.mass().toFixed(1)} kg.`;
  $('obsN').textContent = `${c.num_observations} numbers`;
  $('tqN').textContent = `${S.N} joints · red = clipped`;
  showKnobs();
}
function setRanges() {
  const r = VARIANTS[G.key].range;
  for (const [id, ax] of [['cvx', 'vx'], ['cvy', 'vy'], ['cwz', 'wz']]) { $(id).min = r[ax][0]; $(id).max = r[ax][1]; }
  $('rangeNote').textContent = `Training range of this variant: vₓ ${r.vx[0]} to ${r.vx[1]} m/s, vᵧ ±${r.vy[1]} m/s, ωᵣ ±${r.wz[1]} rad/s. Keys: W S speed, A D turn, Q E sidestep, space stop, R reset, P pause, . step.`;
  setCruise(G.cruise);
}

// ── command ─────────────────────────────────────────────────────────────────
const sl = { vx: $('cvx'), vy: $('cvy'), wz: $('cwz') };
const clampTo = (v, [a, b]) => Math.min(b, Math.max(a, v));
function showCruise() { $('cvxV').textContent = G.cruise[0].toFixed(2); $('cvyV').textContent = G.cruise[1].toFixed(2); $('cwzV').textContent = G.cruise[2].toFixed(2); }
function setCruise(c) {
  const r = G.key ? VARIANTS[G.key].range : { vx: [-1, 1], vy: [-0.5, 0.5], wz: [-1.5, 1.5] };
  G.cruise = [clampTo(c[0], r.vx), clampTo(c[1], r.vy), clampTo(c[2], r.wz)];
  sl.vx.value = G.cruise[0]; sl.vy.value = G.cruise[1]; sl.wz.value = G.cruise[2]; showCruise();
}
for (const k in sl) sl[k].addEventListener('input', () => { G.cruise = [+sl.vx.value, +sl.vy.value, +sl.wz.value]; showCruise(); });
function readCmd() {
  if (!G.S) return;
  const c = mixCmd({ cruise: G.cruise, keys: G.keys, pad: G.pad, strafe: G.strafe, range: VARIANTS[G.key].range });
  G.S.setCmd(c[0], c[1], c[2]);
}
$('tStrafe').addEventListener('click', () => { G.strafe = !G.strafe; $('tStrafe').classList.toggle('on', G.strafe); $('padL').textContent = G.strafe ? 'sidestep' : 'turn'; });

// joystick pad: up = forward, sideways = turn (or sidestep)
const pad = $('pad'), knob = $('knob');
let padId = null;
function padMove(e) {
  const r = pad.getBoundingClientRect(), R = r.width / 2;
  let x = (e.clientX - r.left - R) / R, y = -(e.clientY - r.top - R) / R;
  const L = Math.hypot(x, y); if (L > 1) { x /= L; y /= L; }
  G.pad = [x, y];
  knob.style.transform = `translate(${x * R * 0.62}px, ${-y * R * 0.62}px)`;
}
pad.addEventListener('pointerdown', e => { padId = e.pointerId; pad.classList.add('drag'); try { pad.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } padMove(e); hideHint(); e.preventDefault(); });
pad.addEventListener('pointermove', e => { if (e.pointerId === padId) padMove(e); });
const padEnd = e => { if (e.pointerId !== padId) return; padId = null; G.pad = null; pad.classList.remove('drag'); knob.style.transform = ''; };
pad.addEventListener('pointerup', padEnd); pad.addEventListener('pointercancel', padEnd);

const DRIVE = new Set(['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);
addEventListener('keydown', e => {
  if (G.saver || (e.target && e.target.closest && e.target.closest('input,select,textarea'))) return;
  const k = e.key.toLowerCase();
  if (DRIVE.has(k)) { G.keys.add(k); hideHint(); e.preventDefault(); }
  else if (k === ' ') { setCruise([0, 0, 0]); e.preventDefault(); }
  else if (k === 'r') resetSim();
  else if (k === 'p') setPaused(!G.paused);
  else if (k === '.') stepOnce();
});
addEventListener('keyup', e => G.keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => G.keys.clear());

// ── push, time ──────────────────────────────────────────────────────────────
function push(dir) {
  const S = G.S; if (!S) return;
  const v = pushVec(dir, yawOf([S.d.qpos[3], S.d.qpos[4], S.d.qpos[5], S.d.qpos[6]]), 0.5);
  S.push(v[0], v[1]);
}
$('pushes').addEventListener('click', e => { const b = e.target.closest && e.target.closest('button'); if (b && b.dataset.push) push(b.dataset.push); });
function setPaused(p) {
  G.paused = p;
  $('bPause').classList.toggle('on', p); $('bPause').textContent = p ? '▶ Play' : '❚❚ Pause';
  $('dockPlay').innerHTML = p ? '<i>▶</i><span>Play</span>' : '<i>❚❚</i><span>Pause</span>';
  $('dockPlay').setAttribute('aria-label', p ? 'Play' : 'Pause');
}
function setSpeed(s) { G.speed = s; document.querySelectorAll('#speeds button').forEach(b => b.classList.toggle('on', +b.dataset.speed === s)); }
$('speeds').addEventListener('click', e => { const b = e.target.closest && e.target.closest('button'); if (b && b.dataset.speed) setSpeed(+b.dataset.speed); });
$('bPause').addEventListener('click', () => setPaused(!G.paused));
$('dockPlay').addEventListener('click', () => setPaused(!G.paused));
$('bStep').addEventListener('click', () => stepOnce());
$('bReset').addEventListener('click', () => resetSim());
$('fallReset').addEventListener('click', () => resetSim());
function resetSim() { if (!G.S) return; G.S.resetRobot(); G.vel.clear(); G.odo.reset(); sample(); }
function stepOnce() { if (!G.S) return; setPaused(true); readCmd(); G.S.control(); sample(); }

// ── camera and overlays ─────────────────────────────────────────────────────
// azimuth: the camera looks along (cos az, sin az); the robot faces +x
const VIEWS = { chase: [25, -14, 3.0], side: [90, -8, 3.0], front: [185, -8, 3.0], top: [0, -80, 4.2] };
function setView(v, instant = false) {
  G.camView = v; document.querySelectorAll('#views button').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  if (!G.R || !G.S) return;
  const [az, el, d] = VIEWS[v], base = G.S.bodyNames.indexOf('base'), b = G.S.basePos();
  G.R.setCamera({ mode: G.follow ? 'track' : 'free', body: base, azimuth: az, elevation: el, distance: d * (aspectK()), lookat: [b[0], b[1], 0.5] });
}
const aspectK = () => { const c = $('view'); const a = c.clientWidth && c.clientHeight ? c.clientWidth / c.clientHeight : 1.6; return a < 1 ? 1 + 0.55 * (1 - a) : 1; };
$('views').addEventListener('click', e => { const b = e.target.closest && e.target.closest('button'); if (b && b.dataset.view) setView(b.dataset.view); });
const tog = (id, on) => $(id).classList.toggle('on', on);
$('tFollow').addEventListener('click', () => { G.follow = !G.follow; tog('tFollow', G.follow); if (G.R) G.R.setCamera({ mode: G.follow ? 'track' : 'free', body: G.S.bodyNames.indexOf('base') }); });
function applyGroups() { if (!G.R) return; G.R.setGroups([1, 1, 1, G.coll ? 1 : 0, 0, 0]); G.R.setFlags({ transparent: G.coll }); }
$('tColl').addEventListener('click', () => { G.coll = !G.coll; tog('tColl', G.coll); applyGroups(); });
$('flags').addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('button[data-flag]'); if (!b) return;
  const f = b.dataset.flag; G.flags[f] = !G.flags[f]; b.classList.toggle('on', G.flags[f]);
  if (G.R) G.R.setFlags({ [f]: G.flags[f] });
});

// ── panels: left controls, right data; on a phone one sheet ─────────────────
const panel = $('panel'), tabs = [...document.querySelectorAll('#dock .tab')], anaSec = $('anaSec'), anaPanel = $('anaPanel');
let grp = 'drive', anaOpen = !PHONE_Q.matches, mathDone = false;
function placeAnalysis() {
  if (PHONE_Q.matches) { if (anaSec.parentNode !== panel) panel.appendChild(anaSec); }
  else if (anaSec.parentNode !== anaPanel) anaPanel.appendChild(anaSec);
  setAna(anaOpen);
}
function setAna(open) {
  anaOpen = open;
  const desk = !PHONE_Q.matches;
  anaPanel.classList.toggle('open', open && desk);
  $('anaOpen').hidden = !desk || open;
  document.body.classList.toggle('ana-open', open && desk);
  resizeSoon();
}
$('anaClose').addEventListener('click', () => setAna(false));
$('anaOpen').addEventListener('click', () => setAna(true));
function setOpen(open, g = grp) {
  grp = g;
  panel.classList.toggle('open', open);
  if (!open) panel.classList.remove('full');
  document.body.classList.toggle('panel-closed', !open);
  document.body.classList.toggle('sheet-open', open && PHONE_Q.matches);
  panel.querySelectorAll('.grp').forEach(el => el.classList.toggle('on', el.dataset.grp === grp));
  for (const t of tabs) { const on = open && t.dataset.grp === grp; t.classList.toggle('on', on); t.setAttribute('aria-expanded', String(on)); }
  if (open && PHONE_Q.matches) panel.scrollTop = 0;
  if (open && (grp === 'learn' || !PHONE_Q.matches)) typesetLearn();
  sheetVar();
}
// the canvas shrinks above the bottom sheet: --sheet-h is the sheet's height
function sheetVar() {
  const st = document.documentElement.style, open = panel.classList.contains('open') && PHONE_Q.matches;
  const h = open && panel.getBoundingClientRect ? Math.round(panel.getBoundingClientRect().height) : 0;
  if (st.setProperty) st.setProperty('--sheet-h', `${h}px`);
  resizeSoon();
}
for (const t of tabs) t.addEventListener('click', () => setOpen(!(panel.classList.contains('open') && grp === t.dataset.grp), t.dataset.grp));
$('gear').addEventListener('click', () => setOpen(true));
$('panelClose').addEventListener('click', () => setOpen(false));
const grip = $('sheetGrip');
let gripY = null;
grip.addEventListener('pointerdown', e => { gripY = e.clientY; try { grip.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } });
grip.addEventListener('pointerup', e => {
  if (gripY === null) return;
  const dy = e.clientY - gripY; gripY = null;
  if (Math.abs(dy) < 8) panel.classList.toggle('full');
  else if (dy < -40) panel.classList.add('full');
  else if (dy > 40) { if (panel.classList.contains('full')) panel.classList.remove('full'); else setOpen(false); }
  setTimeout(sheetVar, 340);
});
grip.addEventListener('pointercancel', () => { gripY = null; });
function typesetLearn() {
  if (mathDone) return; mathDone = true;
  import('../../lib/sci-math.js').then(m => m.typesetAll($('learn'))).catch(() => { /* raw TeX stays */ });
}
let hintGone = false;
function hideHint() { if (!hintGone) { hintGone = true; $('hint').classList.add('gone'); } }
if (COARSE) $('hint').textContent = 'drive with the pad · drag the robot to pull it · drag elsewhere to orbit';
setTimeout(hideHint, 10000);

// the renderer needs its size when the sheet or the data column moves
let rzT = 0;
function resize() { if (G.R) G.R.resize(); }
function resizeSoon() { clearTimeout(rzT); rzT = setTimeout(resize, 320); }
addEventListener('resize', resizeSoon);
if (typeof ResizeObserver === 'function') new ResizeObserver(() => resize()).observe($('view'));

// ── data plots ──────────────────────────────────────────────────────────────
function ctx2d(cv, h) {
  if (h) cv.style.height = `${h}px`;
  const w = cv.clientWidth, hh = cv.clientHeight, p = Math.min(2, devicePixelRatio || 1);
  if (!w || !hh) return null;
  if (cv.width !== Math.round(w * p) || cv.height !== Math.round(hh * p)) { cv.width = Math.round(w * p); cv.height = Math.round(hh * p); }
  const g = cv.getContext('2d'); g.setTransform(p, 0, 0, p, 0, 0); g.clearRect(0, 0, w, hh);
  return { g, w, h: hh };
}
const AX = ['#62c4ff', '#ff9a62', '#86dc7c'];
function drawVel() {
  const c = ctx2d($('velPlot')); if (!c) return;
  const { g, w, h } = c, H = G.vel, r = VARIANTS[G.key].range, rg = [r.vx, r.vy, r.wz], n = H.n;
  g.strokeStyle = 'rgba(217,179,106,0.14)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, h / 2 + 0.5); g.lineTo(w, h / 2 + 0.5); g.stroke();
  const X = i => 4 + (i / (n - 1)) * (w - 8), Y = (v, ax) => h / 2 - Math.max(-1.2, Math.min(1.2, v / Math.max(Math.abs(rg[ax][0]), rg[ax][1]))) * (h / 2 - 5);
  for (let ax = 0; ax < 3; ax++) for (const [col, dash, w1] of [[ax, [4, 3], 0], [ax + 3, [], 1]]) {
    g.strokeStyle = AX[ax]; g.lineWidth = w1 ? 1.6 : 1.1; g.globalAlpha = w1 ? 1 : 0.75; g.setLineDash(dash); g.beginPath();
    for (let i = 0; i < H.len; i++) { const x = X(n - H.len + i), y = Y(H.at(i, col), ax); i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }
  g.setLineDash([]); g.globalAlpha = 1;
}
function drawTorque() {
  const S = G.S, rows = torqueRows(S), rh = 11, c = ctx2d($('tqPlot'), rows.length * rh + 6); if (!c) return;
  const { g, w } = c, x0 = 74, x1 = w - 46, mid = (x0 + x1) / 2, half = (x1 - x0) / 2;
  g.font = '9px Inter, system-ui, sans-serif'; g.textBaseline = 'middle';
  rows.forEach((r, i) => {
    const y = 3 + i * rh + rh / 2;
    g.fillStyle = 'rgba(220,221,230,0.7)'; g.textAlign = 'left'; g.fillText(shortJoint(r.name), 4, y);
    g.fillStyle = 'rgba(217,179,106,0.10)'; g.fillRect(x0, y - 3.5, x1 - x0, 7);
    g.fillStyle = r.clipped ? '#ff6a7a' : '#ffe0aa';
    const bw = r.frac * half; g.fillRect(bw >= 0 ? mid : mid + bw, y - 3.5, Math.max(1, Math.abs(bw)), 7);
    g.fillStyle = 'rgba(220,221,230,0.55)'; g.textAlign = 'right'; g.fillText(`${r.tau.toFixed(1)}/${r.lim.toFixed(1)}`, w - 3, y);
  });
  g.strokeStyle = 'rgba(217,179,106,0.35)'; g.beginPath(); g.moveTo(mid + 0.5, 2); g.lineTo(mid + 0.5, rows.length * rh + 4); g.stroke();
}
function barPlot(cv, bars, groups, labels, h) {
  const c = ctx2d(cv, h); if (!c) return;
  const { g, w, h: hh } = c, n = bars.length, bw = (w - 8) / n, mid = 14 + (hh - 18) / 2;
  g.strokeStyle = 'rgba(217,179,106,0.18)'; g.lineWidth = 1; g.beginPath(); g.moveTo(4, mid + 0.5); g.lineTo(w - 4, mid + 0.5); g.stroke();
  let last = -1;
  bars.forEach((b, i) => {
    const col = groups[b.g].color, bh = b.v * ((hh - 18) / 2 - 2);
    g.fillStyle = col; g.globalAlpha = 0.9; g.fillRect(4 + i * bw + 0.5, bh > 0 ? mid - bh : mid, Math.max(1, bw - 1.2), Math.max(1, Math.abs(bh)));
    g.globalAlpha = 1;
    if (labels && b.g !== last) { last = b.g; g.fillStyle = col; g.font = '9px Inter, system-ui, sans-serif'; g.textAlign = 'left'; g.fillText(groups[b.g].label, 4 + i * bw, 9); }
  });
}
function drawObs() {
  const S = G.S, N = S.N, L = obsLayout(N);
  barPlot($('obsPlot'), obsBars(S.obs, N), L, true);
  // the action: one bar per joint, left joints blue, right red, arms dim
  const act = Array.from(S.action, (a, i) => ({ g: S.joints[i].includes('right') ? 1 : 0, v: Math.max(-1, Math.min(1, a / ACTION_SCALE)) }));
  barPlot($('actPlot'), act, [{ color: '#8fb0ff', label: 'left' }, { color: '#e9a0a8', label: 'right' }], false);
}
function readout() {
  const S = G.S, v = S.bodyVel(), c = S.cmd;
  $('read').innerHTML = `<span class="hi">${INFO[G.key].title}</span> <span class="lo">${S.mode} · t ${(S.policySteps * S.policyCfg.policy_dt).toFixed(1)} s${G.speed < 1 ? ` · ${G.speed}×` : ''}${G.paused ? ' · paused' : ''}</span><br>`
    + `<span class="k">cmd</span> <span class="m1">${c[0].toFixed(2)}</span> <span class="m2">${c[1].toFixed(2)}</span> <span class="m3">${c[2].toFixed(2)}</span> <span class="k">body</span> <span class="m1">${v[0].toFixed(2)}</span> <span class="m2">${v[1].toFixed(2)}</span> <span class="m3">${v[2].toFixed(2)}</span><br>`
    + `<span class="k">clipped</span> <span class="${S.satFrac > 0.05 ? 'bad' : ''}">${(S.satFrac * 100).toFixed(0)}%</span> <span class="k">walked</span> ${G.odo.d.toFixed(1)} m`;
  $('satV').textContent = `${(S.satFrac * 100).toFixed(0)}%`; $('distV').textContent = `${G.odo.d.toFixed(1)} m`; $('timeV').textContent = `${(S.policySteps * S.policyCfg.policy_dt).toFixed(1)} s`;
}
// one velocity sample: command and measured, and the distance
function sample() {
  const S = G.S, v = S.bodyVel(), b = S.basePos();
  G.vel.push(S.cmd[0], S.cmd[1], S.cmd[2], v[0], v[1], v[2]);
  G.odo.add(b[0], b[1]); G.dirty = true;
}

// ── loop ────────────────────────────────────────────────────────────────────
let raf = 0, last = performance.now(), running = true, uiT = 0, plotT = 0;
function frame(now) {
  if (!running) return;
  raf = requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now;
  if (G.saver || document.hidden) return;                      // the tab is hidden: no sim, no draw
  const S = G.S;
  if (S && !G.loading) {
    readCmd();
    if (!G.paused && S.run(dt, G.speed) > 0) sample();
    $('fallen').hidden = !S.fallen;
    if ((uiT += dt) > 0.1) { uiT = 0; readout(); }
    if (anaOpen || (PHONE_Q.matches && grp === 'data' && panel.classList.contains('open'))) {
      if ((plotT += dt) > 0.066 && G.dirty) { plotT = 0; G.dirty = false; drawVel(); drawTorque(); drawObs(); }
    }
  }
  if (G.R && G.S) G.R.render();
}
function release() {
  running = false; cancelAnimationFrame(raf);
  try { if (G.S) G.S.dispose(); } catch (e) { /* gone */ }
  G.S = null;
  try { if (G.R) G.R.dispose(); } catch (e) { /* gone */ }
  G.R = null; G.mj = null;
}
addEventListener('pagehide', release);

// the screensaver (saver.js) builds its own sim and renderer: free ours while it runs
addEventListener('sn-saver-enter', () => {
  G.saver = true; G.keys.clear(); G.pad = null;
  const S = G.S; G.S = null; G.key = null;
  if (G.R) { try { G.R.setSim(null); } catch (e) { /* kept */ } }
  if (S) S.dispose();
});
addEventListener('sn-saver-exit', () => { G.saver = false; last = performance.now(); setVariant(G.lastKey || 'humanoid'); });

// ── test handle ─────────────────────────────────────────────────────────────
// selfTest: a short run of the real path (command -> policy -> physics)
function selfTest() {
  const S = G.S; if (!S) return { ok: false, why: 'no sim' };
  const p0 = S.basePos(); S.setCmd(0.5, 0, 0);
  for (let i = 0; i < Math.round(3 / S.policyCfg.policy_dt); i++) S.control();
  const p1 = S.basePos();
  return { ok: !S.fallen && Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 0.1 && S.obs.every(Number.isFinite), moved: Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) };
}
window.__bhl = { get S() { return G.S; }, get R() { return G.R; }, G, selfTest, setVariant, setMode, setView, push, resetSim, stepOnce, frame };

// ── boot ────────────────────────────────────────────────────────────────────
buildPicker();
placeAnalysis();
setOpen(!PHONE_Q.matches);
PHONE_Q.addEventListener('change', e => { placeAnalysis(); setOpen(!e.matches); });
setCruise(G.cruise); setSpeed(1); setPaused(false); showKnobs(); setView('chase');
const start = (location.hash || '').slice(1);
G.lastKey = VARIANTS[start] ? start : 'humanoid';
setVariant(G.lastKey);
requestAnimationFrame(frame);
