// ============================================================================
//  NON-EUCLIDEAN MATHS  ·  render.mjs - makes renders/*.webp and renders/stats.json
// ----------------------------------------------------------------------------
//  node render.mjs   (needs ImageMagick: magick)
//  Pictures come from the CPU tracer (engine/trace.js makeScene + shadeCPU) on
//  v1 spaces from buildSpace. Raw RGB goes to magick on stdin; magick writes
//  WebP. No browser. stats.json holds the numbers the page quotes.
// ============================================================================
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildSpace } from '../non-euclidean/spaces.js';
import { slotTable, primBounds, add, sub, mulv, norm, cross } from '../non-euclidean/world.js';
import { makeScene, shadeCPU, trace } from '../non-euclidean-v2/engine/trace.js';
import { buildBVH } from '../non-euclidean-v2/engine/bvh.js';
import { hitPrim } from '../non-euclidean-v2/engine/prims.js';
import { holonomy } from './maths.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'renders');
mkdirSync(OUT, { recursive: true });

// A camera: eye, forward, up hint, vertical fov in degrees.
function basis(eye, look, fovDeg) {
  const fwd = norm(sub(look, eye)), right = norm(cross(fwd, [0, 1, 0])), up = cross(right, fwd);
  return { eye, fwd, right, up, tf: Math.tan(fovDeg * Math.PI / 360) };
}
// Same pixel rays and tone curve as trace.wgsl fs().
function render(scene, cam, w, h, maxHops = 16) {
  const buf = Buffer.alloc(w * h * 3), asp = w / h, pixAngle = 2 * cam.tf / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w * 2 - 1, v = 1 - (y + 0.5) / h * 2;
    const d = norm(add(add(cam.fwd, mulv(cam.right, u * asp * cam.tf)), mulv(cam.up, v * cam.tf)));
    const c = shadeCPU(scene, cam.eye, d, pixAngle, maxHops);
    for (let k = 0; k < 3; k++) {
      const t = c[k] / (1 + c[k] * 0.35);
      buf[(y * w + x) * 3 + k] = Math.max(0, Math.min(255, Math.round(Math.pow(Math.max(t, 0), 1 / 2.2) * 255)));
    }
  }
  return buf;
}
function save(name, buf, w, h) {
  const r = spawnSync('magick', ['-size', `${w}x${h}`, '-depth', '8', 'rgb:-', '-quality', '80', path.join(OUT, name)], { input: buf });
  if (r.status !== 0) throw new Error('magick failed: ' + r.stderr);
  console.log('wrote', name, w + 'x' + h);
}
// tiles side by side into one buffer
function strip(tiles, w, h) {
  const out = Buffer.alloc(w * tiles.length * h * 3);
  tiles.forEach((t, i) => { for (let y = 0; y < h; y++) t.copy(out, (y * tiles.length + i) * w * 3, y * w * 3, (y + 1) * w * 3); });
  return out;
}

const W = 720, H = 450, stats = {};

// ---- pocket hut: outside, and inside the hall -------------------------------
{
  const world = buildSpace('pocket-hut', 1), sc = makeScene(world);
  // the hut sits at z0 = 8 in slot 0. Stand 5 m away, eye 1.6 m high.
  save('hut-outside.webp', render(sc, basis([0.9, 1.6, 1.5], [0, 1.3, 8], 70), W, H), W, H);
  // inside: the hall is slot 1, x = 400. Stand 6 m in and look back at the door.
  save('hut-hall.webp', render(sc, basis([400 + 3, 1.6, 7], [400, 1.4, 0.5], 75), W, H), W, H);
  const hut = world.prims[1], hutVol = 8 * hut.h[0] * hut.h[1] * hut.h[2];
  const room = world.prims.filter(p => p.c[0] > 300 && p.c[0] < 500);
  const floor = room[0], ceil = room[1];
  const zmax = Math.max(...room.map(p => primBounds(p)[1][2]));
  const hallH = ceil.c[1] - ceil.h[1];                 // inner ceiling height
  const hallW = (floor.h[0] - 0.4), hallL = zmax - 0.4;    // inner half width and length (t = 0.4 wall)
  stats.pocketHut = { hutVolume: +hutVol.toFixed(2), hallWidth: +(2 * hallW).toFixed(2), hallLength: +hallL.toFixed(2), hallHeight: +hallH.toFixed(2),
    hallVolume: +(2 * hallW * hallL * hallH).toFixed(1) };
  stats.pocketHut.ratio = +(stats.pocketHut.hallVolume / stats.pocketHut.hutVolume).toFixed(1);
}

// ---- droste room: nested copies, and the hop limit ---------------------------
{
  const world = buildSpace('droste-room', 1), sc = makeScene(world);
  const sp = world.spawn.p, cam = basis([sp[0], 1.6, sp[2]], [sp[0], 1.7, sp[2] + 10], 70);
  save('droste.webp', render(sc, cam, W, H), W, H);
  const tw = 360, th = 225, hopsList = [0, 1, 2, 4, 16];
  save('hop-limit.webp', strip(hopsList.map(n => render(sc, cam, tw, th, n)), tw, th), tw * hopsList.length, th);
  // the far door (n = -z) maps to the small door; its s is the droste factor
  const far = world.portals.find(p => p.n[2] < 0);
  stats.droste = { k: +far.s.toFixed(4), inverse: +(1 / far.s).toFixed(4), k16: (far.s ** 16).toExponential(1) };
  const r = trace(sc, [sp[0], 1.6, sp[2]], [0, 0, 1], { maxHops: 16 });
  stats.droste.hopsAtCentre = r.hops;
}

// ---- three corners: the corridor that closes after three turns --------------
{
  const world = buildSpace('three-corners', 6), sc = makeScene(world);
  const L = 10, w = 3;
  save('corners-leg.webp', render(sc, basis([0, 1.6, 1.0], [0, 1.4, L + 1], 75), W, H), W, H);
  save('corners-turn.webp', render(sc, basis([-3, 1.6, L + 1.5], [-L - 1.5, 1.3, L + w / 2], 75), W, H), W, H);
  stats.threeCorners = { corners: world.portals.length / 2 };
}

// ---- holonomy of the three-corners loop for 2, 3 and 5 corners; droste; hut ----
{
  const out = {};
  for (const [n, seed] of [[2, 1], [3, 6], [5, 4]]) {
    const world = buildSpace('three-corners', seed);
    if (world.portals.length / 2 !== n) throw new Error('seed ' + seed + ' does not give ' + n + ' corners');
    // portal ids: E_k = 2k, X_k = 2k + 1; the loop crosses X_0 ... X_(n-1)
    const h = holonomy(Array.from({ length: n }, (_, k) => world.portals[2 * k + 1].M));
    out['corners' + n] = { yawDeg: +(h.yaw * 180 / Math.PI).toFixed(3), scale: +h.scale.toFixed(6), trivial: h.trivial };
  }
  const dw = buildSpace('droste-room', 1), far = dw.portals.find(p => p.n[2] < 0);
  const hd = holonomy([far.M]);
  out.droste = { yawDeg: +(hd.yaw * 180 / Math.PI).toFixed(3), scale: +hd.scale.toFixed(6), trivial: hd.trivial };
  const hp = buildSpace('pocket-hut', 1), hu = holonomy([hp.portals[0].M, hp.portals[1].M]);
  out.pocketHutThereAndBack = { yawDeg: +(hu.yaw * 180 / Math.PI).toFixed(3), scale: +hu.scale.toFixed(6), trivial: hu.trivial };
  stats.holonomy = out;
}

// ---- BVH against islands: prim tests per ray on penrose-stairs --------------
{
  const out = {};
  for (const key of ['penrose-stairs', 'pocket-hut', 'unequal-tunnels']) {
    const world = buildSpace(key, 1), prims = world.prims, bvh = buildBVH(prims), isl = slotTable(prims);
    const big = Math.max(...Array.from({ length: isl.n }, (_, k) => isl.slots[k * 8 + 7]));
    const sp = world.spawn.p;
    let tIsl = 0, tBvh = 0, N = 0;
    for (let a = 0; a < 40; a++) for (let b = 0; b < 12; b++) {
      const yaw = a / 40 * Math.PI * 2, pitch = (b / 12 - 0.5) * 1.2;
      const d = norm([Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]), o = [sp[0], sp[1] + 1.6, sp[2]];
      // true nearest hit, for the cut-off
      let best = Infinity;
      for (const p of prims) { const h = hitPrim(p, o, d); if (h && h.t < best) best = h.t; }
      // islands: every prim of each island box entered before the hit
      for (let k = 0; k < isl.n; k++) {
        const s = isl.slots, lo = [s[k * 8], s[k * 8 + 1], s[k * 8 + 2]], hi = [s[k * 8 + 4], s[k * 8 + 5], s[k * 8 + 6]];
        if (enter(lo, hi, o, d, best) < Infinity) tIsl += s[k * 8 + 7];
      }
      // BVH: count prim tests of the near-first walk
      let tmax = best + 1e-6; const L = bvh.list, st = [0];
      while (st.length) {
        const k = st.pop(), [lo, hi, aa, n] = L[k];
        if (enter(lo, hi, o, d, tmax) === Infinity) continue;
        if (n > 0) { tBvh += n; continue; }
        st.push(aa, k + 1);
      }
      N++;
    }
    out[key] = { prims: prims.length, islands: isl.n, biggestIsland: big, bvhNodes: bvh.n, bvhDepth: bvh.depth,
      islandTestsPerRay: +(tIsl / N).toFixed(1), bvhTestsPerRay: +(tBvh / N).toFixed(1) };
  }
  stats.bvh = out;
}
function enter(lo, hi, o, d, tmax) {
  let a = 0, b = tmax;
  for (let i = 0; i < 3; i++) {
    const inv = 1 / (Math.abs(d[i]) < 1e-12 ? 1e-12 : d[i]);
    const t1 = (lo[i] - o[i]) * inv, t2 = (hi[i] - o[i]) * inv;
    a = Math.max(a, Math.min(t1, t2)); b = Math.min(b, Math.max(t1, t2));
  }
  return a <= b ? a : Infinity;
}

writeFileSync(path.join(OUT, 'stats.json'), JSON.stringify(stats, null, 2) + '\n');
console.log(JSON.stringify(stats, null, 1));
