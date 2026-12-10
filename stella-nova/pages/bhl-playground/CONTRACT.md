# bhl-playground — contract

"Berkeley Humanoid Lite Playground". The upstream trained walking policies of
the open-source Berkeley Humanoid Lite drive the real robot model in MuJoCo
WASM, in the browser. The user drives it, pushes it and changes the hardware.

## Fixed (already committed or written; do not change the behaviour)

- `robot.js` is the sim core. Its header is its API. `loadBHL(mj, key, get)`
  -> sim S (MuJoCo Lab `createSim` object plus the controller). `S.run(sec,
  speed)` runs whole control periods. `S.control()` runs one. Knobs: `S.mode`
  ('policy' | 'hold' | 'limp'), `S.torqueScale`, `S.latency` (policy steps),
  `S.noise`, `S.setPayload(kg)`, `S.setFriction(mu)`, `S.setCmd(vx, vy, wz)`
  (clamped to the training range in `VARIANTS[key].range`), `S.push(dvx,
  dvy)`, `S.resetRobot()`. Readouts: `S.obs`, `S.action`, `S.target`, `S.tau`,
  `S.effort`, `S.peakTau`, `S.satFrac`, `S.bodyVel()`, `S.basePos()`,
  `S.jointPos(i)`, `S.joints`, `S.jointRange`, `S.fallen`, `S.mass()`.
- `tests.mjs` must stay green: `node stella-nova/pages/bhl-playground/tests.mjs`.
  Its check 7 needs index.html to load gpu-guard.js, then wishlist.js, and to
  credit "CC BY-SA 4.0" and "MIT".
- Two variants: humanoid (22 joints, 25 Hz policy, arms move) and biped
  (12 leg joints, 50 Hz policy). Default: humanoid.

## Render

Use the MuJoCo Lab renderer, `../mujoco-lab/render/renderer.js`
(`createMjRenderer`; API in `../mujoco-lab/render/README.md`), with three r160
as `legged-rl` and `articraft` load it. Its built-in mouse spring perturbs a
picked body (this is the "grab and drag the robot" interaction). Geom
groups: the MJCF puts visual meshes in group 2 and collision primitives in
group 3. Draw group 2 by default and offer a "Collision shapes" toggle for
group 3. Track camera on the base body by default. Useful overlays from the
renderer flags: contact forces, actuator arrows, joint axes, COM.

## Page (follow pages/legged-rl for structure, panel, dock and mobile)

- `index.html`, `main.js`, `style.css`, `saver.js`. Copy the head of
  `pages/legged-rl/index.html` (shell conventions, `[hidden]{display:none
  !important}`, gpu-guard.js then `<script src="../../lib/wishlist.js">`).
- Drive: WASD / arrow keys, on-screen joystick for touch, and three sliders
  (vx, vy, yaw rate) with the training ranges. Gamepad if legged-rl has it.
- Controls panel (bottom sheet in portrait, right drawer in landscape, as in
  legged-rl and the wave-membrane pattern): variant, mode (policy / hold /
  limp), torque limit scale 0.2-2 (upstream effort limit 5 N m per leg
  joint; label shows N m), latency 0-4 policy steps, observation noise on/off
  (the training noise ranges), payload 0-5 kg, floor friction 0.2-1.5, push
  buttons (forward, back, left, right; 0.5 m/s), reset, slow motion (1, 1/2,
  1/4), pause, step.
- Readouts: commanded vs measured body velocity (small rolling plot),
  torque bars per joint against the limit (red when clipped), saturation %,
  the observation vector as bars (groups labelled: cmd, gyro, gravity, q-q0,
  dq, last action) and the action bars, a "fallen" banner with a reset
  button, and distance walked.
- Info panel (short, our own words): what the robot is, that the policy is
  the upstream trained policy (`checkpoints/policy_humanoid.onnx`,
  `policy_biped_50hz.onnx`) run in plain JS, the loop (policy 25 / 50 Hz,
  PD at 2 kHz physics, q* = q0 + 0.25 a, torque clip), and what each knob
  is NOT upstream (latency, payload, friction and torque scale are our
  playground knobs). Link to the explainer page `#bhl-explained` via the
  shell, the project site, the paper (arXiv:2504.17249) and both repos.
- Credits block: robot model and meshes CC BY-SA 4.0 (Berkeley Humanoid Lite
  Assets, link, "meshes simplified for the web"); code and policies from
  Berkeley-Humanoid-Lite (MIT; policies treated as CC BY-SA 4.0, see
  vendor/berkeley-humanoid-lite/CREDITS.md); MuJoCo 3.15.0 Apache-2.0.
- Expose `window.__bhl = { S, R, selfTest() }` for tests.
- `saver.js`: `window.snSaver = { enter(opts), exit }` per lib/screensaver.js
  protocol (see pages/legged-rl/saver.js). The robot walks a seeded route of
  commands (forward, turns, sidesteps, the odd push), camera calm and wide,
  framed for 9:16 and fill, cuts every 5-12 s, varies per seed.
- Memory: pagehide frees the sim (`S.dispose()`) and the renderer.
- Pause the loop while the tab is hidden.

## Rules

- No browser runs of any kind (no headless Chrome, Playwright, screenshots).
  Validate with node: `node --check` on every JS file, `node tests.mjs`,
  and add node checks for main.js logic that can run without a DOM (for
  example the command mixing and the obs bar grouping), as legged-rl does
  in its tests.mjs / stub-boot.mjs.
- No upstream text or figures from the paper. Numbers in the info text must
  come from robot.js, the configs or this contract.
- Phone first: the robot stays visible while a control changes.
