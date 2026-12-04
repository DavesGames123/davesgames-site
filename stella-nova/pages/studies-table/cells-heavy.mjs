// Batch 3 cells (heavy): raymarch_sdf, volumetric_clouds, ribbed_wreck, sponge_shelf. Row format: see build.mjs.
const SRC = f => `// source: gallery/${f}.glsl (shader-skills 2e3d0b30, MIT gokayfem)`;

// ── raymarch_sdf ────────────────────────────────────────────────────────────
const raymarchSdf = ['raymarch_sdf', 'still',
  'a studio still life: a rounded block and ball melted together by a smooth union whose blend weight also blends the glaze colour, on a plinth beside a gold ring, with soft shadows, AO, sky reflections and fog',
  [{ name: 'blend', min: 0.04, max: 0.6, default: 0.25 }, { name: 'sun_height', min: 0.15, max: 1.3, default: 0.6 },
   { name: 'focal', min: 1.6, max: 3.4, default: 2.2 }, { name: 'exposure', min: 0.5, max: 2, default: 1 }],
  `${SRC('raymarch-sdf')}
  let sunDir = normalize(vec3f(0.7, kv.y, -0.4));
  let steps = qi(36, 100);
  let shSteps = qi(14, 32);
  let uv = screenUV(fc);
  let an = 0.35 * time;
  let ro = vec3f(3.4 * sin(an), 1.9, -3.4 * cos(an));
  let cam = cameraMatrix(ro, vec3f(0.0, 0.85, 0.0), 0.0);
  let rd = cameraRay(cam, uv, kv.z);
  let sky = rs_simpleSky(rd, sunDir);
  var col = sky;
  let hit = rs_march(ro, rd, steps, kv.x);
  if (hit.x >= 0.0) {
    let t = hit.x;
    let p = ro + rd * t;
    let n = rs_normal(p, 0.0005 * t, kv.x);
    let v = -rd;
    let mt = rs_material(hit.y, p, t * 2.0 / (u.size.y * kv.z));
    let sha = rs_softShadow(p + n * 0.002, sunDir, 0.01, 8.0, 12.0, shSteps, kv.x);
    let ao = rs_ao(p, n, 0.15, kv.x);
    let refl = reflect(rd, n);
    let f0 = mix(vec3f(0.04), mt.albedo, mt.metal);
    let key = rs_shadePBR(n, v, sunDir, mt.albedo, mt.rough, mt.metal) * RS_SUN_COLOR * sha;
    let fill = mt.albedo * (1.0 - mt.metal) * mix(RS_GROUND_FILL, RS_SKY_FILL, 0.5 + 0.5 * n.y) * ao;
    let spec = rs_envBRDF(f0, max(dot(n, v), 0.0), mt.rough) * rs_simpleSky(refl, sunDir) * ao * smoothstep(-0.1, 0.3, refl.y);
    let bounceDir = normalize(vec3f(-sunDir.x, 0.0, -sunDir.z));
    let bounce = mt.albedo * (1.0 - mt.metal) * vec3f(0.25, 0.18, 0.12) * clamp(dot(n, bounceDir), 0.0, 1.0) * ao;
    let lit = key + fill + spec + bounce;
    col = mix(lit, sky, 1.0 - exp(-t * 0.02));
  }
  let o = linearToSrgb(tonemapAgX(col * kv.w * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);`,
  `const RS_SUN_COLOR = vec3f(3.2, 2.8, 2.3);
const RS_SKY_FILL = vec3f(0.35, 0.45, 0.6);
const RS_GROUND_FILL = vec3f(0.18, 0.15, 0.12);
struct RS_Mat { albedo: vec3f, rough: f32, metal: f32 }
fn rs_sdSphere(p: vec3f, r: f32) -> f32 { return length(p) - r; }
fn rs_sdRoundBox(p: vec3f, b: vec3f, r: f32) -> f32 {
  let qq = abs(p) - b + vec3f(r);
  return length(max(qq, vec3f(0.0))) + min(max(qq.x, max(qq.y, qq.z)), 0.0) - r;
}
fn rs_sdTorus(p: vec3f, t: vec2f) -> f32 {
  let qq = vec2f(length(p.xz) - t.x, p.y);
  return length(qq) - t.y;
}
fn rs_smin(a: f32, b: f32, k: f32) -> f32 {
  let h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
fn rs_smax(a: f32, b: f32, k: f32) -> f32 { return -rs_smin(-a, -b, k); }
// smooth union that also returns the blend weight: (distance, weight)
fn rs_sminBlend(a: f32, b: f32, k: f32) -> vec2f {
  let h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return vec2f(mix(b, a, h) - k * h * (1.0 - h), h);
}
// (distance, material id): integer part = material, fraction = glaze blend weight
fn rs_map(p: vec3f, blend: f32) -> vec2f {
  var res = vec2f(p.y, 1.0);
  let plinth = rs_sdRoundBox(p - vec3f(0.0, 0.3, 0.0), vec3f(0.9, 0.3, 0.9), 0.04);
  if (plinth < res.x) { res = vec2f(plinth, 2.0); }
  var q = p - vec3f(0.0, 1.0, 0.0);
  let qxz = rot2(0.6) * q.xz;
  q = vec3f(qxz.x, q.y, qxz.y);
  let block = rs_sdRoundBox(q, vec3f(0.32, 0.38, 0.32), 0.08);
  let ball = rs_sdSphere(q - vec3f(0.16, 0.44, 0.05), 0.3);
  var blob = rs_sminBlend(block, ball, blend);
  blob.x = rs_smax(blob.x, -rs_sdTorus(q - vec3f(0.0, -0.08, 0.0), vec2f(0.4, 0.05)), 0.04);
  if (blob.x < res.x) { res = vec2f(blob.x, 3.0 + 0.99 * blob.y); }
  var r = p - vec3f(-0.45, 0.8, -0.5);
  let ryz = rot2(1.25) * r.yz;
  r = vec3f(r.x, ryz.x, ryz.y);
  let ring = rs_sdTorus(r, vec2f(0.17, 0.035));
  if (ring < res.x) { res = vec2f(ring, 4.0); }
  return res;
}
// returns (t, material id, steps) with t = -1 on a miss
fn rs_march(ro: vec3f, rd: vec3f, steps: i32, blend: f32) -> vec3f {
  var t = 0.1;
  for (var i = 0; i < 100; i++) {
    if (i >= steps) { break; }
    let h = rs_map(ro + rd * t, blend);
    if (abs(h.x) < max(0.0002 * t, 1e-5)) { return vec3f(t, h.y, f32(i)); }
    t += h.x;
    if (t > 30.0) { break; }
  }
  return vec3f(-1.0, -1.0, f32(steps));
}
fn rs_normal(p: vec3f, eps: f32, blend: f32) -> vec3f {
  var n = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let e = 0.5773 * (2.0 * vec3f(f32(((i + 3) >> 1) & 1), f32((i >> 1) & 1), f32(i & 1)) - vec3f(1.0));
    n += e * rs_map(p + e * eps, blend).x;
  }
  return normalize(n);
}
fn rs_softShadow(ro: vec3f, rd: vec3f, tmin: f32, tmax: f32, k: f32, steps: i32, blend: f32) -> f32 {
  var res = 1.0;
  var t = tmin;
  var ph = 1e10;
  for (var i = 0; i < 32; i++) {
    if (i >= steps) { break; }
    let h = rs_map(ro + rd * t, blend).x;
    if (h < 0.0001) { return 0.0; }
    let y = h * h / (2.0 * ph);
    let d = sqrt(max(h * h - y * y, 0.0));
    res = min(res, k * d / max(t - y, 1e-4));
    ph = h;
    t += clamp(h, 0.005, 0.5);
    if (res < 0.001 || t > tmax) { break; }
  }
  res = clamp(res, 0.0, 1.0);
  return res * res * (3.0 - 2.0 * res);
}
fn rs_ao(p: vec3f, n: vec3f, scale: f32, blend: f32) -> f32 {
  var occ = 0.0;
  var weight = 1.0;
  for (var i = 0; i < 5; i++) {
    let h = 0.01 + scale * f32(i) / 4.0;
    let d = rs_map(p + h * n, blend).x;
    occ += (h - d) * weight;
    weight *= 0.95;
  }
  return clamp(1.0 - 3.0 * occ / max(scale / 0.12, 1e-3), 0.0, 1.0);
}
fn rs_fresnel(uu: f32, f0: vec3f) -> vec3f {
  let m = clamp(1.0 - uu, 0.0, 1.0);
  let m2 = m * m;
  return f0 + (vec3f(1.0) - f0) * (m2 * m2 * m);
}
fn rs_ggx(NoH: f32, alpha: f32) -> f32 {
  let a2 = alpha * alpha;
  let d = NoH * NoH * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d);
}
fn rs_smith(NoV: f32, NoL: f32, alpha: f32) -> f32 {
  let a2 = alpha * alpha;
  let gv = NoL * sqrt(NoV * NoV * (1.0 - a2) + a2);
  let gl = NoV * sqrt(NoL * NoL * (1.0 - a2) + a2);
  return 0.5 / max(gv + gl, 1e-6);
}
fn rs_specularGGX(n: vec3f, v: vec3f, l: vec3f, roughness: f32, f0: vec3f) -> vec3f {
  let h = normalize(v + l);
  let NoL = clamp(dot(n, l), 0.0, 1.0);
  let NoV = max(dot(n, v), 1e-4);
  let NoH = clamp(dot(n, h), 0.0, 1.0);
  let VoH = clamp(dot(v, h), 0.0, 1.0);
  let r = max(roughness, 0.045);
  let alpha = r * r;
  return PI * rs_ggx(NoH, alpha) * rs_smith(NoV, NoL, alpha) * rs_fresnel(VoH, f0) * NoL;
}
fn rs_shadePBR(n: vec3f, v: vec3f, l: vec3f, albedo: vec3f, roughness: f32, metallic: f32) -> vec3f {
  let f0 = mix(vec3f(0.04), albedo, metallic);
  let NoL = clamp(dot(n, l), 0.0, 1.0);
  let F = rs_fresnel(max(dot(n, v), 0.0), f0);
  let diffuse = albedo * (1.0 - metallic) * (vec3f(1.0) - F) * NoL;
  return diffuse + rs_specularGGX(n, v, l, roughness, f0);
}
// split-sum environment specular (Karis 2014, after Lazarov)
fn rs_envBRDF(f0: vec3f, NoV: f32, roughness: f32) -> vec3f {
  let r = roughness * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
  let a = min(r.x * r.x, exp2(-9.28 * NoV)) * r.x + r.y;
  let ab = vec2f(-1.04, 1.04) * a + r.zw;
  return f0 * ab.x + vec3f(ab.y);
}
fn rs_simpleSky(rd: vec3f, sunDir: vec3f) -> vec3f {
  let y = max(rd.y, 0.0);
  var col = mix(vec3f(0.62, 0.74, 0.88), vec3f(0.12, 0.28, 0.62), pow(y, 0.5));
  col = mix(col, vec3f(0.28, 0.26, 0.24), 1.0 - smoothstep(-0.08, 0.0, rd.y));
  let mu = max(dot(rd, sunDir), 0.0);
  col += vec3f(1.0, 0.75, 0.45) * (0.25 * pow(mu, 8.0) + 0.6 * pow(mu, 64.0) + 2.0 * pow(mu, 512.0));
  return col;
}
fn rs_triangleWave(x: vec2f) -> vec2f { return vec2f(1.0) - 2.0 * abs(fract(x * 0.5) - vec2f(0.5)); }
// box-filtered checker, footprint w from the ray's pixel size (no derivatives)
fn rs_filteredChecker(p: vec2f, w0: vec2f) -> f32 {
  let w = max(w0, vec2f(1e-4));
  let i = (rs_triangleWave(p + 0.5 * w) - rs_triangleWave(p - 0.5 * w)) / w;
  return 0.5 - 0.5 * i.x * i.y;
}
fn rs_material(id: f32, p: vec3f, footprint: f32) -> RS_Mat {
  var m: RS_Mat;
  let k = floor(id);
  m.rough = 0.5;
  m.metal = 0.0;
  if (k == 1.0) {
    let checker = rs_filteredChecker(p.xz * 2.0, vec2f(footprint * 2.0));
    m.albedo = mix(vec3f(0.30, 0.28, 0.26), vec3f(0.42, 0.40, 0.37), checker);
    m.rough = 0.7;
  } else if (k == 2.0) {
    m.albedo = vec3f(0.55, 0.53, 0.5);
    m.rough = 0.85;
  } else if (k == 3.0) {
    let w = fract(id) / 0.99;
    m.albedo = mixOklab(srgbToLinear(vec3f(0.95, 0.45, 0.25)), srgbToLinear(vec3f(0.15, 0.55, 0.6)), w);
    m.rough = 0.25;
  } else {
    m.albedo = vec3f(1.0, 0.78, 0.34);
    m.rough = 0.2;
    m.metal = 1.0;
  }
  return m;
}`,
  ['Inigo Quilez: SDF primitives, smooth union, normals, soft shadows, AO, filtered checker', 'Filament/Google: GGX, Smith, Schlick (Apache-2.0 formulas)', 'Brian Karis after Lazarov: envBRDFApprox', 'Troy Sobotka and Benjamin Wrensch (iolite): AgX tone mapping, both MIT', 'Bjorn Ottosson: Oklab', 'Jarzynski and Olano 2020: pcg hashes'],
  { cost: 3 }];

// ── volumetric_clouds ───────────────────────────────────────────────────────
const volumetricClouds = ['volumetric_clouds', 'sky',
  'a cumulus layer lit by a low sun, raymarched as a participating medium: dual-lobe phase, Beer-Powder light term and a short light march per sample',
  [{ name: 'coverage', min: 0.2, max: 0.7, default: 0.42 }, { name: 'density', min: 4, max: 14, default: 9 },
   { name: 'sun_height', min: 0.05, max: 0.6, default: 0.25 }, { name: 'wind', min: 0, max: 0.3, default: 0.06 }],
  `${SRC('volumetric-clouds')}
  let sunDir = normalize(vec3f(0.6, kv.z, -0.75));
  let uv = screenUV(fc);
  let ro = vec3f(0.0, 0.3, 0.0);
  let cam = cameraMatrix(ro, ro + vec3f(0.35, 0.32, -1.0), 0.0);
  let rd = cameraRay(cam, uv, 1.6);
  let sky = vc_simpleSky(rd, sunDir) * 1.2;
  var col = sky + VC_SUN_COLOR * vc_sunDisk(rd, sunDir, 0.03, 2.0 / (u.size.y * 1.6));
  if (rd.y > 0.01) {
    let t0 = (VC_BOTTOM - ro.y) / rd.y;
    let t1 = min((VC_TOP - ro.y) / rd.y, 30.0);
    if (t1 > t0) {
      let steps = qi(14, 40);
      let lightSteps = qi(2, 5);
      let octMain = qi(2, 5);
      let octLight = qi(2, 3);
      let dt = (t1 - t0) / f32(steps);
      var t = t0 + dt * fract(52.9829189 * fract(dot(floor(fc) + vec2f(5.588238 * (u.frame % 64.0)), vec2f(0.06711056, 0.00583715))));
      let mu = dot(rd, sunDir);
      let phase = 4.0 * PI * vc_phaseDualHG(mu, 0.75, -0.25, 0.75);
      var radiance = vec3f(0.0);
      var trans = vec3f(1.0);
      for (var i = 0; i < 40; i++) {
        if (i >= steps) { break; }
        let p = ro + rd * t;
        let sigma = vc_density(p, octMain, kv.x, kv.y, kv.w, time);
        if (sigma > 0.001) {
          var depth = 0.0;
          for (var j = 0; j < 5; j++) {
            if (j >= lightSteps) { break; }
            depth += vc_density(p + sunDir * (0.1 + 0.25 * f32(j)), octLight, kv.x, kv.y, kv.w, time) * 0.25;
          }
          depth = depth * (5.0 / f32(lightSteps));
          let h = (p.y - VC_BOTTOM) / (VC_TOP - VC_BOTTOM);
          let sunLight = VC_SUN_COLOR * phase * mix(exp(-depth), vc_beerPowder(depth), 0.5 - 0.5 * mu);
          let ambient = vec3f(0.22, 0.28, 0.38) * (0.3 + 0.7 * h);
          let sigT = vec3f(sigma);
          let inScatter = sigma * (sunLight + ambient);
          let stepT = exp(-sigT * dt);
          let integral = (inScatter - inScatter * stepT) / max(sigT, vec3f(1e-7));
          radiance += trans * integral;
          trans *= stepT;
        }
        if (trans.x < 0.01) { break; }
        t += dt;
      }
      let fade = exp(-0.04 * max(t0, 0.0));
      col = mix(col, col * trans + radiance, fade);
    }
  }
  let o = linearToSrgb(tonemapAgX(col * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);`,
  `const VC_SUN_COLOR = vec3f(6.0, 5.2, 4.2);
const VC_BOTTOM: f32 = 1.5;
const VC_TOP: f32 = 3.2;
fn vc_density(p: vec3f, octaves: i32, coverage: f32, dens: f32, wind: f32, tm: f32) -> f32 {
  let h = (p.y - VC_BOTTOM) / (VC_TOP - VC_BOTTOM);
  if (h < 0.0 || h > 1.0) { return 0.0; }
  let profile = smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.45, 1.0, h));
  let qq = p * 0.55 + vec3f(tm * wind, 0.0, 0.0);
  let n = 0.5 + 0.5 * fbm3x(qq, octaves, 2.02, 0.5);
  let d = clamp((n * profile - (1.0 - coverage)) / coverage, 0.0, 1.0);
  return d * dens;
}
fn vc_phaseHG(mu: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-6), 1.5));
}
fn vc_phaseDualHG(mu: f32, gF: f32, gB: f32, w: f32) -> f32 { return mix(vc_phaseHG(mu, gB), vc_phaseHG(mu, gF), w); }
// Beer-Powder (Schneider): 2 e^-d (1 - e^-2d)
fn vc_beerPowder(d: f32) -> f32 { return 2.0 * exp(-d) * (1.0 - exp(-2.0 * d)); }
fn vc_simpleSky(rd: vec3f, sunDir: vec3f) -> vec3f {
  let y = max(rd.y, 0.0);
  var col = mix(vec3f(0.62, 0.74, 0.88), vec3f(0.12, 0.28, 0.62), pow(y, 0.5));
  col = mix(col, vec3f(0.28, 0.26, 0.24), 1.0 - smoothstep(-0.08, 0.0, rd.y));
  let mu = max(dot(rd, sunDir), 0.0);
  col += vec3f(1.0, 0.75, 0.45) * (0.25 * pow(mu, 8.0) + 0.6 * pow(mu, 64.0) + 2.0 * pow(mu, 512.0));
  return col;
}
// sun disk with limb darkening (Neckel 1996)
fn vc_sunDisk(rd: vec3f, sunDir: vec3f, angularRadius: f32, pixelAngle: f32) -> vec3f {
  let ang = acos(clamp(dot(rd, sunDir), -1.0, 1.0));
  let edge = 1.0 - smoothstep(angularRadius - pixelAngle, angularRadius + pixelAngle, ang);
  let r = clamp(ang / angularRadius, 0.0, 1.0);
  let muLimb = sqrt(max(1.0 - r * r, 0.0));
  return edge * pow(vec3f(muLimb), vec3f(0.397, 0.503, 0.652));
}`,
  ['Sebastien Hillaire: volume integration and atmosphere constants', 'Andrew Schneider: Beer-Powder lighting and dual-lobe phase', 'Cornette and Shanks 1992: phase function', 'Neckel 1996: solar limb darkening', 'Inigo Quilez: fog and noise', 'Jimenez 2014: interleaved gradient noise', 'Troy Sobotka and Benjamin Wrensch (iolite): AgX tone mapping, both MIT', 'Jarzynski and Olano 2020: pcg hashes'],
  { cost: 4 }];


// ── ribbed_wreck ────────────────────────────────────────────────────────────
const ribbedWreck = ['ribbed_wreck', 'water',
  'a broken wooden hull, ribs and a mast half buried in a sand bank, seen through murky green water with caustic lace on the timber and faint light shafts',
  [{ name: 'camera_arc', min: 0.1, max: 1.5, default: 0.63 }, { name: 'dive_depth', min: 0, max: 1, default: 0.45 },
   { name: 'murk', min: 0.05, max: 0.45, default: 0.16 }, { name: 'shafts', min: 0, max: 3, default: 1 }],
  `${SRC('ribbed-wreck')}
  let uv = screenUV(fc);
  let a = kv.x + 0.05 * sin(time * 0.19);
  let ro = vec3f(4.5 * cos(a), 2.4 - 1.8 * kv.y, 4.5 * sin(a));
  let rd = cameraRay(cameraMatrix(ro, vec3f(0.0, 0.18, 0.0), 0.035), uv, 1.65);
  let water = mix(vec3f(0.006, 0.052, 0.092), vec3f(0.055, 0.24, 0.27), smoothstep(-0.6, 0.5, rd.y));
  var col = water;
  let steps = qi(28, 64);
  var t = 0.02;
  for (var i = 0; i < 64; i++) {
    if (i >= steps) { break; }
    let p = ro + t * rd;
    let h = rw_map(p);
    if (h.x < 0.001 + 0.0004 * t) {
      let e = vec2f(0.002, 0.0);
      let n = normalize(vec3f(rw_map(p + e.xyy).x - rw_map(p - e.xyy).x,
                              rw_map(p + e.yxy).x - rw_map(p - e.yxy).x,
                              rw_map(p + e.yyx).x - rw_map(p - e.yyx).x));
      let fpx = 2.0 * t / (1.65 * u.size.y);
      let caustic = rw_causticLace(2.2 * p.xz + vec2f(0.42 * p.y), time * 0.43, 2.2 * fpx);
      var base = vec3f(0.31, 0.39, 0.30) * (0.85 + 0.15 * sin(19.0 * p.z + 2.3 * sin(2.0 * p.x)));
      if (h.y > 0.5) {
        let grain = rw_fbmLod(vec2f(p.z * 2.0, p.y * 28.0 + p.x * 7.0), 4, fpx * 28.0);
        base = mix(vec3f(0.075, 0.042, 0.024), vec3f(0.32, 0.18, 0.084), 0.5 + 0.5 * grain);
        base = mix(base, vec3f(0.09, 0.18, 0.09), 0.38 * smoothstep(0.32, 0.84, n.y));
      }
      let lit = base * (0.22 + max(dot(n, normalize(vec3f(-0.3, 0.84, -0.32))), 0.0) * (1.05 + 1.5 * caustic));
      col = mix(water, lit, exp(-kv.z * vec3f(1.45, 0.90, 0.74) * t));
      break;
    }
    t += max(h.x, 0.001);
    if (t > 18.0) { break; }
  }
  // light shafts: integrate the caustic pattern along the visible segment
  let nShaft = qi(4, 8);
  let span = min(t, 12.0);
  var shaft = 0.0;
  for (var j = 0; j < 8; j++) {
    if (j >= nShaft) { break; }
    let s = (f32(j) + 0.5) * span / f32(nShaft);
    let qq = ro + s * rd;
    shaft += exp(-0.27 * s) * rw_causticLace(0.85 * qq.xz + qq.y * vec2f(0.24, 0.10), 0.22 * time, 0.07) * span / f32(nShaft);
  }
  col += kv.w * shaft * vec3f(0.035, 0.065, 0.058);
  return vec4f(linearToSrgb(tonemapNeutral(col)), 1.0);`,
  `fn rw_mod(x: f32, y: f32) -> f32 { return x - y * floor(x / y); }
fn rw_sdBox(p: vec3f, b: vec3f) -> f32 {
  let qq = abs(p) - b;
  return length(max(qq, vec3f(0.0))) + min(max(qq.x, max(qq.y, qq.z)), 0.0);
}
fn rw_sdCapsule(p: vec3f, a: vec3f, b: vec3f, r: f32) -> f32 {
  let pa = p - a;
  let ba = b - a;
  let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
fn rw_sandHeight(p: vec2f) -> f32 { return -0.60 + 0.12 * sin(0.86 * p.x - 0.42 * p.y) + 0.042 * sin(3.1 * p.y + 0.4 * p.x); }
// (distance, material): 0 sand, 1 timber
fn rw_map(p: vec3f) -> vec2f {
  let nearest = vec2f((p.y - rw_sandHeight(p.xz)) * 0.93, 0.0);
  let qxy = rot2(0.19) * p.xy;
  let q = vec3f(qxy.x, qxy.y, p.z);
  let bound = rw_sdBox(q - vec3f(0.0, 0.32, 0.0), vec3f(1.25, 1.3, 2.75));
  if (bound > 0.22) { return vec2f(min(bound, nearest.x), nearest.y); }
  let taper = 1.0 - 0.60 * pow(clamp(abs(q.z) / 2.5, 0.0, 1.0), 2.0);
  let hull = q.xy - vec2f(0.0, 0.98);
  let ring = abs(length(vec2f(hull.x / taper, hull.y * 0.74)) - 1.0) * min(taper, 1.0) - 0.054;
  let rib = abs(rw_mod(q.z + 0.18, 0.36) - 0.18) - 0.055;
  let brokenTop = 0.83 + 0.23 * sin(4.2 * floor(q.z / 0.36 + 0.5) + sign(q.x));
  let frame = max(max(ring, rib), max(q.y - brokenTop, abs(q.z) - 2.5));
  let plank = abs(rw_mod(q.y + 0.10, 0.20) - 0.10) - 0.081;
  let shell = max(max(ring - 0.016, plank), max(q.y - select(0.42, 0.12, q.x < 0.0), abs(q.z) - 2.42));
  let timber = min(frame, shell);
  let mast = rw_sdCapsule(q, vec3f(0.0, -0.25, -0.57), vec3f(0.52, 1.43, -0.93), 0.075);
  let yard = rw_sdCapsule(q, vec3f(-0.42, 0.96, -0.88), vec3f(1.04, 0.85, -0.66), 0.045);
  let d = 0.70 * min(timber, min(mast, yard));
  if (d < nearest.x) { return vec2f(d, 1.0); }
  return nearest;
}
// procedural caustic filaments, footprint in pattern units
fn rw_causticLace(p: vec2f, tm: f32, footprint: f32) -> f32 {
  let qq = p + 0.22 * vec2f(sin(1.7 * p.y + tm), cos(1.3 * p.x - 0.7 * tm));
  let f = sin(2.9 * qq.x + qq.y) + 0.80 * sin(2.6 * qq.y - 1.2 * qq.x);
  let width = clamp(2.0 * footprint, 0.015, 0.30);
  let line = 1.0 - smoothstep(0.055, 0.055 + width, abs(f));
  return mix(line, 0.085, smoothstep(0.08, 0.32, footprint));
}
// screen-filtered fBm, footprint in lattice cells (PBRT-style band fade)
fn rw_fbmLod(p0: vec2f, octaves: i32, footprint: f32) -> f32 {
  let count = clamp(octaves, 0, 12);
  if (count == 0) { return 0.0; }
  var p = p0;
  var width = max(footprint, 0.0);
  var sum = 0.0;
  var amplitude = 1.0;
  let rotation = mat2x2f(0.8, 0.6, -0.6, 0.8);
  for (var i = 0; i < 12; i++) {
    if (i >= count || width >= 0.5) { break; }
    let keep = 1.0 - smoothstep(0.25, 0.5, width);
    sum += amplitude * keep * gradientNoise2(p);
    p = 2.01 * (rotation * p) + vec2f(17.13, -3.71);
    amplitude *= 0.5;
    width *= 2.01;
  }
  return 1.4 * sum / (2.0 * (1.0 - exp2(-f32(count))));
}`,
  ['Inigo Quilez: SDF primitives', 'Pharr, Jakob, Humphreys: screen-filtered fBm (fbmLod)', 'Khronos Group: PBR Neutral tone mapping constants (Apache-2.0)', 'Jarzynski and Olano 2020: pcg hashes'],
  { cost: 3 }];

// ── sponge_shelf ────────────────────────────────────────────────────────────
const spongeShelf = ['sponge_shelf', 'water',
  'a macro camera among open barrel sponges on a silty shelf: rims, bores and sea floor from one distance field, with a glowing lantern colour, caustic ripple and murky water',
  [{ name: 'lantern', min: 0, max: 3, default: 1.2 }, { name: 'camera_height', min: 0.6, max: 1.8, default: 1.1 },
   { name: 'murk', min: 0.3, max: 3, default: 1 }, { name: 'light_azimuth', min: -1.2, max: 1.2, default: 0 }],
  `${SRC('sponge-shelf')}
  let uv = screenUV(fc);
  let ro = vec3f(1.12, kv.y, 3.23 + 0.12 * sin(0.32 * time));
  let rd = cameraRay(cameraMatrix(ro, vec3f(0.65, 0.42, 0.0), 0.04), uv, 1.65);
  let water = mix(vec3f(0.012, 0.022, 0.065), vec3f(0.034, 0.17, 0.19), smoothstep(-0.38, 0.5, rd.y));
  let light = normalize(vec3f(-0.55 * cos(kv.w) + 0.32 * sin(kv.w), 0.75, 0.32 * cos(kv.w) + 0.55 * sin(kv.w)));
  var col = water;
  let steps = qi(30, 64);
  var t = 0.03;
  for (var i = 0; i < 64; i++) {
    if (i >= steps) { break; }
    let p = ro + t * rd;
    let hit = ss_field(p);
    if (hit.x < 0.0015 + 0.0003 * t) {
      let e = vec2f(0.002, 0.0);
      let n = normalize(vec3f(ss_field(p + e.xyy).x - ss_field(p - e.xyy).x,
                              ss_field(p + e.yxy).x - ss_field(p - e.yxy).x,
                              ss_field(p + e.yyx).x - ss_field(p - e.yyx).x));
      let grain = 0.5 + 0.5 * gradientNoise3(p * 14.0);
      var base = mix(vec3f(0.05, 0.07, 0.12), vec3f(0.14, 0.11, 0.16), grain);
      if (hit.y > 0.5) {
        let cellId = floor(p.xz / 1.55);
        let root = (cellId + vec2f(0.42) + 0.16 * hash32(cellId).xy) * 1.55;
        var surface = vec2f(atan2(p.z - root.y, p.x - root.x + 1e-7) * 3.82, p.y * 13.0);
        surface.x += 0.5 * ss_mod(floor(surface.y), 2.0);
        let pore = fract(surface) - vec2f(0.5);
        let pores = 1.0 - smoothstep(0.10, 0.28, length(pore * vec2f(1.0, 0.72)));
        base = mix(vec3f(0.19, 0.065, 0.26), vec3f(0.63, 0.19, 0.21), hit.y - 1.0) * (0.6 + 0.4 * grain) * (1.0 - 0.4 * pores);
        base += kv.x * vec3f(0.62, 0.10, 0.25) * pow(max(n.y, 0.0), 6.0);
      }
      let caustic = pow(0.5 + 0.5 * sin(9.0 * p.x + 2.3 * sin(5.0 * p.z + time * 0.4)), 8.0);
      var lit = base * (0.25 + 1.25 * max(dot(n, light), 0.0)) * (1.0 + 0.35 * caustic);
      lit += vec3f(0.025, 0.13, 0.15) * pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
      col = mix(water, lit, exp(-kv.z * vec3f(0.19, 0.13, 0.11) * t));
      break;
    }
    t += max(hit.x, 0.001);
    if (t > 10.0) { break; }
  }
  return vec4f(linearToSrgb(tonemapNeutral(col)), 1.0);`,
  `fn ss_mod(x: f32, y: f32) -> f32 { return x - y * floor(x / y); }
fn ss_seabed(p: vec2f) -> f32 { return -0.50 + 0.09 * sin(p.x * 2.0) + 0.07 * sin(1.8 * p.y + p.x); }
// (distance, material): 0 silt, 1..2 sponge with a per-barrel hue
fn ss_field(p: vec3f) -> vec2f {
  var best = vec2f((p.y - ss_seabed(p.xz)) * 0.9, 0.0);
  let spacing = 1.55;
  let id = floor(p.xz / spacing);
  let h = hash32(id);
  let root = (id + vec2f(0.42) + 0.16 * h.xy) * spacing;
  let y = p.y - ss_seabed(root);
  let height = 0.43 + 1.18 * h.z;
  let t = clamp(y / height, 0.0, 1.0);
  let q = p.xz - root - vec2f(0.13, -0.055) * t * t;
  let angle = atan2(q.y, q.x + 1e-7);
  var radius = (0.16 + 0.15 * h.y) * (0.62 + 0.42 * t) + 0.088 * sin(PI * t);
  radius += 0.018 * sin(7.0 * angle + 2.2 * t) * smoothstep(0.08, 0.24, length(q));
  let rim = height + 0.048 * sin(3.0 * angle + 4.0 * h.x) + 0.023 * sin(7.0 * angle);
  let radial = length(q);
  let outer = max(radial - radius, max(-y, y - rim));
  let inner = max(radial - (radius - 0.043), 0.12 - y);
  let d = 0.56 * max(outer, -inner);
  if (d < best.x) { best = vec2f(d, 1.0 + h.x); }
  // every barrel sits inside its tile, so a positive guard lets rays cross the seams
  let edge = vec2f(0.5 * spacing) - abs(vec2f(ss_mod(p.x, spacing), ss_mod(p.z, spacing)) - vec2f(0.5 * spacing));
  best.x = min(best.x, min(edge.x, edge.y) + 0.07);
  return best;
}`,
  ['Inigo Quilez: SDF modelling and domain repetition', 'Khronos Group: PBR Neutral tone mapping constants (Apache-2.0)', 'Jarzynski and Olano 2020: pcg hashes'],
  { cost: 3 }];

export default [raymarchSdf, volumetricClouds, ribbedWreck, spongeShelf];
