// ============================================================================
//  NON-EUCLIDEAN WORLDS  ·  trace.wgsl - full-screen portal ray tracer
// ----------------------------------------------------------------------------
//  One fragment per pixel. The ray finds the nearest primitive (oriented box
//  or sphere) and the nearest portal in front of it. A portal hit sends the
//  ray through the portal's affine map and the loop goes on (up to maxHops);
//  scale portals change sacc, the world-per-start-unit scale, which keeps fog
//  and line widths right in shrunk or grown spaces. A primitive hit is shaded
//  once: pattern, point lights with shadow rays, sun, short-ray AO, fog.
//  Layouts match packPrims / packMats / packPortals / packLights in world.js.
//
//  grep -n targets: struct Prim  fn hitBox  fn hitSphere  fn hitPortal
//    fn nearest  fn nearestS  fn anyHitS  fn slotEnter  fn pattern  fn shade  fn fs  PF_
// ============================================================================

struct Uni {
  eye: vec4f, right: vec4f, up: vec4f, fwd: vec4f,   // fwd.w = tan(fov / 2)
  res: vec4f,                                        // w, h, time, ao on (0/1)
  counts: vec4u,                                     // prims, portals, lights, maxHops
  sunDir: vec4f, sunCol: vec4f,                      // sunDir.w = intensity
  skyTop: vec4f, skyHor: vec4f,                      // skyHor.w = fog density
  fogCol: vec4f,                                     // w = ambient
  extra: vec4f,                                      // x = show seams, y = hop tint, z = static prims, w = slots
};
struct Prim { c: vec4f, h: vec4f, r0: vec4f, r1: vec4f, r2: vec4f };   // c.w kind, h.w mat, r0.w ps, r1.w flags
struct Mat { col: vec4f, p: vec4f };                                  // col.w pattern; p = emit, gloss, cell
struct Portal { c: vec4f, r: vec4f, u: vec4f, n: vec4f, m0: vec4f, m1: vec4f, m2: vec4f, m3: vec4f, tint: vec4f };
struct Light { p: vec4f, col: vec4f };
struct Slot { lo: vec4f, hi: vec4f };                                // lo.w first prim, hi.w count; statics packed in island order

@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var<storage, read> prims: array<Prim>;
@group(0) @binding(2) var<storage, read> mats: array<Mat>;
@group(0) @binding(3) var<storage, read> portals: array<Portal>;
@group(0) @binding(4) var<storage, read> lights: array<Light>;
@group(0) @binding(5) var<storage, read> slots: array<Slot>;

const EPS = 1e-4;
const BIG = 1e9;
const PF_ELLIPSE = 1u;
const PF_RIM = 2u;
const PF_MIRROR = 4u;
const PF_UNLINKED = 8u;
const PRIM_AVATAR = 1u;
const PRIM_NOSHADOW = 2u;

struct Hit { t: f32, n: vec3f, id: i32 };
struct PHit { t: f32, edge: f32, id: i32 };

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}

fn rotOf(p: Prim) -> mat3x3f { return mat3x3f(p.r0.xyz, p.r1.xyz, p.r2.xyz); }

fn hitBox(p: Prim, o: vec3f, d: vec3f) -> Hit {
  var h: Hit; h.t = BIG; h.id = -1;
  let R = rotOf(p);
  let lo = (o - p.c.xyz) * R;          // R^T (o - c)
  let ld = d * R;
  let sd = select(vec3f(1e-12), vec3f(-1e-12), ld < vec3f(0.0));
  let dd = select(ld, sd, abs(ld) < vec3f(1e-12));
  let inv = 1.0 / dd;
  let t1 = (-p.h.xyz - lo) * inv;
  let t2 = (p.h.xyz - lo) * inv;
  let a = min(t1, t2);
  let b = max(t1, t2);
  let tn = max(max(a.x, a.y), a.z);
  let tf = min(min(b.x, b.y), b.z);
  if (tf < tn || tn <= EPS) { return h; }
  var nl = vec3f(0.0);
  if (tn == a.x) { nl.x = -sign(ld.x); } else if (tn == a.y) { nl.y = -sign(ld.y); } else { nl.z = -sign(ld.z); }
  h.t = tn; h.n = R * nl;
  return h;
}

fn hitSphere(p: Prim, o: vec3f, d: vec3f) -> Hit {
  var h: Hit; h.t = BIG; h.id = -1;
  let oc = o - p.c.xyz;
  let r = p.h.x;
  let b = dot(oc, d);
  let c = dot(oc, oc) - r * r;
  let disc = b * b - c;
  if (disc < 0.0) { return h; }
  let t = -b - sqrt(disc);
  if (t <= EPS) { return h; }
  h.t = t; h.n = normalize(oc + d * t);
  return h;
}

fn hitPrim(p: Prim, o: vec3f, d: vec3f) -> Hit {
  if (p.c.w > 0.5) { return hitSphere(p, o, d); }
  return hitBox(p, o, d);
}

fn nearest(o: vec3f, d: vec3f, tmax: f32, skip: u32) -> Hit {
  var best: Hit; best.t = tmax; best.id = -1;
  for (var i = 0u; i < U.counts.x; i++) {
    let p = prims[i];
    if ((u32(p.r1.w) & skip) != 0u) { continue; }
    let h = hitPrim(p, o, d);
    if (h.t < best.t) { best = h; best.id = i32(i); }
  }
  return best;
}

// ---- slot culling (two levels): slotTable in world.js groups the statics into
// islands whose boxes do not overlap. A ray tests an island's prims only if it
// enters the island box before its best hit. Exact. Dynamic prims (index >=
// extra.z) are always tested.
fn slotEnter(S: Slot, o: vec3f, inv: vec3f) -> f32 {
  let t1 = (S.lo.xyz - o) * inv; let t2 = (S.hi.xyz - o) * inv;
  let tn = min(t1, t2); let tf = max(t1, t2);
  let a = max(max(tn.x, tn.y), max(tn.z, 0.0)); let b = min(tf.x, min(tf.y, tf.z));
  return select(BIG, a, a <= b);
}
fn safeInv(d: vec3f) -> vec3f { return 1.0 / select(d, vec3f(1e-12), abs(d) < vec3f(1e-12)); }
fn nearestS(o: vec3f, d: vec3f, tmax: f32, skip: u32) -> Hit {
  var best: Hit; best.t = tmax; best.id = -1;
  let inv = safeInv(d);
  for (var k = 0u; k < u32(U.extra.w); k++) {
    let S = slots[k];
    if (slotEnter(S, o, inv) >= best.t) { continue; }
    let a = u32(S.lo.w); let n = u32(S.hi.w);
    for (var i = a; i < a + n; i++) {
      let p = prims[i];
      if ((u32(p.r1.w) & skip) != 0u) { continue; }
      let h = hitPrim(p, o, d);
      if (h.t < best.t) { best = h; best.id = i32(i); }
    }
  }
  for (var i = u32(U.extra.z); i < U.counts.x; i++) {
    let p = prims[i];
    if ((u32(p.r1.w) & skip) != 0u) { continue; }
    let h = hitPrim(p, o, d);
    if (h.t < best.t) { best = h; best.id = i32(i); }
  }
  return best;
}
fn anyHitS(o: vec3f, d: vec3f, tmax: f32) -> bool {
  let inv = safeInv(d);
  for (var k = 0u; k < u32(U.extra.w); k++) {
    let S = slots[k];
    if (slotEnter(S, o, inv) >= tmax) { continue; }
    let a = u32(S.lo.w); let n = u32(S.hi.w);
    for (var i = a; i < a + n; i++) {
      let p = prims[i];
      if ((u32(p.r1.w) & (PRIM_AVATAR | PRIM_NOSHADOW)) != 0u) { continue; }
      if (hitPrim(p, o, d).t < tmax) { return true; }
    }
  }
  for (var i = u32(U.extra.z); i < U.counts.x; i++) {
    let p = prims[i];
    if ((u32(p.r1.w) & (PRIM_AVATAR | PRIM_NOSHADOW)) != 0u) { continue; }
    if (hitPrim(p, o, d).t < tmax) { return true; }
  }
  return false;
}

fn anyHit(o: vec3f, d: vec3f, tmax: f32) -> bool {
  for (var i = 0u; i < U.counts.x; i++) {
    let p = prims[i];
    if ((u32(p.r1.w) & (PRIM_AVATAR | PRIM_NOSHADOW)) != 0u) { continue; }
    let h = hitPrim(p, o, d);
    if (h.t < tmax) { return true; }
  }
  return false;
}

fn hitPortal(P: Portal, o: vec3f, d: vec3f) -> PHit {
  var h: PHit; h.t = BIG; h.id = -1; h.edge = 0.0;
  if (P.tint.w > 0.5) { return h; }
  let dn = dot(d, P.n.xyz);
  if (dn > -1e-7) { return h; }
  let t = dot(P.c.xyz - o, P.n.xyz) / dn;
  if (t <= EPS) { return h; }
  let q = o + d * t - P.c.xyz;
  let x = dot(q, P.r.xyz) / P.c.w;
  let y = dot(q, P.u.xyz) / P.r.w;
  var e = max(abs(x), abs(y));
  if ((u32(P.n.w) & PF_ELLIPSE) != 0u) { e = length(vec2f(x, y)); }
  if (e > 1.0) { return h; }
  h.t = t; h.edge = e;
  return h;
}

fn nearestPortal(o: vec3f, d: vec3f, tmax: f32) -> PHit {
  var best: PHit; best.t = tmax; best.id = -1; best.edge = 0.0;
  for (var i = 0u; i < U.counts.y; i++) {
    let h = hitPortal(portals[i], o, d);
    if (h.t < best.t) { best = h; best.id = i32(i); }
  }
  return best;
}

// ------------------------------------------------------------------ shading
fn pattern(kind: i32, lp: vec3f, nl: vec3f, ps: f32, foot: f32) -> f32 {
  let an = abs(nl);
  var q = lp.xy;
  if (an.x > 0.5) { q = lp.yz; } else if (an.y > 0.5) { q = lp.xz; }
  q = q / ps;
  let w = clamp(foot / ps, 0.004, 0.25);
  let fadeAA = 1.0 - smoothstep(0.05, 0.25, w);
  if (kind == 1) {
    let g2 = abs(fract(q - 0.5) - 0.5);
    let g = min(g2.x, g2.y);
    return 1.0 - 0.32 * (1.0 - smoothstep(0.012, 0.012 + w * 1.5, g)) * fadeAA;
  }
  if (kind == 2) {
    let c = (i32(floor(q.x)) + i32(floor(q.y))) & 1;
    let fa = smoothstep(0.05, 0.3, w);
    return 0.86 + 0.14 * f32(c) * (1.0 - fa) + 0.07 * fa;
  }
  if (kind == 3) {
    let v = abs(fract(q.y * 2.0) - 0.5);
    return 0.9 + 0.1 * smoothstep(0.22, 0.28, v);
  }
  if (kind == 4) {
    let row = i32(floor(q.y * 2.0));
    let x = q.x + f32(row & 1) * 0.5;
    let g = min(0.5 - abs(fract(x) - 0.5), (0.5 - abs(fract(q.y * 2.0) - 0.5)) * 0.5);
    return 1.0 - 0.3 * (1.0 - smoothstep(0.015, 0.03 + w * 1.5, g)) * fadeAA;
  }
  return 1.0;
}

fn sky(d: vec3f) -> vec3f {
  if (U.sunDir.w <= 0.0) { return U.fogCol.xyz; }
  let k = sqrt(max(d.y, 0.0));
  var c = mix(U.skyHor.xyz, U.skyTop.xyz, k);
  let sd = max(dot(d, U.sunDir.xyz), 0.0);
  c += U.sunCol.xyz * (pow(sd, 400.0) * 4.0 + pow(sd, 8.0) * 0.15);
  return c;
}

fn fogMix(c: vec3f, dist: f32) -> vec3f {
  let f = 1.0 - exp(-dist * U.skyHor.w);
  return mix(c, U.fogCol.xyz, f);
}

fn shade(h: Hit, o: vec3f, d: vec3f, sacc: f32, dist: f32) -> vec3f {
  let P = prims[u32(h.id)];
  let m = mats[u32(P.h.w)];
  let R = rotOf(P);
  let pw = o + d * h.t;
  let lp = pw * R;
  let nl = h.n * R;
  let pixAngle = 2.0 * U.fwd.w / U.res.y;
  let foot = dist * pixAngle * sacc;
  let base = m.col.xyz * pattern(i32(m.col.w), lp, nl, P.r0.w * m.p.z, foot);
  if (m.p.x > 0.0) { return base * m.p.x; }
  let n = h.n;
  let p = pw + n * (2e-3 * sacc);
  let hemi = 0.72 + 0.28 * n.y;
  var ao = 1.0;
  if (U.res.w > 0.5) {
    let t1 = normalize(cross(n, select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(n.x) > 0.7)));
    let t2 = cross(n, t1);
    let L = 0.55 * sacc;
    var occ = 0.0;
    if (anyHitS(p, normalize(n + t1 * 0.9), L)) { occ += 1.0; }
    if (anyHitS(p, normalize(n - t1 * 0.9), L)) { occ += 1.0; }
    if (anyHitS(p, normalize(n + t2 * 0.9), L)) { occ += 1.0; }
    if (anyHitS(p, normalize(n - t2 * 0.9), L)) { occ += 1.0; }
    ao = 1.0 - 0.13 * occ;
  }
  var col = base * U.fogCol.w * hemi * ao;
  for (var i = 0u; i < U.counts.z; i++) {
    let Lt = lights[i];
    let ld = Lt.p.xyz - p;
    let dl = length(ld);
    if (dl > Lt.p.w) { continue; }
    let l = ld / dl;
    let ndl = dot(n, l);
    if (ndl <= 0.0) { continue; }
    if (anyHitS(p, l, dl)) { continue; }
    let x = dl / Lt.p.w;
    let w = pow(max(0.0, 1.0 - x * x), 2.0);
    let fall = w / (1.0 + 6.0 * x * x);
    var spec = 0.0;
    if (m.p.y > 0.0) { spec = m.p.y * pow(max(dot(reflect(-l, n), -d), 0.0), 40.0); }
    col += (base * ndl + vec3f(spec)) * Lt.col.xyz * fall * (0.6 + 0.4 * ao);
  }
  if (U.sunDir.w > 0.0) {
    let ndl = dot(n, U.sunDir.xyz);
    if (ndl > 0.0) {
      if (!anyHitS(p, U.sunDir.xyz, 1e4)) { col += base * U.sunCol.xyz * U.sunDir.w * ndl; }
    }
  }
  return col;
}

@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = vec2f(fc.x / U.res.x * 2.0 - 1.0, 1.0 - fc.y / U.res.y * 2.0);
  let asp = U.res.x / U.res.y;
  let tf = U.fwd.w;
  var d = normalize(U.fwd.xyz + U.right.xyz * (uv.x * asp * tf) + U.up.xyz * (uv.y * tf));
  var o = U.eye.xyz;
  var sacc = 1.0;
  var dist = 0.0;
  var tint = vec3f(1.0);
  var col = U.fogCol.xyz;
  var done = false;
  for (var hop = 0u; hop <= U.counts.w; hop++) {
    var skip = 0u;
    if (hop == 0u) { skip = PRIM_AVATAR; }
    // portal first, then prims up to it: a ray through a doorway stays inside its island box
    let ph0 = nearestPortal(o, d, BIG);
    let h = nearestS(o, d, ph0.t, skip);
    var ph = ph0;
    if (h.id >= 0) { ph.id = -1; }
    if (ph.id >= 0) {
      let P = portals[u32(ph.id)];
      let fl = u32(P.n.w);
      if ((fl & PF_UNLINKED) != 0u) {
        let sw = 0.5 + 0.5 * sin(ph.edge * 18.0 - U.res.z * 3.0);
        col = fogMix(mix(vec3f(0.12, 0.13, 0.16), P.tint.xyz, 0.25 + 0.35 * sw), dist + ph.t / sacc);
        done = true; break;
      }
      if ((fl & PF_RIM) != 0u && ph.edge > 0.9) {
        col = fogMix(P.tint.xyz * (1.2 + 0.6 * smoothstep(0.9, 1.0, ph.edge)), dist + ph.t / sacc);
        done = true; break;
      }
      dist += ph.t / sacc;
      let M = mat4x4f(P.m0, P.m1, P.m2, P.m3);
      let hp = o + d * ph.t;
      o = (M * vec4f(hp, 1.0)).xyz;
      d = normalize((M * vec4f(d, 0.0)).xyz);
      sacc *= P.u.w;
      if ((fl & PF_MIRROR) != 0u) { tint *= P.tint.xyz; } else { tint *= mix(vec3f(1.0), P.tint.xyz, 0.12); }
      if (U.extra.x > 0.5 && ph.edge > 0.97) { tint *= vec3f(1.6, 0.6, 1.4); }
      if (U.extra.y > 0.5) { tint *= vec3f(0.93, 0.97, 1.0); }
      continue;
    }
    if (h.id < 0) { col = sky(d); done = true; break; }
    dist += h.t / sacc;
    col = fogMix(shade(h, o, d, sacc, dist), dist);
    done = true; break;
  }
  if (!done) { col = U.fogCol.xyz; }
  col *= tint;
  // filmic-ish tone curve, then gamma (the canvas is not sRGB)
  col = col / (1.0 + col * 0.35);
  col = pow(max(col, vec3f(0.0)), vec3f(1.0 / 2.2));
  // a triangular dither of one 8-bit step: smooth light falloff shows no bands
  let n1 = fract(sin(dot(fc.xy, vec2f(12.9898, 78.233))) * 43758.5453);
  let n2 = fract(sin(dot(fc.xy + vec2f(0.37, 0.71), vec2f(12.9898, 78.233))) * 43758.5453);
  col += vec3f((n1 + n2 - 1.0) / 255.0);
  return vec4f(col, 1.0);
}
