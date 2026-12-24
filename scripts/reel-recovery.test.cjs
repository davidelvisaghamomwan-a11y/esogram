const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(file, mocks) {
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', js)((name) => {
    assert.ok(name in mocks, `Unexpected import: ${name}`);
    return mocks[name];
  }, module, module.exports);
  return module.exports;
}

(async () => {
  const playback = load('lib/media/reelPlayback.ts', {});
  const files = { 'https://worker.test/media/high': 'file:///cache/high.mp4', 'https://worker.test/media/low': 'file:///cache/low.mp4' };
  const forgotten = [];
  const sources = load('lib/media/reelPlayerSources.ts', {
    '@/lib/config': { API_BASE_URL: 'https://worker.test' },
    '@/lib/media/feedPlayback': { isWorkerVideo: (url, origin) => url.startsWith(`${origin}/media/`) },
    '@/lib/media-auth': { getMediaAuthHeaders: () => ({ Authorization: 'Bearer test' }) },
    '@/lib/videoCache': { getCachedVideoUriSync: url => files[url], forgetCachedVideoUri: async uri => forgotten.push(uri) },
    '@/lib/media/reelPlayback': playback,
  });
  const reel = { video: 'https://worker.test/media/high', lowVideo: 'https://worker.test/media/low', cachedVideo: 'file:///background/reel.mp4' };
  assert.deepEqual(sources.reelPlayerSource(reel), { uri: files[reel.video] });
  sources.markReelSourceFailed(files[reel.video]);
  assert.deepEqual(sources.reelPlayerSource(reel), { uri: files[reel.lowVideo] });
  sources.markReelSourceFailed(files[reel.lowVideo]);
  assert.deepEqual(sources.reelPlayerSource(reel), { uri: reel.cachedVideo });
  sources.markReelSourceFailed(reel.cachedVideo);
  assert.deepEqual(sources.reelPlayerSource(reel), { uri: reel.lowVideo, headers: { Authorization: 'Bearer test' }, useCaching: true });
  assert.deepEqual(forgotten, ['file:///cache/high.mp4', 'file:///cache/low.mp4', 'file:///background/reel.mp4']);
  assert.deepEqual(sources.reelRecoverySource(reel, reel.lowVideo), { uri: reel.video, headers: { Authorization: 'Bearer test' }, useCaching: false });
  assert.deepEqual(sources.reelRecoverySource(reel, reel.video), { uri: reel.lowVideo, headers: { Authorization: 'Bearer test' }, useCaching: false });
  assert.deepEqual(sources.reelRecoverySource(reel, 'file:///bad.mp4'), { uri: reel.lowVideo, headers: { Authorization: 'Bearer test' }, useCaching: false });
  assert.deepEqual(sources.reelRecoverySource({ video: 'https://outside.test/only.mp4' }), { uri: 'https://outside.test/only.mp4', useCaching: false });
  assert.deepEqual(sources.reelRecoverySource({ video: 'https://outside.test/only.mp4', lowVideo: '' }), { uri: 'https://outside.test/only.mp4', useCaching: false });
  assert.deepEqual(sources.reelRecoverySource({ video: 42 }), { assetId: 42 });

  const component = fs.readFileSync('components/reels/ReelVideo.tsx', 'utf8');
  const retryStart = component.indexOf('  const retry = async () => {');
  const retryEnd = component.indexOf('\n  const handlePress', retryStart);
  assert.ok(retryStart >= 0 && retryEnd > retryStart);
  const retryJs = ts.transpileModule(`${component.slice(retryStart, retryEnd)}\nmodule.exports = retry;`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  let generation = 1;
  let releaseToken;
  let replacement;
  const retryModule = { exports: {} };
  new Function('module', 'reel', 'player', 'getReelPlayerEpoch', 'canPlay', 'getActiveReelGeneration', 'getReelPlayerSourceUri', 'markReelSourceFailed', 'reelRecoverySource', 'Platform', 'isWorkerVideo', 'API_BASE_URL', 'loadSession', 'getMediaAuthHeaders', 'replaceActiveReelSource', retryJs)(
    retryModule, { ...reel, id: 'reel' }, {}, () => 5, () => true, () => generation, () => reel.lowVideo,
    sources.markReelSourceFailed, sources.reelRecoverySource, { OS: 'android' }, () => true, 'https://worker.test',
    () => new Promise(resolve => { releaseToken = resolve; }), () => undefined,
    async (_id, _player, epoch, next, guard) => { replacement = { epoch, next, allowed: guard() }; },
  );
  const retry = retryModule.exports();
  generation = 2;
  releaseToken('fresh');
  await retry;
  assert.deepEqual(replacement, { epoch: 5, next: { uri: reel.video, headers: { Authorization: 'Bearer fresh' }, useCaching: false }, allowed: false }, 'late refresh must not replace a newly active reel');

  let stored = JSON.stringify({ one: 'file:///bad.mp4', two: { uri: 'file:///bad.mp4', size: 7 }, three: 'file:///good.mp4' });
  const cache = load('lib/videoCache.ts', {
    '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async () => stored, setItem: async (_key, value) => { stored = value; } } },
    'expo-file-system/legacy': { cacheDirectory: 'file:///cache/' },
    'expo-video': {},
    'react-native': { Platform: { OS: 'android' } },
    '@/lib/config': { API_BASE_URL: 'https://worker.test' },
    '@/lib/media/feedPlayback': { isWorkerVideo: () => false },
    '@/lib/media-auth': { getMediaAuthHeaders: () => undefined },
  });
  await cache.forgetCachedVideoUri('file:///bad.mp4');
  assert.deepEqual(JSON.parse(stored), { three: 'file:///good.mp4' });
  console.log('Reel recovery bypasses failed cache entries and switches quality');
})().catch(error => { console.error(error); process.exitCode = 1; });
