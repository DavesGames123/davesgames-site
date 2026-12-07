// ============================================================================
//  PLANIMETER  ·  figs.js — the 2D diagrams beside each step of the maths
// ----------------------------------------------------------------------------
//  Each fig* function mounts one canvas diagram in an element, with its
//  sliders. All numbers come from planimeter.js, the code the tests check.
//    figCells ..... 1  a region cut into cells: the inner edges cancel
//    figField ..... 2  the field arrows, a draggable tracer, a test square
//    figSweep ..... 3  swept arm segments and the terms of the proof
//    figWheel ..... 4  reading against wheel position, open and closed path
//    figZero ...... 5  the zero circle and the pole-inside case
//    figCal ....... 6  units: area per wheel turn
//  GREP MAP:  function mk (canvas) . function slider . the fig* functions
// ============================================================================
import * as P from './planimeter.js';

function mk(el, w, h) {
  const c = document.createElement('canvas'), dpr = Math.min(devicePixelRatio || 1, 2);
  c.width = w * dpr; c.height = h * dpr; c.style.width = '100%'; c.style.aspectRatio = w + '/' + h; c.style.touchAction = 'none';
  const g = c.getContext('2d'); g.scale(dpr, dpr); el.appendChild(c); return { c, g, w, h };
}
function slider(el, label, min, max, step, val, fn, fmt = v => v) {
  const l = document.createElement('label'); l.className = 'sl'; const sp = document.createElement('span'), i = document.createElement('input');
  i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = val; sp.textContent = label + ' ' + fmt(val);
  i.oninput = () => { sp.textContent = label + ' ' + fmt(+i.value); fn(+i.value); }; l.append(sp, i); el.appendChild(l); return i;
}
const out = el => { const d = document.createElement('div'); d.className = 'num'; el.appendChild(d); return d; };
function arrow(g, x0, y0, x1, y1, col, w = 1.5, head = 5) {
  g.strokeStyle = g.fillStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  const a = Math.atan2(y1 - y0, x1 - x0); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - head * Math.cos(a - 0.4), y1 - head * Math.sin(a - 0.4)); g.lineTo(x1 - head * Math.cos(a + 0.4), y1 - head * Math.sin(a + 0.4)); g.fill();
}
const BG = '#eeeadb', INK = '#1a2030';
const view = (w, h, cx, cy, sc) => ({ X: x => w / 2 + (x - cx) * sc, Y: y => h / 2 - (y - cy) * sc, x: px => (px - w / 2) / sc + cx, y: py => -(py - h / 2) / sc + cy });
function path(g, V, pts, close = true) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(V.X(p[0]), V.Y(p[1])) : g.moveTo(V.X(p[0]), V.Y(p[1]))); if (close) g.closePath(); }

// 1 ---------------------------------------------------------------------------------
export function figCells(el) {
  const { c, g, w, h } = mk(el, 640, 400), V = view(w, h, 0, 0, 32), sh = P.makeShape('blob'); let N = 6, mode = 'cells';
  const bar = document.createElement('div'); bar.className = 'row'; el.appendChild(bar);
  const info = out(el);
  const draw = () => {
    g.fillStyle = BG; g.fillRect(0, 0, w, h);
    const d = 12 / N, cells = new Map(), key = (i, j) => i + ',' + j;
    for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) if (P.inPoly(sh.pts, [(i + 0.5) * d, (j + 0.5) * d])) cells.set(key(i, j), [i, j]);
    g.lineWidth = 1;
    for (const [i, j] of cells.values()) {
      const x0 = i * d, y0 = j * d; g.fillStyle = 'rgba(88,180,255,.22)'; g.fillRect(V.X(x0), V.Y(y0 + d), d * 32, d * 32);
      const E = [[[x0, y0], [x0 + d, y0], cells.has(key(i, j - 1))], [[x0 + d, y0], [x0 + d, y0 + d], cells.has(key(i + 1, j))], [[x0 + d, y0 + d], [x0, y0 + d], cells.has(key(i, j + 1))], [[x0, y0 + d], [x0, y0], cells.has(key(i - 1, j))]];
      for (const [a, b, inner] of E) {
        const bd = !inner;
        if (mode === 'cells' || bd) { const k = 0.18 * d, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, ux = b[0] - a[0], uy = b[1] - a[1];
          arrow(g, V.X(mx - ux * 0.3 + (mode === 'cells' && !bd ? (uy > 0 ? -k : uy < 0 ? k : 0) : 0)), V.Y(my - uy * 0.3 + (mode === 'cells' && !bd ? (ux > 0 ? k : ux < 0 ? -k : 0) : 0)),
            V.X(mx + ux * 0.3 + (mode === 'cells' && !bd ? (uy > 0 ? -k : uy < 0 ? k : 0) : 0)), V.Y(my + uy * 0.3 + (mode === 'cells' && !bd ? (ux > 0 ? k : ux < 0 ? -k : 0) : 0)), bd ? '#d04a00' : '#456', bd ? 2.4 : 1, bd ? 6 : 3); }
      }
    }
    g.strokeStyle = INK; g.lineWidth = 1.5; path(g, V, sh.pts); g.stroke();
    // the boundary integral of the staircase: (1/2) sum (x dy - y dx) over boundary edges
    let bsum = 0; for (const [i, j] of cells.values()) { const x0 = i * d, y0 = j * d, ed = [[[x0, y0], [x0 + d, y0], [i, j - 1]], [[x0 + d, y0], [x0 + d, y0 + d], [i + 1, j]], [[x0 + d, y0 + d], [x0, y0 + d], [i, j + 1]], [[x0, y0 + d], [x0, y0], [i - 1, j]]];
      for (const [a, b, nb] of ed) if (!cells.has(key(nb[0], nb[1]))) bsum += (a[0] * b[1] - b[0] * a[1]) / 2; }
    info.innerHTML = `${cells.size} cells of ${(d * d).toFixed(3)} cm² each: cells add up to <b>${(cells.size * d * d).toFixed(3)}</b> cm². The boundary integral ½∮(x dy − y dx) of the cell outline: <b>${bsum.toFixed(3)}</b> cm². Blob area: ${sh.area.toFixed(3)} cm².`;
  };
  for (const [m, t] of [['cells', 'Every cell has its own loop'], ['cancel', 'Cancel the inner edges']]) { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { mode = m; draw(); }; bar.appendChild(b); }
  slider(bar, 'cells across', 3, 24, 1, N, v => { N = v; draw(); }); draw();
}

// 2 ---------------------------------------------------------------------------------
export function figField(el) {
  const cfg = { ...P.DEF.polar }, { c, g, w, h } = mk(el, 640, 400), V = view(w, h, 0, -2, 9.2); let T = [6, 3], hh = 2;
  const info = out(el), I = P.makeInst(cfg);
  const draw = () => {
    g.fillStyle = BG; g.fillRect(0, 0, w, h); I.place(T);
    for (let x = -32; x <= 32; x += 2.2) for (let y = -20; y <= 20; y += 2.2) { const f = P.fieldAt(cfg, [x, y]); if (f) arrow(g, V.X(x), V.Y(y), V.X(x + 1.5 * f.F[0]), V.Y(y + 1.5 * f.F[1]), '#2a7a4a', 1, 4); }
    g.strokeStyle = '#aaa'; for (const d of [3, 23]) { g.beginPath(); g.arc(V.X(cfg.pole[0]), V.Y(cfg.pole[1]), d * 9.2, 0, 7); g.stroke(); }
    const S = I.S; g.lineWidth = 4; g.strokeStyle = '#3b82c4'; g.beginPath(); g.moveTo(V.X(cfg.pole[0]), V.Y(cfg.pole[1])); g.lineTo(V.X(S.E[0]), V.Y(S.E[1])); g.stroke();
    g.strokeStyle = '#e8a43a'; g.beginPath(); g.moveTo(V.X(S.E[0]), V.Y(S.E[1])); g.lineTo(V.X(S.T[0]), V.Y(S.T[1])); g.stroke();
    g.fillStyle = '#555'; g.beginPath(); g.arc(V.X(cfg.pole[0]), V.Y(cfg.pole[1]), 7, 0, 7); g.fill(); g.fillStyle = '#d1218a'; g.beginPath(); g.arc(V.X(T[0]), V.Y(T[1]), 7, 0, 7); g.fill();
    const f = P.fieldAt(cfg, T); arrow(g, V.X(T[0]), V.Y(T[1]), V.X(T[0] + 3 * f.F[0]), V.Y(T[1] + 3 * f.F[1]), '#f2a900', 3, 9);
    const sq = [[T[0] - hh / 2, T[1] - hh / 2], [T[0] + hh / 2, T[1] - hh / 2], [T[0] + hh / 2, T[1] + hh / 2], [T[0] - hh / 2, T[1] + hh / 2]];
    g.strokeStyle = '#d04a00'; g.lineWidth = 2; path(g, V, sq); g.stroke();
    let circ = 0; for (let k = 0; k < 4; k++) { const a = sq[k], b = sq[(k + 1) % 4]; for (let i = 0; i < 200; i++) { const t = (i + 0.5) / 200, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], F = P.fieldAt(cfg, q); if (F) circ += (F.F[0] * (b[0] - a[0]) + F.F[1] * (b[1] - a[1])) / 200; } }
    info.innerHTML = `φ = ${(f.phi * 180 / Math.PI).toFixed(1)}°. Circulation of F round the orange square (side ${hh.toFixed(1)} cm): <b>${circ.toFixed(5)}</b>. Area / L = ${(hh * hh / cfg.L).toFixed(5)}. Curl = circulation / area = <b>${(circ / (hh * hh)).toFixed(5)}</b>; 1/L = ${(1 / cfg.L).toFixed(5)}.`;
  };
  const move = e => { const r = c.getBoundingClientRect(), p = [V.x((e.clientX - r.left) / r.width * w), V.y((e.clientY - r.top) / r.height * h)]; T = P.ik(cfg, p).T; draw(); };
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); move(e); c.onpointermove = move; }; c.onpointerup = () => { c.onpointermove = null; };
  slider(el, 'test square side', 0.5, 4, 0.1, hh, v => { hh = v; draw(); }, v => v.toFixed(1) + ' cm'); draw();
}

// 3 ---------------------------------------------------------------------------------
export function figSweep(el) {
  const cfg = { ...P.DEF.polar }, sh = P.makeShape('lake'), { c, g, w, h } = mk(el, 640, 400), V = view(w, h, -1, -0.5, 14.5), info = out(el);
  const draw = t => {
    const I = P.makeInst(cfg), R = P.makeRunner(sh.pts, {}); I.place(R.at(0)); I.reset(sh.ref); g.fillStyle = BG; g.fillRect(0, 0, w, h);
    const N = 400, n = Math.round(N * t); let prev = [I.S.E.slice(), I.S.T.slice()], sw = 0; const Etr = [I.S.E.slice()];
    for (let k = 1; k <= n; k++) { const s0 = I.swept(); I.moveTo(R.at(R.total * k / N), 0.05); const d = I.swept() - s0, [E0, T0] = prev, E = I.S.E, T = I.S.T;
      g.fillStyle = d >= 0 ? 'rgba(255,164,0,.22)' : 'rgba(31,160,255,.25)'; path(g, V, [E0, T0, T, E]); g.fill(); if (k % 6 === 0) { g.strokeStyle = '#7a4a00'; g.lineWidth = 0.6; path(g, V, [E, T], false); g.stroke(); }
      prev = [E.slice(), T.slice()]; Etr.push(E.slice()); }
    g.strokeStyle = '#0b3d91'; g.lineWidth = 2; path(g, V, sh.pts); g.stroke(); g.strokeStyle = '#3b82c4'; g.lineWidth = 2; path(g, V, Etr, false); g.stroke();
    const S = I.S; g.strokeStyle = '#e8a43a'; g.lineWidth = 4; path(g, V, [S.E, S.T], false); g.stroke(); g.fillStyle = '#d1218a'; g.beginPath(); g.arc(V.X(S.T[0]), V.Y(S.T[1]), 6, 0, 7); g.fill();
    g.fillStyle = '#555'; g.beginPath(); g.arc(V.X(cfg.pole[0]), V.Y(cfg.pole[1]), 6, 0, 7); g.fill();
    const s = I.s, rot = cfg.L * (s - cfg.L / 2) * S.chordPhi;
    info.innerHTML = `swept by the arm so far, L·∫n·dM: <b>${I.swept().toFixed(2)}</b> cm². Rotation term L(s − L/2)Δφ: <b>${rot.toFixed(2)}</b> (Δφ = ${(S.dphi * 180 / Math.PI).toFixed(1)}°). Sum: ${(I.swept() + rot).toFixed(2)}. Wheel reading L·roll: <b>${I.reading().toFixed(2)}</b> cm².` + (t > 0.999 ? ` Closed: Δφ is back to 0, the elbow's loop has area ${P.polyArea(Etr).toFixed(2)}, so the reading is the lake's area ${sh.area.toFixed(2)}.` : '');
  };
  slider(el, 'tracer round the lake', 0, 1, 0.0025, 0.55, draw, v => Math.round(v * 100) + '%'); draw(0.55);
}

// 4 ---------------------------------------------------------------------------------
export function figWheel(el) {
  const cfg = { ...P.DEF.polar }, sh = P.makeShape('blob'), { c, g, w, h } = mk(el, 640, 300), info = out(el);
  const run = pts => { const I = P.makeInst(cfg); I.place(pts[0]); I.reset(sh.ref); for (let k = 1; k < pts.length; k += 1) I.moveTo(pts[k], 0.05); return I; };
  const full = run(sh.pts.concat([sh.pts[0]])), open = run(sh.pts.slice(0, 1000)), L = cfg.L;
  const draw = f => {
    g.fillStyle = BG; g.fillRect(0, 0, w, h); const ys = [open.reading(0), open.reading(L), full.reading(0), full.reading(L), 0], lo = Math.min(...ys) - 8, hi = Math.max(...ys) + 8;
    const X = u => 50 + u * (w - 80), Y = v => h - 30 - (v - lo) / (hi - lo) * (h - 50);
    g.strokeStyle = '#999'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(1), Y(0)); g.stroke(); g.fillStyle = INK; g.font = '13px Inter,sans-serif'; g.fillText('wheel position s/L (0 = elbow, 1 = tracer)', 70, h - 8); g.fillText('reading, cm²', 6, 14);
    g.lineWidth = 3; g.strokeStyle = '#d04a00'; g.beginPath(); g.moveTo(X(0), Y(open.reading(0))); g.lineTo(X(1), Y(open.reading(L))); g.stroke(); g.fillText('open path (blob, 40% of the way round)', X(0.05), Y(open.reading(0.05 * L)) - 8);
    g.strokeStyle = '#1b6e3c'; g.beginPath(); g.moveTo(X(0), Y(full.reading(0))); g.lineTo(X(1), Y(full.reading(L))); g.stroke(); g.fillText('closed loop: flat = the area ' + sh.area.toFixed(1), X(0.05), Y(full.reading(0)) - 8);
    g.strokeStyle = '#d1218a'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(f), 10); g.lineTo(X(f), h - 30); g.stroke();
    info.innerHTML = `wheel at s = ${(f * L).toFixed(2)} cm: open path reads <b>${open.reading(f * L).toFixed(2)}</b>, closed loop reads <b>${full.reading(f * L).toFixed(2)}</b> (true area ${sh.area.toFixed(2)}). The open line has slope L·Δφ = ${(L * L * open.S.dphi).toFixed(2)} per unit of s/L.`;
  };
  slider(el, 'wheel position s/L', 0, 1, 0.01, 0.5, draw, v => v.toFixed(2)); draw(0.5);
}

// 5 ---------------------------------------------------------------------------------
export function figZero(el) {
  let cfg = { ...P.INSIDE_CFG }; const sh = P.makeShape('inside'), { c, g, w, h } = mk(el, 640, 400), V = view(w, h, 0, 0, 15), info = out(el);
  const draw = () => {
    g.fillStyle = BG; g.fillRect(0, 0, w, h); const z = P.zeroCircle(cfg), I = P.replay(cfg, sh);
    g.fillStyle = 'rgba(88,180,255,.25)'; path(g, V, sh.pts); g.fill(); g.strokeStyle = '#0b3d91'; g.lineWidth = 2; g.stroke();
    g.strokeStyle = '#d04a00'; g.lineWidth = 3; g.beginPath(); g.arc(V.X(cfg.pole[0]), V.Y(cfg.pole[1]), z.r * 15, 0, 7); g.stroke();
    g.strokeStyle = '#3b82c4'; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.beginPath(); g.arc(V.X(cfg.pole[0]), V.Y(cfg.pole[1]), cfg.a * 15, 0, 7); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#555'; g.beginPath(); g.arc(V.X(cfg.pole[0]), V.Y(cfg.pole[1]), 6, 0, 7); g.fill(); g.fillStyle = INK; g.font = '13px Inter,sans-serif';
    g.fillText('orange: zero circle (radius ' + z.r.toFixed(2) + ' cm)', 10, 18); g.fillText('dashed blue: the path of the elbow (radius a)', 10, 36);
    info.innerHTML = `A = ${sh.area.toFixed(1)} cm². Zero circle area A₀ = π(a² + L² − 2Ls) = <b>${z.area.toFixed(1)}</b> cm². The wheel reads <b>${I.reading().toFixed(1)}</b> cm²; A − A₀ = ${(sh.area - z.area).toFixed(1)} cm². Add A₀ to the reading to get A: ${(I.reading() + z.area).toFixed(1)}.`;
  };
  slider(el, 'tracer arm L', 7, 9, 0.1, cfg.L, v => { cfg = { ...cfg, L: v }; draw(); }, v => v.toFixed(1) + ' cm');
  slider(el, 'wheel position s/L', 0, 1, 0.05, cfg.f, v => { cfg = { ...cfg, f: v }; draw(); }, v => v.toFixed(2)); draw();
}

// 6 ---------------------------------------------------------------------------------
export function figCal(el) {
  let L = 13.26, rw = 1.2, A = 63.62; const info = out(el);
  const draw = () => { const k = P.areaPerTurn(L, rw), t = A / k, d = P.drumReading(t * P.TAU * rw, rw);
    info.innerHTML = `One wheel turn = 2π·r<sub>w</sub>·L = 2π·${rw.toFixed(2)}·${L.toFixed(2)} = <b>${k.toFixed(2)}</b> cm². A shape of ${A.toFixed(1)} cm² turns the wheel ${t.toFixed(4)} times: counter ${d.whole}, drum ${String(d.div).padStart(2, '0')}, vernier ${d.ver}. One drum division = ${(k / 100).toFixed(3)} cm², one vernier step = ${(k / 1000).toFixed(4)} cm².`; };
  slider(el, 'tracer arm L', 4, 30, 0.01, L, v => { L = v; draw(); }, v => v.toFixed(2) + ' cm');
  slider(el, 'wheel radius r_w', 0.3, 2, 0.05, rw, v => { rw = v; draw(); }, v => v.toFixed(2) + ' cm');
  slider(el, 'area of the shape', 5, 400, 0.5, A, v => { A = v; draw(); }, v => v.toFixed(1) + ' cm²'); draw();
}
