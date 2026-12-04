// Architecture texture pack for the v2 non-euclidean page
// (stella-nova/assets/architecture).
//
// Every set is a processed copy of a Poly Haven CC0 texture. The tool
// downloads the 1k maps into a scratch folder, never into the repo, and
// writes three 512 px WebP files per set with ImageMagick:
//   <id>_albedo.webp  sRGB colour
//   <id>_normal.webp  OpenGL normal (+y)
//   <id>_orm.webp     r ambient occlusion, g roughness, b height (stretched so
//                     0.5% of texels clip at each end)
// The ORM layout is the same as assets/nature/ground, so one shader reads both.
// It also writes manifest.json and CREDITS.txt. It sends a site
// User-Agent and no other identity.
//
// Run: ARCH_SCRATCH=/path node stella-nova/tools/architecture-assets/build.mjs [id ...]
//
// grep -n targets: SETS (the catalog), fetchSet, writeSet, writeManifest.
import { mkdirSync, existsSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '../../assets/architecture');
const SIZE = 512;
const UA = { 'User-Agent': 'davesgames.io asset build' };

// id: file stem in the pack. src: Poly Haven asset. theme: the v2 estate
// theme that uses the set first (all themes can use all sets).
export const SETS = [
  { id: 'stone_floor', src: 'monastery_stone_floor', theme: 'monastery', name: 'Worn monastery flagstones' },
  { id: 'plaster', src: 'plastered_wall_02', theme: 'monastery', name: 'Lime plaster wall' },
  { id: 'parquet', src: 'herringbone_parquet', theme: 'monastery', name: 'Herringbone parquet' },
  { id: 'walnut', src: 'walnut_veneer', theme: 'monastery', name: 'Walnut veneer (shelves, tables)' },
  { id: 'marble', src: 'marble_01', theme: 'baths', name: 'White marble' },
  { id: 'mosaic', src: 'marble_mosaic_tiles', theme: 'baths', name: 'Marble mosaic tiles' },
  { id: 'terrazzo', src: 'terrazzo_tiles', theme: 'baths', name: 'Terrazzo tiles' },
  { id: 'metal', src: 'metal_plate_02', theme: 'baths', name: 'Painted metal plate (greenhouse frames)' },
  { id: 'board_concrete', src: 'wood_textured_concrete', theme: 'brutalist', name: 'Board-marked concrete' },
  { id: 'concrete_floor', src: 'concrete_floor_02', theme: 'brutalist', name: 'Concrete floor' },
  { id: 'roof_tiles', src: 'clay_roof_tiles_02', theme: 'rooftops', name: 'Clay roof tiles' },
  { id: 'brick', src: 'brick_wall_001', theme: 'rooftops', name: 'Brick wall' },
  { id: 'cobbles', src: 'cobblestone_floor_08', theme: 'rooftops', name: 'Courtyard cobbles' },
];

const scratch = process.env.ARCH_SCRATCH;
if (!scratch) { console.error('set ARCH_SCRATCH'); process.exit(2); }
const want = process.argv.slice(2);
const md5 = (b) => createHash('md5').update(b).digest('hex');

async function get(url, file, sum) {
  if (existsSync(file) && (!sum || md5(readFileSync(file)) === sum)) return 0;
  for (let tries = 0; tries < 3; tries++) {
    try {
      const r = await fetch(url, { headers: UA });
      if (!r.ok) throw new Error(r.status + ' ' + url);
      const b = Buffer.from(await r.arrayBuffer());
      if (sum && md5(b) !== sum) throw new Error('md5 mismatch ' + url);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, b);
      return b.length;
    } catch (e) { if (tries === 2) throw e; await new Promise((r) => setTimeout(r, 2000)); }
  }
}

// Download info + the 1k maps. Sets without an arm map use AO and Rough.
async function fetchSet(s) {
  const dir = path.join(scratch, 'dl', s.src);
  mkdirSync(dir, { recursive: true });
  const meta = path.join(dir, 'meta.json');
  if (!existsSync(meta)) {
    const [info, files] = await Promise.all(['info', 'files'].map((k) =>
      fetch(`https://api.polyhaven.com/${k}/${s.src}`, { headers: UA }).then((r) => r.json())));
    writeFileSync(meta, JSON.stringify({ info, files }, null, 1));
  }
  const { info, files } = JSON.parse(readFileSync(meta, 'utf8'));
  const keys = files.arm ? ['Diffuse', 'nor_gl', 'arm', 'Displacement'] : ['Diffuse', 'nor_gl', 'AO', 'Rough', 'Displacement'];
  const src = {};
  let bytes = 0;
  for (const k of keys) {
    if (!files[k]) { if (k === 'AO' || k === 'Displacement') continue; throw new Error(s.src + ' has no ' + k); }
    const f = files[k]['1k'].jpg || files[k]['1k'].png;
    const file = path.join(dir, k + path.extname(f.url));
    bytes += await get(f.url, file, f.md5);
    src[k] = file;
  }
  console.log('fetched', s.src, (bytes / 1e6).toFixed(1), 'MB new');
  return { info, src };
}

const mk = (args) => execFileSync('magick', args, { stdio: ['ignore', 'pipe', 'pipe'] });

// Three WebP files per set. Grey channels are taken without colour
// management (-set colorspace sRGB), so the stored bytes equal the source bytes.
function writeSet(s, src) {
  mkdirSync(OUT, { recursive: true });
  const f = (k) => path.join(OUT, `${s.id}_${k}.webp`);
  const R = `${SIZE}x${SIZE}!`;
  mk([src.Diffuse, '-resize', R, '-alpha', 'off', '-quality', '84', '-define', 'webp:method=5', f('albedo')]);
  mk([src.nor_gl, '-resize', R, '-alpha', 'off', '-quality', '88', '-define', 'webp:method=5', f('normal')]);
  const grey = (file, ch) => file
    ? ['(', file, '-set', 'colorspace', 'sRGB', '-channel', ch, '-separate', '+channel', '-resize', R, ')']
    : ['(', '-size', `${SIZE}x${SIZE}`, 'xc:gray(50%)', ')'];
  const ao = src.arm ? grey(src.arm, 'R') : src.AO ? grey(src.AO, 'R') : ['(', '-size', `${SIZE}x${SIZE}`, 'xc:white', ')'];
  const rough = src.arm ? grey(src.arm, 'G') : grey(src.Rough, 'R');
  const height = src.Displacement ? [...grey(src.Displacement, 'R').slice(0, -1), '-contrast-stretch', '0.5%x0.5%', ')'] : grey(null);
  mk([...ao, ...rough, ...height, '-set', 'colorspace', 'sRGB', '-combine', '-alpha', 'off', '-quality', '82', '-define', 'webp:method=5', f('orm')]);
  return { albedo: f('albedo'), normal: f('normal'), orm: f('orm') };
}

const records = [];
for (const s of SETS.filter((s) => !want.length || want.includes(s.id))) {
  try {
    const { info, src } = await fetchSet(s);
    const files = writeSet(s, src);
    const rel = (p) => path.relative(OUT, p).split(path.sep).join('/');
    records.push({
      id: s.id, name: s.name, theme: s.theme, layer: SETS.indexOf(s), size: SIZE,
      tile: +(info.dimensions[0] / 1000).toFixed(3),
      textures: { albedo: rel(files.albedo), normal: rel(files.normal), orm: rel(files.orm) },
      bytes: Object.values(files).reduce((n, p) => n + statSync(p).size, 0),
      licence: 'CC0-1.0', author: Object.keys(info.authors || {}).join(', '),
      source: 'https://polyhaven.com/a/' + s.src, sourceName: 'Poly Haven', sourceAsset: s.src,
    });
    console.log('  wrote', s.id, (records.at(-1).bytes / 1e3).toFixed(0) + 'k');
  } catch (e) { console.log('FAILED', s.id, e.message); }
}

function writeManifest() {
  const prev = existsSync(path.join(OUT, 'manifest.json')) ? JSON.parse(readFileSync(path.join(OUT, 'manifest.json'), 'utf8')).sets : [];
  const byId = new Map(prev.map((r) => [r.id, r]));
  for (const r of records) byId.set(r.id, r);
  const sets = SETS.map((s) => byId.get(s.id)).filter(Boolean);
  const m = {
    version: 1, size: SIZE, units: 'tile = metres covered by one texture repeat',
    ormLayout: 'r ambient occlusion, g roughness, b height (stretched, 0.5% clipped at each end), normal map is OpenGL (+y)',
    totals: { sets: sets.length, files: sets.length * 3, bytes: sets.reduce((n, r) => n + r.bytes, 0) },
    sets,
  };
  writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(m, null, 1) + '\n');
  const lines = [
    'Architecture texture pack for davesgames.io (stella-nova/assets/architecture)',
    '',
    'Every texture in this folder is a processed copy of a Poly Haven texture,',
    'all CC0 1.0 Universal (public domain dedication). CC0 needs no credit;',
    'we give it anyway. Processing: the 1k maps resized to 512 px and',
    'converted to WebP; ambient occlusion, roughness and height packed into',
    'one ORM file. Built by stella-nova/tools/architecture-assets/build.mjs.',
    '',
    'Licence: Poly Haven, all assets CC0. https://polyhaven.com/license',
    'CC0 text: https://creativecommons.org/publicdomain/zero/1.0/',
    '',
    'Sources (source asset, authors, link -> id):',
    ...sets.flatMap((r) => [`  ${r.sourceAsset} (Poly Haven), by ${r.author}, CC0-1.0`, `    ${r.source}`, `    -> ${r.id}`]),
    '',
  ];
  writeFileSync(path.join(OUT, 'CREDITS.txt'), lines.join('\n'));
}
writeManifest();
console.log('manifest', records.length, 'new or rebuilt sets');
