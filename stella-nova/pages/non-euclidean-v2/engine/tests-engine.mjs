// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  engine/tests-engine.mjs - node checks, no GPU
// ----------------------------------------------------------------------------
//  Run: node tests-engine.mjs
//  1 prims: hitPrim of each kind against a marching reference (inside())
//  2 BVH: structure (every live prim once, boxes nest, depth), and nearest /
//    any hit equal to brute force on random scenes of all kinds
//  3 v1 parity: every v1 space, a fan of rays from spawn: the v2 tracer gives
//    the same kind, prim and t as the v1 tracer
//  4 packing: float counts match the WGSL structs   5 WGSL: naga validates
//  6 collide: push-out leaves the sphere clear, reach holds the prim, topAlong
//  7 pattern 5 (book spines): pcg32 equals a BigInt pcg, stripes vary per
//    cell, the stripe fades to the mean at 2 px per cell; WGSL has the same constants
//  8 motion governor (govern.js): skips lower the scale to a floor, calm time
//    brings it back to the ceiling; render.js and blit.wgsl use the scale
//  Prints "N passed, M failed".
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { add, sub, mulv, dot, norm, axisAngle, I3 } from '../../non-euclidean/world.js';
import * as V1 from '../../non-euclidean/trace.js';
import { SPACES, buildSpace } from '../../non-euclidean/spaces.js';
import { KIND, hitPrim, inside, primBounds } from './prims.js';
import { buildBVH, nearestBVH, anyBVH, MAX_DEPTH, FLOATS_NODE } from './bvh.js';
import { makeScene, trace } from './trace.js';
import { FLOATS_MAT2, FLOATS_LIGHT2, FLOATS_PRIM, FLOATS_PORTAL } from './pack.js';
import { pushOut2, topAlong2, reach2 } from './collide.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) pass++; else { fail++; if (fail < 40) console.log('FAIL', msg); } };
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(12345);
const rv = (a = 1) => [(R() * 2 - 1) * a, (R() * 2 - 1) * a, (R() * 2 - 1) * a];
const randRot = () => axisAngle(norm(rv()), R() * Math.PI * 2);
function randPrim(kind, at = [0, 0, 0], s = 1) {
  const h = [0.2 + R() * 1.2, 0.2 + R() * 1.2, 0.2 + R() * 1.2].map(v => v * s);
  if (kind === KIND.SPHERE) h[1] = h[2] = h[0];
  return { kind, c: add(at, rv(0.3 * s)), h, rot: kind === KIND.SPHERE ? I3() : randRot(), mat: 0, ps: 1 };
}

// ---------------------------------------------------------------- 1 prims
{
  const names = Object.keys(KIND);
  for (const kind of Object.values(KIND)) {
    let n = 0, bad = 0, hits = 0, nbad = 0;
    for (let k = 0; k < 400; k++) {
      const p = randPrim(kind);
      const o = add(p.c, mulv(norm(rv()), 3 + R() * 3));
      if (inside(p, o)) continue;
      const d = norm(sub(add(p.c, rv(1.2)), o));
      // reference: march in 5 mm steps, then bisect the first inside step
      let tref = null;
      for (let t = 0; t < 12; t += 0.005) if (inside(p, add(o, mulv(d, t)))) {
        let a = t - 0.005, b = t;
        for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (inside(p, add(o, mulv(d, m)))) b = m; else a = m; }
        tref = b; break;
      }
      const h = hitPrim(p, o, d);
      n++;
      const agree = (h == null && tref == null) || (h && tref != null && Math.abs(h.t - tref) < 1e-4);
      if (!agree) bad++;
      if (h) {
        hits++;
        const q = add(o, mulv(d, h.t));
        // a 0.2 mm probe: steep wedges are thin blades near their sharp edge
        if (Math.abs(Math.hypot(...h.n) - 1) > 1e-6 || dot(h.n, d) > 1e-9 || inside(p, add(q, mulv(h.n, 2e-4))) || !inside(p, sub(q, mulv(h.n, 2e-4)))) nbad++;
      }
    }
    // grazing rays can slip through a 5 mm march: allow 1 in 200
    ok(bad <= Math.ceil(n / 200), `${names[kind]}: ${bad} of ${n} rays disagree with the march`);
    ok(nbad === 0, `${names[kind]}: ${nbad} of ${hits} normals wrong (unit, facing, outside/inside)`);
    ok(hits > n * 0.3, `${names[kind]}: enough hits (${hits}/${n})`);
    // a ray that starts inside sees nothing (v1 rule)
    const p = randPrim(kind);
    ok(hitPrim(p, p.c, norm(rv())) == null, `${names[kind]}: no hit from inside`);
  }
  // capsule along its own axis (the a = 0 branch) and the wedge slope
  const cap = { kind: KIND.CAPSULE, c: [0, 0, 0], h: [0.5, 1, 0.5], rot: I3() };
  const hc = hitPrim(cap, [0, 5, 0], [0, -1, 0]);
  ok(hc && Math.abs(hc.t - 3.5) < 1e-9, 'capsule axis ray hits the top cap at 3.5');
  const wd = { kind: KIND.WEDGE, c: [0, 0, 0], h: [1, 1, 1], rot: I3() };
  const hw = hitPrim(wd, [0, 5, 0.5], [0, -1, 0]);
  ok(hw && Math.abs(hw.t - 5.5) < 1e-9 && hw.n[1] > 0.7 && hw.n[2] > 0.7, 'wedge slope: hit at y = -0.5, normal up and to +z');
  const hb = primBounds({ kind: KIND.CAPSULE, c: [1, 2, 3], h: [0.5, 1, 0.5], rot: I3() });
  ok(hb[0][1] === 0.5 && hb[1][1] === 3.5, 'capsule bounds include the caps');
}

// ---------------------------------------------------------------- 2 BVH
{
  for (const [N, spread] of [[1, 2], [7, 4], [300, 30], [1500, 60]]) {
    const prims = [];
    for (let i = 0; i < N; i++) prims.push(randPrim(i % 5, rv(spread), 0.5 + R()));
    prims.push({ kind: 0, c: [0, 0, 0], h: [0, 0, 0], rot: I3(), ghost: true });   // a ghost stays out
    const t0 = performance.now(), B = buildBVH(prims), ms = performance.now() - t0;
    const leafIds = [];
    let nest = true;
    B.list.forEach(([lo, hi, a, n], k) => {
      if (n > 0) for (let j = a; j < a + n; j++) {
        leafIds.push(B.order[j]);
        const [plo, phi] = primBounds(prims[B.order[j]]);
        if (plo.some((v, i) => v < lo[i] - 1e-9) || phi.some((v, i) => v > hi[i] + 1e-9)) nest = false;
      } else for (const c of [k + 1, a]) { const [clo, chi] = B.list[c]; if (clo.some((v, i) => v < lo[i] - 1e-9) || chi.some((v, i) => v > hi[i] + 1e-9)) nest = false; }
    });
    ok(leafIds.length === N && new Set(leafIds).size === N && !leafIds.includes(N), `BVH ${N}: every live prim in one leaf, ghost in none`);
    ok(B.order.length === N + 1 && B.order[N] === N, `BVH ${N}: order lists the ghost last`);
    ok(nest, `BVH ${N}: child boxes nest in parents`);
    ok(B.depth <= MAX_DEPTH, `BVH ${N}: depth ${B.depth} <= ${MAX_DEPTH}`);
    ok(B.nodes.length === B.n * FLOATS_NODE, `BVH ${N}: flat node array`);
    let same = 0, anySame = 0, rays = 0, hitN = 0;
    for (let k = 0; k < 1500; k++) {
      const o = rv(spread * 1.2), d = norm(rv()), tmax = R() < 0.3 ? 5 + R() * 20 : 1e9;
      let bt = tmax, bi = -1;
      prims.forEach((p, i) => { if (p.ghost) return; const h = hitPrim(p, o, d); if (h && h.t < bt) { bt = h.t; bi = i; } });
      const h = nearestBVH(B, prims, o, d, tmax);
      rays++;
      if ((bi < 0 && !h) || (h && h.prim === bi && h.t === bt)) same++;
      if (bi >= 0) hitN++;
      if (anyBVH(B, prims, o, d, tmax) === (bi >= 0)) anySame++;
    }
    ok(same === rays, `BVH ${N}: nearest = brute force on ${same}/${rays} rays (${hitN} hits)`);
    ok(anySame === rays, `BVH ${N}: any-hit = brute force on ${anySame}/${rays} rays`);
    if (N === 1500) console.log(`  BVH of 1500 prims: ${B.n} nodes, depth ${B.depth}, ${ms.toFixed(0)} ms`);
  }
}

// ---------------------------------------------------------------- 3 v1 parity
{
  let rays = 0, same = 0, spaces = 0;
  for (const [key] of SPACES) for (const seed of [1, 7]) {
    const W = buildSpace(key, seed), S = makeScene(W);
    const sc1 = { prims: W.prims, portals: W.portals, lights: W.lights, mats: W.mats, sky: W.sky, fog: W.fog, ambient: W.ambient };
    const eye = W.spawn.p;
    spaces++;
    for (let i = 0; i < 24; i++) for (let j = 0; j < 9; j++) {
      const yaw = W.spawn.yaw + i / 24 * Math.PI * 2, pit = (j - 4) / 4 * 1.2;
      const d = [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit)];
      const a = V1.trace(sc1, eye, d, { maxHops: 16 }), b = trace(S, eye, d, { maxHops: 16 });
      rays++;
      if (a.kind === b.kind && a.prim === b.prim && (a.t === b.t || Math.abs(a.t - b.t) < 1e-9) && a.path.join() === b.path.join()) same++;
      else if (fail < 5) console.log('  differ', key, seed, i, j, a.kind, a.prim, a.t, '|', b.kind, b.prim, b.t);
    }
  }
  ok(same === rays, `v1 parity: ${same}/${rays} rays equal over ${spaces} space builds`);
}

// ---------------------------------------------------------------- 4 packing vs WGSL, 5 naga
{
  const src = fs.readFileSync(path.join(DIR, 'trace.wgsl'), 'utf8');
  const fields = name => { const m = src.match(new RegExp('struct ' + name + ' \\{([^}]*)\\}')); return m ? (m[1].match(/vec4[fu]/g) || []).length * 4 : -1; };
  ok(fields('Prim') === FLOATS_PRIM, 'Prim struct = FLOATS_PRIM');
  ok(fields('Mat') === FLOATS_MAT2, 'Mat struct = FLOATS_MAT2');
  ok(fields('Portal') === FLOATS_PORTAL, 'Portal struct = FLOATS_PORTAL');
  ok(fields('Light') === FLOATS_LIGHT2, 'Light struct = FLOATS_LIGHT2');
  ok(fields('Node') === FLOATS_NODE, 'Node struct = FLOATS_NODE');
  const naga = path.join(process.env.HOME, '.cargo/bin/naga');
  for (const f of ['trace.wgsl', 'blit.wgsl']) {
    let res = 'ok';
    try { execFileSync(naga, [path.join(DIR, f)], { stdio: 'pipe' }); } catch (e) { res = String(e.stderr || e.message).slice(0, 400); }
    ok(res === 'ok', `naga validates ${f}: ${res}`);
    // Tint rejects mixed && || and mixed bit and arithmetic operators without brackets
    const lines = fs.readFileSync(path.join(DIR, f), 'utf8').split('\n');
    const bad = lines.filter(l => !l.trim().startsWith('//') && /&&/.test(l) && /\|\|/.test(l) && !/\(.*&&.*\)\s*\|\||\|\|\s*\(.*&&.*\)/.test(l));
    ok(bad.length === 0, `${f}: no unbracketed && with || (${bad.length})`);
  }
}
// ---------------------------------------------------------------- 6 collide
{
  const names = Object.keys(KIND);
  for (const kind of Object.values(KIND)) {
    let tests = 0, bad = 0, reachBad = 0, topBad = 0;
    for (let k = 0; k < 300; k++) {
      const p = randPrim(kind), rr = 0.1 + R() * 0.3, q = add(p.c, rv(1.6));
      // sample the surface region: points of the prim must stay within reach and under topAlong
      for (let j = 0; j < 20; j++) {
        const s = add(p.c, rv(2));
        if (!inside(p, s)) continue;
        if (Math.hypot(...sub(s, p.c)) > reach2(p) + 1e-9) reachBad++;
        if (s[1] > topAlong2(p, [0, 1, 0]) + 1e-9) topBad++;
      }
      const h = pushOut2(p, q, rr);
      if (!h) continue;
      tests++;
      const q2 = add(q, mulv(h.n, h.depth + 1e-6));
      // after the push no point of the sphere is inside (probe 26 points on it)
      let hit = false;
      for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) for (const dz of [-1, 0, 1]) {
        if (!dx && !dy && !dz) continue;
        if (inside(p, add(q2, mulv(norm([dx, dy, dz]), rr * 0.999)))) hit = true;
      }
      if (inside(p, q2) || hit) bad++;
    }
    ok(tests > 50 && bad === 0, `${names[kind]}: push-out clears the sphere (${bad} of ${tests} still touch)`);
    ok(reachBad === 0 && topBad === 0, `${names[kind]}: reach and topAlong hold every sampled point (${reachBad}, ${topBad})`);
  }
}
// ---------------------------------------------------------------- 7 pattern 5
{
  const M32 = (1n << 32n) - 1n;
  const pcgRef = v => {
    const st = (BigInt(v) * 747796405n + 2891336453n) & M32;
    const w = (((st >> ((st >> 28n) + 4n)) ^ st) * 277803737n) & M32;
    return Number((w >> 22n) ^ w);
  };
  const ins = [0, 1, 7, 65535, 65536, 65537, 123456789, 4294967295];
  ok(ins.every(v => V1.pcg32(v) === pcgRef(v)), 'pcg32 equals a BigInt reference: ' + ins.map(v => V1.pcg32(v)).join(' '));
  const at = (x, foot) => V1.patternCPU(5, [x, 0.5, 0], [0, 0, 1], 0.045, foot);
  const near = [0, 1, 2, 3, 4, 5, 6, 7].map(k => at((k + 0.5) * 0.045, 0.001));
  ok(new Set(near.map(v => v.toFixed(3))).size >= 6 && Math.min(...near) > 0.3 && Math.max(...near) < 1.25, 'pattern 5: spines vary per cell: ' + near.map(v => v.toFixed(2)).join(' '));
  ok(at(0.0001, 0.001) < at(0.0225, 0.001) * 0.7, 'pattern 5: a dark seam at the cell edge');
  ok(Math.abs(at(0.1, 0.045 * 0.8) - 0.8) < 1e-9, 'pattern 5: the mean 0.8 when a cell is under 1.4 px');
  ok(Math.abs(V1.patternCPU(5, [0, 0.5, 0.1], [1, 0, 0], 0.045, 0.001) - at(0.1, 0.001)) < 1e-9, 'pattern 5: an x face runs its stripes along z');
  const wg = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'trace.wgsl'), 'utf8');
  ok(/kind == 5/.test(wg) && wg.includes('0.62 + 0.6 * h') && wg.includes('smoothstep(0.3, 0.7, foot / ps)') && wg.includes('+ 65536'), 'trace.wgsl pattern 5 uses the constants of patternCPU');
}

// 8 ---------------------------------------------------------------- motion governor
{
  const { createGovernor } = await import('./govern.js');
  const g = createGovernor();
  ok(g.scale === 1, 'governor starts at full scale');
  g.skip(0); const s1 = g.scale;
  ok(s1 < 1 && s1 >= 0.5, 'a skip lowers the scale: ' + s1);
  g.skip(0.1); ok(g.scale === s1, 'a second skip inside the cool time does nothing');
  let t = 0.1;
  for (let i = 0; i < 40; i++) { t += 0.31; g.skip(t); }
  ok(g.scale === 0.5, 'many skips stop at the floor 0.5: ' + g.scale);
  const g2 = createGovernor();
  g2.skip(0); g2.skip(0.4); const low = g2.scale, ceil = g2.ceil;
  ok(ceil < 1 && ceil > low, 'the ceiling sits below the scale that was too much: ' + ceil.toFixed(3));
  t = 0.4; for (let i = 0; i < 60; i++) { t += 1 / 60; g2.drew(t); }
  ok(g2.scale === low, 'no step up within 1.2 s of a skip');
  for (let i = 0; i < 300; i++) { t += 1 / 60; g2.drew(t); }
  ok(Math.abs(g2.scale - ceil) < 1e-9, 'calm time brings the scale to the ceiling: ' + g2.scale.toFixed(3));
  for (let i = 0; i < 60 * 40; i++) { t += 1 / 60; g2.drew(t); }
  ok(g2.ceil === 1 && g2.scale === 1, 'after long calm the ceiling and scale go back to 1');
  const r = fs.readFileSync(path.join(DIR, 'render.js'), 'utf8'), b = fs.readFileSync(path.join(DIR, 'blit.wgsl'), 'utf8');
  ok(/setViewport\(0, 0, sw, sh, 0, 1\)/.test(r) && /gov\.skip\(now\)/.test(r) && /gov\.drew\(now\)/.test(r), 'render.js draws moving frames in the governed viewport');
  ok(/if \(moving\) \{ f\[16\] = sw; f\[17\] = sh; f\[19\] = 0; \}/.test(r), 'moving frames: scaled res and no AO');
  ok(/textureSampleLevel\(acc, smp, min\(uv, hi\), 0\.0\)/.test(b), 'blit.wgsl scales the drawn part up');
  for (const f of ['gpu-check.js', '../gen/gpu-estate.js'])
    ok(/motion: false/.test(fs.readFileSync(path.join(DIR, f), 'utf8')), f + ' keeps the full path (motion: false)');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
