// ============================================================================
//  ESCHER'S PRINT GALLERY  ·  tests.mjs
// ----------------------------------------------------------------------------
//  perl -e 'alarm 200; exec @ARGV' node pages/print-gallery/tests.mjs
//  With NODE_PATH set to a folder with jsdom and mathjax-full 3.2.2 the boot
//  and mathjax groups run; without it they print a skip.
//
//    engine    alpha, the twist and its inverse, the lattices, periodicity,
//              self-similarity of the composed map, the numbers, curvature
//    shader    the GLSL text: version, balance, uniforms, the same constants
//              as engine.js; glslangValidator when it is installed
//    page      ids main.js binds, [hidden] rule, script order, quoted numbers,
//              no image in the page
//    boot      main.js in jsdom with a stub WebGL2 (and again with none, for
//              the CPU fallback): every control, the photo, the saver
//    mathjax   every static and generated TeX string typesets
// ============================================================================
import * as E from './engine.js';
import { FRAG, VERT } from './shader.js';
import { buildShots, pose, KINDS } from './saver.js';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const findReq = mod => {
  for (const d of (process.env.NODE_PATH || '').split(':').filter(Boolean)) {
    try { const req = createRequire(path.join(d, 'x.js')); req.resolve(mod); return req; } catch (e) { /* next */ }
  }
  return null;
};
const html = readFileSync(path.join(HERE, 'index.html'), 'utf8');
const unent = s => s.replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

if (process.argv[2] === 'boot') { await bootChild(process.argv[3]); process.exit(0); }

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = s => console.log('\n' + s);
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const nearC = (a, b, e = 1e-9) => near(a[0], b[0], e) && near(a[1], b[1], e);
let seed = 20260115; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

// ---- engine --------------------------------------------------------------------
section('engine');
{
  const a = E.alphaEscher(), n = E.numbers();
  ok(nearC(a, [1, -Math.log(256) / (2 * Math.PI)]) && nearC(E.alphaOf(1), a), `alpha = (2 pi i + log 256)/(2 pi i) = ${a[0]} ${a[1].toFixed(6)} i`);
  ok(near(a[1], -0.8825424, 1e-7) && near(n.absAlpha, 1.333747, 1e-6) && near(n.argAlphaDeg, -41.42977, 1e-4), '|alpha| = 1.3337, arg alpha = -41.43 degrees');
  ok(near(1 / n.absAlpha, 0.7498, 1e-4), '1/|alpha| = 0.7498, the "about 75 percent" of the Leiden method page');
  ok(near(n.shrink, 22.58, 0.005) && near(n.rotationCwDeg, 157.63, 0.005), `shrink ${n.shrink.toFixed(3)} and clockwise turn ${n.rotationCwDeg.toFixed(3)} degrees (Wikipedia: 22.58 and 157.63)`);
  ok(near(n.L, Math.log(256)) && near(Math.pow(256, 0.25), 4) && E.LEVELS === 4, 'L = log 256 = 5.5452 and q = 256^(1/4) = 4');
  ok(nearC(E.cmul(a, [0, E.TAU]), [Math.log(256), E.TAU]), 'alpha * 2 pi i = 2 pi i + log 256');
  ok(nearC(n.logLambda, E.cdiv([0, E.TAU], a)) && near(n.logLambda[0], -3.11723, 1e-5) && near(n.logLambda[1], 3.53210, 1e-5), 'log lambda = 2 pi i/alpha = -3.1172 + 3.5321 i');
}
{
  let good = 0, back = 0, tot = 0;
  for (let k = 0; k < 400; k++) {
    const r = Math.exp(Math.log(2) + rnd() * 9), t = k % 3 === 0 ? 1 : rnd(), v = [(rnd() - 0.5) * 6, (rnd() - 0.5) * 6];
    if (Math.hypot(v[0], v[1]) < 0.05) continue;
    const z = E.twist(v, t, r), dz = E.droste(z, r);
    if (t === 1 && r === r) {
      // every preimage of z lies over the same point of the torus: the picture takes one value
      for (const n of [-3, 0, 2]) { tot++; const d = E.droste(E.twist(E.untwist(z, 1, r, n), 1, r), r); if (d.j === dz.j && near(d.p[0], dz.p[0], 1e-5) && near(d.p[1], dz.p[1], 1e-5)) good++; }
    }
    let found = false;
    for (let n = -40; n <= 40 && !found; n++) { const w = E.untwist(z, t, r, n); if (nearC(w, v, 1e-8 * Math.max(1, Math.hypot(...v)))) found = true; }
    if (found) back++;
  }
  ok(good === tot && tot > 300, `at t = 1 every branch n of the inverse lands on the same value of D: ${good} of ${tot}`);
  ok(back > 380, `untwist(twist(v)) returns v for some branch n: ${back} of about 400`);
}
{
  // Droste periodicity and the lattice
  let a = 0, b = 0, c = 0, tot = 0;
  for (let k = 0; k < 500; k++) {
    const r = 2 + rnd() * 3000, z = E.cexp([(rnd() - 0.5) * 9, rnd() * 6.2]);
    const d = E.droste(z, r), d2 = E.droste(E.cmul(z, [r, 0]), r);
    const u = E.clog(z);
    const d3 = E.droste(E.cexp([u[0], u[1] + E.TAU]), r), d4 = E.droste(E.cexp([u[0] + Math.log(r), u[1]]), r);
    const same = (p, q) => p.j === q.j && near(p.p[0], q.p[0], 1e-6) && near(p.p[1], q.p[1], 1e-6);
    tot++; if (same(d, d2)) a++; if (same(d, d3)) b++; if (same(d, d4)) c++;
    if (!(Math.max(Math.abs(d.p[0]), Math.abs(d.p[1])) < 1 + 1e-9 && Math.max(Math.abs(d.p[0]), Math.abs(d.p[1])) >= 1 / d.q - 1e-9)) { a = -1e9; }
  }
  ok(a === tot, `D(r z) = D(z) for ${tot} random z and r, and every ring coordinate lies in 1/q <= |p| < 1`);
  ok(b === tot && c === tot, 'P(u + 2 pi i) = P(u) = P(u + log r): the lattice of periods');
  const g = E.latticeS(1), lat = E.latticeU(), al = E.alphaOf(1);
  ok(nearC(E.cmul(al, g[0]), lat[0]) && nearC(E.cmul(al, g[1]), lat[1]), 'alpha times the s-lattice is the u-lattice: alpha (2 pi i/alpha) = 2 pi i, alpha (L/alpha) = L');
  ok(nearC(g[1], [0, E.TAU].map((x, i) => x - g[0][i])), 'at t = 1, L/alpha = 2 pi i - 2 pi i/alpha: going round the centre is a period');
  const ab = E.latticeCoords([1.3, -2.1], g), w = [ab[0] * g[0][0] + ab[1] * g[1][0], ab[0] * g[0][1] + ab[1] * g[1][1]];
  ok(nearC(w, [1.3, -2.1]), 'lattice coordinates round trip');
}
{
  // self-similarity of the composed map T = D(v^alpha)
  let ok1 = 0, tot = 0, bad05 = 0, tot05 = 0, zoom = 0;
  const lam = E.lambdaOf(1);
  for (let k = 0; k < 500; k++) {
    const v = [(rnd() - 0.5) * 4, (rnd() - 0.5) * 4];
    if (Math.hypot(...v) < 0.01) continue;
    const A = E.twisted(v, 1, 256), B = E.twisted(E.cmul(lam, v), 1, 256);
    // lambda v may sit on the other side of the cut: the principal branch of v^alpha differs by a lattice step, and D does not see it
    tot++; if (A.j === B.j && near(A.p[0], B.p[0], 1e-6) && near(A.p[1], B.p[1], 1e-6)) ok1++;
    const z0 = E.twist(v, 1, 256, 0), z1 = E.twist(v, 1, 256, 1), d0 = E.droste(z0, 256), d1 = E.droste(z1, 256);
    if (d0.j === d1.j && near(d0.p[0], d1.p[0], 1e-6) && near(d0.p[1], d1.p[1], 1e-6) && near(Math.hypot(...z1) / Math.hypot(...z0), 256, 1e-6)) zoom++;
  }
  ok(ok1 === tot, `T(lambda v) = T(v) at t = 1, r = 256: ${ok1} of ${tot} points (|lambda| = ${E.cabs(lam).toFixed(5)}, 1/|lambda| = ${(1 / E.cabs(lam)).toFixed(3)})`);
  ok(zoom === tot, 'the zoom s = 1 multiplies z by 256 and is a symmetry: the loop closes exactly');
  // the straight picture: T(256 v) = D(256 v) = D(v) at t = 0
  let st0 = 0;
  for (let k = 0; k < 200; k++) { const v = [(rnd() - 0.5) * 4, (rnd() - 0.5) * 4], A = E.twisted(v, 0, 256), B = E.twisted([v[0] * 256, v[1] * 256], 0, 256); if (A.j === B.j && near(A.p[0], B.p[0], 1e-6) && near(A.p[1], B.p[1], 1e-6)) st0++; }
  ok(st0 === 200, 'at t = 0 the picture is the Droste picture: T(256 v) = T(v)');
  // the cut: across the negative real axis z jumps by e^(2 pi i alpha) = r^t
  for (const t of [0.5, 1]) {
    const e = 1e-7, up = E.twist([-1.3 * Math.cos(e), 1.3 * Math.sin(e)], t, 256), dn = E.twist([-1.3 * Math.cos(e), -1.3 * Math.sin(e)], t, 256);
    const ratio = Math.hypot(...up) / Math.hypot(...dn), dU = E.droste(up, 256), dD = E.droste(dn, 256);
    const same = dU.j === dD.j && near(dU.p[0], dD.p[0], 1e-4) && near(dU.p[1], dD.p[1], 1e-4);
    if (t === 1) ok(near(ratio, 256, 0.01) && same, 'at t = 1 the jump across the cut is 256 and D does not see it: one value at every point');
    else ok(near(ratio, Math.pow(256, 0.5), 0.01) && !same, 'at t = 0.5 the jump is r^t = 16 and D does see it: the seam the page shows');
  }
}
{
  // curvature
  const pts = [[0.8, 0.3], [1.7, -0.9], [-2.2, 1.4], [0.35, 2.6], [-1.1, -1.9]];
  const ks = f => pts.map(p => E.curvature(f, p[0], p[1]));
  ok(ks(E.phiCylinder).every(k => Math.abs(k) < 1e-5), `cylinder |dz|^2/|z|^2 is flat: K = ${ks(E.phiCylinder).map(k => k.toExponential(1)).join(' ')}`);
  for (const t of [1, 0.4]) { const f = E.phiPower(E.alphaOf(t)); ok(ks(f).every(k => Math.abs(k) < 1e-5), `pull-back by z^alpha (t = ${t}) is flat: max |K| = ${Math.max(...ks(f).map(Math.abs)).toExponential(1)}`); }
  ok(ks(E.phiSphere).every(k => near(k, 1, 1e-4)), 'the formula gives K = +1 for the sphere metric 2/(1+|z|^2)');
  ok([[0.1, 0.2], [0.4, -0.3], [-0.5, 0.2]].every(p => near(E.curvature((x, y) => Math.log(2 / (1 - x * x - y * y)), p[0], p[1]), -1, 1e-4)), 'and K = -1 for the Poincare disc 2/(1-|z|^2)');
  ok(near(Math.PI * 2 * Math.log(256), 34.8414, 1e-3) && near(2 * Math.PI / Math.log(256), 1.1330, 1e-4), 'torus area 2 pi log 256 = 34.84, tau = 2 pi/log 256 = 1.133');
}
{
  const sh = buildShots(() => 0.5), r = (() => { let a = 7; return () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; }; })();
  const s2 = buildShots(r);
  ok(KINDS.every(k => s2.some(s => s.kind === k)) && s2.length === sh.length, `saver list has all five kinds (${s2.length} shots)`);
  const rep = s2.filter((s, i) => i && s.kind === s2[i - 1].kind).length;
  ok(rep <= 2, `saver shots: ${rep} adjacent repeats of a kind in ${s2.length}`);
  const z = pose({ kind: 'zoom', loops: 2, dir: 1 }, 0.25), m = pose({ kind: 'morph', back: false }, 0), m1 = pose({ kind: 'morph', back: false }, 1);
  ok(near(z.s, 0.5) && near(m.t, 0) && near(m1.t, 1), 'saver poses: zoom loops, morph from 0 to 1');
}

// ---- shader ---------------------------------------------------------------------------
section('shader');
{
  const bal = (s, o, c) => s.split(o).length === s.split(c).length;
  ok(FRAG.startsWith('#version 300 es') && VERT.startsWith('#version 300 es'), 'GLSL ES 3.00 sources');
  const code = FRAG.split('\n').map(l => l.replace(/\/\/.*$/, '')).join('\n');
  ok(bal(code, '{', '}') && bal(code, '(', ')') && bal(code, '[', ']'), 'braces, parentheses and brackets balance');
  const decl = new Set([...FRAG.matchAll(/uniform\s+\w+\s+(u\w+)/g)].map(m => m[1]));
  const js = readFileSync(path.join(HERE, 'shader.js'), 'utf8');
  const listed = [...js.match(/for \(const n of \[([^\]]*)\]\)/)[1].matchAll(/'(\w+)'/g)].map(m => m[1]);
  const miss = listed.filter(n => !decl.has(n) && n !== 'uTime');
  ok(!miss.length, `every uniform the wrapper sets is declared (${listed.length})` + (miss.length ? ': ' + miss.join(',') : ''));
  ok(!/texture2D|gl_FragColor|varying |attribute /.test(FRAG), 'no GLSL ES 1.00 forms');
  ok(FRAG.includes('uL * 0.25') && !FRAG.includes('mod(kf, 4.0)'), 'the shader uses q = r^(1/4), like engine.js, and one texture for every ring kind');
  ok(FRAG.includes('-uT * uL / TAU'), 'the shader uses alpha = 1 - i t L/(2 pi), like engine.js');
  const g = spawnSync('glslangValidator', ['--version'], { encoding: 'utf8' });
  if (g.error) console.log('  skip glslangValidator not installed');
  else {
    const d = path.join(process.env.TMPDIR || '/tmp', 'pg-glsl-' + process.pid);
    spawnSync('mkdir', ['-p', d]); const fs = await import('node:fs');
    fs.writeFileSync(d + '/a.frag', FRAG); fs.writeFileSync(d + '/a.vert', VERT);
    const r1 = spawnSync('glslangValidator', ['-S', 'frag', d + '/a.frag'], { encoding: 'utf8' }), r2 = spawnSync('glslangValidator', ['-S', 'vert', d + '/a.vert'], { encoding: 'utf8' });
    ok(r1.status === 0 && r2.status === 0, 'glslangValidator accepts the fragment and vertex shaders' + (r1.status ? ': ' + r1.stdout.slice(0, 300) : ''));
    fs.rmSync(d, { recursive: true, force: true });
  }
}

// ---- texture ---------------------------------------------------------------------------------
section('texture');
{
  const fs = await import('node:fs');
  const tp = path.join(HERE, 'img/gallery.jpg');
  ok(fs.existsSync(tp), 'texture file exists: img/gallery.jpg');
  const jb = fs.readFileSync(tp);
  ok(jb.length < 400 * 1024, `texture is under 400 KB (${(jb.length / 1024).toFixed(0)} KB)`);
  let comps = 0, w = 0, h = 0;                                   // the JPEG SOF marker: components, size
  for (let i = 2; i + 9 < jb.length;) {
    if (jb[i] !== 0xff) { i++; continue; }
    const m = jb[i + 1], len = jb.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { h = jb.readUInt16BE(i + 5); w = jb.readUInt16BE(i + 7); comps = jb[i + 9]; break; }
    i += 2 + len;
  }
  ok(comps === 1 && w === 2048 && h === 2048, `texture is greyscale (1 JPEG component), ${w} x ${h}`);

  // the CPU path samples the texture: a synthetic ramp g(x) = x, 256 wide
  const ramp = new Uint8Array(256 * 256); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) ramp[y * 256 + x] = x;
  E.setTexture(ramp, 256, 256);
  // pixel (x, y) maps to p = ring(z); recompute the expectation from the same engine map
  const P = { t: 0.4, r: E.R_ESCHER, s: 0.1, scale: 90 }, W = 64, H = 48, img = new Uint8ClampedArray(W * H * 4);
  E.paintRows(img, W, H, 0, H, P);
  let bad = 0, n = 0, maxd = 0;
  for (let y = 4; y < H; y += 5) for (let x = 3; x < W; x += 7) {
    const d = E.twisted([(x + 0.5 - W / 2) / P.scale, (H / 2 - y - 0.5) / P.scale], P.t, P.r, P.s), c = Math.max(Math.abs(d.p[0]), Math.abs(d.p[1]));
    if (c > 0.97 || c < 0.27) continue;                          // the dark frame lines are drawn on top
    const u = d.p[0] * 0.5 + 0.5, want = Math.min(255, Math.max(0, u * 256 - 0.5)), got = img[(y * W + x) * 4];
    n++; maxd = Math.max(maxd, Math.abs(got - want)); if (Math.abs(got - want) > 6 || got !== img[(y * W + x) * 4 + 1]) bad++;   // 6: the mip blend at a coarse pixel
  }
  ok(n > 20 && bad === 0, `CPU path samples the texture: ${n} pixels equal the ramp value at uv.x = p.x/2 + 0.5 (max diff ${maxd.toFixed(1)} grey levels)`);
  // exact values at a fine pixel size: uv (0.25, 0.75) of a ramp is x = 0.25 * 256 - 0.5
  ok(near(E.sampleTexture([-0.5, -0.5], 0), 0.25 * 256 - 0.5, 1e-6), 'sampleTexture([-0.5, -0.5]) = ramp value at uv (0.25, 0.75), top-down');
  const col = new Uint8Array(256 * 256); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) col[y * 256 + x] = y;
  E.setTexture(col, 256, 256);
  ok(near(E.sampleTexture([0, 0.5], 0), 0.25 * 256 - 0.5, 1e-6) && near(E.sampleTexture([0, 1.2], 0), 0, 1e-6), 'the image is top-down (p.y = +0.5 is row 0.25) and the edge clamps');

  // the real texture, decoded by ImageMagick to raw grey bytes
  const r = spawnSync('magick', [tp, '-depth', '8', 'gray:-'], { maxBuffer: 1 << 28 });
  if (r.error || r.status !== 0) console.log('  skip magick not available: real texture decode');
  else {
    const g = new Uint8Array(r.stdout);
    ok(g.length === 2048 * 2048, `magick decodes ${g.length} grey bytes`);
    E.setTexture(g, 2048, 2048);
    let s = 0, mn = 255, mx = 0; for (let i = 0; i < g.length; i += 97) { s += g[i]; mn = Math.min(mn, g[i]); mx = Math.max(mx, g[i]); }
    ok(mx - mn > 150, `the real texture has contrast (grey ${mn} to ${mx})`);
    const W2 = 80, H2 = 50, im2 = new Uint8ClampedArray(W2 * H2 * 4), P2 = { t: 0, r: E.R_ESCHER, s: 0, scale: 40 };
    E.paintRows(im2, W2, H2, 0, H2, P2);
    let m2 = 0, n2 = 0;
    for (let y = 2; y < H2; y += 6) for (let x = 2; x < W2; x += 6) {
      const d = E.twisted([(x + 0.5 - W2 / 2) / P2.scale, (H2 / 2 - y - 0.5) / P2.scale], 0, E.R_ESCHER, 0), c = Math.max(Math.abs(d.p[0]), Math.abs(d.p[1]));
      if (c > 0.97 || c < 0.27) continue;
      const wp = Math.hypot(d.p[0], d.p[1]) / (Math.hypot((x + 0.5 - W2 / 2) / P2.scale, (H2 / 2 - y - 0.5) / P2.scale) * P2.scale);
      const want = E.sampleTexture(d.p, wp); n2++; m2 = Math.max(m2, Math.abs(im2[(y * W2 + x) * 4] - want));
    }
    ok(n2 > 10 && m2 <= 0.51, `paintRows with the real texture equals sampleTexture (${n2} pixels, max diff ${m2.toFixed(2)})`);
    // seamless recursion: the picture inside the hole is the picture at 1/4 scale (the same grey at p and at p/4 + the centre of the hole)
    const a = E.sampleTexture([0.5, 0.3], 0), b = E.sampleTexture([0.5 / 4, 0.3 / 4], 0);
    ok(Math.abs(a - b) < 60, `the hole holds a 1/4 copy of the picture (grey ${a.toFixed(0)} vs ${b.toFixed(0)} at 1/4 scale)`);
  }
  E.setTexture(new Uint8Array([200]), 1, 1);                     // leave a plain texture for the page groups

  const sh = fs.readFileSync(path.join(HERE, 'shader.js'), 'utf8'), sv = fs.readFileSync(path.join(HERE, 'saver.js'), 'utf8');
  ok(/uniform sampler2D uTex/.test(FRAG) && /textureLod\(uTex/.test(FRAG) && FRAG.includes('0.5 * uPhotoK + 0.5'), 'shader.js samples uTex with textureLod at uv = p/2 + 1/2');
  ok(/texImage2D/.test(sh) && /generateMipmap/.test(sh) && /LINEAR_MIPMAP_LINEAR/.test(sh) && /CLAMP_TO_EDGE/.test(sh) && /loadTexture\(\)/.test(sh), 'shader.js uploads the texture: texImage2D, generateMipmap, LINEAR_MIPMAP_LINEAR, CLAMP_TO_EDGE');
  ok(!/ringB|ringH|ringP|ringG|const RING/.test(sh + fs.readFileSync(path.join(HERE, 'engine.js'), 'utf8') + sv), 'the procedural ring painters are gone');
  ok(/E\.paintRows/.test(sv) && /new Gl\(canvas\)/.test(sv), 'saver.js uses the Gl texture path and the CPU paintRows (same texture)');

  const cr = fs.readFileSync(path.join(HERE, 'CREDITS.md'), 'utf8');
  ok(/https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(cr) && /Anders Beer Wilse/.test(cr) && /No known copyright restrictions|public domain|CC0|CC BY/i.test(cr), 'CREDITS.md names the source URL, the author and a licence');
}

// ---- page -------------------------------------------------------------------------------------
section('page');
const main = readFileSync(path.join(HERE, 'main.js'), 'utf8');
const css = readFileSync(path.join(HERE, 'style.css'), 'utf8');
{
  const m = html.match(/<p id="ptDef"[^>]*>([^<]*)<\/p>/), d = m ? m[1] : '';
  ok(/\bz is the point you drag/.test(d) && /w = log z/.test(d) && /w′ = α·w/.test(d) && /\bk is the Droste level/.test(d) && /\|f′\|/.test(d) && /arg f′/.test(d) && /calls it v/.test(d) && /calls it u/.test(d), 'the readout symbols z, w, w′, k, |f′|, arg f′ are defined next to the readout (v and u named)');
  ok(html.indexOf('id="ptDef"') > html.indexOf('id="ptRead"') && html.includes('s=\\log v') && html.includes('u=\\alpha s'), 'the definition sits after ptRead and the page text does use v, s = log v, u = alpha s');
}
{
  const ids = [...main.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]);
  const missing = [...new Set(ids)].filter(id => !html.includes(`id="${id}"`));
  ok(!missing.length, `${new Set(ids).size} ids bound by main.js exist` + (missing.length ? ': missing ' + missing.join(', ') : ''));
  const dup = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]).filter((v, i, a) => a.indexOf(v) !== i);
  ok(!dup.length, 'no duplicate ids' + (dup.length ? ': ' + dup.join(',') : ''));
  ok(/\[hidden\]\{display:none!important\}/.test(css), '[hidden] rule in style.css');
  const i = n => html.indexOf(n);
  ok(i('gpu-guard.js') > 0 && i('gpu-guard.js') < i('wishlist.js') && i('wishlist.js') < i('stats-beacon.js') && i('stats-beacon.js') < i("window!==window.top") && i("window!==window.top") < i('name="description"'), 'head order: gpu-guard, wishlist, stats-beacon, in-frame script, meta description');
  {
    const vis = (html + css).replace(/<!--[\s\S]*?-->/g, '');
    const files = [...vis.matchAll(/[\w\/.-]+\.(?:png|jpe?g|gif|webp|avif|svg)\b/gi)].map(m => m[0]);
    const stray = files.filter(f => !/(^|\/)gallery\.jpg$/.test(f) || /escher/i.test(f));
    ok(!/<img\b|<picture|<video|<source|<svg|background-image|url\(/i.test(vis) && !stray.length, 'no <img>, background or image file in the page or its stylesheet except the one credited photograph img/gallery.jpg' + (stray.length ? ': ' + stray.join(', ') : ''));
    ok(!/escher[\w-]*\.(?:png|jpe?g|gif|webp)/i.test(vis) && /not Escher/i.test(vis), 'no Escher artwork file, and the page says its picture is not his print');
    ok(/Image credit and licence[\s\S]{0,400}Anders Beer Wilse[\s\S]{0,400}no known copyright restrictions[\s\S]{0,300}href="CREDITS\.md"/i.test(html) && /href="https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(html), 'the credit names the photographer, the licence, the source page and CREDITS.md');
    ok(readdirSync(path.join(HERE, 'img')).join() === 'gallery.jpg', 'img/ holds only gallery.jpg');
  }
  { // overlay wiring: ids in the page and in main.js, the import, and no shader frame from a drag
    const OVIDS = ['ov', 'gridChk', 'gridStr', 'ptChk', 'ptRead', 'radChk', 'ctrChk', 'unrollChk'];
    ok(OVIDS.every(id => html.includes(`id="${id}"`) && main.includes(`$('${id}')`)), 'the overlay ids exist in index.html and are used by main.js (' + OVIDS.join(', ') + ')');
    ok(/import \* as O from '\.\/overlay\.js'/.test(main) && /O\.draw\(/.test(main) && /O\.hitTest\(/.test(main) && /O\.radiusFromPx\(/.test(main) && /O\.pxToZ\(/.test(main) && /O\.dragInfo\(/.test(main), 'main.js imports overlay.js and uses draw, hitTest, radiusFromPx, pxToZ, dragInfo');
    ok(/id="ptRead"[^>]*aria-live="polite"/.test(html) && /<canvas id="ov"/.test(html) && html.indexOf('id="mainCv"') < html.indexOf('id="ov"'), 'ptRead is an aria-live region and #ov follows the stage canvas');
    ok(/canvas#ov\{[^}]*touch-action:none/.test(css) && /canvas#ov[^{]*\{[^}]*pointer-events/.test(css), '#ov has touch-action:none and pointer-events rules');
    const blk = main.slice(main.indexOf('// ---- the overlay layer'), main.indexOf('const CAP = {'));
    ok(blk.length > 500 && /requestAnimationFrame\(ovFrame\)/.test(blk) && /ov\.dirty/.test(blk), 'the overlay has its own dirty flag and requestAnimationFrame');
    const handlers = blk.slice(blk.indexOf("addEventListener('pointerdown'"), blk.indexOf("$('gridChk')"));
    const ovmv = blk.slice(blk.indexOf('function ovMove'), blk.indexOf("ov.cv.addEventListener('pointerdown'"));
    ok(handlers.length > 100 && !/markDirty|main\.dirty|side\.dirty|st\.input|kick\(|\.draw\(mainParams/.test(handlers + ovmv + blk.slice(blk.indexOf('function ovFrame'), blk.indexOf('function ovMode'))), 'dragging an overlay item never marks the shader dirty, sets st.input or kicks the stage loop');
    ok(/min-height:44px/.test(css.slice(css.indexOf('.ovctl'))) , 'overlay checkboxes are 44 px high');
  }
  ok(/overflow-x:hidden/.test(css) && !/body\{[^}]*overflow-x/.test(css), 'overflow-x only on html');
  ok(/pointer:coarse/.test(css) && /min-height:44px/.test(css) && /max-width:760px/.test(css), 'phone stack under 760 px and 44 px touch targets');
  const n = E.numbers();
  for (const [s, v] of [['22.58', n.shrink.toFixed(2)], ['157.63', n.rotationCwDeg.toFixed(2)], ['1.3337', n.absAlpha.toFixed(4)], ['41.43', (-n.argAlphaDeg).toFixed(2)], ['0.7498', (1 / n.absAlpha).toFixed(4)],
    ['-3.1172+3.5321', `${n.logLambda[0].toFixed(4)}+${n.logLambda[1].toFixed(4)}`], ['5.5452', n.L.toFixed(4)], ['34.84', (2 * Math.PI * n.L).toFixed(2)], ['1.133', (2 * Math.PI / n.L).toFixed(3)], ['3.1172', (-n.logLambda[0]).toFixed(4)]])
    ok(html.includes(s) && s.replace(/^-/, '').split('+').every(x => v.includes(x.replace(/^-/, ''))), `page quotes ${s} = computed ${v}`);
  ok(html.includes('pub.math.leidenuniv.nl/~smitbde/papers/bridges-2005-desmit.pdf') && html.includes('ams.org/notices/200304/fea-escher.pdf') && html.includes('en.wikipedia.org/wiki/Print_Gallery'), 'sources link the paper, the note and Wikipedia');
}

// ---- boot ---------------------------------------------------------------------------------------
const jreq = findReq('jsdom');
const texSeen = new Set([...html.matchAll(/data-tex="([^"]*)"/g)].map(m => unent(m[1])));
section('boot');
if (!jreq) console.log('  skip jsdom not on NODE_PATH');
else {
  for (const mode of ['gl', 'cpu']) {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'boot', mode], { encoding: 'utf8', env: process.env, timeout: 90000 });
    const line = (r.stdout || '').split('\n').find(l => l.startsWith('RESULT '));
    if (!line) { ok(false, `${mode} boot gave no result. ${(r.stderr || '').split('\n').filter(Boolean).slice(-6).join(' | ')}`); continue; }
    const o = JSON.parse(line.slice(7));
    for (const [c, m] of o.checks) ok(c, `[${mode}] ${m}`);
    for (const t of o.tex) texSeen.add(t);
  }
}

section('mathjax');
const mreq = findReq('mathjax-full/js/mathjax.js');
if (!mreq) console.log('  skip mathjax-full not on NODE_PATH');
else {
  const { mathjax } = mreq('mathjax-full/js/mathjax.js');
  const { TeX } = mreq('mathjax-full/js/input/tex.js');
  const { SVG } = mreq('mathjax-full/js/output/svg.js');
  const { liteAdaptor } = mreq('mathjax-full/js/adaptors/liteAdaptor.js');
  const { RegisterHTMLHandler } = mreq('mathjax-full/js/handlers/html.js');
  RegisterHTMLHandler(liteAdaptor());
  mreq('mathjax-full/js/input/tex/AllPackages.js');
  const mdoc = mathjax.document('', { InputJax: new TeX({ packages: ['base', 'ams', 'html', 'color', 'noundefined'], formatError: (j, err) => { throw err; } }), OutputJax: new SVG({ fontCache: 'none' }) });
  const bad = [];
  for (const t of texSeen) { try { mdoc.convert(t, { display: true }); } catch (e) { bad.push(t.slice(0, 70) + ' -> ' + e.message); } }
  ok(!bad.length && texSeen.size > 50, `${texSeen.size} TeX strings (static, readouts, saver plates) typeset with MathJax 3.2.2` + (bad.length ? ':\n       ' + bad.join('\n       ') : ''));
}

// ---- overlay -----------------------------------------------------------------------
section('overlay');
{
  const O = await import('./overlay.js');
  const view = { w: 1200, h: 800, scale: 320 };
  // (c) pixel <-> plane
  let rt = 0;
  for (let k = 0; k < 50; k++) {
    const v = { w: 300 + rnd() * 900, h: 300 + rnd() * 500, scale: 100 + rnd() * 300, cx: rnd() - 0.5, cy: rnd() - 0.5, ox: rnd() * 20, oy: rnd() * 20 }, px = rnd() * v.w, py = rnd() * v.h;
    const q = O.zToPx(v, O.pxToZ(v, px, py)); if (near(q[0], px, 1e-9) && near(q[1], py, 1e-9)) rt++;
  }
  ok(rt === 50, `pxToZ and zToPx round-trip on 50 views (${rt}/50)`);
  { const c = O.pxToZ(view, 600, 400), tl = O.pxToZ(view, 0, 0); ok(nearC(c, [0, 0]) && near(tl[0], -600 / 320) && near(tl[1], 400 / 320), `pixel (w/2, h/2) is v = 0 and the top left is (-1.875, +1.25), the shader mapping`); }
  // (a) readouts
  let good = 0, lvl = 0, tot = 0, fpok = 0;
  for (let k = 0; k < 60; k++) {
    const v = [rnd() * 3 - 1.5, rnd() * 3 - 1.5], t = rnd(), lnr = 1 + rnd() * 6, r = Math.exp(lnr), s = rnd();
    if (Math.hypot(...v) < 1e-3) continue;
    tot++;
    const I = O.dragInfo(v, t, lnr, s);
    if (nearC(I.wp, E.cmul(E.alphaOf(t, r), E.clog(v)), 1e-9) && nearC(I.w, E.clog(v), 1e-12)) good++;
    if (I.level === E.droste(E.twist(v, t, r, s), r).k && nearC(I.zTwisted, E.twist(v, t, r, s), 1e-12)) lvl++;
    // f' = d twist/dv by a central difference
    const h = 1e-6 * Math.hypot(...v), z = x => E.twist(x, t, r, s), a = z([v[0] + h, v[1]]), b = z([v[0] - h, v[1]]);
    const fd = [(a[0] - b[0]) / (2 * h), (a[1] - b[1]) / (2 * h)];
    if (Math.hypot(fd[0] - I.fprime[0], fd[1] - I.fprime[1]) < 1e-5 * Math.max(1, I.fprimeAbs)) fpok++;
  }
  ok(good === tot && tot > 40, `dragInfo: w' = alpha(t, r) log v to 1e-9 on ${tot} random points (${good}/${tot})`);
  ok(lvl === tot, `dragInfo: level and zTwisted equal droste(twist(v)).k and twist(v) (${lvl}/${tot})`);
  ok(fpok === tot, `dragInfo: f' = alpha z / v equals the numeric derivative of twist (${fpok}/${tot})`);
  { const I = O.dragInfo([0.3, 0.2], 1, Math.log(256), 0.4), z0 = I.path[0], z1 = I.path[I.path.length - 1];
    ok(I.path.length === 49 && nearC(E.twist(z1, 1, 256, 0.4), I.zTwisted, 1e-8) && nearC(E.twist(z0, 0, 256, 0.4), I.zTwisted, 1e-8), 'dragInfo path: the same picture feature at t = 0 and t = 1 ends at the right places'); }
  // (c) grid and circle pair against the engine
  for (const [t, s] of [[1, 0], [0.5, 0.3], [0, 0], [1, 0.7]]) {
    const lnr = Math.log(256), r = 256, G = O.gridCurves(t, lnr, view, s);
    let bad = 0, n = 0, nSp = 0, seg = 0;
    for (const c of G) {
      seg += c.pts.length - 1;
      if (c.id.startsWith('spiral')) nSp++;
      if (!c.id.startsWith('spiral')) continue;
      for (const p of c.pts) {
        n++;
        const z = E.twist(p, t, r, s), l = E.clog(z);
        const e = c.kind === 'circle' ? Math.abs(l[0] - c.c) : Math.abs(Math.atan2(Math.sin(l[1] - c.theta), Math.cos(l[1] - c.theta)));
        if (!(e < 1e-9)) bad++;
        // the ring coordinates agree with the straight picture's own map
        const d = E.twisted(p, t, r, s), d2 = E.droste(z, r);
        if (d.k !== d2.k) bad++;
      }
    }
    ok(bad === 0 && nSp > 6 && n > 200 && seg <= 4000, `grid t=${t} s=${s}: ${n} spiral points all satisfy twist(v) on the circle or ray they name (${bad} bad, ${nSp} curves, ${seg} segments <= 4000)`);
  }
  for (const [R, t, s] of [[0.5, 1, 0], [0.12, 0.6, 0.2], [1.3, 1, 0.9], [0.4, 0, 0]]) {
    const C = O.circlePair(R, t, Math.log(256), s, view), z0 = E.twist([R, 0], t, 256, s);
    let bad = 0;
    for (const p of C.spiral) { const z = E.twist(p, t, 256, s); if (!near(Math.hypot(...z), Math.hypot(...z0), 1e-8 * Math.hypot(...z0))) bad++; }
    for (const p of C.straight) if (!near(Math.hypot(...p), R, 1e-12)) bad++;
    const hit = C.spiral.some(p => Math.hypot(p[0] - R, p[1]) < 1e-9);
    ok(bad === 0 && C.spiral.length > 10 && hit, `circlePair R=${R} t=${t}: ${C.spiral.length} spiral points have |twist(v)| = |twist(R)|, circle has radius R, they meet at the handle`);
  }
  { const L = O.latticeCurves(1, Math.log(256), view, 0.2), G = E.latticeS(1, 256); let bad = 0;
    for (const d of L.dots) { const sLat = E.cmul([d.m, 0], G[0]), s2 = E.cmul([d.n, 0], G[1]); const ls = [sLat[0] + s2[0], sLat[1] + s2[1]], off = E.cdiv([0.2 * Math.log(256), 0], E.alphaOf(1, 256));
      const v = E.cexp([ls[0] - off[0], ls[1] - off[1]]); if (Math.hypot(v[0] - d.v[0], v[1] - d.v[1]) > 1e-9 * Math.max(1, Math.hypot(...v))) bad++; }
    ok(bad === 0 && L.dots.length >= 1 && L.lines.length >= 3, `latticeCurves: ${L.dots.length} dots sit at exp((m g1 + n g2 - s L / alpha)) of latticeS, ${L.lines.length} lines`); }
  { const F = O.fixedPointInfo(1, Math.log(256), view); ok(F.fixed && F.logAt === -Infinity && F.levels === -Infinity && F.lines.length === 2, 'fixedPointInfo: the centre is the fixed point, log v = -inf, no finite level'); }
  // (b) labels never overlap
  const fake = () => {
    const calls = {}, c = { font: '12px sans-serif', globalAlpha: 1 };
    const names = ['beginPath', 'moveTo', 'lineTo', 'arc', 'stroke', 'fill', 'fillText', 'save', 'restore', 'setLineDash', 'fillRect', 'strokeRect', 'rotate', 'translate'];
    for (const n of names) c[n] = () => { calls[n] = (calls[n] || 0) + 1; };
    c.measureText = text => { calls.measureText = (calls.measureText || 0) + 1; const fs = parseFloat(c.font); return { width: 0.55 * fs * text.length }; };
    c.calls = calls; return c;
  };
  const states = [
    [{ w: 360, h: 640, scale: 256 }, { grid: true, gridT: 1, point: { z: [0.3, 0.25] }, radius: 0.5, centre: false, unroll: false, t: 1, lnr: Math.log(256), s: 0 }],
    [{ w: 360, h: 640, scale: 256 }, { grid: true, gridT: 1, point: { z: [-0.2, 0.4] }, radius: 0.35, centre: true, unroll: true, t: 1, lnr: Math.log(256), s: 0.3 }],
    [{ w: 1200, h: 800, scale: 320 }, { grid: true, gridT: 0.8, point: { z: [0.5, -0.3] }, radius: 0.7, centre: true, unroll: true, t: 1, lnr: Math.log(256), s: 0 }],
    [{ w: 1200, h: 800, scale: 320 }, { grid: true, gridT: 1, point: null, radius: null, centre: false, unroll: false, t: 0.5, lnr: Math.log(256), s: 0.6 }],
    [{ w: 1200, h: 800, scale: 320 }, { grid: false, point: { z: [0.05, 0.02] }, radius: 0.1, centre: true, unroll: false, t: 0, lnr: Math.log(256), s: 0 }],
    [{ w: 600, h: 400, scale: 160 }, { grid: true, gridT: 1, point: { z: [0.9, 0.5] }, radius: 1.2, centre: true, unroll: true, t: 0.7, lnr: Math.log(64), s: 0.1 }],
    [{ w: 360, h: 640, scale: 256 }, { grid: false, point: { z: [0.1, -0.6] }, radius: 0.2, centre: true, unroll: false, t: 1, lnr: Math.log(256), s: 0 }],
  ];
  let allOk = 0, labTotal = 0, segMax = 0, minFs = 99, outside = 0, overl = 0, unplaced = 0;
  for (const [v, st] of states) {
    const c = fake(), R = O.draw(c, st, v);
    labTotal += R.labels.length; segMax = Math.max(segMax, R.segments);
    for (let i = 0; i < R.labels.length; i++) {
      const a = R.labels[i];
      if (a.x < 0 || a.y < 0 || a.x + a.w > v.w || a.y + a.h > v.h) outside++;
      if (!a.placed) unplaced++;
      minFs = Math.min(minFs, a.size);
      for (let j = i + 1; j < R.labels.length; j++) if (O.boxesOverlap(a, R.labels[j])) overl++;
    }
    if (c.calls.fillText === R.labels.length && c.calls.measureText >= R.labels.length) allOk++;
  }
  ok(overl === 0 && outside === 0 && unplaced === 0 && labTotal >= 25, `label boxes: ${labTotal} labels over ${states.length} states (360x640, 600x400, 1200x800): ${overl} overlaps, ${outside} outside the canvas, ${unplaced} unplaced`);
  ok(allOk === states.length && segMax <= 4000, `draw uses only the allowed ctx calls, one fillText per label (${allOk}/${states.length}); most segments ${segMax} <= 4000`);
  {
    let maxD = 0, maxN = 0, maxA = 0, n = 0;
    for (const [v, st] of states.filter(x => x[0].w === 360)) {
      const c = fake(), R = O.draw(c, st, v); n++;
      maxN = Math.max(maxN, R.labels.length);
      maxA = Math.max(maxA, R.labels.reduce((a, l) => a + l.w * l.h, 0) / (v.w * v.h));
      for (const l of R.labels) maxD = Math.max(maxD, l.dist / l.size);
      for (const l of R.labels) if (l.text.length > 18) maxD = 99;     // short labels only
    }
    ok(n >= 3 && maxD <= 4.5 + 1e-9 && maxN <= 6 && maxA <= 0.15, `360x640 labels (${n} states): at most ${maxN} labels (<= 6), box-to-anchor distance <= ${maxD.toFixed(2)} font heights (threshold 4.5), label area ${(maxA * 100).toFixed(1)} percent of the canvas (<= 15), every text <= 18 chars`);
  }
  { const L = O.latticeCurves(1, Math.log(256), view, 0), G1 = E.latticeS(1, 256)[0], lam = E.cexp(G1);
    const area = pts => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
    ok(nearC(L.tile[0], [1, 0], 1e-9) && nearC(L.tile[48], lam, 1e-9) && Math.abs(area(L.tile)) > 0.5 && L.lines.length >= 6 && L.lines.some(l => !l.strong) && L.lines.some(l => l.strong),
      `unroll at t=1: the tile is the ring between |z| = 1 and |exp(2 pi i/alpha)| = ${E.cabs(lam).toFixed(4)} (area ${Math.abs(area(L.tile)).toFixed(2)}), ${L.lines.length} lattice lines, whole periods and quarter steps`); }
  ok(minFs >= 11, `smallest label font is ${minFs}px (>= 11 at 360 px width)`);
  { const a = { x: 0, y: 0, w: 10, h: 10 }; ok(O.boxesOverlap(a, { x: 5, y: 5, w: 10, h: 10 }) && !O.boxesOverlap(a, { x: 10, y: 0, w: 5, h: 5 }) && !O.boxesOverlap(a, { x: 11, y: 11, w: 5, h: 5 }), 'boxesOverlap: overlap true, touching and apart false'); }
  { const meas = (txt, fs) => 0.55 * fs * txt.length, L = []; for (let i = 0; i < 12; i++) L.push({ text: 'label number ' + i, color: '#fff', anchorX: 100, anchorY: 100 });
    const P = O.placeLabels(L, 360, 640, meas, { fs: 12 }); let ov = 0; for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) if (O.boxesOverlap(P[i], P[j])) ov++;
    ok(ov === 0 && P.every(p => p.placed && p.x >= 0 && p.x + p.w <= 360), 'placeLabels: 12 labels on one anchor spread without overlap'); }
  { const pt = { z: [0.3, 0.2] }, pxp = O.zToPx(view, pt.z), st = { point: pt, radius: 0.6 }, hr = O.zToPx(view, [0.6, 0]);
    ok(O.hitTest(st, view, pxp[0] + 5, pxp[1] - 4) === 'point' && O.hitTest(st, view, hr[0] - 6, hr[1] + 3) === 'radius' && O.hitTest(st, view, 20, 20) === null, 'hitTest: point, radius handle and miss'); }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

// ---- the boot child ---------------------------------------------------------------------------------
async function bootChild(mode) {
  const checks = [], tex = new Set();
  const ck = (c, m) => checks.push([!!c, m]);
  const { JSDOM } = findReq('jsdom')('jsdom');
  const dom = new JSDOM(html, { url: 'http://localhost/stella-nova/pages/print-gallery/index.html', pretendToBeVisual: true });
  const w = dom.window, doc = w.document, errors = [];
  const calls = { draw: 0, modes: new Set(), ts: new Set(), photo: 0, put: 0, lastU: {} };
  const gl = new Proxy({}, { get(t, k) {
    if (k === 'drawArrays') return () => { calls.draw++; };
    if (k === 'getExtension') return () => null;
    if (k === 'shaderSource') return (s, src) => { (calls.srcs = calls.srcs || []).push(src); };
    if (k === 'getProgramParameter') return () => !calls.failLink;
    if (k === 'getUniformLocation') return (p, n) => ({ n });
    if (k === 'uniform1i') return (l, v) => { if (l && l.n === 'uSS') (calls.ssSeen = calls.ssSeen || []).push(v); if (l && l.n === 'uMode') calls.modes.add(v); if (l && l.n === 'uPhoto' && v) calls.photo++; };
    if (k === 'uniform1f') return (l, v) => { if (l && l.n === 'uT') calls.ts.add(Math.round(v * 1000)); if (l && l.n === 'uGrid') calls.lastU.grid = v; if (l) calls.lastU[l.n] = v; };
    if (k === 'generateMipmap') return () => { calls.mip = (calls.mip || 0) + 1; };
    if (typeof k === 'string' && k.startsWith('create')) return () => ({});
    if (typeof k === 'string' && /^[A-Z_0-9]+$/.test(k)) return 1;
    return () => 1;
  } });
  const ctx2 = new Proxy({}, { get(t, k) { if (k === 'createImageData') return (a, b) => ({ data: new Uint8ClampedArray(a * b * 4), width: a, height: b }); if (k === 'measureText') return x => ({ width: String(x).length * 7 }); if (k === 'putImageData') return () => { calls.put++; }; if (k in t) return t[k]; return () => {}; }, set(t, k, v) { t[k] = v; return true; } });
  w.HTMLCanvasElement.prototype.getContext = function (kind) { if (kind === 'webgl2') return mode === 'gl' ? gl : null; return ctx2; };
  w.HTMLCanvasElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 400, right: 640, bottom: 400 });
  w.ResizeObserver = class { constructor(f) { this.f = f; } observe() { Promise.resolve().then(() => this.f([])); } disconnect() {} };
  // canvases report on screen; TeX boxes report off screen (the page must load them by section, not all at load)
  const ios = [];
  w.IntersectionObserver = class { constructor(f, o) { this.f = f; this.o = o; ios.push(this); } observe(el) { this.el = (this.el || []).concat(el); if (el.tagName === 'CANVAS') Promise.resolve().then(() => this.f([{ target: el, isIntersecting: true }])); } unobserve() {} disconnect() {} };
  w.MathJax = { tex2svgPromise: async t => { tex.add(t); calls.texN = (calls.texN || 0) + 1; if (!calls.draw && !calls.put) calls.texEarly = (calls.texEarly || 0) + 1; const c = doc.createElement('mjx-container'); c.innerHTML = '<svg></svg>'; return c; } };
  const raf = [];
  w.requestAnimationFrame = f => { raf.push(f); return raf.length; };
  w.cancelAnimationFrame = () => {};
  w.Image = class { set src(v) { setTimeout(() => { this.width = 800; this.height = 500; this.onload && this.onload(); }, 0); } };
  URL.createObjectURL = () => 'blob:stub'; URL.revokeObjectURL = () => {};
  for (const k of ['window', 'document', 'ResizeObserver', 'IntersectionObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'Image', 'innerWidth', 'innerHeight', 'devicePixelRatio'])
    Object.defineProperty(globalThis, k, { value: k === 'window' ? w : w[k] ?? globalThis[k], configurable: true, writable: true });
  w.addEventListener('error', e => errors.push(e.message));
  try { await import('./main.js'); } catch (e) { errors.push(String(e && e.stack || e)); }
  const frames = (n, t0 = 1000, dt = 16) => { for (let k = 0; k < n && raf.length; k++) { const f = raf.shift(); f(t0 + k * dt); } };
  const tick = ms => new Promise(res => setTimeout(res, ms));
  await tick(60);
  ck(!errors.length, 'main.js boots' + (errors.length ? ': ' + errors.join('; ') : ''));
  const texAtBoot = calls.texN || 0;
  frames(30);
  await tick(60);
  // load budget: no TeX before the first picture; only the stage boxes right after; the rest by section
  const stageTex = doc.querySelectorAll('#stage [data-tex]').length;
  ck(!calls.texEarly, `no TeX block typeset before the first frame (${calls.texEarly || 0}; ${texAtBoot} at boot)`);
  ck((calls.texN || 0) <= stageTex + 4 && doc.querySelectorAll('[data-tex]').length > 50, `after the first frames only the stage boxes are typeset: ${calls.texN || 0} of ${doc.querySelectorAll('[data-tex]').length} (stage has ${stageTex})`);
  { // a TeX box that scrolls near the screen gets typeset
    const n0 = calls.texN || 0, far = [...doc.querySelectorAll('#doc [data-tex]')].find(e => !e.closest('#stage'));
    for (const io of ios) if (io.o && io.o.rootMargin && (io.el || []).includes(far)) io.f([{ target: far, isIntersecting: true }]);
    await tick(80);
    ck((calls.texN || 0) === n0 + 1, 'a TeX box that nears the screen is typeset on its own');
  }
  ck(ios.some(io => io.o && /800px/.test(io.o.rootMargin || '')), 'TeX boxes are observed with an 800 px look-ahead');
  if (mode === 'gl') {
    const fr = (calls.srcs || []).filter(s => /precision/.test(s));
    ck(fr.length === 2 && /#define STAGE_ONLY/.test(fr[0]) && !/#define STAGE_ONLY/.test(fr[1]) && fr[0].length === fr[1].length + 19, `the stage compiles its own stage-only program; the side view compiles the full one (${fr.length} fragment shaders)`);
    ck(calls.ssSeen && calls.ssSeen[0] === 1, `the first frame uses 1 sub-sample per pixel (uSS ${[...(calls.ssSeen || [])].slice(0, 4)})`);
    ck(calls.draw >= 2 && calls.modes.has(0) && calls.modes.has(1), `the stage and the side view draw (${calls.draw} draw calls, modes ${[...calls.modes]})`);
    ck(doc.getElementById('fallback').hidden === true, 'no fallback notice when WebGL2 is there');
  } else {
    ck(doc.getElementById('fallback').hidden === false, 'the fallback notice shows with no WebGL2');
    await tick(300);
    ck(calls.put >= 1, `the CPU painter put an image (${calls.put})`);
  }
  const $ = id => doc.getElementById(id);
  const fire = (el, type, init = {}) => { const e = new w.Event(type, { bubbles: true }); Object.assign(e, init); el.dispatchEvent(e); };
  const setRange = (id, v) => { $(id).value = String(v); fire($(id), 'input'); };
  try {
    setRange('tw', 0.5); frames(3, 5000); setRange('tw', 1); setRange('rr', 4.1); setRange('rr', 6.9); setRange('zoomPos', 300); setRange('spd', 30);
    for (const id of ['zoomBtn', 'zoomBtn', 'presetStraight', 'presetEscher', 'presetMorph', 'photoReset', 'curvBtn']) $(id).click();
    for (const id of ['gridChk', 'latChk', 'spinChk']) { $(id).checked = !$(id).checked; fire($(id), 'change'); }
    $('gridChk').checked = true; fire($('gridChk'), 'change');
    for (const b of doc.querySelectorAll('#sideTabs button')) { b.click(); frames(4, 9000); }
    const cv = $('sideCv'); fire(cv, 'pointerdown', { clientX: 10, pointerId: 1 }); fire(cv, 'pointermove', { clientX: 60 }); fire(cv, 'pointerup');
    { // overlay: point drag, radius handle, other toggles
      const ovc = $('ov'); ck($('ptRead').textContent === '' && !ovc.classList.contains('live'), 'overlays start off: no readout, #ov does not take pointer events');
      for (const id of ['ptChk', 'radChk', 'ctrChk', 'unrollChk']) { $(id).checked = true; fire($(id), 'change'); }
      frames(4, 14000);
      ck(ovc.classList.contains('live') && /^z = .*w = log z = .*w\u2032 = \u03b1 w = .*Droste level -?\d+ .*\|f\u2032\| = [\d.]+ .*arg f\u2032 = /.test($('ptRead').textContent), 'the point readout shows z, w = log z, w\u2032 = \u03b1 w, level, |f\u2032|, arg f\u2032: ' + $('ptRead').textContent.slice(0, 60));
      const t0 = $('ptRead').textContent;
      fire(ovc, 'pointerdown', { clientX: 100, clientY: 100, pointerId: 2 }); fire(ovc, 'pointermove', { clientX: 400, clientY: 300 }); fire(ovc, 'pointerup'); frames(4, 15000, 300); await tick(300); frames(4, 16000, 300);
      ck($('ptRead').textContent !== t0 && !errors.length, 'a pointer drag on the stage moves the point and updates the readout' + (errors.length ? ': ' + errors.join('; ') : ''));
      for (const id of ['ptChk', 'radChk', 'ctrChk', 'unrollChk', 'gridChk']) { $(id).checked = false; fire($(id), 'change'); }
      frames(4, 17000); ck($('ptRead').textContent === '' && !ovc.classList.contains('live'), 'switching every overlay off clears the readout and releases the pointer');
    }
    frames(120, 12000, 50);
    await tick(80);
    ck(!errors.length, 'every slider, button, toggle, tab and drag runs' + (errors.length ? ': ' + errors.join('; ') : ''));
    const rows = doc.querySelectorAll('#curvOut tr');
    const nums = [...doc.querySelectorAll('#curvOut tr')].slice(1).map(r => r.cells[1].textContent.trim().split(/\s+/).map(Number));
    ck(rows.length === 5 && Math.abs(nums[0][0]) < 1e-3 && Math.abs(nums[1][2]) < 1e-3 && Math.abs(nums[2][1] - 1) < 1e-3 && Math.abs(nums[3][3] + 1) < 1e-3, `the curvature check prints K = 0, 0, +1, -1 (${JSON.stringify(nums.map(r => +r[0].toFixed(4)))})`);
    if (mode === 'gl') {
      ck(calls.modes.has(2) && calls.modes.has(3), 'the side tabs reach the rectangle and the donut (uMode 2 and 3)');
      ck(calls.ts.size > 6, `uT took ${calls.ts.size} different values while sliders and the morph ran`);
    }
    // photo: a file with an image type
    const file = { type: 'image/png', name: 'a.png' };
    Object.defineProperty($('photoFile'), 'files', { value: [file], configurable: true });
    fire($('photoFile'), 'change'); await tick(40); frames(6, 20000);
    if (mode === 'gl') ck(calls.mip >= 1 && calls.lastU.uPhoto === 1 && !$('photoReset').hidden, 'a chosen photo is uploaded as a mipmapped texture and drawn, with a way back');
    else ck(/WebGL2/.test($('photoNote').textContent), 'with no WebGL2 the photo input says so');
    $('photoReset').click();
    // figures off screen do not ask for frames
    {
      const cvIo = ios.find(io => !(io.o && io.o.rootMargin)), cvs = [$('mainCv'), $('sideCv')];
      frames(5, 30000);
      cvIo.f(cvs.map(target => ({ target, isIntersecting: false })));
      frames(raf.length + 2, 31000); const d0 = calls.draw;
      frames(50, 32000); const r0 = raf.length;
      ck(calls.draw === d0 && r0 === 0, `both canvases off screen: no draws, no frame requested (${calls.draw - d0} draws, ${r0} frames queued)`);
      cvIo.f(cvs.map(target => ({ target, isIntersecting: true })));
      ck(raf.length >= 1, 'a canvas that scrolls back asks for a frame');
      frames(6, 40000);
    }
    // saver
    const labels = [];
    const res = w.snSaver.enter({ seed: 7, calm: 0.5, label: l => labels.push(l) });
    ck(res && res.canvas && doc.getElementById('pgSaver') === res.canvas, 'saver enter returns its canvas, in the document');
    const t0 = performance.now(); let n = 0;
    for (let k = 0; k < 500 && raf.length; k++) { const f = raf.shift(); f(t0 + k * 100); n++; }
    const d = w.snSaver.debug(), L = labels.filter(Boolean);
    ck(L.length >= 4 && L.length <= 260 && d, `saver cut ${L.length} labelled states in 50 s of frames (${d && d.order})`);
    ck(L.every(l => l.title && Array.isArray(l.tex) && l.tex.length && l.params.every(p => p.sym && p.value) && !l.code), 'every plate is TeX plus parameters, no code extract');
    for (const l of labels) if (l) { l.tex.forEach(t => tex.add(t)); l.params.forEach(p => tex.add(p.sym)); }
    for (const k of ['zoom', 'morph', 'grid', 'lattice', 'donut']) { w.snSaver.cut(k); for (let j = 0; j < 12 && raf.length; j++) raf.shift()(t0 + 60000 + j * 100); }
    ck(!errors.length, 'the saver runs every shot kind' + (errors.length ? ': ' + errors.join('; ') : ''));
    w.snSaver.exit();
    ck(!doc.getElementById('pgSaver'), 'saver exit removes its canvas');
    if (mode === 'gl') {   // a program that does not link: the saver must paint with the CPU
      calls.failLink = true; const put0 = calls.put;
      w.snSaver.enter({ seed: 3, calm: 0.5, label: () => {} }); w.snSaver.cut('zoom');
      const t1 = performance.now() + 900000;
      for (let k = 0; k < 400 && raf.length; k++) raf.shift()(t1 + k * 40);
      ck(calls.put > put0, `saver with a failed link falls back to the CPU painter (${calls.put - put0} images put)`);
      w.snSaver.exit(); calls.failLink = false;
    }
  } catch (e) { ck(false, 'controls or saver: ' + (e && e.stack || e)); }
  // generated TeX of the readouts
  const m = await import('./main.js');
  ck(m.DPR_CAP === 1.5 && m.bufferSize(800, 500, 3, 1, 2e6)[0] === 1200 && m.bufferSize(800, 500, 1, 1, 2e6)[0] === 800, `DPR is capped at 1.5 (800 px wide at DPR 3 gives ${m.bufferSize(800, 500, 3, 1, 2e6)[0]} px)`);
  { const [bw, bh] = m.bufferSize(1800, 1100, 2, 1, m.MAX_PX); ck(bw * bh <= m.MAX_PX * 1.01 && bw / bh > 1.6 && bw / bh < 1.65, `a large retina stage is capped at about 2 M px (${bw} x ${bh} = ${(bw * bh / 1e6).toFixed(2)} M, aspect kept)`); }
  for (const [t, l] of [[0, Math.log(256)], [1, Math.log(256)], [0.5, Math.log(256)], [1, Math.log(64)], [0.3, Math.log(4096)]]) { tex.add(m.alphaTexOf(t, l)); tex.add(m.symTexOf(t, l)); }
  console.log('RESULT ' + JSON.stringify({ checks, tex: [...tex] }));
}
