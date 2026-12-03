// ============================================================================
//  ESCHER'S PRINT GALLERY  ·  saver.js  (window.snSaver)
// ----------------------------------------------------------------------------
//  Protocol: lib/screensaver.js. enter(opts) { calm, seconds, caption, seed,
//  label } hides the page, makes a full-frame canvas (#pgSaver) and returns
//  { canvas, warmupMs }.
//
//  The director plays a seeded shuffle of SHOTS, a new order each run:
//    zoom     the endless spiral zoom at the Escher twist, one or two loops
//    morph    the twist t goes 0 -> 1 -> 0 while the picture zooms slowly
//    grid     the conformal grid fades in over the picture, then out
//    lattice  the log plane: the lattice of periods turns as t goes 0 -> 1
//    donut    the torus, turning, with its two loops
//  A shot lasts 5 to 12 s (calm: longer) and fades through black (the canvas
//  opacity). The subject sits in the clear band of the shell plate
//  (plateBand, lib/saver-clear.js). The scene is the page's own drawing; a
//  visitor's photo is never used here.
//
//  PLATE. TeX only: a title, a sub line, equations, and parameters with a
//  TeX symbol and a value. The live value of t or s swaps in place.
//
//  No WebGL2: the shot is drawn by the CPU painter of engine.js at a low
//  resolution (a coarse picture, same shots).
//
//  GREP MAP
//    grep -n 'function buildShots'   the shot list
//    grep -n 'function pose'         one shot at time u -> shader parameters
//    grep -n 'function frame'        the draw loop
//    grep -n 'function plate'        the label plate payload
//    grep -n 'window.snSaver'        the hook
// ============================================================================
function mulberry(a) {
  a = (a >>> 0) || 0x9e3779b9;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = t => { t = clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2; };
const FADE = 600;
export const KINDS = ['zoom', 'morph', 'grid', 'lattice', 'donut'];

export function buildShots(rng) {
  const pick = a => a[Math.floor(rng() * a.length)];
  const shots = [];
  for (const r of [256, 256, 256, 64, 1024]) shots.push({ kind: 'zoom', r, loops: pick([1, 1, 2]), dir: rng() < 0.5 ? 1 : -1 });
  for (const r of [256, 256, 4096, 16]) shots.push({ kind: 'morph', r, back: rng() < 0.5 });
  for (const r of [256, 256, 64]) shots.push({ kind: 'grid', r });
  for (const r of [256, 256, 1024]) shots.push({ kind: 'lattice', r });
  for (const r of [256, 256, 64]) shots.push({ kind: 'donut', r, tilt: 0.7 + rng() * 0.5 });
  for (let i = shots.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [shots[i], shots[j]] = [shots[j], shots[i]]; }
  for (let i = 1; i < shots.length; i++) if (shots[i].kind === shots[i - 1].kind) {
    const j = shots.findIndex((s, n) => n > i && s.kind !== shots[i - 1].kind);
    if (j > 0) [shots[i], shots[j]] = [shots[j], shots[i]];
  }
  return shots;
}

// One shot at u in 0..1 -> { t, s, grid, mode, rot, lat }. Pure: tests call it.
export function pose(shot, u, now = 0) {
  const o = { t: 1, s: 0, grid: 0, mode: 0, lat: 0, rot: [0, 1] };
  if (shot.kind === 'zoom') o.s = ((shot.dir * u * shot.loops) % 1 + 1) % 1;
  else if (shot.kind === 'morph') { o.t = shot.back ? 1 - ease(Math.min(1, u * 1.6)) : ease(Math.min(1, u * 1.6)); o.s = (u * 0.5) % 1; }
  else if (shot.kind === 'grid') { o.s = (u * 0.5) % 1; o.grid = Math.sin(Math.PI * clamp(u * 1.15 - 0.05, 0, 1)) ** 0.6; }
  else if (shot.kind === 'lattice') { o.mode = 1; o.lat = 1; o.t = ease(Math.min(1, u * 1.5)); }
  else { o.mode = 3; o.lat = 1; o.rot = [now * 0.00035 + u * 2, shot.tilt]; }
  return o;
}

export function installSaver(app) {
  const { E, Gl } = app;
  let S = null;

  function plate(shot) {
    const r = shot.r, tex = {
      zoom: [`T(\\lambda v)=T(v),\\qquad \\lambda=e^{2\\pi i/\\alpha}`, `|\\lambda|^{-1}=${E.numbers(r).shrink.toFixed(2)},\\qquad \\text{turn }${E.numbers(r).rotationCwDeg.toFixed(2)}^{\\circ}`],
      morph: [`z=v^{\\alpha},\\qquad \\alpha=1-\\frac{t\\,\\log r}{2\\pi}\\,i`],
      grid: [`f^{*}|dw|^{2}=|f'|^{2}|dz|^{2},\\qquad K=-e^{-2\\varphi}\\,\\Delta\\varphi=0`],
      lattice: [`\\Lambda=2\\pi i\\,\\mathbb{Z}+\\log r\\,\\mathbb{Z},\\qquad \\alpha\\Lambda_{s}=\\Lambda`],
      donut: [`E=\\mathbb{C}^{*}/r^{\\mathbb{Z}}\\cong\\mathbb{C}/\\Lambda`],
    }[shot.kind];
    const title = { zoom: 'The endless zoom', morph: 'From straight to Escher', grid: 'A conformal grid', lattice: 'The lattice of periods', donut: 'The torus' }[shot.kind];
    const sub = { zoom: 'Escher’s Print Gallery, one turn of the scale factor per loop', morph: 'The twist t from the straight picture to the print', grid: 'Small squares stay square', lattice: 'The log plane, two periods', donut: 'A picture of the topology, not an isometric embedding' }[shot.kind];
    return { title, sub, tex };
  }
  function live(shot, o, now) {
    if (shot.liveAt && now - shot.liveAt < 300) return;           // the shell retypesets the plate: at most 3 swaps a second
    shot.liveAt = now;
    const r = shot.r, sym = (s, v) => ({ sym: s, value: v });
    const params = [sym('r', String(r))];
    if (shot.kind === 'morph' || shot.kind === 'lattice') params.push(sym('t', o.t.toFixed(2)));
    if (shot.kind === 'zoom') params.push(sym('s', o.s.toFixed(2)));
    params.push(sym('\\alpha', `1 − ${(o.t * Math.log(r) / E.TAU).toFixed(2)} i`));
    const key = JSON.stringify(params);
    if (key === shot.live) return;
    shot.live = key;
    S.label(Object.assign({}, shot.plate, { params }));
  }
  function nextShot(force) {
    const shot = force || S.shots[S.i++ % S.shots.length];
    shot.dur = 1000 * clamp(6 + 5 * S.calm + (S.rng() * 2 - 1), 5, 12);
    shot.t0 = null; shot.live = ''; shot.liveAt = 0;      // t0 is the first frame's own time
    shot.plate = plate(shot);
    S.shot = shot;
  }
  function rectOf() {
    const W = innerWidth, H = innerHeight, b = S.band, t = b ? b.t : H * 0.2, bot = b ? b.b : H * 0.2;
    return { cy: t + Math.max(160, H - t - bot) / 2, h: Math.max(160, H - t - bot), w: b && b.w ? Math.min(W, b.w) : W };
  }
  function frame(now) {
    if (!S) return;
    S.raf = requestAnimationFrame(frame);
    if (S.bandFn && now - S.bandAt > 300) { S.bandAt = now; const b = S.bandFn(innerHeight); if (b) S.band = b; }
    if (S.gl && !S.gl.poll() && S.gl.failed) { try { S.gl.dispose(); } catch (e) { /* lost */ } S.gl = null; S.cpu = null; }   // link failed: the CPU painter takes over
    const c = S.canvas, dpr = Math.min(2, devicePixelRatio || 1) * (S.gl ? S.q : 0.25), cw = Math.round(innerWidth * dpr), ch = Math.round(innerHeight * dpr);
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    const shot = S.shot; if (!shot) return;
    if (shot.t0 == null) shot.t0 = now;
    const el = now - shot.t0, u = clamp(el / shot.dur, 0, 1), o = pose(shot, u, el), R = rectOf();
    const L = Math.log(shot.r), band = Math.min(R.h, R.w);
    const P = { mode: o.mode, t: o.t, L, s: o.s, grid: o.grid, lat: o.lat, ss: 2, rot: o.rot, cx: 0, cy: 0, ox: 0 };
    if (o.mode === 0) P.scale = band * 0.52 * dpr;
    else if (o.mode === 1) P.scale = band * dpr / 11;
    else P.scale = 0.5 * band * 1.1 * dpr;
    P.oy = -(innerHeight / 2 - R.cy) * dpr;       // gl y is up: a centre lower on screen is a negative offset
    if (S.gl) { if (S.gl.poll()) S.gl.draw(P); }
    else if (shot.kind !== 'donut' && shot.kind !== 'lattice') {
      const g = c.getContext('2d');
      if (g && !S.cpu && now - (S.cpuAt || 0) > 160) {
        S.cpuAt = now;
        const w = Math.max(40, cw), h = Math.max(30, ch);
        S.cpu = { w, h, y: 0, img: g.createImageData(w, h), P: { t: o.t, r: shot.r, s: o.s, scale: band * 0.52 * dpr, grid: o.grid > 0.5, cy: 0 } };
      }
      if (g && S.cpu) {                       // paint in slices of at most 12 ms, so a frame never stalls
        const J = S.cpu, t0 = performance.now();
        while (J.y < J.h && performance.now() - t0 < 12) { E.paintRows(J.img.data, J.w, J.h, J.y, Math.min(J.h, J.y + 2), J.P); J.y += 2; }
        if (J.y >= J.h) { g.putImageData(J.img, 0, 0); S.cpu = null; }
      }
    }
    live(shot, o, now);
    const a = el < FADE ? 1 - el / FADE : el > shot.dur - FADE ? (el - (shot.dur - FADE)) / FADE : 0;
    c.style.opacity = String(1 - clamp(a, 0, 1));
    // slow frames lower the buffer
    if (S.last) { const d = now - S.last; S.ema += (Math.min(d, 120) - S.ema) * 0.05; if (S.ema > 30 && S.q > 0.5) { S.q -= 0.1; S.ema = 16; } }
    S.last = now;
    if (el >= shot.dur) nextShot();
  }

  window.snSaver = {
    enter(o = {}) {
      if (S) this.exit();
      app.makeSaverActive(true);
      const calm = clamp(o.calm ?? 0.7, 0, 1), rng = mulberry((o.seed >>> 0) || ((Date.now() & 0xffffff) + 1));
      const st = document.createElement('style'); st.id = 'pgSaverStyle';
      st.textContent = '.topbar,#doc{display:none!important}html,body{cursor:none;overflow:hidden}#pgSaver{position:fixed;inset:0;width:100vw;height:100vh;display:block;z-index:100;background:#07080d}';
      document.head.append(st);
      const canvas = document.createElement('canvas'); canvas.id = 'pgSaver'; document.body.append(canvas);
      let gl = null;
      try { gl = new Gl(canvas); } catch (e) { gl = null; }
      S = { calm, rng, shots: buildShots(rng), i: 0, canvas, style: st, gl, q: 1, ema: 16, last: 0, label: typeof o.label === 'function' ? o.label : () => {},
        band: null, bandFn: null, bandAt: 0, shot: null };
      import('../../lib/saver-clear.js').then(m => { if (S) S.bandFn = m.plateBand; }).catch(() => { /* no shell: the centre band */ });
      nextShot();
      S.raf = requestAnimationFrame(frame);
      return { canvas, warmupMs: 700 };
    },
    exit() {
      if (!S) return;
      cancelAnimationFrame(S.raf);
      try { S.label(null); } catch (e) { /* the shell is gone */ }
      if (S.gl) S.gl.dispose();
      S.canvas.remove(); S.style.remove();
      S = null;
      app.makeSaverActive(false);
    },
    debug() { return S && S.shot ? { kind: S.shot.kind, r: S.shot.r, t: S.shot.t0 == null ? 0 : Math.round(performance.now() - S.shot.t0), dur: Math.round(S.shot.dur), band: S.band, order: S.shots.map(s => s.kind[0] + s.r).join(' ') } : null; },
    cut(kind) {
      if (!S) return false;
      const sh = S.shots.find(s => s.kind === kind);
      if (!sh) return false;
      nextShot(Object.assign({}, sh));
      return true;
    },
  };
}
