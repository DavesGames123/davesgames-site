// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  engine/blit.wgsl - pass 2, accumulation to canvas
// ----------------------------------------------------------------------------
//  Reads the linear rgba16float accumulation target, applies the v1 tone
//  curve and gamma (the canvas is not sRGB), and a one-step triangular dither
//  so smooth light falloff shows no bands.
//  A moving frame fills only the top-left (sx, sy) part of the target
//  (engine/render.js, engine/govern.js): fs scales that part up with a
//  linear filter, and keeps the taps inside it.
//
//  grep -n targets: fn fs  dither
// ============================================================================
@group(0) @binding(0) var acc: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> B: vec4f;                       // sx, sy, canvas w, h

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}

@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy / B.zw * B.xy;
  let hi = (B.xy * B.zw - vec2f(0.5)) / B.zw;
  var col = textureSampleLevel(acc, smp, min(uv, hi), 0.0).rgb;
  col = col / (1.0 + col * 0.35);
  col = pow(max(col, vec3f(0.0)), vec3f(1.0 / 2.2));
  // dither: two hashes of the pixel, a triangular step of 1 / 255
  let n1 = fract(sin(dot(fc.xy, vec2f(12.9898, 78.233))) * 43758.5453);
  let n2 = fract(sin(dot(fc.xy + vec2f(0.37, 0.71), vec2f(12.9898, 78.233))) * 43758.5453);
  col += vec3f((n1 + n2 - 1.0) / 255.0);
  return vec4f(col, 1.0);
}
