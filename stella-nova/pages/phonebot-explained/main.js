// ============================================================================
//  HOW PHONEBOT WORKS  ·  main.js — the figures (ES module)
// ----------------------------------------------------------------------------
//  Every figure is this site's own SVG. Numbers come from data.js, maths from
//  logic.js. Pointer events only; no hover-only controls.
//  grep -n targets
//    helpers ........ "const $ ="  "function el"
//    body figure .... "function bodyFig"
//    data path ...... "function flowFig"
//    command ........ "function cmdFig"
//    servo .......... "function servoFig"
//    mirror ......... "function mirrorFig"
//    tables, bars ... "function bars"  "function tables"
//    screensaver .... import './saver.js'  (the hook lives there)
// ============================================================================
import { JOINTS, SERVO, TRAIN, RESULTS, PHONES, COMPARE, UNOFFICIAL, SOURCES } from './data.js';
import './saver.js';                // the screensaver hook (window.snSaver): canvas versions of these figures
import { rng, torqueLimit, servoTorque, scaledServo, curve, mirror, sampleCommand, isStand, cpuBars } from './logic.js';

const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, parent, text) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}
const html = (tag, attrs = {}, parent, text) => {
  const e = document.createElement(tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
};
const f = (x, d = 2) => (+x).toFixed(d);

// ── body: 13 joints ────────────────────────────────────────────────────────
function bodyFig() {
  const svg = $('bodySvg'), read = $('bodyRead');
  // own indicative layout (front view). x,y in the 420 x 470 box.
  const pos = {
    J13: [210, 128],
    J1: [172, 238], J2: [172, 262], J3: [172, 286], J4: [172, 352], J5: [172, 418], J6: [172, 440],
    J7: [248, 238], J8: [248, 262], J9: [248, 286], J10: [248, 352], J11: [248, 418], J12: [248, 440],
  };
  el('rect', { x: 150, y: 14, width: 120, height: 92, rx: 12, class: 'body' }, svg);
  el('text', { x: 210, y: 62, 'text-anchor': 'middle', class: 'lab' }, svg, 'smartphone');
  el('text', { x: 210, y: 80, 'text-anchor': 'middle', class: 'tick' }, svg, 'camera, IMU, compute');
  el('rect', { x: 150, y: 140, width: 120, height: 82, rx: 8, class: 'body' }, svg);
  el('text', { x: 210, y: 178, 'text-anchor': 'middle', class: 'tick' }, svg, 'trunk: small computer,');
  el('text', { x: 210, y: 194, 'text-anchor': 'middle', class: 'tick' }, svg, 'battery');
  for (const x of [172, 248]) {
    el('rect', { x: x - 9, y: 226, width: 18, height: 70, rx: 6, class: 'body' }, svg);
    el('rect', { x: x - 8, y: 296, width: 16, height: 62, rx: 6, class: 'body' }, svg);
    el('rect', { x: x - 8, y: 358, width: 16, height: 62, rx: 6, class: 'body' }, svg);
    el('rect', { x: x - 26, y: 446, width: 52, height: 12, rx: 5, class: 'body' }, svg);
  }
  el('text', { x: 60, y: 300, 'text-anchor': 'middle', class: 'tick' }, svg, 'robot right');
  el('text', { x: 360, y: 300, 'text-anchor': 'middle', class: 'tick' }, svg, 'robot left');
  const dots = {};
  const show = (j) => {
    for (const k in dots) dots[k].classList.toggle('sel', k === j.id);
    read.innerHTML = '';
    const b = document.createElement('b'); b.textContent = j.id + ' ' + j.name;
    read.append(b, ' · range ' + j.range[0] + ' to ' + j.range[1] + ' degrees · DYNAMIXEL XL430-W250 servo' +
      (j.range[0] !== -90 || j.range[1] !== 90 ? ' · an extended hip-pitch range' : ''));
  };
  for (const j of JOINTS) {
    const [x, y] = pos[j.id];
    const c = el('circle', { cx: x, cy: y, r: 10, class: 'joint' + (j.leg === 'T' ? ' t' : ''), tabindex: 0, role: 'button', 'aria-label': j.id + ' ' + j.name }, svg);
    dots[j.id] = c;
    el('text', { x: x + (x < 210 ? -16 : 16), y: y + 4, 'text-anchor': x < 210 ? 'end' : 'start', class: 'tick' }, svg, j.id);
    c.addEventListener('pointerenter', () => show(j));
    c.addEventListener('pointerdown', () => show(j));
    c.addEventListener('focus', () => show(j));
  }
}

// ── data path, one control tick ────────────────────────────────────────────
function flowFig() {
  const svg = $('flowSvg'), read = $('flowRead'), box = $('flowSteps');
  const nodes = [['Phone', 'IMU, camera, policy', 20], ['Wi-Fi (UDP)', 'targets, joint state', 190], ['Small computer', 'on the robot', 360], ['13 servos', 'XL430, on one bus', 520]];
  const g = [];
  nodes.forEach(([t, s, x], i) => {
    const w = i === 1 ? 140 : 110;
    const r = el('rect', { x, y: 40, width: w, height: 70, rx: 10, class: 'node' }, svg);
    el('text', { x: x + w / 2, y: 70, 'text-anchor': 'middle', class: 'lab' }, svg, t);
    el('text', { x: x + w / 2, y: 90, 'text-anchor': 'middle', class: 'tick' }, svg, s);
    g.push(r);
  });
  const steps = [
    ['The phone reads its own IMU', 'The phone is fixed to the trunk, so its IMU is the body sensor. With the joint state and the user command it builds the 52 numbers the actor needs.', [0]],
    ['The policy runs on the phone', 'A converted copy of the trained actor runs on the phone CPU or GPU at the control rate of ' + TRAIN.policyHz + ' times a second and outputs 13 joint-target adjustments.', [0]],
    ['Targets cross Wi-Fi', 'The app sends joint-position targets over Wi-Fi to the robot. The phone has no wire to the robot.', [0, 1, 2]],
    ['The small computer drives the servos', 'The small computer forwards the targets to the 13 servos over a USB-to-serial interface and one bus.', [2, 3]],
    ['State comes back', 'Joint positions, speeds and torques, and gamepad input, travel back through the small computer to the phone for the next cycle.', [3, 2, 1, 0]],
  ];
  steps.forEach(([title, body, on], i) => {
    const b = html('button', { type: 'button', class: 'step' }, box, (i + 1) + '. ' + title);
    b.addEventListener('click', () => {
      [...box.children].forEach((c, k) => c.setAttribute('aria-pressed', k === i ? 'true' : 'false'));
      g.forEach((r, k) => r.classList.toggle('on', on.includes(k)));
      read.textContent = body;
    });
  });
  box.firstChild.click();
}

// ── a velocity command ────────────────────────────────────────────────────
function cmdFig() {
  const svg = $('cmdSvg'), read = $('cmdRead'), rand = rng(7);
  const X0 = 40, Y0 = 20, W = 220, H = 180;
  el('rect', { x: X0, y: Y0, width: W, height: H, fill: '#0d1320', stroke: '#44526b' }, svg);
  el('line', { x1: X0 + W / 2, y1: Y0, x2: X0 + W / 2, y2: Y0 + H, class: 'ax' }, svg);
  el('line', { x1: X0, y1: Y0 + H / 2, x2: X0 + W, y2: Y0 + H / 2, class: 'ax' }, svg);
  el('text', { x: X0 + W / 2, y: Y0 - 5, 'text-anchor': 'middle', class: 'tick' }, svg, 'forward 0.5');
  el('text', { x: X0 + W / 2, y: Y0 + H + 14, 'text-anchor': 'middle', class: 'tick' }, svg, 'back -0.5 m/s');
  el('text', { x: X0 - 4, y: Y0 + H / 2 + 4, 'text-anchor': 'end', class: 'tick' }, svg, 'left');
  el('text', { x: X0 + W + 4, y: Y0 + H / 2 + 4, class: 'tick' }, svg, 'right');
  el('circle', { cx: X0 + W / 2, cy: Y0 + H / 2, r: 4, fill: 'none', stroke: '#f2c76b' }, svg);
  const layer = el('g', {}, svg);
  el('text', { x: 280, y: 60, class: 'lab' }, svg, 'turn rate -1 to 1 rad/s');
  const bar = el('rect', { x: 280, y: 72, width: 120, height: 14, fill: '#0d1320', stroke: '#44526b' }, svg);
  const wz = el('rect', { x: 340, y: 72, width: 0, height: 14, fill: '#6aa8ff' }, svg);
  el('text', { x: 280, y: 130, class: 'tick' }, svg, 'gold ring: stand still');
  let n = 0;
  $('cmdDraw').addEventListener('click', () => {
    const c = sampleCommand(rand), stand = isStand(c);
    n++;
    const cx = X0 + W / 2 - c[1] / 0.5 * (W / 2), cy = Y0 + H / 2 - c[0] / 0.5 * (H / 2);
    el('circle', { cx, cy, r: 4, fill: stand ? '#f2c76b' : '#6aa8ff', opacity: 0.85 }, layer);
    while (layer.childNodes.length > 40) layer.removeChild(layer.firstChild);
    const w = c[2] / 1.0 * 60;
    wz.setAttribute('x', w >= 0 ? 340 : 340 + w); wz.setAttribute('width', Math.abs(w));
    read.textContent = 'Draw ' + n + ': forward ' + f(c[0]) + ' m/s, sideways ' + f(c[1]) + ' m/s, turn ' + f(c[2]) + ' rad/s. ' +
      (stand ? 'Below the deadzone of ' + TRAIN.deadzone + ': the policy is told to stand still.' : 'The policy is rewarded for matching this.');
  });
  $('cmdDraw').click(); $('cmdDraw').click();
}

// ── the servo ──────────────────────────────────────────────────────────────
function servoFig() {
  const svg = $('servoSvg'), read = $('servoRead'), sp = $('servoSpeed'), er = $('servoErr');
  const L = 46, R = 500, T = 14, B = 236, SMAX = 6.6, TMAX = 1.6;
  const X = (s) => L + (R - L) * s / SMAX, Y = (t) => B - (B - T) * t / TMAX;
  for (let t = 0; t <= 1.5; t += 0.5) { el('line', { x1: L, x2: R, y1: Y(t), y2: Y(t), class: 'ax' }, svg); el('text', { x: L - 6, y: Y(t) + 4, 'text-anchor': 'end', class: 'tick' }, svg, f(t, 1)); }
  for (let s = 0; s <= 6; s++) el('text', { x: X(s), y: B + 15, 'text-anchor': 'middle', class: 'tick' }, svg, s);
  el('text', { x: (L + R) / 2, y: B + 32, 'text-anchor': 'middle', class: 'lab' }, svg, 'joint speed (rad/s)');
  el('text', { x: 4, y: T + 4, class: 'tick' }, svg, 'N m');
  const faint = el('g', {}, svg);
  const pts = (p) => curve(p).map(([s, t]) => X(s) + ',' + Y(t)).join(' ');
  el('polyline', { points: pts(SERVO), fill: 'none', stroke: '#86dc7c', 'stroke-width': 3 }, svg);
  el('line', { x1: L, x2: R, y1: Y(SERVO.tauBrake), y2: Y(SERVO.tauBrake), stroke: '#ff9a62', 'stroke-dasharray': '5 4' }, svg);
  el('text', { x: R, y: Y(SERVO.tauBrake) - 4, 'text-anchor': 'end', class: 'tick' }, svg, 'braking limit 1.4');
  el('text', { x: X(2.2), y: Y(SERVO.tauMax) - 6, class: 'tick' }, svg, 'push limit 0.93, then falling');
  const dot = el('circle', { r: 6, fill: '#f2c76b', stroke: '#fff' }, svg);
  const req = el('circle', { r: 5, fill: 'none', stroke: '#ff9a62', 'stroke-width': 2 }, svg);
  const link = el('line', { stroke: '#ff9a62', 'stroke-dasharray': '3 3' }, svg);
  const draw = () => {
    const qd = +sp.value, e = +er.value, r = servoTorque(e, qd);
    const push = r.req * qd >= 0;           // asking to speed up in the direction of travel
    const shown = Math.abs(r.applied), want = Math.abs(r.req);
    dot.setAttribute('cx', X(Math.abs(qd))); dot.setAttribute('cy', Y(Math.min(TMAX, shown)));
    req.setAttribute('cx', X(Math.abs(qd))); req.setAttribute('cy', Y(Math.min(TMAX, want)));
    link.setAttribute('x1', X(Math.abs(qd))); link.setAttribute('x2', X(Math.abs(qd)));
    link.setAttribute('y1', Y(Math.min(TMAX, shown))); link.setAttribute('y2', Y(Math.min(TMAX, want)));
    read.innerHTML = '';
    const b = document.createElement('b'); b.textContent = f(shown) + ' N m delivered';
    read.append('A joint at ' + f(Math.abs(qd)) + ' rad/s, ' + f(Math.abs(e)) + ' rad from its target. A plain position motor would ask for ' + f(want) + ' N m. The servo model delivers ', b,
      '. ' + (r.braked ? 'The joint is above the no-load speed and the model brakes fully.' : r.applied === r.req ? 'The request is within the limit.' : 'The request is clipped by the limit of ' + f(push ? r.acc : SERVO.tauBrake) + ' N m.'));
  };
  sp.addEventListener('input', draw); er.addEventListener('input', draw);
  let seed = 11;
  $('servoRoll').addEventListener('click', () => {
    const p = scaledServo(rng(seed++));
    el('polyline', { points: pts(p), fill: 'none', stroke: '#96c8ff', 'stroke-width': 1.5, opacity: 0.35 }, faint);
  });
  $('servoClear').addEventListener('click', () => { while (faint.firstChild) faint.removeChild(faint.firstChild); });
  draw();
}

// ── mirror ─────────────────────────────────────────────────────────────────
function mirrorFig() {
  const svg = $('mirrorSvg'), read = $('mirrorRead'), rand = rng(21);
  const names = JOINTS.map((j) => j.id);
  const draw = (q) => {
    svg.textContent = '';
    const m = mirror(q), W = 520 / 13, mid = 95;
    el('line', { x1: 20, x2: 510, y1: mid, y2: mid, class: 'ax' }, svg);
    el('line', { x1: 20, x2: 510, y1: mid + 120, y2: mid + 120, class: 'ax' }, svg);
    el('text', { x: 20, y: 12, class: 'lab' }, svg, 'collected pose (degrees)');
    el('text', { x: 20, y: 132, class: 'lab' }, svg, 'mirrored copy');
    [[q, mid, '#ff9a62'], [m, mid + 120, '#86dc7c']].forEach(([v, y0, col]) => {
      v.forEach((a, i) => {
        const h = a / 90 * 55;
        el('rect', { x: 24 + i * W, y: h >= 0 ? y0 - h : y0, width: W - 8, height: Math.abs(h), fill: col, rx: 2 }, svg);
        el('text', { x: 24 + i * W + (W - 8) / 2, y: y0 + (y0 === mid ? 70 : 70), 'text-anchor': 'middle', class: 'tick' }, svg, names[i]);
      });
    });
    read.textContent = 'The mirror swaps J1-J6 with J7-J12 and flips the sign of every angle, J13 too. The right leg of the copy does what the left leg did, with the sign changed: J' + 1 + ' ' + Math.round(q[0]) + ' becomes J7 ' + Math.round(m[6]) + '.';
  };
  const fresh = () => draw(Array.from({ length: 13 }, (_, i) => Math.round((rand() * 2 - 1) * (i === 12 ? 30 : 60) * (i < 6 ? 1 : 0.4))));
  $('mirrorNew').addEventListener('click', fresh);
  fresh();
}

// ── tables and bars from data.js ───────────────────────────────────────────
function bars(host, rows) {            // rows: [label, value, max, class, text]
  for (const [label, v, max, cls, text] of rows) {
    const r = html('div', { class: 'bar' }, host);
    html('span', {}, r, label);
    const tr = html('span', { class: 'track', title: text }, r);
    const fl = html('span', { class: 'fill ' + cls }, tr);
    fl.style.width = (max ? Math.max(0.5, 100 * v / max) : 0) + '%';
    html('span', { class: 'src' }, r, text);
  }
}
function tables() {
  const mb = $('mirrorBars');
  for (const r of RESULTS) {
    html('div', { class: 'lab' }, mb, r.label);
    bars(mb, [['without mirroring', r.without, r.without, 'a', String(r.without)], ['with mirroring', r.with, r.without, 'b', String(r.with)]]);
  }
  bars($('pushBars'), [['Falls, start', UNOFFICIAL.fallsBefore, 100, 'a', UNOFFICIAL.fallsBefore + '%'], ['Falls, after 7 versions', UNOFFICIAL.fallsAfter, 100, 'b', UNOFFICIAL.fallsAfter + '%']]);
  html('p', { class: 'src' }, $('pushBars'), 'Source: README of the unofficial MJX reimplementation, random pushes of ' + UNOFFICIAL.pushMs + ' m/s, simulation only.');
  const t = $('compareTable');
  const head = html('tr', {}, html('thead', {}, t));
  ['Robot', 'Height (m)', 'Mass (kg)', 'Active DoF', 'Price ($)'].forEach((h, i) => html('th', { class: i ? 'n' : '' }, head, h));
  const tb = html('tbody', {}, t);
  for (const r of COMPARE) {
    const tr = html('tr', {}, tb);
    html('td', {}, tr, r.name + (r.self ? ' (this page)' : ''));
    html('td', { class: 'n' }, tr, f(r.height)); html('td', { class: 'n' }, tr, String(r.mass)); html('td', { class: 'n' }, tr, String(r.dof));
    html('td', { class: 'n' }, tr, r.self ? '~' + r.price : r.price.toLocaleString('en-US'));
  }
  const ul = $('sourceList');
  for (const s of SOURCES) {
    const li = html('li', {}, ul);
    const a = html('a', { href: s.url, target: '_blank', rel: 'noopener' }, li, s.label);
    li.append(' — licence: ' + s.licence);
  }
}
function phoneFig() {
  const sel = $('phoneSel'), host = $('phoneBars');
  PHONES.forEach((p, i) => html('option', { value: i }, sel, p.name));
  const draw = () => {
    const p = PHONES[+sel.value];
    host.textContent = '';
    const rows = cpuBars(p).map(([l, v]) => [l, v == null ? 0 : v, 40, 'c', v == null ? 'did not run (no Google services)' : v + '%']);
    bars(host, rows);
    html('p', { class: 'src' }, host, p.cpu + ', ' + p.ram + ' RAM, released ' + p.released + ', price ' + p.price + '.');
  };
  sel.addEventListener('change', draw); draw();
}

bodyFig(); flowFig(); cmdFig(); servoFig(); mirrorFig(); tables(); phoneFig();
