// ============================================================================
//  LINKAGES  ·  tests.mjs — node stella-nova/pages/linkages/tests.mjs
// ----------------------------------------------------------------------------
//  Checks mech.js:
//    lengths ...... every link keeps its length at 720 input angles
//    four-bar ..... Grashof (s + l <= p + q) with the crank shortest; the
//                   crank turns fully (a solution at every angle)
//    peaucellier .. P stays on x = (L^2 - s^2)/(2r) within 1e-9 mm, and
//                   OC * OP = L^2 - s^2
//    jansen ....... the foot has a flat stance: over the lowest part of the
//                   path (y within 2% of the stride of the lowest point) the
//                   crank turns at least 120 degrees, and the stride is long
//    continuity ... no joint jumps between two close input angles
//  Checks layers.js:
//    clash ........ no two solids (links, pins, washers, bosses, hub,
//                   frame, rail, backboard) come within 0.5 mm in z and in
//                   the plane at any of 720 input angles
//    pins ......... each pin is one solid and spans every layer it joins
//    rail ......... the Peaucellier rail is one line, 10 mm past P at each end
//  Checks the camera (layers.js camBox, fitDist; main.js VIEWS):
//    framing ...... for every unit in UNITS (new ones too), the envelope of
//                   all joints, the link edges, the pen, the pins and the
//                   backboard over a full turn, at the VIEWS three, front
//                   and side, projects inside the frustum at 16:9 and 9:16
//    control ...... the old stack (a layer per link, full-depth pins and
//                   bosses) fails the same clash check
// ============================================================================
import { UNITS, makeLinkage, traceCurve, TAU } from './mech.js';
import fs from 'node:fs';
import { makeStack, clashes, pinReach, CAP, CLR, WIDTH, BEVEL, HUB, camBox, envelope, fitDist, viewZoom, FOV, RAIL_END } from './layers.js';

let fail = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fail++; console.log('FAIL', msg); } };
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

for (const u of UNITS) {
  const L = makeLinkage(u), N = 720;
  let worst = 0, jump = 0, prev = null, missing = 0;
  const path = [];
  for (let i = 0; i <= N; i++) {
    const Q = L.pose(TAU * i / N);
    for (const l of L.links) { const a = Q.J[l.from], b = Q.J[l.to]; if (!a || !b) { missing++; continue; } worst = Math.max(worst, Math.abs(dist(a, b) - l.len)); }
    if (prev) for (const k in Q.J) jump = Math.max(jump, dist(Q.J[k], prev[k]));
    prev = Q.J; path.push(Q);
  }
  ok(missing === 0, `${u.id}: every joint solved (${missing} missing)`);
  ok(worst < 1e-9, `${u.id}: link lengths hold (worst ${worst.toExponential(2)} mm)`);
  ok(jump < 6, `${u.id}: no jumps (largest step ${jump.toFixed(2)} mm per 0.5 deg)`);
  if (u.id === 'fourbar') {
    const s = [u.a, u.b, u.c, u.d].sort((x, y) => x - y);
    ok(s[0] + s[3] <= s[1] + s[2] && s[0] === u.a, 'four-bar: Grashof crank-rocker');
  }
  if (u.id === 'peaucellier') {
    const x = (u.L * u.L - u.s * u.s) / (2 * u.r);
    ok(path.every(Q => Math.abs(Q.J.P[0] - x) < 1e-9), `peaucellier: P on x = ${x}`);
    ok(path.every(Q => Math.abs(Math.hypot(...Q.J.C) * Math.hypot(...Q.J.P) - (u.L * u.L - u.s * u.s)) < 1e-6), 'peaucellier: OC * OP = L^2 - s^2');
  }
  if (u.id === 'jansen') {
    const ys = path.map(Q => Q.J.G[1]), xs = path.map(Q => Q.J.G[0]);
    const stride = Math.max(...xs) - Math.min(...xs), ymin = Math.min(...ys);
    const flat = ys.filter(y => y < ymin + 0.02 * stride).length / ys.length * 360;
    ok(flat >= 120, `jansen: flat stance over ${flat.toFixed(0)} deg of crank, stride ${stride.toFixed(0)} mm`);
    ok(stride > 3 * u.J.m * u.k, `jansen: stride ${stride.toFixed(0)} mm > 3 crank radii`);
  }
}
// ── jansen walker: three legs on one crank ──────────────────────────────────
// Each leg is the same solve (mech.js circle2) with the crank turned ahead by
// its phase. Over a full cycle of 721 steps (0.5 deg) every link keeps its
// length, no joint jumps (a branch flip would move a joint by tens of mm), and
// leg n at input angle th is leg 0 at th + phase, joint for joint.
{
  const u = UNITS.find(v => v.id === 'jansen'), L = makeLinkage(u), N = 720, JUMP = 6;   // 6 mm per 0.5 deg step
  const base = { a: 38, b: 41.5, c: 39.3, d: 40.1, e: 55.8, f: 39.4, g: 36.7, h: 65.7, i: 49, j: 50, k: 61.9, l: 7.8, m: 15 };
  ok(Object.keys(base).length === 13 && Object.entries(base).every(([k, v]) => u.J[k] === v), "jansen: Jansen's 13 numbers a..m match");
  ok(u.legs.length === 3 && u.legs.join() === '0,120,240', `jansen: legs at phases ${u.legs.join(', ')} deg`);
  ok(L.links.length === 11 * u.legs.length, `jansen: ${L.links.length} links (11 per leg)`);
  ok(new Set(L.links.map(l => l.id)).size === L.links.length, 'jansen: every link id is unique');
  const P = []; for (let i = 0; i <= N; i++) P.push(L.pose(TAU * i / N).J);
  u.legs.forEach((deg, n) => {
    const sfx = n ? String(n + 1) : '', mine = L.links.filter(l => (n ? l.id.endsWith(sfx) : !/[0-9]$/.test(l.id))), keys = ['C', 'B', 'D', 'E', 'F', 'G'].map(k => k + sfx);
    let gap = 0, jump = 0, miss = 0;
    for (let i = 0; i <= N; i++) {
      for (const l of mine) { const a = P[i][l.from], b = P[i][l.to]; if (!a || !b) { miss++; continue; } gap = Math.max(gap, Math.abs(dist(a, b) - l.len)); }
      if (i) for (const k of keys) jump = Math.max(jump, dist(P[i][k], P[i - 1][k]));
    }
    ok(mine.length === 11 && miss === 0, `jansen leg ${n + 1}: 11 links, every joint solved (${miss} missing)`);
    ok(gap < 1e-9, `jansen leg ${n + 1}: link-length gap over 721 steps ${gap.toExponential(2)} mm < 1e-9`);
    ok(jump < JUMP, `jansen leg ${n + 1}: no branch flip, largest joint step ${jump.toFixed(2)} mm < ${JUMP} mm per 0.5 deg`);
    // the phase: leg n at th is leg 0 at th + phase (360 steps = 180 deg, so 120 deg = 240 steps)
    const sh = Math.round(deg / 0.5); let off = 0;
    for (let i = 0; i < N; i++) for (const k of ['C', 'B', 'D', 'E', 'F', 'G']) off = Math.max(off, dist(P[i][k + sfx], P[(i + sh) % N][k]));
    ok(off < 1e-9, `jansen leg ${n + 1}: phase ${deg} deg ahead of leg 0, worst joint difference ${off.toExponential(2)} mm`);
  });
  // a big jump of the input (the page's tour, a slider drag) keeps the branch
  { const M = makeLinkage(u); let w = 0;
    for (const th of [0, 1.1, 2.7, 4.4, 0.3, 5.9, 3.1]) { const a = M.pose(th).J; L.reset(); for (let i = 0; i <= Math.round(th / TAU * N * 2); i++) L.pose(i * TAU / (N * 2) % TAU); const b = L.pose(th).J; for (const k in a) w = Math.max(w, dist(a[k], b[k])); }
    ok(w < 1e-6, `jansen: jumps of the input angle keep the branch (worst joint difference ${w.toExponential(2)} mm)`); }
  // the three feet are on the same path, so the traces agree as sets
  const cv = traceCurve(u, 360); L.reset();
  const g1 = P.slice(0, N).map(J => J.G2), nearest = q => Math.min(...cv.map(c => dist(c, q)));
  ok(g1.every(q => nearest(q) < 3), 'jansen: leg 2 foot runs on the leg 1 foot path (within 3 mm of the 360-point curve)');
  // the feet land one after the other: on every step at least one foot is on the ground
  const gy = Math.min(...cv.map(c => c[1])), st = gy + 0.03 * (Math.max(...cv.map(c => c[0])) - Math.min(...cv.map(c => c[0])));
  const down = P.slice(0, N).map(J => ['G', 'G2', 'G3'].filter(k => J[k][1] < st).length);
  ok(Math.min(...down) >= 1, `jansen: at every step 1 to ${Math.max(...down)} feet are on the ground (fewest ${Math.min(...down)})`);
  // the stack gives each leg its own layers; leg 1 is the outermost, nearest the viewer
  const stk = makeStack('jansen', L), lay = n => stk.links.filter(l => (n ? l.id.endsWith(String(n + 1)) : !/[0-9]$/.test(l.id)));
  const zr = n => [Math.min(...lay(n).map(l => l.z0)), Math.max(...lay(n).map(l => l.z1))];
  ok([0, 1, 2].every(n => n === 0 || zr(n - 1)[0] - zr(n)[1] >= 2 * CAP + CLR), `jansen: legs in separate z ranges ${[0, 1, 2].map(n => zr(n).join('..')).join(' | ')}`);
}
// The stack before the layer table (commit 024ff66): link i in layer
// 4 + 8 i, every pin r 3.5 from the backboard to the front with a cap,
// a boss r 12 at each ground pivot through all layers, and the Jansen
// frame (r 9.6) at z 1 .. 7 from Z to O. A control: it must fail.
function oldStack(id, L) {
  const nL = L.links.length, depth = 4 + nL * 8, r = WIDTH[id] / 2 + BEVEL, Q = L.pose(0); L.reset();
  const links = L.links.map((l, i) => ({ id: l.id, from: l.from, to: l.to, r, z0: 4 + i * 8, z1: 10 + i * 8 }));
  const joints = [...new Set(L.links.flatMap(l => [l.from, l.to]))];
  const pins = joints.map(j => ({ joint: j, fixed: L.ground.includes(j), links: L.links.filter(l => l.from === j || l.to === j).map(l => l.id),
    segs: [{ r: 3.5, z0: 0, z1: depth }, { r: 5.5, z0: depth, z1: depth + 3 }] }));
  const fixed = L.ground.map(g => ({ name: 'boss ' + g, a: Q.J[g], b: Q.J[g], r: 12, z0: 0, z1: depth }));
  if (id === 'jansen') fixed.push({ name: 'frame', a: Q.J.Z, b: Q.J.O, r: 9.6, z0: 1, z1: 7 });
  const input = { fourbar: 'O2', peaucellier: 'O1', jansen: 'O' }[id];
  return { id, links, pins, fixed, hub: { joint: input, ...HUB }, depth };
}
const fmt = c => c.map(x => `${x.pair} (${x.gap.toFixed(1)} mm)`).join(', ');
for (const u of UNITS) {
  const L = makeLinkage(u), st = makeStack(u.id, L), now = clashes(st, L, 720, CLR), old = clashes(oldStack(u.id, L), L, 720, CLR);
  ok(now.length === 0, `${u.id}: no clash at 720 angles with ${CLR} mm clearance (${now.length}: ${fmt(now)})`);
  const miss = pinReach(st);
  ok(miss.length === 0, `${u.id}: every pin spans the layers it joins (${miss.map(m => m.joint + '/' + m.link).join(', ')})`);
  ok(old.length > 0, `${u.id}: control, the old stack clashes (${old.length} pairs)`);
  if (process.argv.includes('-v')) console.log(`${u.id} old stack clashes: ${fmt(old)}`);
}

// ── rail: one line, ending RAIL_END past the travel of P ───────────────────
{
  const u = UNITS.find(v => v.id === 'peaucellier'), L = makeLinkage(u), st = makeStack(u.id, L);
  const ys = []; for (let i = 0; i < 720; i++) ys.push(L.pose(TAU * i / 720).J.P[1]); L.reset();
  const rails = st.fixed.filter(f => f.name === 'rail'), r = rails[0];
  ok(rails.length === 1, `peaucellier: one rail (${rails.length})`);
  ok(Math.abs(r.a[1] - (Math.min(...ys) - RAIL_END)) < 1e-9 && Math.abs(r.b[1] - (Math.max(...ys) + RAIL_END)) < 1e-9, `peaucellier: rail y ${r.a[1].toFixed(1)}..${r.b[1].toFixed(1)}, P travel ${Math.min(...ys).toFixed(1)}..${Math.max(...ys).toFixed(1)} +-${RAIL_END}`);
  const cb = camBox(u.id, L, st.depth);
  ok(r.a[1] > cb.y0 && r.b[1] < cb.y1, 'peaucellier: rail inside the backboard');
}

// ── framing: the full envelope must fit the camera of main.js VIEWS ───────
// The camera is rebuilt as in main.js setView and stage.js resize(): orbit
// az, el about the box centre at distance fitDist(box, aspect, k), vertical
// fov FOV, zoom viewZoom(aspect), no side panel. Every corner of the
// envelope (joint extremes grown by the link half-width and the pen, at the
// depth 0 .. depth + 12) must project inside NDC +-1.
const mainSrc = fs.readFileSync(new URL('./main.js', import.meta.url), 'utf8');
const VIEWS = new Function('return ' + mainSrc.match(/const VIEWS = (\{[\s\S]*?\n\});/)[1])();
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = a => { const l = Math.hypot(...a); return a.map(x => x / l); };
function project(p, eye, tgt, aspect, zoom) {
  const f = nrm(sub(tgt, eye)), r = nrm(crs(f, [0, 1, 0])), up = crs(r, f), q = sub(p, eye), t = Math.tan(FOV / 2 * Math.PI / 180);
  const z = dot(q, f);
  return { x: dot(q, r) / z / (t * aspect) * zoom, y: dot(q, up) / z / t * zoom, z };
}
// the world frame of the page: x right, y up, z toward the viewer (X, Y, h)
for (const u of UNITS) {
  const L = makeLinkage(u), st = makeStack(u.id, L), e = envelope(u.id, L), box = camBox(u.id, L, st.depth);
  const pad = e.g + 8;                       // link half-width, bevel, pen radius 5 + margin
  const lo = [e.x0 - pad, e.y0 - pad, -12], hi = [e.x1 + pad, e.y1 + pad, st.depth + 12];
  if (u.id === 'jansen') {   // the ground strip: foot path x +-20, down to 12.6 mm under the lowest foot point
    const cv = traceCurve(u, 360), xs = cv.map(c => c[0]), gy = Math.min(...cv.map(c => c[1]));
    lo[0] = Math.min(lo[0], Math.min(...xs) - 20); hi[0] = Math.max(hi[0], Math.max(...xs) + 20); lo[1] = Math.min(lo[1], gy - 12.6);
  }
  const corners = []; for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) corners.push([x, y, z]);
  for (const [aspect, nm] of [[16 / 9, '16:9'], [9 / 16, '9:16']]) {
    const zoom = viewZoom(aspect);
    for (const vn of ['three', 'front', 'side']) {
      const v = VIEWS[vn], d = fitDist(box, aspect, v.k), el = v.el * Math.PI / 180, az = v.az * Math.PI / 180;
      // THREE.Spherical(d, 90 - el, az): x = d cos(el) sin(az), y = d sin(el), z = d cos(el) cos(az)
      const ctr = box.c, eye = [ctr[0] + d * Math.cos(el) * Math.sin(az), ctr[1] + d * Math.sin(el), ctr[2] + d * Math.cos(el) * Math.cos(az)];
      let m = 0, worst = 0;
      for (const c of corners) { const q = project(c, eye, ctr, aspect, zoom); m = Math.max(m, Math.abs(q.x), Math.abs(q.y)); worst = Math.max(worst, q.z <= 0 ? Infinity : 0); }
      ok(worst === 0 && m <= 1, `${u.id}: ${vn} view at ${nm} frames the whole envelope (largest NDC ${m.toFixed(3)} <= 1)`);
    }
  }
}
console.log(`${n - fail}/${n} passed`);
process.exit(fail ? 1 : 0);
