# bhl-explained — contract

"How Berkeley Humanoid Lite Works". A research explainer of the paper
arXiv:2504.17249 (RSS 2025) and the open-source robot. Its sibling page is
`bhl-playground` (the trained policy walking in MuJoCo in the browser).

## Licence rule (hard)

The paper is under the arXiv non-exclusive licence. Use facts and numbers
only, in our own words. Do not copy paper text or figures, and do not hot-link
project-site images or videos. You may link to the project site, the paper,
the repos, the docs and the YouTube video. Robot files (MJCF, meshes) in
`stella-nova/vendor/berkeley-humanoid-lite` are CC BY-SA 4.0: credit them as
the playground does.

## Template

Follow `pages/trellis2` and `pages/phonebot-explained`: `index.html`,
`style.css`, `main.js`, `data.js` (every number the page shows, each with its
source, for example `{ v: 16, unit: 'kg', src: 'paper III-A' }`), figure
modules, `saver.js`, `tests.mjs`. Head conventions: copy from trellis2
(`[hidden]{display:none!important}`, gpu-guard.js then
`<script src="../../lib/wishlist.js">`). Mobile first. Figures draw only
when scrolled into view and pause off screen.

## Sections (our text)

1. Hero: what it is in two sentences, the key numbers (0.8 m, 16 kg, 22 DoF,
   under $5,000 at US prices), a button to the playground (`#bhl-playground`
   through the shell, as phonebot-explained links its playground).
2. Figure 1, the robot: a 3D view of the real model. Reuse
   `../bhl-playground/robot.js` `loadBHL` plus the MuJoCo Lab renderer, and
   call only `mj_forward` (no walking here). Joint list beside it: tap a
   joint to highlight its body and show its range from the MJCF. A slider
   per joint group, or a "wave" button that animates the arms and legs by
   setting qpos.
3. The actuator: 3D-printed cycloidal gearbox on a drone BLDC motor. Figure 2
   is our own 2D canvas animation of a cycloidal reducer (disc with N-1 lobes
   on N pins, eccentric input, output pins), with a lobe-count slider that
   shows the ratio. The repo config ratio is 15 (`gear_ratio -15`). Link to
   `#harmonic-drive` for the site's 3D cycloidal page. Then the measured
   numbers from section IV in a compact table.
4. The cost: Figure 3 is a bar chart of Table III, US vs China, with hover
   and tap values, and the totals. Read the dataviz rules in the skill file
   at /Users/davidkubala/.claude/skills/dataviz if present, else keep to
   the site's palette.
5. Electronics and the bus: mini PC, IMU, four CAN buses at 1 Mbps, 250 Hz,
   battery. Figure 4 is a timeline: one second of policy ticks (25 Hz),
   CAN frames (250 Hz) and physics steps (simulation at 2 kHz), zoomable.
6. Learning to walk: the observation vector anatomy (Figure 5, 45 boxes
   grouped and labelled; toggle biped 45 / humanoid 75), the MLP shape, the
   action rule, training (Isaac Gym in the paper; the repo now uses Isaac Lab
   and rsl_rl; say both), the domain randomisation and noise from the repo
   config, and zero-shot transfer. Then "try it": link to the playground.
7. Performance factor: the formula, written with MathJax only if the site
   has a pattern for it (see memory: KaTeX breaks in the user's Safari; use
   MathJax SVG from vendor/mathjax@3.2.2) or as plain HTML. Say that the
   paper gives the values only in a figure, so the page gives no numbers.
8. Teleoperation and uses: short.
9. Limits and what is not published: actuator-to-joint mapping, peak torque
   per size, print time, domain randomisation in the paper.
10. Sources and credits.

## Facts

Use only these. Mark repo facts as repo facts.

FACTS (verified against arXiv:2504.17249v1 HTML text, section in brackets, or the repos)
- Title: "Demonstrating Berkeley Humanoid Lite: An Open-source, Accessible, and Customizable 3D-printed Humanoid Robot". Authors: Yufeng Chi, Qiayuan Liao, Junfeng Long, Xiaoyu Huang, Sophia Shao, Borivoje Nikolic, Zhongyu Li, Koushil Sreenath (UC Berkeley). RSS 2025. arXiv 2504.17249 (24 Apr 2025). Licence: arXiv non-exclusive -> facts only, no figures or text.
- 0.8 m tall, 16 kg [III-A]. The MJCF model sums to 16.33 kg (our measurement).
- 22 DoF: two 5-DoF arms with integrated grippers [V-B], two 6-DoF legs. Joint list and ranges in the MJCF (vendor/berkeley-humanoid-lite/mjcf/berkeley_humanoid_lite.xml).
- Two actuator sizes, each a 3D-printed cycloidal gearbox, directly drive the joints [III-A]. Table III: "6512 Actuators (10x)", "5010 Actuators (12x)". The paper does not map sizes to joints. 6512: MAD M6C12 150KV BLDC drone motor, 6811ZZ bearing; driver B-G431B-ESC1; encoder AS5600 magnetic. Repo motor_configuration.json gear_ratio -15 (size not stated).
- PLA, FDM, standard printers; every part fits 200 x 200 x 200 mm [III-C2, docs]. Custom parts "printed within a week", whole robot assembled "in about three days" [III-C3]. No print time or filament mass is published.
- Cost Table III (US / China, USD): Mini PC 129/223; USB-CAN adapters (4x) 68/43; USB hubs (2x) 36/11; BNO085 IMU 13/12; 6S LiPo 70/81; 6512 actuators (10x) 1880/1563; 5010 actuators (12x) 1632/1130; grippers (2x) 72/44; aluminium extrusions 39/3; 3D printed components 200/84; misc structural 50/14; misc electronic 123/28; total 4312/3236. Abstract: "under $5,000" at US prices.
- Electronics [III-A]: Intel N95 mini PC in the torso; BNO085 IMU over USB via an Arduino; each limb on its own 1 Mbps CAN 2.0 bus, four buses, USB-CAN adapters; actuator and IMU communication at 250 Hz; 6S 4000 mAh LiPo, about 30 minutes.
- Performance factor [III-B]: p = (1 / (N h m g)) * sum |tau_max|, phi = p / cost; the paper gives values only in a figure (no numbers to quote). Compared platforms named in II-B: Digit, GR1, THEMIS, OpenLoong, NAO, Unitree H1 and G1, Berkeley Humanoid, MIT Humanoid, Wukong, Toddlerbot.
- Actuator evaluation [IV]: efficiency about 90% across most conditions [IV-A]; transmission stiffness about 319.49 N m/rad [IV-B]; durability 60 h on a 6512 with a 0.5 kg, 0.5 m pendulum, -45 to +90 deg at 0.5 Hz, backlash rose slightly [IV-C]; six actuators from two printers agree within +-0.5 N m torque [IV-D]; max backlash 0.0229 rad, std 0.0042 rad; 5-DoF arm reach test, 4 targets x 100 repetitions, end-effector std 3.433 mm [IV-E].
- Locomotion [V-A]: MLP policy, onboard at 25 Hz; inputs base angular velocity, projected gravity, joint positions and velocities, commanded velocity, previous action; outputs desired joint positions; "Isaac Gym-trained" (the current repo docs use Isaac Lab 2.1 / Isaac Sim 4.5 and rsl_rl; say both); zero-shot sim-to-real; the experiment used "only 30%" of the actuator torque limit.
- From the repo (MIT; facts): obs order cmd(3), gyro(3), gravity(3), q-q0, dq, last action -> 45 numbers (biped) or 75 (humanoid); MLP 45/75 -> 256 -> 128 -> 128 -> 12/22, ELU; q* = q0 + 0.25 a; joint kp 20 legs / 10 arms, kd 2; effort limit 5 N m in the deploy config; training: decimation 4 at sim dt 0.005 (50 Hz), biped 25 Hz override decimation 8; command ranges humanoid vx +-1, vy +-0.5, yaw +-1.5; biped +-0.5, +-0.25, +-1; training obs noise gyro +-0.3, gravity +-0.05, q +-0.05, dq +-2; friction 0.4-1.2, base mass -1 to +2 kg randomised; 6000 iterations "around two hours" (docs).
- Teleop [V-B]: SteamVR base stations and controllers track the operator's hand; headless and VR modes; IK with Pink and Pinocchio; tasks: writing with a marker, unpacking and packing a box, solving a Rubik's Cube, pick and place blocks. No success rates.
- Other uses [V-C]: the 6512 actuator in a course (MECENG 102B); an animatronic anime-style head.
- Limitation [VI]: thermal effects on printed parts over long runs not yet studied.
- Links: https://lite.berkeley-humanoid.org, https://arxiv.org/abs/2504.17249, https://github.com/HybridRobotics/Berkeley-Humanoid-Lite, https://github.com/HybridRobotics/Berkeley-Humanoid-Lite-Assets, https://berkeley-humanoid-lite.gitbook.io/docs

## Tests (`tests.mjs`, node only)

- Every decimal number in index.html text appears in data.js (copy the
  trellis2 check 7 idea).
- data.js cost rows sum to the totals (4312 and 3236).
- The cycloidal ratio function: N pins, N-1 lobes -> ratio N-1.
- Observation layout: 45 = 3+3+3+12+12+12, 75 = 3+3+3+22+22+22.
- `../bhl-playground/robot.js` loads in node and the model has 22 joints
  (reuse the get() helper of bhl-playground/tests.mjs).
- index.html loads gpu-guard.js then wishlist.js, and credits CC BY-SA 4.0.

## Rules

No browser runs of any kind. `node --check` every JS file and run
`node tests.mjs`. No AstroTechs or Stella Nova game content. Do not edit
nav files, thumbnails or other pages; the coordinator does that.
