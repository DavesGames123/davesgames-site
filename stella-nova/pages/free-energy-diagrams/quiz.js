// ============================================================================
//  FREE ENERGY DIAGRAMS  ·  quiz.js   (the section 11 diagrams, no DOM)
// ----------------------------------------------------------------------------
//  Five sketched diagrams. Every answer is computed from physics.js, and the
//  explanation text is built from the same numbers, so the tests can check
//  the answers independently. Energies are illustrative, in kJ/mol at 298.15 K.
// ============================================================================
import * as P from './physics.js';

const T = P.T0;
const mn = v => String(v).replace('-', '−');
// a one-step curve: reactant at 0, transition state at dGact, product at dG0
const one = (name, color, dG0, dGact) => ({ name, color, dG0, dGact, points: [{ x: 0.1, G: 0 }, { x: 0.5, G: dGact }, { x: 0.9, G: dG0 }] });

const A = one('A', '#62c4ff', -10, 55), B = one('B', '#86dc7c', -40, 70), C = one('C', '#ff9a62', 15, 40);
export const THREE = [A, B, C];

// two-product diagram (section 9 numbers): levels measured from the intermediate
export const TWOP = { dGa1: 15, dGa2: 19, G1: -45, G2: -50 };
// a catalysed and an uncatalysed path
export const CAT = { dG0: -25, plain: 100, cat: 60 };
// a three-step cycle
export const CYCLE = { I: [0, -25, -50], Ts: [45, 30, -10], dGr: -80 };
// uphill but fast
export const UPHILL = { dG0: 8, dGact: 30 };

const pct = v => (100 * v).toFixed(v < 0.1 ? 1 : 0) + ' %';
const argmax = a => a.indexOf(Math.max(...a));

export function buildQuiz() {
  const ks = THREE.map(c => P.eyringK(c.dGact, T));
  const Ks = THREE.map(c => P.kFromDG(c.dG0, T));
  const sp = P.energeticSpan(CYCLE.I, CYCLE.Ts, CYCLE.dGr, T);
  const hi = argmax(CYCLE.Ts);
  const kin = P.productRatioKinetic(TWOP.dGa1, TWOP.dGa2, 195), th = P.productRatioThermo(TWOP.G1, TWOP.G2, 400);
  const xUp = P.productFraction(UPHILL.dG0, T), tau = P.relaxationTime(UPHILL.dG0, UPHILL.dGact, T);
  const kc = P.speedup(CAT.plain - CAT.cat, T);
  return [
    { id: 'q1', kind: 'three', title: 'Three reactions', curves: THREE, questions: [
      { q: 'Which reaction has the largest forward rate constant at 298 K?', options: ['A', 'B', 'C'], answer: argmax(ks),
        why: `The forward rate depends only on the barrier measured up from the reactant. C has the smallest, ${C.dGact} kJ/mol, so k = ${P.fmtSci(ks[2], 2)} s⁻¹ against ${P.fmtSci(ks[0], 2)} for A and ${P.fmtSci(ks[1], 2)} for B. It is uphill, and that does not matter for how fast it leaves the reactant.` },
      { q: 'Which reaction has the largest equilibrium constant K?', options: ['A', 'B', 'C'], answer: argmax(Ks),
        why: `K depends only on the level of the product against the reactant. B is lowest at ${mn(B.dG0)} kJ/mol, so K = ${P.fmtSci(Ks[1], 2)}. A has K = ${P.fmtSci(Ks[0], 2)}, and C is uphill with K = ${Ks[2].toFixed(4)}, so it ends mostly as reactant.` },
    ] },
    { id: 'q2', kind: 'twop', title: 'Two products from one intermediate', questions: [
      { q: 'Cold (195 K) and stopped early, before any product returns. Which product dominates?', options: ['P1, the product with the lower barrier', 'P2, the more stable product'], answer: 0,
        why: `The ratio P1 : P2 is set by the two rate constants, k1 / k2 = exp(−(${TWOP.dGa1} − ${TWOP.dGa2}) kJ/mol / RT) = ${kin.toFixed(1)} at 195 K. The lower barrier wins, even though P1 is the less stable product.` },
      { q: 'Hot (400 K) and left until the mixture stops changing. Which product dominates?', options: ['P1, the product with the lower barrier', 'P2, the more stable product'], answer: 1,
        why: `Both steps are reversible and fast at 400 K, so only the product levels matter: P1 : P2 = exp(−(${mn(TWOP.G1)} − (${mn(TWOP.G2)})) kJ/mol / RT) = ${th.toFixed(3)} at 400 K, which is ${pct(th / (1 + th))} P1 and ${pct(1 / (1 + th))} P2.` },
    ] },
    { id: 'q3', kind: 'cat', title: 'With and without a catalyst', questions: [
      { q: 'The catalyst lowers the barrier of the dashed path to the solid path. What changes?', options: ['K gets larger, the forward rate is the same', 'Both the forward and the backward rate get larger by the same factor, K is unchanged', 'Only the forward rate gets larger', 'The product gets lower, ΔG° gets more negative'], answer: 1,
        why: `A catalyst lowers the transition state, and both directions climb to it. With the barrier ${CAT.plain - CAT.cat} kJ/mol lower, both rate constants grow by exp(${CAT.plain - CAT.cat} kJ/mol / RT) = ${P.fmtSci(kc, 2)}. The ratio kf / kr, which is K, is the same, because the reactant and product levels did not move.` },
    ] },
    { id: 'q4', kind: 'cycle', title: 'A three-step cycle', questions: [
      { q: 'Which transition state controls the turnover rate?', options: ['TS 1, the highest peak', 'TS 2', 'TS 3'], answer: sp.tdts,
        why: `Not the highest peak. The energetic span is the largest climb from an intermediate up to a transition state that follows it (adding the cycle's ΔG when the transition state comes first in the list). Here TS ${sp.tdts + 1} above I${sp.tdi + 1} gives ${sp.span} kJ/mol. TS 1 sits ${CYCLE.Ts[0]} kJ/mol above the start, but the cycle sinks to I2 (${mn(CYCLE.I[1])} kJ/mol) before TS 2, so TS 2 must climb ${CYCLE.Ts[1] - CYCLE.I[1]} kJ/mol. The highest peak is TS ${hi + 1}.` },
    ] },
    { id: 'q5', kind: 'uphill', title: 'Uphill but cheap to cross', questions: [
      { q: 'ΔG° is +8 kJ/mol and the barrier is only 30 kJ/mol. At equilibrium, what do you find?', options: ['Almost all product, because the barrier is low', `Mostly reactant, with ${pct(xUp)} product, reached quickly`, 'Nothing happens, because the reaction is uphill'], answer: 1,
        why: `ΔG° > 0 means K = ${P.kFromDG(UPHILL.dG0, T).toFixed(3)} < 1, so the mixture settles with ${pct(xUp)} product. The low barrier makes it settle quickly, in about ${P.fmtTime(tau)} here. Uphill does not mean forbidden. It means the mixture ends up mostly on the low side.` },
    ] },
  ];
}
