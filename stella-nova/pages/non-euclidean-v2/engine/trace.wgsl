// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  engine/trace.wgsl - portal ray tracer, pass 1
// ----------------------------------------------------------------------------
//  One fragment per pixel, written in linear light to an rgba16float
//  accumulation target. Pass 2 (blit.wgsl) applies the tone curve.
//  The ray finds the nearest prim through the BVH (statics) plus a linear
//  scan of the dynamic prims, and the nearest portal by a linear scan. A
//  portal hit sends the ray through the portal's affine map (v1 rule).
//  Prim kinds: 0 box, 1 sphere, 2 cylinder, 3 capsule, 4 wedge (engine/prims.js).
//  Materials with a texture layer use triplanar albedo, normal and ORM maps
//  from texture arrays, in the prim's local frame (textures move with the
//  prim). Other materials use the v1 patterns, plus pattern 5
//  (book spines: one shaded stripe per cell, pcg hash; CPU copy in v1 trace.js).
//  Progressive refinement: U.extra2.x is the frame index while the view is
//  still. Frame 0 is the v1 look (pixel centre, hard shadows, four fixed AO
//  rays). Frame f > 0 jitters the pixel, samples area lights and the sun disc,
//  casts two cosine AO rays, and blends 1 / (f + 1) into the previous frame.
//  Layouts match engine/pack.js and engine/bvh.js.
//
//  grep -n targets: struct Uni  struct Node  fn hitKind  fn slabHit
//    fn hitCylinder  fn hitCapsule  fn nearestB  fn anyB  fn hitPortal
//    fn triplanar  fn pattern  fn shade  fn fs  fn pcg
// ============================================================================

struct Uni {
  eye: vec4f, right: vec4f, up: vec4f, fwd: vec4f,   // fwd.w = tan(fov / 2)
  res: vec4f,                                        // w, h, time, ao on (0/1)
  counts: vec4u,                                     // prims, portals, lights, maxHops
  sunDir: vec4f, sunCol: vec4f,                      // sunDir.w = intensity, sunCol.w = sun disc radius (rad)
  skyTop: vec4f, skyHor: vec4f,                      // skyHor.w = fog density
  fogCol: vec4f,                                     // w = ambient
  extra: vec4f,                                      // seams, hop tint, static prims, BVH nodes
  extra2: vec4f,                                     // frame index, textures on, 0, 0
};
struct Prim { c: vec4f, h: vec4f, r0: vec4f, r1: vec4f, r2: vec4f };   // c.w kind, h.w mat, r0.w ps, r1.w flags
struct Mat { col: vec4f, p: vec4f, q: vec4f };                        // col.w pattern; p = emit, gloss, cell, layer; q = tile, bump
struct Portal { c: vec4f, r: vec4f, u: vec4f, n: vec4f, m0: vec4f, m1: vec4f, m2: vec4f, m3: vec4f, tint: vec4f };
struct Light { p: vec4f, col: vec4f };                                // p.w range, col.w radius
struct Node { lo: vec4f, hi: vec4f };                                 // lo.w first or right child, hi.w count (0 = inner)

@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var<storage, read> prims: array<Prim>;
@group(0) @binding(2) var<storage, read> mats: array<Mat>;
@group(0) @binding(3) var<storage, read> portals: array<Portal>;
@group(0) @binding(4) var<storage, read> lights: array<Light>;
@group(0) @binding(5) var<storage, read> nodes: array<Node>;
@group(0) @binding(6) var samp: sampler;
@group(0) @binding(7) var texAlbedo: texture_2d_array<f32>;
@group(0) @binding(8) var texNormal: texture_2d_array<f32>;
@group(0) @binding(9) var texOrm: texture_2d_array<f32>;
@group(0) @binding(10) var prevAcc: texture_2d<f32>;

const EPS = 1e-4;
const BIG = 1e9;
const PI = 3.14159265;
const PF_ELLIPSE = 1u;
const PF_RIM = 2u;
const PF_MIRROR = 4u;
const PF_UNLINKED = 8u;
const PRIM_AVATAR = 1u;
const PRIM_NOSHADOW = 2u;
const TEX_SIZE = 512.0;

struct Hit { t: f32, n: vec3f, id: i32 };
struct PHit { t: f32, edge: f32, id: i32 };

var<private> seed: u32;
fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn rnd() -> f32 { seed = pcg(seed); return f32(seed) / 4294967296.0; }
fn rndSphere() -> vec3f {
  let z = rnd() * 2.0 - 1.0; let a = rnd() * 2.0 * PI; let r = sqrt(max(0.0, 1.0 - z * z));
  return vec3f(r * cos(a), r * sin(a), z);
}

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}

fn rotOf(p: Prim) -> mat3x3f { return mat3x3f(p.r0.xyz, p.r1.xyz, p.r2.xyz); }
fn guard(v: vec3f) -> vec3f {
  let sd = select(vec3f(1e-12), vec3f(-1e-12), v < vec3f(0.0));
  return select(v, sd, abs(v) < vec3f(1e-12));
}

// ------------------------------------------------------------------ prim kinds (local frame)
// returns vec4(t, local normal); t = BIG for no entry hit
fn slabHit(h: vec3f, lo: vec3f, ld: vec3f, wedge: bool) -> vec4f {
  let dd = guard(ld);
  let inv = 1.0 / dd;
  let t1 = (-h - lo) * inv;
  let t2 = (h - lo) * inv;
  let a = min(t1, t2);
  let b = max(t1, t2);
  var tn = max(max(a.x, a.y), a.z);
  var tf = min(min(b.x, b.y), b.z);
  var nl = vec3f(0.0);
  if (tn == a.x) { nl.x = -sign(dd.x); } else if (tn == a.y) { nl.y = -sign(dd.y); } else { nl.z = -sign(dd.z); }
  if (wedge) {
    let np = normalize(vec3f(0.0, 1.0 / h.y, 1.0 / h.z));
    let den = dot(np, ld);
    let num = -dot(np, lo);
    if (abs(den) < 1e-12) {
      if (num < 0.0) { return vec4f(BIG); }
    } else if (den > 0.0) {
      tf = min(tf, num / den);
    } else if (num / den > tn) {
      tn = num / den; nl = np;
    }
  }
  if (tf < tn || tn <= EPS) { return vec4f(BIG); }
  return vec4f(tn, nl);
}

fn hitCylinder(h: vec3f, lo: vec3f, ld: vec3f) -> vec4f {
  let r = h.x; let hh = h.y;
  var best = vec4f(BIG);
  let a = ld.x * ld.x + ld.z * ld.z;
  if (a > 1e-12) {
    let b = lo.x * ld.x + lo.z * ld.z;
    let c = lo.x * lo.x + lo.z * lo.z - r * r;
    let disc = b * b - a * c;
    if (disc >= 0.0) {
      let t = (-b - sqrt(disc)) / a;
      let y = lo.y + t * ld.y;
      if (t > EPS && abs(y) <= hh) { best = vec4f(t, (lo.x + t * ld.x) / r, 0.0, (lo.z + t * ld.z) / r); }
    }
  }
  if (abs(ld.y) > 1e-12) {
    let s = select(1.0, -1.0, ld.y > 0.0);
    let t = (s * hh - lo.y) / ld.y;
    let x = lo.x + t * ld.x;
    let z = lo.z + t * ld.z;
    if (t > EPS && x * x + z * z <= r * r && t < best.x) { best = vec4f(t, 0.0, s, 0.0); }
  }
  return best;
}

fn sphereT(cy: f32, r: f32, lo: vec3f, ld: vec3f) -> f32 {
  let oc = vec3f(lo.x, lo.y - cy, lo.z);
  let b = dot(oc, ld);
  let c = dot(oc, oc) - r * r;
  let disc = b * b - c;
  if (disc < 0.0) { return BIG; }
  return -b - sqrt(disc);
}

// after Inigo Quilez's capsule intersection (formula only)
fn hitCapsule(h: vec3f, lo: vec3f, ld: vec3f) -> vec4f {
  let r = h.x; let hh = h.y;
  let baba = 4.0 * hh * hh;
  let bard = 2.0 * hh * ld.y;
  let oa = vec3f(lo.x, lo.y + hh, lo.z);
  let baoa = 2.0 * hh * oa.y;
  let rdoa = dot(ld, oa);
  let oaoa = dot(oa, oa);
  let a = baba - bard * bard;
  var t = BIG;
  if (a > 1e-10 * max(1.0, baba)) {
    let b = baba * rdoa - baoa * bard;
    let c = baba * oaoa - baoa * baoa - r * r * baba;
    let k = b * b - a * c;
    if (k < 0.0) { return vec4f(BIG); }
    let ts = (-b - sqrt(k)) / a;
    let y = baoa + ts * bard;
    if (y > 0.0 && y < baba) { t = ts; } else { t = sphereT(select(hh, -hh, y <= 0.0), r, lo, ld); }
  } else {
    t = min(sphereT(-hh, r, lo, ld), sphereT(hh, r, lo, ld));
  }
  if (t <= EPS || t >= BIG) { return vec4f(BIG); }
  let p = lo + ld * t;
  let y = clamp(p.y, -hh, hh);
  return vec4f(t, normalize(vec3f(p.x, p.y - y, p.z)));
}

fn hitKind(p: Prim, o: vec3f, d: vec3f) -> Hit {
  var h: Hit; h.t = BIG; h.id = -1;
  let kind = u32(p.c.w + 0.5);
  if (kind == 1u) {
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
  let R = rotOf(p);
  let lo = (o - p.c.xyz) * R;
  let ld = d * R;
  var r = vec4f(BIG);
  if (kind == 0u) { r = slabHit(p.h.xyz, lo, ld, false); }
  else if (kind == 2u) { r = hitCylinder(p.h.xyz, lo, ld); }
  else if (kind == 3u) { r = hitCapsule(p.h.xyz, lo, ld); }
  else { r = slabHit(p.h.xyz, lo, ld, true); }
  if (r.x >= BIG) { return h; }
  h.t = r.x; h.n = R * r.yzw;
  return h;
}

// ------------------------------------------------------------------ BVH (engine/bvh.js layout)
fn boxT(N: Node, o: vec3f, inv: vec3f, tmax: f32) -> f32 {
  let t1 = (N.lo.xyz - o) * inv; let t2 = (N.hi.xyz - o) * inv;
  let tn = min(t1, t2); let tf = max(t1, t2);
  let a = max(max(tn.x, tn.y), max(tn.z, 0.0)); let b = min(min(tf.x, tf.y), min(tf.z, tmax));
  return select(BIG, a, a <= b);
}

fn nearestB(o: vec3f, d: vec3f, tmax: f32, skip: u32) -> Hit {
  var best: Hit; best.t = tmax; best.id = -1;
  let inv = 1.0 / guard(d);
  if (U.extra.w > 0.5) {
    var stack: array<u32, 32>;
    var sp = 1u; stack[0] = 0u;
    while (sp > 0u) {
      sp -= 1u;
      let k = stack[sp];
      let N = nodes[k];
      if (boxT(N, o, inv, best.t) >= BIG) { continue; }
      let n = u32(N.hi.w);
      if (n > 0u) {
        let a = u32(N.lo.w);
        for (var i = a; i < a + n; i++) {
          let p = prims[i];
          if ((u32(p.r1.w) & skip) != 0u) { continue; }
          let h = hitKind(p, o, d);
          if (h.t < best.t) { best = h; best.id = i32(i); }
        }
        continue;
      }
      let l = k + 1u; let r = u32(N.lo.w);
      let tl = boxT(nodes[l], o, inv, best.t); let tr = boxT(nodes[r], o, inv, best.t);
      if (sp > 29u) { continue; }
      if (tl <= tr) {
        if (tr < BIG) { stack[sp] = r; sp += 1u; }
        if (tl < BIG) { stack[sp] = l; sp += 1u; }
      } else {
        if (tl < BIG) { stack[sp] = l; sp += 1u; }
        if (tr < BIG) { stack[sp] = r; sp += 1u; }
      }
    }
  }
  for (var i = u32(U.extra.z); i < U.counts.x; i++) {
    let p = prims[i];
    if ((u32(p.r1.w) & skip) != 0u) { continue; }
    let h = hitKind(p, o, d);
    if (h.t < best.t) { best = h; best.id = i32(i); }
  }
  return best;
}

fn anyB(o: vec3f, d: vec3f, tmax: f32) -> bool {
  let inv = 1.0 / guard(d);
  let skip = PRIM_AVATAR | PRIM_NOSHADOW;
  if (U.extra.w > 0.5) {
    var stack: array<u32, 32>;
    var sp = 1u; stack[0] = 0u;
    while (sp > 0u) {
      sp -= 1u;
      let k = stack[sp];
      let N = nodes[k];
      if (boxT(N, o, inv, tmax) >= BIG) { continue; }
      let n = u32(N.hi.w);
      if (n > 0u) {
        let a = u32(N.lo.w);
        for (var i = a; i < a + n; i++) {
          let p = prims[i];
          if ((u32(p.r1.w) & skip) != 0u) { continue; }
          if (hitKind(p, o, d).t < tmax) { return true; }
        }
        continue;
      }
      if (sp > 29u) { continue; }
      stack[sp] = u32(N.lo.w); stack[sp + 1u] = k + 1u; sp += 2u;
    }
  }
  for (var i = u32(U.extra.z); i < U.counts.x; i++) {
    let p = prims[i];
    if ((u32(p.r1.w) & skip) != 0u) { continue; }
    if (hitKind(p, o, d).t < tmax) { return true; }
  }
  return false;
}

// ------------------------------------------------------------------ portals (v1 rule)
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

// ------------------------------------------------------------------ surface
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
  if (kind == 5) {
    // book spines: one stripe per cell along the face, each with its own shade and a dark seam
    var sp = q.x;
    if (an.x > 0.5) { sp = q.y; }
    let h = f32(pcg(u32(i32(floor(sp)) + 65536)) >> 8u) / 16777216.0;
    let g = 0.5 - abs(fract(sp) - 0.5);
    let v = (0.62 + 0.6 * h) * (0.55 + 0.45 * smoothstep(0.03, 0.09 + w, g));
    // a spine is a whole cell wide: keep it until a cell is about 2 px (the thin-line fade above is too early)
    return mix(0.8, v, 1.0 - smoothstep(0.3, 0.7, foot / ps));
  }
  return 1.0;
}

struct Surf { albedo: vec3f, nl: vec3f, ao: f32, rough: f32 };
// triplanar in the prim's local frame; the same projections as trace.js:
// x face uv = (z, -y), y face uv = (x, z), z face uv = (x, -y)
fn triplanar(layer: i32, lp: vec3f, nl: vec3f, scale: f32, lod: f32, bump: f32) -> Surf {
  var w = pow(abs(nl), vec3f(4.0));
  w = w / (w.x + w.y + w.z);
  let q = lp / scale;
  let uv0 = vec2f(q.z, -q.y); let uv1 = vec2f(q.x, q.z); let uv2 = vec2f(q.x, -q.y);
  var s: Surf;
  s.albedo = textureSampleLevel(texAlbedo, samp, uv0, layer, lod).rgb * w.x
           + textureSampleLevel(texAlbedo, samp, uv1, layer, lod).rgb * w.y
           + textureSampleLevel(texAlbedo, samp, uv2, layer, lod).rgb * w.z;
  let o = textureSampleLevel(texOrm, samp, uv0, layer, lod).rgb * w.x
        + textureSampleLevel(texOrm, samp, uv1, layer, lod).rgb * w.y
        + textureSampleLevel(texOrm, samp, uv2, layer, lod).rgb * w.z;
  s.ao = o.r; s.rough = o.g;
  // OpenGL normal maps: image up = -v. Tangent (u) and image-up axes per face.
  let n0 = textureSampleLevel(texNormal, samp, uv0, layer, lod).rgb * 2.0 - 1.0;
  let n1 = textureSampleLevel(texNormal, samp, uv1, layer, lod).rgb * 2.0 - 1.0;
  let n2 = textureSampleLevel(texNormal, samp, uv2, layer, lod).rgb * 2.0 - 1.0;
  let pert = (vec3f(0.0, 1.0, 0.0) * n0.y + vec3f(0.0, 0.0, 1.0) * n0.x) * w.x
           + (vec3f(1.0, 0.0, 0.0) * n1.x + vec3f(0.0, 0.0, -1.0) * n1.y) * w.y
           + (vec3f(1.0, 0.0, 0.0) * n2.x + vec3f(0.0, 1.0, 0.0) * n2.y) * w.z;
  s.nl = normalize(nl + pert * bump);
  return s;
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
fn basis(n: vec3f) -> mat3x3f {
  let t1 = normalize(cross(n, select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(n.x) > 0.7)));
  return mat3x3f(t1, cross(n, t1), n);
}

fn shade(h: Hit, o: vec3f, d: vec3f, sacc: f32, dist: f32, refine: bool) -> vec3f {
  let P = prims[u32(h.id)];
  let m = mats[u32(P.h.w)];
  let R = rotOf(P);
  let pw = o + d * h.t;
  let ng = h.n;
  let ngl = ng * R;
  let pixAngle = 2.0 * U.fwd.w / U.res.y;
  let foot = dist * pixAngle * sacc;
  var base = m.col.xyz;
  var n = ng;
  var texAo = 1.0;
  var gloss = m.p.y;
  var specPow = 40.0;
  let layer = i32(m.p.w);
  if (layer >= 0 && U.extra2.y > 0.5) {
    let scale = m.q.x * P.r0.w;
    // footprint in texels, widened at grazing angles
    let lod = log2(max(foot * TEX_SIZE / scale / max(abs(dot(ng, d)), 0.2), 1.0));
    let s = triplanar(layer, (pw - P.c.xyz) * R, ngl, scale, lod, m.q.y);
    base = base * s.albedo;
    n = normalize(R * s.nl);
    texAo = mix(1.0, s.ao, 0.8);
    gloss = max(gloss, 0.35 * (1.0 - s.rough));
    specPow = mix(80.0, 8.0, s.rough);
  } else {
    base = base * pattern(i32(m.col.w), pw * R, ngl, P.r0.w * m.p.z, foot);
  }
  if (m.p.x > 0.0) { return base * m.p.x; }
  let p = pw + ng * (2e-3 * sacc);
  let hemi = 0.72 + 0.28 * n.y;
  var ao = 1.0;
  if (U.res.w > 0.5) {
    let B = basis(ng);
    let L = 0.55 * sacc;
    if (refine) {
      // two cosine rays; the same mean darkening as the four fixed rays
      var occ = 0.0;
      for (var k = 0; k < 2; k++) {
        let a = rnd() * 2.0 * PI; let r2 = rnd();
        let v = vec3f(sqrt(r2) * cos(a), sqrt(r2) * sin(a), sqrt(1.0 - r2));
        if (anyB(p, normalize(B * v), L)) { occ += 0.5; }
      }
      ao = 1.0 - 0.45 * occ;
    } else {
      var occ = 0.0;
      if (anyB(p, normalize(ng + B[0] * 0.9), L)) { occ += 1.0; }
      if (anyB(p, normalize(ng - B[0] * 0.9), L)) { occ += 1.0; }
      if (anyB(p, normalize(ng + B[1] * 0.9), L)) { occ += 1.0; }
      if (anyB(p, normalize(ng - B[1] * 0.9), L)) { occ += 1.0; }
      ao = 1.0 - 0.13 * occ;
    }
  }
  var col = base * U.fogCol.w * hemi * ao * texAo;
  for (var i = 0u; i < U.counts.z; i++) {
    let Lt = lights[i];
    var lp = Lt.p.xyz;
    if (refine && Lt.col.w > 0.0) { lp += rndSphere() * Lt.col.w * sacc; }
    let ld = lp - p;
    let dl = length(ld);
    if (dl > Lt.p.w) { continue; }
    let l = ld / dl;
    let ndl = dot(n, l);
    if (ndl <= 0.0 || dot(ng, l) <= 0.0) { continue; }
    if (anyB(p, l, dl)) { continue; }
    let x = dl / Lt.p.w;
    let w = pow(max(0.0, 1.0 - x * x), 2.0);
    let fall = w / (1.0 + 6.0 * x * x);
    var spec = 0.0;
    if (gloss > 0.0) { spec = gloss * pow(max(dot(reflect(-l, n), -d), 0.0), specPow); }
    col += (base * ndl + vec3f(spec)) * Lt.col.xyz * fall * (0.6 + 0.4 * ao);
  }
  if (U.sunDir.w > 0.0) {
    var sd = U.sunDir.xyz;
    if (refine && U.sunCol.w > 0.0) { sd = normalize(sd + rndSphere() * U.sunCol.w); }
    let ndl = dot(n, sd);
    if (ndl > 0.0 && dot(ng, sd) > 0.0) {
      if (!anyB(p, sd, 1e4)) { col += base * U.sunCol.xyz * U.sunDir.w * ndl; }
    }
  }
  return col;
}

@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let frame = u32(U.extra2.x);
  let refine = frame > 0u;
  seed = pcg(u32(fc.x) + pcg(u32(fc.y) + pcg(frame)));
  var jit = vec2f(0.0);
  if (refine) { jit = vec2f(rnd(), rnd()) - 0.5; }
  let px = fc.xy + jit;
  let uv = vec2f(px.x / U.res.x * 2.0 - 1.0, 1.0 - px.y / U.res.y * 2.0);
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
    let ph0 = nearestPortal(o, d, BIG);
    let h = nearestB(o, d, ph0.t, skip);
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
    col = fogMix(shade(h, o, d, sacc, dist, refine), dist);
    done = true; break;
  }
  if (!done) { col = U.fogCol.xyz; }
  col = max(col * tint, vec3f(0.0));
  if (refine) {
    let prev = textureLoad(prevAcc, vec2i(fc.xy), 0).rgb;
    col = mix(prev, col, 1.0 / f32(frame + 1u));
  }
  return vec4f(col, 1.0);
}
