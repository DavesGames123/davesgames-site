// Complex L-function arithmetic for the page: Hurwitz zeta by Euler-Maclaurin,
// Dirichlet characters for small moduli, and zero finding on the critical line.
(function (G) {
  const B = [1 / 6, -1 / 30, 1 / 42, -1 / 30, 5 / 66, -691 / 2730, 7 / 6];
  const F = [2, 24, 720, 40320, 3628800, 479001600, 87178291200];
  // x^(-s) for real x > 0, s = sr + i si
  function xpow(x, sr, si) { const l = Math.log(x), m = Math.exp(-sr * l), a = -si * l; return [m * Math.cos(a), m * Math.sin(a)]; }
  function mul(a, b) { return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]; }
  function div(a, b) { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; }
  function hurwitz(sr, si, q, M) {
    let re = 0, im = 0;
    for (let k = 0; k < M; k++) { const p = xpow(q + k, sr, si); re += p[0]; im += p[1]; }
    const X = q + M, xs = xpow(X, sr, si);
    const t1 = div([X * xs[0], X * xs[1]], [sr - 1, si]);
    re += t1[0] + xs[0] / 2; im += t1[1] + xs[1] / 2;
    let poch = [sr, si], xp = [xs[0] / X, xs[1] / X];
    for (let j = 0; j < 7; j++) {
      const c = B[j] / F[j], v = mul(poch, xp);
      re += c * v[0]; im += c * v[1];
      poch = mul(mul(poch, [sr + 2 * j + 1, si]), [sr + 2 * j + 2, si]);
      xp = [xp[0] / (X * X), xp[1] / (X * X)];
    }
    return [re, im];
  }
  // L(s, chi) = N^(-s) sum_a chi(a) zeta(s, a/N); chi is an array of complex values indexed by a mod N
  function L(sr, si, ch, M) {
    const N = ch.length; M = M || 30;
    if (N === 1) return hurwitz(sr, si, 1, M);
    let re = 0, im = 0;
    for (let a = 1; a <= N; a++) {
      const c = ch[a % N]; if (!c[0] && !c[1]) continue;
      const h = hurwitz(sr, si, a / N, M), v = mul(c, h); re += v[0]; im += v[1];
    }
    return mul([re, im], xpow(N, sr, si));
  }
  function primRoot(p) { for (let g = 2; g < p; g++) { let x = 1, o = 0; do { x = x * g % p; o++; } while (x !== 1); if (o === p - 1) return g; } return 1; }
  // all characters mod N for N = 1, 4 or an odd prime
  function characters(N) {
    if (N === 1) return [[[1, 0]]];
    if (N === 4) return [[[0, 0], [1, 0], [0, 0], [1, 0]], [[0, 0], [1, 0], [0, 0], [-1, 0]]];
    const g = primRoot(N), ind = new Array(N).fill(-1); let x = 1;
    for (let k = 0; k < N - 1; k++) { ind[x] = k; x = x * g % N; }
    const out = [];
    for (let j = 0; j < N - 1; j++) out.push(ind.map(k => k < 0 ? [0, 0] : [Math.cos(2 * Math.PI * j * k / (N - 1)), Math.sin(2 * Math.PI * j * k / (N - 1))]));
    return out;
  }
  const abs = v => Math.hypot(v[0], v[1]);
  // zeros of L on Re s = 1/2 with 0 < t < T: scan |L|, refine each local minimum by golden section
  function zeros(ch, T, step) {
    step = step || 0.05; const f = t => abs(L(0.5, t, ch, 40)), z = [];
    let a = f(0.01), b = f(step);
    for (let t = 2 * step; t < T; t += step) {
      const c = f(t);
      if (b < a && b <= c && b < 0.5) {
        let lo = t - 2 * step, hi = t, g = 0.381966;
        for (let i = 0; i < 40; i++) { const m1 = lo + g * (hi - lo), m2 = hi - g * (hi - lo); if (f(m1) < f(m2)) hi = m2; else lo = m1; }
        const m = (lo + hi) / 2; if (f(m) < 1e-4) z.push(m);
      }
      a = b; b = c;
    }
    return z;
  }
  G.LF = { hurwitz, L, characters, zeros, abs };
})(typeof window !== 'undefined' ? window : globalThis);
