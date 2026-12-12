// ============================================================================
//  Anneal  ·  mir.js — our toy: u8 input spaces, a toy MIR, a toy verifier
// ----------------------------------------------------------------------------
//  Nothing here is Anneal code. It is a small model of the ideas, written
//  for this page.
//
//  OPS (Figure 1): five u8 operations of Rust's standard library and, for
//  each one, the exact set of (self, rhs) pairs that is undefined behaviour,
//  plus candidate preconditions. classifyOp() sorts all 65,536 pairs.
//
//  PROGRAMS (Figure 3): seven small Rust functions of our own and their MIR,
//  written by hand in the shape rustc prints at -Zmir-opt-level=0. run()
//  executes one call; verify() checks a specification against every input
//  of the u8 domain (at most 65,536 runs). Anneal proves a theorem for all
//  inputs instead and asks Lean's kernel to check the proof; the toy simply
//  tries them all, which works only because u8 is small.
//
//  grep -n: "export const OPS"  "export function classifyOp"
//           "export const PROGRAMS"  "export function run"
//           "export function verify"  "export function mirLines"
// ============================================================================

// ── Figure 1: input spaces ──────────────────────────────────────────────────
// ub(a, b): true when the call is undefined behaviour. panic(a, b): defined
// but panics. specs: [text, predicate]; the first is always `true`.
export const OPS = [
  { id: 'div_exact', sig: 'unsafe fn unchecked_div_exact(self, rhs: u8) -> u8',
    doc: 'UB when rhs == 0 or self % rhs != 0.',
    ub: (a, b) => b === 0 || a % b !== 0,
    specs: [['true', () => true], ['rhs != 0', (a, b) => b !== 0],
      ['rhs != 0 && self % rhs == 0', (a, b) => b !== 0 && a % b === 0], ['rhs == 1', (a, b) => b === 1]] },
  { id: 'add', sig: 'unsafe fn unchecked_add(self, rhs: u8) -> u8',
    doc: 'UB when self + rhs > u8::MAX.',
    ub: (a, b) => a + b > 255,
    specs: [['true', () => true], ['self < 128 && rhs < 128', (a, b) => a < 128 && b < 128],
      ['self as u16 + rhs as u16 <= 255', (a, b) => a + b <= 255], ['self <= 255 - rhs + 1', (a, b) => a <= 256 - b]] },
  { id: 'shl', sig: 'unsafe fn unchecked_shl(self, rhs: u32) -> u8',
    doc: 'UB when rhs >= 8, the bit width of u8.',
    ub: (a, b) => b >= 8,
    specs: [['true', () => true], ['rhs <= 8', (a, b) => b <= 8], ['rhs < 8', (a, b) => b < 8], ['rhs < 4', (a, b) => b < 4]] },
  { id: 'sub', sig: 'unsafe fn unchecked_sub(self, rhs: u8) -> u8',
    doc: 'UB when rhs > self.',
    ub: (a, b) => b > a,
    specs: [['true', () => true], ['self >= rhs', (a, b) => a >= b], ['self > rhs', (a, b) => a > b], ['rhs == 0', (a, b) => b === 0]] },
  { id: 'strict_div', sig: 'fn strict_div(self, rhs: u8) -> u8', safe: true,
    doc: 'Safe: never UB. Panics when rhs == 0, which is defined behaviour.',
    ub: () => false, panic: (a, b) => b === 0,
    specs: [['true', () => true]] },
];

// Cell classes for Figure 1.
export const CELL = { OK: 0, BUG: 1, LOST: 2, DEAD: 3, PANIC: 4 };

// Sort every (a, b) in u8 x u8 (or b < nb for a narrower view).
// OK: allowed and defined. BUG: allowed by the spec and UB (the proof must
// fail). LOST: defined but the spec forbids it (callers lose a legal input).
// DEAD: UB and forbidden (the spec does its job). PANIC: allowed, defined,
// panics.
export function classifyOp(op, specIdx) {
  const pre = op.specs[specIdx][1];
  const cells = new Uint8Array(65536);
  const n = [0, 0, 0, 0, 0];
  let first = null;
  for (let b = 0; b < 256; b++) for (let a = 0; a < 256; a++) {
    const ub = op.ub(a, b), ok = pre(a, b);
    let c;
    if (ok && ub) { c = CELL.BUG; if (!first) first = [a, b]; }
    else if (ok) c = op.panic && op.panic(a, b) ? CELL.PANIC : CELL.OK;
    else c = ub ? CELL.DEAD : CELL.LOST;
    cells[b * 256 + a] = c; n[c]++;
  }
  return { cells, n, first };
}

// ── Figure 3: a toy MIR ─────────────────────────────────────────────────────
// Operand: { l: i } a local, { c: v, ty } a constant.
// Rvalue:  { k: 'use', a } | { k: 'bin', op, a, b } | { k: 'cast', a, ty }
// Term:    { k: 'goto', t } | { k: 'switch', on, cases: [[v, bb]], other }
//          { k: 'assert', cond, expected, msg, t } | { k: 'return' }
// Locals: _0 is the return place, _1.._n the arguments.
const L = i => ({ l: i }), C = (c, ty = 'u8') => ({ c, ty });
const asg = (dst, rv) => ({ dst, rv });

const MAX = { u8: 255, u32: 4294967295, u64: Number.MAX_SAFE_INTEGER, bool: 1 };

// Each op returns { v } or { ub: why }. Profile v1 with overflow checks off:
// plain Add, Sub and Mul wrap; the *Unchecked forms are UB on overflow.
function binop(op, x, y, ty) {
  const m = MAX[ty] + 1;
  switch (op) {
    case 'Add': return { v: (x + y) % m };
    case 'Sub': return { v: ((x - y) % m + m) % m };
    case 'AddUnchecked': return x + y > MAX[ty] ? { ub: `${x} + ${y} overflows ${ty}` } : { v: x + y };
    case 'SubUnchecked': return y > x ? { ub: `${x} - ${y} overflows ${ty}` } : { v: x - y };
    case 'ShlUnchecked': return y >= 8 ? { ub: `shift by ${y} >= 8 bits` } : { v: (x << y) & 255 };
    case 'Shr': return { v: x >> (y & 7) };
    case 'Div': return y === 0 ? { ub: 'division by zero' } : { v: Math.floor(x / y) };
    case 'BitAnd': return { v: x & y };
    case 'Eq': return { v: x === y ? 1 : 0, ty: 'bool' };
    case 'Ne': return { v: x !== y ? 1 : 0, ty: 'bool' };
    case 'Lt': return { v: x < y ? 1 : 0, ty: 'bool' };
  }
  return { unsupported: op };
}

// The programs. rust: the source as shown. specs: [text, pre, post, note].
export const PROGRAMS = [
  { id: 'zero', name: 'zero', args: [], ret: 'u64',
    rust: ['pub fn zero() -> u64 {', '    0', '}'],
    locals: [['_0', 'u64']],
    blocks: [{ s: [asg(0, { k: 'use', a: C(0, 'u64') })], t: { k: 'return' } }],
    specs: [['ensures result == 0', () => true, (r) => r === 0, 'The repository\'s own first example, in our toy.'],
      ['ensures result == 1', () => true, (r) => r === 1, 'A wrong specification fails too.']] },
  { id: 'mid_unchecked', name: 'mid', args: ['a', 'b'], ret: 'u8',
    rust: ['pub unsafe fn mid(a: u8, b: u8) -> u8 {', '    unsafe { a.unchecked_add(b) } / 2', '}'],
    locals: [['_0', 'u8'], ['_1', 'u8'], ['_2', 'u8'], ['_3', 'u8']],
    blocks: [{ s: [asg(3, { k: 'bin', op: 'AddUnchecked', a: L(1), b: L(2) }), asg(0, { k: 'bin', op: 'Div', a: L(3), b: C(2) })], t: { k: 'return' } }],
    specs: [['ensures result == (a + b) / 2', () => true, (r, a, b) => r === Math.floor((a + b) / 2), 'No precondition: the proof must fail on an overflow.'],
      ['requires a as u16 + b as u16 <= 255', (a, b) => a + b <= 255, (r, a, b) => r === Math.floor((a + b) / 2), 'The precondition keeps every caller inside the defined region.']] },
  { id: 'mid_safe', name: 'mid_safe', args: ['a', 'b'], ret: 'u8',
    rust: ['pub fn mid_safe(a: u8, b: u8) -> u8 {', '    a / 2 + b / 2 + (a & b & 1)', '}'],
    locals: [['_0', 'u8'], ['_1', 'u8'], ['_2', 'u8'], ['_3', 'u8'], ['_4', 'u8'], ['_5', 'u8'], ['_6', 'u8'], ['_7', 'u8']],
    blocks: [{ s: [asg(3, { k: 'bin', op: 'Div', a: L(1), b: C(2) }), asg(4, { k: 'bin', op: 'Div', a: L(2), b: C(2) }),
      asg(5, { k: 'bin', op: 'Add', a: L(3), b: L(4) }), asg(6, { k: 'bin', op: 'BitAnd', a: L(1), b: L(2) }),
      asg(7, { k: 'bin', op: 'BitAnd', a: L(6), b: C(1) }), asg(0, { k: 'bin', op: 'Add', a: L(5), b: L(7) })], t: { k: 'return' } }],
    specs: [['ensures result == (a as u16 + b as u16) / 2', () => true, (r, a, b) => r === Math.floor((a + b) / 2), 'No precondition needed: every u8 pair is safe and correct.'],
      ['ensures result == (a + b + 1) / 2', () => true, (r, a, b) => r === Math.floor((a + b + 1) / 2), 'Rounds up: the code rounds down, so this one fails.']] },
  { id: 'div', name: 'div', args: ['a', 'b'], ret: 'u8',
    rust: ['pub fn div(a: u8, b: u8) -> u8 {', '    a / b', '}'],
    locals: [['_0', 'u8'], ['_1', 'u8'], ['_2', 'u8'], ['_3', 'bool']],
    blocks: [{ s: [asg(3, { k: 'bin', op: 'Eq', a: L(2), b: C(0) })], t: { k: 'assert', cond: L(3), expected: 0, msg: 'attempt to divide by zero', t: 1 } },
      { s: [asg(0, { k: 'bin', op: 'Div', a: L(1), b: L(2) })], t: { k: 'return' } }],
    specs: [['ensures result == a / b', () => true, (r, a, b) => r === Math.floor(a / b), 'At b = 0 the Assert panics. In Profile v1 a reachable panic fails closed.'],
      ['requires b != 0', (a, b) => b !== 0, (r, a, b) => r === Math.floor(a / b), 'With b != 0 the Assert always passes.']] },
  { id: 'div_or_zero', name: 'div_or_zero', args: ['a', 'b'], ret: 'u8',
    rust: ['pub fn div_or_zero(a: u8, b: u8) -> u8 {', '    if b == 0 { 0 } else { a / b }', '}'],
    locals: [['_0', 'u8'], ['_1', 'u8'], ['_2', 'u8'], ['_3', 'bool'], ['_4', 'bool']],
    blocks: [{ s: [asg(3, { k: 'bin', op: 'Eq', a: L(2), b: C(0) })], t: { k: 'switch', on: L(3), cases: [[0, 2]], other: 1 } },
      { s: [asg(0, { k: 'use', a: C(0) })], t: { k: 'goto', t: 4 } },
      { s: [asg(4, { k: 'bin', op: 'Eq', a: L(2), b: C(0) })], t: { k: 'assert', cond: L(4), expected: 0, msg: 'attempt to divide by zero', t: 3 } },
      { s: [asg(0, { k: 'bin', op: 'Div', a: L(1), b: L(2) })], t: { k: 'goto', t: 4 } },
      { s: [], t: { k: 'return' } }],
    specs: [['ensures result * b <= a', () => true, (r, a, b) => r * b <= a, 'The branch keeps the Assert from ever failing.'],
      ['ensures result <= a && (b == 0 || result == a / b)', () => true, (r, a, b) => r <= a && (b === 0 || r === Math.floor(a / b)), 'A stronger specification, still true.']] },
  { id: 'shl', name: 'shl', args: ['x', 's'], ret: 'u8',
    rust: ['pub unsafe fn shl(x: u8, s: u8) -> u8 {', '    unsafe { x.unchecked_shl(s as u32) }', '}'],
    locals: [['_0', 'u8'], ['_1', 'u8'], ['_2', 'u8'], ['_3', 'u32']],
    blocks: [{ s: [asg(3, { k: 'cast', a: L(2), ty: 'u32' }), asg(0, { k: 'bin', op: 'ShlUnchecked', a: L(1), b: L(3) })], t: { k: 'return' } }],
    specs: [['requires s <= 8', (x, s) => s <= 8, (r, x, s) => r === ((x << s) & 255), 'Off by one: s = 8 is still UB.'],
      ['requires s < 8', (x, s) => s < 8, (r, x, s) => r === ((x << s) & 255), 'The exact safe region.']] },
  { id: 'first', name: 'first', args: ['xs'], ret: 'u8',
    rust: ['pub fn first(xs: &[u8]) -> u8 {', '    xs[0]', '}'],
    refused: 'Profile v1 refuses references and slices (`&[u8]`). Anneal\'s experimental Profile v2 admits borrowed slices; this toy models only Profile v1, so it refuses, and refusing is the fail-closed answer.',
    locals: [['_0', 'u8'], ['_1', '&[u8]'], ['_2', 'usize'], ['_3', 'bool']],
    mirText: ['bb0: {', '    _2 = PtrMetadata(copy _1);', '    _3 = Lt(const 0_usize, copy _2);', '    assert(move _3, "index out of bounds") -> bb1;', '}', 'bb1: {', '    _0 = copy (*_1)[0 of 1];', '    return;', '}'],
    blocks: [], specs: [['ensures result == xs[0]', () => true, () => true, '']] },
];

function opnd(o, env) { return 'l' in o ? env[o.l] : o.c; }
function fmtOp(o) { return 'l' in o ? `copy _${o.l}` : `const ${o.c}_${o.ty}`; }

// MIR text with a map from (block, stmt) to line number. stmt = s.length is
// the terminator.
export function mirLines(p) {
  if (p.mirText) return { lines: p.mirText, at: () => -1 };
  const lines = [], idx = {};
  lines.push(`fn ${p.name}(${p.args.map((a, i) => `_${i + 1}: ${p.locals[i + 1][1]}`).join(', ')}) -> ${p.ret} {`);
  for (let i = p.args.length + 1; i < p.locals.length; i++) lines.push(`    let mut _${i}: ${p.locals[i][1]};`);
  p.blocks.forEach((blk, bi) => {
    lines.push(`    bb${bi}: {`);
    blk.s.forEach((st, si) => {
      const r = st.rv;
      const rv = r.k === 'use' ? fmtOp(r.a) : r.k === 'cast' ? `move _${r.a.l} as ${r.ty} (IntToInt)` : `${r.op}(${fmtOp(r.a)}, ${fmtOp(r.b)})`;
      idx[`${bi}:${si}`] = lines.length; lines.push(`        _${st.dst} = ${rv};`);
    });
    const t = blk.t;
    const ts = t.k === 'return' ? 'return;' : t.k === 'goto' ? `goto -> bb${t.t};`
      : t.k === 'switch' ? `switchInt(move _${t.on.l}) -> [${t.cases.map(c => `${c[0]}: bb${c[1]}`).join(', ')}, otherwise: bb${t.other}];`
      : `assert(!move _${t.cond.l}, "${t.msg}") -> bb${t.t};`;
    idx[`${bi}:${blk.s.length}`] = lines.length; lines.push(`        ${ts}`);
    lines.push('    }');
  });
  lines.push('}');
  return { lines, at: (b, s) => idx[`${b}:${s}`] ?? -1 };
}

// A machine for stepping. state: { env, bb, si, done, out }
export function start(p, args) {
  const env = new Array(p.locals.length).fill(undefined);
  args.forEach((v, i) => { env[i + 1] = v; });
  if (p.refused) return { env, bb: 0, si: 0, done: true, out: { k: 'refused', why: p.refused }, steps: 0 };
  return { env, bb: 0, si: 0, done: false, out: null, steps: 0 };
}

export function step(p, st) {
  if (st.done) return st;
  st.steps++;
  if (st.steps > 200) { st.done = true; st.out = { k: 'fuel' }; return st; }
  const blk = p.blocks[st.bb];
  if (st.si < blk.s.length) {
    const { dst, rv } = blk.s[st.si];
    let v;
    if (rv.k === 'use') v = opnd(rv.a, st.env);
    else if (rv.k === 'cast') v = opnd(rv.a, st.env);
    else {
      const ty = 'l' in rv.a ? p.locals[rv.a.l][1] : rv.a.ty;   // the left operand's type
      const r = binop(rv.op, opnd(rv.a, st.env), opnd(rv.b, st.env), ty);
      if (r.ub) { st.done = true; st.out = { k: 'ub', why: r.ub, bb: st.bb, si: st.si }; return st; }
      if (r.unsupported) { st.done = true; st.out = { k: 'refused', why: `unsupported ${r.unsupported}` }; return st; }
      v = r.v;
    }
    st.env[dst] = v; st.si++;
    return st;
  }
  const t = blk.t;
  if (t.k === 'return') { st.done = true; st.out = { k: 'ret', v: st.env[0] }; }
  else if (t.k === 'goto') { st.bb = t.t; st.si = 0; }
  else if (t.k === 'switch') {
    const v = opnd(t.on, st.env), hit = t.cases.find(c => c[0] === v);
    st.bb = hit ? hit[1] : t.other; st.si = 0;
  } else if (t.k === 'assert') {
    if (opnd(t.cond, st.env) !== t.expected) { st.done = true; st.out = { k: 'panic', why: t.msg, bb: st.bb, si: st.si }; }
    else { st.bb = t.t; st.si = 0; }
  }
  return st;
}

export function run(p, args) {
  const st = start(p, args);
  while (!st.done) step(p, st);
  return st;
}

// Check spec j of program p on every input of the u8 domain. Returns a toy
// receipt: status, counts, the first counterexample, the assumptions.
export function verify(p, j) {
  const [text, pre, post] = p.specs[j];
  const base = { program: p.name, spec: text, scope: { kind: 'selected_unit', roots: [p.name] } };
  if (p.refused) return { ...base, status: 'refused', why: p.refused, checked: 0, excluded: 0 };
  const n = p.args.length, total = 256 ** n;
  let checked = 0, excluded = 0;
  for (let k = 0; k < total; k++) {
    const args = n === 0 ? [] : n === 1 ? [k] : [k & 255, k >> 8];
    if (!pre(...args)) { excluded++; continue; }
    checked++;
    const st = run(p, args), o = st.out;
    let bad = null;
    if (o.k === 'ub') bad = `undefined behaviour: ${o.why}`;
    else if (o.k === 'panic') bad = `reachable panic: ${o.why}`;
    else if (o.k !== 'ret') bad = o.k;
    else if (!post(o.v, ...args)) bad = `returns ${o.v}, which breaks the specification`;
    if (bad) return { ...base, status: 'failed', checked, excluded, cex: { args, why: bad, out: o } };
  }
  return { ...base, status: 'selected_unit_verified', checked, excluded };
}
