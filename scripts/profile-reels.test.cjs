const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(path, mocks) {
  const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (!(id in mocks)) throw new Error(`Unexpected import: ${id}`);
    return mocks[id];
  }, mod, mod.exports);
  return mod.exports;
}
const reelLib = load('lib/reels.ts', {
  './api': { mediaUrl: (key) => key || '' },
  './config': { isApiConfigured: true },
});
const video = { id: 'old-video', author: { username: 'alice', avatar: '' }, media: [{ type: 'video', url: 'https://example.test/old', thumbnail: 'https://example.test/poster' }], caption: 'Earlier', createdAt: '2025-01-01', likes: 2, comments: [], likedByMe: false, savedByMe: false, sensitive: true };
const image = { ...video, id: 'photo', media: [{ type: 'image', url: 'https://example.test/photo' }] };
let calls = [];
let detailCalls = [];
let repeated = false;
const { loadProfileReels } = load('lib/media/profileReels.ts', {
  '@/lib/api': {
    fetchProfileGridPage: async (user, cursor, limit) => {
      calls.push([user, cursor, limit]);
      return cursor
        ? {
            items: [
              { id: video.id, thumbUrl: 'https://example.test/poster', type: 'video', duration: 15000 },
              { id: video.id, thumbUrl: 'https://example.test/poster', type: 'video', duration: 15000 },
              { id: image.id, thumbUrl: 'https://example.test/photo', type: 'image', duration: null },
            ],
            nextCursor: repeated ? 'next' : null,
          }
        : {
            items: [{ id: image.id, thumbUrl: 'https://example.test/photo', type: 'image', duration: null }],
            nextCursor: 'next',
          };
    },
    fetchPostById: async (id) => {
      detailCalls.push(id);
      return video;
    },
  },
  '@/lib/reels': reelLib,
});
(async () => {
  const pages = [];
  await loadProfileReels('alice', () => true, (items) => pages.push(items));
  assert.deepEqual(calls, [['alice', null, 60], ['alice', 'next', 60]]);
  assert.deepEqual(detailCalls, ['old-video'], 'full post is fetched lazily only for video tiles');
  assert.deepEqual(pages[0], []);
  assert.equal(pages[1].length, 1, 'deduplicate videos and skip photos');
  assert.equal(pages[1][0].id, 'old-video');
  assert.equal(pages[1][0].sensitive, true);
  assert.equal(pages[1][0].poster, 'https://example.test/poster');
  assert.equal(pages[1][0].duration, 15, 'Reel tile keeps its server duration in seconds');
  calls = [];
  detailCalls = [];
  await loadProfileReels('alice', () => false, () => { throw new Error('stale profile was updated'); });
  assert.equal(calls.length, 1, 'stop fetching when the profile is no longer current');
  repeated = true;
  await assert.rejects(() => loadProfileReels('alice', () => true, () => {}), /cursor repeated/);
  console.log('Profile reel pagination checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
