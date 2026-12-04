// ============================================================================
//  ESCHER'S PRINT GALLERY  ·  shader.js  (WebGL2, GLSL ES 3.00)
// ----------------------------------------------------------------------------
//  One fragment shader, four views, chosen by the uniform uMode:
//    0  the twisted picture (what Escher drew): v -> z = exp(alpha log v + s L)
//    1  the log plane of the twisted picture, with the lattice
//    2  the torus as the identified rectangle [0, L] x [0, 2 pi]
//    3  the torus as a donut (a picture of the topology, not an isometry)
//  Every view colours a point of the log plane u = log z with shade(u, fl):
//  the Droste picture D(z) is drawn in four kinds of square ring (building,
//  harbour, the framed print, the gallery), q = r^(1/4) apart, so D(r z) =
//  D(z). The scene is the page's own drawing in code. No image of Escher's
//  work, and no image at all, is used. A photo from the visitor replaces the
//  ring painters, and it stays in the browser.
//
//  QUALITY. fl is the size of one pixel in log-plane units, from the
//  Jacobian of the map (|d log z| = |alpha| |dv| / |v|), so it is right on
//  both sides of a ring boundary, where screen derivatives jump. Edges are
//  smoothsteps of that width. The photo is read with textureLod from a
//  mipmap chain at the matching level. uSS x uSS sub-samples are averaged.
//  Where a pixel covers a whole ring the colour falls to the ring's mean.
//
//  Everything is plain GLSL ES 3.00: no extensions, no derivatives, no
//  arrays of structs. Safari compiles it with the ANGLE Metal back end.
//
//  EXPORTS
//    FRAG, VERT        the sources (tests.mjs checks them for balance)
//    class Gl          compile (non-blocking where the browser allows it),
//                      uniforms, photo upload, draw(params)
//
//  GREP MAP
//    grep -n 'vec3 ringB'   the four painters: ringB ringH ringP ringG
//    grep -n 'vec3 shade'   log plane -> colour, with grid and photo
//    grep -n 'vec3 donut'   view 3
//    grep -n 'class Gl'     the JS side
// ============================================================================
export const VERT = `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
out vec4 outColor;

uniform vec2  uRes;       // buffer size in px
uniform int   uMode;      // 0 twist, 1 s plane, 2 rectangle, 3 donut
uniform float uT;         // twist: alpha = 1 - i t L / (2 pi)
uniform float uL;         // L = log r
uniform float uS;         // zoom, in turns of the scale factor
uniform float uScale;     // px per unit of the view plane
uniform vec2  uCenter;    // view centre in the view plane
uniform vec2  uOff;       // px offset of the view centre from the middle of the buffer
uniform float uGrid;      // 0..1 grid overlay
uniform float uLat;       // 0..1 lattice overlay
uniform int   uSS;        // sub-samples per axis, 1 to 3
uniform float uPhoto;     // 1 when a photo replaces the drawing
uniform vec2  uPhotoK;    // photo uv scale (keeps the aspect, crops the rest)
uniform vec2  uPhotoSize; // photo size in px, for the mip level
uniform sampler2D uTex;
uniform vec2  uRot;       // donut: yaw, pitch

const float PI = 3.14159265359;
const float TAU = 6.28318530718;
float gFp = 1.0;          // sub-sample size as a share of a pixel
// Each view has a prep step (finds the point of the log plane to colour) and a
// post step (overlays). shade() is called once, in pick(), so the compiler
// inlines the four rings once and not once per view.
vec2 gLz = vec2(0.0);     // log z of the point to colour
float gFl = 1.0;          // one pixel in that plane
vec2 gP = vec2(0.0);      // the view-plane point (post steps)
bool gMiss = false;       // donut: the ray missed
vec3 gBg = vec3(0.0);
vec3 gN = vec3(0.0), gRd = vec3(0.0);   // donut: normal, ray in the torus frame

vec2 cmul(vec2 a, vec2 b){ return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
vec2 cdiv(vec2 a, vec2 b){ float d = dot(b, b); return vec2(a.x*b.x + a.y*b.y, a.y*b.x - a.x*b.y) / d; }
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// coverage of a shape from its signed distance d (positive outside) at pixel width w
float cov(float d, float w){ return clamp(0.5 - d / max(w, 1e-5), 0.0, 1.0); }
float sdBox(vec2 p, vec2 c, vec2 h){ vec2 d = abs(p - c) - h; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
vec3 put(vec3 base, vec3 col, float a){ return mix(base, col, clamp(a, 0.0, 1.0)); }

// ---- the four rings. p: ring coordinate, |p|_inf in [h0, 1). w: sub-pixel size in p units.

// 0  a stone building. The square hole is its window onto the gallery.
vec3 ringB(vec2 p, float w){
  vec3 c = vec3(0.80, 0.66, 0.47);
  vec2 g = vec2(p.x * 7.0 + 0.5 * mod(floor(p.y * 14.0), 2.0), p.y * 14.0);   // ashlar courses
  vec2 f = abs(fract(g) - 0.5);
  float e = min(0.5 - f.x, 0.5 - f.y);
  c *= 0.88 + 0.16 * hash(floor(g));
  c = put(c, vec3(0.45, 0.34, 0.24), cov((e - 0.035) * 0.07, w) * 0.7);
  float ax = abs(p.x);
  c = put(c, vec3(0.88, 0.80, 0.64), cov(sdBox(vec2(ax, p.y), vec2(0.92, 0.0), vec2(0.07, 1.0)), w));   // pilasters
  c = put(c, vec3(0.92, 0.86, 0.72), cov(sdBox(p, vec2(0.0, 0.93), vec2(1.0, 0.045)), w));              // cornice
  c = put(c, vec3(0.46, 0.36, 0.28), cov(sdBox(p, vec2(0.0, 0.885), vec2(1.0, 0.008)), w));
  c = put(c, vec3(0.52, 0.42, 0.32), cov(sdBox(p, vec2(0.0, -0.95), vec2(1.0, 0.05)), w));              // plinth
  for (int i = 0; i < 4; i++) {                                // four lit windows, a figure in one
    vec2 q = vec2((i & 1) == 0 ? -0.6 : 0.6, (i & 2) == 0 ? -0.55 : 0.55);
    float d = sdBox(p, q, vec2(0.085, 0.14));
    c = put(c, vec3(0.38, 0.28, 0.2), cov(d - 0.025, w));
    vec3 glass = mix(vec3(1.0, 0.82, 0.45), vec3(0.95, 0.55, 0.28), clamp((p.y - q.y) * 3.0 + 0.5, 0.0, 1.0));
    c = put(c, glass, cov(d, w));
    c = put(c, vec3(0.38, 0.28, 0.2), cov(sdBox(p, q, vec2(0.085, 0.006)), w) * cov(d, w));
    c = put(c, vec3(0.38, 0.28, 0.2), cov(sdBox(p, q, vec2(0.006, 0.14)), w) * cov(d, w));
    if (i == 2) c = put(c, vec3(0.2, 0.12, 0.12), cov(length((p - q - vec2(0.02, -0.03)) * vec2(1.0, 0.8)) - 0.045, w) * cov(d, w));
  }
  return c;
}

// the town above the quay, for ringH. p.y is measured from the quay.
vec3 town(vec2 p, float w){
  float house = floor((p.x + 1.0) / 0.2);
  float lx = fract((p.x + 1.0) / 0.2);
  float hh = hash(vec2(house, 3.0));
  float top = 0.22 + 0.5 * hh - 0.045 * floor(abs(lx - 0.5) * 9.0);   // stepped gable
  vec3 sky = mix(vec3(0.99, 0.80, 0.62), vec3(0.48, 0.66, 0.86), clamp((p.y + 0.1) * 0.9, 0.0, 1.0));
  float cl = cov(sdBox(vec2(p.x + 0.1 * sin(p.y * 7.0), p.y), vec2(0.5, 0.88 - 0.35 * hash(vec2(house, 9.0))), vec2(0.3, 0.012)), w * 3.0);
  sky = put(sky, vec3(1.0, 0.93, 0.85), cl * 0.55);
  vec3 wall = mix(vec3(0.70, 0.30, 0.22), vec3(0.88, 0.70, 0.42), hash(vec2(house, 5.0)));
  if (hash(vec2(house, 11.0)) > 0.66) wall = vec3(0.76, 0.76, 0.70);
  float row = floor(p.y / 0.11);
  vec2 wc = vec2(fract(lx * 3.0), fract(p.y / 0.11));
  float win = cov(sdBox(wc, vec2(0.5, 0.5), vec2(0.2, 0.28)) * 0.07, w);
  float inside = cov(max(p.y - top, (abs(lx - 0.5) - 0.495) * 0.2), w);
  vec3 h = wall * (0.9 + 0.1 * hash(vec2(house, row)));
  vec3 pane = vec3(0.16, 0.12, 0.16) + vec3(0.55, 0.44, 0.22) * step(0.55, hash(vec2(house, row + 4.0)));
  h = put(h, pane, win * step(p.y, top - 0.04) * step(0.03, p.y));
  h = put(h, vec3(0.30, 0.20, 0.18), cov(abs(p.y - top) - 0.008, w) * 0.5);
  return put(sky, h, inside * step(0.0, p.y));
}

// 1  the harbour: the town above a quay, water below, boats on it.
vec3 ringH(vec2 p, float w){
  float qy = -0.34;
  vec2 pt = vec2(p.x, p.y - qy);
  vec3 c = town(pt, w);
  float below = -pt.y;
  float rip = 0.012 * sin(pt.y * 70.0 + p.x * 5.0) * (0.3 + below);
  vec3 refl = town(vec2(p.x + rip * 8.0, below * 0.9), w * 2.0);
  vec3 water = mix(vec3(0.11, 0.33, 0.42), refl * 0.75 + vec3(0.0, 0.05, 0.08), 0.5);
  float sh = cov((abs(fract(pt.y * 22.0 + 0.4 * sin(p.x * 6.0)) - 0.5) - 0.06) / 22.0, w);
  water = put(water, vec3(0.8, 0.9, 0.95), sh * 0.2);
  c = put(c, water, cov(pt.y, w));
  c = put(c, vec3(0.30, 0.27, 0.26), cov(sdBox(p, vec2(0.0, qy), vec2(1.1, 0.025)), w));            // quay edge
  vec2 bq = vec2(fract(p.x * 5.0 + 0.5) - 0.5, p.y);
  c = put(c, vec3(0.16, 0.14, 0.16), cov(sdBox(bq, vec2(0.0, qy + 0.04), vec2(0.06, 0.04)) / 5.0, w));   // bollards
  for (int i = 0; i < 3; i++) {                                   // boats
    float fx = float(i) - 1.0;
    vec2 d = p - vec2(0.62 * fx + 0.1 * float(i), -0.7 - 0.06 * float(i));
    float hull = max(abs(d.x) - 0.15 + 0.35 * max(d.y, 0.0), abs(d.y + 0.01) - 0.03);
    c = put(c, vec3(0.10, 0.09, 0.13), cov(hull, w));
    c = put(c, vec3(0.20, 0.14, 0.12), cov(sdBox(d, vec2(0.0, 0.17), vec2(0.004, 0.17)), w));
    float sail = max(max(-d.x + 0.02, d.x - 0.12 + 0.3 * (d.y - 0.03)), abs(d.y - 0.18) - 0.14);
    c = put(c, vec3(0.78, 0.40, 0.26), cov(sail, w));
  }
  return c;
}

// 2  the print: a gilt frame, a cream mount, a dusk harbour.
vec3 ringP(vec2 p, float w){
  float cc = max(abs(p.x), abs(p.y));
  float hy = -0.05;
  vec3 sky = mix(vec3(0.95, 0.62, 0.50), vec3(0.28, 0.30, 0.58), clamp(p.y - hy, 0.0, 1.0));
  vec3 sea = mix(vec3(0.14, 0.26, 0.42), vec3(0.06, 0.12, 0.26), clamp((hy - p.y) * 1.2, 0.0, 1.0));
  float glint = cov((abs(fract(p.y * 26.0 + 0.5 * sin(p.x * 4.0)) - 0.5) - 0.07) / 26.0, w);
  sea = put(sea, vec3(1.0, 0.78, 0.55), glint * 0.35 * exp(-abs(p.x) * 2.4));
  vec3 c = mix(sea, sky, cov(hy - p.y, w));
  float th = 0.04 + 0.09 * hash(vec2(floor((p.x + 1.0) / 0.12), 2.0));
  c = put(c, vec3(0.13, 0.12, 0.20), cov(p.y - (hy + th), w) * cov(hy - p.y, w));                     // skyline
  c = put(c, vec3(0.93, 0.90, 0.82), cov(0.64 - cc, w));                                             // mount
  c = put(c, vec3(0.45, 0.40, 0.36), cov(abs(cc - 0.645) - 0.006, w));
  vec3 gold = mix(vec3(0.62, 0.44, 0.14), vec3(0.98, 0.80, 0.38), 0.5 + 0.5 * sin((cc - 0.84) * 70.0));
  float sd = abs(p.x) > abs(p.y) ? p.y : p.x;
  float bead = cov((length(vec2(fract(sd * 18.0) - 0.5, (cc - 0.92) * 18.0)) - 0.34) / 18.0, w);
  gold = mix(gold, vec3(1.0, 0.92, 0.6), bead * 0.8);
  c = put(c, gold, cov(0.84 - cc, w));                                                               // frame
  c = put(c, vec3(0.22, 0.14, 0.06), cov(abs(cc - 0.84) - 0.008, w));
  return c;
}

// 3  the gallery: a papered wall, a rail, a dado, a floor, a visitor.
vec3 ringG(vec2 p, float w){
  vec3 c = vec3(0.12, 0.34, 0.36);
  vec2 g = p * 16.0;
  float dia = abs(fract(g.x + g.y) - 0.5) + abs(fract(g.x - g.y) - 0.5);
  c = put(c, vec3(0.20, 0.46, 0.45), cov((dia - 0.8) / 24.0, w) * 0.55);
  c = put(c, vec3(0.78, 0.70, 0.50), cov(abs(p.y - 0.82) - 0.012, w));                                // picture rail
  c = put(c, vec3(0.20, 0.48, 0.46), cov(sdBox(p, vec2(0.0, 0.93), vec2(1.0, 0.07)), w) * 0.6);
  for (int i = 0; i < 2; i++) {                                   // two small frames
    vec2 q = vec2(i == 0 ? -0.64 : 0.64, 0.55);
    float d = sdBox(p, q, vec2(0.12, 0.17));
    c = put(c, vec3(0.78, 0.58, 0.22), cov(d - 0.02, w));
    c = put(c, i == 0 ? vec3(0.85, 0.52, 0.34) : vec3(0.34, 0.50, 0.72), cov(d, w));
    c = put(c, vec3(0.95, 0.88, 0.70), cov(length((p - q) * vec2(1.0, 0.8) - vec2(0.02, 0.02)) - 0.05, w) * cov(d, w) * 0.8);
  }
  float dy = -0.5;
  c = put(c, vec3(0.36, 0.22, 0.14), cov(p.y - dy, w));                                              // dado
  c = put(c, vec3(0.46, 0.30, 0.20), cov(abs(p.y - dy) - 0.014, w));
  float fy = -0.88;
  vec3 fl = mix(vec3(0.62, 0.42, 0.26), vec3(0.45, 0.29, 0.18), clamp((fy - p.y) * 5.0, 0.0, 1.0));
  fl = put(fl, vec3(0.30, 0.18, 0.12), cov((abs(fract(p.x * 5.0) - 0.5) - 0.47) / 5.0, w) * 0.6);
  c = put(c, fl, cov(p.y - fy, w));                                                                  // floor
  c = put(c, vec3(0.28, 0.17, 0.11), cov(abs(p.y - fy) - 0.012, w));
  vec2 m = p - vec2(-0.66, 0.0);                                  // the visitor, from behind
  c = put(c, vec3(0.12, 0.10, 0.12), cov(length(m - vec2(0.0, -0.12)) - 0.065, w));
  c = put(c, vec3(0.16, 0.14, 0.34), cov(sdBox(m, vec2(0.0, -0.34), vec2(0.105, 0.16)) - 0.02, w));
  c = put(c, vec3(0.16, 0.14, 0.34), cov(sdBox(m, vec2(0.15, -0.36), vec2(0.03, 0.12)) - 0.012, w));
  c = put(c, vec3(0.16, 0.14, 0.34), cov(sdBox(m, vec2(-0.15, -0.38), vec2(0.03, 0.12)) - 0.012, w));
  c = put(c, vec3(0.22, 0.20, 0.24), cov(sdBox(m, vec2(0.0, -0.66), vec2(0.075, 0.18)), w));
  c = put(c, vec3(0.05, 0.04, 0.05), cov(sdBox(m, vec2(0.0, -0.865), vec2(0.09, 0.02)), w));
  c = put(c, vec3(0.95, 0.86, 0.55), cov(length(p - vec2(0.7, -0.25)) - 0.05, w));                    // a lamp
  c = put(c, vec3(0.2, 0.18, 0.14), cov(sdBox(p, vec2(0.7, -0.45), vec2(0.004, 0.14)), w));
  return c;
}

vec3 ringMean(int j){
  if (j == 0) return vec3(0.72, 0.58, 0.40);
  if (j == 1) return vec3(0.40, 0.42, 0.50);
  if (j == 2) return vec3(0.52, 0.45, 0.45);
  return vec3(0.22, 0.34, 0.30);
}

// colour of the point with log z = lz, one pixel being fl wide in that plane
vec3 shade(vec2 lz, float fl){
  float cs = max(abs(cos(lz.y)), abs(sin(lz.y)));
  float lnq = uL * 0.25;
  float kf = floor((lz.x + log(cs)) / lnq);
  float rad = exp(lz.x - (kf + 1.0) * lnq);
  vec2 p = rad * vec2(cos(lz.y), sin(lz.y));
  float wp = rad * fl;            // a whole pixel, in ring units
  float w = wp * gFp;             // one sub-sample
  int j = int(mod(kf, 4.0));
  float h0 = exp(-lnq);
  float cc = max(abs(p.x), abs(p.y));
  vec3 c;
  if (uPhoto > 0.5) {
    vec2 uv = (p * 0.5 + 0.5 - 0.5) * uPhotoK + 0.5;
    float lod = max(0.0, log2(max(wp * 0.5 * max(uPhotoSize.x, uPhotoSize.y), 1.0)));
    c = textureLod(uTex, vec2(uv.x, 1.0 - uv.y), lod).rgb;
    c *= 0.94 + 0.06 * float(j) / 3.0;                  // a faint tint keeps the nesting readable
  } else if (j == 0) c = ringB(p, w);
  else if (j == 1) c = ringH(p, w);
  else if (j == 2) c = ringP(p, w);
  else c = ringG(p, w);
  c = put(c, vec3(0.05, 0.045, 0.06), cov(min(1.0 - cc, cc - h0) - 0.007, w));       // the edge of the copy
  if (uGrid > 0.0) {
    vec2 gq = abs(fract(p * 8.0 + 0.5) - 0.5) / 8.0;
    float fade = 1.0 - smoothstep(0.012, 0.05, wp);
    c = put(c, vec3(0.45, 0.85, 1.0), cov(gq.x - 0.5 * w, w * 1.3) * uGrid * fade * 0.85);
    c = put(c, vec3(1.0, 0.86, 0.45), cov(gq.y - 0.5 * w, w * 1.3) * uGrid * fade * 0.85);
    float bnd = cov(min(abs(1.0 - cc), abs(cc - h0)) - 0.5 * w, w * 2.2);
    c = put(c, vec3(1.0, 0.35, 0.55), bnd * uGrid * (1.0 - smoothstep(0.03, 0.2, wp)));
  }
  return mix(c, ringMean(j), smoothstep(0.06, 0.35, wp));
}

// ---- the views
void prepTwist(vec2 fc){
  vec2 v = (fc - 0.5 * uRes - uOff) / uScale + uCenter;
  float r = max(length(v), 1e-9);
  vec2 lv = vec2(log(r), atan(v.y, v.x));
  vec2 al = vec2(1.0, -uT * uL / TAU);
  vec2 lz = cmul(al, lv) + vec2(uS * uL, 0.0);
  gLz = lz; gFl = length(al) / (r * uScale); gP = v;
}
vec3 postTwist(vec3 c){
  vec2 v = gP;
  if (uGrid > 0.0 && uT > 0.015 && uT < 0.985) {            // the branch cut: v real and negative
    float dash = step(0.5, fract(v.x * uScale / 14.0));
    c = put(c, vec3(1.0, 0.3, 0.6), cov(abs(v.y) * uScale - 1.0, 1.4) * (v.x < 0.0 ? 1.0 : 0.0) * dash * uGrid);
  }
  return c;
}

void prepS(vec2 fc){
  vec2 s = (fc - 0.5 * uRes - uOff) / uScale + uCenter;
  vec2 al = vec2(1.0, -uT * uL / TAU);
  gLz = cmul(al, s); gFl = length(al) / uScale; gP = s;
}
vec3 postS(vec3 c){
  vec2 s = gP;
  vec2 al = vec2(1.0, -uT * uL / TAU);
  if (uLat > 0.0) {
    vec2 g1 = cdiv(vec2(0.0, TAU), al), g2 = cdiv(vec2(uL, 0.0), al);   // the periods of the picture in s
    float det = g1.x * g2.y - g1.y * g2.x;
    vec2 ab = vec2(s.x * g2.y - s.y * g2.x, g1.x * s.y - g1.y * s.x) / det;
    vec2 dd = ab - floor(ab + 0.5);
    float la = cov(abs(dd.x) * abs(det) / length(g2) * uScale - 1.2, 1.2);
    float lb = cov(abs(dd.y) * abs(det) / length(g1) * uScale - 1.2, 1.2);
    c = put(c, vec3(0.38, 0.82, 1.0), la * uLat);
    c = put(c, vec3(1.0, 0.62, 0.30), lb * uLat);
    float dp = length((dd.x * g1 + dd.y * g2) * uScale);
    c = put(c, vec3(1.0), cov(dp - 5.0, 1.5) * uLat);
    c = put(c, vec3(0.05, 0.05, 0.1), cov(dp - 3.0, 1.5) * uLat);
    bool cell = ab.x >= 0.0 && ab.x < 1.0 && ab.y >= 0.0 && ab.y < 1.0;
    c *= cell ? 1.0 : (1.0 - 0.38 * uLat);
  }
  return c;
}

// an arrow head pointing along +y, tip at y = 0.22
float arrow(vec2 d, float w){
  float sd = max(abs(d.x) - 0.16 * (0.22 - d.y) / 0.40, max(d.y - 0.22, -0.18 - d.y));
  return cov(sd, w);
}

void prepRect(vec2 fc){
  gP = (fc - 0.5 * uRes - uOff) / uScale + vec2(0.5 * uL, PI);
  gLz = gP; gFl = 1.0 / uScale;
}
vec3 postRect(vec3 c){
  vec2 u = gP;
  float pw = 1.0 / uScale;
  bool inside = u.x >= 0.0 && u.x < uL && u.y >= 0.0 && u.y < TAU;
  c *= inside ? 1.0 : 0.38;
  float ex = min(abs(u.x), abs(u.x - uL)), ey = min(abs(u.y), abs(u.y - TAU));
  bool inx = u.x > -3.0 * pw && u.x < uL + 3.0 * pw, iny = u.y > -3.0 * pw && u.y < TAU + 3.0 * pw;
  vec3 orange = vec3(1.0, 0.62, 0.30), blue = vec3(0.38, 0.82, 1.0);
  if (iny) c = put(c, orange, cov(ex - 2.0 * pw, pw * 1.2));        // the pair of sides glued to each other
  if (inx) c = put(c, blue, cov(ey - 2.0 * pw, pw * 1.2));          // the other pair
  c = put(c, orange, arrow(u - vec2(0.0, PI), pw * 1.4));
  c = put(c, orange, arrow(u - vec2(uL, PI), pw * 1.4));
  c = put(c, blue, arrow(vec2(u.y, u.x - 0.5 * uL), pw * 1.4));
  c = put(c, blue, arrow(vec2(u.y - TAU, u.x - 0.5 * uL), pw * 1.4));
  return c;
}

mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotX(float a){ float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
float sdTorus(vec3 p){ vec2 q = vec2(length(p.xz) - 1.0, p.y); return length(q) - 0.46; }

void prepDonut(vec2 fc){
  vec2 uv = (fc - 0.5 * uRes - uOff) / uScale;      // uScale is half the buffer height here
  mat3 R = rotY(uRot.x) * rotX(uRot.y);
  vec3 ro = vec3(0.0, 0.0, 4.6), rd = normalize(vec3(uv, -2.6));
  vec3 bg = mix(vec3(0.05, 0.055, 0.09), vec3(0.09, 0.10, 0.16), clamp(0.5 + (fc.y - 0.5 * uRes.y) / uRes.y, 0.0, 1.0));
  vec3 roL = ro * R, rdL = rd * R;                       // into the torus frame
  float b = dot(roL, rdL), cB = dot(roL, roL) - 2.2 * 2.2, disc = b * b - cB;
  if (disc < 0.0) { gMiss = true; gBg = bg; return; }
  float t = max(0.0, -b - sqrt(disc));
  float hit = -1.0;
  for (int i = 0; i < 72; i++) {
    float d = sdTorus(roL + rdL * t);
    if (d < 0.0008) { hit = t; break; }
    t += d;
    if (t > 9.0) break;
  }
  if (hit < 0.0) { gMiss = true; gBg = bg; return; }
  vec3 p = roL + rdL * hit;
  vec2 e = vec2(0.002, 0.0);
  vec3 n = normalize(vec3(sdTorus(p + e.xyy) - sdTorus(p - e.xyy), sdTorus(p + e.yxy) - sdTorus(p - e.yxy), sdTorus(p + e.yyx) - sdTorus(p - e.yyx)));
  float phi = atan(p.z, p.x), th = atan(p.y, length(p.xz) - 1.0);
  vec2 lz = vec2((phi / TAU) * uL, th + PI);
  float pxw = hit / (2.6 * uScale);
  float fl = 2.4 * pxw / max(abs(dot(n, normalize(-rdL))), 0.25);
  gLz = lz; gFl = fl; gN = n; gRd = rdL; gP = vec2(phi, th);
}
vec3 postDonut(vec3 c){
  mat3 R = rotY(uRot.x) * rotX(uRot.y);
  vec3 n = gN, rdL = gRd;
  float phi = gP.x, th = gP.y, fl = gFl;
  if (uLat > 0.0) {
    float kp = TAU / uL;
    c = put(c, vec3(0.38, 0.82, 1.0), cov(abs(th) - 1.2 * fl, fl) * uLat);                      // the loop around the tube
    c = put(c, vec3(1.0, 0.62, 0.30), cov((PI - abs(phi)) - 1.2 * fl * kp, fl * kp) * uLat);    // the loop around the hole
  }
  vec3 Ld = normalize(vec3(-0.5, 0.8, 0.7)) * R;
  float dif = clamp(dot(n, Ld), 0.0, 1.0);
  vec3 H = normalize(Ld - rdL);
  float spec = pow(clamp(dot(n, H), 0.0, 1.0), 48.0);
  float rim = pow(1.0 - clamp(dot(n, -rdL), 0.0, 1.0), 3.0);
  return c * (0.30 + 0.78 * dif) + vec3(0.9, 0.95, 1.0) * spec * 0.28 + vec3(0.3, 0.4, 0.7) * rim * 0.25;
}

vec3 pick(vec2 fc){
  gMiss = false;
#ifdef STAGE_ONLY
  prepTwist(fc);
  return postTwist(shade(gLz, gFl));
#else
  if (uMode == 0) prepTwist(fc); else if (uMode == 1) prepS(fc); else if (uMode == 2) prepRect(fc); else prepDonut(fc);
  if (gMiss) return gBg;
  vec3 c = shade(gLz, gFl);
  if (uMode == 0) return postTwist(c);
  if (uMode == 1) return postS(c);
  if (uMode == 2) return postRect(c);
  return postDonut(c);
#endif
}

void main(){
  vec3 acc = vec3(0.0);
  gFp = 1.0 / float(uSS);
  float n = float(uSS * uSS);
  for (int i = 0; i < 3; i++) {
    if (i >= uSS) break;
    for (int j = 0; j < 3; j++) {
      if (j >= uSS) break;
      vec2 off = (vec2(float(i), float(j)) + 0.5) / float(uSS) - 0.5;
      acc += pick(gl_FragCoord.xy + off);
    }
  }
  outColor = vec4(clamp(acc / n, 0.0, 1.0), 1.0);
}
`;

// ---- the JS side ---------------------------------------------------------------
export class Gl {
  constructor(canvas, opts = {}) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.keep });
    if (!gl) throw new Error('no webgl2');
    this.gl = gl; this.canvas = canvas; this.ready = false; this.failed = null;
    this.prog = gl.createProgram();
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(this.prog, s); return s; };
    // opts.stage: a program with only the stage view (about a third of the code to compile)
    this.vs = mk(gl.VERTEX_SHADER, VERT); this.fs = mk(gl.FRAGMENT_SHADER, opts.stage ? FRAG.replace('#version 300 es', '#version 300 es\n#define STAGE_ONLY') : FRAG);
    this.par = gl.getExtension('KHR_parallel_shader_compile');
    gl.linkProgram(this.prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
    this.photoSize = [1, 1]; this.photoK = [1, 1];
    this.U = {};
  }
  // true when the program is linked. With the parallel-compile extension
  // the check does not block the main thread.
  poll() {
    if (this.ready) return true;
    if (this.failed) return false;
    const gl = this.gl;
    if (this.par && !gl.getProgramParameter(this.prog, this.par.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(this.prog, gl.LINK_STATUS)) {
      this.failed = (gl.getShaderInfoLog(this.fs) || '') + (gl.getProgramInfoLog(this.prog) || '');
      return false;
    }
    gl.useProgram(this.prog);
    const loc = gl.getAttribLocation(this.prog, 'aPos');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['uRes', 'uMode', 'uT', 'uL', 'uS', 'uScale', 'uCenter', 'uOff', 'uGrid', 'uLat', 'uSS', 'uPhoto', 'uPhotoK', 'uPhotoSize', 'uTex', 'uRot', 'uTime'])
      this.U[n] = gl.getUniformLocation(this.prog, n);
    this.ready = true;
    return true;
  }
  // img: a canvas, image or ImageBitmap no larger than 2048 px
  setPhoto(img) {
    const gl = this.gl, w = img.width, h = img.height;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.photoSize = [w, h];
    // centre-crop to the square the ring is drawn on
    this.photoK = w >= h ? [h / w, 1] : [1, w / h];
  }
  // P: { mode, t, L, s, scale, cx, cy, ox, oy, grid, lat, ss, photo, rot:[a,b] }
  // scale: px per view unit (mode 3: half the buffer height); ox, oy: px offset of the centre
  draw(P) {
    if (!this.poll()) return false;
    const gl = this.gl, U = this.U, c = this.canvas;
    gl.viewport(0, 0, c.width, c.height);
    gl.useProgram(this.prog);
    gl.uniform2f(U.uRes, c.width, c.height);
    gl.uniform1i(U.uMode, P.mode | 0);
    gl.uniform1f(U.uT, P.t); gl.uniform1f(U.uL, P.L); gl.uniform1f(U.uS, P.s || 0);
    gl.uniform1f(U.uScale, P.scale); gl.uniform2f(U.uCenter, P.cx || 0, P.cy || 0); gl.uniform2f(U.uOff, P.ox || 0, P.oy || 0);
    gl.uniform1f(U.uGrid, P.grid || 0); gl.uniform1f(U.uLat, P.lat || 0);
    gl.uniform1i(U.uSS, Math.max(1, Math.min(3, P.ss | 0 || 2)));
    gl.uniform1f(U.uPhoto, P.photo ? 1 : 0);
    gl.uniform2f(U.uPhotoK, this.photoK[0], this.photoK[1]);
    gl.uniform2f(U.uPhotoSize, this.photoSize[0], this.photoSize[1]);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(U.uTex, 0);
    gl.uniform2f(U.uRot, P.rot ? P.rot[0] : 0, P.rot ? P.rot[1] : 0);
    gl.uniform1f(U.uTime, P.time || 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }
  dispose() { try { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch (e) { /* gone */ } }
}
