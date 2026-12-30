// ============================================================================
//  SceneAnything  ·  lod.js: the level-of-detail rule on measured records
// ----------------------------------------------------------------------------
//  classify(ELEMENTS, thr, ruleOn) applies Eqs. 1 to 4 to the records of
//  lod-data.js. A building gets S1, S2 and the fit test F. When a building
//  is built part by part, the rule runs again on its parts. A part has no
//  parts of its own, so it can reach L1 at most.
//  Levels: 0 recipe, 1 fitted instance, 2 part by part.
//
//  grep -n: "function rng"  "function median"  "function classify"
// ============================================================================
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function classify(els, thr, ruleOn = true) {
  const rows = els.map(e => {
    if (e.k !== 'b') return { T: e.T, med: e.s, S1: e.T >= thr.n1 && e.s >= thr.a1 };
    const T = e.f.length, med = median(e.a), nA0 = e.a.filter(a => a >= thr.a0).length;
    const S1 = T >= thr.n1 && med >= thr.a1;
    const S2 = nA0 >= thr.n2 && e.m > 0 && e.w >= thr.w0;
    const Fp = e.F != null && e.F >= thr.tau;
    const proposed = S1 && S2 ? 2 : S1 ? 1 : 0;
    return { T, med, nA0, w: e.w, m: e.m, F: e.F, S1, S2, Fp, proposed, level: !ruleOn ? (S1 ? 1 : 0) : proposed === 2 && !Fp ? 1 : proposed };
  });
  // parts follow their building; only a part-by-part building has its own parts
  els.forEach((e, i) => { if (e.k !== 'b') rows[i].level = rows[e.p].level === 2 ? (rows[i].S1 ? 1 : 0) : -1; });
  const b = els.map((e, i) => i).filter(i => els[i].k === 'b');
  const count = [0, 0, 0], parts = [0, 0]; let all = 0, two = 0;
  for (const i of b) { count[rows[i].level]++; const s = els[i].a.reduce((x, y) => x + y, 0); all += s; if (rows[i].level === 2) two += s; }
  rows.forEach((r, i) => { if (els[i].k !== 'b' && r.level >= 0) parts[r.level]++; });
  return { rows, count, parts, share2: two / all, fellBack: b.filter(i => rows[i].proposed === 2 && rows[i].level === 1).length };
}
