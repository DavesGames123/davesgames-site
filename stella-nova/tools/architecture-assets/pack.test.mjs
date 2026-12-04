// Node check of assets/architecture: every manifest set has three
// 512 x 512 WebP files, the totals match the files on disk, the licence is
// CC0, and CREDITS.txt names each source. No network, no browser.
// Run: node stella-nova/tools/architecture-assets/pack.test.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/architecture');
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) pass++; else { fail++; console.log('FAIL', msg); } };

// Width and height from a WebP header (VP8, VP8L or VP8X).
function webpSize(b) {
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') return null;
  const k = b.toString('ascii', 12, 16);
  if (k === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (k === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1]; }
  if (k === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  return null;
}

const m = JSON.parse(readFileSync(path.join(DIR, 'manifest.json'), 'utf8'));
const credits = readFileSync(path.join(DIR, 'CREDITS.txt'), 'utf8');
ok(m.sets.length >= 10, 'at least 10 sets');
const ids = new Set();
let bytes = 0;
for (const r of m.sets) {
  ok(!ids.has(r.id), 'unique id ' + r.id); ids.add(r.id);
  ok(r.licence === 'CC0-1.0', r.id + ' licence');
  ok(/^https:\/\/polyhaven\.com\/a\/[a-z0-9_]+$/.test(r.source), r.id + ' source link');
  ok(r.author && r.author.length > 2, r.id + ' author');
  ok(credits.includes(r.source) && credits.includes('-> ' + r.id), r.id + ' in CREDITS.txt');
  ok(r.tile > 0.2 && r.tile < 10, r.id + ' tile metres');
  for (const k of ['albedo', 'normal', 'orm']) {
    const f = path.join(DIR, r.textures[k]);
    const s = webpSize(readFileSync(f));
    ok(s && s[0] === m.size && s[1] === m.size, `${r.textures[k]} is ${m.size}x${m.size} WebP (got ${s})`);
    bytes += statSync(f).size;
  }
}
ok(bytes === m.totals.bytes, `totals.bytes ${m.totals.bytes} = files ${bytes}`);
const onDisk = readdirSync(DIR).filter((f) => f.endsWith('.webp'));
ok(onDisk.length === m.sets.length * 3, `no stray WebP files (${onDisk.length})`);
console.log(`architecture pack: ${pass} passed, ${fail} failed, ${m.sets.length} sets, ${(bytes / 1e6).toFixed(2)} MB`);
process.exit(fail ? 1 : 0);
