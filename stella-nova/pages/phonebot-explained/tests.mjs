#!/usr/bin/env node
// ============================================================================
//  pages/phonebot-explained/tests.mjs — node tests of the PhoneBot research page
// ----------------------------------------------------------------------------
//    1. logic.js: servo torque limit, clamp, random servo, mirror, command draw
//    2. data.js: sums and cross-checks between tables
//    3. the page: numbers from data.js are in the article, ids, head rules
//  Usage: node stella-nova/pages/phonebot-explained/tests.mjs   Exit 1 on failure.
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as D from './data.js';
import * as L from './logic.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let fails = 0, passes = 0;
const ok = (c, name) => { if (c) passes++; else { fails++; console.log('FAIL  ' + name); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

// ── 1. logic ──────────────────────────────────────────────────────────────
const S = D.SERVO;
ok(near(L.torqueLimit(0), 0.93) && near(L.torqueLimit(2.0), 0.93) && near(L.torqueLimit(-1.5), 0.93), 'torque limit flat to the taper speed');
ok(near(L.torqueLimit(5.97), 0.08), 'torque limit falls to the residual at the no-load speed');
ok(near(L.torqueLimit(3.985), (0.93 + 0.08) / 2, 1e-6), 'torque limit is linear between the breakpoints');
ok(near(S.speedMax, S.noLoadRpm * 2 * Math.PI / 60, 0.01), 'no-load speed 57 rpm is 5.97 rad/s');
ok(near(S.tauBrake, S.stallTorque), 'braking limit equals the stall torque');
{
  const r = L.servoTorque(1, 0);
  ok(near(r.req, 4.0) && near(r.applied, 0.93) && !r.braked, 'a big request at rest is clipped to 0.93');
  const s = L.servoTorque(-1, 1);
  ok(s.applied < 0 && s.applied >= -S.tauBrake, 'a reverse request is limited by the braking torque');
  const s2 = L.servoTorque(-1, 0.0);
  ok(near(s2.applied, -1.4), 'at rest, a reverse request is limited by the braking torque, as Eq. 5 gives for speed >= 0');
  const b = L.servoTorque(1, 6.2);
  ok(b.braked && near(b.applied, -1.4), 'accelerating above no-load speed brakes fully');
  const small = L.servoTorque(0.05, 0);
  ok(near(small.applied, small.req) && near(small.req, 0.2), 'a small request is passed through');
  const neg = L.servoTorque(-1, -1);
  ok(neg.applied < 0 && Math.abs(neg.applied) <= L.torqueLimit(-1) + 1e-12, 'symmetric for negative speed');
}
{
  const R = D.RANDOMISE;
  let lo = 0, hi = 0, inRange = true;
  for (let i = 1; i <= 300; i++) {
    const p = L.scaledServo(L.rng(i));
    inRange = inRange && p.tauMax >= S.tauMax * R.torques[0] - 1e-9 && p.tauMax <= S.tauMax * R.torques[1] + 1e-9
      && p.kp >= S.kp * R.gains[0] - 1e-9 && p.kp <= S.kp * R.gains[1] + 1e-9 && p.speedMax >= S.speedMax * R.speeds[0] - 1e-9 && p.speedMax <= S.speedMax * R.speeds[1] + 1e-9;
    if (p.tauMax < S.tauMax) lo++; else hi++;
  }
  ok(inRange, 'random servos stay inside the paper ranges');
  ok(lo > 30 && hi > 30, 'random servos fall on both sides of nominal');
  ok(near(L.scaledServo(() => 0).kp, 4.0 * 0.7) && near(L.scaledServo(() => 1).kp, 4.0 * 1.3), 'random servo gain range ends');
  const c = L.curve(); ok(c.length === 61 && near(c[0][1], 0.93) && c.at(-1)[1] === 0, 'curve starts at the push limit and ends at zero past no-load speed');
}
{
  const q = Array.from({ length: 13 }, (_, i) => i * 3 - 17);
  const m = L.mirror(q);
  ok(L.mirror(m).every((v, i) => v === q[i]), 'mirror applied twice gives the pose back');
  ok(m[6] === -q[0] && m[0] === -q[6] && m[12] === -q[12] && m[11] === -q[5], 'mirror swaps legs and negates, torso too');
  const sym = [1, 2, 3, 4, 5, 6, -1, -2, -3, -4, -5, -6, 0];
  ok(L.mirror(sym).every((v, i) => v === sym[i]), 'a pose with opposite leg angles is its own mirror');
}
{
  const r = L.rng(3); let stands = 0, n = 4000, inside = true;
  for (let i = 0; i < n; i++) {
    const c = L.sampleCommand(r);
    if (c[0] === 0 && c[1] === 0 && c[2] === 0) stands++;
    inside = inside && Math.abs(c[0]) <= 0.5 && Math.abs(c[1]) <= 0.5 && Math.abs(c[2]) <= 1;
  }
  ok(inside && Math.abs(stands / n - 0.1) < 0.03, 'commands are inside the ranges and about 10% are zero (' + stands / n + ')');
  ok(L.isStand([0, 0, 0]) && !L.isStand([0.3, 0, 0]) && L.isStand([0.03, 0.03, 0]), 'deadzone of 0.05');
}
ok(L.cpuBars(D.PHONES[0]).length === 6 && L.cpuBars(D.PHONES[0])[4][1] === null, 'phone bars: SLAM is null on the Honor 9');

// ── 2. data ───────────────────────────────────────────────────────────────
ok(L.obsSums().actor === D.OBS_TOTAL.actor && L.obsSums().critic === D.OBS_TOTAL.critic, 'observation rows sum to 52 and 120');
ok(D.JOINTS.length === 13 && D.JOINTS.filter((j) => j.leg === 'R').length === 6 && D.JOINTS.filter((j) => j.leg === 'L').length === 6, '13 joints: 6 + 6 + torso');
ok(D.JOINTS.every((j, i) => j.id === 'J' + (i + 1)), 'joint ids J1 to J13');
ok(D.JOINTS[2].range[1] === 123 && D.JOINTS[8].range[0] === -123, 'hip pitch extended ranges');
ok(D.RESULTS.every((r) => r.with < r.without), 'mirroring lowers each imbalance');
ok(D.PHONES.length === 4 && D.PHONES.filter((p) => p.slam == null).length === 1, 'four phones, one without SLAM');
ok(D.COMPARE.at(-1).price === D.ROBOT.hardwarePriceUsd && D.COMPARE.at(-1).mass === D.ROBOT.massKg && D.COMPARE.at(-1).dof === D.ROBOT.dof, 'comparison row agrees with the robot facts');
ok(D.SOURCES.length === 4 && D.SOURCES.every((s) => /^https:\/\//.test(s.url) && s.licence.length > 20), 'each source has a link and a licence');

// ── 3. page ───────────────────────────────────────────────────────────────
{
  const rd = (f) => fs.readFileSync(path.join(HERE, f), 'utf8');
  const html = rd('index.html'), js = rd('main.js'), css = rd('style.css');
  const ids = [...js.matchAll(/\$\('([a-zA-Z]+)'\)/g)].map((m) => m[1]);
  const missing = [...new Set(ids)].filter((id) => !html.includes('id="' + id + '"'));
  ok(missing.length === 0, 'each id that main.js reads is in index.html (' + missing.join(', ') + ')');
  ok(css.includes('[hidden]{display:none!important}'), 'style.css has the hidden rule');
  ok(!/body\s*\{[^}]*overflow-x/.test(css) && /html\{[^}]*overflow-x:hidden/.test(css), 'overflow-x on html only');
  ok(/<head>\s*<script src="\.\.\/\.\.\/lib\/gpu-guard\.js"><\/script>\s*<script src="\.\.\/\.\.\/lib\/wishlist\.js"><\/script>\s*<script src="\.\.\/\.\.\/lib\/stats-beacon\.js"><\/script>\s*<meta charset="UTF-8">\s*<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">/.test(html), 'head: three site scripts first, then viewport');
  ok(/<meta name="description" content="[^"]{40,}/.test(html), 'meta description');
  ok(html.indexOf('style.css') < html.indexOf('lib/sci.css'), 'sci.css after style.css');
  ok(html.includes("classList.add('in-frame')"), 'in-frame script');
  ok(!/Playfair|Cormorant|JetBrains|katex/i.test(html + css + js), 'no banned fonts or KaTeX');
  ok(html.includes('href="../phonebot-playground/index.html"') && html.includes('Open the playground'), 'playground link');
  const need = [D.ROBOT.heightCm, D.ROBOT.massKg, '$' + D.ROBOT.hardwarePriceUsd, D.ROBOT.dof + ' actuated', '$' + D.ROBOT.servoPriceUsd, '483 by 183 by 125',
    S.stallTorque + ' N m', S.tauMax, S.speedTaper.toFixed(1) + ' rad/s', S.tauResidual, S.speedMax, S.tauBrake + ' N m', '0.7 to 1.3', '0.75 to 1.1', '0.9 to 1.1', '0.5 to 1.5', '0.05 rad', '0.02 and 0.1 rad',
    D.TRAIN.policyHz + ' times a second', D.OBS_TOTAL.actor + ' numbers', '68 more', D.OBS_TOTAL.critic + ' in all', '3 cm',
    D.UNOFFICIAL.fallsBefore + '%', D.UNOFFICIAL.fallsAfter + '%', D.UNOFFICIAL.pushMs + ' m/s', 'seven policy versions', 'five random seeds', '0.5 m/s', '-90 to 123'].map(String);
  for (const x of need) ok(html.includes(x), 'article gives ' + x);
  ok(D.OBS_TOTAL.critic - D.OBS_TOTAL.actor === 68, 'critic has 68 more numbers than the actor');
  ok(D.UNOFFICIAL.policyVersions === 7 && D.TRAIN.seeds === 5, 'seven versions and five seeds match the data');
  for (const a of D.AUTHORS) ok(html.includes(a), 'author named: ' + a);
  ok(/other people/.test(html) && /own drawings/.test(html), 'top note: explains others\' work, own illustrations');
  for (const f of ['index.html', 'style.css', 'main.js', 'data.js', 'logic.js', 'tests.mjs']) { const t = rd(f); ok(/^(<!DOCTYPE html>|\/\*|\/\/|#!)/.test(t) && /GREP MAP|grep -n|FIGURES|Usage/.test(t.slice(0, 2500)), 'header comment with a map in ' + f); }
}

// ── 4. saver.js: the screensaver hook (pure parts and a recording canvas, no browser) ──
{
  const V = await import('./saver.js');
  const kinds = (p) => p.slice(0, 24).map((s) => s.kind).join();
  const a = V.makePlan(11, 60), b = V.makePlan(11, 60), c = V.makePlan(12, 60), d = V.makePlan(13, 60);
  ok(JSON.stringify(a) === JSON.stringify(b), 'saver: the same seed gives the same plan');
  ok(kinds(a) !== kinds(c) && kinds(a) !== kinds(d) && kinds(c) !== kinds(d), 'saver: a different seed gives a different order');
  ok(a.every((x) => x.dur >= 5 && x.dur <= 12), 'saver: every shot lasts 5 to 12 s');
  let rep = 0; for (const p of [a, c, d]) for (let i = 1; i < p.length; i++) if (p[i].kind === p[i - 1].kind) rep++;
  ok(rep === 0, 'saver: no shot repeats back to back');
  ok(new Set(a.slice(0, 6).map((x) => x.kind)).size === 6, 'saver: six kinds, each once per bag');
  const main = fs.readFileSync(path.join(HERE, 'main.js'), 'utf8');
  ok(Object.entries(V.POS).every(([id, [x, y]]) => main.includes(id + ': [' + x + ', ' + y + ']')), 'saver: joint layout equals the one in main.js bodyFig');
  ok(main.includes("import './saver.js'"), 'saver: main.js imports the hook');
  const order = V.jointOrder('robotLegs').flat(), pairs = V.jointOrder('robotPairs');
  ok(order.length === 13 && new Set(order).size === 13 && pairs.length === 7 && pairs.slice(0, 6).every((p, i) => p[0] === 'J' + (i + 1) && p[1] === 'J' + (i + 7)), 'saver: lights every joint once; pairs are J(i) with J(i+6)');
  // framing: 16:9 and 9:16, with a plate band and without
  let fit = 0, n = 0;
  for (const [W, H, band] of [[1280, 720, { t: 150, b: 200, w: 1280 }], [1280, 720, null], [390, 844, { t: 210, b: 250, w: 390 }], [405, 720, { t: 160, b: 190, w: 405 }]]) {
    const r = V.bandRect(W, H, band);
    for (const sh of a.slice(0, 12)) { n++; if (V.fitsAtStart(sh, r) && r.h >= H * 0.3 - 1e-6 && r.x >= 0 && r.x + r.w <= W) fit++; }
  }
  ok(fit === n, 'saver: every figure fits the clear band at the start of its shot, 16:9 and 9:16 (' + fit + '/' + n + ')');
  // draw every kind at several times on a recording 2D context: no throw, vectors only, inside the clip
  const calls = {}; let clipped = 0, images = 0;
  const g = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (...args) => { calls[k] = (calls[k] || 0) + 1; if (k === 'clip') clipped++; if (/drawImage|putImageData/.test(String(k))) images++; }), set: (t, k, v) => { t[k] = v; return true; } });
  let threw = '';
  try { for (const kind of V.KIND_NAMES) { const sh = { ...a.find((x) => x.kind === kind) }; for (const u of [0, 0.2, 0.5, 0.8, 1]) V.drawShot(g, sh, u, u * sh.dur, V.bandRect(1280, 720, { t: 150, b: 200, w: 1280 })); } } catch (e) { threw = String(e && e.stack || e); }
  ok(!threw, 'saver: all six figures draw at five times each ' + threw.slice(0, 200));
  ok(calls.stroke > 100 && calls.fill > 50 && calls.fillText > 100 && images === 0 && clipped === 30, 'saver: drawn as vectors (strokes ' + calls.stroke + ', fills ' + calls.fill + ', texts ' + calls.fillText + ', no images), clipped to the band');
  ok(V.poseOf(3).join() === V.poseOf(3).join() && V.poseOf(3).join() !== V.poseOf(4).join() && V.poseOf(3).length === 13, 'saver: poses are seeded');
}

console.log((fails ? 'FAILED' : 'ok') + '  phonebot-explained tests: ' + passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
