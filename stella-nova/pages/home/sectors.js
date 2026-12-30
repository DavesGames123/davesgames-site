// ============================================================================
//  SECTORS  ·  the constellations of the home star chart
// ----------------------------------------------------------------------------
//  lib/nav-data.js (SN_NAV) is the page registry: regions, each with its
//  constellations. Each constellation is one sector here. This file adds
//  what the chart needs: a blurb, a lead page, a centre in chart units
//  (1000 x 620), featured keys, and the anchors that it calculates from the
//  centre (LAYOUT).
//
//  Classic script, no ES modules, so the page also runs on file://.
//  Load order: thumbs/list.js, ../../lib/nav-data.js, sectors.js,
//  chart-layout.js, main.js
//  (all defer). It reads window.SN_NAV and O.THUMB_KEYS and adds its
//  exports to O (O = window.Observatory). tools/nav-sync.js also loads this
//  file, to read EXCLUDED, DIRECTORY_ONLY, BLURBS and CREDITS for the home
//  directory, its blurb warnings and the page table of stella-nova/PAGES.md.
//
//  grep -n targets
//    sector text .......... "const SECTOR_TEXT"
//    sector table ......... "const SECTORS"
//    anchor layout ........ "function layoutFor"
//    page blurbs .......... "const BLURBS"
//    search words ......... "const SEARCH_WORDS"
//    thumbnail keys ....... "const THUMBS"
//    featured rail ........ "const FEATURED"
//    flat page list ....... "function allPages"
//    excluded pages ....... "const EXCLUDED"
//    directory-only ....... "const DIRECTORY_ONLY"
//    port credits ......... "const CREDITS"
//    search page list ..... "function searchPages"
// ============================================================================
(function (O) {
'use strict';
const NAV = window.SN_NAV;
const THUMB_KEYS = O.THUMB_KEYS || [];

// Ports of code we did not write, kept off the home showcase: no featured
// spot, card, thumbnail rail, star or directory entry (tools/nav-sync.js
// leaves them out of the directory block). They stay in the shell sidebar.
// Search lists them (since 2026-10-09, at the user's request), tagged
// "port" with the upstream credit from CREDITS: see searchPages().
const EXCLUDED = new Set([
  'mandelbulber',      // port of Mandelbulber2
  'shan-shui',         // port of shan-shui-inf
  'markov-junior',     // port of MarkovJunior
  'holocloth',         // port of Holocloth
  'sdf-clouds',        // port of SDF Clouds
  'refraction-table',  // port of quick-liquid optics
  'thinking-orbs',     // port of RareFormLabs thinking-orbs
  'fractal-flames',    // port of flam3 (GPL-3.0)
  'line-art',          // Rust port of fogleman/ln
  'volume-noise',      // port of TileableVolumeNoise
  'fishdraw',          // port of LingDong-/fishdraw
  'halftone',          // port of glslify/glsl-halftone
  'context-free',      // GPL-2+ build of Context Free (Lentczner, Horigan)
  'randoma11y',        // removed from the site
]);
// Pages listed only in the plain directory: no featured spot, quick link,
// thumbnail rail, star or search result. Their origin is being confirmed.
// Extra words that home search matches for a page, besides its label,
// group, sector, blurb and key. They are not shown. Use them for the words
// a visitor types that the label does not hold (a game it is like, a
// common name, the science term).
const SEARCH_WORDS = {
  studies: 'shader studies wgsl webgpu gokayfem shader-skills raymarching raymarched terrain sky clouds material scenes fbm domain warp ray march sdf procedural generative gallery fragment shader ports',
  'free-energy-diagrams': 'free energy diagram reaction coordinate gibbs energy delta g equilibrium constant k eyring equation activation barrier transition state catalyst hammond postulate kinetic thermodynamic control energetic span atp coupled reactions enthalpy entropy boltzmann',
  'icon-forge': 'icons svg icon set icon style sprite design tokens generate-icons claude skill react css sergio banhos',
  particles4all: 'particles4all webgpu fluid sandbox position based fluids pbf rigid body rigid bodies particles water sph mls-mpm matsuoka solver gpu compute two way coupling',
  'particles4all-maths': 'particles4all maths solver mathematics position based dynamics constraint density lambda pbf kernel poly6 spiky xpbd shape matching rigid body walk-through derivation',
  'basel-problem': 'basel problem pi squared over 6 pi^2/6 zeta 2 euler sine product fourier parseval cauchy wastlund lighthouse coprime probability 6/pi^2 sum of reciprocal squares',
  'riemann-zeta': 'riemann zeta function riemann hypothesis critical line critical strip nontrivial zeros domain colouring coloring complex plane hardy z function gram points dirichlet series analytic continuation functional equation xi bernoulli',
  'zeta-and-primes': 'prime numbers primes zeta euler product explicit formula von mangoldt chebyshev psi perron prime number theorem li logarithmic integral riemann r function music of the primes prime counting',
  'grh-explorer': 'grh generalized riemann hypothesis lean 4 proof dirichlet l-function l function zeros critical line hurwitz zeta characters source code reader formal verification mathlib sernau alpoge anthropic claude',
  'non-euclidean': 'non-euclidean worlds non euclidean geometry impossible space portal portals portal gun bigger on the inside tardis endless hallway infinite corridor penrose stairs droste room mirror hall kaleidoscope scale gate shrink grow labyrinth codeparade hackerpoet ray tracing webgpu first person walk game engine',
  'non-euclidean-v2': 'non-euclidean worlds ii two v2 generated impossible estate estates mansion monastery themes procedural rooms doors portal gun shuffle textured webgpu ray tracing first person walk',
  'non-euclidean-maths': 'portal engine maths mathematics affine map portal frames ray hops scale walker holonomy volume mismatch bvh hop limit non euclidean geometry explained',
  'print-gallery': 'escher print gallery prentententoonstelling droste effect conformal map complex logarithm riemann surface torus elliptic curve lenstra de smit recursive picture riemannian geometry curvature',
  'sudoku-geometry': 'sudoku puzzle phistomefel phistomephel ring set equivalence theory set theory multiset numberphile cracking the cryptic simon anthony gurth symmetry latin square graph colouring coloring chromatic polynomial exact cover dancing links algorithm x 17 clue burnside group theory 45 secret',
  billiard: 'pool billiards 8-ball eight ball 9-ball nine ball snooker cue ball pool table pocket rack break shot ghost ball cut angle 90 degree rule 30 degree rule throw english side spin top spin follow draw stun rolling sliding friction elastic collision momentum impulse line of centres tangent line vectors velocity acceleration components manim ai plays itself trick shot physics',
  'pattern-animator': 'animated patterns animation motion graphics loop seamless loop looping gif webm mp4 video export generative art pattern designer motion design kinetic op art moire truchet tiling guilloche spirograph colour cycle color cycle palette cycling morph keyframes timeline easing ease sine bounce noise wallpaper background screensaver svg png frames',
  'fly-duel': 'fruit fly drosophila brain connectome mushroom body neurons neuroscience card game trading card game tcg magic the gathering mtg deck duel play against ai reinforcement learning dopamine flywire hemibrain',
  diamond: 'gem gemstone jewel jewellery jewelry brilliant cut diamond ring sapphire ruby emerald moissanite cubic zirconia facets dispersion fire sparkle total internal reflection snell fresnel aset',
  'gravity-lab': 'gravity sandbox n-body nbody orbits lagrange points three-body slingshot black hole galaxies tidal tails kepler',
  'planet-collision': 'planet collision giant impact moon crashes into earth theia moon formation sph smoothed particle hydrodynamics synestia melt debris',
  'roche-limit': 'roche limit tidal disruption rings saturn moon breakup shoemaker-levy comet rubble pile',
  'stem-splitter': 'stem separation source separation demucs htdemucs vocal remover karaoke instrumental acapella isolate vocals drums bass guitar piano unmix split stems ai music offline',
  'facet-head-model': 'facet parametric head model face 3d morphable model 3dmm pca regional pca rank flame facs action units blendshapes expression identity laplacian least squares unposing electronic arts ea siggraph asia arxiv paper',
  'planimeter': 'planimeter greens theorem area line integral curl vector field amsler polar linear measuring wheel zero circle swept area instrument calculus',
  'blast-scaling': 'dimensional analysis buckingham pi blast wave taylor sedov von neumann point explosion energy scaling similarity solution shock supernova remnant units exponents log-log fit',
  'zigzag-needlepoint': 'zigzag needlepoint embroidery cross stitch tent stitch bargello tartan chart pattern maker image to stitches colour reduction thread canvas mesh count',
  'typewriter-mechanism': 'typewriter mechanism typebar key lever escapement carriage platen ribbon vibrator segment type guide bell margin linkage how a typewriter works 3d',
  'typewriter': 'typewriter type a letter page ink ribbon overstrike carriage return margin bell monospace typing writing paper retro',
  'phonebot-playground': 'phonebot playground humanoid biped robot mujoco physics walk gait servo torque model push balance pose joints ucla romela',
  'bhl-playground': 'berkeley humanoid lite bhl playground humanoid robot biped walking policy reinforcement learning mujoco sim2sim push payload torque latency drive',
  'anneal': 'anneal google rust formal verification verifier lean 4 proof assistant unsafe undefined behaviour ub mir miri lean-miri minirust kernel tcb trusted computing base specification receipt zerocopy security',
  'scene-anything': 'sceneanything scene anything nvidia video to 3d blender agents owner author judge harness level of detail mesh reconstruction lyra sam mask2former sign test paper',
  'mosaic4d': 'mosaic4d mosaic 4d mesh generation video to 4d dynamic mesh ray anchored box pixel aligned pixal3d trellis tum niessner borth h-rope hadamard rope box token scale depth actionbench 4d scene paper',
  'ariadne': 'ariadne tokenizer discrete tokens physics pde simulation compression mesh point cloud quadtree octree patches graph neural network gnn phaedra vq codebook morphology amplitude 23 bit partition of unity neural field signed distance sdf geometry siren inr eth zurich mishra lingsch',
  'nobody-head': 'nobody digital human face head skin rendering webgpu melanin haemoglobin hemoglobin blood subsurface scattering pores specular ggx hair strands soft body xpbd cheek eyes gaze blink saccade baked realtime ediz ege mercan',
  'qapt': 'qapt question aware path tracing vision language model vlm vqa adaptive sampling samples per pixel spp relevance budget russian roulette diffuse glossy transmission asymmetric attention visual tokens qwen blender cycles tum niessner fan rendering agent critic paper',
  'proxima1': 'proxima-1 proxima1 spaitial phone video to 3d world simulation ready physics mujoco urdf isaac sim usd glb convex collider mass material movable support fixed robotics digital twin pbr mesh',
  'bhl-explained': 'berkeley humanoid lite bhl explained open source 3d printed humanoid robot cycloidal actuator gearbox cost bill of materials can bus isaac rsl_rl paper rss',
  'phonebot-explained': 'phonebot explained phone humanoid robot ucla romela sim-to-real servo model dynamixel ppo mujoco mjx mirror symmetry reinforcement learning paper',
  'pengpt-draw': 'pengpt sketchpad drawing model text to sketch doodle pen strokes draw svg quick draw transformer',
  'pengpt': 'pengpt handwriting generator cursive print pen strokes write a page letter note transformer greydanus svg png print ruled paper hands',
  'pengpt-explained': 'pengpt explained handwriting transformer stroke tokens bpe byte-pair grid walk writer vector cross-attention ablation greydanus paper machine learning',
  'autoregressive-view-model': 'avm autoregressive view model world model video diffusion transformer novel view synthesis 3d scene generation camera control in-context learning retrieval kv cache flow matching distillation meta oxford arxiv paper',
  'thunder-acoustics': 'thunder lightning rumble thunderclap acoustics sound propagation flash to bang distance storm return stroke n-wave few spectrum shadow zone refraction temperature inversion echo fdtd wave equation air absorption iso 9613 spectrogram',
  'weather-map': 'weather forecast weather map live weather radar doppler nexrad satellite clouds cold front warm front stationary front occluded front isobars high pressure low pressure temperature fahrenheit celsius rain snow storm meteorology meteorologist tv weather news weatherman united states usa us map forecast 10 day hourly wpc nws noaa open-meteo screensaver',
  'thermal-convection': 'thermal convection heat convection rayleigh benard rayleigh-benard benard cells marangoni hexagons soup pot boiling buoyancy boussinesq navier stokes heat equation rayleigh number prandtl nusselt plumes solar granulation sun surface granules plasma voronoi cross section temperature gradient',
  dlaf: 'dla diffusion-limited aggregation diffusion limited aggregation fogleman dlaf fractal random walk brownian motion cluster growth lichtenberg crystal dendrite snowflake heatmap gradient 3d csv particles branching',
  'plant-growth': 'plant tree growth grow a tree space colonisation colonization runions l-system botany oak conifer pine willow fern cherry blossom flowers roots dla dlaf pipe model heatmap gradient garden procedural',
  'coral-reef': 'deep ocean explorer rov squad abyss twilight zone seamount seafloor coral reef coral reefs dla diffusion-limited aggregation dlaf fogleman marine snow staghorn sea fan gorgonian table coral brain coral bleaching ocean current caustics underwater growth heatmap kaandorp',
  'coral-species': 'coral species one colony staghorn sea fan table coral brain coral finger leather coral dla diffusion-limited aggregation dlaf fogleman polyps sdf 360 underwater growth heatmap',
  'cnn-explainer': 'cnn convolutional neural network cnn explainer tiny vgg convolution kernel filter feature map relu activation max pooling flatten dense softmax image classification receptive field deep learning machine learning stride padding poloclub',
  'tensor-calculus': 'tensor tensor calculus index notation einstein summation upper and lower indices contravariant covariant metric contraction christoffel covariant derivative riemann ricci einstein field equations penrose diagram birdtrack tensor network einsum jacobian levi-civita kronecker delta',
  'dla-terrain': 'terrain generator procedural terrain landscape world generator mountains ridges dla diffusion-limited aggregation dlaf branched flow erosion rivers lakes fjords islands biomes forests grass weather day night cycle sunset storm snow fog volumetric haze clouds drone webgpu',
};

const DIRECTORY_ONLY = new Set(['qave', 'origami']);

// Upstream credit of each port, one short line. Search shows it on the
// result row and searches its words, and every key here also gets the
// search tag "port". Two kinds of port are here: the EXCLUDED ones above,
// and the Ten Minute Physics ports, which the home shows like our own
// pages, because each one carries the credit bar of
// widgets/ten-minute-physics/kit.js.
const TMP = n => 'Ten Minute Physics #' + n + ' by Matthias Müller (MIT)';
const CREDITS = {
  'wasm4-arcade': 'WASM-4 runtime by Bruno Garcia (ISC); 19 community carts under MIT, BSD-2-Clause and ISC',
  'retro-shelf': 'Freeware games released by their owners; DOSBox via js-dos (GPL-2.0), ScummVM (GPL-3.0), EmulatorJS (GPL-3.0)',
  'mandelbulber': 'Mandelbulber2 by Krzysztof Marczak and team (GPL-3.0)',
  'shan-shui': 'shan-shui-inf by Lingdong Huang (MIT)',
  'markov-junior': 'MarkovJunior by Maxim Gumin',
  'holocloth': 'Holocloth by Dmitry Kurash (MIT)',
  'sdf-clouds': 'SDF Clouds by Alex Foulon',
  'refraction-table': 'optics after quick-liquid (MIT)',
  dlaf: 'dlaf by Michael Fogleman (MIT)',
  'plant-growth': 'roots grown with a port of dlaf by Michael Fogleman (MIT)',
  'coral-reef': 'coral grown with a port of dlaf by Michael Fogleman (MIT)',
  'coral-species': 'coral grown with a port of dlaf by Michael Fogleman (MIT)',
  'dla-terrain': 'ridges grown with a port of dlaf by Michael Fogleman (MIT); CC0 models from Poly Haven and ambientCG',
  'thinking-orbs': 'thinking-orbs by RareFormLabs (MIT)',
  'fractal-flames': 'flam3 by Scott Draves (GPL-3.0)',
  'line-art': 'ln by Michael Fogleman (MIT)',
  'volume-noise': 'TileableVolumeNoise by Sébastien Hillaire (MIT)',
  'fishdraw': 'fishdraw by Lingdong Huang (MIT)',
  'halftone': 'glsl-halftone (MIT)',
  'context-free': 'Context Free by Mark Lentczner and John Horigan (GPL-2+)',
  'cannonball-2d': TMP(1), 'cannonball-3d': TMP(2), 'cannonball-vr': TMP(2),
  'pinball': TMP(4), 'bead-on-wire': TMP(5),
  'many-beads': TMP(5), 'pendulum-short': TMP(6), 'triple-pendulum': TMP(6),
  'soft-body-interaction': TMP(8), 'soft-bodies': TMP(10),
  'spatial-hashing': TMP(11), 'soft-body-skinning': TMP(12), 'cloth': TMP(14),
  'cloth-self-collision': TMP(15), 'euler-fluid': TMP(17),
  'flip-fluid': TMP(18), 'julia-fractals': TMP(19), 'fire-simulation': TMP(21),
  'rigid-bodies': TMP(22), 'joints': TMP(25),
  particles4all: 'Particles4All by Ryo Matsuoka (MIT)',
  pengpt: 'PenGPT model, sampler and weights by Sam Greydanus (Apache-2.0)',
  'zigzag-needlepoint': 'after zigzag by simpsoka (Apache-2.0); independent implementation, no zigzag code',
  'pbf-boundary': 'Ten Minute Physics contribution by Sergii Biloshytskyi, for Matthias Müller (MIT)',
};
const PORTS = new Set(Object.keys(CREDITS));

// Keys that have a thumbnail in thumbs/<key>.jpg. Others get generated art.
const THUMBS = new Set(THUMB_KEYS);

// Chart text per constellation id. at is the centre [x, y] in chart units.
// The centres are not on rows or columns, so the chart does not read as a
// grid. tilt (degrees) turns the ring of groups, so no two sectors align.
// lead is the page the inspector opens first. The game sector's lead is an
// in-page anchor (#features).
const SECTOR_TEXT = {
  game: { at: [99, 128], tilt: 20, lead: 'features',
    blurb: 'Stella Nova is a space-colony sim. Mine ore, smelt alloys, grow a grid station and govern a crew across a solar system that runs on real n-body physics.' },
  wiki: { at: [140, 300], tilt: -55, lead: 'wiki',
    blurb: 'The player handbook, live. Look up every item, module and tech, plan a station on the real grid, trace every crafting chain, design ships and flags, and meet your crew.' },
  community: { at: [70, 448], tilt: 91, lead: 'starward-belt',
    blurb: 'Pages made with and for the people around the game: a tribute, a player-made map of the belt, the translation tool and the live flight board.' },
  space: { at: [317, 167], tilt: -15, lead: 'hohmann',
    blurb: 'Orbits you can plan and planets you can fling: transfer burns, real satellites, an n-body sandbox, a galaxy, a black hole and a wormhole.' },
  quantum: { at: [552, 75], tilt: 58, lead: 'orbital',
    blurb: 'Atoms and qubits: hydrogen orbitals in 3D, quantum circuits that encode and decode data and images, and a particle collider.' },
  chemistry: { at: [612, 271], tilt: 30, lead: 'periodic-table',
    blurb: 'The elements and what they make: a periodic table in eleven shapes with the live atom of every element, the spectral lines of every element, two atoms that share an electron, over a thousand molecules in 3D, and famous syntheses step by step.' },
  life: { at: [730, 150], tilt: -40, lead: 'protein-viewer',
    blurb: 'Real protein structures, a chain that folds and viruses in 3D, a human skull and skeleton you can pull apart, CT scans from the X-ray up, neurons that fire, and plants, coral and an epidemic that grow.' },
  fluids: { at: [888, 104], tilt: 73, lead: 'particles4all',
    blurb: 'Stable fluids, grid, FLIP and particle water, a wind tunnel and fire, and the Navier-Stokes equations from 1D to the open blowup question.' },
  earth: { at: [800, 290], tilt: 15, lead: 'tidal-currents',
    blurb: 'The planet at work: real tidal currents, a terrain generator, 540 million years of drifting continents, 3D cities from map data and from a seed, and map projections.' },
  weather: { at: [710, 270], tilt: -40, lead: 'weather-map',
    blurb: 'Weather you can watch: live US weather on a globe, tropical storms, the thunder of a lightning channel, and the convection cells that make clouds and solar granules.' },
  fields: { at: [350, 295], tilt: 93, lead: 'magnetlab',
    blurb: 'Magnets, currents and Maxwell’s equations, then light itself: aperture diffraction, the double slit and circular polarization.' },
  patterns: { at: [447, 95], tilt: -58, lead: 'attractorlab',
    blurb: 'Simple rules, rich results: strange attractors, vector fields, reaction-diffusion, Lenia, the Game of Life, Julia sets and diffusion-limited aggregation.' },
  maths: { at: [472, 445], tilt: -17, lead: 'tensor-calculus',
    blurb: 'Mathematics you can turn in your hands: the Ulam spiral, Ramanujan’s series for pi, fair and loaded dice, the Hopf fibration, and tensor calculus in three linked views.' },
  sound: { at: [618, 391], tilt: 34, lead: 'chordlab',
    blurb: 'Hear the maths. A live chord detector, harmony wheels, and resonance figures and drums that turn vibration into shapes you can see.' },
  machines: { at: [940, 261], tilt: -7, lead: 'four-stroke-engine',
    blurb: 'Engines and the parts that carry their power, in working 3D models: Stirling, four-stroke, Wankel and radial engines, gear types and planetary sets, a manual gearbox, a CVT, universal joints and pumps.' },
  clockwork: { at: [950, 347], tilt: 38, lead: 'watch-movement',
    blurb: 'Mechanisms that step, tick and count: Geneva drives, cams and linkages, ratchets, a sewing machine, a watch movement, a pendulum clock, the Antikythera mechanism, mechanical calculators, the Enigma and a lock.' },
  dynamics: { at: [764, 443], tilt: -30, lead: 'triple-pendulum',
    blurb: 'The physics of motion: a pool table where the computer plays itself; cannonballs, pinball, pendulums, beads on wires and rigid bodies from Ten Minute Physics by Matthias Müller.' },
  robotics: { at: [800, 565], tilt: -30, lead: 'articraft',
    blurb: 'Robots and the parts that move them: 66 AI-made articulated objects to drive and drag, the MuJoCo engine live, joint simulation, walking robot policies, and harmonic drives and ball screws.' },
  softbody: { at: [591, 469], tilt: -5, lead: 'cloth',
    blurb: 'Things that bend, from Ten Minute Physics by Matthias Müller: soft bodies you can grab and skin, and cloth that drapes and collides with itself.' },
  papers: { at: [608, 226], tilt: -5, lead: 'gravitational-imaging',
    blurb: 'Recent papers, explained with live figures: a million-solar-mass clump found by gravitational lensing, how AlphaFold predicts a protein structure, and a benchmark of coding agents that rebuild moving scenes.' },
  shaders: { at: [453, 499], tilt: -20, lead: 'sdf-solids',
    blurb: 'Live WebGPU shader tables in WGSL: noises, fields, colour, lighting, sampling and signed-distance solids, each with its source one click away.' },
  effects: { at: [487, 512], tilt: 10, lead: 'fire',
    blurb: 'The visual effects of the game: explosions, engine plumes, beams, fire, smoke and heat haze.' },
  rendering: { at: [860, 500], tilt: -50, lead: 'supernova',
    blurb: 'Rendering techniques you can steer: ray marching, sphere tracing, a path tracer, glass and mirrors, volumes and a voxel world.' },
  generative: { at: [350, 339], tilt: 13, lead: 'nonflowers',
    blurb: 'Pictures grown from code: ink landscapes, fish, mushrooms and flowers drawn stroke by stroke, rule grammars that build worlds, and 3D line art.' },
  finance: { at: [692, 590], tilt: -37, lead: 'market-forecast',
    blurb: 'Pretrained forecasters, run in your browser, honest about their odds. Market Forecast reads like a stock page, but the fan beyond the price is a probabilistic forecast from Amazon’s Chronos models on your GPU, with a portfolio analysis and a backtest of how often the 80% band held. Demo data is synthetic; your own free API key brings live tickers.' },
  tools: { at: [274, 562], tilt: -20, lead: 'manim-live',
    blurb: 'Our own tools for making things: real Manim animations compiled in your browser, a pattern designer, thread art and halftone prints, PBR materials, an SDF modeller, a node compositor, a writing tool that cuts padding, a Pascal editor, a science toolkit and a sunlight study.' },
};

// One sector per constellation, in nav order.
const SECTORS = [];
NAV.forEach(r => r.constellations.forEach(c => {
  const t = SECTOR_TEXT[c.id] || { at: [500, 310], lead: c.groups[0].p[0][0], blurb: '' };
  SECTORS.push({ id: c.id, name: c.label, short: c.short, glyph: c.icon, color: c.color,
    region: r.id, regionName: r.label, blurb: t.blurb, lead: t.lead, at: t.at, tilt: t.tilt || 0, label: t.at });
}));

// The game constellation also points into this page and to the stores.
const GAME_STARS = [
  { href: '#features', label: 'Features', sub: 'What you command' },
  { href: '#media', label: 'Gameplay', sub: 'Video and screenshots' },
  { href: '#download', label: 'Download the demo', sub: 'Windows and macOS' },
  { href: '#report', label: 'Report a bug', sub: 'Straight to the dev' },
  { href: 'https://store.steampowered.com/app/4474070/Stella_Nova/?utm_source=davesgames.io&utm_medium=home&utm_campaign=site&utm_content=sectors', label: 'Steam', sub: 'Wishlist and demo', ext: true },
  { href: 'https://discord.gg/SkJDmnRmdJ', label: 'Discord', sub: 'Talk to Dave', ext: true },
];

// Short lines for the pages that appear on cards. Others show their group.
const BLURBS = {
  'watch-movement': 'A pocket watch that runs, then comes apart.',
  'watch-randomizer': 'Roll a pocket watch, wristwatch, wall clock or alarm clock.',
  'stirling-engine': 'A Stirling engine cut open, with a live P-V loop.',
  'four-stroke-engine': 'An inline four, exploded: crank, valves, Otto cycle.',
  'wankel-engine': 'A Wankel rotor in its epitrochoid, three chambers live.',
  'differential': 'A rear axle opened up: open, clutch and Torsen units.',
  'planetary-gearbox': 'Hold the sun, carrier or ring; then a Simpson set.',
  'pin-tumbler-lock': 'Key in: each pin stack splits on the shear line.',
  home: 'This page: the overview and the chart.',
  translate: 'Help put Stella Nova in your language.',
  wiki: 'Every item, module and tech, linked.',
  research: 'The tech tree, prerequisite by prerequisite.',
  'social-dynamics': 'The named ideas behind crew social life.',
  guide: 'Every module, room and rule of a station.',
  planner: 'Lay out a station on the real game grid.',
  crafting: 'The full tree from ore to reactor core.',
  shipdesigner: 'Hull, engines, livery. Build your ship.',
  flagdesigner: 'Design the banner your colony flies.',
  selection: 'How picking and grouping works in game.',
  behaviors: 'The work states behind every citizen.',
  controls: 'Every key and mouse binding.',
  hohmann: 'Plan the cheapest burn between two orbits.',
  leo: 'Thousands of real satellites in low orbit.',
  gravity: 'A Barnes-Hut n-body sandbox. Fling planets.',
  galaxy: 'A spiral galaxy that holds its own arms.',
  forge: 'Sculpt and paint a planet from noise.',
  blackhole: 'Gravitational lensing around a Schwarzschild hole.',
  wormhole: 'Fly through an Ellis wormhole.',
  'gravitational-imaging': 'A million Suns of dark mass, found by the dent it makes in a lensed arc.',
  orbital: 'Hydrogen orbitals in 3D, VR ready.',
  'molecular-bond': 'Watch two atoms share an electron.',
  'hydrogen-table': 'Every hydrogen wave function, side by side.',
  'exotic-atoms': 'Rydberg giants to n = 300, positronium, trilobite molecules and the field of the electron cloud.',
  'protein-viewer': 'Real protein structures in 3D, 37 presets.',
  'protein-folding': 'Watch a chain fold into its native shape.',
  alphafold: 'How AlphaFold turns a sequence into a structure.',
  'enzyme-design': 'Design an enzyme from scratch: hold the chemistry still and grow a protein around it.',
  '4d-codebench': 'Can coding agents rebuild a moving scene from video? Play the benchmark in your browser.',
  'cnn-explainer': 'A real convolutional network sorts a photo in your browser. Watch every kernel, ReLU, pool and softmax step.',
  'tensor-calculus': 'Tensor calculus in three linked views: the index equation, a 3D picture and its Penrose diagram, played step by step.',
  'human-skull': 'A human skull in 51 parts, pulled apart.',
  'human-skeleton': 'Explode a skeleton and inspect all 200 bones.',
  fluidlab: 'Jos Stam stable fluids on the GPU.',
  'ns-flow3d': 'Navier-Stokes in a 3D box.',
  magnetlab: 'Drag magnets and see the field lines.',
  maxwell: 'The four equations, animated.',
  cornell: 'A path tracer in the browser.',
  'double-slit': 'Interference, one photon at a time.',
  'geneva-cams': 'Turn steady rotation into steps: a Geneva drive and a disc cam in 3D.',
  linkages: 'Bars and pins that draw curves, a true straight line, and a walking step.',
  'manual-gearbox': 'A five-speed gearbox cut open: shift and watch the synchros lock each gear.',
  'harmonic-drive': 'The reducers inside robot joints: a flexing strain wave gear and a cycloidal drive.',
  'photon-caustics': 'Trace photons through mirrors, lenses and water and watch caustics form, in 2D and in a 3D pool.',
  attractorlab: 'Lorenz, Rossler, Thomas and friends.',
  'wave-membrane': 'Chladni modes of a vibrating drum.',
  'chladni-plate': 'Sand finds the nodal lines of guitar and violin tops.',
  'reaction-diffusion': 'Gray-Scott patterns that grow and split.',
  lenia: 'Continuous cellular life.',
  chordlab: 'Sing or play: it names the chord live.',
  'string-lab': 'Pluck, strum and bow a guitar and a violin in slow motion and see the harmonic ratios.',
  harmonywheel: 'The circle of fifths you can spin.',
  'stem-splitter': 'Split a song into drums, bass, vocals and more with Demucs, on your device.',
  'resonance-table': 'Resonance figures for every mode.',
  noise: 'Perlin, simplex, Worley and more, live.',
  fields: 'Compute-shader fields and flows.',
  sims: 'GPU simulations side by side.',
  'dot-field': 'Halftone and dot-matrix fields.',
  color: 'Tone curves and palettes in WGSL.',
  lighting: 'BRDFs and light models compared.',
  bench: 'Wire nodes from every table together.',
  supernova: 'A raymarched fractal orb.',
  orbs: 'Soft volumetric presence orbs.',
  voxel: 'Fly through an endless voxel world.',
  'sdf-solids': '78 signed-distance solids, glass to gold.',
  studies: '24 raymarched terrain, material and sky studies in WGSL, one with a progressive radiosity gather.',
  'shader-worlds': 'Swim an abyssal kelp garden: a WebGPU world in WGSL.',
  'liquid-metal': 'Chrome blobs that melt and merge.',
  'sdf-lab': 'Model with distance fields, Forge style.',
  explosion: 'The game’s explosion effects.',
  flare: 'Engine plumes and thruster flares.',
  'tidal-currents': 'Real tidal current data, animated.',
  solar: 'Sun paths for any place and date.',
  matlab: 'Author PBR materials with a live sphere.',
  'pascal-editor': 'Pascal, the open-source 3D building editor.',
  'starward-belt': 'A player-made map of the belt.',
  fire: 'Procedural fire, many variants.',
  'fire-ev1': 'An evolved set of fire shaders.',
  smoke: 'Plumes, puffs and drifting smoke.',
  'heat-diffraction': 'Heat haze that bends the image.',
  'heat-metal': 'Metal that glows from a hot spot.',
  polar: 'Spirals, rosettes and lattices in WGSL.',
  sdf2d: 'Every 2D signed-distance shape.',
  beam: 'Lasers, beams and decals.',
  'glass-cube': 'Light bending through glass.',
  diamond: 'Fire and sparkle traced through cut gems.',
  platonic: 'Platonic solids in mirrored shells.',
  'branched-flow': 'Light that splits into branching paths.',
  postfx: 'Bloom, grain and grading passes.',
  sampling: 'Sampling patterns, side by side.',
  diffraction: 'Light through an aperture.',
  polarization: 'Watch a wave twist as it travels.',
  'biot-savart': 'The field around a current.',
  'twenty-to-four': 'A field study in four panels.',
  'smith-chart': 'Impedance on the Smith chart.',
  flowlab: 'Flow lines through vector fields.',
  'ns-flow2d': 'Navier-Stokes on a 2D grid.',
  'ns-burgers': 'Shocks form in the Burgers equation.',
  'ns-vortex': 'A vortex that may blow up.',
  'resonance-figure': 'Lissajous figures from two tones.',
  'resonance-3d': 'Resonance figures in 3D.',
  chordchart: 'Every chord shape on one chart.',
  // Pages that had no line before 2026-10-09 (tools/nav-sync.js now
  // warns when a registered page has none).
  'flight-board': 'A split-flap board for any airport, from live ADS-B.',
  'roche-limit': 'An icy moon crosses the Roche limit and becomes a ring.',
  'gravity-lab': 'Throw planets, stars and black holes into a GPU gravity sandbox.',
  'planet-collision': 'Two planets collide as molten particles: the Moon hits Earth.',
  'chandrasekhar-limit': 'Why no white dwarf weighs more than 1.4 Suns.',
  molecules: 'Over a thousand molecules, skeletal formula beside 3D.',
  reactions: 'Watch molecules change in 3D through famous syntheses.',
  'free-energy-diagrams': 'How to read a free energy reaction diagram: the barrier, K, catalysts and the Hammond postulate, in live figures.',
  'octane-number': 'Why some fuels knock: the octane scale, a live cylinder, and fuels in 3D.',
  'icon-forge': 'Pick one of 8 icon styles and make a set of 153 icons. Export SVG, sprite, CSS, icon-style.json or React.',
  'periodic-table': 'Eleven shapes of the table, and the live atom of every element.',
  'alto-sax': 'Every key, rod, spring and pad of an alto sax in 3D: press a key or pick a note and watch the linkages move.',
  'wfc-city': 'Walk an endless city that wave function collapse builds round you, block by block, in Rust and WebGPU.',
  'spectral-lines': 'The bright lines of every element, from NIST data: glowing spectra, a living level diagram, a lamp colour you can heat.',
  qave: 'Quantum algorithms step by step in 3D.',
  'qft-flow': 'Four qubit phase knobs and the spectrum a QFT reads out.',
  'qft-store': 'Write bytes into qubit rotation angles and read them back.',
  frqi: 'Store an image in qubits with FRQI, layer by layer.',
  'particle-collider': 'Collide two particles and trace the products.',
  'virus-atlas': 'Real virus capsids from the PDB: assemble, peel, explode.',
  'ct-explained': 'How CT works, from X-ray shadows to slices.',
  'ct-lab': 'Scan phantoms, fill the sinogram, break the image.',
  'ct-lab-3d': 'CT scan a real walnut, a rabbit, a skull or a mosquito in amber, then slice it.',
  'em-explorer': 'Zoom from a whole fly brain or mouse cortex down to single synapses in open EM data.',
  'neuron-lab': 'A 3D neuron: watch a spike run along its branches.',
  'neuron-network': 'A cortical column of spiking cells in a gamma rhythm.',
  'ancient-earth': 'The Earth from 540 million years ago to today.',
  outbreak: 'Diseases spread between cities on a 3D globe (a toy model).',
  'wind-tunnel': 'Lattice Boltzmann flow around a cow, a car or a wing.',
  'city-atlas': 'Twenty-one 3D cities with real terrain, currents and wind.',
  'map-generator': 'Grow a procedural city from a seed (after MapGenerator).',
  'storm-globe': 'Today’s storms on a globe of real GFS winds.',
  'weather-map': 'Live US weather on a real globe: fronts, radar, forecasts.',
  'thunder-acoustics': 'Draw a lightning channel and hear the thunder arrive.',
  'facet-head-model': 'Cut a head model into regions and get more out of a few hundred scans.',
  'autoregressive-view-model': 'A scene made as a stream of views, with no 3D model.',
  'map-projections': '26 map projections, Tissot circles and a true-size tool.',
  'ns-equations': 'The Navier-Stokes terms one at a time in 1D.',
  'ns-wave': 'The blowup question through a wave model.',
  'ns-geometry': 'The blowup question through the geometry of the flow.',
  'antenna-fields': 'Radio waves leave a dipole, a loop and an array.',
  sstv: 'Slow-scan television: a picture sent as sound, decoded live.',
  'breadboard-lab': 'Build circuits on 3D breadboards and test them live.',
  'wasm4-arcade': 'Open-source WASM-4 fantasy console carts in a CRT arcade cabinet.',
  'retro-shelf': 'Freeware classics (DOOM shareware, Beneath a Steel Sky and more) in DOSBox and ScummVM, or your own disc.',
  'photon-caustics-3d': 'Sunlight through waves draws caustics on a pool floor.',
  'game-of-life': 'Conway’s Life on the GPU, with a pattern library.',
  'ulam-spiral': 'Primes form lines in the Ulam spiral and 21 more layouts.',
  'ramanujan-pi': 'Race Ramanujan-Sato series for pi, digit by digit.',
  'hopf-fibration': 'The 3-sphere as linked circles, in 3D.',
  dice: 'Physics dice from d4 to d20, tested for fairness.',
  'sudoku-geometry': 'The Phistomefel ring and the set theory under every sudoku.',
  'basel-problem': 'Six proofs that 1 + 1/4 + 1/9 + ... = pi squared over 6.',
  'riemann-zeta': 'The zeta function in the complex plane: colour maps, zeros, Z(t).',
  'zeta-and-primes': 'From the Euler product to the explicit formula: zeros make primes.',
  'grh-explorer': 'Read a Lean 4 proof of the Generalized Riemann Hypothesis: five theorems, an L-function lab and 796 source files.',
  'non-euclidean': 'Walk through impossible spaces joined by portals, and build your own.',
  'non-euclidean-v2': 'Walk generated impossible estates in four themes, with doors that turn, scale and mirror.',
  'non-euclidean-maths': 'The maths of the portal engine: frames, the map M, ray hops, holonomy and volume mismatch.',
  'print-gallery': 'The conformal twist in Escher\'s Print Gallery, live on the GPU.',
  'radial-engine': 'A radial aero engine cut away: master and link rods.',
  'gear-types': 'Spur, helical, bevel, worm and rack gears in 3D.',
  cvt: 'A push-belt CVT and a toroidal drive change ratio.',
  'universal-joints': 'Cardan joints, their ripple, and a Rzeppa CV joint.',
  'ball-screw': 'Lead screw against ball screw: travel, balls, efficiency.',
  spirograph: 'Toothed gears draw hypotrochoids and epitrochoids.',
  ratchets: 'Ratchet, sprag clutch and freehub: drive one way, slip the other.',
  'sewing-machine': 'A lockstitch machine: needle, hook, bobbin and feed dog.',
  'pendulum-clock': 'Three escapements on a pendulum clock, simulated.',
  antikythera: 'The Antikythera gear train, cranked day by day.',
  pumps: 'Gear, vane and Roots pumps move fluid pockets.',
  'swashplate-pump': 'An axial piston pump on a tilted swashplate.',
  calculators: 'The Pascaline and the Curta carry digit by digit.',
  curta: 'The Curta calculator in 3D, part by part.',
  'enigma-rotors': 'The Enigma rotor stack, from key to lamp.',
  origami: 'Draw a crease pattern and watch it fold.',
  articraft: 'Drive, drop and drag 66 AI-generated articulated objects from the Articraft dataset in MuJoCo physics.',
  'mujoco-lab': 'The MuJoCo physics engine live: robots, ragdolls, dominoes and cloth.',
  'lose-the-modifier': 'Turn “very tired” into one strong word.',
  'legged-rl': 'Walking robot policies in MuJoCo, in your browser.',
  'mrna-vaccine': 'The decades of science behind the 2020 mRNA vaccines.',
  'black-october': 'The October 2026 security incidents, event by event, with every source.',
  'dark-matter-halo': 'Where the Milky Way keeps its dark matter, and how sure we are.',
  'fly-duel': 'Two model fruit fly brains, wired from the connectome, learn a card duel.',
  'circular-rydberg': 'Giant circular electron orbits that lived 11 ms at room temperature.',
  'alpha-qudits': 'A proposed closed form for the fine-structure constant from entangled qudits, explained.',
  'stereogram-maker': 'Hide real scanned objects in single-image stereograms over 54 patterns.',
  'stereogram-history': 'From Wheatstone to Julesz to Tyler: how one image came to hold two views.',
  'volume-noise': 'Tileable 3D Perlin-Worley noise for clouds, in WGSL.',
  halftone: 'Photos as halftone dots and rosettes, in WGSL.',
  'thread-art': 'A portrait drawn by one thread from peg to peg.',
  'planimeter': 'Trace a shape with a 3D planimeter and see why its wheel reads the area: Green\'s theorem.',
  'blast-scaling': 'How units alone give the energy of a point explosion: E is about rho R^5 / t^2.',
  'zigzag-needlepoint': 'A live needlepoint canvas and a tool that turns a picture into a stitch chart.',
  'typewriter-mechanism': 'A 3D manual typewriter: press a key and follow the lever, the typebar and the escapement.',
  'typewriter': 'Type a page on a manual typewriter, with struck ink, overstrikes and a margin bell.',
  'phonebot-playground': 'Drive, push and pose a small phone-driven biped in live MuJoCo physics.',
  'bhl-playground': 'Drive the open-source Berkeley Humanoid Lite with its own trained walking policy.',
  'bhl-explained': 'A 3D-printed humanoid under $5,000: printed cycloidal actuators, a CAN bus and a learned walk.',
  'phonebot-explained': 'How a $400 humanoid uses a phone as its brain, and how its walk is learned.',
  'pengpt-draw': 'Type what to draw and a small pen model sketches it stroke by stroke.',
  'pengpt': 'Type a page of text and a 6 MB transformer writes it by hand, in 1,192 hands.',
  'pengpt-explained': 'How a small transformer turns pen strokes into tokens and holds one hand steady over a page.',
  'refraction-table': 'Glass panels that bend, split and frost the light.',
  'fractal-flames': 'flam3 fractal flames on the GPU: mutate and morph.',
  'biome-parts': 'A 1.2M-parameter model builds CAD parts live, command by command.',
  'trellis2': 'Microsoft\'s 4B image-to-3D model, and a live O-Voxel round trip.',
  'anneal': 'Google proves Rust free of undefined behaviour in Lean 4; preconditions, toy verifier and audit-gate labs.',
  'scene-anything': 'NVIDIA agents turn one video into an editable Blender scene; an illustrated paper that takes one real shot through every stage.',
  'mosaic4d': 'Video to a mesh per frame: one tight box per frame on its camera rays; box, pad, scale and H-RoPE labs.',
  'ariadne': 'Physics fields on any mesh as 23-bit tokens: patch, token, blending, token sweep and shape labs.',
  'nobody-head': 'A face that belongs to nobody, in seven plates: skin colour from blood and melanin, shine, hair, a cheek to pull and eyes that look alive.',
  'qapt': 'A path tracer that reads the question first: the authors\' renders, a budget dial and a live toy tracer that spends the same paths two ways.',
  'proxima1': 'Phone video to a simulation-ready room: object roles, convex colliders, mass, a 3,000-ball flood and MJCF export labs.',
  'sphere-tracing': 'Watch one ray march through a distance field.',
  mandelbulber: 'The Mandelbulber2 fractal engine in WGSL.',
  'sdf-clouds': 'Raymarched clouds from signed-distance shapes.',
  'thinking-orbs': 'Dot orbs that spin, wave and morph.',
  'markov-junior': 'Rewrite rules grow mazes, caves and towns.',
  'shan-shui': 'An endless ink landscape scroll, drawn from a seed.',
  fishdraw: 'Pen-line fish, one specimen or a full plate.',
  mushrooms: 'Procedural mushrooms as pen-plotter lines.',
  nonflowers: 'Gongbi paintings of flowers that do not exist.',
  'context-free': 'The Context Free engine: grow designs from grammar.',
  holocloth: 'A holographic foil cloth in zero gravity.',
  'line-art': 'The ln 3D line-art engine, as a pen plotter.',
  'market-forecast': 'Probabilistic price forecasts from Chronos, on your GPU.',
  'pattern-designer': 'Generative vector patterns for posters.',
  'pattern-animator': 'The pattern book in motion: seamless loops to video and GIF.',
  'manim-live': 'Write real ManimCE code and watch it render beside the editor.',
  'hairline': 'Thirty-three live isometric line figures by Lucas Marques that answer the pointer, with palettes and code.',
  billiard: 'A pool table in 2D and 3D: the computer plays, the maths draws itself.',
  // Ten Minute Physics ports (Matthias Müller and contributors, MIT).
  'cannonball-2d': 'Cannons fire iron balls through moving air, off pegs, walls and each other.',
  'cannonball-3d': 'The cannonball in 3D: balls bouncing in a box.',
  'cannonball-vr': 'The 3D cannonball box in a VR headset. Needs WebXR.',
  pinball: 'A playable pinball table: flippers, bumpers and borders.',
  'spatial-hashing': 'Thousands of balls collide, found fast by a spatial hash.',
  'pendulum-short': 'A chaotic pendulum, complete in about a hundred lines.',
  'triple-pendulum': 'A chaotic multi-link pendulum with position based dynamics.',
  'bead-on-wire': 'A bead held on a circular wire, against the exact solution.',
  'many-beads': 'Many beads collide on one circular wire.',
  joints: 'Hinges, ball joints and a steering linkage with XPBD.',
  'rigid-bodies': 'Stacks, chains and collisions of rigid bodies in 3D.',
  'soft-bodies': 'Squash and throw tetrahedral soft bunnies (XPBD).',
  'soft-body-interaction': 'Pick up and throw a simulated body with the mouse.',
  'soft-body-skinning': 'A detailed dragon skinned to a coarse soft body.',
  cloth: 'Fast, stable XPBD cloth with bending.',
  'cloth-self-collision': 'Cloth that folds onto itself and does not pass through.',
  'euler-fluid': 'A grid fluid in 200 lines: wind tunnel, tank and paint.',
  'flip-fluid': 'FLIP water: particles carry it, a grid solves the pressure.',
  'pbf-boundary': 'Position based particles with moving walls and friction.',
  particles4all: 'A WebGPU sandbox: fluid and rigid bodies in one particle solver.',
  'particles4all-maths': 'The solver maths step by step: density constraints to rigid bodies.',
  'fire-simulation': 'Fire from a grid fluid: heat and smoke rise and swirl.',
  'thermal-convection': 'Hot fluid rising in cells: the surface and the cut beneath.',
  dlaf: 'Grow diffusion-limited aggregation live after fogleman/dlaf, and colour the growth front with heatmaps.',
  'plant-growth': 'Oaks, conifers, willows and ferns grow live by space colonisation.',
  'coral-reef': 'An ROV squad explores an endless seafloor, from sunlit reefs down to the abyss.',
  'coral-species': 'Pick a coral and watch one colony grow from a seed on a rock.',
  'dla-terrain': 'Vast worlds: DLA-grown ridges, rivers carved by branched flow, forests, weather and a day-night cycle.',
  'julia-fractals': 'Julia and Mandelbrot sets, zoom and explore.',
  'sci-tools': 'Units, constants, statistics, fits and chemistry in one offline page.',
};

// The "brightest stars" rail: the best single pages across the site.
// Each one is our own code and has a strong, fresh screenshot.
// The Atomic Orbital page leads.
const FEATURED = ['orbital', 'hydrogen-table', 'blackhole', 'galaxy', 'sdf-solids', 'molecular-bond',
  'liquid-metal', 'wave-membrane', 'polar', 'magnetlab', 'tidal-currents', 'sdf-lab', 'leo',
  'attractorlab', 'reaction-diffusion'];

// Flatten SN_NAV into page records with their sector, group and badge.
// The showcase (cards, rails, chart) uses allPages(): no EXCLUDED and no
// DIRECTORY_ONLY page. allPages({ ports: true }) adds the EXCLUDED pages,
// for search. A record of a port has port: true and its credit line.
function allPages(opts) {
  const ports = !!(opts && opts.ports);
  const bySector = Object.fromEntries(SECTORS.map(s => [s.id, s]));
  const out = [];
  window.snPages().forEach(p => {
    if (DIRECTORY_ONLY.has(p.key) || (EXCLUDED.has(p.key) && !ports)) return;
    out.push({ key: p.key, label: p.label, badge: p.badge, group: p.group.h || p.con.label, cluster: p.con.label, sector: bySector[p.con.id],
      port: PORTS.has(p.key), credit: CREDITS[p.key] || null, excluded: EXCLUDED.has(p.key) });
  });
  return out;
}
// Every page that search lists: all registered pages except DIRECTORY_ONLY.
function searchPages() { return allPages({ ports: true }); }

// Anchors [x, y, radius] for the groups the chart shows. A sector with one
// group sits on its centre. More groups sit on a ring around the centre.
// The radius grows with the star count, so a big group gets more room.
// The label goes above the top of the constellation, pulled toward the
// highest group, so the labels do not stack in columns.
function layoutFor(sec, counts) {
  const [cx, cy] = sec.at;
  const rad = n => n <= 1 ? 0 : 12 + 10 * Math.sqrt(n);
  if (counts.length === 1) {
    sec.label = [cx, cy - rad(counts[0]) * 0.78 - 22];
    return [[cx, cy, rad(counts[0])]];
  }
  const total = counts.reduce((a, b) => a + b, 0);
  const ring = 18 + 8 * Math.sqrt(total);
  const out = counts.map((n, i) => {
    // Two groups go on a diagonal, so a sector does not read as one long row.
    const a0 = counts.length === 2 ? -Math.PI / 4 : -Math.PI / 2 + Math.PI / counts.length;
    const a = a0 + sec.tilt * Math.PI / 180 + i * 2 * Math.PI / counts.length;
    return [cx + Math.cos(a) * ring * 1.25, cy + Math.sin(a) * ring * 0.8, rad(n)];
  });
  const hi = out.reduce((h, q) => q[1] - q[2] < h[1] - h[2] ? q : h);
  const top = Math.min(...out.map(([, y, r]) => y - r * 0.78));
  sec.label = [(cx + hi[0]) / 2, top - 22];
  return out;
}

// The groups of a sector with their pages, in nav order, for the chart,
// the inspector and the phone cards. The game sector also gets the in-page
// stars (GAME_STARS) in its first group. pages: allPages().
function sectorGroups(sec, pages) {
  const groups = [];
  const seen = new Set();
  for (const p of pages) {
    if (p.sector !== sec) continue;
    let g = groups.find(x => x.name === p.group && x.cluster === p.cluster);
    if (!g) { g = { name: p.group, cluster: p.cluster, pages: [] }; groups.push(g); }
    if (!seen.has(p.key)) { g.pages.push(p); seen.add(p.key); }
  }
  if (sec.id === 'game') {
    const extra = GAME_STARS.map(s => ({ ...s, key: null, badge: s.ext ? 'LINK' : null, group: 'Stella Nova', sector: sec }));
    groups[0].pages = [...extra.slice(0, 4), ...groups[0].pages, ...extra.slice(4)];
  }
  return groups;
}

// LAYOUT: anchors per sector, from the groups that have a shown page.
// The game sector also carries the in-page stars (GAME_STARS) in group 0.
const LAYOUT = {};
{
  const pages = allPages();
  SECTORS.forEach(sec => {
    const counts = [];
    const seen = new Map();
    pages.filter(p => p.sector === sec).forEach(p => {
      const k = p.cluster + '\u0000' + p.group;
      if (!seen.has(k)) { seen.set(k, counts.length); counts.push(0); }
      counts[seen.get(k)]++;
    });
    if (sec.id === 'game' && counts.length) counts[0] += GAME_STARS.length;
    LAYOUT[sec.id] = counts.length ? layoutFor(sec, counts) : [[sec.at[0], sec.at[1], 0]];
  });
}

Object.assign(O, { sectorGroups, EXCLUDED, DIRECTORY_ONLY, CREDITS, PORTS, searchPages, THUMBS, SECTORS, LAYOUT, GAME_STARS, BLURBS, SEARCH_WORDS, FEATURED, allPages });
})(window.Observatory = window.Observatory || {});
