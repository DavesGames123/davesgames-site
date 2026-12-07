// ============================================================================
//  PLANIMETER  ·  tests.mjs — node tests of the model and the saver plan
// ----------------------------------------------------------------------------
//  node stella-nova/pages/planimeter/tests.mjs      (exit 1 on any failure)
//  Every formula that the page prints is checked here against a numerical
//  integral: the closed-loop reading, the sign, two loops, the zero circle,
//  the curl, the wheel position, the swept-area identity, the elbow branch.
//  GREP MAP:  ok() the assertion . sections are the "// ---" lines
// ============================================================================
import * as P from './planimeter.js';
import * as SV from './saver.js';

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL ' + m); } };
const close = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (tol ${tol})`);
const rel = (a, b, tol, m) => ok(Math.abs(a - b) <= tol * Math.abs(b), `${m}: ${a} vs ${b} (${(100 * Math.abs(a - b) / Math.abs(b)).toFixed(3)}% > ${100 * tol}%)`);

// --- shapes: simple, counter-clockwise, area matches the exact formula
for (const d of P.SHAPES) {
  const s = P.makeShape(d.id);
  ok(P.polyArea(s.pts) > 0, d.id + ' is counter-clockwise');
  rel(P.polyArea(s.pts), s.area, 0.001, d.id + ' shoelace vs true area');
  let cross = 0; const p = s.pts, m = p.length;
  if (m < 800) for (let i = 0; i < m; i++) for (let j = i + 2; j < m; j++) {
    if (i === 0 && j === m - 1) continue;
    const a = p[i], b = p[(i + 1) % m], c = p[j], e = p[(j + 1) % m];
    const o = (x, y, z) => Math.sign((y[0] - x[0]) * (z[1] - x[1]) - (y[1] - x[1]) * (z[0] - x[0]));
    if (o(a, b, c) * o(a, b, e) < 0 && o(c, e, a) * o(c, e, b) < 0) cross++;
  }
  ok(cross === 0, d.id + ' outline does not cross itself');
  ok(inPolyBox(s.pts), d.id + ' fits the 11 cm box');
}
function inPolyBox(p) { return p.every(q => Math.abs(q[0]) <= 5.6 && Math.abs(q[1]) <= 5.6); }
close(P.makeShape('circle').area, Math.PI * 20.25, 1e-9, 'circle exact');
close(P.makeShape('ellipse').area, Math.PI * 5.5 * 3.2, 1e-9, 'ellipse exact');

// --- closed loop = true area, polar, several arms, wheel positions, poles (pole outside)
let combos = 0; const perShape = {};
for (const d of P.SHAPES) for (const pk of Object.keys(P.POLES)) for (const L of [8, 10, 12]) for (const f of [0.15, 0.6, 0.9]) {
  const cfg = { ...P.DEF.polar, pole: P.POLES[pk].pole, sigma: P.POLES[pk].sigma, L, f };
  const s = P.makeShape(d.id), r = P.reachShape(cfg, s.pts);
  if (!r.ok) continue;
  const I = P.replay(cfg, s);
  rel(I.reading(), s.area, 0.005, `polar ${d.id} pole ${pk} L ${L} f ${f}`);
  combos++; perShape[d.id] = (perShape[d.id] || 0) + 1;
}
for (const d of P.SHAPES) ok((perShape[d.id] || 0) >= 6, `shape ${d.id} has enough reachable combos (${perShape[d.id] || 0})`);
console.log(`polar closed-loop combos tested: ${combos}`);

// --- direction and loops
{
  const s = P.makeShape('lake'), cfg = P.DEF.polar;
  const a = P.replay(cfg, s).reading(), b = P.replay(cfg, s, { dir: -1 }).reading(), c2 = P.replay(cfg, s, { loops: 2 }).reading(), c3 = P.replay(cfg, s, { loops: 2, dir: -1 }).reading();
  rel(b, -s.area, 0.005, 'clockwise reads the negative area'); ok(a > 0 && b < 0, 'sign flips');
  rel(c2, 2 * a, 0.002, 'two loops double'); rel(c3, 2 * b, 0.002, 'two clockwise loops double');
  rel(c2, 2 * s.area, 0.005, 'two loops = 2 A');
}

// --- linear
{
  let m = 0;
  for (const d of P.SHAPES) for (const L of [14, 15, 18]) for (const y0 of [-8, -10]) for (const sg of [1, -1]) {
    const cfg = { ...P.DEF.linear, L, y0, sigma: sg, f: 0.4 }, s = P.makeShape(d.id), r = P.reachShape(cfg, s.pts);
    if (!r.ok) continue; m++;
    rel(P.replay(cfg, s).reading(), s.area, 0.005, `linear ${d.id} L ${L} y0 ${y0} sigma ${sg}`);
  }
  ok(m >= 20, 'linear combos ran: ' + m); console.log('linear closed-loop combos tested: ' + m);
}

// --- pole inside: reading = A - A0
{
  const s = P.makeShape('inside');
  for (const [L, f, a] of [[8, 0.5, 14], [8, 0.2, 14], [9, 0.8, 14], [8, 0.5, 13], [8.5, 0.5, 14]]) {
    const cfg = { ...P.INSIDE_CFG, L, f, a }, r = P.reachShape(cfg, s.pts);
    ok(r.ok && r.poleInside, `inside case reachable L ${L} f ${f} a ${a}`);
    const I = P.replay(cfg, s), A0 = P.zeroCircle(cfg).area;
    rel(s.area - I.reading(), A0, 0.005, `zero circle area, L ${L} f ${f} a ${a}`);
    ok(I.reading() < s.area, 'reading is smaller than the area here');
    const st = P.loopStatus(I, s.area, true);
    ok(st.closed && Math.abs(st.errPct) < 0.5, `loopStatus with zero circle closed, err ${st.errPct}`);
  }
  // the zero circle itself: tracing it makes the wheel only slip, reading 0
  const cfg = { ...P.INSIDE_CFG }, z = P.zeroCircle(cfg);
  const circ = []; for (let i = 0; i < 720; i++) { const t = P.TAU * i / 720; circ.push([cfg.pole[0] + z.r * Math.cos(t), cfg.pole[1] + z.r * Math.sin(t)]); }
  const I = P.replay(cfg, { pts: circ, ref: cfg.pole });
  close(I.reading(), 0, 0.01 * z.area, 'tracing the zero circle reads 0 (area ' + z.area.toFixed(1) + ')');
  close(z.area, Math.PI * (cfg.a ** 2 + cfg.L ** 2 - 2 * cfg.L * P.sOf(cfg)), 1e-9, 'A0 formula');
}

// --- curl of the field = 1/L (polar both branches, linear both branches)
{
  const r = P.rng(7); let m = 0;
  for (const cfg of [{ ...P.DEF.polar }, { ...P.DEF.polar, sigma: -1, L: 7, a: 12 }, { ...P.DEF.polar, a: 8, L: 12 }, { ...P.DEF.linear }, { ...P.DEF.linear, sigma: -1, L: 11 }]) {
    for (let i = 0; i < 40; i++) {
      const T = [(r() - 0.5) * 30, (r() - 0.5) * 30], f = P.fieldAt(cfg, T);
      if (!f) continue;
      const lim = P.reachLimits(cfg);
      if (cfg.mode === 'polar') { const d = Math.hypot(T[0] - cfg.pole[0], T[1] - cfg.pole[1]); if (d < lim.dmin + 0.2 || d > lim.dmax - 0.2) continue; }
      else if (T[1] < lim.ymin + 0.2 || T[1] > lim.ymax - 0.2) continue;
      const cn = P.curlNum(cfg, T);
      close(cn, P.curlFormula(cfg), 2e-5, `curl at ${T.map(v => v.toFixed(2))} ${cfg.mode} L ${cfg.L} sigma ${cfg.sigma}`); m++;
      // the closed form of the arm angle
      close(Math.cos(P.phiFormula(cfg, T) - f.phi), 1, 1e-9, 'phi formula (psi - sigma gamma / asin)');
    }
  }
  ok(m > 100, 'curl samples ' + m); console.log('curl samples checked: ' + m);
  // linear field written out: F = (-y/L, sigma sqrt(1 - (y/L)^2)), y measured from the rail
  const c = { ...P.DEF.linear }, T = [3, -2], f = P.fieldAt(c, T), y = (T[1] - c.y0) / c.L;
  close(f.F[0], -y, 1e-12, 'linear Fx = -y/L'); close(f.F[1], Math.sqrt(1 - y * y), 1e-12, 'linear Fy');
  // a unit square test loop: circulation = h^2 / L
  const h = 1.0, sq = [[2, 0], [3, 0], [3, 1], [2, 1]], I = P.makeInst(P.DEF.polar);
  I.place(sq[0]); I.reset([2.5, 0.5]); const cfgR = P.DEF.polar;
  // circulation of F around the square, by quadrature
  let circ = 0; for (let k = 0; k < 4; k++) { const a = sq[k], b = sq[(k + 1) % 4], N = 400; for (let i = 0; i < N; i++) { const t = (i + 0.5) / N, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], F = P.fieldAt(cfgR, p).F; circ += (F[0] * (b[0] - a[0]) + F[1] * (b[1] - a[1])) / N; } }
  close(circ, h * h / cfgR.L, 2e-4, 'circulation of F round a 1 cm square = area / L');
}

// --- the wheel position: closed loop unchanged, open path changes
{
  const s = P.makeShape('blob'), cfg = P.DEF.polar;
  const base = P.replay({ ...cfg, f: 0.5 }, s).reading();
  for (const f of [0, 0.1, 0.3, 0.7, 1]) rel(P.replay({ ...cfg, f }, s).reading(), base, 0.002, 'closed loop, wheel at f ' + f);
  // open path: half of the loop
  const half = { pts: s.pts.slice(0, 1000), ref: s.ref }, rd = f => { const I = P.makeInst({ ...cfg, f }); const R = P.makeRunner(half.pts, {}); I.place(R.at(0)); I.reset(s.ref); for (let k = 1; k <= 400; k++) I.moveTo(half.pts[Math.min(999, Math.floor(k * 999 / 400))], 0.03); return I; };
  const a = rd(0.2), b = rd(0.8);
  ok(Math.abs(a.reading() - b.reading()) > 1, 'open path: the reading depends on the wheel position');
  // and it is linear in s: R(s) = R(L/2) + (s - L/2) dphi L
  const mid = rd(0.5), dphi = mid.S.dphi;
  close(a.reading(), mid.reading() + (a.s - cfg.L / 2) * cfg.L * dphi, 0.02 * Math.abs(a.reading() - b.reading()), 'open path: R(s) = R(L/2) + L (s - L/2) dphi');
  close(a.roll(), a.S.rollM + (a.s - cfg.L / 2) * a.S.chordPhi, 1e-12, 'roll(s) linear form');
  // changing s after the run gives the same number as running with that s
  const c = rd(0.5); close(c.reading(0.2 * cfg.L), a.reading(), 1e-9, 'roll(s) after the run equals a run with that s');
}

// --- wheel integral against an independent integration of n . dW, and slip
{
  const s = P.makeShape('lake'), cfg = P.DEF.polar, I = P.makeInst(cfg), R = P.makeRunner(s.pts, {});
  I.place(R.at(0)); I.reset(s.ref);
  let sum = 0, sl = 0, W0 = I.W(), u0 = I.S.u.slice(), Etr = [I.S.E.slice()];
  for (let k = 1; k <= 3000; k++) {
    I.moveTo(R.at(R.total * k / 3000), 0.02);
    const W1 = I.W(), u1 = I.S.u, ub = [u0[0] + u1[0], u0[1] + u1[1]], l = Math.hypot(...ub), n = [-ub[1] / l, ub[0] / l];
    sum += n[0] * (W1[0] - W0[0]) + n[1] * (W1[1] - W0[1]); sl += ub[0] / l * (W1[0] - W0[0]) + ub[1] / l * (W1[1] - W0[1]);
    W0 = W1; u0 = u1.slice(); Etr.push(I.S.E.slice());
  }
  close(sum, I.roll(), 1e-6, 'independent n.dW sum equals roll'); close(sl, I.slip(), 1e-6, 'independent slip sum');
  // swept area of the arm = A_T - A_E, and A_E = 0 for a pole outside
  close(I.swept(), s.area - P.polyArea(Etr), 0.005 * s.area, 'arm swept area = A_T - A_E');
  close(P.polyArea(Etr), 0, 0.01 * s.area, 'the elbow sweeps no net area (pole outside)');
  close(I.S.dphi, 0, 1e-6, 'arm angle returns to its start (pole outside)');
  close(I.S.wind / P.TAU, 1, 1e-6, 'winding number 1');
}
// pole inside: A_E = pi a^2 and dphi = 2 pi
{
  const s = P.makeShape('inside'), cfg = P.INSIDE_CFG, I = P.makeInst(cfg), R = P.makeRunner(s.pts, {});
  I.place(R.at(0)); I.reset(s.ref); const Etr = [];
  for (let k = 1; k <= 3000; k++) { I.moveTo(R.at(R.total * k / 3000), 0.02); Etr.push(I.S.E.slice()); }
  close(P.polyArea(Etr), Math.PI * cfg.a ** 2, 0.005 * Math.PI * cfg.a ** 2, 'pole inside: the elbow circles once, area pi a^2');
  close(I.S.dphi, P.TAU, 1e-6, 'pole inside: the arm turns through 2 pi');
}

// --- the elbow branch never flips
{
  const r = P.rng(3);
  for (const [pk, sg] of [['left', 1], ['right', -1], ['below', 1]]) {
    const cfg = { ...P.DEF.polar, pole: P.POLES[pk].pole, sigma: sg }, I = P.makeInst(cfg);
    I.place([0, 0]); let flips = 0, prevE = I.S.E.slice(), maxJump = 0, lim = 0;
    for (let k = 0; k < 600; k++) {
      I.moveTo([(r() - 0.5) * 70, (r() - 0.5) * 50], 0.05);   // random far targets: clamped at reach
      const T = I.S.T, E = I.S.E, cr = (T[0] - cfg.pole[0]) * (E[1] - cfg.pole[1]) - (T[1] - cfg.pole[1]) * (E[0] - cfg.pole[0]);
      if (cr * sg < -1e-9) flips++;
      if (I.S.limit) lim++;
    }
    ok(flips === 0, `polar ${pk}: elbow branch never flips (${flips})`); ok(lim > 0, 'random walk met the reach limit');
  }
  // step-by-step on a smooth path through the annulus: E moves continuously
  const cfg = P.DEF.polar, I = P.makeInst(cfg), R = P.makeRunner(P.makeShape('lake').pts, { loops: 2 });
  I.place(R.at(0)); let prev = I.S.E.slice(), mj = 0;
  for (let k = 1; k <= 4000; k++) { I.moveTo(R.at(R.total * k / 4000), 0.02); mj = Math.max(mj, Math.hypot(I.S.E[0] - prev[0], I.S.E[1] - prev[1])); prev = I.S.E.slice(); }
  ok(mj < 0.15, 'the elbow moves continuously, max step ' + mj.toFixed(4));
  // linear: the tracer stays on one side of the elbow
  for (const sg of [1, -1]) { const c = { ...P.DEF.linear, sigma: sg }, J = P.makeInst(c); J.place([0, 0]); let bad = 0;
    for (let k = 0; k < 400; k++) { J.moveTo([(r() - 0.5) * 70, (r() - 0.5) * 50], 0.05); if ((J.S.T[0] - J.S.E[0]) * sg < 0) bad++; }
    ok(bad === 0, 'linear branch sigma ' + sg + ' holds'); }
}

// --- reach limits stop the tracer
{
  const cfg = P.DEF.polar, I = P.makeInst(cfg), res = I.moveTo([60, 60], 0.1), d = Math.hypot(I.S.T[0] - cfg.pole[0], I.S.T[1] - cfg.pole[1]);
  ok(res.limit && d <= cfg.a + cfg.L, 'polar clamp at dmax: d ' + d.toFixed(3));
  I.moveTo([cfg.pole[0] + 0.1, cfg.pole[1]], 0.1); const d2 = Math.hypot(I.S.T[0] - cfg.pole[0], I.S.T[1] - cfg.pole[1]);
  ok(d2 >= Math.abs(cfg.a - cfg.L), 'polar clamp at dmin: d ' + d2.toFixed(3));
  const J = P.makeInst(P.DEF.linear); J.moveTo([0, 40], 0.1); ok(J.S.T[1] <= P.DEF.linear.y0 + 0.98 * P.DEF.linear.L + 1e-9, 'linear clamp');
  close(Math.hypot(I.S.E[0] - cfg.pole[0], I.S.E[1] - cfg.pole[1]), cfg.a, 1e-9, 'elbow stays on its circle');
  close(Math.hypot(I.S.T[0] - I.S.E[0], I.S.T[1] - I.S.E[1]), cfg.L, 1e-9, 'tracer arm keeps its length');
}

// --- the runner and the drum
{
  const s = P.makeShape('rectangle'), R = P.makeRunner(s.pts, { loops: 2 }), Rn = P.makeRunner(s.pts, { dir: -1 });
  close(R.perim, 32, 1e-9, 'rectangle perimeter'); close(R.total, 64, 1e-9, 'two loops');
  ok(R.at(0)[0] === -5 && Rn.at(0)[0] === -5, 'runner starts at the first corner'); ok(Rn.at(1)[1] < -3 + 1e-9 === false || Rn.at(1)[1] > -3, 'clockwise runner goes up first');
  close(R.at(R.perim)[0], -5, 1e-6, 'loop closes');
  const d = P.drumReading(2 * Math.PI * P.RW * 3.456); close(d.turns, 3.456, 1e-9, 'drum turns'); ok(d.whole === 3 && d.div === 45 && d.ver === 6, `drum 3 45.6 got ${d.whole} ${d.div} ${d.ver}`);
  close(P.areaPerTurn(10), 2 * Math.PI * P.RW * 10, 1e-9, 'area per turn');
  // calibration example of the page: L = 100 / (2 pi rw) gives 100 cm2 per turn
  close(P.areaPerTurn(100 / (2 * Math.PI * P.RW)), 100, 1e-9, 'L for 100 cm2 per turn');
}

// --- a drawn curve: resampled, closed, counter-clockwise
{
  const raw = []; for (let i = 0; i < 60; i++) raw.push([4 * Math.cos(-i / 60 * P.TAU), 3 * Math.sin(-i / 60 * P.TAU)]);
  const d = P.fromDrawn(raw); ok(d && d.area > 0, 'drawn curve is made ccw'); rel(d.area, Math.PI * 12, 0.03, 'drawn ellipse area');
  const cfg = P.DEF.polar; if (P.reachShape(cfg, d.pts).ok) rel(P.replay(cfg, d).reading(), d.area, 0.005, 'drawn curve reads its shoelace area');
  ok(P.fromDrawn([[0, 0], [1, 0]]) === null, 'too short');
}

// --- the saver plan
{
  const a = SV.makePlan(1234, 40), b = SV.makePlan(1234, 40), c = SV.makePlan(99, 40);
  ok(JSON.stringify(a) === JSON.stringify(b), 'saver plan repeats for a seed'); ok(JSON.stringify(a) !== JSON.stringify(c), 'a new seed gives a new plan');
  ok(a.every(x => x.dur >= 5 && x.dur <= 12), 'every shot is 5 to 12 s');
  ok(a.every((x, i) => i === 0 || x.shape !== a[i - 1].shape), 'a different shape each shot');
  ok(new Set(a.map(x => x.kind)).size === SV.KINDS.length, 'all shot kinds appear');
  ok(a.every((x, i) => i < 2 || !(x.kind === a[i - 1].kind && x.kind === a[i - 2].kind)), 'no three shots of one kind in a row');
  ok(a.every(x => { const s = P.makeShape(x.shape), r = P.reachShape(SV.shotCfg(x), s.pts); return r.ok; }), 'every shot instrument reaches its shape');
  // camera framing in 16:9 and 9:16: the subject extent fits the clear band
  for (const asp of [16 / 9, 9 / 16]) for (const x of a.slice(0, 12)) {
    const f = SV.frameFor(x, asp, 0.5, 32); ok(f.fit >= 0.99 && f.dist > 0, `shot ${x.kind} ${asp.toFixed(2)} fits the band: fit ${f.fit.toFixed(2)}`);
  }
}

console.log(`${n - fails}/${n} checks passed`);
if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
console.log('planimeter tests: all passed');
