// ============================================================================
//  Mosaic4D  ·  hrope.js — frame codes for global attention (no DOM)
// ----------------------------------------------------------------------------
//  Sec. 3.3 and supplement A.2. Each attention head has 64 rotary pairs; a
//  band B of 16 pairs carries a frame code. For a query of frame m and a key
//  of frame n with the same content in the band, the band adds
//      beta_mn = sum_k cos(phi_n,k - phi_m,k)
//  to their attention logit (Eq. S3 with q_k = k_k of unit length).
//    none      3D-RoPE only: every frame has phase 0, beta = 16 everywhere
//    T-RoPE    phi_t,k = omega_k * t (Helix4D): beta depends on |m - n|
//    H-RoPE    phi_t,k = (pi/2)(1 - h_t,k), h_t a row of the 16 x 16
//              Sylvester-Hadamard matrix: beta = 16 on the diagonal, 0 off it
//    H-RoPE+   more than 16 images: 8 bases of 16 codes each (128 codes),
//              basis b adds the phase pattern BASES[b] in quarter turns
//  BASES is our own search result: patterns i^(x^T S x) over Z4 for
//  symmetric binary 4 x 4 S, chosen so that every two bases overlap by
//  exactly 4 of 16. The paper gives the property, not its patterns; tests.mjs
//  check 3 proves the overlaps.
//
//  grep -n: "export function hadamard"  "export const BASES"
//           "export function codes"  "export function beta"
// ============================================================================

export const N = 16;

export function hadamard(n = N) {
  const H = [];
  for (let r = 0; r < n; r++) {
    const row = [];
    for (let c = 0; c < n; c++) { let b = r & c, p = 0; while (b) { p ^= b & 1; b >>= 1; } row.push(p ? -1 : 1); }
    H.push(row);
  }
  return H;
}
export const H16 = hadamard();

// quarter-turn phase patterns, one per basis; basis 0 is plain Hadamard
export const BASES = [
  '0000000000000000', '0000002202020220', '0000020202200022', '0101032101230303',
  '0112031003102330', '0112013001122312', '0112011203322110', '0011023100332031',
].map(s => [...s].map(Number));

// phase of code (basis b, row r) on band pair k, in quarter turns (0..3)
export const quarter = (b, r, k) => (BASES[b][k] + (H16[r][k] < 0 ? 2 : 0)) & 3;

// |<code1, code2>| over the 16 band pairs, complex
export function overlap(b1, r1, b2, r2) {
  let re = 0, im = 0;
  for (let k = 0; k < N; k++) { const q = (quarter(b2, r2, k) - quarter(b1, r1, k)) & 3; re += [1, 0, -1, 0][q]; im += [0, 1, 0, -1][q]; }
  return Math.hypot(re, im);
}

export const KINDS = ['none', 'T-RoPE', 'H-RoPE'];
// T-RoPE frequencies are ours: low enough that 20 frames stay inside half a
// turn, so the bias falls steadily with |m - n|. Helix4D's own values may differ.
const OMEGA = [...Array(N)].map((_, k) => 0.16 * Math.pow(100, -k / N));

// phases phi[t][k] in radians for T images. H-RoPE draws distinct codes in
// random order (rand: () => [0,1)); up to 16 from basis 0, beyond that from
// all 128 codes, as the paper does for its 20-image samples.
export function codes(kind, T, rand = Math.random) {
  if (kind === 'none') return [...Array(T)].map(() => new Array(N).fill(0));
  if (kind === 'T-RoPE') return [...Array(T)].map((_, t) => OMEGA.map(w => w * t));
  const pool = [];
  const nb = T <= N ? 1 : BASES.length;
  for (let b = 0; b < nb; b++) for (let r = 0; r < N; r++) pool.push([b, r]);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, T).map(([b, r]) => [...Array(N)].map((_, k) => quarter(b, r, k) * Math.PI / 2));
}

export function beta(phi) {
  const T = phi.length, B = [];
  for (let m = 0; m < T; m++) {
    const row = [];
    for (let n = 0; n < T; n++) { let s = 0; for (let k = 0; k < N; k++) s += Math.cos(phi[n][k] - phi[m][k]); row.push(s); }
    B.push(row);
  }
  return B;
}
