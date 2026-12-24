const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { createStore } = require('zustand/vanilla');
function loadModule(path, mocks) {
  const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (!(id in mocks)) throw new Error(`Unexpected import: ${id}`);
    return mocks[id];
  }, mod, mod.exports);
  return mod.exports;
}
class ApiError extends Error { constructor(status) { super('request failed'); this.status = status; } }
let response;
const apiCalls = [];
const reelLib = loadModule('lib/reels.ts', {
  './api': { ApiError, mediaUrl: (key) => key ? `https://example.test/media/${key}` : '', apiRequest: async (path, init) => { apiCalls.push({ path, init }); if (response instanceof Error) throw response; return response; } },
  './config': { isApiConfigured: true },
  './postPrivacy': { postPrivacyLabels: () => [] },
  './postDescription': { postDescription: (caption) => caption ?? '' },
});
let currentUser = 'alice';
const profile = () => ({ me: currentUser, following: {}, reels: [], users: {}, likedReels: {}, comments: {} });
const feed = createStore(() => ({ pendingDeleteIds: [] }));
const removedPosts = [];
const mocks = {
  '@/lib/backgroundContentCache': { readBackgroundContent: async () => null, freshSection: () => undefined },
  '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } },
  react: { useMemo: (fn) => fn() },
  zustand: { create: () => (init) => createStore(init) },
  '@/lib/reels': reelLib,
  '@/store/profileStore': { useProfileStore: { getState: profile, setState: () => {}, subscribe: () => {} } },
  '@/store/feedStore': { useFeedStore: feed },
  '@/lib/postRemoval': { removePostEverywhere: (id) => removedPosts.push(id) },
  '@/lib/restrictedActions': { guardRestrictedAction: () => true },
  '@/lib/commentApi': { likeCommentRequest: async () => {} },
};
const { useReelsStore: store } = loadModule('store/reelsStore.ts', mocks);
(async () => {
  response = { reels: [{ id: 'a', username: 'alice', video_url: 'https://example.test/video', sensitive: true }] };
  await store.getState().load();
  assert.equal(store.getState().reels[0].id, 'a');
  assert.equal(store.getState().reels[0].sensitive, true);
  assert.equal(store.getState().reels[0].poster, '', 'a missing poster does not load the video as an image');
  response = { reels: [
    { id: 'same', username: 'alice', video_url: 'https://example.test/video', poster_url: 'https://example.test/video' },
    { id: 'poster', username: 'alice', video_url: 'https://example.test/video', poster_url: 'https://example.test/poster.jpg' },
  ] };
  const posterRows = await reelLib.fetchReelPage(1);
  assert.equal(posterRows[0].poster, '', 'old server video fallbacks are not prefetched as images');
  assert.equal(posterRows[1].poster, 'https://example.test/poster.jpg', 'real posters are preserved');
  const fromHome = reelLib.reelFromFeedPost({ id: 'home', author: { username: 'alice', avatar: '' }, media: [{ type: 'video', url: 'https://example.test/video' }], caption: '', createdAt: '', likes: 0, comments: [], likedByMe: false, savedByMe: false });
  assert.equal(fromHome.poster, '', 'home video without a poster opens without downloading it as an image');
  response = new ApiError(500);
  await store.getState().load();
  assert.equal(store.getState().reels[0].id, 'a', 'temporary failure retains this account’s visible reels');
  assert.ok(store.getState().lastError);
  currentUser = 'bob';
  await store.getState().load();
  assert.deepEqual(store.getState().reels, [], 'do not retain another account’s reels');
  store.setState({ currentIndex: 8 });
  response = { reels: [] };
  await store.getState().load();
  assert.equal(store.getState().lastError, null, 'valid empty feed is not a network error');
  assert.equal(store.getState().currentIndex, 0, 'the active index is clamped when the feed shrinks');
  response = {};
  await assert.rejects(() => reelLib.fetchReelPage(1), /Invalid reel response/);
  let finish;
  response = new Promise((resolve) => { finish = resolve; });
  const first = store.getState().load();
  let secondFinished = false;
  const second = store.getState().load().then(() => { secondFinished = true; });
  await Promise.resolve();
  assert.equal(secondFinished, false, 'a second load waits for the in-flight request');
  finish({ reels: [{ id: 'new', username: 'bob', video_url: 'https://example.test/video' }] });
  await Promise.all([first, second]);
  assert.equal(store.getState().reels[0].id, 'new');
  const profileReel = reelLib.reelFromFeedPost({ id: 'older', author: { username: 'bob', avatar: '' }, media: [{ type: 'video', url: 'https://example.test/old' }], caption: '', createdAt: '', likes: 0, comments: [], likedByMe: false, savedByMe: false, sensitive: true });
  store.getState().addProfileReels('alice', [profileReel]);
  assert.equal(store.getState().reels.length, 1, 'reject stale profile results from another account');
  store.getState().addProfileReels('bob', [profileReel]);
  store.getState().addProfileReels('bob', [profileReel]);
  assert.equal(store.getState().reels.length, 2, 'profile reels are merged without duplicates');
  assert.equal(store.getState().reels[1].sensitive, true);
  let finishDelete;
  response = new Promise((resolve, reject) => { finishDelete = { resolve, reject }; });
  const deletion = store.getState().removeReel('new');
  assert.equal(store.getState().reels.some((reel) => reel.id === 'new'), false, 'reel hides immediately');
  assert.ok(feed.getState().pendingDeleteIds.includes('new'));
  response = { reels: [{ id: 'new', username: 'bob', video_url: 'https://example.test/video' }] };
  await store.getState().load();
  assert.equal(store.getState().reels.some((reel) => reel.id === 'new'), false, 'refresh cannot restore a pending reel');
  finishDelete.reject(new ApiError(500));
  assert.equal(await deletion, false);
  assert.equal(store.getState().reels.some((reel) => reel.id === 'new'), true, 'failure restores reel');
  assert.equal(feed.getState().pendingDeleteIds.length, 0);
  response = {};
  assert.equal(await store.getState().removeReel('new'), true);
  assert.equal(store.getState().reels.some((reel) => reel.id === 'new'), false);
  assert.deepEqual(removedPosts, ['new']);
  response = { reels: [{ id: 'new', username: 'bob', video_url: 'https://example.test/video' }] };
  await store.getState().load();
  assert.equal(store.getState().reels.some((reel) => reel.id === 'new'), false, 'stale refresh cannot restore deleted reel');
  response = new ApiError(404);
  assert.equal(await reelLib.fetchReelPage(1), null);
  // The profile can finish loading while the first Reels request is in flight.
  currentUser = '';
  let finishAccountLoad;
  response = new Promise((resolve) => { finishAccountLoad = resolve; });
  const firstLoad = store.getState().load();
  const focusedLoad = store.getState().load();
  currentUser = 'carol';
  finishAccountLoad({ reels: [{ id: 'carol-reel', username: 'carol', video_url: 'https://example.test/video' }] });
  await Promise.all([firstLoad, focusedLoad]);
  assert.equal(store.getState().status, 'idle', 'an account change during a load releases the loading state');
  response = { reels: [{ id: 'carol-reel', username: 'carol', video_url: 'https://example.test/video' }] };
  await store.getState().load();
  assert.equal(store.getState().status, 'ready', 'the next load runs for the new account');
  assert.equal(store.getState().reels[0].id, 'carol-reel');
  const cachedReel = reelLib.reelFromFeedPost({ id: 'cached', author: { username: 'another', avatar: '' }, media: [{ type: 'video', url: 'https://example.test/cached' }], caption: '', createdAt: '', likes: 0, comments: [], likedByMe: false, savedByMe: false });
  store.getState().mergeReels([cachedReel]);
  response = {};
  assert.equal(await store.getState().removeReel('cached', 'Community rules'), true, 'a cached reel can be deleted');
  assert.deepEqual(JSON.parse(apiCalls.at(-1).init.body), { reason: 'Community rules' }, 'moderation reason reaches the API');
  store.getState().mergeReels([cachedReel]);
  assert.equal(store.getState().reels.some(reel => reel.id === 'cached'), false, 'a deleted cached reel cannot be merged again');
  console.log('Reel loading and account isolation checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
