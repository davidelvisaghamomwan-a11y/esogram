#!/usr/bin/env node
/**
 * Regenerate the 28 local AR effect thumbnails from lib/arEffectArtwork.js.
 * Run: node scripts/generate-ar-effect-thumbnails.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { AR_EFFECTS } from '../lib/arEffectCatalog.js';
import { AR_EFFECT_ARTWORK_IDS, arEffectArtworkSvg } from '../lib/arEffectArtwork.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'assets', 'ar-effects');
mkdirSync(out, { recursive: true });

const missing = AR_EFFECTS.filter((effect) => !AR_EFFECT_ARTWORK_IDS.includes(effect.id));
if (missing.length) {
  console.error('Missing artwork for:', missing.map((effect) => effect.id).join(', '));
  process.exit(1);
}

for (const effect of AR_EFFECTS) {
  const svg = arEffectArtworkSvg(effect);
  const png = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
  writeFileSync(join(out, `${effect.id}.png`), png);
}
console.log(`Generated ${AR_EFFECTS.length} AR effect thumbnails in assets/ar-effects.`);
