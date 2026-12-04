// Batch 4 heavy cells (terrain, coastal_water, procedural_city, ocean). Row format: see build.mjs.
const SRC = f => `// source: gallery/${f}.glsl (shader-skills 2e3d0b30, MIT gokayfem)`;

// ── terrain ─────────────────────────────────────────────────────────────────
const terrain = ['terrain', 'terrain',
  'eroded mountains at golden hour: slope-damped fBm heightfield marched as a scaled bound, rock, grass and snow masks, soft terrain shadows, single-scattering sky with aerial perspective',
  [{ name: 'sun_height', min: 0.06, max: 0.6, default: 0.2 }, { name: 'relief_km', min: 1.0, max: 3.2, default: 2.0 },
   { name: 'snow_line_km', min: 0.5, max: 1.6, default: 1.05 }, { name: 'haze', min: 0.5, max: 8, default: 2 }],
  `${SRC('terrain')}
  let uv = (2.0 * fc - res) / res.y;
  let sunDir = normalize(vec3f(0.85, kv.x, -0.45));
  let relief = kv.y;
  let oct = qi(4, 6);
  let marchSteps = qi(48, 100);
  let shadowSteps = qi(12, 24);
  let skyV = qi(4, 8);
  let skyL = qi(2, 4);
  var ro = vec3f(-3.0 + 0.2 * time, 0.0, 4.0 - 0.6 * time);
  ro.y = tn_height(ro.xz, relief, oct) + 0.9;
  let ta = ro + vec3f(0.25, -0.16, -1.0);
  let rd = cameraRay(cameraMatrix(ro, ta, 0.0), uv, 1.8);
  let sunColor = 2.4 * tn_sunT(ro.y, sunDir);
  // march: p.y - h is not a distance on slopes, 0.45 keeps it safe; running out of steps counts as a distant hit
  var t = 0.01;
  var hitT = -1.0;
  for (var i = 0; i < 100; i++) {
    if (i >= marchSteps) { hitT = t; break; }
    let p = ro + rd * t;
    let h = 0.45 * (p.y - tn_height(p.xz, relief, oct));
    if (abs(h) < max(0.0002 * t, 1e-5)) { hitT = t; break; }
    t += h;
    if (t > 40.0) { break; }
  }
  var col: vec3f;
  if (hitT < 0.0) {
    col = tn_sky(rd, sunDir, ro.y, 20.0, skyV, skyL)
        + sunColor * 40.0 * tn_sunDisk(rd, sunDir, 0.012, 2.0 / (res.y * 1.8));
  } else {
    let tt = hitT;
    let p = ro + rd * tt;
    let n = tn_normal(p, 0.001 * tt, relief, oct);
    let footprint = (2.0 * tt / (res.y * 1.8)) / max(abs(dot(n, rd)), 0.05);
    let flatness = smoothstep(0.72, 0.88, n.y);
    let snow = smoothstep(kv.z - 0.15, kv.z + 0.1, p.y + 0.25 * tn_fbmLod(p.xz * 6.0, 3, footprint * 6.0))
             * smoothstep(0.55, 0.8, n.y);
    let grain = 0.5 + 0.5 * tn_fbmLod(p.xz * 40.0, 4, footprint * 40.0);
    let rock = mix(vec3f(0.10, 0.085, 0.07), vec3f(0.20, 0.17, 0.14), grain);
    let grass = mix(vec3f(0.06, 0.08, 0.03), vec3f(0.11, 0.12, 0.05), grain);
    var albedo = mix(rock, grass, flatness * (1.0 - smoothstep(0.6, 1.0, p.y)));
    albedo = mix(albedo, vec3f(0.85, 0.88, 0.92), snow);
    let sha = tn_shadow(p + n * 0.01, sunDir, 0.02, 20.0, 16.0, shadowSteps, relief, oct);
    let NoL = clamp(dot(n, sunDir), 0.0, 1.0);
    let skyAmbient = tn_sky(vec3f(0.0, 1.0, 0.0), sunDir, p.y, 20.0, skyV, skyL);
    let key = albedo * sunColor * NoL * sha;
    let fill = albedo * skyAmbient * (0.5 + 0.5 * n.y) * 2.0;
    let bounce = albedo * sunColor * 0.08 * clamp(dot(n, normalize(vec3f(-sunDir.x, 0.0, -sunDir.z))), 0.0, 1.0);
    let lit = key + fill + bounce;
    let fogColor = tn_sky(normalize(vec3f(rd.x, max(rd.y, 0.02), rd.z)), sunDir, ro.y, 20.0, skyV, skyL);
    let airT = exp(-tt * tn_extinction(tn_density(0.5 * (ro.y + p.y))) * kv.w);
    col = lit * airT + fogColor * (1.0 - airT);
  }
  let o = linearToSrgb(tonemapAgX(col * 1.4 * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);`,
  `const TN_GROUND: f32 = 6360.0;
const TN_TOP: f32 = 6460.0;
// terrain fBm where each octave is damped by the accumulated slope (eroded look without simulation)
fn tn_eroded(pin: vec2f, octaves: i32) -> f32 {
  let rotm = mat2x2f(0.8, 0.6, -0.6, 0.8);
  var p = pin;
  var h = 0.0;
  var amp = 0.5;
  var slope = vec2f(0.0);
  for (var i = 0; i < 12; i++) {
    if (i >= octaves) { break; }
    let n = gradientNoiseD2(p);
    slope += n.yz;
    h += amp * n.x / (1.0 + dot(slope, slope));
    amp *= 0.5;
    p = 2.0 * (rotm * p);
  }
  return 2.0 * h;
}
fn tn_height(xz: vec2f, relief: f32, octaves: i32) -> f32 { return relief * tn_eroded(xz * 0.32, octaves); }
fn tn_normal(p: vec3f, eps: f32, relief: f32, octaves: i32) -> vec3f {
  var n = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let e = 0.5773 * (2.0 * vec3f(f32(((i + 3) >> 1) & 1), f32((i >> 1) & 1), f32(i & 1)) - 1.0);
    let q3 = p + e * eps;
    n += e * (0.45 * (q3.y - tn_height(q3.xz, relief, octaves)));
  }
  return normalize(n);
}
fn tn_shadow(ro: vec3f, rd: vec3f, tmin: f32, tmax: f32, k: f32, steps: i32, relief: f32, octaves: i32) -> f32 {
  var res = 1.0;
  var t = tmin;
  var ph = 1e10;
  for (var i = 0; i < 64; i++) {
    if (i >= steps) { break; }
    let p = ro + rd * t;
    let h = 0.45 * (p.y - tn_height(p.xz, relief, octaves));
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
// screen-filtered fBm (pharr, jakob, humphreys): octaves fade out below 2 pixels per cell
fn tn_fbmLod(pin: vec2f, octaves: i32, footprint: f32) -> f32 {
  let count = clamp(octaves, 0, 12);
  if (count == 0) { return 0.0; }
  let rotm = mat2x2f(0.8, 0.6, -0.6, 0.8);
  var p = pin;
  var width = max(footprint, 0.0);
  var sum = 0.0;
  var amplitude = 1.0;
  for (var i = 0; i < 12; i++) {
    if (i >= count || width >= 0.5) { break; }
    let keep = 1.0 - smoothstep(0.25, 0.5, width);
    sum += amplitude * keep * gradientNoise2(p);
    p = 2.01 * (rotm * p) + vec2f(17.13, -3.71);
    amplitude *= 0.5;
    width *= 2.01;
  }
  return 1.4 * sum / (2.0 * (1.0 - exp2(-f32(count))));
}
fn tn_density(h: f32) -> vec3f { return vec3f(exp(-h / 8.0), exp(-h / 1.2), max(0.0, 1.0 - abs(h - 25.0) / 15.0)); }
fn tn_extinction(d: vec3f) -> vec3f {
  return vec3f(5.802, 13.558, 33.1) * 1e-3 * d.x + (3.996 + 4.40) * 1e-3 * d.y + vec3f(0.650, 1.881, 0.085) * 1e-3 * d.z;
}
fn tn_sunT(heightKm: f32, dir: vec3f) -> vec3f {
  let ro = vec3f(0.0, TN_GROUND + heightKm, 0.0);
  if (iSphere(ro, dir, vec3f(0.0), TN_GROUND).x > 0.0) { return vec3f(0.0); }
  let tl = iSphere(ro, dir, vec3f(0.0), TN_TOP).y;
  var depth = vec3f(0.0);
  for (var i = 0; i < 12; i++) {
    let q3 = ro + dir * ((f32(i) + 0.5) * tl / 12.0);
    depth += tn_extinction(tn_density(length(q3) - TN_GROUND)) * tl / 12.0;
  }
  return exp(-depth);
}
// single scattering sky after Hillaire (EGSR 2020), view and light step counts scale with q
fn tn_sky(rd: vec3f, sunDir: vec3f, viewKm: f32, sunI: f32, vs: i32, ls: i32) -> vec3f {
  let rayleighS = vec3f(5.802, 13.558, 33.1) * 1e-3;
  let mieS = 3.996e-3;
  let ro = vec3f(0.0, TN_GROUND + max(viewKm, 0.001), 0.0);
  let top = iSphere(ro, rd, vec3f(0.0), TN_TOP);
  if (top.y <= 0.0) { return vec3f(0.0); }
  let ground = iSphere(ro, rd, vec3f(0.0), TN_GROUND);
  let tStart = max(top.x, 0.0);
  let tEnd = select(top.y, ground.x, ground.x > 0.0);
  let mu = dot(rd, sunDir);
  let pR = 3.0 / (16.0 * PI) * (1.0 + mu * mu);
  let g = 0.8;
  let g2 = g * g;
  let pM = 3.0 / (8.0 * PI) * (1.0 - g2) * (1.0 + mu * mu) / ((2.0 + g2) * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-6), 1.5));
  let dt = (tEnd - tStart) / f32(vs);
  var radiance = vec3f(0.0);
  var trans = vec3f(1.0);
  for (var i = 0; i < 16; i++) {
    if (i >= vs) { break; }
    let p = ro + rd * (tStart + (f32(i) + 0.5) * dt);
    let dens = tn_density(length(p) - TN_GROUND);
    var sunT = vec3f(0.0);
    if (iSphere(p, sunDir, vec3f(0.0), TN_GROUND).x < 0.0) {
      let tl = iSphere(p, sunDir, vec3f(0.0), TN_TOP).y;
      let dl = tl / f32(ls);
      var depth = vec3f(0.0);
      for (var j = 0; j < 8; j++) {
        if (j >= ls) { break; }
        let q3 = p + sunDir * ((f32(j) + 0.5) * dl);
        depth += tn_extinction(tn_density(length(q3) - TN_GROUND)) * dl;
      }
      sunT = exp(-depth);
    }
    let scatter = sunT * (rayleighS * dens.x * pR + mieS * dens.y * pM) * sunI;
    let sigmaT = tn_extinction(dens);
    let stepT = exp(-sigmaT * dt);
    radiance += trans * ((scatter - scatter * stepT) / max(sigmaT, vec3f(1e-7)));
    trans *= stepT;
  }
  return radiance;
}
// sun disk with limb darkening (Neckel 1996)
fn tn_sunDisk(rd: vec3f, sunDir: vec3f, angR: f32, pixAng: f32) -> vec3f {
  let ang = acos(clamp(dot(rd, sunDir), -1.0, 1.0));
  let edge = 1.0 - smoothstep(angR - pixAng, angR + pixAng, ang);
  let r = clamp(ang / angR, 0.0, 1.0);
  let mu = sqrt(max(1.0 - r * r, 0.0));
  return edge * pow(vec3f(mu), vec3f(0.397, 0.503, 0.652));
}`,
  ['Inigo Quilez: derivative-damped fBm terrain, heightfield bound march, soft shadows', 'Sebastien Hillaire (EGSR 2020): single-scattering atmosphere and constants', 'Neckel 1996: sun limb darkening', 'Cornette and Shanks 1992: Mie phase', 'Pharr, Jakob and Humphreys: screen-filtered fBm', 'Troy Sobotka and Benjamin Wrensch (iolite): AgX tone mapping, both MIT', 'Jarzynski and Olano 2020: pcg hashes'],
  { cost: 4 }];

// ── coastal_water ───────────────────────────────────────────────────────────
const coastalWater = ['coastal_water', 'water',
  'coastal water over a sandy shelf: analytic finite-depth waves, a refracted seabed, exact interface Fresnel, Beer-Lambert turquoise, shore foam and GGX sun glints (tiles skip the reflected-land trace)',
  [{ name: 'wave_height', min: 0.3, max: 2.2, default: 1.0 }, { name: 'sun_height', min: 0.2, max: 1.0, default: 0.62 },
   { name: 'turbidity', min: 0.4, max: 2.6, default: 1.0 }, { name: 'tide_m', min: -0.5, max: 0.7, default: 0.0 }],
  `${SRC('coastal-water')}
  let uv = (2.0 * fc - res) / res.y;
  let ro = vec3f(0.0, 3.5, 7.5);
  let rd = cameraRay(cameraMatrix(ro, vec3f(-0.8, -0.1, -6.0), 0.0), uv, 1.75);
  let sun = normalize(vec3f(-0.35, kv.y, -0.55));
  let steps = qi(100, 180);
  let nw = qi(6, 8);
  let landReflection = q > 0.7;
  let ext = vec3f(0.42, 0.085, 0.045) * kv.z;
  let sky = cw_sky(rd, sun);
  let hit = cw_trace(ro, rd, true, steps, nw, kv);
  var col: vec3f;
  if (hit.x < 0.0) {
    col = sky;
  } else {
    let p = ro + rd * hit.x;
    let footprint = 2.0 * hit.x / (res.y * 1.75);
    let bed = cw_bed(p.xz, kv.w);
    if (bed > p.y - 0.015) {
      let n = cw_bedNormal(p.xz, max(footprint, 0.003), kv.w);
      col = cw_shadeBed(p, n, false, footprint, sun, ext, time);
    } else {
      let waves = cw_waves(p.xz, footprint / max(abs(rd.y), 0.1), nw, kv.x, time);
      let n = normalize(vec3f(-waves.y, 1.0, -waves.z));
      let v = -rd;
      let F = cw_fresnel(max(dot(n, v), 0.0), 1.0, 1.333);
      let refracted = refract(rd, n, 1.0 / 1.333);
      let bottomHit = cw_trace(p - n * 0.006, refracted, false, steps, nw, kv);
      let path = select(30.0, bottomHit.x, bottomHit.x > 0.0);
      let bottomPoint = p - n * 0.006 + refracted * path;
      let bottomColor = cw_shadeBed(bottomPoint, cw_bedNormal(bottomPoint.xz, 0.01, kv.w), true, footprint, sun, ext, time);
      let T = exp(-ext * path);
      let body = bottomColor * T + vec3f(0.012, 0.19, 0.24) * (1.0 - T);
      let reflected = reflect(rd, n);
      var reflection = cw_sky(normalize(vec3f(reflected.x, max(reflected.y, 0.01), reflected.z)), sun);
      if (landReflection) {
        let rh = cw_trace(p + n * 0.015, reflected, false, steps, nw, kv);
        if (rh.x > 0.0) {
          let rp = p + n * 0.015 + reflected * rh.x;
          if (rp.y > 0.02) { reflection = cw_shadeBed(rp, cw_bedNormal(rp.xz, 0.015, kv.w), false, footprint, sun, ext, time); }
        }
      }
      let unresolved = smoothstep(0.02, 0.18, footprint);
      let rough = mix(0.075, 0.20, unresolved);
      let glint = cw_specGGX(n, v, sun, rough, vec3f(0.02037)) * vec3f(3.5, 3.2, 2.7);
      let shallow = 1.0 - smoothstep(0.08, 0.5, max(p.y - bed, 0.0));
      let shorePulse = 0.5 + 0.5 * sin((p.y - bed) * 19.0 - time * 1.5 + fbm2(p.xz * 2.0, 3) * 3.0);
      var foam = shallow * smoothstep(0.25, 0.7, shorePulse) * 0.8;
      foam += 0.12 * smoothstep(0.18, 0.6, -waves.w) * (1.0 - unresolved);
      foam = clamp(foam, 0.0, 1.0);
      col = mix(body * (1.0 - F) + reflection * F + glint, vec3f(0.8, 0.84, 0.82), foam);
    }
    col = mix(col, cw_sky(normalize(vec3f(rd.x, 0.025, rd.z)), sun), 1.0 - exp(-hit.x * 0.003));
  }
  let o = linearToSrgb(tonemapAgX(col * 1.05 * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);`,
  `// the sea floor: three islands, noise and ripples, lowered by the tide knob
fn cw_bed(p: vec2f, tide: f32) -> f32 {
  let a = p - vec2f(-7.0, -8.0);
  let b = p - vec2f(7.0, -19.0);
  let c = p - vec2f(-5.0, -1.0);
  let islands = 5.7 * exp(-0.055 * dot(a, a)) + 5.0 * exp(-0.07 * dot(b, b)) + 1.1 * exp(-0.15 * dot(c, c));
  return -2.4 - tide + islands * (1.0 + 0.18 * gradientNoise2(p * 0.75)) + 0.12 * sin(p.x * 1.7) * sin(p.y * 1.2);
}
fn cw_bedNormal(p: vec2f, eps: f32, tide: f32) -> vec3f {
  let d = vec2f(cw_bed(p + vec2f(eps, 0.0), tide) - cw_bed(p - vec2f(eps, 0.0), tide),
                cw_bed(p + vec2f(0.0, eps), tide) - cw_bed(p - vec2f(0.0, eps), tide)) / (2.0 * eps);
  return normalize(vec3f(-d.x, 1.0, -d.y));
}
// sum of finite-depth sine waves after Finch (GPU Gems 1 ch.1): vec4(height, dh/dx, dh/dz, laplacian)
fn cw_waves(p: vec2f, footprint: f32, count: i32, ampScale: f32, time: f32) -> vec4f {
  var sum = vec4f(0.0);
  for (var i = 0; i < 8; i++) {
    if (i >= count) { break; }
    let fi = f32(i);
    let angle = 0.7 + fi * 2.39996;
    let wavelength = 4.5 * pow(0.69, fi);
    let amp = 0.075 * pow(0.58, fi) * ampScale;
    let k = TAU / wavelength;
    let keep = smoothstep(2.0, 6.0, wavelength / max(footprint, 0.000001));
    let dir = vec2f(cos(angle), sin(angle));
    let e = exp(-6.0 * k);
    let omega = sqrt(9.81 * k * (1.0 - e) / (1.0 + e));
    let phase = k * dot(dir, p + vec2f(fi * 1.37, fi * 0.79)) - omega * time;
    let h = amp * keep * sin(phase);
    sum += vec4f(h, amp * keep * k * cos(phase) * dir, -k * k * h);
  }
  return sum;
}
fn cw_trace(ro: vec3f, rd: vec3f, includeWater: bool, maxSteps: i32, nw: i32, kv: vec4f) -> vec2f {
  var t = 0.01;
  var previous = 0.0;
  let closing = max(0.05, abs(rd.y) + 4.0 * length(rd.xz));
  for (var i = 0; i < 180; i++) {
    if (i >= maxSteps) { break; }
    let p = ro + rd * t;
    var h = cw_bed(p.xz, kv.w);
    if (includeWater) {
      let gf = 2.0 * t / (u.size.y * 1.75 * max(abs(rd.y), 0.1));
      h = max(h, cw_waves(p.xz, gf, nw, kv.x, u.time).x);
    }
    let gap = p.y - h;
    if (gap < 0.0) {
      var lo = previous;
      var hi = t;
      for (var j = 0; j < 10; j++) {
        let mid = 0.5 * (lo + hi);
        let qp = ro + rd * mid;
        var surface = cw_bed(qp.xz, kv.w);
        if (includeWater) {
          let fp = 2.0 * mid / (u.size.y * 1.75 * max(abs(rd.y), 0.1));
          surface = max(surface, cw_waves(qp.xz, fp, nw, kv.x, u.time).x);
        }
        if (qp.y > surface) { lo = mid; } else { hi = mid; }
      }
      return vec2f(0.5 * (lo + hi), f32(i));
    }
    previous = t;
    t += max(gap / closing, 0.012 + 0.008 * t);
    if (t > 95.0) { break; }
  }
  if (includeWater && rd.y < -0.0001) { return vec2f(max(0.01, -ro.y / rd.y), f32(maxSteps)); }
  return vec2f(-1.0, f32(maxSteps));
}
fn cw_sky(rd: vec3f, sun: vec3f) -> vec3f {
  var c = mix(vec3f(0.22, 0.40, 0.60), vec3f(0.025, 0.13, 0.36), sqrt(max(rd.y, 0.0)));
  let clouds = smoothstep(0.1, 0.55, fbm2(rd.xz / max(rd.y + 0.4, 0.15) * 1.3, 4));
  c = mix(c, vec3f(0.95, 0.97, 1.0), clouds * 0.18 * smoothstep(0.03, 0.3, rd.y));
  // sun disk with limb darkening (Neckel 1996)
  let ang = acos(clamp(dot(rd, sun), -1.0, 1.0));
  let edge = 1.0 - smoothstep(0.012 - 0.002, 0.012 + 0.002, ang);
  let r = clamp(ang / 0.012, 0.0, 1.0);
  let limb = pow(vec3f(sqrt(max(1.0 - r * r, 0.0))), vec3f(0.397, 0.503, 0.652));
  return c + vec3f(9.0, 8.0, 6.0) * edge * limb;
}
fn cw_shadeBed(p: vec3f, n: vec3f, submerged: bool, footprint: f32, sun: vec3f, ext: vec3f, time: f32) -> vec3f {
  let grain = 0.5 + 0.5 * fbm2(p.xz * 2.5, 4) * (1.0 - smoothstep(0.03, 0.25, footprint));
  let rock = smoothstep(0.45, 1.0, p.y) * (1.0 - smoothstep(0.65, 0.9, n.y));
  let sand = mix(vec3f(0.38, 0.29, 0.15), vec3f(0.7, 0.59, 0.37), grain);
  var albedo = mix(sand, vec3f(0.17, 0.15, 0.12), rock);
  let vegetation = smoothstep(1.2, 2.0, p.y) * smoothstep(0.5, 0.82, n.y);
  albedo = mix(albedo, vec3f(0.07, 0.12, 0.025), vegetation);
  var direct = vec3f(2.5, 2.3, 1.9) * max(dot(n, sun), 0.0);
  if (submerged) {
    direct *= exp(-ext * max(-p.y, 0.0) / sun.y);
    let caustic = pow(max(0.0, sin(p.x * 7.0 + sin(p.z * 4.0 + time) * 1.3) * sin(p.z * 6.0 + cos(p.x * 4.0 - time) * 1.2)), 9.0);
    let keep = 1.0 - smoothstep(0.02, 0.12, footprint);
    direct *= 1.0 + caustic * keep * 1.2;
  }
  let hemi = mix(vec3f(0.12, 0.10, 0.07), vec3f(0.35, 0.43, 0.5), 0.5 + 0.5 * n.y);
  return albedo * (direct + hemi);
}
// exact unpolarised dielectric Fresnel
fn cw_fresnel(cosI: f32, etaI: f32, etaT: f32) -> f32 {
  let ci = clamp(abs(cosI), 0.0, 1.0);
  let sinT2 = (etaI * etaI) / (etaT * etaT) * max(0.0, 1.0 - ci * ci);
  if (sinT2 >= 1.0) { return 1.0; }
  let ct = sqrt(max(0.0, 1.0 - sinT2));
  let rs = (etaI * ci - etaT * ct) / max(etaI * ci + etaT * ct, 0.000001);
  let rp = (etaT * ci - etaI * ct) / max(etaT * ci + etaI * ct, 0.000001);
  return clamp(0.5 * (rs * rs + rp * rp), 0.0, 1.0);
}
// GGX microfacet glint (Filament formulas, Apache-2.0)
fn cw_specGGX(n: vec3f, v: vec3f, l: vec3f, roughness: f32, f0: vec3f) -> vec3f {
  let h = normalize(v + l);
  let NoL = clamp(dot(n, l), 0.0, 1.0);
  let NoV = max(dot(n, v), 1e-4);
  let NoH = clamp(dot(n, h), 0.0, 1.0);
  let VoH = clamp(dot(v, h), 0.0, 1.0);
  var alpha = max(roughness, 0.045);
  alpha = alpha * alpha;
  let a2 = alpha * alpha;
  let d = NoH * NoH * (a2 - 1.0) + 1.0;
  let D = a2 / (PI * d * d);
  let gv = NoL * sqrt(NoV * NoV * (1.0 - a2) + a2);
  let gl = NoV * sqrt(NoL * NoL * (1.0 - a2) + a2);
  let V = 0.5 / max(gv + gl, 1e-6);
  let m = clamp(1.0 - VoH, 0.0, 1.0);
  let m2 = m * m;
  let F = f0 + (1.0 - f0) * (m2 * m2 * m);
  return PI * D * V * F * NoL;
}`,
  ['Mark Finch, GPU Gems 1 ch.1: sum-of-sines water waves', 'Pharr, Jakob and Humphreys (PBRT): dielectric Fresnel', 'MIT OCW: finite-depth wave dispersion', 'Filament / Google (Apache-2.0 formulas): GGX, Smith, Schlick', 'Neckel 1996: sun limb darkening', 'Troy Sobotka and Benjamin Wrensch (iolite): AgX tone mapping, both MIT', 'Jarzynski and Olano 2020: pcg hashes', 'MIT Marine Hydrodynamics lecture 20 (https://ocw.mit.edu/courses/2-20-marine-hydrodynamics-13-021-spring-2005/5d48a5937971d973fd8ca90c051a83f8_lecture20.pdf)', 'PBRT 4e: transmittance (https://www.pbr-book.org/4ed/Volume_Scattering/Transmittance)'],
  { cost: 4 }];

// ── procedural_city ─────────────────────────────────────────────────────────
const proceduralCity = ['procedural_city', 'still',
  'a procedural city at blue hour: parcel, massing, setback, roof and filtered facade windows from one distance field, with neighbour-checked marching, soft shadows, AO and height fog',
  [{ name: 'tower_height', min: 0.5, max: 1.7, default: 1.0 }, { name: 'sun_height', min: 0.15, max: 1.0, default: 0.6 },
   { name: 'window_glow', min: 0.0, max: 2.2, default: 0.8 }, { name: 'haze', min: 0.0, max: 0.02, default: 0.006 }],
  `${SRC('procedural-city')}
  let uv = (2.0 * fc - res) / res.y;
  let sun = normalize(vec3f(-0.6, kv.y, 0.4));
  let hs = kv.x;
  let marchSteps = qi(56, 96);
  let shadowSteps = qi(12, 24);
  let aoSteps = qi(2, 3);
  let orbit = 0.5 + 0.035 * time;
  let ro = vec3f(32.0 * sin(orbit), 17.0, 32.0 * cos(orbit));
  let rd = cameraRay(cameraMatrix(ro, vec3f(0.0, 6.0, 0.0), 0.0), uv, 1.85);
  let sky = cc_sky(rd, sun);
  var t = 0.05;
  var hitT = -1.0;
  var mat = 0.0;
  for (var i = 0; i < 96; i++) {
    if (i >= marchSteps) { hitT = t; mat = 1.0; break; }
    let h = cc_map(ro + rd * t, hs);
    if (abs(h.x) < max(0.0002 * t, 1e-5)) { hitT = t; mat = h.y; break; }
    t += h.x * 0.95;
    if (t > 110.0) { break; }
  }
  var col = sky;
  if (hitT >= 0.0) {
    let p = ro + rd * hitT;
    let n = cc_normal(p, max(0.001, hitT * 0.00015), hs);
    let id = floor(p.xz / vec2f(3.6) + 0.5);
    let variation = hash12(id);
    var fpx = 2.0 * hitT / (res.y * 1.85);
    fpx = fpx / max(abs(dot(n, rd)), 0.15);
    var albedo = mix(vec3f(0.16, 0.19, 0.21), vec3f(0.32, 0.29, 0.25), variation);
    var emission = vec3f(0.0);
    if (mat > 0.5 && n.y < 0.6) {
      let facade = vec2f(select(p.x, p.z, abs(n.x) > abs(n.z)), p.y);
      let grid = facade / vec2f(0.30, 0.43);
      let windows = cc_windowMask(grid, vec2f(0.62, 0.65), vec2f(fpx * 3.8, fpx * 2.5));
      var occupied = step(0.42, cc_hash13(vec3f(floor(grid + 0.5), variation * 100.0)));
      let keep = 1.0 - smoothstep(0.3, 1.2, fpx / 0.30);
      occupied = mix(0.58, occupied, keep);
      let glass = vec3f(0.018, 0.035, 0.055) + cc_sky(reflect(rd, n), sun) * 0.3;
      albedo = mix(albedo, glass, windows);
      emission = windows * occupied * mix(vec3f(0.6, 0.22, 0.055), vec3f(1.2, 0.74, 0.33), variation) * kv.z;
    } else if (mat < 0.5) {
      albedo = vec3f(0.045, 0.05, 0.06);
      let streets = abs(p.xz - vec2f(3.6) * floor(p.xz / vec2f(3.6) + 0.5));
      let marking = (1.0 - smoothstep(0.025, 0.025 + fpx, abs(streets.x - 3.6 * 0.5)))
                  * cc_stripes(p.z * 1.3, fpx * 1.3);
      albedo = mix(albedo, vec3f(0.42, 0.32, 0.13), marking);
    }
    let ao = cc_ao(p, n, 0.18, aoSteps, hs);
    let shadow = cc_shadow(p + n * 0.015, sun, 0.02, 20.0, 10.0, shadowSteps, hs);
    var lit = cc_shadePBR(n, -rd, sun, albedo, 0.4, 0.15) * vec3f(0.9, 0.75, 0.6) * shadow;
    lit += albedo * mix(vec3f(0.07, 0.065, 0.055), vec3f(0.30, 0.43, 0.66), 0.5 + 0.5 * n.y) * ao;
    lit += emission;
    // analytic height fog
    let a = kv.w;
    let b = 0.055;
    let base = a * exp(-ro.y * b);
    let amount = select(base * (1.0 - exp(-hitT * rd.y * b)) / (rd.y * b), base * hitT, abs(rd.y) < 1e-4);
    let haze = 1.0 - exp(-max(amount, 0.0));
    col = mix(lit, cc_sky(normalize(vec3f(rd.x, 0.06, rd.z)), sun), haze);
  }
  let o = linearToSrgb(tonemapAgX(col * 1.05 * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);`,
  `fn cc_hash13(p: vec3f) -> f32 {
  let q3 = bitcast<vec3u>(vec3i(floor(p)));
  return uintToUnit(pcgHash(q3.x + pcgHash(q3.y + pcgHash(q3.z))));
}
// stable building profile (height, half width, half depth, roof style) from a parcel id, after Mueller et al. 2006
fn cc_profile(id: vec2f, hs: f32) -> vec4f {
  let h = hash32(id);
  var b = vec4f(mix(2.8, 13.0, h.x * h.x) * hs, mix(0.75, 1.13, h.y), mix(0.75, 1.13, h.z), floor(3.0 * hash12(id + vec2f(83.0, 19.0))));
  if (length(id) < 0.5) { b = vec4f(18.0 * hs, 1.15, 1.15, 2.0); }
  return b;
}
fn cc_sdBox(p: vec3f, b: vec3f) -> f32 {
  let q3 = abs(p) - b;
  return length(max(q3, vec3f(0.0))) + min(max(q3.x, max(q3.y, q3.z)), 0.0);
}
fn cc_sdRoundBox(p: vec3f, b: vec3f, r: f32) -> f32 {
  let q3 = abs(p) - b + r;
  return length(max(q3, vec3f(0.0))) + min(max(q3.x, max(q3.y, q3.z)), 0.0) - r;
}
fn cc_sdCapsule(p: vec3f, a: vec3f, b: vec3f, r: f32) -> f32 {
  let pa = p - a;
  let ba = b - a;
  let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
// 3x3 neighbour parcels plus an unvisited-cell distance cap, so taller remote blocks are never skipped
fn cc_map(p: vec3f, hs: f32) -> vec2f {
  let id = floor(p.xz / vec2f(3.6) + 0.5);
  let local = p.xz - id * 3.6;
  var best = vec2f(p.y, 0.0);
  for (var z = -1; z <= 1; z++) {
    for (var x = -1; x <= 1; x++) {
      let cell = id + vec2f(f32(x), f32(z));
      let b = cc_profile(cell, hs);
      let q3 = p - vec3f(cell.x * 3.6, 0.0, cell.y * 3.6);
      let body = cc_sdRoundBox(q3 - vec3f(0.0, b.x * 0.38, 0.0), vec3f(b.y, b.x * 0.38, b.z) - 0.035, 0.035);
      let upper = cc_sdRoundBox(q3 - vec3f(0.0, b.x * 0.83, 0.0), vec3f(b.y * 0.72, b.x * 0.17, b.z * 0.72) - 0.025, 0.025);
      let podium = cc_sdBox(q3 - vec3f(0.0, 0.35, 0.0), vec3f(b.y + 0.15, 0.35, b.z + 0.15));
      var d = min(podium, min(body, upper));
      if (b.w > 0.5) { d = min(d, cc_sdBox(q3 - vec3f(0.0, b.x + 0.22, 0.0), vec3f(b.y * 0.45, 0.22, b.z * 0.5))); }
      if (b.w > 1.5) { d = min(d, cc_sdCapsule(q3, vec3f(0.0, b.x, 0.0), vec3f(0.0, b.x + 1.1, 0.0), 0.035)); }
      if (d < best.x) { best = vec2f(d, 1.0); }
    }
  }
  let unvisited = min(1.5 * 3.6 - abs(local.x), 1.5 * 3.6 - abs(local.y));
  best.x = min(best.x, unvisited);
  return best;
}
fn cc_normal(p: vec3f, eps: f32, hs: f32) -> vec3f {
  var n = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let e = 0.5773 * (2.0 * vec3f(f32(((i + 3) >> 1) & 1), f32((i >> 1) & 1), f32(i & 1)) - 1.0);
    n += e * cc_map(p + e * eps, hs).x;
  }
  return normalize(n);
}
fn cc_shadow(ro: vec3f, rd: vec3f, tmin: f32, tmax: f32, k: f32, steps: i32, hs: f32) -> f32 {
  var res = 1.0;
  var t = tmin;
  var ph = 1e10;
  for (var i = 0; i < 64; i++) {
    if (i >= steps) { break; }
    let h = cc_map(ro + rd * t, hs).x;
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
fn cc_ao(p: vec3f, n: vec3f, scale: f32, steps: i32, hs: f32) -> f32 {
  var occ = 0.0;
  var weight = 1.0;
  for (var i = 0; i < 5; i++) {
    if (i >= steps) { break; }
    let h = 0.01 + scale * f32(i) / f32(max(steps - 1, 1));
    let d = cc_map(p + h * n, hs).x;
    occ += (h - d) * weight;
    weight *= 0.95;
  }
  return clamp(1.0 - 3.0 * occ / max(scale / 0.12, 1e-3), 0.0, 1.0);
}
fn cc_sky(rd: vec3f, sun: vec3f) -> vec3f {
  let h = smoothstep(-0.12, 0.7, rd.y);
  var c = mix(vec3f(0.10, 0.12, 0.19), vec3f(0.012, 0.028, 0.07), h);
  c += vec3f(0.12, 0.055, 0.025) * pow(max(dot(rd, sun), 0.0), 12.0);
  return c;
}
// box-filtered rectangular windows (Quilez-style filtered procedurals)
fn cc_windowMask(uv: vec2f, fillIn: vec2f, footprint: vec2f) -> f32 {
  let fill = clamp(fillIn, vec2f(0.0), vec2f(1.0));
  let w = max(footprint, vec2f(0.0001));
  let a = uv + 0.5 * fill + 0.5 * w;
  let b = uv + 0.5 * fill - 0.5 * w;
  let ia = floor(a) * fill + min(fract(a), fill);
  let ib = floor(b) * fill + min(fract(b), fill);
  let coverage = clamp((ia - ib) / w, vec2f(0.0), vec2f(1.0));
  return coverage.x * coverage.y;
}
fn cc_stripes(x: f32, wIn: f32) -> f32 {
  let w = max(wIn, 1e-4);
  let a = x + 0.5 * w;
  let b = x - 0.5 * w;
  let ia = floor(a) * 0.5 + max(fract(a) - 0.5, 0.0);
  let ib = floor(b) * 0.5 + max(fract(b) - 0.5, 0.0);
  return (ia - ib) / w;
}
// metallic-roughness shading for one light (Filament formulas, Apache-2.0)
fn cc_shadePBR(n: vec3f, v: vec3f, l: vec3f, albedo: vec3f, roughness: f32, metallic: f32) -> vec3f {
  let f0 = mix(vec3f(0.04), albedo, metallic);
  let NoL = clamp(dot(n, l), 0.0, 1.0);
  let NoV = max(dot(n, v), 1e-4);
  let m0 = clamp(1.0 - max(dot(n, v), 0.0), 0.0, 1.0);
  let m02 = m0 * m0;
  let Fn = f0 + (1.0 - f0) * (m02 * m02 * m0);
  let diffuse = albedo * (1.0 - metallic) * (1.0 - Fn) * NoL;
  let h = normalize(v + l);
  let NoH = clamp(dot(n, h), 0.0, 1.0);
  let VoH = clamp(dot(v, h), 0.0, 1.0);
  var alpha = max(roughness, 0.045);
  alpha = alpha * alpha;
  let a2 = alpha * alpha;
  let dd = NoH * NoH * (a2 - 1.0) + 1.0;
  let D = a2 / (PI * dd * dd);
  let gv = NoL * sqrt(NoV * NoV * (1.0 - a2) + a2);
  let gl = NoV * sqrt(NoL * NoL * (1.0 - a2) + a2);
  let V = 0.5 / max(gv + gl, 1e-6);
  let m = clamp(1.0 - VoH, 0.0, 1.0);
  let m2 = m * m;
  let F = f0 + (1.0 - f0) * (m2 * m2 * m);
  return diffuse + PI * D * V * F * NoL;
}`,
  ['Mueller et al. 2006: procedural building massing', 'Inigo Quilez: SDF primitives, filtered procedural patterns, soft shadows, height fog', 'Filament / Google (Apache-2.0 formulas): GGX, Smith, Schlick', 'Troy Sobotka and Benjamin Wrensch (iolite): AgX tone mapping, both MIT', 'Jarzynski and Olano 2020: pcg hashes', 'Mueller et al., Procedural Modeling of Buildings, SIGGRAPH 2006 (https://doi.org/10.1145/1141911.1141931)', 'SIGGRAPH 2011 urban modeling course (https://www.cs.purdue.edu/cgvlab/urban/sg_2011_course/contents.html)'],
  { cost: 4 }];

// ── ocean ───────────────────────────────────────────────────────────────────
const ocean = ['ocean', 'water',
  'open ocean at golden hour: dispersive exp-sine swell with analytic slope and curvature, a slab-clipped heightfield trace, GGX glitter that absorbs the filtered-away waves, simplex ripples, curvature foam and a physical sky',
  [{ name: 'swell_m', min: 0.2, max: 1.6, default: 0.8 }, { name: 'crest_sharpness', min: 1.0, max: 3.0, default: 2.4 },
   { name: 'sun_height', min: 0.04, max: 0.5, default: 0.14 }, { name: 'foam', min: 0.0, max: 1.8, default: 1.0 }],
  `${SRC('ocean')}
  let uv = (2.0 * fc - res) / res.y;
  let sunDir = normalize(vec3f(0.2, kv.z, -1.0));
  let pixelAngle = 2.0 / (res.y * 2.0);
  let viewKm = 0.003;
  let traceW = qi(4, 6);
  let shadeW = qi(6, 10);
  let steps = qi(48, 80);
  let skyV = qi(4, 8);
  let skyL = qi(2, 4);
  let ro = vec3f(0.0, 3.0, 0.0);
  let rd = cameraRay(cameraMatrix(ro, ro + vec3f(0.0, -0.06, -1.0), 0.0), uv, 2.0);
  let sunColor = 2.4 * oc_sunT(viewKm, sunDir);
  var col: vec3f;
  if (rd.y >= 0.0) {
    col = oc_sky(rd, sunDir, viewKm, 20.0, skyV, skyL) + sunColor * 40.0 * oc_sunDisk(rd, sunDir, 0.012, pixelAngle);
  } else {
    let pixelSpread = vec4f(normalize(rd.xz), pixelAngle, pixelAngle / max(-rd.y, 0.01));
    let bounds = oc_bounds(traceW, kv);
    let hit = oc_trace(ro, rd, bounds, pixelSpread, traceW, steps, kv, time);
    let t = select(ro.y / -rd.y, hit.x, hit.x > 0.0);
    let p = ro + rd * t;
    let fpv = pixelSpread * vec4f(1.0, 1.0, t, t);
    let det = oc_detail(p.xz, fpv, shadeW, kv, time);
    let wv = det.s;
    var slope = wv.yz;
    var lostSlope2 = det.lost;
    let crest = det.crest;
    // capillary ripples: two octaves of simplex flow noise whose gradients spin
    let footprint = sqrt(fpv.z * fpv.w);
    let keepRipple = smoothstep(2.0, 6.0, 0.8 / footprint);
    let keepFine = smoothstep(2.0, 6.0, 0.3 / footprint);
    if (keepRipple > 0.0) {
      let r1 = oc_simplexD(p.xz * 1.3 + vec2f(0.3, 0.9) * time, 1.3 * time);
      slope += 0.008 * keepRipple * 1.3 * r1.yz;
      if (keepFine > 0.0) {
        let r2 = oc_simplexD(p.xz * 3.7 - vec2f(0.6, 0.2) * time, -2.1 * time);
        slope += 0.008 * keepRipple * 0.5 * 3.7 * keepFine * r2.yz;
      }
    }
    lostSlope2 += 0.008 * 0.008 * 4.0 * (1.0 - keepRipple);
    let n = normalize(vec3f(-slope.x, 1.0, -slope.y));
    // foam: crest convexity sets how much of a billow-noise lace is covered
    let coverage = 0.7 * smoothstep(0.08, 0.3, crest);
    var foam = 0.0;
    if (coverage > 0.0) {
      let lace = oc_billow(p.xz * vec2f(1.2, 2.4) + vec2f(0.0, 0.5 * time), qi(4, 6));
      foam = kv.w * coverage * smoothstep(1.0 - coverage, 1.15 - coverage, lace);
      var bubbleTone = 0.75;
      if (foam > 0.0 && keepFine > 0.0) {
        let border = oc_voronoiBorder(p.xz * vec2f(2.5, 4.0), 1.0);
        let bubbles = 1.0 - smoothstep(0.0, 0.22, border);
        bubbleTone = mix(bubbleTone, mix(0.4, 1.0, bubbles), keepFine);
      }
      foam *= bubbleTone;
    }
    let v = -rd;
    let NoV = max(dot(n, v), 1e-3);
    let mF = clamp(1.0 - NoV, 0.0, 1.0);
    let mF2 = mF * mF;
    let F = vec3f(0.02) + (1.0 - vec3f(0.02)) * (mF2 * mF2 * mF);
    var refl = reflect(rd, n);
    refl.y = abs(refl.y);
    let skyRefl = oc_sky(refl, sunDir, viewKm, 20.0, skyV, skyL);
    let skyAmbient = oc_sky(vec3f(0.0, 1.0, 0.0), sunDir, viewKm, 20.0, skyV, skyL);
    let alpha = sqrt(0.02 * 0.02 + 2.0 * lostSlope2);
    let glint = oc_specGGX(n, v, sunDir, sqrt(alpha), vec3f(0.02)) * sunColor;
    let reflection = F * skyRefl;
    let backlit = pow(clamp(dot(rd, sunDir), 0.0, 1.0), 4.0);
    let thin = smoothstep(0.45, 0.9, (wv.x - bounds.x) / (bounds.y - bounds.x));
    let body = (1.0 - F) * (vec3f(0.004, 0.02, 0.04) * (skyAmbient + sunColor * max(dot(n, sunDir), 0.0))
                          + vec3f(0.05, 0.26, 0.25) * sunColor * backlit * thin);
    let foamColor = vec3f(0.9) * (sunColor * (max(dot(n, sunDir), 0.0) + 0.5 * backlit) + 3.0 * skyAmbient);
    let lit = mix(reflection + glint + body, foamColor, foam);
    let fogColor = oc_sky(normalize(vec3f(rd.x, 0.0, rd.z)), sunDir, viewKm, 20.0, skyV, skyL);
    let airT = exp(-t * 0.001 * 6.0 * oc_extinction(oc_density(0.0)));
    col = lit * airT + fogColor * (1.0 - airT);
  }
  let o = linearToSrgb(oc_agxPunchy(col * 0.9 * u.exposure));
  return vec4f(o + ditherTPDF(fc, u.frame), 1.0);`,
  `const OC_GROUND: f32 = 6360.0;
const OC_TOP: f32 = 6460.0;
struct OcWave { dir: vec2f, k: f32, amp: f32, phase: f32 }
struct OcDetail { s: vec4f, lost: f32, crest: f32 }
// wave i of the sum: wavelengths fall geometrically from the swell, long waves run with the wind
fn oc_wave(i: i32, kv: vec4f) -> OcWave {
  let fi = f32(i);
  let h = hash32(vec2f(fi, 17.0));
  let a = 1.9 + mix(0.35, 1.3, min(fi / 12.0, 1.0)) * (2.0 * h.x - 1.0);
  var w: OcWave;
  w.dir = vec2f(cos(a), sin(a));
  w.k = TAU / (34.0 * pow(0.8, fi) * mix(0.85, 1.15, h.y));
  w.amp = kv.x * pow(0.7, fi);
  w.phase = TAU * h.z;
  return w;
}
// deep-water dispersion: omega = sqrt(g k), so long swell outruns chop
fn oc_phase(w: OcWave, xz: vec2f, time: f32) -> f32 { return w.k * dot(w.dir, xz) - sqrt(9.81 * w.k) * time + w.phase; }
// how much of a wave survives filtering: 1 while its wavelength spans 6+ pixel footprints, 0 below 2
fn oc_keep(w: OcWave, fp: vec4f) -> f32 {
  let footprint = length(vec2f(dot(w.dir, vec2f(-fp.y, fp.x)) * fp.z, dot(w.dir, fp.xy) * fp.w));
  return smoothstep(2.0, 6.0, TAU / (w.k * footprint));
}
fn oc_height(xz: vec2f, count: i32, fp: vec4f, kv: vec4f, time: f32) -> f32 {
  var h = 0.0;
  for (var i = 0; i < 28; i++) {
    if (i >= count) { break; }
    let w = oc_wave(i, kv);
    h += oc_keep(w, fp) * w.amp * (exp(kv.y * (sin(oc_phase(w, xz, time)) - 1.0)) - 0.3);
  }
  return h;
}
fn oc_maxSlope(s: f32) -> f32 {
  let sn = (sqrt(1.0 + 4.0 * s * s) - 1.0) / (2.0 * s);
  return s * sqrt(1.0 - sn * sn) * exp(s * (sn - 1.0));
}
// bounds of the traced surface: (lowest height, highest height, steepest slope)
fn oc_bounds(count: i32, kv: vec4f) -> vec3f {
  var ampSum = 0.0;
  var slopeSum = 0.0;
  for (var i = 0; i < 12; i++) {
    if (i >= count) { break; }
    let w = oc_wave(i, kv);
    ampSum += w.amp;
    slopeSum += w.amp * w.k;
  }
  return vec3f(-0.3 * ampSum, 0.7 * ampSum, slopeSum * oc_maxSlope(kv.y));
}
// ray vs the wave slab: step by the height gap over the fastest rate it can close, secant refine
fn oc_trace(ro: vec3f, rd: vec3f, bounds: vec3f, spread: vec4f, count: i32, maxSteps: i32, kv: vec4f, time: f32) -> vec2f {
  if (rd.y >= 0.0) { return vec2f(-1.0, 0.0); }
  var t = max((ro.y - bounds.y) / -rd.y, 0.0);
  let tEnd = min((ro.y - bounds.x) / -rd.y, 400.0);
  let closing = -rd.y + 0.6 * bounds.z * length(rd.xz);
  var tPrev = t;
  var gapPrev = 1e10;
  for (var i = 0; i < 80; i++) {
    if (i >= maxSteps) { break; }
    let p = ro + rd * t;
    let gap = p.y - oc_height(p.xz, count, spread * vec4f(1.0, 1.0, t, t), kv, time);
    if (gap < 0.0) { return vec2f(mix(tPrev, t, gapPrev / (gapPrev - gap)), f32(i)); }
    if (t >= tEnd) { break; }
    tPrev = t;
    gapPrev = gap;
    t = min(t + max(gap / closing, 0.004 * t), tEnd);
  }
  return vec2f(-1.0, f32(maxSteps));
}
// shading detail: height, slope and laplacian of the shade waves, plus the slope variance of the faded waves and crest convexity
fn oc_detail(xz: vec2f, fp: vec4f, count: i32, kv: vec4f, time: f32) -> OcDetail {
  let sharp = kv.y;
  let slopeRms = 0.3 + 0.06 * sharp;
  var s = vec4f(0.0);
  var lost = 0.0;
  var crest = 0.0;
  var crestMax = 0.0;
  for (var i = 0; i < 28; i++) {
    if (i >= count) { break; }
    let w = oc_wave(i, kv);
    let keep = oc_keep(w, fp);
    let theta = oc_phase(w, xz, time);
    let sn = sin(theta);
    let cs = cos(theta);
    let e = exp(sharp * (sn - 1.0));
    let d1 = sharp * cs * e;
    let d2 = sharp * (sharp * cs * cs - sn) * e;
    s += keep * w.amp * vec4f(e - 0.3, w.k * d1 * w.dir, w.k * w.k * d2);
    lost += (1.0 - keep) * (w.amp * w.k * slopeRms) * (w.amp * w.k * slopeRms);
    if (i < 6) {
      crest -= keep * w.amp * w.k * w.k * d2;
      crestMax += w.amp * w.k * w.k * sharp;
    }
  }
  var d: OcDetail;
  d.s = s;
  d.lost = lost;
  d.crest = crest / crestMax;
  return d;
}
// 2D simplex flow noise with analytic gradient: vec3f(value, d/dx, d/dy)
fn oc_simplexD(p: vec2f, rotation: f32) -> vec3f {
  let SKEW = 0.36602540378;
  let UNSKEW = 0.21132486541;
  let cell = floor(p + (p.x + p.y) * SKEW);
  let d0 = p - cell + (cell.x + cell.y) * UNSKEW;
  let o = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), d0.x > d0.y);
  var corners = array<vec2f, 3>(cell, cell + o, cell + vec2f(1.0));
  var offsets = array<vec2f, 3>(d0, d0 - o + UNSKEW, d0 - vec2f(1.0) + 2.0 * UNSKEW);
  let spin = rot2(rotation);
  var sum = vec3f(0.0);
  for (var k = 0; k < 3; k++) {
    let d = offsets[k];
    let t = max(0.5 - dot(d, d), 0.0);
    let g = spin * latticeGradient(corners[k]);
    let gd = dot(g, d);
    let t3 = t * t * t;
    sum += vec3f(t3 * t * gd, t3 * t * g - 8.0 * t3 * gd * d);
  }
  return 99.2 * sum;
}
fn oc_billow(pin: vec2f, octaves: i32) -> f32 {
  let rotm = mat2x2f(0.8, 0.6, -0.6, 0.8);
  var p = pin;
  var sum = 0.0;
  var amp = 0.5;
  var weight = 1.0;
  var norm = 0.0;
  for (var i = 0; i < 12; i++) {
    if (i >= octaves) { break; }
    var n = abs(gradientNoise2(p) * 1.4);
    n = n * (2.0 - n);
    sum += amp * n * weight;
    norm += amp;
    weight = clamp(n * 1.5, 0.0, 1.0);
    amp *= 0.5;
    p = 2.01 * (rotm * p) + vec2f(17.13, -3.71);
  }
  return sum / norm;
}
// exact distance to Voronoi cell borders (Quilez), two passes
fn oc_voronoiBorder(p: vec2f, jitter: f32) -> f32 {
  let ip = floor(p);
  let fpp = fract(p);
  var mg = vec2f(0.0);
  var mr = vec2f(0.0);
  var md = 8.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let g = vec2f(f32(i), f32(j));
      let r = g + jitter * hash22(ip + g) - fpp;
      let d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
  }
  md = 8.0;
  for (var j = -2; j <= 2; j++) {
    for (var i = -2; i <= 2; i++) {
      let g = mg + vec2f(f32(i), f32(j));
      let r = g + jitter * hash22(ip + g) - fpp;
      let dd = mr - r;
      if (dot(dd, dd) > 1e-5) { md = min(md, dot(0.5 * (mr + r), normalize(r - mr))); }
    }
  }
  return md;
}
fn oc_specGGX(n: vec3f, v: vec3f, l: vec3f, roughness: f32, f0: vec3f) -> vec3f {
  let h = normalize(v + l);
  let NoL = clamp(dot(n, l), 0.0, 1.0);
  let NoV = max(dot(n, v), 1e-4);
  let NoH = clamp(dot(n, h), 0.0, 1.0);
  let VoH = clamp(dot(v, h), 0.0, 1.0);
  var alpha = max(roughness, 0.045);
  alpha = alpha * alpha;
  let a2 = alpha * alpha;
  let d = NoH * NoH * (a2 - 1.0) + 1.0;
  let D = a2 / (PI * d * d);
  let gv = NoL * sqrt(NoV * NoV * (1.0 - a2) + a2);
  let gl = NoV * sqrt(NoL * NoL * (1.0 - a2) + a2);
  let V = 0.5 / max(gv + gl, 1e-6);
  let m = clamp(1.0 - VoH, 0.0, 1.0);
  let m2 = m * m;
  let F = f0 + (1.0 - f0) * (m2 * m2 * m);
  return PI * D * V * F * NoL;
}
// AgX with the punchy look (Sobotka, Wrensch)
fn oc_agxPunchy(cin: vec3f) -> vec3f {
  let inset = mat3x3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051,
                      0.0784335999999992, 0.878468636469772, 0.0784336,
                      0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  let outset = mat3x3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438,
                       -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
                       -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  var c = inset * max(cin, vec3f(0.0));
  c = clamp((log2(max(c, vec3f(1e-10))) + 12.47393) / (12.47393 + 4.026069), vec3f(0.0), vec3f(1.0));
  let x2 = c * c;
  let x4 = x2 * x2;
  c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
  c = pow(max(c, vec3f(0.0)), vec3f(1.35));
  let luma = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  c = vec3f(luma) + 1.4 * (c - vec3f(luma));
  c = outset * c;
  return pow(max(c, vec3f(0.0)), vec3f(2.2));
}

fn oc_density(h: f32) -> vec3f { return vec3f(exp(-h / 8.0), exp(-h / 1.2), max(0.0, 1.0 - abs(h - 25.0) / 15.0)); }
fn oc_extinction(d: vec3f) -> vec3f {
  return vec3f(5.802, 13.558, 33.1) * 1e-3 * d.x + (3.996 + 4.40) * 1e-3 * d.y + vec3f(0.650, 1.881, 0.085) * 1e-3 * d.z;
}
fn oc_sunT(heightKm: f32, dir: vec3f) -> vec3f {
  let ro = vec3f(0.0, OC_GROUND + heightKm, 0.0);
  if (iSphere(ro, dir, vec3f(0.0), OC_GROUND).x > 0.0) { return vec3f(0.0); }
  let tl = iSphere(ro, dir, vec3f(0.0), OC_TOP).y;
  var depth = vec3f(0.0);
  for (var i = 0; i < 12; i++) {
    let q3 = ro + dir * ((f32(i) + 0.5) * tl / 12.0);
    depth += oc_extinction(oc_density(length(q3) - OC_GROUND)) * tl / 12.0;
  }
  return exp(-depth);
}
// single scattering sky after Hillaire (EGSR 2020), view and light step counts scale with q
fn oc_sky(rd: vec3f, sunDir: vec3f, viewKm: f32, sunI: f32, vs: i32, ls: i32) -> vec3f {
  let rayleighS = vec3f(5.802, 13.558, 33.1) * 1e-3;
  let mieS = 3.996e-3;
  let ro = vec3f(0.0, OC_GROUND + max(viewKm, 0.001), 0.0);
  let top = iSphere(ro, rd, vec3f(0.0), OC_TOP);
  if (top.y <= 0.0) { return vec3f(0.0); }
  let ground = iSphere(ro, rd, vec3f(0.0), OC_GROUND);
  let tStart = max(top.x, 0.0);
  let tEnd = select(top.y, ground.x, ground.x > 0.0);
  let mu = dot(rd, sunDir);
  let pR = 3.0 / (16.0 * PI) * (1.0 + mu * mu);
  let g = 0.8;
  let g2 = g * g;
  let pM = 3.0 / (8.0 * PI) * (1.0 - g2) * (1.0 + mu * mu) / ((2.0 + g2) * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-6), 1.5));
  let dt = (tEnd - tStart) / f32(vs);
  var radiance = vec3f(0.0);
  var trans = vec3f(1.0);
  for (var i = 0; i < 16; i++) {
    if (i >= vs) { break; }
    let p = ro + rd * (tStart + (f32(i) + 0.5) * dt);
    let dens = oc_density(length(p) - OC_GROUND);
    var sunT = vec3f(0.0);
    if (iSphere(p, sunDir, vec3f(0.0), OC_GROUND).x < 0.0) {
      let tl = iSphere(p, sunDir, vec3f(0.0), OC_TOP).y;
      let dl = tl / f32(ls);
      var depth = vec3f(0.0);
      for (var j = 0; j < 8; j++) {
        if (j >= ls) { break; }
        let q3 = p + sunDir * ((f32(j) + 0.5) * dl);
        depth += oc_extinction(oc_density(length(q3) - OC_GROUND)) * dl;
      }
      sunT = exp(-depth);
    }
    let scatter = sunT * (rayleighS * dens.x * pR + mieS * dens.y * pM) * sunI;
    let sigmaT = oc_extinction(dens);
    let stepT = exp(-sigmaT * dt);
    radiance += trans * ((scatter - scatter * stepT) / max(sigmaT, vec3f(1e-7)));
    trans *= stepT;
  }
  return radiance;
}
// sun disk with limb darkening (Neckel 1996)
fn oc_sunDisk(rd: vec3f, sunDir: vec3f, angR: f32, pixAng: f32) -> vec3f {
  let ang = acos(clamp(dot(rd, sunDir), -1.0, 1.0));
  let edge = 1.0 - smoothstep(angR - pixAng, angR + pixAng, ang);
  let r = clamp(ang / angR, 0.0, 1.0);
  let mu = sqrt(max(1.0 - r * r, 0.0));
  return edge * pow(vec3f(mu), vec3f(0.397, 0.503, 0.652));
}`,
  ['Mark Finch, GPU Gems 1 ch.1: sum-of-waves water; MIT OCW: deep-water dispersion', 'Sebastien Hillaire (EGSR 2020): single-scattering atmosphere and constants', 'Neckel 1996: sun limb darkening', 'Cornette and Shanks 1992: Mie phase', 'Inigo Quilez: Voronoi borders, simplex-style noise derivatives', 'Gustavson and McEwan: simplex noise idea (own implementation, psrdnoise not used)', 'Filament / Google (Apache-2.0 formulas): GGX, Smith, Schlick', 'Troy Sobotka and Benjamin Wrensch (iolite): AgX tone mapping, both MIT', 'Jarzynski and Olano 2020: pcg hashes', 'Gustavson: Simplex noise demystified (2005)', 'MIT Marine Hydrodynamics lecture 20 (https://ocw.mit.edu/courses/2-20-marine-hydrodynamics-13-021-spring-2005/5d48a5937971d973fd8ca90c051a83f8_lecture20.pdf)'],
  { cost: 4 }];

export default [terrain, coastalWater, proceduralCity, ocean];
