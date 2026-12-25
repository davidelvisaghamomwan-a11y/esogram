const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function load(file, imports) {
  const exports = {};
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('require', 'exports', js)((id) => {
    if (!(id in imports)) throw new Error(`Unexpected import ${id}`);
    return imports[id];
  }, exports);
  return exports;
}

test('favorites persist, ignore removed effects and serialize overlapping changes', async () => {
  let value = JSON.stringify(['sparkle', 'deleted', 'normal', 'sparkle']);
  let failWrite = false;
  const storage = {
    getItem: async () => value,
    setItem: async (_key, data) => {
      if (failWrite) throw Error('storage unavailable');
      await new Promise((resolve) => setTimeout(resolve, 5));
      value = data;
    },
  };
  const effects = load('lib/reelEffects.ts', {});
  const module = () => load('lib/cameraEffectFavorites.ts', {
    '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
    './reelEffects': effects,
  });
  const favorites = module();
  assert.deepEqual(await favorites.getCameraEffectFavorites(), ['sparkle']);
  await Promise.all([
    favorites.toggleCameraEffectFavorite('glow'),
    favorites.toggleCameraEffectFavorite('vintage'),
    favorites.toggleCameraEffectFavorite('sparkle'),
  ]);
  assert.deepEqual(await module().getCameraEffectFavorites(), ['glow', 'vintage']);
  await assert.rejects(favorites.toggleCameraEffectFavorite('normal'), /Choose an effect/);
  failWrite = true;
  await assert.rejects(favorites.toggleCameraEffectFavorite('glow'), /storage unavailable/);
  failWrite = false;
  assert.deepEqual(await favorites.getCameraEffectFavorites(), ['glow', 'vintage']);
  assert.deepEqual(await favorites.toggleCameraEffectFavorite('glow'), ['vintage']);
  value = '{bad JSON';
  assert.deepEqual(await favorites.getCameraEffectFavorites(), []);
});
