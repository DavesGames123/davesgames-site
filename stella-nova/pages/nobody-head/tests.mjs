// NOBODY, TAKEN APART · node tests.   node stella-nova/pages/nobody-head/tests.mjs
import fs from 'fs';
import * as M from './models.js';
import { edges, readHead, strands } from './head-gpu.js';

let fails = 0;
const check = (name, ok, info = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!ok) fails++; };
{ // optics
  const Y = m => M.luminance(M.skinRGB(m, 0.02, 0.7)), byMel = [0.01, 0.03, 0.08, 0.15, 0.3].map(Y);
  check('1a more melanin is darker', byMel.every((v, i) => !i || v < byMel[i - 1]), byMel.map(v => v.toFixed(3)).join(' > '));
  const rg = [0.002, 0.02, 0.1].map(b => { const c = M.skinRGB(0.02, b, 0.7); return c[0] / c[1]; });
  check('1b more blood is redder', rg[0] < rg[1] && rg[1] < rg[2], rg.map(v => v.toFixed(3)).join(' < '));
  const hi = M.skinRGB(0.02, 0.05, 0.95), lo = M.skinRGB(0.02, 0.05, 0.3);
  check('1c less oxygen shifts the colour away from red', lo[0] / lo[2] < hi[0] / hi[2] && M.hex(lo) !== M.hex(hi), `${M.hex(hi)} at 95% -> ${M.hex(lo)} at 30%`);
  const spec = M.skinSpectrum(0.02, 0.02, 0.7);
  check('1d reflectance is between 0 and 1', spec.length === 31 && spec.every(r => r > 0 && r < 1), `${Math.min(...spec).toFixed(3)} to ${Math.max(...spec).toFixed(3)}`);
}
{ // GGX energy
  let one = 0, two = 0;
  for (const a of [0.15, 0.25, 0.4, 0.55, 0.7]) for (const nv of [0.1, 0.4, 0.8, 1]) {
    const [an, aw] = M.lobeWidths(a);
    one = Math.max(one, M.albedo(a, nv));
    for (const k of [0, 0.5, 1]) two = Math.max(two, k * M.albedo(an, nv) + (1 - k) * M.albedo(aw, nv));
  }
  check('2a one GGX lobe returns at most all the light (F = 1)', one <= 1.005, 'max ' + one.toFixed(4));
  check('2b two lobes return at most all the light (F = 1)', two <= 1.005, 'max ' + two.toFixed(4));
}
{ // hair
  const roots = M.makeRoots(200);
  let off = 0, outside = 0, moved = 0;
  for (const t of [0, 0.3, 1]) {
    const mesh = M.patch(t);
    for (const r of roots) {
      const [A, B, C] = mesh.tri[r.tri].map(i => mesh.v[i]), f = M.rootFrame(mesh, r);
      const n = M.cross(B.map((v, k) => v - A[k]), C.map((v, k) => v - A[k])), l = Math.hypot(...n);
      off = Math.max(off, Math.abs(f.p.reduce((s, v, k) => s + (v - A[k]) * n[k] / l, 0)));
      if (r.b.some(b => b < -1e-12) || Math.abs(r.b[0] + r.b[1] + r.b[2] - 1) > 1e-12) outside++;
      if (t === 1) moved = Math.max(moved, Math.hypot(...f.p.map((v, k) => v - M.rootFrame(M.patch(0), r).p[k])));
    }
  }
  check('3a a barycentric root stays on its triangle', off < 1e-9 && !outside && moved > 5, `off plane ${off.toExponential(1)} mm, moved up to ${moved.toFixed(1)} mm`);
  let err = 0;
  for (const [ang, r, d] of [[0.32, 0.17, 0.1], [0, 0.4, 0.3], [0.785, 0.05, 0], [1.1, 0.8, 0.6]]) {
    const nx = Math.cos(ang), ny = Math.sin(ang), n = 600; let hit = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (Math.abs(((i + 0.5) / n - 0.5) * nx + ((j + 0.5) / n - 0.5) * ny - d) <= r) hit++;
    err = Math.max(err, Math.abs(hit / n / n - M.coverage(d, r, nx, ny)));
  }
  check('3b exact coverage agrees with 360,000 samples', err < 0.003, 'max error ' + err.toFixed(5));
}
{ // blood
  let b = 1, c = 0;
  for (let i = 0; i < 7; i++) { b = M.bloodStep(b, 0, 0.12 / 7); c = M.bloodStep(c, 1, 0.12 / 7); }
  check('4 blood drains faster than it refills', Math.abs(b - Math.exp(-1)) < 1e-9 && c < 1 - b, `after 0.12 s: ${b.toFixed(3)} left, ${c.toFixed(3)} refilled`);
}
{ // soft body
  const body = M.makeBody(), r = M.rng(5);
  let maxOff = 0, finite = true, minArea = 9;
  for (let f = 0; f < 1200; f++) {               // 20 s at 60 steps a second
    if (f < 900 && f % 45 === 0) {
      const i = (body.ny - 1) * body.nx + Math.floor(r() * body.nx), q = body.p[i];
      body.grab = f % 90 === 0 ? { i, x: q.rx + (r() - 0.5) * 3, y: q.ry + (r() - 0.6) * 4 } : null;
    }
    if (f === 900) body.grab = null;
    M.stepBody(body);
    for (const q of body.p) { if (!Number.isFinite(q.x + q.y)) finite = false; maxOff = Math.max(maxOff, Math.hypot(q.x - q.rx, q.y - q.ry)); }
    for (const t of body.tris) minArea = Math.min(minArea, M.areaRatio(body, t));
  }
  const rest = Math.max(...body.p.map(q => Math.hypot(q.x - q.rx, q.y - q.ry)));
  check('5 soft body stable for 20 s and back to rest', finite && maxOff < 6 && rest < 0.05 && minArea > 0, `largest move ${maxOff.toFixed(2)} cells, after release ${rest.toFixed(4)}, smallest area ratio ${minArea.toFixed(2)}`);
}
{ // gaze
  const tl = M.makeTimeline(3, 600);
  const gaps = tl.blinks.slice(1).map((b, i) => b - tl.blinks[i]).sort((a, b) => a - b), med = gaps[gaps.length >> 1];
  check('6a blink gap median near 6.2 s', med > 4.8 && med < 7.6, med.toFixed(2) + ' s over ' + gaps.length);
  let ok = true; for (let t = 0; t < 600; t += 0.01) { const g = M.gazeAt(tl, t); if (!(g.lid >= 0 && g.lid <= 1 && Math.abs(g.x) < 30)) ok = false; }
  check('6b lid stays in 0..1 and the gaze in range', ok && M.lidAt(tl, tl.blinks[0] + M.BLINK.close) > 0.999, `${tl.fix.length} fixations`);
}
check('7 passes: shared passes come before the view passes', M.PASSES.findIndex(p => p.view) === M.PASSES.filter(p => !p.view).length, `${M.BAKED.length} baked, ${M.PASSES.length} live`);
{ // the baked head
  const f = fs.readFileSync(new URL('head.bin', import.meta.url)), h = readHead(f.buffer.slice(f.byteOffset, f.byteOffset + f.length)), d = new DataView(h.verts.buffer, h.verts.byteOffset);
  let bad = 0, low = 1; for (let i = 0; i < h.nv; i++) { const n = [12, 13, 14].map(k => d.getInt8(20 * i + k) / 127), l = Math.hypot(...n); if (Math.abs(l - 1) > 0.02) bad++; low = Math.min(low, d.getUint16(20 * i + 6, true) / 65535); }
  check('9 head.bin: indices in range, unit normals, two eyes', h.index.length === h.ni && h.index.every(i => i < h.nv) && !bad && h.eyes.length === 2, `${h.nv} vertices, ${h.ni / 3} triangles, least open sky ${low.toFixed(3)}`);
  const s = strands(h), n = s.length / 16, kinds = [0, 0, 0, 0]; let off = 0;
  for (let i = 0; i < n; i++) {
    const o = 16 * i; kinds[s[o + 3]]++;
    if (![0, 1, 2].every(k => s[o + k] >= h.low[k] - 0.2 && s[o + k] <= h.low[k] + h.span[k] + 0.2) || !(s[o + 7] > 0 && s[o + 7] < 1.5)) off++;
  }
  check('10 hair: each strand is rooted on the head and shorter than 1.5 cm; scalp, stubble, brows and lashes are there', !off && kinds.every(k => k > 100), `${n} strands, ${kinds.join(' ')}, ${off} bad`);
}
{ // page
  const at = f => new URL(f, import.meta.url), html = fs.readFileSync(at('index.html'), 'utf8'), js = fs.readFileSync(at('main.js'), 'utf8');
  const ids = [...js.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]), missing = ids.filter(i => !html.includes(`id="${i}"`));
  check('8a every id in main.js is in index.html', !missing.length, `${new Set(ids).size} ids ${missing.join(' ')}`);
  check('8b files exist; layers.jpg is at most 200 KB', ['layers.jpg', 'ours.jpg', 'head.bin', 'skin.webp', 'relief.webp', 'LICENSE', 'style.css', 'main.js'].every(f => fs.existsSync(at(f))) && fs.statSync(at('layers.jpg')).size <= 200 * 1024, fs.statSync(at('layers.jpg')).size + ' B');
}
{ // the pace of Plate 1: the code of main.js with a slow GPU that is not real
  const js = fs.readFileSync(new URL('main.js', import.meta.url), 'utf8'), code = js.slice(js.indexOf('const head = {'), js.indexOf('function noGPU(why) {')), wait = ms => new Promise(r => setTimeout(r, ms));
  let busy = false, overlap = 0, n = 0, frame = 0, last = '';
  const canvas = { clientWidth: 1100, clientHeight: 825 }, { head, headDraw } = new Function('$', 'window', 'document', 'requestAnimationFrame', code + 'return { head, headDraw };')(id => id === 'head' ? canvas : {}, {}, {}, f => setTimeout(f, 1));
  head.ctx = { getCurrentTexture: () => ({ createView() {} }) };
  head.gpu = { draw(v, o) { overlap += busy; busy = true; n++; const k = JSON.stringify(o); if (k !== last) { last = k; frame = 0; } return ++frame < 5; }, idle: async () => { await wait(30); busy = false; } };
  headDraw(); await wait(60); const hidden = n; head.seen = true;
  for (let i = 0; i < 40; i++) { head.yaw = i; headDraw(); await wait(16); }
  const slow = head.slow, small = canvas.width; await wait(700); const done = n; await wait(200);
  check('11 pace: nothing off screen, one frame at a time, smaller when slow, full size and quiet at rest', !hidden && !overlap && slow === 3 && small < 600 && canvas.width === 1100 && n === done && frame === 5, `level ${slow}, ${small} then ${canvas.width} pixels wide, ${overlap} overlaps`);
}
{ // the mesh of stage 1: edges of the model, no diagonals of its quads
  const m = readHead(fs.readFileSync(new URL('head.bin', import.meta.url)).buffer.slice(0)), e = edges(m), n = e.length / 16, bold = Array.from({ length: n }, (_, i) => e[16 * i + 3]).filter(Boolean).length;
  let longest = 0; for (let i = 0; i < n; i++) longest = Math.max(longest, Math.hypot(e[16 * i] - e[16 * i + 4], e[16 * i + 1] - e[16 * i + 5], e[16 * i + 2] - e[16 * i + 6]));
  check('12 mesh: about two edges for each quad, about half of them bold, no edge longer than 3 cm', Math.abs(n / (m.ni / 6) - 2) < 0.15 && bold / n > 0.35 && bold / n < 0.65 && longest < 3, `${n} edges, ${bold} bold, longest ${longest.toFixed(2)} cm`);
}
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
