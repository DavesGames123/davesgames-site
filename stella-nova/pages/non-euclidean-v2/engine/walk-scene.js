// ============================================================================
//  NON-EUCLIDEAN WORLDS v2  ·  engine/walk-scene.js - the walker's short prim list
// ----------------------------------------------------------------------------
//  The v1 Player scans every prim of its scene on each substep. An estate has
//  thousands, but rooms sit 400 m apart: only the prims of the room the player
//  is in (plus the room behind a portal that is close) can touch the player.
//    createWalkScene(W, roomOf)   roomOf(eye) -> room index (or -1)
//    ws.sync(eye, s)  -> { prims, portals }  the short list for that eye
//  The short list keeps the same prim objects in the same order as W.prims, so
//  the result is the same as with the full list. Prims added after creation
//  (the build tool) have no reliable room: they are always in the list.
//  Portals are views (Object.create) of the real portals with host remapped to
//  the short list; they read the live portal fields, so gun relinks still work.
//  If no prim has a room (a v1 space), sync returns the full lists.
//  grep -n targets: export function createWalkScene
// ============================================================================
export function createWalkScene(W, roomOf) {
  const base = W.prims.length;
  const byRoom = new Map(), loose = [];
  W.prims.forEach((p, i) => {
    if (p.room == null) { loose.push(i); return; }
    if (!byRoom.has(p.room)) byRoom.set(p.room, []);
    byRoom.get(p.room).push(i);
  });
  const usable = byRoom.size > 1;
  let key = null, prims = null, map = null, views = null, viewHost = null, nPrims = -1, nPortals = -1;
  const roomOfPortal = P => (P.host >= 0 && W.prims[P.host] && W.prims[P.host].room != null) ? W.prims[P.host].room : P.room;

  function build(rooms) {
    const idx = [...loose];
    for (const r of rooms) { const l = byRoom.get(r); if (l) for (const i of l) idx.push(i); }
    for (let i = base; i < W.prims.length; i++) idx.push(i);
    idx.sort((a, b) => a - b);
    map = new Map(); prims = idx.map((i, k) => { map.set(i, k); return W.prims[i]; });
    views = null;
  }
  function sync(eye, s) {
    if (!usable) return { prims: W.prims, portals: W.portals };
    const room = roomOf(eye), near = [room];
    const range = 6 * s;
    for (const P of W.portals) {
      const dx = eye[0] - P.c[0], dy = eye[1] - P.c[1], dz = eye[2] - P.c[2];
      const reach = range + Math.max(P.hw || 0, P.hh || 0);
      if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
      near.push(roomOfPortal(P));
      const Q = P.dest >= 0 ? W.portals[P.dest] : null;
      if (Q) near.push(roomOfPortal(Q));
    }
    const rooms = [...new Set(near)].sort((a, b) => a - b), k = rooms.join(',');
    if (k !== key || W.prims.length !== nPrims) { key = k; nPrims = W.prims.length; build(rooms); }
    if (!views || W.portals.length !== nPortals || W.portals.some((P, i) => P.host !== viewHost[i])) {
      nPortals = W.portals.length; viewHost = W.portals.map(P => P.host);
      views = W.portals.map(P => { const v = Object.create(P); v.host = P.host >= 0 && map.has(P.host) ? map.get(P.host) : -1; return v; });
    }
    return { prims, portals: views };
  }
  return { sync, get size() { return prims ? prims.length : W.prims.length; } };
}
