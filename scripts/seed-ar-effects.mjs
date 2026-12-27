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
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { AR_EFFECTS, AR_ENGINE_FILES, arEffectManifest } from '../lib/arEffectCatalog.js';
import { arEffectArtworkSvg } from '../lib/arEffectArtwork.js';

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
  const thumb = await sharp(Buffer.from(arEffectArtworkSvg(effect)))
    .resize(512, 512)
    .png({ compressionLevel: 9 })
    .toBuffer();
  writeFileSync(thumbPath, thumb);
  uploads.push({ key: effect.assetKey, file: manifestPath, contentType: 'application/json' });
  uploads.push({ key: effect.thumbnailKey, file: thumbPath, contentType: 'image/png' });
}
uploads.push({ key: AR_ENGINE_FILES.script.key, file: join(engineDir, 'jeelizFaceFilter.js'), contentType: 'application/javascript' });
uploads.push({ key: AR_ENGINE_FILES.network.key, file: join(engineDir, 'NN_4EXPR_1.json'), contentType: 'application/json' });
uploads.push({ key: AR_ENGINE_FILES.licence.key, file: join(engineDir, 'LICENSE-JEELIZ.txt'), contentType: 'text/plain' });

console.log(`Generated ${AR_EFFECTS.length} manifests, ${AR_EFFECTS.length} unique thumbnails and 3 engine files.`);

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
