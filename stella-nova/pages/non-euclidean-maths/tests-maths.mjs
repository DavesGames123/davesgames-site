// ============================================================================
//  NON-EUCLIDEAN MATHS  ·  tests-maths.mjs
//  node tests-maths.mjs   (no packages needed)
//    markup   guards, wishlist, [hidden] rule, fonts, MathJax loader, credit, ids, links, images
//    maths    maths.js against world.js link(), holonomy, hop ladder, relevel
//    numbers  the figures quoted in index.html against renders/stats.json
//    imports  main.js and maths.js load in node
// ============================================================================
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { World, space, link, mirror, m4p, I3 } from '../non-euclidean/world.js';
import { buildSpace } from '../non-euclidean/spaces.js';
import { Player } from '../non-euclidean/physics.js';
import { makeScene, trace } from '../non-euclidean-v2/engine/trace.js';
import * as MM from './maths.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = s => console.log('\n' + s);
const html = readFileSync(path.join(HERE, 'index.html'), 'utf8');
const css = readFileSync(path.join(HERE, 'style.css'), 'utf8');
const js = readFileSync(path.join(HERE, 'main.js'), 'utf8');
const stats = JSON.parse(readFileSync(path.join(HERE, 'renders/stats.json'), 'utf8'));

section('markup');
const gi = html.indexOf('gpu-guard.js'), wi = html.indexOf('wishlist.js'), si = html.indexOf('stats-beacon.js');
ok(gi > 0 && gi < wi && wi < si, 'guard, wishlist, stats-beacon in order');
ok(css.includes('[hidden]{display:none!important}'), '[hidden] rule in style.css');
ok(!/body\s*\{[^}]*overflow-x/.test(css) && /html\s*\{[^}]*overflow-x:hidden/.test(css), 'overflow-x on html only');
ok(!/Playfair|Cormorant|JetBrains|katex/i.test(html + css + js), 'no banned fonts, no KaTeX');
ok(js.includes("lib/sci-math.js") && html.includes('../../lib/sci.css'), 'MathJax SVG through lib/sci-math.js and sci.css');
ok(/HackerPoet\/NonEuclidean/.test(html) && /MIT/.test(html) && /no code is taken/i.test(html), 'credit: HackerPoet/NonEuclidean, MIT, no code taken');
const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
ok(new Set(ids).size === ids.length, 'ids are unique');
for (const m of js.matchAll(/\$\('([a-zA-Z-]+)'\)/g)) if (!ids.includes(m[1])) ok(false, 'main.js binds #' + m[1]);
ok([...js.matchAll(/\$\('([a-zA-Z-]+)'\)/g)].every(m => ids.includes(m[1])), 'every id main.js binds is in index.html');
ok(['a-yaw', 'b-yaw', 's', 'twist', 'px', 'py', 'pz'].every(i => ids.includes(i)), 'the seven map sliders exist');
// elements with the hidden attribute must not get a display rule (none here)
ok(!/\shidden[\s>]/.test(html), 'no hidden-attribute elements');
const heads = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map(m => m[1]);
console.log('       sections: ' + heads.join(' | '));
ok(heads.length === 10, 'ten h2 sections (nine topics and the credit)');
const tex = [...html.matchAll(/data-tex="([^"]+)"/g)].map(m => m[1]);
ok(tex.some(t => t.includes('F_b') && t.includes('R_z') && t.includes('FLIP') && t.includes('F_a^{-1}')), 'M = F_b S Rz FLIP F_a^-1 present');
ok(tex.some(t => t.includes('sacc')) && tex.some(t => t.includes('M_a^{-1}')) && tex.some(t => t.includes('H=M_{a_n}')) && tex.some(t => t.includes('3+4')), 'sacc, inverse pair, holonomy and relevel formulas present');
ok(tex.length >= 12, tex.length + ' TeX boxes');
// every TeX box balances braces and \begin/\end
ok(tex.every(t => (t.match(/\{/g) || []).length === (t.match(/\}/g) || []).length && (t.match(/\\begin/g) || []).length === (t.match(/\\end/g) || []).length), 'TeX braces and environments balance');
for (const m of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
  const u = m[1]; if (/^(https?:|mailto:)/.test(u)) continue;
  ok(existsSync(path.join(HERE, u)), 'link target exists: ' + u);
}
for (const m of html.matchAll(/<img src="([^"]+)" width="(\d+)" height="(\d+)" alt="([^"]+)"/g)) {
  const buf = readFileSync(path.join(HERE, m[1]));
  ok(buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP', m[1] + ' is WebP');
  // VP8 canvas size: bytes 26..29 for lossy
  const w = buf.readUInt16LE(26) & 0x3fff, h = buf.readUInt16LE(28) & 0x3fff;
  ok(w === +m[2] && h === +m[3], `${m[1]} size ${w}x${h} matches the width/height attributes`);
}

section('maths');
// random portals; compare maths.js with world.js link() on M, s and image points
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let worst = 0, worstS = 0, cases = 0;
for (let i = 0; i < 300; i++) {
  const W = new World('t', 't'), S = space(W);
  const yawA = (rnd() - 0.5) * 2 * Math.PI, yawB = (rnd() - 0.5) * 2 * Math.PI;
  const ca = [rnd() * 20 - 10, rnd() * 4, rnd() * 20 - 10], cb = [rnd() * 20 - 10, rnd() * 4, rnd() * 20 - 10];
  const hwA = 0.5 + rnd() * 2, hwB = 0.25 + rnd() * 4, tw = (rnd() - 0.5) * 2 * Math.PI;
  const na = [Math.sin(yawA), 0, Math.cos(yawA)], nb = [Math.sin(yawB), 0, Math.cos(yawB)];
  const A = S.portal(ca, na, hwA * 2, 2), B = S.portal(cb, nb, hwB * 2, 2);
  link(A, B, { twist: tw });
  const fa = MM.frameFromYaw(ca, yawA), fb = MM.frameFromYaw(cb, yawB), mine = MM.portalMap(fa, hwA, fb, hwB, tw);
  for (let k = 0; k < 16; k++) worst = Math.max(worst, Math.abs(mine.M[k] - A.M[k]));
  worstS = Math.max(worstS, Math.abs(mine.s - A.s));
  for (let k = 0; k < 3; k++) {
    const p = [rnd() * 30 - 15, rnd() * 6, rnd() * 30 - 15], q1 = MM.applyMap(mine.M, p), q2 = m4p(A.M, p);
    for (let j = 0; j < 3; j++) worst = Math.max(worst, Math.abs(q1[j] - q2[j]));
  }
  // inverse pair: M_b M_a = I
  const inv = MM.mul4(B.M, A.M);
  for (let k = 0; k < 16; k++) worst = Math.max(worst, Math.abs(inv[k] - MM.I4[k]));
  worstS = Math.max(worstS, Math.abs(A.s * B.s - 1), Math.abs(A.twist + B.twist));
  cases++;
}
console.log(`       ${cases} random pairs: max |M - link().M| = ${worst.toExponential(2)}, max s error = ${worstS.toExponential(2)}`);
ok(worst < 1e-9 && worstS < 1e-9, 'maths.js portalMap equals world.js link() to 1e-9 (and M_b M_a = I)');

// the widget state (mapState) equals link() for the page's own portals
{
  const { mapState } = await import('./main.js');
  const v = { aYaw: 30, bYaw: -140, sLog: -0.8, twist: 40, px: 0.5, py: 0.4, pz: 1.5 };
  const st = mapState(v), W = new World('w', 'w'), S = space(W);
  const A = S.portal(st.a.c, st.a.n, 2, 2), B = S.portal(st.b.c, st.b.n, 2 * st.s, 2 * st.s);
  link(A, B, { twist: 40 * Math.PI / 180 });
  let e = 0; for (let k = 0; k < 16; k++) e = Math.max(e, Math.abs(st.M[k] - A.M[k]));
  const q = m4p(A.M, st.p); for (let j = 0; j < 3; j++) e = Math.max(e, Math.abs(q[j] - st.q[j]));
  ok(e < 1e-9, `slider state equals link() (error ${e.toExponential(2)})`);
  ok(Math.abs(st.lb[2] - st.s * v.pz) < 1e-9, 'the image of a point behind a by d is s*d in front of b');
  const mm = Math.max(...st.lb.map(Number.isFinite).map(x => x ? 0 : 1)); ok(mm === 0, 'finite local coordinates');
}

// mirror: reflection with det -1 and M^2 = I
{
  const W = new World('m', 'm'), S = space(W), P = S.portal([1, 2, 3], [0, 0, 1], 2, 2); mirror(P);
  const sq = MM.mul4(P.M, P.M);
  ok(sq.every((x, i) => Math.abs(x - MM.I4[i]) < 1e-9), 'a mirror is its own inverse');
}

// holonomy of the real spaces against the numbers on the page
for (const [n, seedN, key] of [[2, 1, 'corners2'], [3, 6, 'corners3'], [5, 4, 'corners5']]) {
  const w = buildSpace('three-corners', seedN);
  const h = MM.holonomy(Array.from({ length: n }, (_, k) => w.portals[2 * k + 1].M));
  const want = ((n * 90 + 180) % 360) - 180;       // 90 degrees per corner
  const got = h.yaw * 180 / Math.PI;
  ok(w.portals.length / 2 === n && Math.abs(((got - want + 540) % 360) - 180) < 1e-6 && !h.trivial && Math.abs(h.scale - 1) < 1e-9, `three corners n=${n}: yaw ${got.toFixed(1)} deg = ${n} x 90 mod 360, scale 1`);
  ok(Math.abs(stats.holonomy[key].yawDeg - got) < 1e-2, `stats.json ${key} yaw matches`);
}
{
  const w = buildSpace('droste-room', 1), far = w.portals.find(p => p.n[2] < 0), h = MM.holonomy([far.M]);
  ok(Math.abs(h.scale - far.s) < 1e-9 && Math.abs(h.yaw) < 1e-9, `droste holonomy is a pure scale ${h.scale.toFixed(4)}`);
  const hp = buildSpace('pocket-hut', 1), hh = MM.holonomy([hp.portals[0].M, hp.portals[1].M]);
  ok(hh.trivial, 'pocket hut there-and-back holonomy is the identity');
  // hop ladder against the real tracer: scale after k hops is s^k
  const sc = makeScene(w), sp = w.spawn.p, r = trace(sc, [sp[0], 1.6, sp[2]], [0, 0, 1], { maxHops: 3 });
  ok(r.kind === 'hops' && Math.abs(r.s - far.s ** 4) < 1e-9, `trace(): after 4 portal crossings s = ${r.s.toFixed(5)} = k^4`);
  const r2 = trace(sc, [sp[0], 1.6, sp[2]], [0, 0, 1], { maxHops: 16 });
  ok(r2.hops === 16 && r2.kind === 'hops', 'a ray straight down the Droste Room hits the hop limit');
  // dist: a ray that crosses once: distance = t0 + t1 / s
  const o = [sp[0], 1.6, sp[2]], r1 = trace(sc, o, [0, 0, 1], { maxHops: 1, maxDist: 1e6 });
  const lad = MM.hopLadder(far.s, 1, 3);
  ok(Math.abs(lad[1].sacc - far.s) < 1e-12 && Math.abs(lad[1].metres - 3 / far.s) < 1e-12 && r1.kind === 'hops', 'hopLadder: sacc_1 = s, metres = t / sacc');
}
{
  // dist from trace() equals t0 + t1/s on a ray that hits a wall after one hop
  const w = buildSpace('droste-room', 1), sc = makeScene(w), far = w.portals.find(p => p.n[2] < 0), sp = w.spawn.p;
  const o = [sp[0], 1.6, sp[2]], d0 = [0.04, 0.005, 1], dl = Math.hypot(...d0), d = d0.map(x => x / dl);
  const r = trace(sc, o, d, { maxHops: 16 });
  // replay the portal hops by hand with maths.js: dist = sum t_k / sacc_k
  let p = o.slice(), dir = d.slice(), sacc = 1, dist = 0, hops = 0;
  for (; hops < 16; hops++) {
    const t = (far.c[2] - p[2]) / dir[2], x = p[0] + dir[0] * t, y = p[1] + dir[1] * t;
    if (!(dir[2] > 0 && Math.abs(x - far.c[0]) < far.hw && Math.abs(y - far.c[1]) < far.hh)) break;
    dist += t / sacc; p = MM.applyMap(far.M, [x, y, p[2] + dir[2] * t]);
    dir = MM.applyDir(far.M, dir).map(v => v / far.s); sacc *= far.s;
  }
  ok(r.kind === 'prim' && r.hops === hops && hops >= 1, `hand replay and trace() agree on ${hops} hops, then a solid`);
  ok(Math.abs(r.s - sacc) < 1e-9, `sacc by hand ${sacc.toFixed(5)} = trace().s`);
  ok(Math.abs(r.dist - (dist + r.t / sacc)) < 1e-9, `dist by hand ${(dist + r.t / sacc).toFixed(5)} = trace().dist ${r.dist.toFixed(5)}`);
}
// relevel: maths.js against Player.relevel, frame by frame
{
  const pl = new Player({ p: [0, 0, 0], yaw: 0, s: 1 });
  pl.U = [1, 0, 0]; pl.F = [0, 0, 1];
  let ang = Math.PI / 2, worstR = 0, frames = 0;
  while (ang > 1e-9 && frames < 100) {
    pl.relevel(1 / 60); ang = MM.relevelStep(ang, 1 / 60); frames++;
    worstR = Math.max(worstR, Math.abs(Math.acos(Math.max(-1, Math.min(1, pl.U[1]))) - ang));
  }
  ok(worstR < 1e-6 && frames === 17, `relevel: maths.js matches Player.relevel, finishes in ${frames} frames (err ${worstR.toExponential(1)})`);
}

section('numbers');
const has = t => html.includes(t);
const P = stats.pocketHut;
ok(has(`${P.hutVolume} m³`) && has(`${P.hallWidth} × ${P.hallLength} × ${P.hallHeight} m`) && has(`${Math.round(P.hallVolume)} m³`) && has(`${P.ratio} times`), 'pocket hut volumes and ratio match stats.json');
ok(has(`s</i> = ${stats.droste.k.toFixed(3)}`) && has(`${stats.droste.k.toFixed(3)}`), 'droste factor matches stats.json');
ok(has(`${stats.droste.k16}`), 'the 16th-copy size ' + stats.droste.k16 + ' is quoted');
for (const [key, name] of [['penrose-stairs', 'Penrose Stairs'], ['pocket-hut', 'Pocket Hut'], ['unequal-tunnels', 'Unequal Tunnels']]) {
  const b = stats.bvh[key], row = html.match(new RegExp(`<tr><td>${name}</td>(.*?)</tr>`));
  const cells = row ? [...row[1].matchAll(/<td>([^<]+)<\/td>/g)].map(m => m[1]) : [];
  ok(cells.join(',') === [b.prims, b.islands, b.biggestIsland, b.bvhNodes, b.islandTestsPerRay, b.bvhTestsPerRay].join(','), `BVH table row ${name} matches stats.json`);
  ok(b.bvhTestsPerRay < b.islandTestsPerRay, `${name}: BVH tests fewer shapes than islands`);
}
ok(stats.holonomy.pocketHutThereAndBack.trivial && !stats.holonomy.corners3.trivial, 'stats: hut trivial, three corners not');
ok(has('0.5754'), 'droste holonomy scale 0.5754 quoted');

section('imports');
ok(typeof (await import('./main.js')).drawMap === 'function', 'main.js imports in node (no SyntaxError, no link error)');
ok(typeof MM.portalMap === 'function', 'maths.js imports');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
