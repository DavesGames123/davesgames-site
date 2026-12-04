// ============================================================================
//  NON-EUCLIDEAN WORLDS  ·  spaces.js - premade impossible spaces + labyrinth
// ----------------------------------------------------------------------------
//  Every builder is build(rng) -> World. The rng shuffles sizes, colours and
//  counts, so each Shuffle gives a new copy of the same impossible idea.
//  Rooms that seem joined sit in separate "slots" 400 m apart; portals make
//  the joins. All designs here are our own.
//
//  SPACES (key: idea)
//    pocket-hut      bigger on the inside: a 3 m hut holds a hall
//    endless-hall    a corridor whose far end is its own near end
//    unequal-tunnels two equal tunnels outside, 50 m and 1 m inside
//    shrink-gates    a giant gate shrinks you; a mouse hole grows you back
//    droste-room     the far door opens into the same room at half scale
//    penrose-stairs  four flights up that bring you back to the start
//    three-corners   a square corridor that closes after three right turns
//    mirror-hall     mirror walls as self-linked portals (2, 3, 4 or 6)
//    pillar-rooms    walk round a pillar and arrive in another room
//    quarter-turn    the hall end turns a quarter: the wall becomes the floor
//    portal-yard     an open sandbox for the portal gun
//    labyrinth       seeded random rooms with randomly paired doors
//
//  grep -n targets: export const SPACES  export function buildSpace
//    export function rng  function pal  const B = {  labyrinth(
// ============================================================================
import { World, space, link, mirror, rotY, rotZ, norm, sub, mulv, settleFaces } from './world.js';
import { dressSpace } from './dress.js';

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  const r = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.range = (a, b) => a + (b - a) * r();
  r.int = (a, b) => Math.floor(a + (b - a + 1) * r());
  r.pick = arr => arr[Math.floor(r() * arr.length)];
  r.shuffle = arr => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
  return r;
}

export function hsl(h, s, l) {
  h = ((h % 1) + 1) % 1;
  const f = n => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)];
}
const SLOT = k => [k * 400, 0, 0];
const WARM = [1.25, 1.0, 0.78], COOL = [0.75, 0.9, 1.2];

// a palette for one room: floor, wall, ceil, trim, accent
function pal(W, r, hue = r(), o = {}) {
  const s = o.sat == null ? r.range(0.25, 0.55) : o.sat;
  return {
    floor: W.mat(hsl(hue + 0.05, s * 0.6, r.range(0.32, 0.45)), o.floorPat == null ? r.pick([1, 2, 4]) : o.floorPat),
    wall: W.mat(hsl(hue, s, r.range(0.55, 0.7)), o.wallPat == null ? r.pick([0, 1, 3]) : o.wallPat, { cell: 1 }),
    ceil: W.mat(hsl(hue, s * 0.3, 0.78), 0),
    trim: W.mat(hsl(hue + 0.5, 0.25, 0.25), 0),
    accent: W.mat(hsl(hue + 0.5, 0.7, 0.55), 0, { gloss: 0.6 }),
    lamp: W.mat([1, 0.92, 0.8], 0, { emit: 2.2 }),
  };
}
const lamp = (S, P, p, col = WARM, range = 14) => { S.light(p, col, range); S.sphere([p[0], p[1] + 0.05, p[2]], 0.12, P.lamp, { pflags: 2 }); };

function outdoors(W, r) {
  W.sky = { top: [0.25, 0.45, 0.75], hor: [0.78, 0.84, 0.9], sun: norm([r.range(-0.6, 0.6), 0.75, r.range(0.2, 0.7)]), sunI: 1.15, sunCol: [1, 0.94, 0.82] };
  W.fog = { col: [0.72, 0.8, 0.88], density: 0.006 };
  W.ambient = 0.32;
}

// ---------------------------------------------------------------- builders
const B = {
  'pocket-hut'(r) {
    const W = new World('pocket-hut', 'Pocket Hut');
    W.blurb = 'A three-metre hut. Walk in.';
    W.why = 'The door on the outside face of the hut is a portal to the door of a hall in another place. Space has no rule that the inside of a box must fit inside its outside.';
    outdoors(W, r);
    const O = space(W, SLOT(0));
    const grass = W.mat(hsl(0.27 + r.range(-0.03, 0.03), 0.35, 0.36), 2, { cell: 2 });
    O.slab([-40, -0.4, -30], [40, 0, 50], grass);
    const hue = r();
    const hutWall = W.mat(hsl(hue, 0.35, 0.62), 3), roof = W.mat(hsl(hue + 0.5, 0.45, 0.35), 3), door = W.mat(hsl(hue + 0.08, 0.2, 0.2), 0);
    const z0 = 8;
    // hut: solid block with a door frame on the south face
    O.slab([-1.5, 0, z0], [1.5, 2.6, z0 + 3], hutWall);
    O.box([0, 2.95, z0 + 1.5], [1.9, 0.12, 1.9], roof, rotZ(0.0));
    O.slab([0.6, 2.6, z0 + 2], [1.0, 3.6, z0 + 2.4], door);
    O.slab([-0.72, 0, z0 - 0.08], [-0.6, 2.22, z0], door);
    O.slab([0.6, 0, z0 - 0.08], [0.72, 2.22, z0], door);
    O.slab([-0.72, 2.1, z0 - 0.08], [0.72, 2.22, z0], door);
    const hutDoor = O.portal([0, 1.05, z0 - 0.002], [0, 0, -1], 1.2, 2.1);
    hutDoor.host = W.prims[1].id;
    // trees
    const bark = W.mat([0.35, 0.24, 0.16], 3), leaf = W.mat(hsl(0.3, 0.45, 0.3), 0);
    for (let i = 0; i < 9; i++) {
      const a = r() * 6.283, d = r.range(9, 24), x = Math.cos(a) * d, z = z0 + Math.sin(a) * d;
      if (Math.abs(x) < 4 && z < z0) continue;
      const h = r.range(2, 4);
      O.box([x, h / 2, z], [0.18, h / 2, 0.18], bark);
      O.sphere([x, h + 0.9, z], r.range(1, 1.6), leaf);
    }
    O.spawnAt([0, 0, 0], 0);
    // inside: a hall 10-20x bigger than the hut
    const I = space(W, SLOT(1));
    const P = pal(W, r, hue);
    const hw = r.range(7, 12), L = r.range(20, 34), H = r.range(6, 9);
    const R = I.room([-hw, 0, 0], [hw, H, L], { mats: P, doors: [{ wall: 's', at: 0, w: 1.2, h: 2.1 }] });
    link(hutDoor, R.doors[0]);
    const n = r.int(3, 6);
    for (let i = 0; i < n; i++) {
      const z = (i + 1) * L / (n + 1);
      for (const x of [-hw * 0.55, hw * 0.55]) I.box([x, H / 2, z], [0.4, H / 2, 0.4], P.trim);
      lamp(I, P, [0, H - 0.6, z], WARM, 16);
    }
    // a raised stage with steps at the far end
    I.slab([-hw, 0, L - 4], [hw, 0.9, L], P.floor);
    for (let i = 0; i < 4; i++) I.slab([-2, 0, L - 4 - (4 - i) * 0.4], [2, 0.18 * (i + 1), L - 4 - (3 - i) * 0.4], P.trim);
    I.sphere([0, 1, L * 0.6], 1, P.accent);
    I.box([0, 0.25, L * 0.6], [1.2, 0.25, 1.2], P.trim);
    W.ambient = 0.28;
    return W;
  },

  'endless-hall'(r) {
    const W = new World('endless-hall', 'Endless Hall');
    W.blurb = 'Walk to the end of the hall.';
    W.why = 'The far end is a portal to the near end, so the hall is a circle with no curve in it. Look ahead: you see the back of your own head.';
    const S = space(W, SLOT(0));
    const P = pal(W, r);
    const L = r.range(12, 26), w = r.range(3, 5), H = r.range(3, 4.2);
    const R = S.room([-w / 2, 0, 0], [w / 2, H, L], { mats: P, doors: [{ wall: 'n', at: 0, w, h: H }, { wall: 's', at: 0, w, h: H }] });
    link(R.doors[0], R.doors[1]);
    const n = Math.max(2, Math.round(L / 6));
    for (let i = 0; i < n; i++) lamp(S, P, [0, H - 0.3, (i + 0.5) * L / n], r() < 0.5 ? WARM : COOL, 9);
    S.sphere([w * 0.25, 0.5, L * 0.5], 0.5, P.accent);
    S.box([-w * 0.3, 0.4, L * 0.2], [0.4, 0.4, 0.4], P.trim);
    // pillars on alternate sides
    for (let i = 0; i < 3; i++) S.box([(i % 2 ? 1 : -1) * (w / 2 - 0.25), H / 2, L * (0.15 + 0.3 * i)], [0.25, H / 2, 0.25], P.trim);
    S.spawnAt([0, 0, 1.5], 0);
    return W;
  },

  'unequal-tunnels'(r) {
    const W = new World('unequal-tunnels', 'Unequal Tunnels');
    W.blurb = 'Two tunnels, six metres each. Walk through both.';
    W.why = 'Each mouth is a portal into a tunnel that lives somewhere else. One inside tunnel is long and one is short, so the same outside length holds two different inside lengths.';
    outdoors(W, r);
    const O = space(W, SLOT(0));
    O.slab([-40, -0.4, -20], [40, 0, 50], W.mat(hsl(0.1, 0.25, 0.5), 2, { cell: 2 }));
    const stone = W.mat([0.58, 0.56, 0.52], 4);
    const long = r.range(28, 60), short = r.range(0.6, 2.2);
    const lens = r() < 0.5 ? [long, short] : [short, long];
    const cols = [hsl(0.6, 0.6, 0.6), hsl(0.07, 0.7, 0.6)];
    [-3.5, 3.5].forEach((x0, k) => {
      // outside block 6 m long with a 2.4 x 3 opening
      O.slab([x0 - 2, 0, 10], [x0 - 1.2, 4, 16], stone);
      O.slab([x0 + 1.2, 0, 10], [x0 + 2, 4, 16], stone);
      O.slab([x0 - 2, 3, 10], [x0 + 2, 4, 16], stone);
      const a = O.portal([x0, 1.5, 10], [0, 0, -1], 2.4, 3);
      const b = O.portal([x0, 1.5, 16], [0, 0, 1], 2.4, 3);
      // inside tunnel in its own slot
      const T = space(W, SLOT(1 + k));
      const P = pal(W, r, k ? 0.07 : 0.6, { sat: 0.4 });
      const L = lens[k];
      const R = T.room([-1.2, 0, 0], [1.2, 3, L], { mats: P, doors: [{ wall: 's', at: 0, w: 2.4, h: 3 }, { wall: 'n', at: 0, w: 2.4, h: 3 }] });
      const s = R.doors.find(d => d.n[2] > 0), n = R.doors.find(d => d.n[2] < 0);
      link(a, s); link(b, n);
      for (let z = 2; z < L; z += 6) T.light([0, 2.6, z], cols[k], 10);
      if (L < 4) T.light([0, 2.6, L / 2], cols[k], 6);
    });
    O.spawnAt([0, 0, 0], 0);
    W.ambient = 0.3;
    return W;
  },

  'shrink-gates'(r) {
    const W = new World('shrink-gates', 'Shrink Gates');
    W.blurb = 'Walk through the giant gate, then find the mouse hole.';
    W.why = 'The gate is four times the size of the door it leads to, so the map shrinks you by four. The mouse hole is a quarter of the door it leads to, so it grows you back.';
    const k = r.pick([3, 4, 5]);
    const A = space(W, SLOT(0)), P = pal(W, r);
    const gw = 1.2 * k, gh = 1.8 * k, H = gh + 1.5;
    const RA = A.room([-12, 0, -4], [12, H, 18], { mats: P, doors: [{ wall: 'n', at: -4, w: gw, h: gh }, { wall: 's', at: 6, w: 1.6, h: 2.4 }] });
    const gate = RA.doors.find(d => d.n[2] < 0), back = RA.doors.find(d => d.n[2] > 0);
    for (let i = 0; i < 4; i++) lamp(A, P, [-8 + i * 5.3, H - 0.5, 7], WARM, 18);
    A.box([-4, gh + 0.45, 17.85], [gw / 2 + 0.3, 0.12, 0.1], P.accent);
    A.box([6, 0.45, 4], [1.1, 0.45, 0.6], P.trim);           // a normal-size bench for scale
    A.spawnAt([2, 0, 0], 0);
    // the little world: normal furniture, seen at 1/k scale
    const Bq = space(W, SLOT(1)), Q = pal(W, r);
    const RB = Bq.room([-6, 0, 0], [6, 3, 10], { mats: Q, doors: [{ wall: 's', at: 0, w: 1.2, h: 1.8 }, { wall: 'e', at: 7, w: 1.6 / k, h: 2.4 / k }] });
    link(gate, RB.doors.find(d => d.n[2] > 0));
    link(RB.doors.find(d => d.n[0] < 0), back);
    // a table and chairs (to the shrunken player they are huge)
    const wood = W.mat([0.55, 0.36, 0.22], 3);
    Bq.box([-1.5, 0.74, 5], [1, 0.04, 0.6], wood);
    for (const [x, z] of [[-2.4, 4.5], [-0.6, 4.5], [-2.4, 5.5], [-0.6, 5.5]]) Bq.box([x, 0.36, z], [0.04, 0.36, 0.04], wood);
    Bq.sphere([-1.5, 0.93, 5], 0.15, Q.accent);
    Bq.box([2.5, 0.23, 3], [0.25, 0.23, 0.25], wood);
    Bq.box([5.95, 0.025, 7], [0.06, 0.025, 0.4], Q.accent);   // a marker by the mouse hole
    lamp(Bq, Q, [0, 2.7, 5], WARM, 12);
    W.ambient = 0.24;
    return W;
  },

  'droste-room'(r) {
    const W = new World('droste-room', 'Droste Room');
    const k = r.range(0.45, 0.65);
    W.blurb = 'The far door opens into this same room, smaller.';
    W.why = `The far door is linked to the small door behind you, which is ${(k * 100).toFixed(0)}% of its size. Each pass makes you ${(k * 100).toFixed(0)}% of your size, and you see the room nested inside itself.`;
    const S = space(W, SLOT(0)), P = pal(W, r);
    const hw = r.range(3.5, 6), L = r.range(10, 16), H = r.range(3.6, 4.6);
    const dw = 2, dh = 3;
    const R = S.room([-hw, 0, 0], [hw, H, L], { mats: P, doors: [{ wall: 'n', at: 0, w: dw, h: dh }, { wall: 's', at: 0, w: dw * k, h: dh * k }] });
    link(R.doors.find(d => d.n[2] < 0), R.doors.find(d => d.n[2] > 0));
    lamp(S, P, [0, H - 0.4, L * 0.35], WARM, 14);
    lamp(S, P, [0, H - 0.4, L * 0.75], COOL, 12);
    S.sphere([-hw * 0.5, 0.6, L * 0.5], 0.6, P.accent);
    S.box([hw * 0.55, 0.5, L * 0.4], [0.5, 0.5, 0.5], P.trim);
    S.box([hw * 0.55, 1.5, L * 0.4], [0.3, 0.5, 0.3], P.accent);
    S.spawnAt([0, 0, 2.2], 0);
    return W;
  },

  'penrose-stairs'(r) {
    const W = new World('penrose-stairs', 'Penrose Stairs');
    const steps = r.pick([6, 8, 10]), rise = r.pick([0.12, 0.15, 0.18]);
    const up = steps * rise;
    W.blurb = 'Climb the stairs round the square.';
    W.why = `Each of the four flights rises ${up.toFixed(2)} m. At the last flight a portal moves you down ${(4 * up).toFixed(2)} m, which you cannot see, so the stairs go up for ever and still close.`;
    const S = space(W, SLOT(0)), hue = r();
    const wall = W.mat(hsl(hue, 0.3, 0.6), 4), ceil = W.mat(hsl(hue, 0.2, 0.78), 0);
    const stepM = [0, 1, 2, 3].map(i => W.mat(hsl(hue + i * 0.08, 0.45, 0.45 + (i % 2) * 0.08), 3));
    const lampM = W.mat([1, 0.92, 0.8], 0, { emit: 2.2 });
    const H = 3.4, half = 8, cw = 2;                 // corridor centre square 8, width 4
    const corners = [[-half, -half], [half, -half], [half, half], [-half, half]];
    // corners: floor at i * up
    corners.forEach(([x, z], i) => {
      const y = i * up;
      S.slab([x - cw, y - 0.4, z - cw], [x + cw, y, z + cw], stepM[i]);
      S.slab([x - cw, y + H, z - cw], [x + cw, y + H + 0.3, z + cw], ceil);
      // outer walls of the corner
      const sx = Math.sign(x), sz = Math.sign(z);
      S.slab([x + sx * cw - (sx > 0 ? 0 : 0.3), y - 0.4, z - cw - 0.3], [x + sx * cw + (sx > 0 ? 0.3 : 0), y + H + 0.3, z + cw + 0.3], wall);
      S.slab([x - cw - 0.3, y - 0.4, z + sz * cw - (sz > 0 ? 0 : 0.3)], [x + cw + 0.3, y + H + 0.3, z + sz * cw + (sz > 0 ? 0.3 : 0)], wall);
      S.light([x, y + H - 0.5, z], WARM, 11);
      S.sphere([x, y + H - 0.4, z], 0.12, lampM, { pflags: 2 });
    });
    // flights: from corner i to corner i+1
    const seg = half * 2 - cw * 2, sl = seg / steps;
    for (let i = 0; i < 4; i++) {
      const [x0, z0] = corners[i], [x1, z1] = corners[(i + 1) % 4];
      const dx = Math.sign(x1 - x0), dz = Math.sign(z1 - z0);
      const y0 = i * up;
      for (let k = 0; k < steps; k++) {
        const yt = y0 + (k + 1) * rise;
        const along = t => (dx ? x0 + dx * (cw + t) : z0 + dz * (cw + t));
        const p0 = along(k * sl), p1 = along((k + 1) * sl);
        const lo = Math.min(p0, p1), hi = Math.max(p0, p1);
        if (dx) {
          S.slab([lo, y0 - 0.4, z0 - cw], [hi, yt, z0 + cw], stepM[i]);
          S.slab([lo, yt + H, z0 - cw], [hi, yt + H + 0.3, z0 + cw], ceil);
        } else {
          S.slab([x0 - cw, y0 - 0.4, lo], [x0 + cw, yt, hi], stepM[i]);
          S.slab([x0 - cw, yt + H, lo], [x0 + cw, yt + H + 0.3, hi], ceil);
        }
      }
      // side walls along the flight (inner and outer)
      const lo = dx ? Math.min(x0, x1) + cw : Math.min(z0, z1) + cw, hi = dx ? Math.max(x0, x1) - cw : Math.max(z0, z1) - cw;
      for (const side of [-1, 1]) {
        if (dx) S.slab([lo, y0 - 0.4, z0 + side * cw - (side > 0 ? 0 : 0.3)], [hi, y0 + up + H + 0.3, z0 + side * cw + (side > 0 ? 0.3 : 0)], wall);
        else S.slab([x0 + side * cw - (side > 0 ? 0 : 0.3), y0 - 0.4, lo], [x0 + side * cw + (side > 0 ? 0.3 : 0), y0 + up + H + 0.3, hi], wall);
      }
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      S.light([mx, y0 + up / 2 + H - 0.6, mz], i % 2 ? COOL : WARM, 10);
    }
    // the seam: the last flight (corner 3 -> corner 0, going -z) ends at z = -half + cw
    const zSeam = -half + cw;
    const top = S.portal([-half, 4 * up + H / 2, zSeam], [0, 0, 1], cw * 2, H);
    const bot = S.portal([-half, H / 2, zSeam], [0, 0, -1], cw * 2, H);
    link(top, bot);
    S.spawnAt([-half + 0.5, 0, -half], Math.PI / 2);
    W.ambient = 0.2;
    return W;
  },

  'three-corners'(r) {
    const n = r.pick([3, 3, 3, 2, 5]);
    const W = new World('three-corners', n === 3 ? 'Three Corners' : `${['', 'One', 'Two', 'Three', 'Four', 'Five'][n]} Corners`);
    W.blurb = 'Walk on and turn right at each corner.';
    W.why = `A square needs four right turns to close. Here the corridor closes after ${n}, like a triangle drawn on a ball, which can have three right angles. The seams are portals at the end of each leg.`;
    const hue = r(), pieces = [];
    for (let k = 0; k < n; k++) {
      const S = space(W, SLOT(k)), P = pal(W, r, hue + k / n, { sat: 0.5 });
      const w = 3, H = 3.2, L = 10;
      // leg A along +z, then a corner, then leg B along -x
      S.slab([-1.5 - 0.3, -0.4, -0.3], [1.5 + 0.3, 0, L + w + 0.3], P.floor);
      S.slab([-L - 1.5, -0.4, L], [-1.5, 0, L + w + 0.3], P.floor);
      S.slab([-1.8, H, -0.3], [1.8, H + 0.3, L + w + 0.3], P.ceil);
      S.slab([-L - 1.5, H, L], [-1.5, H + 0.3, L + w + 0.3], P.ceil);
      S.slab([1.5, 0, -0.3], [1.8, H, L + w + 0.3], P.wall);              // right wall of leg A + corner
      S.slab([-1.8, 0, -0.3], [-1.5, H, L], P.wall);                      // left wall of leg A
      S.slab([-L - 1.5, 0, L + w], [1.5, H, L + w + 0.3], P.wall);        // far wall
      S.slab([-L - 1.5, 0, L - 0.3], [-1.5, H, L], P.wall);               // near wall of leg B
      const E = S.portal([0, H / 2, 0], [0, 0, 1], w, H);
      const X = S.portal([-L - 1.5, H / 2, L + w / 2], [1, 0, 0], w, H);
      pieces.push({ E, X });
      lamp(S, P, [0, H - 0.3, L * 0.4], WARM, 10);
      lamp(S, P, [-L * 0.55, H - 0.3, L + w / 2], COOL, 10);
      S.box([0, 0.02, L + w / 2], [1.2, 0.02, 1.2], P.accent);
      if (k === 0) S.spawnAt([0, 0, 1.5], 0);
    }
    for (let k = 0; k < n; k++) link(pieces[k].X, pieces[(k + 1) % n].E);
    return W;
  },

  'mirror-hall'(r) {
    const sides = r.pick([4, 4, 3, 6]);
    const W = new World('mirror-hall', sides === 3 ? 'Mirror Triangle' : sides === 6 ? 'Mirror Hexagon' : 'Mirror Hall');
    W.blurb = 'A room walled with mirrors.';
    W.why = 'A mirror is a portal linked to itself with depth reversed. Rays bounce between the walls up to the hop limit, so a small room tiles the plane.';
    const S = space(W, SLOT(0)), P = pal(W, r);
    const R = sides === 4 ? r.range(5, 7) : r.range(5, 7.5), H = 4;
    const verts = [];
    for (let i = 0; i < sides; i++) { const a = (i / sides) * Math.PI * 2 + Math.PI / sides; verts.push([Math.cos(a) * R, Math.sin(a) * R]); }
    S.slab([-R - 1, -0.4, -R - 1], [R + 1, 0, R + 1], P.floor);
    S.slab([-R - 1, H, -R - 1], [R + 1, H + 0.3, R + 1], P.ceil);
    const all = sides !== 4 || r() < 0.5;
    for (let i = 0; i < sides; i++) {
      const [ax, az] = verts[i], [bx, bz] = verts[(i + 1) % sides];
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
      const nrm = norm([-dz, 0, dx]);                    // left of the edge
      const mid = [(ax + bx) / 2, 0, (az + bz) / 2];
      const n = dot3(nrm, mid) > 0 ? mulv(nrm, -1) : nrm; // point to the centre
      const th = Math.atan2(-dz, dx);
      S.box([mid[0] - n[0] * 0.25, H / 2, mid[2] - n[2] * 0.25], [l / 2 + 0.5, H / 2, 0.25], P.wall, rotY(th));
      if (all || i % 2 === 0) {
        const m = S.portal([mid[0] + n[0] * 0.003, H * 0.5, mid[2] + n[2] * 0.003], n, l * 0.86, H * 0.84, { tint: [0.93, 0.96, 0.98] });
        mirror(m);
        m.host = W.prims.length - 1;
      }
    }
    lamp(S, P, [0, H - 0.4, 0], WARM, 14);
    S.box([0, 0.5, 0], [0.5, 0.5, 0.5], P.trim);
    S.sphere([0, 1.5, 0], 0.5, P.accent);
    S.sphere([R * 0.35, 0.3, R * 0.2], 0.3, W.mat(hsl(r(), 0.7, 0.55), 0, { gloss: 0.5 }));
    S.spawnAt([0, 0, -R * 0.5], 0);
    W.maxHops = 24;
    return W;
  },

  'pillar-rooms'(r) {
    const k = r.pick([2, 3, 3, 4]);
    const W = new World('pillar-rooms', 'Pillar Rooms');
    W.blurb = 'Walk round the pillar, and keep count.';
    W.why = `${k} rooms occupy the same place. A seam from the pillar to the east wall moves you to the next room each time you pass it going north, so you go round ${k} times to come home.`;
    const props = [
      (S, P) => S.sphere([-4, 0.8, 4], 0.8, P.accent),
      (S, P) => { S.box([4, 0.5, 4], [0.5, 0.5, 0.5], P.accent); S.box([4.6, 0.3, 3.2], [0.3, 0.3, 0.3], P.trim); },
      (S, P) => { S.box([-4, 1, -4], [0.15, 1, 0.15], P.trim); S.sphere([-4, 2.4, -4], 0.6, P.accent); },
      (S, P) => { for (let i = 0; i < 4; i++) S.box([4, 0.2 + i * 0.4, -4], [0.6 - i * 0.12, 0.2, 0.6 - i * 0.12], i % 2 ? P.trim : P.accent); },
    ];
    const hue = r(), seams = [];
    for (let i = 0; i < k; i++) {
      const S = space(W, SLOT(i)), P = pal(W, r, hue + i / k, { sat: 0.55 });
      S.room([-7, 0, -7], [7, 4, 7], { mats: P });
      S.box([0, 2, 0], [1, 2, 1], P.trim);
      lamp(S, P, [-3.5, 3.6, 0], WARM, 12); lamp(S, P, [3.5, 3.6, 0], WARM, 12);
      props[i % props.length](S, P);
      const m = S.portal([4, 2, -0.001], [0, 0, -1], 6, 4);
      const p = S.portal([4, 2, 0.001], [0, 0, 1], 6, 4);
      seams.push({ m, p });
      if (i === 0) S.spawnAt([4, 0, -4], 0);
    }
    for (let i = 0; i < k; i++) link(seams[i].m, seams[(i + 1) % k].p);
    return W;
  },

  'quarter-turn'(r) {
    const tw = r.pick([Math.PI / 2, Math.PI / 2, Math.PI, -Math.PI / 2]);
    const W = new World('quarter-turn', tw === Math.PI ? 'Upside-Down Hall' : 'Quarter-Turn Hall');
    W.blurb = 'Walk to the end of the hall. Keep your feet down.';
    W.why = `The far end links to the near end turned ${Math.round(Math.abs(tw) * 180 / Math.PI)} degrees about the hall axis. Here gravity follows the portal, so each lap a wall or the ceiling becomes your floor.`;
    W.gravity = 'portal';
    const S = space(W, SLOT(0)), L = r.range(12, 20), h = 1.6;
    const hue = r();
    const faces = [0, 1, 2, 3].map(i => W.mat(hsl(hue + i * 0.25, 0.5, 0.5), i % 2 ? 4 : 2));
    S.slab([-h - 0.3, -h - 0.3, 0], [h + 0.3, -h, L], faces[0]);     // floor
    S.slab([h, -h, 0], [h + 0.3, h, L], faces[1]);                   // right wall
    S.slab([-h - 0.3, h, 0], [h + 0.3, h + 0.3, L], faces[2]);       // ceiling
    S.slab([-h - 0.3, -h, 0], [-h, h, L], faces[3]);                 // left wall
    const a = S.portal([0, 0, L], [0, 0, -1], 2 * h, 2 * h), b = S.portal([0, 0, 0], [0, 0, 1], 2 * h, 2 * h);
    link(a, b, { twist: tw });
    const strip = W.mat([1, 0.95, 0.85], 0, { emit: 1.2 });
    for (const [x, y] of [[-h, -h], [h, -h], [h, h], [-h, h]]) S.box([x * 0.985, y * 0.985, L / 2], [0.025, 0.025, L / 2 - 0.2], strip, null, { pflags: 2 });
    for (let z = 3; z < L; z += 6) S.light([0, 0, z], WARM, 9);
    const acc = W.mat(hsl(hue + 0.5, 0.7, 0.55), 0);
    S.box([0.9, -h + 0.3, L * 0.5], [0.3, 0.3, 0.3], acc);
    S.spawnAt([0, -h, 1.5], 0);
    return W;
  },

  'portal-yard'(r) {
    const W = new World('portal-yard', 'Portal Yard');
    W.blurb = 'Shoot two portals and walk through. Change their sizes and twist in Settings.';
    W.why = 'Two portals of different sizes scale you by their size ratio. A twist turns you as you pass. A floor portal into a wall portal keeps your speed.';
    outdoors(W, r);
    const S = space(W, SLOT(0));
    const ground = W.mat([0.52, 0.53, 0.55], 1, { cell: 1 }), conc = W.mat([0.75, 0.74, 0.7], 1), acc = W.mat(hsl(r(), 0.6, 0.55), 0);
    S.slab([-30, -0.4, -30], [30, 0, 30], ground);
    S.slab([-30, 0, 20], [30, 8, 21], conc);
    S.slab([20, 0, -30], [21, 8, 20], conc);
    S.slab([-21, 0, -30], [-20, 8, 20], conc);
    S.slab([-6, 0, 8], [6, 3, 12], conc);                          // a block with a top deck
    S.slab([8, 0, -6], [12, 6, -2], conc);                          // a tower
    for (let i = 0; i < 6; i++) S.slab([-6 + i * 1.0, 0, 6.5], [-5 + i * 1.0, 0.5 * (i + 1), 8], conc);
    S.box([-12, 1, -6], [1, 1, 1], acc);
    S.sphere([-12, 2.8, -6], 0.8, acc);
    // a demo pair: a big standing frame and a small one, scale 1:2
    const frame = W.mat([0.2, 0.22, 0.26], 0);
    const big = S.portal([-10, 2, 4], [0, 0, -1], 2.4, 3.6, { flags: 2, tint: [1, 1, 1] });
    const small = S.portal([-14, 1, 4], [0, 0, -1], 1.2, 1.8, { flags: 2 });
    S.slab([-11.3, 0, 4.01], [-8.7, 3.9, 4.3], frame);
    S.slab([-14.7, 0, 4.01], [-13.3, 2.0, 4.3], frame);
    big.host = W.prims.length - 2; small.host = W.prims.length - 1;
    link(big, small);
    S.spawnAt([0, 0, -6], 0);
    W.sandbox = true;
    return W;
  },

  labyrinth(r) { return labyrinth(r); },
};
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// ---------------------------------------------------------------- labyrinth
// K rooms, 2-4 doors each, door sizes in 3 scale classes; the doors are paired
// at random (a room can link to itself). An odd door out becomes a mirror.
function labyrinth(r) {
  const W = new World('labyrinth', 'Labyrinth');
  W.blurb = 'Random rooms, randomly joined. Some doors are bigger than their partners.';
  W.why = 'Every door is a portal to a door chosen at random. Rooms join to themselves, the map has no consistent layout, and doors of different sizes change your size.';
  const K = r.int(5, 8), doors = [];
  for (let i = 0; i < K; i++) {
    const S = space(W, SLOT(i)), P = pal(W, r);
    const hw = r.range(3.5, 9), hd = r.range(3.5, 9), H = r.range(5.4, 7.5);
    const nd = r.int(2, 4), spec = [];
    const free = r.shuffle(['n', 's', 'e', 'w']);
    for (let j = 0; j < nd; j++) {
      const wall = free[j % 4], span = wall === 'n' || wall === 's' ? hw : hd;
      const cls = r.pick([1, 1, 1, 0.6, 1.6]);
      const w = 1.3 * cls, h = 2.3 * cls;
      const at = j >= 4 ? r.range(-span + w, 0 - w) : r.range(-span + w * 0.8 + 0.3, span - w * 0.8 - 0.3);
      spec.push({ wall, at: (wall === 'n' || wall === 's') ? at : at + hd, w, h });
    }
    const R = S.room([-hw, 0, 0], [hw, H, hd * 2], { mats: P, doors: spec });
    R.doors.forEach(d => doors.push(d));
    const nl = r.int(1, 3);
    for (let l = 0; l < nl; l++) lamp(S, P, [r.range(-hw + 1, hw - 1), H - 0.4, r.range(1, hd * 2 - 1)], r() < 0.6 ? WARM : COOL, 16);
    const nprops = r.int(1, 4);
    for (let q = 0; q < nprops; q++) {
      const x = r.range(-hw + 1.5, hw - 1.5), z = r.range(2, hd * 2 - 2), kind = r.int(0, 3);
      if (kind === 0) S.box([x, H / 2, z], [0.4, H / 2, 0.4], P.trim);
      else if (kind === 1) S.sphere([x, 0.7, z], 0.7, P.accent);
      else if (kind === 2) S.box([x, 0.4, z], [0.4, 0.4, 0.4], P.accent);
      else { S.box([x, 0.9, z], [1.2, 0.1, 0.7], P.trim); S.sphere([x, 1.25, z], 0.25, P.accent); }
    }
    if (i === 0) S.spawnAt([0, 0, 1.6], 0);
  }
  r.shuffle(doors);
  for (let i = 0; i + 1 < doors.length; i += 2) link(doors[i], doors[i + 1]);
  if (doors.length % 2) {           // the odd door out: back it with a wall and make it a mirror
    const d = doors[doors.length - 1];
    W.addPrim({ kind: 0, c: sub(d.c, mulv(d.n, 0.25)), h: [d.hw + 0.05, d.hh + 0.05, 0.2], rot: [...d.r, ...d.u, ...d.n], mat: W.prims[0].mat, ps: 1 });
    mirror(d); d.host = W.prims.length - 1;
  }
  W.ambient = 0.2;
  return W;
}

// ---------------------------------------------------------------- registry
export const SPACES = [
  ['pocket-hut', 'Pocket Hut'], ['endless-hall', 'Endless Hall'], ['unequal-tunnels', 'Unequal Tunnels'],
  ['shrink-gates', 'Shrink Gates'], ['droste-room', 'Droste Room'], ['penrose-stairs', 'Penrose Stairs'],
  ['three-corners', 'Three Corners'], ['mirror-hall', 'Mirror Hall'], ['pillar-rooms', 'Pillar Rooms'],
  ['quarter-turn', 'Quarter-Turn Hall'], ['portal-yard', 'Portal Yard'], ['labyrinth', 'Labyrinth'],
];
export const SHUFFLE_KEYS = SPACES.map(s => s[0]).filter(k => k !== 'portal-yard');

export function buildSpace(key, seed = 1, { settle = true, dress = false } = {}) {
  const f = B[key] || B['pocket-hut'];
  const W = f(rng(seed));
  W.seed = seed;
  if (settle) settleFaces(W);       // no coplanar faces, so no z-fighting (settle false: tests count the raw faults)
  if (dress) W.dress = dressSpace(W, rng(seed ^ 0x2f6b1d37));   // Shuffle / Re-roll: props, bodies, extra ways
  return W;
}
export function shuffleSpace(seed, avoid = '') {
  const r = rng(seed ^ 0x5bd1e995);
  let key = r.pick(SHUFFLE_KEYS);
  if (key === avoid) key = SHUFFLE_KEYS[(SHUFFLE_KEYS.indexOf(key) + 1) % SHUFFLE_KEYS.length];
  return { key, seed: (r() * 2 ** 31) | 0 };
}
