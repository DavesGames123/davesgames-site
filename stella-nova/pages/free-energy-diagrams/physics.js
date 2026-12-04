// ============================================================================
//  FREE ENERGY DIAGRAMS  ·  physics.js   (pure numbers, no DOM)
// ----------------------------------------------------------------------------
//  Every number on the page comes from here and is checked in tests.mjs.
//  Units: energies in kJ/mol, temperature in K, rate constants in 1/s,
//  entropy in J/(mol K). Constants are SI: R = 8.314 J/(mol K); k_B and h
//  are the exact SI values.
//
//  GREP MAP
//    grep -n 'EQUILIBRIUM'   K, dG, Q, mixtures
//    grep -n 'RATE'          Eyring, Arrhenius, half-life, Boltzmann
//    grep -n 'HAMMOND'       transition state position
//    grep -n 'CONTROL'       two products, kinetic and thermodynamic control
//    grep -n 'SPAN'          energetic span of a catalytic cycle
//    grep -n 'FORMAT'        numbers and times as text and TeX
// ============================================================================
export const R = 8.314;            // J/(mol K)
export const KB = 1.380649e-23;    // J/K, exact
export const H = 6.62607015e-34;   // J s, exact
export const T0 = 298.15;          // K
export const YEAR = 365.25 * 86400; // s, Julian year
export const RT = T => R * T / 1000; // kJ/mol

// ---- EQUILIBRIUM -----------------------------------------------------------
// K = exp(-dG0 / RT)          (dG0 in kJ/mol)
export const kFromDG = (dG0, T = T0) => Math.exp(-dG0 / RT(T));
// dG0 = -RT ln K              (kJ/mol)
export const dGFromK = (K, T = T0) => -RT(T) * Math.log(K);
// dG = dG0 + RT ln Q          (kJ/mol)
export const reactionDG = (dG0, Q, T = T0) => dG0 + RT(T) * Math.log(Q);
// fraction of the mixture that is product at equilibrium, K / (1 + K)
export const productFraction = (dG0, T = T0) => { const x = -dG0 / RT(T); return x > 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x)); };
// Free energy of a mixture of R and P (ideal, per mole of material), x = fraction P, relative to pure R:
//   G(x) = x dG0 + RT [x ln x + (1 - x) ln (1 - x)]
export const mixtureG = (dG0, x, T = T0) => {
  const xl = x <= 0 ? 0 : x * Math.log(x), yl = x >= 1 ? 0 : (1 - x) * Math.log(1 - x);
  return x * dG0 + RT(T) * (xl + yl);
};
// slope of mixtureG: dG0 + RT ln (x / (1 - x)) = reactionDG with Q = x / (1 - x)
export const mixtureSlope = (dG0, x, T = T0) => reactionDG(dG0, x / (1 - x), T);
export const xFromQ = Q => Q / (1 + Q);

// ---- RATE ------------------------------------------------------------------
export const eyringPrefactor = T => KB * T / H;            // 1/s
// Boltzmann factor exp(-E / RT): the fraction of molecules whose energy in one
// degree of freedom is at least E (the exponential tail of the distribution)
export const boltzmannFraction = (E, T = T0) => Math.exp(-E / RT(T));
// Eyring: k = kappa (k_B T / h) exp(-dGact / RT)
export const eyringK = (dGact, T = T0, kappa = 1) => kappa * eyringPrefactor(T) * boltzmannFraction(dGact, T);
export const halfLife = k => Math.LN2 / k;                 // first order, seconds
// Arrhenius form of the Eyring rate (unimolecular, k = A exp(-Ea/RT)):
//   Ea = dHact + RT   and   A = e (k_B T / h) exp(dSact / R)
export const arrheniusEa = (dHact, T = T0) => dHact + RT(T);             // kJ/mol
export const arrheniusA = (dSact, T = T0) => Math.E * eyringPrefactor(T) * Math.exp(dSact / R);
export const arrheniusK = (A, Ea, T = T0) => A * Math.exp(-Ea / RT(T));
// dG = dH - T dS   (dH kJ/mol, dS J/(mol K)) -> kJ/mol
export const deltaGfromHS = (dH, dS, T = T0) => dH - T * dS / 1000;
// the temperature where dG = 0 for dH and dS of the same sign (K)
export const crossoverT = (dH, dS) => (dH * 1000) / dS;
// relaxation time of R <-> P: 1 / (kf + kr), with dGact the forward barrier
export const relaxationTime = (dG0, dGact, T = T0) => 1 / (eyringK(dGact, T) + eyringK(dGact - dG0, T));
// how much a lowered barrier speeds a rate up: exp(lowering / RT)
export const speedup = (lowering, T = T0) => Math.exp(lowering / RT(T));

// ---- profile: smooth curve through stationary points -----------------------
// points: [{x, G}] with x increasing. Between neighbours G follows a smoothstep,
// so every listed point is a flat spot (a minimum or a maximum) and the curve
// passes through it exactly.
export function profile(points, x) {
  const n = points.length;
  if (x <= points[0].x) return points[0].G;
  if (x >= points[n - 1].x) return points[n - 1].G;
  let i = 0; while (i < n - 2 && x > points[i + 1].x) i++;
  const a = points[i], b = points[i + 1], t = (x - a.x) / (b.x - a.x);
  return a.G + (b.G - a.G) * t * t * (3 - 2 * t);
}
export function profileSlope(points, x, e = 1e-4) { return (profile(points, x + e) - profile(points, x - e)) / (2 * e); }

// ---- HAMMOND ---------------------------------------------------------------
// Direction the transition state moves when the reaction gets more exothermic:
// +1 toward the product side (more endergonic), -1 toward the reactant side
// (more exergonic), 0 when dG0 = 0 (the symmetric case, x = 1/2).
export const hammondShift = dG0 => (dG0 > 0 ? 1 : dG0 < 0 ? -1 : 0);
// Crossing-parabola model: reactant G = lam x^2, product G = dG + lam (1 - x)^2,
// lam = 4 dGint, where dGint is the barrier when dG = 0.
export const crossingBarrier = (dG, dGint) => (4 * dGint + dG) ** 2 / (16 * dGint);
export const crossingTS = (dG, dGint) => 0.5 + dG / (8 * dGint);
export const crossingG = (dG, dGint, x) => { const lam = 4 * dGint; return Math.min(lam * x * x, dG + lam * (1 - x) * (1 - x)); };

// ---- CONTROL: A -> P1 or P2 (both reversible), P1 forms faster, P2 is more stable
// p = { dGa1, dGa2 (barriers from the intermediate I), G1, G2 (product levels vs I) }
export const productRatioKinetic = (dGa1, dGa2, T = T0) => eyringK(dGa1, T) / eyringK(dGa2, T);   // P1 / P2 while nothing goes back
export const productRatioThermo = (G1, G2, T = T0) => Math.exp(-(G1 - G2) / RT(T));              // P1 / P2 at equilibrium
export function twoProductRates(p, T) {
  return { kf1: eyringK(p.dGa1, T), kr1: eyringK(p.dGa1 - p.G1, T), kf2: eyringK(p.dGa2, T), kr2: eyringK(p.dGa2 - p.G2, T) };
}
const mmul = (A, B) => A.map((r, i) => B[0].map((_, j) => r.reduce((s, _v, k) => s + A[i][k] * B[k][j], 0)));
// matrix exponential by scaling and squaring (Taylor series inside)
export function expm(A) {
  const n = A.length; let nrm = 0; for (const r of A) nrm = Math.max(nrm, r.reduce((s, v) => s + Math.abs(v), 0));
  let s = 0; while (nrm > 0.25) { nrm /= 2; s++; }
  const B = A.map(r => r.map(v => v / 2 ** s));
  let E = A.map((r, i) => r.map((_, j) => (i === j ? 1 : 0))), term = E;
  for (let k = 1; k <= 14; k++) { term = mmul(term, B).map(r => r.map(v => v / k)); E = E.map((r, i) => r.map((v, j) => v + term[i][j])); }
  for (let i = 0; i < s; i++) E = mmul(E, E);
  return E;
}
// populations {I, P1, P2} after t seconds, starting with all I.
// Closed form: the rate matrix has the eigenvalue 0 (equilibrium) and two
// negative ones, the roots of  lam^2 + S lam + m = 0 with S = kf1+kf2+kr1+kr2
// and m = kr1 kf2 + kr2 kf1 + kr1 kr2. A matrix exponential by squaring loses
// all digits when the rates differ by 20 orders of magnitude, this does not.
export function twoProductState(p, T, t) {
  const { kf1, kr1, kf2, kr2 } = twoProductRates(p, T);
  const S = kf1 + kf2 + kr1 + kr2, m = kr1 * kf2 + kr2 * kf1 + kr1 * kr2, D = Math.sqrt(Math.max(0, S * S - 4 * m));
  const l2 = -(S + D) / 2, l3 = m > 0 ? -2 * m / (S + D) : 0;      // l2 fast, l3 slow, both <= 0
  const z = kr1 * kr2 + kr1 * kf2 + kr2 * kf1;                     // = m
  const pi = [kr1 * kr2 / z, kf1 * kr2 / z, kf2 * kr1 / z];        // equilibrium populations
  const vec = l => [1, kf1 / (kr1 + l), kf2 / (kr2 + l)];
  const va = vec(l2), vb = vec(l3);
  // p(0) = (1,0,0) = pi + c2 va + c3 vb, rows 2 and 3
  const det = va[1] * vb[2] - vb[1] * va[2];
  const r1 = -pi[1], r2 = -pi[2];
  const c2 = (r1 * vb[2] - vb[1] * r2) / det, c3 = (va[1] * r2 - r1 * va[2]) / det;
  const e2 = Math.exp(l2 * t), e3 = Math.exp(l3 * t);
  const out = [0, 1, 2].map(i => Math.max(0, pi[i] + c2 * e2 * va[i] + c3 * e3 * vb[i]));
  const tot = out[0] + out[1] + out[2];
  return { I: out[0] / tot, P1: out[1] / tot, P2: out[2] / tot };
}
// P1 / P2 at time t
export const productRatioAt = (p, T, t) => { const s = twoProductState(p, T, t); return s.P1 / s.P2; };
// the textbook-style summary of the two limits: 'kinetic' | 'thermodynamic' | 'between'
export function controlRegime(p, T, t) {
  const s = twoProductState(p, T, t), r = s.P1 / s.P2;
  const rk = productRatioKinetic(p.dGa1, p.dGa2, T), rt = productRatioThermo(p.G1, p.G2, T);
  if (s.I > 0.05) return 'early';
  const near = (a, b) => Math.abs(Math.log(a / b)) < 0.05;
  if (near(r, rt)) return 'thermodynamic';
  if (near(r, rk)) return 'kinetic';
  return 'between';
}

// ---- SPAN: energetic span of a catalytic cycle (Kozuch and Shaik, 2011) -----
// I = [I1..IN] intermediates, Ts = [T1..TN] with Ti the transition state that
// follows Ii (Ii -> Ti -> I(i+1)), the last step returns to I1 + dGr.
// d E_ij = Ti - Ij        if i >= j  (the TS comes after the intermediate)
//        = Ti - Ij + dGr  if i < j
// span = max d E_ij ; TOF = (kBT/h) (1 - exp(dGr/RT)) / sum_ij exp(d E_ij / RT)
export function energeticSpan(I, Ts, dGr, T = T0) {
  const N = I.length; let best = -Infinity, ti = 0, ij = 0, sum = 0;
  const dE = (i, j) => Ts[i] - I[j] + (i >= j ? 0 : dGr);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const e = dE(i, j); sum += Math.exp(e / RT(T));
    if (e > best) { best = e; ti = i; ij = j; }
  }
  const tof = eyringPrefactor(T) * (1 - Math.exp(dGr / RT(T))) / sum;
  // degree of rate control of each TS and each intermediate
  const xTS = [], xI = new Array(N).fill(0);
  for (let i = 0; i < N; i++) { let a = 0; for (let j = 0; j < N; j++) a += Math.exp(dE(i, j) / RT(T)); xTS.push(a / sum); }
  for (let j = 0; j < N; j++) { let a = 0; for (let i = 0; i < N; i++) a += Math.exp(dE(i, j) / RT(T)); xI[j] = a / sum; }
  return { span: best, tdts: ti, tdi: ij, tof, xTS, xI };
}
// exact steady-state turnover frequency of the same cycle, with an Eyring rate
// constant for every step in both directions (Gaussian elimination)
export function cycleTOF(I, Ts, dGr, T = T0) {
  const N = I.length, pre = eyringPrefactor(T);
  const kf = [], kr = [];
  for (let i = 0; i < N; i++) {
    const next = i === N - 1 ? I[0] + dGr : I[i + 1];
    kf.push(pre * Math.exp(-(Ts[i] - I[i]) / RT(T)));
    kr.push(pre * Math.exp(-(Ts[i] - next) / RT(T)));
  }
  // dp_j/dt = kf[j-1] p[j-1] + kr[j] p[j+1] - (kf[j] + kr[j-1]) p[j]  (cyclic), sum p = 1
  const A = Array.from({ length: N }, () => new Array(N + 1).fill(0));
  for (let j = 0; j < N; j++) {
    const a = (j + N - 1) % N, b = (j + 1) % N;
    A[j][a] += kf[a]; A[j][b] += kr[j]; A[j][j] -= kf[j] + kr[a];
  }
  for (let j = 0; j < N; j++) A[N - 1][j] = 1; A[N - 1][N] = 1;
  for (let c = 0; c < N; c++) {
    let pv = c; for (let r = c + 1; r < N; r++) if (Math.abs(A[r][c]) > Math.abs(A[pv][c])) pv = r;
    [A[c], A[pv]] = [A[pv], A[c]];
    for (let r = 0; r < N; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k <= N; k++) A[r][k] -= f * A[c][k]; }
  }
  const p = A.map((r, i) => r[N] / r[i]);
  return kf[0] * p[0] - kr[0] * p[1 % N];
}

// ---- FORMAT ----------------------------------------------------------------
export function sci(v, d = 2) {
  if (!isFinite(v) || v === 0) return { m: '0', e: 0 };
  let e = Math.floor(Math.log10(Math.abs(v))), m = v / 10 ** e;
  if (Math.abs(+m.toFixed(d)) >= 10) { m /= 10; e++; }
  return { m: m.toFixed(d), e };
}
// plain text: 6.21e12 -> "6.21 × 10^12"
export function fmtSci(v, d = 2) { const s = sci(v, d); return `${s.m} × 10^${s.e}`; }
// TeX: 6.21\times10^{12}
export function texSci(v, d = 2) { const s = sci(v, d); return `${s.m}\\times10^{${s.e}}`; }
// a number: fixed when between 0.01 and 10^4, else TeX scientific
export function texNum(v, d = 3) {
  if (!isFinite(v)) return '\\infty';
  const a = Math.abs(v);
  if (a === 0) return '0';
  if (a >= 0.01 && a < 1e4) return (+v.toPrecision(d)).toString();
  return texSci(v, d - 1);
}
// seconds -> { value, unit } in the largest unit that keeps value >= 1
export function timeParts(s) {
  const U = [['ps', 1e-12], ['ns', 1e-9], ['µs', 1e-6], ['ms', 1e-3], ['s', 1], ['min', 60], ['h', 3600], ['days', 86400], ['years', YEAR]];
  if (!(s > 0)) return { value: 0, unit: 's' };
  if (s < 1e-12) return { value: s * 1e12, unit: 'ps' };
  let u = U[0]; for (const x of U) if (s >= x[1]) u = x;
  return { value: s / u[1], unit: u[0] };
}
export function fmtTime(s) {
  const p = timeParts(s);
  if (p.unit === 'years' && p.value >= 1e4) return `${fmtSci(p.value, 1)} years`;
  const v = p.value;
  return `${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)} ${p.unit}`;
}
export function texTime(s) {
  const p = timeParts(s);
  if (p.unit === 'years' && p.value >= 1e4) return `${texSci(p.value, 1)}\\ \\text{years}`;
  const v = p.value;
  return `${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)}\\ \\text{${p.unit === 'µs' ? '\\mu s' : p.unit}}`;
}
// the age of the universe, 13.8 billion years, in seconds
export const AGE_UNIVERSE = 13.8e9 * YEAR;
// a deterministic generator for the sims
export function rng(seed) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
