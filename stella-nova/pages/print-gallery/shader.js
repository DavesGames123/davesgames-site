// ============================================================================
//  ESCHER'S PRINT GALLERY  ·  shader.js  (WebGL2, GLSL ES 3.00)
// ----------------------------------------------------------------------------
//  One fragment shader, four views, chosen by the uniform uMode:
//    0  the twisted picture (what Escher drew): v -> z = exp(alpha log v + s L)
//    1  the log plane of the twisted picture, with the lattice
//    2  the torus as the identified rectangle [0, L] x [0, 2 pi]
//    3  the torus as a donut (a picture of the topology, not an isometry)
//  Every view colours a point of the log plane u = log z with shade(u, fl):
//  the Droste picture D(z) is one real photograph (img/gallery.jpg, credits in
//  CREDITS.md) that holds 1/q-scale copies of itself, q = r^(1/4) = 4, so
//  D(r z) = D(z). Every ring kind samples that one texture. A photo from the
//  visitor replaces it, and it stays in the browser.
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
//                      uniforms, gallery texture load, photo upload, draw(params)
//
//  GREP MAP
//    grep -n 'vec3 shade'   log plane -> colour, with the texture and the grid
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
uniform float uPhoto;     // 1 when the visitor's photo replaces the gallery picture
uniform vec2  uPhotoK;    // uv scale (1, 1 for the gallery picture; crops a photo to a square)
uniform vec2  uPhotoSize; // texture size in px, for the mip level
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

// ---- the picture: one grey texture, sampled for every ring kind (see CREDITS.md).
// It holds the whole picture and, in its hole, 1/q-scale copies of itself, so
// the ring coordinate p maps to uv = (p.x/2 + 0.5, 0.5 - p.y/2).

// colour of the point with log z = lz, one pixel being fl wide in that plane
vec3 shade(vec2 lz, float fl){
  float cs = max(abs(cos(lz.y)), abs(sin(lz.y)));
  float lnq = uL * 0.25;
  float kf = floor((lz.x + log(cs)) / lnq);
  float rad = exp(lz.x - (kf + 1.0) * lnq);
  vec2 p = rad * vec2(cos(lz.y), sin(lz.y));
  float wp = rad * fl;            // a whole pixel, in ring units
  float w = wp * gFp;             // one sub-sample
  float h0 = exp(-lnq);
  float cc = max(abs(p.x), abs(p.y));
  vec2 uv = p * 0.5 * uPhotoK + 0.5;
  float lod = max(0.0, log2(max(wp * 0.5 * max(uPhotoSize.x, uPhotoSize.y), 1.0)));
  vec3 c = textureLod(uTex, vec2(uv.x, 1.0 - uv.y), lod).rgb;
  c = put(c, vec3(0.05, 0.045, 0.06), cov(min(1.0 - cc, cc - h0) - 0.007, w));       // the edge of the copy
  if (uGrid > 0.0) {
    vec2 gq = abs(fract(p * 8.0 + 0.5) - 0.5) / 8.0;
    float fade = 1.0 - smoothstep(0.012, 0.05, wp);
    c = put(c, vec3(0.45, 0.85, 1.0), cov(gq.x - 0.5 * w, w * 1.3) * uGrid * fade * 0.85);
    c = put(c, vec3(1.0, 0.86, 0.45), cov(gq.y - 0.5 * w, w * 1.3) * uGrid * fade * 0.85);
    float bnd = cov(min(abs(1.0 - cc), abs(cc - h0)) - 0.5 * w, w * 2.2);
    c = put(c, vec3(1.0, 0.35, 0.55), bnd * uGrid * (1.0 - smoothstep(0.03, 0.2, wp)));
  }
  return mix(c, vec3(0.42), smoothstep(0.06, 0.35, wp));   // a pixel that covers a whole ring: the mean grey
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

import { loadTexture } from './engine.js';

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
    // unit 0: the gallery picture (flat grey until img/gallery.jpg has loaded); the visitor's photo has its own texture
    this.tex = gl.createTexture(); this.photoTex = null; this.hasPhoto = false;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([107, 107, 107, 255]));
    this.gallerySize = [1, 1]; this.photoSize = [1, 1]; this.photoK = [1, 1]; this.galleryLoaded = false;
    if (opts.gallery !== false) loadTexture().then(r => { if (r && !this.disposed) this.setGallery(r.canvas); });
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
  // mipmapped, trilinear, clamped: the same settings for the gallery and a photo
  upload(tex, img) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  // the gallery picture: a decoded canvas or image (engine.js loadTexture). Asks the page to redraw.
  setGallery(img) {
    try { this.upload(this.tex, img); } catch (e) { return; }      // keep the flat grey if the upload fails
    this.gallerySize = [img.width, img.height]; this.galleryLoaded = true;
    if (typeof document !== 'undefined') document.dispatchEvent(new Event('visibilitychange'));   // main.js and saver.js redraw on it
  }
  // img: a canvas, image or ImageBitmap no larger than 2048 px (the visitor's photo)
  setPhoto(img) {
    const gl = this.gl, w = img.width, h = img.height;
    if (!this.photoTex) this.photoTex = gl.createTexture();
    this.upload(this.photoTex, img);
    this.hasPhoto = true;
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
    const usePhoto = !!P.photo && this.hasPhoto, K = usePhoto ? this.photoK : [1, 1], sz = usePhoto ? this.photoSize : this.gallerySize;
    gl.uniform1f(U.uPhoto, usePhoto ? 1 : 0);
    gl.uniform2f(U.uPhotoK, K[0], K[1]);
    gl.uniform2f(U.uPhotoSize, sz[0], sz[1]);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, usePhoto ? this.photoTex : this.tex); gl.uniform1i(U.uTex, 0);
    gl.uniform2f(U.uRot, P.rot ? P.rot[0] : 0, P.rot ? P.rot[1] : 0);
    gl.uniform1f(U.uTime, P.time || 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }
  dispose() { this.disposed = true; try { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch (e) { /* gone */ } }
}
