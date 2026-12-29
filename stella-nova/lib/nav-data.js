// ============================================================================
//  NAV DATA  ·  the one page registry of the Stella Nova shell
// ----------------------------------------------------------------------------
//  Every page of the shell is in this file, and only here. Three readers use
//  it:
//    index.html (shell)   builds the sidebar, PAGES (key -> path) and LABELS
//    pages/home/          builds the star chart, sector cards, search, chips
//    tools/nav-sync.js    writes the home directory, the sector colours and
//                         the page table of stella-nova/PAGES.md, and
//                         checks that every page directory is registered
//
//  Shape: region -> constellation -> group -> page.
//    region         a heading in the sidebar, a band of sky on the home chart
//    constellation  a collapsible sidebar section, one star group on the chart
//    group          a sub-heading (h may be null), one asterism on the chart
//    page           [key, label, badge, dir]. dir is the folder under pages/.
//                   When dir is absent, it is the same as key.
//
//  Classic script, no ES modules, so the home page also runs on file://.
//  It sets window.SN_NAV, window.SN_XR, window.SN_CRAFT, window.SN_HIDDEN
//  and window.snPages.
//
//  To add a page: add one row to a group, then run
//    node tools/nav-sync.js
//  The full steps (head scripts, blurb, thumbnail, saver, tests, licence
//  rules for ports) are in stella-nova/PAGES.md, "How to add a page".
//
//  grep -n targets
//    region table ......... "w.SN_NAV ="
//    one region ........... "{ id: \"science\""
//    flat page list ....... "function snPages"
//    XR pages ............. "w.SN_XR ="
//    Framed app pages ..... "w.SN_CRAFT ="
//    hidden pages ......... "w.SN_HIDDEN ="
// ============================================================================
(function (w) {
'use strict';
w.SN_NAV = [
{ id: "stella", label: "Stella Nova", constellations: [
  { id: "game", label: "The Game", short: "Game", icon: "⌂", color: "#ffc832", color2: "#ff8a3d", groups: [
    { h: null, p: [
      ["home", "Overview", null]
    ] }
  ] },
  { id: "wiki", label: "Game Wiki", short: "Wiki", icon: "★", color: "#6db8e0", color2: "#50c8b8", groups: [
    { h: "Reference", p: [
      ["wiki", "Wiki", "NEW"],
      ["research", "Research", "NEW"]
    ] },
    { h: "Station Design", p: [
      ["guide", "Station Guide", null],
      ["planner", "Station Planner", null],
      ["crafting", "Crafting", null]
    ] },
    { h: "Ship & Identity", p: [
      ["shipdesigner", "Ship Designer", "NEW", "ship-designer"],
      ["flagdesigner", "Flag Designer", "NEW", "flag-designer"]
    ] },
    { h: "Gameplay", p: [
      ["selection", "Selection", null],
      ["behaviors", "Behaviors", null],
      ["controls", "Controls", null]
    ] },
    { h: "Crew & Society", p: [
      ["social-dynamics", "Social Dynamics", "NEW"]
    ] }
  ] },
  { id: "community", label: "Community & Tools", short: "Community", icon: "☉", color: "#64dcc8", color2: "#64c8f0", groups: [
    { h: "From the Community", p: [
      ["starward-belt", "Starward Belt", "MAP"]
    ] },
    { h: "Help Translate", id: "translate-cycle", p: [
      ["translate", "Translation Tool", "i18n"]
    ] },
    { h: "Live Data", p: [
      ["flight-board", "Flight Board", "LIVE"]
    ] },
    { h: "Arcade", p: [
      ["wasm4-arcade", "WASM-4 Arcade", "WASM"],
      ["retro-shelf", "Retro Shelf", "NEW"]
    ] }
  ] }
] },
{ id: "science", label: "Science", constellations: [
  { id: "space", label: "Space & Gravity", short: "Space", icon: "☾", color: "#60b0f0", color2: "#ffc864", groups: [
    { h: "Orbits", p: [
      ["hohmann", "Hohmann Transfer", "SIM"],
      ["leo", "LEO Catalog", "NEW", "leo-catalog"],
      ["gravity", "Gravity Sim", "SIM"],
      ["gravity-lab", "Gravity Lab", "NEW"]
    ] },
    { h: "Planets", p: [
      ["forge", "Planet Forge", "GPU"],
      ["roche-limit", "Roche Limit", "SIM"],
      ["planet-collision", "Planet Collision", "NEW"]
    ] },
    { h: "Deep Space", p: [
      ["galaxy", "Galaxy", "SIM"],
      ["blackhole", "Black Hole", "GPU"],
      ["wormhole", "Wormhole", "GPU", "ellis-wormhole"],
      ["chandrasekhar-limit", "Chandrasekhar Limit", "NEW"],
      ["dark-matter-halo", "Dark Matter Halo", "NEW"]
    ] }
  ] },
  { id: "quantum", label: "Quantum", short: "Quantum", icon: "ψ", color: "#9088e0", color2: "#64b4ff", groups: [
    { h: "Atoms", p: [
      ["orbital", "Atomic Orbital", "VR", "atomic-orbital-vr"],
      ["hydrogen-table", "Hydrogen Wave Function", "NEW"],
      ["exotic-atoms", "Exotic Atoms", "NEW"]
    ] },
    { h: "Quantum Computing", p: [
      ["qave", "Quantum Algorithm Visualizer", "3D", "quantum-algorithm-visualizer"],
      ["qft-flow", "Quantum Encoding", "MATH"],
      ["qft-store", "Quantum Decoding", "DATA"],
      ["frqi", "Quantum Image Encoding", "IMG", "frqi-quantum-image-lab"]
    ] },
    { h: "Particle Physics", p: [
      ["particle-collider", "Particle Collider", "SIM"]
    ] }
  ] },
  { id: "chemistry", label: "Chemistry", short: "Chemistry", icon: "⚗", color: "#7ee0b0", color2: "#ffc46b", groups: [
    { h: "The Elements", p: [
      ["periodic-table", "Periodic Table", "NEW"],
      ["spectral-lines", "Spectral Lines", "NEW"]
    ] },
    { h: "Molecules & Reactions", p: [
      ["molecular-bond", "Molecular Bond", "SIM"],
      ["molecules", "Molecule Explorer", "2D/3D"],
      ["reactions", "Reaction Explorer", "NEW"],
      ["free-energy-diagrams", "Free Energy Diagrams", "NEW"],
      ["octane-number", "Octane Number", "NEW"]
    ] }
  ] },
  { id: "life", label: "Life Sciences", short: "Life", icon: "✿", color: "#6cd6a8", color2: "#e8d2a8", groups: [
    { h: "Molecules of Life", p: [
      ["protein-viewer", "Protein Structure", "3D"],
      ["protein-folding", "Protein Folding", "SIM"],
      ["virus-atlas", "Virus Atlas", "3D"]
    ] },
    { h: "Anatomy & Imaging", p: [
      ["human-skull", "Human Skull", "3D"],
      ["human-skeleton", "Human Skeleton", "3D"],
      ["ct-explained", "How CT Works", "NEW"],
      ["ct-lab", "CT Lab", "LAB"],
      ["ct-lab-3d", "CT Lab 3D", "NEW"],
      ["em-explorer", "Electron Microscopy Explorer", "NEW"]
    ] },
    { h: "Neuroscience", p: [
      ["neuron-lab", "Neuron Lab", "SIM"],
      ["neuron-network", "Neural Network", "SIM"]
    ] },
    { h: "Growth & Spread", p: [
      ["plant-growth", "Plant Growth", "3D"],
      ["coral-reef", "Deep Ocean Explorer", "3D"],
      ["coral-species", "Coral Species", "3D"],
      ["outbreak", "Outbreak", "SIM"]
    ] }
  ] },
  { id: "fluids", label: "Fluids", short: "Fluids", icon: "≈", color: "#50c0ff", color2: "#64dcc8", groups: [
    { h: "Fluid Solvers", p: [
      ["fluidlab", "Stable Fluids", "GPU"],
      ["euler-fluid", "Euler Fluid", "SIM"],
      ["flip-fluid", "FLIP Water", "SIM"],
      ["pbf-boundary", "PBF Boundaries", "SIM"],
      ["particles4all", "Particles4All", "GPU"],
      ["particles4all-maths", "Particles4All Maths", "MATH"]
    ] },
    { h: "Air & Fire", p: [
      ["wind-tunnel", "Wind Tunnel", "CFD"],
      ["fire-simulation", "Fire Simulation", "SIM"]
    ] },
    { h: "Navier–Stokes", p: [
      ["ns-equations", "Navier–Stokes 1D", "MATH"],
      ["ns-burgers", "Burgers Equation", "SIM"],
      ["ns-flow2d", "Navier–Stokes 2D", "SIM"],
      ["ns-flow3d", "Navier–Stokes 3D", "SIM"]
    ] },
    { h: "Blowup", p: [
      ["ns-wave", "Blowup: Wave", "MATH"],
      ["ns-geometry", "Blowup: Geometry", "SIM"],
      ["ns-vortex", "Blowup: Vortex", "3D"]
    ] }
  ] },
  { id: "earth", label: "Earth & Oceans", short: "Earth", icon: "♁", color: "#a8d65c", color2: "#5cc0e8", groups: [
    { h: "Ocean & Land", p: [
      ["tidal-currents", "Tidal Currents", "DATA"],
      ["dla-terrain", "DLA Terrain", "3D"],
      ["ancient-earth", "Ancient Earth", "3D"]
    ] },
    { h: "Maps & Cities", p: [
      ["city-atlas", "City Atlas", "3D"],
      ["map-generator", "City Generator", "3D"],
      ["map-projections", "Map Projections", "MATH"]
    ] }
  ] },
  { id: "weather", label: "Meteorology", short: "Weather", icon: "☁", color: "#c4d2ec", color2: "#ffd25a", groups: [
    { h: "Weather & Storms", p: [
      ["storm-globe", "Storm Globe", "DATA"],
      ["weather-map", "Weather Map", "DATA"],
      ["thunder-acoustics", "Thunder Acoustics", "SIM"]
    ] },
    { h: "Atmospheric Convection", p: [
      ["thermal-convection", "Thermal Convection", "SIM"]
    ] }
  ] },
  { id: "fields", label: "Light & Fields", short: "Fields", icon: "∇", color: "#60e0ee", color2: "#ffb478", groups: [
    { h: "Electromagnetism", p: [
      ["magnetlab", "MagnetLab", "NEW"],
      ["biot-savart", "Biot–Savart Law", "NEW"],
      ["maxwell", "Maxwell's Equations", "NEW", "maxwells-equations"],
      ["twenty-to-four", "Twenty to Four", "NEW"]
    ] },
    { h: "Circuits & Radio", p: [
      ["breadboard-lab", "Breadboard Lab", "NEW"],
      ["smith-chart", "Smith Chart", "NEW"],
      ["antenna-fields", "Antenna Fields", "NEW"],
      ["sstv", "Slow-Scan Television", "NEW"]
    ] },
    { h: "Optics", p: [
      ["diffraction", "Aperture Diffraction", "NEW", "diffraction-lab"],
      ["double-slit", "Double-Slit Diffraction", "NEW"],
      ["polarization", "Circular Polarization", "NEW", "circular-polarization"],
      ["photon-caustics", "Photon Caustics 2D", "GPU"],
      ["photon-caustics-3d", "Photon Caustics 3D", "GPU"],
      ["stereogram-maker", "Stereogram Maker", "NEW"],
      ["stereogram-history", "How the Stereogram Came to Be", "NEW"]
    ] }
  ] },
  { id: "patterns", label: "Patterns & Chaos", short: "Patterns", icon: "∞", color: "#9db4ff", color2: "#c490ff", groups: [
    { h: "Chaos", p: [
      ["attractorlab", "Strange Attractors", "3D"],
      ["flowlab", "Vector Fields", "SIM"]
    ] },
    { h: "Emergence", p: [
      ["reaction-diffusion", "Reaction–Diffusion", "GPU"],
      ["lenia", "Lenia", "GPU"],
      ["game-of-life", "Game of Life", "SIM"]
    ] },
    { h: "Fractals", p: [
      ["julia-fractals", "Julia Fractals", "SIM"],
      ["dlaf", "Diffusion-Limited Aggregation", "SIM"]
    ] }
  ] },
  { id: "maths", label: "Mathematics", short: "Maths", icon: "∑", color: "#f2d16b", color2: "#9db4ff", groups: [
    { h: "Numbers & Chance", p: [
      ["ulam-spiral", "Ulam Spiral", "GPU"],
      ["ramanujan-pi", "Ramanujan–Sato Series", "MATH"],
      ["dice", "Dice Lab", "3D"]
    ] },
    { h: "Analysis & Primes", p: [
      ["basel-problem", "The Basel Problem", "MATH"],
      ["riemann-zeta", "Riemann Zeta Function", "MATH"],
      ["zeta-and-primes", "How Zeta Knows the Primes", "MATH"],
      ["grh-explorer", "GRH Proof Explorer", "MATH"]
    ] },
    { h: "Geometry & Tensors", p: [
      ["blast-scaling", "Dimensional Analysis: The Blast Wave", "NEW"],
      ["hopf-fibration", "Hopf Fibration", "GPU"],
      ["tensor-calculus", "Tensor Calculus", "3D"],
      ["sudoku-geometry", "Sudoku Geometry", "MATH"],
      ["print-gallery", "Escher's Print Gallery", "MATH"],
      ["non-euclidean", "Non-Euclidean Worlds", "GPU"],
      ["non-euclidean-v2", "Non-Euclidean Worlds II", "GPU"],
      ["non-euclidean-maths", "How the Portal Engine Works", "MATH"]
    ] }
  ] },
  { id: "sound", label: "Sound & Vibration", short: "Sound", icon: "♪", color: "#ff8ac2", color2: "#ffb478", groups: [
    { h: "Music", p: [
      ["chordlab", "ChordLab", "MIC"],
      ["string-lab", "String Lab", "3D"],
      ["alto-sax", "Alto Saxophone", "3D"],
      ["chordchart", "Chord Chart", "NEW", "chord-chart"],
      ["harmonywheel", "Harmony Wheel", "NEW", "harmony-wheel"],
      ["stem-splitter", "Stem Splitter", "NEW"]
    ] },
    { h: "Resonance", p: [
      ["resonance-figure", "Resonance Figure", "NEW"],
      ["resonance-table", "Resonance Table", "NEW"],
      ["resonance-3d", "Resonance 3D", "3D"],
      ["wave-membrane", "Standing Wave Membrane", "SIM"],
      ["chladni-plate", "Chladni Plate", "NEW"]
    ] }
  ] },
  { id: "papers", label: "Research", short: "Research", icon: "¶", color: "#ffa06e", color2: "#c9a7ff", groups: [
    { h: "Physics", p: [
      ["gravitational-imaging", "Gravitational Imaging", "NEW"],
      ["circular-rydberg", "Circular Rydberg Atoms", "NEW"],
      ["alpha-qudits", "Alpha from Entangled Qudits", "NEW"]
    ] },
    { h: "Security", p: [
      ["black-october", "Black October", "NEW"],
      ["anneal", "Anneal", "NEW"]
    ] },
    { h: "Biology & Medicine", p: [
      ["alphafold", "How AlphaFold Works", "ML", "alphafold-explained"],
      ["enzyme-design", "De Novo Enzyme Design", "NEW"],
      ["mrna-vaccine", "The mRNA Vaccine", "NEW"],
      ["fly-duel", "Fly Brain Card Duel", "NEW"]
    ] },
    { h: "Machine Learning", p: [
      ["4d-codebench", "4DCodeBench", "NEW"],
      ["autoregressive-view-model", "Autoregressive View Model", "NEW"],
      ["facet-head-model", "FACET Head Model", "NEW"],
      ["nobody-head", "Nobody, Taken Apart", "NEW"],
      ["scene-anything", "SceneAnything", "NEW"],
      ["mosaic4d", "Mosaic4D", "NEW"],
      ["ariadne", "Ariadne", "NEW"],
      ["qapt", "QAPT", "NEW"],
      ["cnn-explainer", "CNN Explainer", "NEW"]
    ] }
  ] }
] },
{ id: "engineering", label: "Machines", constellations: [
  { id: "machines", label: "Engines & Drivetrains", short: "Engines", icon: "⚙", color: "#e6c27a", color2: "#f0b27a", groups: [
    { h: "Engines", p: [
      ["typewriter-mechanism", "Typewriter Mechanism", "3D"],
      ["typewriter", "Typewriter", "NEW"],
      ["stirling-engine", "Stirling Engine", "3D"],
      ["four-stroke-engine", "Four-Stroke Engine", "3D"],
      ["wankel-engine", "Wankel Rotary Engine", "3D"],
      ["radial-engine", "Radial Engine", "3D"]
    ] },
    { h: "Gears", p: [
      ["planimeter", "The Planimeter and Green's Theorem", "NEW"],
      ["gear-types", "Gear Types", "3D"],
      ["planetary-gearbox", "Planetary Gearbox", "3D"],
      ["differential", "Differential", "3D"]
    ] },
    { h: "Transmissions & Joints", p: [
      ["manual-gearbox", "Manual Gearbox", "3D"],
      ["cvt", "CVT", "3D"],
      ["universal-joints", "Universal & CV Joints", "3D"]
    ] },
    { h: "Pumps", p: [
      ["pumps", "Positive-Displacement Pumps", "3D"],
      ["swashplate-pump", "Swashplate Piston Pump", "3D"]
    ] }
  ] },
  { id: "clockwork", label: "Linkages & Clockwork", short: "Clockwork", icon: "◷", color: "#f0a868", color2: "#ffd98a", groups: [
    { h: "Linkages & Cams", p: [
      ["phonebot-playground", "PhoneBot Playground", "NEW"],
      ["phonebot-explained", "How PhoneBot Works", "NEW"],
      ["geneva-cams", "Geneva Drive & Cams", "3D"],
      ["linkages", "Linkages", "3D"],
      ["spirograph", "Spirograph", "NEW"],
      ["ratchets", "Ratchets & Freewheels", "3D"],
      ["sewing-machine", "Lockstitch Sewing Machine", "3D"]
    ] },
    { h: "Timekeeping", p: [
      ["watch-movement", "Watch Movement", "3D"],
      ["watch-randomizer", "Timepiece Randomizer", "3D"],
      ["pendulum-clock", "Pendulum Clock", "3D"],
      ["antikythera", "Antikythera Mechanism", "3D"]
    ] },
    { h: "Calculating & Cipher", p: [
      ["calculators", "Pascaline & Curta", "3D"],
      ["curta", "Curta Calculator", "3D"],
      ["enigma-rotors", "Enigma Rotors", "3D"],
      ["pin-tumbler-lock", "Pin Tumbler Lock", "3D"]
    ] }
  ] },
  { id: "dynamics", label: "Dynamics", short: "Dynamics", icon: "↻", color: "#ff8a6e", color2: "#ffc46e", groups: [
    { h: "Motion & Collisions", p: [
      ["cannonball-2d", "Cannonball 2D", "SIM"],
      ["cannonball-3d", "Cannonball 3D", "3D"],
      ["cannonball-vr", "Cannonball VR", "VR"],
      ["billiard", "Pool Physics", "3D"],
      ["pinball", "Pinball", "SIM"],
      ["spatial-hashing", "Spatial Hashing", "3D"],
      ["rigid-bodies", "Rigid Bodies", "3D"]
    ] },
    { h: "Pendulums & Beads", p: [
      ["pendulum-short", "Pendulum in 100 Lines", "SIM"],
      ["triple-pendulum", "Triple Pendulum", "SIM"],
      ["bead-on-wire", "Bead on a Wire", "SIM"],
      ["many-beads", "Many Beads", "SIM"]
    ] }
  ] },
  { id: "robotics", label: "Robotics", short: "Robotics", icon: "⌖", color: "#ffb35c", color2: "#8fd0e8", groups: [
    { h: "Simulation", p: [
      ["articraft", "Articraft Playground", "NEW"],
      ["mujoco-lab", "MuJoCo Lab", "NEW"],
      ["joints", "Joint Simulation", "3D"],
      ["legged-rl", "Legged Robot Gym", "NEW"],
      ["bhl-playground", "Berkeley Humanoid Lite Playground", "NEW"],
      ["bhl-explained", "How Berkeley Humanoid Lite Works", "NEW"],
      ["proxima1", "Proxima-1", "NEW"]
    ] },
    { h: "Actuators", p: [
      ["harmonic-drive", "Harmonic & Cycloidal Drives", "3D"],
      ["ball-screw", "Ball Screw & Lead Screw", "3D"]
    ] }
  ] },
  { id: "softbody", label: "Soft Bodies & Cloth", short: "Soft Bodies", icon: "◐", color: "#e7a0f0", color2: "#9ad0ff", groups: [
    { h: "Soft Bodies", p: [
      ["soft-bodies", "Soft Bodies", "3D"],
      ["soft-body-interaction", "Grab Interaction", "3D"],
      ["soft-body-skinning", "Soft Body Skinning", "3D"]
    ] },
    { h: "Cloth & Folding", p: [
      ["cloth", "Cloth", "3D"],
      ["cloth-self-collision", "Cloth Self-Collision", "3D"],
      ["origami", "Origami Simulator", "SIM"]
    ] }
  ] }
] },
{ id: "graphics", label: "Graphics", constellations: [
  { id: "shaders", label: "Shader Tables", short: "Shaders", icon: "✦", color: "#e58bd0", color2: "#b896ff", groups: [
    { h: "Noise & Fields", p: [
      ["noise", "Noise Table", "WGSL", "noise-table"],
      ["volume-noise", "Volume Noise", "WGSL"],
      ["fields", "Field Table", "COMPUTE", "field-table"],
      ["sims", "Simulation Table", "COMPUTE", "simulation-table"]
    ] },
    { h: "Patterns & Fractals", p: [
      ["dot-field", "Dot Field Table", "WGSL", "dot-field-table"],
      ["polar", "Polar & Lattice Table", "WGSL", "polar-table"],
      ["sdf2d", "SDF 2D Table", "WGSL", "sdf2d-table"],
      ["fractal-flames", "Fractal Flames", "WGSL"]
    ] },
    { h: "Image", p: [
      ["color", "Color Table", "WGSL", "color-table"],
      ["postfx", "Post-Process", "WGSL", "postfx-table"],
      ["sampling", "Sampling Table", "WGSL", "sampling-table"]
    ] },
    { h: "Surfaces", p: [
      ["lighting", "Lighting Table", "WGSL", "lighting-table"],
      ["sdf-solids", "SDF Solids Table", "WGSL", "sdf-solids-table"],
      ["liquid-metal", "Liquid Metal Table", "WGSL", "liquid-metal-table"],
      ["refraction-table", "Refraction Table", "WGSL"],
      ["studies", "Shader Studies", "WGSL", "studies-table"],
      ["shader-worlds", "Shader Worlds", "WGSL"]
    ] }
  ] },
  { id: "effects", label: "Game Effects", short: "Effects", icon: "✺", color: "#ff9a5c", color2: "#ff5a4a", groups: [
    { h: "Weapons & Engines", p: [
      ["explosion", "Explosion", null],
      ["flare", "Engine Propulsion Effects", null],
      ["beam", "Beam & Decal Table", "WGSL", "beam-table"]
    ] },
    { h: "Fire & Smoke", p: [
      ["fire", "Fire Table", "WGSL", "fire-table"],
      ["fire-ev1", "Fire Table (Evolved 1)", "WGSL", "fire-table-evolved-1"]
    ] },
    { h: "Heat", p: [
      ["heat-diffraction", "Heat Diffraction", "IMG"],
      ["heat-metal", "Heat Metal", "WGSL"]
    ] }
  ] },
  { id: "rendering", label: "Rendering", short: "Render", icon: "◈", color: "#96c8ff", color2: "#ffb478", groups: [
    { h: "Ray Marching", p: [
      ["supernova", "Fractal Orb", "SHADER", "fractal-orb"],
      ["biome-parts", "Biome Parts", "AI"],
      ["trellis2", "TRELLIS.2", "NEW"],
      ["sphere-tracing", "Sphere Tracing Lab", "LAB"],
      ["mandelbulber", "Mandelbulber", "WGSL"],
      ["sdf-clouds", "SDF Clouds", "GPU"]
    ] },
    { h: "Light Transport", p: [
      ["cornell", "Rendering Engine", "PATH"],
      ["glass-cube", "Refraction", "GPU"],
      ["diamond", "Diamond Lab", "GPU"],
      ["platonic", "Platonic Mirrors", "SHADER", "platonic-mirrors"],
      ["branched-flow", "Branched Flow", "GPU", "cube_branched_flow"]
    ] },
    { h: "Volumes", p: [
      ["orbs", "Presence Orbs", "WGSL", "presence-orbs"],
      ["thinking-orbs", "Thinking Orbs", "WGSL"],
      ["voxel", "Voxel Flythrough", "GPU", "voxel-flythrough"]
    ] }
  ] },
  { id: "generative", label: "Generative Art", short: "Generative", icon: "❈", color: "#ff8fa8", color2: "#ffd27a", groups: [
    { h: "Pen & Ink", p: [
      ["zigzag-needlepoint", "Zigzag Needlepoint", "NEW"],
      ["shan-shui", "Shan Shui", "SVG"],
      ["fishdraw", "Fishdraw", "SVG"],
      ["mushrooms", "Mushroom Draw", "SVG"],
      ["nonflowers", "Nonflowers", "CANVAS"],
      ["line-art", "Line Art", "RUST"]
    ] },
    { h: "Rules & Grammars", p: [
      ["markov-junior", "MarkovJunior", "RULES"],
      ["context-free", "Context Free", "WASM"],
      ["wfc-city", "Collapse City", "RUST"],
      ["holocloth", "Holocloth", "CLOTH"]
    ] }
  ] }
] },
{ id: "finance", label: "Finance", constellations: [
  { id: "finance", label: "Finance", short: "Finance", icon: "$", color: "#2bd685", color2: "#79acff", groups: [
    { h: "Forecasting", p: [
      ["market-forecast", "Market Forecast", "AI"]
    ] }
  ] }
] },
{ id: "studio", label: "Studio", constellations: [
  { id: "tools", label: "Studio Tools", short: "Tools", icon: "⚒", color: "#9fd8a0", color2: "#ffd27a", groups: [
    { h: "Animation & Video", p: [
      ["manim-live", "Manim live", "NEW"],
      ["hairline", "Hairline", "SVG"]
    ] },
    { h: "Pattern & Print", p: [
      ["pattern-designer", "Pattern Designer", "SVG"],
      ["pattern-animator", "Animated Pattern Designer", "NEW"],
      ["thread-art", "Thread Art", "WGSL"],
      ["halftone", "Halftone", "WGSL"],
      ["icon-forge", "Icon Forge", "NEW"],
      ["pengpt", "PenGPT Page Writer", "NEW"],
      ["pengpt-explained", "How PenGPT Writes", "NEW"]
    ] },
    { h: "3D & Materials", p: [
      ["matlab", "PBR Material Studio", "TOOL", "material-studio"],
      ["sdf-lab", "SDF Modeller", "TOOL"],
      ["bench", "Composition Bench", "NODES", "composition-bench"]
    ] },
    { h: "Writing & Code", p: [
      ["lose-the-modifier", "Lose the Modifier", "WORDS"],
      ["pascal-editor", "Pascal Editor", "TOOL"]
    ] },
    { h: "Science", p: [
      ["pengpt-draw", "PenGPT Sketchpad", "NEW"],
      ["sci-tools", "Science Toolkit", "TOOL"],
      ["solar", "Solar Transit Study", "TOOL"]
    ] }
  ] }
] }
];

// Pages that may start a WebXR session (VR or AR). The shell gives their
// iframe allow="xr-spatial-tracking". Without it, a page in the shell cannot
// ask for a session. tools/nav-sync.js checks that each key is registered.
w.SN_XR = ['orbital', 'human-skeleton', 'human-skull', 'protein-viewer', 'protein-folding', 'leo', 'watch-movement', 'watch-randomizer', 'polarization', 'ns-vortex', 'ns-flow3d', 'attractorlab', 'resonance-3d', 'cannonball-vr'];

// pascal-editor and retro-shelf. Each one holds an upstream app or engine
// in a child iframe. The shell gives
// their iframe allow="fullscreen; clipboard-read; clipboard-write", so the
// child can ask for these too (retro-shelf needs full screen for its games).
// tools/nav-sync.js checks that each key is registered.
w.SN_CRAFT = ['pascal-editor', 'retro-shelf'];

// Hidden pages: [key, label, dir]. The shell opens them at #<key>, and
// nothing links to them: they are not in SN_NAV, so snPages(), the sidebar,
// the home chart, search, the saver and the crawler directory never list
// them. tools/nav-sync.js checks that each one has a file.
//   stats   site statistics; the page asks for the key of the sn-stats Worker
w.SN_HIDDEN = [['stats', 'Site Statistics']];

// Flatten SN_NAV into one record per page, in nav order.
function snPages() {
  const out = [];
  w.SN_NAV.forEach(r => r.constellations.forEach(c => c.groups.forEach(g => g.p.forEach(([key, label, badge, dir]) => {
    out.push({ key, label, badge, path: 'pages/' + (dir || key) + '/index.html', region: r, con: c, group: g });
  }))));
  return out;
}
w.snPages = snPages;
})(window);
