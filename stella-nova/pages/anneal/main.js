// ============================================================================
//  Anneal  ·  main.js — the five figures and the saver hook
// ----------------------------------------------------------------------------
//  Figure 1  input space of one u8 operation under a precondition (mir.js OPS)
//  Figure 2  the six stages of `cargo anneal verify` (data.js STAGES)
//  Figure 3  toy verifier: Rust, MIR, stepping, exhaustive check (mir.js)
//  Figure 4  attacks against the gates (audit.js)
//  Figure 5  lines of code by trust zone (data.js ZONES)
//  The saver hook shows Figure 1's grid alone and sweeps it.
//
//  grep -n: "function space"  "function pipeline"  "function toy"
//           "function gates"  "function zones"  "function profiles"
//           "window.snSaver"
// ============================================================================
import { REPO, LINKS, STAGES, TCB, ZONES, PROFILES, TAINT } from './data.js';
import { OPS, CELL, classifyOp, PROGRAMS, mirLines, start, step, verify } from './mir.js';
import { GATES, ATTACKS, judge, defaults } from './audit.js';

const $ = id => document.getElementById(id);
const DPR = () => Math.min(2, window.devicePixelRatio || 1);
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const fmtN = n => n.toLocaleString('en-US');

// colours of Figure 1 cells, as [r, g, b]
export const CELL_RGB = [[78, 201, 140], [255, 84, 84], [58, 74, 104], [16, 20, 27], [240, 176, 74]];

function seg(el, items, on, pick) {
  el.innerHTML = items.map((t, i) => `<button type="button" class="${i === on ? 'on' : ''}" data-i="${i}">${t}</button>`).join('');
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    [...el.children].forEach(c => c.classList.toggle('on', c === b));
    pick(+b.dataset.i);
  };
}

// ── header ──
function header() {
  $('byline').textContent = `${REPO.owner}. Version ${REPO.version} (${REPO.stage}), read at commit ${REPO.commit}, ${REPO.commitDate}. ${REPO.licence}.`;
  $('links').innerHTML = [['repo', 'Repository'], ['site', 'anneal.rs'], ['trust', 'How Anneal earns trust'], ['alpha', 'Alpha guide'], ['principles', 'Principles']]
    .map(([k, l]) => `<a href="${LINKS[k]}" target="_blank" rel="noopener">${l}</a>`).join('');
  for (const a of document.querySelectorAll('a[data-link]')) { a.href = LINKS[a.dataset.link]; a.target = '_blank'; a.rel = 'noopener'; }
}

// ── Figure 1: input space ───────────────────────────────────────────────────
const sp = { op: 0, spec: 0, res: null, img: null, reveal: 256 };
const off = typeof document !== 'undefined' ? document.createElement('canvas') : null;

function spaceImage() {
  off.width = 256; off.height = 256;
  const g = off.getContext('2d'), id = g.createImageData(256, 256), c = sp.res.cells;
  for (let i = 0; i < 65536; i++) {
    const row = i >> 8, rgb = row < sp.reveal ? CELL_RGB[c[i]] : [10, 13, 18];
    id.data[4 * i] = rgb[0]; id.data[4 * i + 1] = rgb[1]; id.data[4 * i + 2] = rgb[2]; id.data[4 * i + 3] = 255;
  }
  g.putImageData(id, 0, 0);
}

function drawSpace(cv, cover) {
  const w = cv.clientWidth, h = cv.clientHeight, d = DPR();
  if (!w || !h) return;
  if (cv.width !== Math.round(w * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
  const g = cv.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0);
  g.fillStyle = '#06080b'; g.fillRect(0, 0, w, h);
  const s = cover ? Math.max(w, h) / 256 : Math.min(w, h) / 256;
  const x0 = (w - 256 * s) / 2, y0 = (h - 256 * s) / 2;
  g.imageSmoothingEnabled = false;
  g.drawImage(off, x0, y0, 256 * s, 256 * s);
  const f = sp.res.first;
  if (f && sp.reveal > f[1]) {
    g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.arc(x0 + (f[0] + 0.5) * s, y0 + (f[1] + 0.5) * s, Math.max(7, 3 * s), 0, 7); g.stroke();
  }
  return { x0, y0, s };
}

function space() {
  const cv = $('spCanvas');
  const redo = () => {
    const op = OPS[sp.op];
    sp.res = classifyOp(op, sp.spec);
    spaceImage(); sp.geo = drawSpace(cv, false);
    $('spSig').textContent = op.sig;
    $('spDoc').textContent = op.doc;
    const n = sp.res.n, f = sp.res.first;
    const rows = [['allowed, defined', n[CELL.OK] + n[CELL.PANIC], 'ok'], ['allowed and UB', n[CELL.BUG], 'bug'],
      ['forbidden, but legal', n[CELL.LOST], 'lost'], ['forbidden and UB', n[CELL.DEAD], 'dead']];
    if (op.safe) rows.splice(1, 0, ['of which panic (defined)', n[CELL.PANIC], 'panic']);
    $('spNums').innerHTML = rows.map(r => `<tr><td><span class="sw ${r[2]}"></span>${r[0]}</td><td>${fmtN(r[1])}</td></tr>`).join('');
    let v;
    if (op.safe) v = '<b class="okc">Safe function:</b> every type-correct pair is legal. The type system alone is the contract.';
    else if (f) v = `<b class="bugc">Proof fails.</b> The precondition admits ${fmtN(n[CELL.BUG])} UB pairs; the first is self = ${f[0]}, rhs = ${f[1]}.`;
    else if (n[CELL.LOST]) v = `<b class="okc">Proof can pass.</b> No UB pair is admitted, but ${fmtN(n[CELL.LOST])} legal pairs are forbidden: callers must prove more than they need to.`;
    else v = '<b class="okc">Exact.</b> The precondition admits every legal pair and no UB pair.';
    $('spVerdict').innerHTML = v;
  };
  const pickOp = i => {
    sp.op = i; sp.spec = 0;
    seg($('spSpec'), OPS[i].specs.map(s => `<code>${esc(s[0])}</code>`), 0, j => { sp.spec = j; redo(); });
    redo();
  };
  seg($('spOp'), OPS.map(o => o.id === 'strict_div' ? 'strict_div (safe)' : `unchecked_${o.id}`), 0, pickOp);
  pickOp(0);
  cv.addEventListener('pointermove', e => {
    if (!sp.geo) return;
    const r = cv.getBoundingClientRect(), { x0, y0, s } = sp.geo;
    const a = Math.floor((e.clientX - r.left - x0) / s), b = Math.floor((e.clientY - r.top - y0) / s);
    if (a < 0 || a > 255 || b < 0 || b > 255) { $('spTag').textContent = 'self →   rhs ↓'; return; }
    const c = sp.res.cells[b * 256 + a];
    const what = ['allowed, defined', 'allowed, UB', 'forbidden, legal', 'forbidden, UB', 'allowed, panics'][c];
    $('spTag').textContent = `self ${a}, rhs ${b}: ${what}`;
  });
  sp.redraw = () => { sp.geo = drawSpace(cv, false); };
  new ResizeObserver(() => sp.redraw()).observe(cv);
}

// ── Figure 2: pipeline ──────────────────────────────────────────────────────
const ZONE_NAME = { trusted: 'trusted (TCB)', untrusted: 'untrusted, sandboxed', human: 'read by a person', host: 'your build host' };
function pipeline() {
  const row = $('pipeRow');
  row.innerHTML = STAGES.map((s, i) => `<button type="button" class="z-${s.zone}${i === 1 ? ' on' : ''}" data-i="${i}"><span class="n">[${s.n}/6]</span>${s.name}</button>`).join('');
  const show = i => {
    const s = STAGES[i];
    [...row.children].forEach((b, k) => b.classList.toggle('on', k === i));
    $('pipeCard').innerHTML = `<div class="chip z-${s.zone}">${ZONE_NAME[s.zone]}</div><h3>[${s.n}/6] ${s.name}</h3><p>${s.what}</p><p class="out">Produces: ${s.out}</p>`;
  };
  row.onclick = e => { const b = e.target.closest('button'); if (b) show(+b.dataset.i); };
  show(1);
  $('tcbList').innerHTML = TCB.map(t => `<li><b>${t[0]}.</b> ${t[1]}</li>`).join('');
  $('taintList').innerHTML = TAINT.map(t => `<tr><td><code>${t[0]}</code></td><td><code>${t[1]}</code></td></tr>`).join('');
}

// ── Figure 3: toy verifier ──────────────────────────────────────────────────
const ty = { p: 1, spec: 0, args: [200, 100], st: null };
function toy() {
  const P = () => PROGRAMS[ty.p];
  const render = () => {
    const p = P(), st = ty.st, m = mirLines(p);
    $('tyRust').innerHTML = p.rust.map(esc).join('\n');
    const at = st && !st.done ? m.at(st.bb, st.si) : st && st.out && 'bb' in st.out ? m.at(st.out.bb, st.out.si) : -1;
    $('tyMir').innerHTML = m.lines.map((l, i) => `<span class="${i === at ? (st.done ? 'hl bad' : 'hl') : ''}">${esc(l)}</span>`).join('\n');
    $('tyLocals').innerHTML = p.locals.map((l, i) => {
      const v = st ? st.env[i] : undefined;
      const role = i === 0 ? 'return' : i <= p.args.length ? `arg ${p.args[i - 1]}` : 'temp';
      return `<tr><td>_${i}: ${esc(l[1])}<small>${role}</small></td><td>${v === undefined ? '<span class="dim">uninit</span>' : l[1] === 'bool' ? (v ? 'true' : 'false') : v}</td></tr>`;
    }).join('');
    const o = st && st.out;
    $('tyOut').innerHTML = !st ? '' : !o ? `<span class="dim">bb${st.bb}, statement ${st.si} · ${st.steps} steps</span>`
      : o.k === 'ret' ? `<b class="okc">returned ${o.v}</b> after ${st.steps} steps`
      : o.k === 'ub' ? `<b class="bugc">undefined behaviour:</b> ${esc(o.why)}`
      : o.k === 'panic' ? `<b class="panc">panic:</b> ${esc(o.why)}` : `<b class="bugc">refused:</b> ${esc(o.why)}`;
  };
  const reset = () => { ty.st = start(P(), ty.args.slice(0, P().args.length)); render(); };
  const args = () => {
    const p = P();
    $('tyArgs').innerHTML = p.args.map((a, i) => `<label class="ctl"><span class="ctl-l">${a}: u8</span><span class="ctl-row"><input type="range" min="0" max="255" value="${ty.args[i]}" data-i="${i}"><span class="val">${ty.args[i]}</span></span></label>`).join('')
      || (p.refused ? '<span class="dim">a slice argument: no slider</span>' : '<span class="dim">no arguments</span>');
    $('tyArgs').querySelectorAll('input').forEach(inp => inp.oninput = () => {
      ty.args[+inp.dataset.i] = +inp.value; inp.nextElementSibling.textContent = inp.value; reset();
    });
  };
  const pickSpec = j => { ty.spec = j; $('tySpecNote').textContent = P().specs[j][3]; $('tyReceipt').innerHTML = ''; };
  const pickProg = i => {
    ty.p = i;
    seg($('tySpec'), P().specs.map(s => `<code>${esc(s[0])}</code>`), 0, pickSpec);
    pickSpec(0); args(); reset();
  };
  seg($('tyProg'), PROGRAMS.map(p => p.name), ty.p, pickProg);
  pickProg(ty.p);
  $('tyStep').onclick = () => { if (ty.st.done) reset(); else { step(P(), ty.st); render(); } };
  $('tyRun').onclick = () => { if (ty.st.done) reset(); while (!ty.st.done) step(P(), ty.st); render(); };
  $('tyReset').onclick = reset;
  $('tyVerify').onclick = () => {
    const t0 = performance.now(), r = verify(P(), ty.spec), ms = performance.now() - t0;
    $('tyReceipt').innerHTML = receiptHtml(r, ms);
    if (r.cex) { r.cex.args.forEach((v, i) => { ty.args[i] = v; }); args(); reset(); $('tyRun').click(); }
  };
}

export function receiptHtml(r, ms) {
  const head = r.status === 'selected_unit_verified' ? '<span class="card ok">[SCOPED]</span> verified for the selected function'
    : r.status === 'refused' ? '<span class="card bad">[REFUSED]</span> outside the profile: nothing was checked'
    : '<span class="card bad">[FAIL]</span> the specification does not hold';
  const lines = [
    `scope        selected_unit  roots: ["${r.program}"]`,
    `spec         ${r.spec}`,
    `status       ${r.status}`,
    `inputs       ${fmtN(r.checked)} run, ${fmtN(r.excluded)} excluded by the precondition`,
  ];
  if (r.cex) lines.push(`counterexample  (${r.cex.args.join(', ')}): ${r.cex.why}`);
  if (r.why) lines.push(`why          ${r.why}`);
  lines.push('assumptions  toy MIR semantics (this page) · u8 domain enumerated · no kernel');
  return `<div class="rc-head">${head}${ms != null ? `<small>${ms.toFixed(0)} ms</small>` : ''}</div><pre>${lines.map(esc).join('\n')}</pre>`;
}

// ── Figure 4: gates ─────────────────────────────────────────────────────────
const gt = { active: defaults(), flags: { sorry: false, unsandboxed: false }, sel: 'weak' };
function gates() {
  const draw = () => {
    $('gtGates').innerHTML = GATES.map(g => `<label class="chk gate${g.opt ? ' opt' : ''}" title="${esc(g.note)}"><input type="checkbox" data-g="${g.id}" ${gt.active[g.id] ? 'checked' : ''}${g.id === 'box' && gt.flags.unsandboxed ? ' disabled' : ''}> ${g.name}</label>`).join('');
    const head = `<tr><th>attack</th><th>where</th>${GATES.map(g => `<th title="${esc(g.name)}">${g.short}</th>`).join('')}<th>result</th></tr>`;
    let falseN = 0;
    const body = ATTACKS.map(a => {
      const j = judge(a, gt.active, gt.flags);
      if (j.kind === 'false') falseN++;
      const cells = GATES.map(g => {
        const c = a.caught.includes(g.id);
        return `<td class="${c ? (gt.active[g.id] ? 'hit' : 'miss') : ''}">${c ? (gt.active[g.id] ? '●' : '○') : ''}</td>`;
      }).join('');
      const res = { pass: '<span class="okc">passes</span>', stopped: '<span class="okc">stopped</span>', tainted: '<span class="panc">TAINTED</span>',
        false: a.weak ? '<span class="bugc">empty claim passes</span>' : '<span class="bugc">false claim passes</span>' }[j.kind];
      return `<tr data-a="${a.id}" class="${a.id === gt.sel ? 'sel' : ''}"><td>${a.name}</td><td class="dim">${a.where}</td>${cells}<td>${res}</td></tr>`;
    }).join('');
    $('gtTable').innerHTML = head + body;
    $('gtSum').innerHTML = falseN ? `<b class="bugc">${falseN} of ${ATTACKS.length - 1} attacks get a clean receipt.</b> A green check that is wrong is worse than no check.`
      : `<b class="okc">Every attack is stopped or marked.</b>`;
    const a = ATTACKS.find(x => x.id === gt.sel);
    $('gtCode').textContent = a.code;
    $('gtTell').textContent = a.tell;
  };
  $('gtGates').onchange = e => { const g = e.target.dataset.g; if (g) { gt.active[g] = e.target.checked; draw(); } };
  $('gtTable').onclick = e => { const tr = e.target.closest('tr[data-a]'); if (tr) { gt.sel = tr.dataset.a; draw(); } };
  $('gtSorry').onchange = e => { gt.flags.sorry = e.target.checked; draw(); };
  $('gtUnbox').onchange = e => { gt.flags.unsandboxed = e.target.checked; gt.active.box = !e.target.checked; draw(); };
  $('gtReset').onclick = () => { gt.active = defaults(); gt.flags = { sorry: false, unsandboxed: false }; $('gtSorry').checked = $('gtUnbox').checked = false; draw(); };
  draw();
}

// ── Figure 5: lines by zone ─────────────────────────────────────────────────
function zones() {
  const max = Math.max(...ZONES.map(z => z.lines));
  $('zoneBars').innerHTML = ZONES.map(z => `<div class="zb"><div class="zl">${z.label}</div><div class="zt"><div class="zf z-${z.zone}" style="width:${(100 * z.lines / max).toFixed(1)}%"></div><span>${fmtN(z.lines)}</span></div></div>`).join('');
}

function profiles() {
  $('profiles').innerHTML = PROFILES.map(p => `<div class="prof"><h3>${p.name}</h3><div class="pc"><div><div class="ph okc">admitted</div><ul>${p.yes.map(x => `<li>${x}</li>`).join('')}</ul></div><div><div class="ph bugc">refused / missing</div><ul>${p.no.map(x => `<li>${x}</li>`).join('')}</ul></div></div></div>`).join('');
}

// ── saver: Figure 1 alone, sweeping ─────────────────────────────────────────
let saverTimer = 0, saverRaf = 0;
window.snSaver = {
  enter(opts = {}) {
    document.documentElement.classList.add('an-saver');
    const cv = $('spCanvas');
    let k = Math.abs(Math.floor(opts.seed ?? Math.random() * 1e6));
    const order = [0, 1, 3, 2];   // operations that have a UB region
    const shot = () => {
      const op = order[k % 4], specs = OPS[op].specs.length;
      sp.op = op; sp.spec = (k >> 2) % specs;
      sp.res = classifyOp(OPS[op], sp.spec); sp.reveal = 0; k++;
      const t0 = performance.now(), dur = 4200;
      cancelAnimationFrame(saverRaf);
      const tick = now => {
        sp.reveal = Math.min(256, Math.round(256 * (now - t0) / dur));
        spaceImage(); drawSpace(cv, true);
        if (sp.reveal < 256) saverRaf = requestAnimationFrame(tick);
      };
      saverRaf = requestAnimationFrame(tick);
      saverTimer = setTimeout(shot, dur + 3000 + 4000 * (opts.calm ?? 0.5));
    };
    shot();
    return { canvas: cv, warmupMs: 400 };
  },
  exit() {
    clearTimeout(saverTimer); cancelAnimationFrame(saverRaf);
    document.documentElement.classList.remove('an-saver');
    sp.reveal = 256;
    $('spOp').children[0].click();
  },
};

header();
space();
pipeline();
toy();
gates();
zones();
profiles();
