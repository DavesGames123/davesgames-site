// ============================================================================
//  STIRLING ENGINE  ·  flow.js — the gas as a field in mass coordinates
// ────────────────────────────────────────────────────────────────────────────
//  No DOM and no THREE: tests.mjs runs this file in Node. gas.js draws it.
//
//  The sealed charge has one coordinate mu in [0, 1): the mass between the
//  hot end and a piece of gas, over the whole mass. The spaces of E.gas()
//  lie end to end in mu. In each space s in [0, 1] is the place along the
//  gas path (f of scene.js gasMap). muAt(L, j, s) gives the gas that is at
//  that place now. A pattern fixed to mu therefore moves exactly as the
//  model moves the gas, and needs no solver.
//
//  In the regenerator the temperature falls linearly with s, so the mass
//  above s is ln(T(s)/Th) / ln(Tc/Th) of the regenerator's mass. All other
//  spaces are isothermal and the mass is linear in s. gas.js has the same
//  two formulas in GLSL (massFrac).
//
//  FLOW SIGN. Positive is toward the cold end (rising mu direction).
//
//  GREP MAP
//    function massFrac / sFromFrac ... mass against place in one space
//    function makeLayout / layout .... the mu spans from E.gas()
//    function muAt / locate .......... place <-> mass tag
//    function density ................ dmu/ds, the mass per unit path
//    function flux / tagSpeed ........ the model's flow between two states
// ============================================================================
export const MAX_SPACES = 8;

const flat = (Th, Tc) => Math.abs(Th - Tc) < 1e-3;

export function massFrac(kind, s, Th, Tc) {
  if (kind !== 'r' || flat(Th, Tc)) return s;
  return Math.log((Th + (Tc - Th) * s) / Th) / Math.log(Tc / Th);
}
export function sFromFrac(kind, f, Th, Tc) {
  if (kind !== 'r' || flat(Th, Tc)) return f;
  return (Th * Math.pow(Tc / Th, f) - Th) / (Tc - Th);
}

export function makeLayout() {
  return { n: 0, Th: 0, Tc: 0, P: 0, id: new Array(MAX_SPACES), kind: new Array(MAX_SPACES), m0: new Float64Array(MAX_SPACES), m: new Float64Array(MAX_SPACES), T: new Float64Array(MAX_SPACES) };
}
// fill L from gs = E.gas(k, Th)
export function layout(gs, Th, Tc, L) {
  const S = gs.S;
  let a = 0;
  for (let j = 0; j < S.length; j++) {
    const q = S[j];
    L.id[j] = q.id; L.kind[j] = q.kind; L.m0[j] = a; L.m[j] = q.m; L.T[j] = q.T;
    a += q.m;
  }
  L.n = S.length; L.Th = Th; L.Tc = Tc; L.P = gs.P;
  return L;
}

export const muAt = (L, j, s) => L.m0[j] + L.m[j] * massFrac(L.kind[j], s, L.Th, L.Tc);

// the space and place that hold the tag mu. Writes out.j and out.s
export function locate(L, mu, out) {
  let j = 0;
  while (j < L.n - 1 && mu >= L.m0[j] + L.m[j]) j++;
  const f = L.m[j] > 0 ? Math.min(1, Math.max(0, (mu - L.m0[j]) / L.m[j])) : 0;
  out.j = j; out.s = sFromFrac(L.kind[j], f, L.Th, L.Tc);
  return out;
}

export function density(L, j, s) {
  if (L.kind[j] !== 'r' || flat(L.Th, L.Tc)) return L.m[j];
  return L.m[j] * (L.Tc - L.Th) / ((L.Th + (L.Tc - L.Th) * s) * Math.log(L.Tc / L.Th));
}

// mass fraction per second that passes place (j, s), from state A to B
export const flux = (A, B, j, s, dt) => -(muAt(B, j, s) - muAt(A, j, s)) / dt;
// the speed of the gas there, in path units (s) per second
export function tagSpeed(A, B, j, s, dt) {
  const rho = density(B, j, s);
  return rho > 1e-9 ? flux(A, B, j, s, dt) / rho : 0;
}
