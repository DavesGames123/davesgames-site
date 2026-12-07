// ============================================================================
//  PAGE LAYOUT  ·  pages/pengpt/layout.js — words of ink onto sheets of paper
// ----------------------------------------------------------------------------
//  The model writes one word at a time, each word on a baseline at y = 0 with
//  an x-height of 0.123. This file puts those words on pages: lines, margins,
//  paragraphs, page breaks, and a small seeded drift so that the page does
//  not look typeset. No DOM. tests.mjs runs it in node.
//
//  All lengths are in the units of the model (x-height 0.123).
//
//  API
//    clean(text)         typographic quotes and dashes to the ASCII the model
//                        knows; other characters stay
//    parse(text)         {words, brk}: brk[i] is 0 (same line), 1 (new line)
//                        or 2 (blank line) before word i. Long words are cut.
//    geometry(opts)      the sheet: {W, H, left, right, top, line, lines}
//    new Flow(geo, opts) the cursor. place(points, brk) gives {page, line,
//                        dx, dy} for one word, or null for a word with no ink.
//    bounds(points)      {lo, hi}: the x extent of one word
//    strokesOf(points, dx, dy)   [[x, y], ...] per pen-down run
//    pathD(stroke)       the SVG path data of one stroke
//    rng(seed)           a small seeded generator (mulberry32)
//
//  grep -n targets
//    text cleanup ......... "export function clean"
//    sheet size ........... "export function geometry"
//    line and page wrap ... "place(points, brk)"
// ============================================================================
export const LINE = 0.55;      // baseline pitch (the pitch of the upstream page)
export const SPACE = 0.16;     // gap between words
export const SIT = 0.03;       // the ink sits this far down, on the rule and not over it
export const LONG_WORD = 22;   // characters; a longer word is cut with a hyphen
export const SIZES = { a4: 1.4142, letter: 1.2941 };

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const SWAPS = [[/[‘’‚′]/g, "'"], [/[“”„″]/g, '"'], [/[–—−]/g, '-'],
  [/…/g, '...'], [/[  -  ]/g, ' '], [/[​-‍﻿]/g, ''], [/\r\n?/g, '\n'], [/\t/g, ' ']];
export function clean(text) {
  let s = String(text == null ? '' : text);
  for (const [a, b] of SWAPS) s = s.replace(a, b);
  return s;
}

export function parse(text) {
  const words = [], brk = [];
  let gap = 0;
  for (const row of clean(text).split('\n')) {
    const parts = row.split(/\s+/).filter(Boolean);
    if (!parts.length) { gap = 2; continue; }
    parts.forEach((w, k) => {
      const chars = [...w];
      for (let i = 0; i < chars.length; i += LONG_WORD) {
        const end = i + LONG_WORD < chars.length;
        words.push(chars.slice(i, i + LONG_WORD).join('') + (end ? '-' : ''));
        brk.push(words.length === 1 ? 0 : (k === 0 && i === 0 ? Math.max(gap, 1) : 0));
      }
    });
    gap = 1;
  }
  return { words, brk };
}

export function geometry({ lines = 30, size = 'a4' } = {}) {
  const top = 1.3, bottom = 0.75;
  const H = top + (lines - 1) * LINE + bottom, W = H / (SIZES[size] || SIZES.a4);
  return { W, H, top, line: LINE, lines, left: 0.125 * W, right: 0.05 * W, text: W * (1 - 0.125 - 0.05) };
}

export function bounds(p) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < p.length; i += 3) { if (p[i] < lo) lo = p[i]; if (p[i] > hi) hi = p[i]; }
  return { lo, hi };
}

export class Flow {
  constructor(geo, { wander = 0.5, indent = 0, seed = 1 } = {}) {
    Object.assign(this, { geo, wander, indent, rand: rng(seed * 2654435761), page: 0, line: 0, x: 0, placed: 0 });
    this.margin = 0;
    this.newLine(true);
  }

  // The drift of one line: a small slope, a small offset, a ragged left edge.
  newLine(first) {
    const r = this.rand, w = this.wander;
    this.slope = (r() - 0.5) * 0.012 * w;
    this.rise = (r() - 0.5) * 0.05 * w;
    this.margin = Math.max(-0.08, Math.min(0.16, this.margin * 0.7 + (r() - 0.5) * 0.12 * w));
    if (!first) { this.x = 0; this.line++; }
    if (this.line >= this.geo.lines) { this.line = 0; this.page++; }
  }

  place(points, brk) {
    const r = this.rand, jy = (r() - 0.5) * 0.024 * this.wander, jx = 1 + (r() - 0.5) * 0.5 * this.wander;
    if (!points || !points.length) return null;
    const { lo, hi } = bounds(points), w = hi - lo, g = this.geo;
    if (this.placed) {
      if (brk >= 1) {
        this.newLine();
        if (brk >= 2 && this.line > 0) this.newLine();
        this.x = this.indent;
      } else if (this.x > 0 && this.x + w > g.text - this.margin) this.newLine();
    } else this.x = this.indent;
    const at = { page: this.page, line: this.line, dx: g.left + this.margin + this.x - lo,
      dy: g.top + SIT + this.line * g.line + this.rise + this.slope * this.x + jy };
    this.x += w + SPACE * jx;
    this.placed++;
    return at;
  }
}

export function strokesOf(p, dx = 0, dy = 0) {
  const out = [];
  let cur = null;
  for (let i = 0; i < p.length; i += 3) {
    if (p[i + 2] === 1) { if (!cur) out.push(cur = []); cur.push([p[i] + dx, p[i + 1] + dy]); } else cur = null;
  }
  return out;
}

export function pathD(s, n = s.length) {
  let d = 'M';
  for (let i = 0; i < n; i++) d += (i ? ' L' : '') + s[i][0].toFixed(3) + ' ' + s[i][1].toFixed(3);
  return n === 1 ? d + ' l0.001 0' : d;
}
