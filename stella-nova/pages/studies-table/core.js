// ============================================================================
//  SHADER STUDIES  ·  core.js: DOM-free pieces shared by page.js (the browser)
//  and render.mjs (the Deno render harness), so both fill the uniform alike.
//  Hand written, not generated.
// ----------------------------------------------------------------------------
//  UNIFORM LAYOUT (96 bytes, matches struct XU in shaders/prelude.wgsl)
//    0..1 size (render target px) · 2 time · 3 pixelScale
//    4..7 ink · 8..11 tone · 12..15 cream   (standard table fields, unused by
//                                            the ported studies)
//    16 exposure · 17 studio · 18 frame · 19 q (quality 0..1)
//    20..23 k (the four knobs, 0..1 as the sliders give them)
// ============================================================================
export const UNIFORM_BYTES = 96;

// tile and inspector quality; the cells scale loops and octaves with u.q
export const Q_TILE = 0.4;
export const Q_FULL = 1;
export const INSPECT_DPR = 1.5;          // inspector pixel ratio cap
export const RR_W = 20, RR_H = 4;       // room_radiosity patch texture (5 surfaces x 4 patches wide, 4 high)
export const RR_ITERS = 12;              // gather iterations until the room has settled
export const RR_PER_FRAME = 2;           // at most this many gather passes in one frame
export const MAX_IN_FLIGHT = 2;          // submitted frames not yet finished on the GPU
export const DRAW_BUDGET = 4;            // cost units of tile draws per frame (cost 1 = cheap cell)

// CSS-pixel scale of a grid tile's render target, by cell cost (1 cheap .. 4 heavy)
export const tileScale = cost => (cost >= 3 ? 0.35 : cost === 2 ? 0.42 : 0.5);

export const lowSize = (cssW, cssH, scale) => [Math.max(8, Math.round(cssW * scale)), Math.max(8, Math.round(cssH * scale))];

const INK = [0.047, 0.059, 0.086, 1], TONE = [0.357, 0.486, 1, 1], CREAM = [1, 0.945, 0.863, 1];

export function fillUniform(d, o) {
  d.fill(0);
  d[0] = o.w; d[1] = o.h; d[2] = o.time || 0; d[3] = o.pixelScale || 1;
  d.set(INK, 4); d.set(TONE, 8); d.set(CREAM, 12);
  d[16] = o.exposure ?? 1; d[17] = o.studio ?? 1; d[18] = o.frame || 0; d[19] = o.q ?? 1;
  d.set(o.k || [0.5, 0.5, 0.5, 0.5], 20);
  return d;
}

// Upscale pass: the low resolution render target to the surface cache (full size).
export const BLIT_WGSL = `
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs_blit(@builtin(vertex_index) i: u32) -> VO {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: VO;
  o.pos = vec4f(p[i], 0.0, 1.0);
  o.uv = vec2f(0.5 * p[i].x + 0.5, 0.5 - 0.5 * p[i].y);
  return o;
}
@group(0) @binding(0) var lowTex: texture_2d<f32>;
@group(0) @binding(1) var lowSamp: sampler;
@fragment fn fs_blit(v: VO) -> @location(0) vec4f { return textureSample(lowTex, lowSamp, v.uv); }
`;
