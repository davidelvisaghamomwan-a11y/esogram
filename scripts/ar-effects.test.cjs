const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function loadTs(file, resolve = require) {
  const exports = {};
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('require', 'exports', js)(resolve, exports);
  return exports;
}

const CATEGORIES = [
  'Trending', 'New Effects', 'Face Masks', 'Animal Effects', 'Beauty Effects',
  'Funny Faces', '3D Characters', 'Neon Effects', 'Magic Effects', 'Fire and Smoke',
  'Hearts and Particles', 'Background Effects', 'Animated Effects', 'Interactive Effects',
];

test('AR catalogue has every required category with multiple camera effects and no LUTs', async () => {
  const catalogue = await import('../lib/arEffectCatalog.js');
  assert.deepEqual(catalogue.AR_EFFECT_CATEGORIES, CATEGORIES);
  assert.ok(catalogue.AR_EFFECTS.length >= CATEGORIES.length * 2);
  const ids = new Set();
  for (const category of CATEGORIES) {
    const effects = catalogue.AR_EFFECTS.filter((effect) => effect.category === category);
    assert.ok(effects.length >= 2, `${category} should have at least two effects`);
  }
  for (const effect of catalogue.AR_EFFECTS) {
    assert.ok(!ids.has(effect.id), `duplicate effect id ${effect.id}`);
    ids.add(effect.id);
    assert.match(effect.id, /^[a-z0-9-]+$/);
    assert.ok(['hearts', 'neon', 'mask', 'animal', 'beauty', 'funny', 'character3d', 'magic', 'fire', 'background', 'animated', 'interactive'].includes(effect.kind));
    assert.ok(effect.palette.length >= 3);
    assert.ok(effect.licence && effect.licence.commercialUse);
    assert.ok(effect.engine === 'jeeliz-facefilter');
    assert.ok(!/\b(lut|luts|cube|color filter)\b/i.test(`${effect.kind} ${effect.style} ${effect.name}`));
  }
  const manifest = catalogue.arEffectManifest(catalogue.AR_EFFECTS[0]);
  assert.equal(manifest.engine.network, 'NN_4EXPR_1');
  assert.equal(manifest.render.targetFps, 30);
  assert.match(manifest.licence.name, /Esogram original/);
});

test('AR runtime draws live camera effects and cleans up camera resources', () => {
  const runtime = fs.readFileSync('lib/arRuntimeSource.js', 'utf8');
  assert.match(runtime, /navigator\.mediaDevices\.getUserMedia/);
  assert.match(runtime, /JEELIZFACEFILTER\.init/);
  assert.match(runtime, /JEELIZFACEFILTER\.destroy/);
  assert.match(runtime, /callbackTrack/);
  assert.match(runtime, /var maxFaces = 4;/);
  assert.match(runtime, /maxFacesDetected: maxFaces/);
  assert.match(runtime, /Array\.isArray\(states\)/);
  assert.match(runtime, /for \(var fj = 0; fj < detectedFaces\.length; fj \+= 1\)/);
  assert.match(runtime, /canvas\.toDataURL\('image\/jpeg'/);
  assert.match(runtime, /MediaRecorder/);
  assert.match(runtime, /canvas\.captureStream\(30\)/);
  assert.match(runtime, /stream\.getTracks\(\)\.forEach/);
  assert.match(runtime, /addEventListener\('pagehide', cleanup\)/);
  assert.match(runtime, /type: 'capture'/);
  assert.match(runtime, /detected/);
  for (const style of ['shades', 'horns', 'visor', 'cat', 'superhero', 'dog', 'bunny', 'glow', 'rose', 'bigeyes', 'mustache', 'robot', 'dragon', 'halo', 'stars', 'portal', 'smoke', 'galaxy', 'neonframe', 'rainbow', 'butterflies', 'winkstar', 'fireworks', 'confetti', 'shower', 'pulse']) {
    assert.ok(runtime.includes(`'${style}'`) || runtime.includes(`"${style}"`), `runtime handles ${style}`);
  }
  assert.ok(!/parseCubeLut|cubeLut|\.cube\b/.test(runtime), 'AR runtime must not apply colour LUTs');
});

test('HTML builder embeds engine, model, manifest and escapes closing script tags', () => {
  const mod = loadTs('lib/arEffectsRuntime.ts', (id) => {
    if (id === './arRuntimeSource') return { AR_RUNTIME_SCRIPT: "window.__runtime = '</script><tag>';" };
    throw new Error(`Unexpected import ${id}`);
  });
  const html = mod.buildArEffectsHtml({
    manifest: { id: 'mask-cat', name: 'Cat Mask', category: 'Face Masks', kind: 'mask', style: 'cat', palette: ['#000', '#fff', '#f00'], version: 1 },
    engineScript: "window.JEELIZFACEFILTER = {init: function(){}}; // </script>",
    engineNetwork: '{"nn":true}',
    facing: 'back',
  });
  assert.match(html, /window\.__AR_CONFIG__=/);
  assert.match(html, /"facing":"environment"/);
  assert.match(html, /window\.__AR_NN__=\{"nn":true\}/);
  assert.match(html, /JEELIZFACEFILTER/);
  assert.match(html, /<\/script>/);
  assert.ok(!html.includes("</script><tag>"), 'runtime closing tag must be escaped');
  assert.ok(html.includes("<\\/script>"), 'engine closing tag must be escaped');
});

test('AR client caches catalogue, downloads engine once, works offline and removes offline effects', async () => {
  const storageMap = new Map();
  const storage = {
    getItem: async (key) => (storageMap.has(key) ? storageMap.get(key) : null),
    setItem: async (key, value) => { storageMap.set(key, String(value)); },
    multiGet: async (keys) => keys.map((key) => [key, storageMap.has(key) ? storageMap.get(key) : null]),
    multiSet: async (pairs) => { for (const [key, value] of pairs) storageMap.set(key, String(value)); },
    multiRemove: async (keys) => { for (const key of keys) storageMap.delete(key); },
    getAllKeys: async () => [...storageMap.keys()],
  };
  const pageEffect = {
    id: 'mask-cat', name: 'Cat Mask', category: 'Face Masks', kind: 'mask', style: 'cat',
    palette: ['#000', '#fff', '#f00'], tags: ['cat'], isNew: false, version: 1,
    thumbnailUrl: '/api/effects/mask-cat/thumbnail', licence: { name: 'Esogram original procedural effect', commercialUse: 'Allowed', attribution: 'Esogram' },
  };
  let offline = false;
  let downloadCalls = 0;
  let engineFetchCalls = 0;
  const favouriteCalls = [];
  const auth = { currentUser: null };
  const apiRequest = async (path, init) => {
    if (offline) throw new Error('offline');
    if (path.startsWith('/api/effects?')) {
      return { effects: [pageEffect], total: 1, page: 1, limit: 24, categories: CATEGORIES };
    }
    if (path.endsWith('/download?platform=web') || path.includes('/download')) {
      downloadCalls += 1;
      const id = path.split('/api/effects/')[1].split('/')[0];
      return {
        effect: { ...pageEffect, id, name: id === 'mask-cat' ? 'Cat Mask' : 'Neon Shades', category: id === 'mask-cat' ? 'Face Masks' : 'Trending' },
        manifest: { id, name: 'Effect', kind: 'mask', style: 'cat', palette: ['#000', '#fff', '#f00'], version: 1 },
        engine: { name: 'jeeliz-facefilter', version: '3.4.3', scriptUrl: '/api/effects/engine/jeelizFaceFilter.js', networkUrl: '/api/effects/engine/NN_4EXPR_1.json' },
      };
    }
    if (path.includes('/favourite')) {
      favouriteCalls.push([path.split('/api/effects/')[1], init?.method]);
      return { favourited: init?.method === 'POST' };
    }
    throw new Error(`Unexpected API path ${path}`);
  };
  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    engineFetchCalls += 1;
    const value = String(url);
    if (value.endsWith('jeelizFaceFilter.js')) return new Response('window.JEELIZFACEFILTER = { init: function(){}, destroy: function(){} };', { status: 200 });
    if (value.endsWith('NN_4EXPR_1.json')) return new Response('{"layers":[]}', { status: 200 });
    throw new Error(`Unexpected fetch ${value}`);
  };
  try {
    const client = loadTs('lib/arEffects.ts', (id) => {
      if (id === '@react-native-async-storage/async-storage') return { __esModule: true, default: storage };
      if (id === 'react-native') return { Platform: { OS: 'web' } };
      if (id === './config') return { API_BASE_URL: 'https://api.test', isApiConfigured: true };
      if (id === './api') return { apiRequest };
      if (id === './firebase') return { auth };
      throw new Error(`Unexpected require ${id}`);
    });

    const online = await client.fetchArEffects({ category: 'Face Masks', search: 'cat' });
    assert.equal(online.effects.length, 1);
    assert.equal(online.effects[0].thumbnailUrl, 'https://api.test/api/effects/mask-cat/thumbnail');

    offline = true;
    const cached = await client.fetchArEffects({ category: 'Face Masks' });
    assert.equal(cached.offline, true);
    assert.equal(cached.effects.length, 1);
    const missing = await client.fetchArEffects({ search: 'not-there' });
    assert.equal(missing.effects.length, 0);

    offline = false;
    const first = await client.downloadArEffect({ id: 'mask-cat', name: 'Cat Mask' });
    assert.equal(first.cached, false);
    assert.match(first.engineScript, /JEELIZFACEFILTER/);
    assert.equal(downloadCalls, 1);
    assert.equal(engineFetchCalls, 2);
    offline = true;
    const second = await client.downloadArEffect({ id: 'mask-cat', name: 'Cat Mask' });
    assert.equal(second.cached, true);
    assert.equal(downloadCalls, 1, 'offline repeat uses the cached package');
    assert.equal(engineFetchCalls, 2, 'engine files are fetched once');

    offline = false;
    const secondEffect = await client.downloadArEffect({ id: 'trending-neon-shades', name: 'Neon Shades' });
    assert.equal(secondEffect.cached, false);
    assert.equal(downloadCalls, 2);
    assert.equal(engineFetchCalls, 2, 'shared engine files are reused for other effects');

    client.resetArEffectsMemoryForTests();
    offline = true;
    const offlinePackage = await client.loadArEffectPackage('mask-cat');
    assert.ok(offlinePackage, 'package loads from device storage after memory reset');
    assert.equal(offlinePackage.cached, true);
    assert.match(offlinePackage.engineNetwork, /layers/);
    assert.equal(await client.isArEffectDownloaded('mask-cat'), true);
    assert.equal((await client.listDownloadedArEffects()).length, 2);

    await client.removeDownloadedArEffect('mask-cat');
    assert.equal(await client.isArEffectDownloaded('mask-cat'), false);
    assert.ok(await client.loadArEffectPackage('trending-neon-shades'), 'removing one effect keeps the shared engine');
    await client.removeDownloadedArEffect('trending-neon-shades');
    assert.equal((await client.listDownloadedArEffects()).length, 0);

    offline = false;
    await assert.rejects(client.setArEffectFavourite('mask-cat', true), /Sign in/);
    auth.currentUser = { uid: 'firebase-user-1' };
    await client.setArEffectFavourite('mask-cat', true);
    assert.deepEqual(favouriteCalls.at(-1), ['mask-cat/favourite', 'POST']);
    assert.deepEqual(await client.getFavouriteArEffectIds(), ['mask-cat']);
    await client.setArEffectFavourite('mask-cat', false);
    assert.deepEqual(favouriteCalls.at(-1), ['mask-cat/favourite', 'DELETE']);
    assert.deepEqual(await client.getFavouriteArEffectIds(), []);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Worker exposes protected AR effects routes and D1 tables', () => {
  const source = fs.readFileSync('worker/src/index.js', 'utf8');
  for (const handler of [
    'arEffectsRoute', 'arEffectCategoriesRoute', 'arEffectFavoritesRoute',
    'arEffectDetailRoute', 'arEffectThumbnailRoute', 'arEffectEngineRoute',
    'arEffectDownloadRoute', 'arEffectFavouriteSaveRoute', 'arEffectFavouriteRemoveRoute',
  ]) assert.match(source, new RegExp(`async function ${handler}\\(`));
  assert.match(source, /\['GET', \/\^\\\/api\\\/effects\$\/, arEffectsRoute\]/);
  assert.match(source, /\['GET', \/\^\\\/api\\\/effects\\\/categories\$\/, arEffectCategoriesRoute\]/);
  assert.match(source, /\['GET', \/\^\\\/api\\\/effects\\\/favou\?rites\$\/, arEffectFavoritesRoute\]/);
  assert.match(source, /\['GET', \/\^\\\/api\\\/effects\\\/\(\?<id>\[\^\/\]\+\)\\\/download\$\/, arEffectDownloadRoute\]/);
  assert.match(source, /\['POST', \/\^\\\/api\\\/effects\\\/\(\?<id>\[\^\/\]\+\)\\\/favou\?rite\$\/, arEffectFavouriteSaveRoute\]/);
  assert.match(source, /\['DELETE', \/\^\\\/api\\\/effects\\\/\(\?<id>\[\^\/\]\+\)\\\/favou\?rite\$\/, arEffectFavouriteRemoveRoute\]/);
  assert.match(source, /\['GET', \/\^\\\/api\\\/effects\\\/\(\?<id>\[\^\/\]\+\)\$\/, arEffectDetailRoute\]/);
  const requireUser = (name) => {
    const start = source.indexOf(`async function ${name}(`);
    const end = source.indexOf('\n}', start);
    assert.ok(start > 0 && end > start, `${name} exists`);
    return source.slice(start, end);
  };
  assert.match(requireUser('arEffectFavoritesRoute'), /requireUser\(request, env\)/);
  assert.match(requireUser('arEffectFavouriteSaveRoute'), /requireUser\(request, env\)/);
  assert.match(requireUser('arEffectFavouriteRemoveRoute'), /requireUser\(request, env\)/);
  assert.match(source, /CREATE TABLE IF NOT EXISTS ar_effects/);
  assert.match(source, /CREATE TABLE IF NOT EXISTS ar_effect_favorites/);
  assert.match(source, /CREATE TABLE IF NOT EXISTS ar_effect_downloads/);
  assert.ok(fs.existsSync('worker/migrations/0004_ar_effects.sql'));
  const migration = fs.readFileSync('worker/migrations/0004_ar_effects.sql', 'utf8');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS ar_effect_favorites/);
});

test('all 28 AR effect thumbnails are unique shared artworks in the grid and quick carousel', async () => {
  const crypto = require('node:crypto');
  const catalogue = await import('../lib/arEffectCatalog.js');
  const artwork = await import('../lib/arEffectArtwork.js');
  assert.equal(catalogue.AR_EFFECTS.length, 28);
  assert.equal(artwork.AR_EFFECT_ARTWORK_IDS.length, 28);
  const svgs = new Set();
  const hashes = new Set();
  for (const effect of catalogue.AR_EFFECTS) {
    assert.ok(artwork.AR_EFFECT_ARTWORK_IDS.includes(effect.id), `artwork exists for ${effect.id}`);
    const svg = catalogue.arEffectThumbnailSvg(effect);
    assert.match(svg, /width="256"/);
    assert.ok(!/<text\b/.test(svg), `${effect.id} artwork has no text placeholder`);
    svgs.add(svg);
    const file = `assets/ar-effects/${effect.id}.png`;
    assert.ok(fs.existsSync(file), `${file} exists`);
    hashes.add(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
  }
  assert.equal(svgs.size, 28, 'all 28 SVG artworks are different');
  assert.equal(hashes.size, 28, 'all 28 PNG thumbnails are different');
  const screen = fs.readFileSync('src/screens/CameraArEffects.tsx', 'utf8');
  assert.ok((screen.match(/<ArEffectThumbnail /g) || []).length >= 2, 'grid and quick carousel share the thumbnail');
  assert.ok(!/<Image\b/.test(screen), 'AR cards do not use a second remote thumbnail image');
  const shared = fs.readFileSync('lib/effectArtwork.ts', 'utf8');
  for (const effect of catalogue.AR_EFFECTS) {
    assert.ok(shared.includes(`'${effect.id}'`), `shared thumbnail maps ${effect.id}`);
  }
  assert.match(fs.readFileSync('components/effects/ArEffectThumbnail.tsx', 'utf8'), /effectArtworkSource/);
  assert.match(fs.readFileSync('scripts/seed-ar-effects.mjs', 'utf8'), /arEffectArtworkSvg/);
});

test('Camera and editor integration keeps existing camera paths intact', () => {
  const camera = fs.readFileSync('src/screens/CameraScreen.tsx', 'utf8');
  assert.match(camera, /<AREffectCamera/);
  assert.match(camera, /<CameraEffectSheet/);
  assert.match(camera, /onSelectAr=/);
  assert.match(camera, /<CameraEffectCarousel/);
  assert.match(camera, /initialArEffectId/);
  assert.match(camera, /openEditorWithAsset\(asset/);
  assert.match(camera, /useIsFocused/);
  assert.match(camera, /arRef\.current\?\.cleanup\(\)/);
  assert.match(camera, /selectEffect\(id\)/);
  const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
  assert.match(editor, /<OnlineFiltersPanel/);
  assert.match(editor, /EditorStickerPicker/);
  assert.ok(fs.readFileSync('src/screens/TikTokStyleEditor/stickerPicker.tsx', 'utf8').length > 100, 'existing sticker picker stays in place');
  assert.ok(!/AREffectCamera/.test(editor), 'editor remains the existing editor; AR capture pixels arrive already composed');
  assert.match(fs.readFileSync('src/types/create.ts', 'utf8'), /initialArEffectId/);
});
