// ============================================================================
//  TIMEPIECE RANDOMIZER  ·  cases/index.js — the case builder for each type
// ────────────────────────────────────────────────────────────────────────────
//  One module per type id (types/<id>.js holds the matching spec side).
//  A new type adds its builder here.
// ============================================================================
import { addDetail } from '../detail.js';
import * as pocket from './pocket.js';
import * as wrist from './wrist.js';
import * as wall from './wall.js';
import * as alarm from './alarm.js';
import * as carriage from './carriage.js';
import * as mantel from './mantel.js';
import * as chronometer from './chronometer.js';
import * as skeleton from './skeleton.js';
import * as regulator from './regulator.js';

export const BUILDERS = {
  pocket: pocket.build, wrist: wrist.build, wall: wall.build, alarm: alarm.build,
  carriage: carriage.build, mantel: mantel.build, chronometer: chronometer.build, skeleton: skeleton.build, regulator: regulator.build,
};

// the case for a spec: zF is the dial face plane, zB the back of the
// movement (a clock with a hidden rotor sits a little shallower)
export function buildCase(B, spec, cal, dims) {
  const zF = cal.CAL.z.dialLo, zB = cal.zRange[1] + (spec.movement.calibre === 'automatic' && dims.clock ? -2.2 : 0.8);
  const kase = BUILDERS[spec.type](B, spec, cal, dims, zF, zB);
  addDetail(B, spec, dims, { coarse: globalThis.matchMedia?.('(pointer:coarse)').matches });
  return kase;
}
