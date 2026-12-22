// ============================================================================
//  HOUSE2D TESTS  ·  node stella-nova/widgets/sim-kit/test/house2d.test.mjs
// ----------------------------------------------------------------------------
//  The trail draws one path for each age band from a ring buffer, the
//  spheres are cached sprites, and the palette control keeps the old ids.
// ============================================================================
import * as H from '../house2d.js';
import * as K from '../core.js';
import { installDom, fakeCtx } from './stubs.mjs';

let pass = 0, fail = 0;
const ok = (c, name, info = '') => { if (c) pass++; else fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); };
installDom();
const t = K.themeById('night');
const v = { X: x => x, Y: y => y };
{
  const ctx = fakeCtx(); let pts = [];
  ctx.moveTo = ctx.lineTo = x => pts.push(x);
  const tx = new Float32Array(10), ty = new Float32Array(10);
  for (let n = 0; n < 25; n++) tx[n % 10] = n;          // the ring has wrapped twice
  H.trail(ctx, v, tx, ty, 25, 10, 1, 0, t.accent, 1);
  const uniq = [...new Set(pts)];
  ok(ctx.strokes === H.TRAIL_ALPHA.length && uniq.join() === '15,16,17,18,19,20,21,22,23,24', 'trail: one stroke for each age band, oldest to newest across the ring', `${ctx.strokes} strokes`);
  ctx.strokes = 0; H.trail(ctx, v, tx, ty, 1, 10, 1, 0, t.accent, 1);
  ok(ctx.strokes === 0, 'trail: one sample draws nothing');
}
{
  let made = 0; const make = document.createElement; document.createElement = tag => { made++; return make(tag); };
  const ctx = fakeCtx();
  for (let k = 0; k < 50; k++) H.ball(ctx, k, k, 12.2, t.accent);
  ok(made === 1 && ctx.images === 50 && ctx.fills === 0 && ctx.bad === 0, 'ball: 50 copies of one sphere render one sprite', `${made} sprite, ${ctx.images} images`);
  H.ball(ctx, 0, 0, 12, 'rgb(10,20,30)', true); H.halo(ctx, 0, 0, 12, t.wall);
  ok(made === 3 && ctx.bad === 0, 'ball: glass and halo sprites accept rgb() and hex colours');
}
{
  const c = H.housePalette();
  ok(c.value === 'house' && c.random === false && c.options[0].id === 'house' && K.PALETTES.every(p => c.options.some(o => o.id === p.id)), 'palette: house first, every kit palette stays');
  ok(H.houseColors('house', t)[0] === t.accent && H.houseColors('neon', t) === K.paletteColors('neon'), 'colours: house reads the theme, other ids read the kit');
  ok(H.mix('#000000', '#ffffff', 0.5) === '#808080', 'mix: half of black and white');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
