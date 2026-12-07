// ============================================================================
//  BLAST SCALING  ·  physics.js  (pure logic, no DOM)
// ----------------------------------------------------------------------------
//  The numbers and formulas of the page "Dimensional Analysis: The Blast
//  Wave". Taylor's 1950 table of radius against time, the exponent solver for
//  R = E^a rho^b t^c, the blast formula, the log-log fit, and the preset
//  values of the calculator. Imported by main.js and by tests.mjs.
//
//  GREP MAP
//    grep -n 'DIMS'            units of E, rho, t, R as (M, L, T) exponents
//    grep -n 'function residual'   leftover units for trial exponents
//    grep -n 'function solveExponents'  exact solution by Gaussian elimination
//    grep -n 'TAYLOR_TABLE'    Taylor 1950 Table 1 (25 rows, t in ms, R in m)
//    grep -n 'function blastEnergy'  E = rho R^5 / t^2 (and with S)
//    grep -n 'function fitLine'   the 5/2 log R against log t line
//    grep -n 'PRESETS'         calculator presets
// ============================================================================

// Units as exponent vectors over (mass M, length L, time T).
export const DIMS = {
  E:   [1, 2, -2],   // joule = kg m^2 s^-2
  rho: [1, -3, 0],   // kg m^-3
  t:   [0, 0, 1],    // s
  R:   [0, 1, 0],    // m
};

// ---- exact fractions ----------------------------------------------------------------
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
export function frac(n, d = 1) { if (d < 0) { n = -n; d = -d; } const g = gcd(n, d); return [n / g, d / g]; }
const fadd = (x, y) => frac(x[0] * y[1] + y[0] * x[1], x[1] * y[1]);
const fmul = (x, y) => frac(x[0] * y[0], x[1] * y[1]);
const fdiv = (x, y) => frac(x[0] * y[1], x[1] * y[0]);
const fneg = x => [-x[0], x[1]];
export const fracStr = ([n, d]) => d === 1 ? String(n) : n + '/' + d;
export const fracVal = ([n, d]) => n / d;

// Leftover units of E^a rho^b t^c divided by the units of R. Each exponent is
// given in twentieths (an integer), so the test for zero is exact.
// Returns [M, L, T] in twentieths; all zero means the units cancel.
export function residual(a20, b20, c20) {
  const p = [a20, b20, c20];
  const out = [0, 0, 0];
  const vecs = [DIMS.E, DIMS.rho, DIMS.t];
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < 3; i++) out[k] += p[i] * vecs[i][k];
    out[k] -= 20 * DIMS.R[k];
  }
  return out;
}
export const unitsCancel = (a20, b20, c20) => residual(a20, b20, c20).every(v => v === 0);

// Solve  sum_i x_i * dim_i = dim_R  for (a, b, c) with exact fractions.
export function solveExponents() {
  // Rows = M, L, T equations; columns = a, b, c, right-hand side.
  const cols = [DIMS.E, DIMS.rho, DIMS.t];
  const m = [0, 1, 2].map(k => [...cols.map(v => frac(v[k])), frac(DIMS.R[k])]);
  for (let c = 0; c < 3; c++) {
    let p = c; while (p < 3 && m[p][c][0] === 0) p++;
    if (p === 3) throw new Error('singular');
    [m[c], m[p]] = [m[p], m[c]];
    const pv = m[c][c];
    m[c] = m[c].map(x => fdiv(x, pv));
    for (let r = 0; r < 3; r++) if (r !== c) {
      const f = m[r][c];
      m[r] = m[r].map((x, j) => fadd(x, fneg(fmul(f, m[c][j]))));
    }
  }
  return { a: m[0][3], b: m[1][3], c: m[2][3] };
}

// ---- blast formula ------------------------------------------------------------------
export const S_AIR = 1.033;     // S(gamma = 1.4), Diaz and Rigby 2022; Wikipedia gives beta = 1.033
export const K_TAYLOR = 0.856;  // Taylor 1950 Table 3, gamma = 1.40: E = K rho R^5 / t^2
// E = rho R^5 / t^2  (S = 1);  with S: E = S^-5 rho R^5 / t^2.
export const blastEnergy = (rho, R, t, S = 1) => Math.pow(S, -5) * rho * Math.pow(R, 5) / (t * t);
// R = S (E t^2 / rho)^(1/5)
export const blastRadius = (E, rho, t, S = 1) => S * Math.pow(E * t * t / rho, 0.2);
// Shock speed dR/dt = (2/5) R / t
export const shockSpeed = (R, t) => 0.4 * R / t;
export const mach = (R, t, c0) => shockSpeed(R, t) / c0;

export const J_PER_KT_TNT = 4.184e12;
export const toKilotons = J => J / J_PER_KT_TNT;

// ---- Taylor 1950 Table 1 --------------------------------------------------------------
// Radius R of the blast wave at time t after the explosion. Source: G. I.
// Taylor, Proc. R. Soc. A 201, 175-186 (1950), Table 1, read from the scan at
// homepage.physics.uiowa.edu/~ghowes/teach/2023phys7729/docs/Taylor50b.pdf and
// checked against the transcription at phys.uconn.edu (trinity-test.data).
export const TAYLOR_TABLE = [
  [0.10, 11.1], [0.24, 19.9], [0.38, 25.4], [0.52, 28.8], [0.66, 31.9], [0.80, 34.2], [0.94, 36.3],
  [1.08, 38.9], [1.22, 41.0], [1.36, 42.8], [1.50, 44.4], [1.65, 46.0], [1.79, 46.9], [1.93, 48.7],
  [3.26, 59.0], [3.53, 61.1], [3.80, 62.9], [4.07, 64.3], [4.34, 65.6], [4.61, 67.3],
  [15.0, 106.5], [25.0, 130.0], [34.0, 145.0], [53.0, 175.0], [62.0, 185.0],
];
// Taylor's own constants (CGS) for the same data.
export const TAYLOR_R5T2_CGS = 6.67e23;        // cm^5 s^-2, eq. (2)
export const TAYLOR_LINE_C = 11.915;           // (5/2) log10 R - log10 t = 11.915, eq. (1), R in cm, t in s
export const TAYLOR_RHO_CGS = 1.25e-3;         // g cm^-3
export const TAYLOR_E_TONS = 16800;            // his estimate for gamma = 1.40 (Table 3, TNT tons)

// Points as { t (s), R (m) }.
export const points = () => TAYLOR_TABLE.map(([tm, R]) => ({ t: tm * 1e-3, R }));

// The 5/2 form: x = log10 t (t in s), y = (5/2) log10 R (R in cm).
export const taylorX = t => Math.log10(t);
export const taylorY = Rm => 2.5 * Math.log10(Rm * 100);

// Fit of the line y = x + c (slope fixed at 1 in the 5/2 form, i.e. R ~ t^(2/5)).
// c is the mean of y - x. Then R^5/t^2 = 10^(2c) in CGS.
export function fitLine(pts) {
  const n = pts.length;
  let s = 0;
  for (const p of pts) s += taylorY(p.R) - taylorX(p.t);
  const c = s / n;
  let ss = 0;
  for (const p of pts) { const r = taylorY(p.R) - taylorX(p.t) - c; ss += r * r; }
  return { c, r5t2_cgs: Math.pow(10, 2 * c), rms: Math.sqrt(ss / n) };
}
// Free least-squares slope of log10 R on log10 t.
export function freeSlope(pts) {
  const xs = pts.map(p => Math.log10(p.t)), ys = pts.map(p => Math.log10(p.R));
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  return sxy / sxx;
}
// RMS miss (in decades of R) of the line R = S (E t^2/rho)^(1/5) for a trial log10 E (J).
export function rmsLogR(pts, log10E, rho = 1.25, S = 1) {
  let ss = 0;
  for (const p of pts) { const d = Math.log10(blastRadius(Math.pow(10, log10E), rho, p.t, S)) - Math.log10(p.R); ss += d * d; }
  return Math.sqrt(ss / pts.length);
}
// Best log10 E (J) for the points, S = 1, air density rho (kg/m3): mean of log10 (rho R^5/t^2) over the points.
export function bestLog10E(pts, rho = 1.25, S = 1) {
  return pts.reduce((a, p) => a + Math.log10(blastEnergy(rho, p.R, p.t, S)), 0) / pts.length;
}

// ---- calculator presets ---------------------------------------------------------------
// Round numbers chosen for illustration. They are not observations.
export const PRESETS = {
  laser: { name: 'Laboratory spark', rho: 1.2, R: 1.8e-3, t: 5e-7, c0: 343,
    note: 'Illustrative: a spark in room air, shock radius 1.8 mm at 0.5 microseconds.' },
  snr: { name: 'Supernova remnant', rho: 1.67e-21, R: 1.5e17, t: 3.156e10, c0: 1e4,
    note: 'Illustrative: one hydrogen atom per cubic centimetre, radius about 4.9 parsec at 1000 years.' },
  taylor: { name: 'Taylor table row, t = 15 ms', rho: 1.25, R: 106.5, t: 0.015, c0: 343,
    note: 'The 15 ms row of Taylor’s Table 1, with air at 1.25 kg per cubic metre.' },
};
export function parseNum(s) {
  const v = Number(String(s).trim().replace(/[−–]/g, '-').replace(/×\s*10\^?/, 'e'));
  return Number.isFinite(v) ? v : NaN;
}
// Format a number as 1.23e45 with 3 significant digits.
export const sci = (v, d = 2) => {
  if (!Number.isFinite(v) || v === 0) return String(v);
  const e = Math.floor(Math.log10(Math.abs(v))); const m = v / Math.pow(10, e);
  return m.toFixed(d) + '×10^' + e;
};

// ---- the self-similar picture ---------------------------------------------------------
// Abstract radius of the front at time t in units where R(1) = 1.
export const frontRadius = t => Math.pow(t, 0.4);
