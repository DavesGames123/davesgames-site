// ============================================================================
//  STIRLING ENGINE  ·  gas.js — the working gas, drawn as a fluid in the cut
// ────────────────────────────────────────────────────────────────────────────
//  Three layers in one group, all clipped by the section plane:
//    sheets ...... one flat mesh per gas space on the section plane. The
//                  fragment shader finds the mass tag mu at each pixel
//                  (flow.js) and draws noise fixed to mu, so every swirl
//                  and streak moves with the model's gas. No solver and no
//                  render target.
//    trails ...... a short line behind each tracer, along its path
//    tracers ..... tagged parcels of equal mass (follow one at slow speed)
//
//  WHAT COMES FROM THE MODEL. Mass spans, temperature, pressure and the
//  flow between spaces come from E.gas(). Colour is temperature, opacity
//  rises with pressure / temperature (the density), and the glow rises with
//  pressure. WHAT IS DECORATION: the noise, the swirl (mostly across the
//  path; it changes only as fast as the gas moves), the heat shimmer in the
//  hot spaces and the screen lines in the regenerator.
//
//  In the thin pipes the gas crosses the pipe in about one frame. No eye
//  can follow that, so there the pattern is streaks that run in the model's
//  direction at a capped speed (150 mm/s).
//
//  The noise has four scales, fixed in mu. Each space blends the two that
//  give a readable size on screen, so a thin pipe shows long streaks and a
//  wide chamber shows eddies. The sheets take their shape from scene.js
//  gasMap, so they follow the pistons.
//
//  GREP MAP
//    function tempColor ......... the colour scale
//    const VERT / const FRAG .... the sheet shader
//    function createGas ......... the three layers
//      function bind ............ new engine: meshes and path lengths
//      function shape ........... sheet vertices for this pose
//      function update .......... uniforms, sheets and tracers
// ============================================================================
import * as THREE from 'three';
import { makeLayout, layout, locate, tagSpeed, MAX_SPACES } from './flow.js';

const COLD = new THREE.Color(0.22, 0.52, 1.0), MID = new THREE.Color(0.80, 0.66, 0.80), HOT = new THREE.Color(1.0, 0.55, 0.22);
export function tempColor(t, out) {
  t = Math.max(0, Math.min(1, t));
  return t < 0.5 ? out.copy(COLD).lerp(MID, t * 2) : out.copy(MID).lerp(HOT, (t - 0.5) * 2);
}
export const tempCss = t => '#' + tempColor(t, new THREE.Color()).getHexString();

const VERT = `
#include <common>
#include <clipping_planes_pars_vertex>
attribute vec2 st;
varying vec2 vSt;
void main() {
  vSt = st;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <clipping_planes_vertex>
}`;

// st.x = s, the place along the gas path; st.y = across, 0..1
const FRAG = `
#include <common>
#include <clipping_planes_pars_fragment>
uniform float uM0, uM, uRegen, uTh, uTc, uT;
uniform float uMmPerMu;   // path millimetres per unit of mass
uniform float uAcross;    // noise cells across the space
uniform float uSpeed;     // gas speed, 0..1
uniform float uStep;      // gas travel in one frame, mm
uniform float uDash, uLen; // streak offset and path length, mm
uniform float uPress;     // pressure in this turn, 0..1
uniform float uDens;      // density for opacity
uniform float uChurn, uTime, uOpacity;
uniform float uHot, uPipe, uScreens;
varying vec2 vSt;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// the same two formulas as flow.js massFrac
float massFrac(float s) {
  if (uRegen < 0.5 || abs(uTh - uTc) < 0.001) return s;
  return log((uTh + (uTc - uTh) * s) / uTh) / log(uTc / uTh);
}
// noise at one scale: k cycles per unit mass
float layer(float mu, float a, float k, float blur) {
  vec2 p = vec2(mu * k, a);
  vec2 q = p * 0.6 + vec2(uChurn, -uChurn * 0.7);
  float wx = vnoise(q) - 0.5, wy = vnoise(q + vec2(19.2, 7.7)) - 0.5;
  p += vec2(wx * 0.5, wy * 2.2);
#ifdef LITE
  return vnoise(p);
#else
  float b = blur * k;
  float n = (vnoise(p - vec2(b, 0.0)) + vnoise(p) + vnoise(p + vec2(b, 0.0))) / 3.0;
  return n * 0.72 + vnoise(p * 2.3 + 5.1) * 0.28;
#endif
}

void main() {
  #include <clipping_planes_fragment>
  float s = clamp(vSt.x, 0.0, 1.0), t = clamp(vSt.y, 0.0, 1.0);
  float mu = uM0 + uM * massFrac(s);

  // heat shimmer: moves only across the path
  float shimmer = uHot * 0.35 * sin(vSt.x * 23.0 + uTime * 7.0) * sin(t * 11.0 - uTime * 5.0);
  float a = t * uAcross + shimmer;

  // fast gas needs long features: a pattern that jumps near half its own
  // wavelength in one frame seems to run backwards
  float want = max(mix(8.0, 14.0, uPipe), uStep * 6.0);
  float blur = uSpeed * 5.0 / uMmPerMu;
  float n = 0.0, total = 0.0, k = 10.0;
  for (int i = 0; i < 4; i++) {
    // a tent in log4 of the wavelength: two neighbours share the weight
    float w = max(0.0, 1.0 - abs(log2(uMmPerMu / (k * want)) * 0.5));
    if (i == 0) w = max(w, step(uMmPerMu / (k * want), 1.0));
    if (i == 3) w = max(w, step(1.0, uMmPerMu / (k * want)));
    if (w > 0.0) { n += w * layer(mu, a, k, blur); total += w; }
    k *= 4.0;
  }
  n /= max(total, 0.001);
  // gas too fast to follow by eye (the pipes): streaks that run the
  // model's way at a capped speed take over from the mass pattern
  float lambda = clamp(want, uMmPerMu / 640.0, uMmPerMu / 10.0);
  float fast = max(smoothstep(0.17, 0.34, uStep / lambda), uPipe * smoothstep(1.5, 5.0, uStep));
  float dash = vnoise(vec2((s * uLen - uDash) / 9.0, a * 1.7));
  n = mix(n, dash, fast);
  float wisp = smoothstep(0.25, 0.78, n);
  float fil = pow(clamp(1.0 - abs(n - 0.5) * 5.0, 0.0, 1.0), 2.0);   // bright filaments

  // temperature: isothermal in a space, a linear fall through the screens
  float T = uRegen > 0.5 ? mix(uTh, uTc, s) : uT;
  float h = abs(uTh - uTc) < 0.001 ? 0.0 : clamp((T - uTc) / (uTh - uTc), 0.0, 1.0);
  vec3 cold = vec3(0.10, 0.42, 1.0), mid = vec3(0.72, 0.42, 0.82), hot = vec3(1.0, 0.42, 0.08);
  vec3 col = h < 0.5 ? mix(cold, mid, h * 2.0) : mix(mid, hot, h * 2.0 - 1.0);
  vec3 bright = mix(vec3(0.70, 0.90, 1.0), vec3(1.0, 0.88, 0.50), h);
  col = mix(col * 0.55, col, wisp);
  col = mix(col, bright, fil * (0.35 + 0.45 * uSpeed + 0.2 * uPress));

  // near the walls: a glow at the hot end, a mist at the cold end
  float edge = pow(abs(t * 2.0 - 1.0), 3.0);
  col += (uHot * vec3(0.35, 0.14, 0.02) + (1.0 - uHot) * (1.0 - h) * vec3(0.10, 0.18, 0.24)) * edge * (0.5 + n);
  col *= 0.85 + 0.4 * uPress;

  float alpha = uDens * (0.30 + 0.70 * wisp + 0.25 * fil);
  alpha += 0.12 * edge * (1.0 - uPipe);

  // regenerator screens: thin dark wires that the gas squeezes between
  if (uScreens > 0.0) {
    float wire = smoothstep(0.55, 0.95, abs(fract(s * uScreens) - 0.5) * 2.0);
    float gap = 0.5 + 0.5 * sin(t * 38.0 + floor(s * uScreens) * 3.14159);
    col = mix(col, col * 0.35, wire * gap);
    col += bright * (1.0 - wire) * fil * uSpeed * 0.3;
  }
  // soft rim so a sheet does not end in a hard line
  float rim = smoothstep(0.0, 0.07, t) * smoothstep(0.0, 0.07, 1.0 - t);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.94) * (0.45 + 0.55 * rim) * uOpacity);
}`;

function sprite() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.85)'); r.addColorStop(0.65, 'rgba(255,255,255,0.22)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const Z = -0.3;           // the sheets sit just behind the section plane
const PIPE_SEG = 48;
// how each space lies in gasMap: 'wide' runs along f, across v; 'tall' runs
// along f, across u; 'pipe' is a path with a ribbon round it
const FORM = { hot: 'wide', cold: 'wide', regen: 'tall', power: 'tall', hotPipe: 'pipe', coldPipe: 'pipe', transfer: 'pipe' };

// o: { coarse }
export function createGas(n, plane, o = {}) {
  const object = new THREE.Group();
  let opacity = 1;

  // ── sheets ────────────────────────────────────────────────────────────────
  const sheets = [];
  for (let j = 0; j < MAX_SPACES; j++) {
    const uniforms = {};
    for (const k of ['uM0', 'uM', 'uRegen', 'uTh', 'uTc', 'uT', 'uMmPerMu', 'uAcross', 'uSpeed', 'uStep', 'uDash', 'uLen', 'uPress', 'uDens', 'uChurn', 'uTime', 'uOpacity', 'uHot', 'uPipe', 'uScreens']) uniforms[k] = { value: 0 };
    const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, defines: o.coarse ? { LITE: 1 } : {}, transparent: true, depthWrite: false, side: THREE.DoubleSide, clipping: true, clippingPlanes: [plane] });
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.visible = false;
    object.add(mesh);
    sheets.push({ mesh, mat, u: uniforms, form: 'wide', seg: 1, len: 1, across: 1, dash: 0 });
  }

  // ── tracers and trails ────────────────────────────────────────────────────
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const tpos = new Float32Array(n * 6), tcol = new Float32Array(n * 8);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 3.4, map: sprite(), vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true, clippingPlanes: [plane] });
  const points = new THREE.Points(geo, mat);
  const tgeo = new THREE.BufferGeometry();
  tgeo.setAttribute('position', new THREE.BufferAttribute(tpos, 3));
  tgeo.setAttribute('color', new THREE.BufferAttribute(tcol, 4));
  const tmat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, clippingPlanes: [plane] });
  const trails = new THREE.LineSegments(tgeo, tmat);
  points.frustumCulled = trails.frustumCulled = false;
  trails.renderOrder = 2; points.renderOrder = 3;
  object.add(trails, points);

  let seed = 12345; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const P = [];
  for (let i = 0; i < n; i++) P.push({ mu: (i + rnd()) / n, u: 0.04 + 0.92 * rnd(), v: 0.04 + 0.92 * rnd(), w: rnd() * 0.5 });

  const now = makeLayout(), was = makeLayout(), at = { j: 0, s: 0 }, old = { j: 0, s: 0 };
  const c = new THREE.Color(), white = new THREE.Color(1, 1, 1);
  let bound = null, churn = 0, time = 0;

  // a new engine: one grid per space, and the path lengths
  function bind(gs, k, map) {
    bound = map;
    sheets.forEach((q, j) => {
      const s = gs.S[j];
      q.mesh.visible = !!(s && map[s.id]);
      if (!q.mesh.visible) return;
      q.form = FORM[s.id] || 'pipe';
      q.seg = q.form === 'pipe' ? PIPE_SEG : 1;
      const nv = (q.seg + 1) * 2, st = new Float32Array(nv * 2), idx = [];
      for (let i = 0; i <= q.seg; i++) for (let a = 0; a < 2; a++) { st[(i * 2 + a) * 2] = i / q.seg; st[(i * 2 + a) * 2 + 1] = a; }
      for (let i = 0; i < q.seg; i++) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
      q.mesh.geometry.dispose();
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
      g.setAttribute('st', new THREE.BufferAttribute(st, 2));
      g.setIndex(idx);
      q.mesh.geometry = g;
      q.u.uPipe.value = q.form === 'pipe' ? 1 : 0;
      q.u.uHot.value = s.kind === 'h' ? 1 : 0;
      q.u.uRegen.value = s.kind === 'r' ? 1 : 0;
      q.u.uScreens.value = s.kind === 'r' ? 17 : 0;
      shape(q, map[s.id], k);
    });
  }

  // the sheet vertices from gasMap. Writes q.len (path) and q.across (mm)
  function shape(q, fn, k) {
    const a = q.mesh.geometry.attributes.position, p = a.array;
    const set = (i, x, y) => { p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = Z; };
    if (q.form === 'pipe') {
      let len = 0, px = 0, py = 0;
      for (let i = 0; i <= q.seg; i++) {
        const f = i / q.seg, m = fn(f, 0.5, 0.5, 0, k);
        const e = fn(Math.max(0, f - 0.01), 0.5, 0.5, 0, k), g = fn(Math.min(1, f + 0.01), 0.5, 0.5, 0, k);
        const d = Math.hypot(g[0] - e[0], g[1] - e[1]) || 1, nx = -(g[1] - e[1]) / d * 2.5, ny = (g[0] - e[0]) / d * 2.5;
        set(i * 2, m[0] - nx, m[1] - ny); set(i * 2 + 1, m[0] + nx, m[1] + ny);
        if (i) len += Math.hypot(m[0] - px, m[1] - py);
        px = m[0]; py = m[1];
      }
      q.len = len; q.across = 5;
    } else {
      // gasMap keeps parcels about 1 mm off the walls: reach out to them
      const wide = q.form === 'wide';
      const at0 = (f, t) => wide ? fn(f, 0.5, t, 0, k) : fn(f, t, 0.5, 0, k);
      const A = at0(0, 0), B = at0(1, 0), C = at0(0, 1);
      const len = Math.hypot(B[0] - A[0], B[1] - A[1]), across = Math.hypot(C[0] - A[0], C[1] - A[1]);
      const ds = wide ? 0.04 : 0.8 / Math.max(1, len), dt = Math.min(0.2, (wide ? 0.9 : 1.4) / Math.max(1, across));
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const f = i ? 1 + ds : -ds, t = j ? 1 + dt : -dt;
        set(i * 2 + j, A[0] + (B[0] - A[0]) * f + (C[0] - A[0]) * t, A[1] + (B[1] - A[1]) * f + (C[1] - A[1]) * t);
      }
      q.len = len * (1 + 2 * ds); q.across = across;
    }
    a.needsUpdate = true;
  }

  // gs = E.gas(k, Th); map = scene gasMap; cyc = E.cycle(...); dt in seconds
  function update(gs, k, map, Th, Tc, cyc, dt) {
    const fresh = bound !== map;
    if (fresh) { bind(gs, k, map); layout(gs, Th, Tc, was); }
    layout(gs, Th, Tc, now);
    const step = Math.max(1e-3, dt), span = Th - Tc;
    const press = cyc && cyc.Pmax > cyc.Pmin ? Math.max(0, Math.min(1, (gs.P - cyc.Pmin) / (cyc.Pmax - cyc.Pmin))) : 0.5;
    let fast = 0;
    for (let j = 0; j < now.n; j++) {
      const q = sheets[j], fn = map[now.id[j]];
      if (!q.mesh.visible) continue;
      if (q.form !== 'pipe') shape(q, fn, k);
      const v = tagSpeed(was, now, j, 0.5, step), speed = Math.abs(v) * q.len;   // mm/s
      fast += speed / now.n;
      const u = q.u, T = now.T[j];
      u.uM0.value = now.m0[j]; u.uM.value = now.m[j]; u.uTh.value = Th; u.uTc.value = Tc; u.uT.value = T;
      u.uMmPerMu.value = q.len / Math.max(1e-5, now.m[j]);
      u.uAcross.value = Math.max(1.6, q.across / 6);
      u.uSpeed.value = speed / (speed + 250);
      u.uStep.value = speed * step;
      q.dash = (q.dash + Math.sign(v) * Math.min(150, speed) * step + 4608) % 4608;
      u.uDash.value = q.dash; u.uLen.value = q.len;
      u.uPress.value = press;
      u.uDens.value = Math.min(0.85, 0.42 * Math.sqrt(Tc / T) * (0.65 + 0.7 * press) + (q.form === 'pipe' ? 0.18 : 0));
      u.uOpacity.value = opacity;
    }
    // the swirl changes only as fast as the gas moves
    churn = (churn + Math.min(400, fast) * step / 45) % 256;
    time = (time + step) % 600;
    for (const q of sheets) { q.u.uChurn.value = churn; q.u.uTime.value = time; }

    for (let i = 0; i < n; i++) {
      const p = P[i];
      locate(now, p.mu, at); locate(was, p.mu, old);
      const id = now.id[at.j], fn = map[id];
      // where it came from: in this space, or through the end it entered by
      const from = old.j === at.j ? old.s : old.j < at.j ? 0 : 1;
      const v = (at.s - from) / step, len = sheets[at.j].len;
      const back = Math.max(-9, Math.min(9, v * len * 0.09)) / Math.max(1, len);
      const tail = Math.max(0, Math.min(1, at.s - back));
      const a = fn(at.s, p.u, p.v, p.w, k), b = fn(tail, p.u, p.v, p.w, k);
      for (let d = 0; d < 3; d++) { pos[i * 3 + d] = tpos[i * 6 + d] = a[d]; tpos[i * 6 + 3 + d] = b[d]; }
      const T = now.kind[at.j] === 'r' ? Th - span * at.s : now.T[at.j];
      tempColor(span > 1e-3 ? (T - Tc) / span : 0, c).lerp(white, 0.55);
      col[i * 3] = tcol[i * 8] = tcol[i * 8 + 4] = c.r;
      col[i * 3 + 1] = tcol[i * 8 + 1] = tcol[i * 8 + 5] = c.g;
      col[i * 3 + 2] = tcol[i * 8 + 2] = tcol[i * 8 + 6] = c.b;
      tcol[i * 8 + 3] = 0.75; tcol[i * 8 + 7] = 0;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    tgeo.attributes.position.needsUpdate = true;
    tgeo.attributes.color.needsUpdate = true;
    layout(gs, Th, Tc, was);
  }

  function setOpacity(a) {
    opacity = a; object.visible = a > 0.01;
    mat.opacity = 0.85 * a; tmat.opacity = a;
  }
  function dispose() {
    for (const q of sheets) { q.mesh.geometry.dispose(); q.mat.dispose(); }
    geo.dispose(); tgeo.dispose(); mat.map.dispose(); mat.dispose(); tmat.dispose();
  }
  return { object, update, setOpacity, dispose };
}
