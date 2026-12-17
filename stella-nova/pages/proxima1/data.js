// ============================================================================
//  Proxima-1 page  ·  data.js — facts and numbers the text quotes
// ----------------------------------------------------------------------------
//  Source of every fact below: the SpAItial team, "Proxima-1: Simulation-ready
//  3D worlds from a phone scan" blog post (spaitial.ai/blog/proxima-1-release,
//  16 December 2026) and the product documentation page
//  docs.spaitial.ai/create/proxima-1 (read 16 December 2026). Both are
//  (c) 2026 SpAItial Ltd, all rights reserved; neither states an open licence
//  and neither links a paper, tech report or code. So only facts and numbers
//  are used, in our own words: no text, image or code is copied. The post
//  reports no accuracy or success-rate numbers.
//
//  grep -n: "SOURCE"  "LINKS"  "FACTS"  "STAGES"  "ROLES"  "EXPORTS"  "TOY"
// ============================================================================

export const SOURCE = {
  title: 'Proxima-1 release',
  org: 'SpAItial',
  date: '16 December 2026',
  author: 'the SpAItial Team (no individual authors named)',
  licence: 'all rights reserved (© 2026 SpAItial Ltd); no open licence stated; no paper or repository linked',
  readOn: '16 December 2026',
};

export const LINKS = {
  blog: 'https://spaitial.ai/blog/proxima-1-release',
  docs: 'https://docs.spaitial.ai/create/proxima-1',
  api: 'https://docs.spaitial.ai/api/capture-worlds#proxima-1',
  exports: 'https://docs.spaitial.ai/api/exports#simulation',
  app: 'https://app.spaitial.ai',
  mujoco: 'https://mujoco.org/',
  urdf: 'http://wiki.ros.org/urdf',
};

// Numbers the text quotes from the post or docs.
export const FACTS = {
  armchairKg: 15,        // example wooden armchair, mass estimate (post)
  armchairShapes: 32,    // its convex collision shapes (post)
  floodBalls: 3000,      // demo scene: a flood of balls (post)
  mujocoVersions: '3 and 4', // export compatible with MuJoCo 3 and 4 (post)
  checkSeconds: 5,       // headless physics check at the end (docs)
  speeds: ['1×', '0.5×', '0.25×'], // viewer playback speeds (docs)
  exportCount: 4,        // MuJoCo, Isaac Sim, URDF, segmented GLB (post)
  roleCount: 4,          // movable, support, fixed, excluded (docs)
  stageCount: 6,         // find, reconstruct, estimate, roles, colliders, check (docs)
  policy: 'pi0.5',       // OpenPI pi0.5 LoRA controllers (post)
  robots: ['TidyBot', 'Unitree G1'],
};

export const STAGES = [
  { id: 'find', name: 'Find the objects', says: 'Separates what can move (chairs, tabletop things) from the static room.', lab: null },
  { id: 'mesh', name: 'One textured mesh each', says: 'Each object becomes its own PBR-textured mesh, and the hidden floor, wall and counter behind it is filled in.', lab: null },
  { id: 'mass', name: 'Mass and material', says: 'Mass and material come from how the object looks and its real-world size.', lab: 'push' },
  { id: 'roles', name: 'A role for each body', says: 'Every body is Movable, Support, Fixed or Excluded; walls, floor and ceiling are always fixed.', lab: 'room' },
  { id: 'colliders', name: 'Convex colliders', says: 'Each object gets a set of convex collision shapes, since engines collide convex pieces, not arbitrary meshes.', lab: 'cup' },
  { id: 'check', name: 'Physics check', says: 'The finished scene is run headless for 5 seconds to confirm everything settles where expected. If no physics scene can be built, the job fails and credits are refunded.', lab: 'room' },
];

export const ROLES = [
  { id: 'movable', says: 'A rigid body with its own mass. It falls, slides and tips.' },
  { id: 'support', says: 'Fixed in place so that movable things can rest on it: tables, shelves, beds.' },
  { id: 'fixed', says: 'Fixed in place. It collides but cannot be moved: large appliances.' },
  { id: 'excluded', says: 'No physics at all; used for objects that were not reconstructed well enough.' },
];

export const EXPORTS = [
  { fmt: 'MuJoCo', says: 'An MJCF scene with a free joint and colliders per movable object.' },
  { fmt: 'Isaac Sim', says: 'An OpenUSD stage with PhysX rigid bodies.' },
  { fmt: 'URDF', says: 'One file per object with mass and inertia tensor, plus the room layout.' },
  { fmt: 'Segmented GLB', says: 'The room shell plus one GLB per object.' },
];

export const OUTPUTS = [
  { model: 'Echo-3', gives: 'a 3D Gaussian splat of the space' },
  { model: 'Echo-3 Mesh', gives: 'a single textured mesh of the space' },
  { model: 'Proxima-1', gives: 'separate PBR objects, each with colliders, mass and a role' },
];

// Constants of our own toys (not from the source). The page text may quote them.
export const TOY = {
  chairCellM: 0.09, chairCols: 12, chairRows: 10, chairDensity: 55,
  solverIterations: 20, stepHz: 120, floodRoom: '12 × 5 m', floodSubsteps: 2, floodPasses: 4,
  puckKg: 40, blockSize: '0.4 × 0.25 m',
  friction: '0.5', gravity: '9.81',
};
