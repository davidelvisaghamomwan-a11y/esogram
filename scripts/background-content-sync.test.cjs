const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function load(path, mocks = {}) {
  const output = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', output)(mod, mod.exports, name => {
    assert.ok(name in mocks, name);
    return mocks[name];
  });
  return mod.exports;
}

const policy = load('lib/backgroundSyncPolicy.ts');
const origin = 'https://esogram.example.test';
const image = origin + '/media/post/owner/photo.jpg';
const video = origin + '/media/post/owner/clip.mp4';
const privateStory = origin + '/media/story/owner/close-friends.jpg';

function fixture({ connected = true, mode = 'data', networkType = 'cellular', swapOwner = false } = {}) {
  let owner = 'owner', committed, metadataCalls = 0;
  const mediaCalls = [];
  const files = new Map();
  class File {
    constructor(_dir, name) { this.name = name; }
    get exists() { return files.has(this.name); }
    get size() { return files.get(this.name) ?? 0; }
    delete() { files.delete(this.name); }
    create() { files.set(this.name, 0); }
    open() { return { close() {}, writeBytes: bytes => files.set(this.name, this.size + bytes.length) }; }
  }
  const mock = {
    '@react-native-async-storage/async-storage': { default: { getItem: async () => mode } },
    '@react-native-community/netinfo': { default: { fetch: async () => ({
      type: networkType, isConnected: connected, isInternetReachable: connected,
    }) } },
    'expo-battery': { BatteryState: { CHARGING: 2, FULL: 3 }, getPowerStateAsync: async () => ({
      batteryState: 2, batteryLevel: 1, lowPowerMode: false,
    }) },
    'expo-crypto': { CryptoDigestAlgorithm: { SHA256: 'SHA-256' }, digestStringAsync: async (_algorithm, input) => createHash('sha256').update(input).digest('hex') },
    'expo-file-system': { File },
    'expo/fetch': { fetch: async (url, options) => {
      mediaCalls.push([url, options.method ?? 'GET']);
      assert.equal(options.headers.Authorization, 'Bearer fixture');
      assert.equal(options.redirect, 'error');
      const headers = new Headers({
        'content-length': url === video ? '1200000' : '4',
        'content-type': url === video ? 'video/mp4' : 'image/jpeg',
      });
      return new Response(options.method === 'HEAD' ? null : new Uint8Array(url === video ? 1_200_000 : 4), { headers });
    } },
    './backgroundSyncPolicy': policy,
    './backgroundContentCache': {
      BACKGROUND_SYNC_MODE_KEY: 'mode', backgroundSessionOwner: async () => owner, nativeSync: () => true,
      readBackgroundContent: async () => null, writeBackgroundContent: async (cache) => { committed = structuredClone(cache); },
      syncMediaDirectory: () => ({ create() {}, list: () => [...files.keys()].map(name => new File(null, name)) }),
    },
    './config': { API_BASE_URL: origin },
    './firebase': { auth: { authStateReady: async () => {} } },
    './session': { loadSession: async () => 'fixture' },
    './api': { apiRequest: async () => ({ user: { avatar_url: image } }) },
    './feed': { loadHomeFeed: async () => {
      metadataCalls++;
      if (swapOwner) owner = 'other';
      return { source: 'd1', stories: [], posts: [
        { id: 'p1', author: { avatar: 'https://external.example.test/image' }, comments: [], media: [{ type: 'image', url: image }] },
      ] };
    } },
    './storyApi': { fetchStoryFeed: async () => [
      { id: 'close', user_id: 'a', expires_at: new Date(Date.now() + 60_000).toISOString(), visibility_verified: true, audience: 'CLOSE_FRIENDS', media_url: privateStory },
    ] },
    './reels': { fetchReelPage: async () => [{ id: 'r1', video }] },
    './dmApi': {
      fetchThreads: async (limit) => { assert.equal(limit, 10); return [{ id: 'thread' }]; },
      fetchThreadMessages: async (id, limit) => {
        assert.equal(id, 'thread');
        assert.equal(limit, 15);
        return [{ id: 'message', body: 'A local fixture', story_caption: 'omit shared story metadata' }];
      },
    },
    './notificationApi': { fetchNotificationPage: async () => [{ id: 'notice', type: 'like', created_at: new Date().toISOString(), actor: { username: 'fan' } }] },
  };
  return {
    ...load('lib/backgroundContentSync.ts', mock),
    state: () => ({ committed, metadataCalls, mediaCalls }),
  };
}

test('on mobile data cache first-page content but skip large videos and disallowed media', async () => {
  const f = fixture();
  await f.syncBackgroundContent();
  const { committed, mediaCalls } = f.state();
  assert.equal(committed.home.value.posts[0].id, 'p1');
  assert.equal(committed.reels.value[0].id, 'r1');
  assert.equal(committed.messages.value.thread[0].story_caption, null);
  assert.equal(committed.notifications.value[0].id, 'notice');
  assert.deepEqual(committed.stories.value, []);
  assert.deepEqual(mediaCalls, [[image, 'HEAD'], [image, 'GET'], [video, 'HEAD']]);
  assert.ok(committed.media[image]);
  assert.equal(committed.media[video], undefined);
});

test('charging on WiFi permits the video and an offline or switched account cannot save', async () => {
  const wifi = fixture({ mode: 'wifi', networkType: 'wifi' });
  await wifi.syncBackgroundContent();
  assert.ok(wifi.state().committed.media[video]);

  const offline = fixture({ connected: false });
  await offline.syncBackgroundContent();
  assert.equal(offline.state().metadataCalls, 0);

  const swapped = fixture({ swapOwner: true });
  await swapped.syncBackgroundContent();
  assert.equal(swapped.state().committed, undefined);
  assert.deepEqual(swapped.state().mediaCalls, []);
});
