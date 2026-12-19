const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function transpile(source) {
  // Keep the CommonJS default-import shape the hand-written mocks expect;
  // TypeScript 6 turns esModuleInterop on unless it is set here.
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: false },
  }).outputText;
}

const code = transpile(fs.readFileSync('lib/androidHomeBackground.ts', 'utf8'));
const origin = 'https://preview.example.test';
const thumbnail = id => `${origin}/media/${id}.jpg`;
function photo(id, extra = {}) {
  return { id, username: 'public_author', media_type: 'image', sensitive: false, thumb_url: thumbnail(id), ...extra };
}
function setup({ rows = [], platform = 'android', signedIn = true, session = 'owner:device-session', initialInterval } = {}) {
  const mod = { exports: {} };
  const records = new Map(), files = new Set(), downloads = [], registrations = [], removals = [];
  const auth = { currentUser: signedIn ? { uid: 'owner' } : null, authStateReady: async () => {} };
  let reads = 0;
  let interval = initialInterval;
  const modules = {
    'react-native': { Platform: { OS: platform } },
    '@react-native-async-storage/async-storage': { default: {
      getItem: async key => records.get(key) ?? null,
      setItem: async (key, value) => records.set(key, value),
      removeItem: async key => records.delete(key),
    } },
    'expo-image': { Image: {
      getCachePathAsync: async url => files.has(url) ? '/test/home-thumbnail' : null,
      prefetch: async (url, policy) => {
        downloads.push([url, policy]);
        files.add(url);
        return true;
      },
    } },
    'expo-background-task': {
      BackgroundTaskStatus: { Available: 1 },
      getStatusAsync: async () => 1,
      registerTaskAsync: async (...args) => { registrations.push(args); interval = args[1].minimumInterval; },
      unregisterTaskAsync: async (...args) => { removals.push(args); interval = undefined; },
    },
    'expo-task-manager': { isTaskRegisteredAsync: async () => interval !== undefined, getTaskOptionsAsync: async () => ({ minimumInterval: interval }) },
    './backgroundSyncPolicy': { SYNC_INTERVAL_MINUTES: 15 },
    './backgroundContentCache': { clearBackgroundContent: async () => {} },
    './firebase': { auth },
    './config': { API_BASE_URL: origin },
    './feed': { loadPublicHomePreviewRows: async () => { reads++; return typeof rows === 'function' ? rows() : rows; } },
    './secureTokens': { getAuthSessionToken: async () => session },
  };
  new Function('require', 'module', 'exports', code)(name => {
    assert.ok(modules[name], name);
    return modules[name];
  }, mod, mod.exports);
  return { ...mod.exports, auth, records, files, downloads, registrations, removals, reads: () => reads };
}

test('the preview fetch omits cookies and never sends authorization', async () => {
  const feed = fs.readFileSync('lib/feed.ts', 'utf8');
  const js = transpile(feed.slice(feed.indexOf('export async function loadPublicHomePreviewRows')));
  const mod = { exports: {} };
  const fetch = async (url, options) => {
    assert.equal(new URL(url).pathname, '/api/home');
    assert.equal(options.credentials, 'omit');
    assert.deepEqual(options.headers, { Accept: 'application/json' });
    return { ok: true, json: async () => ({ posts: [photo('public')] }) };
  };
  new Function('exports', 'fetch', 'API_BASE', 'isFeedApiConfigured', js)(mod.exports, fetch, origin, true);
  assert.deepEqual(await mod.exports.loadPublicHomePreviewRows(), [photo('public')]);
});

test('only three approved public photo thumbnails are cached; no originals, stories, videos or captions', async () => {
  const bg = setup({ rows: [
    photo('sensitive', { sensitive: true }), photo('unclassified', { sensitive: undefined }),
    photo('video', { media_type: 'video' }),
    photo('original-only', { thumb_url: null, image_url: thumbnail('original') }),
    photo('other-origin', { thumb_url: 'https://other.example.test/media/one.jpg' }),
    photo('one', { caption: 'do not retain', comments: [{ body: 'do not retain' }] }),
    photo('two'), photo('three'), photo('four'),
  ] });
  await bg.syncAndroidHomePreview();
  assert.deepEqual(bg.downloads, ['one', 'two', 'three'].map(id => [thumbnail(id), 'disk']));
  assert.deepEqual((await bg.readAndroidHomePreview()).map(item => item.id), ['one', 'two', 'three']);
  const snapshot = [...bg.records.values()].find(value => value.startsWith('{'));
  assert.doesNotMatch(snapshot, /do not retain|caption|comments|device-session/);
  await bg.syncAndroidHomePreview();
  assert.equal(bg.downloads.length, 3, 'unchanged images are reused from disk');
  bg.files.delete(thumbnail('two'));
  assert.deepEqual((await bg.readAndroidHomePreview()).map(item => item.id), ['one', 'three']);
  assert.equal(bg.downloads.length, 3, 'opening Home never downloads for the cache');
});

test('disabled, signed-out, unknown-session and web devices do not fetch', async () => {
  for (const options of [{ signedIn: false }, { session: 'someone-else:token' }, { platform: 'web' }]) {
    const bg = setup(options);
    await bg.syncAndroidHomePreview();
    await bg.registerAndroidHomeRefresh();
    assert.equal(bg.reads(), 0);
    assert.deepEqual(bg.registrations, []);
  }
  const bg = setup({ rows: [photo('one')] });
  await bg.registerAndroidHomeRefresh();
  assert.deepEqual(bg.registrations, [[bg.HOME_REFRESH_TASK, { minimumInterval: 15 }]]);
  const ios = setup({ platform: 'ios', rows: [photo('one')] });
  await ios.registerAndroidHomeRefresh();
  assert.deepEqual(ios.registrations, [[ios.HOME_REFRESH_TASK, { minimumInterval: 15 }]]);
  await ios.syncAndroidHomePreview();
  assert.deepEqual((await ios.readAndroidHomePreview()).map(item => item.id), ['one']);
  await bg.syncAndroidHomePreview();
  await bg.setAndroidHomeRefreshEnabled(false);
  assert.deepEqual(bg.removals, [[bg.HOME_REFRESH_TASK]]);
  assert.deepEqual(await bg.readAndroidHomePreview(), []);
  await bg.syncAndroidHomePreview();
  assert.equal(bg.reads(), 1);
});

test('stale previews and previews from another account never appear', async () => {
  const bg = setup({ rows: [photo('one')] });
  await bg.syncAndroidHomePreview();
  bg.auth.currentUser = { uid: 'new-owner' };
  assert.deepEqual(await bg.readAndroidHomePreview(), []);
  bg.auth.currentUser = { uid: 'owner' };
  const [key, value] = [...bg.records].find(([, value]) => value.startsWith('{'));
  bg.records.set(key, JSON.stringify({ ...JSON.parse(value), savedAt: Date.now() - 3_600_001 }));
  assert.deepEqual(await bg.readAndroidHomePreview(), []);
  await bg.clearAndroidHomeRefreshOnSignOut();
  assert.equal(bg.records.has(key), false);
});

test('an account switch during refresh cannot publish a snapshot', async () => {
  let resolve;
  const request = new Promise(done => { resolve = done; });
  const bg = setup({ rows: () => request });
  const job = bg.syncAndroidHomePreview();
  await new Promise(done => setImmediate(done));
  assert.equal(bg.reads(), 1);
  bg.auth.currentUser = { uid: 'new-owner' };
  resolve([photo('old')]);
  await job;
  assert.equal(bg.records.size, 0);
  assert.deepEqual(bg.downloads, []);
});

test('stored 30-minute registrations are migrated to 15 minutes once', async () => {
  const bg = setup({ initialInterval: 30 });
  await bg.registerAndroidHomeRefresh();
  await bg.registerAndroidHomeRefresh();
  assert.deepEqual(bg.removals, [[bg.HOME_REFRESH_TASK]]);
  assert.deepEqual(bg.registrations, [[bg.HOME_REFRESH_TASK, { minimumInterval: 15 }]]);
});

test('background policy resists offline, metered, battery saver and stale-cache cases', () => {
  const mod = { exports: {} };
  new Function('exports', transpile(fs.readFileSync('lib/backgroundSyncPolicy.ts', 'utf8')))(mod.exports);
  const { syncAllowance, usableAge, CACHE_MAX_BYTES } = mod.exports;
  const wifi = { type: 'wifi', isConnected: true, isInternetReachable: true };
  const cell = { ...wifi, type: 'cellular' };
  const normal = { batteryLevel: 0.8, lowPowerMode: false };
  assert.equal(syncAllowance('wifi', cell, normal, true), null);
  assert.equal(syncAllowance('off', wifi, normal, true), null);
  assert.equal(syncAllowance('data', { ...cell, isInternetReachable: false }, normal, true), null);
  assert.equal(syncAllowance('data', cell, { ...normal, lowPowerMode: true }, false), null);
  assert.equal(syncAllowance('data', cell, { batteryLevel: 0.19, lowPowerMode: false }, false), null);
  assert.equal(syncAllowance('data', cell, normal, true).videoBytes, 1_000_000);
  assert.equal(syncAllowance('wifi', wifi, { ...normal, lowPowerMode: true }, true).videoBytes, 24_000_000);
  assert.equal(CACHE_MAX_BYTES, 200_000_000);
  assert.equal(usableAge(1000, 1000 + 3 * 86400000 + 1), false);
});
