#!/usr/bin/env node
/**
 * Generate AR effect manifests/previews and upload the approved engine files,
 * manifests and thumbnails to the Esogram R2 bucket.
 *
 *   node scripts/seed-ar-effects.mjs            # generate locally only
 *   node scripts/seed-ar-effects.mjs --upload   # generate + upload to R2
 *
 * D1 catalogue rows are seeded idempotently by the Worker on first request.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AR_EFFECTS, AR_ENGINE_FILES, arEffectManifest } from '../lib/arEffectCatalog.js';


function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    let c = (crc ^ buffer[i]) & 0xff;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const name = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([length, name, data, crc]);
}
function parseHex(hex) {
  const value = String(hex || '#ffffff').replace('#', '');
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value.padEnd(6, 'f').slice(0, 6);
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}
/** Generate a small original PNG preview card from the effect palette. */
function makeThumbnailPng(effect) {
  const size = 256;
  const [r0, g0, b0] = parseHex(effect.palette[0]);
  const [r1, g1, b1] = parseHex(effect.palette[1] || effect.palette[0]);
  const [r2, g2, b2] = parseHex(effect.palette[2] || '#ffffff');
  const pixels = Buffer.alloc(size * size * 4);
  const set = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    const alpha = a / 255;
    pixels[i] = Math.round(pixels[i] * (1 - alpha) + r * alpha);
    pixels[i + 1] = Math.round(pixels[i + 1] * (1 - alpha) + g * alpha);
    pixels[i + 2] = Math.round(pixels[i + 2] * (1 - alpha) + b * alpha);
    pixels[i + 3] = 255;
  };
  const cx = 128, cy = 118;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const d = Math.hypot((x - cx) / size, (y - cy) / size) * 1.6;
      const t = Math.min(1, d);
      const mix = t < 0.55 ? t / 0.55 : 0.55 + (t - 0.55) / 0.45;
      const r = mix < 0.55 ? r1 + (r0 - r1) * (mix / 0.55) : r0 * (1 - (mix - 0.55) / 0.45) * 0.75;
      const g = mix < 0.55 ? g1 + (g0 - g1) * (mix / 0.55) : g0 * (1 - (mix - 0.55) / 0.45) * 0.75;
      const b = mix < 0.55 ? b1 + (b0 - b1) * (mix / 0.55) : b0 * (1 - (mix - 0.55) / 0.45) * 0.75;
      const corner = (x < 16 || x > size - 16 || y < 16 || y > size - 16) ? 0 : 1;
      set(x, y, r * corner, g * corner, b * corner, 255);
    }
  }
  for (let a = 0; a < Math.PI * 2; a += 0.02) {
    const x = Math.round(cx + Math.cos(a) * 56);
    const y = Math.round(cy + Math.sin(a) * 62);
    for (let dx = -2; dx <= 2; dx += 1) for (let dy = -2; dy <= 2; dy += 1) set(x + dx, y + dy, r2, g2, b2);
  }
  for (const side of [-1, 1]) {
    for (let step = 0; step <= 1; step += 0.02) {
      const ax = cx + side * (24 + step * 52);
      const ay = 82 - Math.sin(step * Math.PI) * 46;
      set(Math.round(ax), Math.round(ay), r2, g2, b2);
      set(Math.round(ax), Math.round(ay) - 1, r2, g2, b2);
    }
    for (let dx = -7; dx <= 7; dx += 1) for (let dy = -7; dy <= 7; dy += 1) {
      if (dx * dx + dy * dy <= 49) set(cx + side * 21 + dx, cy - 12 + dy, r2, g2, b2);
    }
  }
  for (let a = 0.15; a < Math.PI - 0.15; a += 0.03) {
    set(Math.round(cx + Math.cos(a) * 24), Math.round(cy + 22 + Math.sin(a) * 15), r2, g2, b2);
  }
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0;
    pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const seeds = join(root, 'worker/seed/ar');
const generated = join(seeds, 'generated');
const engineDir = join(seeds, 'engine');
const upload = process.argv.includes('--upload');

mkdirSync(generated, { recursive: true });
mkdirSync(engineDir, { recursive: true });

const modulePath = join(engineDir, 'jeelizFaceFilter.moduleES6.js');
if (!existsSync(modulePath)) {
  console.error('Missing Jeeliz engine source at', modulePath);
  process.exit(1);
}
const moduleSource = readFileSync(modulePath, 'utf8');
if (!moduleSource.includes('export default JEELIZFACEFILTER')) {
  console.error('Unexpected Jeeliz module format: export default not found');
  process.exit(1);
}
const globalSource = moduleSource.replace('export default JEELIZFACEFILTER;', 'window.JEELIZFACEFILTER = JEELIZFACEFILTER;');
if (/\bexport\b|\bimport\b/.test(globalSource.replace(/["'`][^"'`]*["'`]/g, ''))) {
  console.error('Unexpected module syntax remains in the browser engine build');
  process.exit(1);
}
writeFileSync(join(engineDir, 'jeelizFaceFilter.js'), globalSource);
writeFileSync(join(generated, 'LICENSE-JEELIZ.txt'), readFileSync(join(engineDir, 'LICENSE-JEELIZ.txt')));

const uploads = [];
for (const effect of AR_EFFECTS) {
  const dir = join(generated, effect.id);
  mkdirSync(dir, { recursive: true });
  const manifestPath = join(dir, 'manifest.json');
  const thumbPath = join(dir, 'thumb.png');
  writeFileSync(manifestPath, JSON.stringify(arEffectManifest(effect), null, 2));
  writeFileSync(thumbPath, makeThumbnailPng(effect));
  uploads.push({ key: effect.assetKey, file: manifestPath, contentType: 'application/json' });
  uploads.push({ key: effect.thumbnailKey, file: thumbPath, contentType: 'image/png' });
}
uploads.push({ key: AR_ENGINE_FILES.script.key, file: join(engineDir, 'jeelizFaceFilter.js'), contentType: 'application/javascript' });
uploads.push({ key: AR_ENGINE_FILES.network.key, file: join(engineDir, 'NN_4EXPR_1.json'), contentType: 'application/json' });
uploads.push({ key: AR_ENGINE_FILES.licence.key, file: join(engineDir, 'LICENSE-JEELIZ.txt'), contentType: 'text/plain' });

console.log(`Generated ${AR_EFFECTS.length} manifests, ${AR_EFFECTS.length} thumbnails and 3 engine files.`);

if (!upload) {
  console.log('Dry run only. Pass --upload to send these files to R2 bucket esogram.');
  process.exit(0);
}
const tokens = (process.env.CLOUDFLARE_API_TOKEN ?? '').trim();
if (!tokens) {
  console.error('CLOUDFLARE_API_TOKEN is not set in this shell.');
  process.exit(1);
}
const workerDir = join(root, 'worker');
const wrangler = join(root, 'node_modules/.bin/wrangler');
const binary = existsSync(wrangler) ? wrangler : 'npx';
function uploadOne(item) {
  return new Promise((resolve, reject) => {
    const args = binary === 'npx'
      ? ['--no-install', 'wrangler', 'r2', 'object', 'put', `esogram/${item.key}`, '--file', item.file, '--content-type', item.contentType, '--remote', '--force']
      : ['r2', 'object', 'put', `esogram/${item.key}`, '--file', item.file, '--content-type', item.contentType, '--remote', '--force'];
    const child = spawn(binary, args, { cwd: workerDir, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Failed to upload ${item.key} (${code}): ${output.trim().slice(0, 400)}`));
    });
  });
}
const concurrency = Math.min(8, uploads.length);
let next = 0;
let done = 0;
async function worker() {
  while (next < uploads.length) {
    const item = uploads[next];
    next += 1;
    await uploadOne(item);
    done += 1;
    if (done % 5 === 0 || done === uploads.length) console.log(`[${done}/${uploads.length}] ${item.key}`);
  }
}
try {
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
console.log('R2 upload complete.');
