// ============================================================================
//  physics.js · the model of the Molecular Bond page (no DOM, no GPU)
// ----------------------------------------------------------------------------
//  main.js imports this module. tests.mjs imports it in node. All lengths are
//  in bohr (a0) and all energies in hartree (Ha).
//
//  SECTION MAP  (jump with grep -n "<anchor>" physics.js)
//      elements ............. "export const EL"      Clementi-Raimondi Z_eff
//      orbitals ............. "export const ORBS"    1s .. 3d table
//      atomic orbital ....... "export function evalAtom"   CPU twin of eo() in compute.wgsl
//      overlap .............. "export function pairOverlap" signed S of two atoms
//      H2+ LCAO energy ...... "export function eB1s"
//      pair energy .......... "export function pairEnergy"  binding energy of a pair
//      measured pairs ....... "export const PAIRS"   Morse constants from spectroscopy
//      sampler .............. "export function sampleMO"    |psi|^2 point cloud
//
//  BOND SIGN
//      A pair bonds when the overlap of the two phased orbitals is positive
//      (constructive interference between the nuclei). It antibonds when the
//      overlap is negative. The sign comes from the real geometry, so a 2p
//      lobe that points away from its neighbour is handled correctly.
//
//  ENERGY ZERO
//      pairEnergy is the binding energy: 0 for atoms far apart, negative for
//      a bond. Two H 1s atoms use the LCAO energy of H2+ less the energy of
//      one H atom (-1/2 Ha). Pairs in PAIRS use a Morse curve through their
//      measured Re, De and curvature. Other pairs use a generic Morse
//      estimate.
// ============================================================================

/* Valence effective nuclear charges of Clementi and Raimondi (1963), the 2p
   value for B to Ne and the outermost s value for H to Be. c is the colour
   of the labels and swatches. */
export const EL = [
  { s: 'H', name: 'Hydrogen', z: 1.00, c: '#e0e0e0' },
  { s: 'He', name: 'Helium', z: 1.69, c: '#a8d8ff' },
  { s: 'Li', name: 'Lithium', z: 1.28, c: '#cc80ff' },
  { s: 'Be', name: 'Beryllium', z: 1.91, c: '#c2ff00' },
  { s: 'B', name: 'Boron', z: 2.42, c: '#ffb5b5' },
  { s: 'C', name: 'Carbon', z: 3.14, c: '#808080' },
  { s: 'N', name: 'Nitrogen', z: 3.83, c: '#3050f8' },
  { s: 'O', name: 'Oxygen', z: 4.45, c: '#ff2010' },
  { s: 'F', name: 'Fluorine', z: 5.10, c: '#90e050' },
  { s: 'Ne', name: 'Neon', z: 5.76, c: '#b3e3f5' },
];

/* Orbital table indexed by ot: name, principal quantum number n (sets the
   size and the sampling range) and dg, an empirical draw-density weight. The
   sigma axis of the p and d orbitals is the x axis of the scene. */
export const ORBS = [
  { id: 0, name: '1s', n: 1, dg: 4 }, { id: 1, name: '2s', n: 2, dg: 6 },
  { id: 2, name: '2pσ', n: 2, dg: 5 }, { id: 3, name: '2pπ', n: 2, dg: 5 },
  { id: 4, name: '3s', n: 3, dg: 8 }, { id: 5, name: '3pσ', n: 3, dg: 7 },
  { id: 6, name: '3pπ', n: 3, dg: 7 }, { id: 7, name: '3dσ', n: 3, dg: 8 },
  { id: 8, name: '3dπ', n: 3, dg: 8 }, { id: 9, name: '3dδ', n: 3, dg: 9 },
];

/* Normalised hydrogen orbital amplitude at (x, y, z) for orbital type id,
   at Z = 1. This is the CPU twin of eo() in shaders/compute.wgsl. Keep the
   two identical, so that the sampling and the colour agree. */
export function evalAtom(x, y, z, id) {
  const r = Math.hypot(x, y, z); if (r < 0.001) return 0;
  switch (id) {
    case 0: return 0.5642 * Math.exp(-r);
    case 1: return 0.09973 * (2 - r) * Math.exp(-r * 0.5);
    case 2: return 0.09973 * x * Math.exp(-r * 0.5);
    case 3: return 0.09973 * y * Math.exp(-r * 0.5);
    case 4: return 0.004022 * (27 - 18 * r + 2 * r * r) * Math.exp(-r / 3);
    case 5: return 0.01478 * x * (4 - 2 * r / 3) * Math.exp(-r / 3);
    case 6: return 0.01478 * y * (4 - 2 * r / 3) * Math.exp(-r / 3);
    case 7: return 0.002842 * (2 * x * x - y * y - z * z) * Math.exp(-r / 3);
    case 8: return 0.009847 * x * y * Math.exp(-r / 3);
    case 9: return 0.009847 * y * z * Math.exp(-r / 3);
  }
  return 0;
}
// The same orbital for an effective charge Z: contract space by Z, renormalise.
export function evalAtomZ(x, y, z, id, Z) { return Math.pow(Z, 1.5) * evalAtom(x * Z, y * Z, z * Z, id); }

/* ── proposal density ──────────────────────────────────────────────────────
   The sampler and the overlap integral draw points round an atom from an
   isotropic density q(r) = exp(-r/θ) / (8π θ³): the radius is a sum of three
   exponential draws (a gamma law with shape 3). For 1s, θ = 1/(2Z) and q is
   exactly |φ|². For n >= 2, θ = 0.75 n/Z gives q a longer tail than |φ|², so
   the ratio |ψ|²/q stays finite. */
export function proposalTheta(ot, Z) { const n = ORBS[ot].n; return n === 1 ? 0.5 / Z : 0.75 * n / Z; }
const qDensity = (r, th) => Math.exp(-r / th) / (8 * Math.PI * th * th * th);
function drawRadius(rand, th) { return -(Math.log(rand() + 1e-30) + Math.log(rand() + 1e-30) + Math.log(rand() + 1e-30)) * th; }
function drawDir(rand) { const ct = 1 - 2 * rand(), st = Math.sqrt(Math.max(0, 1 - ct * ct)), ph = rand() * 2 * Math.PI; return [st * Math.cos(ph), ct, st * Math.sin(ph)]; }
// A seeded generator, so the overlap integral gives the same value each call.
function lcg(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s + 0.5) / 4294967296; }; }

/* ── overlap ───────────────────────────────────────────────────────────────
   The overlap integral S = ∫ φA φB dV of two atoms (records with x, y, z,
   ot, el), without their phases. Importance sampling with the mixture of
   the two proposal densities, a fixed seed and OVERLAP_N points. The cache
   key holds the orbitals, the elements and the offset to 0.02 a0. */
const OVERLAP_N = 6000;
const ovCache = new Map();
export function overlapRaw(A, B) {
  const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
  const key = A.ot + ',' + B.ot + ',' + A.el + ',' + B.el + ',' + Math.round(dx * 50) + ',' + Math.round(dy * 50) + ',' + Math.round(dz * 50);
  const hit = ovCache.get(key); if (hit !== undefined) return hit;
  const zA = EL[A.el].z, zB = EL[B.el].z, tA = proposalTheta(A.ot, zA), tB = proposalTheta(B.ot, zB);
  const rand = lcg(12345); let sum = 0;
  for (let i = 0; i < OVERLAP_N; i++) {
    const fromA = i % 2 === 0, th = fromA ? tA : tB, r = drawRadius(rand, th), d = drawDir(rand);
    // point relative to A
    const x = (fromA ? 0 : dx) + r * d[0], y = (fromA ? 0 : dy) + r * d[1], z = (fromA ? 0 : dz) + r * d[2];
    const rA = Math.hypot(x, y, z), rB = Math.hypot(x - dx, y - dy, z - dz);
    const q = 0.5 * (qDensity(rA, tA) + qDensity(rB, tB));
    sum += evalAtomZ(x, y, z, A.ot, zA) * evalAtomZ(x - dx, y - dy, z - dz, B.ot, zB) / q;
  }
  const S = sum / OVERLAP_N;
  if (ovCache.size > 20000) ovCache.clear();
  ovCache.set(key, S);
  return S;
}
// The signed overlap of the phased orbitals: ph_A ph_B S.
export function pairOverlap(A, B) { return A.ph * B.ph * overlapRaw(A, B); }
/* Bond character of a pair: +1 bonding, -1 antibonding, 0 nonbonding. An
   overlap under S_NONBOND in size (for example σ against π) is nonbonding. */
export const S_NONBOND = 0.02;
export function bondSign(A, B) { const S = pairOverlap(A, B); return Math.abs(S) < S_NONBOND ? 0 : Math.sign(S); }

/* ── H2+ LCAO ──────────────────────────────────────────────────────────────
   Analytic 1s overlap, and the LCAO energy of H2+ (one electron, two
   protons, φA ± φB). s = +1 bonding (E+), s = -1 antibonding (E-):
     E± = (H_AA ± H_AB) / (1 ± S)
     H_AA = -1/2 + 1/R - J,   H_AB = S (-1/2 + 1/R) - K
     J = <φA|1/r_B|φA> = (1/R)(1 - (1 + R) e^{-2R})
     K = <φA|1/r_A|φB> = (1 + R) e^{-R}
   This is the LCAO approximation, not the exact H2+ energy. Its minimum is
   at R = 2.49 a0 with De = 0.065 Ha; the exact values are 2.00 a0 and
   0.103 Ha. */
export function overlapS(R) { return Math.exp(-R) * (1 + R + R * R / 3); }
export function integralJ(R) { return (1 / R) * (1 - (1 + R) * Math.exp(-2 * R)); }
export function integralK(R) { return (1 + R) * Math.exp(-R); }
export function eB1s(R, s = 1) {
  if (R < 0.15) return 100;
  const S = overlapS(R), J = integralJ(R), K = integralK(R);
  const hAA = -0.5 + 1 / R - J, hAB = S * (-0.5 + 1 / R) - K;
  return (hAA + s * hAB) / (1 + s * S);
}

/* ── measured pairs ────────────────────────────────────────────────────────
   Morse constants of real diatomic molecules: Re and De from spectroscopic
   data (Huber and Herzberg, NIST Chemistry WebBook), De = D0 + zero-point
   energy, and a = sqrt(k / 2De) with k = μ ωe². Rounded. The key is the two
   element symbols in alphabetical order. */
export const PAIRS = {
  'F-H': { Re: 1.733, De: 0.2249, a: 1.174, name: 'HF' },
  'N-N': { Re: 2.074, De: 0.3640, a: 1.423, name: 'N₂' },
  'C-O': { Re: 2.132, De: 0.4125, a: 1.217, name: 'CO' },
  'H-Li': { Re: 3.014, De: 0.0924, a: 0.597, name: 'LiH' },
};
const pairKey = (elA, elB) => [EL[elA].s, EL[elB].s].sort().join('-');
/* Morse constants for a pair of atoms: the measured ones from PAIRS, else a
   generic estimate from Z_eff and n (tuned so that bonds form on Release 3D;
   it is not a fit to data). */
export function morseFor(A, B) {
  const m = PAIRS[pairKey(A.el, B.el)];
  if (m) return { Re: m.Re, De: m.De, a: m.a, measured: true, name: m.name };
  const zAvg = (EL[A.el].z + EL[B.el].z) / 2, nA = ORBS[A.ot].n, nB = ORBS[B.ot].n, nE = Math.max(nA, nB);
  return { Re: 0.9 + 0.85 * (nA + nB) / Math.sqrt(zAvg), De: 0.11 * Math.pow(zAvg, 1.2) / Math.pow(nE, 0.4), a: 1.0, measured: false };
}
// True when the pair uses the H2+ LCAO curve (two hydrogen 1s atoms).
export function isH1sPair(A, B) { return A.ot === 0 && B.ot === 0 && A.el === 0 && B.el === 0; }

/* ── pair energy ───────────────────────────────────────────────────────────
   Binding energy of atoms A and B at distance R, for a bond sign s from
   bondSign(). Bonding: the H2+ LCAO curve or a Morse well. Antibonding: the
   H2+ E- curve or a repulsive exponential. Nonbonding: a weak repulsive
   wall (a quarter of the antibonding curve), so no bond forms. */
export function pairEnergy(R, A, B, s = bondSign(A, B)) {
  if (R < 0.2) R = 0.2;
  if (isH1sPair(A, B)) {
    const anti = eB1s(R, -1) + 0.5;
    return s > 0 ? eB1s(R, 1) + 0.5 : s < 0 ? anti : 0.25 * anti;
  }
  const { Re, De, a } = morseFor(A, B), t = Math.exp(-a * (R - Re));
  if (s > 0) return De * (t - 1) * (t - 1) - De;
  return (s < 0 ? 1 : 0.25) * De * t;
}
// Force along the bond: -dE/dR, with the bond sign held at its present value.
export function pairForce(R, A, B) {
  const s = bondSign(A, B);
  return -(pairEnergy(R + 0.005, A, B, s) - pairEnergy(R - 0.005, A, B, s)) / 0.01;
}

/* ── sampler ───────────────────────────────────────────────────────────────
   Rejection-sample |ψ|² (ψ = Σ ph·φ) into count points. A candidate comes
   from the proposal density of a random atom, so the full proposal is the
   mixture q = (1/nA) Σ q_a. It is kept with probability |ψ|² / (M q). M is
   1.25 times the largest ratio in a pilot run of PILOT candidates; a later
   larger ratio raises M (a small bias for the points before it). Returns
   positions (xyzw, scaled by scale/nMax; the first nA points are the nuclei,
   w = 6) and the count. rand: an optional random source (tests seed it). */
const PILOT = 4000;
export function sampleMO(AD, count, scale = 1, rand = Math.random) {
  const nA = AD.length; let nMax = 1;
  for (const A of AD) nMax = Math.max(nMax, ORBS[A.ot].n);
  const sc = scale / nMax, total = count + nA, pos = new Float32Array(total * 4);
  for (let a = 0; a < nA; a++) { const k = a * 4; pos[k] = AD[a].x * sc; pos[k + 1] = AD[a].y * sc; pos[k + 2] = AD[a].z * sc; pos[k + 3] = 6; }
  const Z = AD.map(A => EL[A.el].z), TH = AD.map((A, i) => proposalTheta(A.ot, Z[i]));
  const cand = () => {
    const ai = Math.floor(rand() * nA), A = AD[ai], r = drawRadius(rand, TH[ai]), d = drawDir(rand);
    const x = A.x + r * d[0], y = A.y + r * d[1], z = A.z + r * d[2];
    let psi = 0, q = 0;
    for (let j = 0; j < nA; j++) {
      const B = AD[j], ex = x - B.x, ey = y - B.y, ez = z - B.z;
      psi += B.ph * evalAtomZ(ex, ey, ez, B.ot, Z[j]);
      q += qDensity(Math.hypot(ex, ey, ez), TH[j]);
    }
    return [x, y, z, psi * psi / (q / nA)];
  };
  let M = 1e-30;
  for (let i = 0; i < PILOT; i++) M = Math.max(M, cand()[3]);
  M *= 1.25;
  let filled = nA, att = 0;
  const mx = count * (nMax >= 3 ? 120 : 60);
  while (filled < total && att < mx) {
    att++;
    const c = cand(); if (c[3] > M) M = c[3];
    if (rand() * M < c[3]) { const k = filled * 4; pos[k] = c[0] * sc; pos[k + 1] = c[1] * sc; pos[k + 2] = c[2] * sc; pos[k + 3] = 1; filled++; }
  }
  return { positions: pos, count: filled, attempts: att, M };
}

/* ── presets ───────────────────────────────────────────────────────────────
   Named molecule setups: atoms (element, orbital, phase), spread (the bond
   length in a0 for a line, the edge for a grid), layout, starting gain and
   the text of the info panel. Atoms sit along +x in list order. A 2pσ lobe
   that points at a neighbour on its left is negative, so the right atom of
   a pσ pair, and the H after the outer (negative) 2s lobe of Li, take
   phase -1. Then every bond preset has a positive overlap (tests.mjs). */
export const PRESETS = {
  h2: { atoms: [{ el: 0, ot: 0, ph: 1 }, { el: 0, ot: 0, ph: 1 }], spread: 2.0, mode: 'line', gain: 4,
    desc: 'H₂⁺ LCAO. One electron in φA + φB, the σ(1s) bond between two protons. R = 2.00 a₀ is the exact bond length; this LCAO curve has its minimum at 2.49 a₀.' },
  hf: { atoms: [{ el: 0, ot: 0, ph: 1 }, { el: 8, ot: 2, ph: -1 }], spread: 1.733, mode: 'line', gain: 14,
    desc: "H–F polar bond. H 1s and the F 2pσ lobe that points at H. Fluorine's Z_eff = 5.10 pulls the density toward F. R is the measured 1.73 a₀." },
  n2: { atoms: [{ el: 6, ot: 2, ph: 1 }, { el: 6, ot: 2, ph: -1 }], spread: 2.074, mode: 'line', gain: 17,
    desc: 'N₂ σ bond. Two nitrogen 2pσ lobes that point at each other, Z_eff = 3.83. R is the measured 2.07 a₀.' },
  co: { atoms: [{ el: 5, ot: 2, ph: 1 }, { el: 7, ot: 2, ph: -1 }], spread: 2.132, mode: 'line', gain: 15,
    desc: 'C–O σ bond. Asymmetric: the density shifts toward oxygen. R is the measured 2.13 a₀.' },
  lih: { atoms: [{ el: 2, ot: 1, ph: 1 }, { el: 0, ot: 0, ph: -1 }], spread: 3.014, mode: 'line', gain: 11,
    desc: 'Li–H polar bond. Lithium 2s with hydrogen 1s, a large Z_eff difference. The outer lobe of 2s is negative, so H takes phase −. R is the measured 3.01 a₀.' },
  anti: { atoms: [{ el: 0, ot: 0, ph: 1 }, { el: 0, ot: 0, ph: -1 }], spread: 2.0, mode: 'line', gain: 5,
    desc: 'Antibonding σ*(1s). Destructive interference: a node between the nuclei, repulsive at all distances.' },
  chain: { atoms: [{ el: 0, ot: 0, ph: 1 }, { el: 0, ot: 0, ph: 1 }, { el: 0, ot: 0, ph: 1 }, { el: 0, ot: 0, ph: 1 }], spread: 2.0, mode: 'line', gain: 6,
    desc: 'H₄ chain. Four H 1s in phase: the lowest delocalised orbital over the chain, the start of a band. The energy is a sum of pair terms.' },
  cluster: { atoms: [{ el: 0, ot: 0, ph: 1 }, { el: 0, ot: 0, ph: 1 }, { el: 0, ot: 0, ph: 1 }, { el: 0, ot: 0, ph: 1 }], spread: 2.0, mode: 'grid', gain: 6,
    desc: 'H₄ square. Four H 1s in phase on a square. Release in 3D to let the pair forces find a shape.' },
};
// Place atoms (records with x, y, z) the way relayout() in main.js does.
export function layoutAtoms(atoms, mode, spread) {
  const n = atoms.length;
  if (mode === 'grid') {
    let d = [n, 1, 1]; if (n > 2) d = [2, 2, 1]; if (n > 4) d = [2, 2, 2]; if (n > 8) d = [3, 2, 2]; if (n > 12) d = [3, 3, 2];
    let idx = 0;
    for (let iz = 0; iz < d[2] && idx < n; iz++) for (let iy = 0; iy < d[1] && idx < n; iy++) for (let ix = 0; ix < d[0] && idx < n; ix++) {
      atoms[idx].x = (ix - (d[0] - 1) / 2) * spread; atoms[idx].y = (iy - (d[1] - 1) / 2) * spread; atoms[idx].z = (iz - (d[2] - 1) / 2) * spread; idx++;
    }
  } else { const w = (n - 1) * spread; atoms.forEach((a, i) => { a.x = -w / 2 + i * spread; a.y = 0; a.z = 0; }); }
  return atoms;
}
