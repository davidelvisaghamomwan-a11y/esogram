/**
 * Search/Explore tap + swipe order checks.
 *
 * Node cannot run the app's gestures here, so this test proves the data behind
 * them: a photo tap opens `/post/:id` with the grid's photo order, a video tap
 * opens `/reel/:id` with the grid's reel order (never `/post/:id`), the photo
 * viewer pages through those photos starting at the tapped one, and the Reels
 * player builds that exact reel order from the grid cache.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { createStore } = require('zustand/vanilla');

function loadModule(path, mocks = {}) {
  const source = fs.readFileSync(path, 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (!(id in mocks)) throw new Error(`Unexpected import ${id}`);
    return mocks[id];
  }, mod, mod.exports);
  return mod.exports;
}

const {
  exploreOpenPath,
  explorePhotoOrder,
  exploreReelOrder,
  orderPhotoPosts,
  orderReels,
} = loadModule('lib/exploreViewer.ts');

const feedVideo = loadModule('store/feedVideoStore.ts', {
  '@react-native-async-storage/async-storage': {
    __esModule: true,
    default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
  },
  zustand: { create: (init) => createStore(init) },
});
const reelLib = loadModule('lib/reels.ts', {
  './api': { ApiError: class ApiError extends Error {}, mediaUrl: (key) => (key ? `https://api.test/media/${key}` : ''), apiRequest: async () => ({}) },
  './config': { isApiConfigured: true },
  './postPrivacy': { postPrivacyLabels: () => [] },
  './postDescription': { postDescription: (caption, title) => caption || title || '' },
});

function post(id, username, type) {
  return {
    id,
    author: { id: `u-${username}`, username, avatar: '' },
    media: [{
      id: `${id}-m0`,
      type,
      url: type === 'video' ? `https://cdn.test/${id}.mp4` : `https://cdn.test/${id}.jpg`,
      thumbnail: type === 'video' ? `https://cdn.test/${id}-poster.jpg` : `https://cdn.test/${id}-thumb.jpg`,
    }],
    caption: `post ${id}`,
    tags: [],
    createdAt: '2026-12-20T00:00:00.000Z',
    likes: 1,
    likedByMe: false,
    savedByMe: false,
    comments: [],
  };
}

function tile(p, isReel) {
  return {
    id: p.id,
    post: p,
    mediaUrl: p.media[0].thumbnail ?? p.media[0].url,
    isReel,
    isCarousel: false,
    likesCount: p.likes,
    createdAt: p.createdAt,
  };
}

// A grid like the Search screen: photos and videos mixed, different profiles.
const photoA = post('p1', 'alice', 'image');
const videoB = post('v1', 'bob', 'video');
const videoC = post('v2', 'carol', 'video');
const photoB = post('p2', 'dave', 'image');
const photoC = post('p3', 'erin', 'image');
const tiles = [
  tile(photoA, false),
  tile(videoB, true),
  tile(videoC, true),
  tile(photoB, false),
  tile(photoC, false),
];

// --- grid order helpers -----------------------------------------------------
assert.deepEqual(explorePhotoOrder(tiles), ['p1', 'p2', 'p3']);
assert.deepEqual(exploreReelOrder(tiles), ['v1', 'v2']);

// --- tap a photo tile: photo viewer at that post, photos only ----------------
for (const [index, expected] of [[0, 'p1'], [3, 'p2'], [4, 'p3']]) {
  const path = exploreOpenPath(tiles[index], tiles);
  assert.equal(path, `/post/${expected}?from=explore&order=p1,p2,p3`);
  assert.ok(!path.includes('v1') && !path.includes('v2'), 'a photo viewer never includes videos');
}
// Tap with no grid list still opens the tapped photo.
assert.equal(exploreOpenPath(tile(photoB, false)), '/post/p2?from=explore&order=p2');

// --- tap a video tile: Reels player at that reel, never a normal post --------
for (const [index, expected] of [[1, 'v1'], [2, 'v2']]) {
  const path = exploreOpenPath(tiles[index], tiles);
  assert.equal(path, `/reel/${expected}?source=explore&order=v1,v2`);
  assert.ok(!path.startsWith('/post/'), 'a video never opens as a normal post');
  assert.ok(!path.includes('p1') && !path.includes('p2'), 'the Reels order holds videos only');
}
assert.equal(exploreOpenPath(tile(videoB, true)), '/reel/v1?source=explore&order=v1');

// Duplicate ids in a grid page do not repeat in the order.
const duplicateGrid = [tile(photoA, false), tile(photoA, false), tile(videoB, true), tile(videoB, true)];
assert.deepEqual(explorePhotoOrder(duplicateGrid), ['p1']);
assert.deepEqual(exploreReelOrder(duplicateGrid), ['v1']);

// --- photo viewer pages: swipe up = next, swipe down = previous --------------
const cached = Object.fromEntries([photoA, videoB, videoC, photoB, photoC].map((p) => [p.id, p]));
const pager = orderPhotoPosts(cached, ['p1', 'v1', 'missing', 'p2', 'p3', 'p2'], 'p2');
assert.deepEqual(pager.posts.map((p) => p.id), ['p1', 'p2', 'p3']);
assert.equal(pager.index, 1, 'the viewer starts at the tapped photo');
assert.equal(pager.posts[pager.index + 1].id, 'p3', 'swipe up shows the next photo from the grid');
assert.equal(pager.posts[pager.index - 1].id, 'p1', 'swipe down shows the previous photo from the grid');
assert.deepEqual(new Set(pager.posts.map((p) => p.author.username)), new Set(['alice', 'dave', 'erin']));
assert.equal(orderPhotoPosts(cached, ['p1', 'v1'], 'v1').index, -1, 'a video never opens in the photo viewer');
assert.equal(orderPhotoPosts(cached, undefined, 'p1').index, -1);

// --- Reels player: grid reel order, adding grid videos absent from the store -
const storeReelV2 = { id: 'v2', username: 'carol' };
const mainReel = { id: 'main-1', username: 'frank' };
const reels = orderReels({
  visible: [mainReel, storeReelV2],
  order: ['v1', 'v2'],
  cachedPosts: cached,
  getId: (reel) => reel.id,
  toReel: reelLib.reelFromFeedPost,
});
assert.deepEqual(reels.map((reel) => reel.id), ['v1', 'v2']);
assert.equal(reels[1], storeReelV2, 'reels already in the store keep their store state');
assert.equal(reels[0].username, 'bob');
assert.equal(reels[0].video, 'https://cdn.test/v1.mp4');
assert.equal(reels[0].poster, 'https://cdn.test/v1-poster.jpg');
assert.ok(!reels.some((reel) => reel.id === 'main-1'), 'the main Reels feed does not mix into Search order');

// Swiping up/down in the Reels pager walks the grid order in both directions.
const start = reels.findIndex((reel) => reel.id === 'v2');
assert.equal(reels[start - 1].id, 'v1', 'swipe down shows the previous grid video');
assert.equal(reels[start + 1], undefined, 'the last grid video stops at the end');

// Blocked/private cached reels are skipped.
const filtered = orderReels({
  visible: [],
  order: ['v1', 'v2'],
  cachedPosts: cached,
  getId: (reel) => reel.id,
  toReel: reelLib.reelFromFeedPost,
  canShow: (item) => item.author.username !== 'bob',
});
assert.deepEqual(filtered.map((reel) => reel.id), ['v2']);

// Unknown order falls back to the normal feed; an empty order changes nothing.
const visibleOnly = [mainReel];
assert.equal(
  orderReels({ visible: visibleOnly, order: undefined, cachedPosts: cached, getId: (r) => r.id, toReel: reelLib.reelFromFeedPost }),
  visibleOnly
);
assert.deepEqual(
  orderReels({ visible: [mainReel], order: ['missing'], cachedPosts: cached, getId: (r) => r.id, toReel: reelLib.reelFromFeedPost }).map((r) => r.id),
  ['main-1']
);
assert.deepEqual(
  orderReels({ visible: [mainReel, storeReelV2], order: undefined, cachedPosts: cached, getId: (r) => r.id, toReel: reelLib.reelFromFeedPost }).map((r) => r.id),
  ['main-1', 'v2']
);

// --- bulk cache: one store update for the whole tapped grid page -------------
const store = feedVideo.useFeedVideoStore;
let updates = 0;
const unsubscribe = store.subscribe(() => { updates += 1; });
store.getState().rememberPosts([photoA, videoB, videoC, photoB]);
assert.deepEqual(Object.keys(store.getState().cachedPosts).sort(), ['p1', 'p2', 'v1', 'v2']);
assert.equal(updates, 1, 'a grid page is cached in one update');
store.getState().rememberPosts([photoA, videoB]);
assert.equal(updates, 1, 'cached posts that did not change cause no update');
unsubscribe();

// --- swipe wiring stays in place --------------------------------------------
const viewerSource = fs.readFileSync('components/explore/ExplorePhotoViewer.tsx', 'utf8');
assert.ok(/pagingEnabled/.test(viewerSource), 'the photo viewer pages one post per swipe');
assert.ok(/initialScrollIndex=\{start\}/.test(viewerSource), 'the photo viewer starts at the tapped post');
assert.ok(/ExpoImage\.prefetch/.test(viewerSource), 'the next photos are prefetched');
assert.ok(/windowSize=\{3\}/.test(viewerSource), 'the next page mounts before the swipe');
assert.ok(/<PostCard post=\{post\} isVisible=\{active\} \/>/.test(viewerSource), 'each page keeps the post actions');

console.log('Explore/Search viewer checks passed: photo tap, video tap, swipe order and prefetch.');
