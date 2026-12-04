# Non-Euclidean Worlds v2: swarm contract (2026-12-03)

The user said "dispatch subagnt swarm". Three lanes build the rest of the v2 tracker in parallel.
This file is the spec. Read it whole before you write code. Do not message other lanes; this file is the interface.

## Rules for every lane
- Repo ~/Downloads/davesgames-site, branch main. Do not create branches. Do not push. Never amend, rebase or reset.
- Other sessions commit to main at the same time. Commit with a pathspec in one command:
  `git add <paths> && git commit -F - -- <paths>`. Touch only the files of your lane.
- Commit subject `scope: imperative phrase` (< 72 chars). Body in Simplified Technical English: system touched,
  why, new files one line each, real validation output. End with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Validate before each commit: the lane's node tests pass, and `node -e "import('./main.js')"`-style imports load.
  If validation fails, do not commit; report the output.
- Never use headless Chrome, Playwright, CDP or browser screenshots (banned: it filled the disk). Deno WebGPU is allowed:
  copy the pattern of pages/non-euclidean-v2/engine/gpu-check.js. No soak runs, no long sweeps (keep any GPU run < 2 min).
- WGSL: validate with `~/.cargo/bin/naga file.wgsl` (bare `naga` is a different program). Chrome uses Tint: bracket mixed
  `&&`/`||` and mixed bit/arithmetic operators.
- Kill only processes you started, by pid. Write scratch files under /private/tmp/claude-501/s/783367083164/scratchpad/<lane>.
- Budget: about 60 turns. At 60, stop and report what is done and what is open.
- Do not register pages in lib/nav-data.js, the catalog or home thumbnails. The coordinator does that after the lanes land.
- Site rules in memory files (read the ones your lane names):
  ~/.claude/projects/-Users-davidkubala-Downloads-davesgames-site/memory/<name>.md

## What exists (committed)
- assets/architecture (de86df05): 13 CC0 sets, 512 px WebP albedo/normal/ORM, manifest.json (id, tile metres).
- pages/non-euclidean-v2/engine (e1ef848b, f9acbc40):
  - prims.js `KIND` BOX 0, SPHERE 1, CYLINDER 2 (axis local y, r=h.x, half height h.y), CAPSULE 3 (r=h.x, half segment h.y),
    WEDGE 4 (box cut by y/h.y + z/h.z <= 0: full height at local -z). `hitPrim`, `inside`, `primBounds`.
  - bvh.js SAH BVH. trace.js `makeScene(world, dyn)`, `rebuild`, `trace`, `castPoint`, `shadeCPU` (CPU render, textures via scene.tex).
  - pack.js `texMat(world, 'brick', { tile, gloss, color })`; lights take `radius`.
  - render.js `createRenderer(canvas, { trace, blit })` (text of trace.wgsl, blit.wgsl), `setWorld`, `setStatics`, `setPortals`,
    `setLights`, `loadTextures('<url>/assets/architecture')`, `frame(cam, dyn, opts)` (false after maxSpp still frames;
    opts.animate forces frame 0), `spp`, `destroy`.
  - collide.js `COLLIDE` = { pushOut, topAlong, reach }: spread into the walker scene:
    `{ prims, portals, gravity: W.gravity, ...COLLIDE }` for v1 `Player` (pages/non-euclidean/physics.js).
  - tests: `node engine/tests-engine.mjs` (71). GPU: `deno run -A engine/gpu-check.js <outdir>`.
- v1 page pages/non-euclidean (portal maths world.js `link`, `PF`, `space().room`, `settleFaces`; physics.js `Player`;
  dress.js patterns `floorSpots`, `clear`, `walkThrough`). v1 tests: `NODE_PATH=<jsdom dir> node tests.mjs` (1115).

## Lane A: generator (pages/non-euclidean-v2/gen)
Written but NOT tested or committed: gen/zfight.js (coplanarPairs2, settle2), gen/joins.js (13 JOINS, linkMirror,
holonomies), gen/themes.js (4 THEMES, TILE), gen/furnish.js (8 furnishers SPEC/FURNISH, plant L-system, DLA vines).
Fix them as needed. Write gen/estate.js, gen/walk.js, gen/tests-gen.mjs.

API (lanes B and C code against it):
```
import { generateEstate, THEME_KEYS } from './gen/estate.js';
const { W, meta } = generateEstate({ theme: 'monastery', seed: 7, rooms: undefined });
// W: v1 World with v2 prims and textured mats, W.spawn set, W.gravity 'world', W.key 'estate-<theme>'
// meta = { theme, seed, attempts, rooms: [{ i, furn, centre, w, d, h, open }], spawnRoom,
//          edges: [{ a, b, join, A, B }]   (A, B: portal objects; join: key of JOINS),
//          holonomies: { cycles: [{ join, rooms, angle, scale, shift, mirror, trivial }], connected } }
```
Deterministic for (theme, seed). Node run time < 1.5 s for 20 rooms.

Decisions already made:
- 8 to 20 rooms. Room slots on a 400 m grid: x = (i % 5) * 400, z = floor(i / 5) * 400, floor y = 0.
- Shells: v1 `space(W, slot).room(min, max, { mats, doors, noCeil: open })`, doors `{ wall, at, w, h, y0 }`; each door
  object gets `d.p` (the portal). Zones 2.8 m deep in front of each door; furnishers keep out of zones (ctx.free/take).
- Stairwell keeps walls n (upper door, y0 = room.hm, hm in [2.6, 3.4]) and e (ramp). Room height >= highest door top + 0.5.
- Spanning tree from joins with tree: true; then 2 to 4 extra edges plus 0 to 1 'loop' (self, n and s walls, same `at`).
- pocket: a 1.6 x 2.6 x 1.6 hut in room A, portal 4 mm off its front face, host = the hut prim. trapdoor: floor portal
  n = +y in A (host floor), ceiling portal n = -y in B (B not open, host ceiling); walk 'down'. window: walk 'none'.
- Lamps radius 0.15 plus an emissive bulb (pflags 2). At most 40 lights. Open rooms -> outdoor sky and sun.
- Tag every prim with p.room. Reject and retry (up to 8 derived seeds) if a gate fails; record meta.attempts.

Gates (tests-gen.mjs, 4 themes x several seeds):
- coplanarPairs2(W).length === 0 (after settleFaces + settle2). User rule: zero z-fighting.
- every 'both' join walked both ways with gen/walk.js (v1 Player + COLLIDE, prims of the two rooms only, player scale =
  the side's scale); trapdoor: a drop from above A lands in B; spawn is clear.
- >= 2 non-trivial holonomy cycles; graph connected.
- across the sweep every one of the 13 joins and 8 furnishers appears; TILE equals manifest tiles; prims <= 6000.
- Deno: render one estate per theme from spawn to PNG in your scratch dir; look at each image; report ms/frame at 2560x1600.
Commits: one for the generator row (plus small fix commits if a system outside gen/ must change; say why).

## Lane B: maths page (pages/non-euclidean-maths)
How the engine works, for a general reader with real formulas. Sections: portal frames; M = F_b S Rz(twist) FLIP F_a^-1
with sliders (2D canvas diagram is fine); a ray hop and how t and fog scale through a scale portal (sacc); inverse pairs;
the player through twist and world gravity; holonomy around loops AND volume mismatch (the pocket hut has no portal loop,
so holonomy alone does not explain it); BVH vs islands; the hop limit. Diagrams: CPU renders made in node from
engine/trace.js shadeCPU (v1 spaces via pages/non-euclidean/spaces.js buildSpace), saved as WebP/PNG by a node script
committed under the page (tools or render script), no browser. Credit: idea after HackerPoet/NonEuclidean (MIT), no code taken.
Memory files to read first: page-fonts-and-math, hidden-attr-display, mobile-first-pages, wishlist-utm, main-js-link-check,
static-site-build-gate, sticky-bar-overflow, legible-over-real-proportions. MathJax SVG only (copy the loader pattern of
pages/sudoku-geometry/index.html); never KaTeX; never Playfair, Cormorant or JetBrains fonts.
Deliver: index.html, main.js, style.css, renders, tests-maths.mjs (node: markup rules, formulas present, links, images exist,
the slider maths equals world.js link() numerically). One commit.

## Lane C: v2 page (pages/non-euclidean-v2/index.html, main.js, style.css, saver.js, gen-adapter.js, tests-page.mjs)
Reuse the v1 page (pages/non-euclidean: index.html, main.js, style.css, saver.js) and its touch fixes; adapt to the engine:
renderer = engine/render.js with trace.wgsl + blit.wgsl, `loadTextures('../../assets/architecture')`; walker = v1 Player
with `{ ...COLLIDE }` in its scene; CPU aim = engine/trace.js. UI: theme picker (4 themes), Shuffle (new seed), Re-roll,
an estate panel listing rooms and joins with each join's `why` and the holonomy cycles. Portal gun and hand tool as v1.
gen-adapter.js: `export async function makeEstate(theme, seed)` dynamic-imports './gen/estate.js'; if that fails (lane A
not landed yet), it wraps a v1 space (buildSpace from ../non-euclidean/spaces.js) into the same { W, meta } shape and
logs a console warning. Keep it as a graceful fallback.
Saver hook: window.snSaver protocol (memory screensaver-mode, saver-camera-framing, saver-no-code-pages).
Memory files to read first: mobile-first-pages, hidden-attr-display, wishlist-utm, main-js-link-check, static-site-build-gate,
table-mobile-layer (only if relevant), screensaver-mode, saver-camera-framing, no-headless-chrome.
tests-page.mjs (node): markup rules (guard order, wishlist, [hidden] rule, credit), main.js imports load, the adapter returns a
valid { W, meta } for every theme (fallback or real), walker steps in the estate without NaN. Deno check optional.
One commit. Do not add a home thumbnail or nav entry.
