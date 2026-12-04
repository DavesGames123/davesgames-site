// ============================================================================
//  NON-EUCLIDEAN WORLDS  ·  physics.js - the walker and loose objects
// ----------------------------------------------------------------------------
//  Player: an eye point with three collision spheres below it (feet, waist,
//  head) along -U. U is the player's up. F is the level forward, at a right
//  angle to U. s is the player scale: every length and speed is times s.
//  Each substep moves the eye, then:
//    transit  the eye segment crossed the front of a walkable portal ->
//             eye, vel, U, F go through P.M and s *= P.s
//    collide  sphere vs oriented box / sphere, push out, step up low ledges.
//             The host prim of a portal is skipped for a sphere that is in
//             the portal mouth, so you can walk into a portal on a wall.
//  World gravity re-levels U to +y after a turn; portal gravity keeps it.
//  scene.pushOut / topAlong / reach (optional) replace the box and sphere
//  collision, so v2 can add prim kinds without a second walker.
//
//  Body: a crate or ball with world gravity (times its scale), the same
//  portal transit (rotation and scale carried), sphere or box contacts.
//
//  grep -n targets: export class Player  step(  transit(  collide(
//    export class Body  export function stepBodies  avatarPrims  hostSkip
// ============================================================================
import { add, sub, mulv, dot, cross, norm, len, m3v, m3tv, m3mul, m4p, m4d, m4lin, axisAngle, PF, PRIM_AVATAR } from './world.js';

const G = 20, EYE = 1.6;
export const SPHERES = [{ off: 1.3, r: 0.3, feet: true }, { off: 0.75, r: 0.3 }, { off: 0.2, r: 0.22 }];

// closest push-out of a sphere (q, r) from a prim, or null
export function pushOut(p, q, r) {
  if (p.kind === 1) {
    const d = sub(q, p.c), l = len(d), R = p.h[0] + r;
    if (l >= R || l < 1e-9) return null;
    return { n: mulv(d, 1 / l), depth: R - l };
  }
  const lq = m3tv(p.rot, sub(q, p.c));
  const cl = [0, 1, 2].map(i => Math.max(-p.h[i], Math.min(p.h[i], lq[i])));
  const dv = sub(lq, cl), dl = len(dv);
  if (dl > 1e-9) {
    if (dl >= r) return null;
    return { n: m3v(p.rot, mulv(dv, 1 / dl)), depth: r - dl };
  }
  // centre inside: leave by the nearest face
  let best = 1e9, ax = 0, sg = 1;
  for (let i = 0; i < 3; i++) { const d = p.h[i] - Math.abs(lq[i]); if (d < best) { best = d; ax = i; sg = lq[i] < 0 ? -1 : 1; } }
  const nl = [0, 0, 0]; nl[ax] = sg;
  return { n: m3v(p.rot, nl), depth: best + r };
}
// the highest point of a prim along unit u
export function topAlong(p, u) {
  if (p.kind === 1) return dot(p.c, u) + p.h[0];
  const R = p.rot;
  return dot(p.c, u) + Math.abs(R[0] * u[0] + R[1] * u[1] + R[2] * u[2]) * p.h[0]
    + Math.abs(R[3] * u[0] + R[4] * u[1] + R[5] * u[2]) * p.h[1] + Math.abs(R[6] * u[0] + R[7] * u[1] + R[8] * u[2]) * p.h[2];
}
const walkable = P => !P.off && P.dest >= 0 && !(P.flags & (PF.MIRROR | PF.UNLINKED));
function inMouth(P, q) {
  const v = sub(q, P.c), x = dot(v, P.r) / P.hw, y = dot(v, P.u) / P.hh;
  return (P.flags & PF.ELLIPSE) ? Math.hypot(x, y) <= 1 : Math.abs(x) <= 1 && Math.abs(y) <= 1;
}
// prims to skip for a sphere at q (radius r): hosts of portals whose mouth it is in
export function hostSkip(portals, q, r) {
  let skip = null;
  for (const P of portals) {
    if (P.host < 0 || !walkable(P)) continue;
    const z = dot(sub(q, P.c), P.n);
    if (z > r * 1.6 || z < -6 * r) continue;
    if (!inMouth(P, q)) continue;
    (skip || (skip = new Set())).add(P.host);
  }
  return skip;
}
// first walkable portal whose front the segment a->b crosses
export function crossing(portals, a, b) {
  for (let i = 0; i < portals.length; i++) {
    const P = portals[i];
    if (!walkable(P)) continue;
    const za = dot(sub(a, P.c), P.n), zb = dot(sub(b, P.c), P.n);
    if (!(za >= 0 && zb < 0)) continue;
    const t = za / (za - zb), x = add(a, mulv(sub(b, a), t));
    if (inMouth(P, x)) return P;
  }
  return null;
}

export class Player {
  constructor(spawn) { this.reset(spawn); this.onPortal = null; this.fly = false; }
  reset(sp) {
    this.s = sp.s || 1; this.U = [0, 1, 0];
    this.F = [Math.sin(sp.yaw || 0), 0, Math.cos(sp.yaw || 0)];
    this.pitch = 0; this.vel = [0, 0, 0]; this.grounded = false; this.air = 0;
    this.eye = add(sp.p, mulv(this.U, EYE * this.s));
    this.levelU = null;
  }
  get right() { return norm(cross(this.F, this.U)); }
  get camFwd() { const c = Math.cos(this.pitch), s = Math.sin(this.pitch); return norm(add(mulv(this.F, c), mulv(this.U, s))); }
  get camUp() { return norm(cross(this.right, this.camFwd)); }
  look(dx, dy) {
    this.F = norm(m3v(axisAngle(this.U, -dx), this.F));
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - dy));
  }
  feet() { return sub(this.eye, mulv(this.U, EYE * this.s)); }
  // input: { fwd, strafe, jump, run, up }   scene: { prims, portals, gravity }
  step(scene, input, dt) {
    const s = this.s, U = this.U, R = this.right;
    const speed = (input.run ? 7.5 : 4.2) * s;
    let wish = add(mulv(this.F, input.fwd || 0), mulv(R, input.strafe || 0));
    const wl = len(wish); if (wl > 1) wish = mulv(wish, 1 / wl);
    wish = mulv(wish, speed);
    let vU = dot(this.vel, U), vh = sub(this.vel, mulv(U, vU));
    const acc = this.fly ? 6 : this.grounded ? 14 : 2.5;
    vh = add(vh, mulv(sub(wish, vh), Math.min(1, acc * dt)));
    if (this.fly) vU += ((input.up || 0) * speed - vU) * Math.min(1, 6 * dt);
    else {
      vU -= G * s * dt;
      if (this.grounded && input.jump) { vU = s * Math.sqrt(2 * G * 1.1); this.grounded = false; }
    }
    this.vel = add(vh, mulv(U, vU));
    const n = Math.min(24, Math.max(1, Math.ceil(len(this.vel) * dt / (0.08 * s))));
    const wasGrounded = this.grounded;
    this.grounded = false;
    for (let i = 0; i < n; i++) {
      const prev = this.eye.slice();
      this.eye = add(this.eye, mulv(this.vel, dt / n));
      this.transit(scene, prev);
      this.collide(scene, wasGrounded);
    }
    if (scene.gravity !== 'portal') this.relevel(dt);
    // fell out of the world: back to the spawn
    if (this.s < 1e-3 || this.s > 1e3 || this.eye.some(v => !Number.isFinite(v)) || (this.eye[1] < -200 && scene.gravity !== 'portal')) return 'lost';
    return null;
  }
  transit(scene, prev) {
    const P = crossing(scene.portals, prev, this.eye);
    if (!P) return null;
    this.eye = m4p(P.M, this.eye);
    this.vel = m4d(P.M, this.vel);
    this.U = norm(m4d(P.M, this.U));
    const F = m4d(P.M, this.F);
    this.F = norm(sub(F, mulv(this.U, dot(F, this.U))));
    this.s *= P.s;
    if (this.onPortal) this.onPortal(P);
    return P;
  }
  relevel(dt) {
    const up = [0, 1, 0], c = Math.max(-1, Math.min(1, dot(this.U, up)));
    const ang = Math.acos(c);
    if (ang < 1e-4) { this.U = up; return; }
    let ax = cross(this.U, up);
    ax = len(ax) < 1e-6 ? this.F : norm(ax);          // upside down: roll over the forward axis
    const Rm = axisAngle(ax, Math.min(ang, dt * (3 + 4 * ang)));
    this.U = norm(m3v(Rm, this.U)); this.F = m3v(Rm, this.F);
    this.F = norm(sub(this.F, mulv(this.U, dot(this.F, this.U))));
  }
  collide(scene, wasGrounded) {
    const prims = scene.prims;
    // v2 passes collision for its extra prim kinds (non-euclidean-v2/engine/collide.js)
    const push = scene.pushOut || pushOut, top = scene.topAlong || topAlong, ext = scene.reach;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const sp of SPHERES) {
        const r = sp.r * this.s, q = sub(this.eye, mulv(this.U, sp.off * this.s));
        const skip = hostSkip(scene.portals, q, r);
        for (let i = 0; i < prims.length; i++) {
          const p = prims[i];
          if (p.pflags & PRIM_AVATAR || p.held || p.ghost) continue;
          if (skip && skip.has(i)) continue;
          const reach = r + (ext ? ext(p) : p.kind === 1 ? p.h[0] : Math.hypot(p.h[0], p.h[1], p.h[2]));
          const dc = sub(q, p.c);
          if (dot(dc, dc) > reach * reach) continue;
          const h = push(p, q, r);
          if (!h) continue;
          const nu = dot(h.n, this.U);
          // step up a low ledge instead of stopping at it
          if (sp.feet && nu < 0.5 && nu > -0.2 && (wasGrounded || this.grounded) && !this.fly) {
            const lift = top(p, this.U) - (dot(q, this.U) - r);
            if (lift > 0 && lift < 0.42 * this.s) { this.eye = add(this.eye, mulv(this.U, lift + 0.01 * this.s)); this.grounded = true; moved = true; continue; }
          }
          this.eye = add(this.eye, mulv(h.n, h.depth));
          const vn = dot(this.vel, h.n);
          if (vn < 0) this.vel = sub(this.vel, mulv(h.n, vn));
          if (sp.feet && nu > 0.55) this.grounded = true;
          if (p.body && nu < 0.5) p.body.vel = add(p.body.vel, mulv(h.n, -Math.min(2, h.depth * 40) * p.body.s));
          moved = true;
        }
      }
      if (!moved) break;
    }
  }
  // the player's own body, seen through portals and mirrors (never on the first hop)
  avatarPrims(mat, matHead) {
    const s = this.s, U = this.U, F = this.F, X = norm(cross(U, F));
    const rot = [...X, ...U, ...F];
    const at = off => sub(this.eye, mulv(U, off * s));
    return [
      { kind: 1, c: at(0.02), h: [0.17 * s, 0.17 * s, 0.17 * s], rot: [1, 0, 0, 0, 1, 0, 0, 0, 1], mat: matHead, ps: s, pflags: PRIM_AVATAR },
      { kind: 0, c: at(0.62), h: [0.24 * s, 0.38 * s, 0.13 * s], rot, mat, ps: s, pflags: PRIM_AVATAR },
      { kind: 0, c: at(1.22), h: [0.18 * s, 0.38 * s, 0.11 * s], rot, mat: matHead, ps: s, pflags: PRIM_AVATAR },
      { kind: 0, c: add(at(0.05), mulv(F, 0.15 * s)), h: [0.1 * s, 0.04 * s, 0.04 * s], rot, mat, ps: s, pflags: PRIM_AVATAR },
    ];
  }
}

// ---------------------------------------------------------------- loose objects
let nextBody = 1;
export class Body {
  constructor(shape, c, size, mat, s = 1) {
    this.id = nextBody++; this.shape = shape; this.c = c.slice(); this.size = size; this.mat = mat; this.s = s;
    this.rot = [1, 0, 0, 0, 1, 0, 0, 0, 1]; this.vel = [0, 0, 0]; this.held = false; this.rest = 0;
  }
  get radius() { return this.size * this.s; }
  prim() {
    const r = this.radius;
    const p = this.shape === 'ball'
      ? { kind: 1, c: this.c, h: [r, r, r], rot: [1, 0, 0, 0, 1, 0, 0, 0, 1], mat: this.mat, ps: this.s * 0.5, pflags: 0 }
      : { kind: 0, c: this.c, h: [r, r, r], rot: this.rot, mat: this.mat, ps: this.s * 0.5, pflags: 0 };
    p.body = this; p.held = this.held;
    return p;
  }
}
// statics: prims without .body; others: the current body prims
export function stepBodies(bodies, scene, dt) {
  for (const b of bodies) {
    if (b.held) continue;
    if (b.rest > 1.2 && len(b.vel) < 0.02 * b.s) continue;
    b.vel = add(b.vel, [0, -G * 0.5 * b.s * dt, 0]);
    const n = Math.min(12, Math.max(1, Math.ceil(len(b.vel) * dt / (0.5 * b.radius))));
    let ground = false;
    for (let i = 0; i < n; i++) {
      const prev = b.c.slice();
      b.c = add(b.c, mulv(b.vel, dt / n));
      const P = crossing(scene.portals, prev, b.c);
      if (P) {
        b.c = m4p(P.M, b.c); b.vel = m4d(P.M, b.vel);
        const L = m4lin(P.M).map(v => v / P.s);
        b.rot = m3mul(L, b.rot); b.s *= P.s;
      }
      const r = b.radius, skip = hostSkip(scene.portals, b.c, r);
      for (let j = 0; j < scene.prims.length; j++) {
        const p = scene.prims[j];
        if (p.body === b || p.held || (p.pflags & PRIM_AVATAR) || (skip && skip.has(j))) continue;
        const reach = r * 1.8 + (p.kind === 1 ? p.h[0] : Math.hypot(p.h[0], p.h[1], p.h[2]));
        const dc = sub(b.c, p.c);
        if (dot(dc, dc) > reach * reach) continue;
        const h = pushOut(p, b.c, r);      // a box collides as its inscribed sphere
        if (!h) continue;
        if (p.body) { const sh = mulv(h.n, h.depth * 0.5); b.c = add(b.c, sh); p.body.c = sub(p.body.c, sh); p.body.rest = 0; continue; }
        b.c = add(b.c, mulv(h.n, h.depth));
        const vn = dot(b.vel, h.n);
        if (vn < 0) b.vel = sub(b.vel, mulv(h.n, vn * (1 + (b.shape === 'ball' ? 0.5 : 0.15))));
        if (h.n[1] > 0.5) ground = true;
      }
    }
    if (ground) {
      const k = Math.exp(-(b.shape === 'ball' ? 0.6 : 6) * dt);
      b.vel = [b.vel[0] * k, b.vel[1], b.vel[2] * k];
      b.rest += dt;
    } else b.rest = 0;
    if (!b.c.every(Number.isFinite) || b.c[1] < -500 || b.s < 1e-3 || b.s > 1e3) b.dead = true;
  }
}
