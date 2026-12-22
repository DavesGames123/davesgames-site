// ============================================================================
//  STIRLING ENGINE  ·  tests.mjs — node tests.mjs
// ────────────────────────────────────────────────────────────────────────────
//  Checks engine.js for each layout, over the full phase range:
//    rods ........ every connecting rod keeps its length at every angle
//    clearance ... no piston or displacer hits a head, a floor or another part
//    phase ....... the displacer reaches the top of its stroke alpha before
//                  the power piston does
//    cycle ....... positive work at 90°, less work at the ends of the range,
//                  efficiency = Carnot (exact in the Schmidt model)
//    processes ... the crank meets the four processes in the Stirling order
//    gas field ... flow.js holds the model's mass in each space over a turn,
//                  and its flow between spaces has the model's sign
// ============================================================================
import { makeEngine, sliderCrank, D, TC, PHASE_MIN, PHASE_MAX } from './engine.js';
import { makeLayout, layout, muAt, locate, density, flux, tagSpeed } from './flow.js';

let pass = 0, fail = 0;
const ok = (c, name, info = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); };

for (const id of ['gamma', 'beta']) {
  const E = makeEngine(id), g = E.g, d = g.disp, p = g.pow;
  console.log(`\n── ${g.name} ──`);
  // rods
  let err = 0;
  for (let t = 0; t < 360; t++) for (const [r, l] of [[d.r, d.l], [p.r, p.l]]) {
    const k = sliderCrank(r, l, t * D);
    err = Math.max(err, Math.abs(Math.hypot(k.y - k.py, k.pz) - l));
  }
  ok(err < 1e-9, 'rods keep their length', `max error ${err.toExponential(1)} mm`);
  // clearances
  let top = 1e9, bot = 1e9, pw = 1e9, lug = 1e9;
  for (let al = PHASE_MIN; al <= PHASE_MAX; al += 2) for (let t = 0; t < 360; t += 1) {
    const k = E.kin(t * D, al * D);
    top = Math.min(top, d.head - k.dispTop);
    if (E.beta) {
      bot = Math.min(bot, k.dispBottom - k.crown);
      lug = Math.min(lug, (k.pin + p.pinToBottom) - (k.clevis + 5));     // clevis under the piston skirt
    } else {
      bot = Math.min(bot, k.dispBottom - d.floor);
      pw = Math.min(pw, p.head - k.crown);
    }
  }
  ok(top >= 3, 'displacer clears the hot head', `${top.toFixed(2)} mm`);
  ok(bot >= 3, E.beta ? 'displacer clears the piston crown' : 'displacer clears the cold plate', `${bot.toFixed(2)} mm`);
  if (E.beta) ok(lug >= 0.5, 'rod clevis clears the piston skirt', `${lug.toFixed(2)} mm`);
  else ok(pw >= 2, 'power piston clears its head', `${pw.toFixed(2)} mm`);
  // phase: crank angle of the top of each stroke
  for (const al of [60, 90, 120]) {
    let td = 0, tp = 0, yd = -1e9, yp = -1e9;
    for (let t = 0; t < 3600; t++) { const k = E.kin(t / 10 * D, al * D); if (k.clevis > yd) { yd = k.clevis; td = t / 10; } if (k.pin > yp) { yp = k.pin; tp = t / 10; } }
    const lead = ((tp - td) % 360 + 360) % 360;
    ok(Math.abs(lead - al) < 0.15, `displacer leads by ${al}°`, `${lead.toFixed(1)}°`);
  }
  // cycle
  const c90 = E.cycle(90 * D, 650), c30 = E.cycle(30 * D, 650), c150 = E.cycle(150 * D, 650);
  ok(c90.W > 0, 'positive work at 90°', `${c90.W.toFixed(3)} J per turn`);
  ok(c30.W < c90.W && c150.W < c90.W, 'less work at 30° and 150°', `${c30.W.toFixed(3)} / ${c150.W.toFixed(3)} J`);
  for (const Th of [400, 650, 900]) {
    const c = E.cycle(90 * D, Th);
    ok(Math.abs(c.eta - (1 - TC / Th)) < 2e-3, `efficiency = Carnot at ${Th} K`, `${c.eta.toFixed(4)} vs ${(1 - TC / Th).toFixed(4)}`);
  }
  const w0 = E.cycle(90 * D, TC + 1e-3).W;
  ok(Math.abs(w0) < 1e-4 * c90.W, 'no work with no temperature difference', `${w0.toExponential(1)} J`);
  // processes in order
  const seq = [];
  for (const q of c90.pts) if (seq[seq.length - 1] !== q.proc) seq.push(q.proc);
  while (seq.length > 1 && seq[0] === seq[seq.length - 1]) seq.pop();
  const s = seq.join(' '), want = 'heat expand cool compress';
  ok((s + ' ' + s).includes(want) && seq.length === 4, 'four processes in Stirling order', s);
  // mass fractions sum to one
  const gs = E.gas(E.kin(1, 90 * D), 650), m = gs.S.reduce((a, q) => a + q.m, 0);
  ok(Math.abs(m - 1) < 1e-12, 'gas masses sum to one', m.toFixed(12));
}
// ── the gas field (flow.js) ────────────────────────────────────────────────
for (const id of ['gamma', 'beta']) {
  const E = makeEngine(id);
  console.log(`\n── ${E.g.name}: gas field ──`);
  const A = makeLayout(), B = makeLayout(), at = { j: 0, s: 0 }, to = { j: 0, s: 0 };
  const N = 320, CELLS = 32, dth = 0.5 * D;
  let massErr = 0, tagErr = 0, trip = 0, badFace = 0, badTag = 0, badReadout = 0, faces = 0, moved = 0;
  for (const al of [60, 90, 120]) for (const Th of [400, 650, 900]) for (let t = 0; t < 360; t += 3) {
    const ga = E.gas(E.kin(t * D, al * D), Th), gb = E.gas(E.kin(t * D + dth, al * D), Th);
    layout(ga, Th, TC, A); layout(gb, Th, TC, B);
    // mass in each space = density summed over the cells of its sheet
    const count = new Array(A.n).fill(0);
    for (let i = 0; i < N; i++) count[locate(A, (i + 0.5) / N, at).j]++;
    for (let j = 0; j < A.n; j++) {
      let m = 0;
      for (let c = 0; c < CELLS; c++) m += density(A, j, (c + 0.5) / CELLS) / CELLS;
      massErr = Math.max(massErr, Math.abs(m - ga.S[j].m) / ga.S[j].m);
      tagErr = Math.max(tagErr, Math.abs(count[j] - N * ga.S[j].m));
      const mu = muAt(A, j, 0.37); locate(A, mu, at);
      trip = Math.max(trip, at.j === j ? Math.abs(at.s - 0.37) : 1);
    }
    // each face between spaces: flux has the sign of the mass the model
    // moves from the hot side to the cold side
    let ha = 0, hb = 0;
    for (let j = 1; j < A.n; j++) {
      ha += ga.S[j - 1].m; hb += gb.S[j - 1].m;
      const model = ha - hb;
      if (Math.abs(model) < 1e-7) continue;
      faces++;
      if (Math.sign(flux(A, B, j, 0, 1)) !== Math.sign(model)) badFace++;
    }
    // main.js readout: hot-side mass rising means "cold -> hot" (flux < 0)
    const dmh = gb.mh - ga.mh, hotFaces = A.kind.indexOf('r');
    if (Math.abs(dmh) > 1e-6 && Math.sign(flux(A, B, hotFaces, 0, 1)) !== -Math.sign(dmh)) badReadout++;
    // a tagged parcel moves the way the field says
    for (let i = 0; i < 40; i++) {
      const mu = (i + 0.5) / 40;
      locate(A, mu, at); locate(B, mu, to);
      const v = tagSpeed(A, B, at.j, at.s, 1);
      const d = to.j === at.j ? to.s - at.s : to.j - at.j;
      if (Math.abs(d) < 1e-6 || Math.abs(v) < 1e-6) continue;
      moved++;
      if (Math.sign(v) !== Math.sign(d)) badTag++;
    }
  }
  ok(massErr < 1e-3, 'field mass per space matches E.gas()', `max relative error ${massErr.toExponential(1)}`);
  ok(tagErr <= 1, 'tracers per space match the mass', `max error ${tagErr.toFixed(2)} of ${N} tracers`);
  ok(trip < 1e-9, 'place -> mass tag -> place', `max error ${trip.toExponential(1)}`);
  ok(faces > 0 && badFace === 0, 'flow between spaces has the model sign', `${badFace} wrong of ${faces}`);
  ok(badReadout === 0, 'field agrees with the gas flow readout', `${badReadout} wrong`);
  ok(moved > 0 && badTag === 0, 'no parcel moves against the field', `${badTag} wrong of ${moved}`);
}
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
