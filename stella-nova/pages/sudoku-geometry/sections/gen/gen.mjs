import * as E from '../../engine.js';
import fs from 'node:fs';
const HS = E.HOUSES;
const rc = i => `r${Math.floor(i/9)+1}c${i%9+1}`;
// singles solver; opts.sigma => mirror propagation. returns {g, order}
export function singles(g0, sigma = null) {
  const g = g0.slice(), order = [];
  const cand = i => { let m = 0x3fe; for (const h of E.cellHouses(i)) for (const j of HS[h]) if (g[j]) m &= ~(1 << g[j]); return m; };
  const place = (i, d, kind, src) => { g[i] = d; order.push([i, d, kind, src]); };
  for (;;) {
    let done = false;
    for (let i = 0; i < 81 && !done; i++) if (!g[i]) { const m = cand(i); if (m && !(m & (m - 1))) { place(i, 31 - Math.clz32(m), 's'); done = true; if (sigma) mirror(i); } }
    if (!done) for (const h of HS) { for (let d = 1; d <= 9 && !done; d++) {
      if (h.some(j => g[j] === d)) continue;
      const c = h.filter(j => !g[j] && (cand(j) & (1 << d)));
      if (c.length === 1) { place(c[0], d, 's'); done = true; if (sigma) mirror(c[0]); } } if (done) break; }
    if (!done) break;
  }
  function mirror(i) { const j = 80 - i; if (!g[j]) { place(j, sigma[g[i]], 'm', i); mirror(j); } }
  return { g, order, empties: g.filter(x => !x).length };
}
const sub = (a, set) => { const o = a.slice(); for (const [i, d] of set) o[i] = d; return o; };
function minimise(sol, protectedSet, ok, r, pairSym) {
  const P = sol.slice();
  const cells = E.shuffle([...Array(81).keys()].filter(i => !protectedSet.has(i)), r);
  for (const i of cells) {
    if (!P[i]) continue;
    const j = pairSym ? 80 - i : -1, a = P[i], b = j >= 0 ? P[j] : 0;
    if (j >= 0 && protectedSet.has(j)) continue;
    P[i] = 0; if (j >= 0) P[j] = 0;
    if (!(E.countSolutions(P, 2) === 1 && ok(P))) { P[i] = a; if (j >= 0) P[j] = b; }
  }
  return P;
}
function symGrid(r, target) { // target: sigma array idx1..9
  const { grid, sigma } = E.symmetricGrid(r);
  const p = new Array(10).fill(0);
  const seen = new Set(); const tFixed = [], tPairs = [];
  const done = new Set();
  for (let d = 1; d <= 9; d++) { if (done.has(d)) continue; if (target[d] === d) tFixed.push(d); else { tPairs.push([d, target[d]]); done.add(d); done.add(target[d]); } }
  const sPairs = [], sd = new Set(); let sFixed = 0;
  for (let d = 1; d <= 9; d++) { if (sd.has(d)) continue; if (sigma[d] === d) sFixed = d; else { sPairs.push([d, sigma[d]]); sd.add(d); sd.add(sigma[d]); } }
  p[sFixed] = tFixed[0]; sPairs.forEach((q, k) => { p[q[0]] = tPairs[k][0]; p[q[1]] = tPairs[k][1]; });
  return grid.map(d => p[d]);
}
const mkSigma = (fixed, pairs) => { const s = new Array(10).fill(0); s[fixed] = fixed; for (const [a, b] of pairs) { s[a] = b; s[b] = a; } return s; };
const mset = a => '\\{' + a.slice().sort((x, y) => x - y).join(',') + '\\}';
const out = {};
const PC = ['m1', 'm2', 'm4', 'm6'];
function gurthData(id, seed, target, protectCentreBlank, mirrorMode) {
  const sigma = mkSigma(...target);
  for (let s = seed; ; s++) {
    const r = E.rng(s);
    const sol = symGrid(r, sigma);
    for (let i = 0; i < 81; i++) if (sol[80 - i] !== sigma[sol[i]]) throw 'asym';
    const ok = P => { const q = P.slice(); q[40] = sigma[sol[40]] ? sol[40] : 0; return singles(q, mirrorMode ? sigma : null).empties === 0; };
    const P = sol.slice(); P[40] = 0;
    // minimise pairs, centre blank
    const Q = minimise(P, new Set([40]), ok, r, true);
    const fixed = sol[40];
    const base = singles(Q, mirrorMode ? sigma : null);
    const base0 = singles(Q);
    if (Q[40] || base.empties === 0 || base0.empties === 0) continue;
    // centre filled
    const q2 = Q.slice(); q2[40] = fixed;
    const w = singles(q2, mirrorMode ? sigma : null);
    return { id, seed: s, sigma, sol, Q, fixed, base: base.empties, base0: base0.empties, w, withNoMirror: singles(q2).empties };
  }
}
function ringData(seed) {
  for (let s = seed; ; s++) {
    const r = E.rng(s), sol = E.randomGrid(r);
    const ring = E.REGIONS.ring, cor = E.REGIONS.corners;
    const rs = ring[Math.floor(r() * 16)];
    const prot = new Set([...ring.filter(i => i !== rs), ...cor]);
    const ok = P => singles(sub(P, [[rs, sol[rs]]])).empties === 0;
    const P = minimise(sol, prot, ok, r, false); P[rs] = 0;
    const b = singles(P);
    if (b.empties && !b.g[rs] === true) return { s, sol, P, rs, base: b.empties, w: singles(sub(P, [[rs, sol[rs]]])).empties, gaps: P.filter(x => !x).length };
  }
}
function rcData(seed, I, J) {
  for (let s = seed; ; s++) {
    const r = E.rng(s), sol = E.randomGrid(r);
    const A = [], B = [], T = [];
    for (let i = 0; i < 81; i++) { const rr = Math.floor(i / 9) + 1, cc = i % 9 + 1, ri = I.includes(rr), cj = J.includes(cc); if (ri && !cj) A.push(i); else if (!ri && cj) B.push(i); else if (ri && cj) T.push(i); }
    const rs = A[Math.floor(r() * A.length)];
    const prot = new Set([...A.filter(i => i !== rs), ...B]);
    const ok = P => singles(sub(P, [[rs, sol[rs]]])).empties === 0;
    const P = minimise(sol, prot, ok, r, false); P[rs] = 0;
    const b = singles(P);
    if (b.empties && !b.g[rs]) return { s, sol, P, rs, A, B, T, base: b.empties, w: singles(sub(P, [[rs, sol[rs]]])).empties };
  }
}
if (process.argv[2] === 'try') {
  console.log('A1'); let a = gurthData('A1', 1, [5, [[1, 9], [2, 8], [3, 7], [4, 6]]], 1, true); console.log(a.seed, a.Q.filter(Boolean).length, a.base, a.base0, a.w.empties, a.withNoMirror);
  a = gurthData('A2', 1, [2, [[1, 8], [3, 6], [4, 9], [5, 7]]], 1, true); console.log(a.seed, a.Q.filter(Boolean).length, a.base, a.base0, a.w.empties, a.withNoMirror);
  a = gurthData('B3', 1, [7, [[1, 4], [2, 9], [3, 5], [6, 8]]], 1, false); console.log(a.seed, a.Q.filter(Boolean).length, a.base, a.base0, a.w.empties, a.withNoMirror);
  let b = ringData(1); console.log('ring', b.s, b.P.filter(Boolean).length, b.base, b.w);
  b = rcData(1, [2, 5, 9], [1, 4, 6]); console.log('rc', b.s, b.P.filter(Boolean).length, b.base, b.w);
}
export { gurthData, ringData, rcData, rc, mset, mkSigma, PC };
