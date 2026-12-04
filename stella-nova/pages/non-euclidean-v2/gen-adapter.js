// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  gen-adapter.js - the page's door to the generator
// ----------------------------------------------------------------------------
//  makeEstate(theme, seed) -> { W, meta }   (the shape of gen/estate.js, see
//  CONTRACT.md). It dynamic-imports ./gen/estate.js. If that fails (the
//  generator has not landed, or throws), it wraps a v1 space (buildSpace) in
//  the same shape and logs a console warning. status.real says which ran.
//    THEMES        [[key, label]] for the picker (same four keys as gen/themes.js)
//    joinInfo(key) { name, why } for the estate panel (JOINS if loaded)
//    describeCycle(c)  one line for a holonomy cycle
//    roomAt(meta, p)   index of the room whose slot holds the point p
//  grep -n targets: export async function makeEstate  function wrapV1
//    export function joinInfo  export function describeCycle  export function roomAt
// ============================================================================
import { buildSpace } from '../non-euclidean/spaces.js';
import { PF } from '../non-euclidean/world.js';

export const THEMES = [['monastery', 'Monastery'], ['baths', 'Baths'], ['brutalist', 'Brutalist'], ['rooftops', 'Rooftops']];
export const status = { real: false, note: '' };

// the v1 space that stands in for each theme; the seed picks one of them
const STAND_IN = {
  monastery: ['pocket-hut', 'mirror-hall', 'pillar-rooms'],
  baths: ['endless-hall', 'droste-room', 'quarter-turn'],
  brutalist: ['unequal-tunnels', 'penrose-stairs', 'three-corners'],
  rooftops: ['shrink-gates', 'labyrinth', 'portal-yard'],
};
const FALLBACK_JOINS = {
  door: { name: 'Door', why: 'Two rooms far apart share one doorway.' },
  'quarter-left': { name: 'Quarter turn left', why: 'The door turns a quarter on its own axis: the far room stands on its side.' },
  'quarter-right': { name: 'Quarter turn right', why: 'The same door turned the other way.' },
  shrink: { name: 'Shrinking door', why: 'The far door is smaller, so you come out smaller.' },
  grow: { name: 'Growing door', why: 'The far door is bigger, so you come out bigger.' },
  mirror: { name: 'Mirror door', why: 'The map through this door is a reflection.' },
  loop: { name: 'Endless room', why: 'A door opens onto another part of the same room.' },
};
let JOINS = null;

const num = v => Number.isFinite(v);
export function validEstate(e) {
  if (!e || !e.W || !e.meta) return false;
  const { W, meta } = e;
  return Array.isArray(W.prims) && W.prims.length > 0 && Array.isArray(W.portals) && Array.isArray(W.mats) && Array.isArray(W.lights)
    && W.spawn && W.spawn.p.every(num) && Array.isArray(meta.rooms) && Array.isArray(meta.edges) && !!meta.holonomies;
}

function classify(P, Q) {
  if (P.flags & PF.MIRROR) return 'mirror';
  if (P.dest === P.id || Q === P) return 'loop';
  if (Math.abs(P.twist || 0) > 0.1) return P.twist > 0 ? 'quarter-left' : 'quarter-right';
  if (P.s > 1.05) return 'grow';
  if (P.s < 0.95) return 'shrink';
  return 'door';
}
function wrapV1(theme, seed) {
  const list = STAND_IN[theme] || STAND_IN.monastery;
  const key = list[Math.abs(seed | 0) % list.length];
  const W = buildSpace(key, seed, { dress: true });
  const sp = W.spawn.p;
  const edges = [];
  for (const P of W.portals) {
    if (P.dest < 0 || P.dest < P.id) continue;
    const Q = W.portals[P.dest];
    edges.push({ a: 0, b: 0, join: classify(P, Q), A: P, B: Q });
  }
  const meta = { theme, seed, attempts: 1, fallback: true, v1Key: key,
    rooms: [{ i: 0, furn: W.name, centre: [sp[0], 0, sp[2]], w: 0, d: 0, h: 0, open: false }],
    spawnRoom: 0, edges, holonomies: { cycles: [], connected: true } };
  return { W, meta };
}

export async function makeEstate(theme, seed) {
  seed = seed | 0;
  try {
    const [est, jm] = await Promise.all([import('./gen/estate.js'), import('./gen/joins.js').catch(() => null)]);
    if (jm && jm.JOINS) JOINS = jm.JOINS;
    const out = est.generateEstate({ theme, seed });
    if (!validEstate(out)) throw new Error('generateEstate returned no valid { W, meta }');
    status.real = true; status.note = '';
    return out;
  } catch (e) {
    status.real = false; status.note = String(e && e.message || e);
    console.warn('[non-euclidean-v2] estate generator unavailable, using a v1 space:', status.note);
    return wrapV1(theme, seed);
  }
}

export function joinInfo(key) {
  const j = (JOINS && JOINS[key]) || FALLBACK_JOINS[key];
  return j ? { name: j.name, why: j.why } : { name: key, why: '' };
}
const deg = r => Math.round(r * 180 / Math.PI);
export function describeCycle(c) {
  const bits = [];
  if (c.mirror) bits.push('mirrored');
  if (num(c.angle) && c.angle > 1e-3) bits.push('turned ' + deg(c.angle) + '°');
  if (num(c.scale) && Math.abs(c.scale - 1) > 1e-4) bits.push('scaled ×' + c.scale.toFixed(2));
  if (num(c.shift) && c.shift > 1e-3) bits.push('moved ' + c.shift.toFixed(1) + ' m');
  return (c.trivial || !bits.length) ? 'comes back unchanged' : 'comes back ' + bits.join(', ');
}
// the room that holds point p (slot grid: nearest centre in x and z)
export function roomAt(meta, p) {
  let best = -1, bd = Infinity;
  for (const r of meta.rooms) {
    const d = Math.hypot(p[0] - r.centre[0], p[2] - r.centre[2]);
    if (d < bd) { bd = d; best = r.i; }
  }
  return best;
}
