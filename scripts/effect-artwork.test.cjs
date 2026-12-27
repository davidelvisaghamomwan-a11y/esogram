const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const test = require('node:test');

test('ReelEffects and /filters/effects share one unique artwork registry', () => {
  const registry = fs.readFileSync('lib/effectArtwork.ts', 'utf8');
  const groups = {
    reels: ['sparkle', 'glow', 'vintage', 'blur', 'neon', 'dreamy', 'film', 'sunset', 'confetti', 'prism', 'aurora'],
    mock: ['glitter', 'film-grain', 'big-eyes', 'golden-hour', 'tokyo-neon', 'soft-focus'],
    shelf: ['vhs'],
  };
  for (const key of Object.values(groups).flat()) {
    const id = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(registry, new RegExp(`['"]?${id}['"]?\\s*:`), `artwork registry maps ${key}`);
  }
  for (const file of ['glitter', 'golden-hour', 'tokyo-neon', 'soft-focus', 'vhs']) {
    assert.ok(fs.existsSync(`assets/effect-artwork/${file}.png`), `new artwork exists for ${file}`);
  }

  const hashes = new Set();
  for (const folder of ['assets/camera-effects', 'assets/ar-effects', 'assets/effect-artwork']) {
    for (const name of fs.readdirSync(folder)) {
      if (!name.endsWith('.png')) continue;
      const hash = crypto.createHash('sha256').update(fs.readFileSync(`${folder}/${name}`)).digest('hex');
      assert.ok(!hashes.has(hash), `${folder}/${name} duplicates another effect image`);
      hashes.add(hash);
    }
  }

  const reels = fs.readFileSync('src/screens/ReelEffects.tsx', 'utf8');
  assert.match(reels, /<EffectArtwork effect=\{item\}/);
  assert.doesNotMatch(reels, /LinearGradient|MaterialCommunityIcons|GRADIENTS|ICONS/);

  const shelf = fs.readFileSync('app/filters/effects.tsx', 'utf8');
  assert.match(shelf, /<EffectArtwork effect=\{effect\}/);
  assert.doesNotMatch(shelf, /TINTS|name="sparkles"/);

  const detail = fs.readFileSync('app/reels/effects/[effectId].tsx', 'utf8');
  assert.match(detail, /<EffectArtwork effect=\{effect\}/);
  assert.match(detail, /<EffectArtwork effect=\{item\}/);

  const saved = fs.readFileSync('app/filters/saved.tsx', 'utf8');
  assert.match(saved, /<EffectArtwork effect=\{effect\}/);
});
